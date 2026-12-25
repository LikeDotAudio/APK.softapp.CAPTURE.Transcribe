# Manual — CAPTURE.Transcribe

← [Wiki home](../README.md)

## Purpose
Audio and Video Transcribe makes an audit report from a recording. It takes still pictures from a video, takes a timed transcript, and finds equipment tags. All work stays in your browser.

## Before you start
1. Get a recording that your browser can play.
2. For the local engine, allow time for the first load of about 63 MB from the portal.

## Start
1. Open the Launch Pad.
2. Select **Audio & Video Transcribe**.

## Make a report
1. Select **Select Media File**, or drop the file on the box.
2. Wait for the keyframes.
3. Select **Transcribe locally**, or give your own transcript.
4. Read the transcript.
5. Correct the words that are wrong in **Operator transcript**.
6. Select **Apply transcript**.
7. Select **Export .md** or **Copy Markdown**.

CAUTION: The local engine is small and can hear tags wrong. Check each tag against the recording before you use the report.

## Give your own transcript
1. Type one line for each segment, for example `[00:12] Tech: words`.
2. Alternatively, select **Load .srt / .vtt / .txt**.
3. Select **Apply transcript**.

## Try the sample
1. Select **Load Sample Walkthrough (sample data)**.

NOTE: The sample is not a recording. The page and the report say SAMPLE DATA.

## The screen
![Transcript of a short test recording with two tags found](../%F0%9F%93%B8Shots/transcribe.png)

*The test recording `tests/fixtures/speech-patch-panel.wav`, transcribed by the local engine.*

![Keyframe tab with the sample walkthrough](../%F0%9F%93%B8Shots/transcribe-sample.png)

*The sample walkthrough with drawn placeholder pictures.*

| Tab | Content |
|---|---|
| Transcript | Timed segments and the operator box. |
| Keyframe Image Set | The pictures that the page kept. |
| Detected Tags | Each tag with the times where it occurs. Select a time to move the player. |
| Markdown Document | The report text. |

## Audio files only
The OS entry for audio files opens the page with `?media=audio`. The page then accepts audio files only.

## Troubleshooting
| Problem | Cause | Action |
|---|---|---|
| "No transcript engine available" | The engine module is not there and you gave no text. | Give your own transcript. |
| A card names the config | `config.json` has an error, for example in a pattern. | Correct the file. |
| The file does not open | The browser cannot decode the format. | Convert the file to MP4, MP3 or WAV. |
| No keyframes | The file is audio only, or all frames were too dark or blurred. | Use a clearer video. |

## Limits
- The engine is English only.
- The report is Markdown. There is no other export format.
- The page keeps nothing after you close it.
