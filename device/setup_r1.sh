#!/bin/bash
# One-shot R1 setup after a fresh flash (USB debugging must be on).
# Installs the player, key remaps, makes it the locked single-app device.
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
A="$ROOT/tools/platform-tools/adb"
$A wait-for-device
$A root >/dev/null 2>&1 || true; sleep 3; $A wait-for-device
$A shell wm density reset   # native 320; player Settings can switch 320/180
$A shell pm grant com.r1.audio android.permission.WRITE_SECURE_SETTINGS || true
$A shell settings put global device_provisioned 1
$A shell settings put secure user_setup_complete 1
$A shell locksettings set-disabled true || true
# keys: side button -> ENTER(+wake), wheel -> DPAD
$A shell mkdir -p /data/system/devices/keylayout
$A push "$ROOT"/device/keylayout/*.kl /data/system/devices/keylayout/ >/dev/null
$A shell 'chown -R system:system /data/system/devices; chmod 755 /data/system/devices /data/system/devices/keylayout; chmod 644 /data/system/devices/keylayout/*; restorecon -R /data/system/devices'
# LineageOS GSI lacks the device_admin feature needed for kiosk mode
$A remount >/dev/null 2>&1 || { echo "remount needs a reboot first: run again after reboot"; $A reboot; exit 1; }
$A push "$ROOT/device/system/r1-device-admin.xml" /system/etc/permissions/ >/dev/null
# player as privileged system app (in-app Bluetooth pairing/connect needs BLUETOOTH_PRIVILEGED)
$A push "$ROOT/device/system/privapp-permissions-r1audio.xml" /system/etc/permissions/ >/dev/null
$A shell mkdir -p /system/priv-app/R1Audio
$A push "$ROOT/device/out/r1audio.apk" /system/priv-app/R1Audio/R1Audio.apk >/dev/null
$A shell 'chmod 755 /system/priv-app/R1Audio; chmod 644 /system/priv-app/R1Audio/R1Audio.apk /system/etc/permissions/*r1*.xml'
$A shell settings put global hidden_api_policy 1
# zero-height status bar (hidden bar otherwise swallows top-edge swipes)
$A shell mkdir -p /system/product/overlay/R1NoStatusBar
$A push "$ROOT/device/overlay_nostatusbar/out/R1NoStatusBar.apk" /system/product/overlay/R1NoStatusBar/ >/dev/null
$A shell 'chmod 755 /system/product/overlay/R1NoStatusBar; chmod 644 /system/product/overlay/R1NoStatusBar/R1NoStatusBar.apk'
# hide SystemUI volume dialog (player draws its own volume bar)
$A shell mkdir -p /system/product/overlay/R1NoNavBar
$A push "$ROOT/device/overlay_nonavbar/out/R1NoNavBar.apk" /system/product/overlay/R1NoNavBar/ >/dev/null
$A shell 'chmod 755 /system/product/overlay/R1NoNavBar; chmod 644 /system/product/overlay/R1NoNavBar/R1NoNavBar.apk'
$A shell mkdir -p /system/product/overlay/R1NoVolumeUI
$A push "$ROOT/device/overlay_novolumeui/out/R1NoVolumeUI.apk" /system/product/overlay/R1NoVolumeUI/ >/dev/null
$A shell 'chmod 755 /system/product/overlay/R1NoVolumeUI; chmod 644 /system/product/overlay/R1NoVolumeUI/R1NoVolumeUI.apk'
# stock launcher loops (screen flicker) and stock music app crashes: disable both
$A shell pm disable-user --user 0 com.android.launcher3 || true
$A shell pm disable-user --user 0 org.lineageos.eleven || true
# player
$A install -r -t -g "$ROOT/device/out/r1audio.apk"
$A shell appops set --uid com.r1.audio MANAGE_EXTERNAL_STORAGE allow
$A shell dumpsys deviceidle whitelist +com.r1.audio
$A shell cmd package set-home-activity --user 0 com.r1.audio/.MainActivity
echo "After reboot run: adb shell dpm set-device-owner com.r1.audio/.AdminReceiver, then kill the app process once"
$A shell mkdir -p /sdcard/Music
echo "Rebooting..."; $A reboot

# --- Chinese input (Gboard 注音/手寫, dark) ---
if [ -f "$ROOT/tools/apk_gboard/gboard.apk" ]; then
  "$A" install -r -g "$ROOT/tools/apk_gboard/gboard.apk"
  G=com.google.android.inputmethod.latin/com.android.inputmethod.latin.LatinIME
  "$A" shell "ime enable $G; ime set $G"
fi
"$A" shell cmd uimode night yes
# 注意：Gboard 的「手寫」版面需要在 Gboard 設定 → Languages → 繁體中文 手動勾選一次
