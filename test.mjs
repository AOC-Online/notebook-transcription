// Run with: node test.mjs
import assert from 'node:assert/strict';
import * as f from './format.js';
import { Chunker, FRAME, spoken } from './audio.js';
import { wrap, unwrap, seal, unseal, weakness } from './vault.js';

// Time zones: same moment, different clocks, and round trips across daylight saving
const noon = Date.UTC(2026, 6, 4, 16, 30);
assert.equal(f.toLocalInput(noon, 'America/New_York'), '2026-07-04T12:30');
assert.equal(f.toLocalInput(noon, 'Asia/Kolkata'), '2026-07-04T22:00');
for (const tz of ['America/New_York', 'Asia/Kolkata', 'Pacific/Auckland', 'UTC'])
  for (const t of ['2026-01-15T00:05', '2026-07-15T23:55', '2026-03-08T03:30', '2026-11-01T00:30', '2026-11-01T06:30'])
    assert.equal(f.toLocalInput(f.fromLocalInput(t, tz), tz), t, `${tz} ${t}`);
assert.equal(f.fromLocalInput('', 'UTC'), null);

// Search: words, phrases, people, dates, times, filters
const note = (o) => ({ title: '', people: '', notes: '', color: '', segs: [], tz: 'America/New_York', startedAt: noon, ...o });
const a = note({ title: 'Wedding plan', people: 'Maya, Sam', folders: ['x1', 'gone'], segs: [{ t: 0, text: 'The deposit is due Friday' }, { t: 600, text: 'Golden hour portraits', color: '#e8b321' }] });
const b = note({ title: 'Lens repair', startedAt: noon + 86400e3 * 40 + 3 * 3600e3, segs: [{ t: 0, text: 'Friday we ship the deposit' }] });
const hits = (q, x) => f.search([a, b], q, x).map((n) => n.title);
assert.deepEqual(hits(''), ['Lens repair', 'Wedding plan']);
assert.deepEqual(hits('DEPOSIT is'), ['Wedding plan']);
assert.deepEqual(hits('deposit ship friday'), ['Lens repair']);
for (const q of ['maya', 'July 4', '2026-07-04', '12:30 PM', '12:40pm', '12:40 p.m.']) assert.deepEqual(hits(q), ['Wedding plan'], q);
assert.deepEqual(hits('zebra'), []);
assert.deepEqual(hits('', { person: 'Sam' }), ['Wedding plan']);
assert.deepEqual(hits('', { color: '#e8b321' }), ['Wedding plan']);
assert.deepEqual(hits('', { from: '2026-07-04', to: '2026-07-04' }), ['Wedding plan']);
assert.equal(f.matchLine(a, 'golden'), 1);
assert.match(f.noteText(a), /With: Maya, Sam[\s\S]*\[12:40:\d\d .+\] Golden hour/);
assert.equal(f.fileName(note({ title: 'a/b: "c"' }), 'txt'), '2026-07-04 ab c.txt');

// Speakers: strangers are numbered, naming one relabels their lines everywhere, hand labels stay put
const { voices, encode, decode, identify, reidentify, learn, talkTime, similarity } = await import('./voices.js');
let s0 = 3; const rn = () => ((s0 = (s0 * 16807) % 2147483647) / 2147483647 - 0.5);
const person = () => Array.from({ length: 256 }, rn), sounds = (p) => encode(p.map((x) => x + rn() * 0.8));
const ann = person(), bob = person(), cat = person();
assert(similarity(decode(encode(ann)), decode(encode(ann))) > 0.999);
const talk = (o) => { const n = note({ segs: [] }); for (const [p, d] of o) { const seg = { t: 0, text: 'x', color: '', vec: sounds(p), d }; n.segs.push(seg); identify(n, seg); } return n; };
const one = talk([[ann, 6], [bob, 3], [ann, 5], [bob, 2], [cat, 0.9]]);
assert.deepEqual(one.segs.map((s) => s.who), ['?1', '?2', '?1', '?2', '']);
assert.equal(talkTime(one)[0].who, '?1');
const two2 = talk([[bob, 4], [ann, 4]]);
const v = { id: 'ann', name: 'Ann', me: false, prints: [] };
learn(v, one.segs.filter((s) => s.who === '?1')); voices.set('ann', v);
assert.equal(v.prints.length, 2);
assert(reidentify(one) && reidentify(two2));
assert.deepEqual(one.segs.map((s) => s.who), ['ann', '?2', 'ann', '?2', '']);
assert.deepEqual(two2.segs.map((s) => s.who), ['?1', 'ann']);
assert.equal(talk([[ann, 3]]).segs[0].who, 'ann');
two2.segs[0].who = 'ann'; two2.segs[0].fixed = true; assert(!reidentify(two2)); assert.equal(two2.segs[0].who, 'ann');
assert.deepEqual(f.peopleOf(one), ['Ann']); assert.equal(f.search([one, b], 'ann').length, 1); assert.match(f.noteText(one), /Ann: x/);
voices.clear();

