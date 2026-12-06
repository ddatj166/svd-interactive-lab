# SVD Interactive Lab

Phòng thí nghiệm tương tác bằng tiếng Việt cho bài tập nhóm về Section 4.5. Chạy offline trên localhost. Mọi phép tính, ảnh người dùng chọn và khung hình camera được xử lý trong trình duyệt.

## Mở web

1. Giải nén cả thư mục.
2. Mở Terminal trong thư mục chứa `run.py` và chạy `python3 run.py`. Trên Windows có thể dùng `py run.py`.
3. Trình duyệt sẽ mở [http://localhost:8765/](http://localhost:8765/). Nhấn `Ctrl+C` trong Terminal để dừng.

Python 3 chỉ phục vụ các tệp tĩnh. Web không cần cài NumPy, Node, GPU hay tải mô hình. Dùng Chrome, Firefox hoặc Edge phiên bản gần đây để có Web Worker, Canvas và quyền camera. Nếu cổng 8765 đang được dùng, chạy `python3 run.py --port 8766`. Có thể dùng `--no-browser` để tự mở địa chỉ. Hãy giữ các tệp trong cùng thư mục khi sao chép.

## Thử và đối chiếu

| Tab | Phép kiểm tra nhanh |
|---|---|
| Hiểu SVD | Kéo góc của x, chọn từng phép biến đổi và so kết quả với Ax. Mở **Xấp xỉ hạng thấp** để đổi k. Ở mẫu 3 × 2 của sách, hai giá trị kỳ dị là 3 và √3. Giữ một thành phần cho 75% năng lượng và sai số Frobenius √3. |
| Nén ảnh | Ảnh mặc định **Người quay phim** lấy riêng ô ảnh gốc từ hình minh họa trong SVD.pdf. Web cắt theo vùng ảnh khi giải mã và đưa về 192 × 192 để tính SVD. Có thể tải ảnh lên hoặc dán bằng `Ctrl+V`. Ảnh tải xuống là PNG dựng lại từ các hệ số đã chọn. |
| Webcam | Chọn **Ảnh xám** hoặc **RGB**. Đặt máy cố định, bật camera, ra khỏi khung và bấm **Thu nền**. Thử đổi chế độ rồi thu lại nền. Với **Video mẫu**, web tự phát lại và thu nền từ đầu clip. |

**Video mẫu** trong tab Webcam dùng cùng phép học cơ sở, chiếu và tạo mặt nạ như camera. Sau đoạn nền trống, vật đi ngang có một miếng màu vàng gần mức xám của tường. Quan sát mặt nạ ở giữa khung khi vật đi qua, rồi đổi chế độ để xem lại từ đầu. Video mẫu dùng được khi thiết bị không cấp quyền camera.

**Trình chiếu** mở kịch bản 3 bước và mục tiêu thời gian từng tab. **Khám phá** đưa trở lại các tham số và phép tính trung gian. Chế độ **Toàn màn hình** phụ thuộc trình duyệt. Phần tách nền dùng được trong báo cáo tại [Bao-cao-tach-nen-webcam-SVD.md](Bao-cao-tach-nen-webcam-SVD.md).

## Thuật toán

### Lộ trình tìm hiểu SVD

1. **Hình học.** Bắt đầu với ma trận đối xứng 2 × 2 có hai giá trị kỳ dị là 3 và 1. Theo dõi cùng một vectơ qua Vᵀ, Σ, U. Tọa độ và chuẩn của từng vectơ nằm cạnh đồ thị để đối chiếu với Ax.
2. **Xấp xỉ hạng thấp.** Thay đổi k, so sánh ma trận gốc, ma trận dựng lại và phần dư. Dùng phổ kỳ dị, năng lượng giữ lại và các chuẩn sai số để giải thích mức độ thay đổi.
3. **Tính từng bước.** Chuyển sang ví dụ 3 × 2 của sách hoặc nhập ma trận tùy ý tới 6 × 6. Xem ma trận Gram, trị riêng, các thừa số SVD và kiểm tra tính trực chuẩn qua UᵀU và VᵀV.

`math.mjs` thực hiện SVD dạng rút gọn bằng Jacobi một phía trên các cột, chuyển vị nội bộ khi ma trận rộng. Mô-đun ảnh tính một lần cho mỗi đầu vào trong Worker rồi tái dùng các thừa số khi thay hạng hoặc ngưỡng. Lõi tính số dùng số thực dấu phẩy động 64 bit. Canvas giới hạn và lượng tử hóa các pixel chỉ khi hiển thị hoặc xuất PNG.

Tab webcam ghép các khung tập nền thành ma trận và phân rã một lần. Với khung mới, nền ước lượng là `Uₖ(Uₖᵀx)`. Phần dư `x − b` được ngưỡng hóa để sinh mặt nạ. Vật thể đứng yên trong lúc thu có thể bị đưa vào cơ sở, còn rung máy, bóng đổ và đổi sáng có thể xuất hiện trong mặt nạ.

Với 24 khung ở 160 × 120, ảnh xám tạo ma trận 19.200 × 24. RGB trải ba kênh của mỗi khung theo thứ tự R, G, B thành một cột, tạo ma trận 57.600 × 24 và dùng một SVD chung. Mỗi pixel có một điểm sai khác `sqrt((rR² + rG² + rB²)/3)` để so với ngưỡng. RGB có thể giữ lại vùng tiền cảnh có màu khác nền dù mức xám gần nhau. Ở chế độ **Khám phá**, xem nền ước lượng, độ lớn phần dư, mặt nạ, thời gian tính SVD và FPS xử lý.

Bấm **Khởi động lại camera** để đóng luồng hiện tại và mở luồng mới với thiết lập trình duyệt mặc định. Sau khi hình ổn định, thu nền với khung trống.

Tùy chọn **Ổn định độ sáng sau khi thu nền** dùng các pixel nền còn nhìn thấy để khớp mức sáng hiện tại với các khung nền đã thu. Ở chế độ RGB, web ước lượng độ sáng từ ba kênh và áp dụng cùng một hiệu chỉnh lên R, G và B. Có thể bật hoặc tắt tùy chọn trên nền đã thu. Nếu camera đổi góc hoặc thay đổi ánh sáng làm mất chi tiết trong vùng quá tối hoặc cháy sáng, hãy thu lại nền.

Tài liệu tham chiếu là Section 4.5.2, ví dụ ma trận 3 × 2 (trang 163–164), và Section 4.5.3, xấp xỉ hạng thấp và nén ảnh (trang 166–169). Tách nền webcam mở rộng ý tưởng xấp xỉ hạng thấp sang ma trận nhiều khung hình.

## Kiểm tra mã và đo lại

- `node --test` trong thư mục dự án để chạy kiểm thử số và pipeline nếu có Node 22+.
- `node tools/benchmark.mjs 5 ./bench-data` để đo SVD/dựng ảnh/chiếu nền. Dữ liệu mỗi đầu vào được ghi vào thư mục chỉ định cho lần so sánh tiếp theo.
- `OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python3 tools/benchmark_numpy.py ./bench-data 5` để đối chiếu cùng đầu vào nếu môi trường kiểm thử có NumPy.
- Bài kiểm tra trực tiếp đề xuất trước buổi trình bày là mở localhost bằng máy chiếu, bật và dừng webcam thật, thử khi ngắt Internet và chạy hết kịch bản 5 phút.

### Số đo trên Intel i7-1165G7

Dữ liệu tổng hợp float64 giống nhau, 1 lượt khởi động và 5 lượt đo. Đây là thời gian lõi trên Node 22 và NumPy 2.5.5 với một luồng BLAS. Thời gian trình duyệt tải video, giải mã, truyền buffer và vẽ khung được đo riêng khi chạy thật.

| Dữ liệu | SVD JS trung vị | SVD NumPy trung vị | Dựng/chiếu JS p95 |
|---|---:|---:|---:|
| Ảnh xám 128×128, dựng với k = 32 | 151 ms | 5 ms | 6,8 ms |
| Ảnh xám 256×256, dựng với k = 32 | 911 ms | 23 ms | 8,7 ms |
| Chuỗi 96×72, 12 khung, chiếu với k = 3 | 22 ms | 2 ms | 3,4 ms |
| Chuỗi 160×120, 24 khung, chiếu với k = 3 | 453 ms | 40 ms | 2,5 ms |
| Chuỗi 240×180, 32 khung, chiếu với k = 3 | 2.035 ms | 301 ms | 19,4 ms |

Sai lệch phổ lớn nhất sau khi chia cho giá trị kỳ dị đầu của NumPy là khoảng 2,1 × 10⁻¹⁴ trên năm đầu vào này. Hai lượt dùng clip VP9 thực ở 160×120, 24 khung cho thời gian học nền khoảng 1,2–1,7 giây và p95 Worker khoảng 4,2–4,4 ms cho chiếu và tạo mask. Clip ở cấu hình 240×180 học chậm hơn đáng kể. Khi demo, dùng 160×120 hoặc 96×72.

Chọn JavaScript cho gói offline vì phép phân rã ở cấu hình demo đạt ngưỡng thử của kế hoạch, còn việc xử lý trực tiếp trong trình duyệt giảm bước cài đặt. Python chuẩn chỉ phục vụ tệp. Các bài kiểm tra số, pipeline ảnh, Worker, và giải mã clip đã chạy. Thử trên trình duyệt tại localhost và camera vật lý cần môi trường có cổng loopback và thiết bị camera.

Phần mở rộng còn lại gồm cập nhật nền tự động theo cửa sổ, hình học 3D, SSIM và WASM. Công thức hiển thị bằng MathML hoặc ký hiệu HTML để chạy offline với bộ tài nguyên nhỏ.

Có thể tạo lại clip và poster bằng `python3 tools/tao-canh-webcam.py` với Pillow và FFmpeg có libvpx-vp9. Chỉ cần các công cụ này khi tạo lại tài sản mẫu.
