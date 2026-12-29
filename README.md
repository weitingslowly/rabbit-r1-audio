<div align="center">

# `030 // A-01` — Audio Carrier

**Re-embodied Pocket Audio Instrument · `weitingslowly`**

*Stripping a Rabbit R1 down to a monochrome dedicated music player — LineageOS 21 GSI + custom kiosk launcher and system overlays, 8-band parametric EQ, and an interactive Three.js 3D hardware archive.*

<br />

<img src="docs/media/hero-gallery.png" alt="030 // A-01 Audio Carrier — Hero Gallery View" width="100%" />

</div>

---

## Interface

> Shared Canvas OS (`480×640`) running identically inside the 3D web archive and full-screen on the physical Rabbit R1.

<table width="100%">
  <tr>
    <td width="50%" align="center" valign="top">
      <b>Now Playing</b><br /><br />
      <img src="docs/media/now-playing.png" alt="Now Playing — Centered Cover & 5-Point Transport" width="100%" /><br /><br />
      <sub><code>272×272</code> hero cover (tap for vinyl ring), full-width typography, symmetrical <code>♡ / ⏮ / ▶ / ⏭ / ≡+</code> transport.</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <b>8-Band Parametric EQ</b><br /><br />
      <img src="docs/media/equalizer.png" alt="8-Band RBJ Biquad Parametric Equalizer" width="100%" /><br /><br />
      <sub>Real-time RBJ biquad curve (<code>60Hz–16kHz</code>), adjustable Q-factor, scroll-wheel <code>±0.5dB</code> tuning &amp; Simple 3-axis triangle.</sub>
    </td>
  </tr>
</table>

---

## Hardware Look-Dev

> Real Rabbit R1 CAD meshes (`78×78×13 mm`), Black-Studio HDR softbox reflections, procedural micro-bead PBR textures, and multi-coated camera optics — press **`G`** for Gallery Mode (`R` 60fps turntable · `H` clean capture).

<table width="100%">
  <tr>
    <td width="50%" align="center" valign="top">
      <b>Leuchtorange</b><br /><br />
      <img src="docs/media/hero-gallery.png" alt="Leuchtorange Matte Micro-Bead Finish" width="100%" /><br /><br />
      <sub>Procedural sandblasted matte texture + <code>030 × SKYLRK</code> darkroom home backdrops.</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <b>Smoked Clear (Explorer)</b><br /><br />
      <img src="docs/media/smoked-clear.png" alt="Smoked Clear Translucent Explorer Edition" width="100%" /><br /><br />
      <sub>Real WebGL polycarbonate refraction (<code>transmission</code> / <code>ior</code>) with internal PCB, DAC shield &amp; SMD LED.</sub>
    </td>
  </tr>
</table>

---

## Key Features

- **Monochrome Darkroom OS (`src/os/`)**: 6 clean top-level entries (`SONG` · `SPOTIFY` · `EQUALIZER` · `BLUETOOTH` · `SETTINGS` · `NOW PLAYING`), white-canvas `030` cold boot ritual, right-edge vertical volume light bar, top pull-down brightness bar, and darkroom depth-of-field album cover stack.
- **Real Audio DSP**: 8-band Web Audio `BiquadFilterNode` + 55Hz Bass Enhance in the browser simulator; Android global `DynamicsProcessing` (session 0, covering both local audio and Spotify) on the physical R1.
- **Physical R1 Ergonomics**: Single-click PTT confirm / play-pause, double-click Back, hold PTT + scroll wheel skip tracks, hold ≥0.6s sleep, and Wi-Fi-on-demand power saving (Wi-Fi disabled during local playback).
- **Spotify & Connectivity**: Spotify App Remote + Web API (`Your Library`, playlist tracklists, Like & Add to Playlist, scroll-wheel / touch / Chinese search) plus in-OS `SETTINGS → Wi-Fi Network` management.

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

## Documentation

| Guide | Contents |
| --- | --- |
| [docs/FLASHING.md](docs/FLASHING.md) | Partition backup, FRP unlock, stock v0.8.293 base, LineageOS 21 GSI flash, TalkBack USB debugging & recovery |
| [docs/DEVICE_SETUP.md](docs/DEVICE_SETUP.md) | Preparing `tools/`, building `r1audio.apk` + RRO overlays, running `setup_r1.sh`, Device Owner & kiosk unlock |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Software stack, physical key remaps, static RRO overlays, Bluetooth / Wi-Fi / DynamicsProcessing EQ & hardware notes |
| [docs/SPOTIFY.md](docs/SPOTIFY.md) | Registering your own Spotify Developer App (`com.r1.audio` + SHA-1), PKCE scopes & local `device/spotify.json` setup |
| [docs/THIRD_PARTY.md](docs/THIRD_PARTY.md) | Upstream credits, SIL OFL 1.1 font notice & third-party licenses |

---

## Project Structure

```text
src/
  os/          Shared R1 OS state machine, Canvas renderer & input engines
  audio/       Web Audio 8-band EQ synth & local file player (simulator)
  scene/       Three.js Rabbit R1 CAD model & Black-Studio HDRI lighting
  data/        Mock simulator library & offline input dictionary
public/
  models/      Rabbit R1 STL parts (body / wheel / button) — from "Dummy Rabbit R1"
               by LargeGlassOfMilk (Thingiverse 6436363), CC BY-SA
device/
  android/     LineageOS WebView kiosk launcher, Spotify App Remote, DynamicsProcessing EQ
  web/         Device bridge bundling src/os/ directly onto physical hardware
  overlay_*/   Static RRO overlays (R1NoStatusBar, R1NoNavBar, R1NoVolumeUI)
  build.sh     Builds r1audio.apk from device/spotify.json + src/os/
  setup_r1.sh  One-shot device setup after flashing LineageOS 21 GSI
docs/
  *.md         Flashing, build, architecture, Spotify & third-party guides
  media/       Black-studio showcase captures for README
```

---

## Disclaimer & Credits

- **Disclaimer**: This project is an independent work and is **not affiliated with Rabbit Inc. or Spotify AB**. "Rabbit R1" and "Spotify" are trademarks of their respective owners. Flashing custom firmware wipes all data, carries a risk of bricking, and may void your warranty.
- Designed & built by **weitingslowly** (`@weitingslowly_030`).
- Upstream projects, GSI credits, and font/lexicon licenses are documented in [docs/THIRD_PARTY.md](docs/THIRD_PARTY.md).
