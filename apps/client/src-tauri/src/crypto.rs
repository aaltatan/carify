//! End-to-end encryption of synced payloads (opt-in).
//!
//! A random 32-byte master key encrypts every payload with XChaCha20-Poly1305. The key itself
//! lives in OS secure storage (Credential Manager / Android Keystore). To reach other devices it
//! travels as a "keyring": the master key wrapped with a key derived from the user's passphrase
//! (Argon2id). The page only ever sees ciphertext, the keyring and yes/no answers.

use std::sync::Mutex;

use argon2::{Algorithm, Argon2, Params, Version};
use chacha20poly1305::aead::rand_core::RngCore;
use chacha20poly1305::aead::{Aead, KeyInit, OsRng, Payload};
use chacha20poly1305::{XChaCha20Poly1305, XNonce};
use keyring_core::Entry;
use serde::{Deserialize, Serialize};
use tauri::State;

/// Shared with the Google tokens (auth.rs); the account names differ.
const SERVICE: &str = "com.carify.app";

const KEY_ACCOUNT: &str = "master_key";

/// Argon2id cost: 64 MiB, 3 passes, 1 lane (OWASP's stronger profile; about a second on a phone).
const KDF_MEMORY_KIB: u32 = 64 * 1024;

const KDF_PASSES: u32 = 3;

const KDF_LANES: u32 = 1;

const NONCE_LEN: usize = 24;

/// Encrypted with the master key and kept in the keyring, so a device can tell whether the key it
/// holds is the one in use (another device may have turned encryption on with a different key).
const CHECK: &[u8] = b"carify key check";

/// What other devices need to get the master key back from the passphrase. Never contains the key.
#[derive(Serialize, Deserialize)]
struct Keyring {
    v: u8,
    m: u32,
    t: u32,
    p: u32,
    salt: String,
    /// nonce || wrapped key, hex.
    wrapped: String,
    /// nonce || CHECK encrypted with the master key, hex.
    check: String,
}

/// The master key, once loaded from secure storage.
#[derive(Default)]
pub struct Keys(Mutex<Option<[u8; 32]>>);

#[derive(Deserialize)]
pub struct Item {
    text: String,
    /// Bound to the ciphertext (entity id, type, deleted), so a payload can't be moved to another entity.
    ad: String,
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn unhex(text: &str) -> Result<Vec<u8>, String> {
    if !text.len().is_multiple_of(2) {
        return Err("bad hex".into());
    }

    (0..text.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&text[i..i + 2], 16).map_err(|e| e.to_string()))
        .collect()
}

fn random<const N: usize>() -> [u8; N] {
    let mut out = [0u8; N];

    OsRng.fill_bytes(&mut out);

    out
}

/// nonce || ciphertext.
fn seal(key: &[u8; 32], plain: &[u8], ad: &[u8]) -> Result<Vec<u8>, String> {
    let nonce = random::<NONCE_LEN>();

    let mut out = nonce.to_vec();

    out.extend(
        XChaCha20Poly1305::new(key.into())
            .encrypt(
                XNonce::from_slice(&nonce),
                Payload {
                    msg: plain,
                    aad: ad,
                },
            )
            .map_err(|_| "encrypt failed".to_string())?,
    );

    Ok(out)
}

fn open(key: &[u8; 32], sealed: &[u8], ad: &[u8]) -> Result<Vec<u8>, String> {
    if sealed.len() < NONCE_LEN {
        return Err("cannot_decrypt".into());
    }

    let (nonce, body) = sealed.split_at(NONCE_LEN);

    XChaCha20Poly1305::new(key.into())
        .decrypt(XNonce::from_slice(nonce), Payload { msg: body, aad: ad })
        .map_err(|_| "cannot_decrypt".to_string())
}

