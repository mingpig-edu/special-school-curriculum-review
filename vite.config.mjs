import { defineConfig } from "vite";
import { cpSync, mkdirSync, copyFileSync, existsSync } from "node:fs";
export default defineConfig({
  build: {
    outDir: "extension",
    target: "chrome120",
    chunkSizeWarningLimit: 1100,
  },
  plugins: [
    {
      name: "offline-assets",
      closeBundle() {
        const base = "extension/vendor/";
        mkdirSync(base, { recursive: true });
        for (const nm of ["chi_tra", "eng"])
          copyFileSync(
            "tessdata/" + nm + ".traineddata",
            base + nm + ".traineddata",
          );
        copyFileSync(
          "node_modules/tesseract.js/dist/worker.min.js",
          base + "worker.min.js",
        );
        copyFileSync(
          "node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js",
          base + "tesseract-core-lstm.wasm.js",
        );
        for (let p of ["cmaps", "standard_fonts", "wasm"])
          cpSync("node_modules/pdfjs-dist/" + p, base + p, { recursive: true });
        cpSync("notices", "extension/notices", { recursive: true });
        for (const file of ["LICENSE", "PRIVACY.md", "THIRD_PARTY.md"])
          copyFileSync(file, "extension/" + file);
        for (const name of [
          "jszip",
          "pdf-lib",
          "pako",
          "idb",
          "docx-preview",
          "html2canvas",
          "tesseract.js",
          "tesseract.js-core",
          "@pdf-lib/standard-fonts",
          "@pdf-lib/upng",
          "tslib",
          "css-line-break",
          "text-segmentation",
          "base64-arraybuffer",
          "utrie",
          "immediate",
          "lie",
          "setimmediate",
        ]) {
          for (let suffix of [
            "LICENSE",
            "LICENSE.md",
            "LICENSE.txt",
            "LICENSE-MIT.txt",
            "LICENSE.markdown",
            "license.md",
            "License.txt",
          ]) {
            const src = "node_modules/" + name + "/" + suffix;
            if (existsSync(src)) {
              copyFileSync(
                src,
                "extension/notices/" + name.replace("/", "-") + ".txt",
              );
              break;
            }
          }
        }
      },
    },
  ],
});
