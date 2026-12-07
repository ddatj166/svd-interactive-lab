# Tổng hợp để tạo bài thuyết trình SVD
## Hai ứng dụng trên web: Nén ảnh và tách nền Webcam

**Thông điệp chính:** SVD tìm các thành phần quan trọng của dữ liệu. Trong nén ảnh, ta giữ các thành phần mạnh để dựng lại ảnh bằng ít hệ số hơn. Trong webcam, ta học các hướng đặc trưng của nền, rồi dùng phần dư sau phép chiếu để tìm những vùng có thể là tiền cảnh.

**Phạm vi:** Hai tab **Nén ảnh** và **Webcam**. Phần trình bày nên ưu tiên các thao tác thấy được trên giao diện. Các tính năng trong chế độ **Khám phá** là nội dung bổ sung khi có thời gian hoặc khi được hỏi.

## 1. Tab Nén ảnh

### Tính năng hiện có

| Nhóm | Nội dung |
| --- | --- |
| Nguồn ảnh | Chọn ảnh mẫu, tải ảnh cá nhân hoặc dán từ clipboard bằng nút trên web hay Ctrl+V. Có chế độ ảnh xám và RGB. |
| Điều khiển hạng | Kéo thanh $k$ hoặc bấm ←/→ để đổi từng hạng. Trong **Khám phá** có thể nhập $k$ hoặc chọn theo tỷ lệ năng lượng giữ lại. |
| Kết quả trực quan | Xem cạnh nhau ảnh gốc, ảnh dựng lại và ảnh phần mất $A-A_k$. Vùng sáng hơn trong ảnh phần mất mặc định thể hiện sai khác lớn hơn. Độ sáng phần dư được khuếch đại để dễ quan sát. |
| Biểu đồ và chỉ số | Phổ giá trị kỳ dị phân biệt phần giữ lại và phần bị loại bỏ. Công thức và năng lượng giữ lại cập nhật theo $k$. Có số hệ số cần lưu, tỷ lệ giảm hệ số, sai số Frobenius, MSE và PSNR. |
| Xem sâu và xuất ảnh | Xem từng thành phần hạng 1 theo nhóm, lát cắt các ma trận, phổ năng lượng tích lũy, đường MSE và số hệ số theo $k$. Có chế độ kéo vạch so sánh ảnh gốc và ảnh dựng lại, cùng nút tải PNG. |

### Kiến thức nên nói

- Ảnh xám là một ma trận $A\in\mathbb R^{H\times W}$, mỗi phần tử là độ sáng của một pixel. Với RGB, ứng dụng phân rã riêng các ma trận R, G và B.
- SVD viết ảnh thành tổng các thành phần hạng 1. Giữ $k$ giá trị kỳ dị lớn nhất cho bản dựng gần ảnh gốc nhất theo chuẩn Frobenius trong các ma trận có hạng không quá $k$.

$$
A=U\Sigma V^\top=\sum_{i=1}^{p}\sigma_i u_i v_i^\top,\qquad
A_k=\sum_{i=1}^{k}\sigma_i u_i v_i^\top,\qquad p=\min(H,W).
$$

- Khi tăng $k$, năng lượng giữ lại $\sum_{i\le k}\sigma_i^2/\sum_i\sigma_i^2$ tăng hoặc giữ nguyên. Sai số trước khi làm tròn pixel giảm hoặc giữ nguyên, với $\|A-A_k\|_F^2=\sum_{i>k}\sigma_i^2$.
- Lưu trực tiếp cần $HW$ giá trị mỗi kênh. Lưu ba thành phần SVD rút gọn cần $k(H+W+1)$ hệ số. Ví dụ, ảnh xám $200\times200$, $k=20$ cần $8.020$ hệ số thay vì $40.000$, tương đương giảm khoảng $80\%$ về **số hệ số**. Kích thước PNG thực tế còn phụ thuộc bộ mã hóa và cách lưu dữ liệu. Ảnh dựng lại vẫn có kích thước $H\times W$ pixel.

### Demo nên làm

