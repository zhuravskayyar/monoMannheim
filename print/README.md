# Mono Mannheim — illustrated print edition

The board artwork uses the original illustrations from `assets/Mono_Mannheim_original_illustrations.zip` (40 board spaces and six central pictures; logos inside the illustrations are kept). Names, prices and labels come from the game catalogue in `../index.html` and translations in `../i18n/ui.json`.

Five languages: uk, de, en, tr, ar. Each language has four PDFs, two 300 DPI PNGs and a preview in `previews/`.

- A2: 594 × 420 mm, landscape, one sheet.
- A3: 420 × 297 mm, landscape, one sheet.
- A2 tiled: four landscape A4 pages, 2 × 2 (1–2 top, 3–4 bottom).
- A3 tiled: two portrait A4 pages side by side (1 left, 2 right).
- 5 mm print margins; 10 mm overlap marked with a dashed guide. The tiled board is slightly smaller than the single-sheet version.
- Print at 100% / actual size, without fit-to-page.

Unsuffixed `mannheim-a2.pdf`, `mannheim-a3.pdf`, `mannheim-a2-4xa4.pdf` and `mannheim-a3-2xa4.pdf` are German copies for old links. `illustrated-manifest.json` holds SHA-256 checksums checked by `tests/print-locales.test.mjs`.

## Rebuild

`build/illustrated/build.mjs` lays out the board in HTML and renders it with Chromium (Playwright); fonts are Noto Sans and Noto Sans Arabic from `@fontsource/noto-sans` and `@fontsource/noto-sans-arabic` (SIL Open Font License), installed next to the script. `build/illustrated/install.py` (Pillow) fixes the PNG pixel size to exactly 300 DPI, copies the release here and rewrites the manifest.

```
cd print/build/illustrated && npm install @fontsource/noto-sans @fontsource/noto-sans-arabic
unzip ../../assets/Mono_Mannheim_original_illustrations.zip -d /tmp/mm-art
node build.mjs ../../.. /tmp/mm-art /tmp/mm-out
python3 -I install.py /tmp/mm-out <folder with print/assets/...zip> ../../..
```

## Card sheets

`cards/mannheim-cards-{properties,chance,chest}-{uk,de,en,tr,ar}.pdf`: the 28 deeds and both 16-card decks, A4, 63 × 88 mm, nine cards per sheet. Pages alternate front / back; backs are mirrored for duplex printing flipped on the long edge. For single-sided printing print the odd pages. Print at 100% / actual size.

On phones the print studio's «Друк / PDF» button opens these files, because mobile browsers rescale the live page when printing. `tests/print-cards.test.mjs` checks every file and its page count.

Rebuild (fonts as above):

```
node print/build/cards/build.mjs . print/build/illustrated/node_modules/@fontsource print/cards
```

The older vector edition (`mannheim-board-*.svg`, `build/board-generator.js`) is kept for reference.
