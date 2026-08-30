import time
import logging
from typing import List, Dict, Optional
from fastapi import FastAPI, Request, Response, Query, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from langdetect import detect as detect_lang

# Import configurations and local classes
from app.config.config import TRANSLATION_PORT, LOG_LEVEL, SUPPORTED_LANGUAGES, MAX_BATCH, MAX_LENGTH
from app.providers.marian_provider import MarianProvider
from app.cache.redis_cache import RedisTranslationCache
from app.utils.text_processor import clean_markup, mask_entities, unmask_entities
from app.middleware.monitoring import monitoring_middleware, REQUEST_COUNT, CACHE_HITS, CACHE_MISSES, ERRORS_COUNT

# Configure logging
logging.basicConfig(
    level=logging.INFO if LOG_LEVEL == "info" else logging.DEBUG,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("translation_service")

app = FastAPI(
    title="THEATIS Translation Service",
    description="High-performance machine translation API for the THEATIS OSINT platform powered by Helsinki-NLP MarianMT.",
    version="1.0"
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Custom metrics monitoring middleware
@app.middleware("http")
async def monitor_requests(request: Request, call_next):
    return await monitoring_middleware(request, call_next)

# Initialize provider and cache
marian_provider = MarianProvider()
cache = RedisTranslationCache()

@app.on_event("startup")
async def startup_event():
    await cache.connect()
    logger.info("THEATIS Translation Service has started up.")

# Pydantic Schemas
class TranslateRequest(BaseModel):
    text: str
    source: str = "en"
    target: str = "ru"

class TranslateResponse(BaseModel):
    translatedText: str
    provider: str = "marian"
    cached: bool
    latency: int

class BatchItem(BaseModel):
    text: str

class DetectRequest(BaseModel):
    text: str

@app.post("/translate", response_model=TranslateResponse)
async def translate_endpoint(body: TranslateRequest):
    """
    Translates a single text segment. Cleans markup and preserves technical entities.
    """
    if len(body.text) > MAX_LENGTH:
        raise HTTPException(status_code=400, detail=f"Text exceeds maximum length of {MAX_LENGTH} characters.")

    start_time = time.time()
    
    # Auto-detection of language if source is set to 'auto'
    source_lang = body.source.lower()
    if source_lang == "auto":
        try:
            detected = detect_lang(body.text)
            source_lang = detected if detected in SUPPORTED_LANGUAGES else "en"
            logger.info(f"Auto-detected language for text: {source_lang}")
        except Exception:
            source_lang = "en"

    target_lang = body.target.lower()

    # Track Prometheus requests
    REQUEST_COUNT.labels(endpoint="/translate", source=source_lang, target=target_lang).inc()

    try:
        # 1. Cleanup markup and unwanted formatting
        cleaned_text = clean_markup(body.text)
        if not cleaned_text:
            return TranslateResponse(
                translatedText="",
                cached=False,
                latency=0
            )

        # 2. Mask technical and forbidden entities
        masked_text, mask_map = mask_entities(cleaned_text)

        # 3. Check Redis Cache using masked text
        cached_val = await cache.get(masked_text, source_lang, target_lang)
        if cached_val is not None:
            CACHE_HITS.inc()
            # Restore entities
            final_text = unmask_entities(cached_val, mask_map)
            latency = int((time.time() - start_time) * 1000)
            logger.info(f"[Translate] Cache hit for '{body.text[:30]}...' -> Latency: {latency}ms")
            return TranslateResponse(
                translatedText=final_text,
                cached=True,
                latency=latency
            )

        # 4. Cache Miss - Translate using MarianMT model
        CACHE_MISSES.inc()
        res = await marian_provider.translate_single(masked_text, source_lang, target_lang)
        translated_masked = res["translatedText"]

        # Save masked translation to cache
        await cache.set(masked_text, source_lang, target_lang, translated_masked)

        # 5. Restore entities
        final_text = unmask_entities(translated_masked, mask_map)
        latency = int((time.time() - start_time) * 1000)
        
        logger.info(f"[Translate] Translated '{body.text[:30]}...' -> Latency: {latency}ms (model: {res.get('model', 'direct')})")
        
        return TranslateResponse(
            translatedText=final_text,
            cached=False,
            latency=latency
        )

    except Exception as e:
        logger.error(f"Error during translation: {e}", exc_info=True)
        ERRORS_COUNT.labels(endpoint="/translate", error_type=type(e).__name__).inc()
        raise HTTPException(status_code=500, detail=f"Translation failed: {str(e)}")

@app.post("/translate/batch")
async def translate_batch_endpoint(
    body: List[BatchItem],
    source: str = Query("en", description="Source language"),
    target: str = Query("ru", description="Target language")
):
    """
    Translates a list of text segments. Cleans markup and preserves entities.
    """
    if len(body) > MAX_BATCH:
        raise HTTPException(status_code=400, detail=f"Batch size exceeds maximum of {MAX_BATCH} items.")

    start_time = time.time()
    results = []

    # Process sequentially or with asyncio.gather to satisfy queue and rate limits
    for item in body:
        try:
            # We reuse translate_endpoint logic internally
            req_body = TranslateRequest(text=item.text, source=source, target=target)
            res = await translate_endpoint(req_body)
            results.append(res)
        except Exception as e:
            results.append({
                "translatedText": item.text, # fallback to original
                "provider": "marian",
                "cached": False,
                "latency": 0,
                "error": str(e)
            })

    total_latency = int((time.time() - start_time) * 1000)
    logger.info(f"[Batch] Processed batch of {len(body)} items in {total_latency}ms.")
    return results

@app.post("/detect")
async def detect_endpoint(body: DetectRequest):
    """
    Detects language of a given text segment
    """
    try:
        lang = detect_lang(body.text)
        return {"language": lang}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Language detection failed: {str(e)}")

@app.get("/languages")
async def languages_endpoint():
    """
    Returns all supported language codes
    """
    return {
        "supported_languages": SUPPORTED_LANGUAGES,
        "default_source": "en",
        "default_target": "ru"
    }

@app.get("/health")
async def health_endpoint():
    """
    Health check endpoint returning status of services and loaded models
    """
    cache_status = await cache.is_connected()
    return {
        "status": "ok",
        "provider": "MarianMT",
        "modelsLoaded": marian_provider.get_loaded_models_count(),
        "cache": cache_status
    }

@app.get("/metrics")
async def metrics_endpoint():
    """
    Exposes metrics for Prometheus monitoring scrapers
    """
    from prometheus_client import generate_latest, CONTENT_TYPE_LATEST
    return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)
