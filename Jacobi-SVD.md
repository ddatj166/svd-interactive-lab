# SVD bằng Jacobi một phía

Mỗi phép xoay tác động lên hai cột của ma trận làm việc. Gọi $C$ là
$A/\mathrm{scale}$ hoặc $A^T/\mathrm{scale}$ tùy chiều đầu vào. Ban đầu
$B=C$, $V=I_p$. Khi áp dụng cùng phép xoay $J$ cho $B$ và $V$, hệ
thức $B=CV$ được duy trì (sai khác do làm tròn). Khi các cột của $B$ trực
giao, độ dài của chúng là giá trị kỳ dị trong đơn vị đã co giãn. Mỗi cột khác
không được chuẩn hóa để tìm vectơ kỳ dị trái.

## Mã giả

Chỉ số trong mã giả bắt đầu từ 1. Mã JavaScript bắt đầu từ 0.

```text
Algorithm SVD(A)
 1. B, height, scale, transposed ← PrepareMatrix(A)
 2. p ← NumberOfColumns$B$
 3. V ← IdentityMatrix(p)
 4. if scale ≠ 0 then OneSidedJacobi(B, V)
 5. for j ← 1 to p do
 6.     sigma[j] ← Norm(B[:, j])
 7. end for
 8. order ← StableDescendingOrder(sigma)  // Chung cho sigma, B và V
 9. rank ← NumericalRank(sigma, order, height, scale)
10. for k ← 1 to rank do
11.     j ← order[k]; U[:, k] ← B[:, j] / sigma[j]
12. end for
13. if rank < p then CompleteBasis(U, rank)
14. s ← RestoreSingularValues(sigma, order, scale, rank)
15. return RestoreOrientation(U, V, s, order, rank, transposed)
```

```text
Algorithm OneSidedJacobi(B, V)
 1. repeat at most max(26, 6 × ceil(log₂(p))) sweeps
 2.     changed ← false
 3.     for each column pair (j, k), j < k, in index order do
 4.         a ← column j of B
 5.         b ← column k of B
 6.         alpha ← Dot(a, a)
 7.         beta  ← Dot(b, b)
 8.         gamma ← Dot(a, b)
 9.         if |gamma| ≤ 8ε × sqrt(alpha) × sqrt(beta) then
10.             continue
11.         end if
12.         c, s ← JacobiRotation(alpha, beta, gamma)
            if no rotation then continue
13.         RotateColumns(B, j, k, c, s)
14.         RotateColumns(V, j, k, c, s)
15.         changed ← true
16.     end for
17.     if not changed then return
18. return with the current B and V
```

```text
Algorithm JacobiRotation(alpha, beta, gamma)
1. tau ← (beta − alpha) / (2 × gamma)
2. t ← SignNonzero(tau) / (|tau| + hypot(1, tau))
   if t = 0 then return no rotation
3. c ← 1 / hypot(1, t)
4. s ← c × t
5. return c, s

Algorithm RotateColumns(M, j, k, c, s)
1. for i ← 1 to NumberOfRows(M) do
2.     a ← M[i, j]
3.     b ← M[i, k]
4.     M[i, j] ← c × a − s × b
5.     M[i, k] ← s × a + c × b
6. end for
```

## Phép xoay và ổn định số học

- Với $a'=ca-sb$, $b'=sa+cb$ và $t=s/c$, điều kiện
  $a'^Tb'=0$ cho $t^2+2\tau t-1=0$. Công thức trong mã giả chọn nghiệm
  $|t|\le1$. `SignNonzero(0) = +1` và `Math.hypot(1, tau)` giữ
  dạng ổn định của căn $\sqrt{1+\tau^2}$.
- `prepareMatrix()` xác thực kích thước và từng phần tử hữu hạn. Scale là
  $\max_{i,j}\lvert A_{ij}\rvert$. Chọn chuyển vị nếu ma trận ngang để $p=\min(m,n)$.
  Nếu scale bằng 0, giữ $B=0$ và bỏ qua các lượt xoay.
