/* core.js: small utilities, icons and the default vocabulary. No app state lives here. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const slug = s =>
  String(s)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || uid();
const clip = (s, n = 90) => {
  s = String(s || '')
    .replace(/\[\[([^\]|]+)(\|[^\]]+)?\]\]/g, '$1')
    .replace(/[*#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
};
const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const debounce = (f, ms) => {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => f(...a), ms);
  };
};
const DAY = 864e5;
const dayKey = (t = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const dayStart = (t = Date.now()) => new Date(t).setHours(0, 0, 0, 0);
const fmtDate = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const ago = t => {
  const d = Math.round((dayStart() - dayStart(t)) / DAY);
  return d <= 0
    ? 'today'
    : d === 1
      ? 'yesterday'
      : d < 30
        ? `${d} days ago`
        : d < 365
          ? count(Math.round(d / 30), 'month') + ' ago'
          : count(Math.round(d / 365), 'year') + ' ago';
};
const hash = s => {
  let h = 2166136261;
  for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
const safeColor = c => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : '#a9b8a9');
const getPath = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
const setPath = (o, p, v) => {
  const k = p.split('.'),
    last = k.pop();
  k.reduce((a, x) => (a[x] ??= {}), o)[last] = v;
};
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const local = {
  // per-device conveniences only
  get(k, d) {
    try {
      return JSON.parse(localStorage.getItem('orrery.' + k)) ?? d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('orrery.' + k, JSON.stringify(v));
    } catch {}
  }
};

/* ---- icons ---- */
const ICONS = {
  desk: 'M3 10l9-6 9 6M5 9v11h14V9M10 20v-6h4v6',
  map: 'M12 3v3M12 18v3M3 12h3M18 12h3M12 8a4 4 0 100 8 4 4 0 000-8zM5.6 5.6l1.5 1.5M16.9 16.9l1.5 1.5M18.4 5.6l-1.5 1.5M7.1 16.9l-1.5 1.5',
  book: 'M12 6c-2-1.500-5-2-8-2v14c3 0 6 .5 8 2 2-1.500 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v14',
  mastery: 'M7 3v18M17 3v18M7 7h10M7 12h10M7 17h10',
  recall: 'M4 12a8 8 0 0114-5.300M20 12a8 8 0 01-14 5.300M18 3v4h-4M6 21v-4h4',
  argue: 'M12 4v16M6 20h12M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z',
  journal: 'M20 4c-7 0-12 4-13 12l-3 4M7 16c5 0 10-3 13-12M9 13h5',
  shelf: 'M4 4h4v16H4zM8 6h4v14H8zM13 5l4-1 4 15-4 1zM3 20h18',
  inbox: 'M4 13l3-9h10l3 9v7H4zM4 13h5l1 3h4l1-3h5',
  archive: 'M4 4h16v5H4zM5 9v11h14V9M10 13h4',
  plus: 'M12 5v14M5 12h14',
  search: 'M10.500 4a6.500 6.500 0 100 13 6.500 6.500 0 000-13zM15.500 15.500L21 21',
  back: 'M19 12H5M11 6l-6 6 6 6',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  x: 'M6 6l12 12M18 6L6 18',
  link: 'M10 14a4 4 0 006 0l3-3a4 4 0 00-6-6l-1 1M14 10a4 4 0 00-6 0l-3 3a4 4 0 006 6l1-1',
  play: 'M7 4l13 8-13 8z',
  pause: 'M8 5v14M16 5v14',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  filter: 'M4 6h16M7 12h10M10 18h4',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  check: 'M5 13l4 4L19 7',
  dice: 'M5 5h14v14H5zM9 9h.01M15 15h.01M12 12h.01M15 9h.01M9 15h.01'
};
const icon = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n] || ''}"/></svg>`;

