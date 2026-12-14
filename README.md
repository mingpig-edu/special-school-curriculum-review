# 特校課審通

**給香港特殊學校教師使用的教材自檢工具。** 在 Chrome 或 Edge 選取 Word／PDF 教材及參考文件，按頁準備 Gemini 審核，覆核建議後輸出附有 Word 批註或 PDF 註解的副本。這是由 MingPig 維護的獨立專案。

## 選擇下載版本

| 版本 | 適合誰使用 | 下載 |
| --- | --- | --- |
| **Chrome／Edge 擴充功能版 v1.4.3**（正式版） | 可在瀏覽器載入擴充功能，並希望使用 Gemini 側欄和右鍵交回回覆的教師 | [擴充功能發布頁](https://github.com/mingpig-edu/special-school-curriculum-review/releases/tag/v1.4.3) · [擴充功能 ZIP](https://github.com/mingpig-edu/special-school-curriculum-review/releases/download/v1.4.3/special-school-curriculum-review-v1.4.3-extension.zip) |
| **Windows x64 便攜版 Local v0.1.1**（預發行） | 使用 Windows 10／11 x64，想解壓後直接開啟，並可在 Gemini 網頁手動複製貼上的教師 | [Windows 版發布頁](https://github.com/mingpig-edu/special-school-curriculum-review/releases/tag/local-v0.1.1) · [Windows 便攜 ZIP](https://github.com/mingpig-edu/special-school-curriculum-review/releases/download/local-v0.1.1/special-school-curriculum-review-local-v0.1.1-windows-x64.zip) |

兩個版本均由 MingPig 以 [MIT 授權](LICENSE) 提供。可在「系統設定」離線查看完整授權。

### Chrome／Edge 擴充功能版

1. 下載上表的擴充功能 ZIP，並解壓。
2. 在 Chrome 開啟 `chrome://extensions`，或在 Edge 開啟 `edge://extensions`。啟用「開發人員模式」，按「載入未封裝的擴充功能」，選擇包含 `manifest.json` 的資料夾。受學校管理的電腦如禁用了這個選項，可向學校資訊科技組查詢。

### Windows x64 便攜版

1. 下載上表的 Windows 便攜 ZIP，選擇「解壓縮全部」。
2. 雙擊「特校課審通.exe」。工作台會在瀏覽器開啟，也可在 Chrome 或 Edge 輸入 `http://127.0.0.1:18742/`。使用完畢後關閉啟動視窗。
3. 審核指令及回覆由教師在工作台和 Gemini 網頁之間手動複製貼上。圖文審核的頁圖須在 Gemini 親自附加及確認送出。

### 示範及備份

- 按「體驗示範教材」載入 **光與影**。在「Gemini 自檢」建立一批，按「載入示範回覆」，再核對和合併。逐項保留、修改或刪除，確認定稿後下載。這個練習使用預製回覆，可在離線狀態完成。
- 由舊版或另一版本搬移時，在原工作區的「系統設定」下載完整備份，再到新版本的空白工作區還原。還原後先抽查工作和正式版本。

「光與影」為本專案新製作的虛構教材。習作刻意保留少量校對和設計問題供練習。內附課文、兩份習作及示例審核指引。

## 審查自己的教材

| 模式 | 上載 | 輸出 |
| --- | --- | --- |
| 快速審核 | DOCX，使用近似版面預覽 | Word 批註 |
| 精準審核 | DOCX 和從同版本 Word 原稿匯出的 PDF，按 PDF 頁碼選頁 | Word 批註 |
| PDF 審核 | PDF，掃描頁可嘗試辨識文字 | PDF 註解 |

1. 新增審核，加入教材及參考文件。從「Gemini 自檢」選擇審查頁碼，再勾選要送審的參考頁。系統會把所選的參考文字放在「本批所選參考資料」。
2. 核對將送出的內容。在你可使用的 Gemini 帳戶中貼上指令，或經特校課審通側欄填入。選用圖文模式時，下載本批頁圖並在 Gemini 手動附加。由你在 Gemini 確認並送出。
3. 複製完整回覆回到特校課審通，或在已連接的對話選取回覆並按右鍵「交回特校課審通」。核對建議和引文，再確認輸出。遇到重複文字、圖片或文字方塊時，部分 Word 批註需要人手選擇段落。
4. 「系統設定」可自訂附註者名稱和科目清單，也可備份或還原工作區。

Gemini 的建議須由教師覆核。詳見 [私隱與資料流向](PRIVACY.md) 和 [詳細使用說明](public/使用說明.txt)。

## 從原始碼建置

使用 Node.js 24。在專案目錄執行：

```sh
npm ci
npm run build
```

載入輸出的 `extension/` 資料夾即可試用。分發時將該資料夾**內的檔案**壓成 ZIP，讓 `manifest.json` 位於 ZIP 根目錄。GitHub Releases 自動產生的 **Source code (zip)** 是給開發者的原始碼，安裝請選上方指定的擴充功能 ZIP。

公開示範的生成程式在 `tests/samples.py`。用 Python 安裝 `python-docx>=1.2` 和 `pymupdf` 後，執行 `python tests/samples.py` 可重新生成。開發測試可使用 `node tests/paired.mjs`，或安裝 Python Playwright 後將 `BROWSER` 指向 Chromium 相容瀏覽器，執行 `python tests/check.py`。

## 回報問題和授權

在 GitHub Issues 說明擴充功能版本、瀏覽器版本和重現步驟。請用內置的「光與影」示範重現問題，或貼已移除個人資料的截圖。校內教材、工作備份及完整 Gemini 對話請保留在校方允許的渠道。

本專案自製程式、文件和「光與影」示範採用 [MIT 授權](LICENSE)。第三方資源按各自授權分發，詳見 [第三方授權](THIRD_PARTY.md)。
