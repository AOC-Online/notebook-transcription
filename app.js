import * as vault from './vault.js';
import { Chunker, spoken, openMic, splitFile } from './audio.js';
import { voices, encode, speakerName, identify, reidentify, learn, talkTime } from './voices.js';
import {
  COLORS, DAYS, scheme, dayKey, weekday, longDay, monthDays, moveMonth, calendarFile, distance, deviceZone, dayParts, dateText, timeText, clockText, monthText, zoneText, toLocalInput, fromLocalInput, duration,
  search, matchLine, peopleOf, folders, foldersOf, noteText, summarize, cleanNote, cleanVoices, cleanFolders, cleanMeetings, fileName, palette, tint, mix,
} from './format.js';

const $ = (id) => document.getElementById(id);
const page = $('page'), plate = $('plate'), bar = $('bar'), sheet = $('sheet');
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const Dictation = window.SpeechRecognition || window.webkitSpeechRecognition;
const SWATCHES = Object.fromEntries(['Gold', 'Copper', 'Pink', 'Wine', 'Lavender', 'Blue', 'Sage'].map((k) => [k, COLORS[k]]));

// ---------- small tools ----------

/** Builds an element. Text always goes in as text, never as HTML, so a transcript can't inject anything. */
const h = (tag, props = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'css') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k in el && !k.startsWith('aria') && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((k) => k != null && k !== false));
  return el;
};
const icon = (name) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  svg.setAttribute('class', 'icon'); svg.setAttribute('aria-hidden', 'true'); use.setAttribute('href', '#i-' + name); svg.append(use);
  return svg;
};
const button = (label, onclick, props = {}) => h('button', { type: 'button', onclick, ...props }, label);
const iconButton = (name, label, onclick) => button(icon(name), onclick, { className: 'round', 'aria-label': label });
let fieldId = 0;
const field = (label, input, hint) => {
  input.id ||= 'f' + ++fieldId;
  const note = hint && h('p', { className: 'hint', id: input.id + 'h' }, hint);
  if (note) input.setAttribute('aria-describedby', note.id);
  return h('div', { className: 'field' }, h('label', { htmlFor: input.id }, label), input, note);
};
const select = (value, options, onchange) => {
  const el = h('select', { onchange }, options.map(([v, text]) => h('option', { value: v }, text)));
  el.value = value;
  return el;
};
let toastTimer;
const toast = (text) => { $('toast').textContent = text; clearTimeout(toastTimer); toastTimer = setTimeout(() => ($('toast').textContent = ''), 7000); };
const openSheet = (...kids) => { sheet.replaceChildren(...kids); sheet.open || sheet.showModal(); };
const closeSheet = () => { sheet.close(); sheet.replaceChildren(); }; // emptied at once: a typed passcode must not linger
sheet.addEventListener('click', (e) => e.target === sheet && closeSheet());
sheet.addEventListener('close', () => sheet.open || sheet.replaceChildren()); // Escape and the back gesture close it without closeSheet

const deliver = async (file, how) => {
  if (how === 'share') {
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: file.name }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
    }
  }
  const url = URL.createObjectURL(file);
  h('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
};
const textFile = (text, name, type = 'text/plain') => new File([text], name, { type });

// ---------- look ----------

const LOOKS = Object.fromEntries([
  ['Navy', 'Buff', 'Cool white', 'Black'], ['Dark green', 'Caramel', 'Warm white', 'Soft black'],
  ['Black', 'Red', 'Pale gray', 'Black'], ['Deep blue', 'Light blue', 'Pale gray', 'Soft black'],
  ['Burgundy', 'Tan', 'Soft white', 'Espresso'], ['Green', 'Gold', 'Cream', 'Charcoal'],
  ['Blue', 'Copper', 'Warm white', 'Charcoal'], ['Espresso', 'Gray', 'Soft white', 'Espresso'],
].map((names) => [`${names[0]} and ${names[1].toLowerCase()}`, scheme(...names)]));
// Each style changes the whole layout (see style.css).
const STYLES = {
  boardroom: ['Boardroom', 'Compact rows, clean and plain', 'Navy and buff'],
  ledger: ['Ledger', 'Ruled pages, serif type, times in the margin', 'Dark green and caramel'],
  briefing: ['Briefing', 'Bold headlines, speaker names in the margin', 'Black and red'],
  chrono: ['Chronograph', 'Everything along a running timeline', 'Deep blue and light blue'],
  planner: ['Planner', 'Boxed entries with soft corners', 'Burgundy and tan'],
};
const styleColors = (style) => LOOKS[STYLES[style][2]];
const wearing = (colors) => Object.entries(colors).every(([k, v]) => look[k] === v);
const freshLook = () => ({ mode: 'auto', style: 'boardroom', ...styleColors('boardroom') });
let look = freshLook();
try { look = { ...look, ...JSON.parse(localStorage.getItem('look')) }; } catch { /* unreadable saved look: start fresh */ }
if (!STYLES[look.style]) look = { ...freshLook(), mode: look.mode };
let pal;
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => (look.mode === 'auto' ? darkQuery.matches : look.mode === 'dark');
const applyLook = () => {
  pal = palette(look, isDark());
  for (const [k, v] of Object.entries(pal)) document.documentElement.style.setProperty('--' + k, v);
  document.documentElement.dataset.style = look.style;
  document.documentElement.style.colorScheme = isDark() ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]').content = pal.paper;
  localStorage.setItem('look', JSON.stringify(look));
};
const paint = (el, color) => {
  const t = color ? tint(color, pal) : { bg: '', ink: '', soft: '' };
  el.classList.toggle('tinted', !!color);
  for (const k in t) el.style.setProperty('--t-' + k, t[k]);
  el.style.setProperty('--mark', color || '');
};

// ---------- data ----------

let notes = new Map(), meetings = [], settings = { engine: 'private', keepAudio: true, email: '', voices: true, accuracy: 'standard', stack: 'day', show: 'full' };
const dirty = new Set();
let saveTimer, saving = Promise.resolve();
const flush = () => {
  clearTimeout(saveTimer);
  saving = saving.then(async () => {
    for (const note of [...dirty]) {
      dirty.delete(note);
      if (!notes.has(note.id)) continue;
      try { await vault.saveJson(note.id, note); } catch (e) { dirty.add(note); toast(saveProblem(e)); return; }
    }
  });
  return saving;
};
const saveProblem = (e) => (e?.name === 'QuotaExceededError' ? 'This phone is out of storage, so the latest changes are not saved. Free some space, then edit anything to retry.' : 'The latest changes could not be saved. Export this conversation to be safe.');
const saveSoon = (note) => { note.updated = Date.now(); dirty.add(note); clearTimeout(saveTimer); saveTimer = setTimeout(flush, 400); };
const saveSettings = () => vault.saveJson('settings', settings).catch((e) => toast(saveProblem(e)));
const newNote = (startedAt) => {
  const note = { id: crypto.randomUUID(), title: '', startedAt, tz: deviceZone(), people: '', folders: inFolder ? [inFolder] : [], color: '', notes: '', segs: [], audio: '', length: 0, updated: Date.now() };
  notes.set(note.id, note); saveSoon(note);
  return note;
};
const saveVoices = () => vault.saveJson('voices', [...voices.values()]).catch((e) => toast(saveProblem(e)));
const saveFolders = () => vault.saveJson('folders', [...folders.values()]).catch((e) => toast(saveProblem(e)));
const saveMeetings = () => vault.saveJson('meetings', meetings).catch((e) => toast(saveProblem(e)));
const owner = () => [...voices.values()].find((v) => v.me);
const nameOf = (n) => n.title || n.segs[0]?.text.split(' ').slice(0, 7).join(' ') || 'Untitled conversation';
const all = () => [...notes.values()];
const people = () => [...new Set(all().flatMap(peopleOf))].sort();

// ---------- transcription ----------

const jobs = new Map();
let worker, jobId = 0, engineState = '', previewBusy = false, previewTooSlow = false, previewStart = 0;
const busyFor = (note) => [...jobs.values()].filter((j) => j.note === note && !j.preview).length;
let prepared = null; // the settings page's line about the model being fetched
const startWorker = () => {
  if (!worker) {
    // sw.js gives the worker its security policy. Without sw.js, starting from a blob makes it inherit this page's policy instead.
    const code = new URL('./transcriber.js', import.meta.url).href;
    worker = new Worker(navigator.serviceWorker?.controller ? code : URL.createObjectURL(new Blob([`import ${JSON.stringify(code)};`], { type: 'text/javascript' })), { type: 'module' });
    engineState = 'Preparing the speech model';
    worker.onmessage = ({ data }) => {
      if (data.prepared != null) { prepared?.(data.prepared ? 'Ready. New recordings will use it.' : 'The model could not be downloaded. Check the connection, then choose it again.'); prepared = null; engineState = ''; if (!data.prepared) { worker?.terminate(); worker = null; } return renderStatus(); }
      if (data.progress != null) prepared?.(`Downloading: ${Math.round(data.progress * 100)}%`);
      if (data.progress != null) engineState = `Getting the speech model, first time only: ${Math.round(data.progress * 100)}%`;
      else if (data.loaded) engineState = '';
      else finishJob(data);
      renderStatus();
    };
    worker.onerror = () => { for (const id of [...jobs.keys()]) finishJob({ id, error: 'stopped' }); worker = null; renderStatus(); };
  }
};
const send = (samples, job) => {
  startWorker();
  job.d = spoken(samples).clip.length / 16000;
  jobs.set(++jobId, job);
  worker.postMessage({ id: jobId, samples, words: !job.resolve, accuracy: settings.accuracy, voice: settings.voices && !job.preview }, [samples.buffer]);
};
/** Turn a clip of speech into a voiceprint. Gives null if that was not possible. */
const askPrint = (samples) => new Promise((resolve) => send(samples, { preview: true, resolve }));
const finishJob = ({ id, text, vec, error }) => {
  const job = jobs.get(id);
  jobs.delete(id);
  if (!job) return;
  if (job.resolve) { engineState = ''; return job.resolve(vec || null); }
  if (job.preview) {
    previewBusy = false;
    if (performance.now() - previewStart > 2500 && !engineState) previewTooSlow = true; // slow phone: spend its time on finished phrases
    if (rec?.note === job.note && !busyFor(job.note)) showPreview(text || '');
    return;
  }
  if (error) {
    console.error('Transcription failed:', error);
    engineState = '';
    if (!jobs.size) { worker?.terminate(); worker = null; } // a clean start for the next try
    if (shown?.note === job.note) shown.about();
    return toast(job.note.audio ? 'Some speech could not be transcribed. The audio is saved: open the conversation and choose Transcribe again.' : 'Some speech could not be transcribed, and its audio was not kept.');
  }
  addLine(job.note, job.t, text, job.d, vec);
  if (shown?.note === job.note) shown.about();
};
const addLine = (note, t, text, d = 0, vec) => {
  if (!text || !notes.has(note.id)) return;
  const seg = { t: Math.max(0, t), text, color: '', d, who: '', vec: vec ? encode(vec) : '' };
  let at = note.segs.length;
  while (at && note.segs[at - 1].t > seg.t) at--;
  note.segs.splice(at, 0, seg);
  identify(note, seg);
  for (const s of note.segs) if (!s.who) identify(note, s); // a short reply may belong to someone who has now said more
  saveSoon(note);
  if (shown?.note === note) shown.insert(seg, at);
};
const showPreview = (text) => { if (shown?.note === rec?.note && shown) shown.preview(text); };

