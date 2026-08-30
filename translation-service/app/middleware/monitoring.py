import time
import os
import sys
from fastapi import Request
from prometheus_client import Counter, Histogram, Gauge

# Prometheus Metrics definition
REQUEST_COUNT = Counter(
    "translation_requests_total", 
    "Total number of translation requests", 
    ["endpoint", "source", "target"]
)

RESPONSE_TIME = Histogram(
    "translation_response_duration_seconds", 
    "Histogram of response times in seconds", 
    ["endpoint"]
)

CACHE_HITS = Counter(
    "translation_cache_hits_total", 
    "Total number of translation cache hits"
)

CACHE_MISSES = Counter(
    "translation_cache_misses_total", 
    "Total number of translation cache misses"
)

ERRORS_COUNT = Counter(
    "translation_errors_total", 
    "Total number of translation errors", 
    ["endpoint", "error_type"]
)

CPU_USAGE = Gauge(
    "translation_cpu_usage_ratio", 
    "Current CPU usage ratio of the service"
)

MEMORY_USAGE = Gauge(
    "translation_memory_usage_bytes", 
    "Current memory usage of the service in bytes"
)

async def monitoring_middleware(request: Request, call_next):
    # Skip assets or static/docs metrics
    if request.url.path in ["/metrics", "/docs", "/redoc", "/openapi.json", "/health"]:
        return await call_next(request)

    start_time = time.time()
    
    # Estimate system usage
    try:
        # Try getting process memory on Linux/macOS
        if sys.platform != "win32":
            import resource
            # ru_maxrss is in kilobytes on Linux, bytes on macOS
            multiplier = 1024 if sys.platform != "darwin" else 1
            MEMORY_USAGE.set(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * multiplier)
    except Exception:
        pass

    try:
        # Estimate CPU usage
        load = os.getloadavg()[0] / os.cpu_count() if hasattr(os, "getloadavg") else 0.1
        CPU_USAGE.set(load)
    except Exception:
        pass

    # Process request
    try:
        response = await call_next(request)
        duration = time.time() - start_time
        
        # Log response time
        RESPONSE_TIME.labels(endpoint=request.url.path).observe(duration)
        
        return response
    except Exception as e:
        ERRORS_COUNT.labels(endpoint=request.url.path, error_type=type(e).__name__).inc()
        raise e
