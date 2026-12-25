# Character — CAPTURE.Transcribe

← [Wiki home](../README.md)

This softapp is for audit evidence. So its main habit is to say where each thing came from.

## Nothing is invented
> Rule this module enforces: nothing is invented. A recording yields only what was decoded from it (frames) or what an engine / the operator supplied (transcript).
> — `transcribe-core.mjs:7-8`

The sample walkthrough carries the word SAMPLE on the screen, on each drawn picture, and in the file name.

## It will not use the browser speech service
The README gives the reason: Chrome sends the audio of the Web Speech API to a cloud recogniser. So the page carries its own Whisper model.

## It costs nothing until you ask
> Importing this module costs nothing
> — `engine/stt.mjs:3-4`

The worker, the runtime and the model load only when you press **Transcribe locally**.

## It is honest about a small model
The README says that the model is fast but not accurate on spelled tags, and it tells you to treat tags as leads.

## Tags are shapes
> shape regexes (JavaScript syntax, applied with the g flag) - never a list of known devices.
> — `config.json`
