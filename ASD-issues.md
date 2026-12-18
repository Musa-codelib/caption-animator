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

## Issue #2: Vercel Build Fails with ERESOLVE

**Status:** ✅ FIXED - esbuild updated to v0.28.2

**Error:**
```
npm error ERESOLVE could not resolve
npm error Found: esbuild@0.25.12
npm error Could not resolve dependency:
npm error peerOptional esbuild@"^0.27.0 || ^0.28.0" from vite@8.4.0
```

**Root Cause:**
- esbuild was pinned to `^0.25.0` but Vite 8.4.0 requires `^0.27.0 || ^0.28.0`
- Vercel's second `npm install` step didn't use `--legacy-peer-deps`

**Fix Applied:**
- Updated esbuild to `^0.28.2` in devDependencies
- Removed deprecated `mp4-muxer` dependency (replaced by webm-muxer)

---

*Last updated: Dec 18, 2026*
