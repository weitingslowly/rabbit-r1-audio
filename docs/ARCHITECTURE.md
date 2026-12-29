# System Architecture & On-Device Behavior

`030 // A-01` runs a **shared JavaScript OS (`src/os/`)** inside both the Three.js 3D web simulator and a full-screen Android WebView kiosk launcher on the physical Rabbit R1 (**LineageOS 21 GSI + custom kiosk launcher and system overlays**).

---

## 1. Software Layers

```text
┌──────────────────────────────────────────────────────────────────┐
│ src/os/  (Shared Canvas OS: r1OS.js, screenRenderer.js, zhuyin)  │ ← Simulator & R1
├──────────────────────────────────────────────────────────────────┤
│ device/web/  (Device bridge bundled via esbuild to single IIFE)  │
│   entry.js (keys/touch/brightness/volume)  nativeAudio.js        │
│   spotify.js   eq.js   wifi.js                                   │
├──────────────────────────────────────────────────────────────────┤
│ R1Audio APK  (com.r1.audio — full-screen WebView kiosk launcher) │
│   MainActivity (JS bridge, Lock Task, Power, Bluetooth, Wi-Fi)   │
│   SpotifyLink (App Remote)   SpotifyWeb (Web API + PKCE)         │
│   EqEngine (DynamicsProcessing, session 0)   WifiSetup           │
│   AdminReceiver (Device Owner)                                   │
│   Installed at /system/priv-app/R1Audio as Device Owner          │
├──────────────────────────────────────────────────────────────────┤
│ System Modifications                                             │
│   Static RROs: R1NoStatusBar, R1NoNavBar, R1NoVolumeUI           │
│   /system/etc/permissions: privapp permissions + device_admin    │
│   /data/system/devices/keylayout: side PTT & scroll wheel maps   │
├──────────────────────────────────────────────────────────────────┤
│ LineageOS 21 GSI (Android 14, vanilla arm64_vN) → system_a       │
├──────────────────────────────────────────────────────────────────┤
│ Stock rabbitOS 0.8.293 base (boot / vbmeta / super vendor HALs)  │
│ MediaTek MT6765 (Helio P35) · 480×640 TFT · 1000 mAh · 128 GB    │
└──────────────────────────────────────────────────────────────────┘
```

### Why LineageOS 21 GSI + Custom Launcher?
- **Pure Linux (postmarketOS)**: Rejected — mainline MT6765 lacks Bluetooth, Wi-Fi, suspend, and fuel-gauge support.
- **Stock rabbitOS**: No `adb` access.
- **r1_escape AOSP 13 userdebug**: Booted successfully, but MediaTek Bluetooth audio HAL mismatch broke A2DP output (silent Bluetooth).
- **LineageOS 21 GSI + Custom Kiosk Launcher (Adopted)**: Verified A2DP output with AirPods (AAC 44.1 kHz) and Nothing Headphone (1), full root/overlayfs support, and direct WebView rendering of the shared Canvas OS.

---

## 2. Hardware Input & Controls

### Keylayout Remap (`device/keylayout/`)
| Physical Control | Linux Keycode | Remapped Android Key |
| --- | --- | --- |
| Side Button (PTT) | `116` (`POWER`) | `ENTER` + `WAKE` |
| Scroll Wheel | `103` / `108` | `DPAD_UP` / `DPAD_DOWN` |

### Confirmed Side-Key Scheme (`device/web/entry.js` & 3D Simulator)
| Action | Input |
| --- | --- |
| Select / Play-Pause | Single press |
| Back | Double press (within 300 ms) |
| Next / Previous track | Hold side key + scroll wheel down / up |
| Screen off | Hold ≥ 0.6 s and release (without scrolling) → `DevicePolicyManager.lockNow()` |
| Wake screen | Single press while screen is off (wakes only, does not toggle playback) |

### Touch Gestures
- **Tap**: Interactive hit zones across all menus, Now Playing, Equalizer, Search, and Wi-Fi keyboards.
- **Vertical swipe**: Scroll list.
- **Swipe right**: Go back.
- **Right-edge vertical swipe** (or tap top-right volume pill): Right-edge vertical volume light bar.
- **Top-edge pull-down** (top 20%, ≥ 10 px): Horizontal hardware brightness light bar (`SCREEN_BRIGHTNESS` via Device Owner).
- **Equalizer direct drag**: Continuous finger drag on the Simple 3-axis triangle and Advanced 8-band frequency curve.

