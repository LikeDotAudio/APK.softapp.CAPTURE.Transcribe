# Architecture — CAPTURE.Transcribe

← [Wiki home](../README.md)

```
media file --+--> <video> seek + canvas --> frame scores --> keyframes
             +--> decodeAudioData, 16 kHz mono --> stt.mjs --> worker (Whisper) --> segments
operator text ----------------------------------------------^
segments --> tag patterns --> tag index
all --> buildResult --> screen tabs --> buildReport (Markdown)
```

| File | What it is |
|---|---|
| `index.html`, `style.css` | Markup and style. |
| `js/transcribe-page.js` | Media decode, drawing, rendering, export. |
| `transcribe-core.mjs` | Logic without a browser. |
| `tag-table.mjs` | Tag index as an `APKTable`. |
| `config.json` | Tunables. |
| `engine/` | Speech module, worker, model and runtime. |
| `tests/` | `node --test tests/*.test.mjs`, 13 tests; one drives headless Chrome. |

The keyframe score is half sharpness, 0.3 contrast and 0.2 scene change. The page rejects near-black, blown-out, blank and blurred frames.
