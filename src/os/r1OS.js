import {
  BT_DEVICES,
  INITIAL_LOCAL_TRACKS,
  SPOTIFY_PLAYLISTS,
} from '../data/library.js';

import { ZhuyinEngine } from './zhuyin.js';

export const OS_BRAND = {
  wordmark: '030 // A-01',
  code: '030',
  objectId: 'A-01',
  subtitle: 'AUDIO CARRIER · BY WEITINGSLOWLY',
};

export const SEARCH_WHEEL_CHARS = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M',
  'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z',
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
  '␣', '⌫', 'GO',
];

// 8-band Parametric EQ (Nothing Headphone (1) 8-band PEQ spectrum, ±6 dB, adjustable Q)
export const EQ_BANDS_DEFAULT = [
  { freq: 60, label: '60', type: 'lowshelf', gain: 0, q: 0.9 },
  { freq: 150, label: '150', type: 'peaking', gain: 0, q: 1.4 },
  { freq: 400, label: '400', type: 'peaking', gain: 0, q: 1.4 },
  { freq: 1000, label: '1K', type: 'peaking', gain: 0, q: 1.4 },
  { freq: 2400, label: '2.4K', type: 'peaking', gain: 0, q: 1.4 },
  { freq: 6000, label: '6K', type: 'peaking', gain: 0, q: 1.4 },
  { freq: 12000, label: '12K', type: 'peaking', gain: 0, q: 1.4 },
  { freq: 16000, label: '16K', type: 'highshelf', gain: 0, q: 0.9 },
];

export const EQ_Q_STEPS = [0.7, 1.4, 2.8];

export const EQ_PRESETS = [
  { id: 'balanced', label: 'BALANCED', gains: [0, 0, 0, 0, 0, 0, 0, 0], tri: { x: 0, y: 0 } },
  { id: 'more_bass', label: 'BASS+', gains: [4.5, 3.5, 1.0, 0, -0.5, 0.5, 1.0, 0.5], tri: { x: -0.58, y: 0.36 } },
  { id: 'voice', label: 'VOICE', gains: [-2.0, -1.0, 1.5, 3.5, 3.0, 1.0, -0.5, -1.0], tri: { x: 0.56, y: 0.32 } },
  { id: 'more_treble', label: 'TREBLE+', gains: [-1.0, -0.5, 0, 0.5, 2.0, 3.5, 4.5, 4.0], tri: { x: 0, y: -0.66 } },
  { id: 'custom', label: 'CUSTOM', gains: null, tri: null },
];

const EQ_STORAGE_KEY = 'r1_eq_state_v1';

export class R1MusicOS {
  constructor(audioEngine) {
    this.audio = audioEngine;

    // Library state
    this.localTracks = [...INITIAL_LOCAL_TRACKS];
    this.spotifyPlaylists = SPOTIFY_PLAYLISTS;
    this.btDevices = BT_DEVICES.map((d) => ({ ...d }));
    this.connectedBtId = 'airpods';

    // Playback queue
    this.queue = [...this.localTracks];
    this.queueIndex = 0;
    this.currentTrack = null;

    // Hardware & Power state (matching R1 handoff spec)
    this.wifiState = 'OFF'; // 'OFF' | 'WAKING' | 'ON'
    this.wifiAutoOffDelay = 15; // seconds (5, 15, 30)
    this.wifiCountdown = 0; // >0 when counting down to disable
    this.batteryPct = 86.0;
    this.pocketMode = false; // screen off while playing
    this.powerState = 'RUNNING'; // 'RUNNING' | 'REBOOTING' | 'SHUTTING_DOWN' | 'OFF'
    this.powerStateAt = 0;
    this.bootSeq = 0;
    this.onPowerAction = null; // Optional native bridge hook: (action: 'reboot' | 'shutdown') => void

    // Visual preferences
    this.theme = 'sp01'; // 'sp01' | 'te' | 'classic'
    this.dpi = 320; // 320 | 180
    this.showLcdGrid = false;
    this.vinylMode = false; // Toggle square cover <-> spinning vinyl ring on Now Playing

    // Scroll impulse tracker (for screen parallax & physical inertia)
    this.scrollSeq = 0;
    this.lastScrollDir = 0;

    // Now Playing wheel mode
    this.wheelMode = 'VOL'; // 'VOL' | 'SEEK'

    // Transient overlays
    this.toast = null; // { text, until }
    this.volumeHudUntil = 0;
    this._preMuteVolume = 0.72;
    this.brightness = 0.80; // 0.10..1.00 screen brightness
    this.brightnessHudUntil = 0;
    this.onBrightnessChange = null; // Optional native bridge hook: (level01) => void

    // Spotify Search native bridge hooks (device/web/spotify.js can attach real Spotify Web API):
    // onSpotifySearch(query, resolveResults) where results = { tracks, artists, albums, playlists }
    // onSpotifySearchSelect(entry, type) where type = 'track' | 'artist' | 'album' | 'playlist'
    this.onSpotifySearch = null;
    this.onSpotifySearchSelect = null;
    // Now Playing actions for Spotify tracks (device provides these; null hides the buttons)
    // onToggleLike(track): save/remove in Liked Songs — device keeps track.liked updated
    // onAddToPlaylist(track): let the user pick one of their playlists
    this.onToggleLike = null;

    // Wi-Fi network setup (Settings → Wi-Fi Network). Device implements hooks;
    // simulator falls back to mock networks.
    // wifiNetworks: [{ ssid, level 0-4, secure, saved, connected }]
    this.wifiNetworks = [];
    this.wifiConnectedSsid = '';
    this.wifiScanning = false;
    this.onWifiScan = null; // () => void ; device calls os.setWifiNetworks(list)
    this.onWifiConnect = null; // (net, password|null) => void ; device calls os.wifiApplyStatus()
    this.onWifiForget = null; // (net) => void
    this.onAddToPlaylist = null;
    // Equalizer native bridge hook (device can attach Android DynamicsProcessing / AudioFX)
    // onEqChange(eqSnapshot) where eqSnapshot = { enabled, mode, preset, bassEnhance, bands }
    this.onEqChange = null;
    this.eq = this._loadEqState();
    this._syncEqToAudio();
    this._searchDebounce = null;
    this._searchReqSeq = 0;

    // Navigation stack
    // Each view: { id, title, selectedIndex, scrollOffset, meta }
    this.viewStack = [{ id: 'home', title: OS_BRAND.wordmark, selectedIndex: 0, scrollOffset: 0 }];

    // Event log listeners
    this.logs = [];
    this.onLog = null;
    this.onStateChange = null;

    this._lastUpdateMs = performance.now();
    this._wifiWakeTimer = null;

    this.audio.onTrackEnded = () => this.nextTrack();
    this.audio.setBluetoothConnected(true);

    this.log('SYS', 'AOSP 13 userdebug booted · Sudo-inspired R1 Audio OS active');
    this.log('BT', 'Auto-connected AirPods Pro 2 (AAC)');
    this.log('WIFI', 'Local mode default · svc wifi disable (power save)');
  }

  log(tag, msg) {
    const now = new Date();
    const ts = `${now.getHours().toString().padStart(2, '0')}:${now
      .getMinutes()
      .toString()
      .padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`;
    const entry = { ts, tag, msg };
    this.logs.unshift(entry);
    if (this.logs.length > 80) this.logs.pop();
    if (this.onLog) this.onLog(entry);
  }

  showToast(text, ms = 2200) {
    this.toast = { text, until: performance.now() + ms };
  }

  currentView() {
    return this.viewStack[this.viewStack.length - 1];
  }

  getConnectedBt() {
    return this.btDevices.find((d) => d.id === this.connectedBtId) || null;
  }

  // Returns the active Home menu item id so each menu item displays its own unique SKYLRK-inspired backdrop
  getHomeHeroState() {
    const view = this.currentView();
    const items = this.getViewItems(view);
    const sel = items[view.selectedIndex];
    return {
      key: sel?.id || 'local_hub',
      currentArt: this.currentTrack?.art || null,
    };
  }

