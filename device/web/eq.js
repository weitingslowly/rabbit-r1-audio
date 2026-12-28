// Real Android EQ for Antigravity's Equalizer screen.
// The OS gives 8 biquad bands (lowshelf / peaking / highshelf, like the Web Audio
// simulator) + bass enhance. We evaluate the combined magnitude response on
// 24 log-spaced points and hand it to native DynamicsProcessing (EqEngine.java).

const FS = 48000;
const N_BANDS = 24;
const CENTERS = Array.from({ length: N_BANDS }, (_, i) => 25 * Math.pow(18000 / 25, i / (N_BANDS - 1)));
const CUTOFFS = CENTERS.map((c, i) => (i < N_BANDS - 1 ? Math.sqrt(c * CENTERS[i + 1]) : 20000));

function biquad(type, f0, gainDb, q) {
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * f0) / FS;
  const cs = Math.cos(w0);
  const sn = Math.sin(w0);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'lowshelf' || type === 'highshelf') {
    const alpha = (sn / 2) * Math.SQRT2; // shelf slope S = 1 (Web Audio)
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
    const alpha = sn / (2 * (q || 1));
    b0 = 1 + alpha * A;
    b1 = -2 * cs;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a1 = -2 * cs;
    a2 = 1 - alpha / A;
  }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}

function magDb([b0, b1, b2, a1, a2], f) {
  const w = (2 * Math.PI * f) / FS;
  const c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
  const nr = b0 + b1 * c1 + b2 * c2, ni = -(b1 * s1 + b2 * s2);
  const dr = 1 + a1 * c1 + a2 * c2, di = -(a1 * s1 + a2 * s2);
  return 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di));
}

export function eqToNative(snap) {
  const filters = [];
  for (const b of snap.bands || []) {
    const g = Math.max(-6, Math.min(6, Number(b.gain) || 0));
    if (Math.abs(g) > 0.01) filters.push(biquad(b.type || 'peaking', Number(b.freq), g, Number(b.q) || 1));
  }
  const bass = Math.max(0, Math.min(5, Number(snap.bassEnhance) || 0)) * 1.2;
  if (bass > 0) filters.push(biquad('lowshelf', 55, bass, 0.7));
  const gains = CENTERS.map((f) => {
    let db = 0;
    for (const fl of filters) db += magDb(fl, f);
    return Math.max(-15, Math.min(15, db));
  });
  const peak = Math.max(0, ...gains);
  return {
    enabled: Boolean(snap.enabled),
    input: -Math.max(0, peak - 1) * 0.7, // headroom (plus native limiter)
    bands: CUTOFFS.map((c, i) => [Math.round(c), Math.round(gains[i] * 100) / 100]),
  };
}

export function installEq({ os, N }) {
  if (!N || !N.setEq || !os.eq) return;
  let timer = null;
  let last = null;
  const send = () => {
    timer = null;
    N.setEq(JSON.stringify(eqToNative(last)));
  };
  os.onEqChange = (snap) => {
    last = snap;
    if (!timer) timer = setTimeout(send, 60); // throttle while dragging
  };
  // apply the saved EQ at startup
  os.onEqChange({
    enabled: os.eq.enabled,
    mode: os.eq.mode,
    preset: os.eq.preset,
    bassEnhance: os.eq.bassEnhance,
    bands: os.eq.bands.map((b) => ({ ...b })),
  });
}
