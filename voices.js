// Who is speaking. A voiceprint is 256 numbers describing how a voice sounds; prints from one person point the same way.
// A line's `who` is a saved voice's id, "?1", "?2"... for someone not named yet, or "" when unknown.

// shortcut: fixed match levels chosen from published examples, tune them once real recordings show misses or mix-ups
export const SAME = 0.45, SHORT = 1.5; // similarity needed to match; seconds of speech needed to trust a print
const KEEP = 12; // prints remembered per person

/** id -> { id, name, me, prints: [text] } */
export const voices = new Map();

const unit = (v) => { const n = Math.hypot(...v) || 1; return Float32Array.from(v, (x) => x / n); };
export const encode = (vec) => {
  const u = unit(vec), max = Math.max(...u.map(Math.abs)) || 1;
  return btoa(String.fromCharCode(...new Uint8Array(Int8Array.from(u, (x) => Math.round((x / max) * 127)).buffer)));
};
export const decode = (text) => unit(new Int8Array(Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer));
const center = (prints) => { const sum = new Float32Array(decode(prints[0]).length); for (const p of prints) decode(p).forEach((x, i) => (sum[i] += x)); return unit(sum); };
export const similarity = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);

export const speakerName = (who) => voices.get(who)?.name || (who?.startsWith('?') ? `Speaker ${who.slice(1)}` : '');

const closest = (vec, groups) => {
  let best = { who: '', score: -1 };
  for (const [who, prints] of groups) { if (!prints.length) continue; const score = similarity(vec, center(prints)); if (score > best.score) best = { who, score }; }
  return best;
};
const known = () => [...voices.values()].map((v) => [v.id, v.prints]);
const strangers = (note) => {
  const groups = new Map();
  for (const s of note.segs) if (s.who?.startsWith('?') && s.vec) groups.set(s.who, [...(groups.get(s.who) || []), s.vec].slice(-KEEP));
  return groups;
};

/** Label one line: a saved voice if it matches, else a numbered stranger from this conversation. */
export const identify = (note, seg) => {
  if (seg.fixed || !seg.vec) return;
  const vec = decode(seg.vec), saved = closest(vec, known());
  if (saved.score >= SAME) { seg.who = saved.who; return; }
  const groups = strangers({ segs: note.segs.filter((s) => s !== seg) }), other = closest(vec, groups);
  if (other.score >= SAME) seg.who = other.who;
  // Very short sounds make poor prints, so they may join someone but never invent a new person.
  else seg.who = seg.d >= SHORT ? '?' + (Math.max(0, ...[...groups.keys()].map((k) => +k.slice(1))) + 1) : '';
};

/** After voices change, look again at every line nobody labelled by hand. Returns true if anything changed. */
export const reidentify = (note) => {
  let changed = false;
  for (const seg of note.segs) {
    if (seg.fixed || !seg.vec) continue;
    const before = seg.who, best = closest(decode(seg.vec), known());
    if (best.score >= SAME) seg.who = best.who; else if (!before?.startsWith('?')) identify(note, seg);
    changed ||= seg.who !== before;
  }
  return changed;
};

export const learn = (voice, segs) => {
  const best = segs.filter((s) => s.vec && s.d >= SHORT).sort((a, b) => b.d - a.d).map((s) => s.vec);
  voice.prints = [...new Set([...best, ...voice.prints])].slice(0, KEEP);
};

/** Talking time per speaker, longest first. The first entry is the main speaker. */
export const talkTime = (note) => {
  const time = new Map();
  for (const s of note.segs) if (s.who) time.set(s.who, (time.get(s.who) || 0) + (s.d || 0));
  const total = [...time.values()].reduce((a, b) => a + b, 0);
  return total ? [...time].map(([who, t]) => ({ who, share: t / total })).sort((a, b) => b.share - a.share) : [];
};
