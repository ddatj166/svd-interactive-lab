# Thin SVD bằng Jacobi Eigenvalue

## Từ trị riêng đến SVD

Với $A$ kích thước $m×n$, đặt $h=\max(m,n)$ và $p=\min(m,n)$.
Nếu $A^TA v_i=\lambda_i v_i$ và các $v_i$ trực chuẩn thì
$(Av_i)^T(Av_j)=\lambda_j v_i^Tv_j$. Vì vậy các ảnh khác 0 vuông góc
và có độ dài $\sigma_i=\sqrt{\lambda_i}$. Chia mỗi ảnh cho độ dài của nó
ta được $u_i$, từ đó $A=U\Sigma V^T$. Khi có trị riêng lặp, nhiều cơ sở
trực chuẩn của cùng không gian riêng đều hợp lệ.

Ta tính trên $X=A/d$ với $d=\max |a_{ij}|$ để tránh bình phương số lớn.
Nếu $m<n$, lấy $X=A^T/d$ để chỉ chéo hóa ma trận $p×p$.
Khi đó $X=Q\Sigma_X W^T$ cho $A=W(d\Sigma_X)Q^T$.

## Mã giả và thứ tự thực hiện

```text
SVD(A):
  Kiểm tra kích thước dương, số phần tử và tính hữu hạn
  d ← max |Aij|, X ← ma trận cao đã chuẩn hóa (nếu d = 0 thì X = 0)
  Với j ≤ k: G[j,k] ← G[k,j] ← tích vô hướng có bù sai số của X[:,j], X[:,k]
  λ, W ← Jacobi(G)
  order ← chỉ số sắp λ giảm dần, dùng chung cho các cột W
  δ ← ε · h · max(λ)
  Nếu min(λ) < −δ: báo lỗi Gram
  s ← p số 0, r ← 0
  Với j trong order:
    Nếu λ[j] ≤ δ: dừng
    σ ← √λ[j]
    Nếu dσ tràn: báo lỗi. Nếu dσ làm tròn thành 0: dừng
    q ← X W[:,j] / σ
    q ← trực chuẩn hóa với r cột Q đã nhận
    Q[:,r] ← q, s[r] ← dσ, r ← r + 1
  Bổ sung các cột Q đến p bằng các trục tọa độ độc lập
  W ← W[:,order]
  Trả U=Q, s, Vᵀ=Wᵀ nếu m ≥ n, ngược lại U=W, s, Vᵀ=Qᵀ

Jacobi(G):
  W ← Iₚ, ε ← Number.EPSILON, f ← ε² max |Gii|
  Lặp tối đa max(30, 6 ceil(log₂ p)) lượt:
    Với mỗi j < k:
      a ← Gjj, b ← Gkk, g ← Gjk
      Nếu |g| ≤ max(f, ε √|a| √|b|): bỏ qua
      τ ← (b − a)/(2g)
      t ← sign₊(τ) / (|τ| + hypot(1, τ)), với sign₊(0) = 1
      c ← 1 / hypot(1,t), s ← ct
      Gjj ← a − tg, Gkk ← b + tg, Gjk ← Gkj ← 0
      Với i khác j,k:
        (Gji,Gki) ← (c Gji − s Gki, s Gji + c Gki) từ cùng cặp cũ
        Gij ← Gji, Gik ← Gki
      (W[:,j],W[:,k]) ← (c W[:,j] − s W[:,k], s W[:,j] + c W[:,k])
    Nếu cả lượt không xoay: trả diag(G), W
  Báo lỗi không hội tụ

Trực chuẩn hóa(q):
  Hai lượt: với từng cột u đã nhận, q ← q − u(uᵀq)
  Nếu ‖q‖ ≤ √ε: thử trục kế tiếp khi bổ sung cơ sở, báo lỗi nếu λ > δ
  Ngược lại trả q / ‖q‖
```

## Vì sao xoay được?

