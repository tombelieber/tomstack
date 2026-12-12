---
name: oss-readme-video
description: De-facto README studio for software and OSS repositories. Use whenever writing, upgrading, or wrapping up a repository README — creates a Hypit-grade landing-page README with adaptive dark/light SVG logos, verified quickstart, GitHub metadata, and (after asking upfront) an automatically captured, non-slop, non-canned-audio product demo video, compact README GIF, and 4-panel preview strip.
---

# OSS README & Product Demo Video Studio

Turn any software repository into a Hypit-grade landing page with an adaptive dark/light brand mark, verified above-the-fold proof, curated GitHub metadata, and an auto-recorded, zero-slop product demo video.

## Stage 0 — Upfront Demo Video Check (Ask First Unless Already Decided)

Before shooting video, inspect the repository (existing `README.md`, code, live URL / dev command, tests, branding assets, and creator handles).

If the user did **not** already specify whether to include a demo video, ask **one** short upfront question with sensible defaults:

1. **Include an auto-recorded product demo video?** *(Recommended: Yes)*
   - **Desktop `16:9` + README GIF** (best for GitHub README & desktop launches)
   - **Mobile `9:16` + Desktop `16:9` + README GIF** (best for X / Threads / Reels + GitHub README)
   - **Mobile `9:16` only** (best for mobile-first PWAs & social feeds)
   - **README only (skip video for now)** — still ships adaptive SVG logos, real static screenshot / architecture proof, badges, and GitHub topics.
2. **Optional brand / audio preference** (skip if already clear from repo):
   - Use repo's existing logo/edition branding if present, or generate adaptive dark/light SVG marks.
   - Audio preset (zero stock/canned corporate music): `felt-piano` (calm/precision tools), `analog-rhodes` (consumer/playful apps), `foley-only` (pure CLI/tactile), or a user-supplied MP3.

Never guess unspecified creator social handles or private links; read them from the existing README, git config, or global user instructions, or omit them cleanly.

## Hard Truth & Anti-Slop Rules

1. **Zero fabricated claims**: Every benchmark, latency number, CLI flag, feature, and screenshot MUST come from real code, real test runs, or real captures in the target repository. Never invent star counts, fake charts, or placeholder UI cards.
2. **Respect repository visibility & WIP**: Never change a private repo's visibility. Never disturb unrelated local dirty branches; if the local checkout is on an unrelated WIP branch, apply README/asset updates via a clean worktree or clean clone of the default branch.
3. **Zero AI-slop video chrome**:
   - Match the product's real palette (warm paper, light editorial, or real dark UI — never generic dark-purple neon SaaS templates).
   - Every motion composition MUST pass `motionmaxxing` `lint.mjs` **`GATE G5: PASS`** (zero corner micro-labels, zero BPM/FPS HUD metadata, zero progress bars, zero vibe-coded UI cards, zero slogans).
   - Visually inspect 4–6 rendered stills before shipping. Fix any clipped borders, chopped panels, or half-animated headlines and re-render.
4. **Zero canned stock music**: Never default to cheesy corporate royalty-free loops. Use the bundled `scripts/compose_audio.py` bespoke synthesizer (mastered to `-14 LUFS`, `-1.0 dBFS` true-peak) or mix the user's chosen track.
5. **Valid XML SVGs & test parity**: Validate every generated SVG with `xml.etree.ElementTree.parse` (use UTF-8 arrows `→`, never HTML entities like `&rarr;`). Run the repository's existing lint, privacy, and unit tests before committing (watch for privacy tests that flag `@domain` strings in README URLs — escape as `&#64;` when required).

## Stage 1 — Capture Real Product Proof

Choose the capture method that matches the repository:

- **Web App / PWA (live URL or local dev server)**:
  - Use Playwright headless Chrome at `deviceScaleFactor: 2` (`1440×900` for Desktop `16:9`; `390×844` with `isMobile: true, hasTouch: true` for Mobile `9:16`).
  - Drive a real interactive end-to-end flow (not just a static homepage) and capture sequential keyframe PNGs of every state transition (opening → interaction/preview → climax/result).
  - If the repo supports special editions or themes (e.g., `localStorage` flags, dark/light modes), capture the exact edition requested.
- **CLI / TUI / Developer Tool**:
  - Use Charmbracelet `vhs` (`.tape` → crisp deterministic capture) or real PTY terminal frames showing real commands and real outputs.
- **Library / SDK / Benchmark**:
  - Capture real runnable snippet + real test/benchmark terminal output, or generate a clean, honest architectural SVG diagram grounded in the real module graph.

## Stage 2 — Compose & Visually QA the Demo Video

