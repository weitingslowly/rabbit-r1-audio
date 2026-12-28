# Rabbit R1 自製音樂播放器 OS — 專案狀況文件

最後更新：2026-12-23  
工作目錄：`/Users/weitingslowly/Desktop/01_weiting/01_proj/r1_rebuild`  
前序交接文件：`/Users/weitingslowly/Downloads/R1_custom_OS_handoff.md`

---

## 1. 總體進度總覽

| 關卡 / 項目 | 內容 | 目前狀態 |
| --- | --- | --- |
| **額外｜3D 互動模擬器** | 1:1 真實 CAD 模型 + Sudo SP-01 風格音樂 OS 動態網頁 | **已完成**（可本機執行與試用） |
| **關卡 1｜底層與 ADB** | 刷 AOSP 13 `userdebug`、Mac 端獨立 `platform-tools`、取得 `adb` / `root` | **完成**（2026-12-23）：adb 已授權、`adb root` 成功，`wm density 180` 已套用。解法見 HANDOFF.md 第 6 節 |
| **關卡 2｜硬體基準測試** | 藍牙播放穩定度、`getevent` 鍵碼、基準耗電 | 進行中 |
| **關卡 3｜最小自製 App** | Android 自製啟動器、滾輪／PTT 控制、藍牙播本地音樂 | 未開始（UI/UX 方向已在模擬器定案） |
| **關卡 4｜接 Spotify** | 官方 Spotify App + App Remote SDK | 未開始 |
| **關卡 5｜Wi-Fi 自動開關** | 本地關 Wi-Fi、進 Spotify 開、離開延遲關閉（`svc wifi`） | 未開始（邏輯已在模擬器驗證） |
| **關卡 6｜實測續航與精修** | 實機續航測試與最終 UI 調校 | 未開始 |

---

## 2. 已完成項目

### 2.1 Rabbit R1 Music OS 3D 互動網頁模擬器
已建立完整的本機動態網頁模擬器，用來在實機開發前驗證操作流程與介面美學。

- **技術架構**：Vite 6 + Three.js（`STLLoader`、`toCreasedNormals`、`RoomEnvironment`）+ Web Audio API。
- **1:1 真實 CAD 3D 硬體模型**：
  - 由使用者提供的 `RabbitR1Body.3mf` 直接萃取並匯出三件 STL 零件至 `public/models/`：
    - `body.stl`（78×78×13 mm 主機殼，含左側螢幕槽、右上鏡頭窗、中右滾輪貫穿槽、左側 USB-C 孔與背面喇叭凹槽）
    - `wheel.stl`（`Knobb.stl`，中右同色亮面橘色滾筒，支援滑鼠滾輪／拖曳／鍵盤旋轉）
    - `button.stl`（`RabbitR1Button.stl`，右側與滾輪同軸的霧灰圓形 PTT 鍵，支援壓下動畫與短按／長按／雙擊）
  - 左側滿版黑玻璃內嵌 480×640（3:4）高解析即時畫布，支援直接點擊 3D 螢幕觸控、上下滑動與右滑返回。
- **Sudo SP-01 風格 UI/UX**（參考 `https://sudo.music/`）：
  - **純黑高對比單色視覺**：`#000000` 底、`#FFFFFF` 主字、極細分隔線、去卡片化無干擾閱讀。
  - **Home 主選單**：左側拉寬字距全大寫選單（`LOCAL MUSIC` / `SPOTIFY` / `ALBUMS` / `SONGS` / `BLUETOOTH` / `SETTINGS` / `NOW PLAYING`）搭配純白圓點 `•` 焦點；右側透出當前專輯封面漸層暗角。
  - **清單與專輯／歌單頁**：封面 Header + 曲目列表，滾輪焦點採用 SP-01 標誌性的**滿版純白反白條（黑字）**。
  - **Now Playing 播放頁**：封面主色克制放射狀微光、左右分欄 Hero、無圓鈕極細進度條、中央純白實心圓播放鍵、底部極簡藍牙裝置與音訊規格列。
