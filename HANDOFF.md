# Rabbit R1 自製音樂播放器 OS：交接文件

最後更新：2026-12-23
進度截止點：**2026-12-23 第 1 關完成**，Mac 上 adb 已連線並取得 root，`wm density 180` 已套用。下一步是第 2 關（見第 6、8 節）

---

## 0. 給接手者（含 Claude Code）的快速說明

### 這個資料夾

`/Users/weitingslowly/Desktop/01_weiting/01_proj/r1_rebuild`

| 路徑 | 內容 |
| --- | --- |
| `HANDOFF.md` | 本文件 |
| `tools/platform-tools/` | Mac 版 adb、fastboot（已下載，未加進系統 PATH） |
| `index.html`、`src/`、`package.json` | 3D 互動模擬器（Vite + three.js）：`npm install` → `npm run dev` → `http://localhost:5173` |
| `onlyForClaude/` | 免安裝版 3D 模擬器，直接用瀏覽器開 `index.html`；介面設計從 `js/skin-mono.js` 改起 |

兩個模擬器都是在沒有實機時預演介面與操作邏輯用的（本地／Spotify 模式、Wi-Fi 自動開關、PTT 行為、口袋熄屏），**不會裝到 R1 上**。真機要確認的事項記在 `onlyForClaude/README.md` 最後一段。

### 在 Mac 上使用 adb

只對目前這個終端機視窗有效，不改系統 PATH 或 shell 設定檔：

```
cd /Users/weitingslowly/Desktop/01_weiting/01_proj/r1_rebuild
export PATH="$PWD/tools/platform-tools:$PATH"
adb devices
```

Mac 不需要驅動。如果 Mac 上 `adb devices` 也是空的，問題就不在 Windows 驅動，要檢查 R1 的「USB 偵錯」是否開啟，以及 USB 線能不能傳資料。

### 工作規則（使用者要求）

1. **不要動既有開發與研究環境**：這台 Mac 有 ROS、conda、pixi、Homebrew 等。不要用 Homebrew 或 pip 安裝全域套件，不要改 PATH 或 shell 設定檔。需要工具時，裝在本資料夾的 `tools/` 裡。
2. **不要執行寫入分區的指令**：沒有使用者明確同意，不執行 `fastboot`、mtkclient、`dd`，也不寫入任何分區。第 2 關以後只需要 `adb`。
3. **需要使用者操作實機時先說**：例如轉滾輪、按側邊鍵、配對耳機。
4. **從 0 到 1**：先在真機上把技術路線串通，介面之後再設計。

---

## 1. 專案目標

把 Rabbit R1 改造成「2026 年的 iPod」，方向對標 Sudo music player（SP-01）。

- **只做音樂**：播放本地音樂檔，加上 Spotify。
- **唯一上網用途是 Spotify**，一律連 Wi-Fi 串流，不做離線下載（使用者認為浪費儲存空間）。
- **介面全部自己設計**。
- **用軟體手段把續航拉到最大**。
- **輸出走藍牙**：R1 沒有耳機孔。

### 開發原則：先從 0 到 1

先在真機上把整條技術路線串通，介面醜沒關係，之後再進設計逐步修正。

| 關卡 | 內容 | 狀態 |
| --- | --- | --- |
| 1 | 刷底層：備份、解鎖、刷 AOSP 13、取得 adb/root | **完成**（2026-12-23，Mac） |
| — | 介面預演：3D 互動模擬器 | 已有兩版，見第 0 節 |
| 2 | 測硬體：藍牙配對耳機、`getevent` 抓滾輪與 PTT 鍵、量基準耗電 | 未開始 |
| 3 | 最小 App：開機進自製啟動器，滾輪移動、PTT 確認，藍牙播一首本地 MP3 | 未開始 |
| 4 | 接 Spotify：官方 App + App Remote SDK | 未開始 |
| 5 | Wi-Fi 自動開關（需系統權限或 root，例如 `svc wifi enable`） | 未開始 |
| 6 | 整條串通後實測續航，再進介面設計 | 未開始 |

---

## 2. 研究階段結論（2026-10-21 至 11-04）

