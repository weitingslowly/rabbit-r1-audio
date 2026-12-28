<div align="center">

# `030 // A-01` — Audio Carrier

**Re-embodied Pocket Audio Instrument · `030 by weitingslowly`**

*Stripping a Rabbit R1 down to a pure monochrome dedicated music player — custom LineageOS audio OS, 8-band parametric EQ, built-in Dachen Zhuyin search, and an interactive Three.js 3D hardware archive.*

<br />

<img src="docs/media/hero-gallery.png" alt="030 // A-01 Audio Carrier — Hero Gallery View" width="100%" />

</div>

---

## Interface Showcase

> Shared Canvas OS (`480×640`) running identically in the 3D web archive and full-screen on the physical Rabbit R1.

| Now Playing | 8-Band Parametric EQ | Built-in Zhuyin Search (`注音`) |
| :---: | :---: | :---: |
| <img src="docs/media/now-playing.png" alt="Now Playing — Centered Cover & 5-Point Transport" width="100%" /> | <img src="docs/media/equalizer.png" alt="8-Band RBJ Biquad Parametric Equalizer" width="100%" /> | <img src="docs/media/zhuyin-search.png" alt="Spotify Search with Built-in Dachen Zhuyin IME" width="100%" /> |
| `272×272` hero cover (tap for vinyl ring), full-width metadata, symmetrical `♡ / ⏮ / ▶ / ⏭ / ≡+` transport | Real-time RBJ biquad curve (`60Hz–16kHz`), Q-factor (`WIDE`/`MED`/`TIGHT`), wheel `±0.5dB` tuning & Simple 3-axis triangle | Triple-input Spotify search: iPod scroll-wheel ribbon, 480px touch keys, and offline Dachen Zhuyin IME |

---

## Hardware Look-Dev & Explorer Shell

> Real Rabbit R1 CAD meshes (`78×78×13 mm`), Black-Studio HDR softbox reflections, procedural micro-bead PBR textures, and multi-coated camera optics — press **`G`** for full-bleed Gallery Mode (`R` 60fps turntable · `H` clean capture).

| Leuchtorange (Matte Micro-Bead) | Smoked Clear (Explorer Edition) |
| :---: | :---: |
| <img src="docs/media/hero-gallery.png" alt="Leuchtorange Studio Finish" width="100%" /> | <img src="docs/media/smoked-clear.png" alt="Smoked Clear Translucent Explorer Edition" width="100%" /> |
| Procedural sandblasted matte texture + `030 × SKYLRK` darkroom home backdrops | Real WebGL polycarbonate refraction (`transmission` / `ior`) with internal PCB, DAC shield & glowing SMD LED |

---

## Key Features

- **Monochrome Darkroom OS (`src/os/`)**: 6 clean top-level entries (`SONG` · `SPOTIFY` · `EQUALIZER` · `BLUETOOTH` · `SETTINGS` · `NOW PLAYING`), pure-white `030` cold boot ritual, right-edge vertical volume light bar, top pull-down brightness bar, and darkroom depth-of-field album cover stack.
- **Real Audio DSP**: 8-band Web Audio `BiquadFilterNode` + 55Hz Bass Enhance in the browser simulator; Android global `DynamicsProcessing` (session 0, covering both local audio and Spotify) on the physical R1.
- **Physical R1 Ergonomics**: Single-click PTT confirm / play-pause, double-click Back, hold PTT + scroll wheel skip tracks, hold ≥0.6s sleep, and Wi-Fi-on-demand power saving (Wi-Fi disabled during local playback).
- **Spotify + Wi-Fi Setup**: Spotify App Remote + Web API (`Your Library`, playlist tracklists with `▶ 播放全部`, Like & Add to Playlist, 3-mode Search) plus in-OS `SETTINGS → Wi-Fi Network` scanning and password keyboard.

---

## Quick Start (3D Interactive Simulator)

```bash
npm install
npm run dev
```

Open `http://localhost:5173` (drag & drop `.mp3` / `.flac` / `.wav` files directly onto the 3D viewport to play local audio).

### Controls

| Input | Action |
|---|---|
| `↑` / `↓` or Mouse Wheel | Scroll Wheel (also dials `±0.5 dB` inside Advanced EQ) |
| `Enter` / `Space` | PTT Single Click (Confirm / Play-Pause / Next EQ Band) |
| `Esc` / `Backspace` | PTT Double Click (Back) |
| `Shift + ↑ / ↓` | Hold PTT + Wheel (Previous / Next Track) |
| `P` | Hold PTT (Screen Off / Pocket Mode) |
| `G` | Toggle **030 Gallery Mode** (`R` Turntable · `H` Hide HUD) |
| `C` | Flip Rabbit Eye Camera |

---

## Project Structure

```text
src/
  os/          Shared R1 OS state machine, Canvas renderer & Zhuyin IME
  audio/       Web Audio 8-band EQ synth & local file player (simulator)
  scene/       Three.js Rabbit R1 CAD model & Black-Studio HDRI lighting
  data/        Mock simulator library & McBopomofo Zhuyin dictionary
public/
  models/      Extracted Rabbit R1 CAD STL parts (body / wheel / button)
device/
  android/     LineageOS WebView launcher, Spotify App Remote, DynamicsProcessing EQ
  web/         Device bridge bundling src/os/ directly onto physical hardware
  build.sh     Builds & installs APK to connected Rabbit R1
docs/
  media/       Black-studio showcase captures for README
```

---

## Credits

- Designed & built by **030 by weitingslowly** (`@weitingslowly_030`).
- Offline Zhuyin dictionary derived from McBopomofo (MIT License).