/* ---- category marks: one path generator serves both the canvas map and the HTML ---- */
const poly = (n, r, inner = 1, turn = -Math.PI / 2) => {
  const m = inner === 1 ? n : n * 2;
  return (
    'M' +
    Array.from({ length: m }, (_, i) => {
      const a = turn + (i * 2 * Math.PI) / m,
        q = inner !== 1 && i % 2 ? r * inner : r;
      return `${(q * Math.cos(a)).toFixed(2)} ${(q * Math.sin(a)).toFixed(2)}`;
    }).join('L') +
    'Z'
  );
};
const circle = r => `M${r} 0A${r} ${r} 0 1 1 ${-r} 0A${r} ${r} 0 1 1 ${r} 0Z`;
const GLYPHS = {
  star: r => poly(8, r * 1.2, 0.5),
  disc: r => circle(r * 0.85),
  ring: r => circle(r) + circle(r * 0.45),
  diamond: r => poly(4, r * 1.15),
  triangle: r => poly(3, r * 1.15),
  cross: r => poly(4, r * 1.3, 0.32),
  hexagon: r => poly(6, r),
  square: r => poly(4, r * 1.15, 1, Math.PI / 4),
  spark: r => poly(5, r * 1.2, 0.45),
  drop: r =>
    `M0 ${-r * 1.3}C${r * 0.4} ${-r * 0.5} ${r * 0.9} 0 ${r * 0.9} ${r * 0.4}A${r * 0.9} ${r * 0.9} 0 1 1 ${-r * 0.9} ${r * 0.4}C${-r * 0.9} 0 ${-r * 0.4} ${-r * 0.5} 0 ${-r * 1.3}Z`
};
const glyphPath = (shape, r) => (GLYPHS[shape] || GLYPHS.disc)(r);
const glyph = (kind, size = 16) =>
  `<svg class="gl" width="${size}" height="${size}" viewBox="-13 -13 26 26" aria-hidden="true"><path d="${glyphPath(kind?.glyph, 9)}" fill="${safeColor(kind?.color)}" fill-rule="evenodd"/></svg>`;

/* ---- mastery ---- */
const LEVELS = [
  { n: 1, name: 'Discovered', test: 'You have met this idea.' },
  { n: 2, name: 'Familiar', test: 'You recognise it and know roughly where it belongs.' },
  { n: 3, name: 'Understood', test: 'You can follow its reasoning and say why someone holds it.' },
  {
    n: 4,
    name: 'Can explain',
    test: 'You can explain it in your own words, without looking.',
    task: 'Close the entry in your mind and explain it to someone who has never met it.'
  },
  {
    n: 5,
    name: 'Can apply',
    test: 'You can use it on a case it was not written for.',
    task: 'Take a situation this idea was never written about, and use the idea to make sense of it.'
  },
  {
    n: 6,
    name: 'Can critically evaluate',
    test: 'You can state its best objection and say where you stand.',
    task: 'Give the strongest objection you know, the best reply to it, and your own verdict.'
  }
];
const levelName = n => LEVELS[(n || 1) - 1].name;
/* six-part ring, lit clockwise */
const masteryRing = (n, size = 34) =>
  `<svg class="mring" width="${size}" height="${size}" viewBox="-20 -20 40 40" role="img" aria-label="Mastery: ${levelName(n)}">${LEVELS.map(
    (l, i) => {
      const a = -Math.PI / 2 + (i * Math.PI) / 3 + 0.1,
        b = a + Math.PI / 3 - 0.2,
        r = 16;
      return `<path d="M${r * Math.cos(a)} ${r * Math.sin(a)}A${r} ${r} 0 0 1 ${r * Math.cos(b)} ${r * Math.sin(b)}" class="${i < n ? 'on' : ''}"/>`;
    }
  ).join('')}</svg>`;

/* ---- whose voice is this? every section of an entry carries one ---- */
const STANCES = {
  established: { name: 'Established', about: 'Widely accepted or well documented' },
  author: { name: 'Author’s position', about: 'What a thinker actually argued' },
  mine: { name: 'My interpretation', about: 'How I read it' },
  speculation: { name: 'My speculation', about: 'A guess I have not earned yet' },
  open: { name: 'Open question', about: 'Not settled, one question per line' }
};

const CARD_TYPES = {
  recall: { name: 'Recall', prompt: t => `What is ${t}?`, nudge: 'Say it before you look.' },
  explain: {
    name: 'Explain',
    prompt: t => `Explain ${t} in your own words, as if to someone who has never met the idea.`,
    nudge: 'Write it plainly. Gaps show up in the writing.'
  },
  compare: {
    name: 'Compare',
    prompt: t => `How does ${t} differ from … , and where do they agree?`,
    nudge: 'Name one real agreement and one real difference.'
  },
  apply: {
    name: 'Apply',
    prompt: t => `Use ${t} to make sense of a situation it was never written about.`,
    nudge: 'Pick a case from your own week.'
  },
  critique: {
    name: 'Critique',
    prompt: t => `What is the strongest objection to ${t}, and does it succeed?`,
    nudge: 'Argue for the objection as its best defender would.'
  }
};