### 為什麼要改造

- 原生 rabbitOS 幾乎沒有不可取代的用途；Rabbit 已停產 R1，重心移到 OS3 與 cyberdeck。
- R1 原本就是 Android 13，介面只是一個拿了系統權限的啟動器 App（Android Authority 分析）。

### 評估過的路線

| 路線 | 做法 | 結論 |
| --- | --- | --- |
| A | Android 底層 + 自製啟動器 App | 可行。但原廠 rabbitOS 沒有 adb，必須先刷 r1_escape AOSP 13 |
| B-lite | 修改現成系統映像：移除系統 App、放入啟動器再打包（Pomi、CarrotOS 的做法） | **採用的方向** |
| B | 從原始碼完整編譯精簡 AOSP | 保留為後備。需 x86 Linux、400 GB、64 GB RAM；RZ-760 符合，但 Ubuntu 裝在機械硬碟上 |
| C | 純 Linux（postmarketOS 類） | **放棄**。MT6765 主線核心的藍牙、Wi-Fi、待機、電量計都不能用 |

### 底層選 Android 13、不選 Android 14 GSI 的原因

R1 原廠就是 Android 13，系統與 vendor 驅動是原配，藍牙最可能穩定。CarrotOS 雖然證明 Android 14 GSI 能跑，但沒有交代藍牙與續航。

### 續航策略

1. **螢幕**：R1 是 TFT LCD，不是 OLED，深色畫面**不省電**；省電要靠低亮度、播放時關螢幕。
2. **無線電**：本地模式只開藍牙、Wi-Fi 關；進 Spotify 自動開 Wi-Fi，離開或暫停一段時間後自動關。拔掉 SIM。
3. **本地播放自己做**：用 Android Media3 直接播檔案。
4. **系統精簡**：移除相機、撥號、簡訊、Rabbit 原有服務等。
5. **待機**：用 `dumpsys batterystats` 找出阻止休眠的程式。

### 已知的硬體限制

- 電池 1,000 mAh／3.85 Wh，標稱 3.85V、充電上限 4.4V（高壓電芯），型號 C1525A1-PT304747，電芯 48×48×4 mm。可換同規格新電池，空間上幾乎不可能換更大的。
- 儲存 128 GB，**沒有 microSD 槽**，無法擴充。
- 沒有耳機孔；USB-C 數位音訊輸出（USB DAC）是否可用，待實測。

### 參考專案

| 專案 | 用途 | 授權 |
| --- | --- | --- |
| Pomi（sidmohan0/pomi） | 螢幕實測規格、介面設計規格書、ui-lab 瀏覽器原型、啟動器架構 | Apache-2.0，可參考與改用 |
| CarrotOS（khalifa007） | 單一 App kiosk 架構、精簡約 30 個系統套件、原廠 RIL 當機的修正 | 無授權條款、編譯腳本未公開，只能參考 |
| ClassiPod、iPod Classic Launcher | iPod 式介面與滾輪互動 | 開源 |

### Pomi 實測的 R1 螢幕與按鍵規格

| 項目 | 數值 |
| --- | --- |
| 解析度 | 480 × 640 px（直向 3:4，不是正方形） |
| 螢幕 | 2.88 吋 TFT LCD，60 Hz，無瀏海 |
| Android 密度 | 320 dpi，1 dp = 2 px |
| 設計用邏輯尺寸 | 240 × 320 dp |
| 安全邊距 | 四周 12–14 dp |
| 觸控目標 | 主要控制項至少 48 dp |
| 滾輪 | 送出 `KEYCODE_VOLUME_UP／DOWN`，一格一格的離散事件 |
| PTT 鍵 | 代碼因韌體而異，Pomi 同時監聽 `STEM_PRIMARY`、`HEADSETHOOK`、`ASSIST`、`VOICE_ASSIST` |

**設計上的含意**：滾輪就是音量鍵，可以照 iPod 的做法，在選單畫面當上下選擇，在播放畫面當音量。

---

## 3. 已定案的技術決策

