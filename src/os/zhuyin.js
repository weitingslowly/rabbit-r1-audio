// Zhuyin (Bopomofo) input engine for the Spotify search screen.
// - Standard Dachen symbol set, slot-based syllable composition.
// - Tones are optional: a syllable without a tone matches every tone, so
//   "ㄓㄡ ㄐㄧㄝ ㄌㄨㄣ" already finds 周杰倫. Typing an initial after a final
//   automatically starts the next syllable.
// - Candidates: longest phrase match first, then shorter phrases, then chars.
// - Learns: picked words rank higher next time; characters picked one by one in
//   a single composition are remembered as a new phrase (localStorage).
// Dictionary: src/data/zhuyinDict.js (McBopomofo, MIT).

import { ZHUYIN_DICT } from '../data/zhuyinDict.js';

const BPMF = 'ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙㄧㄨㄩㄚㄛㄜㄝㄞㄟㄠㄡㄢㄣㄤㄥㄦˊˇˋ˙';
const CODE = '1qaz2wsxedcrfv5tgbyhnujm8ik,9ol.0p;/=6347';
const ENC = {};
for (let i = 0; i < BPMF.length; i++) ENC[BPMF[i]] = CODE[i];

const INITIALS = 'ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙ';
const MEDIALS = 'ㄧㄨㄩ';
export const ZHUYIN_TONES = ['ˊ', 'ˇ', 'ˋ', '˙'];
const TONE_CODES = /[6347]/g;

// Dachen keyboard rows (480px canvas keyboard)
export const ZHUYIN_ROWS = [
  ['ㄅ', 'ㄉ', 'ˇ', 'ˋ', 'ㄓ', 'ˊ', '˙', 'ㄚ', 'ㄞ', 'ㄢ', 'ㄦ'],
  ['ㄆ', 'ㄊ', 'ㄍ', 'ㄐ', 'ㄔ', 'ㄗ', 'ㄧ', 'ㄛ', 'ㄟ', 'ㄣ'],
  ['ㄇ', 'ㄋ', 'ㄎ', 'ㄑ', 'ㄕ', 'ㄘ', 'ㄨ', 'ㄜ', 'ㄠ', 'ㄤ'],
  ['ㄈ', 'ㄌ', 'ㄏ', 'ㄒ', 'ㄖ', 'ㄙ', 'ㄩ', 'ㄝ', 'ㄡ', 'ㄥ'],
];

const slotOf = (s) => (INITIALS.includes(s) ? 0 : MEDIALS.includes(s) ? 1 : 2);
const encSyl = (s) => [...s].map((c) => ENC[c] || '').join('');

let INDEX = null; // toneless key -> [{w, r, s}]
function buildIndex() {
  if (INDEX) return INDEX;
  INDEX = new Map();
  for (const line of ZHUYIN_DICT.split('\n')) {
    const tab = line.indexOf('\t');
    if (tab < 0) continue;
    const r = line.slice(0, tab);
    const key = r.replace(TONE_CODES, '');
    let arr = INDEX.get(key);
    if (!arr) INDEX.set(key, (arr = []));
    const tones = r.split('-').map((x) => (x.match(TONE_CODES) || [''])[0]);
    for (const tok of line.slice(tab + 1).split(' ')) {
      if (!tok) continue;
      arr.push({ w: tok.slice(0, -1), t: tones, s: tok.charCodeAt(tok.length - 1) - 97 });
    }
  }
  return INDEX;
}

const USER_KEY = 'r1_zhuyin_user_v1';
function loadUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY)) || {};
  } catch (e) {
    return {};
  }
}

export class ZhuyinEngine {
  constructor() {
    this.syls = []; // [{s:'ㄓㄡ', t: null | '' | 'ˊ'...}]  t=null → any tone
    this.cur = ['', '', '']; // initial, medial, final
    this.session = []; // words picked during this composition [{w, keys}]
    this.user = loadUser(); // key -> {word: count}
    this._cands = null;
  }

  static warmUp() {
    buildIndex();
  }

  get composing() {
    return this.syls.length > 0 || this.cur.join('') !== '';
  }

  /** Bopomofo string shown in the search box. */
  get display() {
    return this.syls.map((x) => x.s + (x.t || '')).join('') + this.cur.join('');
  }

  _finishCur(tone) {
    const s = this.cur.join('');
    if (!s) return false;
    this.syls.push({ s, t: tone === undefined ? null : tone });
    this.cur = ['', '', ''];
    return true;
  }