---

## 3. System Overlays (Static RROs)

All three overlays are installed under `/system/product/overlay/` and take effect automatically on reboot:

| Overlay | Target Resource | Purpose |
| --- | --- | --- |
| `R1NoStatusBar` | `status_bar_height_*` = `0dp` | Prevents hidden status bar (27 px) from swallowing top-edge brightness pull-down gestures. |
| `R1NoNavBar` | `navigation_bar_*` = `0dp` | Prevents hidden navigation bar (96 px) from blocking bottom keyboard rows (`SEARCH`, `⌫`, `CONNECT`). |
| `R1NoVolumeUI` | `enable_volume_ui` = `false` | Suppresses Android's stock volume popup in favor of the custom right-edge volume light bar. |

---

## 4. Subsystems & On-Device Details

- **Kiosk & Watchdog (`MainActivity`)**: Configures Lock Task packages (`com.r1.audio`, `com.android.settings`, `com.spotify.music`, `com.google.android.inputmethod.latin`), disables keyguard and status bar, sets 30 s screen-off timeout, and re-surfaces the player after 1.5 s on `onPause` (paused during initial Spotify authorization or temporary external settings windows).
- **Bluetooth (`MainActivity`)**: Retains null-named scan results (filled via `ACTION_NAME_CHANGED`, needed for Nothing Headphone (1)), filters out phones/PCs/cameras/network devices, auto-confirms pairing via `BLUETOOTH_PRIVILEGED`, and disconnects other active/connecting headsets before connecting a new one (prevents AirPods from hijacking A2DP). `nativeAudio.js` ignores headset absolute-volume callbacks for 1.2 s after local drags to eliminate slider bounce-back.
- **Wi-Fi (`WifiSetup.java`)**: Uses Device Owner `WifiManager.addNetwork` / `enableNetwork`, auto-selecting WPA3 (SAE-only), WPA2-PSK, or open networks (enterprise 802.1X unsupported). Reports `auth_failed` on `ERROR_AUTHENTICATING` and removes invalid configs. `r1OS.js` enables Wi-Fi on demand for Spotify and `SETTINGS → Wi-Fi Network`, then automatically turns Wi-Fi off after a configurable delay (5 / 15 / 30 s) when returning to local playback.
- **8-Band Parametric Equalizer (`device/web/eq.js` + `EqEngine.java`)**: Evaluates the 8 biquad bands (`60 Hz–16 kHz`, lowshelf / peaking / highshelf) plus 55 Hz Bass Enhance (`0–5`) using RBJ Audio EQ Cookbook formulas at 48 kHz into 24 log-spaced bands for Android `DynamicsProcessing` pre-EQ, paired with automatic headroom attenuation and a `-1 dB` limiter. Attached to **audio session 0** (confirmed on the A2DP effect chain via `dumpsys media.audio_flinger`, processing both local playback and Spotify), with per-session fallback if session 0 is unavailable.
- **Display Density**: Native `320 dpi`; toggleable between `320` and `180 dpi` in Settings via `WindowManagerGlobal.setForcedDisplayDensityForUser(0, ...)`.
- **Screenshots & Debugging**: On LineageOS 21, `adb exec-out screencap -p` works whenever the display is awake. `device/cdp.mjs` is also included for inspecting and driving the WebView over Chrome DevTools Protocol (`adb forward tcp:9333`).

---

## 5. Hardware Constraints & Unverified Items

- **Hardware**: `1000 mAh` / `3.85 Wh` (4.4 V high-voltage cell), `128 GB` internal storage (no microSD), no 3.5 mm jack (Bluetooth A2DP output; USB-C DAC audio untested), TFT LCD panel (dark themes are an aesthetic choice and do not reduce LCD backlight draw).
- **Play Services**: Uncertified GSI — no Google Play Store sign-in; apps are installed via `adb`.
- **Current Unverified / Pending Items**:
  - Hardware **Power Off** (`PowerManager.shutdown` reflection) has not yet been tested end-to-end (Reboot is verified).
  - Real-world **battery drain telemetry** (`dumpsys batterystats`) has not yet been benchmarked; do not treat simulator mA estimates as measured hardware battery life.
  - Long-term observation of automatic Wi-Fi toggle and adding tracks to playlists are still pending extended field testing.
