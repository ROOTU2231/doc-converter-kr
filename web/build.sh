#!/usr/bin/env bash
# 웹 버전(GitHub Pages) 사이트 만들기
#
# 사용법: web/build.sh [출력 폴더]   (기본: _site)
# 필요: curl, npm, python3, gzip, split, sha256sum, 나눔 글꼴(fonts-nanum 패키지)
#
# 내려받는 외부 파일은 모두 vendor-checksums.txt 의 SHA-256 과 비교하고, 다르면 멈춘다.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
OUT=$(realpath -m "${1:-_site}")
RHWP_VERSION=$(grep -oP 'val rhwpVersion = "\K[^"]+' "$ROOT/android/app/build.gradle.kts")
LO_VERSION=2.7.2          # @matbee/libreoffice-converter (LibreOffice WebAssembly, MPL-2.0)
JSZIP_VERSION=3.10.1
PPTXGEN_VERSION=4.0.1
COI_VERSION=0.1.7
FONT_DIR=${FONT_DIR:-/usr/share/fonts/truetype/nanum}
NANUM_COPYRIGHT=${NANUM_COPYRIGHT:-/usr/share/doc/fonts-nanum/copyright}
CHECKSUMS="$ROOT/vendor-checksums.txt"

# verify <파일> <vendor-checksums.txt 의 이름>
verify() {
  local file=$1 id=$2 expected actual
  expected=$(awk -v id="$id" '$2 == id { print $1 }' "$CHECKSUMS")
  actual=$(sha256sum "$file" | cut -d' ' -f1)
  if [ -z "$expected" ]; then
    echo "vendor-checksums.txt 에 '$id' 가 없어요. 실제 SHA-256: $actual" >&2; exit 1
  fi
  if [ "$expected" != "$actual" ]; then
    echo "체크섬 불일치: $id (기대 $expected, 실제 $actual). 파일이 바뀌었거나 변조됐을 수 있어요." >&2; exit 1
  fi
}

echo "rhwp $RHWP_VERSION / libreoffice-converter $LO_VERSION"
rm -rf "$OUT"
mkdir -p "$OUT/engine/vendor" "$OUT/lo" "$OUT/fonts" "$OUT/licenses"

# 화면과 엔진 코드
cp "$ROOT/web/index.html" "$ROOT/web/app.js" "$ROOT/web/licenses.html" "$OUT/"
cp "$ROOT/web/engine/"*.js "$OUT/engine/"
# 앱과 같은 한글 엔진 코드 (한글 → PDF, 한글 → 워드, HWPX → DOCX)
for f in hwp-pdf.js hwp-docx.js hwpx-to-docx.js; do
  cp "$ROOT/android/app/src/main/assets/web/$f" "$OUT/engine/"
done

# rhwp (HWP/HWPX 렌더러, PDF 가져오기)
for f in rhwp.js rhwp_bg.wasm LICENSE; do
  curl -fsSL -o "$OUT/engine/vendor/$f" "https://cdn.jsdelivr.net/npm/@rhwp/core@$RHWP_VERSION/$f"
  verify "$OUT/engine/vendor/$f" "rhwp@$RHWP_VERSION/$f"
done
mv "$OUT/engine/vendor/LICENSE" "$OUT/licenses/rhwp-MIT.txt"

# npm 패키지들 (정확한 버전 고정 + 아래에서 파일 체크섬 확인)
TMP=$(mktemp -d)
( cd "$TMP" && npm init -y >/dev/null && npm install --silent --no-audit --no-fund --ignore-scripts \
    "@matbee/libreoffice-converter@$LO_VERSION" "jszip@$JSZIP_VERSION" "pptxgenjs@$PPTXGEN_VERSION" "coi-serviceworker@$COI_VERSION" )
