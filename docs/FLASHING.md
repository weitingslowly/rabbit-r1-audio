# Flashing LineageOS 21 GSI onto Rabbit R1

> **Warning**: Flashing custom firmware wipes all device data, carries a risk of bricking, and may void your hardware warranty. This project is **not affiliated with Rabbit Inc.** — "Rabbit R1" is used strictly to describe the target hardware.

This guide reproduces the tested flashing workflow used to install **AndyCGYan's unofficial LineageOS 21 GSI (Android 14, vanilla)** on a MediaTek MT6765 Rabbit R1.

---

## Prerequisites & Environment Notes

- **Isolate your tooling**: Keep `mtkclient`, `platform-tools`, and Python environments inside dedicated folders rather than modifying global `PATH` or shell profiles.
- **Required upstream downloads** (do not redistribute firmware or images):
  1. **mtkclient** (`bkerler/mtkclient`, or the `AgentFabulous` fork) in an isolated Python/conda environment.
  2. **r1_escape** (`RabbitHoleEscapeR1`) — specifically `mtkbootcmd.py` for entering fastboot mode.
  3. **Stock rabbitOS v0.8.293 base images** (`boot.img`, `vbmeta*.img`, `super.img`).
  4. **LineageOS 21 GSI**: AndyCGYan's `andyyan-gsi` on SourceForge (`lineage-21-pre-qpr2-light` → `lineage-21.0-20261219-UNOFFICIAL-gsi_arm64_vN.img.gz`, extracted to `.img`). `vN` denotes vanilla (no GApps, no built-in `su`).
  5. **Android SDK Platform-Tools** (`adb`, `fastboot`).
- **Windows driver note (Memory Integrity)**: MediaTek's `usb2ser.sys` driver is blocked by Windows Core Isolation / Memory Integrity. If you temporarily disable Memory Integrity during flashing on Windows, **make sure to restore it afterward**: uninstall the MediaTek SP Driver, re-enable Memory Integrity, and reboot.

---

## 1. Full Partition Backup (Mandatory)

Back up all device partitions before modifying anything:

```bash
python mtk rl <backup_dir> --skip userdata --serialport
```

- Captures all 48 partitions (`super` is ~8.8 GB).
- **Why this is critical**: Factory units shipping with rabbitOS **2.3.1** cannot reliably downgrade to the publicly released **v0.8.293** full image without hitting dm-verity corruption (`ReSono-Labs/JackRabbit-OS` issue #16). Your backup is the only way back to stock 2.3.1.
- **Privacy warning**: Partition backups contain `nvram` / `nvdata` (device IMEI and RF calibration data). **Never upload or share your backups.**

---

## 2. Unlock the Bootloader (FRP Flag Method)

```bash
python mtk r frp frp.bin --serialport
# Edit the last byte of frp.bin from 0x00 to 0x01
python mtk w frp frp.bin --serialport

# Start mtkbootcmd.py FIRST, then plug in the powered-off R1
python mtkbootcmd.py FASTBOOT

fastboot flashing unlock
```

---

## 3. Flash Stock v0.8.293 Base Layer

Flashing a GSI directly over mismatched vendor partitions causes the device to hang on the orange unlock warning screen. Flash the stock v0.8.293 base layer onto **slot A** first:

```bash
fastboot set_active a
fastboot flash boot_a  <stock_dir>/boot.img
fastboot flash boot_b  <stock_dir>/boot.img
fastboot --disable-verity --disable-verification flash vbmeta_a        <stock_dir>/vbmeta.img
fastboot --disable-verity --disable-verification flash vbmeta_b        <stock_dir>/vbmeta.img
fastboot --disable-verity --disable-verification flash vbmeta_system_a <stock_dir>/vbmeta_system.img
fastboot --disable-verity --disable-verification flash vbmeta_system_b <stock_dir>/vbmeta_system.img
fastboot --disable-verity --disable-verification flash vbmeta_vendor_a <stock_dir>/vbmeta_vendor.img
fastboot --disable-verity --disable-verification flash vbmeta_vendor_b <stock_dir>/vbmeta_vendor.img

fastboot reboot fastboot
fastboot flash super <stock_dir>/super.img

fastboot reboot bootloader
fastboot -w
fastboot reboot
```

- Stock v0.8.293 `super` only populates slot `_a` — always keep `slot a` active.
- **Never flash** `preloader`, `lk`, `tee`, or other bootloader chain partitions.

---

## 4. Flash LineageOS 21 GSI to `system_a`

```bash
fastboot reboot fastboot            # Enter fastbootd (confirm is-userspace: yes, current-slot: a)
fastboot flash system_a <gsi>.img   # Automatically resizes dynamic partition
fastboot reboot bootloader
fastboot -w
fastboot reboot
```

- The console notice `Invalid sparse file format at header magic` is expected for raw GSI images and is not an error.
- Only `system_a` is replaced; the vendor/boot base layer from step 3 stays intact.

---

## 5. Enabling USB Debugging on the 480×640 Screen

On the R1's compact `480×640` display, Android's large **Developer Options** header pushes the option list off-screen so normal touch scrolling cannot reach **USB debugging** (a known issue tracked in `r1_escape` #16 and #76).

### Working Method: TalkBack + Single-Finger Swipe
1. Enable Developer Options: **Settings → About phone → tap Build number 7 times**.
2. Go to **Settings → Accessibility → TalkBack** and turn it on.
3. Open **Settings → System → Developer options**.
4. Swipe right with one finger repeatedly to step focus down through the list; Android automatically scrolls off-screen entries into view.
5. When focus lands on **USB debugging**, double-tap to enable it.
6. Connect USB to your computer, accept the RSA prompt on the R1, and disable TalkBack via `adb`:

```bash
adb shell settings delete secure enabled_accessibility_services
adb shell settings put secure accessibility_enabled 0
```

- Because this GSI is a `userdebug` build, both `adb root` and `adb remount` (overlayfs) are available and required by `device/setup_r1.sh`.
- Methods confirmed **not** to work on this screen: USB mouse wheel, keyboard `Tab`, TalkBack + mouse, `Alt+→` (OTG keyboard arrow keys are mapped to volume keys by stock keylayout).

---

## 6. Recovery

| Situation | Recovery Action |
| --- | --- |
| Fails to boot Android, but `fastboot` works | Re-run Steps 3 and 4. |
| Restore original factory rabbitOS 2.3.1 | `python mtk wl <backup_dir> --serialport` |
| Cannot enter `fastboot` | Run `python mtkbootcmd.py FASTBOOT` first, then plug in or reboot the R1. The MediaTek preloader lives in mask ROM and cannot be overwritten by software. |
| Hard power-off | Rapidly press the side PTT button **8 times** (official Rabbit hardware reset). |
