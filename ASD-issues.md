# ASD Issues

## Issue #1: MP4 Muxer Removal

**Status:** On hold - needs Mediabunny replacement

**Background:** 
- `mp4-muxer` package was removed (deprecated)
- `exportBurnMp4WebCodecs` function was disabled
- App now falls back to MediaRecorder (WebM only)

**Solution:**
- Install `mediabunny` (official successor)
- Replace `mp4-muxer` imports with `mediabunny`
- Re-enable `exportBurnMp4WebCodecs` for frame-accurate H.264 encoding

---

*Last updated: Dec 18, 2026*