// ---------- recording ----------

let rec = null, wakeLock;
const keepAwake = async () => { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* battery saver may refuse; recording still works while the screen is on */ } };
const micProblem = (e) => ({ NotAllowedError: 'Microphone access is blocked. Allow it for this app in your phone or browser settings, then try again.', NotFoundError: 'No microphone was found on this device.' }[e.name] || 'The microphone could not start. Close other apps using it, then try again.');

/** Starting from a scheduled meeting carries its details over, and the recording takes the meeting's place. */
const startRecording = async (meeting) => {
  if (rec) return;
  if (!navigator.mediaDevices?.getUserMedia) return toast('This browser does not allow recording here. Open the app over https in Chrome, Safari, Samsung Internet or Firefox.');
  const mine = { note: null, started: Date.now(), level: 0, writes: Promise.resolve() };
  rec = mine;
  try {
    if (settings.engine === 'phone' && Dictation) startDictation(mine); else await startPrivate(mine);
  } catch (e) {
    rec = null; mine.mic?.close(); // it may have opened before something else failed
    if (mine.note) { notes.delete(mine.note.id); dirty.delete(mine.note); }
    console.error(e); return toast(micProblem(e));
  }
  mine.note ||= newNote(mine.started);
  if (meeting) {
    const { title, people, color, notes: about } = meeting;
    Object.assign(mine.note, { title, people, color, notes: about }); saveSoon(mine.note);
    meetings = meetings.filter((m) => m !== meeting); saveMeetings();
  }
  keepAwake();
  document.body.classList.add('recording');
  location.hash = '#/c/' + mine.note.id;
  renderBar();
  mine.tick = setInterval(() => { renderStatus(); preview(mine); }, 1000);
  const loop = () => {
    if (rec !== mine) return;
    $('level')?.style.setProperty('--level', Math.min(1, mine.level * 9).toFixed(2)); // shows the microphone is hearing something
    mine.level *= 0.94;
    setTimeout(() => requestAnimationFrame(loop), 25);
  };
  matchMedia('(prefers-reduced-motion: reduce)').matches || loop();
};

const startPrivate = async (r) => {
  const elapsed = () => (Date.now() - r.started) / 1000;
  let framesIn = 0, behind = 0, last = 0;
  r.chunker = new Chunker((samples, start) => send(samples, { note: r.note, t: start + behind }));
  r.mic = await openMic((frame) => {
    if (rec !== r) return;
    const now = Date.now();
    if (last && now - last > 3000) { // the phone paused us; keep later times right and say so
      r.chunker.flush();
      addLine(r.note, elapsed() - (now - last) / 1000, `[Recording paused for ${duration((now - last) / 1000)} while the app was in the background]`);
      behind = elapsed() - framesIn / 10;
    }
    last = now; framesIn++;
    r.level = Math.max(r.level, r.chunker.push(frame));
  });
  r.started = Date.now();
  r.note = newNote(r.started);
  r.mic.stream.getAudioTracks()[0].onended = () => rec === r && stopRecording('The phone took the microphone away, so recording stopped. Everything up to then is saved.');
  if (settings.keepAudio && window.MediaRecorder) {
    const mimeType = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus'].find((m) => MediaRecorder.isTypeSupported(m));
    r.recorder = new MediaRecorder(r.mic.stream, { mimeType, audioBitsPerSecond: 48000 });
    r.note.audio = r.recorder.mimeType;
    let part = 0, warned = false;
    // Saved every few seconds, so a crash loses moments rather than the whole recording.
    r.recorder.ondataavailable = ({ data }) => {
      if (!data.size) return;
      const id = vault.audioId(r.note.id, part++);
      r.writes = r.writes.then(async () => vault.save('audio', id, await data.arrayBuffer())).catch(() => { if (!warned) toast('Audio is no longer being saved, probably because storage is full. The transcript continues.'); warned = true; });
    };
    r.recorder.start(5000);
  }
};
const preview = (r) => {
  if (!r.chunker || previewBusy || previewTooSlow || engineState || busyFor(r.note)) return;
  const samples = r.chunker.peek();
  if (samples) { previewBusy = true; previewStart = performance.now(); send(samples, { note: r.note, preview: true }); }
};

const startDictation = (r) => {
  const d = (r.dictation = new Dictation());
  d.continuous = !/Android/.test(navigator.userAgent); // Android repeats itself in continuous mode
  d.interimResults = true; d.lang = navigator.language;
  let began = null;
  d.onresult = (e) => {
    began ??= (Date.now() - r.started) / 1000;
    let live = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const text = e.results[i][0].transcript.trim();
      if (e.results[i].isFinal) { addLine(r.note, began, text); began = null; } else live += text + ' ';
    }
    r.level = 0.05;
    showPreview(live.trim());
  };
  d.onerror = (e) => {
    if (['no-speech', 'aborted'].includes(e.error)) return;
    if (rec === r) stopRecording({ 'not-allowed': micProblem({ name: 'NotAllowedError' }), network: 'Phone dictation lost its connection, so recording stopped. Turn it off in Settings to record offline.' }[e.error] || 'Phone dictation is not available here. Turn it off in Settings, then record again.');
  };
  d.onend = () => { if (rec === r) setTimeout(() => { try { rec === r && d.start(); } catch { /* already restarted */ } }, 150); };
  d.start();
};

const stopRecording = async (message) => {
  const r = rec;
  if (!r) return;
  clearInterval(r.tick);
  r.chunker?.flush();
  r.note.length = (Date.now() - r.started) / 1000;
  rec = null;
  r.dictation?.stop();
  document.body.classList.remove('recording');
  wakeLock?.release(); wakeLock = null;
  if (shown?.note === r.note) shown.preview('');
  renderBar();
  if (r.recorder && r.recorder.state !== 'inactive') await new Promise((ok) => { r.recorder.onstop = ok; r.recorder.stop(); });
  await r.mic?.close();
  await r.writes;
  saveSoon(r.note); await flush();
  if (shown?.note === r.note) { shown.refreshAudio(); shown.label(); shown.setHint(); }
  if (message) toast(message);
};

const importAudio = async (file) => {
  if (!file) return;
  // Phones stamp a recording with the time it was saved; the date can be corrected on the page.
  const note = newNote(file.lastModified || Date.now());
  note.title = file.name.replace(/\.[^.]+$/, '');
  if (settings.keepAudio) {
    try { await vault.save('audio', vault.audioId(note.id, 0), await file.arrayBuffer()); note.audio = file.type || 'audio/mp4'; } catch (e) { toast(saveProblem(e)); }
  }
  location.hash = '#/c/' + note.id;
  await transcribeFile(note, file);
};
const transcribeFile = async (note, blob) => {
  toast('Reading the audio');
  try {
    let found = 0;
    note.length = await splitFile(blob, (samples, t) => { found++; send(samples, { note, t }); });
    saveSoon(note);
    if (shown?.note === note) shown.about(); // the length is known only now
    toast(found ? 'Transcribing. You can keep using the app.' : 'No speech was found in that audio.');
  } catch (e) { console.error(e); toast('This phone cannot read that audio file. Try an M4A, MP3 or WAV version.'); }
  renderStatus();
};

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { document.body.classList.add('away'); if (notes.size) flush(); return; } // covered, so the app switcher shows nothing
  if (rec) { rec.mic?.resume(); keepAwake(); }
  if (!lockIfIdle()) document.body.classList.remove('away');
});
addEventListener('beforeunload', (e) => { if (erased) return; if (rec || busyAny() || dirty.size) e.preventDefault(); });
const busyAny = () => [...jobs.values()].some((j) => !j.preview);
let unlocked = false, erased = false, touched = Date.now();
// Five minutes without a touch locks the notebook, whether it is on screen or not. Playing a recording counts as use.
for (const kind of ['pointerdown', 'keydown', 'input', 'scroll', 'timeupdate']) addEventListener(kind, () => { touched = Date.now(); }, { capture: true, passive: true });
const lockIfIdle = () => {
  if (!unlocked) return false;
  if (rec || busyAny()) { touched = Date.now(); return false; }
  if (Date.now() - touched < 5 * 60_000) return false;
  lock(); return true;
};
setInterval(lockIfIdle, 10_000);
// Locking one window locks the others, except one that is recording or still writing.
const windows = window.BroadcastChannel && new BroadcastChannel('notebook');
if (windows) windows.onmessage = () => unlocked && !rec && !busyAny() && lock(false);
const lock = async (tell = true) => {
  if (rec) return toast('Stop recording before locking.');
  if (busyAny() && !confirm('Speech is still being transcribed. Lock anyway and lose the unfinished part?')) return;
  jobs.clear(); await flush();
  if (dirty.size) return document.body.classList.remove('away'); // a save failed; the message is already up, so don't throw the changes away
  if (tell) windows?.postMessage('lock');
  location.reload(); // drops the key and every transcript from memory
};

// ---------- bottom bar ----------

const renderBar = () => {
  if (!unlocked) return bar.replaceChildren();
  if (rec) {
    bar.replaceChildren(h('span', { id: 'level', 'aria-hidden': 'true' }), h('div', { className: 'status' }, h('strong', { id: 'clock' }), h('span', { id: 'state' })),
      location.hash !== '#/c/' + rec.note?.id && rec.note ? h('a', { href: '#/c/' + rec.note.id, className: 'quiet' }, 'View') : '',
      button([icon('stop'), 'Stop'], () => stopRecording(), { className: 'primary' }));
  } else if (!location.hash || location.hash === '#/' || inFolder) {
    const file = h('input', { type: 'file', accept: 'audio/*,video/mp4,video/quicktime,.m4a,.mp3,.wav,.amr,.3gp,.ogg,.opus,.aac,.flac', hidden: true, onchange: () => { importAudio(file.files[0]); file.value = ''; } });
    bar.replaceChildren(button([icon('mic'), 'Record'], () => startRecording(), { className: 'primary wide' }), button([icon('import'), 'Import'], () => file.click(), { className: 'secondary' }), file);
  } else if (shown) {
    bar.replaceChildren(busyAny() ? h('div', { className: 'status' }, h('span', { id: 'state' })) : '', shown.tools());
  } else if (busyAny()) bar.replaceChildren(h('div', { className: 'status' }, h('span', { id: 'state' })));
  else bar.replaceChildren();
  renderStatus();
};
const renderStatus = () => {
  const n = [...jobs.values()].filter((j) => !j.preview).length;
  if (!rec && !!$('state') !== n > 0 && location.hash.startsWith('#/c/')) return renderBar();
  if ($('clock')) $('clock').textContent = duration((Date.now() - rec.started) / 1000);
  if ($('state')) $('state').textContent = rec?.dictation ? 'Not private: phone dictation is on' : (n || rec) && engineState ? engineState : n ? `Writing down ${n} ${n === 1 ? 'phrase' : 'phrases'}` : 'Listening';
};

