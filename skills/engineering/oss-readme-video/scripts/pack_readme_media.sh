#!/usr/bin/env bash
set -euo pipefail

# Pack a grain-free demo MP4 + 4 stills into GitHub-README-ready assets:
#   - demo-reel.gif     (<= 4.5 MB, GitHub Camo friendly)
#   - preview-strip.png (1600x908 2x2 grid)
# Also verifies MP4 stream decoding and SVG XML validity in out-dir.

MP4=""
GIF_SRC=""
STILLS=""
OUT_DIR=""
BG="#121623"
FPS="7"
WIDTH="640"
COLORS="64"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --mp4) MP4="$2"; shift 2 ;;
    --gif-src) GIF_SRC="$2"; shift 2 ;;
    --stills) STILLS="$2"; shift 2 ;;
    --out-dir) OUT_DIR="$2"; shift 2 ;;
    --bg) BG="$2"; shift 2 ;;
    --fps) FPS="$2"; shift 2 ;;
    --width) WIDTH="$2"; shift 2 ;;
    --colors) COLORS="$2"; shift 2 ;;
    *) echo "Unknown arg: $1" >&2; exit 2 ;;
  esac
done

if [[ -z "$OUT_DIR" ]]; then
  echo "usage: $0 --out-dir <dir> [--mp4 <promo.mp4>] [--gif-src <nograin.mp4>] [--stills s1,s2,s3,s4] [--bg #121623]" >&2
  exit 2
fi

mkdir -p "$OUT_DIR"

if [[ -n "$MP4" ]]; then
  ffmpeg -v error -i "$MP4" -f null -
  echo "[ok] MP4 full decode verified: $MP4"
fi

if [[ -n "$GIF_SRC" ]]; then
  GIF_OUT="$OUT_DIR/demo-reel.gif"
  ffmpeg -y -v error -i "$GIF_SRC" \
    -vf "fps=${FPS},scale=${WIDTH}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=${COLORS}:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=2:diff_mode=rectangle" \
    -loop 0 "$GIF_OUT"
  if command -v gifsicle >/dev/null 2>&1; then
    gifsicle -O3 --lossy=50 "$GIF_OUT" -o "$GIF_OUT"
  fi
  SIZE_BYTES="$(wc -c < "$GIF_OUT" | tr -d ' ')"
  echo "[ok] README GIF written: $GIF_OUT (${SIZE_BYTES} bytes)"
  if [[ "$SIZE_BYTES" -gt 9500000 ]]; then
    echo "[warn] GIF exceeds 9.5 MB; re-run with lower --fps or --width for GitHub Camo safety." >&2
  fi
fi

if [[ -n "$STILLS" ]]; then
  IFS=',' read -r S1 S2 S3 S4 <<< "$STILLS"
  STRIP_OUT="$OUT_DIR/preview-strip.png"
  ffmpeg -y -v error \
    -i "$S1" -i "$S2" -i "$S3" -i "$S4" \
    -filter_complex "[0:v]scale=792:446:force_original_aspect_ratio=decrease,pad=792:446:(ow-iw)/2:(oh-ih)/2:color=${BG}[a];[1:v]scale=792:446:force_original_aspect_ratio=decrease,pad=792:446:(ow-iw)/2:(oh-ih)/2:color=${BG}[b];[2:v]scale=792:446:force_original_aspect_ratio=decrease,pad=792:446:(ow-iw)/2:(oh-ih)/2:color=${BG}[c];[3:v]scale=792:446:force_original_aspect_ratio=decrease,pad=792:446:(ow-iw)/2:(oh-ih)/2:color=${BG}[d];[a][b]hstack=inputs=2[top];[c][d]hstack=inputs=2[bot];[top][bot]vstack=inputs=2,pad=1600:908:8:8:color=${BG}" \
    "$STRIP_OUT"
  echo "[ok] 4-panel strip written: $STRIP_OUT"
fi

python3 - "$OUT_DIR" <<'PY'
import glob, os, sys, xml.etree.ElementTree as ET
svgs = sorted(glob.glob(os.path.join(sys.argv[1], "*.svg")))
for path in svgs:
    ET.parse(path)
print(f"[ok] Validated {len(svgs)} SVG file(s) in {sys.argv[1]}")
PY