1. Chọn ảnh mẫu có chi tiết và giữ cùng một ảnh suốt phần demo.
2. Hạ $k$ xuống thấp, chẳng hạn $k=2$. Chỉ vào những cột được giữ, ảnh dựng lại và các vùng sáng trên ảnh phần mất.
3. Tăng lên khoảng $k=15$–$25$, tùy ảnh. Chỉ ra chi tiết quay lại, năng lượng giữ lại tăng và số hệ số cũng tăng.
4. Nếu có thời gian, mở một thành phần hạng 1 để nối công thức $\sigma_i u_i v_i^\top$ với hình trên màn hình.

**Kết luận nên nhấn:** Chọn $k$ là cân bằng giữa số hệ số cần lưu và mức sai số hoặc độ rõ chấp nhận được. Dùng một phép so sánh trực quan và một chỉ số định lượng là đủ cho phần demo ngắn.

## 2. Tab Webcam

### Tính năng hiện có

| Nhóm | Nội dung |
| --- | --- |
| Nguồn hình | Dùng webcam thật, mô phỏng trong trình duyệt hoặc video mẫu trong **Khám phá**. Hỗ trợ ảnh xám và RGB. |
| Thu nền | Thu khung khi cảnh trống. Có thể chọn 2–64 khung, mặc định 24. Camera cần được giữ cố định. Mô phỏng có thể tự thu lại nền. |
| Điều khiển | Chọn hạng nền $k$, ngưỡng phần dư $\tau$ từ 0 đến 255 và bật/tắt **Ổn định sáng sau khi thu nền**. Có thể đóng băng một frame rồi đổi tham số hoặc chạy trực tiếp tiếp. |
| Trình chiếu | Bước **Học nền** cho thấy khung hiện tại và nền SVD ước lượng. Bước **Thử đổi sáng** chỉ hiện với mô phỏng. Bước **Tách vật thể** hiển thị bốn khung gồm ảnh đầu vào, nền ước lượng, nhiệt đồ phần dư và ảnh đã tách. |
| Biểu đồ | Phổ giá trị kỳ dị đánh dấu các hướng nền được giữ. Biểu đồ phân bố phần dư đếm pixel theo độ lệch, dùng vạch đỏ để chỉ ngưỡng và màu tím để đánh dấu phần vượt ngưỡng. |
| Khám phá | Xem khung nền đã thu, lịch sử một pixel, cách trải khung thành vector, lát cắt ma trận, các hướng nền và hệ số chiếu. Có kiểm tra từng pixel, nhiều kịch bản mô phỏng và so sánh nhiều hạng trên một khung đóng băng. |

### Kiến thức nên nói

1. **Học nền.** Trải mỗi khung nền thành một vector $x_i$ và ghép thành các cột của $D=[x_1\;x_2\;\cdots\;x_m]$. Với ảnh xám $160\times120$ và 24 khung, $D$ có kích thước $19.200\times24$. Với RGB cùng kích thước, mỗi cột ghép ba kênh và có $57.600$ phần tử.
2. **Ước lượng nền.** Phân rã $D=U\Sigma V^\top$ khi thu nền. Với khung mới $x$, dùng $k$ cột đầu của $U$ để tính hệ số chiếu $c$ và dựng ảnh nền $b_k$.
3. **Tách tiền cảnh.** So sánh khung thật và nền ước lượng. Nếu độ lớn phần dư tại một pixel vượt ngưỡng thì giữ màu của pixel đó, nếu không thì để trong suốt.

$$
c=U_k^\top x,\qquad b_k=U_kc,\qquad r=x-b_k,\qquad M_j=\mathbf 1[s_j>\tau].
$$

Với ảnh xám, $s_j=|r_j|$. Với RGB, $s_j$ là RMS của ba phần dư màu tại pixel đó. Công thức chiếu ở trên dùng trực tiếp khi tắt **Ổn định sáng**. Khi bật, ứng dụng hiệu chỉnh khung và thay các pixel nghi ngoại lai bằng giá trị tham chiếu trước khi chiếu. Tab webcam học không gian nền từ các khung thu được và dùng lại mô hình cho từng khung mới.