  // ---- Menu items generator (SP-01 clean distraction-free hierarchy) ----
  getViewItems(view = this.currentView()) {
    switch (view.id) {
      case 'home': {
        return [
          {
            id: 'local_hub',
            label: 'SONG',
            sub: `${this.localTracks.length} TRACKS · OFFLINE`,
          },
          {
            id: 'spotify',
            label: 'SPOTIFY',
            sub: this.wifiState === 'ON' ? 'WI-FI STREAMING' : 'AUTO WI-FI',
          },
          {
            id: 'equalizer',
            label: 'EQUALIZER',
          },
          {
            id: 'bluetooth',
            label: 'BLUETOOTH',
          },
          {
            id: 'system',
            label: 'SETTINGS',
          },
          {
            id: 'now_playing',
            label: 'NOW PLAYING',
            isPlayingItem: Boolean(this.currentTrack && this.audio.isPlaying),
          },
        ];
      }

      case 'local_hub': {
        const albums = new Set(this.localTracks.map((t) => t.album));
        const artists = new Set(this.localTracks.map((t) => t.artist));
        const folders = new Set(this.localTracks.map((t) => t.folder || '/Music'));
        return [
          { id: 'all_tracks', label: 'All Songs', sub: `${this.localTracks.length} songs · Offline`, rightTag: 'LOCAL', badge: `${this.localTracks.length}` },
          { id: 'albums', label: 'Albums', sub: `${albums.size} albums`, rightTag: 'LOCAL', badge: `${albums.size}` },
          { id: 'artists', label: 'Artists', sub: `${artists.size} artists`, rightTag: 'LOCAL', badge: `${artists.size}` },
          { id: 'folders', label: 'Folders', sub: `${folders.size} directories`, rightTag: 'LOCAL', badge: `${folders.size}` },
        ];
      }

      case 'local_group': {
        const mode = view.meta.groupBy; // 'album' | 'artist' | 'folder'
        const map = new Map();
        for (const t of this.localTracks) {
          const key = mode === 'album' ? t.album : mode === 'artist' ? t.artist : t.folder || '/Music';
          if (!map.has(key)) map.set(key, []);
          map.get(key).push(t);
        }
        return Array.from(map.entries()).map(([name, tracks]) => ({
          id: name,
          label: name,
          sub:
            mode === 'album'
              ? tracks[0].artist
              : `${tracks.length} songs`,
          rightTag: mode === 'album' ? `${tracks[0].year || '2025'}` : 'LOCAL',
          badge: `${tracks.length}`,
          tracks,
          art: tracks[0].art,
          groupTitle: name,
          groupSub: `${tracks.length} SONGS · ${tracks[0].format}`,
        }));
      }

      case 'track_list': {
        const tracks = view.meta.tracks || [];
        const rows = tracks.map((t, i) => ({
          id: t.id,
          label: t.title,
          sub: t.artist,
          rightTag: (t.album || '').toUpperCase(),
          duration: t.duration,
          isCurrent: Boolean(this.currentTrack && this.currentTrack.id === t.id),
          isPlaying: Boolean(this.currentTrack && this.currentTrack.id === t.id && this.audio.isPlaying),
          track: t,
          tracks,
          trackIndex: i,
          art: t.art,
        }));
        // Align simulator Spotify playlist/album view with real R1 (first row = "▶ 播放全部")
        if (view.meta?.source === 'spotify' && !view.meta?.spItems && tracks.length) {
          rows.unshift({
            id: 'sp_play_all',
            label: '▶ 播放全部',
            sub: view.meta.header?.title || 'Spotify',
            rightTag: 'PLAY',
            art: view.meta.header?.art || tracks[0]?.art,
            playAll: true,
            tracks,
            trackIndex: 0,
          });
        }
        return rows;
      }

      case 'spotify_hub': {
        return [
          {
            id: 'sp_library',
            label: 'Your Library',
            sub: 'Playlists · Liked Songs · Artists',
            rightTag: 'LIBRARY',
          },
          {
            id: 'sp_search',
            label: 'Search',
            sub: 'Wheel · Keyboard · 注音',
            rightTag: 'SEARCH',
          },
          ...this.spotifyPlaylists.map((pl) => ({
            id: pl.id,
            label: pl.name,
            sub: `${pl.tracks.length} songs · Wi-Fi Stream`,
            rightTag: 'SPOTIFY',
            badge: `${pl.tracks.length}`,
            playlist: pl,
            art: pl.art,
          })),
        ];
      }

      case 'spotify_library': {
        const allSpTracks = this.spotifyPlaylists.flatMap((pl) => pl.tracks);
        const artists = new Set(allSpTracks.map((t) => t.artist));
        const albums = new Set(allSpTracks.map((t) => t.album));
        return [
          {
            id: 'sp_liked',
            label: 'Liked Songs',
            sub: `${allSpTracks.length} saved tracks`,
            rightTag: 'LIKED',
            tracks: allSpTracks,
            art: allSpTracks[0]?.art,
          },
          {
            id: 'sp_artists',
            label: 'Followed Artists',
            sub: `${artists.size} artists`,
            rightTag: 'ARTISTS',
            tracks: allSpTracks,
          },
          {
            id: 'sp_albums',
            label: 'Saved Albums',
            sub: `${albums.size} albums`,
            rightTag: 'ALBUMS',
            tracks: allSpTracks,
          },
          ...this.spotifyPlaylists.map((pl) => ({
            id: pl.id,
            label: pl.name,
            sub: `${pl.tracks.length} songs · Playlist`,
            rightTag: 'PLAYLIST',
            playlist: pl,
            art: pl.art,
          })),
        ];
      }

      case 'spotify_search': {
        return this.getSearchFlatResults(view);
      }

      case 'bluetooth': {
        return this.btDevices.map((d) => ({
          id: d.id,
          label: d.name,
          sub:
            d.id === this.connectedBtId
              ? `Connected · ${d.codec} · ${d.battery}%`
              : d.paired
              ? `Paired · ${d.codec}`
              : 'Available · Tap to pair',
          rightTag: d.id === this.connectedBtId ? 'ACTIVE' : d.codec,
          badge: d.id === this.connectedBtId ? '●' : '',
          device: d,
        }));
      }

      case 'confirm_wifi_forget': {
        const ssid = view.meta?.net?.ssid || '';
        return [
          { id: 'wifi_forget', label: 'FORGET NETWORK', sub: `Disconnect and forget "${ssid}"`, danger: true },
          { id: 'wifi_cancel', label: 'CANCEL', sub: 'Keep this network' },
        ];
      }

      case 'wifi_password':
        return [];

      case 'wifi': {
        const bars = (lv) => ['▁', '▂', '▄', '▆', '█'].slice(0, Math.max(1, (lv || 0) + 1)).join('');
        const nets = [...this.wifiNetworks].sort(
          (a, b) => (b.connected ? 1 : 0) - (a.connected ? 1 : 0) || (b.saved ? 1 : 0) - (a.saved ? 1 : 0) || b.level - a.level
        );
        return [
          {
            id: 'wifi_rescan',
            label: this.wifiScanning ? 'Scanning…' : 'Rescan',
            sub: nets.length ? `${nets.length} networks nearby` : 'Search nearby networks',
            rightTag: 'SCAN',
          },
          ...nets.map((n) => ({
            id: `wifi:${n.ssid}`,
            label: n.ssid,
            sub: n.connected
              ? 'Connected · Tap to forget'
              : n.connecting
              ? 'Connecting…'
              : n.saved
              ? 'Saved · Tap to connect'
              : n.secure
              ? 'Secured · Tap to enter password'
              : 'Open network',
            rightTag: `${n.secure ? '🔒 ' : ''}${bars(n.level)}`,
            badge: n.connected ? '●' : '',
            net: n,
          })),
        ];
      }

      case 'system': {
        const est = this.getPowerEstimate();
        return [
          {
            id: 'wifi_networks',
            label: 'Wi-Fi Network',
            sub: this.wifiConnectedSsid ? `Connected · ${this.wifiConnectedSsid}` : 'Not connected · Tap to choose',
            rightTag: 'WI-FI',
            badge: this.wifiConnectedSsid ? '●' : '',
          },
          {
            id: 'wifi_delay',
            label: 'Wi-Fi Auto-Off Delay',
            sub: 'Disable Wi-Fi after leaving Spotify',
            rightTag: `${this.wifiAutoOffDelay}S`,
          },
          {
            id: 'theme',
            label: 'Display Theme',
            sub: 'SP-01 Mono / TE Field / Classic',
            rightTag: this.theme.toUpperCase(),
          },
          {
            id: 'dpi',
            label: 'Display Density',
            sub: 'wm density 320 / 180',
            rightTag: `${this.dpi} DPI`,
          },
          {
            id: 'pocket',
            label: 'Pocket Mode',
            sub: 'Display off · Bluetooth stays active',
            rightTag: this.pocketMode ? 'ON' : 'OFF',
          },
          {
            id: 'drain',
            label: 'Power Telemetry',
            sub: `Estimated ~${est.hours.toFixed(1)}h playback`,
            rightTag: `${est.ma} MA`,
          },
          {
            id: 'power',
            label: 'Power',
            sub: 'Restart or power off device',
            rightTag: 'PWR',
          },
        ];
      }

      case 'power_menu': {
        const pending = view.meta?.confirmAction;
        if (pending === 'reboot') {
          return [
            { id: 'confirm_reboot', label: 'CONFIRM RESTART', sub: 'Reboot R1 Audio OS' },
            { id: 'cancel_confirm', label: 'CANCEL', sub: 'Return to power menu' },
          ];
        }
        if (pending === 'shutdown') {
          return [
            { id: 'confirm_shutdown', label: 'CONFIRM POWER OFF', sub: 'Shut down device safely', danger: true },
            { id: 'cancel_confirm', label: 'CANCEL', sub: 'Return to power menu' },
          ];
        }
        return [
          { id: 'reboot', label: 'RESTART', sub: 'Reboot system cleanly' },
          { id: 'shutdown', label: 'POWER OFF', sub: 'Shut down Rabbit R1', danger: true },
          { id: 'cancel', label: 'CANCEL', sub: 'Back to settings' },
        ];
      }

      default:
        return [];
    }
  }

