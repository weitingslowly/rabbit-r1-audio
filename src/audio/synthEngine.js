// Web Audio engine:
// 1. Plays imported local audio files (MP3/FLAC/WAV) via HTMLAudioElement
// 2. Synthesizes lush warm demo synth/Rhodes loops for built-in tracks
// 3. Generates crisp mechanical hardware sounds (scroll wheel detents, PTT micro-switch, camera servo)

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.eqFilters = [];
    this.bassEnhanceFilter = null;
    this.eqHeadroomGain = null;
    this._pendingEqState = null;
    this.analyser = null;
    this.freqData = null;

    this.hapticSoundEnabled = false; // Silent by default for distraction-free operation
    this.volume = 0.72; // 0..1
    this.btConnected = true;

    this.currentTrack = null;
    this.isPlaying = false;
    this.elapsed = 0;

    // External local file player
    this.audioEl = new Audio();
    this.audioEl.crossOrigin = 'anonymous';
    this.audioSourceNode = null;
    this.audioEl.addEventListener('ended', () => {
      if (this.onTrackEnded) this.onTrackEnded();
    });

    // Built-in synth scheduler
    this._chordTimer = null;
    this._chordIndex = 0;
    this._lastTickMs = 0;

    this.onTrackEnded = null;
  }

  ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();

      // 8-band Parametric/Graphic EQ chain + Sub-Bass Enhance shelf + Headroom limiter gain
      const defaultBands = [
        { freq: 60, type: 'lowshelf', q: 0.9 },
        { freq: 150, type: 'peaking', q: 1.4 },
        { freq: 400, type: 'peaking', q: 1.4 },
        { freq: 1000, type: 'peaking', q: 1.4 },
        { freq: 2400, type: 'peaking', q: 1.4 },
        { freq: 6000, type: 'peaking', q: 1.4 },
        { freq: 12000, type: 'peaking', q: 1.4 },
        { freq: 16000, type: 'highshelf', q: 0.9 },
      ];
      this.eqFilters = defaultBands.map((b) => {
        const f = this.ctx.createBiquadFilter();
        f.type = b.type;
        f.frequency.value = b.freq;
        f.Q.value = b.q;
        f.gain.value = 0;
        return f;
      });
      this.bassEnhanceFilter = this.ctx.createBiquadFilter();
      this.bassEnhanceFilter.type = 'lowshelf';
      this.bassEnhanceFilter.frequency.value = 55;
      this.bassEnhanceFilter.gain.value = 0;

      this.eqHeadroomGain = this.ctx.createGain();
      this.eqHeadroomGain.gain.value = 1.0;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 64;
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);

      // Signal path: masterGain -> bassEnhance -> eqFilters[0..7] -> eqHeadroomGain -> analyser -> destination
      let node = this.masterGain;
      node.connect(this.bassEnhanceFilter);
      node = this.bassEnhanceFilter;
      for (const f of this.eqFilters) {
        node.connect(f);
        node = f;
      }
      node.connect(this.eqHeadroomGain);
      this.eqHeadroomGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);

      this._syncGain();
      if (this._pendingEqState) {
        this._applyEqToNodes(this._pendingEqState);
      }

      try {
        this.audioSourceNode = this.ctx.createMediaElementSource(this.audioEl);
        this.audioSourceNode.connect(this.masterGain);
      } catch {
        // Fallback if already connected
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  _syncGain() {
    if (!this.masterGain || !this.ctx) return;
    const effective = this.btConnected ? this.volume * 0.45 : 0;
    this.masterGain.gain.setTargetAtTime(effective, this.ctx.currentTime, 0.03);
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    this._syncGain();
  }

  setBluetoothConnected(connected) {
    this.btConnected = connected;
    this._syncGain();
  }

  setHapticSoundEnabled(enabled) {
    this.hapticSoundEnabled = enabled;
  }

  /**
   * Real-time 8-band Parametric EQ + Sub-Bass Enhance (0..5) processor.
   * Smoothly ramps BiquadFilterNode parameters with zero audible zipper noise.
   */
  setEq(eqState) {
    this._pendingEqState = eqState;
    if (this.ctx && this.eqFilters.length) {
      this._applyEqToNodes(eqState);
    }
  }

  _applyEqToNodes(eqState) {
    if (!this.ctx || !this.eqFilters.length || !eqState) return;
    const now = this.ctx.currentTime;
    const active = Boolean(eqState.enabled);
    const bands = eqState.bands || [];
    let maxBoost = 0;

    for (let i = 0; i < this.eqFilters.length; i++) {
      const f = this.eqFilters[i];
      const b = bands[i];
      const gain = active && b ? Math.max(-6, Math.min(6, Number(b.gain) || 0)) : 0;
      const q = b && b.q ? Math.max(0.4, Math.min(4.0, Number(b.q))) : f.Q.value;
      const freq = b && b.freq ? Number(b.freq) : f.frequency.value;
      f.frequency.setTargetAtTime(freq, now, 0.025);
      f.Q.setTargetAtTime(q, now, 0.025);
      f.gain.setTargetAtTime(gain, now, 0.025);
      if (gain > maxBoost) maxBoost = gain;
    }

    const bassLvl = active ? Math.max(0, Math.min(5, Number(eqState.bassEnhance) || 0)) : 0;
    const bassDb = bassLvl * 1.2; // 0 .. +6.0 dB sub-bass shelf at 55 Hz
    this.bassEnhanceFilter.gain.setTargetAtTime(bassDb, now, 0.025);
    maxBoost = Math.max(maxBoost, bassDb * 0.75);

    // Gentle automatic headroom attenuation so boosting +6 dB never clips output
    const headroomLinear = maxBoost > 1 ? Math.pow(10, -(maxBoost - 1) * 0.032) : 1.0;
    this.eqHeadroomGain.gain.setTargetAtTime(headroomLinear, now, 0.03);
  }

  loadAndPlay(track) {
    this.ensureContext();
    this.stopSynth();
    this.audioEl.pause();

    this.currentTrack = track;
    this.elapsed = 0;
    this._chordIndex = 0;
    this.isPlaying = true;
    this._lastTickMs = performance.now();

    if (track.audioUrl) {
      this.audioEl.src = track.audioUrl;
      this.audioEl.currentTime = 0;
      this.audioEl.play().catch(() => {});
    } else {
      this._startSynthLoop(track);
    }
  }

  togglePlayPause() {
    if (!this.currentTrack) return false;
    this.ensureContext();
    if (this.isPlaying) {
      this.isPlaying = false;
      this.stopSynth();
      if (this.currentTrack.audioUrl) this.audioEl.pause();
    } else {
      this.isPlaying = true;
      this._lastTickMs = performance.now();
      if (this.currentTrack.audioUrl) {
        this.audioEl.play().catch(() => {});
      } else {
        this._startSynthLoop(this.currentTrack);
      }
    }
    return this.isPlaying;
  }

  seek(seconds) {
    if (!this.currentTrack) return;
    const dur = this.getDuration();
    const clamped = Math.max(0, Math.min(dur, seconds));
    this.elapsed = clamped;
    if (this.currentTrack.audioUrl && !Number.isNaN(this.audioEl.duration)) {
      this.audioEl.currentTime = clamped;
    }
  }

  getDuration() {
    if (!this.currentTrack) return 0;
    if (this.currentTrack.audioUrl && this.audioEl.duration && !Number.isNaN(this.audioEl.duration)) {
      return this.audioEl.duration;
    }
    return this.currentTrack.duration || 180;
  }

  update() {
    if (!this.currentTrack || !this.isPlaying) return;
    if (this.currentTrack.audioUrl) {
      this.elapsed = this.audioEl.currentTime || 0;
      return;
    }
    const now = performance.now();
    const dt = (now - this._lastTickMs) / 1000;
    this._lastTickMs = now;
    this.elapsed += dt;
    if (this.elapsed >= this.getDuration()) {
      this.elapsed = 0;
      if (this.onTrackEnded) this.onTrackEnded();
    }
  }

  getSpectrumBars(count = 12) {
    const out = new Array(count).fill(0.06);
    if (!this.isPlaying || !this.btConnected) return out;

    if (this.analyser && this.freqData) {
      this.analyser.getByteFrequencyData(this.freqData);
      let energy = 0;
      for (let i = 0; i < count; i++) {
        const v = (this.freqData[i + 1] || 0) / 255;
        energy += v;
        out[i] = Math.max(0.08, v);
      }
      if (energy > 0.15) return out;
    }
    // Gentle fallback animation when audio context not yet unlocked
    const t = performance.now() * 0.004;
    for (let i = 0; i < count; i++) {
      out[i] = 0.15 + 0.55 * Math.abs(Math.sin(t + i * 0.7) * Math.cos(t * 0.6 + i * 0.35));
    }
    return out;
  }

  stopSynth() {
    if (this._chordTimer) {
      clearInterval(this._chordTimer);
      this._chordTimer = null;
    }
  }

  _startSynthLoop(track) {
    this.stopSynth();
    const bpm = track.bpm || 92;
    const stepMs = (60 / bpm) * 1000 * 2; // 2 beats per chord
    const chords = track.chords || [
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 392.0],
    ];

    const triggerChord = () => {
      if (!this.isPlaying || !this.ctx || !this.masterGain) return;
      const chord = chords[this._chordIndex % chords.length];
      this._chordIndex++;
      const now = this.ctx.currentTime;
      const dur = stepMs / 1000;

      // Soft warm Rhodes/EP pad
      chord.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();

        osc.type = idx === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(idx === 0 ? freq * 0.5 : freq, now);
        osc.detune.setValueAtTime((idx - 1.5) * 4, now);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1400, now);
        filter.frequency.exponentialRampToValueAtTime(520, now + dur);

        const peak = idx === 0 ? 0.18 : 0.1;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peak, now + 0.045);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.96);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);

        osc.start(now);
        osc.stop(now + dur);
      });

      // Subtle soft pulse kick on beat 1
      const kickOsc = this.ctx.createOscillator();
      const kickGain = this.ctx.createGain();
      kickOsc.type = 'sine';
      kickOsc.frequency.setValueAtTime(115, now);
      kickOsc.frequency.exponentialRampToValueAtTime(42, now + 0.12);
      kickGain.gain.setValueAtTime(0.22, now);
      kickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      kickOsc.connect(kickGain);
      kickGain.connect(this.masterGain);
      kickOsc.start(now);
      kickOsc.stop(now + 0.18);
    };

    triggerChord();
    this._chordTimer = setInterval(triggerChord, stepMs);
  }

  // Optional ultra-soft muted tactile feedback (OFF by default)
  playWheelTick(direction = 1) {
    if (!this.hapticSoundEnabled) return;
    this.ensureContext();
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const baseFreq = direction > 0 ? 220 : 195;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.012);

    gain.gain.setValueAtTime(0.018, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.014);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.016);
  }

  playPttClick(isPress = true) {
    if (!this.hapticSoundEnabled) return;
    this.ensureContext();
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isPress ? 185 : 215, now);
    osc.frequency.exponentialRampToValueAtTime(82, now + 0.014);

    gain.gain.setValueAtTime(0.022, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.016);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.018);
  }

  playCameraServo() {
    if (!this.hapticSoundEnabled) return;
    this.ensureContext();
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.06);

    gain.gain.setValueAtTime(0.015, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.065);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }
}
