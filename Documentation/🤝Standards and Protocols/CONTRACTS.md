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
| `APKTable` id | `transcribe-tags` | `tag-table.mjs` |

## Speech engine
| Item | Value | Kept by |
|---|---|---|
| Module | `config.json` `sttEngine`, default `engine/stt.mjs` | `js/transcribe-page.js:181-186` |
| Function | `transcribe(Float32Array mono, 16000, onProgress)` returns `[{start, end, text}]` | `engine/stt.mjs:7-14` |
| Name | `whisper-tiny.en (local, transformers.js 3.8.1)` | `engine/stt.mjs:10` |
| Worker messages | in `{type: 'transcribe', samples}`; out `progress`, `result`, `error` | `engine/stt.worker.mjs:7-8` |
| Network rule | remote models off; all files from this folder | `engine/stt.worker.mjs:3-5` |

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
