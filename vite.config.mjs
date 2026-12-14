import { defineConfig } from "vite";
import { cpSync, mkdirSync, copyFileSync, existsSync, rmSync } from "node:fs";
export default defineConfig(({ mode }) => {
  const portable = mode === "portable";
  const output = portable ? "local-dist" : "extension";
  return {
    build: {
      outDir: output,
      target: "chrome120",
      chunkSizeWarningLimit: 1100,
    },
    plugins: [
      {
        name: "offline-assets",
        closeBundle() {
          // Vite copies public assets unchanged. Keep only the web resources in
          // the portable distribution, not the extension entry points.
          if (portable) {
            for (const file of [
              "manifest.json",
              "background.js",
              "使用說明.txt",
            ])
              rmSync(output + "/" + file, { force: true });
          }
          const base = output + "/vendor/";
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
            cpSync("node_modules/pdfjs-dist/" + p, base + p, {
              recursive: true,
            });
          cpSync("notices", output + "/notices", { recursive: true });
          for (const file of ["LICENSE", "PRIVACY.md", "THIRD_PARTY.md"])
            copyFileSync(file, output + "/" + file);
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
                  output + "/notices/" + name.replace("/", "-") + ".txt",
                );
                break;
              }
            }
          }
        },
      },
    ],
  };
});
