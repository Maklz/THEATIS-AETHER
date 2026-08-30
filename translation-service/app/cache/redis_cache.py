import logging
import hashlib
import redis.asyncio as redis
from app.config.config import REDIS_URL

logger = logging.getLogger("translation_service")

class RedisTranslationCache:
    def __init__(self):
        self.redis_client = None
        self.connected = False

    async def connect(self):
        try:
            self.redis_client = redis.from_url(REDIS_URL, decode_responses=True, socket_connect_timeout=3)
            # Test ping
            await self.redis_client.ping()
            self.connected = True
            logger.info("Successfully connected to Redis cache.")
        except Exception as e:
            logger.warning(f"Failed to connect to Redis at {REDIS_URL}: {e}. Running without cache.")
            self.redis_client = None
            self.connected = False

    def _get_key(self, text: str, source: str, target: str) -> str:
        """
        Creates a SHA256 key based on text, source and target languages
        """
        raw_key = f"{text}:{source}:{target}".encode("utf-8")
        return f"translation:{hashlib.sha256(raw_key).hexdigest()}"

    async def get(self, text: str, source: str, target: str) -> str:
        if not self.connected or not self.redis_client:
            return None
        try:
            key = self._get_key(text, source, target)
            val = await self.redis_client.get(key)
            if val:
                logger.debug(f"Cache hit for key {key}")
                return val
        except Exception as e:
            logger.warning(f"Error reading from Redis cache: {e}")
        return None

    async def set(self, text: str, source: str, target: str, translated: str):
        if not self.connected or not self.redis_client:
            return
        try:
            key = self._get_key(text, source, target)
            # TTL of 30 days
            ttl_seconds = 30 * 24 * 60 * 60
            await self.redis_client.set(key, translated, ex=ttl_seconds)
            logger.debug(f"Cached translation for key {key}")
        except Exception as e:
            logger.warning(f"Error writing to Redis cache: {e}")

    async def is_connected(self) -> str:
        if not self.connected or not self.redis_client:
            return "disconnected"
        try:
            await self.redis_client.ping()
            return "connected"
        except Exception:
            self.connected = False
            return "disconnected"
