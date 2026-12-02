"""PC용 변환기: 한글·워드·PPT·엑셀 → PDF (글자 검색이 되는 PDF), 한글 → 워드.

LibreOffice(headless) + H2Orestart 확장으로 변환한다.
본 제품은 한글과컴퓨터의 한/글 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다.

보안 기본값 (내 PC 에서만 쓰는 도구라는 전제):
- 다른 웹사이트가 이 서버를 부르지 못하게: CORS 끔(기본), 변환 요청에 전용 헤더 필요, Host 헤더 확인
- 문서 속 매크로 실행·외부 링크 불러오기·링크 갱신을 막은 LibreOffice 설정으로 변환
- 변환마다 새 임시 폴더·새 LibreOffice 프로필, 끝나면 삭제. 시간 초과 시 프로세스 묶음째 종료
"""

from __future__ import annotations

import asyncio
import logging
import os
import re
import shutil
import signal
import tempfile
import uuid
from pathlib import Path
from urllib.parse import quote

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.background import BackgroundTask
from starlette.middleware.trustedhost import TrustedHostMiddleware

log = logging.getLogger("doc-converter-kr")

ALLOWED_EXT = {".hwp", ".hwpx", ".doc", ".docx", ".ppt", ".pptx", ".xls", ".xlsx", ".odt", ".odp", ".ods", ".rtf"}
MAX_BYTES = int(os.getenv("MAX_UPLOAD_MB", "50")) * 1024 * 1024
TIMEOUT_SEC = int(os.getenv("CONVERT_TIMEOUT_SEC", "120"))
MAX_PARALLEL = int(os.getenv("MAX_PARALLEL", "2"))
SOFFICE = os.getenv("SOFFICE_BIN", "soffice")
# 이 이름으로 들어온 요청만 받는다 (DNS 리바인딩 방지). 다른 PC 에서 쓰려면 그 주소를 추가.
ALLOWED_HOSTS = [h.strip() for h in os.getenv("ALLOWED_HOSTS", "localhost,127.0.0.1,[::1]").split(",") if h.strip()]
# 다른 웹사이트에서 API 를 부르게 하려면 그 주소를 적는다. 기본은 아무도 허용하지 않음.
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()]
# 변환 요청에 꼭 있어야 하는 헤더. 브라우저는 다른 사이트가 이 헤더를 붙여 보내는 것을 막는다(CORS 사전 요청).
REQUIRED_HEADER = "x-doc-converter"

app = FastAPI(title="doc-converter-kr", docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=ALLOWED_HOSTS)
if CORS_ORIGINS:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=CORS_ORIGINS,
        allow_methods=["GET", "POST"],
        allow_headers=[REQUIRED_HEADER],
    )

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Content-Security-Policy": (
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
        "connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    ),
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
}


@app.middleware("http")
async def security(request: Request, call_next):
    # 업로드가 너무 크면 본문을 받기 전에 거절
    if request.url.path == "/api/convert":
        try:
            length = int(request.headers.get("content-length", "0"))
        except ValueError:
            length = 0
        if length > MAX_BYTES + 1024 * 1024:
            return JSONResponse({"detail": f"파일이 너무 커요. 최대 {MAX_BYTES // 1024 // 1024}MB까지 가능해요."}, 413)
    response = await call_next(request)
    for k, v in SECURITY_HEADERS.items():
        response.headers.setdefault(k, v)
    return response


_slots = asyncio.Semaphore(MAX_PARALLEL)


def safe_stem(filename: str) -> str:
    """경로 조각과 위험한 문자를 제거한 파일 이름(확장자 제외)."""
    stem = Path(filename).stem
    stem = re.sub(r"[\\/:*?\"<>|\x00-\x1f\x7f]", "_", stem).strip(" .")
    return stem[:150] or "document"


