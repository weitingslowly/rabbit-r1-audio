import './style.css';
import { AudioEngine } from './audio/synthEngine.js';
import { R1MusicOS } from './os/r1OS.js';
import { ScreenRenderer } from './os/screenRenderer.js';
import { StudioScene } from './scene/studioScene.js';

// Bootstrap core systems
const audio = new AudioEngine();
const os = new R1MusicOS(audio);

// Simulator-only mock Spotify Like & Add-to-Playlist hooks (device/web/spotify.js provides real hooks on R1)
os.onToggleLike = (track) => {
  if (!track || track.source !== 'spotify') return;
  track.liked = !track.liked;
  os.log('WIFI', `${track.liked ? '♥ Saved' : '♡ Removed'}: ${track.title}`);
  os.showToast(track.liked ? '♥ 已加入「已按讚的歌曲」' : '已從「已按讚的歌曲」移除', 1600);
};
os.onAddToPlaylist = (track) => {
  if (!track || track.source !== 'spotify') return;
  const origItems = os.getViewItems.bind(os);
  const origActivate = os.activateItem.bind(os);
  const pickerView = {
    id: 'sim_add_playlist',
    title: 'ADD TO PLAYLIST',
    selectedIndex: 0,
    scrollOffset: 0,
    meta: {
      source: 'spotify',
      header: {
        title: '加入歌單',
        subtitle: `${track.title} · ${track.artist}`.toUpperCase(),
        art: track.art,
      },
    },
  };
  if (!os._simPickerWired) {
    os._simPickerWired = true;
    os.getViewItems = (view = os.currentView()) => {
      if (view.id !== 'sim_add_playlist') return origItems(view);
      return os.spotifyPlaylists.map((pl) => ({
        id: pl.id,
        label: pl.name,
        sub: `${pl.tracks.length} songs · Playlist`,
        rightTag: 'ADD',
        art: pl.art,
        playlist: pl,
      }));
    };
    os.activateItem = (item) => {
      const v = os.currentView();
      if (v.id !== 'sim_add_playlist') return origActivate(item);
      if (item?.playlist) {
        os.log('WIFI', `Added to playlist "${item.playlist.name}"`);
        os.showToast(`已加入「${item.playlist.name}」`, 1800);
        os.popView();
      }
    };
  }
  os.pushView(pickerView);
};

const screenRenderer = new ScreenRenderer(os);
const canvas = document.getElementById('webgl-canvas');
const studio = new StudioScene(canvas, screenRenderer, os, audio);

// ---- DOM References ----
const elEventLog = document.getElementById('event-log');
const elModeTag = document.getElementById('tel-mode-tag');
const elWifiStatus = document.getElementById('tel-wifi-status');
const elWifiSub = document.getElementById('tel-wifi-sub');
const elBtStatus = document.getElementById('tel-bt-status');
const elBtSub = document.getElementById('tel-bt-sub');
const elPowerMa = document.getElementById('tel-power-ma');
const elPowerEst = document.getElementById('tel-power-est');
const elBattery = document.getElementById('tel-battery');
const elScreenState = document.getElementById('tel-screen-state');
const btnPocket = document.getElementById('btn-pocket-mode');
const btnGallery = document.getElementById('btn-gallery-mode');
const btnGalleryTurntable = document.getElementById('btn-gallery-turntable');
const btnGalleryClean = document.getElementById('btn-gallery-clean');
const btnGalleryShot = document.getElementById('btn-gallery-shot');
const btnGalleryExit = document.getElementById('btn-gallery-exit');
const galleryHud = document.getElementById('gallery-hud');
const panel = document.getElementById('inspector-panel');
const btnTogglePanel = document.getElementById('btn-toggle-panel');
const viewport = document.getElementById('viewport-container');

