// Curated music data for Local Library & Spotify Streaming simulation
// Plus a generative modernist album art renderer (cached offscreen canvases)

export const BT_DEVICES = [
  { id: 'airpods', name: 'AirPods Pro 2', codec: 'AAC', battery: 92, rssi: -46, paired: true },
  { id: 'xm5', name: 'Sony WH-1000XM5', codec: 'LDAC', battery: 78, rssi: -54, paired: true },
  { id: 'nothing', name: 'Nothing Ear (a)', codec: 'LDAC', battery: 64, rssi: -61, paired: true },
  { id: 'koss', name: 'Koss Porta Pro BT', codec: 'aptX', battery: 85, rssi: -58, paired: false },
];

export const INITIAL_LOCAL_TRACKS = [
  {
    id: 'loc-1',
    title: 'Midnight Shinkansen',
    artist: 'Haruomi Sato',
    album: 'Pacific Transit',
    year: 2024,
    duration: 214,
    format: 'FLAC 24-bit',
    source: 'local',
    folder: '/Music/Ambient',
    bpm: 84,
    chords: [
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 392.0],
    ],
    art: { style: 'rings', bg: '#121826', fg: '#fe4e00', accent: '#e2e8f0', label: 'PT-01' },
  },
  {
    id: 'loc-2',
    title: 'Platform 04 Rain',
    artist: 'Haruomi Sato',
    album: 'Pacific Transit',
    year: 2024,
    duration: 188,
    format: 'FLAC 24-bit',
    source: 'local',
    folder: '/Music/Ambient',
    bpm: 78,
    chords: [
      [293.66, 349.23, 440.0, 523.25],
      [246.94, 293.66, 392.0, 493.88],
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 440.0],
    ],
    art: { style: 'rings', bg: '#121826', fg: '#fe4e00', accent: '#e2e8f0', label: 'PT-01' },
  },
  {
    id: 'loc-3',
    title: 'Orange Monolith',
    artist: 'Klangwerk 88',
    album: 'Field Studies',
    year: 2025,
    duration: 246,
    format: 'FLAC 16-bit',
    source: 'local',
    folder: '/Music/Electronic',
    bpm: 108,
    chords: [
      [220.0, 277.18, 329.63, 415.3],
      [185.0, 220.0, 277.18, 329.63],
      [146.83, 185.0, 220.0, 277.18],
      [164.81, 207.65, 246.94, 329.63],
    ],
    art: { style: 'grid', bg: '#ece8df', fg: '#161618', accent: '#fe4e00', label: 'FS.88' },
  },
  {
    id: 'loc-4',
    title: 'Tactile Detent',
    artist: 'Klangwerk 88',
    album: 'Field Studies',
    year: 2025,
    duration: 195,
    format: 'FLAC 16-bit',
    source: 'local',
    folder: '/Music/Electronic',
    bpm: 114,
    chords: [
      [261.63, 311.13, 392.0, 466.16],
      [233.08, 293.66, 349.23, 466.16],
      [207.65, 261.63, 311.13, 392.0],
      [196.0, 246.94, 293.66, 392.0],
    ],
    art: { style: 'grid', bg: '#ece8df', fg: '#161618', accent: '#fe4e00', label: 'FS.88' },
  },
  {
    id: 'loc-5',
    title: 'Paper Lanterns (Tape)',
    artist: 'Mina Lin',
    album: 'Taipei Rooftop',
    year: 2023,
    duration: 232,
    format: 'MP3 320k',
    source: 'local',
    folder: '/Music/Indie',
    bpm: 92,
    chords: [
      [329.63, 392.0, 493.88, 587.33],
      [293.66, 369.99, 440.0, 554.37],
      [261.63, 329.63, 392.0, 493.88],
      [246.94, 293.66, 369.99, 440.0],
    ],
    art: { style: 'sun', bg: '#211c1a', fg: '#f59e0b', accent: '#f97316', label: 'TPE' },
  },
  {
    id: 'loc-6',
    title: 'Dadaocheng Dusk',
    artist: 'Mina Lin',
    album: 'Taipei Rooftop',
    year: 2023,
    duration: 204,
    format: 'MP3 320k',
    source: 'local',
    folder: '/Music/Indie',
    bpm: 88,
    chords: [
      [261.63, 329.63, 392.0, 440.0],
      [220.0, 261.63, 329.63, 392.0],
      [196.0, 246.94, 293.66, 349.23],
      [174.61, 220.0, 261.63, 329.63],
    ],
    art: { style: 'sun', bg: '#211c1a', fg: '#f59e0b', accent: '#f97316', label: 'TPE' },
  },
  {
    id: 'loc-7',
    title: 'Nocturne in 48kHz',
    artist: 'Clara Vance',
    album: 'Quiet Machinery',
    year: 2026,
    duration: 268,
    format: 'FLAC 24-bit',
    source: 'local',
    folder: '/Music/Piano',
    bpm: 72,
    chords: [
      [220.0, 261.63, 329.63, 440.0],
      [174.61, 220.0, 261.63, 349.23],
      [261.63, 329.63, 392.0, 523.25],
      [196.0, 246.94, 293.66, 392.0],
    ],
    art: { style: 'bars', bg: '#0c1316', fg: '#38bdf8', accent: '#94a3b8', label: 'QM-04' },
  },
];

