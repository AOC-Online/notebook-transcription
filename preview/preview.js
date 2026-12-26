import * as vault from '../vault.js';
import { fromLocalInput } from '../format.js';
import { encode } from '../voices.js';
import { samples, folders, meetings, favourites, print } from './samples.js';

const PASS = 'preview-only', $ = (s) => document.querySelector(s), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const FONTS = [
  ['Style default', '', 'Each layout style uses its own fitting font from the phone.'],
  ['Libre Franklin', 'Libre Franklin', 'A classic American newspaper and business sans.'],
  ['Source Sans 3', 'Source Sans 3', 'Neutral and compact, very clear at small sizes.'],
  ['Source Serif 4', 'Source Serif 4', 'Formal, like a well-set annual report.'],
  ['Public Sans', 'Public Sans', 'Plain and official, designed for government sites.'],
  ['Atkinson Hyperlegible', 'Atkinson Hyperlegible', 'Designed so similar letters are hard to confuse.'],
];
const SYSTEM = getComputedStyle(document.documentElement).getPropertyValue('--default');
const phones = [...document.querySelectorAll('iframe')], compare = 'compare' in document.body.dataset; // compare.html: one screen, three fonts

const folderKey = (name) => name.toLowerCase().replace(/\W+/g, '-');
const seed = async () => {
  if (await vault.open()) {
    try { await vault.unlock(PASS); } catch { throw new Error('A notebook with a different passcode already exists at this address. The preview left it alone. Erase it in the app’s settings to see the samples.'); }
  } else await vault.create(PASS);
  const names = [...new Set(samples.flatMap((s) => s.who))].filter((n) => n !== '?1');
  await vault.saveJson('voices', names.map((name) => ({ id: name, name, me: name === 'Alex', prints: [1, 2, 3].map(() => encode(print(name))) })));
  await vault.saveJson('folders', Object.entries(folders).flatMap(([kind, list]) => list.map((name) => ({ id: folderKey(name), name, kind }))));
  await vault.saveJson('meetings', meetings.map(({ when, zone, ...m }, i) => ({ id: `meeting-${i}`, ...m, tz: zone, at: fromLocalInput(when, zone) })));
  await vault.saveJson('settings', { engine: 'private', keepAudio: true, email: '', voices: true, stack: 'day', show: 'full' });
  await Promise.all(samples.map((s, i) => vault.saveJson(`preview-${i}`, {
    id: `preview-${i}`, title: s.title, startedAt: fromLocalInput(s.when, s.zone), tz: s.zone, people: s.people, folders: s.folders.map(folderKey), color: s.color, notes: s.notes, fav: favourites.includes(s.title),
    segs: s.lines.map(([t, text, color = ''], n) => ({ t, text, color, who: s.who[n], d: text.split(' ').length / 2.6, vec: encode(print(s.who[n])) })), audio: '', length: 120, updated: Date.now() })));
};

const openPhone = async (frame, mode, hash) => {
  localStorage.setItem('look', JSON.stringify({ mode }));
  await new Promise((r) => { frame.onload = r; frame.src = '../index.html'; });
  const doc = frame.contentDocument;
  for (let i = 0; i < 100 && !doc.querySelector('form'); i++) await wait(50);
  doc.querySelector('input[type=password]').value = PASS;
  doc.querySelector('form').requestSubmit();
  for (let i = 0; i < 200 && !doc.querySelector('.card'); i++) await wait(50);
  if (hash) frame.contentWindow.location.hash = hash;
};
const searchFor = (frame, q) => {
  const w = frame.contentWindow;
  const go = () => { const box = frame.contentDocument.querySelector('input[type=search]'); if (!box) return setTimeout(go, 50); box.value = q; box.dispatchEvent(new w.Event('input')); };
  if (w.location.hash.length > 2) w.location.hash = '#/';
  setTimeout(go, 60);
};