const ROLES = {
  conclusion: { name: 'Conclusion', rel: 'supports' },
  claim: { name: 'Claim', rel: 'supports' },
  premise: { name: 'Premise', rel: 'supports' },
  evidence: { name: 'Evidence', rel: 'supports' },
  assumption: { name: 'Assumption', rel: 'underlies' },
  objection: { name: 'Objection', rel: 'opposes' },
  counter: { name: 'Counterargument', rel: 'opposes' },
  alternative: { name: 'Alternative explanation', rel: 'rivals' }
};
const EDGE_RELS = { supports: 'supports', underlies: 'underlies', opposes: 'opposes', rivals: 'rivals' };
const READ_STATUS = { want: 'To read', reading: 'Reading', finished: 'Finished', paused: 'Set aside', reference: 'Reference' };
const SOURCE_KINDS = ['Book', 'Article', 'Essay', 'Lecture', 'Film', 'Podcast', 'Paper', 'Website', 'Other'];
const JOURNAL_KINDS = {
  thought: 'Thought',
  observation: 'Observation',
  reflection: 'Reflection',
  question: 'Question',
  theory: 'Developing theory'
};
const PASSAGE_KINDS = { quote: 'Quotation', note: 'Annotation', takeaway: 'Takeaway' };

/* ---- the editable vocabulary. Stored as one record once you change it. ---- */
const SCHEMA = 1; // raise only together with a MIGRATIONS step in store.js
const APP_VERSION = '2026-12-31.cb6d26';      // written by stamp.py
const DEFAULT_CONFIG = {
  id: 'config',
  t: 'meta',
  v: SCHEMA,
  updated: 0,
  kinds: [
    { id: 'thinker', name: 'Thinker', color: '#f0d48a', glyph: 'star' },
    { id: 'concept', name: 'Concept', color: '#8fcdb8', glyph: 'disc' },
    { id: 'theory', name: 'Theory', color: '#8bb8e0', glyph: 'ring' },
    { id: 'book', name: 'Book', color: '#e89b7c', glyph: 'square' },
    { id: 'event', name: 'Event', color: '#dba6c6', glyph: 'cross' },
    { id: 'argument', name: 'Argument', color: '#ee6a50', glyph: 'triangle' },
    { id: 'idea', name: 'Original idea', color: '#c9dc84', glyph: 'spark' },
    { id: 'question', name: 'Question', color: '#cfc4ee', glyph: 'drop' }
  ],
  subjects: [
    { id: 'psychology', name: 'Psychology', color: '#5fa890' },
    { id: 'philosophy', name: 'Philosophy', color: '#7f9fd0' },
    { id: 'politics', name: 'Politics', color: '#c96a5a' },
    { id: 'history', name: 'History', color: '#c2a35c' },
    { id: 'literature', name: 'Literature', color: '#b583b0' },
    { id: 'science', name: 'Science', color: '#6fb3c4' }
  ],
  relations: [
    { id: 'related', name: 'relates to', inverse: 'relates to' },
    { id: 'requires', name: 'builds on', inverse: 'is groundwork for', prereq: true },
    { id: 'influenced', name: 'influenced', inverse: 'was influenced by' },
    { id: 'wrote', name: 'wrote', inverse: 'was written by' },
    { id: 'developed', name: 'developed', inverse: 'was developed by' },
    { id: 'criticises', name: 'criticises', inverse: 'is criticised by' },
    { id: 'broke', name: 'broke with', inverse: 'broke with' },
    { id: 'supports', name: 'supports', inverse: 'is supported by' },
    { id: 'contrasts', name: 'contrasts with', inverse: 'contrasts with' },
    { id: 'example', name: 'is an example of', inverse: 'is exemplified by' },
    { id: 'discusses', name: 'discusses', inverse: 'is discussed in' },
    { id: 'drawn', name: 'was drawn from', inverse: 'gave rise to' }
  ],
  sections: [
    { label: 'Definition', stance: 'established' },
    { label: 'Explanation', stance: 'established' },
    { label: 'Historical context', stance: 'established' },
    { label: 'The author’s position', stance: 'author' },
    { label: 'Quotation', stance: 'author', quote: true },
    { label: 'Criticisms', stance: 'author' },
    { label: 'My interpretation', stance: 'mine' },
    { label: 'My speculation', stance: 'speculation' },
    { label: 'Unanswered questions', stance: 'open' }
  ],
  srs: { pace: 1, newPerDay: 10 }
};
