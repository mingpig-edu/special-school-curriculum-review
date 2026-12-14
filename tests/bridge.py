"""Entirely offline DOM fixture. No Gemini login, requests or submissions.
The temporary build is granted access to the intercepted page to emulate a user toolbar click.
"""

import json
import os
import shutil
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

exe = os.environ["BROWSER"]
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    loc = Path(tmp) / "ext"
    shutil.copytree("extension", loc)
    for js in (loc / "assets").glob("index-*.js"):
        js.write_text(
            js.read_text().replace("gemini.google.com", "teacher-test.invalid")
        )
    man = loc / "manifest.json"
    manifest = json.loads(man.read_text())
    manifest["host_permissions"] = ["https://teacher-test.invalid/*"]
    man.write_text(json.dumps(manifest))
    ctx = pw.chromium.launch_persistent_context(
        tmp + "/profile",
        executable_path=exe,
        headless=True,
        args=[
            f"--disable-extensions-except={loc}",
            f"--load-extension={loc}",
            "--no-sandbox",
            "--disable-background-networking",
            "--no-first-run",
        ],
    )
    ctx.set_default_timeout(7500)

    def fixture(route):
        print("fixture", route.request.url[:120])
        if route.request.url == "https://teacher-test.invalid/app":
            route.fulfill(
                content_type="text/html",
                body='<html><body><rich-textarea><div class="ql-editor" role="textbox" contenteditable="true" style="width:550px;min-height:60px"></div></rich-textarea></body></html>',
            )
        else:
            route.abort()

    ctx.route("https://**/*", fixture)
    ctx.route("http://**/*", lambda route: route.abort())
    worker = (
        ctx.service_workers[0]
        if ctx.service_workers
        else ctx.wait_for_event("serviceworker")
    )
    root = worker.url.rsplit("/", 1)[0] + "/index.html"
    page = ctx.new_page()
    page.goto(root)

    def click(t):
        page.get_by_role("button", name=t, exact=True).first.click()

    click("體驗示範教材")
    click("Gemini 自檢")
    click("建立 1 批並預覽")
    click("載入示範回覆")
    reply = page.locator("textarea.reply").input_value()
    page.locator("textarea.reply").fill("")
    with ctx.expect_page() as tab:
        click("開啟 Gemini 新分頁")
    target = tab.value
    target.goto("https://teacher-test.invalid/app", wait_until="domcontentloaded")
    print("target", target.url, target.locator("body").inner_text()[:90])
    target.wait_for_selector(".ql-editor")
    panel = ctx.new_page()
    panel.set_viewport_size({"width": 387, "height": 935})
    panel.on("pageerror", lambda e: print(e))
    panel.goto(root + "?panel=1")
    target.bring_to_front()
    worker.evaluate(
        """async()=>{const {link}=await chrome.storage.session.get('link'); await chrome.storage.session.set({bound:{tab:link.tab,url:'https://teacher-test.invalid/app',until:Date.now()+120000}})}"""
    )
    panel.get_by_text("確認並填入 Gemini", exact=True).wait_for()
    panel.screenshot(path="/tmp/gemini-side.png", full_page=True)
    assert not target.locator(".ql-editor").inner_text().strip()
    panel.get_by_text("確認並填入 Gemini", exact=True).click()
    panel.wait_for_timeout(500)
    print("panel result", panel.locator("body").inner_text()[-160:])
    txt = target.locator(".ql-editor").inner_text()
    assert "受審頁" in txt
    panel.get_by_text("確認並填入 Gemini", exact=True).click()
    panel.wait_for_timeout(400)
    assert txt == target.locator(".ql-editor").inner_text()
    panel.locator("textarea").fill(reply)
    panel.get_by_text("送回工作台", exact=True).click()
    page.wait_for_timeout(1200)
    for p in ctx.pages:
        print(p.url)
    print("result", page.locator("body").inner_text()[-240:])
    assert page.locator(".reply").input_value() == reply
    click("核對並預覽")
    page.locator(".previews").wait_for()
    assert page.locator(".previewnote").count() == 3
    print("OFFLINE BRIDGE PASS")
    ctx.close()
