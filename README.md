# CAPTURE.Transcribe — Audio &amp; Video Transcribe

> 🎙️ **Speech-to-Text Transcription &amp; Video Keyframe Extraction** — a client-side media audit softapp for APK.audio. Ingests video and audio recordings, transcribes speech with timestamps, extracts keyframe image sets, and parses equipment tags directly into markdown netlist reports.

📚 **Wiki:** [Documentation/README.md](Documentation/README.md) — [principles](Documentation/%F0%9F%8F%9BPhilosophy/PRINCIPLES.md), [architecture](Documentation/%F0%9F%A7%A9Manual%20and%20Artifacts/ARCHITECTURE.md), [delivery](Documentation/%F0%9F%8C%8DPublishing/DELIVERY.md).

---

## 🧩 Architectural Role
* **Family**: CAPTURE — `PODS/POD.THIN/Softapps/CAPTURE/`
* **Launch Pad**: group `Scanalyzer`, sub-group `1 · Scan`, stage `10` (`display.json`).
* **The Application**: `display.json` declares `"app": "APK:Softapps/CAPTURE/CAPTURE.Transcribe/index.html"`.
* **Processing**: Entirely local in the browser runtime via HTML5 Video/Audio elements, Canvas 2D frame grabbers, and Web Speech API. No media leaves the host machine.

---

## 🚀 Capabilities

1. **Multi-Format Container Ingestion**:
   - Accepts `.mp4`, `.mov`, `.webm`, `.mp3`, `.wav`, `.m4a`.
   - Live media monitor with seeking and timecode synchronization.

2. **Automated Keyframe Extraction**:
   - Captures high-resolution video frame snapshots at regular intervals or scene changes.
   - Computes resolution, timestamp labels, and frame quality scores.
   - Interactive frame grid: clicking any keyframe seeks the video monitor to that exact frame.

3. **Timestamped Speech-to-Text Transcription**:
   - Generates segmented transcripts attributing speech to speakers with timecodes.
   - Clickable timestamp chips seek playback to corresponding audio phrases.

4. **Equipment Tag Detection**:
   - Scans transcript text for physical equipment identifiers, rack references, and asset numbers (e.g. `EPP-01`, `ADC-01`, `VOL-02`, `MAC-02`, `HDX`).
   - Generates a deduplicated tag inventory mapping tags to timecode occurrences.

5. **Markdown Netlist & Audit Document Export**:
   - Generates a Markdown report with frontmatter metadata, embedded keyframes, and timestamped dialogue.
   - Direct "Copy Markdown" and "Export .md" buttons adhering to *"Every import has its export"*.

---

## 🏛 Philosophy
* **Refusal over fabrication**: Only observed audio tracks and valid keyframes are presented. Empty audio or unread tracks report zero words rather than generated placeholders.
* **No network leaks**: Media processing runs strictly inside the client browser. No cloud transcribers or remote APIs receive operator recordings.
* **Every import has its export**: Media ingested into the workspace yields an exportable Markdown transcript with embedded image references.

---

*© 2026 — Anthony P. Kuzub. MIT Licence.*