### Demo nên làm

1. Dùng **Chạy mô phỏng** cho phần trình bày chính. Mở **Tách vật thể**, chờ thu nền xong, rồi bấm **Đóng băng khung**. Tắt **Ổn định sáng** khi minh họa riêng hai tham số.
2. **Chỉ đổi $k$:** Giữ $\tau$ cố định, kéo $k$ thấp rồi cao hơn. Quan sát số cột màu tím, nền tái tạo và nhiệt đồ. $k$ quá thấp có thể bỏ sót biến thiên của nền. $k$ quá cao có thể giữ hướng nhiễu hoặc hấp thụ phần của tiền cảnh giống nền. Không cần cố chọn một $k$ “tốt nhất” cho mọi cảnh.
3. **Chỉ đổi $\tau$:** Giữ $k$ cố định. Tăng ngưỡng, chỉ vào vạch đỏ đang dịch chuyển và theo dõi số pixel được đánh dấu cùng ảnh đã tách. Khi ổn định sáng tắt, ảnh nền dự đoán và độ lớn phần dư không đổi trong lượt này. Ngưỡng quá thấp dễ giữ cả nhiễu hoặc bóng, ngưỡng quá cao có thể làm mất các vùng tiền cảnh khác nền ít.
4. Nếu còn thời gian, chạy **Thử đổi sáng** trong mô phỏng hoặc bật webcam thật. Với webcam, giữ camera đứng yên, thu nền lúc chưa có người rồi mới bước vào. Cảnh mô phỏng dùng để kiểm soát điều kiện; kết quả camera thật phụ thuộc ánh sáng, góc máy và độ khác biệt với nền.

**Kết luận nên nhấn:** Trong webcam, $k$ điều khiển **cách dựng nền**, còn $\tau$ quyết định **pixel nào được giữ lại từ phần dư**. SVD tách những vùng khác mô hình nền; bóng đổ hoặc camera dịch chuyển cũng có thể tạo phần dư lớn.

## 3. Thứ tự trình bày gợi ý nếu có 5 phút

| Thời lượng | Nội dung | Hình hoặc thao tác chủ đạo |
| --- | --- | --- |
| 20 giây | Đặt vấn đề: SVD dùng cùng một ý tưởng hạng thấp cho hai bài toán. | Tiêu đề và hai ảnh minh họa ứng dụng. |
| 1 phút 50 giây | Nén ảnh, công thức $A_k$, đánh đổi giữa chi tiết và số hệ số. | Kéo từ $k$ thấp lên $k$ cao trên cùng ảnh và chỉ vào ảnh phần mất. |
| 2 phút 25 giây | Webcam, thu nền, chiếu, phần dư và ngưỡng. | Đóng băng khung, đổi $k$ một lần rồi cố định $k$ và đổi $\tau$. |
| 25 giây | Chốt điểm chung và điểm khác. | Nén ảnh giữ phần xấp xỉ $A_k$; Webcam dùng phần dư để phát hiện tiền cảnh. |

## 4. Chỉ dẫn để tạo slide và lời nói từ bản tổng hợp

Tạo **5 slide tiếng Việt** cho phần demo khoảng **5 phút**. Gợi ý thứ tự: **Ý tưởng chung → Nén ảnh và công thức → Demo nén ảnh → Webcam học nền và tách tiền cảnh → Demo $k$, $\tau$ và kết luận**.

Mỗi slide có một thông điệp, tối đa ba ý ngắn, một gợi ý ảnh chụp màn hình hoặc thao tác trên web, và lời người trình bày tự nhiên. Đặt công thức cạnh hình mà nó giải thích. Dùng số hệ số ở ví dụ ảnh $200\times200$ như **ví dụ minh họa**, hoặc dùng số đo trực tiếp từ demo nếu có. Giữ riêng tỷ lệ hệ số và dung lượng PNG. Tránh tự đặt số liệu về độ chính xác hay hiệu quả trên webcam thật.