| 項目 | 決定 | 原因 |
| --- | --- | --- |
| 系統路線 | Android 底層 + 自製啟動器（B-lite） | 見第 2 節 |
| 系統映像 | r1_escape 的 AOSP 13 userdebug（含 GMS） | 與原廠驅動相配；userdebug 可直接 `adb root` |
| 底層 | 官方 rabbitOS v0.8.293 的 boot、vbmeta、super | R1 原本是 2.3.1，只刷 system 會卡在橘色警告畫面 |
| 電源策略 | 本地模式只開藍牙；進 Spotify 才開 Wi-Fi | 使用者否決 Spotify 離線下載 |
| 刷機電腦 | Razer Blade 15（Windows） | 使用者選擇；Mac 為開發機，RZ-760（Ubuntu）為路線 B 後備 |
| 環境隔離 | 不動既有開發與研究環境 | 使用者明確要求，見第 6 節 |

---

## 4. 這台 R1 的硬體資訊

| 項目 | 值 |
| --- | --- |
| 原廠系統 | rabbitOS 2.3.1（20260909.0，build 135282E） |
| 晶片 | MediaTek MT6765（Helio P35），HW code 0x766 |
| 安全狀態 | SBC／SLA／DAA 皆為 False（mtkclient 可直接讀寫） |
| 儲存 | eMMC，USER 區約 125 GB |
| 序號 | 919109A5T160057101E8 |
| 分區配置 | A/B 雙槽；super 為 8,792,064,000 bytes |
| 刷機前使用的槽 | slot B |
| bootloader | k65v1_64_bsp-8930a2237-20250905131124 |

官方 0.8.293 的 super 只有 `_a` 有內容，所以**必須從 slot A 開機**。

Rabbit 公開的韌體只到 v0.8.293，**沒有 2.3.1 可下載**。自己的完整備份是唯一能回到 2.3.1 的檔案。

---

## 5. 已完成的流程（實際執行過的指令）

所有操作在 Razer 的 PowerShell 進行，工作資料夾 `C:\r1`。

### 5.1 環境準備

- conda 獨立環境 `r1`（Python 3.11）：`conda create -n r1 python=3.11 -y`
- mtkclient：`C:\r1\r1_escape\mtkclient`（AgentFabulous 版），套件只裝在 `r1` 環境
- adb／fastboot：`C:\r1\platform-tools`，**不加進系統 PATH**，每開一個新視窗執行一次：
  ```
  $env:Path = "C:\r1\platform-tools;" + $env:Path
  ```
- 系統映像：`C:\r1\r1_escape\system.img`（3,395,182,592 bytes，由 releases 20240605 的 system.img.xz 解壓）
- 官方韌體：`C:\r1\stock_0.8.293`
- 沒有使用 winget、Chocolatey，也沒有執行 r1_escape 的 `r1.ps1`

### 5.2 Windows 驅動問題

1. MediaTek SP Driver 的 `usb2ser.sys` 被 Windows 11「記憶體完整性」擋下，COM 埠打不開。
2. **處理方式：暫時關閉記憶體完整性**（Windows 安全性 → 裝置安全性 → 核心隔離詳細資料）。
3. fastbootd 需要在裝置管理員手動指定「Android Bootloader Interface」驅動。
4. mtkclient 在 Windows 要加 `--serialport`；先執行指令、看到等待訊息後才插 R1。

### 5.3 完整備份

```
python mtk rl C:\r1\r1_full_backup --skip userdata --serialport
```

- 位置：`C:\r1\r1_full_backup`，共 48 個 `.bin` 檔
- 已核對：super.bin、md1img、vendor_boot、nvram、nvdata、otp 等大小與分區表一致
- **待辦：確認是否已異地保存**（例如外接硬碟或雲端）

### 5.4 解鎖

```
python mtk r frp frp.bin --serialport
python -c "p='frp.bin'; b=bytearray(open(p,'rb').read()); b[-1]=1 if b[-1]==0 else b[-1]; open(p,'wb').write(b)"
python mtk w frp frp.bin --serialport
cd ..
python mtkbootcmd.py FASTBOOT
fastboot flashing unlock
```

結果：`unlocked: yes`。

### 5.5 刷官方 0.8.293 底層