- `numericalRank()` lấy đoạn đầu của phổ đã sắp giảm dần. Mỗi giá trị giữ lại
  phải lớn hơn $\varepsilon\cdot\mathrm{height}\cdot\sigma_{\max}$ trong đơn
  vị đã co giãn. Tích với scale phải hữu hạn và khác 0. Một tích bằng 0
  khiến phần đuôi phổ bị loại, còn tích vượt miền hữu hạn gây `RangeError`.
- `completeBasis()` thử các trục tọa độ, trừ hình chiếu lên các cột có sẵn
  bằng Gram–Schmidt hai lượt rồi chuẩn hóa ứng viên có chuẩn từ $10^{-8}$.
  Nếu hạng bằng 0, dùng trực tiếp các trục. Các hướng điền thêm có giá trị
  kỳ dị bằng 0 nên đóng góp bằng 0 vào phép tái tạo.
- Nếu phân rã $A^T \approx U'\Sigma V'^T$, trả về
  $A \approx V'\Sigma U'^T$. Giao diện công khai vẫn dùng
  `{ rows, cols, p, s, rank, U, Vt }`. Kích thước rút gọn của `U` là
  $m\times p$, của `Vt` là $p\times n$, cả hai lưu theo hàng.
- Khi một lượt không áp dụng phép xoay, Jacobi dừng. Nếu chạm giới hạn,
  hàm tiếp tục với trạng thái hiện tại và giữ nguyên giao diện. Khi đó
  trực giao của các hướng còn giữ phụ thuộc vào mức hội tụ đã đạt. Việc
  hoàn thiện cơ sở chỉ điền các hướng thiếu, nên không sửa các hướng
  đã lấy từ $B$.

### Bố cục bộ nhớ

Hai mảng `Float64Array` của $B,V$ lưu theo cột trong Jacobi để đọc tuần tự.
Mỗi cặp dùng một lượt duyệt để tính cả ba tích vô hướng. Phép xoay cập nhật
tại chỗ và giữ hai hệ số trong biến vô hướng. Bước sắp xếp
tạo một hoán vị rồi áp dụng khi ghi kết quả. Cách này tránh tạo thêm bản sao
của các ma trận làm việc và tránh cấp mảng theo từng cặp cột.

## Đối chiếu với mã nguồn

| Bước | Hàm trong [src/svd.mjs](src/svd.mjs) | Nhiệm vụ |
| --- | --- | --- |
| SVD 1–3 | `prepareMatrix()`, `svd()` | Xác thực, co giãn, chọn chiều và khởi tạo $V=I_p$ |
| SVD 4 | `oneSidedJacobi()` | Xét cặp cột, kiểm tra trực giao và điều kiện dừng |
| Jacobi 12 | `jacobiTangent()`, `oneSidedJacobi()` | Tính $t$, rồi $c,s$ với `Math.hypot()`, bỏ qua $t=0$ |
| Jacobi 13–14 | `rotateColumns()` | Xoay tại chỗ hai cột của $B$ và hai cột của $V$ |
| SVD 5–7 | `columnNorms()` | Tính độ dài từng cột |
| SVD 8 | `sortSingularTriplets()` | Sắp chỉ số theo chuẩn cột giảm dần |
| SVD 9 | `numericalRank()` | Xét ngưỡng hạng và làm tròn khi khôi phục scale |
| SVD 10–12 | `normalizeColumns()` | Ghi các vectơ kỳ dị trái theo thứ tự đã sắp |
| SVD 13 | `completeBasis()` | Điền các hướng còn thiếu bằng Gram–Schmidt hai lượt |
| SVD 14 | `restoreSingularValues()` | Nhân scale và để phần đuôi bằng 0 |
| SVD 15 | `restoreOrientation()` | Sắp vectơ phải, đóng gói và đổi vai theo chiều đầu vào |

## Kiểm tra trường hợp chạm giới hạn lượt

