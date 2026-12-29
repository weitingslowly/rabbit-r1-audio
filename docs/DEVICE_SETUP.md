# Device Build & Kiosk Setup (`device/`)

Once your Rabbit R1 is running **LineageOS 21 GSI** with **USB debugging** enabled (see [FLASHING.md](FLASHING.md)), follow this guide to build `r1audio.apk` and configure the device as a locked single-purpose music player.

---

## 1. Prepare `tools/` (Not Tracked in Git)

`device/build.sh` compiles the Android launcher without Gradle, reading local toolchains from `tools/` at the repo root. Create and populate the following layout:

| Local Path | Contents |
| --- | --- |
| `tools/jdk/Contents/Home` | JDK 11+ (macOS bundle structure; adjust `JAVA_HOME` in `device/build.sh` on Linux) |
| `tools/android-sdk/build-tools/34.0.0` | `aapt2`, `d8`, `zipalign`, `apksigner` |
| `tools/android-sdk/platforms/android-34/android.jar` | Android API 34 platform jar |
| `tools/platform-tools/` | `adb`, `fastboot` |
| `tools/spotify_sdk/spotify-app-remote-release-0.8.0.aar` | Official Spotify Android App Remote SDK `0.8.0` |
| `tools/spotify_sdk/gson-2.10.1.jar` | Gson `2.10.1` (required by Spotify App Remote SDK) |
| `tools/r1audio-debug.keystore` | Auto-generated on first build (`device/build.sh`) for local signing |

Install JS dependencies (includes `esbuild` via Vite) at the repo root:

```bash
npm install
```

Configure your own Spotify Developer Client ID before building (see [SPOTIFY.md](SPOTIFY.md)):

```bash
cp device/spotify.example.json device/spotify.json
# Edit device/spotify.json and insert your own Spotify Client ID
```

---

## 2. Build the Player APK & System Overlays

### Build `r1audio.apk`
```bash
./device/build.sh
```

`device/build.sh` runs four stages:
1. Reads `device/spotify.json` and generates `device/out/gen/com/r1/audio/SpotifyConfig.java`.
2. Bundles `device/web/entry.js` (which imports `src/os/`) via `esbuild` into a single IIFE for `file://` WebView loading.
3. Compiles Android resources (`aapt2`), Java sources (`javac --release 11`), and DEX (`d8`).
4. Aligns (`zipalign`) and signs (`apksigner`) to produce `device/out/r1audio.apk`.

### Build the 3 Static RRO Overlays
The three system overlays live under `device/overlay_nostatusbar/`, `device/overlay_nonavbar/`, and `device/overlay_novolumeui/`. Compile each with `aapt2` + `zipalign` + `apksigner` into its respective `out/<Name>.apk` before running `setup_r1.sh`:
- `device/overlay_nostatusbar/out/R1NoStatusBar.apk`
- `device/overlay_nonavbar/out/R1NoNavBar.apk`
- `device/overlay_novolumeui/out/R1NoVolumeUI.apk`

---

## 3. One-Shot Device Setup (`device/setup_r1.sh`)

Connect the R1 via USB with debugging enabled, confirm `adb root` works, and run:

```bash
./device/setup_r1.sh
```

> If `adb remount` reports that a reboot is required on the first run, let the device reboot and run `./device/setup_r1.sh` a second time.

What `setup_r1.sh` configures:
1. **Key remapping**: Pushes `device/keylayout/*.kl` to `/data/system/devices/keylayout/` (side PTT → `ENTER` + `WAKE`, scroll wheel → `DPAD_UP` / `DPAD_DOWN`).
2. **System permissions & priv-app**:
   - Pushes `device/system/r1-device-admin.xml` (enables `android.software.device_admin`, missing in vanilla GSI, required for kiosk mode).
   - Pushes `device/system/privapp-permissions-r1audio.xml` (grants `BLUETOOTH_PRIVILEGED` and `REBOOT`).
   - Installs `r1audio.apk` into `/system/priv-app/R1Audio/R1Audio.apk`.
   - Sets `hidden_api_policy 1` for hidden Bluetooth, power, and display density APIs.
3. **Static RRO overlays**: Installs `R1NoStatusBar`, `R1NoNavBar`, and `R1NoVolumeUI` into `/system/product/overlay/` (static overlays activate automatically on reboot — no `cmd overlay enable` needed).
4. **Disables conflicting stock apps**: Disables `com.android.launcher3` (loops/flickers on R1) and `org.lineageos.eleven` (crashes).
5. **Installs & whitelists player**: Installs with `adb install -r -t -g` (`testOnly="true"` requires `-t`; `-g` grants runtime location permissions needed for Wi-Fi scanning), allows `MANAGE_EXTERNAL_STORAGE`, adds to doze whitelist, sets as default Home activity, creates `/sdcard/Music`, and reboots.

---

## 4. Enable Kiosk Mode (Device Owner)

After the reboot finishes, run once from your computer:

```bash
adb shell dpm set-device-owner com.r1.audio/.AdminReceiver
```

Then restart the player process once as root so Device Owner policies take effect immediately:

```bash
adb root
adb shell 'kill $(pidof com.r1.audio)'
```

*(Device Owner apps cannot be stopped with `am force-stop`; use `kill $(pidof com.r1.audio)` as root whenever you need to restart the launcher.)*

---

## 5. Updating the Player & Kiosk Unlock Controls

### Installing subsequent UI/code updates
```bash
./device/build.sh
adb install -r -t -g device/out/r1audio.apk
adb shell 'kill $(pidof com.r1.audio)'
```

### Temporarily unlocking / re-locking Kiosk Mode from a computer
`com.r1.audio.UNLOCK` and `com.r1.audio.LOCK` broadcasts require the sender to hold `android.permission.DUMP` (granted to `adb shell`, blocked for regular on-device apps):

```bash
# Unlock kiosk to access Android Settings
adb shell am broadcast -a com.r1.audio.UNLOCK -p com.r1.audio

# Re-lock kiosk
adb shell am broadcast -a com.r1.audio.LOCK -p com.r1.audio
```

### Loading local music
Push your `.mp3` / `.flac` / `.wav` files into `/sdcard/Music`:

```bash
adb push <local_music_folder>/. /sdcard/Music/
```

### Installing Spotify
Because Play Protect is uncertified on this GSI, sideload the official Spotify Android APK via `adb install` and sign in once. See [SPOTIFY.md](SPOTIFY.md) for App Remote and Web API authorization.