// ---------- lock and first run ----------

const passInput = (kind) => h('input', { type: 'password', required: true, autocomplete: kind === 'new' ? 'new-password' : 'current-password', minLength: kind === 'new' ? 10 : 1 });
/** A form that shows its own error and blocks double submits. */
const form = (label, kids, act) => {
  const error = h('p', { className: 'error', role: 'alert' }), go = h('button', { className: 'primary' }, label);
  return h('form', { onsubmit: async (e) => {
    e.preventDefault(); error.textContent = ''; go.disabled = true;
    try { await act(); } catch (x) { error.textContent = x.name === 'OperationError' ? 'That passcode is not right.' : x.message; }
    go.disabled = false;
  } }, kids, error, go);
};
let installEvent;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; });
addEventListener('appinstalled', () => { $('install')?.remove(); if ($('homesheet')) closeSheet(); toast('Added. Open it from your home screen from now on.'); });
/** Android can add the app from a button. Apple gives web pages no way to do that, so there the button shows the steps. */
const addHome = async () => {
  const offer = installEvent;
  if (!offer) return homeSheet(true);
  installEvent = null; // each offer works once; the browser sends a new one if it was turned down
  if ($('homesheet')) closeSheet();
  await offer.prompt();
};
const homeSheet = (steps = isApple) => {
  const list = isApple ? ['Tap Share, the square with an arrow pointing up. If you don’t see it, tap the three dots (•••) first.', 'Scroll down and tap Add to Home Screen, then Add.', 'Close this page and open Notebook from its new icon.']
    : ['Open your browser’s menu, usually three dots or lines.', 'Tap Install app or Add to Home screen.', 'Open Notebook from its new icon.'];
  openSheet(h('h2', { id: 'homesheet' }, 'Add to home screen'),
    steps ? h('ol', { className: 'steps' }, list.map((x) => h('li', {}, x))) : h('p', {}, 'Keep Notebook one tap away, and use it full screen like any other app.'),
    isApple ? h('p', { className: 'hint' }, unlocked ? 'The home screen copy starts empty. Save an encrypted backup under Copies first, then restore it there.' : 'Do this before you choose a passcode, because Safari and the home screen keep separate notebooks.') : '',
    ...(steps ? [button('Got it', closeSheet, { className: 'primary' })] : [button('Add to home screen', addHome, { className: 'primary' }), button('Not now', closeSheet, { className: 'quiet' })]));
};
const installHint = () => standalone ? '' : h('div', { id: 'install' }, button('Add to home screen', addHome, { className: 'secondary' }));

const showLock = (exists) => {
  document.body.className = 'locked';
  page.replaceChildren();
  const pass = passInput(exists ? 'current' : 'new'), again = passInput('new');
  plate.replaceChildren(h('div', { className: 'label' },
    h('h1', {}, 'Notebook'),
    h('p', {}, exists ? 'Enter your passcode to open your notebook.' : 'A private notebook that writes down conversations as they happen. Everything stays encrypted on this phone.'),
    exists ? '' : installHint(),
    form(exists ? 'Open' : 'Create notebook', exists ? field('Passcode', pass) : [
      field('Choose a passcode', pass, 'At least 10 characters. Three or four unrelated words work well. Nobody can reset it, so save it in your password manager.'), field('Type it again', again)], async () => {
      if (!exists) {
        if (pass.value !== again.value) throw new Error('The two passcodes do not match.');
        if (vault.weakness(pass.value)) throw new Error(vault.weakness(pass.value));
        await vault.create(pass.value);
        navigator.storage?.persist?.();
      } else await vault.unlock(pass.value);
      const easy = vault.weakness(pass.value);
      await enter();
      if (!exists && !standalone && !isApple) homeSheet();
      if (easy) toast('Your passcode is easy to guess. Choose a stronger one in Settings, under Privacy.');
    }),
    exists ? button('Forgot passcode', eraseAll, { className: 'quiet' }) : ''));
  if (exists) pass.focus(); else if (isApple && !standalone) homeSheet(); // before the passcode: a notebook made in Safari stays in Safari
};
const eraseAll = async () => {
  if (!confirm('Without the passcode your conversations cannot be opened by anyone. Erase everything on this phone and start again? This cannot be undone.')) return;
  dirty.clear(); erased = true; await vault.eraseEverything(() => toast('Close every other window of this app to finish erasing.')); location.hash = ''; location.reload();
};
const enter = async () => {
  const { notes: loaded, damaged } = await vault.loadNotes();
  settings = { ...settings, ...loaded.get('settings') };
  for (const v of cleanVoices(loaded.get('voices'))) voices.set(v.id, v);
  for (const f of cleanFolders(loaded.get('folders'))) folders.set(f.id, f);
  meetings = cleanMeetings(loaded.get('meetings'));
  for (const k of ['settings', 'voices', 'folders', 'meetings']) loaded.delete(k);
  for (const [id, n] of loaded) { const note = cleanNote(id, n); if (note) notes.set(id, note); else damaged.push(id); }
  unlocked = true; touched = Date.now();
  document.body.className = '';
  route();
  if (damaged.length) toast(`${damaged.length} saved ${damaged.length === 1 ? 'item' : 'items'} could not be read. The rest opened normally.`);
};

// ---------- notebook (list) ----------

const freshFilter = () => ({ from: '', to: '', person: '', folder: '', color: '' });
let query = '', filter = freshFilter(), onlyFav = false, home = '#/', lastList = '#/', inFolder = ''; // inFolder: the folder being looked at
const monthOpen = new Map(); // which month stacks were opened or closed by hand
/** A button that drops down a list. The browser closes it on Escape or a tap elsewhere. */
const dropdown = (id, trigger, kids) => {
  trigger.setAttribute('popovertarget', id);
  const place = () => { list.style.top = trigger.getBoundingClientRect().bottom + 6 + 'px'; };
  const list = h('div', { id, popover: 'auto', className: 'dropdown', onbeforetoggle: place, onclick: (e) => e.target.closest('button') && list.hidePopover() }, kids);
  return [trigger, list];
};
const menu = () => {
  const item = (name, label, go) => button([icon(name), label], go);
  return h('nav', {}, dropdown('menu', h('button', { type: 'button', className: 'round', 'aria-label': 'Menu' }, icon('menu')),
    [item('folder', 'Folders', () => (location.hash = '#/folders')), item('calendar', 'Calendar', () => (location.hash = '#/calendar')), item('voice', 'Voices', () => (location.hash = '#/voices')), item('gear', 'Settings', () => (location.hash = '#/settings')), item('lock', 'Lock', () => lock())]));
};
const viewMenu = (refresh) => {
  const trigger = h('button', { type: 'button', className: 'plain' }, 'View');
  const choice = (key, value, label) => { const b = button([icon('check'), label], () => { settings[key] = value; saveSettings(); list.querySelectorAll('[data-key=' + key + ']').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); refresh(); }, { 'data-key': key, 'aria-pressed': String(settings[key] === value) }); return b; };
  const [, list] = dropdown('view', trigger, [h('p', {}, 'Stack by'), choice('stack', 'day', 'Day'), choice('stack', 'month', 'Month'), h('p', {}, 'Show'), choice('show', 'full', 'Full details'), choice('show', 'titles', 'Titles only')]);
  return [trigger, list];
};
const segments = (label, options, value, pick) => {
  const row = h('div', { className: 'segments', role: 'group', 'aria-label': label }, options.map(([v, t]) => button(t, () => { [...row.children].forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === v))); pick(v); }, { 'aria-pressed': String(v === value) })));
  return row;
};
const showList = () => {
  const folder = folders.get(inFolder);
  if (folder) plate.replaceChildren(h('nav', {}, iconButton('back', 'Back to folders', () => (location.hash = '#/folders'))), h('div', { className: 'end' }, iconButton('more', `Options for ${folder.name}`, () => folderSheet(folder, showList))));
  else plate.replaceChildren(h('h1', {}, 'Conversations'), menu());
  const results = h('div', { id: 'results' }), count = h('p', { className: 'hint', role: 'status' });
  const refresh = () => {
    const found = search(all(), query, { ...filter, folder: inFolder || filter.folder, fav: onlyFav });
    const active = Object.values(filter).filter(Boolean).length;
    toggle.textContent = active ? `Filters (${active})` : 'Filters';
    count.textContent = query || active ? `${found.length} ${found.length === 1 ? 'conversation' : 'conversations'} found` : '';
    results.className = (settings.stack === 'month' ? 'byMonth' : 'byDay') + (settings.show === 'titles' ? ' titles' : '');
    results.replaceChildren(...(settings.stack === 'month' ? stackMonths(found, query || active || onlyFav) : stackDays(found)));
    if (folder && !found.length && !query && !active && !onlyFav) return results.replaceChildren(h('div', { className: 'empty' }, h('p', {}, 'Nothing is filed here yet. Add conversations you already have, or tap Record and the new one goes straight in.')));
    if (onlyFav && notes.size && !found.length && !query && !active) results.replaceChildren(h('div', { className: 'empty' }, h('h2', {}, 'No favourites yet'), h('p', {}, 'Tap the heart on a conversation, or beside any part of a transcript, to find it here.')));
    else if (notes.size && !found.length) results.replaceChildren(h('div', { className: 'empty' }, h('p', {}, onlyFav ? 'Only favourites are being searched. ' : '', 'Try fewer words, or part of a name.'),
      h('div', {}, button('Show everything', () => { query = ''; filter = freshFilter(); onlyFav = false; showList(); }, { className: 'secondary' }))));
    if (!notes.size) results.replaceChildren(h('div', { className: 'empty' }, h('h2', {}, 'Your notebook is empty'),
      h('p', {}, 'Tap Record and set the phone between you, or import a recording you already have. The words appear here a few seconds after they are spoken.'),
      settings.voices && !owner() ? h('div', {}, button('Teach it my voice', () => enrollSheet(null, true), { className: 'secondary' })) : '',
      h('p', { className: 'hint' }, 'Many places require everyone’s permission before a conversation is recorded, so ask first.')));
  };
  const set = (k) => (e) => { filter[k] = e.target.value; refresh(); };
  const colors = [...new Set(all().flatMap((n) => [n.color, ...n.segs.map((s) => s.color)]).filter(Boolean))];
  const colorName = (c) => Object.keys(SWATCHES).find((k) => SWATCHES[k] === c) || c;
  const toggle = button('Filters', () => { panel.hidden = !panel.hidden; toggle.setAttribute('aria-expanded', String(!panel.hidden)); }, { className: 'plain', 'aria-expanded': String(Object.values(filter).some(Boolean)), 'aria-controls': 'filters' });
  const box = h('input', { type: 'search', value: query, placeholder: 'Words, names, a date or a time', 'aria-label': 'Search conversations', enterKeyHint: 'search', autocomplete: 'off', oninput: () => { query = box.value; refresh(); } });
  const panel = h('div', { id: 'filters', hidden: !Object.values(filter).some(Boolean), className: 'grid two' },
      field('From', h('input', { type: 'date', value: filter.from, onchange: set('from') })), field('To', h('input', { type: 'date', value: filter.to, onchange: set('to') })),
      field('Person', select(filter.person, [['', 'Anyone'], ...people().map((p) => [p, p])], set('person'))),
      folder ? '' : field('Folder', select(filter.folder, [['', 'All folders'], ...folderGroups().flatMap(([, list]) => list.map((f) => [f.id, f.name]))], set('folder'))),
      field('Color', select(filter.color, [['', 'Any color'], ...colors.map((c) => [c, colorName(c)])], set('color'))),
      button('Clear filters', () => { filter = freshFilter(); showList(); }, { className: 'secondary' }));
  page.replaceChildren(...(folder ? [h('div', { className: 'folderHead' }, h('div', {}, h('h1', {}, folder.name), h('p', { className: 'hint' }, folder.kind)), button([icon('plus'), 'Add'], () => fillSheet(folder), { className: 'secondary', 'aria-label': 'Add conversations' }))] : []),
    h('div', { className: 'search' }, icon('search'), box),
    h('div', { className: 'viewRow' }, segments('Which conversations', [[false, 'All'], [true, 'Favourites']], onlyFav, (v) => { onlyFav = v; refresh(); }), toggle, viewMenu(refresh)),
    panel, count, results);
  refresh();
};
const bunch = (found, keyOf) => { const out = new Map(); for (const n of found) { const k = keyOf(n); out.has(k) ? out.get(k).push(n) : out.set(k, [n]); } return [...out]; };
const keyOfNote = (n) => dayKey(n.startedAt, n.tz);
/** Newest day first, but each day reads from morning to evening. */
const byDay = (found) => bunch(found, keyOfNote).map(([key, list]) => [key, list.reverse()]);
const stackDays = (found) => byDay(found).map(([key, list]) => h('section', { className: 'dayStack' }, h('h2', { className: 'month', css: { '--day': DAYS[weekday(key)] } }, longDay(key), list.length > 1 && ` (${list.length})`), h('ul', { className: 'cards' }, list.map((n) => h('li', {}, card(n))))));
const stackMonths = (found, openAll) => bunch(found, (n) => keyOfNote(n).slice(0, 7)).map(([key, list], i) => {
  const box = h('details', { open: !!openAll || (monthOpen.get(key) ?? !i) },
    h('summary', { className: 'month', onclick: () => openAll || monthOpen.set(key, !box.open) }, h('h2', {}, monthText(list[0].startedAt, list[0].tz)), h('span', { className: 'count' }, String(list.length))),
    h('ul', { className: 'cards' }, byDay(list).flatMap(([, day]) => day).map((n) => h('li', {}, card(n)))));
  return box;
});
/** Names the time zone only when it is not the phone's own. */
const awayZone = (at, tz) => (zoneText(at, tz) === zoneText(at, deviceZone()) ? '' : ' ' + zoneText(at, tz));
const card = (n) => {
  const line = matchLine(n, query), liked = n.segs.filter((s) => s.color).length;
  const inOther = foldersOf(n).filter((name) => name !== folders.get(inFolder)?.name && !peopleOf(n).includes(name)); // no need to repeat the folder being looked at, or a person already named
  const [dayName, day] = dayParts(n.startedAt, n.tz), full = settings.show !== 'titles' || line >= 0;
  const el = h('a', { className: 'card', href: '#/c/' + n.id },
    h('span', { className: 'date', 'aria-hidden': 'true' }, h('b', {}, day), dayName),
    h('span', { className: 'title' }, nameOf(n), n.color ? ['\u00a0', h('span', { className: 'flag' })] : '', n.fav ? [icon('heart'), h('span', { className: 'unseen' }, ' (favourite)')] : ''),
    full && h('span', { className: 'when at' }, h('span', { className: 'day' }, dateText(n.startedAt, n.tz) + ', '), timeText(n.startedAt, n.tz), awayZone(n.startedAt, n.tz)),
    full && (peopleOf(n).length || inOther.length) ? h('span', { className: 'when' }, [peopleOf(n).length && 'With ' + peopleOf(n).join(', '), inOther.length && 'in ' + inOther.join(', ')].filter(Boolean).join(', ')) : '',
    onlyFav && liked ? h('span', { className: 'when' }, `${liked} favourite ${liked === 1 ? 'part' : 'parts'}`) : '',
    line >= 0 ? h('span', { className: 'snippet' }, marked(n.segs[line].text)) : ''); // only a search shows words, to explain the match
  paint(el, n.color);
  return el;
};
const marked = (text) => {
  const q = query.trim(), at = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (at < 0) return [text];
  const from = Math.max(0, at - 50);
  return [(from ? '…' : '') + text.slice(from, at), h('mark', {}, text.slice(at, at + q.length)), text.slice(at + q.length, at + q.length + 110)];
};

