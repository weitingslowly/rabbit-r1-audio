import { formatTime, getAlbumArtCanvas } from '../data/library.js';
import { EQ_PRESETS, OS_BRAND, SEARCH_WHEEL_CHARS } from './r1OS.js';
import { ZHUYIN_ROWS, ZHUYIN_TONES } from './zhuyin.js';

// Native Rabbit R1 display resolution: 480 × 640 (3:4 portrait)
// UI/UX aesthetic modeled faithfully after Sudo SP-01 (sudo.music):
// - Pure black (#000000) distraction-free canvas, achromatic high-contrast monochrome
// - Home menu: left-aligned tracked ALL-CAPS text list with crisp white dot (•) + right atmospheric album bleed
// - Lists: ultra-thin hairline dividers + full-width inverted pure-white (#FFFFFF) wheel focus bar
// - Now Playing: restrained radial artwork-tinted ambient glow, split hero art + metadata,
//   ultra-thin knobless hairline progress bar, solid pure-white center play button, minimal bottom output/codec strip.
export const SCREEN_W = 480;
export const SCREEN_H = 640;
const SCALE = 2; // 960 × 1280 backing store for razor-sharp rendering on the 3D screen

const THEMES = {
  // Authentic Sudo SP-01 Monochrome Dark
  sp01: {
    bg: '#000000',
    divider: 'rgba(255,255,255,0.10)',
    text: '#ffffff',
    textSub: '#8e9096',
    textDim: '#5c5e64',
    selBg: '#ffffff',
    selText: '#000000',
    selSub: '#4b4d52',
    ctrlBg: 'rgba(255,255,255,0.10)',
    ctrlIcon: '#ffffff',
    playBg: '#ffffff',
    playIcon: '#000000',
    progressTrack: 'rgba(255,255,255,0.18)',
    progressFill: '#ffffff',
    isDark: true,
  },
  // Teenage Engineering Warm Paper Field
  te: {
    bg: '#ece9e1',
    divider: 'rgba(20,20,22,0.12)',
    text: '#141517',
    textSub: '#606268',
    textDim: '#92949a',
    selBg: '#141517',
    selText: '#f5f3ed',
    selSub: '#b4b2ac',
    ctrlBg: 'rgba(20,20,22,0.08)',
    ctrlIcon: '#141517',
    playBg: '#fe4e00',
    playIcon: '#ffffff',
    progressTrack: 'rgba(20,20,22,0.14)',
    progressFill: '#141517',
    isDark: false,
  },
  // Classic Crisp Silver/White
  classic: {
    bg: '#f5f7fa',
    divider: 'rgba(15,23,42,0.10)',
    text: '#0f172a',
    textSub: '#526074',
    textDim: '#94a3b8',
    selBg: '#0f172a',
    selText: '#ffffff',
    selSub: '#cbd5e1',
    ctrlBg: 'rgba(15,23,42,0.08)',
    ctrlIcon: '#0f172a',
    playBg: '#0f172a',
    playIcon: '#ffffff',
    progressTrack: 'rgba(15,23,42,0.14)',
    progressFill: '#0f172a',
    isDark: false,
  },
};

