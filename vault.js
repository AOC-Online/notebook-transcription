// Encrypted storage. Everything is AES-256-GCM encrypted before it touches the disk.
// A random data key encrypts records; the passcode only unlocks that key, so changing it is instant.
const ITERATIONS = 600_000; // OWASP guidance for PBKDF2-SHA256
const enc = new TextEncoder(), dec = new TextDecoder();
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
let db, key;

const wait = (req) => new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });
/** Resolves only when the write is committed, so "saved" means saved. */
const write = (store, fn) => new Promise((ok, no) => {
  const tx = db.transaction(store, 'readwrite');
  tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => no(tx.error);
  fn(tx.objectStore(store));
});
const read = (store, fn) => wait(fn(db.transaction(store).objectStore(store)));

const passKey = async (pass, salt) => crypto.subtle.deriveKey(
  { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS },
  await crypto.subtle.importKey('raw', enc.encode(pass.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']),
  { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
const importKey = (raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);

// The record id is authenticated too, so stored records cannot be swapped around.
export const seal = async (k, id, bytes) => {
  const iv = random(12);
  return { iv, data: new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(id) }, k, bytes)) };
};
export const unseal = (k, id, { iv, data }) => crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(id) }, k, data);

export const wrap = async (pass, raw) => { const salt = random(16); return { salt, ...(await seal(await passKey(pass, salt), 'key', raw)) }; };
/** Throws if the passcode is wrong. */
export const unwrap = async (pass, w) => new Uint8Array(await unseal(await passKey(pass, w.salt), 'key', w));

/** Why a new passcode is too easy to guess, or '' if it is fine. Someone holding a stolen copy can try thousands every second. */
export const weakness = (pass) => {
  const letters = pass.toLowerCase().replace(/[^a-z]/g, '');
  if (pass.length < 10) return 'Use at least 10 characters.';
  if (/^[\d\W_]+$/.test(pass) && !/[^\x00-\x7f]/.test(pass)) return 'Numbers alone are too easy to guess. Add some words.';
  if (new Set(pass.toLowerCase()).size < 5 || letters && /^(password|passcode|passphrase|notebook|qwerty|qwertyuiop|asdfghjkl|abcdefghij|letmein|iloveyou|welcome|admin|administrator)*$/.test(letters)) return 'That is one of the first things someone would try. Use three or four unrelated words.';
  return '';
};

/** `replaced` runs if another window erases the notebook. */
export const open = async (replaced = () => {}) => {
  const req = indexedDB.open('endpaper', 1);
  req.onupgradeneeded = () => ['meta', 'notes', 'audio'].forEach((s) => req.result.createObjectStore(s));
  db = await wait(req);
  db.onversionchange = () => { db.close(); replaced(); }; // otherwise an open window would hold up the erasing
  return !!(await read('meta', (s) => s.get('key')));
};
export const create = async (pass) => {
  const raw = random(32), wrapped = await wrap(pass, raw);
  await write('meta', (s) => s.add(wrapped, 'key')); // add, not put: never replace an existing key
  key = await importKey(raw);
};
export const unlock = async (pass) => { key = await importKey(await unwrap(pass, await read('meta', (s) => s.get('key')))); };
export const changePasscode = async (oldPass, newPass) => {
  const wrapped = await wrap(newPass, await unwrap(oldPass, await read('meta', (s) => s.get('key'))));
  await write('meta', (s) => s.put(wrapped, 'key'));
};

export const save = async (store, id, bytes) => { const rec = await seal(key, id, bytes); await write(store, (s) => s.put(rec, id)); };
export const saveJson = (id, value) => save('notes', id, enc.encode(JSON.stringify(value)));
/** Returns readable records plus the ids of any that failed, rather than hiding damage. */
export const loadNotes = async () => {
  const [ids, recs] = await Promise.all([read('notes', (s) => s.getAllKeys()), read('notes', (s) => s.getAll())]);
  const notes = [], damaged = [];
  await Promise.all(ids.map(async (id, i) => {
    try { notes.push([id, JSON.parse(dec.decode(await unseal(key, id, recs[i])))]); } catch { damaged.push(id); }
  }));
  return { notes: new Map(notes), damaged };
};
const audioRange = (id) => IDBKeyRange.bound(id + ':', id + ':\uffff');
export const audioId = (id, n) => `${id}:${String(n).padStart(6, '0')}`;
export const hasAudio = async (id) => (await read('audio', (s) => s.count(audioRange(id)))) > 0;
export const loadAudio = async (id, mime) => {
  const ids = await read('audio', (s) => s.getAllKeys(audioRange(id))), parts = [];
  for (const k of ids) parts.push(await unseal(key, k, await read('audio', (s) => s.get(k))));
  return new Blob(parts, { type: mime });
};
export const removeAudio = (id) => write('audio', (s) => s.delete(audioRange(id)));
export const remove = async (id) => { await removeAudio(id); await write('notes', (s) => s.delete(id)); };
export const eraseEverything = async (blocked) => { db.close(); const req = indexedDB.deleteDatabase('endpaper'); req.onblocked = blocked; await wait(req); };

// Backups stay encrypted with the passcode in force when they were made.
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const backup = async () => {
  const w = await read('meta', (s) => s.get('key'));
  const [ids, recs] = await Promise.all([read('notes', (s) => s.getAllKeys()), read('notes', (s) => s.getAll())]);
  return JSON.stringify({ app: 'endpaper', version: 1, key: { salt: b64(w.salt), iv: b64(w.iv), data: b64(w.data) },
    notes: ids.map((id, i) => ({ id, iv: b64(recs[i].iv), data: b64(recs[i].data) })) });
};
export const readBackup = async (text, pass) => {
  const f = JSON.parse(text);
  if (f.app !== 'endpaper' || f.version !== 1) throw new SyntaxError('Not a backup');
  const u = ({ salt, iv, data }) => ({ salt: salt && unb64(salt), iv: unb64(iv), data: unb64(data) });
  const k = await importKey(await unwrap(pass, u(f.key)));
  return Promise.all(f.notes.map(async (n) => [n.id, JSON.parse(dec.decode(await unseal(k, n.id, u(n))))]));
};