// ---------- folders ----------

const KINDS = ['Events', 'People', 'Companies', 'Projects'];
/** [group, folders] pairs: the usual groups first, then the user's own, each A to Z. */
const folderGroups = () => {
  const kinds = [...new Set([...KINDS, ...[...folders.values()].map((f) => f.kind).sort((a, b) => a.localeCompare(b))])];
  return kinds.map((kind) => [kind, [...folders.values()].filter((f) => f.kind === kind).sort((a, b) => a.name.localeCompare(b.name))]).filter(([, list]) => list.length);
};
const setFiled = (note, id, on) => { note.folders = (note.folders || []).filter((x) => x !== id); if (on) note.folders.push(id); saveSoon(note); };
const showFolders = () => {
  plate.replaceChildren(h('nav', {}, iconButton('back', 'Back to notebook', () => (location.hash = '#/'))));
  const count = (f) => all().filter((n) => n.folders?.includes(f.id)).length;
  page.replaceChildren(h('h1', {}, 'Folders'), h('p', { className: 'hint' }, 'Group conversations by event, person, company or anything else. One conversation can be in several folders.'),
    h('div', { className: 'actions' }, button('New folder', () => folderSheet(null, (f) => { if (f) location.hash = '#/f/' + f.id; }), { className: 'primary' })),
    ...folderGroups().map(([kind, list]) => h('section', { className: 'folderGroup' }, h('h2', {}, kind), h('ul', { className: 'people' }, list.map((f) => h('li', {},
      h('a', { href: '#/f/' + f.id }, h('span', { className: 'title' }, f.name), h('span', { className: 'hint' }, `${count(f)} ${count(f) === 1 ? 'conversation' : 'conversations'}`)),
      iconButton('more', `Options for ${f.name}`, () => folderSheet(f, showFolders))))))));
};
/** Makes a folder, or changes one. `done` gets the folder, or nothing if it was deleted or never made. */
const folderSheet = (f, done) => {
  const name = h('input', { value: f?.name || '', required: true, maxLength: 60, autocomplete: 'off' });
  const kinds = [...new Set([...KINDS, ...folderGroups().map(([k]) => k)])];
  const kind = select(f?.kind || KINDS[0], [...kinds.map((k) => [k, k]), ['', 'New group']], () => { own.hidden = !!kind.value; if (!kind.value) own.querySelector('input').focus(); });
  const own = field('Name of the group', h('input', { maxLength: 40, autocomplete: 'off', placeholder: 'For example, Cities' }));
  own.hidden = true;
  openSheet(h('h2', {}, f ? 'Edit folder' : 'New folder'), form(f ? 'Save' : 'Create folder', [field('Folder name', name), field('Group', kind), own], async () => {
    const typed = kind.value || own.querySelector('input').value.trim(), group = kinds.find((k) => k.toLowerCase() === typed.toLowerCase()) || typed, title = name.value.trim();
    if (!title) throw new Error('Give the folder a name.');
    if (!group) throw new Error('Give the new group a name.');
    if ([...folders.values()].some((x) => x !== f && x.kind === group && x.name.toLowerCase() === title.toLowerCase())) throw new Error(`${group} already has a folder with that name.`);
    const folder = Object.assign(f || { id: crypto.randomUUID() }, { name: title, kind: group });
    folders.set(folder.id, folder); await saveFolders(); closeSheet(); done(folder);
  }), f ? button('Delete folder', () => {
    if (!confirm(`Delete the folder “${f.name}”? The conversations in it are kept.`)) return;
    for (const n of all()) if (n.folders?.includes(f.id)) setFiled(n, f.id, false);
    folders.delete(f.id); saveFolders(); closeSheet();
    if (inFolder) location.hash = '#/folders'; else done();
  }, { className: 'danger' }) : '', button('Cancel', () => { closeSheet(); if (!f) done(); }, { className: 'quiet' }));
  if (!f) name.focus();
};
const tick = (label, checked, pick) => { const box = h('input', { type: 'checkbox', checked, onchange: () => pick(box.checked) }); return h('label', { className: 'check' }, box, label); };
/** Which folders is this conversation in? */
const fileSheet = (note, changed) => openSheet(h('h2', {}, 'Folders'), folders.size ? '' : h('p', { className: 'hint' }, 'Make a folder for an event, person or company, and this conversation goes in it.'),
  ...folderGroups().map(([kind, list]) => h('div', { role: 'group', 'aria-label': kind }, h('p', { className: 'fieldname' }, kind), list.map((f) => tick(f.name, !!note.folders?.includes(f.id), (on) => { setFiled(note, f.id, on); changed(); })))),
  button('New folder', () => folderSheet(null, (f) => { if (f) { setFiled(note, f.id, true); changed(); } fileSheet(note, changed); }), { className: 'secondary' }), button('Done', closeSheet, { className: 'primary' }));
/** Files many conversations into one folder, for example a whole conference day. */
const fillSheet = (folder) => {
  const list = h('div', { role: 'group', 'aria-label': 'Conversations' });
  const find = h('input', { type: 'search', placeholder: 'Words, names or a date', 'aria-label': 'Find conversations', autocomplete: 'off', oninput: () => draw() });
  const draw = () => { const found = search(all(), find.value); list.replaceChildren(...(found.length ? found.map((n) => tick(h('span', {}, nameOf(n), h('small', {}, `${dateText(n.startedAt, n.tz)}, ${timeText(n.startedAt, n.tz)}`)), !!n.folders?.includes(folder.id), (on) => { setFiled(n, folder.id, on); showList(); })) : [h('p', { className: 'hint' }, 'No conversations found.')])); };
  draw();
  openSheet(h('h2', {}, `Add to ${folder.name}`), find, list, button('Done', closeSheet, { className: 'primary stay' }));
};

// ---------- one conversation ----------

