# 第三方授權

「特校課審通」的自製程式及素材採用根目錄 [MIT 授權](LICENSE)。開源套件、OCR 模型及字型按各自授權使用。

- [package-lock.json](package-lock.json) 列出 JavaScript 建置及執行所用的鎖定版本。
- [notices/](notices/) 收錄 React、Lucide、PDF.js、Tesseract OCR 模型等授權通知。繁中及英文 OCR 模型來自 `tessdata_fast` 的 Apache 2.0 發佈版本，來源及版權見 [tessdata 通知](notices/tessdata.txt)。
- 建置會將相依程式的授權通知複製到安裝包的 `notices/`。PDF.js 的 CMap、標準字型和 WebAssembly 元件的授權檔隨資源留在 `vendor/` 內。
- Gemini 是 Google 提供的外部服務。專案的 MIT 授權涵蓋本專案自製部分，Gemini 服務按 Google 的條款使用。