  press(sym) {
    if (ZHUYIN_TONES.includes(sym)) return this.tone(sym);
    const slot = slotOf(sym);
    const maxFilled = this.cur[2] ? 2 : this.cur[1] ? 1 : this.cur[0] ? 0 : -1;
    if (slot < maxFilled) this._finishCur(); // e.g. initial after a final → next syllable
    this.cur[slot] = sym;
    this._cands = null;
  }

  tone(t) {
    if (this.cur.join('')) this._finishCur(t);
    else if (this.syls.length) this.syls[this.syls.length - 1].t = t;
    this._cands = null;
  }

  /** Space: end the current syllable (any tone). Returns false if nothing was composing. */
  space() {
    if (this.cur.join('')) {
      this._finishCur();
      this._cands = null;
      return true;
    }
    return false;
  }

  backspace() {
    for (let i = 2; i >= 0; i--) {
      if (this.cur[i]) {
        this.cur[i] = '';
        this._cands = null;
        return true;
      }
    }
    const last = this.syls.pop();
    if (!last) return false;
    // reopen the last syllable for editing (drop its tone first)
    if (last.t) {
      last.t = null;
      this.syls.push(last);
    } else {
      const chars = [...last.s];
      chars.pop();
      this.cur = ['', '', ''];
      for (const c of chars) this.cur[slotOf(c)] = c;
    }
    this._cands = null;
    return true;
  }

  clear() {
    this.syls = [];
    this.cur = ['', '', ''];
    this.session = [];
    this._cands = null;
  }

  _tokens() {
    const toks = [...this.syls];
    const c = this.cur.join('');
    if (c) toks.push({ s: c, t: null });
    return toks;
  }

  /** Candidate list: [{w, n}] where n = syllables consumed. */
  candidates() {
    if (this._cands) return this._cands;
    const toks = this._tokens();
    const out = [];
    if (!toks.length) return (this._cands = out);
    const idx = buildIndex();
    const seen = new Set();
    const keys = toks.map((x) => encSyl(x.s));
    for (let n = toks.length; n >= 1; n--) {
      const key = keys.slice(0, n).join('-');
      const want = toks.slice(0, n).map((x) => (x.t == null ? null : x.t ? ENC[x.t] : ''));
      const ok = (tones) => want.every((w, i) => w == null || tones[i] === w);
      const user = this.user[key] || {};
      const list = [];
      for (const w of Object.keys(user)) list.push({ w, s: 100 + user[w] });
      for (const e of idx.get(key) || []) if (ok(e.t)) list.push({ w: e.w, s: e.s + (user[e.w] ? 100 + user[e.w] : 0) });
      list.sort((a, b) => b.s - a.s);
      for (const e of list) {
        if (seen.has(e.w) || [...e.w].length !== n) continue;
        seen.add(e.w);
        out.push({ w: e.w, n });
        if (out.length >= 120) break;
      }
      if (out.length >= 120) break;
    }
    return (this._cands = out);
  }

  /** Pick candidate i. Returns the committed word, or '' . */
  select(i) {
    const c = this.candidates()[i];
    if (!c) return '';
    const toks = this._tokens();
    const used = toks.slice(0, c.n);
    const keys = used.map((x) => encSyl(x.s));
    this._learn(keys.join('-'), c.w);
    this.session.push({ w: c.w, keys });
    // consume syllables
    if (c.n > this.syls.length) {
      this.syls = [];
      this.cur = ['', '', ''];
    } else {
      this.syls = this.syls.slice(c.n);
    }
    this._cands = null;
    if (!this.composing) this._endSession();
    return c.w;
  }

  _learn(key, w) {
    const m = (this.user[key] = this.user[key] || {});
    m[w] = Math.min(50, (m[w] || 0) + 1);
  }

  _endSession() {
    const s = this.session;
    this.session = [];
    if (s.length < 2) return;
    const word = s.map((x) => x.w).join('');
    const keys = s.flatMap((x) => x.keys);
    if (keys.length > 6) return;
    this._learn(keys.join('-'), word);
    this._save();
  }

  _save() {
    try {
      localStorage.setItem(USER_KEY, JSON.stringify(this.user));
    } catch (e) {
      /* ignore */
    }
  }

  /** Persist single-pick learning too (call after select). */
  commitLearning() {
    this._save();
  }
}
