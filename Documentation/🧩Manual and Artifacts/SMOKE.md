# Smoke test — CAPTURE.Transcribe

Is `CAPTURE.Transcribe` deployed? Written by `.apk.scripts/smoke.py` from the module's own shape; what each check means is in that script's header.

← [Wiki home](../README.md)

**✅ PASS** — 3/3 checks, since 2026-11-01 09:22 EST

| Check | Target | Result | Detail |
|---|---|---|---|
| pushed | [APK.softapp.CAPTURE.Transcribe](https://github.com/LikeDotAudio/APK.softapp.CAPTURE.Transcribe.git) | ✅ | HEAD is on origin |
| web | [index.html](https://apk.audio/APK%3ASoftapps/CAPTURE/CAPTURE.Transcribe/index.html) | ✅ | HTTP 200 |
| app | `OS/Audio & Video Transcribe` → `PODS/POD.THIN/Softapps/CAPTURE/CAPTURE.Transcribe/index.html` | ✅ | present |

Re-run: `python3 .apk.scripts/smoke.py PODS/POD.THIN/Softapps/CAPTURE/CAPTURE.Transcribe`

<!-- smoke:sig 26543243f9ba since 2026-11-01 09:22 EST -->
