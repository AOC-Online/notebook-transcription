// Microphone capture and splitting speech into phrases.
export const FRAME = 1600; // 100 ms at 16 kHz, the rate the speech model expects
const rmsOf = (f) => { let s = 0; for (const v of f) s += v * v; return Math.sqrt(s / f.length); };
const join = (frames) => { const out = new Float32Array(frames.length * FRAME); frames.forEach((f, i) => out.set(f, i * FRAME)); return out; };

/** The part of a clip from the first spoken frame to the last, without the silence around it. */
export const spoken = (samples) => {
  const levels = []; for (let i = 0; i < samples.length; i += FRAME) levels.push(rmsOf(samples.subarray(i, i + FRAME)));
  const over = levels.reduce((a, b) => Math.max(a, b), 0) * 0.08, loud = (l) => l > over;
  const from = Math.max(0, levels.findIndex(loud)), to = levels.findLastIndex(loud) + 1 || levels.length;
  return { from: from * FRAME, clip: samples.slice(from * FRAME, to * FRAME) };
};

/** Cuts a stream of frames at pauses. Never longer than 15 s, so text keeps arriving. */
export class Chunker {
  constructor(emit) { this.emit = emit; this.floor = 0.004; this.count = 0; this.reset([], []); }
  reset(frames, levels) { this.frames = frames; this.levels = levels; this.speech = 0; this.quiet = 0; }
  push(frame) {
    const level = rmsOf(frame);
    this.count++;
    this.floor = Math.min(level, this.floor * 1.01, 0.02) || 1e-5;
    this.frames.push(frame); this.levels.push(level);
    if (level > Math.max(0.003, this.floor * 2.5)) { this.speech++; this.quiet = 0; } else this.quiet++;
    if (!this.speech) { if (this.frames.length > 3) { this.frames.shift(); this.levels.shift(); } } // short lead-in
    else if (this.quiet >= 7) this.cut(this.frames.length);
    else if (this.frames.length >= 150) {
      let at = this.levels.length - 30; // split at the quietest moment of the last 3 s, not mid-word
      for (let i = at; i < this.levels.length; i++) if (this.levels[i] < this.levels[at]) at = i;
      this.cut(at);
    }
    return level;
  }
  cut(at) {
    const start = this.count - this.frames.length, head = this.frames.slice(0, at), spoke = this.speech;
    const frames = this.frames.slice(at), levels = this.levels.slice(at);
    this.reset(frames, levels);
    this.speech = levels.filter((l) => l > Math.max(0.003, this.floor * 2.5)).length;
    if (spoke >= 2 && head.length) { const clip = join(head); this.emit(clip, start / 10 + spoken(clip).from / 16000); } // timed from the first sound, not the pause before it
  }
  flush() { if (this.frames.length) this.cut(this.frames.length); }
  /** The phrase still being spoken, for a live preview. */
  peek() { return this.speech >= 8 ? join(this.frames) : null; }
}

export const openMic = async (onFrame) => {
  // Noise suppression is off because it removes detail the speech model needs; the model copes with noise better itself.
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, noiseSuppression: false, autoGainControl: true, echoCancellation: false } });
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  try {
    await ctx.audioWorklet.addModule(new URL('./capture-worklet.js', import.meta.url));
    const node = new AudioWorkletNode(ctx, 'capture');
    node.port.onmessage = (e) => onFrame(e.data);
    ctx.createMediaStreamSource(stream).connect(node).connect(ctx.destination); // outputs silence; keeps the graph running
    await ctx.resume();
  } catch (e) { stream.getTracks().forEach((t) => t.stop()); ctx.close(); throw e; }
  return { stream, resume: () => ctx.state !== 'running' && ctx.resume(), close: () => { stream.getTracks().forEach((t) => t.stop()); return ctx.close(); } };
};

/** Decode any audio file the phone understands to 16 kHz mono, then hand it over phrase by phrase. */
export const splitFile = async (blob, emit) => {
  // shortcut: decodes the whole file into memory (about 230 MB per stereo hour), stream it if people import multi-hour files
  const audio = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await blob.arrayBuffer());
  const mono = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) { const d = audio.getChannelData(c); for (let i = 0; i < d.length; i++) mono[i] += d[i] / audio.numberOfChannels; }
  const chunker = new Chunker(emit);
  for (let i = 0; i < mono.length; i += FRAME) { const f = new Float32Array(FRAME); f.set(mono.subarray(i, i + FRAME)); chunker.push(f); }
  chunker.flush();
  return audio.duration;
};
