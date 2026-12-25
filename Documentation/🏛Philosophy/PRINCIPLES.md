# Principles — CAPTURE.Transcribe

Ecosystem rules live in the APK.audio root's `Documentation/🏛Philosophy/`.

← [Wiki home](../README.md)

| Principle | Kept by |
|---|---|
| **Refusal over fabrication.** No engine and no text gives "not produced". | `transcribe-core.mjs:7-9`, `:35`, `:171` |
| **Sample data is labelled everywhere.** | `transcribe-core.mjs:304-308`; `js/transcribe-page.js:496` |
| **No media leaves the machine.** | `engine/stt.worker.mjs:3-5`; `tests/engine.browser.test.mjs` |
| **Pay only when asked.** The model loads on the press. | `engine/stt.mjs:3-5`; `js/transcribe-page.js:185-186` |
| **Tags are patterns in config, not a device list.** | `config.json` |
| **Pure logic apart from the DOM.** | `transcribe-core.mjs`; `tests/core.test.mjs` |
| **Every import has its export.** | `js/transcribe-page.js:475-496` |
