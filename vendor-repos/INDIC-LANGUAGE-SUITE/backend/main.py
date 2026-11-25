import io
import pathlib
import time

import numpy as np
import soundfile as sf
import torch
import torchaudio
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel
from transformers import AutoModel, AutoModelForSeq2SeqLM, AutoTokenizer

ROOT_DIR = pathlib.Path(__file__).resolve().parent.parent
DEVICE = "cpu"

LANGUAGES = {
    "hi": {"label": "Hindi", "flores": "hin_Deva", "conformer": "hi", "speaker": "Rohit", "greeting": "नमस्ते, आप कैसे हैं?"},
    "bn": {"label": "Bengali", "flores": "ben_Beng", "conformer": "bn", "speaker": "Aditi", "greeting": "নমস্কার, আপনি কেমন আছেন?"},
    "ta": {"label": "Tamil", "flores": "tam_Taml", "conformer": "ta", "speaker": "Jaya", "greeting": "வணக்கம், நீங்கள் எப்படி இருக்கிறீர்கள்?"},
    "or": {"label": "Odia", "flores": "ory_Orya", "conformer": "or", "speaker": "Debjani", "greeting": "ନମସ୍କାର, ଆପଣ କିପରି ଅଛନ୍ତି?"},
}

app = FastAPI(title="Indic Speech Suite (Offline)")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

_models = {}
_ready = False


def get_stt_model():
    if "stt" not in _models:
        print("Loading IndicConformer ASR model...", flush=True)
        _models["stt"] = AutoModel.from_pretrained(
            "ai4bharat/indic-conformer-600m-multilingual", trust_remote_code=True
        )
    return _models["stt"]


def get_translation_model():
    if "translate" not in _models:
        print("Loading IndicTrans2 indic-indic model...", flush=True)
        name = "ai4bharat/indictrans2-indic-indic-dist-320M"
        tokenizer = AutoTokenizer.from_pretrained(name, trust_remote_code=True)
        model = AutoModelForSeq2SeqLM.from_pretrained(
            name, trust_remote_code=True, torch_dtype=torch.float32
        ).to(DEVICE)
        model.eval()
        from IndicTransToolkit.processor import IndicProcessor

        processor = IndicProcessor(inference=True)
        _models["translate"] = (tokenizer, model, processor)
    return _models["translate"]


def get_tts_model():
    if "tts" not in _models:
        print("Loading Indic Parler-TTS model...", flush=True)
        from parler_tts import ParlerTTSForConditionalGeneration

        model = ParlerTTSForConditionalGeneration.from_pretrained(
            "ai4bharat/indic-parler-tts"
        ).to(DEVICE)
        tokenizer = AutoTokenizer.from_pretrained("ai4bharat/indic-parler-tts")
        description_tokenizer = AutoTokenizer.from_pretrained(
            model.config.text_encoder._name_or_path
        )
        _models["tts"] = (model, tokenizer, description_tokenizer)
    return _models["tts"]


def lang_info(code: str) -> dict:
    if code not in LANGUAGES:
        raise HTTPException(400, f"Unsupported language code: {code}")
    return LANGUAGES[code]


def _translate(text: str, source: str, target: str) -> str:
    src = lang_info(source)
    tgt = lang_info(target)
    if not text.strip() or source == target:
        return text
    tokenizer, model, processor = get_translation_model()
    batch = processor.preprocess_batch([text], src_lang=src["flores"], tgt_lang=tgt["flores"])
    inputs = tokenizer(batch, truncation=True, padding="longest", return_tensors="pt").to(DEVICE)
    with torch.no_grad():
        generated = model.generate(**inputs, max_length=256, num_beams=5)
    decoded = tokenizer.batch_decode(generated, skip_special_tokens=True)
    result = processor.postprocess_batch(decoded, lang=tgt["flores"])
    return result[0] if result else ""


def _synthesize(text: str, lang: str) -> tuple[np.ndarray, int]:
    info = lang_info(lang)
    model, tokenizer, description_tokenizer = get_tts_model()
    description = (
        f"{info['speaker']} speaks with a clear, moderate pace in a close-sounding, "
        f"high-quality recording with no background noise."
    )
    description_ids = description_tokenizer(description, return_tensors="pt").to(DEVICE)
    prompt_ids = tokenizer(text, return_tensors="pt").to(DEVICE)
    with torch.no_grad():
        generation = model.generate(
            input_ids=description_ids.input_ids,
            attention_mask=description_ids.attention_mask,
            prompt_input_ids=prompt_ids.input_ids,
            prompt_attention_mask=prompt_ids.attention_mask,
        )
    audio_arr = generation.cpu().numpy().squeeze().astype(np.float32)
    return audio_arr, model.config.sampling_rate


def _transcribe(wav: torch.Tensor, sr: int, lang: str) -> str:
    info = lang_info(lang)
    wav = torch.mean(wav, dim=0, keepdim=True)
    if sr != 16000:
        resampler = torchaudio.transforms.Resample(orig_freq=sr, new_freq=16000)
        wav = resampler(wav)
    model = get_stt_model()
    with torch.no_grad():
        text = model(wav, info["conformer"], "ctc")
    if isinstance(text, list):
        text = text[0] if text else ""
    return str(text).strip()


@app.on_event("startup")
async def warm_up():
    global _ready
    t0 = time.time()
    print("Warm-up starting: loading all models and running one pass per language...", flush=True)

    _translate(LANGUAGES["hi"]["greeting"], "hi", "bn")

    for code, info in LANGUAGES.items():
        audio_arr, sr = _synthesize(info["greeting"], code)
        wav = torch.from_numpy(audio_arr).unsqueeze(0)
        _transcribe(wav, sr, code)
        print(f"  warmed {info['label']} (tts+stt)", flush=True)

    _ready = True
    print(f"Warm-up complete in {time.time() - t0:.1f}s. Server is ready.", flush=True)


@app.get("/")
def serve_index():
    return FileResponse(ROOT_DIR / "index.html")


@app.get("/api/health")
def health():
    return {"status": "ok", "ready": _ready, "loaded_models": list(_models.keys())}


@app.post("/api/transcribe")
async def transcribe(audio: UploadFile = File(...), lang: str = Form(...)):
    lang_info(lang)
    raw = await audio.read()
    try:
        data, sr = sf.read(io.BytesIO(raw), dtype="float32", always_2d=True)
    except Exception as e:
        raise HTTPException(400, f"Could not decode audio: {e}")
    wav = torch.from_numpy(data.T)  # (channels, samples)
    text = _transcribe(wav, sr, lang)
    return {"text": text}


class TranslateRequest(BaseModel):
    text: str
    source: str
    target: str


@app.post("/api/translate")
def translate(req: TranslateRequest):
    return {"translated": _translate(req.text, req.source, req.target)}


class SpeakRequest(BaseModel):
    text: str
    lang: str


@app.post("/api/speak")
def speak(req: SpeakRequest):
    if not req.text.strip():
        raise HTTPException(400, "text is required")
    audio_arr, sr = _synthesize(req.text, req.lang)
    buf = io.BytesIO()
    sf.write(buf, audio_arr, sr, format="WAV")
    return Response(content=buf.getvalue(), media_type="audio/wav")