// ---- Event Log Rendering ----
function renderLogEntry(entry) {
  const row = document.createElement('div');
  row.className = 'log-line';
  const tagClass =
    entry.tag === 'WIFI'
      ? 'wifi'
      : entry.tag === 'BT'
      ? 'bt'
      : entry.tag === 'SYS'
      ? 'sys'
      : '';
  row.innerHTML = `<span class="log-time">${entry.ts}</span><span class="log-tag ${tagClass}">[${entry.tag}]</span><span class="log-msg"></span>`;
  row.querySelector('.log-msg').textContent = entry.msg;
  elEventLog.prepend(row);
  while (elEventLog.children.length > 60) {
    elEventLog.removeChild(elEventLog.lastChild);
  }
}

// Populate initial logs
[...os.logs].reverse().forEach(renderLogEntry);
os.onLog = renderLogEntry;

// ---- Telemetry & HUD Sync ----
function syncTelemetry() {
  const isSpotifyActive =
    os.wifiState === 'ON' ||
    os.wifiState === 'WAKING' ||
    (os.currentTrack && os.currentTrack.source === 'spotify' && audio.isPlaying);

  elModeTag.textContent = isSpotifyActive ? 'SPOTIFY STREAM' : 'LOCAL MODE';
  elModeTag.className = `mono-tag ${isSpotifyActive ? 'spotify' : 'local'}`;

  // Wi-Fi card
  if (os.wifiState === 'OFF') {
    elWifiStatus.textContent = 'OFF · 省電';
    elWifiStatus.className = 'tel-value off';
    elWifiSub.textContent = os.wifiConnectedSsid
      ? `已儲存 · ${os.wifiConnectedSsid}`
      : '僅進入 Spotify 時自動啟用';
  } else if (os.wifiState === 'WAKING') {
    elWifiStatus.textContent = '喚醒中…';
    elWifiStatus.className = 'tel-value waking';
    elWifiSub.textContent = '$ svc wifi enable';
  } else {
    elWifiStatus.textContent =
      os.wifiCountdown > 0
        ? `ON · ${Math.ceil(os.wifiCountdown)}s 後關閉`
        : os.wifiConnectedSsid
        ? `ON · ${os.wifiConnectedSsid}`
        : 'ON · 串流中';
    elWifiStatus.className = 'tel-value on';
    elWifiSub.textContent =
      os.wifiCountdown > 0
        ? '已離開 Spotify，倒數省電關閉'
        : os.wifiConnectedSsid
        ? `WLAN 已連線 · ${os.wifiConnectedSsid}`
        : 'Spotify App Remote 連線中';
  }

  // Bluetooth card
  const bt = os.getConnectedBt();
  if (bt) {
    elBtStatus.textContent = '已連線';
    elBtStatus.className = 'tel-value on';
    elBtSub.textContent = `${bt.name} · ${bt.codec}`;
  } else {
    elBtStatus.textContent = '未連線';
    elBtStatus.className = 'tel-value off';
    elBtSub.textContent = 'R1 無耳機孔，請配對藍牙';
  }

  // Power card
  const est = os.getPowerEstimate();
  elPowerMa.textContent = `${est.ma} mA`;
  elPowerEst.textContent = `預估續航 ~${est.hours.toFixed(1)}h`;

  elBattery.textContent = `${Math.round(os.batteryPct)}%`;
  elScreenState.textContent = os.pocketMode
    ? '口袋熄屏 · 僅藍牙播放'
    : `螢幕亮起 · ${os.dpi} dpi`;

  btnPocket.classList.toggle('active', os.pocketMode);
  btnPocket.textContent = os.pocketMode ? '喚醒螢幕' : '口袋熄屏';

  // Sync bottom theme & dpi buttons
  document.querySelectorAll('[data-theme]').forEach((b) => {
    b.classList.toggle('active', b.dataset.theme === os.theme);
  });
  document.querySelectorAll('[data-dpi]').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.dpi) === os.dpi);
  });
}

