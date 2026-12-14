// Local static server for the portable build. Work data lives in the browser.
package main

import (
	"bufio"
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

const address = "127.0.0.1:18742"
const origin = "http://" + address
const policy = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; " +
	"style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; " +
	"connect-src 'self' blob: data:; worker-src 'self' blob:; frame-src 'self' about:; " +
	"base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'"

// Serve the same runtime media types irrespective of Windows file associations.
var mediaTypes = map[string]string{
	".html": "text/html; charset=utf-8",
	".js":   "text/javascript; charset=utf-8",
	".mjs":  "text/javascript; charset=utf-8",
	".css":  "text/css; charset=utf-8",
	".wasm": "application/wasm",
	".svg":  "image/svg+xml",
	".png":  "image/png",
	".ttf":  "font/ttf",
	".pdf":  "application/pdf",
	".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}

func handler(content fs.FS) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Security-Policy", policy)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Cache-Control", "no-store")

		client, _, err := net.SplitHostPort(r.RemoteAddr)
		if err != nil || client != "127.0.0.1" || r.Host != address {
			http.Error(w, "Local origin required.", http.StatusForbidden)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "Only GET or HEAD is allowed.", http.StatusMethodNotAllowed)
			return
		}

		name := strings.TrimPrefix(r.URL.Path, "/")
		if name == "" {
			name = "index.html"
		}
		if !fs.ValidPath(name) || strings.Contains(name, `\`) || !assetPath(name) {
			http.NotFound(w, r)
			return
		}
		file, err := content.Open(name)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer file.Close()
		info, err := file.Stat()
		reader, seekable := file.(io.ReadSeeker)
		if err != nil || !info.Mode().IsRegular() || !seekable {
			http.NotFound(w, r)
			return
		}
		mediaType := mediaTypes[filepath.Ext(name)]
		if mediaType == "" {
			mediaType = "application/octet-stream"
		}
		w.Header().Set("Content-Type", mediaType)
		http.ServeContent(w, r, info.Name(), info.ModTime(), reader)
	})
}

func assetPath(name string) bool {
	switch name {
	case "index.html", "logo.svg", "campus.svg", "icon16.png", "icon48.png", "icon128.png":
		return true
	}
	for _, dir := range []string{"assets/", "demo/", "vendor/"} {
		if strings.HasPrefix(name, dir) {
			return true
		}
	}
	return false
}

func openBrowser() error {
	var command *exec.Cmd
	if runtime.GOOS == "windows" {
		windows := os.Getenv("SystemRoot")
		if !filepath.IsAbs(windows) {
			return errors.New("未找到 Windows 系統目錄")
		}
		command = exec.Command(filepath.Join(windows, "System32", "rundll32.exe"), "url.dll,FileProtocolHandler", origin+"/")
	} else {
		command = exec.Command("xdg-open", origin+"/")
	}
	if err := command.Start(); err != nil {
		return err
	}
	go func() {
		if err := command.Wait(); err != nil {
			fmt.Println("預設瀏覽器未能開啟。可將以下網址輸入 Edge 或 Chrome：" + origin + "/")
		}
	}()
	return nil
}

func run(noBrowser bool) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	app, err := os.OpenRoot(filepath.Join(filepath.Dir(exe), "app"))
	if err != nil {
		return errors.New("找不到 app 資料夾。請先完整解壓 ZIP，再開啟啟動程式。")
	}
	defer app.Close()
	if info, err := app.Stat("index.html"); err != nil || !info.Mode().IsRegular() {
		return errors.New("app 資料夾不完整。請重新解壓 ZIP。")
	}

	listener, err := net.Listen("tcp4", address)
	if err != nil {
		return fmt.Errorf("無法開啟 %s。若工作台已在運行，請回到原來的瀏覽器分頁；若連接埠被其他程式佔用，請聯絡支援。\n原始錯誤：%w", address, err)
	}
	defer listener.Close()

	server := &http.Server{
		Handler:           handler(app.FS()),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       30 * time.Second,
		MaxHeaderBytes:    16 << 10,
	}
	interrupt, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	result := make(chan error, 1)
	go func() { result <- server.Serve(listener) }()

	fmt.Println("特校課審通 Local v0.1.1")
	fmt.Println("工作台：" + origin + "/")
	fmt.Println("使用期間請保留這個視窗。完成後關閉此視窗，或按 Ctrl+C 停止。")
	if !noBrowser {
		if err := openBrowser(); err != nil {
			fmt.Println("未能啟動預設瀏覽器。請在 Edge 或 Chrome 開啟：" + origin + "/")
		}
	}
	select {
	case err = <-result:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
		return nil
	case <-interrupt.Done():
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		return server.Shutdown(ctx)
	}
}

func main() {
	noBrowser := flag.Bool("no-browser", false, "只啟動本機服務")
	flag.Parse()
	if err := run(*noBrowser); err != nil {
		fmt.Fprintln(os.Stderr, err)
		if runtime.GOOS == "windows" && !*noBrowser {
			fmt.Println("按 Enter 關閉視窗。")
			_, _ = bufio.NewReader(os.Stdin).ReadString('\n')
		}
		os.Exit(1)
	}
}
