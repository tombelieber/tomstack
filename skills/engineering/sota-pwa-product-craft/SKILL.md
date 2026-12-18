---
name: sota-pwa-product-craft
description: Apply Tom's SOTA PWA & UI/UX product craft standards learned across real product iterations (visual hierarchy, mobile overflow defense, stack navigation, async zero-freeze motion, copy/empty/pagination states, and live viewport verification). Use whenever designing, reviewing, or building a web app or PWA frontend.
---

# SOTA PWA & UI/UX Product Craft

Cross-repo product and UI/UX playbook distilled from real iteration feedback. Treat every rule here as a default requirement for new apps and templates unless a project explicitly overrides it.

## 1. Design-First & Visual Canvas Workflow

1. **Image-gen & real-app taste before CSS/code:** Establish visual hierarchy and dual Light/Dark craft upfront using visual mocks and shipped-app references before coding components.
2. **Unified geometric sans typography:** Keep UI copy and headings in one clean geometric sans family (`Outfit` / `SF Pro` + `PingFang HK` / `Noto Sans TC`); never mix book Serif fonts with operational UI controls unless a distinct editorial brand explicitly calls for it.
3. **Inspectable whiteboard hygiene:** Lift theme (`light`/`dark`), language, and viewport checkboxes (`390px`, `834px`, `1280px`) to top-level canvas controls so states never collide on one board. Preserve scroll/zoom across hot reloads, wire explicit trigger -> destination flow links, and avoid heavy background media inside multi-screen whiteboards.

## 2. Mobile Layout & Zero-Overflow Discipline

1. **Zero horizontal overflow, zero width collapse:** Verify at both `320px` and `390px` viewport widths (`document.documentElement.scrollWidth <= window.innerWidth`). Enforce `minmax(0, 1fr)` on CSS Grid tracks so long IDs/tokens cannot blow out width, and always declare an explicit `width` (e.g. `min(100%, 680px)`) whenever pairing `margin-inline: auto` + `max-width` inside CSS Grid.
2. **Never-hide full-bleed `100dvh` bottom handling (nav bars, action docks, and full-screen embedded hosts):**
   - Keep mobile full-screen containers at `height: 100dvh; overflow: clip;` with `padding-bottom: 0` (NEVER put outer `padding-bottom` on a `100dvh` viewport host—it creates an opaque cutoff wall that chops cards/views above the bottom edge—and NEVER override to `100vh`/`100lvh` under `@media (display-mode: standalone)` with `apple-mobile-web-app-status-bar-style="default"`, which adds the top status bar height and pushes bottom controls off-screen on real iPhones while browser tabs look fine).
   - Never trap scrollable content in `grid-row: 1` above a `grid-row: 2` bottom tab bar or unstyled mobile action bar. Let `main` / scrollports run `height: 100%; overflow-y: auto;` full-bleed behind and beneath floating iOS 26 Liquid Glass overlays (`position: absolute; pointer-events: none` rail / `pointer-events: auto` pill, bottom inset `clamp(14px, var(--device-bottom), 24px)`, translucent gradient `0.24–0.52` + `-webkit-backdrop-filter` & `backdrop-filter: blur(16px) saturate(210%)`, masked specular rim, and `prefers-reduced-transparency` fallback).
   - Reserve bottom scroll & gesture clearance **only inside the inner scrollport** (`padding-bottom` + `scroll-padding-bottom`, using a `ResizeObserver` CSS var for variable-height action docks or forwarding resolved `scroll-padding-bottom` into embedded iframes via `--host-bottom`, and never using invalid `:host .child` Shadow DOM descendant selectors).
3. **Operate-mode hierarchy:** Keep above-the-fold cards equal height and completely visible without clipping half-cards behind the tab bar. Shorten raw hex/UUID identifiers (`formatRoomCode` / `formatShortCode`) everywhere in user-facing UI.
4. **One clickable target per item:** Make whole list cards interactive with a quiet inline cue (`Open ->`) instead of stacking redundant action pills inside clickable rows. Strictly 1 primary CTA per screen; keep row actions quiet secondary controls.

## 3. Navigation, Micro-Interactions & Zero-Freeze Async UX

