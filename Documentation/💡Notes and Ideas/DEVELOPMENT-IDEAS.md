# Development ideas — CAPTURE.Transcribe

← [Wiki home](../README.md)

These are directions that the code and history show, with their reasons. Roadmap items live only in the APK.audio root `roadmap.htm`.

## A replaceable engine
The engine is one module path in `config.json` with one function. A stronger model, or a different engine, fits without a change to the page. The README names `whisper-base.en` as the next size.

## Evidence before convenience
The report states its source and its method. A reader can tell a decoded frame from a sample and an engine text from operator text.

## Real frames
ROAD-3477 (2026-11-01) replaced made-up output with decoded frames and a bundled engine. The design keeps that rule.
