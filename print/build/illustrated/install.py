"""Finalise PNGs, copy release into repo/print and write illustrated-manifest.json.
Usage: python3 -I install.py <outDir> <kitDir> <repoDir>"""
import sys, json, hashlib, shutil
from pathlib import Path
from PIL import Image

out, kit, repo = map(Path, sys.argv[1:4])
dest = repo / 'print'
(dest / 'previews').mkdir(parents=True, exist_ok=True)
(dest / 'assets').mkdir(parents=True, exist_ok=True)
SIZE = {'a2': (594, 420), 'a3': (420, 297)}
px = lambda mm: round(mm / 25.4 * 300)
for lang in ('uk', 'de', 'en', 'tr', 'ar'):
    for fmt in ('a2', 'a3', 'a2-4xa4', 'a3-2xa4'):
        shutil.copy2(out / f'mannheim-{fmt}-{lang}.pdf', dest / f'mannheim-{fmt}-{lang}.pdf')
    for fmt, (w, h) in SIZE.items():
        im = Image.open(out / f'raw-{fmt}-{lang}.png').convert('RGB')
        target = (px(w), px(h))
        if im.size != target:
            im = im.resize(target, Image.LANCZOS)
        im.save(dest / f'mannheim-{fmt}-{lang}-300dpi.png', dpi=(300, 300), optimize=False, compress_level=9)
    prev = Image.open(out / f'preview-{lang}.png').convert('RGB')
    prev.save(dest / 'previews' / f'mannheim-{lang}.png', optimize=True)
# Legacy unsuffixed German URLs keep working.
for fmt in ('a2', 'a3', 'a2-4xa4', 'a3-2xa4'):
    shutil.copy2(dest / f'mannheim-{fmt}-de.pdf', dest / f'mannheim-{fmt}.pdf')
shutil.copy2(kit / 'print' / 'assets' / 'Mono_Mannheim_original_illustrations.zip', dest / 'assets' / 'Mono_Mannheim_original_illustrations.zip')
manifest = {}
for f in sorted(dest.rglob('*')):
    rel = f.relative_to(dest).as_posix()
    if f.is_file() and (rel.startswith(('assets/', 'previews/')) or (rel.startswith('mannheim-') and rel.count('-') >= 2 and not rel.endswith('.svg'))):
        data = f.read_bytes()
        manifest[rel] = {'sha256': hashlib.sha256(data).hexdigest(), 'bytes': len(data)}
(dest / 'illustrated-manifest.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
print(len(manifest), 'manifest entries', round(sum(v['bytes'] for v in manifest.values()) / 1e6), 'MB')
