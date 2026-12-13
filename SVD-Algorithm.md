# Phân rã SVD rút gọn bằng NumPy

## Mã giả

```text
SVD(A):
    Kiểm tra A là ma trận thực hữu hạn, kích thước m × n
    p ← min(m, n), h ← max(m, n), d ← max |Aᵢⱼ|
    Nếu d = 0, trả hai cơ sở tọa độ rút gọn và p số 0
    X ← A/d nếu m ≥ n, ngược lại X ← Aᵀ/d
    B ← XᵀX
    λ, V ← eigh(B)
    Đảo thứ tự λ và các cột V để λ giảm dần
    δ ← ε h λ₁
    Báo lỗi nếu có λᵢ < −δ
    r ← số λᵢ > δ
    s ← d √λ trên r vị trí đầu, các vị trí còn lại bằng 0
    U ← ma trận 0 kích thước h × p
    Với i = 1,…,r: U[:, i] ← X V[:, i] / √λᵢ
    Trực chuẩn hóa và bổ sung đến p cột bằng QR rút gọn, căn chỉnh dấu
    Nếu đã chuyển vị, trả V, s, Uᵀ
    Trả U, s, Vᵀ
```

## Từ bài toán trị riêng đến SVD

Với $A$ thực kích thước $m\times n$, đặt $p=\min(m,n)$ và $h=\max(m,n)$.
Ta tìm các ma trận có cột trực chuẩn $U,V$ và các giá trị kỳ dị
$\sigma_1\ge\ldots\ge\sigma_p\ge 0$ sao cho

$$A=U\operatorname{diag}(\sigma)V^T.$$

Trước hết xét $m\ge n$. Ma trận Gram $B=A^TA$ đối xứng và nửa xác định
dương vì $x^TBx=\|Ax\|_2^2$. Ta chọn một cơ sở trực chuẩn gồm các vectơ
riêng $v_i$ của $B$. Khi đó

$$(Av_i)^T(Av_j)=v_i^TBv_j=\lambda_j v_i^Tv_j.$$

Hai ảnh của hai vectơ riêng khác nhau trong cơ sở này vuông góc với nhau.
Đặt $i=j$ cho ta $\|Av_i\|_2^2=\lambda_i$. Do đó, với $\lambda_i>0$,

$$\sigma_i=\sqrt{\lambda_i},\qquad u_i=Av_i/\sigma_i.$$

Từ $Av_i=\sigma_i u_i$ cho mọi $i$ suy ra $AV=U\Sigma$ rồi $A=U\Sigma V^T$.
Nếu $\lambda_i=0$ thì $Av_i=0$, nên có thể chọn thêm một vectơ đơn vị
vuông góc với các cột đã giữ. Khi có trị riêng trùng nhau, nhiều cơ sở
trực chuẩn đều cho cùng một phép tái tạo.

### Ví dụ §4.5.2

$$A=\begin{pmatrix}2&-1\\1&1\\-1&2\end{pmatrix},\qquad
A^TA=\begin{pmatrix}6&-3\\-3&6\end{pmatrix}.$$

Trị riêng theo thứ tự giảm dần là $9,3$, nên $\sigma=(3,\sqrt3)$.
Xấp xỉ hạng một giữ $9/(9+3)=75\%$ năng lượng. Cả sai số Frobenius
và sai số chuẩn phổ đều bằng $\sqrt3$.

## Đối chiếu với Python

Trong [svd.py](src/python/svd.py), hàm `svd(A)` trả về
`U, sigma, VT` có kích thước $(m,p)$, $(p,)$ và $(p,n)$.
Thuật toán lưu đường chéo dưới dạng vectơ. Số phần tử khác 0 trong
`sigma` là hạng số sau khi khôi phục thang đo.

1. Chuyển dữ liệu sang số thực 64 bit, kiểm tra kích thước và tính hữu hạn.
   Với ma trận 0, chọn các trục tọa độ và đặt mọi giá trị kỳ dị bằng 0.
2. Chia cho $d=\max|A_{ij}|$ để hạn chế tràn số khi lập Gram. Với ma trận
   ngang, đặt $X=A^T/d$ để Gram chỉ có $p$ hàng. Khi đó Gram bằng $AA^T/d^2$.
3. `np.linalg.eigh(X.T @ X)` giải bài toán trị riêng đối xứng, trả trị
   riêng tăng dần cùng các vectơ riêng ở từng cột. Đảo cả mảng trị riêng
   và thứ tự cột để những hướng quan trọng nhất đứng đầu.
4. Lấy căn bậc hai các trị riêng vượt ngưỡng. Phép nhân
   `(X @ V[:, :rank]) / roots` tính đồng thời tất cả các cột $u_i$ có
   tín hiệu. Tính trên $X$ trước khi phục hồi thang đo tránh chia cho một
   giá trị kỳ dị rất nhỏ trong đơn vị gốc.
