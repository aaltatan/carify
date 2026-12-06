# Install the Android app

The app runs on **Android 7.0 or newer** (minSdk 24). It isn't on Google Play: you install an
`.apk` file on your phone directly ("sideloading"). The package name is `com.carify.app`.

## Download (easiest)

1. On the phone, open the [latest release](https://github.com/aaltatan/carify/releases/latest) and download
   `Carify_<version>.apk`. It is for 64-bit ARM phones, which is essentially every phone from the
   last several years.
2. Install it as in [Part D](#part-d-install-on-your-phone), Option 1.

To update, install a newer APK from the releases page the same way; it keeps your data. An APK
you built yourself is signed with a different key, so Android won't install one over the other.

The rest of this page is for building the APK yourself on your PC.

## Part A: one-time PC setup

You need the Android SDK, the Android NDK and Java. Android Studio installs all three. You'll use
it only once, for setup.

### A1. Install Android Studio

```powershell
winget install --id Google.AndroidStudio
```

Open it and click through the first-run wizard (choose **Standard**).

### A2. Install the SDK parts

In Android Studio: **More Actions → SDK Manager**.

- **SDK Platforms** tab: tick the newest Android version.
- **SDK Tools** tab: tick Android SDK Build-Tools, NDK (Side by side), Android SDK Command-line
  Tools (latest) and Android SDK Platform-Tools.

Click **Apply** and wait for the downloads.

### A3. Set environment variables

These tell Tauri where everything is. Run each line in PowerShell:

```powershell
[System.Environment]::SetEnvironmentVariable("JAVA_HOME", "C:\Program Files\Android\Android Studio\jbr", "User")
```

```powershell
[System.Environment]::SetEnvironmentVariable("ANDROID_HOME", "$env:LocalAppData\Android\Sdk", "User")
```

```powershell
$ndk = Get-ChildItem -Name "$env:LocalAppData\Android\Sdk\ndk" | Select-Object -Last 1; [System.Environment]::SetEnvironmentVariable("NDK_HOME", "$env:LocalAppData\Android\Sdk\ndk\$ndk", "User")
```

**Close and reopen PowerShell**, then check that all three show real paths:

```powershell
"$env:JAVA_HOME | $env:ANDROID_HOME | $env:NDK_HOME"
```

### A4. Add Android targets to Rust

```powershell
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
```

### A5. Turn on Windows Developer Mode

The build links the compiled app into the Android project with a *symbolic link*, which Windows
only allows when Developer Mode is on. **Settings → System → Advanced** (older Windows: **For
developers**) → **Developer Mode: on**.

### A6. The Gradle version

Android builds run through Gradle. The project pins it to **9.6.1**
(`src-tauri/gen/android/gradle/wrapper/gradle-wrapper.properties`), and the first build downloads
it by itself. Don't change it by hand: newer or older versions may not work with the Android plugin.

## Part B: create your upload key (once, keep it forever)

Android only installs **signed** apps. The key also proves updates come from you: **if you lose
it, you can't update the installed app.** You'd have to uninstall and reinstall, which wipes the
phone's local data (sync would bring it back, but only if you had signed in).

### B1. Create the key (outside the project folder)

```powershell
& "$env:JAVA_HOME\bin\keytool.exe" -genkey -v -keystore "$env:USERPROFILE\carify-upload.jks" -storetype JKS -keyalg RSA -keysize 2048 -validity 10000 -alias upload
```

It asks for a password and some name details (any values are fine). Remember the password.

### B2. Back it up

Copy `C:\Users\<you>\carify-upload.jks` and its password to a safe place (a password manager is
ideal). **Never put them inside the project folder or in Git.**

### B3. Tell the build where the key is

Create `apps/client/src-tauri/gen/android/keystore.properties` with:

```properties
password=<the password from B1>
keyAlias=upload
storeFile=C:\\Users\\<you>\\carify-upload.jks
```

Double backslashes are required in this file. The file is git-ignored; `gen/android/app/build.gradle.kts`
reads it to sign the release build. Without it, release outputs come out **unsigned** and phones
refuse them.

## Part C: build

```powershell
cd C:\Users\aaltt\dev\published\mobile\carify\apps\client
```

```powershell
pnpm install
```

APK, the file you install on your phone:

```powershell
pnpm tauri android build --apk --target aarch64
```

AAB, the bundle Google Play wants (only needed if you ever publish there):

```powershell
pnpm tauri android build --aab --target aarch64
```

`--target aarch64` builds only for 64-bit ARM, which covers essentially every phone from the last
several years and keeps the file small. Leave it off to build for all phone types.

Find the outputs:

```powershell
Get-ChildItem .\src-tauri\gen\android\app\build\outputs -Recurse -Include *.apk, *.aab
```

Use the ones under `release`. A name ending in `-unsigned` means Part B3 is missing.

> The Google client IDs are baked in at build time from `src-tauri/.env`
> ([google-drive-setup.md](google-drive-setup.md)). Without that file the app builds and works,
> but sign-in shows as unavailable.

## Part D: install on your phone

### Option 1: copy the file (simplest)

1. Copy the `.apk` to your phone (USB cable, Google Drive, Telegram "Saved Messages", etc.).
2. Open it from the Files app.
3. Android asks to allow installs from that app (**Install unknown apps**): allow it.
4. If Google Play Protect warns about an unknown app, choose **Install anyway**.

### Option 2: USB cable with adb (fastest for repeated installs)

1. On the phone: **Settings → About phone**, tap **Build number** 7 times, then **Settings →
   System → Developer options → USB debugging: on**.
2. Plug in the phone and accept the "Allow USB debugging?" prompt.
3. Install (`-r` keeps your data when updating):

```powershell
& "$env:ANDROID_HOME\platform-tools\adb.exe" install -r <path to the .apk>
```

## Part E: register the key with Google (needed for sign-in)

Google only lets an app sign in if it recognizes the key it was signed with. Get the key's
**SHA-1 fingerprint**:

```powershell
& "$env:JAVA_HOME\bin\keytool.exe" -list -v -keystore "$env:USERPROFILE\carify-upload.jks" -alias upload
```

Copy the line starting with `SHA1:`. In Google Cloud (the `Carify` project): **Clients → Create
client → Application type: Android**, package name `com.carify.app`, paste the SHA-1. Put the
resulting client ID into `apps/client/src-tauri/.env` as `CARIFY_GOOGLE_ANDROID_CLIENT_ID`, then
rebuild (Part C). Details: [google-drive-setup.md](google-drive-setup.md), section 4.

Debug builds (`pnpm tauri android dev`) are signed with Android's debug key instead, which has its
own SHA-1 and needs its own Android client (the same section shows the command).

## Device checks (on a real phone)

Do these once after the first signed install:

- The app starts, the garage opens, and Arabic switches the layout right-to-left.
- Add a car, a fuel record and a service. Close and reopen the app: they are still there.
- Settings → export a backup, then import it back (while signed out).
- Phone's back button closes dialogs and goes back a screen before leaving the app.
- A maintenance item that is due triggers a notification (the first time, allow notifications).
- Settings → **Sign in with Google**: the browser opens, you come back to the app, status shows signed in.

## Updating

Build a new APK (Part C) and install it the same way. As long as it's signed with the **same key**
and its version is higher (`version` in `tauri.conf.json`), it updates in place and keeps your data.

## Trying it during development

With the phone connected by USB (Option 2 steps 1 and 2), or an emulator running:

```powershell
pnpm tauri android dev
```

## PENDING-OWNER (not done yet)

These need your upload key, which doesn't exist yet. (Unsigned release outputs and the debug APK were built successfully without it, but phones refuse unsigned files.)

1. Create the key and `keystore.properties` (Part B).
2. Build the signed outputs:

```powershell
pnpm tauri android build --apk --target aarch64
pnpm tauri android build --aab --target aarch64
```

3. Install the signed APK on the phone (Part D) and run the device checks above.
4. Register the SHA-1 and rebuild (Part E), then check sign-in.

## Troubleshooting

| Problem | Fix |
|---|---|
| `JAVA_HOME` / `ANDROID_HOME` / `NDK_HOME` not set | Redo A3, then reopen PowerShell. |
| "App not installed" on the phone | The APK is unsigned (Part B3), or an older copy was signed with a different key: uninstall the old one first. |
| `adb` shows no devices | Accept the USB debugging prompt; try another cable or port; set USB mode to "File transfer". |
| "Failed to create a symbolic link" | Turn on Developer Mode (A5). |
| Sign-in says "Error 400: invalid_request" or the app can't come back | The Android client's package name or SHA-1 doesn't match the installed build (Part E). |
| Notifications don't show | Android Settings → Apps → Carify → Notifications: turn them on. Some phones (Xiaomi, Huawei, Samsung) also stop alarms of "unused" apps: set battery use to **Unrestricted**. |
| Build fails with an NDK error | In SDK Manager check NDK (Side by side) is installed, then redo the `NDK_HOME` line in A3. |
