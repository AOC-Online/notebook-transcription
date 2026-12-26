// Runs the speech and voice models in the background, entirely on this phone.
// The page's security policy only allows it to load files from the app's own address.
import { spoken } from './audio.js';
// A second lock beside the policy in sw.js: the speech library cannot reach any other address.
const openFetch = fetch;
// GitHub refuses files over 100 MB, so fetch-engine.sh cuts this one in two. It is put back together here, unchanged.
const SPLIT = 'whisper-small.en/onnx/decoder_model_merged_quantized.onnx';
const joined = async (url, how) => {
  const parts = await Promise.all([0, 1].map((n) => openFetch(`${url}.part${n}`, how))), bad = parts.find((p) => !p.ok);
  if (bad) return bad;
  const { readable, writable } = new TransformStream(), size = parts.reduce((sum, p) => sum + Number(p.headers.get('content-length')), 0);
  (async () => { for (const p of parts) await p.body.pipeTo(writable, { preventClose: true }); await writable.close(); })().catch((e) => writable.abort(e).catch(() => {}));
  return new Response(readable, { headers: size ? { 'content-length': size } : {} });
};
self.fetch = async (what, how) => {
  const { origin, href } = new URL(what.url ?? what, location.href);
  if (origin !== location.origin) throw new TypeError('Blocked: outside address');
  return href.endsWith(SPLIT) ? joined(href, how) : openFetch(what, how);
};
for (const way of ['XMLHttpRequest', 'WebSocket', 'WebTransport', 'EventSource']) self[way] = undefined;
const base = new URL('./engine/', import.meta.url).href;
const MODELS = { standard: ['whisper-base.en', 79_700_000], high: ['whisper-small.en', 251_800_000] }; // name, download size
let ready, current, voiceReady;
/** How many cores to use. A trial helper goes first, because where helpers are blocked the engine would wait for them forever. */
const cores = async () => {
  if (!self.crossOriginIsolated) return 1;
  const helper = new Worker(import.meta.url, { type: 'module', name: 'trial' });
  const works = await new Promise((ok) => { helper.onmessage = () => ok(true); helper.onerror = () => ok(false); setTimeout(ok, 4000, false); });
  helper.terminate();
  return works ? Math.max(1, Math.min(4, Math.ceil((navigator.hardwareConcurrency || 1) / 2))) : 1;
};
if (self.name === 'trial') postMessage('works');
let threads;
const library = async () => {
  const lib = await import(base + 'transformers.min.js'), { env } = lib;
  Object.assign(env, { allowRemoteModels: false, allowLocalModels: true, useBrowserCache: false, localModelPath: base + 'models/' });
  env.backends.onnx.wasm.wasmPaths = base;
  env.backends.onnx.wasm.numThreads = await (threads ??= cores());
  return lib;
};
const load = async (accuracy) => {
  const { pipeline } = await library(), files = {}, [name, size] = MODELS[accuracy];
  return pipeline('automatic-speech-recognition', name, {
    dtype: 'q8', device: 'wasm',
    progress_callback: (p) => {
      if (p.status !== 'progress' || !p.total) return;
      files[p.file] = p.loaded;
      postMessage({ progress: Math.min(1, Object.values(files).reduce((a, b) => a + b, 0) / size) });
    },
  });
};
const loadVoice = async () => {
  const { AutoModel, AutoProcessor } = await library(), id = 'wespeaker';
  const [model, prepare] = await Promise.all([AutoModel.from_pretrained(id, { dtype: 'q8', device: 'wasm' }), AutoProcessor.from_pretrained(id)]);
  return async (samples) => Float32Array.from(Object.values(await model(await prepare(samples)))[0].data);
};
/** Recognising a voice is a bonus: if it fails, the words must still get through. */
const voiceprint = async (samples) => {
  // Silence spoils the print of a short reply, so only the speech counts, repeated if there is little of it.
  const { clip } = spoken(samples);
  if (clip.length < 4800) return null; // under 0.3 s says too little about a voice
  if (clip.length < 12800) samples = Float32Array.from({ length: 25600 }, (_, i) => clip[i % clip.length]); else samples = clip;
  try { return await (await (voiceReady ??= loadVoice()))(samples); } catch (e) { voiceReady = undefined; console.error('Voice recognition failed:', e); return null; }
};
/** The chosen speech model. Changing the choice lets go of the other one, which would crowd a phone's memory. */
const model = async (accuracy) => {
  if (current !== accuracy) { const old = ready; ready = undefined; current = accuracy; await old?.then((p) => p.dispose(), () => {}); }
  return (ready ??= load(accuracy).then((p) => { postMessage({ loaded: true }); return p; }));
};
let queue = Promise.resolve();
onmessage = ({ data: { id, samples, voice, words, accuracy = 'standard', prepare } }) => {
  queue = queue.then(async () => {
    try {
      if (prepare) return await model(accuracy).then(() => postMessage({ prepared: true }));
      if (!words) return postMessage({ id, vec: await voiceprint(samples) });
      const { text } = await (await model(accuracy))(samples);
      const vec = voice ? await voiceprint(samples) : null;
      // The model labels non-speech like "[BLANK_AUDIO]" or "(music)"; that is not something anyone said.
      postMessage({ id, vec, text: text.replace(/[[(][^\])]*[\])]/g, '').trim() });
    } catch (e) { ready = undefined; postMessage({ id, prepared: prepare ? false : undefined, error: String(e?.message || e) }); }
  });
};
