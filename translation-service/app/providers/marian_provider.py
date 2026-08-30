import os
import time
import asyncio
import logging
from typing import Dict, Tuple
from transformers import MarianMTModel, MarianTokenizer
from app.config.config import MODEL_CACHE

logger = logging.getLogger("translation_service")

class MarianProvider:
    def __init__(self):
        # Cache for loaded tokenizers and models: { "en-ru": (tokenizer, model) }
        self.models: Dict[str, Tuple[MarianTokenizer, MarianMTModel]] = {}
        self.lock = asyncio.Lock()

    def _get_model_name(self, source: str, target: str) -> str:
        """
        Generates standard Helsinki-NLP model names
        """
        return f"Helsinki-NLP/opus-mt-{source}-{target}"

    def _has_direct_model(self, source: str, target: str) -> bool:
        """
        Determines if a direct Helsinki-NLP model exists.
        Many common pairs are supported.
        """
        # Common Helsinki-NLP language pairs
        direct_pairs = {
            "en-ru", "ru-en", "en-de", "de-en", "en-fr", "fr-en", "en-es", "es-en",
            "en-it", "it-en", "en-pt", "pt-en", "en-uk", "uk-en", "en-pl", "pl-en",
            "en-zh", "zh-en", "en-ja", "ja-en", "en-ko", "ko-en", "en-ar", "ar-en",
            "en-tr", "tr-en", "en-fa", "fa-en"
        }
        return f"{source}-{target}" in direct_pairs

    async def _load_model(self, source: str, target: str) -> Tuple[MarianTokenizer, MarianMTModel]:
        pair_key = f"{source}-{target}"
        
        # Double check loaded models
        if pair_key in self.models:
            return self.models[pair_key]

        model_name = self._get_model_name(source, target)
        logger.info(f"Loading MarianMT model: {model_name} (Cache: {MODEL_CACHE}). This may take some time on first run.")
        
        start_time = time.time()
        
        # Perform block inside thread pool to prevent blocking FastAPI event loop
        def load():
            tokenizer = MarianTokenizer.from_pretrained(model_name, cache_dir=MODEL_CACHE)
            model = MarianMTModel.from_pretrained(model_name, cache_dir=MODEL_CACHE)
            return tokenizer, model

        try:
            tokenizer, model = await asyncio.to_thread(load)
            load_time = (time.time() - start_time) * 1000
            logger.info(f"Model {model_name} loaded successfully in {load_time:.2f}ms.")
            self.models[pair_key] = (tokenizer, model)
            return tokenizer, model
        except Exception as e:
            logger.error(f"Failed to load MarianMT model {model_name}: {e}")
            raise RuntimeError(f"Model {model_name} could not be loaded: {str(e)}")

    async def translate_single(self, text: str, source: str, target: str) -> dict:
        """
        Translates a single string. Handles indirect translations (e.g. de -> ru via de -> en -> ru)
        """
        if not text or text.strip() == "":
            return {"translatedText": text, "provider": "marian", "latency": 0}

        start_time = time.time()

        # Step 1: Check direct model availability
        if self._has_direct_model(source, target):
            try:
                translated_text, model_used = await self._run_inference(text, source, target)
                latency = int((time.time() - start_time) * 1000)
                return {
                    "translatedText": translated_text,
                    "provider": "marian",
                    "model": model_used,
                    "latency": latency
                }
            except Exception as e:
                logger.error(f"Direct translation failed ({source}->{target}): {e}")
                raise e
        else:
            # Step 2: Double-hop indirect translation via English
            # e.g., de -> ru becomes: de -> en -> ru
            logger.info(f"No direct model for {source}->{target}. Running double-hop via 'en'")
            try:
                # 1. Source -> English
                en_res = await self.translate_single(text, source, "en")
                intermediate_text = en_res["translatedText"]
                
                # 2. English -> Target
                final_res = await self.translate_single(intermediate_text, "en", target)
                
                latency = int((time.time() - start_time) * 1000)
                return {
                    "translatedText": final_res["translatedText"],
                    "provider": "marian",
                    "model": f"indirect({source}->en->{target})",
                    "latency": latency
                }
            except Exception as e:
                logger.error(f"Indirect translation failed ({source}->en->{target}): {e}")
                raise e

    async def _run_inference(self, text: str, source: str, target: str) -> Tuple[str, str]:
        """
        Acquires the model, runs PyTorch tokenization and generation
        """
        async with self.lock:
            tokenizer, model = await self._load_model(source, target)

        def infer():
            # Truncation and generation
            inputs = tokenizer(text, return_tensors="pt", truncation=True, padding=True)
            translated_tokens = model.generate(**inputs)
            translated_text = tokenizer.decode(translated_tokens[0], skip_special_tokens=True)
            return translated_text

        translated_text = await asyncio.to_thread(infer)
        return translated_text, self._get_model_name(source, target)

    def get_loaded_models_count(self) -> int:
        return len(self.models)
