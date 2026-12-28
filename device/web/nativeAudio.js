// AudioEngine replacement for the real R1.
// Same public surface as src/audio/synthEngine.js, backed by Android MediaPlayer
// through the `R1Native` JavascriptInterface. Volume maps to STREAM_MUSIC so
// Bluetooth absolute volume on the headphones stays in sync.

const N = window.R1Native || null;

export class NativeAudioEngine {
  constructor() {
    this.volume = N ? N.getVolume() : 0.6;
    this.btConnected = false;
    this.currentTrack = null;
    this.isPlaying = false;
    this.elapsed = 0;
    this.onTrackEnded = null;
    this._duration = 0;
    this._simulated = false; // tracks with no file (e.g. Spotify placeholders)
    this._lastTick = performance.now();
    this._sp = null; // Spotify mode: { pos, paused, at }
    this.spotifyHooks = null;
  }

  // Spotify player state pushed from native (App Remote)
  _spotifyState(s) {
    this._sp = { pos: s.pos || 0, paused: Boolean(s.paused), at: performance.now() };
    this._duration = (s.dur || 0) / 1000;
    this.isPlaying = !s.paused;
    this.elapsed = this._sp.pos / 1000;
  }

  // Drags fire many updates; Bluetooth headphones echo each one back
  // (absolute volume) asynchronously. Throttle what we send and ignore
  // echoes for a moment after a local change.
  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    this._lastLocalSet = performance.now();
    if (!N) return;
    this._pendingVol = this.volume;
    if (this._volTimer) return;
    const flush = () => {
      this._volTimer = null;
      if (this._pendingVol == null) return;
      const target = this._pendingVol;
      this._pendingVol = null;
      N.setVolume(target);
      this._lastLocalSet = performance.now();
      this._volTimer = setTimeout(flush, 120);
    };
    flush();
  }

  // Called by native when system volume changes from elsewhere.
  _syncVolume(v) {
    if (performance.now() - (this._lastLocalSet || 0) < 1200) {
      // late echo of our own change: re-assert our value once things settle
      clearTimeout(this._reassert);
      this._reassert = setTimeout(() => {
        if (N && Math.abs(N.getVolume() - this.volume) > 0.03) N.setVolume(this.volume);
      }, 1300);
      return;
    }
    this.volume = v;
  }

  setBluetoothConnected(c) {
    this.btConnected = c;
  }

  setHapticSoundEnabled() {}

  loadAndPlay(track) {
    this._sp = null; // local playback takes over (native pauses Spotify)
    this.currentTrack = track;
    this.elapsed = 0;
    this._duration = track.duration || 0;
    if (N && track.path) {
      this._simulated = false;
      N.play(track.path);
    } else {
      this._simulated = true;
      if (N) N.stop();
    }
    this.isPlaying = true;
    this._lastTick = performance.now();
  }

  togglePlayPause() {
    if (this._sp && this.spotifyHooks) {
      this.isPlaying = !this.isPlaying;
      this._sp = { pos: this.elapsed * 1000, paused: !this.isPlaying, at: performance.now() };
      this.spotifyHooks.toggle(this.isPlaying);
      return this.isPlaying;
    }
    if (!this.currentTrack) return false;
    this.isPlaying = !this.isPlaying;
    if (N && !this._simulated) {
      if (this.isPlaying) N.resume();
      else N.pause();
    }
    return this.isPlaying;
  }

  // Native media buttons / AirPods taps.
  _setPlaying(p) {
    this.isPlaying = p;
  }

  seek(sec) {
    const d = this.getDuration();
    this.elapsed = Math.max(0, Math.min(d > 0 ? d - 0.5 : 0, sec));
    if (this._sp && this.spotifyHooks) {
      this._sp = { pos: this.elapsed * 1000, paused: this._sp.paused, at: performance.now() };
      this.spotifyHooks.seek(Math.round(this.elapsed * 1000));
      return;
    }
    if (N && !this._simulated) N.seek(Math.round(this.elapsed * 1000));
  }

  getDuration() {
    return this._duration || this.currentTrack?.duration || 0;
  }

  _ended() {
    this.isPlaying = false;
    if (this.onTrackEnded) this.onTrackEnded();
  }

  update() {
    const now = performance.now();
    const dt = (now - this._lastTick) / 1000;
    this._lastTick = now;
    if (this._sp) {
      const t = this._sp.pos + (this._sp.paused ? 0 : performance.now() - this._sp.at);
      this.elapsed = Math.min(this.getDuration() || Infinity, t / 1000);
      return;
    }
    if (!this.currentTrack) return;
    if (N && !this._simulated) {
      const st = N.state(); // "posMs,durMs,playing"
      const [pos, dur, playing] = st.split(',');
      this.elapsed = Number(pos) / 1000;
      if (Number(dur) > 0) this._duration = Number(dur) / 1000;
      this.isPlaying = playing === '1';
    } else if (this.isPlaying) {
      this.elapsed += dt;
      if (this.elapsed >= this.getDuration()) this._ended();
    }
  }

  // No PCM access from MediaPlayer: gentle synthetic motion while playing.
  getSpectrumBars(count = 12) {
    const out = new Array(count).fill(0.06);
    if (!this.isPlaying) return out;
    const t = performance.now() * 0.004;
    for (let i = 0; i < count; i++) {
      out[i] = 0.15 + 0.55 * Math.abs(Math.sin(t + i * 0.7) * Math.cos(t * 0.6 + i * 0.35));
    }
    return out;
  }

  playWheelTick() {
    if (N) N.tick();
  }

  playPttClick() {
    if (N) N.click();
  }

  playCameraServo() {}
}
