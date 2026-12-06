# Tách nền webcam bằng SVD

## Mục tiêu và giả thiết

Với webcam đặt cố định, mục tiêu là đánh dấu vùng tiền cảnh khi có người hoặc vật di chuyển trước nền đã thu. Một pixel ở cùng tọa độ quan sát gần như cùng một điểm nền qua các khung hình. Vì vậy, nếu nền tĩnh hoặc chỉ biến đổi nhẹ, phần lớn thông tin của chuỗi khung nền nằm trong một không gian con có số chiều nhỏ.

Khi bấm **Thu nền**, người dùng để cảnh trống. Ở cấu hình mặc định, hệ thống dùng 24 khung xám kích thước 160 × 120, mỗi khung trở thành một vectơ 19.200 phần tử. SVD được tính sau mỗi lần thu nền. Các khung đến sau được chiếu lên cùng cơ sở nền.

## Xây dựng mô hình nền

Gọi `d_j` là vectơ khung thứ `j`, `P = H × W` là số pixel và `T` là số khung đã thu. Xếp các khung thành cột của ma trận `D ∈ ℝ^(P×T)`:

```text
D = [d₁ d₂ … d_T] = U Σ Vᵀ
```

Nếu nền hoàn toàn tĩnh và khác 0 thì mọi cột của `D` giống nhau, nên hạng của `D` bằng 1. Với dữ liệu thực, giữ `k` vectơ kỳ dị trái ứng với các giá trị kỳ dị lớn nhất thành `Uₖ`. Đây là cơ sở không gian nền. Năng lượng giữ lại có thể đọc từ tỉ số tổng bình phương các giá trị kỳ dị được giữ trên tổng bình phương toàn bộ phổ.

## Tách tiền cảnh từ khung hình mới

Với khung xám hiện tại `x`, tính:

```text
b = Uₖ(Uₖᵀx)                    nền ước lượng
r = x − b                       phần dư
Mᵢ = 1 nếu |rᵢ| > τ, ngược lại 0  mặt nạ tiền cảnh
```

Hai phép nhân lần lượt tìm tọa độ của khung trong cơ sở nền và dựng lại nền từ các tọa độ đó. Mặt nạ được ghép với khung màu để giữ vùng tiền cảnh và thay nền bằng màu hoặc trong suốt. SVD cung cấp cơ sở nền. Phép chiếu, tính phần dư, ngưỡng hóa và ghép ảnh tạo ra kết quả cuối.

Hạng `k` quá nhỏ có thể giữ lại sai khác của nền trong phần dư. Hạng quá lớn có thể hấp thụ một phần tiền cảnh. Giảm ngưỡng `τ` giúp giữ vật thể có độ tương phản thấp nhưng có thể giữ cả nhiễu. Tăng ngưỡng giảm các đốm nhiễu nhưng có thể làm mất biên hoặc chi tiết mảnh.

## Mở rộng cho khung hình RGB

Ở chế độ RGB, mỗi cột của `D` nối ba kênh theo thứ tự R, G, B. Với 24 khung ở 160 × 120, ma trận có kích thước 57.600 × 24. Hệ thống phân rã ma trận này một lần và chiếu khung mới lên cùng một cơ sở cho cả ba kênh. Mỗi pixel được đánh dấu nếu căn trung bình bình phương của ba phần dư, `sqrt((rR² + rG² + rB²)/3)`, lớn hơn `τ`.

Để kiểm tra ảnh hưởng của màu, dùng cùng video mẫu, hạng, ngưỡng và độ phân giải cho hai chế độ. Tắt ổn định sáng ở cả hai chế độ để đối chiếu ảnh hưởng của màu. Quan sát miếng màu vàng khi vật đi ngang giữa khung, nơi màu vàng có mức xám gần với tường.

## Ổn định độ sáng khi có người ra vào

Webcam có thể tự tăng hoặc giảm phơi sáng khi trong khung có thêm người. Khi đó, ngay cả pixel thuộc nền cố định cũng đổi mức xám. Nếu chiếu trực tiếp, phần dư có thể tăng trên diện rộng và làm mặt nạ giữ nhầm nền.

