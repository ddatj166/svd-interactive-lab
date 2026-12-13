# SVD Interactive Lab

Hai thí nghiệm trình chiếu minh họa phân rã giá trị kỳ dị trong mục 4.5. Nén ảnh dựng lại ảnh xám hoặc RGB khi thay đổi hạng. Tách nền webcam chiếu từng khung lên cơ sở học trước. Có thể dùng camera hoặc cảnh mô phỏng có dữ liệu nền lưu sẵn.

## Chạy trên máy

Trong thư mục dự án:

```bash
python3 run.py
```

Máy chủ trả các tệp tĩnh tại <http://localhost:8765/>. Lần đầu mỗi thí nghiệm cần kết nối mạng để tải Pyodide 0.27.7 và NumPy từ jsDelivr. Chỉ cài NumPy trên máy khi chạy kiểm thử hay tạo lại cơ sở mô phỏng. Camera cần quyền truy cập trên localhost hoặc HTTPS.

## Chạy ngoại tuyến

Tải bản phân phối đầy đủ `pyodide-0.27.7.tar.bz2` và giải nén nội dung vào `vendor/pyodide-0.27.7/`. Thư mục đó phải chứa trực tiếp `pyodide.mjs`, các tệp WebAssembly, thư viện chuẩn, tệp khóa gói và gói NumPy. Mở <http://localhost:8765/?offline=1> sau khi chạy máy chủ. [Tải Pyodide 0.27.7](https://github.com/pyodide/pyodide/releases/tag/0.27.7)

## Kiến trúc

HTML, CSS và JavaScript quản lý giao diện, camera, clipboard và Canvas. Mỗi thí nghiệm khởi tạo một module Worker khi có dữ liệu. Worker giữ Pyodide, NumPy và các thừa số SVD trong suốt vòng đời của tab. JavaScript chuyển các mảng RGBA và tham số. Python trả ảnh, cửa sổ ma trận hoặc chỉ số cần hiển thị. Webcam chỉ gửi khung tiếp theo khi Worker rảnh.

| Đường dẫn | Vai trò |
|---|---|
| `index.html`, `src/app.mjs`, `src/styles.css` | Khung trang, điều hướng, kiểu chung |
| `src/compression/` | Giao diện nén ảnh, nguồn ảnh mẫu, upload và clipboard |
| `src/webcam/` | Giao diện webcam, thu khung, tạo cảnh mô phỏng |
| `src/workers/python-worker.mjs` | Nạp Pyodide, chuyển mảng, tuần tự hóa yêu cầu và báo lỗi |
| `src/python/svd.py`, `low_rank.py` | Thin SVD qua Gram và `np.linalg.eigh`, tái tạo và chiếu |
| `src/python/compression.py`, `webcam.py` | Chuẩn bị dữ liệu, giữ mô hình và tính kết quả của hai thí nghiệm |
| `assets/study.npz` | Thừa số nền mô phỏng tính sẵn bằng NumPy |
| `scripts/` | Tạo khung mô phỏng và ghi lại NPZ |
| `tests/` | Kiểm thử toán, nén ảnh, webcam và cảnh mô phỏng |

## Kiểm thử và tạo lại dữ liệu

```bash
python3 -m pip install -r requirements.txt
PYTHONPATH=src/python python3 -m unittest discover -s tests -v
python3 scripts/save_study.py
```

Node.js dùng để sinh đúng khung RGBA của cảnh trong kiểm thử và khi tạo lại NPZ. Lệnh tạo dữ liệu đọc lại tệp kết quả trước khi thay bản đang phục vụ. Cơ sở hiện tại học từ 30 khung trống 160 × 120 và có hạng số 22.

## Triển khai Vercel

Chọn thư mục dự án chứa `index.html` làm Root Directory. Chọn preset **Other** và phục vụ thư mục đó như website tĩnh. Worker tải các mô-đun Python và dữ liệu NPZ bằng đường dẫn tương đối. Vercel cung cấp HTTPS để trình duyệt có thể xin quyền camera. Người dùng website trực tuyến cần kết nối jsDelivr khi nạp môi trường tính toán.

## Chuyển đổi từ bản JavaScript

Trước đây, hai Worker riêng gọi `svd.mjs`, `jacobi-eigenvalue.mjs` và `low-rank.mjs`. Nay hai tab dùng chung mã Worker và gọi các mô-đun Python. Kiểm thử Node.js của phần tính toán được chuyển sang unittest, với các bộ sinh ảnh thử vẫn dùng JavaScript. Cơ sở `study-background-v1.bin` và công cụ sinh dữ liệu cũ được thay bằng NPZ và script Python.

Xem [SVD-Algorithm.md](SVD-Algorithm.md) để đọc mã giả, giới hạn của phương pháp Gram và benchmark.
