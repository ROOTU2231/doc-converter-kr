# PC용 변환기: 한글·워드·PPT·엑셀 → 글자 검색이 되는 PDF (웹 화면 포함)
# Debian trixie 에는 H2Orestart 가 libreoffice-h2orestart 패키지로 들어 있다.
FROM debian:trixie-slim

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1 \
    LANG=C.UTF-8

RUN apt-get update && apt-get install -y --no-install-recommends \
        libreoffice-writer-nogui libreoffice-impress-nogui libreoffice-calc-nogui \
        libreoffice-h2orestart \
        default-jre-headless \
        fonts-nanum fonts-nanum-extra fonts-noto-cjk \
        python3 python3-venv \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY server/requirements.txt .
RUN python3 -m venv /venv && /venv/bin/pip install --no-cache-dir -r requirements.txt

# 한컴 글꼴(함초롬 등)을 쓰려면 fonts/ 폴더에 넣어 두면 함께 설치된다.
COPY fonts/ /usr/share/fonts/truetype/extra/
RUN fc-cache -f

COPY server/ .

RUN useradd --create-home --uid 1000 app
USER app
ENV HOME=/tmp

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD ["/venv/bin/python", "-c", "import urllib.request; urllib.request.urlopen('http://localhost:8000/api/health', timeout=4)"]
# 컨테이너 안에서는 모든 주소에서 받되, 바깥으로는 docker-compose.yml 이 127.0.0.1 에만 연다
CMD ["/venv/bin/uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