5. Đặt các cột còn thiếu bằng 0 rồi dùng `np.linalg.qr(..., mode="reduced")`
   trên ma trận $h\times p$. QR ổn định tính trực chuẩn của các cột đầu
   và bổ sung vừa đủ $p$ cột. Vì dấu của từng cột QR có thể đảo, nhân lại
   dấu theo đường chéo của $R$. Các cột bổ sung có hệ số bằng 0.
6. Với $m<n$, từ $A^T/d=U_X\Sigma_XV_X^T$ suy ra
   $A=V_X(d\Sigma_X)U_X^T$. Vì thế đổi vai hai hệ vectơ ở đầu ra.

## Xấp xỉ hạng thấp và ứng dụng

Trong [low_rank.py](src/python/low_rank.py), `reconstruct` tính
$A_k=(U_k\Sigma_k)V_k^T$ bằng cách nhân từng cột của $U_k$ với giá trị
kỳ dị tương ứng. Ảnh xám dùng một phân rã, ảnh RGB dùng ba phân rã độc lập.
Đổi $k$ chỉ cần dựng lại ảnh. Mỗi kênh cần $k(m+n+1)$ hệ số.
Tỷ lệ số hệ số lưu trên $mn$ khác với tỷ lệ dung lượng tệp sau mã hóa.

Theo định lý Eckart–Young, các sai số tối ưu cho hạng tối đa $k$ là

$$\|A-A_k\|_F=\sqrt{\sum_{i>k}\sigma_i^2},\qquad
\|A-A_k\|_2=\sigma_{k+1},$$

với quy ước $\sigma_{p+1}=0$. Năng lượng giữ lại là
$E_k=\sum_{i\le k}\sigma_i^2/\sum_i\sigma_i^2$. Hàm `spectrum_stats`
chuẩn hóa phổ trước khi lấy bình phương. Với ma trận 0, tỷ lệ năng lượng
không xác định và cả hai sai số đều bằng 0.

Khi học nền, mỗi khung phòng trống tạo một cột của $D$. Phép chiếu
`project` dùng các cột có giá trị kỳ dị dương, lấy
$b=U_k(U_k^Tx)$ làm nền của khung mới $x$. Cơ sở giữ nguyên nhưng các
hệ số $U_k^Tx$ thay đổi theo từng khung. Khi chỉ dùng mức xám, điểm ảnh
thuộc tiền cảnh nếu $|x_i-b_i|>\tau$. Ở chế độ RGB, so ngưỡng với căn
trung bình bình phương chênh lệch ba kênh. Khi bật ổn định sáng, chương
trình hiệu chỉnh khung và giảm ảnh hưởng của điểm ngoại lai trước khi chiếu.

## Chi phí và giới hạn số học

Lập Gram, nhân $XV$ và QR rút gọn tốn $O(hp^2)$ phép tính. Giải trị
riêng tốn $O(p^3)$. Tổng bộ nhớ theo bậc là $O(hp+p^2)$. Với nền
$19\,200\times30$, Gram chỉ có $30\times30$ phần tử. Ba thừa số
rút gọn chiếm 4.615.440 byte ở độ chính xác 64 bit, chưa kể vùng nhớ
tạm và môi trường Python. Dựng ảnh tốn $O(mnk)$ mỗi kênh, chiếu một
vectơ lên $k$ hướng tốn $O(mk)$.

Trên phần phổ dương, số điều kiện của Gram bằng bình phương số điều kiện
của $X$. Chọn $\delta=\varepsilon h\lambda_1$ theo độ chính xác máy
và chiều dài tích vô hướng. Giá trị dưới $-\delta$ báo lỗi. Các trị riêng
trong $[-\delta,\delta]$ bị coi là 0. Một hướng có
$\sigma_i/\sigma_1\le\sqrt{\varepsilon h}$ có thể biến mất. Chẳng hạn,
$\operatorname{diag}(1,10^{-10})$ cho hạng số 1. Sai số đo trực tiếp là
$10^{-10}$ dù phần đuôi của phổ đã cắt bằng 0. QR giúp duy trì tính
trực chuẩn, còn thông tin đã mất khi lập Gram vẫn bị mất. Khi nhân lại
với $d$, giá trị quá nhỏ có thể làm tròn về 0 và tràn số sẽ gây lỗi.

## Kiểm thử toán học

Chạy `PYTHONPATH=src/python python3 -m unittest discover -s tests -p test_math.py -v`.
Bộ [test_math.py](tests/test_math.py) đối chiếu phổ với NumPy, kiểm tra
kích thước, hạng, tính trực chuẩn, sai số tái tạo, công thức Eckart–Young,
phép chiếu, dữ liệu lỗi và cơ sở nền cao. Đối chiếu qua tích ma trận
cho phép hai cơ sở tương đương khác dấu hoặc khác hướng trong cùng một
không gian riêng.
## Đo đối chiếu trên cùng dữ liệu

Đo cục bộ bằng Node.js v22.23.4 (commit `18e026d`) và Python 3.15.2 với NumPy 2.5.5 (BLAS giới hạn một luồng). Số đo này chỉ phản ánh hai tiến trình chạy trực tiếp trên máy. Khi chạy trong trình duyệt còn có chi phí tải Pyodide, khởi tạo WebAssembly, truyền dữ liệu và vẽ giao diện.