  // ---- Navigation helpers ----
  pushView(view) {
    this.viewStack.push({ selectedIndex: 0, scrollOffset: 0, ...view });
    this._evaluateWifiPolicy();
    this._notify();
  }

  popView() {
    if (this.viewStack.length <= 1) {
      this.showToast('已在主選單');
      return;
    }
    this.viewStack.pop();
    this._evaluateWifiPolicy();
    this._notify();
  }

  goHome() {
    this.viewStack = [{ id: 'home', title: OS_BRAND.wordmark, selectedIndex: 0, scrollOffset: 0 }];
    this._evaluateWifiPolicy();
    this._notify();
  }

  // ---- Physical Hardware Inputs ----
  handleScroll(delta) {
    if (this.powerState !== 'RUNNING') return;
    const dir = delta > 0 ? 1 : -1;
    this.scrollSeq += 1;
    this.lastScrollDir = dir;
    this.audio.playWheelTick(dir);
    this.log(
      'EVENT',
      dir < 0 ? 'getevent: KEY_VOLUMEUP (wheel up)' : 'getevent: KEY_VOLUMEDOWN (wheel down)'
    );

    if (this.pocketMode) {
      this.adjustVolume(dir < 0 ? 0.06 : -0.06);
      return;
    }

    // Top pull-down brightness bar: scroll wheel adjusts brightness on ANY screen while open!
    const view = this.currentView();
    if (this.isBrightnessOverlayActive()) {
      this.adjustBrightness(dir < 0 ? 0.05 : -0.05);
      return;
    }

    // Proposal 5: When right-edge volume bar is active on ANY screen, scroll wheel adjusts volume!
    if (this.isVolumeOverlayActive() && view.id !== 'now_playing') {
      this.adjustVolume(dir < 0 ? 0.05 : -0.05);
      return;
    }

    if (view.id === 'now_playing') {
      if (this.wheelMode === 'VOL') {
        this.adjustVolume(dir < 0 ? 0.05 : -0.05);
      } else {
        this.audio.seek(this.audio.elapsed + dir * 5);
      }
      this._notify();
      return;
    }

    if (view.id === 'spotify_connecting') return;

    if (view.id === 'equalizer') {
      if (this.eq.mode === 'advanced') {
        // Scroll wheel dials active band gain by crisp ±0.5 dB steps (up = boost, down = cut)
        this.eqAdjustBandGain(this.eq.selectedBand, dir < 0 ? 0.5 : -0.5);
      } else {
        // Simple mode: scroll wheel cycles presets cleanly
        const presets = EQ_PRESETS.filter((p) => p.id !== 'custom');
        const curIdx = presets.findIndex((p) => p.id === this.eq.preset);
        const nextIdx = (curIdx + dir + presets.length) % presets.length;
        this.eqApplyPreset(presets[nextIdx].id);
      }
      return;
    }

    if (view.id === 'spotify_search' && view.meta?.mode === 'zhuyin' && this.searchZyCandidates().length) {
      const n = this.searchZyCandidates().length;
      view.meta.zyIndex = Math.max(0, Math.min(n - 1, (view.meta.zyIndex || 0) + dir));
      this._notify();
      return;
    }

    if (view.id === 'spotify_search' && view.meta?.mode === 'wheel') {
      const len = SEARCH_WHEEL_CHARS.length;
      view.meta.wheelIndex = (view.meta.wheelIndex + dir + len) % len;
      this._notify();
      return;
    }

    const items = this.getViewItems(view);
    if (!items.length) return;
    view.selectedIndex = Math.max(0, Math.min(items.length - 1, view.selectedIndex + dir));
    this._notify();
  }

  handlePttShort() {
    this.audio.playPttClick(true);
    this.log('EVENT', 'getevent: KEY_PTT SHORT_PRESS');

    if (this.powerState === 'OFF') {
      this.powerOn();
      return;
    }
    if (this.powerState !== 'RUNNING') return;

    if (this.pocketMode) {
      this.pocketMode = false;
      this.log('SYS', 'Screen WAKE from Pocket Mode');
      this.showToast('喚醒螢幕');
      this._notify();
      return;
    }

    const view = this.currentView();
    if (this.isBrightnessOverlayActive()) {
      this.closeBrightnessOverlay();
      return;
    }
    if (this.isVolumeOverlayActive() && view.id !== 'now_playing') {
      this.closeVolumeOverlay();
      return;
    }
    if (view.id === 'now_playing') {
      this.togglePlayPause();
      return;
    }
    if (view.id === 'spotify_connecting') return;

    if (view.id === 'equalizer') {
      if (this.eq.mode === 'advanced') {
        // Short press steps to next frequency band (1 -> 8) for effortless one-handed wheel tuning
        this.eqSelectBand((this.eq.selectedBand + 1) % this.eq.bands.length);
      } else {
        this.eqToggleEnabled();
      }
      return;
    }

    if (view.id === 'spotify_search' && view.meta?.mode === 'zhuyin') {
      if (this.zhuyin.composing) this.searchZySelect(view.meta.zyIndex || 0);
      else this.searchSubmit();
      return;
    }

    if (view.id === 'spotify_search' && view.meta?.mode === 'wheel') {
      const ch = SEARCH_WHEEL_CHARS[view.meta.wheelIndex];
      if (ch === 'GO') this.searchSubmit();
      else if (ch === '⌫') this.searchBackspace();
      else if (ch === '␣') this.searchAppendChar(' ');
      else this.searchAppendChar(ch);
      return;
    }

    const items = this.getViewItems(view);
    const item = items[view.selectedIndex];
    if (item) this.activateItem(item);
  }

  handlePttLong() {
    this.audio.playPttClick(false);
    this.log('EVENT', 'getevent: KEY_PTT LONG_PRESS (BACK)');

    if (this.powerState === 'OFF') {
      this.powerOn();
      return;
    }
    if (this.powerState !== 'RUNNING') return;

    if (this.pocketMode) {
      this.pocketMode = false;
      this._notify();
      return;
    }
    const view = this.currentView();
    if (view.id === 'power_menu' && view.meta?.confirmAction) {
      view.meta.confirmAction = null;
      view.selectedIndex = 0;
      this._notify();
      return;
    }
    if (view.id === 'spotify_search' && view.meta?.mode === 'results') {
      view.meta.mode = view.meta.lastEditMode || 'wheel';
      this._notify();
      return;
    }
    if (view.id === 'spotify_connecting') {
      clearTimeout(this._wifiWakeTimer);
      this.popView();
      return;
    }
    this.popView();
  }

  handlePttDouble() {
    this.audio.playPttClick(true);
    this.log('EVENT', 'getevent: KEY_PTT DOUBLE_PRESS');

    if (this.powerState === 'OFF') {
      this.powerOn();
      return;
    }
    if (this.powerState !== 'RUNNING') return;

    if (this.pocketMode) {
      this.togglePlayPause();
      return;
    }

    if (this.currentView().id === 'now_playing') {
      this.wheelMode = this.wheelMode === 'VOL' ? 'SEEK' : 'VOL';
      this.showToast(`滾輪模式：${this.wheelMode === 'VOL' ? 'VOLUME' : 'SEEK ±5S'}`);
      this._notify();
      return;
    }

    if (this.currentTrack) {
      this.pushView({ id: 'now_playing', title: 'R1 AUDIO' });
    } else {
      this.playTrackFromQueue(this.localTracks, 0);
    }
  }

