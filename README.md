# Party Budget Planner (Public Beta)

A joyful, responsive Progressive Web App (PWA) combining a deterministic party quantity & budget calculator, a real-world Mexican store price comparison & multi-store optimizer, Google Maps nearby store discovery, and an AI shopping assistant.

## Core Capabilities

- **Party Configuration & Serving Formulas:** Event type, guest count with optional adults/children split, duration, max budget, currency (`MXN` default + 6 currencies), appetite, meal vs. snacks mode, dietary restrictions, and fully editable per-guest serving assumptions.
- **Product & Price Calculator:** Instant budget recalculation, price provenance tags (**Actual**, **Calculated**, **Estimated**, **Price Needed**), unit pricing (`$/100g`, `$/L`, `$/slice`), and side-by-side comparison shelf.
- **Real-World Store Price Comparison Engine (MX):** Normalized price comparison across Domino's Pizza, Little Caesars, Pizza Hut, OXXO, 7-Eleven, Walmart, Soriana, Chedraui, Bodega Aurrera, and local bakeries; restaurant bundle vs. individual evaluation; Pickup vs. Delivery complete cost (delivery/service fees, min order, discounts, tax, travel); and fee-aware Smart Multi-Store optimization.
- **Google Maps Platform & Nearby Stores:** Optional device geolocation, city/postal code/address search, radius & category filters, interactive Google Map (with proximity radar fallback), branch-to-price-comparison linking, preferred/excluded store controls, and multi-stop shopping route optimization.
- **AI Party Shopping Assistant:** Supports Google Gemini or OpenAI-compatible APIs via backend `.env` keys plus a built-in deterministic **Local Calculation Assistant** fallback.
- **Installable Mobile PWA:** Web App Manifest (`standalone`), custom app icons (`192×192`, `512×512`, maskable, Apple Touch `180×180`), Service Worker with offline fallback (`offline.html`), Android install prompt, and iOS Add-to-Home-Screen guide.

## Local Development

**Requirements:** Node.js 22.13+ and npm 10+.

```bash
npm install
cp .env.example .env
npm run dev
```

- Frontend (Vite): `http://localhost:5173`
- Backend API (Express + built-in `node:sqlite`): `http://localhost:3001`

## Production Build & Self-Hosting

```bash
npm run build
npm start
```

### Deployment Options Included

1. **GitHub Pages (Static PWA — HTTPS):** Automated workflow at `.github/workflows/deploy-pages.yml` builds with `VITE_BASE_PATH=/BirthdayCalculator/` and deploys to GitHub Pages. All deterministic calculations, local AI assistant, store comparison engine, nearby map fallback, and browser persistence work offline/client-side; optionally set `VITE_API_BASE_URL` to connect to a hosted backend.
2. **Render / Railway / Docker (Full-Stack Node + SQLite + AI + Google Maps):**
   - `Dockerfile` (multi-stage Node 22 non-root image with `/app/data` SQLite persistence and healthcheck)
   - `render.yaml` (one-click Render Blueprint with HTTPS and persistent disk)

## Security & Production Environment Variables

Never expose server keys in frontend code. Configure secrets strictly on the backend (see `.env.example`):

- `ALLOWED_ORIGINS` — Comma-separated production CORS allowlist.
- `GEMINI_API_KEY` / `OPENAI_API_KEY` — Server-side AI assistant credentials.
- `GOOGLE_MAPS_SERVER_API_KEY` — Restricted by IP/API to Places API (New), Geocoding API, and Routes API.
- `GOOGLE_MAPS_BROWSER_API_KEY` — Restricted by HTTP referrer to Maps JavaScript API only.
- Built-in sliding-window rate limiting protects `/api/*` (`120 req/min`) and `/api/ai` + `/api/maps` (`25 req/min`).

## Tests & Linting

```bash
npm test      # 19 Vitest unit tests (calculator, recommendations, assistant, store comparisons, maps/routes)
npm run lint  # oxlint
npm run build # TypeScript + Vite production bundle
```