Trên hai chỉ số $j,k$, chọn $J=\begin{pmatrix}c&s\\-s&c\end{pmatrix}$.
Phần tử ngoài đường chéo mới của $J^TGJ$ bằng
$g(c^2-s^2)+(a-b)cs$. Đặt $t=s/c$, cho biểu thức đó bằng 0
thu được $t^2+2\tau t-1=0$. Công thức trong mã giả chọn nghiệm
$|t|\le1$ và tránh trừ hai số gần bằng nhau. Các phép xoay sau có thể
làm phần tử này khác 0 trở lại nên phải quét nhiều lượt.
Luôn có $G=W^TG_0W$ do cập nhật đồng thời $W\leftarrow WJ$.
Khi G gần chéo, các cột W là các vectơ riêng gần đúng của Gram ban đầu.

## Đối chiếu với mã nguồn

| Bước | Vị trí | Kết quả |
|---|---|---|
| Kiểm tra, chuẩn hóa và chọn chiều | [prepareMatrix](src/svd.mjs) | X lưu theo cột, ghi nhớ d và chiều ban đầu |
| Tạo Gram | [gramMatrix](src/svd.mjs) | Tích vô hướng dùng tổng Kahan, ghi đối xứng theo hàng |
| Tìm trị riêng | [jacobiEigenvalue](src/jacobi-eigenvalue.mjs) | G được chéo hóa tại chỗ, W lưu theo cột |
| Sắp phổ và xác định hạng | [svd](src/svd.mjs) | Chỉ số chung cho λ và W, không chia cho σ bằng 0 |
| Tạo Q | [appendColumn và completeBasis](src/svd.mjs) | Trực chuẩn hóa cả cột có tín hiệu và cột bổ sung |
| Trả đúng chiều | [restoreOrientation](src/svd.mjs) | U kích thước m × p, s dài p, Vt kích thước p × n |
| Dùng kết quả | [low-rank.mjs](src/low-rank.mjs) | Dựng ảnh, chiếu và tính thống kê phổ |

Giao diện `svd(data, rows, cols)` nhận dữ liệu theo hàng và trả
`{rows, cols, p, s, rank, U, Vt}`. Các mảng số trả về có kiểu Float64Array.
Với ma trận 0, hạng bằng 0 và hai cơ sở dùng các trục tọa độ.
Hàm expandBasis chỉ mở rộng khi gọi riêng. Webcam luôn dùng dạng rút gọn.

### Hai đường xử lý

- [Worker ảnh](src/compression/images-worker.mjs) tách một kênh xám hoặc ba kênh RGB.
  Bước prepare phân rã từng kênh và lưu đường sai số. Bước render dùng lại
  các thừa số khi đổi k. Ảnh dựng là $A_k=\sum_{i=1}^k\sigma_i u_i v_i^T$.
  Số hệ số mỗi kênh là $k(m+n+1)$, chưa quy đổi sang dung lượng tệp ảnh.
- [Worker webcam](src/webcam/webcam-worker.mjs) ghép các vectơ khung hình
  thành cột, giữ nguyên mức sáng gốc khi học. Mặc định thu 30 mẫu trong
  khoảng 5 giây. Sau khi học, mỗi khung chỉ cần tính hệ số chiếu và cộng
  các hướng để lấy $b=U_k(U_k^Tx)$, rồi xét phần dư với ngưỡng.
  Khi bật ổn định sáng, Worker hiệu chỉnh ánh sáng trước khi chiếu.
  Các phép chiếu nhiều hạng dùng chung hệ số.
- [Mô phỏng](src/webcam/webcam-simulation.mjs) nạp trực tiếp
  [cơ sở đã tính](assets/study-background-v1.bin). Tên v1 chỉ phiên bản định dạng.
  Đã tạo lại toàn bộ nội dung bằng thuật toán mới từ 30 khung 160 × 120.
  Hai lần tạo liên tiếp cùng cho 4.769.060 byte và SHA-256
  `aebe8a8aed54c8b899d52c2f96d349eb182d5be3873af22d1d70c76c3e5077a4`.

## Chi phí và giới hạn số học

