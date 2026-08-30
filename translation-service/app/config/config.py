import os
from dotenv import load_dotenv

load_dotenv()

TRANSLATION_PORT = int(os.getenv("TRANSLATION_PORT", "7860"))
REDIS_URL = os.getenv("REDIS_URL", "redis://redis:6379/0")
MODEL_CACHE = os.getenv("MODEL_CACHE", "/models")
LOG_LEVEL = os.getenv("LOG_LEVEL", "info").lower()
MAX_BATCH = int(os.getenv("MAX_BATCH", "100"))
MAX_LENGTH = int(os.getenv("MAX_LENGTH", "100000"))

# Ensure cache directory exists
os.makedirs(MODEL_CACHE, exist_ok=True)

# Minimum languages supported as requested by the spec
SUPPORTED_LANGUAGES = [
    "en", "ru", "de", "fr", "es", "pt", "it", "pl", "tr", "ar", "fa", "zh", "ja", "ko", "uk"
]