Ở ma trận $3\times2$ lưu theo hàng
`[-4, -3e-164, 2, -2e-164, 3, -3e-164]`, chuẩn bình phương của cột
cực nhỏ bị làm tròn về 0 trong khi tích chéo vẫn có thể khác 0. Cả hai
phiên bản dùng hết 26 lượt trên ca này. Kết quả có hạng số 1 và sai số tái
tạo tương đối khoảng $9.22\times10^{-17}$. Hướng cực nhỏ bị loại ở bước
xác định hạng. Đây là một ca cụ thể mà giới hạn lượt vẫn cho kết quả hữu
ích. Điểm dừng ở giới hạn nói chung chỉ trả các thừa số đang có.

## Báo cáo so sánh trước và sau refactor

Baseline lấy từ commit `aebf845`, trên Node.js 22.23.4 và Intel Core i7-1165G7.
Đo sai số tái tạo toàn phần bằng $\|A-A_p\|_F/\|A\|_F$ với đầu vào đã được
chia cho giá trị tuyệt đối lớn nhất khi tính chuẩn để tránh tràn và mất số.
Quy ước sai số bằng 0 cho ma trận 0. Sai số trực chuẩn là trị tuyệt đối lớn
nhất của một phần tử của $U^TU-I$ hoặc $V^TV-I$.

### Độ chính xác

Các giá trị trong bảng giống nhau ở hai phiên bản. Phổ luôn không âm và
giảm dần. So sánh từng byte xác nhận cả các thừa số và các ma trận xấp xỉ
$A_k$ trùng nhau trên 15 ca đối chiếu. Điều kiện đúng về mặt toán học cho
giá trị kỳ dị trùng nhau vẫn cho phép đổi dấu vectơ và chọn cơ sở khác
trong cùng không gian con.

| Dữ liệu | Hạng số | Sai số tái tạo | Sai số $U$ | Sai số $V$ | $k$ | Sai số $A_k$ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Vuông $3\times3$ | 3 | 5,40e−16 | 2,22e−16 | 8,88e−16 | 2 | 0,124695 |
| Đứng $3\times2$ | 2 | 2,08e−16 | 2,22e−16 | 2,22e−16 | 1 | 0,5 |
| Ngang $2\times3$ | 2 | 2,60e−16 | 2,22e−16 | 2,22e−16 | 1 | 0,5 |
| Ma trận 0 $3\times4$ | 0 | 0 | 0 | 0 | 2 | 0 |
| Hạng 1 $2\times3$ | 1 | 9,95e−17 | 1,11e−16 | 2,22e−16 | 1 | 9,95e−17 |
| Thiếu hạng $4\times3$ | 2 | 2,51e−16 | 2,22e−16 | 4,44e−16 | 2 | 2,51e−16 |
| Giá trị kỳ dị trùng | 3 | 0 | 0 | 0 | 2 | 0,229416 |
| Giá trị kỳ dị $10^{-14}$ giữ được | 2 | 0 | 0 | 0 | 1 | 1e−14 |
| Giá trị kỳ dị $10^{-20}$ dưới ngưỡng | 1 | 1e−20 | 0 | 0 | 1 | 1e−20 |
| Phần tử cỡ $10^{300}$ | 2 | 1,63e−16 | 2,22e−16 | 2,22e−16 | 1 | 0,5 |
| Phần tử cỡ $10^{-300}$ | 2 | 1,01e−16 | 2,22e−16 | 2,22e−16 | 1 | 0,5 |
| Làm tròn khi khôi phục scale | 1 | 0 | 2,22e−16 | 2,22e−16 | 1 | 0 |
| Ảnh mèo xám $106\times160$ | 106 | 1,56e−14 | 3,02e−14 | 1,75e−15 | 6 | 0,123008 |
| Webcam RGB với khung tạo sẵn $9216\times30$ | 1 | 5,72e−16 | 2,03e−13 | 7,55e−15 | 6 | 5,72e−16 |
| Mô phỏng xám $19200\times30$ | 22 | 2,69e−15 | 3,14e−13 | 7,11e−15 | 6 | 0,045563 |

Ảnh thực lấy từ `assets/cat-gray.png`, đổi về ảnh xám 8 bit và thu về
$106\times160$. Luồng webcam dùng `learnBackground()` và `separateBackground()`
với 30 khung RGB $64\times48$ được tạo cố định. Môi trường kiểm thử
không có thiết bị webcam để thu trực tiếp.

