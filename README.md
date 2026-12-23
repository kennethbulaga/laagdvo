# LaagDVO

**What's happening in Metro Davao today and this weekend—in under 10 seconds.**

LaagDVO is a fast, zero-login mobile-first web app for discovering pop-up markets, food fairs, live gigs, fun runs, festivals, and recurring local staples across Metro Davao (Davao City + Samal).

## Features

- **List-first on mobile, split view on desktop:** Filter by time (`All`, `Today`, `This Weekend`, `Ongoing`, `Recurring`), Metro Davao area, and 6 color-coded categories—synced to URL query parameters.
- **Interactive Metro Davao Map:** Lazy-loaded MapLibre GL v6 + OpenFreeMap vector tiles locked to Metro Davao bounds, with chunky category pins, finger-tracked mobile preview drawers (Vaul), and automatic WebGL2 fallback.
- **Asia/Manila Timezone & Auto-Expiry:** Interval-overlap scheduling and `recurrence_days` computed strictly in `UTC+8`, with urgency cues (`LAST DAY!`, `ENDS IN XD`, `UNTIL ...`) and automatic expiry after `end_at`.
- **Shareable Event Pages (`/events/:slug`):** Uncropped poster display with native `<dialog>` zoom lightbox, schedule/venue/fee breakdown, Google Maps directions, original FB/IG link, and Web Share.
- **Zero-Friction Submission (`/submit`):** Drag-and-drop poster upload with in-browser WebP compression (`<=1200px`), curated Metro Davao venue auto-pinning (`davao-venues.json`), Google Maps URL coordinate parsing, and Cloudflare Turnstile anti-spam via Supabase Edge Function (`submit-event`).
- **Moderation Queue (`/admin`):** Admin-only curation (`app_metadata.role = 'admin'`) with triage flags, known-venue/Maps/click-to-pin map picker, poster replacement, and automatic Storage cleanup on reject.

## Tech Stack

- **Frontend:** Vite 8 + React 19 + strict TypeScript + React Router v8 + Tailwind CSS v4 + shadcn/ui + Vaul + Sonner + Zod v4
- **Typography & Icons:** Self-hosted [Allo Variable](https://allo.joshpuckett.me/) (`allo-font`) + `@phosphor-icons/react`
- **Maps:** MapLibre GL JS v6 + [OpenFreeMap](https://openfreemap.org/) (`liberty` vector tiles, zero API key)
- **Backend:** Supabase (PostgreSQL + RLS, Storage `posters` bucket, Auth, Deno Edge Function `submit-event`) + Cloudflare Turnstile

## Local Development

```bash
pnpm install
pnpm dev
```

LaagDVO runs immediately in **local demo mode** using curated Metro Davao seed data (`sessionStorage`) when Supabase env vars are not set—so you can preview `/`, `/events/:slug`, `/submit`, and `/admin` out of the box.

### Connecting Supabase

1. Copy `.env.example` to `.env` and set your public keys:
   ```bash
   cp .env.example .env
   ```
2. Run the SQL migration and optional seed data in your Supabase project:
   - `supabase/migrations/20261223000001_init_events.sql`
   - `supabase/seed.sql`
3. Set `app_metadata.role = 'admin'` on your admin account in Supabase Auth.
4. Set `TURNSTILE_SECRET_KEY` (and `SUPABASE_SECRET_KEY`) in Supabase Edge Function secrets, then deploy:
   ```bash
   supabase functions deploy submit-event
   ```

## Scripts

- `pnpm dev` — start Vite dev server
- `pnpm typecheck` — strict TypeScript check (`tsc -b --noEmit`)
- `pnpm build` — typecheck and production build

## License

MIT
