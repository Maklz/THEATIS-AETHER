import sys
import time
import os
from typing import List, Optional
from pydantic import BaseModel
from fastapi import FastAPI, Query, HTTPException
from fastapi.middleware.cors import CORSMiddleware

# Initialize FastAPI
app = FastAPI(
    title="THEATIS Local NLLB-200 Translation Server",
    description="Local high-performance translation API using NLLB-200 offline model.",
    version="1.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configuration (defaults to the user's Desktop NLLB path)
MODEL_PATH = os.getenv("NLLB_MODEL_PATH", r"C:\Users\tromb\Desktop\NLLB")
PORT = int(os.getenv("PORT", 7860))

print(f"[*] Starting local NLLB-200 server...")
print(f"[*] Model directory: {MODEL_PATH}")

# Global references for tokenizer and model
tokenizer = None
model = None

def load_model():
    global tokenizer, model
    try:
        from transformers import AutoTokenizer, AutoModelForSeq2SeqLM
        import torch
        
        print("[*] Loading NLLB-200 model from disk (this might take a few minutes)...")
        start_time = time.time()
        
        # Load tokenizer
        tokenizer = AutoTokenizer.from_pretrained(MODEL_PATH)
        
        # Determine device
        device = "cuda" if torch.cuda.is_available() else "cpu"
        print(f"[*] Using device: {device}")
        
        # Load model (uses float16 if GPU is available to speed up inference and save VRAM)
        torch_dtype = torch.float16 if device == "cuda" else torch.float32
        model = AutoModelForSeq2SeqLM.from_pretrained(
            MODEL_PATH,
            torch_dtype=torch_dtype
        ).to(device)
        
        print(f"[+] Model successfully loaded in {time.time() - start_time:.2f} seconds!")
    except ImportError:
        print("[!] Error: Required python libraries are missing.")
        print("[!] Please run: pip install fastapi uvicorn transformers torch sentencepiece protobuf")
        sys.exit(1)
    except Exception as e:
        print(f"[!] Critical error loading model from {MODEL_PATH}: {e}")
        print("[!] Make sure the directory path is correct and contains all the files from HuggingFace.")
        sys.exit(1)

# Schema definitions
class TranslateRequest(BaseModel):
    text: str
    source: str = "en"
    target: str = "ru"

class TranslateResponse(BaseModel):
    translatedText: str
    provider: str = "nllb-local"
    cached: bool = False
    latency: int = 0

class BatchItem(BaseModel):
    text: str

# Map standard ISO 639-1 language codes to NLLB-200 language codes
LANG_MAP = {
    "en": "eng_Latn",
    "ru": "rus_Cyrl",
    "uk": "ukr_Cyrl",
    "de": "deu_Latn",
    "fr": "fra_Latn",
    "zh": "zho_Hans",
    "es": "spa_Latn",
}

def translate_text(text: str, source: str, target: str) -> str:
    if not text or text.strip() == "":
        return ""
    
    # Map languages
    src_lang = LANG_MAP.get(source, "eng_Latn")
    tgt_lang = LANG_MAP.get(target, "rus_Cyrl")
    
    # Tokenize input
    inputs = tokenizer(text, return_tensors="pt").to(model.device)
    
    # Generate translation
    translated_tokens = model.generate(
        **inputs,
        forced_bos_token_id=tokenizer.lang_code_to_id[tgt_lang],
        max_length=512
    )
    
    # Decode result
    translated_text = tokenizer.batch_decode(translated_tokens, skip_special_tokens=True)[0]
    return translated_text

@app.on_event("startup")
async def startup():
    load_model()

@app.get("/health")
def health():
    if model is None or tokenizer is None:
        return {"status": "loading", "details": "Model is loading..."}
    return {"status": "ok", "provider": "nllb-local", "model_path": MODEL_PATH}

@app.post("/translate", response_model=TranslateResponse)
async def translate_endpoint(body: TranslateRequest):
    if model is None:
        raise HTTPException(status_code=503, detail="Model is not loaded yet")
    
    start_time = time.time()
    try:
        translated = translate_text(body.text, body.source, body.target)
        latency = int((time.time() - start_time) * 1000)
        return TranslateResponse(translatedText=translated, latency=latency)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Translation error: {str(e)}")

@app.post("/translate/batch")
async def translate_batch_endpoint(
    body: List[BatchItem],
    source: str = Query("en"),
    target: str = Query("ru")
):
    if model is None:
        raise HTTPException(status_code=503, detail="Model is not loaded yet")
        
    start_time = time.time()
    results = []
    
    for item in body:
        try:
            translated = translate_text(item.text, source, target)
            results.append({
                "translatedText": translated,
                "provider": "nllb-local",
                "cached": False,
                "latency": 0
            })
        except Exception as e:
            results.append({
                "translatedText": item.text, # fallback to original text on error
                "provider": "nllb-local",
                "cached": False,
                "latency": 0,
                "error": str(e)
            })
            
    total_latency = int((time.time() - start_time) * 1000)
    print(f"[*] Batch translated {len(body)} items in {total_latency}ms")
    return results

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=PORT)
