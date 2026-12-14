# 特校課審通 Local v0.1.1 研發及重現

使用同一套 React、TypeScript、Vite 核心，按建置目標提供擴充功能與便攜本機版。擴充功能使用 `npm run build` 產生 `extension/`。本機版使用 `npm run build:local` 產生 `local-dist/`，包含 PDF.js、Tesseract、繁中及英文模型、WebAssembly、Worker 及字型。保留現有 `curriculum-teacher-1` 備份格式。

採用 Go 標準函式庫交叉編譯單一啟動器，搭配 `app/` 靜態目錄。重用已安裝的預設瀏覽器。相較另帶瀏覽器引擎的 Electron，Go 啟動器下載體積較小，且分發端只須更新此啟動器與既有靜態資源。日常使用無須安裝 Go、Node.js 或 Python。

開發建議使用 Node 24、npm 11、Go 1.27.5、Python 3.12 或較新版本。從鎖定檔安裝 JavaScript 建置相依程式後，於乾淨提交執行 `python local/package.py --go /path/to/go --output /path/to/delivery`。來源 ZIP 有 `SOURCE_REVISION.txt` 時，可透過該檔辨識同一來源修訂。打包輸出包括 Windows x64 ZIP、內部 `VERSION.json`、逐檔 SHA-256。固定封裝順序及時間戳，可比對同一工具鏈重建的產物。

本機網頁功能可先在 Linux 開發環境測試。將 `local-dist/` 放在啟動器旁並命名為 `app/`，於 `local/` 執行 `go build` 取得 Linux 啟動器，再用 `-no-browser` 執行。一般功能測試需 Playwright、python-docx、PyMuPDF、Pillow 及 Chromium 系瀏覽器。`SSCR_LOCAL_URL=http://127.0.0.1:18742/ BROWSER=/path/to/chrome python tests/check.py` 測普通瀏覽器流程，以 `SSCR_EXTENSION_DIR` 指定擴充功能建置或正式版本資料夾。`node tests/paired.mjs` 測試配對文字定位邏輯。

教師指南見 [使用說明](使用說明.txt)，資料流向見 [私隱說明](PRIVACY_LOCAL.md)，覆驗步驟見 [Windows 驗收](WINDOWS_ACCEPTANCE.md)。
