#!/usr/bin/env python3
"""Convert the v2 visual asset archive to resized WebP under public/assets/houseparty-v2/.
Usage: python3 scripts/optimize-assets.py ~/Downloads/house_party_game_assets_final_v2
Paths mirror asset_manifest.json with the extension swapped to .webp."""
import json, sys, pathlib
from PIL import Image

src = pathlib.Path(sys.argv[1]).expanduser()
out = pathlib.Path(__file__).resolve().parent.parent / 'public/assets/houseparty-v2'
# max long-side px per folder (1080p TV; overlays are shown <= ~60vh)
LIMITS = {'welcome': 1920, 'teams': 1200, 'victory': 1200, 'characters/poses': 900, 'characters/fullbody': 900,
          'characters/portraits': 400, 'characters/mid_slide': 700, 'ui/icons': 256, 'ui/game_types': 1024}
total_in = total_out = 0
for p in sorted(src.rglob('*.png')):
    rel = p.relative_to(src)
    if rel.parts[0] in ('reference_previews', 'handoff'): continue
    if rel.parts[0] == 'welcome': continue  # welcome: shipped as the supplied webp-equivalent below
    key = next(k for k in sorted(LIMITS, key=len, reverse=True) if str(rel).startswith(k))
    im = Image.open(p).convert('RGBA')
    im.thumbnail((LIMITS[key], LIMITS[key]), Image.LANCZOS)
    dst = (out / rel).with_suffix('.webp'); dst.parent.mkdir(parents=True, exist_ok=True)
    im.save(dst, 'WEBP', quality=84, method=6, alpha_quality=90)
    total_in += p.stat().st_size; total_out += dst.stat().st_size
im = Image.open(src / 'welcome/welcome_master_1600x900.png').convert('RGB')
(out / 'welcome').mkdir(parents=True, exist_ok=True)
im.save(out / 'welcome/welcome_master_1600x900.webp', 'WEBP', quality=86, method=6)
print(f'png {total_in/1e6:.1f}MB -> webp {total_out/1e6:.1f}MB')