let shown = null; // the open conversation's live hooks
const editable = (el, oninput) => {
  try { el.contentEditable = 'plaintext-only'; } catch { el.contentEditable = 'true'; }
  el.addEventListener('input', () => oninput(el.innerText.replace(/\n+$/, '')));
  return el;
};
const swatches = (current, choose) => {
  const pick = (c) => { choose(c); row.replaceWith(swatches(c, choose)); };
  const custom = h('input', { type: 'color', value: current || COLORS.Gold, 'aria-label': 'Custom color', onchange: () => pick(custom.value) });
  const row = h('div', { className: 'swatches', role: 'group', 'aria-label': 'Color' },
    button('None', () => pick(''), { 'aria-pressed': String(!current), className: 'none' }),
    Object.entries(SWATCHES).map(([name, c]) => button('', () => pick(c), { className: 'swatch', css: { '--c': c }, 'aria-label': name, title: name, 'aria-pressed': String(c === current) })), custom);
  return row;
};
const zones = (() => { let list; return () => (list ||= [...new Set([deviceZone(), 'UTC', ...(Intl.supportedValuesOf?.('timeZone') || [])])]); })();

const showNote = (note) => {
  const changed = () => saveSoon(note);
  const bind = (key, props = {}) => h(['notes', 'title'].includes(key) ? 'textarea' : 'input', { value: note[key], autocomplete: 'off', oninput: (e) => { note[key] = e.target.value; changed(); }, ...props });
  plate.replaceChildren(h('nav', {}, iconButton('back', 'Back', () => (location.hash = home))));

  // Transcript lines
  const lines = h('ol', { className: 'lines' }), live = h('p', { className: 'live' }), hint = h('p', { className: 'hint' });
  const clockOf = (seg) => clockText(note.startedAt + seg.t * 1000, note.tz);
  const line = (seg) => {
    const time = button(clockOf(seg), () => lineSheet(seg, li), { className: 'time', 'aria-label': `Options for the line at ${clockOf(seg)}` });
    const text = editable(h('p', { role: 'textbox', 'aria-multiline': 'true', 'aria-label': `Line at ${clockOf(seg)}` }, seg.text), (t) => {
      seg.was ??= seg.text; seg.text = t.replace(/\u00a0/g, ' ');
      if (seg.text === seg.was) delete seg.was; // back to what was heard
      star(); changed();
    });
    const star = () => { text.classList.toggle('edited', seg.was != null); text.setAttribute('aria-label', `Line at ${clockOf(seg)}${seg.was != null ? ', edited' : ''}`); };
    star();
    text.addEventListener('blur', () => about());
    const who = button('', () => speakerSheet(note, seg.who, seg), { className: 'who' });
    const like = iconButton('heart', `Favourite the part at ${clockOf(seg)}`, () => li.mark(seg.color ? '' : COLORS.Gold));
    like.classList.add('like');
    const li = h('li', {}, time, h('div', { className: 'words' }, who, text), like);
    li.seg = seg; li.who = who;
    li.edit = () => { text.focus(); getSelection().selectAllChildren(text); getSelection().collapseToEnd(); };
    li.restore = () => { seg.text = text.textContent = seg.was; delete seg.was; star(); about(); changed(); };
    const show = () => { paint(li, seg.color); like.setAttribute('aria-pressed', String(!!seg.color)); };
    li.mark = (color) => { seg.color = color; show(); changed(); label(); }; // a colored line is a favourite, and the other way round
    show();
    return li;
  };
  const speakers = h('div', { className: 'speakers' });
  const summaryText = editable(h('p', { className: 'read', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Summary' }), (t) => { note.summary = t.trim(); changed(); });
  summaryText.addEventListener('blur', () => about());
  const summaryBox = h('section', { hidden: true }, h('h2', {}, 'Summary'), summaryText, h('p', { className: 'hint' }, 'Key remarks, picked on this phone. Tap to edit; clear it to start over.'));
  /** The summary waits until recording and transcribing are finished. */
  const about = () => {
    if (document.activeElement === summaryText) return;
    const text = rec?.note === note || busyFor(note) ? '' : summarize(note);
    summaryText.textContent = text; summaryBox.hidden = !text;
  };
  const likes = h('div', { className: 'likes' });
  let onlyLiked = false;
  const label = () => { // a name shows only where the speaker changes
    about();
    const liked = note.segs.filter((s) => s.color).length;
    onlyLiked &&= liked > 0;
    likes.replaceChildren(...(liked ? [segments('Which parts', [[false, 'Everything'], [true, `Favourite parts (${liked})`]], onlyLiked, (v) => { onlyLiked = v; label(); })] : []));
    let before = null;
    for (const li of lines.children) {
      const { who } = li.seg, name = speakerName(who) || (!li.seg.text.startsWith('[') && note.segs.some((s) => s.who) ? 'Unknown' : ''); // never let it pass for the previous speaker
      if ((li.hidden = onlyLiked && !li.seg.color)) continue;
      li.who.textContent = name; li.who.hidden = !name || who === before; li.who.setAttribute('aria-label', `Speaker: ${name}. Change`);
      li.classList.toggle('me', !!voices.get(who)?.me); li.classList.toggle('turn', who !== before);
      li.style.setProperty('--who', speakerColor(note, who)); before = who;
    }
    const talk = talkTime(note), main = talk[0]?.who;
    speakers.replaceChildren(...(talk.length ? [h('p', { className: 'hint' }, `Main speaker: ${speakerName(main)}${voices.get(main)?.me ? ' (you)' : ''}. Percentages show each person’s share of the talking.`),
      h('div', { className: 'chips' }, talk.map(({ who, share }) => button([h('span', { className: 'dot', css: { '--who': speakerColor(note, who) } }), `${speakerName(who)} ${Math.round(share * 100)}%`], () => speakerSheet(note, who), { className: 'chipButton' }))),
      !owner() && main.startsWith('?') && rec?.note !== note ? h('div', { className: 'ask' }, h('p', {}, `${speakerName(main)} talks the most here. Is that you?`), button('Yes, add my name', () => speakerSheet(note, main, null, true), { className: 'secondary' })) : ''] : []));
  };
  const lineSheet = (seg, li) => openSheet(h('h2', {}, `Line at ${clockOf(seg)}`),
    seg.was != null ? h('p', { className: 'read' }, `First written as: “${seg.was}”`) : '',
    h('div', { className: 'actions' }, button('Edit words', () => { closeSheet(); li.edit(); }, { className: 'primary' }), seg.was != null ? button('Undo edits', () => { li.restore(); closeSheet(); }, { className: 'secondary' }) : ''),
    h('p', { className: 'hint' }, 'Favourite color. None removes it from your favourites.'), swatches(seg.color, li.mark),
    button(seg.who ? `Speaker: ${speakerName(seg.who)}` : 'Set speaker', () => speakerSheet(note, seg.who, seg), { className: 'secondary' }),
    note.audio && rec?.note !== note ? button('Play from here', () => { closeSheet(); playFrom(seg.t); }, { className: 'secondary' }) : '',
    button('Delete line', () => { if (!confirm('Delete this line?')) return; note.segs.splice(note.segs.indexOf(seg), 1); li.remove(); label(); changed(); closeSheet(); }, { className: 'danger' }),
    button('Done', closeSheet, { className: 'primary' }));
  const drawLines = () => { lines.replaceChildren(...note.segs.map(line)); label(); setHint(); };
  const setHint = () => { hint.textContent = note.segs.length ? 'Tap words to correct them, a name to change it, or a time for more options. A ★ marks lines you edited.' : rec?.note === note ? 'Words will appear here a few seconds after they are spoken.' : 'Nothing has been transcribed yet.'; };

  // Date, time and zone. The moment is stored once; the zone only changes how it is shown.
  const when = h('input', { type: 'datetime-local', value: toLocalInput(note.startedAt, note.tz), onchange: () => { const ms = fromLocalInput(when.value, note.tz); if (ms == null) return (when.value = toLocalInput(note.startedAt, note.tz)); note.startedAt = ms + (note.startedAt % 60_000); changed(); /* the field has no seconds, so keep them */ drawLines(); heading(); } });
  const zone = select(note.tz, (zones().includes(note.tz) ? zones() : [note.tz, ...zones()]).map((z) => [z, z.replaceAll('_', ' ')]), () => { note.tz = zone.value; when.value = toLocalInput(note.startedAt, note.tz); changed(); drawLines(); heading(); });
  const stamp = h('p', { className: 'when' });
  const heading = () => { stamp.textContent = `${dateText(note.startedAt, note.tz)}, ${timeText(note.startedAt, note.tz)} ${zoneText(note.startedAt, note.tz)}`; };
  const title = bind('title', { className: 'titleInput', rows: 1, placeholder: 'Untitled conversation', 'aria-label': 'Title', onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); title.blur(); } } });
  const fitTitle = () => { title.style.height = 'auto'; title.style.height = title.scrollHeight + 1 + 'px'; };
  title.addEventListener('input', fitTitle);
  const head = h('section', { className: 'head' }, title, stamp);
  paint(head, note.color); heading();

  // Audio
  let player, url;
  const audioBox = h('div', { className: 'audio' });
  const loadPlayer = async () => {
    if (player) return player;
    url = URL.createObjectURL(await vault.loadAudio(note.id, note.audio));
    player = h('audio', { controls: true, src: url });
    await new Promise((ok, no) => { player.onloadedmetadata = ok; player.onerror = () => no(new Error('unplayable')); });
    if (player.duration === Infinity) await new Promise((ok) => { player.ondurationchange = ok; setTimeout(ok, 3000); player.currentTime = 1e9; }); // recordings carry no length until read to the end
    player.currentTime = 0;
    audioBox.replaceChildren(player);
    return player;
  };
  const playFrom = async (t) => { try { const p = await loadPlayer(); p.currentTime = Math.max(0, Math.min(t, p.duration || t) - 0.3); await p.play(); } catch (e) { player = null; console.error(e); toast('This audio could not be played here. You can still export it.'); } };
  const refreshAudio = () => audioBox.replaceChildren(...(note.audio && rec?.note !== note ? [button('Play recording', () => playFrom(0), { className: 'secondary' })] : []));
  refreshAudio();

  const audioFile = async () => new File([await vault.loadAudio(note.id, note.audio)], fileName(note, /webm/.test(note.audio) ? 'webm' : /ogg/.test(note.audio) ? 'ogg' : /mpeg|mp3/.test(note.audio) ? 'mp3' : /wav/.test(note.audio) ? 'wav' : 'm4a'), { type: note.audio.split(';')[0] });
  const asFile = () => textFile(noteText(note), fileName(note, 'txt'));
  /** Opens a draft in the phone's own app; very long transcripts go as a file instead. */
  const draft = async (link) => {
    const body = encodeURIComponent(noteText(note));
    if (body.length < 6000) return h('a', { href: link + body }).click();
    toast('This transcript is too long for a draft, so it goes as a file. Choose your app, or attach the saved file.');
    await deliver(asFile(), 'share');
  };
  const shareSheet = () => {
    const then = (act) => () => { closeSheet(); act(); };
    const app = (name, label, act) => button([h('span', {}, icon(name)), label], then(act));
    openSheet(h('h2', {}, nameOf(note)), h('div', { className: 'shareApps' },
      app('message', 'Message', () => draft('sms:?&body=')),
      app('mail', 'Email', () => draft(`mailto:${encodeURIComponent(settings.email)}?subject=${encodeURIComponent(nameOf(note))}&body=`)),
      app('more', 'More apps', () => deliver(asFile(), 'share'))),
      h('div', { className: 'rows' },
        button('Copy text', then(() => navigator.clipboard.writeText(noteText(note)).then(() => toast('Copied.'), () => toast('This browser did not allow copying.')))),
        button('Save as text', then(() => deliver(asFile()))),
        note.audio && rec?.note !== note ? button('Save audio', then(async () => { try { await deliver(await audioFile(), 'share'); } catch (e) { console.error(e); toast('The saved audio could not be opened.'); } })) : ''),
      h('p', { className: 'hint' }, 'Copies that leave the app are no longer encrypted.'), button('Cancel', closeSheet, { className: 'secondary' }));
  };
  const trashSheet = () => openSheet(h('h2', {}, 'Delete this conversation?'), h('p', {}, `“${nameOf(note)}” and its audio will be erased from this phone. This cannot be undone.`),
    button('Delete conversation', async () => { closeSheet(); notes.delete(note.id); dirty.delete(note); await saving; await vault.remove(note.id); location.hash = home; toast('Deleted.'); }, { className: 'delete' }), button('Cancel', closeSheet, { className: 'secondary' }));
  const filed = button('', () => fileSheet(note, showFiled), { className: 'secondary filed' });
  const showFiled = () => { filed.textContent = foldersOf(note).join(', ') || 'Choose folders'; filed.setAttribute('aria-label', `Folders: ${filed.textContent}`); };
  showFiled();
  const tools = () => {
    const heart = iconButton('heart', 'Favourite', () => { note.fav = !note.fav; heart.setAttribute('aria-pressed', String(note.fav)); changed(); });
    heart.setAttribute('aria-pressed', String(!!note.fav));
    return h('div', { className: 'tools', role: 'group', 'aria-label': 'This conversation' }, iconButton('share', 'Share', shareSheet), iconButton('folder', 'Folders', () => fileSheet(note, showFiled)), heart, iconButton('trash', 'Delete', trashSheet));
  };
  const again = async () => {
    if (note.segs.length && !confirm('Replace the current transcript, including your edits and favourite parts, with a new one made from the audio?')) return;
    try { const blob = await vault.loadAudio(note.id, note.audio); note.segs = []; note.summary = ''; drawLines(); changed(); await transcribeFile(note, blob); } catch (e) { console.error(e); toast('The saved audio could not be opened.'); }
  };
  const datalist = (id, values) => h('datalist', { id }, values.map((value) => h('option', { value })));
  const notRecording = (act) => () => (rec?.note === note ? toast('Stop recording first.') : act());

  page.replaceChildren(head,
    h('details', {}, h('summary', {}, 'Details'), h('div', { className: 'grid' },
      field('With', bind('people', { list: 'people', placeholder: 'Names, separated by commas' }), 'Recognized voices are added for you.'), field('Folders', filed),
      field('Date and time', when), field('Time zone', zone), datalist('people', people())),
      h('p', { className: 'fieldname' }, 'Conversation color'), swatches(note.color, (c) => { note.color = c; paint(head, c); changed(); }),
      note.audio || rec?.note === note ? button('Transcribe again', notRecording(() => note.audio && again()), { className: 'secondary' }) : ''),
    h('details', { open: !!note.notes && rec?.note !== note }, h('summary', {}, 'Notes'), bind('notes', { rows: 3, placeholder: 'Anything to remember', 'aria-label': 'My notes' })),
    summaryBox, h('section', {}, h('h2', {}, 'Transcript'), audioBox, speakers, hint, likes, lines, live));
  shown = {
    note, tools, refreshAudio, label, about, setHint, leave: () => url && URL.revokeObjectURL(url),
    insert: (seg, at) => {
      const follow = lines.getBoundingClientRect().bottom < innerHeight + 40;
      const li = line(seg);
      lines.insertBefore(li, lines.children[at] || null); label(); live.textContent = ''; setHint();
      if (follow && rec?.note === note && !page.contains(document.activeElement)) li.scrollIntoView({ block: 'end' });
    },
    preview: (text) => { live.textContent = text; },
  };
  drawLines(); fitTitle();
  const hit = matchLine(note, query);
  if (hit >= 0) { lines.children[hit].classList.add('hit'); lines.children[hit].scrollIntoView({ block: 'center' }); }
};