// Calendar
assert.deepEqual(f.monthDays('2026-12').slice(0, 4), ['', '', '2026-12-01', '2026-12-02']); assert.equal(f.monthDays('2026-12', 1).indexOf('2026-12-01'), 1);
assert.equal(f.monthDays('2028-02').at(-1), '2028-02-29'); assert.equal(f.moveMonth('2026-12', 1), '2027-01'); assert.equal(f.moveMonth('2026-01', -1), '2025-12');
assert.equal(f.dayKey(Date.parse('2026-12-23T02:00Z'), 'America/New_York'), '2026-12-22');
const ics = f.calendarFile({ id: 'm1', title: 'Budget, part 2; final', people: 'Ann', notes: 'Bring:\n' + 'é'.repeat(90), at: Date.parse('2026-12-29T15:00Z'), length: 45 });
assert.match(ics, /DTSTART:20261229T150000Z\r\nDTEND:20261229T154500Z/); assert(ics.includes('SUMMARY:Budget\\, part 2\\; final')); assert(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75));
assert.equal(f.search([{ ...a, fav: true }, b], '', { fav: true }).length, 1);
for (const dark of [false, true]) { const p = f.palette({ ...f.scheme('Navy', 'Buff', 'Cool white', 'Black') }, dark); for (const d of f.DAYS) { const t = f.tint(d, p); assert(f.contrast(t.ink, t.bg) >= 7 && f.contrast(t.soft, t.bg) >= 4.6); } }

// Any colours the user picks must leave text readable
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const hex = () => '#' + Math.floor(rnd() * 0xffffff).toString(16).padStart(6, '0');
for (let i = 0; i < 3000; i++) {
  const p = f.palette({ cover: hex(), accent: hex(), paperLight: i % 2 ? hex() : '', paperDark: i % 2 ? hex() : '' }, i % 3 === 0);
  for (const [x, y] of [['ink', 'paper'], ['ink', 'raised'], ['soft', 'paper'], ['soft', 'raised'], ['accent-ink', 'paper'], ['main', 'paper'], ['on-accent', 'accent']]) assert(f.contrast(p[x], p[y]) >= 4.5, `${x} on ${y} ${JSON.stringify(p)}`);
  const t = f.tint(hex(), p);
  assert(f.contrast(t.ink, t.bg) >= 4.5 && f.contrast(t.soft, t.bg) >= 4.5);
}

// Phrase splitting: pauses cut, silence is dropped, long speech is capped, no sound is lost
const tone = (n, v) => Array.from({ length: n }, () => new Float32Array(FRAME).map((_, i) => v * Math.sin(i / 5)));
const run = (frames) => { const out = []; const c = new Chunker((s, t) => out.push([s.length / FRAME, t])); frames.forEach((x) => c.push(x)); c.flush(); return out; };
assert.equal(run(tone(50, 0)).length, 0);
const two = run([...tone(20, 0.0005), ...tone(20, 0.1), ...tone(10, 0.0005), ...tone(20, 0.1), ...tone(10, 0.0005)]);
assert.equal(two.length, 2); assert(Math.abs(two[0][1] - 2) < 0.05 && Math.abs(two[1][1] - 5) < 0.05, JSON.stringify(two)); // timed from the first sound
assert.equal(spoken(new Float32Array(FRAME * 45).fill(0.1, FRAME * 20, FRAME * 30)).clip.length, FRAME * 10);
assert.equal(spoken(new Float32Array(FRAME * 5)).clip.length, FRAME * 5);
const long = run(tone(400, 0.1));
assert(long.every(([n]) => n <= 150)); assert.equal(long.reduce((s, [n]) => s + n, 0), 400);

