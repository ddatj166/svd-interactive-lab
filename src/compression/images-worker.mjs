// Worker gọi svd để phân rã một lần và reconstruct để dựng lại ảnh mỗi khi k thay đổi.
import { svd } from '../svd.mjs';
// Dựng ảnh xấp xỉ từ k bộ ba kỳ dị đã chọn.
import { reconstruct } from '../low-rank.mjs';

// Chặn cường độ trong miền hiển thị 8 bit từ 0 đến 255.
const clip = value => Math.min(255, Math.max(0, value));

// Tạo bộ sinh nhiễu có thể lặp lại bằng cùng một hạt giống.
function randomSource(seed) {
  // Đọc hạt giống dưới dạng số nguyên 32 bit không dấu.
  let state = seed >>> 0;
  // Mỗi lần gọi hàm trả về sẽ tạo thêm một mẫu.
  return () => {
    // Tăng trạng thái và giữ lại 32 bit thấp.
    state = (state + 0x6d2b79f5) >>> 0;
    // Trộn các bit bằng phép XOR, dịch phải và nhân số nguyên.
    let bits = Math.imul(state ^ (state >>> 15), 1 | state);
    // Trộn lần nữa để phân tán ảnh hưởng của các bit đầu vào.
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), 61 | bits);
    // Chia cho 2³² để kết quả thuộc [0, 1).
    return ((bits ^ (bits >>> 14)) >>> 0) / 4294967296;
  };
}

// Hàm hỗ trợ kiểm thử khử nhiễu trên từng kênh ảnh.
function perturb(channels, options) {
  // Khởi tạo dãy mẫu từ cấu hình thí nghiệm.
  const random = randomSource(options.seed);
  // Tạo mảng số thực mới cho từng kênh, giữ nguyên ảnh sạch.
  return channels.map(channel => Float64Array.from(channel, value => {
    // Rút một mẫu ngẫu nhiên cho giá trị hiện tại.
    const sample = random();
    // Nhiễu xung thay một số điểm bằng cực đen hoặc cực trắng.
    if (options.noise === 'impulse') {
      // Chọn điểm theo tỉ lệ phần trăm rồi chọn 0 hoặc 255 với xác suất bằng nhau.
      return sample < options.amount / 100 ? (random() < 0.5 ? 0 : 255) : value;
    }
    // Hai loại nhiễu cộng dùng quy luật tạo biên độ khác nhau.
    const amplitude = options.noise === 'uniform'
      // Đổi phân phối đều từ [0, 1) sang [−1, 1).
      ? 2 * sample - 1
      // Biến đổi Box–Muller tạo mẫu chuẩn, chặn đầu vào log để tránh log(0).
      : Math.sqrt(-2 * Math.log(Math.max(sample, 1e-12))) * Math.cos(2 * Math.PI * random());
    // Nhân với mức nhiễu rồi giới hạn kết quả về miền hiển thị.
    return clip(value + options.amount * amplitude);
  }));
}