export const SPOTIFY_PLAYLISTS = [
  {
    id: 'sp-pl-1',
    name: 'Late Night Drive',
    subtitle: 'Spotify · 4 tracks · Wi-Fi Stream',
    art: { style: 'wave', bg: '#0b1912', fg: '#1db954', accent: '#86efac', label: 'LND' },
    tracks: [
      {
        id: 'sp-1',
        title: 'Neon Expressway',
        artist: 'Midnight Vector',
        album: 'Late Night Drive',
        duration: 229,
        format: 'SPOTIFY OGG',
        source: 'spotify',
        bpm: 102,
        chords: [
          [246.94, 293.66, 369.99, 440.0],
          [196.0, 246.94, 293.66, 369.99],
          [220.0, 277.18, 329.63, 440.0],
          [185.0, 220.0, 277.18, 369.99],
        ],
        art: { style: 'wave', bg: '#0b1912', fg: '#1db954', accent: '#86efac', label: 'LND' },
      },
      {
        id: 'sp-2',
        title: 'Sodium Vapor',
        artist: 'Lumen District',
        album: 'Late Night Drive',
        duration: 201,
        format: 'SPOTIFY OGG',
        source: 'spotify',
        bpm: 98,
        chords: [
          [261.63, 311.13, 392.0, 466.16],
          [207.65, 261.63, 311.13, 392.0],
          [233.08, 293.66, 349.23, 440.0],
          [196.0, 246.94, 293.66, 392.0],
        ],
        art: { style: 'wave', bg: '#0d1b24', fg: '#38bdf8', accent: '#1db954', label: 'SV-9' },
      },
      {
        id: 'sp-3',
        title: '2AM Convenience Store',
        artist: 'Koko & The Tape',
        album: 'Late Night Drive',
        duration: 194,
        format: 'SPOTIFY OGG',
        source: 'spotify',
        bpm: 90,
        chords: [
          [293.66, 349.23, 440.0, 523.25],
          [261.63, 329.63, 392.0, 493.88],
          [220.0, 261.63, 329.63, 392.0],
          [196.0, 246.94, 293.66, 392.0],
        ],
        art: { style: 'rings', bg: '#1a1226', fg: '#c084fc', accent: '#1db954', label: '2AM' },
      },
      {
        id: 'sp-4',
        title: 'Tunnel Exit 07',
        artist: 'Analog Drift',
        album: 'Late Night Drive',
        duration: 251,
        format: 'SPOTIFY OGG',
        source: 'spotify',
        bpm: 106,
        chords: [
          [220.0, 261.63, 329.63, 392.0],
          [246.94, 293.66, 369.99, 440.0],
          [261.63, 329.63, 392.0, 493.88],
          [196.0, 246.94, 293.66, 392.0],
        ],
        art: { style: 'bars', bg: '#11181c', fg: '#1db954', accent: '#fe4e00', label: 'EX07' },
      },
    ],
  },
  {
    id: 'sp-pl-2',
    name: 'Tokyo City Pop 1984',
    subtitle: 'Spotify · 3 tracks · Wi-Fi Stream',
    art: { style: 'sun', bg: '#1b1429', fg: '#fb7185', accent: '#38bdf8', label: 'TYO' },
    tracks: [
      {
        id: 'sp-5',
        title: 'Bayshore Breeze',
        artist: 'Tatsuro Wave',
        album: 'Tokyo City Pop 1984',
        duration: 242,
        format: 'SPOTIFY OGG',
        source: 'spotify',
        bpm: 116,
        chords: [
          [261.63, 329.63, 392.0, 493.88],
          [293.66, 349.23, 440.0, 523.25],
          [329.63, 392.0, 493.88, 587.33],
          [220.0, 277.18, 329.63, 440.0],
        ],
        art: { style: 'sun', bg: '#1b1429', fg: '#fb7185', accent: '#38bdf8', label: 'TYO' },
      },
      {
        id: 'sp-6',
        title: 'Shibuya Skydeck',
        artist: 'Yumi & Co.',
        album: 'Tokyo City Pop 1984',
        duration: 218,
        format: 'SPOTIFY OGG',
        source: 'spotify',
        bpm: 112,
        chords: [
          [349.23, 440.0, 523.25, 659.25],
          [329.63, 392.0, 493.88, 587.33],
          [293.66, 349.23, 440.0, 523.25],
          [261.63, 329.63, 392.0, 493.88],
        ],
        art: { style: 'grid', bg: '#132238', fg: '#f472b6', accent: '#fde047', label: 'SBY' },
      },
      {
        id: 'sp-7',
        title: 'Cassette Summer',
        artist: 'Makoto FM',
        album: 'Tokyo City Pop 1984',
        duration: 205,
        format: 'SPOTIFY OGG',
        source: 'spotify',
        bpm: 110,
        chords: [
          [293.66, 369.99, 440.0, 554.37],
          [246.94, 293.66, 369.99, 440.0],
          [196.0, 246.94, 293.66, 369.99],
          [220.0, 277.18, 329.63, 440.0],
        ],
        art: { style: 'rings', bg: '#0f172a', fg: '#38bdf8', accent: '#fb7185', label: 'FM84' },
      },
    ],
  },
  {
    id: 'sp-pl-3',
    name: 'Deep Focus Minimal',
    subtitle: 'Spotify · 3 tracks · Wi-Fi Stream',
    art: { style: 'bars', bg: '#151517', fg: '#f8fafc', accent: '#fe4e00', label: 'FOC' },
    tracks: [
      {
        id: 'sp-8',
        title: 'Mono Architecture',
        artist: 'Dieter Grid',
        album: 'Deep Focus Minimal',
        duration: 280,
        format: 'SPOTIFY OGG',
        source: 'spotify',
        bpm: 76,
        chords: [
          [220.0, 261.63, 329.63, 392.0],
          [196.0, 246.94, 293.66, 392.0],
          [174.61, 220.0, 261.63, 329.63],
          [220.0, 261.63, 329.63, 440.0],
        ],
        art: { style: 'bars', bg: '#151517', fg: '#f8fafc', accent: '#fe4e00', label: 'FOC' },
      },
      {
        id: 'sp-9',
        title: 'Subtle Sine',
        artist: 'Nils Modular',
        album: 'Deep Focus Minimal',
        duration: 264,
        format: 'SPOTIFY OGG',
        source: 'spotify',
        bpm: 70,
        chords: [
          [261.63, 329.63, 392.0, 493.88],
          [261.63, 329.63, 392.0, 440.0],
          [220.0, 261.63, 329.63, 392.0],
          [196.0, 246.94, 293.66, 392.0],
        ],
        art: { style: 'grid', bg: '#191b1f', fg: '#e2e8f0', accent: '#38bdf8', label: 'SIN' },
      },
      {
        id: 'sp-10',
        title: 'White Room 02',
        artist: 'Studio Braun',
        album: 'Deep Focus Minimal',
        duration: 236,
        format: 'SPOTIFY OGG',
        source: 'spotify',
        bpm: 80,
        chords: [
          [246.94, 293.66, 369.99, 440.0],
          [220.0, 261.63, 329.63, 392.0],
          [196.0, 246.94, 293.66, 369.99],
          [220.0, 261.63, 329.63, 440.0],
        ],
        art: { style: 'rings', bg: '#eceae4', fg: '#18181b', accent: '#fe4e00', label: 'WR2' },
      },
    ],
  },
  {
    id: 'sp-pl-4',
    name: '台北深夜精選',
    subtitle: 'Spotify · 4 tracks · Wi-Fi Stream',
    art: { style: 'sun', bg: '#161124', fg: '#a78bfa', accent: '#38bdf8', label: 'TPE' },
    tracks: [
      {
        id: 'sp-11',
        title: '夜曲',
        artist: '周杰倫',
        album: '十一月的蕭邦',
        duration: 226,
        format: 'SPOTIFY OGG',
        source: 'spotify',
        bpm: 88,
        chords: [
          [220.0, 261.63, 329.63, 392.0],
          [174.61, 220.0, 261.63, 329.63],
          [196.0, 246.94, 293.66, 392.0],
          [164.81, 196.0, 246.94, 329.63],
        ],
        art: { style: 'rings', bg: '#18141f', fg: '#d4a373', accent: '#f8fafc', label: 'JAY' },
      },
      {
        id: 'sp-12',
        title: '晴天',
        artist: '周杰倫',
        album: '葉惠美',
        duration: 269,
        format: 'SPOTIFY OGG',
        source: 'spotify',
        bpm: 94,
        chords: [
          [196.0, 246.94, 293.66, 392.0],
          [164.81, 196.0, 246.94, 329.63],
          [261.63, 329.63, 392.0, 493.88],
          [293.66, 369.99, 440.0, 587.33],
        ],
        art: { style: 'sun', bg: '#14202e', fg: '#38bdf8', accent: '#fde047', label: 'SUN' },
      },
      {
        id: 'sp-13',
        title: 'My Jinji',
        artist: '落日飛車',
        album: 'Jinji Kikko',
        duration: 399,
        format: 'SPOTIFY OGG',
        source: 'spotify',
        bpm: 84,
        chords: [
          [261.63, 329.63, 392.0, 493.88],
          [220.0, 261.63, 329.63, 392.0],
          [293.66, 349.23, 440.0, 523.25],
          [196.0, 246.94, 293.66, 392.0],
        ],
        art: { style: 'wave', bg: '#21131d', fg: '#fb7185', accent: '#fcd34d', label: 'SRC' },
      },
      {
        id: 'sp-14',
        title: '披星戴月的想你',
        artist: '告五人',
        album: '我肯定在幾百年前就說過愛你',
        duration: 342,
        format: 'SPOTIFY OGG',
        source: 'spotify',
        bpm: 92,
        chords: [
          [246.94, 293.66, 369.99, 440.0],
          [196.0, 246.94, 293.66, 392.0],
          [293.66, 369.99, 440.0, 554.37],
          [220.0, 277.18, 329.63, 440.0],
        ],
        art: { style: 'bars', bg: '#0f172a', fg: '#818cf8', accent: '#f8fafc', label: 'A5R' },
      },
    ],
  },
];