os.onStateChange = syncTelemetry;
syncTelemetry();

// ---- Helper to flash 3D PTT press ----
function triggerPttAnimation(fn) {
  studio.r1.setPttPressed(true);
  fn();
  setTimeout(() => studio.r1.setPttPressed(false), 130);
}

// ---- Hardware Inspector Buttons ----
document.getElementById('hw-wheel-up').addEventListener('click', () => {
  studio.r1.nudgeWheel(-1);
  os.handleScroll(-1);
});

document.getElementById('hw-wheel-down').addEventListener('click', () => {
  studio.r1.nudgeWheel(1);
  os.handleScroll(1);
});

document.getElementById('hw-ptt-short').addEventListener('click', () => {
  triggerPttAnimation(() => os.handlePttShort());
});

document.getElementById('hw-ptt-double').addEventListener('click', () => {
  triggerPttAnimation(() => os.handlePttLong()); // Real R1: double-press = Back
});

document.getElementById('hw-ptt-long').addEventListener('click', () => {
  triggerPttAnimation(() => os.togglePocketMode()); // Real R1: hold >=0.6s = Screen Off
});

document.getElementById('hw-cam-flip').addEventListener('click', () => {
  const flipped = studio.r1.flipCamera();
  audio.playCameraServo();
  os.log('SYS', flipped ? 'Rabbit Eye camera → REAR / PRIVACY' : 'Rabbit Eye camera → FRONT');
  os.showToast(flipped ? '鏡頭翻轉至背面（隱私模式）' : '鏡頭翻轉至正面');
});

document.getElementById('btn-clear-log').addEventListener('click', () => {
  elEventLog.innerHTML = '';
});

document.getElementById('chk-haptic-sound').addEventListener('change', (e) => {
  audio.setHapticSoundEnabled(e.target.checked);
});

document.getElementById('chk-lcd-grid').addEventListener('change', (e) => {
  os.showLcdGrid = e.target.checked;
});

// ---- Top Bar & 030 Gallery / Exhibition Mode Controls ----
let galleryActive = false;
let turntableActive = false;
let galleryClean = false;

function setGalleryMode(on) {
  galleryActive = Boolean(on);
  document.body.classList.toggle('gallery-mode', galleryActive);
  if (!galleryActive) {
    galleryClean = false;
    document.body.classList.remove('gallery-clean');
    btnGalleryClean?.classList.remove('active');
    if (turntableActive) {
      turntableActive = false;
      studio.setTurntable(false);
      btnGalleryTurntable?.classList.remove('active');
    }
  }
  btnGallery?.classList.toggle('active', galleryActive);
  galleryHud?.setAttribute('aria-hidden', String(!galleryActive));
  // Smoothly resize WebGL viewport once inspector panel finishes sliding out/in
  setTimeout(() => studio.resize(), 40);
  setTimeout(() => studio.resize(), 280);
}

function downloadStudioShot(filename = '030-a01-shot.png') {
  const dataUrl = studio.capturePng();
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

btnGallery?.addEventListener('click', () => setGalleryMode(!galleryActive));
btnGalleryExit?.addEventListener('click', () => setGalleryMode(false));
btnGalleryShot?.addEventListener('click', () => downloadStudioShot(`030-a01-${os.currentView().id}.png`));
btnGalleryTurntable?.addEventListener('click', () => {
  turntableActive = !turntableActive;
  studio.setTurntable(turntableActive);
  btnGalleryTurntable.classList.toggle('active', turntableActive);
});
btnGalleryClean?.addEventListener('click', () => {
  galleryClean = !galleryClean;
  document.body.classList.toggle('gallery-clean', galleryClean);
  btnGalleryClean.classList.toggle('active', galleryClean);
});

btnPocket.addEventListener('click', () => os.togglePocketMode());

btnTogglePanel.addEventListener('click', () => {
  const collapsed = panel.classList.toggle('collapsed');
  btnTogglePanel.classList.toggle('active', !collapsed);
  setTimeout(() => studio.resize(), 260);
});
if (window.innerWidth <= 1040) {
  panel.classList.add('collapsed');
  btnTogglePanel.classList.remove('active');
} else {
  btnTogglePanel.classList.add('active');
}

// Local Audio File Import (Button + Drag & Drop)
const fileInput = document.getElementById('audio-file-input');
document.getElementById('btn-import-audio').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', (e) => {
  if (e.target.files?.length) {
    os.importLocalFiles(e.target.files);
    fileInput.value = '';
  }
});