```
fastboot set_active a
$s="C:\r1\stock_0.8.293"
fastboot flash boot_a $s\boot.img
fastboot flash boot_b $s\boot.img
fastboot --disable-verity --disable-verification flash vbmeta_a $s\vbmeta.img
fastboot --disable-verity --disable-verification flash vbmeta_b $s\vbmeta.img
fastboot --disable-verity --disable-verification flash vbmeta_system_a $s\vbmeta_system.img
fastboot --disable-verity --disable-verification flash vbmeta_system_b $s\vbmeta_system.img
fastboot --disable-verity --disable-verification flash vbmeta_vendor_a $s\vbmeta_vendor.img
fastboot --disable-verity --disable-verification flash vbmeta_vendor_b $s\vbmeta_vendor.img
fastboot reboot fastboot
fastboot flash super $s\super.img
fastboot reboot bootloader
fastboot -w
fastboot reboot
```

結果：開進 rabbitOS 0.8.293 初始設定畫面，底層確認可用。

### 5.6 換上 AOSP 13

1. 在 0.8.293 設定畫面長按無法關機，**快速連按側邊鍵 8 次**才關機（Rabbit 官方說明）。
2. `python mtkbootcmd.py FASTBOOT` 進 fastboot。
3. 重刷 boot_a／b 和 vbmeta_a／b（同 5.5 前四行）。
4. `fastboot reboot fastboot`，確認 `is-userspace: yes`、`current-slot: a`。
5. `fastboot flash system_a C:\r1\r1_escape\system.img`（自動 resize，13 段全 OKAY，約 194 秒）。
   - 輸出中的 `Invalid sparse file format at header magic` 不是錯誤。
6. `fastboot reboot bootloader` → `fastboot -w` → `fastboot reboot`。

結果：進入 Android 設定精靈「Hi / Start」，系統、觸控、充電都正常。

---

## 6. 目前狀態與未解問題

### 已解決：adb 連線（2026-12-23，Mac）

**根因**：在 480×640、密度 272 的設定下，「開發人員選項」頁的大標題加上「使用開發人員選項」開關卡片佔滿整個畫面，下方清單被推到螢幕外。手指拖曳、滑鼠滾輪、Tab 都捲不動，鍵盤的 ↑↓ 又被 R1 改成音量鍵。「系統操作機制」頁也有同樣問題。r1_escape issue #16、#76 有人回報過一模一樣的狀況。

**實際有效的解法**：TalkBack 加上**手指**操作。滑鼠在 TalkBack 下只有泡泡音，不好用。
1. 設定 → 無障礙 → TalkBack → 開啟。
2. 單指往右撥＝下一項，在螢幕任何地方點兩下＝打開綠框框住的項目。
3. 進「開發人員選項」後一直往右撥，焦點會進到清單並自動捲動，撥到「USB 偵錯」後點兩下 → 確定。
4. 接 Mac 後在 R1 按「允許」，接著用 adb 關掉 TalkBack（見下）。

**連上後執行過的指令**：
```
adb root                                    # whoami → root（userdebug、ro.debuggable=1）
adb shell settings delete secure enabled_accessibility_services
adb shell settings put secure accessibility_enabled 0   # 關掉 TalkBack
adb shell wm density 180                    # 原本 override 272，實體 320
```
`adb_enabled=1` 已確認會保留。之後若 R1 被重設，重複上面的 TalkBack 步驟即可。

**沒用的方法**（不要再試）：滑鼠滾輪、拖曳大標題、Tab、TalkBack 配滑鼠、鍵盤 `Alt + →`（使用者的 OTG 鍵盤操作時卡住）。Play 商店也不能用，因為 Play Protect 認證失敗。

### 待還原的系統設定（重要）

| 項目 | 現況 | 何時還原 |
| --- | --- | --- |
| Windows「記憶體完整性」 | **關閉中** | 藍牙測試通過、確定不需要用備份還原後 |
| MediaTek SP Driver | 已安裝 | 同上，從「已安裝的應用程式」解除安裝 |
| conda 環境 `r1` | 存在 | 專案結束後 `conda env remove -n r1` |