  activateItem(item) {
    const view = this.currentView();

    if (view.id === 'wifi') return this._activateWifiItem(item);
    if (view.id === 'confirm_wifi_forget') {
      if (item.id === 'wifi_forget') this.wifiForget(view.meta.net);
      this.popView();
      return;
    }

    if (view.id === 'home') {
      if (item.id === 'now_playing') {
        if (this.currentTrack) {
          this.pushView({ id: 'now_playing', title: 'R1 AUDIO' });
        } else {
          this.playTrackFromQueue(this.localTracks, 0);
        }
      } else if (item.id === 'local_hub') {
        this.pushView({ id: 'local_hub', title: 'SONG' });
      } else if (item.id === 'albums') {
        this.pushView({ id: 'local_group', title: 'ALBUMS', meta: { groupBy: 'album' } });
      } else if (item.id === 'songs') {
        this.pushView({
          id: 'track_list',
          title: 'SONGS',
          meta: { tracks: this.localTracks, source: 'local' },
        });
      } else if (item.id === 'spotify') {
        this.enterSpotify();
      } else if (item.id === 'equalizer') {
        this.openEqualizer();
      } else if (item.id === 'bluetooth') {
        this.pushView({ id: 'bluetooth', title: 'BLUETOOTH' });
      } else if (item.id === 'system') {
        this.pushView({ id: 'system', title: 'SETTINGS' });
      }
      return;
    }

    if (view.id === 'local_hub') {
      if (item.id === 'all_tracks') {
        this.pushView({
          id: 'track_list',
          title: 'SONGS',
          meta: { tracks: this.localTracks, source: 'local' },
        });
      } else if (item.id === 'albums') {
        this.pushView({ id: 'local_group', title: 'ALBUMS', meta: { groupBy: 'album' } });
      } else if (item.id === 'artists') {
        this.pushView({ id: 'local_group', title: 'ARTISTS', meta: { groupBy: 'artist' } });
      } else if (item.id === 'folders') {
        this.pushView({ id: 'local_group', title: 'FOLDERS', meta: { groupBy: 'folder' } });
      }
      return;
    }

    if (view.id === 'local_group') {
      this.pushView({
        id: 'track_list',
        title: 'R1 AUDIO',
        meta: {
          tracks: item.tracks,
          source: 'local',
          header: {
            title: item.groupTitle || item.label,
            subtitle: item.groupSub || `${item.tracks.length} SONGS`,
            art: item.art,
          },
        },
      });
      return;
    }

    if (view.id === 'spotify_hub') {
      if (item.id === 'sp_search') {
        this.openSpotifySearch();
        return;
      }
      if (item.id === 'sp_library') {
        this.openSpotifyLibrary();
        return;
      }
      this.pushView({
        id: 'track_list',
        title: 'SPOTIFY',
        meta: {
          tracks: item.playlist.tracks,
          source: 'spotify',
          header: {
            title: item.playlist.name,
            subtitle: `${item.playlist.tracks.length} SONGS · WI-FI STREAM`,
            art: item.playlist.art,
          },
        },
      });
      return;
    }

    if (view.id === 'spotify_library') {
      if (item.playlist) {
        this.pushView({
          id: 'track_list',
          title: 'YOUR LIBRARY',
          meta: {
            tracks: item.playlist.tracks,
            source: 'spotify',
            header: {
              title: item.playlist.name,
              subtitle: `${item.playlist.tracks.length} SONGS · PLAYLIST`,
              art: item.playlist.art,
            },
          },
        });
      } else if (item.tracks) {
        this.pushView({
          id: 'track_list',
          title: item.label.toUpperCase(),
          meta: {
            tracks: item.tracks,
            source: 'spotify',
            header: {
              title: item.label,
              subtitle: `${item.tracks.length} SONGS · SPOTIFY`,
              art: item.art || item.tracks[0]?.art,
            },
          },
        });
      }
      return;
    }

    if (view.id === 'spotify_search') {
      this.selectSearchResult(item);
      return;
    }

    if (view.id === 'track_list') {
      this.playTrackFromQueue(item.tracks, item.playAll ? 0 : item.trackIndex);
      return;
    }

    if (view.id === 'bluetooth') {
      const dev = item.device;
      if (this.connectedBtId === dev.id) {
        this.connectedBtId = null;
        this.audio.setBluetoothConnected(false);
        this.log('BT', `Disconnected ${dev.name}`);
        this.showToast(`已斷開 ${dev.name}`);
      } else {
        dev.paired = true;
        this.connectedBtId = dev.id;
        this.audio.setBluetoothConnected(true);
        this.log('BT', `Connected ${dev.name} (${dev.codec})`);
        this.showToast(`已連線 ${dev.name}`);
      }
      this._notify();
      return;
    }

    if (view.id === 'system') {
      if (item.id === 'equalizer') {
        this.openEqualizer();
        return;
      }
      if (item.id === 'wifi_networks') {
        this.openWifiSettings();
        return;
      }
      if (item.id === 'wifi_delay') {
        const opts = [5, 15, 30];
        this.wifiAutoOffDelay = opts[(opts.indexOf(this.wifiAutoOffDelay) + 1) % opts.length];
        this.log('SYS', `Wi-Fi auto-off delay set to ${this.wifiAutoOffDelay}s`);
        this.showToast(`Wi-Fi 延遲關閉：${this.wifiAutoOffDelay} 秒`);
      } else if (item.id === 'theme') {
        const themes = ['sp01', 'te', 'classic'];
        this.setTheme(themes[(themes.indexOf(this.theme) + 1) % themes.length]);
      } else if (item.id === 'dpi') {
        this.setDpi(this.dpi === 320 ? 180 : 320);
      } else if (item.id === 'pocket') {
        this.togglePocketMode();
      } else if (item.id === 'power') {
        this.pushView({ id: 'power_menu', title: 'POWER', meta: { confirmAction: null } });
      }
      this._notify();
      return;
    }

    if (view.id === 'power_menu') {
      if (item.id === 'reboot') {
        view.meta = { confirmAction: 'reboot' };
        view.selectedIndex = 0;
      } else if (item.id === 'shutdown') {
        view.meta = { confirmAction: 'shutdown' };
        view.selectedIndex = 0;
      } else if (item.id === 'cancel') {
        this.popView();
      } else if (item.id === 'cancel_confirm') {
        view.meta = { confirmAction: null };
        view.selectedIndex = 0;
      } else if (item.id === 'confirm_reboot') {
        this.triggerReboot();
      } else if (item.id === 'confirm_shutdown') {
        this.triggerShutdown();
      }
      this._notify();
    }
  }

  // ---- Power Off & Reboot Actions (with native R1 hook) ----
  triggerReboot() {
    if (this.audio.isPlaying) this.audio.togglePlayPause();
    this.closeVolumeOverlay();
    this.powerState = 'REBOOTING';
    this.powerStateAt = performance.now();
    this.log('SYS', 'Power action → REBOOT (svc power reboot)');
    if (this.onPowerAction) this.onPowerAction('reboot');
    this._notify();

    clearTimeout(this._powerTimer);
    this._powerTimer = setTimeout(() => {
      if (this.powerState !== 'REBOOTING') return;
      this.powerState = 'RUNNING';
      this.pocketMode = false;
      this.bootSeq += 1;
      this.goHome();
      this.log('SYS', 'R1 Audio OS restarted');
    }, 1650);
  }

  triggerShutdown() {
    if (this.audio.isPlaying) this.audio.togglePlayPause();
    this.closeVolumeOverlay();
    this.powerState = 'SHUTTING_DOWN';
    this.powerStateAt = performance.now();
    this.log('SYS', 'Power action → POWER OFF (svc power shutdown)');
    if (this.onPowerAction) this.onPowerAction('shutdown');
    this._notify();

    clearTimeout(this._powerTimer);
    this._powerTimer = setTimeout(() => {
      if (this.powerState !== 'SHUTTING_DOWN') return;
      this.powerState = 'OFF';
      this.pocketMode = false;
      this.log('SYS', 'Device powered OFF · Press PTT to boot');
      this._notify();
    }, 1450);
  }

  powerOn() {
    if (this.powerState !== 'OFF') return;
    this.powerState = 'RUNNING';
    this.pocketMode = false;
    this.bootSeq += 1;
    this.goHome();
    this.log('SYS', 'Device powering ON · Cold boot');
    this._notify();
  }

  // ---- Spotify & Wi-Fi Auto-Switch Policy ----
  enterSpotify() {
    this.wifiCountdown = 0;
    if (this.wifiState === 'ON') {
      this.pushView({ id: 'spotify_hub', title: 'SPOTIFY' });
      return;
    }

    this.wifiState = 'WAKING';
    this.log('WIFI', 'adb root: svc wifi enable (entering Spotify)');
    this.pushView({
      id: 'spotify_connecting',
      title: 'SPOTIFY',
      meta: { startedAt: performance.now() },
    });

    clearTimeout(this._wifiWakeTimer);
    this._wifiWakeTimer = setTimeout(() => {
      if (this.currentView().id !== 'spotify_connecting') return;
      this.wifiState = 'ON';
      this.log('WIFI', 'WLAN connected · Spotify App Remote SDK ready');
      this.viewStack.pop();
      this.pushView({ id: 'spotify_hub', title: 'SPOTIFY' });
    }, 1150);
  }

