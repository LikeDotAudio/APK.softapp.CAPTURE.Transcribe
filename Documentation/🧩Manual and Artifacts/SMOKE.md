# Smoke test — CAPTURE.Transcribe

Is `CAPTURE.Transcribe` deployed? Written by `.apk.scripts/smoke.py` from the module's own shape; what each check means is in that script's header.

← [Wiki home](../README.md)

**❌ FAIL** — 2/3 checks, since 2026-11-01 09:22 EST

| Check | Target | Result | Detail |
|---|---|---|---|
| pushed | [APK.softapp.CAPTURE.Transcribe](https://github.com/LikeDotAudio/APK.softapp.CAPTURE.Transcribe.git) | ❌ | 1 commit(s) not pushed |
| web | [index.html](https://apk.audio/APK%3ASoftapps/CAPTURE/CAPTURE.Transcribe/index.html) | ✅ | HTTP 200 |
| app | `OS/Audio & Video Transcribe` → `PODS/POD.THIN/Softapps/CAPTURE/CAPTURE.Transcribe/index.html` | ✅ | present |

Re-run: `python3 .apk.scripts/smoke.py PODS/POD.THIN/Softapps/CAPTURE/CAPTURE.Transcribe`

<!-- smoke:sig 715bb0b76b53 since 2026-11-01 09:22 EST -->