還原順序：先解除安裝 MediaTek SP Driver，再開啟記憶體完整性，最後重開機。

---

## 7. 救援方式

| 情境 | 做法 |
| --- | --- |
| AOSP 開不了機，但能進 fastboot | 重做 5.5 與 5.6 |
| 想回到原本的 2.3.1 | 記憶體完整性須為關閉 → `python mtk wl C:\r1\r1_full_backup --serialport`（可能需 20 分鐘到數小時） |
| 進不了 fastboot | 先執行 `python mtkbootcmd.py FASTBOOT`，再插線或讓 R1 重開；Preloader 在 ROM 內，軟體弄不壞 |
| 強制關機 | 快速連按側邊鍵 8 次 |

**絕對不要做的事**：刷 preloader、lk、tee 等開機鏈分區。已知失敗案例（JackRabbit-OS issue #16）是 2.3.1 機器把整組 0.8.293 全部刷入，導致 dm-verity corruption、無法開機。

---

## 8. 下一步（第 2 關）

1. ~~在 Mac 上解決 adb 連線，取得 root~~（2026-12-23 完成）
2. ~~`adb shell wm density 180`~~（2026-12-23 完成）
3. **藍牙**：配對耳機、播放音樂、確認穩定。這一關失敗，整個計畫要重新評估。
   - **2026-12-23 結果：r1_escape AOSP 13 映像的藍牙音訊無法使用**（社群 issue #3、#69 也是同樣狀況，至今未修）。
   - 第一層問題：系統沒有設定 `bluetooth.profile.*.enabled`，A2DP 服務根本沒啟動。用 `setprop bluetooth.profile.a2dp.source.enabled true`（加上 avrcp.target、hfp.ag 等）再重啟藍牙程序後，A2DP 能連上（AirPods，AAC 44.1k）。但這是暫時設定，重開機就失效。
   - 第二層問題（無法在執行中修）：GSI 的 AOSP 藍牙程式用 `android.hardware.bluetooth.audio@2.1` 開啟通道（startSession 成功），但 MediaTek 音訊 HAL 的 `BTAudioHalDeviceProxy` 一直回報 `A2DP_SOFTWARE_ENCODING_DATAPATH is not ready`，所以音訊策略回 `-22`，AirPods 不會出現在輸出裝置裡，聲音只走喇叭。推測是 MTK 自家 `vendor.mediatek...bluetooth.audio@2.2` 和 AOSP 2.1 的通道對不上。
   - 社群解法：改刷 LineageOS 21 GSI（Android 14，issue #3、#69、#80），藍牙可用。CipherOS（Android 16）藍牙也能用，但換了核心後側邊鍵完全沒反應，不適合本專案。
   - 測試工具：R1 上已用 adb 裝好 VLC 3.7.2（官方 APK，SHA-256 已驗證），並授予所有檔案存取權。測試音檔在 `/sdcard/Music/r1_test.m4a`。
4. ~~**按鍵**：`adb shell getevent -l`~~（2026-12-23 完成，和 Pomi 的規格不同）：
   - 滾輪：`/dev/input/event2` `och1970_holl_key`（霍爾感測器），往上 `KEY_UP`(103)、往下 `KEY_DOWN`(108)，一格一對按下／放開（<3 ms）。Generic.kl 對應為 `DPAD_UP/DOWN`，但實際操作會跳出音量條，表示框架裡有別的元件把它轉成音量，第 3 關要查是哪個。偶爾一格會多算一次，需要防抖。
   - 側邊鍵：`/dev/input/event0` `mtk-kpd` `KEY_POWER`(116) → Android `POWER`，**一般 App 收不到**。計畫：用 root 放 `/data/system/devices/keylayout/mtk-kpd.kl` 改對應（未驗證，不需寫入分區）。
   - 實測時間：短按約 0.19 秒，使用者說的「按住 2 秒」記到 0.88 秒，雙擊間隔約 0.1 秒。
   - 其他輸入：`mtk-pmic-keys`(POWER)、`mt63xx-accdet Headset`、`mtk-tpd`(觸控)。
