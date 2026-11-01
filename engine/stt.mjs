// CAPTURE.Transcribe — engine/stt.mjs
//
// The local transcript engine index.html imports (config.json "sttEngine"). Importing this
// module costs nothing: the worker, transformers.js, the onnxruntime wasm and the model
// (~63 MB, all in this folder) load only when transcribe() is first called.
//
// Contract: transcribe(samples: Float32Array mono, sampleRate: 16000, onProgress(fraction, label))
//           → Promise<[{ start: seconds, end: seconds|null, text }]>

export const name = 'whisper-tiny.en (local, transformers.js 3.8.1)';

let worker = null;

export async function transcribe(samples, sampleRate, onProgress = () => {}) {
  if (sampleRate !== 16000) throw new Error(`expected 16000 Hz audio, got ${sampleRate}`);
  if (!worker) worker = new Worker(new URL('./stt.worker.mjs', import.meta.url), { type: 'module' });
  const copy = new Float32Array(samples);   // transferred to the worker; the caller keeps its own
  return new Promise((resolve, reject) => {
    worker.onmessage = (ev) => {
      const m = ev.data;
      if (m.type === 'progress') onProgress(m.fraction, m.label);
      else if (m.type === 'result') resolve(m.segments);
      else if (m.type === 'error') reject(new Error(m.message));
    };
    worker.onerror = (e) => { worker = null; reject(new Error(e.message || 'transcript worker failed to start')); };
    worker.postMessage({ type: 'transcribe', samples: copy }, [copy.buffer]);
  });
}