- **完整硬體與電源策略模擬**：
  - 本地音樂播放（內建 Web Audio 示範曲目，並支援點擊或拖放匯入 Mac 本機 `.mp3` / `.flac` / `.wav` 實播）。
  - Spotify 進入自動觸發 `svc wifi enable` 喚醒連線；離開後自動倒數（可設 `5s / 15s / 30s`）執行 `svc wifi disable`。
  - 藍牙耳機連線／切換編碼與斷線靜音提醒、口袋熄屏省電模式（Pocket Mode）、即時 mA 耗電／預估續航、右側 `adb / getevent` 即時事件流。
- **啟動方式**：
  ```bash
  cd /Users/weitingslowly/Desktop/01_weiting/01_proj/r1_rebuild
  npm run dev
  # 瀏覽器開啟 http://127.0.0.1:5173/
  ```

### 2.2 Mac 端隔離式 ADB 工具與硬體辨識
- 遵守「不動既有系統環境」原則，已下載官方 macOS `platform-tools` 放於專案內獨立目錄：`tools/platform-tools/`（不寫入系統 PATH）。
- 已透過 `ioreg` 確認 Mac 可穩定辨識該台 Rabbit R1（免驅動）：
  - 序號：`919109A5T160057101E8`
  - Vendor ID：`0x0E8D`（MediaTek）
  - 傳輸速率：480 Mbps（確認 USB-C 線材具備完整資料傳輸功能）

---

## 3. 目前卡點與根因分析（2026-12-23）

### 問題現象
- R1 已成功刷入 `r1_escape` AOSP 13 `userdebug` 並進入系統，但在 Mac（與先前 Windows）執行 `adb devices` 清單皆為空。
- 透過 Mac 底層 USB 描述符檢查：
  - 預設連線為 `PID 0x2008`（僅暴露 `06/01/01` MTP 介面）。
  - 切換 USB 網路共用時為 `PID 0x2004`（僅暴露 `E0/01/03` RNDIS 介面）。
  - **尚未出現 `0xFF/0x42/0x01` ADB 介面**，根本原因為 R1 系統內的 `USB debugging` 尚未開啟。

### 實機排查實測紀錄
1. 已於 R1 開啟 `Developer options`（`Use developer options` 開關已為 ON）。
2. 已於 `Settings → Display → Display size and text` 將字體與顯示大小調至最小。
3. 確認實機內建「自動旋轉」對 Settings 無效，且該 AOSP 13 映像檔 Settings 無內建搜尋列。
4. 透過 OTG 外接滑鼠與鍵盤實測：
   - 滑鼠游標可正常點擊，但停在 `Use developer options` 區域無法滾動出其他項目。
   - 鍵盤按 `Tab` 焦點依序為：`1: UDO` → `2: MEMORY` → `3: BUG` → `4: CAPTURE SYSTEM` → `5: 跳回 UDO`，但畫面停在頂端不會自動捲動。
   - **重要硬體發現**：鍵盤按下 `↓` 方向鍵會觸發**音量控制**，證實 R1 原廠 `/vendor/usr/keylayout` 將方向鍵上下映射為音量鍵（與滾輪行為一致）。

### 已確認根因
AOSP 13 Settings 的 Material You 超大折疊標題（`CollapsingToolbarLayout`）＋ 獨立開關列（`Use developer options`）＋ 底部三鍵導覽列（`◀ ● ■`），在 R1 的 480×640 小螢幕上總高度已超過畫面高度，導致下方實際裝載 `USB debugging` 的 `RecyclerView` 清單被擠出畫面外（可視高度為 0px），手指與滑鼠都無法直接對該清單進行捲動。

---

## 4. 下一步行動計畫

