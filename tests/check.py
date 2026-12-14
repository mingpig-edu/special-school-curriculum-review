"""Run in a fresh Chromium profile. No account, API or Gemini request."""

import json
import os
import re
import tempfile
from pathlib import Path
from urllib.parse import urlsplit
from subprocess import run
from sys import executable

import pymupdf as fitz
from docx import Document
from playwright.sync_api import sync_playwright

loc = Path(os.getenv("SSCR_EXTENSION_DIR", "extension")).resolve()
local_url = os.getenv("SSCR_LOCAL_URL")
rootp = Path.cwd()
exe = os.getenv("BROWSER", "/usr/bin/chromium")
name = "edge" if "edge" in exe else "chrome"
dest = Path(os.getenv("SSCR_EVIDENCE_DEST", "/tmp/qa-" + name))
dest.mkdir(parents=True, exist_ok=True)
with (
    sync_playwright() as pw,
    tempfile.TemporaryDirectory() as profile,
    tempfile.TemporaryDirectory() as fixtures,
):
    # Regenerate only the local test fixtures from the public demo generator.
    run(
        [executable, "tests/samples.py", "--fixtures", fixtures, "--fixtures-only"],
        check=True,
    )
    table_docx = Path(fixtures) / "table.docx"
    scan_pdf = Path(fixtures) / "scan.pdf"
    flags = (
        ["--disable-extensions", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"]
        if local_url
        else [f"--disable-extensions-except={loc}", f"--load-extension={loc}"]
    )
    ctx = pw.chromium.launch_persistent_context(
        profile,
        executable_path=exe,
        headless=True,
        viewport={"width": 1380, "height": 960},
        args=[
            *flags,
            "--no-sandbox",
            "--no-first-run",
            "--disable-background-networking",
            "--no-default-browser-check",
            "--disable-sync",
        ],
        accept_downloads=True,
    )
    ctx.set_default_timeout(6000)
    try:
        if local_url:
            root = local_url
            outbound = []
            local_paths = set()

            def local_requests(route):
                resource = urlsplit(route.request.url)
                if resource.netloc == urlsplit(root).netloc:
                    local_paths.add(resource.path)
                    route.continue_()
                else:
                    outbound.append(route.request.url)
                    route.abort()

            ctx.route(re.compile(r"^https?://"), local_requests)
            ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=root)
        else:
            sw = (
                ctx.service_workers[0]
                if ctx.service_workers
                else ctx.wait_for_event("serviceworker", timeout=9000)
            )
            root = sw.url.rsplit("/", 1)[0] + "/index.html"
        print(root, ctx.browser.version, flush=True)
        page = ctx.new_page()
        page.on(
            "dialog",
            lambda d: (
                print("dialog", d.message),
                d.accept("清除" if d.type == "prompt" else ""),
            ),
        )
        page.on(
            "console",
            lambda m: (
                print("browser", m.type, m.text[:240])
                if m.type in ["error", "warning"]
                else None
            ),
        )
        page.on("pageerror", lambda e: print("JS ERROR", e))
        page.on("requestfailed", lambda r: print("fail", r.url[:99]))

        def pic(n):
            page.screenshot(path=dest / (n + ".png"))

        def btn(t):
            return page.get_by_role("button", name=t, exact=True).first

        def click(t):
            btn(t).click()

        def wait(t):
            page.get_by_text(t, exact=True).first.wait_for()

        def download(locator, filename):
            with page.expect_download() as d:
                locator.click()
            path = dest / filename
            d.value.save_as(path)
            return path

        page.goto(root)
        page.wait_for_selector(".hero")
        author = "示範審閱者 & Reviewer"
        original_inputs = {
            p: p.read_bytes()
            for p in (table_docx, scan_pdf, *Path("public/demo").glob("*"))
            if p.is_file()
        }
        click("系統設定")
        license_panel = page.locator(".licenseNotice")
        label = license_panel.locator("summary")
        assert label.inner_text() == "© 2026 MingPig · MIT 授權（查看全文）"
        terms = license_panel.locator("pre")
        assert not terms.is_visible()
        label.click()
        assert terms.is_visible()
        assert terms.text_content() == (rootp / "LICENSE").read_text(encoding="utf-8")
        label.click()
        assert not terms.is_visible()
        print("ATTRIBUTION AND BUNDLED MIT LICENSE PASS", flush=True)
        namefield = page.get_by_label("附註者名稱")
        assert namefield.input_value() == "教師自檢"
        fields = page.locator(".subjectInputs input")
        assert fields.count() == 12
        pic("settings")
        namefield.fill("   ")
        click("儲存設定")
        wait("請填寫附註者名稱。")
        namefield.fill(" " + author + " ")
        fields.first.fill("中文科")
        click("移除科目 常識科")
        click("新增科目")
        fields.last.fill("中文科")
        click("儲存設定")
        page.get_by_text("科目重複", exact=False).first.wait_for()
        fields.last.fill(" 適應生活技能 ")
        click("儲存設定")
        wait("設定已儲存。")
        page.reload()
        click("系統設定")
        assert namefield.input_value() == author
        edited = fields.evaluate_all("(els)=>els.map(el=>el.value)")
        assert (
            len(edited) == 12
            and edited[0] == "中文科"
            and edited[-1] == "適應生活技能"
            and "常識科" not in edited
        )
        click("科組資料庫")
        click("新增參考文件")

        def subjects():
            return page.locator("datalist[id=科目] option").evaluate_all(
                "(els)=>els.map(el=>el.value)"
            )

        assert subjects() == ["全校", *edited]
        click("取消")
        click("工作總覽")
        click("新增審核")
        assert subjects() == edited
        page.locator(".modal input[type=file]").set_input_files(
            {
                "name": "適應生活技能_習作A.pdf",
                "mimeType": "application/pdf",
                "buffer": Path("public/demo/B.pdf").read_bytes(),
            }
        )
        page.locator(".fileline").first.wait_for()
        assert page.locator("input[list=科目]").input_value() == "適應生活技能"
        click("取消")
        print("SETTINGS AND SUBJECT PASS", flush=True)
        pic("start")
        click("體驗示範教材")
        page.wait_for_selector(".pageimg", timeout=15000)
        page.wait_for_timeout(300)
        pic("preview")
        print(page.locator(".pagearea").inner_text()[:300], flush=True)
        click("Gemini 自檢")
        click("建立 1 批並預覽")
        if local_url:
            assert page.get_by_text("瀏覽器工具列", exact=False).count() == 0
            payload = page.locator(".payload pre").text_content()
            click("複製整批指令")
            assert payload == page.evaluate("navigator.clipboard.readText()")
            assert "光" in payload and "A-P01" in payload and "B-P01" in payload
            print("COMPLETE PROMPT CLIPBOARD PASS", flush=True)
        click("載入示範回覆")
        click("核對並預覽")
        page.wait_for_selector(".previews")
        print(page.locator(".previews").inner_text())
        pic("pre")
        assert page.locator(".previewnote").count() == 3
        click("確認合併本批結果")
        wait("待覆核 3")
        pic("merged")
        assert btn("確認定稿").is_disabled()
        for n in (2, 1, 0):
            click("保留")
            wait("待覆核 " + str(n))
        click("確認定稿")
        click("確認並產生正式文件")
        wait("正式版本下載")
        w = download(btn("下載"), "A.docx")
        b = download(
            page.get_by_role("button", name="下載", exact=True).nth(1), "B.pdf"
        )
        doc = Document(w)
        print([x.text for x in doc.comments])
        assert len(doc.comments) == 2
        assert all(c.author == author for c in doc.comments)
        with fitz.open(b) as pdf:
            p = pdf[0]
            items = list(p.annots())
            print([(x.type, x.rect, x.info["content"]) for x in items])
            assert len(items) == 1 and "日晷" in items[0].info["content"]
            assert items[0].info["title"] == author, items[0].info
            print("DOCX AND PDF AUTHOR PASS", flush=True)
            p.get_pixmap().save(dest / "annotated.png")
        click("關閉")
        click("返回")
        page.wait_for_selector("tbody tr")
        pic("home")
        click("系統設定")
        namefield.fill("第二次署名")
        click("儲存設定")
        wait("設定已儲存。")
        fzip = download(btn("下載完整備份"), "data.zip")
        click("清除工作區")
        page.wait_for_timeout(500)
        assert namefield.input_value() == "教師自檢"
        page.locator("#restore").set_input_files(fzip)
        wait("操作完成。")
        page.wait_for_function(
            """()=>document.querySelector('#authorName').value==='第二次署名'"""
        )
        assert fields.last.input_value() == "適應生活技能"
        click("工作總覽")
        page.locator("tbody tr").first.click()
        click("正式版本 (1)")
        backed = download(btn("下載"), "restored.docx")
        assert backed.read_bytes() == w.read_bytes()
        print("BACKUP AND HISTORY PASS", flush=True)
        click("關閉")
        click("重新編輯")
        click("Gemini 自檢")
        click("載入示範回覆")
        valid = json.loads(page.locator(".reply").input_value())

        def testbad(obj, contains):
            page.locator(".reply").fill(json.dumps(obj, ensure_ascii=False))
            click("核對並預覽")
            page.get_by_text(contains, exact=False).first.wait_for()

        testbad({**valid, "job": "bogus"}, "工作代號或批次不符")
        testbad({**valid, "batch": "99"}, "工作代號或批次不符")
        testbad({**valid, "checked": ["A-P99"]}, "回覆含本批以外的頁面")
        testbad(
            {**valid, "notes": [dict(valid["notes"][0], target="A-P99-L01")]},
            "回覆目標不屬本批受審文件",
        )
        testbad({**valid, "checked": []}, "尚欠")
        testbad(
            {
                **valid,
                "notes": [
                    dict(valid["notes"][0], evidence="虛構錯誤引文", text="測試引文")
                ],
            },
            "引文未通過核對",
        )
        testbad(
            {**valid, "notes": [dict(valid["notes"][0], quote="不相符的原句")]},
            "需人手定位",
        )
        testbad(valid, "已略過 3 則重複項")
        click("返回工作台")
        click("修改")
        page.locator(".modal textarea").fill("人手修訂")
        click("儲存並保留")
        wait("人手修訂")
        click("刪除")
        click("已刪除 1")
        click("還原")
        click("待覆核 1")
        click("保留")
        wait("待覆核 0")
        click("返回")
        click("科組資料庫")
        click("新增參考文件")
        page.locator("input[type=file]").set_input_files(rootp / "public/demo/R.pdf")
        page.locator(".modal .doc").wait_for()
        click("儲存準則")
        page.locator(".librow").wait_for()
        click("工作總覽")
        click("新增審核")
        page.locator("input[type=file]").set_input_files(
            [
                {
                    "name": "科學科_高小_輕度_單元一_習作A.docx",
                    "buffer": table_docx.read_bytes(),
                    "mimeType": "application/octet-stream",
                },
                {
                    "name": "掃描練習.pdf",
                    "buffer": scan_pdf.read_bytes(),
                    "mimeType": "application/pdf",
                },
            ]
        )
        page.locator(".fileline").last.wait_for(timeout=30000)
        page.locator(".check input").first.check()
        pic("files")
        click("建立並預覽")
        page.wait_for_selector(".pageimg")
        click("Gemini 自檢")
        page.locator(".choices button").nth(1).click()
        page.locator(".batchline select").select_option("2")
        page.locator(".modal .choosePages").last.locator("input").first.check()
        page.locator(".modal footer .primary").click()
        page.locator(".payload").wait_for()
        if local_url:
            wait("圖片已備妥，未附加。請下載並在 Gemini 親手附加。")
            png = download(page.locator(".pics button").first, "review-page.png")
            assert png.read_bytes().startswith(b"\x89PNG\r\n\x1a\n")
            print("REVIEW PAGE PNG PASS", flush=True)
        pic("batch")
        page.locator(".human summary").click()
        page.locator(".human textarea").fill("完整人手覆核習作")
        click("確認人手覆核")
        wait("已核對 1 / 2 批")
        assert btn("確認定稿").is_disabled()
        click("新增附註")
        page.locator(".linebox").filter(has_text="顯示影子").click()
        page.locator(".modal textarea").fill("表格批註")
        click("儲存並保留")
        wait("已保留 1")
        page.locator(".filepicker select").select_option(index=1)
        page.wait_for_timeout(350)
        print("scan page 1", page.locator(".paper").inner_text()[:150])
        click("新增附註")
        click("框選範圍")
        r = page.locator(".paper").bounding_box()
        page.mouse.move(r["x"] + 80, r["y"] + 150)
        page.mouse.down()
        page.mouse.move(r["x"] + 300, r["y"] + 200)
        page.mouse.up()
        page.locator("textarea").fill("旋轉頁框選")
        click("儲存並保留")
        wait("已保留 2")
        page.locator(".pagefoot button").last.click()
        page.wait_for_timeout(400)
        pic("ocr")
        print("OCR page", page.locator(".paper").inner_text()[:220])
        assert "影子" in page.locator(".paper").inner_text().replace(" ", "")
        click("Gemini 自檢")
        page.locator(".human summary").click()
        page.locator(".human textarea").fill("核對其餘掃描頁")
        click("確認人手覆核")
        wait("已核對 2 / 2 批")
        click("確認定稿")
        click("確認並產生正式文件")
        wait("正式版本下載")
        table = Document(download(btn("下載"), "table.docx"))
        print([c.text for c in table.comments])
        assert len(table.comments) == 2
        assert (
            list(table.comments)[0].author
            == list(Document(table_docx).comments)[0].author
        )
        assert list(table.comments)[1].author == "第二次署名"
        print("EXISTING COMMENTS PRESERVED", flush=True)
        with fitz.open(
            download(
                page.get_by_role("button", name="下載", exact=True).nth(1), "rot.pdf"
            )
        ) as pdf:
            p = pdf[0]
            a = next(p.annots())
            print(a.info["content"], a.rect * p.rotation_matrix)
            assert "旋轉頁框選" in a.info["content"]
        print("ADVANCED PASS", flush=True)
        click("關閉")
        click("返回")
        click("系統設定")
        download(btn("下載完整備份"), "full-data.zip")
        assert all(p.read_bytes() == original for p, original in original_inputs.items())
        page.goto(root + "?panel=1")
        if local_url:
            page.wait_for_selector(".hero")
            assert not ctx.service_workers
            assert "/" in local_paths and any(p.startswith("/assets/") for p in local_paths)
            assert not outbound, outbound
            print(f"Network interception observed {len(local_paths)} distinct local paths and zero external HTTP URLs", flush=True)
            print("NORMAL BROWSER, OFFLINE, NO EXTENSION OR EXTERNAL REQUEST PASS", flush=True)
        else:
            page.set_viewport_size({"width": 375, "height": 750})
            wait("先選擇審核工作")
            pic("side")
        print("BASIC PASS", flush=True)
    except Exception as e:
        if "page" in globals():
            pic("failure")
            print(page.locator("body").inner_text()[-1100:])
        raise
    finally:
        ctx.close()
