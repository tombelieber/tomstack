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
2. **Protect core interactive zones:** Place bottom floating glass navigation bars compactly (`<= 58px` bar + safe-area inset) so primary touch areas stay clear of accidental taps.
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
   - Enforce CSS/TSX layout & motion rules via deterministic lints (`mobile-overflow-layout`, `async-motion-ux`).
   - Treat real mobile viewport checks (`320px` + `390px` Playwright overflow checks + visual screenshot review of deployed pages) as mandatory before declaring UI/PWA work shipped.
