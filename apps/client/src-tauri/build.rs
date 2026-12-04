fn main() {
    // The Google OAuth client values live in a git-ignored .env (see .env.example), so they never
    // land in the repository. auth.rs reads them at compile time.
    println!("cargo:rerun-if-changed=.env");

    if let Ok(text) = std::fs::read_to_string(".env") {
        for line in text.lines().map(str::trim) {
            if line.is_empty() || line.starts_with('#') {
                continue;
            }

            if let Some((key, value)) = line.split_once('=') {
                println!("cargo:rustc-env={}={}", key.trim(), value.trim());
            }
        }
    }

    tauri_build::build()
}
