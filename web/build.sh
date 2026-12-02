#!/usr/bin/env bash
# 웹 버전(GitHub Pages) 사이트 만들기
#
# 사용법: web/build.sh [출력 폴더]   (기본: _site)
# 필요: curl, npm, python3, gzip, split, 나눔 글꼴(fonts-nanum 패키지)
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
OUT=$(realpath -m "${1:-_site}")
RHWP_VERSION=$(grep -oP 'val rhwpVersion = "\K[^"]+' "$ROOT/android/app/build.gradle.kts")
LO_VERSION=2.7.2          # @matbee/libreoffice-converter (LibreOffice WebAssembly, MPL-2.0)
JSZIP_VERSION=3.10.1
PPTXGEN_VERSION=4.0.1
COI_VERSION=0.1.7
FONT_DIR=${FONT_DIR:-/usr/share/fonts/truetype/nanum}

echo "rhwp $RHWP_VERSION / libreoffice-converter $LO_VERSION"
rm -rf "$OUT"
mkdir -p "$OUT/engine/vendor" "$OUT/lo" "$OUT/fonts"

# 화면과 엔진 코드
cp "$ROOT/web/index.html" "$ROOT/web/app.js" "$OUT/"
cp "$ROOT/web/engine/"*.js "$OUT/engine/"
# 앱과 같은 한글 엔진 코드 (한글 → PDF, 한글 → 워드, HWPX → DOCX)
for f in hwp-pdf.js hwp-docx.js hwpx-to-docx.js; do
  cp "$ROOT/android/app/src/main/assets/web/$f" "$OUT/engine/"
done

# rhwp (HWP/HWPX 렌더러, PDF 가져오기)
for f in rhwp.js rhwp_bg.wasm; do
  curl -fsSL -o "$OUT/engine/vendor/$f" "https://cdn.jsdelivr.net/npm/@rhwp/core@$RHWP_VERSION/$f"
done

# npm 패키지들
TMP=$(mktemp -d)
( cd "$TMP" && npm init -y >/dev/null && npm install --silent --no-audit --no-fund \
    "@matbee/libreoffice-converter@$LO_VERSION" "jszip@$JSZIP_VERSION" "pptxgenjs@$PPTXGEN_VERSION" "coi-serviceworker@$COI_VERSION" )
NM="$TMP/node_modules"
cp "$NM/jszip/dist/jszip.min.js" "$OUT/engine/vendor/"
cp "$NM/pptxgenjs/dist/pptxgen.bundle.js" "$OUT/engine/vendor/"
if [ -f "$NM/coi-serviceworker/coi-serviceworker.min.js" ]; then
  cp "$NM/coi-serviceworker/coi-serviceworker.min.js" "$OUT/coi-serviceworker.js"
else
  cp "$NM/coi-serviceworker/coi-serviceworker.js" "$OUT/coi-serviceworker.js"
fi

# LibreOffice WebAssembly: 큰 파일은 gzip 으로 압축해 19MB 조각으로 나눈다
LO="$NM/@matbee/libreoffice-converter"
cp "$LO/dist/browser.js" "$LO/dist/browser.worker.global.js" "$LO/wasm/soffice.js" "$LO/wasm/soffice.worker.js" "$OUT/lo/"
for f in soffice.wasm soffice.data; do
  gzip -9 -c "$LO/wasm/$f" | split -b 19M -d -a 2 - "$OUT/lo/$f.gz.part"
done
python3 - "$OUT/lo" "$LO_VERSION" <<'PY'
import json, os, sys
d, version = sys.argv[1], sys.argv[2]
def entry(prefix):
    parts = sorted(n for n in os.listdir(d) if n.startswith(prefix + ".gz.part"))
    items = [{"name": n, "bytes": os.path.getsize(os.path.join(d, n))} for n in parts]
    return {"parts": items, "bytes": sum(i["bytes"] for i in items)}
m = {"version": version, "wasm": entry("soffice.wasm"), "data": entry("soffice.data")}
json.dump(m, open(os.path.join(d, "manifest.json"), "w"), indent=1)
print("LibreOffice engine (gzip):", round((m["wasm"]["bytes"] + m["data"]["bytes"]) / 1e6), "MB in",
      len(m["wasm"]["parts"]) + len(m["data"]["parts"]), "parts")
PY

# 한글 글꼴 (나눔글꼴, SIL Open Font License)
for f in NanumGothic.ttf NanumGothicBold.ttf NanumMyeongjo.ttf NanumMyeongjoBold.ttf; do
  cp "$FONT_DIR/$f" "$OUT/fonts/"
done
cat > "$OUT/fonts/LICENSE.txt" <<'TXT'
Nanum fonts (NanumGothic, NanumMyeongjo) — Copyright (c) NAVER Corporation.
Licensed under the SIL Open Font License, Version 1.1. https://openfontlicense.org
TXT

touch "$OUT/.nojekyll"
rm -rf "$TMP"
du -sh "$OUT"
