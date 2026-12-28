// R1 device entry: runs the simulator's OS + screen renderer full-screen on the
// real Rabbit R1, wired to native playback, keys, Bluetooth and battery.
import { R1MusicOS } from '../../src/os/r1OS.js';
import { ScreenRenderer, SCREEN_W, SCREEN_H } from '../../src/os/screenRenderer.js';
import { NativeAudioEngine } from './nativeAudio.js';
import { installSpotify } from './spotify.js';
import { installWifi } from './wifi.js';
import { installEq } from './eq.js';
import { ZhuyinEngine } from '../../src/os/zhuyin.js';

const N = window.R1Native || null;

const audio = new NativeAudioEngine();
const os = new R1MusicOS(audio);
// Display density: real `wm density`, default 320 (the R1's native density)
os.dpi = N ? N.getDensity() : 320;
const origSetDpi = os.setDpi.bind(os);
os.setDpi = (dpi) => {
  origSetDpi(dpi);
  if (N) N.setDensity(dpi);
};
const renderer = new ScreenRenderer(os, { scale: 1, softwareDimming: false }); // real backlight instead of the dim veil
if (N) os.brightness = Math.max(0.1, Math.min(1, N.getBrightness()));
os.onBrightnessChange = (lvl) => { if (N) N.setBrightness(lvl); };

const canvas = renderer.canvas;
canvas.id = 'screen';
document.body.appendChild(canvas);

// ---------- Library ----------
const PALETTE = [
  { style: 'rings', bg: '#16141a', fg: '#fe4e00', accent: '#f8fafc' },
  { style: 'grid', bg: '#ece8df', fg: '#161618', accent: '#fe4e00' },
  { style: 'bars', bg: '#0f172a', fg: '#38bdf8', accent: '#fe4e00' },
  { style: 'sun', bg: '#1f1916', fg: '#fb923c', accent: '#fde047' },
];
function hash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function loadLibrary(json) {
  let list = [];
  try {
    list = JSON.parse(json || '[]');
  } catch (e) {
    list = [];
  }
  if (!list.length) return;
  const tracks = list.map((t, i) => {
    const ext = (t.path.split('.').pop() || 'audio').toUpperCase();
    const base = PALETTE[hash(t.album || t.title) % PALETTE.length];
    const art = { ...base, label: (t.album || ext).slice(0, 5).toUpperCase() };
    if (t.art) art.src = t.art;
    return {
      id: `f-${i}-${hash(t.path)}`,
      title: t.title,
      artist: t.artist || 'Unknown Artist',
      album: t.album || 'Unknown Album',
      year: t.year || '',
      duration: Math.round((t.duration || 0) / 1000),
      format: `${ext} LOCAL`,
      source: 'local',
      folder: t.folder || '/Music',
      path: t.path,
      art,
    };
  });
  os.localTracks = tracks;
  os.queue = [...tracks];
  os.queueIndex = 0;
  os.log('SYS', `Library: ${tracks.length} local tracks`);
  wake();
}

// ---------- Bluetooth / battery from native ----------
function applyBt(json) {
  let devs = [];
  try {
    devs = JSON.parse(json || '[]');
  } catch (e) {
    devs = [];
  }
  os.btDevices = devs.map((d) => ({
    id: d.addr,
    name: d.name,
    codec: d.codec || 'A2DP',
    battery: d.battery >= 0 ? d.battery : -1,
    rssi: 0,
    paired: d.bonded !== false,
    busy: Boolean(d.busy),
  }));
  const c = devs.find((d) => d.connected);
  os.connectedBtId = c ? c.addr : null;
  audio.setBluetoothConnected(Boolean(c));
  wake();
}

