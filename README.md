# doc-converter-kr — 한글·워드·PPT ↔ PDF, 한글 → 워드 변환기

한글(HWP)·워드·파워포인트·엑셀 파일을 PDF로, PDF를 한글·워드·파워포인트로, 한글을 워드로 바꿔 주는 무료 오픈소스 변환기입니다.
한컴오피스나 MS 오피스가 없어도 되고, **파일을 남의 서버에 올리지 않습니다.** 모든 변환이 내 브라우저(또는 내 휴대폰·PC) 안에서 일어나요.

## 어떤 걸 쓰면 되나요?

| 이런 경우 | 쓰면 되는 것 | 준비할 것 |
|---|---|---|
| 대부분의 변환 (한글·워드·PPT ↔ PDF, 한글 → 워드) | **[웹 버전](https://rootu2231.github.io/doc-converter-kr/)** | 없음 (브라우저만) |
| 휴대폰에서 카톡으로 받은 한글 파일을 바로 PDF·워드로 | **[안드로이드 앱](https://github.com/ROOTU2231/doc-converter-kr/releases/latest)** | APK 설치 |
| 한글 파일을 **글자 검색이 되는** PDF로 | **[PC용 변환기](#한글-파일을-글자-검색이-되는-pdf로-바꾸려면)** | PC에 Docker 설치 |

> **노트 앱에 넣고 필기하려는 거라면** 웹 버전이나 안드로이드 앱이면 충분해요.
> 굿노트, 삼성노트, 노타빌리티 같은 앱에 PDF를 불러와서 그 위에 펜으로 필기할 수 있어요.

---

## 웹 버전

👉 **https://rootu2231.github.io/doc-converter-kr/**

1. 위 주소를 열어요.
2. 파일을 끌어다 놓거나 눌러서 고르세요. 여러 개를 한 번에 골라도 돼요.
   - 한글 파일은 **PDF / 워드** 중 원하는 형식을 눌러요.
   - 워드·PPT·엑셀 파일은 바로 PDF로 바뀌어요.
   - PDF 파일은 **한글(HWP) / 한글(HWPX) / 워드 / 파워포인트** 중 원하는 형식을 눌러요.
3. 변환이 끝나면 **받기**를 누르세요.

### 무엇을 어떻게 바꾸나요?

| 바꾸기 | 결과 | 되는 곳 |
|---|---|---|
| 한글(hwp, hwpx) → PDF | 모양 그대로. 쪽이 그림으로 들어가서 글자 검색은 안 돼요. | 모든 브라우저 |
| 한글(hwp, hwpx) → 워드(docx) | 문단·글자 모양·표(병합 칸 포함)·그림을 옮긴 고칠 수 있는 문서. 머리말·꼬리말·각주는 빠져요. | 모든 브라우저 |
| 워드·PPT·엑셀 → PDF | 글자 그대로 들어가서 **검색·복사가 돼요.** | **PC의 Chrome·Edge·Firefox** |
| PDF → 한글(hwp, hwpx) | 고칠 수 있는 한글 문서. "모양 그대로"(기본) 또는 "편집하기 쉽게"(문단으로 흐르게) | 모든 브라우저 |
| PDF → 워드(docx) | 줄·문단·표·그림을 되살린 고칠 수 있는 문서. 복잡한 배치는 달라질 수 있어요. | 모든 브라우저 |
| PDF → 파워포인트(pptx) | 쪽마다 슬라이드 한 장(그림). 보기·발표용이에요. | 모든 브라우저 |

- 처음 쓸 때 변환 엔진을 한 번 내려받아요. 한글·PDF 변환은 약 30MB, 워드·PPT·엑셀 → PDF는 약 80MB예요. 그다음부터는 브라우저에 저장된 걸 써서 빨라요.
- 워드·PPT·엑셀 → PDF는 메모리를 많이 써서 **휴대폰·아이폰(사파리)에서는 안 될 수 있어요.** PC에서 해 주세요.
- 처음 접속할 때 페이지가 한 번 저절로 새로 고쳐질 수 있어요. (워드 변환 엔진을 쓰기 위한 준비라 정상이에요)

## 안드로이드 앱

👉 **[최신 APK 받기](https://github.com/ROOTU2231/doc-converter-kr/releases/latest)** (Android 10 이상)

1. 위 링크에서 `doc-converter-kr-버전.apk` 파일을 받아 설치해요.
   "출처를 알 수 없는 앱" 경고가 나오면 허용하고 설치하면 돼요.
2. **무엇으로 바꿀까요?** 에서 **PDF** 또는 **워드(DOCX)** 를 골라요. (마지막 선택을 기억해요)
3. **한글 파일 선택**을 누르거나, 카카오톡·파일 관리자에서 한글 파일을 **공유 → 문서 변환기**로 보내요.
4. 변환된 파일은 `다운로드/HWP2PDF` 폴더에 저장되고 바로 열려요.

인터넷 연결이 없어도 동작해요. (앱은 한글 → PDF·워드를 지원해요. 다른 변환은 웹 버전을 써 주세요.)

---

## 한글 파일을 글자 검색이 되는 PDF로 바꾸려면

웹 버전과 앱은 한글 파일의 각 쪽을 **그림**으로 PDF에 넣어요. 보기·인쇄·필기는 잘 되지만, 글자를 복사하거나 `Ctrl+F`로 찾을 수는 없어요.
글자 검색이 꼭 필요하면 PC용 변환기를 쓰세요. 한글 문서를 **글자 그대로** PDF로 만들어요. (워드·PPT·엑셀도 넣을 수 있어요)

처음 하는 분도 따라 할 수 있게 순서대로 적었어요. 처음 한 번만 준비하면 그다음부터는 3·4단계만 하면 돼요.

### 1단계. Docker Desktop 설치 (처음 한 번)

Docker는 "프로그램을 상자에 담아 그대로 실행해 주는 도구"예요. 복잡한 변환 프로그램(LibreOffice 등)을 하나하나 설치하지 않아도 되게 해 줘요.

1. https://www.docker.com/products/docker-desktop/ 에서 내 컴퓨터(Windows / Mac)에 맞는 버전을 받아 설치해요.
2. 설치가 끝나면 **Docker Desktop을 실행**해 두세요. 작업 표시줄에 고래 아이콘이 보이면 준비된 거예요.

### 2단계. 이 프로젝트 내려받기 (처음 한 번)

1. 이 페이지 위쪽의 초록색 **Code** 버튼 → **Download ZIP**을 눌러요.
2. 받은 ZIP 파일의 압축을 풀어요. (예: `바탕화면/doc-converter-kr-main` 폴더)

### 3단계. 변환기 켜기

1. 터미널을 열어요.
   - **Windows:** 압축을 푼 `doc-converter-kr-main` 폴더를 열고, 위쪽 주소창에 `cmd`라고 쓰고 Enter
   - **Mac:** Finder에서 `doc-converter-kr-main` 폴더를 오른쪽 클릭 → **폴더에서 새로운 터미널 열기**
2. 아래 명령을 그대로 붙여 넣고 Enter를 눌러요.

   ```bash
   docker compose up -d --build
   ```

   처음에는 필요한 프로그램을 내려받느라 **5~10분** 정도 걸려요. 다음부터는 몇 초면 켜져요.

### 4단계. 변환하기

1. 브라우저에서 **http://localhost:8000** 을 열어요.
2. 파일을 끌어다 놓으면 글자 검색이 되는 PDF가 만들어져요. 위쪽에서 **워드(DOCX)** 를 고르면 한글 파일을 워드로도 바꿀 수 있어요.

> `localhost`는 "내 컴퓨터"라는 뜻이에요. 파일은 내 컴퓨터 밖으로 나가지 않아요.

### 다 쓰고 끄기

3단계에서 연 터미널에서:

```bash
docker compose down
```

다음에 쓸 때는 Docker Desktop을 켜고 3단계의 `docker compose up -d` 만 하면 돼요.

### 잘 안 될 때

| 증상 | 해결 |
|---|---|
| `docker: command not found` 또는 `'docker'은(는) ... 아닙니다` | Docker Desktop이 설치·실행되어 있는지 확인하세요. 설치 후 터미널을 새로 열어야 해요. |
| `Cannot connect to the Docker daemon` | Docker Desktop을 실행해 두세요. 고래 아이콘이 보일 때까지 기다리세요. |
| `localhost:8000`이 안 열려요 | 처음 실행이면 아직 준비 중일 수 있어요. 1~2분 뒤 새로 고침해 보세요. |
| 글자 모양이 원본과 달라요 | 한컴 글꼴(함초롬 등)이 없어서 비슷한 글꼴로 바뀐 거예요. 아래 "글꼴 추가"를 참고하세요. |

### 글꼴 추가 (선택)

배포가 허용된 글꼴 파일(.ttf, .otf)을 `fonts/` 폴더에 넣고 3단계 명령을 다시 실행하면 원본과 더 비슷해져요.

---

## 알려진 한계

- 한글은 **HWP 5.0(한글 2002 이후)과 HWPX를 지원**해요. 아주 오래된 HWP 3.0 문서는 결과가 좋지 않을 수 있어요.
- 암호가 걸린 문서나 한글 배포용 문서는 변환할 수 없어요.
- 스캔한 PDF(사진처럼 찍힌 문서)는 글자를 읽지 않고 그림으로 옮겨요. (OCR 없음)
- PDF → 워드·한글은 PDF에 남은 글자 위치로 문서를 다시 짜는 방식이라, 여러 단·복잡한 표·글상자가 많은 문서는 원본과 배치가 달라질 수 있어요.
- 복잡한 표, 수식, 한컴 전용 글꼴이 있는 한글 문서는 한컴오피스에서 본 모양과 조금 다를 수 있어요.
- 한글 → 워드에서 한컴 전용 특수 문자(점선·기호 등) 일부는 워드에서 네모(□)로 보일 수 있어요. 머리말·꼬리말·각주는 옮기지 않아요.

---

## 버그 신고 · 기능 요청

문제가 있거나 원하는 기능이 있으면 **GitHub 이슈**로 알려 주세요. (GitHub 계정이 필요해요)

- 🐞 [버그 신고](https://github.com/ROOTU2231/doc-converter-kr/issues/new?template=bug_report.yml) — 변환이 안 되거나 결과가 이상할 때
- 💡 [기능 요청](https://github.com/ROOTU2231/doc-converter-kr/issues/new?template=feature_request.yml) — 이런 기능이 있으면 좋겠을 때

웹 버전 화면 아래쪽과 안드로이드 앱의 **문의 · 버그 신고** 버튼으로 들어가면 사용 환경(기기, 브라우저, 앱 버전)이 자동으로 채워져요.
변환에 실패했다면 오류 메시지도 함께 들어가요.

> 이슈에 올린 내용과 파일은 누구나 볼 수 있어요. 개인정보가 담긴 문서는 올리지 마세요.

---

## 버전별 변경 내용

### v1.2.3 — 2026-12-03
- **안드로이드 앱이 변환 중에 튕기던 문제를 고쳤어요.** (태블릿 사용 후기)
  - 한글 → PDF 변환이 모든 쪽 그림을 메모리에 모아 두었다가 마지막에 PDF 로 묶던 방식을, **쪽마다 바로 파일에 쓰고 버리는 방식**으로 바꿨어요. 쪽이 많은 문서도 메모리를 훨씬 적게 써요.
  - 쪽을 그린 캔버스 메모리를 바로 돌려주고, 아주 큰 쪽은 해상도를 조금 낮추고, 메모리가 작은 기기(2GB 이하)는 해상도를 조금 낮춰요.
  - 그래도 변환 엔진(WebView)이 메모리 부족으로 멈추면, 앱이 꺼지지 않고 쓰다 만 파일을 지운 뒤 엔진을 다시 시작하고 안내 문구를 보여 줘요.
- 같은 개선이 웹 버전의 한글 → PDF 에도 적용됐어요.

### 유지보수 — 2026-12-03 (앱 릴리스 없이 웹·PC용 변환기에 반영)
- **PC용 변환기 보안 업데이트:** FastAPI 0.165, Uvicorn 0.55, python-multipart 0.0.34 로 올렸어요. Docker 이미지(`latest`)에 반영됐어요.
- **자동 빌드 도구 업데이트:** GitHub Actions 를 최신 버전으로 올리고 커밋 해시로 고정했어요.
  Gradle 빌드 도구(gradle/actions)는 v6 부터 캐시 기능이 비공개 구성 요소로 바뀌어 이용 약관 동의가 필요해서, 완전한 오픈소스인 v5.0.2 를 써요.
- 앱 릴리스를 공개 전에 초안(draft)으로 시험해 볼 수 있는 옵션을 넣었어요.

### v1.2.2 — 2026-12-03
- **안드로이드 앱이 고정 서명 키로 서명돼요.** 이 버전부터는 새 버전이 나와도 앱을 지우지 않고 **덮어서 업데이트**할 수 있어요.
  (v1.2.1 이하를 쓰던 분은 이번 한 번만 지우고 설치해 주세요.)
- 저장소에 비공개 보안 취약점 신고(Private vulnerability reporting)를 켰어요. 신고 방법은 [SECURITY.md](SECURITY.md)에 있어요.

### v1.2.1 — 2026-12-03 (보안·저작권 점검)
**안드로이드 앱을 쓰던 분은 이전 앱을 지우고 새로 설치해 주세요.** (서명 방식이 바뀌어서 덮어 설치가 안 돼요)

- **저작권·법적 고지**
  - 한컴의 한글 문서 형식 공개 문서 이용 조건에 따른 고지 문구("본 제품은 한글과컴퓨터의 한/글 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다.")를 웹·앱·PC용 변환기 화면, README, 소스 코드에 넣었어요.
  - 웹 버전에 **이용 안내 · 개인정보 · 오픈소스 라이선스** 페이지를 만들고, 앱에도 같은 내용을 보는 화면을 넣었어요.
  - 함께 배포하는 구성 요소의 라이선스 전문을 담았어요: LibreOffice(MPL-2.0 전문과 소스 받는 곳), 나눔글꼴(OFL 1.1 전문), rhwp·JSZip·PptxGenJS·coi-serviceworker(MIT). [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 추가.
  - 상표 고지와 "비공식" 표시를 넣고, 앱 이름을 "한글 변환기" → **"문서 변환기"** 로 바꿨어요. (한컴 제품으로 오해되지 않게)
  - 결과 보증이 없다는 점, 권리가 있는 문서만 변환할 것, 암호·배포용·DRM 문서는 다루지 않는다는 점을 안내해요.
  - 테스트 자료에서 대학 로고가 들어간 문서를 빼고 공공 서식으로 바꿨어요.
- **보안 — 안드로이드 앱**
  - 디버그 빌드 대신 **디버그가 불가능한 릴리스 빌드**로 배포해요. (예전 APK는 USB 디버깅으로 앱 내부 데이터를 읽을 수 있었어요)
  - 다른 앱이 `file://` 주소로 이 앱의 내부 파일을 변환시키는 공격을 막았어요. (`content://` 만 받음)
  - 변환 엔진 화면이 다른 주소로 이동하지 못하게 했어요.
- **보안 — PC용 변환기**
  - 기본으로 **내 PC(127.0.0.1)에서만** 열려요. (예전에는 같은 와이파이의 다른 기기도 접속할 수 있었어요)
  - 다른 웹사이트가 몰래 변환기를 부르지 못하게: CORS 기본 끔, 전용 요청 헤더 필요, 접속 주소(Host) 확인.
  - 문서 속 매크로 실행·외부 링크 불러오기·링크 갱신을 막은 설정으로 변환해요.
  - 오류 응답에 내부 오류 내용을 내보내지 않고, 시간 초과 때 남는 프로세스까지 끝내요.
  - 읽기 전용·권한 없는 컨테이너로 실행하고, 보안 헤더(CSP 등)를 붙여요.
- **보안 — 웹 버전·빌드**
  - 웹 페이지에 콘텐츠 보안 정책(CSP)을 적용해 이 사이트의 파일만 실행돼요.
  - 내려받는 외부 엔진 파일을 **SHA-256 으로 검증**해요. (`vendor-checksums.txt`, 바뀌거나 변조되면 빌드 중단)
  - GitHub Actions 를 커밋 해시로 고정하고, 작업마다 필요한 최소 권한만 줘요. 릴리스 APK 에 SHA-256 확인 파일을 함께 올려요.
  - [SECURITY.md](SECURITY.md)(취약점 신고 방법)와 의존성 업데이트 알림(Dependabot)을 추가했어요.

### v1.2.0 — 2026-12-02
- **한글 → 워드(DOCX) 변환을 추가했어요.** (사용자 요청)
  - 웹 버전: 한글 파일을 올리면 **PDF / 워드** 중에서 골라요.
  - 안드로이드 앱: **무엇으로 바꿀까요?** 에서 PDF 또는 워드를 고르면, 공유·열기로 들어온 파일도 그 형식으로 바뀌어요. 앱 이름을 "한글 변환기"로 바꿨어요.
  - PC용 변환기: 화면에서 **워드(DOCX)** 를 고르거나 API 에 `to=docx` 를 주면 워드로 바꿔요.
  - 문단·글자 모양(굵게·기울임·밑줄·크기·색·글꼴)·정렬·표(병합 칸 포함)·그림을 옮겨요. 머리말·꼬리말·각주와 글 뒤에 깔린 그림(워터마크)은 옮기지 않아요.
- 웹 버전에서 한글 파일은 바로 PDF로 바뀌지 않고, 형식을 고르는 단추가 나와요.

### v1.1.0 — 2026-12-02
**이름이 바뀌었어요:** `hwp2pdf` → **`doc-converter-kr`** (한글뿐 아니라 워드·PPT까지 다루게 되어서)

- **웹 버전이 양방향 변환기가 됐어요.** 모두 브라우저 안에서 무료로 변환해요.
  - 새로 추가: 워드·파워포인트·엑셀(docx, doc, pptx, ppt, xlsx, xls 등) → PDF. 글자 검색이 되는 PDF예요. (PC 브라우저)
  - 새로 추가: PDF → 한글(HWP, HWPX). "모양 그대로" / "편집하기 쉽게" 중에서 골라요.
  - 새로 추가: PDF → 워드(docx). 글줄·문단·그림을 되살려 고칠 수 있는 문서로 만들어요.
  - 새로 추가: PDF → 파워포인트(pptx). 쪽마다 슬라이드 한 장.
- **웹 주소가 바뀌었어요:** https://rootu2231.github.io/doc-converter-kr/ (예전 `/hwp2pdf/` 주소는 더 이상 열리지 않아요)
- **PC용 변환기:** 한글뿐 아니라 워드·PPT·엑셀 파일도 받아요.
- **안드로이드 앱:** 버그 신고 링크를 새 주소로 바꾸고, APK 파일 이름을 `doc-converter-kr-버전.apk`로 바꿨어요. 변환 엔진 코드를 웹 버전과 함께 쓰도록 정리했어요. (앱 기능은 한글 → PDF 그대로)

### v0.2.1 — 2026-12-02
- 웹 버전과 앱에 **버그 신고 · 기능 요청** 버튼을 넣었어요. GitHub 이슈 화면으로 연결되고, 사용 환경(기기·브라우저·앱 버전)과 마지막 오류 메시지가 자동으로 채워져요.
- 이슈 작성 양식(버그 신고, 기능 요청)을 한국어로 만들었어요.

### 웹 버전 공개 — 2026-12-02 (v0.2.0 ~ v0.2.1 사이)
- **GitHub Pages 웹 버전**을 열었어요. 서버 없이 브라우저 안에서 한글 → PDF로 바꿔요.
- README를 처음 쓰는 사람도 따라 할 수 있게 다시 썼어요. (어떤 걸 쓰면 되는지 표, PC용 변환기 단계별 안내)

### v0.2.0 — 2026-12-02
- **안드로이드 앱이 휴대폰 안에서 바로 변환해요.** 서버 주소를 넣을 필요가 없고, 인터넷이 없어도 돼요. ([rhwp](https://github.com/edwardkim/rhwp) 엔진 사용)
- 변환한 PDF는 `다운로드/HWP2PDF` 폴더에 저장돼요.

### v0.1.0 — 2026-12-02
- 첫 릴리스.
- PC용 변환기(Docker, LibreOffice + H2Orestart)와 그 웹 화면.
- 안드로이드 앱 (변환 서버에 연결하는 방식).

---

## 개발자용 정보

### 구조

```
웹 버전 (GitHub Pages, 브라우저 안에서 변환)
├─ 한글 → PDF          rhwp (WebAssembly) → 쪽 그림 → PDF      hwp-pdf.js (앱과 공용)
├─ 한글 → 워드          HWPX 구조(문단·표·그림) → DOCX            hwp-docx.js, hwpx-to-docx.js (앱과 공용)
├─ 워드·PPT·엑셀 → PDF  LibreOffice WebAssembly + 나눔글꼴      web/engine/office.js
├─ PDF → 한글           rhwp PDF 가져오기 → HWP/HWPX 저장        web/engine/pdf-to.js
├─ PDF → 워드           rhwp → HWPX → 좌표로 줄·문단 재구성 → DOCX hwpx-to-docx.js
└─ PDF → 파워포인트     rhwp → 쪽 그림 → 슬라이드 (pptxgenjs)    web/engine/pdf-to.js

안드로이드 앱 ─ 한글 → PDF·워드 (rhwp, WebView)   android/app/src/main/assets/web/ (공용 엔진 코드도 여기)
PC용 변환기   ─ 한글·오피스 → PDF, 한글 → 워드 (LibreOffice + H2Orestart, Docker)   server/
```

| 폴더 | 내용 |
|---|---|
| `web/` | 웹 화면(`index.html`, `app.js`), 변환 엔진(`engine/`), 사이트 빌드 스크립트(`build.sh`) |
| `android/` | 안드로이드 앱 (Kotlin). `app/src/main/assets/web/`의 한글 엔진(`hwp-pdf.js`, `hwp-docx.js`, `hwpx-to-docx.js`)은 웹과 공용 |
| `server/` | PC용 변환기 (FastAPI + 웹 화면 `static/index.html`) |
| `tests/` | 실제 브라우저로 모든 변환을 시험하는 테스트, 렌더링 비교 도구 |
| `.github/workflows/` | 웹 빌드·테스트·배포, APK 빌드·릴리스, Docker 이미지 배포 |

### 웹 버전 빌드

```bash
web/build.sh _site                     # 엔진·글꼴을 내려받아 _site 에 사이트를 만든다 (나눔글꼴 필요: fonts-nanum)
python3 -m http.server -d _site 8080   # http://localhost:8080
```

워드 변환 엔진은 SharedArrayBuffer 가 필요해서 페이지가 cross-origin isolated 여야 해요.
GitHub Pages 는 헤더를 정할 수 없어서 [coi-serviceworker](https://github.com/gzuidhof/coi-serviceworker)로 처리해요.
LibreOffice 엔진(약 250MB)은 gzip 으로 압축해 19MB 조각으로 나눠 올리고, 브라우저가 처음 한 번 받아 Cache Storage 에 보관해요.

### 자동 빌드·배포 (GitHub Actions)

- **Web (GitHub Pages):** 사이트를 만들고, 헤드리스 Chromium 으로 모든 변환(한글·워드·PPT → PDF, PDF → HWP·HWPX·DOCX·PPTX)을 실제로 해 본 뒤 통과하면 배포해요.
- **Android APK:** 실제 엔진으로 샘플 문서 변환 테스트 후 APK를 빌드해요. Actions 탭 → **Android APK** → **Run workflow** 에 버전(예: `v1.2.0`)을 넣으면 Release까지 만들어 줘요.
- **Docker image:** PC용 변환기 이미지를 `ghcr.io/rootu2231/doc-converter-kr:latest` 로 올려요.
- **Render comparison (dev):** 한컴 원본 PDF와 렌더링 결과를 나란히 비교하는 진단 도구예요.

### 엔진 버전 올리기

- rhwp: `android/app/build.gradle.kts` 의 `rhwpVersion` (앱과 웹이 함께 씀)
- LibreOffice WebAssembly·pptxgenjs·JSZip: `web/build.sh` 위쪽의 버전 변수

### PC용 변환기 API

```bash
curl -H "X-Doc-Converter: 1" -F "file=@문서.hwp" http://localhost:8000/api/convert -o 문서.pdf
curl -H "X-Doc-Converter: 1" -F "file=@문서.hwp" -F "to=docx" http://localhost:8000/api/convert -o 문서.docx   # 워드로
```

| 환경 변수 | 기본값 | 설명 |
|---|---|---|
| `MAX_UPLOAD_MB` | 50 | 파일당 최대 크기 |
| `CONVERT_TIMEOUT_SEC` | 120 | 변환 제한 시간 |
| `MAX_PARALLEL` | 2 | 동시에 변환할 파일 수 |
| `ALLOWED_HOSTS` | `localhost,127.0.0.1,[::1]` | 받아들일 접속 주소 (DNS 리바인딩 방지) |
| `CORS_ORIGINS` | (비어 있음) | 다른 웹사이트에서 API를 부르게 할 주소. 비워 두면 아무 사이트도 허용하지 않아요 |

API를 부를 때는 `X-Doc-Converter: 1` 헤더가 꼭 있어야 해요. (다른 웹사이트가 몰래 내 PC의 변환기를 부르지 못하게 하는 장치)
PC용 변환기는 내 PC(127.0.0.1)에서만 열리도록 되어 있어요. **인터넷에 공개하지 마세요.** 다른 기기와 함께 쓰는 방법과 주의점은 [SECURITY.md](SECURITY.md)를 보세요.

### 앱 서명 키 (저장소 관리자용)

안드로이드는 **같은 키로 서명된 APK만** 이전 버전 위에 업데이트 설치를 허락해요.
저장소 **Settings → Secrets and variables → Actions** 에 아래 4개를 등록하면 릴리스 APK가 항상 같은 키로 서명돼요.
등록하지 않으면 빌드마다 임시 키로 서명되고, 릴리스 설명에 "지운 뒤 설치" 안내가 붙어요.

| 이름 | 값 |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | 키 저장소(.jks) 파일을 base64 로 바꾼 글자 |
| `ANDROID_KEYSTORE_PASSWORD` | 키 저장소 비밀번호 |
| `ANDROID_KEY_ALIAS` | 키 이름 |
| `ANDROID_KEY_PASSWORD` | 키 비밀번호 (키 저장소 비밀번호와 같으면 비워도 돼요) |

키 파일과 비밀번호는 **저장소 밖 안전한 곳에 따로 보관**하세요. 잃어버리면 앱을 업데이트로 배포할 수 없어요.

---

## 이용 안내 · 개인정보 · 보안

- 이 프로젝트는 개인이 만든 **비공식 오픈소스**이며, (주)한글과컴퓨터·Microsoft 와 관계가 없어요.
- 변환 결과는 원본과 다를 수 있어요. 공문서·계약서·제출 서류는 결과를 꼭 직접 확인하세요. GPL-3.0 에 따라 **어떠한 보증도 하지 않아요.**
- 변환할 권리가 있는 문서만 변환하세요. 암호가 걸린 문서, 한글 배포용 문서, DRM 문서는 변환하지 않아요. (기술적 보호 조치를 우회하는 기능이 없어요)
- **개인정보:** 웹 버전과 앱은 파일을 어디에도 보내지 않고, 쿠키·방문 통계·광고를 쓰지 않아요. 웹 사이트 접속 기록은 GitHub Pages 가 GitHub 정책에 따라 처리해요.
  "버그 신고" 를 누르면 브라우저·기기 정보와 오류 메시지가 이슈 화면에 미리 채워지고, 제출 전에 직접 확인할 수 있어요. 자세한 내용은 웹 버전의 [이용 안내 · 개인정보 · 오픈소스 라이선스](https://rootu2231.github.io/doc-converter-kr/licenses.html) 페이지에 있어요.
- **보안 문제 신고:** 공개 이슈 대신 [SECURITY.md](SECURITY.md) 의 방법으로 알려 주세요.

## 라이선스 · 고지

이 프로젝트는 **GPL-3.0** 으로 배포해요. 구성 요소별 저작권·라이선스·소스 위치는 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 에 정리했어요.

- 본 제품은 한글과컴퓨터의 한/글 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다.
- HWPX 처리는 개방형 워드프로세서 마크업 언어(OWPML) 문서 구조 KS X 6101 을 참고하였습니다.
- 한글, 한컴오피스는 (주)한글과컴퓨터의 상표이고, Microsoft Word·PowerPoint·Excel 은 Microsoft Corporation 의 상표예요.

함께 쓰는 구성 요소의 라이선스:

| 구성 요소 | 용도 | 라이선스 |
|---|---|---|
| [rhwp](https://github.com/edwardkim/rhwp) | 한글 렌더링, PDF → 한글 | MIT |
| [LibreOffice WebAssembly](https://github.com/matbeedotcom/libreoffice-document-converter) | 워드·PPT·엑셀 → PDF (웹) | MPL-2.0 |
| [H2Orestart](https://github.com/ebandal/H2Orestart) + LibreOffice | PC용 변환기 | GPL-3.0-or-later / MPL-2.0 |
| [PptxGenJS](https://github.com/gitbrent/PptxGenJS) | PDF → 파워포인트 | MIT |
| [JSZip](https://github.com/Stuk/jszip) | 압축 파일 읽기·쓰기 | MIT |
| [coi-serviceworker](https://github.com/gzuidhof/coi-serviceworker) | GitHub Pages 격리 설정 | MIT |
| 나눔글꼴 (NAVER) | 한글 글꼴 | SIL OFL 1.1 |
