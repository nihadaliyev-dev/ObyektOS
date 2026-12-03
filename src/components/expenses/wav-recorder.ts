/**
 * Microphone → 16 kHz mono 16-bit WAV in the browser.
 *
 * Why not MediaRecorder: Chrome only records WebM/Opus, which Whisper accepts but Gemini does not
 * list as a supported audio type. PCM WAV works with both providers and every browser.
 * 16 kHz mono is what speech models use internally; 2 minutes ≈ 3.8 MB.
 */
export const TARGET_SAMPLE_RATE = 16_000;
export const MAX_RECORDING_SECONDS = 120;

/** Linear-interpolation resampler (input rate → 16 kHz). Good enough for speech. */
export function downsample(input: Float32Array, inputRate: number, outputRate = TARGET_SAMPLE_RATE): Float32Array {
  if (inputRate === outputRate) return input;
  const ratio = inputRate / outputRate;
  const length = Math.floor(input.length / ratio);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const pos = i * ratio;
    const left = Math.floor(pos);
    const right = Math.min(left + 1, input.length - 1);
    const frac = pos - left;
    out[i] = input[left]! * (1 - frac) + input[right]! * frac;
  }
  return out;
}

/** RIFF/WAVE container around 16-bit little-endian PCM. */
export function encodeWav(samples: Float32Array, sampleRate = TARGET_SAMPLE_RATE): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]!));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buffer;
}

function concat(chunks: Float32Array[]): Float32Array {
  const out = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

export class WavRecorder {
  private stream: MediaStream | null = null;
  private context: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private chunks: Float32Array[] = [];

  /** @param onLevel peak level 0..1 per audio block, for a live meter. */
  async start(onLevel?: (level: number) => void): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    // Use the device's native rate (Firefox refuses to mix rates) and resample on stop.
    this.context = new AudioContext();
    const source = this.context.createMediaStreamSource(this.stream);
    // ScriptProcessorNode is deprecated but universally supported and needs no separate worklet file.
    this.processor = this.context.createScriptProcessor(4096, 1, 1);
    this.chunks = [];
    this.processor.onaudioprocess = (event) => {
      const data = event.inputBuffer.getChannelData(0);
      this.chunks.push(new Float32Array(data));
      if (onLevel) {
        let peak = 0;
        for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]!));
        onLevel(peak);
      }
    };
    source.connect(this.processor);
    this.processor.connect(this.context.destination);
  }

  /** Stops recording and returns the WAV, or null if nothing was captured. */
  async stop(): Promise<Blob | null> {
    const rate = this.context?.sampleRate ?? TARGET_SAMPLE_RATE;
    const samples = concat(this.chunks);
    await this.release();
    if (samples.length === 0) return null;
    return new Blob([encodeWav(downsample(samples, rate))], { type: "audio/wav" });
  }

  async release(): Promise<void> {
    this.processor?.disconnect();
    this.processor = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.context && this.context.state !== "closed") await this.context.close();
    this.context = null;
    this.chunks = [];
  }
}