Ảnh xám Người quay phim cắt vùng 333 × 333 tại (23, 44) rồi thu về 192 × 192. Ảnh màu Mèo thu về 192 × 128, phân rã riêng cả ba kênh. Pillow nội suy song tuyến tính cho cả hai. Hai phiên bản nhận cùng các mảng RGBA. Với webcam, cả hai học từ 30 khung trống 160 × 120 của cảnh mô phỏng.

Mỗi phép đo khởi động một lần trước khi lấy trung vị, dọn bộ nhớ trước từng lần tính giờ. Đo 5 lần cho chuẩn bị dữ liệu, phân rã và học nền, 21 lần cho tái tạo và đổi hạng, 51 lần cho tách nền. Thời gian nạp mô-đun lấy từ một lần nhập đầu tiên trong mỗi tiến trình, có tính cả NumPy phía Python. Mức RSS đỉnh gồm cả tiến trình, bộ dữ liệu, kết quả và bộ nhớ tạm. Hai môi trường có cách quản lý bộ nhớ khác nhau.

| Phép đo | JavaScript | Python native |
|---|---:|---:|
| Nạp các mô-đun tính toán (ms) | 6,609 | 93,043 |
| SVD xám (ms) | 452,585 | 9,043 |
| SVD RGB, tổng ba kênh (ms) | 377,384 | 17,066 |
| Chuẩn bị ảnh xám gồm SVD (ms) | 499,214 | 10,658 |
| Chuẩn bị ảnh RGB gồm SVD (ms) | 369,395 | 21,090 |
| Tái tạo xám, k = 20 (ms) | 1,133 | 0,282 |
| Tái tạo RGB, k = 20 (ms) | 2,419 | 0,656 |
| Đổi k từ 10 đến 30, xám (ms/lần) | 7,705 | 4,920 |
| Đổi k từ 10 đến 30, RGB (ms/lần) | 8,946 | 8,972 |
| Học nền từ các vectơ có sẵn (ms) | 188,086 | 139,115 |
| Tách một khung xám (ms) | 3,436 | 0,618 |
| Tách một khung xám có ổn định sáng (ms) | 7,424 | 1,827 |
| RSS đỉnh (MiB) | 168,336 | 82,652 |

Đổi k gồm tạo ba ảnh, ảnh xem trước thành phần, chỉ số và cửa sổ ma trận trên các thừa số đã lưu. Thời gian tách khung gồm chuyển RGBA sang xám, dùng k = 8 và ngưỡng 18. Khi đo riêng ổn định sáng, mỗi lần bắt đầu từ hệ số sáng mặc định.

### Sai số và chất lượng

Sai số tái tạo là $\|A-U\operatorname{diag}(\sigma)V^T\|_F/\|A\|_F$. Độ lệch trực chuẩn lấy giá trị lớn hơn giữa $\|U^TU-I\|_F$ và $\|V^TV-I\|_F$. Với RGB, lấy sai số lớn nhất trong ba kênh.

| Dữ liệu | Tái tạo JS | Tái tạo Python | Trực chuẩn JS | Trực chuẩn Python |
|---|---:|---:|---:|---:|
| Xám | 2,41e-13 | 3,11e-12 | 5,62e-13 | 2,58e-14 |
| RGB | 4,01e-14 | 9,37e-13 | 2,66e-13 | 1,95e-14 |
| Nền | 6,78e-14 | 1,60e-13 | 6,81e-13 | 3,65e-14 |

Ở k = 20, hai ảnh dựng xám trùng từng byte, MSE 90,272 và PSNR 28,575 dB.
Ở k = 20, hai ảnh dựng RGB trùng từng byte, MSE 40,554 và PSNR 32,050 dB.

Với 100 khung lấy cách nhau 0,1 giây từ giây 0 đến 9,9, ngưỡng 18 và tắt ổn định sáng, tính IoU bằng tổng số điểm giao chia cho tổng số điểm hợp giữa mặt nạ dự đoán và mặt nạ chuẩn. Cột cuối đếm các vị trí mà hai phiên bản gán nhãn khác nhau trên cả chu kỳ.

| k | IoU JS (%) | IoU Python (%) | Số nhãn khác nhau |
|---:|---:|---:|---:|
| 1 | 19,103 | 19,103 | 0 |
| 4 | 47,257 | 47,257 | 0 |
| 8 | 63,643 | 63,643 | 0 |
| 22 | 71,832 | 71,832 | 0 |

### Phạm vi kiểm chứng trình duyệt

Môi trường thực thi chặn tạo socket nên `python3 run.py --no-browser` trả `Operation not permitted` khi mở cổng. Truy vấn tên CDN từ shell cũng thất bại. Chưa đo thời gian tải Pyodide, chi phí truyền mảng, FPS hoặc RSS trong trình duyệt. Chưa kiểm chứng camera vật lý hay một lượt triển khai Vercel.
