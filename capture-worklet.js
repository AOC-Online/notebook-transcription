// Brings the microphone down to 16 kHz and posts 100 ms frames.
// Sound above 8 kHz must be filtered out first, or the hiss of s, t and f folds back into the speech and garbles it.
const TAPS = 96;
registerProcessor('capture', class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000; this.phase = 0; this.out = new Float32Array(1600); this.n = 0;
    const cut = 7200 / Math.max(sampleRate, 16000), mid = (TAPS - 1) / 2; // a windowed-sinc low-pass
    const taps = Array.from({ length: TAPS }, (_, i) => 2 * cut * (Math.sin(2 * Math.PI * cut * (i - mid)) / (2 * Math.PI * cut * (i - mid))) * (0.42 - 0.5 * Math.cos((2 * Math.PI * i) / (TAPS - 1)) + 0.08 * Math.cos((4 * Math.PI * i) / (TAPS - 1))));
    const sum = taps.reduce((a, b) => a + b, 0);
    this.taps = Float32Array.from(taps, (v) => v / sum);
    this.ring = new Float32Array(TAPS * 2); this.at = 0; // every sample is stored twice, so the last TAPS are always in one piece
  }
  process([input]) {
    for (const v of input[0] || []) {
      this.ring[this.at] = this.ring[this.at + TAPS] = v;
      this.at = (this.at + 1) % TAPS;
      this.phase++;
      if (this.phase < this.ratio) continue;
      let y = 0;
      for (let i = 0; i < TAPS; i++) y += this.ring[this.at + i] * this.taps[i];
      while (this.phase >= this.ratio) {
        this.phase -= this.ratio;
        this.out[this.n++] = y;
        if (this.n === 1600) { this.port.postMessage(this.out, [this.out.buffer]); this.out = new Float32Array(1600); this.n = 0; }
      }
    }
    return true;
  }
});