OUTPUTS = {
    "pdf": ("pdf", "application/pdf"),
    "docx": ("docx:MS Word 2007 XML", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
}

# 변환에 쓰는 LibreOffice 사용자 설정: 믿을 수 없는 문서를 안전하게 열기 위한 값
HARDENED_PROFILE = """<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="DisableMacrosExecution" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="BlockUntrustedRefererLinks" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Office.Writer/Content/Update"><prop oor:name="Link" oor:op="fuse"><value>2</value></prop></item>
<item oor:path="/org.openoffice.Office.Calc/Content/Update"><prop oor:name="Link" oor:op="fuse"><value>2</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Misc"><prop oor:name="UseLocking" oor:op="fuse"><value>false</value></prop></item>
</oor:items>
"""


async def convert_file(src: Path, outdir: Path, fmt: str = "pdf") -> Path:
    """LibreOffice 로 src 를 fmt(pdf/docx) 로 변환하고 결과 경로를 돌려준다.

    요청마다 별도의 LibreOffice 사용자 프로필을 써서 동시 변환이 서로 막히지 않게 한다.
    """
    profile = outdir / "lo-profile"
    (profile / "user").mkdir(parents=True, exist_ok=True)
    (profile / "user" / "registrymodifications.xcu").write_text(HARDENED_PROFILE, encoding="utf-8")
    cmd = [
        SOFFICE,
        f"-env:UserInstallation={profile.as_uri()}",
        "--headless",
        "--norestore",
        "--nolockcheck",
        "--nodefault",
        "--convert-to",
        OUTPUTS[fmt][0],
        "--outdir",
        str(outdir),
        str(src),
    ]
    proc = await asyncio.create_subprocess_exec(
        *cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
        start_new_session=True,   # 시간 초과 때 자식 프로세스(soffice.bin)까지 한꺼번에 끝내기 위해
        env={**os.environ, "HOME": str(outdir)},
    )
    try:
        _, err = await asyncio.wait_for(proc.communicate(), timeout=TIMEOUT_SEC)
    except asyncio.TimeoutError:
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        await proc.wait()
        raise HTTPException(504, "변환 시간이 너무 오래 걸려 중단했어요.")

    result = outdir / (src.stem + "." + fmt)
    if proc.returncode != 0 or not result.exists() or result.stat().st_size == 0:
        # 자세한 내용은 서버 기록에만 남긴다
        log.warning("conversion failed (rc=%s): %s", proc.returncode, err.decode(errors="ignore").strip()[-500:])
        raise HTTPException(422, "변환에 실패했어요. 파일이 손상됐거나 암호가 걸렸거나 지원하지 않는 형식일 수 있어요.")
    return result


@app.get("/api/health")
async def health() -> dict:
    return {"ok": True, "soffice": shutil.which(SOFFICE) is not None}


@app.post("/api/convert")
async def convert(request: Request, file: UploadFile = File(...), to: str = Form("pdf")) -> Response:
    """파일 변환. to=pdf(기본) 또는 to=docx(워드). 'X-Doc-Converter: 1' 헤더가 필요하다."""
    if request.headers.get(REQUIRED_HEADER) != "1":
        raise HTTPException(403, "이 변환기 화면이나 X-Doc-Converter: 1 헤더를 붙인 요청만 받아요.")
    name = file.filename or "document.hwp"
    if to not in OUTPUTS:
        raise HTTPException(400, "to 는 pdf 또는 docx 만 가능해요.")
    ext = Path(name).suffix.lower()
    if ext not in ALLOWED_EXT:
        raise HTTPException(415, "한글·워드·PPT·엑셀 파일만 변환할 수 있어요.")

    workdir = Path(tempfile.mkdtemp(prefix="docconv-"))
    cleanup = BackgroundTask(shutil.rmtree, workdir, ignore_errors=True)
    try:
        # 업로드 파일은 임의 이름으로 저장 (사용자 파일명은 다운로드 이름에만 사용)
        src = workdir / f"{uuid.uuid4().hex}{ext}"
        size = 0
        with src.open("wb") as out:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_BYTES:
                    raise HTTPException(413, f"파일이 너무 커요. 최대 {MAX_BYTES // 1024 // 1024}MB까지 가능해요.")
                out.write(chunk)
        if size == 0:
            raise HTTPException(400, "빈 파일이에요.")

        async with _slots:
            result = await convert_file(src, workdir, to)

        download = safe_stem(name) + "." + to
        return FileResponse(
            result,
            media_type=OUTPUTS[to][1],
            headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(download)}", "Cache-Control": "no-store"},
            background=cleanup,
        )
    except BaseException:
        shutil.rmtree(workdir, ignore_errors=True)
        raise


# 웹 화면 (API 라우트보다 뒤에 마운트)
app.mount("/", StaticFiles(directory=Path(__file__).parent / "static", html=True), name="static")
