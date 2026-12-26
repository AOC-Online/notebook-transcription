// Pure helpers: time zones, search, export text, colours. Covered by test.mjs.
import { voices, speakerName, talkTime } from './voices.js';

const fmtCache = new Map();
const fmt = (tz, opts) => {
  const key = tz + JSON.stringify(opts);
  if (!fmtCache.has(key)) fmtCache.set(key, new Intl.DateTimeFormat(opts.locale, { timeZone: tz, ...opts, locale: undefined }));
  return fmtCache.get(key);
};
const plain = (s) => s.replace(/[\u202f\u00a0]/g, ' ');

export const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
export const dateText = (ms, tz) => plain(fmt(tz, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).format(ms));
export const timeText = (ms, tz) => plain(fmt(tz, { hour: 'numeric', minute: '2-digit' }).format(ms));
/** To the second: when a line was spoken. */
export const clockText = (ms, tz) => plain(fmt(tz, { hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(ms));
export const dayParts = (ms, tz) => [fmt(tz, { weekday: 'short' }).format(ms), fmt(tz, { day: 'numeric' }).format(ms)];
export const monthText = (ms, tz) => fmt(tz, { month: 'long', year: 'numeric' }).format(ms);
export const zoneText = (ms, tz) => fmt(tz, { timeZoneName: 'short' }).formatToParts(ms).find((p) => p.type === 'timeZoneName').value;

const wallParts = (ms, tz) => {
  const p = {};
  for (const { type, value } of fmt(tz, { locale: 'en-US', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(ms)) p[type] = value;
  return p;
};
/** UTC ms -> "YYYY-MM-DDTHH:MM" on the clock in tz (the datetime-local format). */
export const toLocalInput = (ms, tz) => {
  const p = wallParts(ms, tz);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};
/** Inverse of toLocalInput. Two passes settle the offset across daylight-saving changes. */
export const fromLocalInput = (text, tz) => {
  const wanted = Date.parse(text + 'Z');
  if (Number.isNaN(wanted)) return null;
  let ms = wanted;
  for (let i = 0; i < 2; i++) ms += wanted - Date.parse(toLocalInput(ms, tz) + 'Z');
  return ms;
};

/** The calendar day something falls on, in its own time zone: "YYYY-MM-DD". */
export const dayKey = (ms, tz) => toLocalInput(ms, tz).slice(0, 10);
export const weekday = (key) => new Date(key + 'T00:00Z').getUTCDay();
export const longDay = (key) => plain(fmt('UTC', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(Date.parse(key + 'T00:00Z')));
export const moveMonth = (month, by) => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7); };
/** Day keys for one month, padded with '' so the first of the month lands under its weekday. */
export const monthDays = (month, firstDay = 0) => {
  const [y, m] = month.split('-').map(Number), total = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [...Array((weekday(month + '-01') - firstDay + 7) % 7).fill(''), ...Array.from({ length: total }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)];
};
/** A meeting as a file any phone calendar can open, with a reminder 15 minutes before. */
export const calendarFile = (m, now = Date.now()) => {
  const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, ''), safe = (s) => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
  // Long lines must fold at 75 bytes; 18 characters is safe in any script.
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Notebook//EN', 'BEGIN:VEVENT', `UID:${m.id}`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(m.at)}`, `DTEND:${stamp(m.at + m.length * 60_000)}`,
    `SUMMARY:${safe(m.title)}`, m.people || m.notes ? `DESCRIPTION:${safe([m.people && 'With ' + m.people, m.notes].filter(Boolean).join('\n'))}` : '',
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${safe(m.title)}`, 'TRIGGER:-PT15M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR']
    .filter(Boolean).flatMap((l) => l.length > 60 ? l.match(/.{1,18}/gu).map((part, i) => (i ? ' ' : '') + part) : [l]).join('\r\n') + '\r\n';
};

export const duration = (s) => {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};

// "12:30 p.m.", "12:30pm" and "12:30 PM" must all find each other: regions write them differently.
const norm = (s) => plain(String(s)).normalize('NFKC').toLowerCase().replace(/\b([ap])\.\s?m\b\.?/g, '$1m').replace(/(\d)\s?([ap]m)\b/g, '$1 $2');
/** Everyone typed in by hand plus everyone whose voice was recognised, except the phone's owner. */
export const peopleOf = (n) => [...new Set([...n.people.split(',').map((s) => s.trim()), ...n.segs.map((s) => (voices.get(s.who)?.me ? '' : voices.get(s.who)?.name))].filter(Boolean))];

/** id -> { id, name, kind }. A conversation lists folder ids, so renaming a folder touches nothing else. */
export const folders = new Map();
export const foldersOf = (n) => (n.folders || []).map((id) => folders.get(id)?.name).filter(Boolean);

// Restored backups and saved records are checked before use: one odd value must not stop the notebook from opening.
const str = (v) => (typeof v === 'string' ? v : ''), num = (v) => (Number.isFinite(v) ? v : 0), hex = (v) => (/^#[0-9a-f]{6}$/i.test(v) ? v : ''), items = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const print = (v) => (typeof v === 'string' && v.length % 4 === 0 && /^[A-Za-z0-9+/]+=*$/.test(v) ? v : ''), moment = (v) => Number.isFinite(v) && Math.abs(v) < 8e15;
const zoneOr = (tz) => { try { new Intl.DateTimeFormat('en', { timeZone: tz || 'UTC' }); return tz || 'UTC'; } catch { return 'UTC'; } };
/** A conversation safe to show, or null if this is not one. */
export const cleanNote = (id, n) => (!n || !moment(n.startedAt) || !Array.isArray(n.segs) ? null : {
  ...n, id, tz: zoneOr(n.tz), title: str(n.title), people: str(n.people), notes: str(n.notes), summary: str(n.summary), audio: str(n.audio), color: hex(n.color), fav: !!n.fav, length: num(n.length), updated: num(n.updated),
  folders: (Array.isArray(n.folders) ? n.folders : []).filter((x) => typeof x === 'string'),
  segs: items(n.segs).filter((s) => typeof s.text === 'string').map((s) => ({ ...s, t: num(s.t), d: num(s.d), color: hex(s.color), who: str(s.who), vec: print(s.vec) })),
});
export const cleanVoices = (list) => items(list).filter((v) => str(v.id) && str(v.name)).map((v) => ({ id: v.id, name: v.name, me: !!v.me, prints: (Array.isArray(v.prints) ? v.prints : []).filter(print) }));
export const cleanFolders = (list) => items(list).filter((f) => str(f.id) && str(f.name) && str(f.kind)).map(({ id, name, kind }) => ({ id, name, kind }));
export const cleanMeetings = (list) => items(list).filter((m) => str(m.id) && moment(m.at)).map((m) => ({ id: m.id.replace(/\s/g, ''), title: str(m.title) || 'Meeting', people: str(m.people), at: m.at, tz: zoneOr(m.tz), length: num(m.length) || 60, color: hex(m.color), notes: str(m.notes) }));

const haystack = (n) => {
  const at = n.startedAt, tz = n.tz;
  const long = plain(fmt(tz, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(at));
  const numeric = fmt(tz, { year: 'numeric', month: 'numeric', day: 'numeric' }).format(at);
  const iso = toLocalInput(at, tz);
  return norm([n.title, n.people, ...new Set(n.segs.map((s) => speakerName(s.who))), ...foldersOf(n), n.notes, n.segs.map((s) => s.text).join(' '),
    dateText(at, tz), long, long.replace(/^\w+, /, ''), numeric, iso.slice(0, 10), iso.slice(11), tz, zoneText(at, tz),
    ...new Set([timeText(at, tz), ...n.segs.flatMap((s) => [timeText(at + s.t * 1000, tz), clockText(at + s.t * 1000, tz)])])].join('\n'));
};

/** Exact phrase matches win; only if there are none do we accept "all the words, anywhere". */
export const search = (notes, query, f = {}) => {
  const pool = notes.filter((n) => {
    const day = toLocalInput(n.startedAt, n.tz).slice(0, 10);
    return (!f.fav || n.fav || n.segs.some((s) => s.color)) && (!f.from || day >= f.from) && (!f.to || day <= f.to)
      && (!f.person || peopleOf(n).includes(f.person)) && (!f.folder || n.folders?.includes(f.folder))
      && (!f.color || n.color === f.color || n.segs.some((s) => s.color === f.color));
  }).sort((a, b) => b.startedAt - a.startedAt);
  const q = norm(query).trim();
  if (!q) return pool;
  const hay = new Map(pool.map((n) => [n, haystack(n)]));
  const exact = pool.filter((n) => hay.get(n).includes(q));
  const words = q.split(/\s+/);
  return exact.length ? exact : pool.filter((n) => words.every((w) => hay.get(n).includes(w)));
};

/** First line containing the query, or -1. */
export const matchLine = (n, query) => {
  const q = norm(query).trim();
  return q ? n.segs.findIndex((s) => norm(s.text).includes(q) || [timeText, clockText].some((f) => norm(f(n.startedAt + s.t * 1000, n.tz)) === q)) : -1;
};

const COMMON = new Set('about after again also because been before being came come could does doing done down each even every from going gone good have here into just know like made make many mean more most much need only other over really right said same should some such sure take than that their them then there these they thing think this those through time very want well were what when where which while will with would yeah your'.split(' '));
const contentWords = (text) => (norm(text).match(/[\p{L}\p{N}]+/gu) || []).filter((w) => (w.length > 3 || /\d/.test(w)) && !COMMON.has(w));
/**
 * One paragraph: who talked and for how long, then the remark that says the most from each stretch of the conversation.
 * It quotes rather than rewords, so it never claims something nobody said. An edited summary is kept as written.
 * shortcut: picks remarks by word counts, swap in a language model once one small enough for phones writes well
 */
export const summarize = (n) => {
  if (n.summary) return n.summary;
  const split = new Intl.Segmenter('en', { granularity: 'sentence' });
  const all = n.segs.filter((s) => !s.text.startsWith('[')).flatMap((s) => (s.text.split(/\s+/).length <= 40 ? [s.text] : [...split.segment(s.text)].map((x) => x.segment)).map((text) => ({ text: text.trim(), who: speakerName(s.who), marked: !!s.color })))
    .filter((s) => s.text).map((s) => ({ ...s, words: contentWords(s.text), size: s.text.split(/\s+/).length }));
  if (all.length < 3 || all.reduce((sum, s) => sum + s.size, 0) < 25) return ''; // shorter than its own summary
  const seen = new Map();
  for (const s of all) for (const w of new Set(s.words)) seen.set(w, (seen.get(w) || 0) + 1);
  const score = (s) => s.words.reduce((sum, w) => sum + 1 + Math.log(seen.get(w)), 0) / Math.sqrt(Math.max(12, s.size))
    + (/\d|\b(hundred|thousand|million|percent|monday|tuesday|wednesday|thursday|friday|january|february|march|april|june|july|august|september|october|november|december)\b/i.test(s.text) ? 0.7 : 0)
    + (/\b(agree|agreed|decide|decided|deadline|deliver|must|need|send|sign|will)\b/i.test(s.text) ? 0.5 : 0) + (s.marked ? 1.5 : 0)
    - (s.text.endsWith('?') ? 1 : 0) - (/^(and|but|fine|good|it|no|only|so|that|then|they|this|yes)\b/i.test(s.text) ? 0.6 : 0);
  const count = Math.min(5, Math.max(2, Math.round(all.length / 3)));
  const picks = Array.from({ length: count }, (_, i) => all.slice(Math.floor((i * all.length) / count), Math.floor(((i + 1) * all.length) / count)).reduce((a, b) => (score(b) > score(a) ? b : a)));
  const talkers = [...new Set(talkTime(n).map((t) => speakerName(t.who)).filter(Boolean))], names = talkers.length ? talkers : peopleOf(n);
  const list = new Intl.ListFormat('en-GB').format(names), min = Math.round(n.length / 60);
  const size = min < 1 ? 'short' : min < 60 ? `${min}-minute` : `${Math.round(min / 30) / 2}-hour`;
  const lead = `${/^(8|11|18)/.test(size) ? 'An' : 'A'} ${size} ${talkers.length === 1 ? 'recording of ' + list : 'conversation' + (names.length ? (talkers.length ? ' between ' : ' with ') + list : '')}.`;
  return [lead, ...picks.map((s, i) => {
    const long = s.size > 40, text = long ? s.text.split(/\s+/).slice(0, 35).join(' ') + '…' : /[.!?…]$/.test(s.text) ? s.text : s.text + '.';
    return (s.who ? (picks[i - 1]?.who === s.who ? 'They also said, ' : `${s.who} said, `) : '') + `“${text}”`;
  })].join(' ');
};

export const noteText = (n) => [
  n.title || 'Untitled conversation',
  `${dateText(n.startedAt, n.tz)}, ${timeText(n.startedAt, n.tz)} ${zoneText(n.startedAt, n.tz)} (${n.tz})`,
  peopleOf(n).length && `With: ${peopleOf(n).join(', ')}`,
  foldersOf(n).length && `Folders: ${foldersOf(n).join('; ')}`,
  n.notes && `\nNotes\n${n.notes}`,
  summarize(n) && `\nSummary\n${summarize(n)}`,
  '\nTranscript',
  ...n.segs.map((s) => `[${clockText(n.startedAt + s.t * 1000, n.tz)}] ${s.who ? speakerName(s.who) + ': ' : ''}${s.text}`),
].filter(Boolean).join('\n') + '\n';

export const fileName = (n, ext) =>
  `${toLocalInput(n.startedAt, n.tz).slice(0, 10)} ${n.title || 'conversation'}`.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 80) + '.' + ext;

// Colours. The user may pick anything, so readable text is computed, never assumed.
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, t) => { const B = rgb(b); return toHex(rgb(a).map((v, i) => v + (B[i] - v) * t)); };
const lum = (hex) => {
  const [r, g, b] = rgb(hex).map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** Black or white, whichever reads better. One of them always reaches 4.5:1. */
export const inkOn = (bg) => (contrast('#ffffff', bg) > contrast('#000000', bg) ? '#ffffff' : '#000000');
/** Keep `color`'s hue but push it toward the ink until it reads at `min`:1 on `bg`. */
export const readable = (color, bg, min = 4.6) => {
  for (let t = 0; t < 1; t += 0.05) { const c = mix(color, inkOn(bg), t); if (contrast(c, bg) >= min) return c; }
  return inkOn(bg);
};
export const palette = (look, dark) => {
  const paper = (dark ? look.paperDark : look.paperLight) || (dark ? mix('#111214', look.cover, 0.12) : mix('#ffffff', look.cover, 0.035));
  const ink = readable(mix(inkOn(paper), look.cover, 0.18), paper, 10);
  const lightInk = inkOn(paper) === '#ffffff', lifted = mix(paper, '#ffffff', 0.06);
  const raised = !lightInk ? mix(paper, '#ffffff', 0.55) : contrast('#ffffff', lifted) > 9 ? lifted : mix(paper, '#000000', 0.15);
  const worst = contrast(ink, paper) < contrast(ink, raised) ? paper : raised; // smaller text must read on both
  return {
    paper, raised, ink, main: readable(look.cover, paper, 7), love: readable(COLORS.Red, paper, 3.1), accent: look.accent,
    soft: readable(mix(ink, paper, 0.45), worst, 5), line: mix(paper, ink, 0.16), edge: readable(mix(paper, ink, 0.3), paper, 3.1),
    'on-accent': inkOn(look.accent), 'accent-ink': readable(look.accent, worst, 5),
  };
};
export const COLORS = {
  'Cool white': '#f2f3ee', 'Pale gray': '#e9eae7', 'Soft white': '#eeebe1', 'Warm white': '#f4f3e9', Cream: '#f8f3e3',
  Navy: '#3f4954', Blue: '#425a6c', 'Deep blue': '#2a4554', 'Light blue': '#9eb2b7', Gray: '#a7b0ad',
  'Dark green': '#26342a', Green: '#284338', Sage: '#b1b49d', Espresso: '#3b2a2a',
  Buff: '#e2b97f', Gold: '#e7be6e', Tan: '#c5a594', Caramel: '#ce9374', Copper: '#c36248', Pink: '#f3b8bc', Lavender: '#d6cce9',
  Wine: '#76313a', Burgundy: '#690e1f', Red: '#cb173b',
  Black: '#2f2f30', 'Soft black': '#2f3233', Charcoal: '#343b3d',
};
/** Sunday to Saturday: seven hues an equal step apart, all the same lightness and strength. */
export const DAYS = ['#d5848a', '#c99258', '#99a75d', '#56b394', '#4badca', '#899add', '#bd89c2'];
/** Cover, accent, light page and dark page, by name. */
export const scheme = (cover, accent, light, dark) => ({ cover: COLORS[cover], accent: COLORS[accent], paperLight: COLORS[light], paperDark: COLORS[dark] });
/** Highlighter tint for a line or conversation, plus text that stays readable on it. */
export const distance = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
// A paint close to the page color needs a stronger mix to show
export const tint = (color, pal) => { const bg = mix(pal.paper, color, Math.min(0.8, Math.max(0.34, 46 / Math.max(distance(pal.paper, color), 1)))); return { bg, ink: readable(pal.ink, bg, 7), soft: readable(pal.soft, bg, 4.6) }; };