### Step 1：解除 `Developer options` 畫面遮擋並開啟 `USB debugging`（擇一執行）
- **方案 A（最推薦，100% 破局）**：在 R1 安裝強制橫屏 App（如 Rotation Control / 開源強制旋轉 APK），將系統強制鎖定為 **Landscape（640×480）**。Android 13 在橫屏下會自動關閉 Material You 大標題，即可順利捲動並打開 **`USB debugging`**（及 `Rooted debugging`）。
- **方案 B（免裝 App 先試）**：
  1. 進 `Settings → System → Gestures → System navigation` 改為 **Gesture navigation**，拿掉底部 96px 三鍵導覽列，讓下方清單露出後再以滑鼠按住往上拖曳。
  2. 或接鍵盤於 `Developer options` 先按 2 次 `Tab` 再按未被劫持的 **`Page Down`（`PgDn`）** 翻頁。

### Step 2：接回 Mac 打通 ADB 並立即修正 DPI（關卡 1 收尾）
開啟 `USB debugging` 並將 USB 模式切回 File transfer / No data transfer，接上 Mac 後在 R1 點 **Allow USB debugging**：

```bash
ADB=/Users/weitingslowly/Desktop/01_weiting/01_proj/r1_rebuild/tools/platform-tools/adb

$ADB devices -l
$ADB root
$ADB shell whoami           # 確認顯示 root
$ADB shell wm density 180   # 永久縮小系統顯示密度，之後即可移除強制橫屏 App
```

### Step 3：進入關卡 2 實機硬體驗證
1. **藍牙驗證（關鍵 Go/No-Go）**：配對藍牙耳機、播放音訊，確認連線與音質穩定。
2. **實體鍵碼抓取**：執行 `$ADB shell getevent -l`，記錄滾輪與側邊 PTT 鍵的實際 Linux event code 與 keycode。
3. **耗電基準量測**：充滿電連續播放並記錄每小時掉電率，搭配 `$ADB shell dumpsys batterystats`。
4. **Windows 環境還原提醒**：確認藍牙測試通過、不再需要 mtkclient 救磚後，於 Razer Windows 依序解除安裝 MediaTek SP Driver → 重新開啟「記憶體完整性」→ 重開機（詳見原交接文件）。

---

## 5. 專案檔案結構

```text
/Users/weitingslowly/Desktop/01_weiting/01_proj/r1_rebuild/
├── STATUS.md                   # 本狀況文件
├── README.md                   # 3D 模擬器啟動與功能說明
├── index.html                  # 模擬器頁面骨架與右側硬體控制台
├── package.json                # Vite + Three.js 專案設定
├── public/
│   └── models/
│       ├── body.stl            # 由 RabbitR1Body.3mf 萃取出之實機外殼 CAD
│       ├── wheel.stl           # 由 RabbitR1Body.3mf 萃取出之滾輪 CAD
│       └── button.stl          # 由 RabbitR1Body.3mf 萃取出之 PTT 鍵 CAD
├── src/
│   ├── main.js                 # 主程式入口、快捷鍵、本機匯入與遙測同步
│   ├── style.css               # 工作室介面樣式
│   ├── data/
│   │   └── library.js          # 本地曲庫、Spotify 歌單、現代主義封面產生器
│   ├── audio/
│   │   └── synthEngine.js      # Web Audio 合成播放、本機音檔播放與機械音效
│   ├── os/
│   │   ├── r1OS.js             # 音樂 OS 狀態機、Wi-Fi 自動開關、省電估算
│   │   └── screenRenderer.js   # 480×640 Sudo SP-01 風格畫布與觸控判定
│   └── scene/
│       ├── r1Model.js          # Rabbit R1 3D 模型組裝與動畫控制
│       └── studioScene.js      # Three.js 攝影棚燈光、鏡頭預設與 3D 射線互動
└── tools/
    └── platform-tools/         # 獨立隔離之 macOS adb / fastboot 工具
```