  // ---- Wi-Fi network setup ----
  openWifiSettings() {
    this.wifiCountdown = 0;
    if (this.wifiState !== 'ON') {
      this.wifiState = 'ON';
      this.log('WIFI', 'svc wifi enable (Wi-Fi settings)');
    }
    this.pushView({ id: 'wifi', title: 'WI-FI' });
    this.wifiRescan();
  }

  wifiRescan() {
    this.wifiScanning = true;
    if (this.onWifiScan) {
      this.onWifiScan();
    } else {
      // simulator mock
      setTimeout(() => {
        this.setWifiNetworks([
          { ssid: 'Studio-5G', level: 4, secure: true, saved: true, connected: this.wifiConnectedSsid === 'Studio-5G' },
          { ssid: 'Cafe Guest', level: 2, secure: false, saved: false, connected: false },
          { ssid: 'Neighbor_2.4G', level: 1, secure: true, saved: false, connected: false },
        ]);
      }, 700);
    }
    this._notify();
  }

  setWifiNetworks(list) {
    this.wifiScanning = false;
    this.wifiNetworks = Array.isArray(list) ? list : [];
    const cur = this.wifiNetworks.find((n) => n.connected);
    if (cur) this.wifiConnectedSsid = cur.ssid;
    this._notify();
  }

  _activateWifiItem(item) {
    if (item.id === 'wifi_rescan') return this.wifiRescan();
    const net = item.net;
    if (!net) return;
    if (net.connected) {
      this.pushView({
        id: 'confirm_wifi_forget',
        title: 'WI-FI',
        meta: { net },
      });
      return;
    }
    if (net.saved || !net.secure) return this.wifiConnect(net, null);
    this.pushView({
      id: 'wifi_password',
      title: 'WI-FI',
      meta: { net, password: '', layer: 'lower', show: true },
    });
  }

  wifiConnect(net, password) {
    net.connecting = true;
    this.showToast(`連線中：${net.ssid}`, 1800);
    this.log('WIFI', `connect "${net.ssid}"`);
    if (this.onWifiConnect) {
      this.onWifiConnect(net, password);
    } else {
      setTimeout(() => this.wifiApplyStatus({ state: 'connected', ssid: net.ssid }), 1200);
    }
    this._notify();
  }

  wifiForget(net) {
    if (this.onWifiForget) this.onWifiForget(net);
    if (this.wifiConnectedSsid === net.ssid) this.wifiConnectedSsid = '';
    net.connected = false;
    net.saved = false;
    this.showToast(`已忘記：${net.ssid}`, 1600);
    this._notify();
  }

  /** Device → OS: {state: 'connected'|'failed'|'auth_failed'|'disconnected', ssid} */
  wifiApplyStatus({ state, ssid }) {
    for (const n of this.wifiNetworks) {
      if (n.ssid === ssid) n.connecting = false;
      n.connected = state === 'connected' && n.ssid === ssid;
      if (n.connected) n.saved = true;
    }
    if (state === 'connected') {
      this.wifiConnectedSsid = ssid;
      this.showToast(`已連線：${ssid}`, 1800);
      const v = this.currentView();
      if (v.id === 'wifi_password') this.popView();
    } else if (state === 'auth_failed') {
      this.showToast('密碼錯誤，請再試一次', 2200);
      const net = this.wifiNetworks.find((n) => n.ssid === ssid);
      if (net) net.saved = false;
      const v = this.currentView();
      if (v.id === 'wifi' && net && net.secure) {
        this.pushView({ id: 'wifi_password', title: 'WI-FI', meta: { net, password: '', layer: 'lower', show: true } });
      }
    } else if (state === 'failed') {
      this.showToast(`無法連線：${ssid}`, 2200);
    } else if (state === 'disconnected') {
      if (this.wifiConnectedSsid === ssid) this.wifiConnectedSsid = '';
    }
    this._notify();
  }

  // password keyboard
  _pwView() {
    const v = this.currentView();
    return v && v.id === 'wifi_password' ? v : null;
  }
  wifiPwKey(ch) {
    const v = this._pwView();
    if (!v || v.meta.password.length >= 63) return;
    v.meta.password += ch;
    if (v.meta.layer === 'upper') v.meta.layer = 'lower'; // one-shot shift
    this._notify();
  }
  wifiPwBackspace() {
    const v = this._pwView();
    if (!v) return;
    v.meta.password = v.meta.password.slice(0, -1);
    this._notify();
  }
  wifiPwLayer(layer) {
    const v = this._pwView();
    if (!v) return;
    v.meta.layer = layer;
    this._notify();
  }
  wifiPwToggleShow() {
    const v = this._pwView();
    if (!v) return;
    v.meta.show = !v.meta.show;
    this._notify();
  }
  wifiPwSubmit() {
    const v = this._pwView();
    if (!v) return;
    const pw = v.meta.password;
    if (v.meta.net.secure && pw.length < 8) {
      this.showToast('Wi-Fi 密碼至少 8 個字元', 1600);
      return;
    }
    this.wifiConnect(v.meta.net, pw);
  }

  _isInSpotifyContext() {
    const inSpotifyView = this.viewStack.some(
      (v) =>
        v.id === 'spotify_hub' ||
        v.id === 'spotify_library' ||
        v.id === 'spotify_search' ||
        v.id === 'spotify_connecting' ||
        v.id === 'wifi' ||
        v.id === 'wifi_password' ||
        (v.id === 'track_list' && v.meta?.source === 'spotify')
    );
    const playingSpotify =
      this.currentTrack && this.currentTrack.source === 'spotify' && this.audio.isPlaying;
    return inSpotifyView || playingSpotify;
  }

  // ---- Spotify Your Library & Dual-Input Search ----
  openSpotifyLibrary() {
    this.pushView({ id: 'spotify_library', title: 'YOUR LIBRARY' });
  }

  openSpotifySearch(initialMode = 'wheel') {
    if (this._zy) this._zy.clear();
    this.pushView({
      id: 'spotify_search',
      title: 'SEARCH',
      meta: {
        source: 'spotify',
        query: '',
        mode: initialMode, // 'wheel' | 'keys' | 'zhuyin' | 'results'
        lastEditMode: initialMode === 'results' ? 'keys' : initialMode,
        zyIndex: 0,
        zyStart: 0,
        numKeys: false,
        wheelIndex: 0,
        tab: 'all', // 'all' | 'tracks' | 'artists' | 'albums' | 'playlists'
        loading: false,
        results: { tracks: [], artists: [], albums: [], playlists: [] },
      },
    });
  }

  _activeSearchView() {
    const v = this.currentView();
    return v && v.id === 'spotify_search' ? v : null;
  }

  searchSetMode(mode) {
    const v = this._activeSearchView();
    if (!v) return;
    if (v.meta.mode === 'zhuyin' && mode !== 'zhuyin') this._zyCommitFirst(v);
    v.meta.mode = mode;
    if (mode !== 'results') v.meta.lastEditMode = mode;
    if (mode === 'zhuyin') {
      if (!this._zy) this._zy = new ZhuyinEngine();
      v.meta.zyIndex = 0;
      v.meta.zyStart = 0;
    }
    if (mode === 'results') {
      v.selectedIndex = 0;
      this.searchRunNow();
    }
    this._notify();
  }

  searchToggleNumKeys() {
    const v = this._activeSearchView();
    if (!v) return;
    v.meta.numKeys = !v.meta.numKeys;
    this._notify();
  }

  searchSetTab(tab) {
    const v = this._activeSearchView();
    if (!v) return;
    v.meta.tab = tab;
    v.selectedIndex = 0;
    this._notify();
  }

  searchAppendChar(ch) {
    const v = this._activeSearchView();
    if (!v) return;
    if (v.meta.query.length >= 28) return;
    if (ch === ' ' && (!v.meta.query || v.meta.query.endsWith(' '))) return;
    v.meta.query += ch;
    this._scheduleSearch(v);
    this._notify();
  }

  searchBackspace() {
    const v = this._activeSearchView();
    if (!v || !v.meta.query.length) return;
    v.meta.query = v.meta.query.slice(0, -1);
    this._scheduleSearch(v);
    this._notify();
  }

  searchClear() {
    const v = this._activeSearchView();
    if (!v) return;
    v.meta.query = '';
    if (this._zy) this._zy.clear();
    v.meta.loading = false;
    v.meta.results = { tracks: [], artists: [], albums: [], playlists: [] };
    v.selectedIndex = 0;
    this._notify();
  }

  // ---- Zhuyin (注音) input mode ----
  get zhuyin() {
    if (!this._zy) this._zy = new ZhuyinEngine();
    return this._zy;
  }

