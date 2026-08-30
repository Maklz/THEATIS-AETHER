# Aether Flow — Continuous Intelligence Operating System

> **From signal to decision in one continuous flow.**

Aether Flow is a professional SaaS platform designed for security teams, risk managers, geopolitical analysts, and investigative specialists. It unifies threat stream harvesting, AI-driven entity enrichment, interactive geo-risk mapping, and scenario modeling into a continuous intelligence workflow.

---

## 🚀 Key Modules

1. **Flow Hub** — Real-time telemetry, signal density indicators, and system state.
2. **Threat Stream** — Multi-source feed (RSS, OSINT streams, Telegram, Reddit, X) with automated categorization.
3. **Cognitive Core** — Generative AI synthesis (powered by Gemini) for deep threat analysis and executive summaries.
4. **Recon** — Observational monitoring, satellite telemetry, and facility asset tracking.
5. **Geo Risk Map** — Interactive Leaflet-based geospatial visualization of global events and security risks.
6. **Strategic Scenarios** — Predictive cascade modeling and impact factor simulation.
7. **OSINT Forensics** — Fact-checking tools, text verification, and source origin extraction.
8. **Knowledge Graph** — Interactive relation graph connecting actors, organizations, locations, and events.
9. **Source Registry** — Trust scoring, tier classifications (S, S+, A, B), and stream health monitoring.
10. **Workspace** — Personal analytical dashboard, export history, and bookmark manager.
11. **AI Agents Complex** — Autonomous investigative sub-agents running targeted OSINT routines.

---

## 🔒 Security & Key Management

> [!CAUTION]
> **API Key Safety Notice**: Ensure all production API keys (Gemini, Telegram, SMTP, Payment gateways) are stored strictly in your environment variables (`.env`) or secret manager. Never commit raw credentials to version control. If migrating from older development builds, **rotate all previously used API keys immediately**.

---

## 🛠️ Tech Stack

- **Frontend**: React 19, Vite, Tailwind CSS, Motion, Lucide Icons, Leaflet
- **Backend**: Node.js, Express, tsx, esbuild
- **AI Core**: `@google/genai` (Gemini API)
- **Exports**: jsPDF for PDF dossier generation
- **PWA**: Mobile-responsive, iOS WebApp compatible with offline manifest support

---

## 🚀 Quick Start

1. Copy `.env.example` to `.env` and fill in your keys:
   ```bash
   cp .env.example .env
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run dev server:
   ```bash
   npm run dev
   ```
4. Build for production:
   ```bash
   npm run build
   npm start
   ```

---

## ⚖️ SaaS Architecture & Multi-Tenancy

Aether Flow includes modular hooks for SaaS expansion:
- Built-in multi-tier subscription plans (Free Trial, Professional, Enterprise).
- Webhook endpoints for payment providers (T-Bank, Cryptomus).
- Modular subscriber queues for email alerts and Telegram channels.