// Cache for generated album art canvases
const artCache = new Map();

export function getAlbumArtCanvas(art = {}, size = 256) {
  // Real cover image (device build): draw procedural art first, swap in the image once loaded.
  if (art.src) {
    const imgKey = `img|${art.src}|${size}`;
    if (artCache.has(imgKey)) return artCache.get(imgKey);
    const { src, ...rest } = art;
    const base = getAlbumArtCanvas(rest, size);
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const cctx = c.getContext('2d');
    cctx.drawImage(base, 0, 0);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(img.width, img.height);
      cctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
    };
    img.src = src;
    artCache.set(imgKey, c);
    return c;
  }
  const key = `${art.style || 'rings'}|${art.bg || '#111'}|${art.fg || '#fe4e00'}|${art.accent || '#fff'}|${art.label || 'R1'}|${size}`;
  if (artCache.has(key)) return artCache.get(key);

  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  const bg = art.bg || '#15171c';
  const fg = art.fg || '#fe4e00';
  const accent = art.accent || '#f8fafc';
  const label = art.label || 'R1';

  // Background
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  if (art.style === 'rings') {
    ctx.strokeStyle = fg;
    ctx.lineWidth = size * 0.035;
    for (let i = 1; i <= 4; i++) {
      ctx.globalAlpha = 1 - i * 0.16;
      ctx.beginPath();
      ctx.arc(size * 0.56, size * 0.52, size * (0.11 * i), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(size * 0.56, size * 0.52, size * 0.06, 0, Math.PI * 2);
    ctx.fill();
  } else if (art.style === 'grid') {
    ctx.strokeStyle = fg;
    ctx.globalAlpha = 0.18;
    ctx.lineWidth = Math.max(1, size * 0.008);
    const step = size / 6;
    for (let i = 1; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(i * step, 0);
      ctx.lineTo(i * step, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * step);
      ctx.lineTo(size, i * step);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = accent;
    ctx.fillRect(step, step, step * 2.5, step * 2.5);
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(step * 4.2, step * 4.2, step * 1.1, 0, Math.PI * 2);
    ctx.fill();
  } else if (art.style === 'sun') {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, fg);
    grad.addColorStop(1, accent);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(size * 0.5, size * 0.48, size * 0.28, 0, Math.PI * 2);
    ctx.fill();
    // Horizon slice lines
    ctx.fillStyle = bg;
    for (let i = 0; i < 5; i++) {
      const y = size * (0.54 + i * 0.055);
      ctx.fillRect(0, y, size, size * (0.012 + i * 0.004));
    }
  } else if (art.style === 'wave') {
    for (let row = 0; row < 6; row++) {
      ctx.strokeStyle = row % 2 === 0 ? fg : accent;
      ctx.globalAlpha = 0.35 + row * 0.1;
      ctx.lineWidth = size * 0.02;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 6) {
        const y =
          size * (0.28 + row * 0.09) +
          Math.sin((x / size) * Math.PI * 3 + row * 0.8) * (size * 0.045);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else {
    // bars
    const count = 7;
    const pad = size * 0.12;
    const w = (size - pad * 2) / count;
    for (let i = 0; i < count; i++) {
      const h = size * (0.24 + ((i * 37) % 52) / 100);
      ctx.fillStyle = i === 4 ? accent : fg;
      ctx.globalAlpha = i === 4 ? 1 : 0.72;
      ctx.fillRect(pad + i * w + w * 0.15, size - pad - h, w * 0.7, h);
    }
    ctx.globalAlpha = 1;
  }

  // Swiss catalog corner mark
  ctx.fillStyle = bg === '#ece8df' || bg === '#eceae4' ? 'rgba(0,0,0,0.65)' : 'rgba(255,255,255,0.72)';
  ctx.font = `600 ${Math.round(size * 0.085)}px "IBM Plex Mono", monospace`;
  ctx.textBaseline = 'top';
  ctx.fillText(label, size * 0.08, size * 0.08);

  artCache.set(key, c);
  return c;
}

export function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}