// Handing the app font bytes directly leaves its security policy untouched.
const loadFont = async (family) => {
  const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family.replaceAll(' ', '+')}:wght@400;500;600;700&display=swap`)).text()
    .then((t) => (t.includes('@font-face') ? t : fetch(`https://fonts.googleapis.com/css2?family=${family.replaceAll(' ', '+')}:wght@400;700&display=swap`).then((r) => r.text())));
  const latin = css.split('/* latin */').slice(1);
  return Promise.all(latin.map(async (b) => ({ weight: b.match(/font-weight:\s*([^;]+)/)[1], bytes: await (await fetch(b.match(/url\(([^)]+)\)/)[1])).arrayBuffer() })));
};
const loaded = {};
const install = async (win, family) => {
  for (const f of await (loaded[family] ||= loadFont(family))) { const face = new win.FontFace(family, f.bytes, { weight: f.weight }); await face.load(); win.document.fonts.add(face); }
};
const useFont = async (family, card) => {
  document.querySelectorAll('.font').forEach((c) => c.setAttribute('aria-pressed', String(c === card)));
  for (const p of phones) {
    if (family) await install(p.contentWindow, family);
    p.contentDocument.documentElement.style.setProperty('--head', family ? `"${family}", ${SYSTEM}` : '');
    p.contentDocument.documentElement.style.setProperty('--read', family ? `"${family}", ${SYSTEM}` : '');
  }
};
for (const [name, family, why] of compare ? [] : FONTS) {
  const card = document.createElement('button'), add = (tag, text) => { const e = document.createElement(tag); e.textContent = text; card.append(e); return e; };
  card.className = 'font'; card.type = 'button'; card.disabled = true; card.setAttribute('aria-pressed', String(!family));
  add('strong', name).style.fontFamily = add('span', 'The estimate stands at $18,400, due two weeks before the October 14 start.').style.fontFamily = family ? `"${family}", ${SYSTEM}` : SYSTEM;
  add('small', why);
  card.onclick = () => useFont(family, card).catch(() => ($('#note').textContent = 'That font could not be fetched. Check the internet connection.'));
  $('#fonts').append(card);
  if (family) install(window, family).catch(() => add('small', 'Could not be fetched.'));
}
// Uses the app's own Settings screen in each phone, exactly as a person would.
const press = async (find) => {
  await Promise.all(phones.map(async (p) => {
    const w = p.contentWindow, back = w.location.hash || '#/';
    w.location.hash = '#/settings';
    for (let i = 0; i < 40 && !find(w.document); i++) await wait(25);
    find(w.document).click();
    w.location.hash = back;
  }));
};
for (const b of document.querySelectorAll('[data-style]')) b.onclick = () => { document.querySelectorAll('[data-style]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); press((d) => d.querySelector(`[data-pick=${b.dataset.style}]`)); };
for (const b of document.querySelectorAll('[data-mode]')) b.onclick = () => press((d) => [...d.querySelectorAll('.segments button')].find((x) => x.textContent === b.dataset.mode));
for (const b of document.querySelectorAll('[data-go]')) b.onclick = () => { for (const p of compare ? phones : [phones[1]]) p.contentWindow.location.hash = b.dataset.go; };
for (const b of document.querySelectorAll('[data-q]')) b.onclick = () => searchFor(phones[0], b.dataset.q);

setInterval(() => phones.forEach((p) => p.contentWindow?.dispatchEvent(new Event('pointerdown'))), 60_000); // samples need no idle lock
try {
  if (!['localhost', '127.0.0.1'].includes(location.hostname)) throw new Error('This preview only runs on your own computer.');
  await seed();
  if (compare) for (const p of phones) {
    await openPhone(p, 'light');
    const family = p.dataset.font;
    if (!family) continue;
    await install(p.contentWindow, family);
    for (const v of p.dataset.use.split(' ')) p.contentDocument.documentElement.style.setProperty(v, `"${family}", ${SYSTEM}`);
  } else {
  await openPhone(phones[0], 'light');
  await openPhone(phones[1], 'light', '#/c/preview-0');
  await openPhone(phones[2], 'light', '#/calendar');
  for (let i = 0, day; i < 100 && !day; i++) { await wait(50); day = phones[2].contentDocument.querySelector('[data-key="2026-12-10"]'); day?.click(); }
  }
  $('#note').textContent = '';
  document.querySelectorAll('button').forEach((b) => (b.disabled = false));
} catch (e) { $('#note').textContent = e.message; }
