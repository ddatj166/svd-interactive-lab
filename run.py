"""Chạy trang trình chiếu SVD cục bộ bằng thư viện chuẩn Python."""
# Đọc các tùy chọn người dùng gõ sau python3 run.py.
from argparse import ArgumentParser
# Gắn sẵn đường dẫn thư mục vào hàm tạo bộ xử lý HTTP.
from functools import partial
# Một lớp trả tệp tĩnh, lớp còn lại phục vụ nhiều yêu cầu song song.
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
# Xác định thư mục dự án từ vị trí thật của run.py.
from pathlib import Path
# Mở trình duyệt trên luồng riêng để máy chủ sẵn sàng nhận kết nối.
from threading import Thread
# Dùng trình duyệt mặc định của hệ điều hành.
from webbrowser import open as open_browser


# Tùy chỉnh cách Python phục vụ các mô-đun JavaScript.
class LabHandler(SimpleHTTPRequestHandler):
    # Trình duyệt dựa vào kiểu MIME để quyết định có chạy mô-đun hay không.
    extensions_map = {
        # Kế thừa bảng kiểu tệp có sẵn của Python.
        **SimpleHTTPRequestHandler.extensions_map,
        # Khai báo rõ định dạng của cả mã giao diện và Web Worker.
        ".mjs": "text/javascript",
        ".py": "text/plain; charset=utf-8",
        ".wasm": "application/wasm",
        # Kiểu nội dung cho video WebM nếu dùng làm tài nguyên.
        ".webm": "video/webm",
        # Kiểu nội dung cho ảnh WebP.
        ".webp": "image/webp",
    }


# Khởi động máy chủ bằng các tham số dòng lệnh.
def main():
    # Mô tả chương trình khi người dùng chạy với --help.
    parser = ArgumentParser(description="Mở SVD Interactive Lab trên localhost.")
    # Đổi cổng bằng --port nếu cổng mặc định đã có chương trình khác sử dụng.
    parser.add_argument("--port", type=int, default=8765, help="Cổng HTTP ở localhost, mặc định 8765")
    # Cho phép chạy máy chủ mà không tự mở thêm tab.
    parser.add_argument("--no-browser", action="store_true", help="Chỉ khởi động máy chủ")
    # Chuyển đối số thành options.port và options.no_browser.
    options = parser.parse_args()
    # Chỉ nhận số cổng TCP cụ thể trong miền hợp lệ.
    if not 1 <= options.port <= 65535:
        # Báo lỗi cú pháp và dừng trước khi tạo máy chủ.
        parser.error("Cổng phải nằm trong khoảng 1–65535.")

    # Phục vụ thư mục cạnh run.py kể cả khi chạy lệnh từ thư mục cha.
    handler = partial(LabHandler, directory=str(Path(__file__).resolve().parent))
    # Thử đăng ký cổng đã chọn với hệ điều hành.
    try:
        # Địa chỉ loopback chỉ nhận yêu cầu từ chính máy này.
        server = ThreadingHTTPServer(("127.0.0.1", options.port), handler)
    # Bắt lỗi mở cổng, chẳng hạn cổng đang bận.
    except OSError as error:
        # Trả mã lỗi 1 và in nguyên nhân để người dùng chọn cổng khác.
        parser.exit(1, f"Không mở được cổng {options.port}: {error}\nThử cổng khác với --port 8766.\n")
    # Tự đóng socket khi thoát khỏi khối with.
    with server:
        # Tạo URL tương ứng với cổng đã mở.
        url = f"http://localhost:{options.port}/"
        # In ngay địa chỉ truy cập và cách dừng máy chủ.
        print(f"SVD Interactive Lab đang chạy tại {url}\nNhấn Ctrl+C để dừng.", flush=True)
        # Tôn trọng lựa chọn chạy trong Terminal.
        if not options.no_browser:
            # Luồng mở trình duyệt tự kết thúc cùng chương trình.
            Thread(target=open_browser, args=(url,), daemon=True).start()
        # Chờ yêu cầu cho đến khi người dùng dừng bằng bàn phím.
        try:
            # Trả index.html, mã JavaScript, CSS và ảnh khi trình duyệt yêu cầu.
            server.serve_forever()
        # Xử lý Ctrl+C để thoát sạch.
        except KeyboardInterrupt:
            # Xác nhận phiên trình chiếu đã kết thúc.
            print("\nĐã dừng SVD Interactive Lab.")


# Chỉ tự chạy khi gọi trực tiếp tệp này.
if __name__ == "__main__":
    # Bắt đầu đọc cấu hình và phục vụ trang web.
    main()
