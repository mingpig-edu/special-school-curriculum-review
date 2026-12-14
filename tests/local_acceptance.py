"""Cross-version backup, paired review and restart acceptance with fictional material."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
from subprocess import run
import tempfile
from zipfile import ZipFile

import pymupdf as fitz
from docx import Document
from playwright.sync_api import expect, sync_playwright

from local_server import ORIGIN, service


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def make_pair(folder):
    word = folder / '科學科_高小_輕度_單元一_精準配對習作A.docx'
    word.write_bytes(Path('public/demo/A.docx').read_bytes())
    run(['soffice', '-env:UserInstallation=' + (folder / 'lo-profile').as_uri(),
         '--headless', '--convert-to', 'pdf', '--outdir', str(folder), str(word)], check=True)
    pdf = word.with_suffix('.pdf')
    with fitz.open(pdf) as doc:
        assert len(doc) and '提供光線' in ''.join(page.get_text() for page in doc).replace(' ', '')
    return word, pdf


def make_english_scan(folder):
    path = folder / '科學科_高小_輕度_單元二_習作A.pdf'
    with fitz.open() as text, fitz.open() as scan:
        p = text.new_page()
        p.insert_text((70, 110), 'LIGHT AND SHADOW', fontsize=36)
        p.insert_text((70, 170), 'A flashlight produces light.', fontsize=24)
        pixmap = p.get_pixmap(matrix=fitz.Matrix(2, 2))
        image = scan.new_page()
        image.insert_image(image.rect, pixmap=pixmap)
        scan.save(path)
    return path


def main(args):
    dest = args.evidence.resolve()
    dest.mkdir(parents=True, exist_ok=True)
    source = args.official_evidence.resolve()
    backup = source / 'full-data.zip'
    before = digest(backup)
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
        temp = Path(temp)
        word, pdf = make_pair(temp)
        english = make_english_scan(temp)
        word_hash, pdf_hash = digest(word), digest(pdf)
        altered = temp / 'altered.zip'
        with ZipFile(backup) as z, ZipFile(altered, 'w') as bad:
            for member in z.namelist():
                payload = b'changed' if member.endswith('/source') else z.read(member)
                bad.writestr(member, payload)

        def start_browser():
            ctx = pw.chromium.launch_persistent_context(
                temp / 'profile', executable_path=os.getenv('BROWSER', '/usr/bin/chromium'), headless=True,
                args=['--no-sandbox', '--disable-extensions', '--disable-background-networking',
                      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
                accept_downloads=True, viewport={'width': 1450, 'height': 990},
            )
            page = ctx.new_page()
            page.set_default_timeout(8000)
            page.on('dialog', lambda d: d.accept('清除' if d.type == 'prompt' else ''))
            page.on('pageerror', lambda e: print('JS ERROR:', e, flush=True))
            page.goto(ORIGIN)
            page.locator('.hero').wait_for()
            return ctx, page

        def button(name):
            return page.get_by_role('button', name=name, exact=True).first

        def click(name):
            button(name).click()

        def wait(text, exact=True):
            page.get_by_text(text, exact=exact).first.wait_for()

        def save(locator, name):
            with page.expect_download() as event:
                locator.click()
            path = dest / name
            event.value.save_as(path)
            return path

        def upload_restore(path):
            page.locator('#restore').set_input_files(path)

        def check_official_history():
            click('工作總覽')
            row = page.locator('tbody tr').filter(has_text='光與影')
            row.first.click()
            click('正式版本 (1)')
            docx = save(button('下載'), 'migrated.docx')
            migrated_pdf = save(page.get_by_role('button', name='下載', exact=True).nth(1), 'migrated.pdf')
            assert digest(docx) == digest(source / 'A.docx')
            assert digest(migrated_pdf) == digest(source / 'B.pdf')
            click('關閉')
            click('返回')

        with service(args.launcher.resolve(), abrupt=True):
            ctx, page = start_browser()
            try:
                click('系統設定')
                upload_restore(altered)
                wait('備份原檔驗證失敗。', exact=False)
                assert page.get_by_label('附註者名稱').input_value() == '教師自檢'
                (temp / 'not-a-zip.zip').write_bytes(b'broken zip')
                upload_restore(temp / 'not-a-zip.zip')
                wait("Can't find end of central directory", exact=False)
                upload_restore(backup)
                wait('操作完成。')
                assert page.get_by_label('附註者名稱').input_value() == '第二次署名'
                assert page.locator('.subjectInputs input').last.input_value() == '適應生活技能'
                upload_restore(backup)
                wait('還原只限空白工作區', exact=False)
                assert digest(backup) == before
                copied = save(button('下載完整備份'), 'migrated-backup.zip')
                with ZipFile(backup) as a, ZipFile(copied) as b:
                    assert sorted(a.namelist()) == sorted(b.namelist())
                    assert all(a.read(name) == b.read(name) for name in a.namelist())
                    catalog = json.loads(b.read('catalog.json'))
                    assert len(catalog['cases']) == 2 and len(catalog['refs']) == 1 and catalog['copies']
                click('科組資料庫')
                assert page.locator('.librow').count() == 1
                check_official_history()
                print('OFFICIAL V1.4.2 MIGRATION / CORRUPT AND NON-EMPTY BACKUP PROTECTION PASS', flush=True)

                click('新增審核')
                page.locator('.reviewModes button').nth(1).click()
                page.locator('.modal input[type=file]').set_input_files([word, pdf])
                page.locator('.fileline').wait_for(timeout=30000)
                page.get_by_label('我確認 PDF 由這份 Word 原稿完整匯出').check()
                click('建立並預覽')
                page.locator('.pageimg').wait_for()
                page.screenshot(path=dest / 'paired-preview.png')
                click('Gemini 自檢')
                page.locator('.modal footer .primary').click()
                prompt = page.locator('.payload pre').text_content()
                line = re.search(r'(A-P\d+-L\d+)[^\n]*提供光線', prompt)
                assert line, prompt[-1800:]
                draft = json.loads(re.search(r'\{\s*"job".*\}', prompt).group())
                draft['notes'] = [{'target': line[1], 'quote': '提供光線', 'category': '題目設計',
                                   'severity': '建議改善', 'text': '補上手電筒的用途示例。',
                                   'source': '', 'evidence': ''}]
                page.locator('.reply').fill(json.dumps(draft, ensure_ascii=False))
                click('核對並預覽')
                wait('補上手電筒的用途示例。', exact=False)
                click('確認合併本批結果')
                click('保留')
                click('確認定稿')
                click('確認並產生正式文件')
                wait('正式版本下載')
                result = save(button('下載'), 'paired-export.docx')
                doc = Document(result)
                assert len(doc.comments) == 1
                assert '補上手電筒的用途示例。' in list(doc.comments)[0].text
                with ZipFile(result) as z:
                    xml = z.read('word/document.xml').decode()
                    assert re.search(r'<w:commentRangeStart[^>]+>.*?提供光線.*?<w:commentRangeEnd', xml)
                assert (digest(word), digest(pdf)) == (word_hash, pdf_hash)
                click('關閉')
                click('返回')
                click('系統設定')
                paired_backup = save(button('下載完整備份'), 'paired-backup.zip')
                with ZipFile(paired_backup) as z:
                    cat = json.loads(z.read('catalog.json'))
                    key, record = next((k, f) for k, f in cat['files'] if f.get('paired'))
                    assert record['paired']['digest'] == pdf_hash
                    assert z.read(key + '/source') == word.read_bytes()
                    assert z.read(key + '/0').startswith(b'\x89PNG\r\n\x1a\n')
                    assert pdf.read_bytes() not in [z.read(name) for name in z.namelist()]
                print('PAIRED IMPORT / STRUCTURED REPLY / WORD ANCHOR / BACKUP PREVIEW PASS', flush=True)
                click('清除工作區')
                expect(page.get_by_label('附註者名稱')).to_have_value('教師自檢')
                upload_restore(paired_backup)
                wait('操作完成。')
                click('審核記錄')
                page.get_by_role('heading', name='審核記錄', exact=True).wait_for()
                click('審核統計')
                page.get_by_role('heading', name='審核統計', exact=True).wait_for()
                click('工作總覽')
                click('新增審核')
                page.locator('.reviewModes button').nth(2).click()
                page.locator('.modal input[type=file]').set_input_files(english)
                page.locator('.fileline').wait_for(timeout=30000)
                click('建立並預覽')
                page.locator('.linebox').filter(has_text='A flashlight produces light.').wait_for()
                print('SCANNED ENGLISH PDF OCR AND LOCAL NAVIGATION PASS', flush=True)
            except Exception:
                page.screenshot(path=dest / 'failed.png')
                print(page.locator('body').inner_text()[-2400:])
                raise
            finally:
                ctx.close()

        with service(args.launcher.resolve()):
            ctx, page = start_browser()
            try:
                check_official_history()
                page.locator('tbody tr').filter(has_text='精準配對習作A').first.click()
                page.locator('.pageimg').wait_for()
                click('正式版本 (1)')
                restarted = save(button('下載'), 'paired-restarted.docx')
                assert digest(restarted) == digest(result)
                print('PAIRED BACKUP RESTORE / BROWSER AND FORCED SERVICE RESTART PASS', flush=True)
            finally:
                ctx.close()
        (dest / word.name).write_bytes(word.read_bytes())
        (dest / pdf.name).write_bytes(pdf.read_bytes())
        (dest / english.name).write_bytes(english.read_bytes())


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('launcher', type=Path)
    parser.add_argument('official_evidence', type=Path)
    parser.add_argument('evidence', type=Path)
    main(parser.parse_args())
