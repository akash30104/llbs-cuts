# Indic Speech Suite

A fully offline speech-to-text, text-to-speech, and cross-language translation demo for four Indic languages — **Hindi, Bengali, Tamil, and Odia** — built entirely on open-source [AI4Bharat](https://ai4bharat.iitm.ac.in/) models. No cloud API calls happen at inference time; everything runs locally in a Docker container.

Live input in one language can be transcribed or spoken out in a *different* language — e.g. speak in Hindi, get Odia text; type Bengali, hear it spoken in Tamil.

---

## Table of contents

- [What it does](#what-it-does)
- [Architecture](#architecture)
- [Technology stack](#technology-stack)
- [How it works — logic flow](#how-it-works--logic-flow)
- [Project structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Setup](#setup)
- [Running the app](#running-the-app)
- [API reference](#api-reference)
- [Configuration](#configuration)
- [Performance characteristics](#performance-characteristics)
- [Design decisions & trade-offs](#design-decisions--trade-offs)
- [Troubleshooting](#troubleshooting)
- [Running this in the cloud](#running-this-in-the-cloud)
- [Credits](#credits)

---

## What it does

The app has two tabs:

1. **Speech to Text** — record a sentence spoken in one of the four languages, get it transcribed. Optionally, pick a *different* "Text in" language and the transcript is machine-translated before being shown.
2. **Text to Speech** — type text in one of the four languages, optionally pick a different "Speak in" language, and hear it spoken aloud (translated first if the languages differ).

Both flows share the same translation step, so effectively there are three independent capabilities wired together: **speech recognition**, **text-to-text translation**, and **speech synthesis**, all restricted to Hindi ⇄ Bengali ⇄ Tamil ⇄ Odia.

---

## Architecture

```
┌─────────────────────────┐        HTTP (localhost:8000)       ┌──────────────────────────────┐
│   Browser (index.html)  │ ◄─────────────────────────────────►│  Docker container             │
│                         │                                     │  FastAPI + Uvicorn (main.py)  │
│  - Mic capture (Web     │  POST /api/transcribe (WAV upload)  │                                │
│    Audio API → WAV)     │ ───────────────────────────────────►│  IndicConformer (ASR)          │
│  - Text input           │  POST /api/translate (JSON)         │  IndicTrans2 (translation)     │
│  - Audio playback       │ ───────────────────────────────────►│  Indic Parler-TTS (synthesis)  │
│                         │  POST /api/speak (JSON → WAV bytes) │                                │
│                         │ ◄───────────────────────────────────│  (all 3 loaded once, warmed    │
└─────────────────────────┘                                     │   up at container startup)     │
                                                                  └──────────────────────────────┘
                                                                        │
                                                                        ▼
                                                        Docker named volume: indic_hf_cache
                                                        (persists downloaded model weights
                                                         across container restarts)
```

The frontend is a single static HTML file with no build step, served by the same FastAPI process that exposes the API — so there's exactly one thing to run and one port (`8000`) to open.

---

## Technology stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | Vanilla HTML/CSS/JS, no framework, no bundler | Keeps the app to one file; easy to read and hand off |
| Mic capture | Web Audio API (`AudioContext` + `ScriptProcessorNode`) → hand-rolled WAV encoder | Browsers can't record directly to WAV via `MediaRecorder` (only compressed formats like webm/opus, which the backend's audio libs can't decode without extra dependencies) |
| Backend framework | [FastAPI](https://fastapi.tiangolo.com/) + [Uvicorn](https://www.uvicorn.org/) | Lightweight, async-friendly, minimal boilerplate for 3 JSON/file endpoints |
| Speech-to-text | [`ai4bharat/indic-conformer-600m-multilingual`](https://huggingface.co/ai4bharat/indic-conformer-600m-multilingual) (Hybrid CTC-RNNT Conformer, 600M params) | Only major open ASR model with native Odia support — Whisper has **zero** Odia training data |
| Translation | [`ai4bharat/indictrans2-indic-indic-dist-320M`](https://huggingface.co/ai4bharat/indictrans2-indic-indic-dist-320M) (distilled NMT, 320M params) | Purpose-built for Indic-to-Indic translation (not just via English), via [`IndicTransToolkit`](https://github.com/VarunGumma/IndicTransToolkit) for pre/post-processing |
| Text-to-speech | [`ai4bharat/indic-parler-tts`](https://huggingface.co/ai4bharat/indic-parler-tts) (Parler-TTS architecture, 900M params) | Only TTS engine with native voices for all 4 target languages — Piper has no Tamil or Odia voice, Windows' own SAPI voices are missing Bengali/Tamil/Odia |
| ML runtime | PyTorch (CPU build), Hugging Face `transformers` | Standard, well-documented, CPU-only build avoids pulling unnecessary CUDA packages on a machine with no NVIDIA GPU |
| Containerization | Docker (Linux container on Windows Docker Desktop) | Sidesteps a missing MSVC C++ compiler on the host Windows machine — `IndicTransToolkit` ships a Cython extension with only Linux/macOS prebuilt wheels |
| Model hosting | Hugging Face Hub (gated repos) | All three AI4Bharat models require an authenticated, terms-accepted HF account |

---

## How it works — logic flow

### Speech to Text

1. User picks **Speak in** (source language) and **Text in** (target language), then clicks **Start Recording**.
2. Browser requests mic access via `getUserMedia`, captures raw Float32 PCM samples through a `ScriptProcessorNode`.
3. On **Stop**, the buffered samples are encoded into a WAV `Blob` client-side (no server round-trip needed for encoding).
4. WAV is uploaded via `multipart/form-data` to `POST /api/transcribe` along with the source language code.
5. Backend decodes the WAV with `soundfile`, downmixes to mono, resamples to 16kHz (what IndicConformer expects) with `torchaudio`, and runs it through IndicConformer using CTC decoding for the selected language.
6. If "Text in" differs from "Speak in", the raw transcript is sent to `POST /api/translate` (see below) before being displayed. The original recognized text is also shown in a small secondary line for reference.

> Note: this is **record → stop → transcribe**, not live streaming captions. Offline ASR models like IndicConformer process a complete utterance, unlike a cloud streaming service — see [Design decisions](#design-decisions--trade-offs).

### Text to Speech

1. User picks **Text language** (what they're typing in) and **Speak in** (target language), types text, clicks **Speak**.
2. If the two languages differ, the text is first sent to `POST /api/translate`; the translated text is shown as a preview line (e.g. `▸ ନମସ୍କାର, ଆପଣ କିପରି ଅଛନ୍ତି?`).
3. The (possibly translated) text is sent to `POST /api/speak` with the target language code.
4. Backend builds a natural-language *description* prompt naming one of Indic Parler-TTS's per-language reference speakers (e.g. "Debjani speaks with a clear, moderate pace…" for Odia), tokenizes both the description and the text, and calls `model.generate(...)`.
5. The generated audio tensor is written to an in-memory WAV buffer and returned as `audio/wav`; the browser plays it via an `<audio>` element.

### Translation

Shared by both flows above. `POST /api/translate` takes `{text, source, target}` (2-letter codes). If `source == target`, it short-circuits and returns the text unchanged — no model call. Otherwise:

1. `IndicProcessor.preprocess_batch()` normalizes punctuation/numerals and wraps entities (URLs, numbers, etc.) in placeholders so the NMT model doesn't try to "translate" them.
2. The IndicTrans2 tokenizer encodes the preprocessed text tagged with FLORES-style language codes (e.g. `hin_Deva` → `ory_Orya`).
3. `model.generate(..., num_beams=5)` produces the translation.
4. `IndicProcessor.postprocess_batch()` restores placeholders and fixes script-specific formatting.

### Startup warm-up

All three model-loading functions (`get_stt_model`, `get_translation_model`, `get_tts_model`) are memoized in a module-level `_models` dict — each loads from disk into RAM only once, on first use. A FastAPI `startup` event (`warm_up()` in `main.py`) eagerly calls all three and runs one real inference per language (translate once, then synthesize + transcribe a greeting in each of the 4 languages) **before the server starts accepting requests**. This means the *first* real user request is already fast — the cold-start cost is paid once at container boot (`docker-compose up`), not during a live demo. `GET /api/health` reports `{"ready": true/false}` so you can confirm warm-up finished before opening the app to an audience.

---

## Project structure

```
.
├── index.html                 # Entire frontend: markup, CSS, and JS (STT + TTS tabs)
├── docker-compose.yml         # One-command way to build & run the backend container
├── .dockerignore
├── .gitignore                 # Excludes backend/venv and backend/.env
├── backend/
│   ├── main.py                 # FastAPI app: model loading, warm-up, and all 3 endpoints
│   ├── Dockerfile               # python:3.12-slim + libsndfile1/git + CPU PyTorch + requirements
│   ├── requirements.txt         # transformers, IndicTransToolkit, parler-tts, fastapi, etc.
│   ├── .env                     # HF_TOKEN — NOT committed (see Setup)
│   └── venv/                    # Leftover from an abandoned native-Windows install attempt;
│                                 # safe to delete, unused by the Docker-based setup
└── .claude/
    └── launch.json              # Dev-tooling config pointing at `docker-compose up` on port 8000
```

---

## Prerequisites

- **Docker Desktop** (Windows/macOS/Linux), engine running
- A **Hugging Face account** with a **Read-scoped access token**
- ~10GB free disk space (Docker image + cached model weights)
- ~16GB RAM recommended (all 3 models loaded together use ~6.4GB; leave headroom for inference)
- No GPU required — everything runs on CPU (see [Performance characteristics](#performance-characteristics) for what that means for speed)

---

## Setup

### 1. Get Hugging Face access

All three AI4Bharat models are **gated** — publicly listed, but require an account that has explicitly accepted each model's terms.

1. Create a free account at [huggingface.co/join](https://huggingface.co/join) if you don't have one.
2. While logged in, visit each of these pages and click **"Agree and access repository"**:
   - [ai4bharat/indictrans2-indic-indic-dist-320M](https://huggingface.co/ai4bharat/indictrans2-indic-indic-dist-320M)
   - [ai4bharat/indic-conformer-600m-multilingual](https://huggingface.co/ai4bharat/indic-conformer-600m-multilingual)
   - [ai4bharat/indic-parler-tts](https://huggingface.co/ai4bharat/indic-parler-tts)
3. Generate a **Read** token at [huggingface.co/settings/tokens](https://huggingface.co/settings/tokens).

### 2. Configure the token

Create `backend/.env` (this file is git-ignored — never commit it, and don't reuse someone else's token since it's tied to their accepted licenses):

```
HF_TOKEN=hf_your_token_here
```

### 3. Build and start

```bash
docker-compose up -d
```

First run will: build the image (installs PyTorch, transformers, etc. — a few minutes), then download ~8GB of model weights from Hugging Face into a persistent named volume (`indic_hf_cache`), then run the startup warm-up. Watch progress with:

```bash
docker logs -f indic-suite
```

Wait for the line `Warm-up complete in <N>s. Server is ready.`, or poll:

```bash
curl http://localhost:8000/api/health
# {"status":"ok","ready":true,"loaded_models":["translate","tts","stt"]}
```

### 4. Open the app

Navigate to **http://localhost:8000**.

---

## Running the app

- **Start**: `docker-compose up -d` (from the project root)
- **Stop**: `docker-compose down` (models stay cached in the volume; next start skips downloading, but still re-warms into RAM, ~165s)
- **Logs**: `docker logs -f indic-suite`
- **Rebuild after changing `requirements.txt` or the `Dockerfile`**: `docker-compose up -d --build`
- **Edit `main.py` or `index.html`**: no rebuild needed — the project directory is bind-mounted into the container, so just restart (`docker-compose restart`) to pick up changes

Give the container **a few minutes' head start** before a live demo — see [Performance characteristics](#performance-characteristics).

---

## API reference

All endpoints are served from the same origin as the frontend (`http://localhost:8000`), so no CORS configuration is needed in normal use (CORS is nonetheless left open in `main.py` for flexibility).

### `GET /api/health`

```json
{ "status": "ok", "ready": true, "loaded_models": ["translate", "tts", "stt"] }
```

### `POST /api/transcribe`

`multipart/form-data`:
| field | type | notes |
|---|---|---|
| `audio` | file | WAV audio, any sample rate (server resamples to 16kHz) |
| `lang` | string | one of `hi`, `bn`, `ta`, `or` |

Response: `{ "text": "…" }`

### `POST /api/translate`

```json
{ "text": "नमस्ते, आप कैसे हैं?", "source": "hi", "target": "or" }
```

Response: `{ "translated": "ନମସ୍କାର, ଆପଣ କିପରି ଅଛନ୍ତି?" }`. If `source == target`, returns the input unchanged with no model call.

### `POST /api/speak`

```json
{ "text": "नमस्ते", "lang": "hi" }
```

Response: raw `audio/wav` bytes.

---

## Configuration

Environment variables (set in `backend/.env` or `docker-compose.yml`):

| Variable | Purpose |
|---|---|
| `HF_TOKEN` | Authenticates downloads of the three gated AI4Bharat models |
| `HF_HUB_OFFLINE=1`, `TRANSFORMERS_OFFLINE=1` | Set once models are fully cached, so the container never makes a network call to Hugging Face (fully offline, faster startup, and works with no internet on demo day) |

Supported languages are defined in the `LANGUAGES` dict at the top of `backend/main.py` — each entry maps a 2-letter code to its FLORES translation code, IndicConformer code, TTS reference speaker name, and a sample greeting (used for startup warm-up). Adding a 5th language means adding an entry here **and** confirming all three AI4Bharat models actually support it (see [Design decisions](#design-decisions--trade-offs) for why that's not guaranteed).

---

## Performance characteristics

Measured on this project's dev machine (CPU-only, no NVIDIA GPU — integrated AMD graphics):

| Event | Time |
|---|---|
| Cold container start → fully warmed (`ready: true`) | ~165 seconds |
| Translation request (warm) | ~1-3 seconds |
| Speech synthesis request (warm) | ~15-30 seconds |
| Speech transcription request (warm) | a few seconds |
| Idle RAM usage (all 3 models loaded) | ~6.4GB |

**TTS is the slow part**, inherent to running a 900M-parameter model without a GPU — warm-up removes the one-time model-loading delay, but not this per-request cost. If faster TTS is needed (e.g. for a live demo where waits feel awkward), the practical fix is a rented cloud GPU instance for the duration needed — see below.

---

## Design decisions & trade-offs

This project went through several pivots worth understanding if you're extending it:

1. **Started as a pure-browser demo.** The original version used the browser's built-in Web Speech API for STT/TTS and the free MyMemory translation API — zero backend, zero setup, but relied on Google's cloud recognition service and inconsistent OS-installed TTS voices (Windows lacks Bengali/Tamil/Odia voices).
2. **Moved to a fully offline model stack** for language coverage guarantees and to remove the cloud dependency. Evaluated and rejected:
   - **Whisper/`faster-whisper`** for STT — has **zero Odia support** (not a quality issue, Odia simply isn't in its training languages).
   - **Piper TTS** — has no Tamil or Odia voice (only Hindi and Bengali among our 4 languages).
   - Landed on **AI4Bharat's own IndicConformer + IndicTrans2 + Indic Parler-TTS**, the only combination with native support for all 4 target languages, since AI4Bharat's mission is specifically Indian-language coverage.
3. **Moved from a native Windows Python venv to Docker.** `IndicTransToolkit` ships a Cython extension (`processor.pyx`) with prebuilt wheels only for Linux/macOS — building it on Windows requires Microsoft C++ Build Tools, which weren't installed. Running the backend inside a Linux container sidesteps that entirely, using this machine's existing Docker Desktop install rather than adding a multi-GB compiler toolchain to Windows.
4. **STT changed from live streaming captions to record-then-transcribe.** The original Web Speech API version showed interim (in-progress) results as you spoke. Offline ASR models like IndicConformer aren't designed for incremental streaming the same way — so the UX had to change to an explicit Start/Stop recording flow, with the whole utterance transcribed at once.
5. **Eager warm-up at startup**, added after realizing the container would be started fresh (not left running 24/7) before a live demo — lazy loading would have meant the *first* click during the actual demo eating the full model-load delay in front of an audience.

---

## Troubleshooting

**`OSError: You are trying to access a gated repo` / `401 Client Error`**
Your `HF_TOKEN` is missing, invalid, or the token's account hasn't accepted that specific model's terms yet. Revisit [Setup step 1](#1-get-hugging-face-access) for the exact model URL in the error message.

**`error: Microsoft Visual C++ 14.0 or greater is required` (only relevant if bypassing Docker)**
This is why the project runs in a Linux container — `IndicTransToolkit` needs a compiler on native Windows. Don't try to `pip install` the backend requirements directly on Windows; always run through Docker.

**Docker commands hang / `failed to connect to the docker API`**
Docker Desktop's engine isn't running. Launch the Docker Desktop app and wait for it to fully start before running `docker-compose` commands.

**Garbled or all-dots (`..............`) translation output**
This happened once during testing and turned out to be a **shell/curl UTF-8 encoding artifact**, not an app bug — passing multi-byte Devanagari/Bengali/Tamil/Odia text through Windows Git Bash mangled the encoding before it reached the API. The actual app (browser `fetch()`) handles UTF-8 correctly; only raw shell-based testing needs care with encoding.

**Mic recording doesn't work**
Microphone access requires a secure context — `http://localhost:8000` qualifies, but opening `index.html` directly as a `file://` URL does not.

---

## Running this in the cloud

Not required for local use, but if you need a shareable URL or extra speed:

- The whole app is just this Docker setup — deployable to any VM on AWS/GCP/Azure that can run Docker.
- **Minimum viable size**: 16GB RAM (idle usage is ~6.4GB with all models loaded; 8GB is too tight). Roughly **$0.13-0.17/hour** for a 4 vCPU / 16GB CPU-only instance (e.g. GCP `e2-standard-4`, AWS `t3.xlarge`) — about **$100-125/month if left running 24/7**, or pennies if only spun up for the hours you actually need it.
- The free tiers of AWS/GCP (1GB RAM instances) are **not sufficient** for this workload.
- For faster TTS specifically, a GPU instance (e.g. AWS `g4dn.xlarge`, ~$0.53/hr) would cut the ~15-30s TTS latency down to roughly 1-2 seconds — worth it only if CPU speed is a real problem for your use case.
- Your `HF_TOKEN` and gated-model acceptances are tied to your Hugging Face account — running in the cloud doesn't remove that requirement, whoever's token is used needs to have accepted all three models' terms.

---

## Credits

All ML models are built by [AI4Bharat](https://ai4bharat.iitm.ac.in/) (IIT Madras):

- [IndicConformer](https://huggingface.co/ai4bharat/indic-conformer-600m-multilingual) — speech recognition
- [IndicTrans2](https://huggingface.co/ai4bharat/indictrans2-indic-indic-dist-320M) — translation, via [IndicTransToolkit](https://github.com/VarunGumma/IndicTransToolkit)
- [Indic Parler-TTS](https://huggingface.co/ai4bharat/indic-parler-tts) — speech synthesis, built on [Parler-TTS](https://github.com/huggingface/parler-tts) by Hugging Face
