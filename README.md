# CAPTURE.Transcribe — Audio &amp; Video Transcribe

> 🎙️ **Video Keyframe Extraction &amp; Transcript Indexing** — a client-side media audit softapp for APK.audio. Ingests video and audio recordings, extracts real keyframe image sets, takes a timestamped transcript from a local engine or the operator, and indexes equipment tags into a Markdown audit report.

📖 **Read more:** [Manual](Documentation/%F0%9F%A7%A9Manual%20and%20Artifacts/MANUAL.md) · [Contracts](Documentation/%F0%9F%A4%9DStandards%20and%20Protocols/CONTRACTS.md) · [Character](Documentation/%F0%9F%8F%9BPhilosophy/CHARACTER.md) · [Development ideas](Documentation/%F0%9F%92%A1Notes%20and%20Ideas/DEVELOPMENT-IDEAS.md)

📚 **Wiki:** [Documentation/README.md](Documentation/README.md) — [principles](Documentation/%F0%9F%8F%9BPhilosophy/PRINCIPLES.md), [architecture](Documentation/%F0%9F%A7%A9Manual%20and%20Artifacts/ARCHITECTURE.md), [delivery](Documentation/%F0%9F%8C%8DPublishing/DELIVERY.md).

---

## 🧩 Architectural Role
* **Family**: CAPTURE — `PODS/POD.THIN/Softapps/CAPTURE/`
* **Launch Pad**: group `Ingest & Capture`, sub-group `Capture Tools`, stage `10` (`display.json`).
* **The Application**: `display.json` declares `"app": "APK:Softapps/CAPTURE/CAPTURE.Transcribe/index.html"`.
* **Files**: `index.html` (decode, draw, render) imports `transcribe-core.mjs` (timecodes, transcript parsing, tag index, keyframe scoring, report); `config.json` holds the tunables; `engine/` is the bundled local whisper; `tests/` proves both.
* **Processing**: entirely in the browser — an HTML5 `<video>` element seeked and drawn to a canvas for keyframes, `decodeAudioData` + `OfflineAudioContext` (16 kHz mono) for the bundled local whisper engine in a Web Worker. No media leaves the machine. The browser Web Speech API is deliberately **not** used: Chrome sends its audio to a cloud recogniser.

---

## 🚀 Capabilities

1. **Ingestion**: `.mp4`, `.mov`, `.webm`, `.mp3`, `.wav`, `.m4a` — whatever this browser can decode. Duration and resolution come from the decoder; when it cannot say, the page says "unknown".

2. **Keyframes (real frames)**: `keyframes.candidates` frames are decoded evenly across the duration (seek → `seeked` → `drawImage`). Each is reduced to `analysisWidth` pixels wide and scored from its luma: Laplacian variance (sharpness), standard deviation (contrast) and histogram distance from the previous frame (scene change). Near-black, blown-out, blank and blurry frames are rejected; the best `max`, at least `minSpacingSec` apart, are kept in time order. The report says how many were decoded, kept and rejected and why.

3. **Transcript (never invented)**: in order of precedence —
   - **Operator transcript**: type or paste `[00:12] Speaker: words` lines, or load an `.srt` / `.vtt` / `.txt` (e.g. made by a local whisper run on this machine).
   - **Local engine**: the ES module at `config.json` `sttEngine` (default `engine/stt.mjs`) is imported when a recording loads (a few hundred bytes); the page then offers **Transcribe locally**. Only that press starts the Web Worker and loads the runtime and model. Contract: `transcribe(Float32Array mono, 16000, onProgress(fraction, label)) → [{ start, end, text }]`. Audio is decoded with WebAudio and resampled to 16 kHz mono by an `OfflineAudioContext`. See *The bundled engine* below.
   - **Nothing**: "No transcript engine available — transcript not produced." No sentence is ever written for a recording.

4. **Equipment tags**: found in the transcript with the shape regexes in `config.json` `tagPatterns`, never a list of known devices. The defaults are the written form `\b[A-Z]{2,5}-\d{2,4}\b` and the glued form `\b[A-Z]{2,5}\d{2,4}\b` that a speech engine writes for a spoken tag (`EPP01`). With `tagCanonicalDash` both index as `EPP-01`. The glued form also matches words like `AES67`; remove it from `config.json` if that is noise. Each tag maps to the timecodes of the segments that mention it.

5. **Markdown report**: header table with **Source** (`recording` or `sample (synthetic)`), keyframe and transcript provenance, embedded keyframes, timestamped transcript and a tag → timecodes table. "Copy Markdown" and "Export .md" (sample exports are prefixed `SAMPLE_`) — *every import has its export*.

6. **Sample walkthrough**: "Load Sample Walkthrough (sample data)" shows a scripted transcript with drawn placeholder frames, bannered and reported as **SAMPLE DATA — not audit evidence**.

---

## 🎙️ The bundled engine (`engine/`)

