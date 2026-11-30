# AudioScribe v2 — Local-First Bilingual (English & বাংলা) Neural Audiobook Studio

> **Convert English, বাংলা (Bengali), and mixed bilingual PDFs into natural neural audiobooks — 100% locally on your CPU, with chaptered `.m4b` and per-chapter `.mp3` mastering across Web (PWA) and Android.**

- **Live Web Studio (PWA):** [https://rezvi3.github.io/audioscribe/](https://rezvi3.github.io/audioscribe/)
- **Download Android APK (`v2.0.0`):** [AudioScribe-v2.0.0.apk](https://github.com/rezvi3/audioscribe/releases/latest/download/AudioScribe-v2.0.0.apk)

---

## Architecture & Real Neural Stack

AudioScribe v2 is built from the ground up with zero fake/sine-wave placeholders and full offline WebAssembly execution:

1. **Dual On-Device Neural TTS Engines (`src/core/speech/ttsEngine.ts`)**:
   - **English**: **Kokoro-82M v1.0** (`onnx-community/Kokoro-82M-v1.0-ONNX`, `q8` quantized ONNX, 8 US & British voices, 24 kHz).
   - **Bengali (বাংলা)**: **Meta MMS-TTS Bengali VITS** (`payam1394/traxlate-mms-tts-ben`, `q8` quantized ONNX, native বাংলা script vocabulary, Catmull-Rom resampled from 16 kHz to unified 24 kHz).
   - **Automatic Bilingual Sentence Routing**: Mixed English + বাংলা textbooks and viva guides switch seamlessly between Kokoro-82M and MMS-TTS at sentence boundaries on a unified 24 kHz audio timeline.

2. **12-Stage Checkpointed Pipeline (`src/core/pipeline/index.ts`)**:
   - `01` Byte & `%PDF-` Signature Validation
   - `02` Viewport & Two-Column Academic Layout Geometry
   - `03` Coordinate Text & PDF Outline Bookmark Extraction (`pdfjs-dist`)
   - `04` Selective On-Device OCR Fallback (`tesseract.js` `eng+ben` for sparse/scanned pages)
   - `05` Lateral Reading Order Reconstruction (spanning abstract/headers above split columns)
   - `06` Cross-Page Repeating Header/Footer Stripping & Unhyphenation
   - `07` Chapter & Section Detection (PDF outlines + English `Chapter N` & বাংলা `অধ্যায় ১` headings)
   - `08` Bilingual Mathematical, Scientific Unit, Currency & বাংলা Numeral Verbalization (`০`–`৯৯` compounds, years, decimals, `E = mc^2`, `\frac{a}{b}`, Greek symbols)
   - `09` Sentence-Aligned Chunk Segmentation & Language Tagging
   - `10` Progressive Off-Main-Thread Web Worker Neural Synthesis (`isReadyForPlayback = true` at Chunk #1)
   - `11` Unified 24 kHz 16-bit PCM WAV Mastering & Loudness Normalization
   - `12` Exact Chunk-Level IndexedDB Checkpointing (pausing/restarting resumes at the exact unfinished chunk)

3. **Audiobook Mastering & Export (`src/core/audio/exporter.ts`)**:
   - **`.m4b` Audiobook with Chapter Markers**: Real AAC-LC 64 kbps encoding (`mediabunny` + `@mediabunny/aac-encoder` FFmpeg libavcodec WASM), `ftyp = M4B `, iTunes metadata tags, and `moov -> udta -> chpl` UTF-8 chapter markers (English & বাংলা titles) verified by `ffprobe`.
   - **Per-Chapter `.mp3`s + `.zip` Bundle**: MPEG Layer III encoding (`@breezystack/lamejs`) with UTF-16LE BOM ID3v2.3 tags (`TIT2`, `TPE1`, `TALB`, `TRCK`, `TCON`).

4. **Native Android App (`scripts/build-android.mjs`)**:
   - Capacitor 7 Android wrapper (`com.audioscribe.studio`) with custom native `AudioForegroundService` (`PARTIAL_WAKE_LOCK`, `FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK`, lock-screen Play/Pause/Prev/Next notification actions, headphone unplug auto-pause, and background WebView autoplay unlock) plus native file export/share.

---

## Commands & Harness

```bash
# 1. Inspect runtime, FFprobe, Chromium, JDK 17, Android SDK, WASM & model caches
npm run doctor

# 2. Generate deterministic PDF test fixtures (EN, 2-Column, Math, Multipage, বাংলা, Bilingual)
npm run generate:fixtures

# 3. Run fast unit tests (PDF, Bilingual Normalizer, M4B/MP3 ffprobe, Checkpoints, Player)
npm run test:fast

# 4. Run full test suite including real Kokoro-82M + MMS-TTS বাংলা neural synthesis
npm run test

# 5. Build production offline-capable PWA (`dist/`)
npm run build:web

# 6. Run real headless Chromium E2E test (PDF upload -> Web Worker TTS -> M4B/MP3 download -> ffprobe)
npm run test:e2e

# 7. Run headless CLI converter on any PDF or text file
npm run cli -- tests/fixtures/bilingual-guide.pdf --out ./.tmp/audiobook-out

# 8. Run real neural performance benchmark (TTFA, RTF, M4B mastering)
npm run benchmark

# 9. Build native Android Debug APK (`android/app/build/outputs/apk/debug/app-debug.apk`)
npm run build:android

# 10. Run all 7 master verification gates end-to-end
npm run verify
```
