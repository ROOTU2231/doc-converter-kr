# hwp2pdf

한글(.hwp, .hwpx) 파일을 PDF로 바꿔 주는 무료 오픈소스 변환기입니다.
**웹 버전**과 **안드로이드 앱(APK)** 을 함께 제공합니다.

- 한컴오피스 없이 변환
- 여러 파일 한 번에 변환 (웹)
- 카카오톡·파일 관리자에서 "공유" 또는 "다른 앱으로 열기"로 바로 변환 (안드로이드)
- 직접 서버를 띄워 쓰므로 문서가 외부 서비스로 나가지 않음

## 구조

```
┌────────────┐      ┌──────────────┐
│  웹 브라우저  │──┐   │              │
└────────────┘  ├──▶│  변환 서버      │  LibreOffice + H2Orestart
┌────────────┐  │   │  (Docker)     │  POST /api/convert
│ 안드로이드 앱 │──┘   │              │
└────────────┘      └──────────────┘
```

| 폴더 | 내용 |
|---|---|
| `server/` | FastAPI 변환 서버와 웹 화면 (`static/index.html`) |
| `android/` | 안드로이드 앱 (Kotlin, 외부 라이브러리 없음) |
| `fonts/` | 추가로 설치할 글꼴 (선택) |
| `.github/workflows/` | APK 자동 빌드, Docker 이미지 자동 배포 |

## 1. 서버 + 웹 버전 실행

Docker가 있으면 한 줄이면 됩니다.

```bash
docker compose up -d --build
```

브라우저에서 `http://localhost:8000` 을 열면 웹 버전이 나옵니다.

GitHub에 올린 뒤에는 Actions가 만든 이미지를 바로 쓸 수도 있어요.

```bash
docker run -d -p 8000:8000 ghcr.io/<내-아이디>/hwp2pdf:latest
```

### 설정 (환경 변수)

| 이름 | 기본값 | 설명 |
|---|---|---|
| `MAX_UPLOAD_MB` | 50 | 파일당 최대 크기 |
| `CONVERT_TIMEOUT_SEC` | 120 | 변환 제한 시간 |
| `MAX_PARALLEL` | 2 | 동시에 변환할 파일 수 |
| `CORS_ORIGINS` | `*` | 다른 도메인에서 API를 부를 때 허용할 주소 |

### API

```bash
curl -F "file=@문서.hwp" http://localhost:8000/api/convert -o 문서.pdf
```

## 2. 안드로이드 앱

### APK 받기
- **Releases** 페이지에서 최신 APK를 받을 수 있어요.
- 새 버전을 낼 때: Actions 탭 → **Android APK** → **Run workflow** 에 버전(예: `v0.2.0`)을 넣으면 APK를 빌드해 Release까지 만들어 줍니다. GitHub에서 Release를 직접 만들어도 APK가 자동으로 붙어요.
- main 브랜치에 푸시할 때마다 Actions 탭의 **Artifacts** 에서도 받을 수 있어요.

### 사용법
1. 앱을 처음 열고 **변환 서버 주소**를 입력합니다. (예: 같은 와이파이의 PC라면 `http://192.168.0.10:8000`)
2. **한글 파일 선택**을 누르거나, 다른 앱에서 hwp 파일을 이 앱으로 공유합니다.
3. 변환된 PDF는 `다운로드/HWP2PDF` 폴더에 저장되고 바로 열립니다.

### 직접 빌드
Android Studio에서 `android/` 폴더를 열거나, Gradle 8.10 이상이 설치되어 있다면:

```bash
cd android
gradle assembleDebug
```

## 알려진 한계

- **HWP 5.0(한글 2002 이후)과 HWPX만 지원**합니다. 아주 오래된 HWP 3.0 문서는 결과가 좋지 않을 수 있어요.
- 한컴오피스에서 직접 PDF로 저장한 것과 100% 같지는 않습니다. 특히 복잡한 표, 글상자, 수식, 한컴 전용 글꼴이 있는 문서는 레이아웃이 달라질 수 있어요.
  → 함초롬 등 글꼴을 `fonts/` 폴더에 넣고 다시 빌드하면 많이 좋아집니다.
- 안드로이드 앱은 변환 서버가 있어야 동작합니다. (휴대폰 안에서 LibreOffice를 돌리기는 어려워서 서버 방식을 택했어요.)
- 공개 인터넷에 서버를 열 경우 누구나 변환 요청을 보낼 수 있습니다. 필요하면 리버스 프록시에서 인증이나 요청 제한을 걸어 주세요.

## 라이선스

이 프로젝트는 **GPL-3.0** 으로 배포합니다. 변환 엔진인 [H2Orestart](https://github.com/ebandal/H2Orestart)가 GPL-3.0-or-later 이기 때문입니다.

## 감사

- [H2Orestart](https://github.com/ebandal/H2Orestart) — LibreOffice용 HWP/HWPX 가져오기 필터
- [LibreOffice](https://www.libreoffice.org/)