| Path | What | Size |
| --- | --- | --- |
| `engine/stt.mjs` | the contract above; starts the worker on first use | — |
| `engine/stt.worker.mjs` | module Web Worker: transformers.js ASR pipeline, 120 s blocks, 30 s chunks / 5 s stride, timestamps | — |
| `engine/vendor/transformers/` | `@huggingface/transformers` **3.8.1** `dist/transformers.min.js` (bundles onnxruntime-web 1.22.0-dev.20250409), `ort-wasm-simd-threaded.jsep.{mjs,wasm}`, `LICENSE` (Apache-2.0) | 22.5 MB |
| `engine/models/Xenova/whisper-tiny.en/` | Hugging Face `Xenova/whisper-tiny.en` at revision `79fb389fc764e7c395bd330e9531d9d32ada7049`: configs, tokenizer, `onnx/encoder_model_quantized.onnx`, `onnx/decoder_model_merged_quantized.onnx` (int8). Apache-2.0, as is `openai/whisper-tiny.en` | 43.0 MB |

Total 65.5 MB; the largest file is 30.7 MB, under GitHub's 100 MB per-file limit, so no git LFS is needed. The worker sets `env.allowRemoteModels = false`, `env.localModelPath` and `env.backends.onnx.wasm.wasmPaths` to this folder's own URLs, `useBrowserCache = false`, and one wasm thread (the portal is not cross-origin isolated). `tests/engine.browser.test.mjs` checks in headless Chrome that every request, the worker's included, stays on the page's origin.

whisper-tiny.en is the smallest English Whisper. It is fast (10.5 s of audio in about 2.5 s, cold, on the dev machine) but not accurate on spelled-out tags: in the fixture it hears "E P P zero one" as `EP01`. Treat its tags as leads to check against the keyframes, and correct the transcript in the operator box before you export it. A larger model (`whisper-base.en`, about 2.5×) drops into `engine/models/` with a one-line change of `MODEL` in `stt.worker.mjs`.

sha256 of the vendored files:

```
aa5002b70e789798da263f5f99c62bd3e8fcd0c119258a493c40c180648365fa  vendor/transformers/transformers.min.js
08fb86ec433c78bfb032c5d84a68b8e8e5a8d81268fa39e24314179a5767a5b9  vendor/transformers/ort-wasm-simd-threaded.jsep.mjs
c46655e8a94afc45338d4cb2b840475f88e5012d524509916e505079c00bfa39  vendor/transformers/ort-wasm-simd-threaded.jsep.wasm
cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30  vendor/transformers/LICENSE
37a1073be00d19118c06557896c7c148598f4d8277edc0f5bc07c9f5554839f1  models/Xenova/whisper-tiny.en/config.json
132c95ba9db45f4498f2eab3fea7c1d6a174005010f8f6b7d20cfd5e9795996b  models/Xenova/whisper-tiny.en/generation_config.json
a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d  models/Xenova/whisper-tiny.en/preprocessor_config.json
c6ee8f089220a5b1188f6426456772572671c6141ae007eecb83c6a8349f5deb  models/Xenova/whisper-tiny.en/tokenizer.json
e082c1ad251541bf277967a703252cddd4bb37a71a43737e03d050c22ec08238  models/Xenova/whisper-tiny.en/tokenizer_config.json
8cc3c6f8563d1b3fbd2c5af9f64c2bed8b020bc593c402d1ef53b9f08fbf1b90  models/Xenova/whisper-tiny.en/onnx/encoder_model_quantized.onnx
dbb2e063b7fbc41d9803b9698f93ecb035c50cbb3fb87b56cb131e4a5eb99059  models/Xenova/whisper-tiny.en/onnx/decoder_model_merged_quantized.onnx
```

Served by WEB.Frontend-Assets (nginx 1.27): `.wasm` is `application/wasm` from the stock `mime.types`, `.onnx` falls to `application/octet-stream`, which is right for a fetched binary, and `.mjs` is `text/javascript` from `Docker/nginx.conf`.

**Tests**: `node --test tests/*.test.mjs`. `core.test.mjs` needs only Node; `engine.browser.test.mjs` drives headless Chrome (skipped when none is found; `CHROME=/path` overrides) on the synthesised fixture `tests/fixtures/speech-patch-panel.wav`.

---

## 🏛 Philosophy
* **Refusal over fabrication**: only decoded frames and supplied transcript text are presented. With no engine and no operator text a recording reports no transcript rather than placeholder sentences; sample data is labelled as sample everywhere it appears.
* **No network leaks**: Media processing runs strictly inside the client browser. No cloud transcribers or remote APIs receive operator recordings.
* **Every import has its export**: Media ingested into the workspace yields an exportable Markdown transcript with embedded image references.

---

*© 2026 — Anthony P. Kuzub. MIT Licence.*

<!-- wiki:smoke -->
**Smoke test** — ✅ PASS 3/3 since 2026-11-01 09:23 EST — [results](Documentation/%F0%9F%A7%A9Manual%20and%20Artifacts/SMOKE.md)
<!-- /wiki:smoke -->
