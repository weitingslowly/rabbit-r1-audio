# 030 // A-01 — Audio Carrier

> Re-embodied Pocket Audio Instrument · `030 by weitingslowly`

Turning a reflashed **Rabbit R1** (`MT6765` · `480×640` TFT · coaxial scroll wheel + side PTT key) into a distraction-free, monochrome dedicated music player — paired with a real-time **Three.js 3D Interactive Archive & Simulator**.

---

## Highlights

- **Shared Custom Audio OS (`src/os/`)** — runs both inside the 3D web simulator and full-screen on the physical Rabbit R1 (LineageOS 21 WebView launcher in `device/`):
  - **Minimal Monochrome UI × Darkroom Film-Grain Atmosphere**: 6 non-redundant Home entries (`SONG` · `SPOTIFY` · `EQUALIZER` · `BLUETOOTH` · `SETTINGS` · `NOW PLAYING`) with optical boot ritual (`030`), wheel parallax, and album depth-of-field stack.
  - **Now Playing**: Centered `272×272` hero cover (tap to toggle spinning vinyl ring), full-width typography, symmetrical 5-point transport (`♡` · `⏮` · `▶` · `⏭` · `≡+`), right-edge vertical volume light bar, and top pull-down horizontal brightness bar.
  - **8-Band Parametric Equalizer (`EQUALIZER`)**: Dual-mode **Simple** (3-axis spatial triangle + presets + Bass Enhance 0–5) & **Advanced** (8-band `60Hz–16kHz` RBJ biquad frequency response curve, adjustable Q-factor, scroll-wheel `±0.5 dB` tuning). Real Web Audio `BiquadFilterNode` in simulator; Android global `DynamicsProcessing` on physical R1.
  - **Spotify Integration**: `Your Library`, playlist tracklist (`▶ 播放全部`), and 3-mode **Search** (`WHEEL` iPod character ribbon · `KEYS` 480px touch keyboard · built-in **Dachen Zhuyin 注音** IME).
  - **Wi-Fi-on-Demand Power Policy**: Wi-Fi stays off during local playback and wakes automatically when entering Spotify or `SETTINGS → Wi-Fi Network`.
- **3D Interactive Hardware Simulator & Gallery Mode (`src/scene/`)**:
  - Real CAD geometry (`public/models/*.stl`), Black-Studio softbox HDRI reflections, procedural micro-bead PBR plastic textures, multi-coated camera optics, and 4 shell finishes (`Leuchtorange`, `Stealth Black`, `Warm Chalk`, `Smoked Clear`).
  - Press **`G`** for full-bleed **030 Gallery Mode** (`R` for 60fps turntable, `H` for clean zero-HUD capture).

---

## Project Structure

```text
src/
  os/          Shared R1 OS state machine, Canvas renderer & Zhuyin IME
  audio/       Web Audio 8-band EQ synth & local file player (simulator)
  scene/       Three.js Rabbit R1 CAD model & Black-Studio lighting
  data/        Mock simulator library & McBopomofo Zhuyin dictionary
public/
  models/      Extracted Rabbit R1 CAD STL parts (body / wheel / button)
device/
  android/     LineageOS WebView launcher, Spotify App Remote, DynamicsProcessing EQ
  web/         Device bridge bundling src/os/ directly onto hardware
  build.sh     Builds & installs APK to connected Rabbit R1
```

---

## Quick Start (3D Web Simulator)

```bash
npm install
npm run dev
```

Open `http://localhost:5173`.

### Simulator Shortcuts

| Key | Action |
|---|---|
| `↑` / `↓` or Scroll | Scroll Wheel |
| `Enter` / `Space` | PTT Single Click (Confirm / Play-Pause) |
| `Esc` / `Backspace` | PTT Double Click (Back) |
| `Shift + ↑ / ↓` | Hold PTT + Wheel (Prev / Next Track) |
| `P` | Hold PTT (Screen Off / Pocket Mode) |
| `G` | Toggle **030 Gallery Mode** (`R` Turntable · `H` Hide HUD) |
| `C` | Flip Rabbit Eye Camera |

---

## License & Attribution

- Created by **030 by weitingslowly** (`@weitingslowly_030`).
- Zhuyin dictionary derived from McBopomofo (MIT License).
