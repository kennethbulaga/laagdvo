# DESIGN.md — LaagDVO (Modern Gamified Davao Edition)

> Precedence: This file is the aesthetic source of truth for `laagdvo` and overrides `house-design-system` and generic minimalist defaults. Structural UX, accessibility (`ui-guardrails`, `shadcn`), and mobile/motion engineering (`mobile-native`, `emil-design-eng`, `animate`, `gestures`) remain in force.

## 1. Visual Theme & Atmosphere
Modern, disciplined, and joyfully tactile—combining **`duolingo-design`** chunky 3D affordances with **2026 consumer-app color restraint** (like modern Duolingo, Partiful, Luma, and Airbnb) anchored to **Davao City's signature Mt. Apo Green**:
- **1-Brand-Color Chrome Rule (No Rainbow UI):** Keep the top bar crisp white (`#ffffff`) with a `2px` bottom border, and use **one** primary brand color (**Mt. Apo Green `#22c55e` / `#16a34a`**) for the logo tile, active time pills, and main CTAs (`+ Submit`, `Open in Google Maps`, `Submit for Review`). Floating `LIST | MAP` switch stays **Deep Ink `#2b2b2b`** so chrome never fights the colorful event posters or map pins.
- **Color Means Content:** Bright colors (Mango, Chili, Waling-Waling Purple, Gulf Blue, Kadayawan Gold, Park Green) are reserved strictly for the **6 Category Medallions & Map Pins**, plus **Kadayawan Gold (`#ffc800`)** as the single warm highlight stamp (`FREE!` / `RECURRING`).
- **Chunky 3D Tactile Craft:** `2px` solid borders and `4px–5px` solid bottom-shadows on buttons, category medallions, cards, and the floating `LIST | MAP` game switch that physically depress on tap.
- **Bright White Poster Frames (`#ffffff` / `#f7f7f7`):** Event cards stay clean inside so noisy Davao Facebook/IG posters stay the hero.
- **Zero Fake Game Mechanics:** No XP, streaks, leaderboards, or login walls—just fast, joyful `<10s` local discovery.
- **Solid-First Over WebGL:** Floating controls over MapLibre use solid `#ffffff` or `#2b2b2b` with crisp borders + bottom lip. **Zero `backdrop-blur`** over map canvases.

## 2. Color Palette & Tokens (1-Brand-Color Budget)

### Chrome & Brand Accents
| Role | Token | Hex | Deep (3D Shadow/Press) | Pale (Soft Fill) | Usage |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Primary (Mt. Apo Green)** | `--brand` | `#22c55e` | `#16a34a` | `#dcfce7` | Header banner, active time pill, primary CTAs (`Open in Google Maps`, `Submit for Review`, `View Details`) |
| **Highlight (Kadayawan Gold)** | `--gold` | `#ffc800` | `#d9a700` | `#fff8d6` | Single warm stamp accent (`FREE!`, `RECURRING`, featured staples) |
| **Floating Control (Deep Ink)** | `--ink` | `#2b2b2b` | `#141414` | `#f2f2f2` | Floating `LIST \| MAP` switch, primary text, crisp high-contrast chrome |
| **Focus Ring (Gulf Blue)** | `--gulf` | `#1cb0f6` | `#1287bf` | `#e4f6ff` | Input focus rings & Sports category only (not general chrome buttons) |
| **Danger (Cardinal Red)** | `--danger` | `#e53935` | `#b71c1c` | `#ffeaea` | Reject actions in `/admin`, validation errors (WCAG AA contrast) |

### 6 Category Medallion & Map Pin Colors (Content Only)
| Category | Fill | Deep Shadow | Soft Tint |
| :--- | :--- | :--- | :--- |
| `market` | `#ff9600` (Mango) | `#cc7a00` | `#fff3e0` |
| `food` | `#ff4b4b` (Chili) | `#cc3b3b` | `#ffeaea` |
| `music` | `#d946ef` (Waling-Waling) | `#a21caf` | `#fae8ff` |
| `sports` | `#1cb0f6` (Gulf Blue) | `#1287bf` | `#e4f6ff` |
| `festival` | `#ffc800` (Kadayawan Gold) | `#d9a700` | `#fff8d6` |
| `community` | `#22c55e` (Mt. Apo Green) | `#16a34a` | `#dcfce7` |

