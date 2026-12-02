# hwp2pdf — 한글 파일을 PDF로

한글(.hwp, .hwpx) 파일을 PDF로 바꿔 주는 무료 오픈소스 변환기입니다.
한컴오피스가 없어도 되고, 파일을 남의 서버에 올리지 않습니다.

## 어떤 걸 쓰면 되나요?

| 이런 경우 | 쓰면 되는 것 | 준비할 것 |
|---|---|---|
| 그냥 빨리 PDF로 바꾸고 싶다 | **[웹 버전](https://rootu2231.github.io/doc-converter-kr/)** | 없음 (브라우저만) |
| 휴대폰에서 카톡으로 받은 한글 파일을 바로 바꾸고 싶다 | **[안드로이드 앱](https://github.com/ROOTU2231/doc-converter-kr/releases/latest)** | APK 설치 |
| PDF 안의 **글자를 복사하거나 검색**해야 한다 | **[PC용 변환기](#글자-검색이-되는-pdf가-필요하다면)** | PC에 Docker 설치 |

> **노트 앱에 넣고 필기하려는 거라면** 웹 버전이나 안드로이드 앱이면 충분해요.
> 굿노트, 삼성노트, 노타빌리티 같은 앱에 PDF를 불러와서 그 위에 펜으로 필기할 수 있어요.

---

## 웹 버전

👉 **https://rootu2231.github.io/doc-converter-kr/**

1. 위 주소를 열어요. (PC, 휴대폰, 태블릿 모두 가능)
2. 한글 파일을 끌어다 놓거나 눌러서 고르세요. 여러 개를 한 번에 골라도 돼요.
3. 변환이 끝나면 **PDF 받기**를 누르세요.

- 처음 접속할 때 변환 엔진(약 30MB)을 한 번 내려받아요. 그다음부터는 빨라요.
- 파일은 인터넷으로 올라가지 않아요. 내 브라우저 안에서만 변환돼요.

## 안드로이드 앱

👉 **[최신 APK 받기](https://github.com/ROOTU2231/doc-converter-kr/releases/latest)** (Android 10 이상)

1. 위 링크에서 `hwp2pdf-버전.apk` 파일을 받아 설치해요.
   "출처를 알 수 없는 앱" 경고가 나오면 허용하고 설치하면 돼요.
2. 앱에서 **한글 파일 선택**을 누르거나,
   카카오톡·파일 관리자에서 한글 파일을 **공유 → HWP→PDF**로 보내요.
3. 변환된 PDF는 `다운로드/HWP2PDF` 폴더에 저장되고 바로 열려요.

인터넷 연결이 없어도 동작해요.

## 웹 버전과 앱의 PDF는 어떤 PDF인가요?

각 페이지를 **고해상도 그림**으로 만들어 PDF에 넣어요.

| | 웹 버전 / 앱 | PC용 변환기 |
|---|---|---|
| 화면으로 보기, 인쇄 | ✅ | ✅ |
| 노트 앱에서 필기 | ✅ | ✅ |
| 글자 복사·검색 | ❌ | ✅ |
| 파일 크기 | 쪽당 약 400KB | 작음 |
| 설치 | 필요 없음 | Docker 필요 |

---

## 글자 검색이 되는 PDF가 필요하다면

PDF에서 글자를 드래그해서 복사하거나, `Ctrl+F`로 단어를 찾아야 한다면 PC용 변환기를 쓰세요.
PC용 변환기는 문서를 **글자 그대로** PDF로 만들어요.

처음 하는 분도 따라 할 수 있게 순서대로 적었어요. 처음 한 번만 준비하면 그다음부터는 4단계만 하면 돼요.

### 1단계. Docker Desktop 설치 (처음 한 번)

Docker는 "프로그램을 상자에 담아 그대로 실행해 주는 도구"예요. 복잡한 변환 프로그램(LibreOffice 등)을 하나하나 설치하지 않아도 되게 해 줘요.

1. https://www.docker.com/products/docker-desktop/ 에서 내 컴퓨터(Windows / Mac)에 맞는 버전을 받아 설치해요.
2. 설치가 끝나면 **Docker Desktop을 실행**해 두세요. 화면 아래(또는 위) 작업 표시줄에 고래 아이콘이 보이면 준비된 거예요.

### 2단계. 이 프로젝트 내려받기 (처음 한 번)

1. 이 페이지 위쪽의 초록색 **Code** 버튼 → **Download ZIP**을 눌러요.
2. 받은 ZIP 파일의 압축을 풀어요. (예: `바탕화면/hwp2pdf-main` 폴더)

### 3단계. 변환기 켜기

1. 터미널을 열어요.
   - **Windows:** 압축을 푼 `hwp2pdf-main` 폴더를 열고, 위쪽 주소창에 `cmd`라고 쓰고 Enter
   - **Mac:** Finder에서 `hwp2pdf-main` 폴더를 오른쪽 클릭 → **폴더에서 새로운 터미널 열기**
2. 아래 명령을 그대로 붙여 넣고 Enter를 눌러요.

   ```bash
   docker compose up -d --build
   ```

   처음에는 필요한 프로그램을 내려받느라 **5~10분** 정도 걸려요. 다음부터는 몇 초면 켜져요.

### 4단계. 변환하기

1. 브라우저에서 **http://localhost:8000** 을 열어요.
2. 한글 파일을 끌어다 놓으면 글자 검색이 되는 PDF가 만들어져요.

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

- **HWP 5.0(한글 2002 이후)과 HWPX를 지원**해요. 아주 오래된 HWP 3.0 문서는 결과가 좋지 않을 수 있어요.
- 암호가 걸린 문서나 배포용 문서는 변환할 수 없어요.
- 복잡한 표, 글상자, 수식, 한컴 전용 글꼴이 있는 문서는 한컴오피스에서 본 모양과 조금 다를 수 있어요.

---

## 버그 신고 · 기능 요청

문제가 있거나 원하는 기능이 있으면 **GitHub 이슈**로 알려 주세요. (GitHub 계정이 필요해요)

- 🐞 [버그 신고](https://github.com/ROOTU2231/doc-converter-kr/issues/new?template=bug_report.yml) — 변환이 안 되거나 결과가 이상할 때
- 💡 [기능 요청](https://github.com/ROOTU2231/doc-converter-kr/issues/new?template=feature_request.yml) — 이런 기능이 있으면 좋겠을 때

웹 버전 화면 아래쪽과 안드로이드 앱의 **문의 · 버그 신고** 버튼으로 들어가면 사용 환경(기기, 브라우저, 앱 버전)이 자동으로 채워져요.
변환에 실패했다면 오류 메시지도 함께 들어가요.

> 이슈에 올린 내용과 파일은 누구나 볼 수 있어요. 개인정보가 담긴 문서는 올리지 마세요.

---

## 개발자용 정보

### 구조

```
웹 버전 (GitHub Pages) ─┐
                        ├─ 브라우저 안에서 변환: rhwp (WebAssembly) → 페이지 그림 → PDF
안드로이드 앱 ──────────┘     공통 코드: android/app/src/main/assets/web/convert.js

PC용 변환기 (Docker) ─── 서버에서 변환: LibreOffice + H2Orestart → 글자 그대로 PDF
```

| 폴더 | 내용 |
|---|---|
| `web/` | GitHub Pages 웹 화면 |
| `android/` | 안드로이드 앱 (Kotlin). 변환 엔진은 `app/src/main/assets/web/` |
| `server/` | PC용 변환기 (FastAPI + 웹 화면 `static/index.html`) |
| `fonts/` | PC용 변환기에 추가로 설치할 글꼴 |
| `tests/` | 실제 rhwp 엔진으로 샘플 문서를 변환하는 테스트 |
| `.github/workflows/` | APK 빌드·릴리스, 웹 배포, Docker 이미지 배포 |

### 자동 빌드·배포 (GitHub Actions)

- **Android APK:** main에 푸시하면 테스트 후 APK를 빌드해요. Actions 탭 → **Android APK** → **Run workflow** 에 버전(예: `v0.2.2`)을 넣으면 Release까지 만들어 줘요.
- **Web (GitHub Pages):** `web/` 이나 변환 엔진이 바뀌면 자동으로 다시 배포돼요.
- **Docker image:** PC용 변환기 이미지를 `ghcr.io/rootu2231/doc-converter-kr:latest` 로 올려요.

### rhwp 버전 올리기

`android/app/build.gradle.kts` 의 `rhwpVersion` 만 바꾸면 앱과 웹이 함께 새 버전을 써요.

### PC용 변환기 API

```bash
curl -F "file=@문서.hwp" http://localhost:8000/api/convert -o 문서.pdf
```

| 환경 변수 | 기본값 | 설명 |
|---|---|---|
| `MAX_UPLOAD_MB` | 50 | 파일당 최대 크기 |
| `CONVERT_TIMEOUT_SEC` | 120 | 변환 제한 시간 |
| `MAX_PARALLEL` | 2 | 동시에 변환할 파일 수 |
| `CORS_ORIGINS` | `*` | 다른 도메인에서 API를 부를 때 허용할 주소 |

PC용 변환기를 인터넷에 공개하면 누구나 변환 요청을 보낼 수 있어요. 공개할 때는 인증이나 요청 제한을 걸어 주세요.

### 앱 직접 빌드

Android Studio에서 `android/` 폴더를 열거나, Gradle 8.10 이상으로:

```bash
cd android
gradle assembleDebug
```

rhwp 엔진 파일은 빌드할 때 자동으로 내려받아요.

## 라이선스

**GPL-3.0** — PC용 변환기가 쓰는 [H2Orestart](https://github.com/ebandal/H2Orestart)가 GPL-3.0-or-later 이기 때문이에요.

## 감사

- [rhwp](https://github.com/edwardkim/rhwp) — Rust + WebAssembly HWP/HWPX 렌더러 (MIT)
- [H2Orestart](https://github.com/ebandal/H2Orestart) — LibreOffice용 HWP/HWPX 가져오기 필터
- [LibreOffice](https://www.libreoffice.org/)
