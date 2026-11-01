# CAPTURE.Transcribe — Audio &amp; Video Transcribe

> 🎙️ **Video Keyframe Extraction &amp; Transcript Indexing** — a client-side media audit softapp for APK.audio. Ingests video and audio recordings, extracts real keyframe image sets, takes a timestamped transcript from a local engine or the operator, and indexes equipment tags into a Markdown audit report.

📚 **Wiki:** [Documentation/README.md](Documentation/README.md) — [principles](Documentation/%F0%9F%8F%9BPhilosophy/PRINCIPLES.md), [architecture](Documentation/%F0%9F%A7%A9Manual%20and%20Artifacts/ARCHITECTURE.md), [delivery](Documentation/%F0%9F%8C%8DPublishing/DELIVERY.md).

---

## 🧩 Architectural Role
* **Family**: CAPTURE — `PODS/POD.THIN/Softapps/CAPTURE/`
* **Launch Pad**: group `Ingest & Capture`, sub-group `Capture Tools`, stage `10` (`display.json`).
* **The Application**: `display.json` declares `"app": "APK:Softapps/CAPTURE/CAPTURE.Transcribe/index.html"`.
* **Files**: `index.html` (decode, draw, render) imports `transcribe-core.mjs` (timecodes, transcript parsing, tag index, keyframe scoring, report); `config.json` holds the tunables; `tests/core.test.mjs` proves the core (`node --test tests/*.test.mjs`).
* **Processing**: entirely in the browser — an HTML5 `<video>` element seeked and drawn to a canvas for keyframes, `decodeAudioData` for an optional local transcript engine. No media leaves the machine. The browser Web Speech API is deliberately **not** used: Chrome sends its audio to a cloud recogniser.

---

## 🚀 Capabilities

1. **Ingestion**: `.mp4`, `.mov`, `.webm`, `.mp3`, `.wav`, `.m4a` — whatever this browser can decode. Duration and resolution come from the decoder; when it cannot say, the page says "unknown".

2. **Keyframes (real frames)**: `keyframes.candidates` frames are decoded evenly across the duration (seek → `seeked` → `drawImage`). Each is reduced to `analysisWidth` pixels wide and scored from its luma: Laplacian variance (sharpness), standard deviation (contrast) and histogram distance from the previous frame (scene change). Near-black, blown-out, blank and blurry frames are rejected; the best `max`, at least `minSpacingSec` apart, are kept in time order. The report says how many were decoded, kept and rejected and why.

3. **Transcript (never invented)**: in order of precedence —
   - **Operator transcript**: type or paste `[00:12] Speaker: words` lines, or load an `.srt` / `.vtt` / `.txt` (e.g. made by a local whisper run on this machine).
   - **Local engine**: if the ES module at `config.json` `sttEngine` (default `engine/stt.mjs`, beside `index.html`) exists, it is imported lazily and called as `transcribe(Float32Array mono, 16000, onProgress) → [{ start, end, text }]`. **None ships today.** Any engine placed there must run on this machine (vendored model, no CDN, no cloud).
   - **Nothing**: "No transcript engine available — transcript not produced." No sentence is ever written for a recording.

4. **Equipment tags**: found in the transcript with the shape regexes in `config.json` `tagPatterns` (default `\b[A-Z]{2,5}-\d{2,4}\b`), never a list of known devices. Each tag maps to the timecodes of the segments that mention it.

5. **Markdown report**: header table with **Source** (`recording` or `sample (synthetic)`), keyframe and transcript provenance, embedded keyframes, timestamped transcript and a tag → timecodes table. "Copy Markdown" and "Export .md" (sample exports are prefixed `SAMPLE_`) — *every import has its export*.

6. **Sample walkthrough**: "Load Sample Walkthrough (sample data)" shows a scripted transcript with drawn placeholder frames, bannered and reported as **SAMPLE DATA — not audit evidence**.

---

## 🏛 Philosophy
* **Refusal over fabrication**: only decoded frames and supplied transcript text are presented. With no engine and no operator text a recording reports no transcript rather than placeholder sentences; sample data is labelled as sample everywhere it appears.
* **No network leaks**: Media processing runs strictly inside the client browser. No cloud transcribers or remote APIs receive operator recordings.
* **Every import has its export**: Media ingested into the workspace yields an exportable Markdown transcript with embedded image references.

---

*© 2026 — Anthony P. Kuzub. MIT Licence.*
