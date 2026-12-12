#!/usr/bin/env python3
"""
Builds the self-hosted fonts in app/fonts/ from Google Fonts' Latin variable woff2.

    pip install fonttools brotli
    python3 scripts/build-fonts.py            # writes app/fonts/*.woff2
    python3 scripts/build-fonts.py --out /tmp/fonts

For each family it downloads the `latin` subset (variable woff2) that Chrome
receives, then:
  * clamps the weight axis to what the design system uses (see DESIGN.md);
  * keeps the unicode range Google serves for `latin` (Latin-1, punctuation, euro);
  * drops OpenType features the CSS never uses (frac, numr, dnom, pnum) and keeps
    `tnum` (the CSS uses tabular-nums), `calt`, `liga`, `kern`, `mark`, ...;
  * keeps every name record, so the embedded copyright and licence notices stay.
"""
import argparse, io, os, re, sys, urllib.parse, urllib.request
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36"
DROP_FEATURES = {"frac", "numr", "dnom", "pnum"}

# slug -> (Google family, CSS2 axis spec, wght limits). lo == hi pins a static weight.
FONTS = {
    "plus-jakarta-sans": ("Plus Jakarta Sans", "wght@200..800", (400, 600)),
    "inter": ("Inter", "wght@100..900", (400, 600)),
    "jetbrains-mono": ("JetBrains Mono", "wght@100..800", (400, 400)),
}


def fetch(url: str) -> bytes:
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA})) as r:
        return r.read()


def latin_source(family: str, axes: str):
    css_url = f"https://fonts.googleapis.com/css2?family={urllib.parse.quote_plus(family)}:{axes}&display=swap"
    css = fetch(css_url).decode()
    for label, body in re.findall(r"/\*\s*([a-z0-9-]+)\s*\*/\s*@font-face\s*\{(.*?)\}", css, re.S):
        if label == "latin":
            url = re.search(r"url\(([^)]+)\)", body).group(1)
            rng = re.search(r"unicode-range:\s*([^;]+);", body).group(1).strip()
            return fetch(url), rng
    sys.exit(f"no latin subset found for {family}")


def build(data: bytes, unicode_range: str, wght) -> bytes:
    font = TTFont(io.BytesIO(data))
    lo, hi = wght
    font = instancer.instantiateVariableFont(font, {"wght": lo if lo == hi else (lo, hi)})
    buf = io.BytesIO(); font.save(buf); buf.seek(0); font = TTFont(buf)  # materialise lazy tables

    tags = {fr.FeatureTag for t in ("GSUB", "GPOS") if t in font for fr in font[t].table.FeatureList.FeatureRecord}
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = sorted(tags - DROP_FEATURES)
    opts.name_IDs = ["*"]
    opts.notdef_outline = True
    opts.hinting = True
    opts.drop_tables += ["DSIG"]
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=subset.parse_unicodes(unicode_range))
    sub.subset(font)
    out = io.BytesIO(); font.flavor = "woff2"; font.save(out)
    return out.getvalue()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "..", "app", "fonts"))
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    total = 0
    for slug, (family, axes, wght) in FONTS.items():
        data, rng = latin_source(family, axes)
        out = build(data, rng, wght)
        path = os.path.join(args.out, f"{slug}.latin.woff2")
        open(path, "wb").write(out)
        total += len(out)
        print(f"{slug}.latin.woff2  {len(out):>7,} bytes  wght {wght[0]}-{wght[1]}")
    print(f"total {total:,} bytes")


if __name__ == "__main__":
    main()