viewport.addEventListener('dragover', (e) => {
  e.preventDefault();
  viewport.classList.add('drag-over');
});
viewport.addEventListener('dragleave', () => viewport.classList.remove('drag-over'));
viewport.addEventListener('drop', (e) => {
  e.preventDefault();
  viewport.classList.remove('drag-over');
  if (e.dataTransfer?.files?.length) {
    os.importLocalFiles(e.dataTransfer.files);
  }
});

// ---- Bottom Bar & Gallery Presets ----
document.querySelectorAll('[data-cam]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const cam = btn.dataset.cam;
    document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('active', b.dataset.cam === cam));
    studio.setCameraPreset(cam);
  });
});

document.querySelectorAll('[data-theme]').forEach((btn) => {
  btn.addEventListener('click', () => os.setTheme(btn.dataset.theme));
});

document.querySelectorAll('[data-shell]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const shell = btn.dataset.shell;
    document.querySelectorAll('[data-shell]').forEach((b) => b.classList.toggle('active', b.dataset.shell === shell));
    studio.r1.setShellFinish(shell);
  });
});

document.querySelectorAll('[data-dpi]').forEach((btn) => {
  btn.addEventListener('click', () => os.setDpi(Number(btn.dataset.dpi)));
});

// Standard Dachen Zhuyin key mapping (desktop keyboard -> built-in R1 Zhuyin IME)
const BPMF_CHARS = 'ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙㄧㄨㄩㄚㄛㄜㄝㄞㄟㄠㄡㄢㄣㄤㄥㄦˊˇˋ˙';
const DACHEN_KEYS = '1qaz2wsxedcrfv5tgbyhnujm8ik,9ol.0p;/=6347';
const DACHEN_MAP = {};
for (let i = 0; i < BPMF_CHARS.length; i++) {
  DACHEN_MAP[DACHEN_KEYS[i]] = BPMF_CHARS[i];
}

