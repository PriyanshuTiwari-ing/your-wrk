# Fonts

Self-hosted, Latin-only, loaded with `next/font/local` in `app/layout.tsx`.

| File | Family | Weights | Size |
|---|---|---|---|
| `plus-jakarta-sans.latin.woff2` | Plus Jakarta Sans (display) | variable 400–600 | 17.5 KB |
| `inter.latin.woff2` | Inter (body and UI) | variable 400–600 | 27.7 KB |
| `jetbrains-mono.latin.woff2` | JetBrains Mono (indices, tags, numbers) | static 400 | 19.5 KB |

CSS variables (`--font-jakarta`, `--font-inter`, `--font-jetbrains`) and the Tailwind
tokens built on them are unchanged. The generated `@font-face` family names are
now `jakarta`, `inter` and `jetbrains` (next/font/local derives them from the variable names).

## Rebuild

```bash
pip install fonttools brotli
python3 scripts/build-fonts.py
```

The script downloads Google's `latin` variable woff2 for each family and:

- clamps the weight axis to the design system's weights (the CSS only uses 400, 500 and 600; mono only 400),
- keeps Google's Latin unicode range (Latin-1, general punctuation, euro, a few symbols),
- drops unused OpenType features (`frac`, `numr`, `dnom`, `pnum`) and keeps `tnum` (the CSS uses
  `tabular-nums`), `calt`, `liga`, `kern` and `mark`,
- keeps all name records, so the embedded copyright and licence notices stay in each file.

Against Google's files the glyph outlines are identical to within 1 font unit (rounding only;
at most 0.08 px at the 76 px display size) and the page screenshots differ by 10 to 120 pixels.

## Things to know

- **Weights:** asking for a weight outside 400–600 (for example `font-bold`) clamps to 600 for
  the variable fonts, and to 400 for the mono. Widen the limits in the script if that changes.
- **Glyphs outside the range:** `→` (U+2192) and `✓` (U+2713) are not in Google's Latin range, so they
  render in a fallback font. They did before this change too; keep them out unless you want the glyph to change.
- **Licences:** all three are under the SIL Open Font License 1.1.
- **`display`:** `swap` with `adjustFontFallback: "Arial"`. See `docs/upgrade/INVENTORY.md` (step 2.7) for the
  measurements and why `optional` was rejected.
