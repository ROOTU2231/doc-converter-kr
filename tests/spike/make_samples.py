"""스파이크용 한국어 샘플 문서 만들기 (docx, pptx). doc/ppt 는 워크플로에서 LibreOffice 로 변환."""

import sys
from pathlib import Path

from docx import Document
from docx.shared import Pt
from pptx import Presentation
from pptx.util import Inches, Pt as PPt

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)

# ---- Word
d = Document()
d.add_heading("2026년 업무 계획 (샘플)", level=1)
d.add_paragraph("이 문서는 변환 테스트를 위한 한국어 샘플입니다. 표와 글 사이 간격, 굵은 글씨, 목록이 잘 나오는지 확인합니다.")
p = d.add_paragraph()
p.add_run("굵은 글씨").bold = True
p.add_run(" 와 ")
p.add_run("기울임 글씨").italic = True
p.add_run(" 를 섞은 문단입니다.")
for item in ["첫째, 교육 대상 발굴", "둘째, 콘텐츠 개발", "셋째, 협력 체계 마련"]:
    d.add_paragraph(item, style="List Bullet")
t = d.add_table(rows=4, cols=3)
t.style = "Table Grid"
rows = [("구분", "내용", "일정"), ("교육", "공공언어 교육 7회", "3월~11월"), ("개발", "온라인 콘텐츠 2종", "6월"), ("협력", "정책 포럼 4회", "분기별")]
for r, row in enumerate(rows):
    for c, text in enumerate(row):
        t.cell(r, c).text = text
d.add_paragraph("표 다음에 오는 문단입니다. 이 문단과 표 사이 간격이 원본과 같아야 합니다.")
run = d.add_paragraph().add_run("글자 크기 16pt 문단")
run.font.size = Pt(16)
d.save(out / "한글샘플.docx")

# ---- PowerPoint
prs = Presentation()
s = prs.slides.add_slide(prs.slide_layouts[0])
s.shapes.title.text = "발표 자료 샘플"
s.placeholders[1].text = "변환 테스트 · 2026년 12월"
s = prs.slides.add_slide(prs.slide_layouts[1])
s.shapes.title.text = "주요 내용"
body = s.placeholders[1].text_frame
body.text = "한글 파일 PDF 변환"
for line in ["워드·파워포인트 변환", "PDF에서 다시 편집 문서로", "브라우저 안에서 무료로"]:
    body.add_paragraph().text = line
s = prs.slides.add_slide(prs.slide_layouts[5])
s.shapes.title.text = "일정표"
tbl = s.shapes.add_table(3, 3, Inches(1), Inches(2), Inches(8), Inches(1.5)).table
for r, row in enumerate([("단계", "내용", "기간"), ("1단계", "조사", "1주"), ("2단계", "개발", "3주")]):
    for c, text in enumerate(row):
        tbl.cell(r, c).text = text
        tbl.cell(r, c).text_frame.paragraphs[0].runs[0].font.size = PPt(18)
prs.save(out / "발표샘플.pptx")
print("samples written to", out)