NM="$TMP/node_modules"
pick() {  # pick <패키지> <버전> <패키지 안 경로> <복사할 곳>
  verify "$NM/$1/$3" "$1@$2/$3"
  cp "$NM/$1/$3" "$4"
}
pick jszip "$JSZIP_VERSION" dist/jszip.min.js "$OUT/engine/vendor/"
pick jszip "$JSZIP_VERSION" LICENSE.markdown "$OUT/licenses/jszip-MIT.md"
pick pptxgenjs "$PPTXGEN_VERSION" dist/pptxgen.bundle.js "$OUT/engine/vendor/"
pick pptxgenjs "$PPTXGEN_VERSION" LICENSE "$OUT/licenses/pptxgenjs-MIT.txt"
pick coi-serviceworker "$COI_VERSION" coi-serviceworker.min.js "$OUT/coi-serviceworker.js"
pick coi-serviceworker "$COI_VERSION" LICENSE "$OUT/licenses/coi-serviceworker-MIT.txt"

# LibreOffice WebAssembly: 큰 파일은 gzip 으로 압축해 19MB 조각으로 나눈다
LO_PKG=@matbee/libreoffice-converter
for f in dist/browser.js dist/browser.worker.global.js wasm/soffice.js wasm/soffice.worker.js; do
  pick "$LO_PKG" "$LO_VERSION" "$f" "$OUT/lo/"
done
for f in soffice.wasm soffice.data; do
  verify "$NM/$LO_PKG/wasm/$f" "$LO_PKG@$LO_VERSION/wasm/$f"
  gzip -9 -n -c "$NM/$LO_PKG/wasm/$f" | split -b 19M -d -a 2 - "$OUT/lo/$f.gz.part"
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
# MPL-2.0 3.2(a): 실행 형태로 배포할 때 소스를 얻는 방법을 알린다
cp "$ROOT/licenses/MPL-2.0.txt" "$OUT/licenses/MPL-2.0.txt"
cat > "$OUT/lo/SOURCE.txt" <<TXT
이 폴더의 파일(soffice.*, browser*.js)은 @matbee/libreoffice-converter $LO_VERSION 의 실행 파일을 그대로 담은 것입니다.
(soffice.wasm / soffice.data 는 전송 크기를 줄이려고 gzip 으로 압축해 조각으로 나누었을 뿐, 내용은 바꾸지 않았습니다.)

These files are unmodified executable forms of LibreOffice compiled to WebAssembly,
distributed under the Mozilla Public License 2.0 (see ../licenses/MPL-2.0.txt).
Source Code Form is available at:
  - LibreOffice: https://www.libreoffice.org/download/source-code/  (git: https://git.libreoffice.org/core)
  - WebAssembly build and converter: https://github.com/matbeedotcom/libreoffice-document-converter
  - npm package: https://www.npmjs.com/package/@matbee/libreoffice-converter/v/$LO_VERSION
LibreOffice bundles third-party components under their own licenses; see the LibreOffice source tree for details.
TXT

# 한글 글꼴 (나눔글꼴, SIL Open Font License 1.1) — OFL 은 글꼴과 함께 저작권 표시·라이선스 전문을 담아야 한다
for f in NanumGothic.ttf NanumGothicBold.ttf NanumMyeongjo.ttf NanumMyeongjoBold.ttf; do
  cp "$FONT_DIR/$f" "$OUT/fonts/"
done
if [ -f "$NANUM_COPYRIGHT" ] && grep -q "PERMISSION & CONDITIONS" "$NANUM_COPYRIGHT"; then
  cp "$NANUM_COPYRIGHT" "$OUT/fonts/LICENSE-Nanum.txt"
else
  echo "나눔글꼴 라이선스 전문($NANUM_COPYRIGHT)을 찾지 못했어요. fonts-nanum 패키지가 필요해요." >&2; exit 1
fi
cp "$OUT/fonts/LICENSE-Nanum.txt" "$OUT/licenses/Nanum-OFL-1.1.txt"

# 이 프로젝트 라이선스
cp "$ROOT/LICENSE" "$OUT/licenses/doc-converter-kr-GPL-3.0.txt"

touch "$OUT/.nojekyll"
rm -rf "$TMP"
du -sh "$OUT"