// ĐẦU VÀO — Tách RGBA thành một ma trận xám hoặc ba ma trận R, G, B.
function split(frame, rgb) {
  // Lấy chiều rộng, chiều cao và mảng byte của ảnh.
  const {width, height, data} = frame;
  // Mỗi kênh là một ma trận height × width lưu theo hàng bằng số thực 64 bit.
  const channels = Array.from({length: rgb ? 3 : 1}, () => new Float64Array(width * height));
  // Điểm ở hàng y, cột x có chỉ số phẳng p = y · width + x.
  for (let p = 0; p < width * height; p++) {
    // Mỗi điểm RGBA chiếm bốn byte, bắt đầu tại 4p.
    const i = 4 * p;
    // Ở chế độ màu, mỗi kênh được phân rã riêng.
    if (rgb) {
      // Chép lần lượt R, G và B, bỏ qua byte độ trong suốt.
      for (let channel = 0; channel < 3; channel++) channels[channel][p] = data[i + channel];
    } else {
      // Lấy tổng có trọng số của ba kênh để tính mức xám.
      channels[0][p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
  }
  // Trả danh sách các ma trận cùng kích thước.
  return channels;
}

// ĐẦU RA — Ghép các kênh thành mảng byte RGBA cho Canvas.
function frameImage(channels, width, height, alpha) {
  // Dùng mảng tự làm tròn và chặn giá trị trong [0, 255].
  const result = new Uint8ClampedArray(width * height * 4);
  // Xử lý từng điểm ảnh theo thứ tự hàng.
  for (let p = 0; p < width * height; p++) {
    // Với một kênh, c % 1 luôn bằng 0 nên R, G, B nhận cùng mức xám.
    for (let c = 0; c < 3; c++) result[4 * p + c] = channels[c % channels.length][p];
    // Byte thứ tư là độ đục, mặc định 255 nếu thiếu mặt nạ.
    result[4 * p + 3] = alpha ? alpha[p] : 255;
  }
  // Trả mảng có bốn byte cho mỗi điểm.
  return result;
}

// Ghép kênh c của chuỗi ảnh thành ma trận có mỗi cột là một khung.
function sequenceMatrix(frames, c, pixels) {
  // Số hàng bằng số điểm ảnh, số cột bằng số khung.
  const result = new Float64Array(pixels * frames.length);
  // Cố định một vị trí không gian.
  for (let p = 0; p < pixels; p++) {
    // Đưa giá trị ở thời điểm t vào ô [p,t] theo thứ tự lưu từng hàng.
    for (let t = 0; t < frames.length; t++) result[p * frames.length + t] = frames[t][c][p];
  }
  // Trả ma trận không gian × thời gian.
  return result;
}

// Dựng một cột của ma trận chuỗi mà không tính các khung còn lại.
function approximateFrame(f, k, frame) {
  // Mỗi hàng trả về một cường độ điểm ảnh.
  const result = new Float64Array(f.rows);
  // Tính lần lượt từng điểm p của khung đã chọn.
  for (let p = 0; p < f.rows; p++) {
    // Cộng σᵢ U[p,i] Vᵀ[i,frame] với i từ 0 đến k−1.
    for (let i = 0; i < k; i++) result[p] += f.U[p * f.p + i] * f.s[i] * f.Vt[i * f.cols + frame];
  }
  // Trả vectơ ảnh của riêng thời điểm frame.
  return result;
}

// Tính một ô của ma trận hạng một σᵢuᵢvᵢᵀ.
function componentValue(f, index, row, col) {
  // U có f.p cột, Vᵀ có f.cols cột nên bước nhảy giữa hai hàng khác nhau.
  return f.s[index] * f.U[row * f.p + index] * f.Vt[index * f.cols + col];
}

// HIỂN THỊ — Tạo ảnh nhỏ cho từng thành phần hạng một, kể cả giá trị âm.
function componentPreviews(f, first) {
  // Giới hạn cạnh dài nhất ở 48 điểm, giữ kích thước nếu ảnh vốn nhỏ.
  const scale = Math.min(1, 48 / Math.max(f.rows, f.cols));
  // Làm tròn số cột và giữ tối thiểu một cột.
  const width = Math.max(1, Math.round(f.cols * scale));
  // Làm tròn số hàng và giữ tối thiểu một hàng.
  const height = Math.max(1, Math.round(f.rows * scale));
  // Danh sách ảnh nhỏ trong nhóm hiện tại.
  const items = [];
  // Mỗi nhóm tối đa bốn thành phần, dừng ở cuối phổ.
  for (let index = first; index < Math.min(f.p, first + 4); index++) {
    // Dùng số thực có dấu trước khi ánh xạ sang màu.
    const values = new Float64Array(width * height);
    // Theo dõi trị tuyệt đối lớn nhất riêng cho ảnh này.
    let max = 0;
    // Duyệt hàng trong ảnh nhỏ.
    for (let y = 0; y < height; y++) {
      // Ánh xạ tâm ô theo chiều dọc về hàng của ma trận gốc.
      const row = Math.floor((y + 0.5) * f.rows / height);
      // Duyệt cột trong ảnh nhỏ.
      for (let x = 0; x < width; x++) {
        // Ánh xạ tâm ô theo chiều ngang về cột của ma trận gốc.
        const col = Math.floor((x + 0.5) * f.cols / width);
        // Lấy đóng góp của riêng hướng đang xem tại tọa độ gốc.
        const value = componentValue(f, index, row, col);
        // Ghi vào mảng phẳng của ảnh nhỏ.
        values[y * width + x] = value;
        // Cập nhật thang màu từ độ lớn, bất kể dấu.
        max = Math.max(max, Math.abs(value));
      }
    }
    // Mỗi mẫu được biểu diễn bởi bốn byte RGBA.
    const pixels = new Uint8ClampedArray(values.length * 4);
    // Dùng xám đậm để biểu diễn giá trị 0.
    const neutral = [47, 51, 58];
    // Dùng xanh cho phần âm.
    const negative = [105, 170, 246];
    // Dùng cam cho phần dương.
    const positive = [251, 163, 99];
    // Tô màu từng giá trị đã lấy mẫu.
    for (let i = 0; i < values.length; i++) {
      // Chọn màu đích theo dấu của phần tử.
      const end = values[i] < 0 ? negative : positive;
      // Chuẩn hóa cường độ về [0, 1], tránh chia cho 0 khi cả ảnh bằng 0.
      const amount = max ? Math.abs(values[i]) / max : 0;
      // Nội suy từng kênh từ xám đến màu đích.
      for (let c = 0; c < 3; c++) pixels[4 * i + c] = neutral[c] + (end[c] - neutral[c]) * amount;
      // Đặt độ đục tối đa.
      pixels[4 * i + 3] = 255;
    }
    // Lưu chỉ số cùng ảnh tương ứng.
    items.push({index, pixels});
  }
  // Trả cả kích thước và vị trí bắt đầu nhóm.
  return {first, width, height, items};
}

// Trích một cửa sổ nhỏ để đọc số liệu mà không cần gửi cả ma trận.
function matrixWindow(f, matrix, k, type, row, col) {
  // Mặc định lấy số hàng của ảnh gốc A.
  let rows = f.rows;
  // Mặc định lấy số cột của A.
  let cols = f.cols;
  // Hàm đọc ô [i,j] trong bộ nhớ lưu theo hàng.
  let at = (i, j) => matrix[i * f.cols + j];
  // Ma trận U rút gọn có kích thước m × p, p = min(m,n).
  if (type === 'U') {
    // Đổi chiều rộng cửa sổ dữ liệu sang số cột của U.
    cols = f.p;
    // Bắt đầu hàng i ở i · p rồi cộng chỉ số cột j.
    at = (i, j) => f.U[i * f.p + j];
  // Σ rút gọn là ma trận đường chéo p × p.
  } else if (type === 'Sigma') {
    // Mỗi giá trị kỳ dị ứng với một hàng.
    rows = f.p;
    // Số cột của Σ cũng bằng p.
    cols = f.p;
    // Chỉ lưu đường chéo s, suy ra các ô còn lại bằng 0.
    at = (i, j) => i === j ? f.s[i] : 0;
  // Vᵀ rút gọn có p hàng và n cột.
  } else if (type === 'Vt') {
    // Chiều cao bằng số thành phần của phân rã rút gọn.
    rows = f.p;
    // Hàng i của Vᵀ lưu liên tiếp n phần tử của vᵢ.
    at = (i, j) => f.Vt[i * f.cols + j];
  // Với Aₖ, phần dư hoặc thành phần đơn, tính ô theo yêu cầu.
  } else if (['Ak', 'residual', 'component'].includes(type)) {
    // Chỉ tính các ô thực sự nằm trong cửa sổ.
    at = (i, j) => {
      // Khởi đầu tổng hạng một từ 0.
      let value = 0;
      // Đổi số thứ tự k thành chỉ số mảng k−1 và chặn ở hai biên.
      const selected = Math.max(0, Math.min(f.p - 1, k - 1));
      // Khi xem riêng một thành phần, trả ngay giá trị của nó.
      if (type === 'component') return componentValue(f, selected, i, j);
      // Cộng k số hạng σₚ U[i,p] Vᵀ[p,j] để được Aₖ[i,j].
      for (let p = 0; p < k; p++) value += f.s[p] * f.U[i * f.p + p] * f.Vt[p * f.cols + j];
      // Phần dư có dấu bằng A[i,j] − Aₖ[i,j].
      return type === 'residual' ? matrix[i * f.cols + j] - value : value;
    };
  }
  // Giữ hàng đầu trong phạm vi hợp lệ.
  const startRow = Math.max(0, Math.min(rows - 1, row));
  // Giữ cột đầu trong phạm vi hợp lệ.
  const startCol = Math.max(0, Math.min(cols - 1, col));
  // Chỉ đọc tối đa năm hàng còn lại.
  const visibleRows = Math.min(5, rows - startRow);
  // Chỉ đọc tối đa sáu cột còn lại.
  const visibleCols = Math.min(6, cols - startCol);
  // Tạo một mảng con cho mỗi hàng nhìn thấy.
  const values = Array.from({length: visibleRows}, (_, i) =>
    // Đổi tọa độ cục bộ của ô thành tọa độ trong ma trận.
    Array.from({length: visibleCols}, (_, j) => at(startRow + i, startCol + j)));
  // Trả dữ liệu cùng kích thước đầy đủ và gốc cửa sổ.
  return {rows, cols, startRow, startCol, values};
}

// ĐÁNH GIÁ — So sánh hai ảnh sau khi đưa về mức hiển thị nguyên.
function scores(reference, candidate) {
  // Tổng bình phương sai số trên mọi kênh.
  let sum = 0;
  // Đếm tổng số giá trị được so sánh.
  let count = 0;
  // Duyệt từng kênh của ảnh tham chiếu.
  for (let j = 0; j < reference.length; j++) {
    // Đối chiếu các điểm cùng tọa độ trong kênh.
    for (let i = 0; i < reference[j].length; i++) {
      // Chặn và làm tròn hai giá trị trước khi lấy hiệu.
      const difference = Math.round(clip(reference[j][i])) - Math.round(clip(candidate[j][i]));
      // Bình phương để sai số âm và dương không bù trừ.
      sum += difference * difference;
    }
    // Cộng số điểm vừa xử lý trong kênh.
    count += reference[j].length;
  }
  // MSE là trung bình bình phương sai số.
  const mse = sum / count;
  // PSNR lấy đỉnh 255 cho ảnh 8 bit và bằng vô cực khi sai số bằng 0.
  return {mse, psnr: mse === 0 ? Infinity : 10 * Math.log10(255 ** 2 / mse)};
}

// Theo định lý Pythagore, ‖A‖²_F bằng tổng σᵢ².
function squaredEnergy(factors, ks) {
  // Tích lũy năng lượng của các hướng được giữ.
  let retained = 0;
  // Tích lũy năng lượng của ảnh đầu vào.
  let total = 0;
  // Tích lũy riêng phần bỏ đi để tránh trừ hai số gần bằng nhau.
  let discarded = 0;
  // Mỗi kênh có một phân rã SVD.
  for (let j = 0; j < factors.length; j++) {
    // Duyệt phổ đã xếp giảm dần của kênh j.
    for (let i = 0; i < factors[j].s.length; i++) {
      // Đóng góp năng lượng của hướng i là σᵢ².
      const power = factors[j].s[i] ** 2;
      // Cộng vào năng lượng chung của mọi kênh.
      total += power;
      // k của kênh j cho biết bao nhiêu hướng đầu được giữ.
      if (i < ks[j]) retained += power;
      // Các hướng còn lại tạo sai số xấp xỉ.
      else discarded += power;
    }
  }
  // Tỉ lệ giữ lại tối đa bằng 1, không xác định nếu ảnh có năng lượng 0.
  return {total, discarded, fraction: total ? Math.min(1, retained / total) : null};
}

// BƯỚC 1 — Chuẩn bị dữ liệu và phân rã khi đầu vào thay đổi.
export function prepareImages({frames, kind, sequence, color, noise}) {
  // Dùng kích thước khung đầu làm kích thước chung.
  const {width, height} = frames[0];
  // Tách riêng từng khung thành một hoặc ba kênh.
  const channelFrames = frames.map(frame => split(frame, color === 'rgb'));
  // Giữ ảnh sạch làm mốc nếu thí nghiệm có thêm nhiễu.
  const clean = kind === 'denoise' && noise.enabled ? channelFrames[0] : null;
  // Tạo bản nhiễu để đưa vào phép phân rã.
  if (clean) channelFrames[0] = perturb(clean, noise);
  // Chọn cách tổ chức ma trận tùy theo ảnh đơn hay chuỗi ảnh.
  const matrices = sequence
    // Với chuỗi, tạo một ma trận điểm ảnh × thời gian cho mỗi kênh.
    ? channelFrames[0].map((_, channel) => sequenceMatrix(channelFrames, channel, width * height))
    // Với ảnh đơn, dùng trực tiếp ma trận độ sáng của từng kênh.
    : channelFrames[0];
  // Số hàng là số điểm của một khung hoặc chiều cao ảnh đơn.
  const rows = sequence ? width * height : height;
  // Số cột là số khung hoặc chiều rộng ảnh đơn.
  const cols = sequence ? frames.length : width;
  // GỌI SVD — Mỗi ma trận A được tách thành U, dãy σ và Vᵀ đúng một lần ở đây.
  const factors = matrices.map(matrix => svd(matrix, rows, cols));
  // Khởi tạo danh sách so sánh các hạng trong bài thử nhiễu.
  let comparison = [];
  // Chỉ đánh giá nhiễu nếu có mốc ảnh sạch.
  if (clean) {
    // Số thành phần tối đa là min(rows,cols).
    const max = factors[0].p;
    // Chọn các mốc 2, 12 và hạng tối đa, loại trùng khi ảnh nhỏ.
    const testedRanks = [...new Set([Math.min(2, max), Math.min(12, max), max])];
    // Tính chỉ số chất lượng cho từng mốc.
    comparison = testedRanks.map(k => ({
      // Ở hạng tối đa dùng ảnh có nhiễu trực tiếp, các mốc khác dựng lại từ SVD.
      k, ...scores(clean, k === max ? channelFrames[0] : factors.map(f => reconstruct(f, k))),
    }));
  }
  // Khi có ảnh sạch, tính thêm phổ của nó để đối chiếu.
  const cleanSpectra = clean ? clean.map(matrix => svd(matrix, height, width).s) : null;
  // Giữ dữ liệu và phân rã trong Worker để tái sử dụng khi kéo thanh k.
  return {frames, kind, sequence, width, height, channelFrames, clean, cleanSpectra, matrices, factors, comparison};
}

// BƯỚC 2 — Dựng kết quả từ các thừa số đã lưu khi tham số hiển thị đổi.
export function renderImages(model, parameters) {
  // Lấy các ma trận, phân rã và dữ liệu đối chiếu từ bước chuẩn bị.
  const {frames, kind, sequence, width, height, channelFrames, clean, cleanSpectra, matrices, factors, comparison} = model;
  // Chặn chỉ số khung trong khoảng hợp lệ.
  const frame = Math.max(0, Math.min(frames.length - 1, parameters.frame));
  // Chọn các kênh của khung cần hiển thị.
  const actual = channelFrames[frame];
  // Giới hạn k từng kênh theo số thành phần tối đa.
  let ks = factors.map(f => Math.min(f.p, Math.max(0, parameters.rank)));
  // Quy tắc ngưỡng chọn theo độ lớn từng giá trị kỳ dị.
  if (parameters.rule === 'sigma') {
    // Đếm số σ vượt ngưỡng riêng trên mỗi kênh.
    ks = factors.map(f => Array.from(f.s).filter(value => value > parameters.sigma).length);
  // Quy tắc năng lượng tìm k chung nhỏ nhất đạt tỉ lệ yêu cầu.
  } else if (parameters.rule === 'energy') {
    // Đo tổng năng lượng mọi hướng, kể cả phần bị bỏ.
    const {total} = squaredEnergy(factors, ks);
    // Đổi phần trăm mục tiêu thành tổng bình phương cần giữ.
    const desired = total * parameters.energy / 100;
    // Khởi đầu với năng lượng tích lũy bằng 0.
    let retained = 0;
    // Ban đầu chưa chọn hướng nào.
    let k = 0;
    // Dừng khi đủ năng lượng hoặc đã giữ toàn bộ phổ.
    while (k < factors[0].p && retained < desired) {
      // Tính phần năng lượng tăng thêm ở vị trí k.
      let addition = 0;
      // Cộng σₖ² của mọi kênh ở cùng chỉ số.
      for (const f of factors) addition += f.s[k] ** 2;
      // Cập nhật mức năng lượng đã giữ.
      retained += addition;
      // Vừa thêm một hướng cho mỗi kênh.
      k++;
    }
    // Áp dụng k vừa tìm được đồng đều cho các kênh.
    ks = factors.map(() => k);
  }
  // DỰNG ẢNH — Xấp xỉ từng kênh bằng k thành phần đầu.
  const fit = factors.map((f, i) => sequence
    // Với chuỗi, chỉ dựng cột ứng với thời điểm được chọn.
    ? approximateFrame(f, ks[i], frame)
    // Với ảnh đơn, dựng Aₖ = UₖΣₖVₖᵀ cho toàn bộ ma trận điểm ảnh.
    : reconstruct(f, ks[i]));
  // Xác định số vị trí không gian trong một khung.
  const pixels = width * height;
  // Lưu độ lớn sai số cho mỗi điểm ảnh.
  const residual = new Float64Array(pixels);
  // Lưu thêm sai số trung bình có dấu.
  const signed = new Float64Array(pixels);
  // So sánh ảnh đầu vào và ảnh dựng tại cùng vị trí.
  for (let p = 0; p < pixels; p++) {
    // Tổng bình phương sai số qua các kênh của điểm p.
    let sumSquare = 0;
    // Tổng có dấu cho phép thấy chiều tăng hoặc giảm độ sáng.
    let sum = 0;
    // Duyệt từng kênh xám hoặc màu.
    for (let c = 0; c < actual.length; c++) {
      // Hiệu có dấu bằng giá trị thực trừ giá trị xấp xỉ.
      const difference = actual[c][p] - fit[c][p];
      // Đóng góp của kênh vào bình phương sai số.
      sumSquare += difference ** 2;
      // Cộng sai số có dấu vào tổng.
      sum += difference;
    }
    // Lấy RMS để chênh lệch màu không bị triệt tiêu.
    residual[p] = Math.sqrt(sumSquare / actual.length);
    // Lấy trung bình số học để giữ thông tin về dấu.
    signed[p] = sum / actual.length;
  }
  // Khuếch đại phần dư để sai khác nhỏ vẫn nhìn thấy được.
  const gain = kind === 'background' ? 3 : 4;
  // Chọn cách ánh xạ sai số sang mức sáng.
  const error = parameters.signed
    // Đặt sai số 0 ở mức 128 để hiện được cả hai dấu.
    ? Float64Array.from(signed, v => 128 + gain * v)
    // Với độ lớn, điểm càng sáng tương ứng sai số càng lớn.
    : Float64Array.from(residual, v => gain * v);
  // Dùng khung RGBA gốc khi tách nền, còn lại ghép từ các kênh đã xử lý.
  const original = kind === 'background' ? frames[frame].data : frameImage(actual, width, height);
  // Gom các ảnh cần đưa tới Canvas.
  const panes = {
    // Ảnh trước khi xấp xỉ.
    original,
    // Ảnh đã dựng bằng SVD.
    fit: frameImage(fit, width, height),
    // Ảnh biểu diễn phần dư đã khuếch đại.
    error: frameImage([error], width, height),
  };
  // Khi xử lý nền từ chuỗi ảnh, chọn vùng có sai số lớn.
  if (kind === 'background') {
    // Tạo độ đục nhị phân từ ngưỡng phần dư.
    const alpha = Uint8Array.from(residual, value => value > parameters.threshold ? 255 : 0);
    // Hiển thị mặt nạ dưới dạng ảnh xám đen trắng.
    panes.mask = frameImage([alpha], width, height);
    // Sao chép ảnh để chỉnh độ trong suốt độc lập.
    const result = new Uint8ClampedArray(original);
    // Chỉ giữ điểm vượt ngưỡng và tôn trọng độ đục vốn có.
    for (let p = 0; p < pixels; p++) result[4 * p + 3] = Math.min(alpha[p], original[4 * p + 3]);
    // Lưu ảnh đã tách nền vào kết quả.
    panes.result = result;
  }
  // Nếu có ảnh chuẩn, đo thêm sai số so với ảnh sạch.
  if (clean) {
    // Ghép ảnh sạch để hiển thị.
    panes.clean = frameImage(clean, width, height);
    // Cấp bộ nhớ cho nhiệt đồ sai số.
    const fromClean = new Float64Array(pixels);
    // Tính sai số tại từng điểm.
    for (let p = 0; p < pixels; p++) {
      // Khởi tạo tổng bình phương qua các kênh.
      let sum = 0;
      // So ảnh dựng với ảnh sạch trên từng kênh.
      for (let c = 0; c < clean.length; c++) sum += (fit[c][p] - clean[c][p]) ** 2;
      // Lấy RMS rồi khuếch đại bốn lần.
      fromClean[p] = 4 * Math.sqrt(sum / clean.length);
    }
    // Chuyển sai số thành ảnh xám RGBA.
    panes.cleanError = frameImage([fromClean], width, height);
  }
  // Tính năng lượng giữ lại và năng lượng bị loại.
  const energy = squaredEnergy(factors, ks);
  // Chuẩn bị đường cong sai số theo hạng.
  let curve;
  // Chỉ tính đường cong cho bài nén ảnh.
  if (kind === 'compression') {
    // Số thành phần của phổ mỗi kênh.
    const length = factors[0].p;
    // Có thêm một mốc vì k chạy từ 0 đến p.
    curve = new Float64Array(length + 1);
    // Số giá trị vô hướng của ảnh qua tất cả kênh.
    const sampleCount = pixels * factors.length;
    // Tính ngược từ hạng đầy đủ để tái sử dụng tổng phần đuôi phổ.
    for (let k = length - 1; k >= 0; k--) {
      // Năng lượng mất thêm khi giảm hạng từ k+1 xuống k.
      let omittedAtRank = 0;
      // Cộng bình phương giá trị kỳ dị bị loại trên các kênh.
      for (const f of factors) omittedAtRank += f.s[k] ** 2;
      // MSE trước làm tròn tại k bằng MSE tại k+1 cộng phần vừa bỏ trên mỗi giá trị.
      curve[k] = curve[k + 1] + omittedAtRank / sampleCount;
    }
  }
  // Giới hạn chỉ số kênh theo kênh cuối có sẵn.
  const channel = Math.min(parameters.channel, factors.length - 1);
  // Lấy phân rã của kênh đang xem.
  const f = factors[channel];
  // Đánh giá ảnh trước khử nhiễu nếu có ảnh sạch.
  const metricBefore = clean ? scores(clean, actual) : null;
  // So ảnh nén với đầu vào hoặc ảnh khử nhiễu với ảnh sạch.
  const metricAfter = kind === 'compression' ? scores(actual, fit) : clean ? scores(clean, fit) : null;
  // Đóng gói dữ liệu đã tính để cập nhật giao diện.
  return {
    // Kích thước, ảnh hiển thị, hạng từng kênh và số khung.
    width, height, panes, ks, channel, maxRank: f.p, frames: frames.length,
    // Hạng số, kích thước ma trận và phổ của kênh được chọn.
    rank: f.rank, shape: [f.rows, f.cols], spectrum: f.s,
    // Chỉ đọc phổ ảnh sạch khi có sẵn.
    cleanSpectrum: cleanSpectra?.[channel],
    // Tạo nhóm ảnh hạng một nếu giao diện nén yêu cầu chỉ số bắt đầu hợp lệ.
    components: kind === 'compression' && Number.isInteger(parameters.componentStart)
      // Chặn chỉ số bắt đầu ở nhóm cuối cùng rồi lấy tối đa bốn ảnh.
      ? componentPreviews(f, Math.max(0, Math.min(parameters.componentStart, 4 * Math.floor((f.p - 1) / 4))))
      // Bỏ qua ảnh nhỏ nếu không có yêu cầu.
      : undefined,
    // Trả đường cong và σ lớn nhất trên các kênh.
    curve, sigmaMax: Math.max(...factors.map(factor => factor.s[0] || 0)),
    // Sai số Frobenius gộp bằng căn tổng bình phương các σ bị bỏ.
    frobeniusError: Math.sqrt(energy.discarded),
    // Gửi tỉ lệ năng lượng và các kết quả đánh giá.
    energy: energy.fraction, metricBefore, metricAfter, comparison,
    // Số hệ số ảnh gốc bằng số điểm nhân số kênh.
    originalCount: width * height * factors.length,
    // Mỗi thành phần ảnh đơn lưu height số cho u, width số cho v và một σ.
    savedCount: ks.reduce((sum, k) => sum + k * (width + height + 1), 0),
    // Tỉ lệ tiền cảnh bằng số điểm vượt ngưỡng chia tổng số điểm.
    maskPercent: kind === 'background' ? residual.reduce((n, v) => n + Number(v > parameters.threshold), 0) / pixels : null,
    // Trích phần ma trận được yêu cầu từ kênh đã chọn.
    matrix: matrixWindow(f, matrices[channel], ks[channel], parameters.matrix, parameters.row, parameters.col),
  };
}

// GIAO TIẾP WORKER — Chỉ nhận thông điệp khi tệp chạy trong Worker.
if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) {
  // Giữ mô hình qua nhiều lần cập nhật thanh trượt.
  let model;
  // Đọc yêu cầu tính toán từ luồng giao diện.
  globalThis.onmessage = ({data}) => {
    // action chọn thao tác, id dùng ghép kết quả với yêu cầu.
    const {action, id} = data;
    try {
      // Ghi mốc bắt đầu để tính thời gian xử lý.
      const start = performance.now();
      // Yêu cầu prepare ứng với bộ ảnh đầu vào mới.
      if (action === 'prepare') {
        // Phân rã và lưu kết quả ngay trong Worker.
        model = prepareImages(data);
        // Báo đã chuẩn bị xong cùng thời gian thực hiện.
        globalThis.postMessage({id, action, milliseconds: performance.now() - start});
      // Chỉ dựng lại khi đã có mô hình.
      } else if (action === 'render' && model) {
        // Dùng tham số mới với bộ thừa số cũ.
        const result = renderImages(model, data.parameters);
        // Gửi kết quả và thời gian dựng cho giao diện.
        globalThis.postMessage({id, action, result, milliseconds: performance.now() - start});
      }
    // Bắt lỗi dữ liệu hoặc tính toán của yêu cầu hiện tại.
    } catch (error) {
      // Trả mô tả lỗi kèm id để giao diện nhận biết yêu cầu gặp lỗi.
      globalThis.postMessage({id, action, error: error.message});
    }
  };
}