// Encryption: right passcode opens, wrong passcode and tampering fail
const raw = crypto.getRandomValues(new Uint8Array(32)), w = await wrap('correct horse', raw);
assert.deepEqual(await unwrap('correct horse', w), raw);
await assert.rejects(unwrap('wrong horse', w));
const k = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
const rec = await seal(k, 'one', new TextEncoder().encode('secret'));
assert.equal(new TextDecoder().decode(await unseal(k, 'one', rec)), 'secret');
await assert.rejects(unseal(k, 'two', rec));
rec.data[0] ^= 1; await assert.rejects(unseal(k, 'one', rec));
{ // the summary quotes real sentences, needs enough to work with, and keeps the owner's own wording
  const say = (...lines) => ({ title: '', people: '', notes: '', startedAt: 0, tz: 'UTC', length: 480, segs: lines.map((text, t) => ({ t, text, who: '', color: '' })) });
  const talk = say('Hello there.', 'The landlord wants a deposit of sixty thousand by January 15.', 'Okay.', 'What about the second floor?', 'We will counter at forty thousand and ask for the second floor.', 'Fine.', '[Recording paused for 0:10 while the app was in the background]');
  const text = f.summarize(talk);
  assert.match(text, /^An 8-minute conversation\. “The landlord wants .+15\.” “We will counter .+floor\.”$/);
  assert.match(f.noteText(talk), /Summary\nAn 8-minute[\s\S]*Transcript/);
  assert.equal(f.summarize(say('Hi.', 'Bye.')), ''); assert.equal(f.summarize(say()), '');
  assert.equal(f.summarize({ ...talk, summary: 'Mine' }), 'Mine');
  assert.match(f.summarize({ ...talk, people: 'Maya, Sam' }), /conversation with Maya and Sam\./);
  assert.ok(f.summarize(say(...Array(3).fill('word '.repeat(200)))).length < 700, 'speech without full stops is cut short');
}
{ // a line can be found by its exact second
  const n = { title: '', people: '', notes: '', startedAt: Date.UTC(2026, 0, 5, 15, 20, 5), tz: 'UTC', segs: [{ t: 0, text: 'one', who: '' }, { t: 19, text: 'two', who: '' }] };
  const at = f.clockText(n.startedAt + 19000, 'UTC'); assert.match(at, /20:24/);
  assert.equal(f.search([n], at).length, 1); assert.equal(f.matchLine(n, at), 1);
}
{ // a conversation with one liked part counts as a favourite
  const n = (color) => ({ title: '', people: '', notes: '', startedAt: 0, tz: 'UTC', segs: [{ t: 0, text: 'x', who: '', color }] });
  assert.equal(f.search([n('#e8b321'), n('')], '', { fav: true }).length, 1);
}
{ // folders: found by id and by name, renamed in one place, and a deleted one leaves no trace
  f.folders.set('x1', { id: 'x1', name: 'Acme, Inc.', kind: 'Companies' });
  const other = note({ title: 'Other' });
  assert.deepEqual(f.search([a, other], '', { folder: 'x1' }), [a]); assert.deepEqual(f.search([a, other], 'acme, inc'), [a]);
  assert.deepEqual(f.foldersOf(a), ['Acme, Inc.']); assert.match(f.noteText(a), /Folders: Acme, Inc\.\n/);
  f.folders.get('x1').name = 'Bolt'; assert.equal(f.search([a], 'bolt').length, 1);
  f.folders.delete('x1'); assert.deepEqual(f.foldersOf(a), []); assert.doesNotMatch(f.noteText(a), /Folders/);
}
{ // privacy: publishing stops here if the app could reach any address but its own
  const { readFileSync, readdirSync } = await import('node:fs'), read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const page = read('./index.html');
  assert.equal(page.match(/Content-Security-Policy" content="([^"]+)"/)[1], "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'; style-src 'self'; img-src 'self' data:; media-src blob:; manifest-src 'self'; base-uri 'none'; form-action 'none'");
  assert(read('./sw.js').includes(`WORKER_POLICY = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'"`));
  for (const f of ['index.html', 'style.css', ...readdirSync(new URL('./', import.meta.url)).filter((f) => f.endsWith('.js'))]) {
    const outside = read('./' + f).replaceAll('http://www.w3.org/2000/svg', '').match(/(https?|wss?):\/\/|sendBeacon|RTCPeerConnection/);
    assert(!outside, `${f} mentions an outside connection: ${outside}`);
  }
}
{ // easy passcodes are refused, and words are never handed to a browser's writing helpers
  for (const p of ['12345678', '1234567890123', '1985-12-25-07', 'aaaaaaaaaaaa', 'Password123!', 'passwordpassword', 'qwertyuiop1']) assert(weakness(p), p);
  for (const p of ['copper lamp river', 'медная лампа река', 'Ünï-çødé wörds', 'h7#kPq2!vXz9']) assert.equal(weakness(p), '', p);
  const { readFileSync } = await import('node:fs'); assert.match(readFileSync(new URL('./index.html', import.meta.url), 'utf8'), /<html lang="en" spellcheck="false" writingsuggestions="false" translate="no">/);
  assert(!/uses: \S+@v\d/.test(readFileSync(new URL('./.github/workflows/publish.yml', import.meta.url), 'utf8')), 'publishing tools must be pinned');
}
{ // damaged or hostile records are repaired or refused, never shown as they are
  assert.equal(f.cleanNote('a', null), null); assert.equal(f.cleanNote('a', { segs: [], startedAt: 'x' }), null); assert.equal(f.cleanNote('a', { startedAt: 1 }), null);
  const n = f.cleanNote('a', { id: 'settings', startedAt: 1, tz: 'Mars/Base', color: 'url(x)', folders: [1, 'f'], segs: [null, { text: 5 }, { text: 'ok', vec: '!!', was: 'okay' }] });
  assert.equal(n.id, 'a'); assert.equal(n.tz, 'UTC'); assert.equal(n.color, ''); assert.deepEqual(n.folders, ['f']); assert.equal(n.segs.length, 1); assert.equal(n.segs[0].vec, ''); assert.equal(n.segs[0].was, 'okay');
  assert.equal(f.search([n], 'ok').length, 1); assert.match(f.noteText(n), /ok/); f.summarize(n);
  assert.deepEqual(f.cleanVoices([{ id: 'v', name: 'V', prints: ['%%', 'AAAA'] }, 3, {}])[0].prints, ['AAAA']); assert.deepEqual(f.cleanFolders('x'), []); assert.equal(f.cleanMeetings([{ id: 'm', at: 1 }, { id: 'n' }]).length, 1);
}
{ // microphone: speech passes, and sound too high for 16 kHz is removed instead of folding back into it
  const { readFileSync } = await import('node:fs'), code = readFileSync(new URL('./capture-worklet.js', import.meta.url), 'utf8');
  const heard = (rate, hz) => {
    let Capture; const got = [];
    new Function('registerProcessor', 'AudioWorkletProcessor', 'sampleRate', code)((_, c) => (Capture = c), class { constructor() { this.port = { postMessage: (x) => got.push(...x) }; } }, rate);
    const mic = new Capture();
    for (let b = 0; b < rate / 128; b++) mic.process([[Float32Array.from({ length: 128 }, (_, i) => Math.sin((2 * Math.PI * hz * (b * 128 + i)) / rate))]]);
    assert(Math.abs(got.length - 16000) <= 1600);
    const tail = got.slice(1600); return Math.sqrt((2 * tail.reduce((a, v) => a + v * v, 0)) / tail.length);
  };
  for (const rate of [44100, 48000]) { assert(heard(rate, 1000) > 0.97); assert(heard(rate, 5000) > 0.9); assert(heard(rate, 10000) < 0.01); }
}
console.log('All checks passed');
