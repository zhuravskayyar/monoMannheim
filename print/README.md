# Mannheim print kit

Five editions: uk, de, en, tr, ar. Each has one SVG and four vector PDF layouts. Board: 390 or 287 mm square; tiled overlap: 10 mm. PNG export: 300 DPI. Lettering is converted to vector outlines, including contextual Arabic shaping. The PDFs reuse a compressed board Form XObject and do not depend on device fonts. Unsuffixed PDF filenames retain German compatibility.

Artwork lettering generated with Noto Sans Bold and Noto Sans Arabic Bold (SIL Open Font License, https://github.com/notofonts/noto-fonts), shaping via opentype.js 1.3.4, compression via pako 2.1.0. No font files are distributed. No runtime third-party services are required. The build/board-generator.js module exports a generator accepting opentype.js, pako, parsed Latin and Arabic fonts, the game's D catalogue, the locale dictionary and a language array.