  _zyChanged(v) {
    v.meta.zyIndex = 0;
    v.meta.zyStart = 0;
    this._notify();
  }

  searchZyKey(sym) {
    const v = this._activeSearchView();
    if (!v) return;
    this.zhuyin.press(sym);
    this._zyChanged(v);
  }

  searchZySpace() {
    const v = this._activeSearchView();
    if (!v) return;
    const zy = this.zhuyin;
    if (zy.space()) return this._zyChanged(v);
    if (zy.composing) return this.searchZySelect(0);
    this.searchAppendChar(' ');
  }

  searchZyBackspace() {
    const v = this._activeSearchView();
    if (!v) return;
    if (this.zhuyin.backspace()) return this._zyChanged(v);
    this.searchBackspace();
  }

  searchZySelect(i) {
    const v = this._activeSearchView();
    if (!v) return;
    const w = this.zhuyin.select(i);
    if (!w) return;
    this.zhuyin.commitLearning();
    for (const ch of w) this.searchAppendChar(ch);
    this._zyChanged(v);
  }

  searchZyCandidates() {
    return this._zy ? this._zy.candidates() : [];
  }

  searchZyComposition() {
    return this._zy ? this._zy.display : '';
  }

  _zyCommitFirst(v) {
    const zy = this._zy;
    if (!zy || !zy.composing) return;
    zy.space();
    while (zy.composing) {
      const w = zy.select(0);
      if (!w) {
        zy.clear();
        break;
      }
      for (const ch of w) this.searchAppendChar(ch);
    }
    zy.commitLearning();
  }

  searchSubmit() {
    const v = this._activeSearchView();
    if (!v) return;
    if (v.meta.mode === 'zhuyin') this._zyCommitFirst(v);
    if (!v.meta.query.trim()) {
      this.showToast('請輸入搜尋關鍵字', 1400);
      return;
    }
    v.meta.mode = 'results';
    v.selectedIndex = 0;
    this.searchRunNow();
    this._notify();
  }

  _scheduleSearch(view) {
    clearTimeout(this._searchDebounce);
    const q = view.meta.query.trim();
    if (!q) {
      view.meta.loading = false;
      view.meta.results = { tracks: [], artists: [], albums: [], playlists: [] };
      return;
    }
    this._searchDebounce = setTimeout(() => this.searchRunNow(), 240);
  }

  searchRunNow() {
    const view = this._activeSearchView();
    if (!view) return;
    const q = view.meta.query.trim();
    if (!q) {
      view.meta.loading = false;
      view.meta.results = { tracks: [], artists: [], albums: [], playlists: [] };
      return;
    }

    const reqId = ++this._searchReqSeq;
    if (this.onSpotifySearch) {
      view.meta.loading = true;
      this.log('WIFI', `Spotify search: "${q}"`);
      this.onSpotifySearch(q, (res) => {
        if (reqId !== this._searchReqSeq) return;
        view.meta.loading = false;
        view.meta.results = {
          tracks: Array.isArray(res?.tracks) ? res.tracks : [],
          artists: Array.isArray(res?.artists) ? res.artists : [],
          albums: Array.isArray(res?.albums) ? res.albums : [],
          playlists: Array.isArray(res?.playlists) ? res.playlists : [],
        };
        view.selectedIndex = 0;
        this._notify();
      });
      return;
    }

    // Built-in simulator mock search across Spotify playlists/tracks/artists/albums
    const needle = q.toLowerCase();
    const allTracks = this.spotifyPlaylists.flatMap((pl) => pl.tracks);
    const tracks = allTracks
      .filter(
        (t) =>
          t.title.toLowerCase().includes(needle) ||
          t.artist.toLowerCase().includes(needle) ||
          t.album.toLowerCase().includes(needle)
      )
      .map((t) => ({
        id: t.id,
        type: 'track',
        label: t.title,
        sub: t.artist,
        rightTag: 'SONG',
        duration: t.duration,
        art: t.art,
        track: t,
        tracks: allTracks,
      }));

    const artistMap = new Map();
    for (const t of allTracks) {
      if (t.artist.toLowerCase().includes(needle) && !artistMap.has(t.artist)) {
        artistMap.set(t.artist, {
          id: `art-${t.artist}`,
          type: 'artist',
          label: t.artist,
          sub: 'Spotify Artist',
          rightTag: 'ARTIST',
          art: t.art,
          tracks: allTracks.filter((x) => x.artist === t.artist),
        });
      }
    }

    const albumMap = new Map();
    for (const t of allTracks) {
      if (t.album.toLowerCase().includes(needle) && !albumMap.has(t.album)) {
        albumMap.set(t.album, {
          id: `alb-${t.album}`,
          type: 'album',
          label: t.album,
          sub: t.artist,
          rightTag: 'ALBUM',
          art: t.art,
          tracks: allTracks.filter((x) => x.album === t.album),
        });
      }
    }

    const playlists = this.spotifyPlaylists
      .filter(
        (pl) =>
          pl.name.toLowerCase().includes(needle) ||
          pl.tracks.some((t) => t.title.toLowerCase().includes(needle) || t.artist.toLowerCase().includes(needle))
      )
      .map((pl) => ({
        id: pl.id,
        type: 'playlist',
        label: pl.name,
        sub: `${pl.tracks.length} songs · Playlist`,
        rightTag: 'LIST',
        art: pl.art,
        playlist: pl,
      }));

    view.meta.loading = false;
    view.meta.results = {
      tracks,
      artists: Array.from(artistMap.values()),
      albums: Array.from(albumMap.values()),
      playlists,
    };
    view.selectedIndex = 0;
    this.log('WIFI', `Search "${q}" → ${tracks.length} tracks, ${playlists.length} playlists`);
    this._notify();
  }

  getSearchFlatResults(view) {
    const res = view.meta?.results || {};
    const tab = view.meta?.tab || 'all';
    const normalize = (arr, type, tag) =>
      (arr || []).map((entry) => ({
        ...entry,
        type: entry.type || type,
        label: entry.label || entry.title || '',
        sub: entry.sub || entry.subtitle || entry.artist || '',
        rightTag: entry.rightTag || tag,
      }));

    const tracks = normalize(res.tracks, 'track', 'SONG');
    const artists = normalize(res.artists, 'artist', 'ARTIST');
    const albums = normalize(res.albums, 'album', 'ALBUM');
    const playlists = normalize(res.playlists, 'playlist', 'LIST');

    if (tab === 'tracks') return tracks;
    if (tab === 'artists') return artists;
    if (tab === 'albums') return albums;
    if (tab === 'playlists') return playlists;
    return [...tracks, ...artists, ...albums, ...playlists];
  }

  selectSearchResult(item) {
    if (!item) return;
    if (this.onSpotifySearchSelect) {
      this.onSpotifySearchSelect(item, item.type || 'track');
      return;
    }
    if (item.type === 'track' && item.track) {
      const q = item.tracks || [item.track];
      const idx = Math.max(0, q.findIndex((t) => t.id === item.track.id));
      this.playTrackFromQueue(q, idx);
    } else if (item.playlist) {
      this.pushView({
        id: 'track_list',
        title: 'SPOTIFY',
        meta: {
          tracks: item.playlist.tracks,
          source: 'spotify',
          header: {
            title: item.playlist.name,
            subtitle: `${item.playlist.tracks.length} SONGS · SPOTIFY`,
            art: item.playlist.art,
          },
        },
      });
    } else if (item.tracks?.length) {
      this.pushView({
        id: 'track_list',
        title: item.label.toUpperCase(),
        meta: {
          tracks: item.tracks,
          source: 'spotify',
          header: {
            title: item.label,
            subtitle: `${item.tracks.length} SONGS · SPOTIFY`,
            art: item.art || item.tracks[0]?.art,
          },
        },
      });
    }
  }

  _evaluateWifiPolicy() {
    if (this._isInSpotifyContext()) {
      this.wifiCountdown = 0;
      if (this.wifiState === 'OFF') {
        this.wifiState = 'ON';
        this.log('WIFI', 'svc wifi enable (Spotify active)');
      }
    } else if (this.wifiState === 'ON' && this.wifiCountdown <= 0) {
      this.wifiCountdown = this.wifiAutoOffDelay;
      this.log('WIFI', `Left Spotify · auto-disable Wi-Fi in ${this.wifiAutoOffDelay}s`);
      this.showToast(`Wi-Fi 將於 ${this.wifiAutoOffDelay}s 後自動關閉`);
    }
  }