5. **耗電基準**：充滿電、連續播放，記錄每小時掉電；搭配 `adb shell dumpsys batterystats`。
6. 順便確認：Wi-Fi 是否支援 5 GHz（資料來源不一致）、USB-C 數位音訊輸出是否可用。
7. 藍牙確認後，還原第 6 節的系統設定。

### 之後關卡仍待查證的事

- Spotify App Remote SDK 能否讀取歌單清單（不能的話要搭配 Web API）。
- 2026 年 2 月起，Spotify 開發者 App 擁有者須為 Premium，且每個 App 只能授權 5 位使用者。
- Android 10 之後一般 App 不能自行開關 Wi-Fi，需系統權限或 root。

---

## 9. 相關檔案與連結

- 刷機步驟文件（Claude Docs）：https://claude.ai/artifact/GSNBnv7e5HXGQN6Rbrg7bA
- 介面雛形 v0.1（流程與 Wi-Fi 切換邏輯，供第 3 關參考）：https://claude.ai/artifact/6HTfv25GdmGojXWmD9vCPU
- r1_escape：https://github.com/RabbitHoleEscapeR1/r1_escape
- AgentFabulous/mtkclient：https://github.com/AgentFabulous/mtkclient
- TurboTheTurtle R1 韌體指南：https://github.com/TurboTheTurtle/rabbit-r1-firmware
- 官方韌體 v0.8.293：https://github.com/rabbit-hmi-oss/firmware/releases/tag/v0.8.293
- 官方刷機工具：https://rabbit-hmi-oss.github.io/flashing/
- 失敗案例：https://github.com/ReSono-Labs/JackRabbit-OS/issues/16
- Pomi：https://github.com/sidmohan0/pomi
- CarrotOS：https://github.com/khalifa007/carrotOS
- CipherOS 的 R1 device tree（路線 B 起點）：https://gitea.com/techyminati/device_rabbit_r1
- Rabbit 官方操作說明（連按 8 次關機）：https://www.rabbit.tech/support/article/use-rabbit-r1

---

## 進度更新 2026-12-23 18:20（Claude Code）

- **系統**：已刷 LineageOS 21 GSI（`tools/gsi_lineage21/`，只動 system_a，並已 wipe data）。藍牙 A2DP 實測輸出到 AirPods，AAC 44.1k。
- **播放器 App**：放在 `device/`。
  - Antigravity 寫的 `src/` 程式碼直接打包進 WebView 桌面 App。
  - 打包：`device/build.sh`，不用 Gradle，工具都在 `tools/`。
  - 刷機後重新設定：`device/setup_r1.sh`。
- **R1 目前的狀態**：
  - 播放器是 Device Owner 加 Lock Task，也就是專用裝置鎖定。
  - 播放器同時裝成 `/system/priv-app/R1Audio` 系統 App，具有 BLUETOOTH_PRIVILEGED、REBOOT 權限。
  - `hidden_api_policy=1`。
  - 停用了 `com.android.launcher3`（會造成無限重啟、螢幕閃爍）和 `org.lineageos.eleven`（會當掉）。
  - 補上了 `/system/etc/permissions/r1-device-admin.xml`，因為這個 GSI 缺少 device_admin feature。
  - 按鍵重新對應的 kl 檔放在 `/data/system/devices/keylayout/`。
- **從 Mac 解鎖或重新上鎖**：`adb shell am broadcast -a com.r1.audio.UNLOCK -p com.r1.audio`（上鎖把 `UNLOCK` 改成 `LOCK`）。
- **按鍵**：按一下 = 進入、快速按兩下 = 返回、長按 = Now Playing／切換滾輪模式。
- **除錯**：`device/cdp.mjs` 透過 WebView devtools 讀取介面狀態並擷取畫面。R1 的 screencap 永遠是黑畫面，所以用這個代替。
- **待辦**：
  - 把使用者的音樂傳進 `/sdcard/Music`。
  - 實測關機。
  - 實測配對新耳機。
  - Spotify。
  - Wi-Fi 自動開關（Device Owner 已可呼叫 `setWifiEnabled`）。
  - 量測耗電。
