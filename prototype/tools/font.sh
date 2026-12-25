#!/bin/sh
# Cuts BIZ UDPGothic down to the characters the page uses.
cd "$(dirname "$0")/.." || exit 1
T=$(mktemp)
cat src/*.js index.html > "$T"
for w in "400 regular" "700 bold"; do set -- $w
  (cd cad && uv run -q python - "$1" "$2" "$T" <<'P'
import sys
from fontTools import subset
from fontTools.merge import Merger
from fontTools.ttLib import TTFont
w, name, chars = sys.argv[1:]
text = set(open(chars, encoding='utf8').read()) | set(map(chr, range(32, 127)))
F = '../node_modules/@fontsource/biz-udpgothic/files/biz-udpgothic-%s-%s-normal.woff2'
f = TTFont(F % ('japanese', w)); have = set(f.getBestCmap())
use = F % ('japanese', w)
o = subset.Options(); o.flavor = 'woff2'; o.layout_features = ['*']
s = subset.Subsetter(o); s.populate(unicodes=[ord(c) for c in text]); s.subset(f)
f.flavor = 'woff2'; f.save(f'../src/fonts/{name}.woff2')
print(name, 'latin in japanese file:', ord('a') in have, 'missing:', ''.join(sorted(c for c in text if ord(c) not in have and c.isprintable())))
P
  )
done
rm -f "$T"; ls -la src/fonts