fn derive(passphrase: &str, salt: &[u8], m: u32, t: u32, p: u32) -> Result<[u8; 32], String> {
    // The costs come from the synced keyring: cap them (1 GiB, 10 passes, 16 lanes) so a tampered one
    // can't hang or exhaust the device. No keyring this app wrote goes above them.
    if m > 1024 * 1024 || t > 10 || p > 16 {
        return Err("wrong_passphrase".into());
    }

    let params = Params::new(m, t, p, Some(32)).map_err(|e| e.to_string())?;

    let mut out = [0u8; 32];

    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
        .hash_password_into(passphrase.as_bytes(), salt, &mut out)
        .map_err(|e| e.to_string())?;

    Ok(out)
}

fn entry() -> Result<Entry, String> {
    Entry::new(SERVICE, KEY_ACCOUNT).map_err(|e| e.to_string())
}

/// The master key from memory, else from secure storage.
fn master(keys: &Keys) -> Result<Option<[u8; 32]>, String> {
    let mut cached = keys.0.lock().map_err(|e| e.to_string())?;

    if cached.is_none() {
        match entry()?.get_secret() {
            Ok(bytes) => *cached = bytes.try_into().ok(),
            Err(keyring_core::Error::NoEntry) => {}
            Err(e) => return Err(e.to_string()),
        }
    }

    Ok(*cached)
}

fn remember(keys: &Keys, key: [u8; 32]) -> Result<(), String> {
    entry()?.set_secret(&key).map_err(|e| e.to_string())?;

    *keys.0.lock().map_err(|e| e.to_string())? = Some(key);

    Ok(())
}

fn matches(key: &[u8; 32], keyring: &Keyring) -> bool {
    unhex(&keyring.check)
        .and_then(|sealed| open(key, &sealed, b"check"))
        .is_ok_and(|plain| plain == CHECK)
}

fn parse(keyring: &str) -> Result<Keyring, String> {
    serde_json::from_str(keyring).map_err(|e| e.to_string())
}

/// Turns encryption on (or sets a new passphrase): wraps this device's master key, making one if
/// there is none, and returns the keyring to sync.
#[tauri::command]
pub async fn crypto_wrap(keys: State<'_, Keys>, passphrase: String) -> Result<String, String> {
    let key = match master(&keys)? {
        Some(key) => key,
        None => {
            let key = random::<32>();

            remember(&keys, key)?;

            key
        }
    };

    let salt = random::<16>();

    // Argon2 takes about a second on purpose: keep it off the async workers.
    let kek = tauri::async_runtime::spawn_blocking(move || {
        derive(&passphrase, &salt, KDF_MEMORY_KIB, KDF_PASSES, KDF_LANES)
    })
    .await
    .map_err(|e| e.to_string())??;

    let keyring = Keyring {
        v: 1,
        m: KDF_MEMORY_KIB,
        t: KDF_PASSES,
        p: KDF_LANES,
        salt: hex(&salt),
        wrapped: hex(&seal(&kek, &key, b"master key")?),
        check: hex(&seal(&key, CHECK, b"check")?),
    };

    serde_json::to_string(&keyring).map_err(|e| e.to_string())
}

/// "off" (no keyring), "ready" (this device holds the keyring's key) or "locked".
#[tauri::command]
pub fn crypto_status(
    keys: State<'_, Keys>,
    keyring: Option<String>,
) -> Result<&'static str, String> {
    let Some(keyring) = keyring else {
        return Ok("off");
    };

    let keyring = parse(&keyring)?;

    Ok(match master(&keys)? {
        Some(key) if matches(&key, &keyring) => "ready",
        _ => "locked",
    })
}

/// Gets the master key out of the keyring with the passphrase and keeps it on this device.
#[tauri::command]
pub async fn crypto_unlock(
    keys: State<'_, Keys>,
    passphrase: String,
    keyring: String,
) -> Result<(), String> {
    let keyring = parse(&keyring)?;

    let salt = unhex(&keyring.salt)?;

    let (m, t, p) = (keyring.m, keyring.t, keyring.p);

    let kek = tauri::async_runtime::spawn_blocking(move || derive(&passphrase, &salt, m, t, p))
        .await
        .map_err(|e| e.to_string())??;

    let key: [u8; 32] = open(&kek, &unhex(&keyring.wrapped)?, b"master key")
        .map_err(|_| "wrong_passphrase".to_string())?
        .try_into()
        .map_err(|_| "wrong_passphrase".to_string())?;

    if !matches(&key, &keyring) {
        return Err("wrong_passphrase".into());
    }

    remember(&keys, key)
}

