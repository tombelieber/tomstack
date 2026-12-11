# SOTA PWA Product Craft

## What it does

Captures cross-project frontend UI/UX standards honed through real mobile PWA iterations: zero-overflow `320px`/`390px` CSS Grid defense, stack-aware mobile Back routing, inline tap-to-copy links with toast feedback, `0`-freeze async motion states (`aria-busy` and shimmer skeletons), cursor-paginated lists with actionable empty states, and visual OS-aware PWA install guides.

## When to reach for it

Use whenever designing, building, redesigning, or reviewing any web app or PWA frontend.

## Install

```bash
npx skills@latest add tombelieber/tomstack --skill sota-pwa-product-craft
```

## It's working if

Every async control displays smooth busy motion, clickable rows avoid redundant button stacking, Back returns accurately along the mobile navigation stack, and live Playwright checks pass at `320px` and `390px` with zero horizontal overflow or collapsed containers.