// ---- Keyboard Controls ----
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

  const curView = os.currentView();
  if (curView?.id === 'wifi_password') {
    if (e.key === 'Escape') {
      e.preventDefault();
      triggerPttAnimation(() => os.handlePttLong());
      return;
    }
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (curView.meta?.password?.length) {
        os.wifiPwBackspace();
      } else {
        triggerPttAnimation(() => os.handlePttLong());
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      os.wifiPwSubmit();
      return;
    }
    if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      os.wifiPwKey(e.key);
      return;
    }
  }

  if (curView?.id === 'spotify_search') {
    const mode = curView.meta?.mode || 'wheel';
    if (e.key === 'Escape') {
      e.preventDefault();
      triggerPttAnimation(() => os.handlePttLong());
      return;
    }
    if (e.key === 'ArrowUp' || ((mode === 'wheel' || mode === 'zhuyin') && e.key === 'ArrowLeft')) {
      e.preventDefault();
      studio.r1.nudgeWheel(-1);
      os.handleScroll(-1);
      return;
    }
    if (e.key === 'ArrowDown' || ((mode === 'wheel' || mode === 'zhuyin') && e.key === 'ArrowRight')) {
      e.preventDefault();
      studio.r1.nudgeWheel(1);
      os.handleScroll(1);
      return;
    }
    if (mode === 'zhuyin') {
      if (e.key === 'Backspace') {
        e.preventDefault();
        if (os.zhuyin.composing || curView.meta?.query?.length) {
          os.searchZyBackspace();
        } else {
          triggerPttAnimation(() => os.handlePttLong());
        }
        return;
      }
      if (e.key === ' ') {
        e.preventDefault();
        os.searchZySpace();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        triggerPttAnimation(() => os.handlePttShort());
        return;
      }
      if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (BPMF_CHARS.includes(e.key)) {
          e.preventDefault();
          os.searchZyKey(e.key);
          return;
        }
        const mapped = DACHEN_MAP[e.key.toLowerCase()];
        if (mapped) {
          e.preventDefault();
          os.searchZyKey(mapped);
          return;
        }
      }
    } else if (mode !== 'results') {
      if (e.key === 'Backspace') {
        e.preventDefault();
        if (curView.meta?.query?.length) {
          os.searchBackspace();
        } else {
          triggerPttAnimation(() => os.handlePttLong());
        }
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (mode === 'keys') {
          os.searchSubmit();
        } else {
          triggerPttAnimation(() => os.handlePttShort());
        }
        return;
      }
      if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        os.searchAppendChar(e.key);
        return;
      }
    }
  }

  // Shift + ArrowUp/ArrowDown simulates real R1 "Hold PTT + Wheel = Prev / Next Track"
  if (e.shiftKey && e.key === 'ArrowUp') {
    e.preventDefault();
    studio.r1.nudgeWheel(-1);
    os.prevTrack();
    os.showToast('上一首', 900);
    return;
  }
  if (e.shiftKey && e.key === 'ArrowDown') {
    e.preventDefault();
    studio.r1.nudgeWheel(1);
    os.nextTrack();
    os.showToast('下一首', 900);
    return;
  }

  if (e.key === 'ArrowUp' || e.key === 'k') {
    e.preventDefault();
    studio.r1.nudgeWheel(-1);
    os.handleScroll(-1);
  } else if (e.key === 'ArrowDown' || e.key === 'j') {
    e.preventDefault();
    studio.r1.nudgeWheel(1);
    os.handleScroll(1);
  } else if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    triggerPttAnimation(() => os.handlePttShort());
  } else if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'd' || e.key === 'D') {
    e.preventDefault();
    triggerPttAnimation(() => os.handlePttLong());
  } else if (e.key === 'p' || e.key === 'P') {
    os.togglePocketMode();
  } else if (e.key === 'g' || e.key === 'G') {
    setGalleryMode(!galleryActive);
  } else if ((e.key === 'r' || e.key === 'R') && galleryActive) {
    turntableActive = !turntableActive;
    studio.setTurntable(turntableActive);
    btnGalleryTurntable?.classList.toggle('active', turntableActive);
  } else if ((e.key === 'h' || e.key === 'H') && galleryActive) {
    galleryClean = !galleryClean;
    document.body.classList.toggle('gallery-clean', galleryClean);
    btnGalleryClean?.classList.toggle('active', galleryClean);
  } else if ((e.key === 's' || e.key === 'S') && galleryActive) {
    e.preventDefault();
    downloadStudioShot(`030-a01-${os.currentView().id}.png`);
  } else if (e.key === 'c' || e.key === 'C') {
    const flipped = studio.r1.flipCamera();
    audio.playCameraServo();
    os.log('SYS', flipped ? 'Rabbit Eye camera → REAR / PRIVACY' : 'Rabbit Eye camera → FRONT');
  }
});

// ---- Main Animation Loop ----
let lastMs = performance.now();
let lastTelemetryMs = 0;

function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.1, (now - lastMs) / 1000);
  lastMs = now;

  os.update();
  studio.update(dt, now / 1000);

  if (now - lastTelemetryMs > 250) {
    lastTelemetryMs = now;
    syncTelemetry();
  }
}

requestAnimationFrame(tick);
