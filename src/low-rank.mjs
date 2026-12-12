// Các phép toán dưới đây dùng lại kết quả của svd() trong svd.mjs.
// Giới hạn số thành phần k để mọi truy cập vào các thừa số đều hợp lệ.
function rankLimit(factors, count) {
  // Giá trị lấy từ điều khiển HTML có thể là chuỗi, nên chuyển sang số trước.
  const numericCount = Number(count);
  // Bỏ phần thập phân, dùng 0 cho giá trị không hữu hạn rồi giới hạn k trong [0, p].
  return Math.max(0, Math.min(factors.p, Number.isFinite(numericCount) ? Math.trunc(numericCount) : 0));
}

// Nén ảnh bằng xấp xỉ hạng k, Aₖ = Σ từ q = 1 đến k của σ_q u_q v_qᵀ.
// Chỉ số mảng bắt đầu từ 0, nên trong vòng lặp q chạy từ 0 đến k − 1.
export function reconstruct(factors, count) {
  // U có rows × p phần tử, s có p giá trị và Vt có p × cols phần tử.
  const { rows, cols, p, U, s, Vt } = factors;
  // Các thành phần vượt hạng số có σ bằng 0 nên có thể bỏ qua.
  const k = Math.min(rankLimit(factors, count), factors.rank);
  // Khởi tạo ma trận tổng bằng 0. Mỗi ô là một điểm ảnh của kênh đang xét.
  const result = new Float64Array(rows * cols);
  // Tính lần lượt từng hàng i của ảnh dựng lại.
  for (let i = 0; i < rows; i++) {
    // offset là chỉ số phần tử đầu hàng i trong mảng một chiều.
    const offset = i * cols;
    // Cộng đóng góp của từng thành phần hạng 1 đã giữ.
    for (let q = 0; q < k; q++) {
      // Tính trước hệ số uᵢq σ_q dùng chung cho tất cả các cột của hàng i.
      const coefficient = U[i * p + q] * s[q];
      // Với mỗi cột j, cộng uᵢq σ_q (Vᵀ)qj vào ô [i,j].
      for (let j = 0; j < cols; j++) result[offset + j] += coefficient * Vt[q * cols + j];
    }
  }
  // Trả về Aₖ ở dạng số thực để giữ độ chính xác trước khi hiển thị.
  return result;
}

// Chiếu vectơ x lên không gian sinh bởi k cột đầu của U theo công thức b = Uₖ(Uₖᵀx).
export function project(factors, x, count) {
  // Mỗi cột của U là một vectơ cơ sở dài rows, p là số cột của U rút gọn.
  const { rows, p, U } = factors;
  // Kiểm tra x và mỗi vectơ cơ sở có cùng số tọa độ để tính tích vô hướng.
  if (x.length !== rows) throw new RangeError('Khung hình không cùng kích thước với cơ sở nền.');
  // Chỉ dùng các hướng có giá trị kỳ dị khác 0 theo ngưỡng của svd().
  const k = Math.min(rankLimit(factors, count), factors.rank);
  // Bắt đầu với vectơ nền b bằng 0. Nếu k = 0 thì đây cũng là kết quả.
  const result = new Float64Array(rows);
  // Xét từng hướng nền u_q được giữ lại.
  for (let q = 0; q < k; q++) {
    // Đặt hệ số chiếu ban đầu của hướng này bằng 0.
    let coefficient = 0;
    // Tính hệ số vô hướng c_q = u_qᵀx bằng cách cộng các tích theo tọa độ i.
    for (let i = 0; i < rows; i++) coefficient += U[i * p + q] * x[i];
    // Cộng vectơ c_q u_q vào nền b, tương đương nhân Uₖ với các hệ số chiếu.
    for (let i = 0; i < rows; i++) result[i] += U[i * p + q] * coefficient;
  }
  // Trả về b có cùng chiều với x để có thể lấy phần dư x − b.
  return result;
}

// Tính năng lượng giữ lại và hai chuẩn sai số của xấp xỉ hạng k từ các giá trị kỳ dị.
export function spectrumStats(factors, count) {
  // s chứa các giá trị kỳ dị theo thứ tự giảm dần.
  const { s } = factors;
  // Chọn k trong khoảng từ 0 đến số giá trị kỳ dị.
  const k = rankLimit(factors, count);
  // Ma trận 0 có sai số bằng 0 nhưng tỉ lệ năng lượng là 0/0 nên trả về null.
  if (s[0] === 0) return { k, energy: null, frobenius: 0, spectral: 0 };
  // Tích lũy năng lượng của các thành phần được giữ lại.
  let kept = 0;
  // Tích lũy năng lượng của phần bị loại bỏ.
  let lost = 0;
  // Duyệt toàn bộ phổ để tính cả hai tổng trong cùng một lượt.
  for (let i = 0; i < s.length; i++) {
    // Chia cho σ lớn nhất trước khi bình phương để tránh tràn số. Tỉ lệ năng lượng vẫn giữ nguyên.
    const square = (s[i] / s[0]) ** 2;
    // k số hạng đầu đóng góp vào năng lượng của Aₖ.
    if (i < k) kept += square;
    // Những số hạng còn lại đóng góp vào năng lượng của phần dư.
    else lost += square;
  }
  // Gom các đại lượng của cùng một xấp xỉ vào một kết quả.
  return {
    // Trả về số thành phần thực tế sau khi giới hạn.
    k,
    // Năng lượng giữ lại bằng ‖Aₖ‖_F² / ‖A‖_F², nằm trong đoạn [0, 1].
    energy: kept / (kept + lost),
    // Nhân lại với σ lớn nhất để thu được ‖A − Aₖ‖_F = √(Σ các σ² bị bỏ).
    frobenius: Math.sqrt(lost) * s[0],
    // Chuẩn phổ bằng σ đầu tiên bị bỏ. Nếu đã giữ cả p giá trị thì sai số bằng 0.
    spectral: s[k] ?? 0,
  };
}