1. **Real mobile stack Back routing:** Track visited routes cleanly (`nav-stack.ts`) so Back returns to the actual caller screen/tab (including restoring modal/sheet context when appropriate) instead of hardcoding one fallback URL.
2. **Inline tap-to-copy links + toast feedback:** Never separate a link field from a detached "Copy" button. Render the full pressable link row with an inline clipboard icon (`[url ...] [copy]`), select the full text as manual fallback if Clipboard API is blocked, and always show a visible toast on success.
3. **Clear visual grammar (tags vs buttons) & smooth motion:** Status badges/pills must look visually distinct from clickable buttons. Every sheet, dialog, toast, and route transition must animate smoothly with hardware-friendly opacity/transform motion and respect `@media (prefers-reduced-motion: reduce)`.
4. **Zero UI freezes on async work:** Every network call, room join/create, save/delete, or embedded frame load must immediately show transient motion feedback (`[aria-busy="true"]`, inline spinner, shimmer `<Skeleton>`, or loading veil). Encode this as an automated lint rule (`async-motion-ux`).

## 4. Product Flows & Edge States

1. **Unified configuration entrypoint:** Avoid splitting similar setup modes across confusing parallel modals when one unified Waiting Room / Setup flow can adapt cleanly (local/automated/remote roles, invite action, rule explanation sheet).
2. **Keep rules inspectable inside setup:** Expose real domain rules cleanly inside the setup surface (not buried only after starting).
3. **Graceful list pagination, empty states, and finished items:**
   - Every server-backed list or archive supports cursor pagination (`Load more`).
   - Empty or zero-activity records state clearly why they exist, label their category upfront, and give owners direct `Open` + `Delete` actions.
   - Finished matches/tasks must immediately clear active "Resume" banners rather than prompting users to resume completed work.
4. **Local value before login wall:** Let guests immediately use offline/local solo workflows with zero login gate; gate sync, multiplayer rooms, and cloud profile uniformly behind a clear auth sheet.

## 5. SOTA PWA & Live Verification Gate

1. **Visual OS-aware install guide:** Provide a clean 3-step visual PWA installation guide sheet tailored to iOS Safari / Android Chrome / Desktop (`InstallGuideSheet`), paired with crisp icon sets and `manifest.webmanifest`.
2. **Zero pre-paint theme flash:** Stamp `data-theme` (`light`/`dark`) and `theme-color` meta synchronously in `<head>` before first paint (including inside embedded iframes).
3. **Automated static guards + real mobile screenshots:**
   - Enforce CSS/TSX layout & motion rules via deterministic lints (`mobile-overflow-layout`, `async-motion-ux`, `pwa-social-meta`).
   - Treat real mobile viewport checks (`320px` + `390px` Playwright overflow checks + visual screenshot review of deployed pages) as mandatory before declaring UI/PWA work shipped.
4. **OpenGraph & Social Preview Card Gate (`1200×630` `og-image.png`, `pwa-social-meta`):**
   - Every PWA and sub-surface entry HTML (`/` and standalone game/app routes) must declare `og:type`, `og:site_name`, `og:title`, `og:description`, `og:url`, `og:image` (pointing to a real `1200×630` `image/png` under `< 350 KB` with `og:image:width`, `og:image:height`, `og:image:alt`), plus `twitter:card="summary_large_image"` and `twitter:image`.
   - Keep `og-image.png` out of Service Worker install precache so offline boot stays lean, and explicitly allow unauthenticated `GET` access in auth/static middleware so social crawlers always receive `HTTP 200` `image/png`.
5. **AAA Interactive 3D & Game Client Craft Bar:**
   - For 3D studios and browser games, pair full SOTA PWA hygiene (visual 3-step `InstallGuideSheet`, 3-way `Auto | Light | Dark` segmented control, 4-layer iOS anti-zoom lock, tap-to-copy link row + toast) with tactical game-client craft: bevelled/chamfered primary launch CTA with specular rim & energetic hover glow, frosted role/loadout telemetry strips with `tabular-nums` stats, pilot calling-card identity pill with live status beacon, and cinematic boot/verdict screens.