Mô-đun ước lượng biến đổi cường độ toàn khung `y ≈ a·m + c` trên các mẫu ở cùng tọa độ. `m` là cường độ nền tham chiếu lấy từ trung bình tập khung nền, `y` là cường độ khung mới, `a` là hệ số thay đổi độ tương phản và `c` là độ lệch sáng. Phép khớp đánh giá các mẫu khớp với nền và chỉ nhận hệ số mới khi có đủ mẫu đồng thuận. Khi thiếu mẫu đáng tin, hệ thống giữ hệ số gần nhất.

Khung được quy đổi về mức sáng nền bằng `x = (y − c)/a` trước khi tính phần dư. Để người đi vào ít làm lệch phép chiếu, hệ thống dùng giá trị tham chiếu thay cho các pixel sai khác lớn khi **ước lượng nền**. Phần dư vẫn được tính từ khung thực đã hiệu chỉnh để phát hiện vật thể. Tất cả hiệu chỉnh diễn ra trên khung hình trong trình duyệt. Ở chế độ RGB, các mẫu độ sáng được tính từ cả ba kênh. Cùng hệ số và độ lệch được áp dụng lên R, G và B trước khi tính mặt nạ từ phần dư RGB. Thiết bị camera dùng thiết lập mặc định.

## Kiểm chứng, giới hạn và hình minh họa

| Nội dung | Cách trình bày |
|---|---|
| Kiểm thử tự động | Dữ liệu tổng hợp 160 × 120. Thay đổi độ sáng toàn cảnh và thêm vùng tiền cảnh 70 × 70 vào khung giữa. Với cấu hình kiểm thử, hệ thống đánh dấu đúng 4.900 pixel tiền cảnh và trả 0 pixel tiền cảnh khi vật rời khung. Đây là kiểm thử trên dữ liệu mô phỏng. |
| Thí nghiệm webcam | Cố định máy, để cảnh trống rồi thu nền. Bước vào, đứng yên vài giây và bước ra. Giữ cùng `k` và `τ`, lần lượt bật và tắt **Ổn định độ sáng sau khi thu nền**. Ghi lại mask và mức thay đổi ở vùng nền khi chưa có người, đang có người và sau khi người rời khung. |
| Hình đưa vào báo cáo | Hiển thị cùng một khung theo bốn ô gồm ảnh đầu vào, nền ước lượng, độ lớn phần dư và mặt nạ. Nếu có ảnh thật, thêm một cặp mặt nạ bật/tắt ổn định sáng ở cùng thời điểm. Ghi `k`, `τ` và độ phân giải trong chú thích. |
| Giới hạn | Cần góc máy cố định và nền trống khi thu. Bóng đổ, vật che phần lớn nền, nền chuyển động, cháy sáng và vật có màu xám gần nền đều có thể làm mặt nạ kém chính xác. Camera đổi góc thì cần thu lại nền. |

## Kịch bản nói trong khoảng 2 phút

1. **20 giây.** “Nhóm thu 24 khung hình nền khi chưa có người. Camera cố định nên phần nền lặp lại qua các cột của ma trận.”
2. **30 giây.** “SVD tìm các hướng chính của nền. Giữ `k` hướng đầu, nhóm chiếu khung mới lên không gian đó để dựng nền và lấy phần dư.”
3. **25 giây.** Chỉ vào bốn ô trên web, bước vào khung và thử hai mức ngưỡng để cho thấy ảnh hưởng đến mặt nạ.
4. **30 giây.** “Khi người bước vào, camera có thể đổi phơi sáng. Nhóm so sánh các pixel nền còn thấy với nền tham chiếu rồi đưa khung hình về cùng mức sáng.” Bật hoặc tắt ổn định sáng để đối chiếu phần dư.
5. **15 giây.** “Cách này phát hiện các vùng khác nền đã thu. Bóng đổ và nền bị che quá nhiều vẫn là các trường hợp khó.”

**Liên hệ tài liệu.** Section 4.5 trình bày phân rã giá trị kỳ dị và xấp xỉ hạng thấp. Demo webcam vận dụng cơ sở hạng thấp trên ma trận nhiều khung hình rồi dùng phần dư để tạo mặt nạ.