Tạo Gram và nhân XW tốn $O(hp^2)$. Mỗi lượt Jacobi xét $p(p-1)/2$
cặp và mỗi phép xoay tốn $O(p)$. Với L lượt, chi phí thường là
$O(hp^2+Lp^3)$, kể cả trực chuẩn hóa. Khi bổ sung cơ sở, mỗi trục
thử thêm tốn tối đa $O(hp)$. Vì các cột trước trực chuẩn, mỗi trục
bị bỏ có gần như toàn bộ hình chiếu nằm trong không gian p chiều cuối,
nên số trục bị bỏ cũng là $O(p)$.
Bộ nhớ $O(hp+p^2)$, không tạo ma trận vuông theo số pixel.
Nền 19.200 × 30 chỉ cần Gram 30 × 30. Sau khi học, phép chiếu một khung
lên k hướng tốn $O(hk)$ nếu chỉ tính k hệ số.

Trên phần phổ khác 0, số điều kiện của Gram bằng bình phương số điều kiện
của X. Chuẩn hóa giúp hạn chế tràn số và tổng Kahan giảm sai số tích lũy,
nhưng không khôi phục được thông tin mất khi bình phương. Với ε là độ chính
xác máy, ngưỡng $\delta=\varepsilon h\lambda_{max}$ là quy tắc thực hành
theo chiều dài tích vô hướng. Nó tương ứng với việc bỏ các σ có tỉ lệ
so với σ lớn nhất không vượt $\sqrt{\varepsilon h}$. Trị riêng âm dưới
$-\delta$ gây lỗi. Trong vùng bất định, các hướng được coi là có σ bằng 0.
Nếu dσ làm tròn về 0 thì hạng cũng giảm. Nếu dσ vượt miền hữu hạn hoặc
Jacobi hết lượt, Worker báo lỗi qua giao diện.

Ví dụ đã đo với $A=\operatorname{diag}(1,10^{-10})$, bản một phía cho
hạng 2, bản Gram cho hạng 1. Sai số tái tạo tuyệt đối là $10^{-10}$.
Do đó sai số tính từ đuôi phổ đã cắt có thể nhỏ hơn sai số so với dữ liệu gốc.
Tái trực chuẩn hóa giúp phép chiếu ổn định, không phục hồi được hướng đã bỏ.

## Kiểm thử và so sánh thực nghiệm

Mốc cũ là commit 4765c0d (One-sided Jacobi). Trước khi sửa đạt 24/24.
Bản mới đạt 27/27. Ba ca dành cho chức năng ảnh đã gỡ được thay bằng
ba ca kiểm tra năng lượng, tái sử dụng SVD màu và cửa sổ ma trận.
Bổ sung ba ca toán học kiểm tra trực tiếp phép xoay, giới hạn lượt,
thang đo từ 1e−250 đến 1e250, ma trận đơn vị và phổ gần trùng hoặc rất nhỏ.
Bộ kiểm thử còn kiểm tra ví dụ §4.5.2, ma trận cao, ngang, thiếu hạng,
ma trận 0, sai số Eckart–Young, phép chiếu, Worker và mô phỏng.

Thử bổ sung 300 ma trận tích hai thừa số ngẫu nhiên với kích thước
từ 1 × 1 đến tối đa 31 × 39, hạt giống 234. Hạng khớp cả 300 ca.
Sai số tái tạo tương đối lớn nhất là 1,86e−14 (làm tròn lên),
độ lệch lớn nhất từng phần tử của hai ma trận kiểm tra trực chuẩn dưới 9,8e−15.

### Phương pháp đo

Node.js 22.23.4, mỗi trường hợp chạy trong tiến trình riêng, làm nóng
một lần rồi lấy trung vị 5 lần, gọi GC trước mỗi lần đo. RSS đỉnh gồm
cả môi trường Node, đo đến hết lần chạy tính giờ cuối. Thời gian phụ thuộc
tải máy. Ảnh cat-gray.png và cat-color.png được đổi về RGB 192 × 128 bằng
nội suy song tuyến tính Pillow 12.3, lấy xám theo 0,299R + 0,587G + 0,114B.
Đo riêng SVD, RGB tính cả ba kênh. Với webcam, đo learnBackground trên
30 khung studyFrame đã sinh sẵn, không tính thời gian vẽ cảnh hoặc chờ camera.