### Surfaces & Borders
- **Canvas (`--bg-canvas`):** `#ffffff`
- **Subtle Surface (`--bg-subtle`):** `#f7f7f7`
- **Inset / Disabled (`--bg-muted`):** `#e5e5e5`
- **Primary Ink (`--ink-primary`):** `#2b2b2b`
- **Secondary Ink (`--ink-secondary`):** `#595959` (WCAG AA on white)
- **Muted / Placeholder (`--ink-muted`):** `#767676`
- **Default Border (`--border-default`):** `#e5e5e5` (`2px solid`)
- **Chunky Frame Border (`--border-hover`):** `#cfcfcf`

## 3. Typography & Icons
- **Typeface:** Self-hosted **`Allo`** (`allo-font@1.2.5`, OFL WOFF2—zero Google Fonts requests), utilizing its 3 variable axes (`opsz` `9–32`, `wght` `100–900`, `ROND` `0–100`) and OpenType features:
  - **Display / Headings / Buttons / Chips (`font-allo-round`):** `"ROND" 100`, weight `800` ExtraBold (`900` for brand/stickers), `ss05` (round dots).
  - **Stamp Stickers (`font-allo-stamp`):** `"ROND" 100`, `case` (lifted punctuation beside uppercase like `FREE! • TONIGHT`), `ss05`, `tnum`.
  - **Body / Venues / Descriptions (`font-allo-friendly`):** `"ROND" 50`, weights `400`–`600`, `ss05` + `ss03` (open `4`, `6`, `9`), `tabular-nums` on schedules, counts, and fees.
  - **Dense Admin / Coordinates / Inputs (`font-allo-crisp`):** `"ROND" 20`, `ss02` (disambiguated `I`, `l`, `1`, slashed `0`), `tnum`.
- **Icons:** **`@phosphor-icons/react`** — use `weight="duotone"` on category medallions, map pins, and detail info rows; use `weight="bold"` on buttons, nav, and controls. Rounded, chunky geometry that matches Allo.

## 4. Component Rules & shadcn Extensions
- **On top of `shadcn/ui`:** Custom `cva` tactile variants in `src/components/ui/` + **Vaul (`Drawer`)** for 1:1 finger-tracked Map pin preview sheets + **Sonner** for tactile toasts + **Kibo UI `Dropzone`** (`/submit` poster upload) & **`Image Zoom`** (`/events/:slug` poster zoom).
- **Radius Scale:** Cards `20px` (`rounded-[20px]`), Buttons & Inputs `14px`–`16px` (`rounded-2xl`), Filter Pills & Stickers `9999px` (`rounded-full`).
- **Tactile 3D Buttons & Switches:**
  - Primary CTA: `bg-brand text-white border-2 border-brand-deep border-b-[5px] rounded-2xl` → `:active` presses down (`translate-y-[3px] border-b-2`).
  - Header Secondary CTA (`+ Submit` on green header): `bg-white text-ink border-2 border-brand-deep border-b-4 rounded-xl`.
  - Floating `LIST | MAP` Switch: `bg-ink text-white border-2 border-[#141414] border-b-[5px] rounded-full` (clean, high-contrast over both white lists and colorful map tiles).
  - Minimum touch target: `44px` height on mobile.
- **Category Medallions:** Squircle/circular icon tiles (`44px–48px`) with filled category color, white Phosphor `duotone` glyph, and `4px` darker bottom lip.
- **Event Cards:** Bright white (`#ffffff`), `2px solid #e5e5e5`, `border-b-[5px] border-b-[#e5e5e5]`, `rounded-[20px]`, fixed `aspect-[4/3]` poster with at most 2 overlapping tilted stamps (`FREE!` / `RECURRING`).
- **Map Pins (MapLibre):** Chunky category-colored circular pin medallions with `3px` white halo + `4px` darker 3D bottom lip + crisp white glyph.
- **Inputs:** `bg-white border-2 border-[#e5e5e5] border-b-4 rounded-2xl px-4 py-3 text-[16px]`, focus ring in Gulf Blue (`#1cb0f6`).

## 5. Motion & Touch Hygiene
- **Button/Pill Press:** `120ms` `cubic-bezier(0.23, 1, 0.32, 1)` (composite-only `transform`).
- **Badge / Pin Pop:** `240ms` `cubic-bezier(0.34, 1.56, 0.64, 1)`.
- **View / Sheet Transitions:** `220ms`–`280ms` `cubic-bezier(0.32, 0.72, 0, 1)` (interruptible, finger-tracked Vaul bottom sheet).
- **Reduced Motion & Mobile Native:** Honor `prefers-reduced-motion: reduce`, gate hovers with `@media (hover: hover)`, use `min-h-dvh`, `-webkit-tap-highlight-color: transparent`, `touch-action: manipulation`.
