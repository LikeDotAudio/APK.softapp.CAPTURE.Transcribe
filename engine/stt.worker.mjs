// CAPTURE.Transcribe — engine/stt.worker.mjs
//
// Whisper (tiny.en, int8) through transformers.js, in a module Web Worker so the page stays
// responsive. Every byte comes from this folder: remote models are off, the model path and the
// onnxruntime wasm path are this folder's own URLs. Nothing is fetched from anywhere else.
//
// in : { type: 'transcribe', samples: Float32Array (mono 16 kHz) }
// out: { type: 'progress', fraction, label } … then { type: 'result', segments } | { type: 'error', message }

import { pipeline, env } from './vendor/transformers/transformers.min.js';

const MODEL = 'Xenova/whisper-tiny.en';
const SAMPLE_RATE = 16000;
const BLOCK_SEC = 120;        // audio handed to the pipeline per call (progress granularity)

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = new URL('./models/', import.meta.url).href;
env.useBrowserCache = false;
env.backends.onnx.wasm.wasmPaths = new URL('./vendor/transformers/', import.meta.url).href;
env.backends.onnx.wasm.numThreads = 1;   // threads need cross-origin isolation, which the portal does not set
env.backends.onnx.wasm.proxy = false;

let asrPromise = null;

function loadAsr(post) {
  if (!asrPromise) {
    const files = new Map();
    asrPromise = pipeline('automatic-speech-recognition', MODEL, {
      device: 'wasm',
      dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' },
      progress_callback: (p) => {
        if (p.status !== 'progress' || !p.total) return;
        files.set(p.file, [p.loaded, p.total]);
        let loaded = 0, total = 0;
        for (const [l, t] of files.values()) { loaded += l; total += t; }
        post(0.3 * (loaded / total), `Loading local model ${(loaded / 1048576).toFixed(0)}/${(total / 1048576).toFixed(0)} MB…`);
      }
    }).catch((e) => { asrPromise = null; throw e; });
  }
  return asrPromise;
}

self.onmessage = async (ev) => {
  const post = (fraction, label) => self.postMessage({ type: 'progress', fraction, label });
  if (ev.data?.type !== 'transcribe') return;
  try {
    const samples = ev.data.samples;
    post(0, 'Loading local model…');
    const asr = await loadAsr(post);
    const blockLen = BLOCK_SEC * SAMPLE_RATE;
    const blocks = Math.max(1, Math.ceil(samples.length / blockLen));
    const segments = [];
    for (let b = 0; b < blocks; b++) {
      const offset = b * BLOCK_SEC;
      post(0.3 + 0.7 * (b / blocks), `Transcribing ${Math.round(offset)}–${Math.round(Math.min(samples.length / SAMPLE_RATE, offset + BLOCK_SEC))} s locally…`);
      const slice = samples.subarray(b * blockLen, Math.min(samples.length, (b + 1) * blockLen));
      const out = await asr(slice, { return_timestamps: true, chunk_length_s: 30, stride_length_s: 5 });
      for (const c of out.chunks || [{ timestamp: [0, slice.length / SAMPLE_RATE], text: out.text }]) {
        const text = String(c.text || '').trim();
        if (!text) continue;
        const [s, e] = c.timestamp || [];
        segments.push({ start: Number.isFinite(s) ? offset + s : offset, end: Number.isFinite(e) ? offset + e : null, text });
      }
    }
    post(1, 'Transcription complete.');
    self.postMessage({ type: 'result', segments });
  } catch (e) {
    self.postMessage({ type: 'error', message: e?.message || String(e) });
  }
};
