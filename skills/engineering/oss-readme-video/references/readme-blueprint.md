# Hypit-Grade OSS README Blueprint

Use this structure for the top of `README.md` so visitors understand what the project does, see real visual proof, and know how to run it within 5 seconds.

## Above-the-Fold Rhythm

```markdown
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/logo-light.svg">
    <img alt="Project Name" src="./docs/assets/logo-dark.svg" width="420">
  </picture>
</p>

<h3 align="center">One sharp sentence stating the real outcome or challenge.</h3>
<p align="center">Key stack &middot; Core differentiator &middot; Zero-friction entry.</p>

<p align="center">
  <a href="#quickstart">Quickstart</a> &middot;
  <a href="#features">Features</a> &middot;
  <a href="./docs/architecture.md">Architecture</a>
</p>

<p align="center">
  <!-- Flat-square tech & license badges -->
</p>

<p align="center">
  <!-- For-the-badge primary CTA (Play Live / Docs) + verified creator handles -->
</p>

<p align="center">
  &#11088; <em>Short, human star CTA grounded in the product.</em>
</p>

<div align="center">
  <a href="https://github.com/<owner>/<repo>/releases/download/<tag>/promo.mp4">
    <img src="./docs/assets/demo-reel.gif" alt="<Project> live demo" width="820" />
  </a>
</div>

<p align="center">
  <a href="https://github.com/<owner>/<repo>/releases/download/<tag>/promo.mp4">Watch full 1080p MP4 with sound</a> &middot;
  <a href="./docs/assets/preview-strip.png">4-panel reel</a>
</p>
```

## Adaptive SVG Logo Rules

- Always ship both `docs/assets/logo-dark.svg` (dark text for GitHub light mode) and `docs/assets/logo-light.svg` (light text for GitHub dark mode), unless the project already has a signature raster emblem.
- Keep SVG clean, crisp, and XML-strict:
  - Explicit `xmlns="http://www.w3.org/2000/svg"`, `width`, `height`, and `viewBox`.
  - Use UTF-8 characters (`·`, `→`) — never HTML entities like `&rarr;` or `&nbsp;`.
  - Validate with `python3 -c "import xml.etree.ElementTree as ET; ET.parse('docs/assets/logo-dark.svg')"`.

## Below the Fold

1. **Why / Comparison table** (only grounded facts — no inflated marketing claims).
2. **Quickstart** (exact verified copy-pasteable commands; add 1-paste AI agent prompt or `npx skills add` when the repo ships a skill/CLI).
3. **Preserve existing operational depth** (existing benchmarks, multi-language READMEs, deploy/runbooks, contributing docs).
4. **Clean license & creator footer** (escape `@domain` as `&#64;` if the repo has a privacy test that scans for email-like strings).

## GitHub Metadata Hygiene

- Set concise one-line repository description and homepage URL (`gh repo edit --description ... --homepage ...`).
- Add 6–10 focused lowercase GitHub topics (`gh repo edit --add-topic ...`).
- Keep README GIF `<= 4.5 MB` (well below GitHub Camo's 10 MB proxy ceiling) and link it to the full-audio 1080p MP4 on a GitHub Release when appropriate.