| Dữ liệu | Hạng cũ → mới | Thời gian cũ → mới (ms) | RSS cũ → mới (MiB) | PSNR tại k=20 (dB) cũ → mới |
|---|---:|---:|---:|---:|
| Xám | 128 → 128 | 89,77 → 162,65 | 76,26 → 78,29 | 32,1102 → 32,1102 |
| RGB | 128 → 128 mỗi kênh | 274,26 → 390,01 | 77,40 → 79,42 | 32,0546 → 32,0546 |
| Học nền | 22 → 22 | 1120,15 → 1027,88 | 105,77 → 106,71 | — |

PSNR dùng mức đỉnh 255, tính trên ảnh dựng số thực trước khi cắt và làm tròn.
Bản mới chậm hơn trên hai ảnh thử. Thời gian học nền giảm trong phép đo này.

| Dữ liệu | Sai số tái tạo cũ → mới | Độ lệch U cũ → mới | Độ lệch V cũ → mới | Chênh lệch phổ |
|---|---:|---:|---:|---:|
| Xám | 2,19e−14 → 3,68e−14 | 2,71e−13 → 2,72e−13 | 4,07e−14 → 6,80e−15 | 1,40e−14 |
| RGB | 2,30e−14 → 4,01e−14 | 2,81e−13 → 2,66e−13 | 3,92e−14 → 7,00e−15 | 1,33e−14 |
| Nền | 2,70e−15 → 6,78e−14 | 8,85e−13 → 5,44e−13 | 2,75e−14 → 2,24e−14 | 2,78e−14 |

Sai số tái tạo dùng $\|A-U\Sigma V^T\|_F/\|A\|_F$.
Độ lệch dùng $\|Q^TQ-I\|_F$. Chênh lệch phổ dùng
$\|s_{mới}-s_{cũ}\|_2/\|s_{cũ}\|_2$. RGB lấy kênh có sai số lớn nhất
riêng cho từng chỉ tiêu. Không so dấu của từng vectơ riêng.

Ở giây 3,75 với ngưỡng 18, hai bản có cùng số pixel tiền cảnh và
cùng 12 ký tự đầu của SHA-256 mặt nạ tại từng k. IoU là tỉ lệ diện tích
giao trên hợp với mặt nạ chuẩn của người trong cảnh.

| k | Pixel tiền cảnh | IoU |
|---:|---:|---:|
| 1 | 6.351 | 22,57% |
| 4 | 2.446 | 58,08% |
| 22 | 1.438 | 97,96% |

Đây là một khung mô phỏng, không suy rộng sang mọi cảnh hay camera thật.

## Chạy và kiểm tra

Tại thư mục svd-lab, dùng các lệnh độc lập sau.

```bash
python3 run.py
node --test tests/*.test.mjs
node scripts/save-study-background.mjs
```

Lệnh đầu mở http://localhost:8765/. Lệnh cuối chỉ cần khi đổi cảnh,
kích thước, số mẫu hoặc thuật toán. Trang tĩnh dùng mô-đun JavaScript và
Web Worker, không cần Node hay Python trên máy chủ triển khai.

### Kiểm tra giao diện

Firefox 162 ở chế độ headless tải thành công 65/65 yêu cầu HTTP, không ghi
nhận lỗi console. Đã thử chuyển tab, năm ảnh mẫu, xám và RGB, phím mũi tên,
thanh k, ma trận, biểu đồ, đặt lại và mô phỏng. Đổi k không gọi lại prepare.
Dữ liệu tệp và sự kiện dán được đưa vào bằng DataTransfer giả lập.
Camera giả lập thu và học 30 khung trong 5,89 giây, thử đổi hạng, ngưỡng,
ổn định sáng và dừng. Worker nhận một lần load-study, một lần learn và 26
lần separate. Chưa kiểm tra camera vật lý, hộp chọn tệp và clipboard
của hệ điều hành hay triển khai trực tiếp lên Vercel.