  // ---- Playback Controls ----
  playTrackFromQueue(tracks, index) {
    if (!tracks || !tracks.length) return;
    this.queue = tracks;
    this.queueIndex = Math.max(0, Math.min(tracks.length - 1, index));
    const track = this.queue[this.queueIndex];
    this.currentTrack = track;

    if (track.source === 'spotify' && this.wifiState === 'OFF') {
      this.wifiState = 'ON';
      this.wifiCountdown = 0;
      this.log('WIFI', 'svc wifi enable (Spotify playback)');
    }

    this.audio.loadAndPlay(track);
    this.log(
      track.source === 'spotify' ? 'WIFI' : 'SYS',
      `Play [${track.source.toUpperCase()}]: ${track.title} — ${track.artist}`
    );

    if (!this.connectedBtId) {
      this.showToast('未連線藍牙耳機（靜音播放中）', 2600);
    }

    if (this.currentView().id !== 'now_playing') {
      this.pushView({ id: 'now_playing', title: 'R1 AUDIO' });
    }
    this._evaluateWifiPolicy();
    this._notify();
  }

  togglePlayPause() {
    if (!this.currentTrack) {
      this.playTrackFromQueue(this.localTracks, 0);
      return;
    }
    const playing = this.audio.togglePlayPause();
    this.log('SYS', playing ? 'Playback RESUMED' : 'Playback PAUSED');
    if (!this.connectedBtId && playing) {
      this.showToast('請先至 Bluetooth 連線耳機');
    }
    this._evaluateWifiPolicy();
    this._notify();
  }

  nextTrack() {
    if (!this.queue.length) return;
    const nextIdx = (this.queueIndex + 1) % this.queue.length;
    this.playTrackFromQueue(this.queue, nextIdx);
  }

  prevTrack() {
    if (!this.queue.length) return;
    if (this.audio.elapsed > 4) {
      this.audio.seek(0);
      this._notify();
      return;
    }
    const prevIdx = (this.queueIndex - 1 + this.queue.length) % this.queue.length;
    this.playTrackFromQueue(this.queue, prevIdx);
  }

  isVolumeOverlayActive() {
    return performance.now() < this.volumeHudUntil;
  }

  openVolumeOverlay(ms = 2000) {
    this.brightnessHudUntil = 0;
    this.volumeHudUntil = performance.now() + ms;
    this._notify();
  }

  closeVolumeOverlay() {
    this.volumeHudUntil = 0;
    this._notify();
  }

  toggleVolumeOverlay() {
    if (this.isVolumeOverlayActive()) {
      this.closeVolumeOverlay();
    } else {
      this.openVolumeOverlay(2400);
    }
  }

  isBrightnessOverlayActive() {
    return performance.now() < this.brightnessHudUntil;
  }

  openBrightnessOverlay(ms = 2400) {
    this.volumeHudUntil = 0;
    this.brightnessHudUntil = performance.now() + ms;
    this._notify();
  }

  closeBrightnessOverlay() {
    this.brightnessHudUntil = 0;
    this._notify();
  }

  setBrightness(level01, ms = 2200) {
    // Keep 10% floor so physical R1 screen never goes completely unreadable
    const clamped = Math.max(0.10, Math.min(1.0, level01));
    const changed = Math.abs(clamped - this.brightness) > 0.002;
    this.brightness = clamped;
    this.volumeHudUntil = 0;
    this.brightnessHudUntil = performance.now() + ms;
    if (changed && this.onBrightnessChange) {
      this.onBrightnessChange(clamped);
    }
    this._notify();
  }

  adjustBrightness(delta) {
    this.setBrightness(this.brightness + delta, 2200);
  }

  adjustVolume(delta) {
    const next = Math.max(0, Math.min(1, this.audio.volume + delta));
    if (next > 0.01) this._preMuteVolume = next;
    this.audio.setVolume(next);
    this.volumeHudUntil = performance.now() + 1900;
    this._notify();
  }

  setVolumeNormalized(v, ms = 1900) {
    const clamped = Math.max(0, Math.min(1, v));
    if (clamped > 0.01) this._preMuteVolume = clamped;
    this.audio.setVolume(clamped);
    this.volumeHudUntil = performance.now() + ms;
    this._notify();
  }

  toggleMute() {
    if (this.audio.volume > 0.005) {
      this._preMuteVolume = this.audio.volume;
      this.audio.setVolume(0);
      this.log('SYS', 'Audio MUTED');
    } else {
      const restore = this._preMuteVolume > 0.05 ? this._preMuteVolume : 0.65;
      this.audio.setVolume(restore);
      this.log('SYS', `Audio UNMUTED (${Math.round(restore * 100)}%)`);
    }
    this.volumeHudUntil = performance.now() + 1900;
    this._notify();
  }

  // ---- Import real local MP3/FLAC/WAV files from user's Mac ----
  importLocalFiles(fileList) {
    const files = Array.from(fileList || []).filter(
      (f) => f.type.startsWith('audio/') || /\.(mp3|flac|wav|m4a|ogg)$/i.test(f.name)
    );
    if (!files.length) return 0;

    const palette = [
      { style: 'rings', bg: '#16141a', fg: '#fe4e00', accent: '#f8fafc' },
      { style: 'grid', bg: '#ece8df', fg: '#161618', accent: '#fe4e00' },
      { style: 'bars', bg: '#0f172a', fg: '#38bdf8', accent: '#fe4e00' },
      { style: 'sun', bg: '#1f1916', fg: '#fb923c', accent: '#fde047' },
    ];

    const imported = files.map((file, idx) => {
      const cleanName = file.name.replace(/\.[^/.]+$/, '');
      const parts = cleanName.split(' - ');
      const artist = parts.length > 1 ? parts[0].trim() : 'Local Import';
      const title = parts.length > 1 ? parts.slice(1).join(' - ').trim() : cleanName;
      const ext = (file.name.split('.').pop() || 'AUDIO').toUpperCase();
      const artBase = palette[(this.localTracks.length + idx) % palette.length];
      return {
        id: `user-${Date.now()}-${idx}`,
        title,
        artist,
        album: 'Imported Files',
        duration: 180,
        format: `${ext} LOCAL`,
        source: 'local',
        folder: '/Music/Imported',
        audioUrl: URL.createObjectURL(file),
        art: { ...artBase, label: ext.slice(0, 4) },
      };
    });

    this.localTracks = [...imported, ...this.localTracks];
    this.log('SYS', `Imported ${imported.length} local audio file(s)`);
    this.showToast(`已匯入 ${imported.length} 首本地音樂`);
    this.playTrackFromQueue(this.localTracks, 0);
    return imported.length;
  }

  // ---- Equalizer (Simple 3-Axis Triangle + 8-Band Parametric EQ) ----
  _loadEqState() {
    const def = {
      enabled: true,
      mode: 'advanced', // 'simple' | 'advanced'
      preset: 'balanced',
      bassEnhance: 0, // 0..5
      selectedBand: 3, // default 1K vocal center
      tri: { x: 0, y: 0 }, // normalized triangle pad coordinate
      bands: EQ_BANDS_DEFAULT.map((b) => ({ ...b })),
    };
    try {
      const saved = JSON.parse(localStorage.getItem(EQ_STORAGE_KEY) || 'null');
      if (!saved || !Array.isArray(saved.bands) || saved.bands.length !== EQ_BANDS_DEFAULT.length) {
        return def;
      }
      return {
        ...def,
        enabled: saved.enabled !== false,
        mode: saved.mode === 'simple' ? 'simple' : 'advanced',
        preset: saved.preset || 'balanced',
        bassEnhance: Math.max(0, Math.min(5, Number(saved.bassEnhance) || 0)),
        selectedBand: Math.max(0, Math.min(7, Number(saved.selectedBand) || 0)),
        tri: saved.tri && typeof saved.tri.x === 'number' ? saved.tri : { x: 0, y: 0 },
        bands: EQ_BANDS_DEFAULT.map((b, i) => ({
          ...b,
          gain: Math.max(-6, Math.min(6, Number(saved.bands[i]?.gain) || 0)),
          q: Math.max(0.4, Math.min(4.0, Number(saved.bands[i]?.q) || b.q)),
        })),
      };
    } catch {
      return def;
    }
  }

  _saveEqState() {
    try {
      localStorage.setItem(EQ_STORAGE_KEY, JSON.stringify(this.eq));
    } catch {
      // ignore storage quota errors
    }
  }

  _syncEqToAudio() {
    const snapshot = {
      enabled: this.eq.enabled,
      mode: this.eq.mode,
      preset: this.eq.preset,
      bassEnhance: this.eq.bassEnhance,
      bands: this.eq.bands.map((b) => ({ ...b })),
    };
    this.audio.setEq?.(snapshot);
    if (this.onEqChange) this.onEqChange(snapshot);
  }

  openEqualizer(initialMode = null) {
    if (initialMode === 'simple' || initialMode === 'advanced') {
      this.eq.mode = initialMode;
      this._saveEqState();
    }
    this.pushView({ id: 'equalizer', title: 'EQUALIZER' });
  }