// ---------- calendar ----------

const locale = new Intl.Locale(navigator.language), firstDay = ((locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay ?? 7) % 7;
const endOf = (m) => m.at + m.length * 60_000;
let calMonth, calDay;
const showCalendar = () => {
  plate.replaceChildren(h('nav', {}, iconButton('back', 'Back to notebook', () => (location.hash = '#/'))));
  const today = dayKey(Date.now(), deviceZone());
  calDay ||= today; calMonth ||= today.slice(0, 7);
  const recorded = new Map(bunch(search(all(), ''), keyOfNote)), planned = new Map(bunch([...meetings].sort((a, b) => a.at - b.at), (m) => dayKey(m.at, m.tz)));
  const show = (month, day = calDay, focus) => { calMonth = month; calDay = day; showCalendar(); page.querySelector(focus)?.focus({ preventScroll: true }); };
  const names = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2026, 1, 1 + ((i + firstDay) % 7)))); // February 1, 2026 was a Sunday
  const cell = (key) => {
    if (!key) return h('span');
    const r = recorded.get(key) || [], p = planned.get(key) || [], marks = [...r.map((n) => h('i', { css: { '--mark': n.color || 'var(--soft)' } })), ...p.map((m) => h('i', { className: 'planned', css: { '--mark': m.color || 'var(--soft)' } }))];
    return h('button', { type: 'button', className: 'cell' + (key === today ? ' today' : ''), 'data-key': key, 'aria-pressed': String(key === calDay), onclick: () => show(calMonth, key, `[data-key="${key}"]`),
      'aria-label': [longDay(key), r.length && `${r.length} recorded`, p.length && `${p.length} scheduled`].filter(Boolean).join(', ') },
    h('b', {}, String(+key.slice(8))), marks.length > 3 ? h('small', {}, String(marks.length)) : h('span', { className: 'marks' }, marks));
  };
  const r = recorded.get(calDay) || [], p = planned.get(calDay) || [], next = meetings.filter((m) => endOf(m) > Date.now()).sort((a, b) => a.at - b.at);
  plate.append(button('Today', () => show(today.slice(0, 7), today, '.today'), { className: 'quiet' }));
  page.replaceChildren(
    h('div', { className: 'monthBar' }, h('h1', {}, monthText(Date.parse(calMonth + '-15T12:00Z'), 'UTC')),
      iconButton('back', 'Previous month', () => show(moveMonth(calMonth, -1), undefined, '[aria-label="Previous month"]')), iconButton('next', 'Next month', () => show(moveMonth(calMonth, 1), undefined, '[aria-label="Next month"]'))),
    h('div', { className: 'calendar' }, names.map((d) => h('span', { className: 'dayName', 'aria-hidden': 'true' }, d.toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' }))), monthDays(calMonth, firstDay).map(cell)),
    h('p', { className: 'hint key' }, h('span', {}, h('i'), 'Recorded'), h('span', {}, h('i', { className: 'planned' }), 'Scheduled'), h('span', {}, h('small', {}, '4+'), 'Total on a busy day')),
    h('section', {}, h('div', { className: 'dayBar' }, h('div', {}, h('h2', {}, longDay(calDay)), h('p', { className: 'hint' }, [r.length && `${r.length} recorded`, p.length && `${p.length} scheduled`].filter(Boolean).join(', ') || 'Nothing on this day.')),
      button([icon('plus'), 'Schedule'], () => meetingSheet(), { className: 'secondary withIcon', 'aria-label': 'Schedule a meeting' })),
      h('ul', { className: 'agenda' }, [...r.map((n) => [n.startedAt, slot(n)]), ...p.map((m) => [m.at, slot(m, true)])].sort((a, b) => a[0] - b[0]).map(([, row]) => h('li', {}, row)))),
    h('section', {}, h('h2', {}, 'Upcoming meetings'), next.length ? h('ul', { className: 'cards upcoming' }, next.map((m) => h('li', {}, meetingCard(m)))) : h('p', { className: 'hint' }, 'No meetings scheduled. Pick a day, then choose Schedule.')));
};
/** One line per entry, so a conference day with a dozen or more still scans quickly. */
const slot = (x, planned) => {
  const at = planned ? x.at : x.startedAt;
  const kids = [h('span', { className: 'when' }, timeText(at, x.tz), awayZone(at, x.tz)), h('span', { className: 'marks' }, h('i', { className: planned ? 'planned' : '', css: { '--mark': x.color || 'var(--soft)' } })),
    h('span', { className: 'title' }, planned ? x.title : nameOf(x), ...(x.fav ? [icon('heart'), h('span', { className: 'unseen' }, ' (favourite)')] : []), planned && h('span', { className: 'unseen' }, ' (scheduled)'))];
  return planned ? button(kids, () => meetingSheet(x), { className: 'slot' }) : h('a', { className: 'slot', href: '#/c/' + x.id }, kids);
};
const meetingCard = (m) => {
  const el = button([h('span', { className: 'title' }, m.title, ...(m.color ? ['\u00a0', h('span', { className: 'flag' })] : [])),
    h('span', { className: 'when' }, `${dateText(m.at, m.tz)}, ${timeText(m.at, m.tz)} to ${timeText(endOf(m), m.tz)}${awayZone(m.at, m.tz)}`),
    m.people ? h('span', { className: 'when' }, 'With ' + m.people) : ''], () => meetingSheet(m), { className: 'card' });
  paint(el, m.color);
  return el;
};
const meetingSheet = (m) => {
  const today = dayKey(Date.now(), deviceZone()), soon = toLocalInput(Date.now() + 3600_000, deviceZone()).slice(0, 13) + ':00';
  const start = m ? toLocalInput(m.at, m.tz) : calDay > today ? calDay + 'T09:00' : soon;
  let color = m?.color || '';
  const title = h('input', { value: m?.title || '', required: true, maxLength: 120, autocomplete: 'off' }), who = h('input', { value: m?.people || '', autocomplete: 'off', placeholder: 'Names, separated by commas' });
  const when = h('input', { type: 'datetime-local', value: start, required: true }), zone = select(m?.tz || deviceZone(), (zones().includes(m?.tz || deviceZone()) ? zones() : [m.tz, ...zones()]).map((z) => [z, z.replaceAll('_', ' ')]));
  const long = select(String(m?.length || 60), [['15', '15 minutes'], ['30', '30 minutes'], ['45', '45 minutes'], ['60', '1 hour'], ['90', '1½ hours'], ['120', '2 hours'], ['240', '4 hours'], ['480', 'All day (8 hours)']]);
  const about = h('textarea', { value: m?.notes || '', rows: 2, placeholder: 'Agenda or anything to remember' });
  const refresh = () => { closeSheet(); if (location.hash === '#/calendar') showCalendar(); };
  openSheet(h('h2', {}, m ? 'Meeting' : 'Schedule a meeting'),
    m ? h('div', { className: 'actions' }, button([icon('mic'), 'Record now'], () => { if (rec) return toast('Stop the current recording first.'); closeSheet(); startRecording(m); }, { className: 'primary withIcon' }),
      button([icon('calendar'), 'Add to calendar'], () => deliver(textFile(calendarFile(m), `${m.title.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'meeting'}.ics`, 'text/calendar'), 'share'), { className: 'secondary withIcon' })) : '',
    m ? h('p', { className: 'hint' }, 'This app cannot remind you while it is closed. Your phone’s calendar can, 15 minutes before, but the copy there is not encrypted.') : '',
    form(m ? 'Save changes' : 'Schedule', [field('Title', title), field('With', who), field('Date and time', when), h('div', { className: 'grid two' }, field('Length', long), field('Time zone', zone)),
      h('div', { className: 'field' }, h('p', { className: 'fieldname' }, 'Color'), swatches(color, (c) => { color = c; })), field('Notes', about)], async () => {
      const at = fromLocalInput(when.value, zone.value);
      if (at == null || !title.value.trim()) throw new Error('Add a title, a date and a time.');
      const made = { id: m?.id || crypto.randomUUID(), title: title.value.trim(), people: who.value.trim(), at, tz: zone.value, length: +long.value, color, notes: about.value.trim() };
      meetings = [...meetings.filter((x) => x.id !== made.id), made];
      await saveMeetings();
      calDay = dayKey(at, made.tz); calMonth = calDay.slice(0, 7); refresh();
    }),
    m ? button('Delete meeting', () => { if (!confirm(`Delete "${m.title}"?`)) return; meetings = meetings.filter((x) => x.id !== m.id); saveMeetings(); refresh(); }, { className: 'danger' }) : '', button('Cancel', closeSheet, { className: 'quiet' }));
};

// ---------- voices ----------

const speakerColor = (note, who) => {
  const all = [...new Set(note.segs.map((s) => s.who).filter(Boolean))],
    shades = Object.values(SWATCHES).filter((c) => distance(c, look.accent) > 70); // never confusable with the owner's color
  return voices.get(who)?.me ? look.accent : shades[(all.filter((w) => !voices.get(w)?.me).indexOf(who) * 3 + 1) % shades.length];
};
const afterVoiceChange = async () => {
  for (const n of all()) if (reidentify(n)) saveSoon(n);
  await saveVoices();
  shown?.label();
  if (location.hash === '#/voices') showVoices();
};
const makeVoice = (name, me) => {
  const voice = { id: crypto.randomUUID(), name, me, prints: [] };
  if (me) for (const v of voices.values()) v.me = false;
  voices.set(voice.id, voice);
  return voice;
};
const nameInput = (value = '') => h('input', { value, required: true, maxLength: 60, autocomplete: 'off', placeholder: 'Name' });

/** Say who a line, or everyone sharing a label, really is. The app learns the voice from those lines. */
const speakerSheet = (note, who, seg, me = false) => {
  const same = note.segs.filter((s) => s.who === who), current = speakerName(who);
  const scope = select(who.startsWith('?') || !seg ? 'all' : 'one', [['all', `Every line by ${current} in this conversation`], ['one', 'Only this line']]);
  const assign = async (voice) => {
    const segs = who && (!seg || scope.value === 'all') ? same : [seg];
    for (const v of voices.values()) if (v !== voice) v.prints = v.prints.filter((p) => !segs.some((s) => s.vec === p)); // unlearn a mistake
    for (const s of segs) { s.who = voice.id; s.fixed = true; }
    learn(voice, segs); saveSoon(note);
    closeSheet(); await afterVoiceChange();
    toast(voice.prints.length ? `Got it. ${voice.name} will be recognized from now on.` : `Labeled as ${voice.name}. There was not enough speech to learn the voice; add a sample under Voices.`);
  };
  const name = nameInput(), mine = h('input', { type: 'checkbox', checked: me });
  const others = [...voices.values()].filter((v) => v.id !== who);
  openSheet(h('h2', {}, me ? 'Add your name' : current ? `Who is ${current}?` : 'Who is speaking?'),
    who && seg ? field('Change', scope) : '',
    others.length ? h('div', { className: 'chips' }, others.map((v) => button(v.name, () => assign(v), { className: 'chipButton' }))) : '',
    form(me ? 'Save my name' : 'Save new person', [field(others.length ? 'Or someone new' : 'Name', name), owner() ? '' : h('label', { className: 'check' }, mine, 'This is me')], () => assign(makeVoice(name.value.trim(), mine.checked))),
    button('Cancel', closeSheet, { className: 'quiet' }));
};

const learnFrom = async (voice, clips) => {
  const parts = clips.flatMap((c) => Array.from({ length: Math.ceil(c.length / 80000) }, (_, i) => c.slice(i * 80000, (i + 1) * 80000))).filter((c) => c.length >= 24000).slice(0, 8);
  if (!parts.length) throw new Error('Not enough clear speech was heard. Move closer to the phone and try again.');
  const prints = (await Promise.all(parts.map(askPrint))).filter(Boolean);
  if (!prints.length) throw new Error('The voice model could not be loaded. Check your connection, then try again.');
  voice.prints = [...prints.map(encode), ...voice.prints].slice(0, 12);
};
/** Teach a voice before any conversation, by talking for 15 seconds or from an audio file. */
const enrollSheet = (existing, me = false) => {
  if (rec) return toast('Stop recording first.');
  const name = nameInput(existing?.name), say = h('p', { role: 'status', className: 'fieldname' }), file = h('input', { type: 'file', accept: 'audio/*,video/mp4,.m4a,.mp3,.wav', hidden: true });
  let mic, open = true;
  const stop = () => { mic?.close(); mic = null; };
  sheet.addEventListener('close', () => { open = false; stop(); }, { once: true });
  const finish = async (clips) => {
    say.textContent = 'Learning the voice. The first time also downloads the voice model.';
    try {
      const draft = { prints: existing ? existing.prints : [] };
      await learnFrom(draft, clips);
      if (!open) return;
      const voice = existing || makeVoice(name.value.trim(), me);
      voice.prints = draft.prints;
      closeSheet(); await afterVoiceChange(); toast(`${voice.name} will be recognized from now on.`);
    } finally { say.textContent = ''; }
  };
  const listen = async () => {
    const clips = [], chunker = new Chunker((c) => clips.push(c));
    try { mic = await openMic((f) => chunker.push(f)); } catch (e) { throw new Error(micProblem(e)); }
    for (let left = 15; left > 0 && open; left--) { say.textContent = `Listening. Keep talking for ${left} more ${left === 1 ? 'second' : 'seconds'}.`; await new Promise((r) => setTimeout(r, 1000)); }
    stop(); chunker.flush();
    if (open) await finish(clips);
  };
  const go = form('Start listening', [existing ? '' : field(me ? 'Your name' : 'Their name', name),
    h('p', { className: 'read' }, 'Read this aloud, or just chat: “The morning was bright and quiet. We walked along the water, talked about old friends, and stopped twice for coffee before the rain finally came.”'), say], listen);
  file.onchange = async () => {
    const f = file.files[0]; file.value = '';
    if (!f || !go.reportValidity()) return;
    const error = go.querySelector('.error'); error.textContent = '';
    try { const clips = []; await splitFile(f, (c) => clips.push(c)).catch(() => { throw new Error('This phone cannot read that audio file.'); }); await finish(clips); } catch (e) { error.textContent = e.message; }
  };
  openSheet(h('h2', {}, existing ? `Add a sample of ${existing.name}` : me ? 'Teach it your voice' : 'Teach it someone’s voice'), go,
    button('Use an audio file instead', () => go.reportValidity() && file.click(), { className: 'secondary' }), file,
    me ? '' : h('p', { className: 'hint' }, 'Ask first. Some places treat a saved voice as biometric data that needs consent.'),
    button('Cancel', closeSheet, { className: 'quiet' }));
};
const renameSheet = (voice) => {
  const name = nameInput(voice.name), mine = h('input', { type: 'checkbox', checked: voice.me });
  openSheet(h('h2', {}, 'Edit name'), form('Save', [field('Name', name), h('label', { className: 'check' }, mine, 'This is me')], async () => {
    if (mine.checked) for (const v of voices.values()) v.me = false;
    voice.name = name.value.trim(); voice.me = mine.checked; closeSheet(); await afterVoiceChange();
  }), button('Cancel', closeSheet, { className: 'quiet' }));
};
const forget = async (voice) => {
  if (!confirm(`Forget how ${voice.name} sounds? Their name stays on past conversations, but they will not be recognized again.`)) return;
  voice.prints = [];
  for (const n of all()) { const theirs = n.segs.filter((s) => s.who === voice.id); for (const s of theirs) { s.vec = ''; s.fixed = true; } if (theirs.length) saveSoon(n); }
  if (!all().some((n) => n.segs.some((s) => s.who === voice.id))) voices.delete(voice.id);
  await afterVoiceChange();
};
const voiceSheet = (v) => {
  const then = (act) => () => { closeSheet(); act(v); };
  openSheet(h('h2', {}, v.name), h('div', { className: 'rows' }, button('Edit name', then(renameSheet)), button('Add a voice sample', then(enrollSheet)), v.prints.length ? button('Forget voice', then(forget)) : ''), button('Cancel', closeSheet, { className: 'secondary' }));
};
const showVoices = () => {
  plate.replaceChildren(h('nav', {}, iconButton('back', 'Back to notebook', () => (location.hash = '#/'))));
  const list = [...voices.values()].sort((a, b) => b.me - a.me || a.name.localeCompare(b.name));
  page.replaceChildren(h('h1', {}, 'Voices'),
    h('p', { className: 'hint' }, 'People saved here are named automatically when they speak. Voices are encrypted and never leave this phone.'),
    settings.voices ? '' : h('p', { className: 'error' }, 'Recognition is off. Turn it on in Settings, under Transcription.'),
    h('div', { className: 'actions' }, owner() ? '' : button('Teach it my voice', () => enrollSheet(null, true), { className: 'primary' }), button('Add another person', () => enrollSheet(null), { className: owner() ? 'primary' : 'secondary' })),
    list.length ? h('ul', { className: 'people' }, list.map((v) => h('li', {}, h('h2', {}, v.name + (v.me ? ' (you)' : '')),
      h('p', { className: 'hint' }, v.prints.length ? `${v.prints.length} voice ${v.prints.length === 1 ? 'sample' : 'samples'}` : 'Name only, voice not saved'),
      iconButton('more', `Options for ${v.name}`, () => voiceSheet(v)))))
      : h('p', {}, 'You can also name people after a conversation: open it and tap Speaker 1, Speaker 2 and so on.'));
};

// ---------- settings ----------

let colorsOpen = false;
const showSettings = () => {
  plate.replaceChildren(h('nav', {}, iconButton('back', 'Back to notebook', () => (location.hash = '#/'))));
  const paperKey = isDark() ? 'paperDark' : 'paperLight';
  const color = (label, key, value) => field(label, h('input', { type: 'color', value, oninput: (e) => { look[key] = e.target.value; applyLook(); } }));
  const change = (next) => { Object.assign(look, next); applyLook(); showSettings(); };
  const accuracyNote = h('p', { className: 'hint', role: 'status' });
  const explain = () => { accuracyNote.textContent = settings.accuracy === 'high' ? 'Fewer mistakes, but slower. Best on a computer or a newer phone; on others, words may arrive well after they are spoken. Downloads about 280 MB once.' : 'Quickest, and works on most phones. Downloads about 110 MB once.'; };
  const chooseAccuracy = (choice) => {
    if (choice === settings.accuracy && !prepared) return explain();
    settings.accuracy = choice; saveSettings(); explain();
    if (choice !== 'high') { prepared = null; return; }
    const about = accuracyNote.textContent;
    prepared = (state) => { accuracyNote.textContent = `${about} ${state}`; };
    prepared('Getting it ready.'); startWorker(); worker.postMessage({ prepare: true, accuracy: choice }); // now, not at the start of a meeting
  };
  explain();
  const useDictation = (on) => { settings.engine = on ? 'phone' : 'private'; dictate.checked = on; saveSettings(); };
  const dictate = h('input', { type: 'checkbox', checked: settings.engine === 'phone', onchange: () => {
    if (!dictate.checked) return useDictation(false);
    dictate.checked = false; // stays off unless the warning is accepted
    openSheet(h('h2', {}, 'Phone dictation is not private'), h('p', {}, 'Everything said while recording may be sent to Apple, Google or your phone’s maker to be turned into text. That includes the other people in the conversation.'),
      h('p', {}, 'No audio is saved, and voices are not recognized. Do not use it for anything confidential.'),
      button('Stay private', closeSheet, { className: 'primary' }), button('Turn on anyway', () => { useDictation(true); closeSheet(); }, { className: 'danger' }));
  } });
  const keep = h('input', { type: 'checkbox', checked: settings.keepAudio, onchange: () => { settings.keepAudio = keep.checked; saveSettings(); } });
  const tell = h('input', { type: 'checkbox', checked: settings.voices, onchange: () => { settings.voices = tell.checked; saveSettings(); } });
  const email = h('input', { type: 'email', value: settings.email, autocomplete: 'email', placeholder: 'you@example.com', onchange: () => { settings.email = email.value.trim(); saveSettings(); } });
  const restore = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => { const f = restore.files[0]; restore.value = ''; f && restoreSheet(f); } });
  page.replaceChildren(h('h1', {}, 'Settings'),
    h('section', {}, h('h2', {}, 'Appearance'), h('p', { className: 'fieldname' }, 'Layout style'),
      h('div', { className: 'styles', role: 'group', 'aria-label': 'Layout style' }, Object.entries(STYLES).map(([id, [name, about]]) =>
        button([h('span', { className: 'thumb', 'aria-hidden': 'true', 'data-style': id, css: { '--c': styleColors(id).cover, '--a': styleColors(id).accent } }, 'Aa'), h('span', {}, h('strong', {}, name), h('small', {}, about))], () => change({ style: id, ...(wearing(styleColors(look.style)) ? styleColors(id) : {}) }), { 'aria-pressed': String(look.style === id), 'data-pick': id }))),
      segments('Light or dark', [['auto', 'Match phone'], ['light', 'Light'], ['dark', 'Dark']], look.mode, (mode) => change({ mode })),
      h('details', { open: colorsOpen, ontoggle: (e) => { colorsOpen = e.target.open; } }, h('summary', {}, 'Colors'), h('div', { className: 'looks', role: 'group', 'aria-label': 'Color sets' }, Object.entries(LOOKS).map(([name, set]) =>
        button([h('span', { className: 'chip', css: { '--c': set.cover, '--a': set.accent, '--p': set.paperLight } }), name], () => change(set), { 'aria-pressed': String(wearing(set)) }))),
      h('div', { className: 'grid three' }, color('Main', 'cover', look.cover), color('Accent', 'accent', look.accent), color(isDark() ? 'Page (dark)' : 'Page (light)', paperKey, pal.paper)),
      h('p', { className: 'hint' }, 'Pick any colors you like. Text adjusts itself to stay readable.'),
      button('Reset colors', () => change(styleColors(look.style)), { className: 'secondary' }))),
    h('section', {}, h('h2', {}, 'Transcription'),
      h('p', { className: 'hint' }, 'Speech is turned into text on this phone and never sent anywhere. It understands English.'),
      h('p', { className: 'fieldname' }, 'Accuracy'),
      segments('Accuracy', [['standard', 'Standard'], ['high', 'High accuracy']], settings.accuracy, chooseAccuracy), accuracyNote,
      h('label', { className: 'check' }, keep, 'Keep encrypted audio with private transcripts'),
      h('label', { className: 'check' }, tell, 'Recognize who is speaking'), 
      Dictation ? [h('label', { className: 'check' }, dictate, 'Use phone dictation instead'), h('p', { className: 'hint' }, 'Faster, but not private: other companies may process what is said.')] : ''),
    h('section', {}, h('h2', {}, 'Email'), field('My email address', email, 'Filled in for you when you share a conversation by email.')),
    h('section', {}, h('h2', {}, 'Copies'),
      h('p', { className: 'hint' }, 'Your notebook exists only on this phone. Deleting the app or clearing browser data deletes it, so save a backup now and then. Backups hold transcripts and notes, not audio, and open with your current passcode.'),
      h('div', { className: 'rows' }, button('Save encrypted backup', async () => { await flush(); deliver(textFile(await vault.backup(), `notebook-backup-${toLocalInput(Date.now(), deviceZone()).slice(0, 10)}.json`, 'application/json')); }),
        button('Restore a backup', () => restore.click()),
        button('Save everything as text', () => deliver(textFile(search(all(), '').map(noteText).join('\n' + '-'.repeat(40) + '\n\n'), 'notebook-conversations.txt')))), restore),
    h('section', {}, h('h2', {}, 'Privacy'), h('p', { className: 'hint' }, 'The notebook locks after five minutes without use, except while recording.'),
      h('div', { className: 'rows' }, button('Change passcode', passSheet), button('Erase everything', notWhileRecording(eraseAll)))),
    standalone ? '' : h('section', {}, h('h2', {}, 'Home screen'), installHint()));
};
const notWhileRecording = (act) => () => (rec ? toast('Stop recording first.') : act());
const passSheet = () => {
  const old = passInput('current'), a = passInput('new'), b = passInput('new');
  openSheet(h('h2', {}, 'Change passcode'), form('Change passcode', [field('Current passcode', old), field('New passcode', a, 'At least 10 characters. Three or four unrelated words work well.'), field('New passcode again', b)], async () => {
    if (a.value !== b.value) throw new Error('The two new passcodes do not match.');
    if (vault.weakness(a.value)) throw new Error(vault.weakness(a.value));
    await vault.changePasscode(old.value, a.value); closeSheet(); toast('Passcode changed. Older backups still open with the old one.');
  }), button('Cancel', closeSheet, { className: 'quiet' }));
};
const restoreSheet = (file) => {
  const pass = passInput('current');
  openSheet(h('h2', {}, 'Restore a backup'), form('Restore', field('Passcode used for this backup', pass), async () => {
    let entries;
    try { entries = await vault.readBackup(await file.text(), pass.value); } catch (e) { throw e.name === 'OperationError' ? e : new Error('That file is not a notebook backup.'); }
    let added = 0;
    for (const [id, saved] of entries) {
      let note = saved;
      if (id === 'voices') { for (const v of cleanVoices(note)) if (!voices.has(v.id)) voices.set(v.id, { ...v, me: v.me && !owner() }); await saveVoices(); continue; }
      if (id === 'folders') { for (const f of cleanFolders(note)) if (!folders.has(f.id)) folders.set(f.id, f); await saveFolders(); continue; }
      if (id === 'meetings') { meetings.push(...cleanMeetings(note).filter((m) => !meetings.some((x) => x.id === m.id))); await saveMeetings(); continue; }
      if (id === 'settings' || !(note = cleanNote(id, saved)) || (notes.has(id) && notes.get(id).updated >= note.updated)) continue; // never overwrite newer work
      if (!(await vault.hasAudio(id))) note.audio = '';
      await vault.saveJson(id, note); notes.set(id, note); added++;
    }
    closeSheet(); toast(`${added} ${added === 1 ? 'conversation' : 'conversations'} restored.`);
  }), button('Cancel', closeSheet, { className: 'quiet' }));
};