1. Stage [`Tejashmakwana/motionmaxxing`](https://github.com/Tejashmakwana/motionmaxxing) into a temp directory (`/tmp/readme-video-studio/motionmaxxing`) if not already cached.
2. Build a deterministic `index.html` using `runtime/motion.js` + GSAP (`window.__seek(t)`, human-measured eases: `snapSettle`, `softLand`, `glide`, `gentleIn`, hard cuts, 15–22s total runtime):
   - **Beat 1 (0–2.6s)**: Short 2-line kinetic typographic hook on the product's real ground color.
   - **Beat 2–4 (2.6–16.5s)**: Real captured product frames with kinetic camera motion, framing the full interactive UI without clipping edges or sidebars.
   - **Beat 5 (16.5–19s)**: Quiet closer with the product's real logo/mark, product name, and URL (no taglines or metadata clutter).
3. Run the hard anti-slop gate:
   ```bash
   node /tmp/readme-video-studio/motionmaxxing/scripts/lint.mjs <film-dir>/index.html
   ```
   Do not render until `GATE G5: PASS` (0 violations).
4. Generate non-canned bespoke audio locked to the visual hit timestamps:
   ```bash
   python3 <skill-dir>/scripts/compose_audio.py \
     --style analog-rhodes \
     --duration 19 \
     --hits 5.5,6.3,6.9,7.5,8.1,8.8,9.4,10.0,10.7 \
     --wood-hits 12.2,12.9,13.5,14.1,14.7,15.3 \
     --out <film-dir>/audio.wav
   ```
   (Use `--style felt-piano` for calm/precision tools, `--style foley-only` for pure tactile CLI/board demos, or `--music /path/to/track.mp3` to mix the user's own music with synced foley.)
5. Render 1080p30 H.264 + AAC MP4 (`--grain 0.025` for subtle editorial film texture) AND extract 4–6 QA stills:
   - Desktop `16:9`: `--width 1920 --height 1080`
   - Mobile `9:16`: `--width 1080 --height 1920`
6. **Mandatory visual QA**: Open every extracted still via image inspection. Verify:
   - Headlines are fully settled and uncropped.
   - Real app edges, score rails, sidebars, and buttons are never awkwardly sliced off.
   - Closer logo and URL sit cleanly centered with comfortable margins.
   Fix camera scale/offsets and re-render if any frame fails.

## Stage 3 — Pack README GIF, 4-Panel Strip & Review Gallery

Never encode a README GIF directly from a `--grain` MP4 (film grain destroys GIF inter-frame compression and bloats size >10 MB). Instead:

1. Render a grain-free pass at `--fps 10 --grain 0` (`<film-dir>/nograin.mp4`).
2. Run the bundled media packer:
   ```bash
   bash <skill-dir>/scripts/pack_readme_media.sh \
     --mp4 <film-dir>/promo.mp4 \
     --gif-src <film-dir>/nograin.mp4 \
     --stills <s1.png>,<s2.png>,<s3.png>,<s4.png> \
     --out-dir <target-repo>/docs/assets \
     --bg "#121623"
   ```
   This outputs a GitHub-Camo-safe `demo-reel.gif` (`<= 4.5 MB`), a crisp `1600×908` 4-panel `preview-strip.png`, and verifies clean `ffmpeg` full-stream decoding.
3. Also copy the playable 1080p MP4(s) and generate a local `review.html` in a durable output folder outside `/tmp` so the user can preview at 1× speed with full sound and upload directly to X / Threads / LinkedIn.

## Stage 4 — Upgrade the README & GitHub Metadata

Follow `references/readme-blueprint.md` for the exact Hypit / `ai-code-wrap` above-the-fold structure:

1. **Adaptive SVG logo**: Create `docs/assets/logo-dark.svg` (for light mode) and `docs/assets/logo-light.svg` (for dark mode) unless the repo already has a custom illustrated logo. Validate XML with Python `xml.etree.ElementTree`.
2. **Above-the-fold hero**:
   - Centered `<picture>` adaptive logo -> punchy 1-line `<h3>` hook -> concise subline -> quick-nav links -> flat-square tech badges + `for-the-badge` CTA/social badges -> star CTA.
   - Auto-playing looping `docs/assets/demo-reel.gif` (`width="820"`) wrapped in a link to the full-audio 1080p MP4 GitHub Release asset (for public repos with releases) or live app URL.
   - Collapsible or clean link to `docs/assets/preview-strip.png` and `docs/assets/CREDITS.md` (if external audio was used).
3. **Preserve real repo depth**: Keep existing operational guides, architecture links, benchmarks, multi-language links, and developer quickstart intact — elevate clarity and scannability without deleting critical maintainer docs.
4. **GitHub metadata**:
   - If the repo has an existing GitHub Release (or the user approves creating one on a public repo), attach the 1080p MP4 via `gh release upload <tag> <promo.mp4> --clobber`. Do not create bogus release tags on repos that tie release tags to production deploys.
   - Update concise GitHub description, homepage URL, and 6–10 curated topics via `gh repo edit` when appropriate.

## Stage 5 — Verify, Commit & Ship

1. Run full verification:
   - `ffmpeg -v error -i <mp4> -f null -` (0 decode errors)
   - Python XML validation on every `.svg` in `docs/assets/`
   - Repository's own lint, privacy, link, and unit test suites
2. Inspect `git status` and `git diff --cached`, commit with a clean conventional commit (`docs: upgrade README with adaptive logo and live product demo`), push the target branch, and clean up `/tmp/readme-video-studio`.
3. Report back with clickable links to the playable MP4(s), `review.html`, GitHub commit SHA, and release asset URL.
