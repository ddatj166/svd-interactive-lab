"""Serve the offline SVD lab on this computer using the Python standard library."""
from argparse import ArgumentParser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from webbrowser import open as open_browser


class LabHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".mjs": "text/javascript",
        ".webm": "video/webm",
        ".webp": "image/webp",
    }


def main():
    parser = ArgumentParser(description="Mở SVD Interactive Lab trên localhost.")
    parser.add_argument("--port", type=int, default=8765, help="Cổng HTTP ở localhost, mặc định 8765")
    parser.add_argument("--no-browser", action="store_true", help="Chỉ khởi động máy chủ")
    options = parser.parse_args()
    if not 1 <= options.port <= 65535:
        parser.error("Cổng phải nằm trong khoảng 1–65535.")

    handler = partial(LabHandler, directory=str(Path(__file__).resolve().parent))
    try:
        server = ThreadingHTTPServer(("127.0.0.1", options.port), handler)
    except OSError as error:
        parser.exit(1, f"Không mở được cổng {options.port}: {error}\nThử cổng khác với --port 8766.\n")
    with server:
        url = f"http://localhost:{options.port}/"
        print(f"SVD Interactive Lab đang chạy tại {url}\nNhấn Ctrl+C để dừng.", flush=True)
        if not options.no_browser:
            Thread(target=open_browser, args=(url,), daemon=True).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print("\nĐã dừng SVD Interactive Lab.")


if __name__ == "__main__":
    main()
