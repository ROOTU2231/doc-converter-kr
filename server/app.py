"""PC용 변환기: 한글·워드·PPT·엑셀 → PDF (글자 검색이 되는 PDF).

LibreOffice(headless) + H2Orestart 확장으로 변환한다.
웹 화면(static/)과 안드로이드 앱이 모두 POST /api/convert 를 사용한다.
"""

from __future__ import annotations

import asyncio
import os
import re
import shutil
import tempfile
import uuid
from pathlib import Path
from urllib.parse import quote

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.background import BackgroundTask

ALLOWED_EXT = {".hwp", ".hwpx", ".doc", ".docx", ".ppt", ".pptx", ".xls", ".xlsx", ".odt", ".odp", ".ods", ".rtf"}
MAX_BYTES = int(os.getenv("MAX_UPLOAD_MB", "50")) * 1024 * 1024
TIMEOUT_SEC = int(os.getenv("CONVERT_TIMEOUT_SEC", "120"))
MAX_PARALLEL = int(os.getenv("MAX_PARALLEL", "2"))
SOFFICE = os.getenv("SOFFICE_BIN", "soffice")

app = FastAPI(title="doc-converter-kr")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "*").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

_slots = asyncio.Semaphore(MAX_PARALLEL)


def safe_stem(filename: str) -> str:
    """경로 조각과 위험한 문자를 제거한 파일 이름(확장자 제외)."""
    stem = Path(filename).stem
    stem = re.sub(r"[\\/:*?\"<>|\x00-\x1f]", "_", stem).strip(" .")
    return stem[:150] or "document"


OUTPUTS = {
    "pdf": ("pdf", "application/pdf"),
    "docx": ("docx:MS Word 2007 XML", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
}


async def convert_file(src: Path, outdir: Path, fmt: str = "pdf") -> Path:
    """LibreOffice 로 src 를 fmt(pdf/docx) 로 변환하고 결과 경로를 돌려준다.

    요청마다 별도의 LibreOffice 사용자 프로필을 써서 동시 변환이 서로 막히지 않게 한다.
    """
    profile = outdir / "lo-profile"
    cmd = [
        SOFFICE,
        f"-env:UserInstallation={profile.as_uri()}",
        "--headless",
        "--norestore",
        "--nolockcheck",
        "--convert-to",
        OUTPUTS[fmt][0],
        "--outdir",
        str(outdir),
        str(src),
    ]
    proc = await asyncio.create_subprocess_exec(
        *cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE
    )
    try:
        _, err = await asyncio.wait_for(proc.communicate(), timeout=TIMEOUT_SEC)
    except asyncio.TimeoutError:
        proc.kill()
        await proc.wait()
        raise HTTPException(504, "변환 시간이 너무 오래 걸려 중단했어요.")

    pdf = outdir / (src.stem + "." + fmt)
    if proc.returncode != 0 or not pdf.exists() or pdf.stat().st_size == 0:
        detail = err.decode(errors="ignore").strip()[-500:]
        raise HTTPException(422, f"변환에 실패했어요. 파일이 손상됐거나 지원하지 않는 형식일 수 있어요. {detail}")
    return pdf


@app.get("/api/health")
async def health() -> dict:
    return {"ok": True, "soffice": shutil.which(SOFFICE) is not None}


@app.post("/api/convert")
async def convert(file: UploadFile = File(...), to: str = Form("pdf")) -> Response:
    """파일 변환. to=pdf(기본) 또는 to=docx(워드)"""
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
            pdf = await convert_file(src, workdir, to)

        download = safe_stem(name) + "." + to
        return FileResponse(
            pdf,
            media_type=OUTPUTS[to][1],
            headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(download)}"},
            background=cleanup,
        )
    except BaseException:
        shutil.rmtree(workdir, ignore_errors=True)
        raise


# 웹 화면 (API 라우트보다 뒤에 마운트)
app.mount("/", StaticFiles(directory=Path(__file__).parent / "static", html=True), name="static")