// ---------- start ----------

const route = () => {
  if (!unlocked) return;
  if (sheet.open) closeSheet();
  shown?.leave(); shown = null;
  const note = notes.get(location.hash.match(/^#\/c\/(.+)$/)?.[1]);
  const folder = location.hash.match(/^#\/f\/(.+)$/)?.[1];
  inFolder = folders.has(folder) ? folder : '';
  document.body.dataset.view = note ? 'note' : ['#/settings', '#/voices', '#/folders', '#/calendar'].includes(location.hash) ? 'settings' : 'list';
  if (['', '#/', '#/calendar'].includes(location.hash) || inFolder) home = location.hash || '#/';
  if (home !== '#/calendar' && home !== lastList) { lastList = home; query = ''; filter = freshFilter(); onlyFav = false; } // a search belongs to the list it was typed in
  scrollTo(0, 0);
  if (note) showNote(note); else if (location.hash === '#/settings') showSettings(); else if (location.hash === '#/voices') showVoices(); else if (location.hash === '#/folders') showFolders(); else if (location.hash === '#/calendar') showCalendar(); else showList();
  renderBar();
};
addEventListener('hashchange', () => { route(); page.focus({ preventScroll: true }); });
darkQuery.addEventListener('change', () => { applyLook(); route(); });
applyLook();
if (!window.isSecureContext || !crypto.subtle || !window.indexedDB) plate.replaceChildren(h('div', { className: 'label' }, h('h1', {}, 'Notebook'), h('p', {}, 'This browser cannot store notes securely. Open the app over https in an up-to-date browser, outside private browsing.')));
else vault.open(() => { erased = true; location.reload(); }).then(showLock).catch((e) => { console.error(e); plate.replaceChildren(h('div', { className: 'label' }, h('h1', {}, 'Notebook'), h('p', {}, 'The notebook could not be opened. Leave private browsing, free some storage, then try again.'))); });
navigator.serviceWorker?.register('sw.js').catch(console.error);
/** Several processor cores are allowed only once sw.js serves the page, so the very first visit reloads itself, before anything is typed. */
const seal = () => {
  const tries = +sessionStorage.getItem('sealed'); // twice at most: once more if an older sw.js was still in charge
  if (self !== top || window.crossOriginIsolated || unlocked || !navigator.serviceWorker?.controller || tries >= 2 || [...document.querySelectorAll('input')].some((i) => i.value)) return;
  sessionStorage.setItem('sealed', tries + 1); location.reload();
};
seal(); navigator.serviceWorker?.addEventListener('controllerchange', seal);