#[tauri::command]
pub fn crypto_encrypt(keys: State<'_, Keys>, items: Vec<Item>) -> Result<Vec<String>, String> {
    let key = master(&keys)?.ok_or("locked")?;

    items
        .iter()
        .map(|i| seal(&key, i.text.as_bytes(), i.ad.as_bytes()).map(|s| hex(&s)))
        .collect()
}

#[tauri::command]
pub fn crypto_decrypt(keys: State<'_, Keys>, items: Vec<Item>) -> Result<Vec<String>, String> {
    let key = master(&keys)?.ok_or("locked")?;

    items
        .iter()
        .map(|i| {
            let plain = open(&key, &unhex(&i.text)?, i.ad.as_bytes())?;

            String::from_utf8(plain).map_err(|_| "cannot_decrypt".to_string())
        })
        .collect()
}

/// Sign-out: this device forgets the master key (the data on it stays).
#[tauri::command]
pub fn crypto_forget(keys: State<'_, Keys>) -> Result<(), String> {
    match entry()?.delete_credential() {
        Ok(()) | Err(keyring_core::Error::NoEntry) => {}
        Err(e) => return Err(e.to_string()),
    }

    *keys.0.lock().map_err(|e| e.to_string())? = None;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn seal_open_round_trip_and_tamper() {
        let key = random::<32>();

        let sealed = seal(&key, b"hello", b"c1|car|false").unwrap();

        assert_eq!(open(&key, &sealed, b"c1|car|false").unwrap(), b"hello");

        // Other associated data (another entity) or another key must fail.
        assert!(open(&key, &sealed, b"c2|car|false").is_err());

        assert!(open(&random::<32>(), &sealed, b"c1|car|false").is_err());

        let mut flipped = sealed.clone();

        flipped[30] ^= 1;

        assert!(open(&key, &flipped, b"c1|car|false").is_err());
    }

    #[test]
    fn wrap_with_passphrase_and_check() {
        let key = random::<32>();

        let salt = random::<16>();

        // Small cost so the test is quick; the real cost is in the keyring.
        let kek = derive("correct horse", &salt, 1024, 1, 1).unwrap();

        let wrapped = seal(&kek, &key, b"master key").unwrap();

        let wrong = derive("wrong horse", &salt, 1024, 1, 1).unwrap();

        assert!(open(&wrong, &wrapped, b"master key").is_err());

        assert_eq!(open(&kek, &wrapped, b"master key").unwrap(), key);

        let keyring = Keyring {
            v: 1,
            m: 1024,
            t: 1,
            p: 1,
            salt: hex(&salt),
            wrapped: hex(&wrapped),
            check: hex(&seal(&key, CHECK, b"check").unwrap()),
        };

        assert!(matches(&key, &keyring));

        assert!(!matches(&random::<32>(), &keyring));
    }

    #[test]
    fn refuses_costs_above_the_caps() {
        let salt = random::<16>();

        // A synced keyring is untrusted: huge costs would hang or exhaust the device.
        for (m, t, p) in [(1024 * 1024 + 1, 1, 1), (1024, 11, 1), (1024, 1, 17)] {
            assert_eq!(derive("x", &salt, m, t, p).unwrap_err(), "wrong_passphrase");
        }
    }

    #[test]
    fn hex_round_trip() {
        assert_eq!(unhex(&hex(&[0, 15, 255])).unwrap(), vec![0, 15, 255]);

        assert!(unhex("abc").is_err());
    }
}
