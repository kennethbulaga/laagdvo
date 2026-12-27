# AGENTS.md — LaagDVO

## Project Stack
Vite 8.4 + React 19 + strict TypeScript 7 + React Router v8 (library mode) + Tailwind CSS v4 (`@tailwindcss/vite`) + shadcn/ui + Zod v4 + MapLibre GL v6 (OpenFreeMap) + Supabase (Postgres/RLS, Storage, Edge Functions).

## Skill Routing
- **Visual System (`DESIGN.md` wins):** Follow `DESIGN.md` (adapted from `.agents/skills/duolingo-design`). It overrides `house-design-system` and any minimalist global aesthetic defaults.
- **Structure & Primitives:** Apply `modern-web-guidance` (native HTML/CSS APIs & Baseline fallbacks), `ui-guardrails`, and `shadcn` for accessibility, forms, dialogs, sheets, and tap targets.
- **Maps:** Load `.agents/skills/maplibre-v6-migration`, `maplibre-source-wiring`, `maplibre-sprites-icons`, and `maplibre-cartography` whenever working on MapLibre or pins.
- **Mobile, Motion & QA:** Load `.agents/skills/animate`, `gestures`, `animation-performance`, `fix-layout-shift`, `break-ui`, `review-animations`, plus global `_on-demand/mobile-native` and `_on-demand/choreograph` when building or auditing interactions.
- **Database & Backend:** Always load `@[plugin:supabase]` (`supabase` + `supabase-postgres-best-practices`) before writing or modifying SQL, migrations, RLS policies, Storage policies, or Edge Functions.

## Architecture Standards (Vite SPA + Supabase)
- **Colocation:** Group by route/feature (`src/features/<feature>/` with local components, hooks, and helpers). Only shared primitives live in `src/components/ui/` and `src/lib/`. Never dump route-specific files into a global `components/` folder.
- **Mutations & Security:**
  - Validate every external/user input with **Zod v4** (`z.iso.datetime({ offset: true })`, enum schemas).
  - Public writes (`/submit`) go exclusively through the Turnstile-verified Supabase Edge Function (`submit-event`) using `sb_secret_...` — never allow direct `anon` INSERTs via RLS.
  - Admin writes (`/admin`) rely on Supabase RLS checking `(select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'`. Inside any Edge Function verifying a user JWT, call `supabase.auth.getUser()` (never trust `getSession()` server-side).
- **Strict TypeScript:** No `any` (enforced by `oxlint` via `typescript/no-explicit-any` in `.oxlintrc.json` and `pnpm lint` / `pnpm check`). Type untrusted payloads as `unknown` and parse them with Zod v4. Explicitly type props, Zod-inferred payloads, and Supabase query shapes. Favor SRP, KISS, and DRY.
- **Styling:** Use Tailwind CSS v4 tokens from `DESIGN.md` and shadcn/ui. Extract repeated or multi-variant utility strings into `cva` wrapper components instead of inline class bloat. Zero `backdrop-blur` over MapLibre WebGL canvases.
- **UI & Map Invariants (`pnpm check`):** Use `box-shadow` + `transform` (not `border-width`) for 3D press states; keep Event Detail posters uncropped (`object-contain` / `aspect-square`) for 1:1 and 4:5 FB/IG posters; use `"Davao"` / `"Davao & Samal"` (never `"Metro Davao"`) in copy and schema (`is_davao`, `DAVAO_BOUNDS`), and keep desktop split panes full-bleed `w-full`. Keep MapLibre wrappers at a definite height (`absolute inset-0`), separate desktop-only `hoveredEventId` from click `selectedEventId`, and mutate `Marker` DOM states in place instead of rebuilding markers on hover/select.
- **React Effects & Client Perf (`pnpm check`):** Never use `useEffect` for derived state or resetting state on prop/filter changes (enforced by `scripts/check-invariants.mjs`); reserve `useEffect` for external systems (MapLibre, `<dialog>`, browser listeners, head sync). Lazy-load secondary routes in `App.tsx`, and read/invalidate the in-memory TTL cache in `src/lib/events-api.ts` for published event queries.
- **Timezone & Pinning:** Store `timestamptz` in UTC; compute `Today` / `This Weekend` overlap and `recurrence_days` strictly in `Asia/Manila` (`UTC+8`). Lazy-load MapLibre via dynamic `import()` and guard for `window.WebGL2RenderingContext`.
- **Edge Ingest & Security Invariants (`pnpm check`):** Keep `supabase/functions/_shared/venues.ts` synced with `src/data/davao-venues.json` and free of Deno `npm:`/`jsr:` imports (so Vitest can test pure venue/geo helpers), default Gemini to `GEMINI_MODEL ?? 'gemini-3.5-flash-lite'`, run long Telegram `/discover` work via `EdgeRuntime.waitUntil` (never `await` inline inside webhook handlers), parse structured SerpApi `google_events` deterministically in TS, cap parallel Apify Actor URLs with `memory<=2048` and `Authorization: Bearer` (never `?token=`), dedupe events by `[start_at, end_at]` interval overlap, use `safeFetchPublicHttps()` (never `redirect: 'follow'`), allowlist CORS origins (never `'*'`), and never reference `user_metadata` in SQL migrations/RLS (enforced by `scripts/check-invariants.mjs`).
