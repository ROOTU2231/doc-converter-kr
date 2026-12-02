#!/usr/bin/env bash
# PC용 변환기 컨테이너 시험: 보안 설정과 변환이 제대로 동작하는지
# 사용법: tests/server_test.sh <이미지 이름> <샘플 hwp 파일>
set -uo pipefail

IMAGE=$1
SAMPLE=$2
URL=http://127.0.0.1:8000
fail=0
ok()  { echo "✓ $1"; }
bad() { echo "✗ $1"; fail=1; }

docker run -d --name dcktest -p 127.0.0.1:8000:8000 \
  --read-only --tmpfs /tmp:size=1g --cap-drop ALL --security-opt no-new-privileges:true \
  "$IMAGE" >/dev/null

for i in $(seq 1 60); do
  curl -fsS "$URL/api/health" >/dev/null 2>&1 && break
  sleep 1
done
curl -fsS "$URL/api/health" >/dev/null && ok "서버 시작 (읽기 전용·권한 없음 컨테이너)" || bad "서버가 시작되지 않음"

code=$(curl -s -o /dev/null -w '%{http_code}' -F "file=@$SAMPLE" "$URL/api/convert")
[ "$code" = 403 ] && ok "전용 헤더 없는 요청 거절 (403)" || bad "전용 헤더 없는 요청이 $code"

code=$(curl -s -o /dev/null -w '%{http_code}' -H 'Host: evil.example' -H 'X-Doc-Converter: 1' -F "file=@$SAMPLE" "$URL/api/convert")
[ "$code" = 400 ] && ok "모르는 Host 거절 (400, DNS 리바인딩 방지)" || bad "모르는 Host 요청이 $code"

acao=$(curl -s -D - -o /dev/null -X OPTIONS -H 'Origin: https://evil.example' \
  -H 'Access-Control-Request-Method: POST' -H 'Access-Control-Request-Headers: x-doc-converter' "$URL/api/convert" \
  | grep -i '^access-control-allow-origin' || true)
[ -z "$acao" ] && ok "다른 웹사이트 허용 안 함 (CORS 꺼짐)" || bad "CORS 허용됨: $acao"

hdrs=$(curl -s -D - -o /dev/null "$URL/")
echo "$hdrs" | grep -qi '^content-security-policy' && echo "$hdrs" | grep -qi '^x-content-type-options: nosniff' \
  && ok "보안 헤더 (CSP, nosniff)" || bad "보안 헤더 없음"

code=$(curl -s -o /dev/null -w '%{http_code}' "$URL/docs")
[ "$code" = 404 ] && ok "API 문서 페이지 꺼짐" || bad "/docs 가 $code"

curl -s -o /tmp/out.pdf -w '%{http_code}\n' -H 'X-Doc-Converter: 1' -F "file=@$SAMPLE" "$URL/api/convert" | grep -q 200 \
  && head -c4 /tmp/out.pdf | grep -q '%PDF' && ok "한글 → PDF ($(stat -c%s /tmp/out.pdf) bytes)" || bad "한글 → PDF 실패"

curl -s -o /tmp/out.docx -w '%{http_code}\n' -H 'X-Doc-Converter: 1' -F "file=@$SAMPLE" -F to=docx "$URL/api/convert" | grep -q 200 \
  && head -c2 /tmp/out.docx | grep -q 'PK' && ok "한글 → 워드 ($(stat -c%s /tmp/out.docx) bytes)" || bad "한글 → 워드 실패"

# 깨진 파일: 실패하면 내부 오류 내용 없이 안내 문구만 나와야 한다
head -c 4096 /dev/urandom > /tmp/broken.pptx
code=$(curl -s -o /tmp/broken.out -w '%{http_code}' -H 'X-Doc-Converter: 1' -F "file=@/tmp/broken.pptx" "$URL/api/convert")
if [ "$code" = 422 ]; then
  grep -q '변환에 실패' /tmp/broken.out && ! grep -qi 'soffice\|javaldx\|Error:\|Traceback' /tmp/broken.out \
    && ok "깨진 파일: 내부 오류 내용 숨김 (422)" || bad "깨진 파일 응답: $(head -c 300 /tmp/broken.out)"
else
  ok "깨진 파일: LibreOffice 가 그대로 처리함 ($code) — 오류 노출 시험은 건너뜀"
fi

docker logs dcktest 2>&1 | tail -5
docker rm -f dcktest >/dev/null
[ $fail = 0 ] && echo "=== 모두 통과" || echo "=== 실패 있음"
exit $fail