// ---------- Bluetooth screen: real scan / pair / connect ----------
let btScanning = false;
const origItems = os.getViewItems.bind(os);
os.getViewItems = (view = os.currentView()) => {
  const items = origItems(view);
  if (view.id !== 'bluetooth') return items;
  for (const it of items) {
    const d = it.device;
    if (d.busy) it.sub = d.paired ? 'Connecting…' : 'Pairing…';
    else if (d.id === os.connectedBtId) it.sub = `Connected · ${d.codec}${d.battery >= 0 ? ` · ${d.battery}%` : ''}`;
    else if (d.paired) it.sub = 'Paired · Tap to connect';
  }
  items.push({
    id: 'bt_scan',
    label: btScanning ? 'Searching…' : 'Search for Headphones',
    sub: btScanning ? 'Put headphones in pairing mode' : 'Find new Bluetooth devices',
    rightTag: 'SCAN',
    badge: '',
  });
  return items;
};

function startScan() {
  if (!N) return;
  btScanning = true;
  N.btScan(true);
  clearTimeout(startScan._t);
  startScan._t = setTimeout(() => { btScanning = false; wake(); }, 15000);
}

const origPush = os.pushView.bind(os);
os.pushView = (view) => {
  origPush(view);
  if (view.id === 'bluetooth') startScan();
};
const origPop = os.popView.bind(os);
os.popView = () => {
  if (os.currentView().id === 'bluetooth' && N) { N.btScan(false); btScanning = false; }
  origPop();
};

const origActivate = os.activateItem.bind(os);
os.activateItem = (item) => {
  if (os.currentView().id !== 'bluetooth' || !N) return origActivate(item);
  if (item.id === 'bt_scan') {
    startScan();
    os.showToast('搜尋藍牙耳機中…');
    return;
  }
  const d = item.device;
  if (d.busy) return;
  if (d.id === os.connectedBtId) {
    N.btDisconnect(d.id);
    os.showToast(`已斷開 ${d.name}`);
  } else if (d.paired) {
    N.btConnect(d.id);
    os.showToast(`連線中 ${d.name}…`);
  } else {
    N.btConnect(d.id); // pairs first, then connects
    os.showToast(`配對中 ${d.name}…`);
  }
  d.busy = true;
  wake();
};

// Settings → Power: real restart / shutdown after the on-screen transition
os.onPowerAction = (action) => {
  if (N) setTimeout(() => N.power(action), 1500);
};

const origPocket = os.togglePocketMode.bind(os);
os.togglePocketMode = () => {
  origPocket();
  if (N) N.setPocket(os.pocketMode);
};

// ---------- Native -> JS API ----------
let lastWheel = 0;
let lastWheelDir = 0;
let pttDownAt = 0;
let pttIsDown = false;
let pttUsedWheel = false;
let lastSkip = 0;
let pttShortTimer = null;
let pendingShort = false;
const LONG_MS = 600;
const DOUBLE_MS = 300;

window.__os = os;
const t0 = performance.now();
const klog = (m) => console.log(`KEY ${(performance.now() - t0).toFixed(0)}ms ${m} view=${os.currentView().id}`);
['handlePttShort', 'handlePttLong', 'handlePttDouble', 'handleScroll'].forEach((fn) => {
  const orig = os[fn].bind(os);
  os[fn] = (...a) => { klog(`-> ${fn}(${a.join(',')})`); return orig(...a); };
});

