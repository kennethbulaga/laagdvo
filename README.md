<p align="left">
  <img src="public/favicon.svg" alt="LaagDVO logo" width="64" height="64" />
</p>

# LaagDVO

Find weekend markets, food fairs, gigs, runs, and recurring local events in Davao without creating an account.

Live at [laagdvo.me](https://laagdvo.me).

LaagDVO is a mobile-first web app for Davao City and Samal (IGaCoS). Events hide automatically once their end time passes in Philippine time, while recurring weekly staples keep the schedule active between major festivals.

## What it does

On mobile, the home screen opens in a list view with quick search and filters for time (`All`, `Today`, `This Weekend`, `Ongoing`, `Recurring`), Davao area, and six event categories. Switching to the map loads MapLibre GL v6 with OpenFreeMap vector tiles locked to Davao bounds, category pins, a recenter button, a swipeable preview drawer (Vaul), and a fallback notice if the browser lacks WebGL2. On desktop, the list and map sit side by side edge to edge, with bidirectional pin selection. Filter state stays in the URL so filtered views can be shared.

Each event has its own page at `/events/:slug` with an uncropped poster, a full-screen zoom modal (`<dialog>`), schedule and expiry details in `Asia/Manila` (`UTC+8`), a Google Maps link, a link to the original post, and Web Share support.

Organizers can send an event at `/submit` with a poster image, a link to the original post, and an optional Google Maps link. Posters compress to WebP (`<=1200px`) in the browser before upload. Venue names match against a static list of 30 Davao venues in `src/data/davao-venues.json`, and full Google Maps URLs are parsed for exact coordinates. Submissions go through a Cloudflare Turnstile check and a Supabase Edge Function (`submit-event`) that blocks duplicate links and saves every new entry as `pending`.

Moderators sign in with Google at `/admin`. Only emails in the `private.allowed_admin_emails` table can sign up, and they get `app_metadata.role = 'admin'` through Supabase Auth hooks. The queue flags out-of-area posts, missing pins, and non-social links, and includes a known-venue selector, coordinate paste, a click-to-pin map modal, and a poster replacement upload. Rejecting an event deletes its uploaded poster from Supabase Storage.

## Stack

- React 19, TypeScript, Vite 8, React Router v8, Tailwind CSS v4, shadcn/ui, Vaul, Sonner, Zod v4
- Self-hosted [Allo Variable](https://allo.joshpuckett.me/) (`allo-font`) and `@phosphor-icons/react`
- MapLibre GL JS v6 with [OpenFreeMap](https://openfreemap.org/) (`liberty` style, no API key required)
- Supabase (PostgreSQL with RLS, `posters` Storage bucket, Auth with Google OAuth, Deno Edge Function `submit-event`) and Cloudflare Turnstile
- Hosted on Vercel at `laagdvo.me`

## Local setup

```bash
pnpm install
pnpm dev
```

Without Supabase credentials in `.env`, the app runs in sample mode using local Davao data stored in `sessionStorage`. You can test `/`, `/events/:slug`, `/submit`, and `/admin` right away.

### Connect Supabase

1. Copy `.env.example` to `.env` and fill in your Supabase URL, publishable key, and Turnstile site key:
   ```bash
   cp .env.example .env
   ```
2. Apply the SQL schema and optional sample events in your Supabase project:
   - `supabase/migrations/20261223000001_init_events.sql`
   - `supabase/migrations/20261224000001_admin_google_allowlist.sql`
   - `supabase/seed.sql`
3. Enable the Google provider in Supabase Auth, then turn on the `private.hook_restrict_admin_signup` (Before User Created) and `private.hook_admin_access_token` (Custom Access Token) hooks. Insert your email into `private.allowed_admin_emails`.
4. Add `TURNSTILE_SECRET_KEY` (and `SUPABASE_SECRET_KEY` if not already set) to your Supabase Edge Function secrets, then deploy:
   ```bash
   supabase functions deploy submit-event
   ```

### Deploy

The app deploys to Vercel with the SPA rewrite in `vercel.json`. For a custom domain, point the apex A record at Vercel, add the domain to the Supabase Auth Site URL and Redirect URLs, and add its hostname to the Turnstile widget.

## Scripts

- `pnpm dev`: start the Vite dev server
- `pnpm test`: run invariant checks, strict TypeScript checks, and the Vitest unit suite
- `pnpm typecheck`: run strict TypeScript checks (`tsc -b --noEmit`)
- `pnpm build`: run typecheck and build for production

## License

MIT

Developed by [Kenneth Bulaga](https://kennethbulaga.co/).
