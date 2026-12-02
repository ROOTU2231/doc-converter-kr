# 제3자 구성 요소 고지 (Third-party notices)

doc-converter-kr 은 **GPL-3.0** ([LICENSE](LICENSE)) 으로 배포되며, 아래 구성 요소를 함께 사용합니다.
웹 버전에는 각 라이선스 전문이 [`/licenses/`](https://rootu2231.github.io/doc-converter-kr/licenses.html) 에, 안드로이드 앱에는 **이용 안내 · 개인정보 · 오픈소스 라이선스** 화면에 들어 있습니다.

## 한글 문서 형식

- 본 제품은 한글과컴퓨터의 한/글 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다.
- HWPX 처리는 개방형 워드프로세서 마크업 언어(OWPML) 문서 구조 KS X 6101 을 참고하였습니다.

## 상표

한글, 한컴오피스는 (주)한글과컴퓨터의 상표입니다. Microsoft Word, PowerPoint, Excel 은 Microsoft Corporation 의 상표입니다.
이 프로젝트는 두 회사와 관계없는 비공식 오픈소스이며, 파일 형식을 설명하기 위해서만 이 이름들을 씁니다.

## 구성 요소

| 구성 요소 | 버전 | 사용처 | 라이선스 | 출처 |
|---|---|---|---|---|
| rhwp (`@rhwp/core`) | 0.9.1 | 웹, 앱 | MIT | https://github.com/edwardkim/rhwp |
| LibreOffice (WebAssembly 빌드, `@matbee/libreoffice-converter`) | 2.7.2 | 웹 (워드·PPT·엑셀 → PDF) | MPL-2.0 ([전문](licenses/MPL-2.0.txt)) | https://github.com/matbeedotcom/libreoffice-document-converter |
| PptxGenJS | 4.0.1 | 웹 (PDF → PPTX) | MIT | https://github.com/gitbrent/PptxGenJS |
| JSZip | 3.10.1 | 웹, 앱 | MIT 또는 GPLv3 (MIT 선택) | https://github.com/Stuk/jszip |
| coi-serviceworker | 0.1.7 | 웹 | MIT | https://github.com/gzuidhof/coi-serviceworker |
| 나눔고딕·나눔명조 | Debian `fonts-nanum` | 웹, PC용 변환기 | SIL OFL 1.1 | https://hangeul.naver.com/font |
| LibreOffice | Debian 패키지 | PC용 변환기 (Docker) | MPL-2.0 | https://www.libreoffice.org/download/source-code/ |
| H2Orestart | Debian 패키지 | PC용 변환기 (Docker) | GPL-3.0-or-later | https://github.com/ebandal/H2Orestart |
| FastAPI, Uvicorn, python-multipart | `server/requirements.txt` | PC용 변환기 | MIT / BSD-3-Clause / Apache-2.0 | PyPI |

### LibreOffice WebAssembly 소스 (MPL-2.0 3.2)

웹 버전의 `/lo/` 폴더에 있는 LibreOffice 실행 파일은 `@matbee/libreoffice-converter` 2.7.2 를 **수정 없이** 담은 것입니다
(전송 크기를 줄이려고 gzip 압축·분할만 했습니다). 소스는 다음에서 받을 수 있습니다.

- LibreOffice: https://www.libreoffice.org/download/source-code/ (git: https://git.libreoffice.org/core)
- WebAssembly 빌드와 변환기: https://github.com/matbeedotcom/libreoffice-document-converter

### 나눔글꼴 (SIL Open Font License 1.1)

웹 버전은 워드·PPT 변환에 나눔고딕·나눔명조를 수정 없이 함께 배포하며, 저작권 표시와 OFL 전문을 `fonts/LICENSE-Nanum.txt` 에 함께 담습니다.
글꼴 일부가 변환 결과 PDF 에 들어갈 수 있으며, OFL 에 따라 결과 문서에는 제한이 없습니다.

### PC용 변환기 Docker 이미지

`ghcr.io/rootu2231/doc-converter-kr` 이미지는 Debian 패키지(LibreOffice, H2Orestart, 글꼴 등)를 포함합니다.
각 패키지의 저작권·라이선스는 이미지 안 `/usr/share/doc/<패키지>/copyright` 에 있고, 소스는 https://sources.debian.org 에서 받을 수 있습니다.

## 테스트 자료

자동 테스트는 rhwp 저장소의 공개 샘플 문서를 시험할 때만 내려받으며, 이 저장소나 배포물에는 포함하지 않습니다.