window.R1 = {
  // Side key (user-approved scheme):
  //   1 press  = select / play-pause      2 presses = back
  //   hold + wheel down/up = next / previous track
  //   hold ~0.6 s and release (no wheel) = screen off
  wheel(dir) {
    const now = performance.now();
    if (dir === lastWheelDir && now - lastWheel < 30) return; // debounce double counts
    lastWheel = now;
    lastWheelDir = dir;
    if (pttIsDown) {
      pttUsedWheel = true;
      pendingShort = false;
      clearTimeout(pttShortTimer);
      if (now - lastSkip > 350) {
        lastSkip = now;
        if (dir > 0) { os.nextTrack(); os.showToast('下一首', 900); }
        else { os.prevTrack(); os.showToast('上一首', 900); }
      }
      wake();
      return;
    }
    os.handleScroll(dir);
    wake();
  },
  pttDown() {
    klog('ptt down');
    pttIsDown = true;
    pttUsedWheel = false;
    pttDownAt = performance.now();
  },
  pttUp() {
    klog('ptt up');
    if (!pttIsDown) return; // key-up of the press that woke the screen
    pttIsDown = false;
    if (pttUsedWheel) return;
    const held = performance.now() - pttDownAt;
    if (held >= LONG_MS) {
      pendingShort = false;
      clearTimeout(pttShortTimer);
      if (N) N.screenOff();
      return;
    }
    if (pendingShort) {
      pendingShort = false;
      clearTimeout(pttShortTimer);
      os.handlePttLong(); // double press = back
      wake();
      return;
    }
    pendingShort = true;
    pttShortTimer = setTimeout(() => {
      pendingShort = false;
      os.handlePttShort();
      wake();
    }, DOUBLE_MS);
  },
  // Direct actions (keyboard / media buttons)
  short() { os.handlePttShort(); wake(); },
  long() { os.handlePttLong(); wake(); },
  double() { os.handlePttDouble(); wake(); },
  playPause() { os.togglePlayPause(); wake(); },
  next() { os.nextTrack(); wake(); },
  prev() { os.prevTrack(); wake(); },
  onEnded() { audio._ended(); wake(); },
  onVolume(v) { audio._syncVolume(v); os.volumeHudUntil = performance.now() + 1400; wake(); },
  onBt(json) { applyBt(json); },
  onBattery(pct) { os.batteryPct = pct; },
  onLibrary(json) { loadLibrary(json); },
  onWifi(state) { /* reserved: real Wi-Fi state */ },
  onScreen(on) {
    screenOn = on;
    if (on && os.pocketMode) os.togglePocketMode();
    wake();
  },
};

// ---------- Touch ----------
// Same gesture model as the simulator (src/scene/studioScene.js):
// tap = hit zones, vertical swipe = scroll list, swipe right = back,
// right-edge vertical drag (or drag on the open volume bar) = volume.
let drag = null; // { mode, x0, y0, lastY, accum, moved, u0, v0 }
function uvOf(e) {
  const r = canvas.getBoundingClientRect();
  return {
    u: (e.clientX - r.left) / r.width,
    v: 1 - (e.clientY - r.top) / r.height,
    px: ((e.clientX - r.left) / r.width) * SCREEN_W, // in 480×640 screen px
    py: ((e.clientY - r.top) / r.height) * SCREEN_H,
  };
}
canvas.addEventListener('pointerdown', (e) => {
  const p = uvOf(e);
  canvas.setPointerCapture(e.pointerId);
  if (os.isBrightnessOverlayActive() && p.v >= 0.78 && p.v <= 0.91 && p.u >= 0.04 && p.u <= 0.96) {
    drag = { mode: 'brightness' };
    renderer.setBrightnessFromUV(p.u, 2200);
  } else if (os.isVolumeOverlayActive() && p.u >= 0.82 && p.v <= 0.82 && p.v >= 0.22) {
    drag = { mode: 'volume' };
    renderer.setVolumeFromUV(p.v, 2000);
  } else if (renderer.isEqDragRegionUV && renderer.isEqDragRegionUV(p.u, p.v)) {
    // Equalizer: continuous finger drag on the triangle pad / response curve
    drag = { mode: renderer.isEqDragRegionUV(p.u, p.v) };
    renderer.handleEqDragUV(drag.mode, p.u, p.v, true);
  } else {
    drag = { mode: 'screen', x0: p.px, y0: p.py, lastY: p.py, accum: 0, moved: false, u0: p.u, v0: p.v };
  }
  wake();
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const p = uvOf(e);
  if (drag.mode === 'volume') {
    renderer.setVolumeFromUV(p.v, 2000);
    wake();
    return;
  }
  if (drag.mode === 'brightness') {
    renderer.setBrightnessFromUV(p.u, 2200);
    wake();
    return;
  }
  if (drag.mode === 'eq_triangle' || drag.mode === 'eq_graph') {
    renderer.handleEqDragUV(drag.mode, p.u, p.v, false);
    wake();
    return;
  }
  const dx = p.px - drag.x0;
  const dy = p.py - drag.y0;
  if (Math.hypot(dx, dy) > 8) drag.moved = true;
  // top-edge pull-down reveals the brightness bar
  if (drag.moved && drag.v0 >= 0.80 && dy > 10 && dy >= Math.abs(dx)) { // top 20% (sim: 0.84)
    drag = { mode: 'brightness' };
    os.openBrightnessOverlay(2400);
    wake();
    return;
  }
  if (drag.moved && drag.u0 >= 0.8 && drag.v0 <= 0.9 && Math.abs(dy) >= Math.abs(dx)) {
    drag = { mode: 'volume' };
    renderer.setVolumeFromUV(p.v, 2000);
    wake();
    return;
  }
  drag.accum += p.py - drag.lastY;
  drag.lastY = p.py;
  while (Math.abs(drag.accum) >= 34) {
    const dir = drag.accum > 0 ? -1 : 1; // natural touch scroll
    drag.accum -= (drag.accum > 0 ? 1 : -1) * 34;
    os.handleScroll(dir);
  }
  wake();
});
function endDrag(e) {
  if (!drag) return;
  if (drag.mode === 'screen') {
    const p = uvOf(e);
    if (!drag.moved) renderer.handleTapUV(drag.u0, drag.v0);
    else if (p.px - drag.x0 > 72) os.popView(); // swipe right = back
  }
  drag = null;
  wake();
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

// Desktop testing keys (same as simulator)
window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowUp') window.R1.wheel(-1);
  else if (e.key === 'ArrowDown') window.R1.wheel(1);
  else if (e.key === 'Enter') window.R1.short();
  else if (e.key === 'Escape') window.R1.long();
  else if (e.key === 'd') window.R1.double();
});

