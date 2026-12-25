# Contracts — CAPTURE.Transcribe

← [Wiki home](../README.md)

## Manifest
| Key | Value | Kept by |
|---|---|---|
| `id` / `name` | `CAPTURE_Transcribe` / `Audio & Video Transcribe` | `display.json` |
| `group` / `subGroup` / `stage` | `Ingest & Capture` / `Capture Tools` / `10` | `display.json` |
| `app` | `APK:Softapps/CAPTURE/CAPTURE.Transcribe/index.html` | `display.json` |

## Page
| Item | Value | Kept by |
|---|---|---|
| URL parameter | `?media=audio` | `js/transcribe-page.js:89` |
| `APKSoftapp.describe` | inputs, outputs, controls, problems | `js/transcribe-page.js:20` |
| Debug handle | `window.__transcribe` = `result`, `engineRun`, `handleFile`, `runEngine` | `js/transcribe-page.js:501` |
| Export name | `<base>_transcription_audit.md`, prefix `SAMPLE_` for sample data | `js/transcribe-page.js:496` |
| `APKTable` id | `transcribe-tags` | `tag-table.mjs:7-10` |

## Speech engine
| Item | Value | Kept by |
|---|---|---|
| Module | `config.json` `sttEngine`, default `engine/stt.mjs` | `js/transcribe-page.js:179-196` |
| Function | `transcribe(Float32Array mono, 16000, onProgress)` returns `[{start, end, text}]` | `engine/stt.mjs:7-14` |
| Name | `whisper-tiny.en (local, transformers.js 3.8.1)` | `engine/stt.mjs:10` |
| Worker messages | in `{type: 'transcribe', samples}`; out `progress`, `result`, `error` | `engine/stt.worker.mjs:7-8` |
| Network rule | remote models off; all files from this folder | `engine/stt.worker.mjs:3-5`, `:16-22` |

## config.json
| Key | Value |
|---|---|
| `tagPatterns` | two shape patterns: `EPP-01` form and `EPP01` form |
| `tagCanonicalDash` | `true`: index `EPP01` as `EPP-01` |
| `sttEngine` | `engine/stt.mjs` |
| `keyframes` | `candidates` 24, `max` 8, `minSpacingSec` 1, `minLumaMean` 16, `maxLumaMean` 245, `minLumaStd` 6, `minSharpness` 12, `sharpnessHalf` 400, `analysisWidth` 160 |

## Core functions (`transcribe-core.mjs`)
| Function | Line |
|---|---|
| `canonicalTag` | 18 |
| `formatTime`, `parseTimecode` | 39, 51 |
| `parseTranscriptText` | 78 |
| `compileTagPatterns`, `scanTags`, `indexTags` | 122, 133, 148 |
| `resolveTranscript` (operator text first, then engine, then none) | 171 |
| `rgbaToLuma`, `frameStats`, `histogramDistance`, `scoreFrame` | 202, 211, 245, 253 |
| `planSampleTimes`, `selectKeyframes` | 268, 281 |
| `sampleWalkthrough`, `buildResult`, `buildReport`, `sampleResult` | 308, 337, 361, 406 |

The fixed text for a missing engine is `No transcript engine available — transcript not produced.` (`transcribe-core.mjs:35`). The page has no port and no MQTT topic.

## Settings, limits and formats

| Item | Value | Kept by |
|---|---|---|
| Settings file | `./config.json`, read at start; a bad pattern gives `config_invalid` | `js/transcribe-page.js:46-60` |
| Engine loading | `sttEngine` is resolved against the page address and imported; the code does not restrict it to this origin | `js/transcribe-page.js:187-196` |
| Defaults in code | `DEFAULT_TAG_PATTERNS`, `DEFAULT_KEYFRAME_OPTIONS`, `SAMPLE_NAME` | `transcribe-core.mjs:15`, `:23-33`, `:306` |
| Transcript input | SRT or VTT cues, or lines `[mm:ss] Speaker: words`; files `.srt`, `.vtt`, `.txt` | `transcribe-core.mjs:61-118` |
| Transcript status | `manual`, `engine`, `empty`, `not-run`, `sample`, `none` | `transcribe-core.mjs:171-198` |
| Keyframe status | `decoded`, `none`, `sample`, `failed` | `transcribe-core.mjs:334` |
| Frame reject reasons | near-black, blown-out, blank, blurry | `transcribe-core.mjs:253-259` |
| Keyframe images | JPEG quality 0.85, width at most 1280 | `js/transcribe-page.js` |
| Timeouts | seek 5 s, probe 8 s | `js/transcribe-page.js` |
| Audio for the engine | decoded to 16 kHz mono | `js/transcribe-page.js:198-208` |
| `?media=audio` | accepts `audio/*`, `.mp3`, `.wav`, `.m4a`, `.flac`, `.ogg`, `.aac` | `js/transcribe-page.js` |
| Report | Markdown audit; file name and transcript text are inserted as given | `transcribe-core.mjs:361-403` |
| Table | columns tag, count, times; CSV download | `tag-table.mjs` |
| Problem codes | `bad_input`, `file_unreadable`, `bad_json`, `config_invalid`, `script_error`, `permission_denied`, `unsupported_browser` | `js/transcribe-page.js` |
| Engine model | `Xenova/whisper-tiny.en`, block 120 s, chunk 30 s with stride 5 s, `q8`, 1 thread | `engine/stt.worker.mjs:12-14` |
| Browser test | `CHROME=<path>` selects the browser | `tests/engine.browser.test.mjs:169` |

## Audit coverage

Read in full: `README.md`, `display.json`, `config.json`, `package.json`, `index.html`, `js/transcribe-page.js`, `transcribe-core.mjs`, `engine/stt.mjs`, `engine/stt.worker.mjs`, `tag-table.mjs`, the three test files. Read in part: `style.css`, the model JSON files. Not read: `transformers.min.js`, the ONNX runtime files, the model weights and tokenizer, the fixture audio. The 11 SHA-256 values in the README were checked and match. The tests were not run.
