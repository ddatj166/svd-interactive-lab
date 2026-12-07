# Phòng thí nghiệm tách nền Webcam bằng SVD

Tab **Webcam** dùng phép chiếu SVD để ước lượng nền và tách tiền cảnh. Chế độ mô phỏng chạy bằng dữ liệu pixel được tạo trong trình duyệt và đi qua chính bộ xử lý dùng cho camera. Có thể trình bày toàn bộ quy trình trong khoảng 2 phút 40 giây mà không cần camera.

## Chạy và sử dụng

Chạy lệnh sau từ thư mục `TTKH`.

```bash
python3 svd-lab/run.py
```

Mở [http://localhost:8765](http://localhost:8765), vào tab **Webcam** và chọn một nguồn.

- **Bật camera**. Cấp quyền truy cập, giữ máy cố định, bước ra khỏi khung và bấm **Thu nền**. Có thể đổi ảnh xám/RGB ở thanh bên. Mỗi lần đổi chế độ màu hoặc độ phân giải cần xây lại mô hình.
- **Mô phỏng**. Chọn một trong tám kịch bản và bấm **Chạy thí nghiệm**. Sau khi hệ thống tự thu mẫu nền, chỉnh ánh sáng, nhiễu hoặc đối tượng. Camera dịch chuyển và ánh sáng chưa từng thu là hai ví dụ để kiểm tra giới hạn.
- **Video mẫu**. Dùng cảnh ghi sẵn làm nguồn để thử thao tác.
- **Đóng băng**. Giữ nguyên khung đang xét để chỉnh $k$, ngưỡng hoặc xem các điểm ảnh. Trong phần **Phát hiện tiền cảnh**, mở so sánh hạng $k$ để xem nhiều phép dựng trên cùng khung. Chọn **Trở về trực tiếp** để tiếp tục.

Mặc định camera dùng **ảnh xám**, **160 × 120 pixel**, **24 khung nền** (chỉnh từ 2 đến 64), giới hạn **15 khung/s**. Hạng ban đầu là 1 nếu dữ liệu đủ hạng, ngưỡng ban đầu là 24 và chỉnh được trong khoảng 0–255. Mô phỏng đặt hạng và ngưỡng theo kịch bản để minh họa đúng mục tiêu của mỗi thí nghiệm. **Ổn định sáng sau khi thu nền** tắt mặc định. Độ sáng và tương phản hiển thị bắt đầu ở 100%.

Trang chạy bằng HTML, CSS, JavaScript và Web Worker. `run.py` chỉ phục vụ tệp tĩnh. Không có bước build bắt buộc và dữ liệu camera được xử lý trong trình duyệt.

## Ba giai đoạn của lab

| Giai đoạn | Nội dung có thể thao tác |
| --- | --- |
| **Thu dữ liệu nền** | Theo dõi tiến trình, xem các khung nền thực đã thu. Chọn một pixel để xem chuỗi giá trị, trung bình, min, max và độ lệch chuẩn. Chạy minh họa ảnh → lưới số → vector → ma trận $D$. |
| **Mô hình hóa bằng SVD** | Xem lát cắt $D,U,\Sigma,V^\top$, phổ giá trị kỳ dị, hạng hữu hiệu và thời gian phân rã. Chọn hạng trực tiếp, hạng nhỏ/vừa/lớn hoặc mức năng lượng 90%, 95%, 99%. Xem vector $u_i$, ảnh $c_i u_i$, hệ số trực tiếp và lịch sử. Dùng **Phát** hoặc **Thêm thành phần** để xem nền cộng dồn. Kéo vector $x$ trong minh họa 2D để kiểm tra phần dư trực giao. |
| **Phát hiện tiền cảnh** | Xem nền SVD, phần dư xám hoặc nhiệt đồ, mặt nạ, tiền cảnh và lớp phủ. Phóng to ảnh hoặc kiểm tra giá trị của từng pixel. Đóng băng và thử nhiều hạng trên cùng khung. Xem MAE, RMSE, tỷ lệ pixel gán tiền cảnh, FPS và thời gian worker. IoU, Precision và Recall dùng mặt nạ chuẩn của mô phỏng khi phép đo có mẫu số hợp lệ. |

Tám kịch bản gồm nền tĩnh, đổi sáng toàn cảnh, đổi sáng cục bộ, vật thể xuất hiện, so sánh hạng, cùng độ xám khác màu, camera dịch chuyển và ánh sáng chưa từng thu. Kịch bản đổi sáng toàn cảnh đưa nhiều mức sáng vào tập nền. Kịch bản đổi sáng cục bộ đưa nguồn trái, phải và vùng sáng trên tường vào tập nền để thử các hạng khác nhau.

## Thuật toán và công thức

### Dữ liệu nền

Với $m$ khung nền, mỗi khung cho một cột $x_j\in\mathbb R^N$. Ảnh xám dùng độ chói $Y=0{,}2126R+0{,}7152G+0{,}0722B$. RGB trải ảnh theo thứ tự hàng và ghép ba khối R, G, B, mỗi khối chứa đủ pixel của một kênh. Ở $160\times120$, ảnh xám có 19.200 giá trị, RGB có 57.600 giá trị.

$$
D=[x_1\;x_2\;\dots\;x_m],\qquad
\mu=\frac1m\sum_{j=1}^{m}x_j.
$$

Mô hình SVD giữ nhiều hướng có thể kết hợp lại để dựng nền. `math.mjs` dùng **Jacobi một phía** trên các cột để lấy SVD dạng rút gọn. Với $p=\min(N,m)$, ta có $U\in\mathbb R^{N\times p}$, $\Sigma\in\mathbb R^{p\times p}$ và $V^\top\in\mathbb R^{p\times m}$.

### SVD trực tiếp và phép chiếu

Ứng dụng phân rã **trực tiếp** $D=U\Sigma V^\top$. Các khung học được phân rã trực tiếp. Khi bật ổn định sáng, thuật toán dùng ảnh tham chiếu $\mu$ tính từ các khung nền để hiệu chỉnh. Với $U_k=[u_1\;\dots\;u_k]$, $\sigma_i$ đo đóng góp của hướng thứ $i$ trong dữ liệu nền. Hệ số $c_i$ được tính riêng cho mỗi khung mới.

$$
c=U_k^\top x,\qquad
b_k=U_kc=\sum_{i=1}^{k}c_i u_i,\qquad
e=x-b_k.
$$

Khi tắt ổn định sáng, $b_k$ là nghiệm bình phương tối thiểu trong không gian sinh bởi $U_k$ và $U_k^\top e\approx0$. Ứng dụng tính hệ số rồi cộng các vector có trọng số. Worker không tạo ma trận phép chiếu $N\times N$ và chỉ phân rã lại khi xây mô hình nền. Hạng $k$ được giới hạn bởi hạng số của $D$. Với SVD trực tiếp, $k=0$ cho nền bằng 0 và hạng tối đa có thể bằng số khung.

Với cả tập nền, chỉ giữ $k$ thành phần đầu tương đương xấp xỉ hạng thấp $D_k=U_k\Sigma_kV_k^\top$. Khi xử lý khung mới, phép chiếu dùng cùng không gian cột $U_k$ nhưng tính hệ số mới từ chính khung đó.

Tỷ lệ năng lượng giữ lại là $\sum_{i=1}^{k}\sigma_i^2/\sum_{i=1}^{p}\sigma_i^2$ nếu mẫu số khác 0. Chọn theo tỷ lệ năng lượng giúp mô tả tập nền, còn chất lượng mặt nạ phụ thuộc cả dữ liệu thu, hạng, ngưỡng và độ khác biệt của đối tượng.

### Phần dư và ngưỡng

Với khung phân tích $x$ và nền SVD $b_k$, tính phần dư tại pixel $j$.

$$
r_j=x_j-b_j,\qquad
s_j=\begin{cases}
|r_j|, & \text{ảnh xám},\\
\sqrt{((r_j^R)^2+(r_j^G)^2+(r_j^B)^2)/3}, & \text{RGB},
\end{cases}
\qquad M_j=\mathbf 1[s_j>\tau].
$$

$M_j=1$ giữ pixel tiền cảnh. MAE và RMSE tóm tắt độ lệch $s_j$ của toàn khung. Tỷ lệ pixel gán tiền cảnh cho biết mặt nạ chiếm bao nhiêu phần trăm ảnh. Camera trực tiếp không có mặt nạ chuẩn nên không hiển thị chỉ số nhận diện theo ground truth.

### Ổn định sáng và điều khiển hiển thị

Khi bật ổn định sáng, mã nguồn ước lượng một phép đổi sáng toàn cục $x_{\text{gốc}}\approx g\mu+\beta$ trên các mẫu pixel thẳng hàng và dùng $x=(x_{\text{gốc}}-\beta)/g$ để tính phần dư. Khi nhiều mẫu không đồng thuận, thuật toán giữ thông số hiệu chỉnh trước đó. Các pixel nghi ngoại lai được thay bằng giá trị tham chiếu trước bước chiếu. Phần dư vẫn được đo bằng khung đã hiệu chỉnh thực tế. Vì vậy, nếu muốn quy hiệu quả trực tiếp cho phép chiếu trên cùng đầu vào, hãy **tắt ổn định sáng**. Khi bật, kết quả thể hiện kết quả của cả phép chiếu lẫn bước hạn chế ngoại lai.

Hai thanh độ sáng/tương phản hiển thị tác động vào ảnh trình bày. Muốn thay đổi dữ liệu thật đi vào so sánh, dùng các thanh ánh sáng trong **Mô phỏng** hoặc thay đổi ánh sáng ngoài đời khi dùng camera. Camera có thể tự điều chỉnh phơi sáng tùy thiết bị và trình duyệt.

## Trình chiếu rút gọn

Trang mở ở chế độ **Trình chiếu** sau mỗi lần tải lại. Chọn tab **Webcam** để chạy demo, hoặc bấm **Khám phá** để mở công cụ nâng cao. Nếu chưa chọn nguồn, mô phỏng tự thu nền. Bạn cũng có thể bấm **Bật camera**, bước khỏi khung rồi chọn **Thu nền trống**.

1. **Học nền**. Chỉ vào khung hiện tại và ảnh nền mà SVD tái tạo. Kéo thanh **Hạng nền** để cho thấy $k$ là số hướng dùng để dựng nền SVD.
2. **Thử đổi sáng**. Trong mô phỏng, chỉnh thanh ánh sáng khi cảnh vẫn trống. Quan sát vùng trắng và số pixel được đánh dấu trên mặt nạ SVD.
3. **Tách vật thể**. Vật tự xuất hiện trong mô phỏng. Với camera thật, hãy bước vào khung. Bốn ô hiển thị khung hiện tại, nền SVD ước lượng, nhiệt đồ phần dư và ảnh đã tách. Những pixel vượt ngưỡng giữ màu gốc, còn phần nền được làm trong suốt.

Bấm **Đóng băng khung**, rồi chỉnh từng tham số trên cùng một ảnh:

- Giữ nguyên ngưỡng và kéo **Hạng nền** $k$. Các cột tím trong phổ cho biết các hướng SVD được giữ. Khi $k$ thay đổi, nền ước lượng và độ lớn phần dư có thể thay đổi.
- Giữ nguyên $k$ và kéo **Ngưỡng phần dư**. Khi tắt **Ổn định sáng**, nhiệt đồ và nền ước lượng giữ nguyên, còn vạch đỏ, số pixel vượt ngưỡng và ảnh đã tách thay đổi. Khi bật ổn định sáng, ngưỡng còn ảnh hưởng đến bước xử lý pixel ngoại lai trước phép chiếu.

Chỉnh **Số khung thu nền** từ 2 đến 64. Mô phỏng sẽ tự thu lại khi đổi số khung. Với camera, bấm **Thu nền trống** để áp dụng cho lần thu mới. Bước **Thử đổi sáng** chỉ hiện khi chạy mô phỏng.

Sau khi thu nền, có thể bật **Ổn định sáng sau khi thu nền** hoặc chỉnh **Ngưỡng phần dư** từ 0 đến 255 ngay trong Trình chiếu. Hai điều khiển đồng bộ với Khám phá; hãy tăng ngưỡng nếu muốn giảm số pixel bị gán tiền cảnh. Chọn **Khám phá** để về giao diện đầy đủ.

## Demo có hướng dẫn trong Khám phá · 2 phút 38 giây

Ở chế độ **Khám phá**, vào **Webcam → Bắt đầu demo có hướng dẫn**. Demo dùng mô phỏng và tự thu theo số khung đã chọn. Bật **Lời thuyết trình** để xem gợi ý, **Công thức** để bật ký hiệu, hoặc **Toàn màn hình** để trình chiếu. Dùng **←/→** hoặc các nút **Quay lại / Tiếp theo** để chuyển bước. Space điều khiển phát/tạm dừng minh họa đang mở.

| Thời gian | Thao tác và lời nói gợi ý |
| --- | --- |
| 0:00–0:18 | Chờ thu nền, chọn một pixel. “Phòng trống vẫn có nhiều mức sáng. Một khung hình chỉ cho ta thấy một trạng thái.” |
| 0:18–0:35 | Phát minh họa ma trận. “Mỗi khung là một cột của $D$. Ảnh xám $160\times120$ cho 19.200 giá trị mỗi cột.” |
| 0:35–0:55 | Đọc phổ và chọn $k$. “SVD cho một số hướng nền. $k$ là số hướng chúng ta giữ.” |
| 0:55–1:17 | Đợi mô phỏng đèn cục bộ thu nền rồi xem cộng dồn. “Vector cơ sở giữ nguyên. Hệ số của từng vector thay đổi theo khung hiện tại.” |
| 1:17–1:40 | Tăng sáng toàn cảnh. “SVD có thể tái tạo thay đổi ánh sáng nếu thay đổi đó nằm trong các hướng đã học.” |
| 1:40–1:59 | Bật vật thể, xem phần dư và mặt nạ. “Pixel có độ lệch vượt ngưỡng được giữ làm tiền cảnh.” |
| 1:59–2:21 | Đóng băng, xem các hạng trên cùng khung. “Hạng nhỏ có thể bỏ sót biến thiên nền. Hạng lớn có thể giữ cả một phần vật thể.” |
| 2:21–2:38 | Xem ví dụ camera dịch chuyển. “Chỉ cần lệch góc, các điểm ảnh đã mất tương ứng. Bóng đổ hay vật thể cũng có thể tạo phần dư.” |

## Giới hạn và kiểm thử

SVD thể hiện rõ nhất khi nền thu sạch và các biến thiên cần xử lý đã xuất hiện trong mẫu. Camera dịch chuyển, ánh sáng chưa quan sát, bóng đổ, vật thể có giá trị gần nền hoặc xuất hiện trong lúc thu nền đều có thể làm thay đổi mặt nạ. Nhiều năng lượng hơn cũng có thể làm vật thể bị hấp thụ vào nền.

Chạy kiểm thử JavaScript từ thư mục `TTKH`:

```bash
node --test svd-lab/tests/*.test.mjs svd-lab/*.test.mjs
```

Bốn tệp kiểm thử Node đều đạt. Phép chiếu, hệ số, ngưỡng, tách nền ảnh xám/RGB và dữ liệu mô phỏng được kiểm tra bằng dữ liệu xác định. Kiểm thử điều phối với DOM giả lập và bộ tính thật đã đi qua thu đủ 24 khung, thu lại nền, từ chối quyền camera, đổi ngưỡng trên khung đóng băng, tiếp tục trực tiếp và điều hướng đủ tám bước.

Trong phép thử cảnh trống ở 96 × 72 với ngưỡng của từng kịch bản, ổn định sáng tắt:

| Kịch bản | Số pixel bị gán tiền cảnh khi cảnh trống |
| --- | --- |
| Tăng sáng toàn cảnh, ngưỡng 18 | SVD với $k=1$ cho 0 pixel. |
| Đổi sáng cục bộ, ngưỡng 14 | SVD với $k=1$ cho 4.551, với $k=4$ cho 0 pixel. |

Những số liệu này áp dụng cho bộ mô phỏng với tham số đã nêu. Chúng minh họa tác dụng của các hướng nền đã học, chưa phản ánh hiệu quả trên camera thật. Môi trường kiểm thử chặn mở cổng localhost và tiến trình trình duyệt, nên bố cục máy chiếu, camera vật lý và chạy trên Vercel chưa được xác nhận. Dự án vẫn là các tệp tĩnh. Có thể chọn hạng theo mốc năng lượng hoặc kiểm tra nhiều hạng khi đóng băng. Chưa có đề xuất hạng tự động theo chất lượng mặt nạ.

## Tệp bàn giao

| Tệp | Vai trò |
| --- | --- |
| `webcam.mjs`, `webcam.css` | Điều phối nguồn, ba giai đoạn, worker, hạng $k$, đóng băng và hiển thị. |
| `webcam-worker.mjs`, `webcam.test.mjs` | Học nền và kiểm thử toán học. |
| `webcam-capture.mjs`, `webcam-capture.css` | Bộ ảnh nền, lịch sử pixel và minh họa ma trận. |
| `webcam-model.mjs`, `webcam-model.css` | Ma trận, vector cơ sở, hệ số chiếu, nền cộng dồn và minh họa hình học. |
| `webcam-detect.mjs`, `webcam-detect.css` | Kiểm tra pixel, nhiều hạng và đồ thị sai số. |
| `webcam-simulation.mjs`, `webcam-simulation.test.mjs` | Sinh cảnh mô phỏng, mặt nạ chuẩn và kiểm thử thí nghiệm. |
| `webcam-guide.mjs`, `webcam-guide.css` | Tám bước trình chiếu, phím điều khiển, công thức và lời thuyết trình. |
| `index.html`, `app.mjs` | Nạp tài nguyên và mở tab webcam. |
| `Huong-dan-Webcam-SVD-Lab.md` | Hướng dẫn thao tác, công thức và kịch bản thuyết trình. |