// ---------- Render loop (battery aware) ----------
// Full frame rate for a short while after input, then ~8 fps (progress bar,
// clock), nothing when the screen is off.
let screenOn = true;
let activeUntil = performance.now() + 2000;
let timer = null; // pending setTimeout handle
let rafPending = false;
function wake() {
  activeUntil = performance.now() + 1500;
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  schedule();
}
function frame() {
  timer = null;
  rafPending = false;
  os.update();
  if (N) os.batteryPct = N.battery();
  if (screenOn && !document.hidden) renderer.render();
  schedule();
}
function schedule() {
  if (timer !== null || rafPending) return;
  if (!screenOn || document.hidden) timer = setTimeout(frame, 1000);
  else if (performance.now() < activeUntil) {
    rafPending = true;
    requestAnimationFrame(frame);
  } else timer = setTimeout(frame, audio.isPlaying ? 33 : 125); // ~30 fps while music plays (vinyl spin)
}

installSpotify({ os, audio, N, wake });
installWifi({ os, N, wake });
installEq({ os, N });

// Real Wi-Fi follows the OS Wi-Fi policy (auto off after leaving Spotify)
let lastWifi = os.wifiState;
setInterval(() => {
  if (os.wifiState !== lastWifi) {
    lastWifi = os.wifiState;
    if (N) N.setWifi(os.wifiState !== 'OFF');
  }
}, 500);

// Initial state from native
if (N) {
  applyBt(N.bluetooth());
  loadLibrary(N.library());
  os.batteryPct = N.battery();
}
os.log('SYS', `R1 device build · ${SCREEN_W}×${SCREEN_H}`);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) wake();
});
// Canvas text does not trigger webfont loading: load every weight up front.
const FONTS = ['400 12px Inter', '500 12px Inter', '600 12px Inter', '700 12px Inter',
  '400 12px "IBM Plex Mono"', '500 12px "IBM Plex Mono"', '600 12px "IBM Plex Mono"'];
Promise.all(FONTS.map((f) => document.fonts.load(f))).finally(wake);

// Pre-build the Zhuyin dictionary index in the background (~1s on MT6765)
setTimeout(() => ZhuyinEngine.warmUp(), 12000);
