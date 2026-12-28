# 030 // A-01 — Audio Carrier
> Curatorial & Publication Kit for `@weitingslowly_030`

---

## 1. 作品編號與規格書（Affinity Designer 海報排版用）

```text
030 // A-01
AUDIO CARRIER — RE-EMBODIED POCKET INSTRUMENT

TYPE        Re-programmed Hardware / Custom Audio OS
HOST        Rabbit R1 (MT6765 · 480×640 TFT · Scroll Wheel + PTT)
SYSTEM      LineageOS 21 · Custom Monochrome WebView Launcher
AUDIO       Local FLAC/MP3 + Wi-Fi-Only Spotify + 8-Band Parametric EQ
CONTROL     1-Click Confirm · 2-Click Back · Hold+Wheel Skip · Hold 0.6s Sleep
INPUT       iPod Wheel Ribbon · Compact Touch Keys · Built-in Dachen Zhuyin
YEAR        2026
AUTHOR      030 by weitingslowly
```

> 若後續想改編號（例如 `030 // M-01` 或 `030 // 04`），只需修改 `src/os/r1OS.js` 開頭的 `OS_BRAND` 常數與 `index.html` 的字標即可同步實機與網頁。

---

## 2. 創作論述（克制、無行銷腔，對齊 `@weitingslowly_030` 語氣）

### 中文短版（適合 IG 貼文）
```text
030 // A-01
把一台過剩的 AI 裝置，清空成只做一件事的音樂載體。

刷掉原生系統，留下滾輪、側鍵與一塊 480×640 的螢幕：
黑白介面、暗房微光、8 段參數 EQ、內建大千注音搜尋。
聽本地音樂時關閉 Wi-Fi，只在開啟 Spotify 時喚醒。

物體重新定義用途，才是它真正的第二次出廠。

#030byweitingslowly #weitingslowly #industrialdesign #hardwarehacking #customos #musicplayer #rabbitr1 #minimalui #objectdesign
```

### 英文短版（可放第二段或國際發表）
```text
030 // A-01 — Audio Carrier.
Stripping an abandoned AI gadget down to a single-purpose pocket music instrument.

Reflashed hardware, custom monochrome OS, tactile scroll-wheel navigation,
8-band parametric EQ, and Wi-Fi-on-demand power policy.
An exercise in hardware re-embodiment.
```

---

## 3. IG `@weitingslowly_030` 輪播圖節奏建議（5–6 張）

| 張數 | 畫面內容 | 拍攝／擷取方式 |
|---|---|---|
| **Slide 1（封面）** | **黑棚 3/4 實機感主圖**（橘殼或透明探索版，螢幕停在 `030 // A-01` 主選單或 `NOW PLAYING` 黑膠模式） | 開啟本機模擬器按 **`G`（作品集模式）** → 選 `3/4` 視角直接截圖，或以黑底實拍真實 R1 |
| **Slide 2（實機證明）** | **真實手握 Rabbit R1 + Nothing Headphone (1) 實拍**（螢幕顯示新版大封面 `NOW PLAYING` 與右側音量光柱） | 暗處自然側光拍攝，讓實機橘殼與純黑 UI 形成高反差 |
| **Slide 3（介面細節拼貼）** | **3 張 480×640 核心 UI 特寫**：`EQUALIZER`（8 段曲線 / 三角控盤）、`SEARCH`（內建大千注音鍵盤）、`ALBUMS`（暗房景深封面） | 模擬器切 `正面` ＋ 按 `G` ＋ 按 `H`（去字卡）截出無雜訊原圖，丟進 Affinity Designer 拼 3 格 |
| **Slide 4（材質／結構實驗）** | **Smoked Clear 透明探索版 `3/4` 與 `背面` 雙圖**（展示內部 PCB、1000mAh 電池、鍍膜鏡頭與橘色滾輪） | 作品集模式切 `透明` 殼 → 截 `3/4` 與 `背面` |
| **Slide 5（規格海報收尾）** | **純黑底白字＋一抹 `030` 鈷藍點光** 的 `030 // A-01` 技術規格書（使用第 1 節文字） | 直接以 Affinity Designer 排版，對齊 `@weitingslowly_030` 既往的 `030` / `G-01` 實驗室海報風格 |

---

## 4. 15 秒 IG Reels 錄影腳本（直接使用內建「作品集模式」）

1. **0–3s（開機儀式）**：打開 `http://127.0.0.1:5173/` → 按 **`G`** 進作品集模式 → 按 **`H`** 隱藏字卡 → 重新整理捕捉 1.15 秒的 **`030 // A-01` 鈷藍光學對焦開機畫面**。
2. **3–7s（黑棚緩轉）**：按 **`R`** 開啟 60fps **自動緩轉（Turntable）**，同時用方向鍵輕轉滾輪展示 6 個 `030` 暗房背景（穿孔環、充氣曲面、聲波柱、單燈旋鈕）與滾輪實體轉動。
3. **7–11s（切進音樂＋EQ）**：進入 `NOW PLAYING` 點封面切換黑膠轉盤，再點右下角 `· EQ` 拉動 8 段曲線，切到透明探索版（`clear`）轉動一圈。
4. **11–15s（切換實機鏡頭）**：剪接 4 秒真實手持 Rabbit R1 轉實體滾輪、滑出右側音量條與戴上 Nothing Headphone (1) 聽歌的實拍收尾，畫面落版 `030 // A-01`。
