"""Create original public examples and optional temporary test fixtures."""

import argparse
from pathlib import Path

import pymupdf as fitz
from docx import Document
from docx.oxml.ns import qn
from docx.shared import Pt, RGBColor


def word_sample(root, fixtures, fixtures_only):
    doc = Document()
    doc.core_properties.title = "光與影｜觀察記錄"
    doc.core_properties.author = "MingPig"
    style = doc.styles["Normal"]
    style.font.name = "Microsoft JhengHei"
    style._element.rPr.rFonts.set(qn("w:eastAsia"), "Microsoft JhengHei")
    style.font.size = Pt(14)

    def line(text, size=14, color="26364F", bold=False):
        paragraph = doc.add_paragraph()
        paragraph.paragraph_format.space_after = Pt(14)
        run = paragraph.add_run(text)
        run.font.size = Pt(size)
        run.font.color.rgb = RGBColor.from_string(color)
        run.bold = bold
        return paragraph

    line("科學科 ／ 高小 ／ 公開示範 ／ 習作 A", 11, "3266D4", True)
    line("光與影｜觀察記錄", 22, "1D3764", True)
    line("一、從生活辨認光源", 16, "2462BE", True)
    line("1. 請列出會發光的物件。")
    line("_________________________________________________")
    line("2. 我們因該怎樣用手電筒照出影子？")
    line("_________________________________________________")
    line("二、準備材料", 16, "2462BE", True)
    table = doc.add_table(rows=3, cols=2)
    table.style = "Table Grid"
    for row, values in zip(
        table.rows, [("物件", "用途"), ("手電筒", "提供光線"), ("白紙", "顯示影子")]
    ):
        for cell, value in zip(row.cells, values):
            cell.text = value
    if not fixtures_only:
        doc.save(root / "A.docx")

    if fixtures is not None:
        quote = line("移動手電筒，觀察影子的變化。")
        doc.add_comment(quote.runs, "原有批註", author="示範")
        doc.add_page_break()
        line("第二頁")
        line("記錄光源方向和影子位置。")
        doc.save(fixtures / "table.docx")


def make_pdf(title, subtitle, rows, diagram=False):
    doc = fitz.open()
    doc.set_metadata({"title": title, "author": "MingPig"})
    page = doc.new_page(width=595, height=842)
    page.draw_rect((46, 61, 550, 163), fill=(0.9, 0.94, 1), color=None)
    entries = [
        (65, 95, subtitle, 12, (0.16, 0.36, 0.75)),
        (65, 138, title, 22, (0.1, 0.2, 0.36)),
    ] + [
        (65, 215 + 37 * i, text, 15, (0.14, 0.22, 0.35)) for i, text in enumerate(rows)
    ]
    if diagram:
        page.draw_rect(
            (92, 444, 138, 470), color=(0.16, 0.36, 0.75), fill=(0.78, 0.88, 1)
        )
        page.draw_line((142, 450), (273, 432), color=(0.82, 0.54, 0.08), width=2)
        page.draw_line((142, 465), (273, 481), color=(0.82, 0.54, 0.08), width=2)
        page.draw_rect((273, 430, 304, 483), color=None, fill=(0.21, 0.34, 0.53))
        page.draw_rect(
            (454, 413, 481, 499), color=(0.21, 0.34, 0.53), fill=(0.93, 0.95, 0.98)
        )
        page.draw_rect((459, 438, 476, 474), color=None, fill=(0.28, 0.33, 0.41))
        entries += [
            (90, 535, "手電筒", 13, (0.14, 0.22, 0.35)),
            (263, 535, "紙板", 13, (0.14, 0.22, 0.35)),
            (445, 535, "白紙上的影子", 13, (0.14, 0.22, 0.35)),
        ]
    for x, y, text, size, color in entries:
        page.insert_text((x, y), text, fontname="china-t", fontsize=size, color=color)
    return doc


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--fixtures", type=Path, help="寫出旋轉 PDF 和含批註 DOCX 的測試用目錄"
    )
    parser.add_argument("--fixtures-only", action="store_true")
    args = parser.parse_args()
    if args.fixtures_only and args.fixtures is None:
        parser.error("--fixtures-only requires --fixtures")
    root = Path(__file__).resolve().parents[1] / "public" / "demo"
    root.mkdir(parents=True, exist_ok=True)
    if args.fixtures is not None:
        args.fixtures.mkdir(parents=True, exist_ok=True)
    word_sample(root, args.fixtures, args.fixtures_only)
    with make_pdf(
        "光與影｜影子推理",
        "科學科 ／ 高小 ／ 公開示範 ／ 習作 B",
        [
            "1. 用手電筒照向紙板時，影子會出現在哪裏？",
            "_________________________________________________",
            "2. 請解釋日晷怎樣利用影子表示時間。",
            "_________________________________________________",
        ],
    ) as doc:
        if not args.fixtures_only:
            doc.save(root / "B.pdf")
        if args.fixtures is not None:
            doc[0].set_rotation(90)
            rotated = doc[0].get_pixmap(matrix=fitz.Matrix(2, 2)).tobytes()
            page = doc.new_page()
            page.insert_image(page.rect, stream=rotated)
            page.set_rotation(270)
            doc.save(args.fixtures / "scan.pdf")
    if args.fixtures_only:
        return
    with make_pdf(
        "光與影｜影子是怎樣形成的？",
        "科學科 ／ 高小 ／ 公開示範 ／ 課文",
        [
            "太陽、亮着的燈泡和手電筒都會發光。",
            "用手電筒照向紙板。紙板擋住部分光線，",
            "白紙上照不到光的地方就會出現影子。",
            "移動手電筒，看看影子的位置有甚麼變化。",
        ],
        diagram=True,
    ) as doc:
        doc.save(root / "C.pdf")
    with make_pdf(
        "光與影｜習作審核指引",
        "公開示範 ／ 虛構科組教師手冊",
        [
            "列舉題須列明作答數量。",
            "習作如要求解釋課文以外的新概念，須附上例子或圖示。",
        ],
    ) as doc:
        doc.save(root / "R.pdf")


if __name__ == "__main__":
    main()
