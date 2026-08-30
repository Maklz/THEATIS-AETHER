# THEATIS Translation Service (MarianMT Edition)

Highly optimized, self-contained machine translation service designed for the **THEATIS** OSINT/security analytics platform. It leverages local **Helsinki-NLP MarianMT** models for lightning-fast translations, local cache memory with **Redis**, and structured data cleanup with entity-masking pipelines (preserving CVE, hashes, weapon models, etc.).

---

## Features

- **Local Inference**: Completely self-hosted, offline-first. No third-party APIs (Google, Yandex, DeepL, LibreTranslate) used.
- **Auto Model Selection**: Dynamically matches requested language pairs to Helsinki-NLP HuggingFace models.
- **Double-Hop Translation**: Auto-translates non-direct language pairs by hopping through English (`source -> en -> target`).
- **Entity Masking & Preservation**: Regular expression pipelines extract and protect sensitive entities (e.g., CVEs, IP addresses, hashes, MITRE IDs, domains, weapons like HIMARS, Patriot) so they are preserved perfectly in translation.
- **Fast Caching**: Local Redis cache serves translation memory, keeping latency under 5ms for cached keys.
- **Batch Pipeline**: Supports translating batches up to 100 documents concurrently with asyncio.
- **Prometheus Metrics**: Exposes endpoints for scraping request rates, latency, errors, cache statistics, and CPU/memory profiles.
- **Swagger Documentation**: Self-documenting OpenAPI routes with visual testing dashboards.

---

## Architecture

```
THEATIS Ecosystem
│
├── frontend (React + Vite)
├── backend (Express Node/TS) ─── [TranslationClient SDK]
├── database
└── translation-service (FastAPI + PyTorch) ◄── [Redis Memory]
```

---

## Directory Structure

```
translation-service/
│
├── app/
│   ├── __init__.py
│   ├── main.py                # Core FastAPI app & endpoints
│   ├── config/
│   │   ├── __init__.py
│   │   └── config.py          # Port, cache sizes, and language support
│   ├── providers/
│   │   ├── __init__.py
│   │   └── marian_provider.py # MarianMT inference engine & model downloader
│   ├── cache/
│   │   ├── __init__.py
│   │   └── redis_cache.py     # Translation memory Redis client
│   ├── utils/
│   │   ├── __init__.py
│   │   └── text_processor.py  # Markup strip & sensitive entity mask/unmask
│   └── middleware/
│       ├── __init__.py
│       └── monitoring.py      # Prometheus exporter & systems monitor
│
├── Dockerfile
├── docker-compose.yml
├── requirements.txt
└── README.md
```

---

## Installation & Deployment

Deploying the complete stack is done in a single command using Docker Compose. Models are downloaded on-demand and cached persistently inside a Docker volume.

### Run with Docker Compose

```bash
docker compose up -d --build
```

Verify that the containers are active:
```bash
docker compose ps
```

The server binds to port `7860`. You can visit:
- **API Documentation**: `http://localhost:7860/docs`
- **Prometheus Metrics**: `http://localhost:7860/metrics`
- **Health Check**: `http://localhost:7860/health`

---

## Configurations (.env)

The following variables can be set in `.env` or passed via compose variables:

| Variable | Default | Description |
|---|---|---|
| `TRANSLATION_PORT` | `7860` | HTTP port the FastAPI service listens on |
| `REDIS_URL` | `redis://redis:6379/0` | Connection string for cache Redis database |
| `MODEL_CACHE` | `/models` | Directory path where HuggingFace caches models |
| `LOG_LEVEL` | `info` | Level of application logs (`debug`, `info`, `warn`) |
| `MAX_BATCH` | `100` | Maximum items allowed in `/translate/batch` |
| `MAX_LENGTH` | `100000` | Maximum character length for translation inputs |

---

## Supported Languages

Minimum set of 15 fully tested languages:
- **English** (`en`)
- **Russian** (`ru`)
- **German** (`de`)
- **French** (`fr`)
- **Spanish** (`es`)
- **Portuguese** (`pt`)
- **Italian** (`it`)
- **Polish** (`pl`)
- **Turkish** (`tr`)
- **Arabic** (`ar`)
- **Persian** (`fa`)
- **Chinese** (`zh`)
- **Japanese** (`ja`)
- **Korean** (`ko`)
- **Ukrainian** (`uk`)

---

## REST API Reference

### 1. Translate Single text
- **Endpoint**: `POST /translate`
- **Payload**:
```json
{
  "text": "The threat actor used CVE-2023-38831 to compromise systems. HIMARS was spotted in Kyiv.",
  "source": "en",
  "target": "ru"
}
```
- **Response**:
```json
{
  "translatedText": "Угрожающий субъект использовал CVE-2023-38831 для компрометации систем. HIMARS был замечен в Киеве.",
  "provider": "marian",
  "cached": false,
  "latency": 140
}
```

### 2. Batch Translation
- **Endpoint**: `POST /translate/batch?source=en&target=ru`
- **Payload**:
```json
[
  { "text": "HIMARS missile systems were deployed near the eastern front." },
  { "text": "Analyzing potential vulnerabilities related to CVE-2021-44228." }
]
```
- **Response**:
```json
[
  {
    "translatedText": "Ракетные системы HIMARS были развернуты вблизи восточного фронта.",
    "provider": "marian",
    "cached": true,
    "latency": 4
  },
  {
    "translatedText": "Анализ потенциальных уязвимостей, связанных с CVE-2021-44228.",
    "provider": "marian",
    "cached": false,
    "latency": 132
  }
]
```

### 3. Detect Language
- **Endpoint**: `POST /detect`
- **Payload**:
```json
{ "text": "Hallo zusammen, wie geht es euch?" }
```
- **Response**:
```json
{ "language": "de" }
```

### 4. Service Health
- **Endpoint**: `GET /health`
- **Response**:
```json
{
  "status": "ok",
  "provider": "MarianMT",
  "modelsLoaded": 2,
  "cache": "connected"
}
```

---

## Integration with NodeJS Backend

In THEATIS backend, use the supplied **NodeJS Translation SDK Client** (`TranslationClient`) to interact with this service.

### Example Usage:

```typescript
import { TranslationClient } from './services/TranslationClient';

const client = new TranslationClient('http://localhost:7860');

// Translate
const res = await client.translate("Hello Patriot missile system!", "en", "ru");
console.log(res.translatedText); 
// "Привет Patriot ракетная система!" (Patriot is kept original)
```