Mô phỏng dùng 30 khung nền $160\times120$ ở kích thước mặc định, rồi kiểm
tra bốn khung khác tại 0, 1,5, 3,75 và 5,5 giây. Với $k=6$ và ngưỡng 18,
nền chiếu và mặt nạ trùng từng byte trước và sau. Số điểm ảnh tiền cảnh
lần lượt là 438, 1.701, 1.814 và 1.815. Cơ sở đọc từ tệp mô phỏng có sẵn
`assets/study-background-v1.bin` cho cùng bốn số này. Ca RGB cho cùng
35 điểm ảnh tiền cảnh. Kết quả chiếu nền chưa làm tròn trùng `project()`.

Kiểm thử hồi quy chạy bằng `node --test tests/*.test.mjs`. Ba ca bổ sung
kiểm tra làm tròn giá trị kỳ dị về 0, giới hạn lượt trên cột cực nhỏ và
lỗi khi giá trị kỳ dị vượt miền hữu hạn.

### Thời gian và bộ nhớ

Đo ảnh bằng `svd()`. Đo RGB và mô phỏng bằng `learnBackground()`, gồm ghép
khung hình, tính nền tham chiếu và SVD. Mỗi phiên bản chạy khởi động hai
lần, sau đó đo bảy cặp xen kẽ thứ tự trước/sau trong cùng tiến trình.
Cột chênh lệch là trung vị của tỉ lệ thời gian trong từng cặp, vì vậy có
thể khác tỉ lệ của hai trung vị riêng.

| Dữ liệu | Trước (ms) | Sau (ms) | Chênh lệch theo cặp | Cấp phát `Float64Array` trong SVD trước và sau (byte) |
| --- | ---: | ---: | ---: | ---: |
| Ảnh mèo xám | 55,88 | 57,18 | +1,2% | 588.512 |
| Học nền webcam RGB | 510,29 | 534,36 | −1,1% | 4.512.288 |
| Học nền mô phỏng | 1.971,74 | 1.811,51 | −7,3% | 9.384.480 |

Thời gian thay đổi đáng kể giữa các lượt trên máy đo, nhất là với mô
phỏng. Phép đo ghép cặp này chưa cho thấy suy giảm nhất quán.

Số byte cấp phát tính theo kích thước các mảng $B,U,V$, thừa số phải
đầu ra và hai vectơ phổ. Ma trận ngang cần thêm một mảng chuyển vị, còn
ca $0<\mathrm{rank}<p$ cần một vectơ ứng viên Gram–Schmidt. Số này chưa
gồm đầu vào, chỉ số hoán vị JavaScript và bộ nhớ của worker ngoài SVD.
Tổng kích thước các mảng đầu ra đo được giống nhau ở hai phiên bản,
lần lượt 226.416 byte cho ảnh, 2.293.008 byte cho RGB và 4.769.040 byte
cho mô phỏng. Hai số của worker gồm cả vectơ nền tham chiếu.
Chênh lệch tức thời của `process.memoryUsage().arrayBuffers` sau khi gọi
hàm là 588.512 byte ở cả hai bản với ảnh. Trung vị trước/sau của worker
RGB là 4.578.816/6.797.856 byte, của worker mô phỏng là
9.530.880/14.146.080 byte. Bộ đếm này gồm các mảng trung gian của worker
đang chờ thu gom và phụ thuộc thời điểm GC. Số đo mô phỏng có lượt về 0
ở cả hai phiên bản, nên không dùng nó làm số đo đỉnh bộ nhớ.

## File thay đổi

| File | Nội dung |
| --- | --- |
| [src/svd.mjs](src/svd.mjs) | Luồng SVD theo mã giả và chú thích tiếng Việt |
| [tests/math.test.mjs](tests/math.test.mjs) | Ba ca hồi quy số học |
| [Jacobi-SVD.md](Jacobi-SVD.md) | Mã giả, công thức, bảng đối chiếu và báo cáo trước/sau |
