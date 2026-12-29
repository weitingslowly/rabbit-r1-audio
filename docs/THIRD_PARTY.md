# Third-Party Credits & Licenses

This project builds on and references the following open-source tools, fonts, datasets, and SDKs. System images, third-party APKs, and proprietary SDKs are **not redistributed** in this repository.

| Project / Asset | Role in `030 // A-01` | License / Distribution |
| --- | --- | --- |
| **[LineageOS 21 GSI (AndyCGYan)](https://sourceforge.net/projects/andyyan-gsi/)** (`lineage-21-pre-qpr2-light` / `arm64_vN`) · [Build Scripts](https://github.com/AndyCGYan/lineage_build_unified) | Unofficial Android 14 vanilla GSI running on `system_a` | Upstream Apache-2.0 / GPL (not redistributed — download from upstream) |
| **[r1_escape (RabbitHoleEscapeR1)](https://github.com/RabbitHoleEscapeR1/r1_escape)** | `mtkbootcmd.py` and Rabbit R1 flashing reference | Referenced only (not bundled) |
| **[mtkclient](https://github.com/bkerler/mtkclient)** (and AgentFabulous fork) | Full partition backup and FRP unlock workflow | GPL-3.0 (referenced only, not bundled) |
| **[Spotify Android App Remote SDK `0.8.0`](https://developer.spotify.com/documentation/android)** + **[Gson `2.10.1`](https://github.com/google/gson)** | On-device Spotify playback control | Spotify Developer Terms / Apache-2.0 (not redistributed — download separately into `tools/spotify_sdk/`) |
| **[McBopomofo](https://github.com/openvanilla/McBopomofo)** | Source lexicon compiled into `src/data/zhuyinDict.js` via `device/tools_zy/build_zhuyin.py` | MIT License (attribution preserved in `src/data/zhuyinDict.js`) |
| **[Inter](https://rsms.me/inter/)** & **[IBM Plex Mono](https://github.com/IBM/plex)** | Bundled `.woff2` UI fonts in `device/web/fonts/` | SIL Open Font License 1.1 (see notice below) |
| **[Dummy Rabbit R1](https://www.thingiverse.com/thing:6436363)** by **[LargeGlassOfMilk](https://www.thingiverse.com/LargeGlassOfMilk)** | Source of the STL parts in `public/models/` (`body.stl`, `wheel.stl`, `button.stl`, split from the original model) used by the 3D simulator | [CC BY-SA](https://creativecommons.org/licenses/by-sa/) — the STL files (including our split/modified versions) stay under CC BY-SA, **not** MIT (see notice below) |
| **[Three.js](https://threejs.org/)** & **[Vite](https://vitejs.dev/)** | 3D interactive archive & build tooling | MIT License |
| **[Pomi](https://github.com/sidmohan0/pomi)** | Architectural & Rabbit R1 display reference | Apache-2.0 (reference only; no code copied) |

---

## Trademarks & Disclaimers

- **Rabbit R1**: "Rabbit" and "Rabbit R1" are trademarks of Rabbit Inc. This project is an independent hardware re-embodiment experiment and is not affiliated with Rabbit Inc.
- **Spotify**: "Spotify" is a trademark of Spotify AB. This project is not affiliated with or endorsed by Spotify.

---

## 3D Model License Notice (CC BY-SA)

The files in `public/models/` are derived from **"Dummy Rabbit R1"** by **LargeGlassOfMilk** (https://www.thingiverse.com/thing:6436363), licensed under the **Creative Commons Attribution-ShareAlike** license. Changes: the original model was split into separate body / wheel / button parts and exported as STL.

These model files — and any further adaptations of them — are distributed under the same CC BY-SA license. The repository's MIT license applies to the source code only, not to these models.

---

## Font License Notice (SIL Open Font License 1.1)

The font files in `device/web/fonts/` (**Inter** by Rasmus Andersson and **IBM Plex Mono** by IBM Corp.) are licensed under the **SIL Open Font License, Version 1.1**.

In summary, under OFL 1.1:
- The Font Software may be used, studied, modified, and redistributed freely as long as it is not sold by itself.
- The Font Software, modified or unmodified, in part or in whole, must be distributed entirely under this license and must not be distributed under any other license.
- The Font Software is provided "AS IS", without warranty of any kind, express or implied.

Full license text: https://openfontlicense.org/open-font-license-official-text/