  eqSetMode(mode) {
    this.eq.mode = mode === 'simple' ? 'simple' : 'advanced';
    this._saveEqState();
    this._notify();
  }

  eqToggleEnabled() {
    this.eq.enabled = !this.eq.enabled;
    this._saveEqState();
    this._syncEqToAudio();
    this.log('SYS', `Equalizer ${this.eq.enabled ? 'ACTIVE' : 'BYPASSED'}`);
    this.showToast(this.eq.enabled ? 'EQ 已啟用' : 'EQ 已旁通 (BYPASS)', 1200);
    this._notify();
  }

  eqApplyPreset(presetId) {
    const p = EQ_PRESETS.find((x) => x.id === presetId);
    if (!p || !p.gains) return;
    this.eq.enabled = true;
    this.eq.preset = p.id;
    p.gains.forEach((g, i) => {
      if (this.eq.bands[i]) {
        this.eq.bands[i].gain = g;
        this.eq.bands[i].q = EQ_BANDS_DEFAULT[i].q;
      }
    });
    if (p.tri) this.eq.tri = { ...p.tri };
    this._saveEqState();
    this._syncEqToAudio();
    this.log('SYS', `EQ preset → ${p.label}`);
    this.showToast(`EQ：${p.label}`, 1100);
    this._notify();
  }

  eqSelectBand(index) {
    this.eq.selectedBand = Math.max(0, Math.min(this.eq.bands.length - 1, index));
    this._saveEqState();
    this._notify();
  }

  eqSetBandGain(index, gainDb) {
    const b = this.eq.bands[index];
    if (!b) return;
    const snapped = Math.round(Math.max(-6, Math.min(6, gainDb)) * 2) / 2; // 0.5 dB steps
    if (b.gain === snapped && this.eq.enabled) return;
    b.gain = snapped;
    this.eq.enabled = true;
    this.eq.preset = 'custom';
    this._saveEqState();
    this._syncEqToAudio();
    this._notify();
  }

  eqAdjustBandGain(index, deltaDb) {
    const b = this.eq.bands[index];
    if (!b) return;
    this.eqSetBandGain(index, b.gain + deltaDb);
  }

  eqCycleBandQ(index = this.eq.selectedBand) {
    const b = this.eq.bands[index];
    if (!b) return;
    const curIdx = EQ_Q_STEPS.findIndex((v) => Math.abs(v - b.q) < 0.25);
    const nextQ = EQ_Q_STEPS[(curIdx + 1) % EQ_Q_STEPS.length];
    b.q = nextQ;
    this.eq.enabled = true;
    this.eq.preset = 'custom';
    this._saveEqState();
    this._syncEqToAudio();
    const qName = nextQ <= 0.8 ? 'WIDE' : nextQ <= 1.6 ? 'MED' : 'TIGHT';
    this.showToast(`${b.label} Hz · Q ${nextQ} (${qName})`, 1100);
    this._notify();
  }

  eqSetBassEnhance(level) {
    const clamped = Math.max(0, Math.min(5, Math.round(level)));
    this.eq.bassEnhance = clamped;
    if (clamped > 0) this.eq.enabled = true;
    this._saveEqState();
    this._syncEqToAudio();
    this.log('SYS', `EQ Bass Enhance → LV.${clamped}`);
    this._notify();
  }

  /**
   * Computes Simple-mode Bass / Mid / Treble dB values from the normalized equilateral triangle point.
   * Poles: Top = TREBLE (0, -1), Bottom-Left = BASS (-0.866, 0.5), Bottom-Right = MID (0.866, 0.5)
   */
  eqGetSimpleTrioDb() {
    const x = this.eq.tri?.x || 0;
    const y = this.eq.tri?.y || 0;
    const clampDb = (v) => Math.round(Math.max(-5.5, Math.min(5.5, v)) * 2) / 2;
    const treble = clampDb(-y * 5.2);
    const bass = clampDb((-x * 0.866 + y * 0.5) * 5.2);
    const mid = clampDb((x * 0.866 + y * 0.5) * 5.2);
    return { bass, mid, treble };
  }

  /**
   * Updates Simple-mode triangle point (clamped inside equilateral triangle) and smoothly maps onto all 8 PEQ bands.
   */
  eqSetSimpleTrianglePoint(nx, ny) {
    // Equilateral triangle vertices: T=(0,-1), BL=(-0.866, 0.5), BR=(0.866, 0.5)
    // Clamp via barycentric coordinates so finger drag hugs the triangle edges smoothly
    const v0x = 0, v0y = -1;
    const v1x = -0.8660254, v1y = 0.5;
    const v2x = 0.8660254, v2y = 0.5;
    const det = (v1y - v2y) * (v0x - v2x) + (v2x - v1x) * (v0y - v2y);
    let w0 = ((v1y - v2y) * (nx - v2x) + (v2x - v1x) * (ny - v2y)) / det;
    let w1 = ((v2y - v0y) * (nx - v2x) + (v0x - v2x) * (ny - v2y)) / det;
    let w2 = 1 - w0 - w1;
    w0 = Math.max(0, w0);
    w1 = Math.max(0, w1);
    w2 = Math.max(0, w2);
    const sum = w0 + w1 + w2 || 1;
    w0 /= sum;
    w1 /= sum;
    w2 /= sum;

    const cx = w0 * v0x + w1 * v1x + w2 * v2x;
    const cy = w0 * v0y + w1 * v1y + w2 * v2y;

    this.eq.tri = { x: cx, y: cy };
    const { bass, mid, treble } = this.eqGetSimpleTrioDb();
    const mapped = [
      bass,
      bass * 0.82 + mid * 0.18,
      bass * 0.25 + mid * 0.75,
      mid,
      mid * 0.72 + treble * 0.28,
      treble * 0.78 + mid * 0.22,
      treble * 0.95,
      treble,
    ];
    mapped.forEach((g, i) => {
      if (this.eq.bands[i]) {
        this.eq.bands[i].gain = Math.round(Math.max(-6, Math.min(6, g)) * 2) / 2;
      }
    });
    this.eq.enabled = true;
    this.eq.preset = 'custom';
    this._saveEqState();
    this._syncEqToAudio();
    this._notify();
  }

  eqReset() {
    this.eq.bassEnhance = 0;
    this.eqApplyPreset('balanced');
    this.showToast('EQ 已重置為平直', 1200);
  }

  // ---- Settings & Telemetry ----
  setTheme(theme) {
    this.theme = theme;
    this.log('SYS', `UI theme → ${theme}`);
    this._notify();
  }

  setDpi(dpi) {
    this.dpi = dpi;
    this.log('SYS', `adb shell wm density ${dpi}`);
    this._notify();
  }

  toggleVinylMode() {
    this.vinylMode = !this.vinylMode;
    this.log('SYS', this.vinylMode ? 'Now Playing view → VINYL RING' : 'Now Playing view → SQUARE COVER');
    this.showToast(this.vinylMode ? '黑膠圓環模式' : '封面模式', 1400);
    this._notify();
  }

  togglePocketMode() {
    this.pocketMode = !this.pocketMode;
    this.log(
      'SYS',
      this.pocketMode ? 'Pocket Mode ON (screen sleep, BT audio active)' : 'Pocket Mode OFF (screen wake)'
    );
    this._notify();
  }

  getPowerEstimate() {
    let ma = 18;
    if (!this.pocketMode && this.powerState === 'RUNNING') {
      ma += Math.round(18 + this.brightness * 36); // TFT backlight scales with brightness
    }
    if (this.connectedBtId) ma += this.audio.isPlaying ? 20 : 6;
    if (this.audio.isPlaying) ma += 12;
    if (this.wifiState === 'ON') ma += 58;
    if (this.wifiState === 'WAKING') ma += 72;
    const hours = 1000 / ma;
    return { ma, hours };
  }

  update() {
    const now = performance.now();
    const dt = Math.min(0.25, (now - this._lastUpdateMs) / 1000);
    this._lastUpdateMs = now;

    this.audio.update();

    if (this.wifiState === 'ON' && this.wifiCountdown > 0) {
      this.wifiCountdown = Math.max(0, this.wifiCountdown - dt);
      if (this.wifiCountdown === 0) {
        this.wifiState = 'OFF';
        this.log('WIFI', 'adb root: svc wifi disable (auto power save)');
        this.showToast('Wi-Fi 已自動關閉 · 進入省電模式');
        this._notify();
      }
    }

    const { ma } = this.getPowerEstimate();
    this.batteryPct = Math.max(5, this.batteryPct - (ma / 1000 / 3600) * dt * 25 * 100);
  }

  _notify() {
    if (this.onStateChange) this.onStateChange();
  }
}