function hexToRgb(hex) {
  if (!hex || typeof hex !== 'string') return [180, 90, 30];
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [180, 90, 30];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export class ScreenRenderer {
  constructor(os, { scale = SCALE, softwareDimming = true } = {}) {
    this.os = os;
    this.scale = scale;
    this.softwareDimming = softwareDimming;
    this.canvas = document.createElement('canvas');
    this.canvas.width = SCREEN_W * scale;
    this.canvas.height = SCREEN_H * scale;
    this.ctx = this.canvas.getContext('2d');

    this.hitZones = [];
    this.smoothScroll = 0;

    // Smooth crossfade & physical scroll-wheel parallax state
    this._heroKey = 'local_hub';
    this._prevHeroKey = null;
    this._heroFade = 1;
    this._lastRenderMs = performance.now();
    this._grainCanvas = this._createGrainCanvas();

    // #2 Wheel Parallax & Spring Inertia
    this._seenScrollSeq = os.scrollSeq || 0;
    this._wheelVel = 0;
    this._wheelOffset = 0;
    this._wheelTilt = 0;
    this._orbitBoost = 0;

    // #3 Darkroom Album Cover Stack smooth index & aura blend
    this._albumSmoothIdx = 0;
    this._albumAuraRgb = [186, 98, 148];

    // #4 Now Playing bass breathing & spinning vinyl inertia
    this._bassSmooth = 0;
    this._vinylAngle = 0;
    this._vinylSpeed = 0;

    // #5 Cold Boot & Pocket Wake optical focus ritual
    this._bootStartedAt = performance.now();
    this._seenBootSeq = os.bootSeq || 0;
    this._wasPocket = os.pocketMode;
    this._wakeStartMs = 0;
    this._sleepFade = os.pocketMode ? 1 : 0;

    // Proposal 5: Right-edge vertical volume bar & Top pull-down brightness bar smooth fade/slide
    this._volBarAlpha = 0;
    this._brightBarAlpha = 0;

    // Spotify Search iPod wheel ribbon smooth index
    this._searchWheelSmooth = 0;

    // Equalizer smooth visual band gains & active drag band
    this._eqSmoothGains = [0, 0, 0, 0, 0, 0, 0, 0];
    this._eqDragBand = -1;
  }

  _createGrainCanvas() {
    // Authentic skylrk.com fine stippled film-grain overlay (cached once for 60fps performance)
    const c = document.createElement('canvas');
    c.width = 240;
    c.height = 320;
    const gctx = c.getContext('2d');
    const img = gctx.createImageData(c.width, c.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.random() > 0.5 ? 255 : 0;
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = Math.floor(Math.random() * 26); // delicate tactile film grain
    }
    gctx.putImageData(img, 0, 0);
    return c;
  }

  getTheme() {
    return THEMES[this.os.theme] || THEMES.sp01;
  }

  // Convert normalized UV (0..1, origin bottom-left in Three.js) to 480×640 screen coordinates
  handleTapUV(u, v) {
    const x = u * SCREEN_W;
    const y = (1 - v) * SCREEN_H;

    if (this.os.powerState === 'OFF') {
      this.os.powerOn();
      return true;
    }
    if (this.os.powerState !== 'RUNNING') return true;

    if (this.os.pocketMode) {
      this.os.togglePocketMode();
      return true;
    }

    for (let i = this.hitZones.length - 1; i >= 0; i--) {
      const z = this.hitZones[i];
      if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) {
        z.onTap(x, y);
        return true;
      }
    }
    return false;
  }

  render() {
    const ctx = this.ctx;
    const t = this.getTheme();
    this.hitZones = [];

    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (now - this._lastRenderMs) / 1000));
    this._lastRenderMs = now;
    const timeSec = now * 0.001;

    // ---- #2 Update Scroll-Wheel Spring Inertia & Parallax ----
    if (this.os.scrollSeq !== this._seenScrollSeq) {
      const steps = this.os.scrollSeq - this._seenScrollSeq;
      this._seenScrollSeq = this.os.scrollSeq;
      const dir = this.os.lastScrollDir || 1;
      this._wheelVel += dir * Math.min(3, steps) * 210;
      this._wheelTilt = Math.max(-0.28, Math.min(0.28, this._wheelTilt + dir * 0.11));
      this._orbitBoost += dir * 0.45;
    }
    this._wheelOffset += this._wheelVel * dt;
    this._wheelVel *= Math.exp(-9.5 * dt);
    this._wheelOffset *= Math.exp(-6.5 * dt);
    this._wheelTilt *= Math.exp(-7.5 * dt);
    this._orbitBoost *= Math.exp(-3.2 * dt);

    // ---- #4 Update Audio Bass Energy & Vinyl Spin Inertia ----
    const spec = this.os.audio.getSpectrumBars(12);
    const rawBass = this.os.audio.isPlaying
      ? (spec[0] + spec[1] + spec[2] + spec[3]) / 4
      : 0;
    this._bassSmooth += (rawBass - this._bassSmooth) * Math.min(1, dt * 8);

    const targetVinylSpeed = this.os.audio.isPlaying && this.os.currentTrack ? 0.58 : 0;
    this._vinylSpeed += (targetVinylSpeed - this._vinylSpeed) * Math.min(1, dt * 4.5);
    this._vinylAngle += this._vinylSpeed * dt;

    // ---- #5 Track Pocket Mode Sleep / Wake Focus Ritual ----
    if (this._wasPocket && !this.os.pocketMode) {
      this._wakeStartMs = now;
    }
    this._wasPocket = this.os.pocketMode;
    const targetSleep = this.os.pocketMode ? 1 : 0;
    this._sleepFade += (targetSleep - this._sleepFade) * Math.min(1, dt * 8.5);

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(this.scale, this.scale);

    // Re-trigger Cold Boot Optical Focus Ritual after Reboot / Power On
    if (this.os.bootSeq !== this._seenBootSeq) {
      this._seenBootSeq = this.os.bootSeq;
      this._bootStartedAt = now;
    }

    // Powering Off / Rebooting / Powered Off states
    if (this.os.powerState !== 'RUNNING') {
      this._renderPowerTransition(ctx, now, timeSec);
      this._renderLcdOverlay(ctx);
      ctx.restore();
      return;
    }

    // Cold boot optical focus sequence (first 1.50s: white background + centered black 030 logo)
    const bootAge = (now - this._bootStartedAt) / 1000;
    if (bootAge < 1.50) {
      this._renderBootRitual(ctx, bootAge);
      this._renderLcdOverlay(ctx);
      ctx.restore();
      return;
    }

    // Full Pocket Mode sleep view once dimmed
    if (this.os.pocketMode && this._sleepFade > 0.96) {
      this._renderPocketMode(ctx);
      this._renderLcdOverlay(ctx);
      ctx.restore();
      return;
    }

    // Apply subtle optical de-focus during pocket wake (0.55s) or entering sleep
    const wakeAge = this._wakeStartMs > 0 ? (now - this._wakeStartMs) / 1000 : 99;
    const wakeT = Math.min(1, wakeAge / 0.55);
    const wakeBlur = wakeT < 1 ? (1 - wakeT) * (1 - wakeT) * 9 : 0;
    const sleepBlur = this._sleepFade > 0.02 ? this._sleepFade * 7 : 0;
    const totalBlur = Math.max(wakeBlur, sleepBlur);

    ctx.save();
    if (totalBlur > 0.25) {
      ctx.filter = `blur(${totalBlur.toFixed(1)}px)`;
    }

    // Pure black / theme canvas
    ctx.fillStyle = t.bg;
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);

    const view = this.os.currentView();

    if (view.id === 'home') {
      this._renderHomeScreen(ctx, t, view, dt, timeSec, now);
    } else if (view.id === 'now_playing') {
      this._renderNowPlaying(ctx, t, timeSec);
    } else if (view.id === 'spotify_connecting') {
      this._renderSpotifyConnecting(ctx, t, view);
    } else if (view.id === 'spotify_search') {
      this._renderSpotifySearchScreen(ctx, t, view, dt, now);
    } else if (view.id === 'wifi_password') {
      this._renderWifiPasswordScreen(ctx, t, view, now);
    } else if (view.id === 'equalizer') {
      this._renderEqualizerScreen(ctx, t, dt, timeSec);
    } else if (view.id === 'power_menu') {
      this._renderPowerMenuScreen(ctx, t, view, timeSec);
    } else if (view.id === 'local_group' && view.meta?.groupBy === 'album') {
      this._renderDarkroomAlbumStack(ctx, t, view, dt, timeSec);
    } else {
      this._renderListScreen(ctx, t, view);
    }

    // Smooth right-edge vertical volume bar alpha
    const volTarget = this.os.isVolumeOverlayActive() ? 1 : 0;
    this._volBarAlpha += (volTarget - this._volBarAlpha) * Math.min(1, dt * 13);

    // Smooth top pull-down horizontal brightness bar alpha
    const brightTarget = this.os.isBrightnessOverlayActive() ? 1 : 0;
    this._brightBarAlpha += (brightTarget - this._brightBarAlpha) * Math.min(1, dt * 13);

    // Right-Edge Vertical Volume Light Bar (Proposal 5)
    if (this._volBarAlpha > 0.015) {
      this._renderVolumeHud(ctx, t, this._volBarAlpha);
    }

    // Top Pull-Down Horizontal Brightness Light Bar
    if (this._brightBarAlpha > 0.015) {
      this._renderBrightnessHud(ctx, t, this._brightBarAlpha);
    }

    // Minimal monochrome toast
    if (this.os.toast && now < this.os.toast.until) {
      this._renderToast(ctx, t, this.os.toast.text);
    }

    // Subtle software brightness dimming veil (enabled in 3D simulator; disable on real R1 if using native backlight)
    if (this.softwareDimming && this.os.brightness < 0.99) {
      const dimAlpha = (1 - this.os.brightness) * 0.52;
      ctx.fillStyle = `rgba(0, 0, 0, ${dimAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    }

    ctx.restore();

    // Smooth dark shutter veil when sleeping / waking from pocket mode
    const veilAlpha = Math.max(
      this._sleepFade * 0.92,
      wakeT < 1 ? (1 - wakeT) * 0.72 : 0
    );
    if (veilAlpha > 0.01) {
      ctx.fillStyle = `rgba(0, 0, 0, ${veilAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    }

    this._renderLcdOverlay(ctx);
    ctx.restore();
  }

  // =========================================================================
  // #5 COLD BOOT RITUAL (1.50s stark white canvas + centered pure-black "030" logo)
  // =========================================================================
  _renderBootRitual(ctx, age) {
    // Pure white canvas fading cleanly to obsidian black at the tail into Home OS
    const fadeOut = age > 1.12 ? Math.max(0, 1 - (age - 1.12) / 0.38) : 1;
    const focusT = Math.min(1, age / 0.48);
    const ease = 1 - Math.pow(1 - focusT, 3);

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);

    ctx.save();
    ctx.globalAlpha = fadeOut;

    // Crisp pure white background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);

    // Subtle tactile analog grain whisper on white paper canvas
    if (this._grainCanvas) {
      ctx.save();
      ctx.globalAlpha = 0.14 * fadeOut;
      ctx.drawImage(this._grainCanvas, 0, 0, SCREEN_W, SCREEN_H);
      ctx.restore();
    }

    // Centered bold pure-black "030" logo pulling cleanly into optical focus
    const cx = SCREEN_W / 2;
    const cy = SCREEN_H / 2;
    const blurPx = (1 - ease) * 10;
    ctx.save();
    ctx.globalAlpha = ease * fadeOut;
    if (blurPx > 0.25) ctx.filter = `blur(${blurPx.toFixed(1)}px)`;

    const scale = 0.94 + ease * 0.06;
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    ctx.fillStyle = '#000000';
    ctx.font = '700 94px "Inter", sans-serif';
    ctx.textBaseline = 'middle';
    this._drawTrackedTextCentered(ctx, OS_BRAND.code, 0, 2, 4.0);
    ctx.restore();

    ctx.restore();
  }

  // =========================================================================
  // SPOTIFY SEARCH SCREEN (iPod Wheel Picker + Compact Touch Keyboard + Categorized Results)
  // =========================================================================
  _renderSpotifySearchScreen(ctx, t, view, dt, now) {
    const meta = view.meta || {};
    const query = meta.query || '';
    const mode = meta.mode || 'wheel'; // 'wheel' | 'keys' | 'results'
    const items = this.os.getSearchFlatResults(view);

    // Subtle darkroom sage-mint atmospheric haze + fine film grain
    if (t.isDark) {
      this._drawRadialBloom(ctx, SCREEN_W * 0.72, 190, 260, [
        [0, 'rgba(64, 168, 132, 0.24)'],
        [0.55, 'rgba(32, 82, 72, 0.10)'],
        [1, 'rgba(0, 0, 0, 0)'],
      ]);
      if (this._grainCanvas) {
        ctx.save();
        ctx.globalAlpha = 0.30;
        ctx.drawImage(this._grainCanvas, 0, 0, SCREEN_W, SCREEN_H);
        ctx.restore();
      }
    }

    this._renderTopBar(ctx, t, { isHome: false, centerTitle: 'SEARCH' });

    // ---- 1. Query Input Capsule (y = 58..112) ----
    const qx = 18;
    const qy = 58;
    const qw = SCREEN_W - 36;
    const qh = 54;

    this._roundRect(ctx, qx, qy, qw, qh, 10);
    ctx.fillStyle = t.isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)';
    ctx.fill();
    ctx.strokeStyle = mode !== 'results' ? 'rgba(255,255,255,0.28)' : t.divider;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Minimal magnifying glass vector icon
    const mx = qx + 22;
    const my = qy + qh / 2 - 1;
    ctx.save();
    ctx.strokeStyle = t.textSub;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(mx, my, 6.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mx + 5, my + 5);
    ctx.lineTo(mx + 9.5, my + 9.5);
    ctx.stroke();
    ctx.restore();

    // Query text + gentle blinking cursor
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const textStartX = qx + 42;
    const maxQueryW = qw - 86;

    const zyComp = mode === 'zhuyin' ? this.os.searchZyComposition() : '';
    if (query || zyComp) {
      ctx.fillStyle = t.text;
      ctx.font = '600 20px "Inter", sans-serif';
      const compW = zyComp ? ctx.measureText(zyComp).width + 6 : 0;
      const shown = query ? this._truncate(ctx, query, Math.max(40, maxQueryW - compW)) : '';
      ctx.fillText(shown, textStartX, qy + qh / 2 + 1);
      let cw = ctx.measureText(shown).width;

      if (zyComp) {
        // Composing Bopomofo: dim text with underline (pre-edit)
        const cx0 = textStartX + cw + (shown ? 4 : 0);
        ctx.fillStyle = t.textSub;
        ctx.fillText(zyComp, cx0, qy + qh / 2 + 1);
        const zw = ctx.measureText(zyComp).width;
        ctx.fillRect(cx0, qy + qh / 2 + 13, zw, 1.5);
        cw = cx0 - textStartX + zw;
      }

      if (mode !== 'results' && Math.floor(now / 520) % 2 === 0) {
        ctx.fillStyle = t.text;
        ctx.fillRect(textStartX + cw + 3, qy + 15, 2, 24);
      }

      // Clear × button on right of input capsule
      const clrX = qx + qw - 26;
      ctx.fillStyle = t.textSub;
      ctx.font = '500 18px "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('×', clrX, qy + qh / 2);
      ctx.textAlign = 'left';

      this.hitZones.push({
        x: qx + qw - 48,
        y: qy,
        w: 48,
        h: qh,
        onTap: () => this.os.searchClear(),
      });
    } else {
      ctx.fillStyle = t.textDim;
      ctx.font = '500 16px "Inter", sans-serif';
      ctx.fillText('Search Spotify…', textStartX, qy + qh / 2 + 1);
    }

    // Tap query capsule while viewing results -> jump back to editing
    this.hitZones.push({
      x: qx,
      y: qy,
      w: qw - (query ? 50 : 0),
      h: qh,
      onTap: () => {
        if (mode === 'results') this.os.searchSetMode(meta.lastEditMode || 'keys');
      },
    });

    // ---- 2. Mode Switch Bar (Editing) OR Category Tabs (Results) ----
    if (mode === 'results') {
      const tabs = [
        { id: 'all', label: 'ALL' },
        { id: 'tracks', label: 'SONGS' },
        { id: 'artists', label: 'ARTISTS' },
        { id: 'albums', label: 'ALBUMS' },
        { id: 'playlists', label: 'LISTS' },
      ];
      const tabY = 122;
      const tabH = 38;
      let tx = 18;
      ctx.font = '600 11.5px "Inter", sans-serif';
      ctx.textBaseline = 'middle';

      tabs.forEach((tb) => {
        const active = (meta.tab || 'all') === tb.id;
        const tw = this._measureTracked(ctx, tb.label, 1.4) + 18;
        ctx.fillStyle = active ? t.text : t.textDim;
        this._drawTrackedText(ctx, tb.label, tx + 9, tabY + tabH / 2, 1.4);
        if (active) {
          ctx.fillStyle = t.text;
          ctx.fillRect(tx + 9, tabY + tabH - 3, tw - 18, 2);
        }
        this.hitZones.push({
          x: tx,
          y: tabY,
          w: tw,
          h: tabH,
          onTap: () => this.os.searchSetTab(tb.id),
        });
        tx += tw + 2;
      });

      // Right-aligned EDIT toggle button
      const editW = 54;
      const editX = SCREEN_W - 18 - editW;
      this._roundRect(ctx, editX, tabY + 5, editW, 28, 6);
      ctx.fillStyle = t.isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';
      ctx.fill();
      ctx.fillStyle = t.text;
      ctx.font = '600 11px "Inter", sans-serif';
      this._drawTrackedTextCentered(ctx, 'EDIT', editX + editW / 2, tabY + 19, 1.2);
      this.hitZones.push({
        x: editX - 4,
        y: tabY,
        w: editW + 8,
        h: tabH,
        onTap: () => this.os.searchSetMode(meta.lastEditMode || 'wheel'),
      });

      ctx.fillStyle = t.divider;
      ctx.fillRect(18, tabY + tabH, SCREEN_W - 36, 1);

      // Full-screen Sudo SP-01 categorized results list
      this._renderSearchResultRows(ctx, t, view, items, tabY + tabH + 4, SCREEN_H - 12, true);
      return;
    }

    // Editing mode bar: [ WHEEL ] [ KEYS ] [ 注音 ] [ RESULTS (N) ]
    const barY = 122;
    const barH = 34;
    const drawModePill = (label, px, pw, active, onTap) => {
      this._roundRect(ctx, px, barY, pw, barH, 7);
      ctx.fillStyle = active
        ? t.selBg
        : t.isDark
        ? 'rgba(255,255,255,0.07)'
        : 'rgba(0,0,0,0.06)';
      ctx.fill();
      if (!active) {
        ctx.strokeStyle = t.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.font = '600 11.5px "Inter", sans-serif';
      ctx.fillStyle = active ? t.selText : t.textSub;
      ctx.textBaseline = 'middle';
      this._drawTrackedTextCentered(ctx, label, px + pw / 2, barY + barH / 2, 1.4);
      this.hitZones.push({ x: px, y: barY, w: pw, h: barH, onTap });
    };

    drawModePill('WHEEL', 18, 88, mode === 'wheel', () => this.os.searchSetMode('wheel'));
    drawModePill('KEYS', 114, 80, mode === 'keys', () => this.os.searchSetMode('keys'));
    drawModePill('注音', 202, 84, mode === 'zhuyin', () => this.os.searchSetMode('zhuyin'));

    const countLabel = meta.loading
      ? 'LOADING…'
      : items.length
      ? `RESULTS (${items.length})`
      : 'RESULTS';
    drawModePill(countLabel, 294, 168, false, () => this.os.searchSubmit());

    // ---- 3A. MODE: iPod Classic Scroll-Wheel Character Ribbon ----
    if (mode === 'wheel') {
      const len = SEARCH_WHEEL_CHARS.length;
      // Circular shortest-path lerp so wrapping Z -> A stays buttery smooth
      let diff = meta.wheelIndex - this._searchWheelSmooth;
      if (diff > len / 2) diff -= len;
      if (diff < -len / 2) diff += len;
      this._searchWheelSmooth = (this._searchWheelSmooth + diff * Math.min(1, dt * 16) + len) % len;

      const ribbonY = 176;
      const ribbonH = 84;
      const midX = SCREEN_W / 2;
      const midY = ribbonY + ribbonH / 2;
      const stepX = 56;

      // Subtle hairline bounds for character ribbon
      ctx.fillStyle = t.divider;
      ctx.fillRect(18, ribbonY, SCREEN_W - 36, 1);
      ctx.fillRect(18, ribbonY + ribbonH, SCREEN_W - 36, 1);

      // Pure-white inverted center focus lens (iconic SP-01 × iPod focal clarity)
      const lensW = 60;
      const lensH = 64;
      this._roundRect(ctx, midX - lensW / 2, midY - lensH / 2, lensW, lensH, 10);
      ctx.fillStyle = t.selBg;
      ctx.fill();

      // Draw visible characters around center (-4..+4)
      for (let off = -4; off <= 4; off++) {
        const idx = (meta.wheelIndex + off + len) % len;
        const ch = SEARCH_WHEEL_CHARS[idx];
        const fracOff = off + (meta.wheelIndex - this._searchWheelSmooth);
        let wrappedOff = fracOff;
        if (wrappedOff > len / 2) wrappedOff -= len;
        if (wrappedOff < -len / 2) wrappedOff += len;

        const cx = midX + wrappedOff * stepX;
        const dist = Math.abs(wrappedOff);
        if (cx < 14 || cx > SCREEN_W - 14) continue;

        const isCenter = off === 0;
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = isCenter ? t.selText : t.text;
        ctx.globalAlpha = isCenter ? 1 : Math.max(0.12, 0.72 - dist * 0.17);
        ctx.font = isCenter
          ? ch.length > 1
            ? '700 20px "Inter", sans-serif'
            : '700 30px "Inter", sans-serif'
          : ch.length > 1
          ? '600 15px "Inter", sans-serif'
          : '600 22px "Inter", sans-serif';
        ctx.fillText(ch, cx, midY + 1);
        ctx.restore();

        // Direct tap on any visible ribbon character
        this.hitZones.push({
          x: cx - 26,
          y: ribbonY + 4,
          w: 52,
          h: ribbonH - 8,
          onTap: () => {
            meta.wheelIndex = idx;
            if (ch === 'GO') this.os.searchSubmit();
            else if (ch === '⌫') this.os.searchBackspace();
            else if (ch === '␣') this.os.searchAppendChar(' ');
            else this.os.searchAppendChar(ch);
          },
        });
      }

      // Quick tactile helper strip right below ribbon (y = 274..314)
      const actY = 274;
      const actH = 40;
      const actGap = 8;
      const acts = [
        { label: 'SPACE', w: 102, onTap: () => this.os.searchAppendChar(' ') },
        { label: '⌫ DEL', w: 98, onTap: () => this.os.searchBackspace() },
        { label: 'KEYS', w: 94, onTap: () => this.os.searchSetMode('keys') },
        { label: 'SEARCH ↵', w: 126, primary: Boolean(query.trim()), onTap: () => this.os.searchSubmit() },
      ];
      let ax = 18;
      acts.forEach((a) => {
        this._roundRect(ctx, ax, actY, a.w, actH, 8);
        ctx.fillStyle = a.primary
          ? t.selBg
          : t.isDark
          ? 'rgba(255,255,255,0.08)'
          : 'rgba(0,0,0,0.07)';
        ctx.fill();
        ctx.fillStyle = a.primary ? t.selText : t.text;
        ctx.font = '600 12px "Inter", sans-serif';
        ctx.textBaseline = 'middle';
        this._drawTrackedTextCentered(ctx, a.label, ax + a.w / 2, actY + actH / 2, 1.2);
        this.hitZones.push({ x: ax, y: actY, w: a.w, h: actH, onTap: a.onTap });
        ax += a.w + actGap;
      });

      // Live instant-match preview below (y = 330..626)
      this._renderSearchResultRows(
        ctx,
        t,
        view,
        items.slice(0, 4),
        332,
        SCREEN_H - 12,
        false,
        'Turn scroll wheel · Press PTT to pick'
      );
      return;
    }

    // ---- 3C. MODE: Zhuyin (注音) keyboard + candidate bar ----
    if (mode === 'zhuyin') {
      this._renderZhuyinKeyboard(ctx, t, view, query);
      return;
    }

    // ---- 3B. MODE: Compact Monochrome Touch Keyboard (480px optimized!) ----
    // Live top-3 preview above keyboard (y = 166..356)
    this._renderSearchResultRows(
      ctx,
      t,
      view,
      items.slice(0, 3),
      166,
      354,
      false,
      'Tap keys below to search Spotify'
    );

    const kbTop = 364;
    const keyH = 58;
    const keyGap = 4;
    const rows = meta.numKeys
      ? [
          ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
          ['-', '/', ':', ';', '(', ')', '&', '@', "'"],
          ['ABC', '.', ',', '?', '!', '+', '#', '_', '⌫'],
        ]
      : [
          ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
          ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
          ['123', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', '⌫'],
        ];

    rows.forEach((row, rIdx) => {
      const y = kbTop + rIdx * (keyH + keyGap);
      const padX = 10;
      const availW = SCREEN_W - padX * 2;
      const isRow3 = rIdx === 2;
      const baseKeyW = (availW - keyGap * 9) / 10; // 42.4px per standard key

      // Center shorter row 2 cleanly
      let x =
        rIdx === 1
          ? (SCREEN_W - (row.length * baseKeyW + (row.length - 1) * keyGap)) / 2
          : padX;

      row.forEach((k, cIdx) => {
        const isWideSpecial = isRow3 && (cIdx === 0 || cIdx === row.length - 1);
        const kw = isWideSpecial ? (availW - 7 * baseKeyW - 8 * keyGap) / 2 : baseKeyW;

        this._roundRect(ctx, x, y, kw, keyH, 7);
        ctx.fillStyle = isWideSpecial
          ? t.isDark
            ? 'rgba(255,255,255,0.14)'
            : 'rgba(0,0,0,0.12)'
          : t.isDark
          ? 'rgba(255,255,255,0.085)'
          : 'rgba(0,0,0,0.065)';
        ctx.fill();
        ctx.strokeStyle = t.isDark ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.08)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = t.text;
        ctx.font = k.length > 1 ? '600 13px "Inter", sans-serif' : '600 19px "Inter", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(k, x + kw / 2, y + keyH / 2 + 1);

        this.hitZones.push({
          x,
          y,
          w: kw,
          h: keyH,
          onTap: () => {
            if (k === '⌫') this.os.searchBackspace();
            else if (k === '123' || k === 'ABC') this.os.searchToggleNumKeys();
            else this.os.searchAppendChar(k);
          },
        });
        x += kw + keyGap;
      });
    });

    // Row 4: [ WHEEL ] [ SPACE ] [ SEARCH ]
    const r4Y = kbTop + 3 * (keyH + keyGap);
    const r4Specs = [
      { label: 'WHEEL', w: 102, primary: false, onTap: () => this.os.searchSetMode('wheel') },
      { label: 'SPACE', w: 222, primary: false, onTap: () => this.os.searchAppendChar(' ') },
      { label: 'SEARCH', w: 128, primary: Boolean(query.trim()), onTap: () => this.os.searchSubmit() },
    ];
    let r4X = 10;
    r4Specs.forEach((sp) => {
      this._roundRect(ctx, r4X, r4Y, sp.w, keyH, 7);
      ctx.fillStyle = sp.primary
        ? t.selBg
        : t.isDark
        ? 'rgba(255,255,255,0.11)'
        : 'rgba(0,0,0,0.09)';
      ctx.fill();
      ctx.fillStyle = sp.primary ? t.selText : t.text;
      ctx.font = '600 13px "Inter", sans-serif';
      ctx.textBaseline = 'middle';
      this._drawTrackedTextCentered(ctx, sp.label, r4X + sp.w / 2, r4Y + keyH / 2, 1.5);
      this.hitZones.push({ x: r4X, y: r4Y, w: sp.w, h: keyH, onTap: sp.onTap });
      r4X += sp.w + keyGap;
    });
    ctx.textAlign = 'left';
  }

  _renderWifiPasswordScreen(ctx, t, view, now) {
    const meta = view.meta;
    const os = this.os;
    const pw = meta.password || '';
    this._renderTopBar(ctx, t, { isHome: false, centerTitle: 'WI-FI' });

    // Network name
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = t.textSub;
    ctx.font = '600 11px "Inter", sans-serif';
    this._drawTrackedText(ctx, 'ENTER PASSWORD FOR', 22, 84, 1.6);
    ctx.fillStyle = t.text;
    ctx.font = '700 24px "Inter", sans-serif';
    ctx.fillText(this._truncate(ctx, meta.net.ssid, SCREEN_W - 44), 22, 118);

    // Password capsule
    const qx = 18;
    const qy = 150;
    const qw = SCREEN_W - 36;
    const qh = 58;
    this._roundRect(ctx, qx, qy, qw, qh, 10);
    ctx.fillStyle = t.isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    const shown = meta.show ? pw : '•'.repeat(pw.length);
    ctx.font = meta.show ? '600 21px "JetBrains Mono", "Inter", monospace' : '600 21px "Inter", sans-serif';
    ctx.fillStyle = pw ? t.text : t.textDim;
    const maxW = qw - 110;
    let txt = pw ? shown : 'Password';
    while (pw && txt.length > 1 && ctx.measureText(txt).width > maxW) txt = txt.slice(1);
    if (pw && txt.length < shown.length) txt = '…' + txt.slice(1);
    ctx.fillText(txt, qx + 18, qy + qh / 2 + 1);
    if (Math.floor(now / 520) % 2 === 0) {
      const cw = pw ? ctx.measureText(txt).width : 0;
      ctx.fillStyle = t.text;
      ctx.fillRect(qx + 18 + cw + 3, qy + 16, 2, qh - 32);
    }
    // SHOW / HIDE toggle
    const tgW = 72;
    const tgX = qx + qw - tgW - 8;
    this._roundRect(ctx, tgX, qy + 12, tgW, qh - 24, 7);
    ctx.fillStyle = t.isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';
    ctx.fill();
    ctx.fillStyle = t.text;
    ctx.font = '600 11px "Inter", sans-serif';
    this._drawTrackedTextCentered(ctx, meta.show ? 'HIDE' : 'SHOW', tgX + tgW / 2, qy + qh / 2, 1.4);
    this.hitZones.push({ x: tgX - 6, y: qy, w: tgW + 14, h: qh, onTap: () => os.wifiPwToggleShow() });

    // Hint / length
    ctx.textAlign = 'left';
    ctx.fillStyle = t.textDim;
    ctx.font = '500 13px "Inter", sans-serif';
    ctx.fillText(
      meta.net.connecting ? '連線中…' : `${pw.length} 個字元 · 至少 8 個 · 區分大小寫`,
      22,
      236
    );

    // Keyboard (same geometry as the search KEYS keyboard)
    const layer = meta.layer || 'lower';
    const letters = [
      ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
      ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
      ['⇧', 'z', 'x', 'c', 'v', 'b', 'n', 'm', '⌫'],
    ];
    const rowsByLayer = {
      lower: letters,
      upper: letters.map((r) => r.map((k) => (k.length === 1 && k !== '⇧' && k !== '⌫' ? k.toUpperCase() : k))),
      num: [
        ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
        ['@', '#', '$', '%', '&', '-', '+', '(', ')'],
        ['#+=', '*', '"', "'", ':', ';', '!', '?', '⌫'],
      ],
      sym: [
        ['~', '`', '|', '\\', '<', '>', '{', '}', '[', ']'],
        ['^', '_', '/', '.', ',', '=', '€', '£', '¥'],
        ['123', '•', '°', '§', '¿', '¡', '÷', '×', '⌫'],
      ],
    };
    const rows = rowsByLayer[layer] || letters;
    const keyH = 64;
    const keyGap = 4;
    const kbTop = SCREEN_H - 8 - 4 * keyH - 3 * keyGap; // 4 rows incl. bottom row
    const padX = 10;
    const availW = SCREEN_W - padX * 2;
    const baseKeyW = (availW - keyGap * 9) / 10;
    rows.forEach((row, rIdx) => {
      const y = kbTop + rIdx * (keyH + keyGap);
      let x = rIdx === 1 ? (SCREEN_W - (row.length * baseKeyW + (row.length - 1) * keyGap)) / 2 : padX;
      row.forEach((k, cIdx) => {
        const wide = rIdx === 2 && (cIdx === 0 || cIdx === row.length - 1);
        const kw = wide ? (availW - 7 * baseKeyW - 8 * keyGap) / 2 : baseKeyW;
        const active = k === '⇧' && layer === 'upper';
        this._roundRect(ctx, x, y, kw, keyH, 7);
        ctx.fillStyle = active
          ? t.selBg
          : wide
          ? t.isDark
            ? 'rgba(255,255,255,0.14)'
            : 'rgba(0,0,0,0.12)'
          : t.isDark
          ? 'rgba(255,255,255,0.085)'
          : 'rgba(0,0,0,0.065)';
        ctx.fill();
        ctx.strokeStyle = t.isDark ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.08)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = active ? t.selText : t.text;
        ctx.font = k.length > 1 ? '600 13px "Inter", sans-serif' : '500 21px "Inter", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(k, x + kw / 2, y + keyH / 2 + 1);
        this.hitZones.push({
          x,
          y,
          w: kw,
          h: keyH,
          onTap: () => {
            if (k === '⌫') os.wifiPwBackspace();
            else if (k === '⇧') os.wifiPwLayer(layer === 'upper' ? 'lower' : 'upper');
            else if (k === '#+=') os.wifiPwLayer('sym');
            else if (k === '123') os.wifiPwLayer('num');
            else os.wifiPwKey(k);
          },
        });
        x += kw + keyGap;
      });
    });

    // Bottom row: [ 123 / ABC ] [ SPACE ] [ CONNECT ]
    const r4Y = kbTop + 3 * (keyH + keyGap);
    const r4H = keyH;
    const isLetters = layer === 'lower' || layer === 'upper';
    const r4 = [
      { label: isLetters ? '123' : 'ABC', w: 102, onTap: () => os.wifiPwLayer(isLetters ? 'num' : 'lower') },
      { label: 'SPACE', w: 222, onTap: () => os.wifiPwKey(' ') },
      { label: 'CONNECT', w: 128, primary: pw.length >= 8, onTap: () => os.wifiPwSubmit() },
    ];
    let x4 = padX;
    r4.forEach((b) => {
      this._roundRect(ctx, x4, r4Y, b.w, r4H, 7);
      ctx.fillStyle = b.primary ? t.selBg : t.isDark ? 'rgba(255,255,255,0.11)' : 'rgba(0,0,0,0.09)';
      ctx.fill();
      ctx.fillStyle = b.primary ? t.selText : t.text;
      ctx.font = '600 13px "Inter", sans-serif';
      ctx.textBaseline = 'middle';
      this._drawTrackedTextCentered(ctx, b.label, x4 + b.w / 2, r4Y + r4H / 2, 1.5);
      this.hitZones.push({ x: x4, y: r4Y, w: b.w, h: r4H, onTap: b.onTap });
      x4 += b.w + 4;
    });
  }

  _renderZhuyinKeyboard(ctx, t, view, query) {
    const meta = view.meta;
    const os = this.os;
    const cands = os.searchZyCandidates();
    const keyFill = t.isDark ? 'rgba(255,255,255,0.085)' : 'rgba(0,0,0,0.065)';
    const keyFillAlt = t.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.12)';
    const keyStroke = t.isDark ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.08)';

    // Candidate bar (y = 166..218)
    const barY = 166;
    const barH = 52;
    const padX = 10;
    ctx.textBaseline = 'middle';
    if (!cands.length) {
      ctx.fillStyle = t.textDim;
      ctx.font = '500 13px "Inter", sans-serif';
      ctx.textAlign = 'center';
      const comp = os.searchZyComposition();
      ctx.fillText(
        comp ? `沒有「${comp}」的字，按 ⌫ 修改` : '輸入注音 · 聲調可省略 · 滾輪選字 · PTT 確認',
        SCREEN_W / 2,
        barY + barH / 2
      );
      ctx.textAlign = 'left';
    } else {
      const sel = Math.max(0, Math.min(cands.length - 1, meta.zyIndex || 0));
      ctx.font = '600 21px "Inter", sans-serif';
      const cellW = (c) => Math.max(46, ctx.measureText(c.w).width + 22);
      const arrowW = 34;
      const avail = SCREEN_W - padX * 2 - arrowW * 2;
      const fits = (start) => {
        let w = 0;
        let i = start;
        while (i < cands.length && w + cellW(cands[i]) <= avail) w += cellW(cands[i++]) + 4;
        return i; // exclusive end
      };
      let start = Math.min(meta.zyStart || 0, sel);
      while (fits(start) <= sel && start < sel) start++;
      meta.zyStart = start;
      const end = fits(start);

      // ‹ previous page
      const canPrev = start > 0;
      const canNext = end < cands.length;
      ctx.fillStyle = canPrev ? t.text : t.textDim;
      ctx.textAlign = 'center';
      ctx.font = '500 24px "Inter", sans-serif';
      ctx.fillText('‹', padX + arrowW / 2, barY + barH / 2);
      ctx.fillStyle = canNext ? t.text : t.textDim;
      ctx.fillText('›', SCREEN_W - padX - arrowW / 2, barY + barH / 2);
      if (canPrev) {
        this.hitZones.push({ x: 0, y: barY, w: padX + arrowW, h: barH, onTap: () => {
          let s0 = start - 1;
          while (s0 > 0 && fits(s0 - 1) >= start) s0--;
          meta.zyStart = s0;
          meta.zyIndex = s0;
          os._notify();
        } });
      }
      if (canNext) {
        this.hitZones.push({ x: SCREEN_W - padX - arrowW, y: barY, w: padX + arrowW, h: barH, onTap: () => {
          meta.zyStart = end;
          meta.zyIndex = end;
          os._notify();
        } });
      }

      let x = padX + arrowW;
      ctx.font = '600 21px "Inter", sans-serif';
      for (let i = start; i < end; i++) {
        const c = cands[i];
        const w = cellW(c);
        const active = i === sel;
        this._roundRect(ctx, x, barY + 4, w, barH - 8, 8);
        ctx.fillStyle = active ? t.selBg : keyFill;
        ctx.fill();
        ctx.fillStyle = active ? t.selText : t.text;
        ctx.fillText(c.w, x + w / 2, barY + barH / 2 + 1);
        const idx = i;
        this.hitZones.push({ x, y: barY, w, h: barH, onTap: () => os.searchZySelect(idx) });
        x += w + 4;
      }
      ctx.textAlign = 'left';
    }

    // Keyboard: 4 Bopomofo rows + function row
    const kbTop = 226;
    const keyH = 78;
    const gap = 4;
    const availW = SCREEN_W - padX * 2;
    ZHUYIN_ROWS.forEach((row, r) => {
      const y = kbTop + r * (keyH + gap);
      const kw = (availW - gap * (row.length - 1)) / row.length;
      let x = padX;
      row.forEach((k) => {
        const isTone = ZHUYIN_TONES.includes(k);
        this._roundRect(ctx, x, y, kw, keyH, 7);
        ctx.fillStyle = isTone ? keyFillAlt : keyFill;
        ctx.fill();
        ctx.strokeStyle = keyStroke;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = t.text;
        ctx.font = isTone ? '700 24px "Inter", sans-serif' : '500 21px "Inter", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(k, x + kw / 2, y + keyH / 2 + (isTone ? 4 : 1));
        this.hitZones.push({ x, y, w: kw, h: keyH, onTap: () => os.searchZyKey(k) });
        x += kw + gap;
      });
    });

    const r5Y = kbTop + 4 * (keyH + gap);
    const r5H = SCREEN_H - 8 - r5Y;
    const composing = os.zhuyin.composing;
    const r5 = [
      { label: 'ABC', w: 84, onTap: () => os.searchSetMode('keys') },
      { label: composing ? '一聲 / 選字' : 'SPACE', w: 168, onTap: () => os.searchZySpace() },
      { label: '⌫', w: 84, onTap: () => os.searchZyBackspace() },
      { label: 'SEARCH', w: 112, primary: Boolean(query.trim()) || composing, onTap: () => os.searchSubmit() },
    ];
    let x5 = padX;
    r5.forEach((b) => {
      this._roundRect(ctx, x5, r5Y, b.w, r5H, 7);
      ctx.fillStyle = b.primary ? t.selBg : t.isDark ? 'rgba(255,255,255,0.11)' : 'rgba(0,0,0,0.09)';
      ctx.fill();
      ctx.fillStyle = b.primary ? t.selText : t.text;
      ctx.font = b.label === '⌫' ? '600 19px "Inter", sans-serif' : '600 13px "Inter", sans-serif';
      ctx.textBaseline = 'middle';
      this._drawTrackedTextCentered(ctx, b.label, x5 + b.w / 2, r5Y + r5H / 2, b.label.length > 3 ? 1.2 : 0);
      this.hitZones.push({ x: x5, y: r5Y, w: b.w, h: r5H, onTap: b.onTap });
      x5 += b.w + gap;
    });
  }

  _renderSearchResultRows(ctx, t, view, items, topY, bottomY, showSelectionBar, emptyHint) {
    const meta = view.meta || {};
    const visibleH = bottomY - topY;

    if (meta.loading) {
      ctx.fillStyle = t.textSub;
      ctx.font = '600 12.5px "Inter", sans-serif';
      ctx.textBaseline = 'middle';
      this._drawTrackedTextCentered(ctx, 'SEARCHING SPOTIFY…', SCREEN_W / 2, topY + visibleH / 2, 2.0);
      return;
    }

    if (!items.length) {
      ctx.fillStyle = t.textDim;
      ctx.font = '500 13px "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const msg = meta.query?.trim()
        ? 'NO MATCHING RESULTS'
        : emptyHint || 'Enter keywords to search';
      ctx.fillText(msg, SCREEN_W / 2, topY + visibleH / 2);
      ctx.textAlign = 'left';
      return;
    }

    const rowH = showSelectionBar ? 64 : 58;
    let scrollY = 0;
    if (showSelectionBar) {
      const targetTop = Math.max(
        0,
        Math.min(
          Math.max(0, items.length * rowH - visibleH),
          view.selectedIndex * rowH - visibleH * 0.32
        )
      );
      this.smoothScroll += (targetTop - this.smoothScroll) * 0.28;
      scrollY = this.smoothScroll;
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, topY, SCREEN_W, visibleH);
    ctx.clip();

    items.forEach((item, idx) => {
      const y = topY + idx * rowH - scrollY;
      if (y + rowH < topY || y > bottomY) return;

      const selected = showSelectionBar && idx === view.selectedIndex;
      const rx = 14;
      const rw = SCREEN_W - 28;

      if (selected) {
        this._roundRect(ctx, rx, y + 3, rw, rowH - 6, 6);
        ctx.fillStyle = t.selBg;
        ctx.fill();
      } else {
        ctx.fillStyle = t.divider;
        ctx.fillRect(22, y + rowH - 1, SCREEN_W - 44, 1);
      }

      let contentX = rx + 12;
      if (item.art) {
        const thumb = showSelectionBar ? 42 : 36;
        const thumbY = y + (rowH - thumb) / 2;
        const artCanvas = getAlbumArtCanvas(item.art, 96);
        ctx.save();
        this._roundRect(ctx, contentX, thumbY, thumb, thumb, 4);
        ctx.clip();
        ctx.drawImage(artCanvas, contentX, thumbY, thumb, thumb);
        ctx.restore();
        contentX += thumb + 12;
      }

      let rightEdge = rx + rw - 12;
      if (typeof item.duration === 'number' && item.duration > 0) {
        ctx.fillStyle = selected ? t.selSub : t.textSub;
        ctx.font = '500 12px "IBM Plex Mono", monospace';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(formatTime(item.duration), rightEdge, y + rowH / 2);
        rightEdge -= 48;
      }
      if (item.rightTag) {
        ctx.fillStyle = selected ? t.selSub : t.textDim;
        ctx.font = '600 10px "Inter", sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(item.rightTag, rightEdge, y + rowH / 2);
        rightEdge -= ctx.measureText(item.rightTag).width + 12;
      }

      ctx.textAlign = 'left';
      const maxTitleW = Math.max(80, rightEdge - contentX);

      ctx.fillStyle = selected ? t.selText : t.text;
      ctx.font = showSelectionBar ? '600 16.5px "Inter", sans-serif' : '600 15px "Inter", sans-serif';
      ctx.textBaseline = 'top';
      ctx.fillText(this._truncate(ctx, item.label, maxTitleW), contentX, y + (showSelectionBar ? 12 : 10));

      if (item.sub) {
        ctx.fillStyle = selected ? t.selSub : t.textSub;
        ctx.font = '400 12.5px "Inter", sans-serif';
        ctx.fillText(this._truncate(ctx, item.sub, maxTitleW), contentX, y + (showSelectionBar ? 35 : 31));
      }

      this.hitZones.push({
        x: rx,
        y: Math.max(topY, y),
        w: rw,
        h: Math.min(rowH, bottomY - y),
        onTap: () => {
          view.selectedIndex = idx;
          this.os.selectSearchResult(item);
        },
      });
    });

    ctx.restore();
  }

  // =========================================================================
  // EQUALIZER SCREEN (Simple 3-Axis Spatial Triangle + Advanced 8-Band Parametric EQ)
  // Inspired by Nothing X interaction ergonomics, rendered in R1 Darkroom Monochrome
  // =========================================================================
  isEqDragRegionUV(u, v) {
    if (this.os.currentView()?.id !== 'equalizer') return null;
    const x = u * SCREEN_W;
    const y = (1 - v) * SCREEN_H;
    if (this.os.eq.mode === 'simple') {
      // Triangle pad bounding box
      if (x >= 72 && x <= 408 && y >= 130 && y <= 372) return 'eq_triangle';
    } else {
      // 8-band frequency response graph bounding box
      if (x >= 18 && x <= 462 && y >= 114 && y <= 378) return 'eq_graph';
    }
    return null;
  }

  handleEqDragUV(dragType, u, v, isStart = false) {
    const x = u * SCREEN_W;
    const y = (1 - v) * SCREEN_H;
    if (dragType === 'eq_triangle') {
      const cx = SCREEN_W / 2;
      const cy = 276;
      const R = 114;
      this.os.eqSetSimpleTrianglePoint((x - cx) / R, (y - cy) / R);
      return;
    }
    if (dragType === 'eq_graph') {
      const gx = 28;
      const gw = SCREEN_W - 56;
      const gy = 134;
      const gh = 216;
      const bands = this.os.eq.bands;
      if (isStart || this._eqDragBand < 0) {
        // Pick nearest of the 8 log-spaced frequency bands
        let bestIdx = 0;
        let bestDist = Infinity;
        bands.forEach((b, i) => {
          const bx = gx + this._eqFreqToFrac(b.freq) * gw;
          const d = Math.abs(x - bx);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        });
        this._eqDragBand = bestIdx;
        this.os.eqSelectBand(bestIdx);
      }
      const normY = (y - gy) / gh; // 0 = top (+6 dB), 1 = bottom (-6 dB)
      const gainDb = (0.5 - Math.max(0, Math.min(1, normY))) * 12;
      this.os.eqSetBandGain(this._eqDragBand, gainDb);
    }
  }

  _eqFreqToFrac(freq) {
    const fMin = Math.log10(35);
    const fMax = Math.log10(20000);
    return Math.max(0, Math.min(1, (Math.log10(freq) - fMin) / (fMax - fMin)));
  }

  /**
   * Builds exact RBJ Audio EQ Cookbook biquad coefficients (FS = 48kHz, Web Audio shelf S = 1)
   * matching BOTH Web Audio BiquadFilterNode and device/web/eq.js DynamicsProcessing!
   */
  _buildEqBiquadFilters(bands, smoothGains, bassEnhance = 0) {
    const FS = 48000;
    const makeFilter = (type, f0, gainDb, q) => {
      const A = Math.pow(10, gainDb / 40);
      const w0 = (2 * Math.PI * f0) / FS;
      const cs = Math.cos(w0);
      const sn = Math.sin(w0);
      let b0, b1, b2, a0, a1, a2;
      if (type === 'lowshelf' || type === 'highshelf') {
        const alpha = (sn / 2) * Math.SQRT2;
        const sA = 2 * Math.sqrt(A) * alpha;
        if (type === 'lowshelf') {
          b0 = A * (A + 1 - (A - 1) * cs + sA);
          b1 = 2 * A * (A - 1 - (A + 1) * cs);
          b2 = A * (A + 1 - (A - 1) * cs - sA);
          a0 = A + 1 + (A - 1) * cs + sA;
          a1 = -2 * (A - 1 + (A + 1) * cs);
          a2 = A + 1 + (A - 1) * cs - sA;
        } else {
          b0 = A * (A + 1 + (A - 1) * cs + sA);
          b1 = -2 * A * (A - 1 + (A + 1) * cs);
          b2 = A * (A + 1 + (A - 1) * cs - sA);
          a0 = A + 1 - (A - 1) * cs + sA;
          a1 = 2 * (A - 1 - (A + 1) * cs);
          a2 = A + 1 - (A - 1) * cs - sA;
        }
      } else {
        const alpha = sn / (2 * (q || 1.4));
        b0 = 1 + alpha * A;
        b1 = -2 * cs;
        b2 = 1 - alpha * A;
        a0 = 1 + alpha / A;
        a1 = -2 * cs;
        a2 = 1 - alpha / A;
      }
      return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
    };

    const filters = [];
    for (let i = 0; i < bands.length; i++) {
      const b = bands[i];
      const g = smoothGains[i] || 0;
      if (Math.abs(g) > 0.01) {
        filters.push(makeFilter(b.type || 'peaking', b.freq, g, b.q || 1.4));
      }
    }
    if (bassEnhance > 0) {
      filters.push(makeFilter('lowshelf', 55, bassEnhance * 1.2, 0.7));
    }
    return filters;
  }

  _evalEqBiquadDb(freq, filters) {
    if (!filters.length) return 0;
    const w = (2 * Math.PI * freq) / 48000;
    const c1 = Math.cos(w);
    const s1 = Math.sin(w);
    const c2 = Math.cos(2 * w);
    const s2 = Math.sin(2 * w);
    let total = 0;
    for (let i = 0; i < filters.length; i++) {
      const [b0, b1, b2, a1, a2] = filters[i];
      const nr = b0 + b1 * c1 + b2 * c2;
      const ni = -(b1 * s1 + b2 * s2);
      const dr = 1 + a1 * c1 + a2 * c2;
      const di = -(a1 * s1 + a2 * s2);
      total += 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di));
    }
    return Math.max(-7.5, Math.min(7.5, total));
  }

  _renderEqualizerScreen(ctx, t, dt, tSec) {
    const eq = this.os.eq;
    const bands = eq.bands;

    // Smooth visual interpolation of gains for buttery transitions between presets
    const lerpK = Math.min(1, dt * 15);
    for (let i = 0; i < bands.length; i++) {
      const target = eq.enabled ? bands[i].gain : 0;
      this._eqSmoothGains[i] += (target - this._eqSmoothGains[i]) * lerpK;
    }

    // Subtle darkroom tonal aura reacting to low/high spectral tilt
    if (t.isDark) {
      const lowAvg = (this._eqSmoothGains[0] + this._eqSmoothGains[1]) * 0.5 + eq.bassEnhance * 0.5;
      const highAvg = (this._eqSmoothGains[6] + this._eqSmoothGains[7]) * 0.5;
      const warm = Math.max(0, Math.min(1, 0.4 + (lowAvg - highAvg) * 0.08));
      const r = Math.round(92 + warm * 92);
      const g = Math.round(118 + (1 - Math.abs(warm - 0.5) * 2) * 32);
      const b = Math.round(188 - warm * 82);
      this._drawRadialBloom(ctx, SCREEN_W / 2, 260, 290, [
        [0, `rgba(${r}, ${g}, ${b}, ${eq.enabled ? 0.24 : 0.10})`],
        [0.58, `rgba(${r}, ${g}, ${b}, ${eq.enabled ? 0.08 : 0.03})`],
        [1, 'rgba(0, 0, 0, 0)'],
      ]);
      if (this._grainCanvas) {
        ctx.save();
        ctx.globalAlpha = 0.28;
        ctx.drawImage(this._grainCanvas, 0, 0, SCREEN_W, SCREEN_H);
        ctx.restore();
      }
    }

    this._renderTopBar(ctx, t, { isHome: false, centerTitle: 'EQUALIZER' });

    // ---- 1. Top Control Bar: [ SIMPLE ] [ ADVANCED ]   [ RESET ] [ ON / OFF ] ----
    const barY = 64;
    const barH = 34;
    const drawChip = (label, px, pw, active, onTap) => {
      this._roundRect(ctx, px, barY, pw, barH, 7);
      ctx.fillStyle = active
        ? t.selBg
        : t.isDark
        ? 'rgba(255,255,255,0.07)'
        : 'rgba(0,0,0,0.06)';
      ctx.fill();
      if (!active) {
        ctx.strokeStyle = t.isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.09)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.font = '600 11px "Inter", sans-serif';
      ctx.fillStyle = active ? t.selText : t.textSub;
      ctx.textBaseline = 'middle';
      this._drawTrackedTextCentered(ctx, label, px + pw / 2, barY + barH / 2, 1.3);
      this.hitZones.push({ x: px, y: barY, w: pw, h: barH, onTap });
    };

    drawChip('SIMPLE', 20, 108, eq.mode === 'simple', () => this.os.eqSetMode('simple'));
    drawChip('ADVANCED', 134, 126, eq.mode === 'advanced', () => this.os.eqSetMode('advanced'));
    drawChip('RESET', 294, 76, false, () => this.os.eqReset());
    drawChip(eq.enabled ? 'ON' : 'BYPASS', 378, 82, eq.enabled, () => this.os.eqToggleEnabled());

    // ---- 2A. SIMPLE MODE: 3-Axis Spatial Triangle + Presets + Bass Enhance ----
    if (eq.mode === 'simple') {
      const cx = SCREEN_W / 2;
      const cy = 276;
      const R = 114;

      const vTop = { x: cx, y: cy - R };
      const vBL = { x: cx - R * 0.8660254, y: cy + R * 0.5 };
      const vBR = { x: cx + R * 0.8660254, y: cy + R * 0.5 };

      // Concentric equilateral guide rings (100%, 66%, 33%)
      [1.0, 0.66, 0.33].forEach((s, idx) => {
        ctx.beginPath();
        ctx.moveTo(cx, cy - R * s);
        ctx.lineTo(cx - R * 0.8660254 * s, cy + R * 0.5 * s);
        ctx.lineTo(cx + R * 0.8660254 * s, cy + R * 0.5 * s);
        ctx.closePath();
        if (idx === 0) {
          ctx.fillStyle = t.isDark ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.03)';
          ctx.fill();
        }
        ctx.strokeStyle =
          idx === 0
            ? t.isDark
              ? 'rgba(255,255,255,0.22)'
              : 'rgba(0,0,0,0.20)'
            : t.isDark
            ? 'rgba(255,255,255,0.07)'
            : 'rgba(0,0,0,0.07)';
        ctx.lineWidth = idx === 0 ? 1.4 : 1;
        ctx.stroke();
      });

      // Radial hairline axes from center to the 3 poles
      ctx.strokeStyle = t.isDark ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.09)';
      ctx.lineWidth = 1;
      [vTop, vBL, vBR].forEach((v) => {
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(v.x, v.y);
        ctx.stroke();
      });

      // Active focus node inside triangle
      const px = cx + (eq.tri?.x || 0) * R;
      const py = cy + (eq.tri?.y || 0) * R;

      // Subtle luminous tether line from center to active point
      ctx.strokeStyle = eq.enabled
        ? t.isDark
          ? 'rgba(255,255,255,0.52)'
          : 'rgba(0,0,0,0.45)'
        : t.textDim;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(px, py);
      ctx.stroke();

      // Glowing focus aura around node
      if (eq.enabled) {
        const ng = ctx.createRadialGradient(px, py, 2, px, py, 36);
        ng.addColorStop(0, t.isDark ? 'rgba(255,255,255,0.34)' : 'rgba(0,0,0,0.18)');
        ng.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = ng;
        ctx.beginPath();
        ctx.arc(px, py, 36, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crisp focus puck
      ctx.beginPath();
      ctx.arc(px, py, 13, 0, Math.PI * 2);
      ctx.fillStyle = eq.enabled ? t.selBg : t.textDim;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = eq.enabled ? t.selText : t.bg;
      ctx.fill();

      // Pole labels + live dB readouts
      const trio = this.os.eqGetSimpleTrioDb();
      const fmtDb = (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`;

      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.font = '600 11px "Inter", sans-serif';
      ctx.fillStyle = t.text;
      this._drawTrackedTextCentered(ctx, 'TREBLE', cx, vTop.y - 30, 1.8);
      ctx.font = '500 12px "IBM Plex Mono", monospace';
      ctx.fillStyle = t.textSub;
      ctx.fillText(fmtDb(eq.enabled ? trio.treble : 0), cx, vTop.y - 13);

      ctx.font = '600 11px "Inter", sans-serif';
      ctx.fillStyle = t.text;
      this._drawTrackedTextCentered(ctx, 'BASS', vBL.x - 6, vBL.y + 20, 1.8);
      ctx.font = '500 12px "IBM Plex Mono", monospace';
      ctx.fillStyle = t.textSub;
      ctx.fillText(fmtDb(eq.enabled ? trio.bass : 0), vBL.x - 6, vBL.y + 37);

      ctx.font = '600 11px "Inter", sans-serif';
      ctx.fillStyle = t.text;
      this._drawTrackedTextCentered(ctx, 'MID', vBR.x + 6, vBR.y + 20, 1.8);
      ctx.font = '500 12px "IBM Plex Mono", monospace';
      ctx.fillStyle = t.textSub;
      ctx.fillText(fmtDb(eq.enabled ? trio.mid : 0), vBR.x + 6, vBR.y + 37);
      ctx.textAlign = 'left';

      // Tap hit zone for triangle (when clicking without dragging)
      this.hitZones.push({
        x: 72,
        y: 134,
        w: 336,
        h: 236,
        onTap: (tapX, tapY) => {
          this.os.eqSetSimpleTrianglePoint((tapX - cx) / R, (tapY - cy) / R);
        },
      });

      // Preset Strip (y = 408..446)
      this._renderEqPresetStrip(ctx, t, 408, 38);

      // Bass Enhance Card (y = 464..554)
      const cardX = 20;
      const cardY = 464;
      const cardW = SCREEN_W - 40;
      const cardH = 90;
      this._roundRect(ctx, cardX, cardY, cardW, cardH, 12);
      ctx.fillStyle = t.isDark ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.04)';
      ctx.fill();
      ctx.strokeStyle = t.isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.09)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.textBaseline = 'middle';
      ctx.fillStyle = t.text;
      ctx.font = '600 11.5px "Inter", sans-serif';
      this._drawTrackedText(ctx, 'BASS ENHANCE', cardX + 16, cardY + 22, 1.6);

      ctx.textAlign = 'right';
      ctx.font = '500 12px "IBM Plex Mono", monospace';
      ctx.fillStyle = eq.bassEnhance > 0 ? t.text : t.textDim;
      ctx.fillText(
        eq.bassEnhance > 0 ? `LV.${eq.bassEnhance}  +${(eq.bassEnhance * 1.2).toFixed(1)} dB` : 'OFF',
        cardX + cardW - 16,
        cardY + 22
      );
      ctx.textAlign = 'left';

      const segGap = 6;
      const segW = (cardW - 32 - segGap * 5) / 6;
      const segY = cardY + 42;
      const segH = 34;
      for (let lv = 0; lv <= 5; lv++) {
        const sx = cardX + 16 + lv * (segW + segGap);
        const active = eq.bassEnhance === lv;
        const filled = lv > 0 && lv <= eq.bassEnhance;
        this._roundRect(ctx, sx, segY, segW, segH, 7);
        ctx.fillStyle = active
          ? t.selBg
          : filled
          ? t.isDark
            ? 'rgba(255,255,255,0.22)'
            : 'rgba(0,0,0,0.20)'
          : t.isDark
          ? 'rgba(255,255,255,0.07)'
          : 'rgba(0,0,0,0.06)';
        ctx.fill();
        ctx.fillStyle = active ? t.selText : filled ? t.text : t.textSub;
        ctx.font = '600 12px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(lv === 0 ? 'OFF' : `${lv}`, sx + segW / 2, segY + segH / 2 + 1);
        this.hitZones.push({
          x: sx,
          y: segY,
          w: segW,
          h: segH,
          onTap: () => this.os.eqSetBassEnhance(lv),
        });
      }
      ctx.textAlign = 'left';

      // Bottom Micro-Hint
      ctx.font = '500 10.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = t.textDim;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('DRAG TRIANGLE · WHEEL PRESETS · PTT BYPASS', SCREEN_W / 2, 594);
      ctx.textAlign = 'left';
      return;
    }

    // ---- 2B. ADVANCED MODE: 8-Band Parametric Response Curve + Q Control + Wheel Tuning ----
    const boxX = 20;
    const boxY = 114;
    const boxW = SCREEN_W - 40;
    const boxH = 260;

    // Frosted obsidian graph card
    this._roundRect(ctx, boxX, boxY, boxW, boxH, 12);
    ctx.fillStyle = t.isDark ? 'rgba(255,255,255,0.038)' : 'rgba(0,0,0,0.035)';
    ctx.fill();
    ctx.strokeStyle = t.isDark ? 'rgba(255,255,255,0.11)' : 'rgba(0,0,0,0.10)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const gx = 28;
    const gw = SCREEN_W - 56;
    const gy = 134;
    const gh = 216;
    const midY = gy + gh / 2;

    // Horizontal dB gridlines (+6, +3, 0, -3, -6)
    [-6, -3, 0, 3, 6].forEach((db) => {
      const y = midY - (db / 6) * (gh / 2);
      ctx.strokeStyle =
        db === 0
          ? t.isDark
            ? 'rgba(255,255,255,0.20)'
            : 'rgba(0,0,0,0.18)'
          : t.isDark
          ? 'rgba(255,255,255,0.06)'
          : 'rgba(0,0,0,0.06)';
      ctx.lineWidth = db === 0 ? 1.2 : 1;
      ctx.beginPath();
      ctx.moveTo(gx, y);
      ctx.lineTo(gx + gw, y);
      ctx.stroke();

      if (db === 6 || db === 0 || db === -6) {
        ctx.fillStyle = t.textDim;
        ctx.font = '500 9.5px "IBM Plex Mono", monospace';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(db > 0 ? `+${db}` : `${db}`, gx + gw - 2, y - 7);
      }
    });
    ctx.textAlign = 'left';

    // Vertical band frequency gridlines
    bands.forEach((b, i) => {
      const x = gx + this._eqFreqToFrac(b.freq) * gw;
      const isSel = i === eq.selectedBand;
      ctx.strokeStyle = isSel
        ? t.isDark
          ? 'rgba(255,255,255,0.22)'
          : 'rgba(0,0,0,0.20)'
        : t.isDark
        ? 'rgba(255,255,255,0.05)'
        : 'rgba(0,0,0,0.05)';
      ctx.lineWidth = isSel ? 1.2 : 1;
      ctx.beginPath();
      ctx.moveTo(x, gy);
      ctx.lineTo(x, gy + gh);
      ctx.stroke();
    });

    // Evaluate exact RBJ biquad frequency response curve (120 log-spaced points, matching Web Audio & device/web/eq.js)
    const steps = 120;
    const fMinLog = Math.log10(35);
    const fMaxLog = Math.log10(20000);
    const biquadFilters = this._buildEqBiquadFilters(bands, this._eqSmoothGains, eq.enabled ? eq.bassEnhance : 0);
    const pts = [];
    for (let s = 0; s <= steps; s++) {
      const frac = s / steps;
      const freq = Math.pow(10, fMinLog + frac * (fMaxLog - fMinLog));
      const db = this._evalEqBiquadDb(freq, biquadFilters);
      const px = gx + frac * gw;
      const py = midY - (db / 6) * (gh / 2);
      pts.push({ x: px, y: Math.max(gy + 3, Math.min(gy + gh - 3, py)) });
    }

    // Clip curve + fill inside plot box cleanly
    ctx.save();
    this._roundRect(ctx, boxX + 1, boxY + 1, boxW - 2, boxH - 2, 11);
    ctx.clip();

    // Translucent wash between curve and 0 dB axis
    ctx.beginPath();
    ctx.moveTo(pts[0].x, midY);
    pts.forEach((p) => ctx.lineTo(p.x, p.y));
    ctx.lineTo(pts[pts.length - 1].x, midY);
    ctx.closePath();
    const fillG = ctx.createLinearGradient(0, gy, 0, gy + gh);
    if (t.isDark) {
      fillG.addColorStop(0, eq.enabled ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.06)');
      fillG.addColorStop(0.5, eq.enabled ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.01)');
      fillG.addColorStop(1, eq.enabled ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.04)');
    } else {
      fillG.addColorStop(0, eq.enabled ? 'rgba(15,23,42,0.18)' : 'rgba(15,23,42,0.04)');
      fillG.addColorStop(0.5, 'rgba(15,23,42,0.02)');
      fillG.addColorStop(1, eq.enabled ? 'rgba(15,23,42,0.14)' : 'rgba(15,23,42,0.03)');
    }
    ctx.fillStyle = fillG;
    ctx.fill();

    // Crisp luminous main response curve
    ctx.beginPath();
    pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.strokeStyle = eq.enabled ? t.text : t.textDim;
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();

    // 8 Interactive Band Nodes
    bands.forEach((b, i) => {
      const bx = gx + this._eqFreqToFrac(b.freq) * gw;
      const by = midY - (this._eqSmoothGains[i] / 6) * (gh / 2);
      const isSel = i === eq.selectedBand;

      if (isSel && eq.enabled) {
        const ng = ctx.createRadialGradient(bx, by, 2, bx, by, 22);
        ng.addColorStop(0, t.isDark ? 'rgba(255,255,255,0.40)' : 'rgba(0,0,0,0.22)');
        ng.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = ng;
        ctx.beginPath();
        ctx.arc(bx, by, 22, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(bx, by, isSel ? 7.5 : 5, 0, Math.PI * 2);
      ctx.fillStyle = isSel ? t.selBg : t.bg;
      ctx.fill();
      ctx.strokeStyle = isSel ? t.selBg : eq.enabled ? t.text : t.textDim;
      ctx.lineWidth = isSel ? 2 : 1.6;
      ctx.stroke();

      if (isSel) {
        ctx.beginPath();
        ctx.arc(bx, by, 2.3, 0, Math.PI * 2);
        ctx.fillStyle = t.selText;
        ctx.fill();
      }
    });

    // Direct tap on graph -> selects nearest band & jumps gain immediately
    this.hitZones.push({
      x: boxX,
      y: boxY,
      w: boxW,
      h: boxH,
      onTap: (tapX, tapY) => {
        this._eqDragBand = -1;
        this.handleEqDragUV('eq_graph', tapX / SCREEN_W, 1 - tapY / SCREEN_H, true);
      },
    });

    // ---- 3. Active Band Precision Inspector Bar (y = 386..442) ----
    const selBand = bands[eq.selectedBand] || bands[0];
    const inspY = 386;
    const inspH = 56;
    this._roundRect(ctx, boxX, inspY, boxW, inspH, 10);
    ctx.fillStyle = t.isDark ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.045)';
    ctx.fill();
    ctx.strokeStyle = t.isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.09)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Left: Frequency & Filter Type
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = t.text;
    ctx.font = '700 17px "IBM Plex Mono", monospace';
    const freqStr = selBand.freq >= 1000 ? `${(selBand.freq / 1000).toFixed(selBand.freq % 1000 ? 1 : 0)} kHz` : `${selBand.freq} Hz`;
    ctx.fillText(freqStr, boxX + 14, inspY + 10);

    ctx.fillStyle = t.textDim;
    ctx.font = '600 9.5px "Inter", sans-serif';
    const typeLabel =
      selBand.type === 'lowshelf' ? 'LOW SHELF' : selBand.type === 'highshelf' ? 'HIGH SHELF' : `BAND 0${eq.selectedBand + 1} · PEQ`;
    this._drawTrackedText(ctx, typeLabel, boxX + 14, inspY + 34, 1.2);

    // Center: [ - ]  +2.5 dB  [ + ] stepper
    const stepMidX = 248;
    const drawMiniBtn = (sym, bx, onTap) => {
      this._roundRect(ctx, bx, inspY + 12, 34, 32, 7);
      ctx.fillStyle = t.isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';
      ctx.fill();
      ctx.fillStyle = t.text;
      ctx.font = '600 18px "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sym, bx + 17, inspY + 28);
      this.hitZones.push({ x: bx - 4, y: inspY + 4, w: 42, h: 48, onTap });
    };
    drawMiniBtn('−', stepMidX - 82, () => this.os.eqAdjustBandGain(eq.selectedBand, -0.5));
    drawMiniBtn('+', stepMidX + 48, () => this.os.eqAdjustBandGain(eq.selectedBand, 0.5));

    ctx.fillStyle = t.text;
    ctx.font = '700 18px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const gTxt = `${selBand.gain > 0 ? '+' : ''}${selBand.gain.toFixed(1)} dB`;
    ctx.fillText(gTxt, stepMidX, inspY + 28);

    // Right: Tappable Q-Factor Pill (cycles WIDE 0.7 / MED 1.4 / TIGHT 2.8)
    const qX = boxX + boxW - 112;
    const qW = 100;
    this._roundRect(ctx, qX, inspY + 10, qW, 36, 8);
    ctx.fillStyle = t.isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';
    ctx.fill();
    ctx.strokeStyle = t.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();
    const qName = selBand.q <= 0.8 ? 'WIDE' : selBand.q <= 1.6 ? 'MED' : 'TIGHT';
    ctx.fillStyle = t.text;
    ctx.font = '600 12px "IBM Plex Mono", monospace';
    ctx.fillText(`Q ${selBand.q.toFixed(1)}`, qX + qW / 2, inspY + 22);
    ctx.fillStyle = t.textSub;
    ctx.font = '600 9px "Inter", sans-serif';
    this._drawTrackedTextCentered(ctx, qName, qX + qW / 2, inspY + 37, 1.3);
    this.hitZones.push({
      x: qX - 2,
      y: inspY + 4,
      w: qW + 4,
      h: 48,
      onTap: () => this.os.eqCycleBandQ(eq.selectedBand),
    });
    ctx.textAlign = 'left';

    // ---- 4. 8-Band Quick Selector Row (y = 456..512) ----
    const rowY = 456;
    const rowH = 54;
    const gap = 4;
    const cellW = (boxW - gap * 7) / 8;
    bands.forEach((b, i) => {
      const cx0 = boxX + i * (cellW + gap);
      const active = i === eq.selectedBand;
      this._roundRect(ctx, cx0, rowY, cellW, rowH, 7);
      ctx.fillStyle = active
        ? t.selBg
        : t.isDark
        ? 'rgba(255,255,255,0.065)'
        : 'rgba(0,0,0,0.055)';
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = active ? t.selText : t.text;
      ctx.font = '600 11.5px "IBM Plex Mono", monospace';
      ctx.fillText(b.label, cx0 + cellW / 2, rowY + 19);

      ctx.fillStyle = active ? t.selSub : b.gain !== 0 ? t.textSub : t.textDim;
      ctx.font = '500 10px "IBM Plex Mono", monospace';
      ctx.fillText(`${b.gain > 0 ? '+' : ''}${b.gain.toFixed(1)}`, cx0 + cellW / 2, rowY + 38);

      this.hitZones.push({
        x: cx0,
        y: rowY,
        w: cellW,
        h: rowH,
        onTap: () => this.os.eqSelectBand(i),
      });
    });
    ctx.textAlign = 'left';

    // ---- 5. Bottom Preset Strip (y = 526..562) ----
    this._renderEqPresetStrip(ctx, t, 526, 36);

    // Bottom Micro-Hint
    ctx.font = '500 10.5px "IBM Plex Mono", monospace';
    ctx.fillStyle = t.textDim;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('WHEEL ±0.5dB · PTT NEXT BAND · DRAG CURVE', SCREEN_W / 2, 594);
    ctx.textAlign = 'left';
  }

  _renderEqPresetStrip(ctx, t, y, h) {
    const eq = this.os.eq;
    const presets = EQ_PRESETS.filter((p) => p.id !== 'custom');
    const padX = 20;
    const gap = 8;
    const w = (SCREEN_W - padX * 2 - gap * (presets.length - 1)) / presets.length;
    presets.forEach((p, idx) => {
      const px = padX + idx * (w + gap);
      const active = eq.enabled && eq.preset === p.id;
      this._roundRect(ctx, px, y, w, h, 8);
      ctx.fillStyle = active
        ? t.selBg
        : t.isDark
        ? 'rgba(255,255,255,0.065)'
        : 'rgba(0,0,0,0.055)';
      ctx.fill();
      if (!active) {
        ctx.strokeStyle = t.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.fillStyle = active ? t.selText : t.textSub;
      ctx.font = '600 10.5px "Inter", sans-serif';
      ctx.textBaseline = 'middle';
      this._drawTrackedTextCentered(ctx, p.label, px + w / 2, y + h / 2, 1.2);
      this.hitZones.push({
        x: px,
        y,
        w,
        h,
        onTap: () => this.os.eqApplyPreset(p.id),
      });
    });
  }

  // =========================================================================
  // POWER MENU SCREEN (Original Rabbit R1 Power Flow adapted to our Minimalist Darkroom Aesthetic)
  // =========================================================================
  _renderPowerMenuScreen(ctx, t, view, tSec) {
    const items = this.os.getViewItems(view);
    const sel = items[view.selectedIndex] || items[0];
    const pending = view.meta?.confirmAction;
    const isDanger = Boolean(sel?.danger || pending === 'shutdown');
    const isReboot = sel?.id === 'reboot' || pending === 'reboot';

    // Restrained moody darkroom aura shifting subtly by selected power action
    if (t.isDark) {
      const auraColors = isDanger
        ? ['rgba(220, 62, 54, 0.34)', 'rgba(110, 24, 24, 0.14)']
        : isReboot
        ? ['rgba(108, 152, 238, 0.34)', 'rgba(48, 72, 148, 0.14)']
        : ['rgba(180, 184, 194, 0.22)', 'rgba(72, 74, 82, 0.10)'];
      this._drawRadialBloom(ctx, SCREEN_W / 2, 224, 235, [
        [0, auraColors[0]],
        [0.52, auraColors[1]],
        [1, 'rgba(0, 0, 0, 0)'],
      ]);
      if (this._grainCanvas) {
        ctx.save();
        ctx.globalAlpha = 0.36;
        ctx.drawImage(this._grainCanvas, 0, 0, SCREEN_W, SCREEN_H);
        ctx.restore();
      }
    }

    this._renderTopBar(ctx, t, { isHome: false, centerTitle: 'POWER' });

    // Minimal frosted geometric power / restart emblem floating above the action pills
    const cx = SCREEN_W / 2;
    const cy = 206;
    const r = 46;

    ctx.save();
    ctx.strokeStyle = isDanger
      ? 'rgba(255, 168, 160, 0.88)'
      : isReboot
      ? 'rgba(220, 236, 255, 0.90)'
      : t.textSub;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';

    if (isReboot) {
      // Gently rotating open circular restart arc
      const rot = tSec * 0.75;
      ctx.beginPath();
      ctx.arc(cx, cy, r, rot, rot + Math.PI * 1.52);
      ctx.stroke();
      // Minimal arrow tip
      const ax = cx + Math.cos(rot + Math.PI * 1.52) * r;
      const ay = cy + Math.sin(rot + Math.PI * 1.52) * r;
      ctx.beginPath();
      ctx.arc(ax, ay, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fill();
    } else {
      // Classic ultra-clean open power ring + top stem
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI * 0.28, Math.PI * 1.28);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy - r - 10);
      ctx.lineTo(cx, cy - 8);
      ctx.stroke();
    }
    ctx.restore();

    // Prompt heading
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = t.text;
    ctx.font = '600 18px "Inter", sans-serif';
    const heading =
      pending === 'reboot'
        ? 'RESTART DEVICE?'
        : pending === 'shutdown'
        ? 'POWER OFF DEVICE?'
        : 'DEVICE POWER';
    this._drawTrackedTextCentered(ctx, heading, cx, 304, 2.2);

    ctx.fillStyle = t.textSub;
    ctx.font = '400 13px "Inter", sans-serif';
    const hint = pending
      ? 'Press PTT or tap to confirm'
      : 'Scroll wheel to select · PTT to confirm';
    ctx.fillText(hint, cx, 334);

    // Clean Sudo-style action rows (full-width inverted pure-white selection bar)
    const startY = 382;
    const rowH = 66;
    const gap = 10;

    items.forEach((item, idx) => {
      const y = startY + idx * (rowH + gap);
      const selected = idx === view.selectedIndex;
      const rx = 28;
      const rw = SCREEN_W - 56;

      this._roundRect(ctx, rx, y, rw, rowH, 8);
      if (selected) {
        ctx.fillStyle = item.danger ? '#dc3c36' : t.selBg;
        ctx.fill();
      } else {
        ctx.fillStyle = t.isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)';
        ctx.fill();
        ctx.strokeStyle = t.divider;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '600 16px "Inter", sans-serif';
      ctx.fillStyle = selected
        ? item.danger
          ? '#ffffff'
          : t.selText
        : item.danger
        ? '#f87171'
        : t.text;
      this._drawTrackedTextCentered(ctx, item.label, cx, y + 24, 1.8);

      if (item.sub) {
        ctx.font = '400 12px "Inter", sans-serif';
        ctx.fillStyle = selected
          ? item.danger
            ? 'rgba(255,255,255,0.82)'
            : t.selSub
          : t.textSub;
        ctx.fillText(item.sub, cx, y + 46);
      }

      this.hitZones.push({
        x: rx,
        y,
        w: rw,
        h: rowH,
        onTap: () => {
          view.selectedIndex = idx;
          this.os.activateItem(item);
        },
      });
    });

    ctx.textAlign = 'left';
  }

  // =========================================================================
  // REBOOTING / SHUTTING DOWN / POWERED OFF RITUALS
  // =========================================================================
  _renderPowerTransition(ctx, now, tSec) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);

    if (this.os.powerState === 'OFF') {
      // Unlit powered-off state (tiny dim prompt only barely visible so simulator user knows how to boot)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
      ctx.font = '500 11px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('POWERED OFF · PRESS PTT TO BOOT', SCREEN_W / 2, SCREEN_H / 2);
      ctx.textAlign = 'left';
      return;
    }

    const age = (now - this.os.powerStateAt) / 1000;
    const isReboot = this.os.powerState === 'REBOOTING';
    const totalDur = isReboot ? 1.65 : 1.45;
    const fade = Math.max(0, 1 - Math.max(0, age - 0.55) / (totalDur - 0.55));
    const blurPx = Math.min(12, Math.max(0, age - 0.4) * 10);

    ctx.save();
    ctx.globalAlpha = fade;
    if (blurPx > 0.3) ctx.filter = `blur(${blurPx.toFixed(1)}px)`;

    const cx = SCREEN_W / 2;
    const cy = SCREEN_H * 0.46;

    this._drawRadialBloom(ctx, cx, cy, 220, [
      [0, isReboot ? 'rgba(108, 152, 238, 0.36)' : 'rgba(220, 62, 54, 0.30)'],
      [0.6, 'rgba(0, 0, 0, 0)'],
      [1, 'rgba(0, 0, 0, 0)'],
    ]);

    ctx.strokeStyle = isReboot ? 'rgba(225, 238, 255, 0.9)' : 'rgba(255, 168, 160, 0.85)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    if (isReboot) {
      const rot = tSec * 3.2;
      ctx.beginPath();
      ctx.arc(cx, cy, 38, rot, rot + Math.PI * 1.45);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, 38, -Math.PI * 0.28, Math.PI * 1.28);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy - 48);
      ctx.lineTo(cx, cy - 8);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.84)';
    ctx.font = '600 14px "Inter", sans-serif';
    ctx.textBaseline = 'middle';
    this._drawTrackedTextCentered(
      ctx,
      isReboot ? 'RESTARTING' : 'POWERING OFF',
      cx,
      cy + 84,
      3.4
    );
    ctx.fillStyle = 'rgba(148, 178, 255, 0.55)';
    ctx.font = '500 10.5px "IBM Plex Mono", monospace';
    this._drawTrackedTextCentered(ctx, OS_BRAND.wordmark, cx, cy + 110, 2.4);
    ctx.restore();

    if (this._grainCanvas) {
      ctx.save();
      ctx.globalAlpha = 0.34 * fade;
      ctx.drawImage(this._grainCanvas, 0, 0, SCREEN_W, SCREEN_H);
      ctx.restore();
    }
  }

  // =========================================================================
  // TOP STATUS BAR (Exact Sudo SP-01 grammar: Home = left wordmark, Sub = ← + center wordmark, Right = Wi-Fi / BT / Bat)
  // =========================================================================
  _renderTopBar(ctx, t, { isHome = false, centerTitle = OS_BRAND.wordmark } = {}) {
    const barH = 54;
    const cy = 28;

    ctx.textBaseline = 'middle';

    if (isHome) {
      ctx.fillStyle = t.textSub;
      ctx.font = '600 12.5px "Inter", sans-serif';
      ctx.textAlign = 'left';
      this._drawTrackedText(ctx, OS_BRAND.wordmark, 26, cy, 2.2);
    } else {
      // Back arrow ← (generous touch zone)
      ctx.fillStyle = t.text;
      ctx.font = '500 22px "Inter", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('←', 24, cy - 1);

      this.hitZones.push({
        x: 6,
        y: 4,
        w: 76,
        h: 48,
        onTap: () => this.os.popView(),
      });

      // Centered tracked wordmark
      ctx.fillStyle = t.textSub;
      ctx.font = '600 13px "Inter", sans-serif';
      ctx.textAlign = 'center';
      this._drawTrackedTextCentered(ctx, centerTitle, SCREEN_W / 2, cy, 2.4);
    }

    // Right status icons: [Wi-Fi] [BT] [Battery]
    // 1. Battery icon (x = 430..456)
    const pct = Math.max(0, Math.min(100, this.os.batteryPct));
    const bx = 432;
    const by = cy - 6;
    ctx.strokeStyle = t.textSub;
    ctx.lineWidth = 1.4;
    this._roundRect(ctx, bx, by, 22, 12, 2.5);
    ctx.stroke();
    ctx.fillStyle = t.textSub;
    ctx.fillRect(bx + 23, by + 3.5, 2, 5);
    ctx.fillStyle = pct > 20 ? t.text : '#ef4444';
    ctx.fillRect(bx + 2.5, by + 2.5, Math.max(2, (17 * pct) / 100), 7);

    // 2. Bluetooth vector rune (x = 412)
    const bt = this.os.getConnectedBt();
    this._drawBluetoothIcon(ctx, 412, cy, bt ? t.text : t.textDim, Boolean(bt));

    // 3. Wi-Fi vector arcs (x = 386) + subtle countdown seconds if auto-disabling
    const wifiColor =
      this.os.wifiState === 'ON'
        ? t.text
        : this.os.wifiState === 'WAKING'
        ? '#f59e0b'
        : t.textDim;
    this._drawWifiIcon(ctx, 386, cy + 3, wifiColor, this.os.wifiState === 'OFF');

    let nextRightX = 368;
    if (this.os.wifiState === 'ON' && this.os.wifiCountdown > 0) {
      ctx.fillStyle = t.textSub;
      ctx.font = '500 11px "IBM Plex Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${Math.ceil(this.os.wifiCountdown)}s`, nextRightX, cy);
      nextRightX -= 28;
    }

    // 4. Proposal 5: Minimal top-right Volume readout pill (tap to open right-edge light bar)
    const volPct = Math.round(this.os.audio.volume * 100);
    const volActive = this.os.isVolumeOverlayActive();
    const volLabel = volPct === 0 ? '00' : `${volPct}`;
    const pillW = 34;
    const pillX = nextRightX - pillW;
    if (volActive) {
      this._roundRect(ctx, pillX, cy - 11, pillW, 22, 6);
      ctx.fillStyle = t.isDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.10)';
      ctx.fill();
    }
    ctx.font = '600 12px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle =
      volPct === 0 ? '#ef4444' : volActive ? t.text : t.textSub;
    ctx.fillText(volLabel, pillX + pillW / 2, cy);

    this.hitZones.push({
      x: pillX - 10,
      y: 2,
      w: pillW + 20,
      h: 48,
      onTap: () => this.os.toggleVolumeOverlay(),
    });

    // Subtle top-center pull handle whisper (barely visible 26×2px indicator for top pull-down brightness)
    ctx.fillStyle = t.isDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.14)';
    this._roundRect(ctx, SCREEN_W / 2 - 14, 5, 28, 2.5, 1.5);
    ctx.fill();

    ctx.textAlign = 'left';
    return barH;
  }

  _drawWifiIcon(ctx, cx, cy, color, isOff) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.globalAlpha = isOff ? 0.35 : 0.95;

    [4.2, 7.6, 11].forEach((r) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI * 0.78, -Math.PI * 0.22);
      ctx.stroke();
    });
    ctx.beginPath();
    ctx.arc(cx, cy, 1.3, 0, Math.PI * 2);
    ctx.fill();

    if (isOff) {
      ctx.beginPath();
      ctx.moveTo(cx - 7, cy - 9);
      ctx.lineTo(cx + 7, cy + 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawBluetoothIcon(ctx, cx, cy, color, connected) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.globalAlpha = connected ? 0.95 : 0.32;

    ctx.beginPath();
    ctx.moveTo(cx - 3.5, cy - 3.2);
    ctx.lineTo(cx + 3.5, cy + 3.2);
    ctx.lineTo(cx, cy + 6.5);
    ctx.lineTo(cx, cy - 6.5);
    ctx.lineTo(cx + 3.5, cy - 3.2);
    ctx.lineTo(cx - 3.5, cy + 3.2);
    ctx.stroke();
    ctx.restore();
  }

  // =========================================================================
  // SCREEN 1: HOME MENU
  // Sudo SP-01 monochrome navigation + 7 original grainy backdrops w/ wheel parallax
  // =========================================================================
  _renderHomeScreen(ctx, t, view, dt, timeSec, now) {
    const { key: activeKey, currentArt } = this.os.getHomeHeroState();
    if (activeKey !== this._heroKey) {
      this._prevHeroKey = this._heroKey;
      this._heroKey = activeKey;
      this._heroFade = 0;
    }
    if (this._heroFade < 1) {
      this._heroFade = Math.min(1, this._heroFade + dt * 4.8);
    }

    // 1. Render crossfading dreamy film-grain atmospheric backdrop with scroll-wheel parallax
    const parallax = {
      y: Math.max(-46, Math.min(46, this._wheelOffset)),
      tilt: this._wheelTilt,
      orbitBoost: this._orbitBoost,
    };
    const baseAlpha = t.isDark ? 0.96 : 0.65;
    if (this._prevHeroKey && this._heroFade < 1) {
      ctx.save();
      ctx.globalAlpha = baseAlpha * (1 - this._heroFade);
      this._renderHomeBackdrop(ctx, this._prevHeroKey, timeSec, currentArt, parallax);
      ctx.restore();
    }
    ctx.save();
    ctx.globalAlpha = baseAlpha * this._heroFade;
    this._renderHomeBackdrop(ctx, this._heroKey, timeSec, currentArt, parallax);
    ctx.restore();

    // Fine skylrk.com stippled film-grain texture across the atmospheric field
    if (this._grainCanvas) {
      ctx.save();
      ctx.globalAlpha = t.isDark ? 0.42 : 0.24;
      ctx.drawImage(this._grainCanvas, 0, 0, SCREEN_W, SCREEN_H);
      ctx.restore();
    }

    // Smooth left-to-right + top/bottom obsidian vignette so SP-01 typography stays razor-sharp
    const gradX = ctx.createLinearGradient(88, 0, SCREEN_W, 0);
    if (t.isDark) {
      gradX.addColorStop(0, 'rgba(0,0,0,0.96)');
      gradX.addColorStop(0.38, 'rgba(0,0,0,0.78)');
      gradX.addColorStop(0.66, 'rgba(0,0,0,0.12)');
      gradX.addColorStop(1, 'rgba(0,0,0,0.18)');
    } else {
      const rgb = this.os.theme === 'te' ? '236,233,225' : '245,247,250';
      gradX.addColorStop(0, `rgba(${rgb},0.96)`);
      gradX.addColorStop(0.42, `rgba(${rgb},0.78)`);
      gradX.addColorStop(1, `rgba(${rgb},0.10)`);
    }
    ctx.fillStyle = gradX;
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);

    if (t.isDark) {
      const gradY = ctx.createLinearGradient(0, 0, 0, SCREEN_H);
      gradY.addColorStop(0, 'rgba(0,0,0,0.86)');
      gradY.addColorStop(0.16, 'rgba(0,0,0,0)');
      gradY.addColorStop(0.84, 'rgba(0,0,0,0)');
      gradY.addColorStop(1, 'rgba(0,0,0,0.88)');
      ctx.fillStyle = gradY;
      ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    }

    // 2. Top status bar (Home variant: left wordmark, right icons)
    this._renderTopBar(ctx, t, { isHome: true });

    // 3. Left Vertical Tracked ALL-CAPS Navigation Stack (no icons, no boxes — pure SP-01!)
    const items = this.os.getViewItems(view);
    const compact = this.os.dpi <= 180;
    const itemSpacing = compact ? 58 : 70;
    const totalH = items.length * itemSpacing;
    const startY = Math.round((SCREEN_H - totalH) / 2) + 26;

    items.forEach((item, idx) => {
      const y = startY + idx * itemSpacing;
      const selected = idx === view.selectedIndex;

      if (selected) {
        ctx.fillStyle = t.text;
        ctx.beginPath();
        ctx.arc(30, y, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.font = selected
        ? compact
          ? '600 20px "Inter", sans-serif'
          : '600 23px "Inter", sans-serif'
        : compact
        ? '500 19px "Inter", sans-serif'
        : '500 22px "Inter", sans-serif';
      ctx.fillStyle = selected ? t.text : t.textSub;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';

      this._drawTrackedText(ctx, item.label, 48, y, 2.2);

      if (item.isPlayingItem) {
        const pulse = 0.45 + 0.55 * Math.sin(now * 0.007);
        ctx.save();
        ctx.fillStyle = t.text;
        ctx.globalAlpha = pulse;
        ctx.beginPath();
        ctx.arc(246, y, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      this.hitZones.push({
        x: 16,
        y: y - itemSpacing / 2,
        w: SCREEN_W - 32,
        h: itemSpacing,
        onTap: () => {
          view.selectedIndex = idx;
          this.os.activateItem(item);
        },
      });
    });

    if (this.os.currentTrack) {
      ctx.fillStyle = t.textDim;
      ctx.font = '500 11.5px "IBM Plex Mono", monospace';
      ctx.textBaseline = 'bottom';
      const status = `${this.os.audio.isPlaying ? '▶' : '❚❚'} ${this.os.currentTrack.title} — ${this.os.currentTrack.artist}`;
      ctx.fillText(this._truncate(ctx, status, SCREEN_W - 52), 26, SCREEN_H - 22);
    }
  }

  // =========================================================================
  // 7 ORIGINAL DREAMY GRAINY ATMOSPHERIC BACKDROPS WITH WHEEL PARALLAX (#2)
  // =========================================================================
  _renderHomeBackdrop(ctx, key, tSec, currentArt, p = { y: 0, tilt: 0, orbitBoost: 0 }) {
    const cx = SCREEN_W * 0.74;
    const cy = SCREEN_H * 0.50;
    const bgY = p.y * 0.22;    // distant nebula subtle drift
    const midY = p.y * 0.58;   // mid-depth out-of-focus bokeh parallax
    const fgY = p.y * 1.05;    // foreground sculpture elastic inertia
    const tilt = p.tilt || 0;

    ctx.save();

    if (key === 'local_hub') {
      // 030 × SKYLRK: Cobalt backlit aura + dreamy psychedelic chromatic bokeh + perforated Attractor ring
      this._drawRadialBloom(ctx, cx, cy + bgY, 275, [
        [0, 'rgba(45, 107, 255, 0.52)'],
        [0.44, 'rgba(116, 78, 218, 0.26)'],
        [0.80, 'rgba(46, 24, 88, 0.12)'],
        [1, 'rgba(0, 0, 0, 0)'],
      ]);
      this._drawBokehCloud(ctx, cx + 16, cy + 56 + midY + Math.sin(tSec * 0.6) * 6, 42, 'rgba(255, 88, 132, 0.46)');
      this._drawBokehCloud(ctx, cx - 50, cy - 84 + midY * 0.7 + Math.cos(tSec * 0.5) * 6, 36, 'rgba(86, 212, 184, 0.40)');
      this._drawBokehCloud(ctx, cx + 64, cy - 42 + midY * 1.15 + Math.sin(tSec * 0.7 + 1) * 5, 28, 'rgba(232, 184, 118, 0.34)');

      const fy = Math.sin(tSec * 0.75) * 4 + fgY;
      const dx = cx + 6;
      const dy = cy + fy;
      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(tilt + tSec * 0.08 + (p.orbitBoost || 0) * 0.4);
      ctx.beginPath();
      ctx.arc(0, 8, 68, 0, Math.PI * 2);
      ctx.arc(0, 8, 22, 0, Math.PI * 2, true);
      ctx.fillStyle = 'rgba(14, 14, 48, 0.38)';
      ctx.fill('evenodd');

      ctx.beginPath();
      ctx.arc(0, 0, 68, 0, Math.PI * 2);
      ctx.arc(0, 0, 22, 0, Math.PI * 2, true);
      const discG = ctx.createLinearGradient(-68, -68, 68, 68);
      discG.addColorStop(0, 'rgba(255, 255, 255, 0.94)');
      discG.addColorStop(0.55, 'rgba(222, 228, 255, 0.74)');
      discG.addColorStop(1, 'rgba(148, 152, 238, 0.50)');
      ctx.fillStyle = discG;
      ctx.fill('evenodd');

      // Graduated parametric attractor perforations around ring
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const wave = Math.sin(a * 2 + tSec * 0.6) * 0.5 + 0.5;
        const dotR = 1.6 + wave * 2.6;
        const rad = 45;
        ctx.fillStyle = 'rgba(14, 16, 48, 0.46)';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * rad, Math.sin(a) * rad, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(0, 0, 68, -Math.PI * 0.85, -Math.PI * 0.15);
      ctx.stroke();
      ctx.restore();
    } else if (key === 'spotify') {
      // Previous curved 3-arc waveform + dreamy SKYLRK mint/orchid bokeh haze
      this._drawRadialBloom(ctx, cx, cy + bgY, 270, [
        [0, 'rgba(91, 186, 170, 0.48)'],
        [0.46, 'rgba(54, 134, 128, 0.24)'],
        [1, 'rgba(0, 0, 0, 0)'],
      ]);
      this._drawBokehCloud(ctx, cx - 48, cy + 74 + midY + Math.sin(tSec * 0.6) * 6, 42, 'rgba(148, 124, 224, 0.36)');
      this._drawBokehCloud(ctx, cx + 52, cy - 76 + midY * 0.8 + Math.cos(tSec * 0.55) * 6, 34, 'rgba(134, 239, 172, 0.42)');
      this._drawBokehCloud(ctx, cx + 42, cy + 46 + midY * 1.1 + Math.sin(tSec * 0.5 + 2) * 5, 26, 'rgba(255, 118, 164, 0.26)');

      ctx.save();
      ctx.translate(cx + 6, cy + fgY);
      ctx.rotate(tilt * 0.8);
      for (let i = 0; i < 3; i++) {
        const yOff = (i - 1) * 34 + Math.sin(tSec * 0.9 + i * 0.9) * 4 + (i - 1) * p.y * 0.16;
        const w = 52 + (1 - Math.abs(i - 1)) * 18;
        ctx.beginPath();
        ctx.moveTo(-w, yOff + 8);
        ctx.quadraticCurveTo(0, yOff - 22, w, yOff + 8);
        ctx.strokeStyle = i === 1 ? 'rgba(235, 255, 246, 0.86)' : 'rgba(175, 240, 216, 0.52)';
        ctx.lineWidth = i === 1 ? 10 : 7;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
      ctx.restore();
    } else if (key === 'albums') {
      this._drawRadialBloom(ctx, cx, cy + bgY, 260, [
        [0, 'rgba(186, 98, 148, 0.44)'],
        [0.48, 'rgba(118, 48, 98, 0.24)'],
        [1, 'rgba(0, 0, 0, 0)'],
      ]);
      this._drawBokehCloud(ctx, cx + 56, cy - 86 + midY + Math.sin(tSec * 0.5) * 5, 36, 'rgba(239, 156, 194, 0.36)');
      this._drawBokehCloud(ctx, cx - 50, cy + 88 + midY * 0.8 + Math.cos(tSec * 0.6) * 5, 34, 'rgba(91, 186, 210, 0.34)');

      const fy = Math.sin(tSec * 0.7) * 4;
      ctx.save();
      ctx.translate(cx - 10, cy - 12 - fy * 0.6 + midY * 0.75);
      ctx.rotate(-0.14 - tilt * 0.7);
      this._roundRect(ctx, -56, -56, 112, 112, 16);
      const backG = ctx.createLinearGradient(-56, -56, 56, 56);
      backG.addColorStop(0, 'rgba(244, 192, 218, 0.62)');
      backG.addColorStop(1, 'rgba(112, 52, 88, 0.44)');
      ctx.fillStyle = backG;
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(cx + 14, cy + 12 + fy + fgY);
      ctx.rotate(0.06 + tilt);
      this._roundRect(ctx, -58, -58, 116, 116, 16);
      const frontG = ctx.createLinearGradient(-58, -58, 58, 58);
      frontG.addColorStop(0, 'rgba(255, 248, 252, 0.90)');
      frontG.addColorStop(0.6, 'rgba(226, 206, 224, 0.72)');
      frontG.addColorStop(1, 'rgba(156, 124, 158, 0.52)');
      ctx.fillStyle = frontG;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    } else if (key === 'songs') {
      this._drawRadialBloom(ctx, cx, cy + bgY, 265, [
        [0, 'rgba(91, 186, 210, 0.44)'],
        [0.5, 'rgba(64, 131, 199, 0.22)'],
        [1, 'rgba(0, 0, 0, 0)'],
      ]);

      const orbs = [
        { ang: 0.4, rx: 94, ry: 120, z: -0.7, r: 34, col: 'rgba(255, 84, 125, 0.48)' },
        { ang: 1.6, rx: 86, ry: 106, z: -0.4, r: 28, col: 'rgba(191, 108, 224, 0.46)' },
        { ang: 2.9, rx: 100, ry: 130, z: -0.8, r: 38, col: 'rgba(91, 159, 153, 0.44)' },
        { ang: 4.1, rx: 72, ry: 94, z: 0.3, r: 20, col: 'rgba(218, 238, 255, 0.74)' },
        { ang: 5.3, rx: 80, ry: 102, z: 0.8, r: 26, col: 'rgba(244, 248, 255, 0.90)' },
      ];

      orbs.forEach((o) => {
        const a = o.ang + tSec * 0.24 + (p.orbitBoost || 0) * (o.z < 0 ? 0.4 : 1.0);
        const depthShift = o.z < 0 ? midY * 0.65 : fgY * 1.1;
        const ox = cx + Math.cos(a) * o.rx;
        const oy = cy + Math.sin(a) * o.ry + depthShift;
        if (o.z < 0) {
          this._drawBokehCloud(ctx, ox, oy, o.r * 1.45, o.col);
        } else {
          const g = ctx.createRadialGradient(ox - o.r * 0.3, oy - o.r * 0.3, 2, ox, oy, o.r);
          g.addColorStop(0, '#ffffff');
          g.addColorStop(0.55, o.col);
          g.addColorStop(1, 'rgba(40, 70, 120, 0.28)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(ox, oy, o.r, 0, Math.PI * 2);
          ctx.fill();
        }
      });
    } else if (key === 'equalizer') {
      // 030 × SKYLRK: Psychedelic amber-violet-magenta acoustic haze + 5 frosted fader pillars
      this._drawRadialBloom(ctx, cx, cy + bgY, 270, [
        [0, 'rgba(228, 134, 96, 0.44)'],
        [0.46, 'rgba(148, 86, 214, 0.28)'],
        [1, 'rgba(0, 0, 0, 0)'],
      ]);
      this._drawBokehCloud(ctx, cx - 44, cy - 78 + midY + Math.sin(tSec * 0.6) * 6, 40, 'rgba(255, 116, 152, 0.42)');
      this._drawBokehCloud(ctx, cx + 52, cy + 74 + midY * 0.8 + Math.cos(tSec * 0.55) * 6, 42, 'rgba(92, 178, 248, 0.40)');
      this._drawBokehCloud(ctx, cx - 52, cy + 54 + midY * 1.1 + Math.sin(tSec * 0.5 + 1.5) * 5, 30, 'rgba(246, 198, 116, 0.32)');

      ctx.save();
      ctx.translate(cx + 4, cy + fgY);
      ctx.rotate(tilt * 0.65);
      const bars = [
        { x: -56, h: 68, phase: 0.2 },
        { x: -28, h: 108, phase: 1.1 },
        { x: 0, h: 132, phase: 2.0 },
        { x: 28, h: 92, phase: 2.9 },
        { x: 56, h: 58, phase: 3.8 },
      ];
      bars.forEach((b, idx) => {
        const dynH = b.h + Math.sin(tSec * 1.1 + b.phase + (p.orbitBoost || 0) * 1.6) * 14;
        const bw = 14;
        const bx = b.x - bw / 2;
        const by = -dynH / 2 + (idx - 2) * p.y * 0.08;
        this._roundRect(ctx, bx, by, bw, dynH, bw / 2);
        const bg = ctx.createLinearGradient(bx, by, bx, by + dynH);
        bg.addColorStop(0, idx === 2 ? 'rgba(255, 250, 244, 0.94)' : 'rgba(245, 236, 226, 0.72)');
        bg.addColorStop(0.55, 'rgba(208, 198, 214, 0.44)');
        bg.addColorStop(1, 'rgba(128, 146, 192, 0.24)');
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
        ctx.lineWidth = 1;
        ctx.stroke();
      });
      ctx.restore();
    } else if (key === 'bluetooth') {
      this._drawRadialBloom(ctx, cx, cy + bgY, 260, [
        [0, 'rgba(64, 131, 199, 0.50)'],
        [0.48, 'rgba(72, 92, 190, 0.24)'],
        [1, 'rgba(0, 0, 0, 0)'],
      ]);

      const floatA = Math.sin(tSec * 0.85) * 6;
      const floatB = Math.cos(tSec * 0.85) * 6;
      this._drawBokehCloud(ctx, cx + 4, cy + midY, 58, 'rgba(130, 210, 255, 0.34)');

      this._drawFrostedCapsule(ctx, cx - 32, cy - 28 + floatA + fgY * 0.9, 40, 76, -0.22 + tilt, '#eef6ff', '#6aa8e2');
      this._drawFrostedCapsule(ctx, cx + 34, cy + 28 + floatB + fgY * 1.15, 40, 76, 0.22 - tilt, '#f5f8ff', '#809de8');
    } else if (key === 'system') {
      // 030 Lab: Architectural studio spotlight cone over matte-ceramic calibration dial
      ctx.save();
      const coneG = ctx.createLinearGradient(cx + 68, 40, cx - 24, cy + 160);
      coneG.addColorStop(0, 'rgba(238, 244, 255, 0.26)');
      coneG.addColorStop(0.55, 'rgba(170, 190, 224, 0.10)');
      coneG.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = coneG;
      ctx.beginPath();
      ctx.moveTo(cx + 56, 30);
      ctx.lineTo(cx + 150, cy + 180);
      ctx.lineTo(cx - 110, cy + 180);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      this._drawRadialBloom(ctx, cx, cy + bgY, 260, [
        [0, 'rgba(218, 218, 236, 0.34)'],
        [0.48, 'rgba(118, 92, 196, 0.20)'],
        [1, 'rgba(0, 0, 0, 0)'],
      ]);
      // Subtle SKYLRK chromatic prism bokeh edging the architectural spotlight cone
      this._drawBokehCloud(ctx, cx - 52, cy - 74 + midY + Math.sin(tSec * 0.5) * 5, 36, 'rgba(255, 108, 146, 0.34)');
      this._drawBokehCloud(ctx, cx + 58, cy + 78 + midY * 0.8 + Math.cos(tSec * 0.5) * 5, 34, 'rgba(92, 186, 238, 0.34)');

      const fy = Math.sin(tSec * 0.65) * 4 + fgY;
      const dx = cx + 6;
      const dy = cy + fy;
      const r = 64;

      const dialG = ctx.createRadialGradient(dx - 20, dy - 22, 6, dx, dy, r);
      dialG.addColorStop(0, 'rgba(252, 252, 254, 0.94)');
      dialG.addColorStop(0.62, 'rgba(210, 214, 222, 0.82)');
      dialG.addColorStop(1, 'rgba(116, 122, 134, 0.64)');
      ctx.fillStyle = dialG;
      ctx.beginPath();
      ctx.arc(dx, dy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Single 030 cobalt optical index dot
      const ang = tSec * 0.35 - 0.8 + (p.orbitBoost || 0) * 1.4;
      const indX = dx + Math.cos(ang) * 40;
      const indY = dy + Math.sin(ang) * 40;
      ctx.fillStyle = '#2d6bff';
      ctx.beginPath();
      ctx.arc(indX, indY, 6.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      if (currentArt) {
        const [r, g, b] = hexToRgb(currentArt.fg || '#6c8eee');
        this._drawRadialBloom(ctx, cx, cy + bgY, 265, [
          [0, `rgba(${r}, ${g}, ${b}, 0.42)`],
          [0.55, `rgba(${r}, ${g}, ${b}, 0.16)`],
          [1, 'rgba(0, 0, 0, 0)'],
        ]);
        const artCanvas = getAlbumArtCanvas(currentArt, 384);
        const artSize = 330;
        ctx.save();
        ctx.globalAlpha = 0.72;
        ctx.drawImage(artCanvas, SCREEN_W - artSize * 0.72, (SCREEN_H - artSize) / 2 + fgY * 0.5, artSize, artSize);
        ctx.restore();
      } else {
        this._drawBokehCloud(ctx, cx - 34, cy - 58 + midY + Math.sin(tSec * 0.6) * 8, 125, 'rgba(148, 232, 206, 0.40)');
        this._drawBokehCloud(ctx, cx + 48, cy - 26 + midY * 0.7 + Math.cos(tSec * 0.55) * 8, 120, 'rgba(244, 168, 206, 0.40)');
        this._drawBokehCloud(ctx, cx + 6, cy + 68 + midY * 1.1 + Math.sin(tSec * 0.5 + 1) * 8, 130, 'rgba(116, 162, 242, 0.44)');

        const fy = Math.sin(tSec * 0.7) * 5 + fgY;
        const ox = cx + 6;
        const oy = cy + fy;
        const orbG = ctx.createRadialGradient(ox - 18, oy - 20, 4, ox, oy, 54);
        orbG.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
        orbG.addColorStop(0.55, 'rgba(226, 236, 255, 0.72)');
        orbG.addColorStop(1, 'rgba(128, 152, 214, 0.34)');
        ctx.fillStyle = orbG;
        ctx.beginPath();
        ctx.arc(ox, oy, 54, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  _drawFrostedCapsule(ctx, x, y, w, h, rot, cLight, cMid) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    this._roundRect(ctx, -w / 2, -h / 2, w, h, w / 2);
    const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    g.addColorStop(0, cLight);
    g.addColorStop(0.65, cMid);
    g.addColorStop(1, 'rgba(20, 32, 64, 0.50)');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  _drawBokehCloud(ctx, x, y, r, color) {
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(0.45, color.replace(/[\d.]+\)$/, (m) => `${parseFloat(m) * 0.45})`));
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawRadialBloom(ctx, cx, cy, radius, stops) {
    const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, radius);
    stops.forEach(([pos, col]) => g.addColorStop(pos, col));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
  }

  // =========================================================================
  // SCREENS 2 & 3: PLAYLIST HEADER + HAIRLINE TRACK LIST WITH INVERTED WHITE SELECTION BAR
  // =========================================================================
  _renderListScreen(ctx, t, view) {
    const topY = this._renderTopBar(ctx, t, {
      isHome: false,
      centerTitle: view.title || 'R1 AUDIO',
    });

    let listTop = topY + 6;

    // Optional Sudo SP-01 Playlist / Album Header (Square cover left + Title & Song Count right)
    const header = view.meta?.header;
    if (header) {
      const hPadX = 24;
      const artSize = 86;
      const hY = topY + 12;

      if (header.art) {
        const artCanvas = getAlbumArtCanvas(header.art, 160);
        ctx.save();
        this._roundRect(ctx, hPadX, hY, artSize, artSize, 5);
        ctx.clip();
        ctx.drawImage(artCanvas, hPadX, hY, artSize, artSize);
        ctx.restore();
      }

      const tx = hPadX + artSize + 18;
      ctx.fillStyle = t.text;
      ctx.font = '700 24px "Inter", sans-serif';
      ctx.textBaseline = 'top';
      ctx.fillText(this._truncate(ctx, header.title, SCREEN_W - tx - 24), tx, hY + 14);

      ctx.fillStyle = t.textSub;
      ctx.font = '600 12px "Inter", sans-serif';
      this._drawTrackedText(ctx, header.subtitle || '', tx, hY + 52, 1.5);

      listTop = hY + artSize + 20;
      ctx.fillStyle = t.divider;
      ctx.fillRect(20, listTop - 1, SCREEN_W - 40, 1);
    }

    const items = this.os.getViewItems(view);
    const compact = this.os.dpi <= 180;
    const rowH = compact ? 58 : 70;
    const listBottom = SCREEN_H - 14;
    const visibleH = listBottom - listTop;

    // Smooth wheel scroll keeping active inverted white bar comfortably in view
    const targetTop = Math.max(
      0,
      Math.min(
        Math.max(0, items.length * rowH - visibleH),
        view.selectedIndex * rowH - visibleH * 0.32
      )
    );
    this.smoothScroll += (targetTop - this.smoothScroll) * 0.28;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, listTop, SCREEN_W, visibleH);
    ctx.clip();

    items.forEach((item, idx) => {
      const y = listTop + idx * rowH - this.smoothScroll;
      if (y + rowH < listTop || y > listBottom) return;

      const selected = idx === view.selectedIndex;
      const rx = 14;
      const rw = SCREEN_W - 28;

      if (selected) {
        // Exact Sudo SP-01 signature: full-width inverted pure-white (#FFFFFF) bar with crisp 6px rounding!
        this._roundRect(ctx, rx, y + 3, rw, rowH - 6, 6);
        ctx.fillStyle = t.selBg;
        ctx.fill();
      } else {
        // Ultra-thin dark-grey hairline divider between unselected rows
        ctx.fillStyle = t.divider;
        ctx.fillRect(22, y + rowH - 1, SCREEN_W - 44, 1);
      }

      let contentX = rx + 14;

      // Square thumbnail artwork on left (when available, matching SP-01 Devices 2 & 3)
      if (item.art) {
        const thumb = compact ? 38 : 46;
        const thumbY = y + (rowH - thumb) / 2;
        const artCanvas = getAlbumArtCanvas(item.art, 96);
        ctx.save();
        this._roundRect(ctx, contentX, thumbY, thumb, thumb, 4);
        ctx.clip();
        ctx.drawImage(artCanvas, contentX, thumbY, thumb, thumb);
        ctx.restore();
        contentX += thumb + 14;
      }

      // Tiny ▶ indicator if currently playing this track
      if (item.isCurrent) {
        ctx.fillStyle = selected ? t.selText : t.text;
        ctx.font = '600 12px "Inter", sans-serif';
        ctx.textBaseline = 'middle';
        ctx.fillText(item.isPlaying ? '▶' : '❚❚', contentX, y + rowH / 2);
        contentX += 18;
      }

      // Right-aligned tabular duration & uppercase album/tag column (SP-01 Device 3)
      let rightEdge = rx + rw - 14;
      if (typeof item.duration === 'number') {
        ctx.fillStyle = selected ? t.selSub : t.textSub;
        ctx.font = '500 13px "IBM Plex Mono", monospace';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(formatTime(item.duration), rightEdge, y + rowH / 2);
        rightEdge -= 52;
      } else if (item.badge) {
        ctx.fillStyle = selected ? t.selText : t.textSub;
        ctx.font = '600 13px "IBM Plex Mono", monospace';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(item.badge, rightEdge, y + rowH / 2);
        rightEdge -= 34;
      }

      if (item.rightTag) {
        ctx.fillStyle = selected ? t.selSub : t.textDim;
        ctx.font = '600 10.5px "Inter", sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        const tag = this._truncate(ctx, item.rightTag, 96);
        ctx.fillText(tag, rightEdge, y + rowH / 2);
        rightEdge -= ctx.measureText(tag).width + 14;
      }

      ctx.textAlign = 'left';
      const maxTitleW = Math.max(80, rightEdge - contentX);

      // Two-line Title + Artist/Sub
      ctx.fillStyle = selected ? t.selText : t.text;
      ctx.font = compact ? '600 16px "Inter", sans-serif' : '600 18px "Inter", sans-serif';
      ctx.textBaseline = 'top';
      ctx.fillText(this._truncate(ctx, item.label, maxTitleW), contentX, y + (compact ? 11 : 14));

      if (item.sub) {
        ctx.fillStyle = selected ? t.selSub : t.textSub;
        ctx.font = compact ? '400 12px "Inter", sans-serif' : '400 13.5px "Inter", sans-serif';
        ctx.fillText(this._truncate(ctx, item.sub, maxTitleW), contentX, y + (compact ? 32 : 39));
      }

      this.hitZones.push({
        x: rx,
        y: Math.max(listTop, y),
        w: rw,
        h: Math.min(rowH, listBottom - y),
        onTap: () => {
          view.selectedIndex = idx;
          this.os.activateItem(item);
        },
      });
    });

    ctx.restore();

    // Ultra-minimal right scrollbar hairline
    if (items.length > 1) {
      const tx = SCREEN_W - 6;
      const th = visibleH - 20;
      const thumbH = Math.max(24, th / items.length);
      const frac = view.selectedIndex / (items.length - 1);
      ctx.fillStyle = t.isDark ? 'rgba(255,255,255,0.28)' : 'rgba(0,0,0,0.22)';
      this._roundRect(ctx, tx, listTop + 10 + frac * (th - thumbH), 2.5, thumbH, 2);
      ctx.fill();
    }
  }

  // =========================================================================
  // #3 DARKROOM DEPTH-OF-FIELD ALBUM COVER STACK (ALBUMS browser!)
  // =========================================================================
  _renderDarkroomAlbumStack(ctx, t, view, dt, tSec) {
    const items = this.os.getViewItems(view);
    if (!items.length) return;

    this._albumSmoothIdx += (view.selectedIndex - this._albumSmoothIdx) * Math.min(1, dt * 11);

    const activeAlbum = items[view.selectedIndex] || items[0];
    const targetRgb = hexToRgb(activeAlbum.art?.fg || '#6c8eee');
    for (let i = 0; i < 3; i++) {
      this._albumAuraRgb[i] += (targetRgb[i] - this._albumAuraRgb[i]) * Math.min(1, dt * 5);
    }
    const [ar, ag, ab] = this._albumAuraRgb.map((v) => Math.round(v));

    if (t.isDark) {
      this._drawRadialBloom(ctx, SCREEN_W / 2, SCREEN_H * 0.42, 310, [
        [0, `rgba(${ar}, ${ag}, ${ab}, 0.40)`],
        [0.52, `rgba(${ar}, ${ag}, ${ab}, 0.14)`],
        [1, 'rgba(0, 0, 0, 0)'],
      ]);
      this._drawBokehCloud(
        ctx,
        SCREEN_W * 0.2 + Math.sin(tSec * 0.5) * 12,
        SCREEN_H * 0.28,
        54,
        `rgba(${ar}, ${ag}, ${ab}, 0.24)`
      );
      this._drawBokehCloud(
        ctx,
        SCREEN_W * 0.82 + Math.cos(tSec * 0.45) * 12,
        SCREEN_H * 0.62,
        48,
        'rgba(180, 210, 255, 0.16)'
      );
      if (this._grainCanvas) {
        ctx.save();
        ctx.globalAlpha = 0.38;
        ctx.drawImage(this._grainCanvas, 0, 0, SCREEN_W, SCREEN_H);
        ctx.restore();
      }
    }

    this._renderTopBar(ctx, t, { isHome: false, centerTitle: 'ALBUMS' });

    const centerY = 278;
    const baseSize = 236;

    const order = items
      .map((item, idx) => ({ item, idx, d: idx - this._albumSmoothIdx }))
      .sort((a, b) => Math.abs(b.d) - Math.abs(a.d));

    order.forEach(({ item, idx, d }) => {
      const absD = Math.abs(d);
      if (absD > 2.2) return;

      const scale = Math.max(0.56, 1 - absD * 0.24);
      const size = baseSize * scale;
      const x = SCREEN_W / 2 + d * 212;
      const y = centerY + absD * 20;
      const alpha = Math.max(0.18, 1 - absD * 0.46);
      const blurPx = absD > 0.08 ? Math.min(7, absD * 4.5) : 0;

      const artCanvas = getAlbumArtCanvas(item.art, 384);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (blurPx > 0.3) ctx.filter = `blur(${blurPx.toFixed(1)}px)`;

      if (absD < 0.35) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
        this._roundRect(ctx, x - size / 2 + 4, y - size / 2 + 16, size - 8, size, 12);
        ctx.fill();
      }

      ctx.save();
      this._roundRect(ctx, x - size / 2, y - size / 2, size, size, 8);
      ctx.clip();
      ctx.drawImage(artCanvas, x - size / 2, y - size / 2, size, size);
      ctx.restore();

      if (absD < 0.4) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
        ctx.lineWidth = 1.2;
        this._roundRect(ctx, x - size / 2, y - size / 2, size, size, 8);
        ctx.stroke();
      }
      ctx.restore();

      if (absD < 0.45) {
        this.hitZones.push({
          x: x - size / 2,
          y: y - size / 2,
          w: size,
          h: size,
          onTap: () => this.os.activateItem(item),
        });
      } else if (absD < 1.35) {
        this.hitZones.push({
          x: Math.max(0, x - size / 2),
          y: y - size / 2,
          w: size,
          h: size,
          onTap: () => {
            view.selectedIndex = idx;
          },
        });
      }
    });

    const metaY = centerY + baseSize / 2 + 44;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    ctx.fillStyle = t.text;
    ctx.font = '700 26px "Inter", sans-serif';
    ctx.fillText(this._truncate(ctx, activeAlbum.label, SCREEN_W - 56), SCREEN_W / 2, metaY);

    ctx.fillStyle = t.textSub;
    ctx.font = '500 15px "Inter", sans-serif';
    ctx.fillText(this._truncate(ctx, activeAlbum.sub || '', SCREEN_W - 64), SCREEN_W / 2, metaY + 36);

    ctx.fillStyle = t.textDim;
    ctx.font = '600 11.5px "Inter", sans-serif';
    this._drawTrackedTextCentered(
      ctx,
      activeAlbum.groupSub || `${activeAlbum.tracks?.length || 0} SONGS`,
      SCREEN_W / 2,
      metaY + 68,
      1.8
    );

    const dotY = SCREEN_H - 42;
    const dotGap = 14;
    const startX = SCREEN_W / 2 - ((items.length - 1) * dotGap) / 2;
    items.forEach((_, idx) => {
      const active = idx === view.selectedIndex;
      ctx.fillStyle = active ? t.text : t.textDim;
      ctx.beginPath();
      ctx.arc(startX + idx * dotGap, dotY, active ? 3.5 : 2.2, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.textAlign = 'left';
  }

  // =========================================================================
  // SCREEN 4: NOW PLAYING (#4 Bass-Breathing Grainy Mist + Tap-to-Toggle Spinning Vinyl Ring!)
  // =========================================================================
  _renderNowPlaying(ctx, t, tSec = 0) {
    const track = this.os.currentTrack;
    if (!track) return;

    if (t.isDark) {
      const [r, g, b] = hexToRgb(track.art?.fg || '#d97706');
      const bass = this._bassSmooth;
      const glowRadius = SCREEN_W * (0.76 + bass * 0.16);
      const glowAlpha = 0.30 + bass * 0.22;
      const driftX = Math.sin(tSec * 0.4) * 14;

      const glow = ctx.createRadialGradient(
        SCREEN_W * 0.52 + driftX,
        SCREEN_H * 0.36,
        18,
        SCREEN_W * 0.5,
        SCREEN_H * 0.42,
        glowRadius
      );
      glow.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${glowAlpha.toFixed(3)})`);
      glow.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${(glowAlpha * 0.36).toFixed(3)})`);
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);

      if (this._grainCanvas) {
        ctx.save();
        ctx.globalAlpha = 0.32;
        ctx.drawImage(this._grainCanvas, 0, 0, SCREEN_W, SCREEN_H);
        ctx.restore();
      }
    }

    const topY = this._renderTopBar(ctx, t, { isHome: false, centerTitle: OS_BRAND.wordmark });

    // 1. Centered Hero Album Cover (272×272 — +78% larger area, never covered by right-edge volume bar!)
    const heroY = topY + 14;
    const artSize = 272;
    const artX = Math.round((SCREEN_W - artSize) / 2);
    const artCanvas = getAlbumArtCanvas(track.art, 384);

    if (this.os.vinylMode) {
      const vcx = artX + artSize / 2;
      const vcy = heroY + artSize / 2;
      const vr = artSize / 2;

      ctx.save();
      ctx.translate(vcx, vcy);
      ctx.rotate(this._vinylAngle);

      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, vr, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(artCanvas, -vr, -vr, artSize, artSize);

      ctx.strokeStyle = 'rgba(0, 0, 0, 0.24)';
      ctx.lineWidth = 1;
      [vr * 0.86, vr * 0.72, vr * 0.58].forEach((gr) => {
        ctx.beginPath();
        ctx.arc(0, 0, gr, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.restore();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, vr - 1, -Math.PI * 0.75, -Math.PI * 0.25);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, 32, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = t.bg;
      ctx.beginPath();
      ctx.arc(0, 0, 21, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    } else {
      // Soft darkroom elevation shadow behind cover
      if (t.isDark) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.44)';
        this._roundRect(ctx, artX + 6, heroY + 14, artSize - 12, artSize, 10);
        ctx.fill();
      }
      ctx.save();
      this._roundRect(ctx, artX, heroY, artSize, artSize, 8);
      ctx.clip();
      ctx.drawImage(artCanvas, artX, heroY, artSize, artSize);
      ctx.restore();

      ctx.strokeStyle = t.isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(0, 0, 0, 0.10)';
      ctx.lineWidth = 1;
      this._roundRect(ctx, artX, heroY, artSize, artSize, 8);
      ctx.stroke();
    }

    this.hitZones.push({
      x: artX,
      y: heroY,
      w: artSize,
      h: artSize,
      onTap: () => this.os.toggleVinylMode(),
    });

    // 2. Full-Width Editorial Metadata Block (424px wide — zero cramping!)
    const padX = 28;
    const metaW = SCREEN_W - padX * 2;
    const titleY = heroY + artSize + 24;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    // Track Title (bold, full width)
    ctx.fillStyle = t.text;
    ctx.font = '700 24px "Inter", sans-serif';
    ctx.fillText(this._truncate(ctx, track.title, metaW), padX, titleY);

    // Artist (clean secondary line)
    ctx.fillStyle = t.textSub;
    ctx.font = '500 15.5px "Inter", sans-serif';
    ctx.fillText(this._truncate(ctx, track.artist || '', metaW), padX, titleY + 33);

    // Album / Source (subtle tracked uppercase micro-line)
    ctx.fillStyle = t.textDim;
    ctx.font = '600 11px "Inter", sans-serif';
    const albumText = (track.album || (track.source === 'spotify' ? 'SPOTIFY' : 'LOCAL AUDIO')).toUpperCase();
    this._drawTrackedText(ctx, this._truncate(ctx, albumText, metaW - 16), padX, titleY + 57, 1.4);

    // 3. Ultra-thin flat hairline Progress Bar (SP-01 style: NO bulky circular thumb!)
    const barX = padX;
    const barW = metaW;
    const barY = titleY + 86;
    const dur = Math.max(1, this.os.audio.getDuration());
    const frac = Math.max(0, Math.min(1, this.os.audio.elapsed / dur));

    ctx.fillStyle = t.progressTrack;
    this._roundRect(ctx, barX, barY, barW, 3, 1.5);
    ctx.fill();

    ctx.fillStyle = t.progressFill;
    this._roundRect(ctx, barX, barY, Math.max(3, barW * frac), 3, 1.5);
    ctx.fill();

    // Tappable scrub hit zone
    this.hitZones.push({
      x: barX - 6,
      y: barY - 18,
      w: barW + 12,
      h: 40,
      onTap: (tapX) => {
        const f = Math.max(0, Math.min(1, (tapX - barX) / barW));
        this.os.audio.seek(f * dur);
      },
    });

    // Elapsed (left), tappable wheel-mode micro-pill (center), negative remaining (right)
    const timeY = barY + 13;
    ctx.font = '500 12.5px "IBM Plex Mono", monospace';
    ctx.fillStyle = t.textSub;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText(formatTime(this.os.audio.elapsed), barX, timeY);
    ctx.textAlign = 'right';
    ctx.fillText(`-${formatTime(dur - this.os.audio.elapsed)}`, barX + barW, timeY);

    const cx = SCREEN_W / 2;
    const wheelLabel =
      this.os.wheelMode === 'VOL'
        ? `WHEEL · VOL ${Math.round(this.os.audio.volume * 100)}%`
        : 'WHEEL · SEEK ±5S';
    ctx.font = '500 10.5px "IBM Plex Mono", monospace';
    ctx.fillStyle = t.textDim;
    ctx.textAlign = 'center';
    ctx.fillText(wheelLabel, cx, timeY + 1);

    this.hitZones.push({
      x: cx - 78,
      y: timeY - 8,
      w: 156,
      h: 28,
      onTap: () => {
        this.os.wheelMode = this.os.wheelMode === 'VOL' ? 'SEEK' : 'VOL';
        this.os.showToast(`滾輪切換：${this.os.wheelMode}`);
      },
    });

    // 4. Symmetrical 5-Point Transport Row (Spotify ♡ & Add-to-Playlist cleanly flanking Prev / Play / Next)
    const ctrlY = barY + 84;
    const isSpotify = track.source === 'spotify';

    // Far-Left: Spotify Like (♡ / ♥)
    if (isSpotify && this.os.onToggleLike) {
      const liked = Boolean(track.liked);
      const lx = 58;
      this._drawTransportCircle(
        ctx,
        lx,
        ctrlY,
        22,
        liked ? t.selBg : t.ctrlBg,
        liked ? t.selText : t.ctrlIcon,
        liked ? 'heart_filled' : 'heart_outline'
      );
      this.hitZones.push({
        x: lx - 30,
        y: ctrlY - 30,
        w: 60,
        h: 60,
        onTap: () => this.os.onToggleLike(track),
      });
    }

    // Inner-Left: Previous
    this._drawTransportCircle(ctx, cx - 92, ctrlY, 26, t.ctrlBg, t.ctrlIcon, 'prev');
    this.hitZones.push({
      x: cx - 124,
      y: ctrlY - 32,
      w: 64,
      h: 64,
      onTap: () => this.os.prevTrack(),
    });

    // Center: Play / Pause (Solid Pure White Circle with Pure Black glyph)
    this._drawTransportCircle(
      ctx,
      cx,
      ctrlY,
      35,
      t.playBg,
      t.playIcon,
      this.os.audio.isPlaying ? 'pause' : 'play'
    );
    this.hitZones.push({
      x: cx - 40,
      y: ctrlY - 40,
      w: 80,
      h: 80,
      onTap: () => this.os.togglePlayPause(),
    });

    // Inner-Right: Next
    this._drawTransportCircle(ctx, cx + 92, ctrlY, 26, t.ctrlBg, t.ctrlIcon, 'next');
    this.hitZones.push({
      x: cx + 60,
      y: ctrlY - 32,
      w: 64,
      h: 64,
      onTap: () => this.os.nextTrack(),
    });

    // Far-Right: Spotify Add to Playlist (≡+)
    if (isSpotify && this.os.onAddToPlaylist) {
      const rx = SCREEN_W - 58;
      this._drawTransportCircle(ctx, rx, ctrlY, 22, t.ctrlBg, t.ctrlIcon, 'playlist_add');
      this.hitZones.push({
        x: rx - 30,
        y: ctrlY - 30,
        w: 60,
        h: 60,
        onTap: () => this.os.onAddToPlaylist(track),
      });
    }

    // 5. Minimal Bottom Status Strip (Now Playing ONLY! Left: output device, Right: codec/quality badge)
    const footY = SCREEN_H - 26;
    const bt = this.os.getConnectedBt();

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = bt ? t.textSub : '#ef4444';
    ctx.font = '600 11px "Inter", sans-serif';
    const outLabel = bt ? `◉  ${bt.name.toUpperCase()}` : '○  NO BLUETOOTH';
    this._drawTrackedText(ctx, this._truncate(ctx, outLabel, 240), padX, footY, 1.2);

    this.hitZones.push({
      x: 16,
      y: footY - 18,
      w: 240,
      h: 36,
      onTap: () => this.os.pushView({ id: 'bluetooth', title: 'BLUETOOTH' }),
    });

    ctx.textAlign = 'right';
    ctx.fillStyle = this.os.eq?.enabled ? t.text : t.textSub;
    const eqPreset = this.os.eq?.enabled
      ? (EQ_PRESETS.find((p) => p.id === this.os.eq.preset)?.label || 'CUSTOM')
      : 'OFF';
    const qualityBadge = isSpotify ? `SPOTIFY · EQ` : `${track.format || 'LOSSLESS'} · EQ`;
    this._drawTrackedTextRight(ctx, qualityBadge.toUpperCase(), SCREEN_W - padX, footY, 1.2);

    this.hitZones.push({
      x: SCREEN_W - 196,
      y: footY - 18,
      w: 184,
      h: 36,
      onTap: () => this.os.openEqualizer(),
    });

    ctx.textAlign = 'left';
  }

  _drawTransportCircle(ctx, cx, cy, r, bg, fg, type) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = bg;
    ctx.fill();

    ctx.fillStyle = fg;
    ctx.strokeStyle = fg;
    if (type === 'play') {
      ctx.beginPath();
      ctx.moveTo(cx - 7, cy - 11);
      ctx.lineTo(cx + 12, cy);
      ctx.lineTo(cx - 7, cy + 11);
      ctx.closePath();
      ctx.fill();
    } else if (type === 'pause') {
      ctx.fillRect(cx - 8, cy - 10, 5.5, 20);
      ctx.fillRect(cx + 2.5, cy - 10, 5.5, 20);
    } else if (type === 'prev') {
      ctx.fillRect(cx - 10, cy - 7, 2.5, 14);
      ctx.beginPath();
      ctx.moveTo(cx - 7, cy);
      ctx.lineTo(cx + 1, cy - 6.5);
      ctx.lineTo(cx + 1, cy + 6.5);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx + 1, cy);
      ctx.lineTo(cx + 9, cy - 6.5);
      ctx.lineTo(cx + 9, cy + 6.5);
      ctx.closePath();
      ctx.fill();
    } else if (type === 'next') {
      ctx.beginPath();
      ctx.moveTo(cx - 9, cy - 6.5);
      ctx.lineTo(cx - 1, cy);
      ctx.lineTo(cx - 9, cy + 6.5);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx - 1, cy - 6.5);
      ctx.lineTo(cx + 7, cy);
      ctx.lineTo(cx - 1, cy + 6.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(cx + 7.5, cy - 7, 2.5, 14);
    } else if (type === 'heart_outline' || type === 'heart_filled') {
      ctx.beginPath();
      ctx.moveTo(cx, cy + 7.2);
      ctx.bezierCurveTo(cx - 1.4, cy + 5.8, cx - 8.5, cy + 1.4, cx - 8.5, cy - 2.6);
      ctx.bezierCurveTo(cx - 8.5, cy - 6.2, cx - 5.6, cy - 8.0, cx - 2.9, cy - 8.0);
      ctx.bezierCurveTo(cx - 1.2, cy - 8.0, cx - 0.3, cy - 6.8, cx, cy - 5.6);
      ctx.bezierCurveTo(cx + 0.3, cy - 6.8, cx + 1.2, cy - 8.0, cx + 2.9, cy - 8.0);
      ctx.bezierCurveTo(cx + 5.6, cy - 8.0, cx + 8.5, cy - 6.2, cx + 8.5, cy - 2.6);
      ctx.bezierCurveTo(cx + 8.5, cy + 1.4, cx + 1.4, cy + 5.8, cx, cy + 7.2);
      ctx.closePath();
      if (type === 'heart_filled') {
        ctx.fill();
      } else {
        ctx.lineWidth = 1.7;
        ctx.lineJoin = 'round';
        ctx.stroke();
      }
    } else if (type === 'playlist_add') {
      ctx.lineWidth = 1.75;
      ctx.lineCap = 'round';
      // 3 crisp playlist lines
      ctx.beginPath();
      ctx.moveTo(cx - 8, cy - 5);
      ctx.lineTo(cx + 6, cy - 5);
      ctx.moveTo(cx - 8, cy);
      ctx.lineTo(cx + 6, cy);
      ctx.moveTo(cx - 8, cy + 5);
      ctx.lineTo(cx - 1, cy + 5);
      ctx.stroke();
      // Crisp '+' in bottom-right corner
      ctx.beginPath();
      ctx.moveTo(cx + 4.5, cy + 2);
      ctx.lineTo(cx + 4.5, cy + 8.5);
      ctx.moveTo(cx + 1.25, cy + 5.25);
      ctx.lineTo(cx + 7.75, cy + 5.25);
      ctx.stroke();
    }
    ctx.restore();
  }

  // =========================================================================
  // SPOTIFY WI-FI WAKE SCREEN (Minimalist monochrome pulse)
  // =========================================================================
  _renderSpotifyConnecting(ctx, t, view) {
    this._renderTopBar(ctx, t, { isHome: false, centerTitle: 'SPOTIFY' });
    const elapsed = (performance.now() - (view.meta?.startedAt || 0)) / 1000;

    const cx = SCREEN_W / 2;
    const cy = 278;

    for (let i = 0; i < 3; i++) {
      const phase = (elapsed * 1.2 + i * 0.33) % 1;
      ctx.strokeStyle = t.text;
      ctx.globalAlpha = (1 - phase) * 0.55;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, 18 + phase * 68, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    ctx.fillStyle = t.text;
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = t.text;
    ctx.font = '600 18px "Inter", sans-serif';
    this._drawTrackedTextCentered(ctx, 'ENABLING WI-FI', cx, 396, 2.2);

    ctx.fillStyle = t.textSub;
    ctx.font = '500 13px "IBM Plex Mono", monospace';
    ctx.fillText(
      elapsed < 0.55 ? '$ svc wifi enable' : 'Connecting Spotify App Remote…',
      cx,
      432
    );

    ctx.fillStyle = t.textDim;
    ctx.font = '400 12.5px "Inter", sans-serif';
    ctx.fillText('離開 Spotify 後將自動關閉 Wi-Fi 以延長續航', cx, 468);
    ctx.textAlign = 'left';
  }

  // =========================================================================
  // POCKET MODE, VOLUME HUD, TOAST & LCD GRID
  // =========================================================================
  _renderPocketMode(ctx) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);

    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.font = '600 12px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    this._drawTrackedTextCentered(ctx, 'DISPLAY OFF · POCKET MODE', SCREEN_W / 2, SCREEN_H * 0.45, 2.0);

    if (this.os.currentTrack) {
      ctx.fillStyle = this.os.audio.isPlaying ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.22)';
      ctx.font = '500 15px "Inter", sans-serif';
      ctx.fillText(
        `${this.os.audio.isPlaying ? '▶ ' : '❚❚ '}${this.os.currentTrack.title}`,
        SCREEN_W / 2,
        SCREEN_H * 0.52
      );
    }

    const est = this.os.getPowerEstimate();
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.font = '400 11.5px "IBM Plex Mono", monospace';
    ctx.fillText(
      `~${est.ma} mA · ${est.hours.toFixed(1)}h est · Tap or PTT to wake`,
      SCREEN_W / 2,
      SCREEN_H * 0.59
    );

    if (this.os.isVolumeOverlayActive()) {
      this._renderVolumeHud(ctx, THEMES.sp01, 1);
    }
    ctx.textAlign = 'left';
  }

  // Convert normalized Three.js UV.y (0 = bottom, 1 = top) to volume 0..1 aligned with the vertical light track
  setVolumeFromUV(uvY, keepMs = 1900) {
    const screenY = (1 - uvY) * SCREEN_H;
    const trackTop = 138;
    const trackBottom = 486;
    const frac = 1 - (screenY - trackTop) / (trackBottom - trackTop);
    this.os.setVolumeNormalized(frac, keepMs);
  }

  // Proposal 5: Right-Edge Vertical Volume Light Bar (hugging the physical orange R1 scroll wheel!)
  _renderVolumeHud(ctx, t, alpha = 1) {
    const w = 62;
    const h = 472;
    const slideOffset = (1 - alpha) * 26;
    const x = SCREEN_W - w - 12 + slideOffset;
    const y = 78;
    const cx = x + w / 2;

    const pct = Math.round(this.os.audio.volume * 100);
    const muted = pct === 0;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Frosted obsidian capsule housing hugging the right edge
    this._roundRect(ctx, x, y, w, h, 18);
    ctx.fillStyle = t.isDark ? 'rgba(8, 10, 14, 0.88)' : 'rgba(18, 20, 26, 0.90)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Subtle film-grain tint inside the capsule
    if (this._grainCanvas) {
      ctx.save();
      this._roundRect(ctx, x, y, w, h, 18);
      ctx.clip();
      ctx.globalAlpha = alpha * 0.28;
      ctx.drawImage(this._grainCanvas, x, y, w, h);
      ctx.restore();
    }

    // Top: crisp tabular monospace percentage
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 17px "IBM Plex Mono", monospace';
    ctx.fillStyle = muted ? '#ef4444' : '#ffffff';
    ctx.fillText(muted ? '00' : `${pct}`, cx, y + 32);

    // Middle: ultra-clean vertical light bar track (y = 138..486, height 348)
    const trackW = 6;
    const trackX = cx - trackW / 2;
    const trackTop = 138;
    const trackH = 348;

    this._roundRect(ctx, trackX, trackTop, trackW, trackH, 3);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.fill();

    const fillH = Math.max(muted ? 0 : 6, (trackH * pct) / 100);
    if (fillH > 0) {
      const fillTop = trackTop + trackH - fillH;
      this._roundRect(ctx, trackX, fillTop, trackW, fillH, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      // Subtle glowing halo around top tip of the light column
      const tipG = ctx.createRadialGradient(cx, fillTop, 1, cx, fillTop, 18);
      tipG.addColorStop(0, 'rgba(255, 255, 255, 0.45)');
      tipG.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = tipG;
      ctx.beginPath();
      ctx.arc(cx, fillTop, 18, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bottom: minimal mute/unmute icon button
    const muteY = y + h - 32;
    ctx.font = '600 17px "Inter", sans-serif';
    ctx.fillStyle = muted ? '#ef4444' : 'rgba(255, 255, 255, 0.72)';
    ctx.fillText(muted ? '✕' : '♪', cx, muteY);

    ctx.restore();

    // Register interactive hit zones while open
    if (alpha > 0.35) {
      // Tap along vertical track -> direct volume set
      this.hitZones.push({
        x: x - 6,
        y: trackTop - 16,
        w: w + 12,
        h: trackH + 24,
        onTap: (_, tapY) => {
          const f = 1 - (tapY - trackTop) / trackH;
          this.os.setVolumeNormalized(f, 2000);
        },
      });
      // Tap bottom icon -> toggle mute
      this.hitZones.push({
        x: x - 6,
        y: y + h - 60,
        w: w + 12,
        h: 62,
        onTap: () => this.os.toggleMute(),
      });
    }
    ctx.textAlign = 'left';
  }

  // Convert normalized Three.js UV.x (0 = left, 1 = right) to brightness 0.10..1.00
  setBrightnessFromUV(uvX, keepMs = 2200) {
    const screenX = uvX * SCREEN_W;
    const trackLeft = 84;
    const trackRight = 392;
    const raw = (screenX - trackLeft) / (trackRight - trackLeft);
    const level = 0.10 + Math.max(0, Math.min(1, raw)) * 0.90;
    this.os.setBrightness(level, keepMs);
  }

  // Top Pull-Down Horizontal Brightness Light Bar (matching Right-Edge Volume Bar DNA)
  _renderBrightnessHud(ctx, t, alpha = 1) {
    const w = 440;
    const h = 66;
    const slideY = (1 - alpha) * -28;
    const x = (SCREEN_W - w) / 2;
    const y = 60 + slideY;
    const cy = y + h / 2;

    const pct = Math.round(this.os.brightness * 100);
    const fillFrac = Math.max(0, Math.min(1, (this.os.brightness - 0.10) / 0.90));

    ctx.save();
    ctx.globalAlpha = alpha;

    // Frosted obsidian horizontal capsule
    this._roundRect(ctx, x, y, w, h, 18);
    ctx.fillStyle = t.isDark ? 'rgba(8, 10, 14, 0.90)' : 'rgba(18, 20, 26, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Subtle film-grain tint inside capsule
    if (this._grainCanvas) {
      ctx.save();
      this._roundRect(ctx, x, y, w, h, 18);
      ctx.clip();
      ctx.globalAlpha = alpha * 0.28;
      ctx.drawImage(this._grainCanvas, x, y, w, h);
      ctx.restore();
    }

    // Left: Minimal vector sun icon brightening dynamically with screen brightness
    const sunX = x + 32;
    ctx.save();
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.52 + this.os.brightness * 0.48).toFixed(2)})`;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(sunX, cy, 4.6, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r1 = 7.6;
      const r2 = 9.4 + this.os.brightness * 2.2;
      ctx.beginPath();
      ctx.moveTo(sunX + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(sunX + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.stroke();
    }
    ctx.restore();

    // Center: Ultra-clean horizontal light track (x = 84..392, width 308)
    const trackLeft = 84;
    const trackW = 308;
    const trackH = 6;
    const trackY = cy - trackH / 2;

    this._roundRect(ctx, trackLeft, trackY, trackW, trackH, 3);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.fill();

    const fillW = Math.max(8, trackW * fillFrac);
    this._roundRect(ctx, trackLeft, trackY, fillW, trackH, 3);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    // Soft glowing tip halo
    const tipX = trackLeft + fillW;
    const tipG = ctx.createRadialGradient(tipX, cy, 1, tipX, cy, 18);
    tipG.addColorStop(0, 'rgba(255, 255, 255, 0.45)');
    tipG.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = tipG;
    ctx.beginPath();
    ctx.arc(tipX, cy, 18, 0, Math.PI * 2);
    ctx.fill();

    // Right: Tabular monospace brightness readout
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 16px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${pct}`, x + w - 34, cy);

    ctx.restore();

    // Register tap hit zones while visible
    if (alpha > 0.35) {
      this.hitZones.push({
        x,
        y: y - 6,
        w,
        h: h + 14,
        onTap: (tapX) => {
          const raw = (tapX - trackLeft) / trackW;
          this.os.setBrightness(0.10 + Math.max(0, Math.min(1, raw)) * 0.90, 2200);
        },
      });
    }
    ctx.textAlign = 'left';
  }

  _renderToast(ctx, t, text) {
    ctx.font = '500 12.5px "Inter", sans-serif';
    const w = Math.min(SCREEN_W - 44, ctx.measureText(text).width + 32);
    const h = 34;
    const x = (SCREEN_W - w) / 2;
    const y = SCREEN_H - 72;
    this._roundRect(ctx, x, y, w, h, 6);
    ctx.fillStyle = t.isDark ? 'rgba(255,255,255,0.95)' : 'rgba(15,17,22,0.94)';
    ctx.fill();

    ctx.fillStyle = t.isDark ? '#000000' : '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this._truncate(ctx, text, w - 20), SCREEN_W / 2, y + h / 2);
    ctx.textAlign = 'left';
  }

  _renderLcdOverlay(ctx) {
    if (!this.os.showLcdGrid) return;
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    for (let y = 0; y < SCREEN_H; y += 3) {
      ctx.fillRect(0, y, SCREEN_W, 1);
    }
    for (let x = 0; x < SCREEN_W; x += 3) {
      ctx.fillRect(x, 0, 1, SCREEN_H);
    }
  }

  // ---- Typography & Geometry Helpers ----
  _drawTrackedText(ctx, text, x, y, spacing) {
    if (!text) return;
    let cx = x;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      ctx.fillText(ch, cx, y);
      cx += ctx.measureText(ch).width + spacing;
    }
  }

  _measureTracked(ctx, text, spacing) {
    if (!text) return 0;
    let w = 0;
    for (let i = 0; i < text.length; i++) {
      w += ctx.measureText(text[i]).width + (i < text.length - 1 ? spacing : 0);
    }
    return w;
  }

  _drawTrackedTextCentered(ctx, text, cx, y, spacing) {
    const prev = ctx.textAlign;
    ctx.textAlign = 'left';
    const w = this._measureTracked(ctx, text, spacing);
    this._drawTrackedText(ctx, text, cx - w / 2, y, spacing);
    ctx.textAlign = prev;
  }

  _drawTrackedTextRight(ctx, text, rightX, y, spacing) {
    const prev = ctx.textAlign;
    ctx.textAlign = 'left';
    const w = this._measureTracked(ctx, text, spacing);
    this._drawTrackedText(ctx, text, rightX - w, y, spacing);
    ctx.textAlign = prev;
  }

  _wrapText(ctx, text, maxW, maxLines = 2) {
    if (!text) return [''];
    if (ctx.measureText(text).width <= maxW) return [text];
    const words = text.split(' ');
    const lines = [];
    let current = '';
    for (const w of words) {
      const test = current ? `${current} ${w}` : w;
      if (ctx.measureText(test).width <= maxW) {
        current = test;
      } else {
        if (current) lines.push(current);
        current = w;
        if (lines.length === maxLines - 1) break;
      }
    }
    if (current) {
      const remainingIdx = words.indexOf(current.split(' ')[0]);
      const rest =
        lines.length === maxLines - 1 && remainingIdx >= 0
          ? words.slice(remainingIdx).join(' ')
          : current;
      lines.push(this._truncate(ctx, rest, maxW));
    }
    return lines.slice(0, maxLines);
  }

  _roundRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  _truncate(ctx, text, maxW) {
    if (!text) return '';
    if (ctx.measureText(text).width <= maxW) return text;
    let s = text;
    while (s.length > 1 && ctx.measureText(s + '…').width > maxW) {
      s = s.slice(0, -1);
    }
    return s + '…';
  }
}
