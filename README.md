# Overseas Dramas

Phase 1 clean monorepo baseline for the overseas short-drama platform, initialized from the core domain architecture without domestic QA dumps or machine-specific artifacts.

## Workspace Structure

- `apps/server` — Fastify API, ingest, and worker runtime (`catalog`, `assets`, `engagement`, `analytics`, `identity`, `admin`, `support`)
- `apps/admin-web` — Vue 3 + Element Plus operations & content management console
- `packages/contracts` — OpenAPI specifications, Zod schemas, and generated typed client SDKs
- `infra` — Docker, Compose, Kubernetes, CVM, and observability configuration
- `qa` — API, security, boundary, and browser acceptance suites
- `apps/miniapp` — uni-app reference client kept temporarily for Phase 2 UX/API parity (domestic `appid` cleared; to be superseded by the dedicated overseas client)

## Prerequisites

- Node.js `24.x` (`>=24 <25`)
- `pnpm` `10.x`
- Docker (for MySQL, Redis, ClickHouse, and full local verification)
- `ffmpeg` / `ffprobe` and Chromium / Playwright (for media and browser QA suites)

## Key Commands

```sh
pnpm install
pnpm typecheck
pnpm build
pnpm test
pnpm check:boundaries
pnpm check:api-callers
pnpm dev:server
pnpm dev:admin
```

## Phase 2 Overseas Adaptation Roadmap

1. **Authentication & Site Resolution**: Replace WeChat login/session adapters with anonymous guest-first playback plus Google / Apple Sign-In / email OTP, and resolve sites by domain host or app bundle ID.
2. **Payments & Multi-Currency**: Replace WeChat Pay with Stripe (Apple Pay / Google Pay), PayPal, and Apple IAP / Google Play Billing, migrating pricing from RMB fen to `currency` + minor units.
3. **Global Media, CDN & Subtitles**: Replace domestic VOD/storage adapters with global object storage & CDN (e.g. Cloudflare R2/Stream or AWS S3/CloudFront), adaptive HLS playback, and multi-language subtitle tracks (WebVTT/SRT).
4. **Internationalization & Timezones**: Add multi-language catalog metadata, localized agreements, and configurable market timezones for check-in boundaries and reporting.
5. **Overseas Client & Compliance**: Launch the dedicated overseas frontend (Mobile Web/H5 or native App), ad attribution (Meta/TikTok/Google/MMP), and GDPR/CCPA/App Store compliance flows.
