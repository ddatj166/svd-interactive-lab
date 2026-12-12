// SVD tách ma trận khung nền D thành UΣVᵀ. Worker giữ U để xử lý các khung tiếp theo.
import { svd } from '../svd.mjs';
import { decodeStudyBackground, studyBackgroundUrl } from './study-background.mjs';

// Phép đổi sáng y = gain · x + offset giữ nguyên x khi gain = 1 và offset = 0.
const identity = { gain: 1, offset: 0 };

// HỌC NỀN — Mỗi cột của D là một khung cảnh trống đã trải phẳng.
export function learnBackground(frames, pixelCount, channels = 1) {
  // Một điểm ảnh dùng một giá trị xám hoặc ba giá trị màu.
  if (channels !== 1 && channels !== 3) throw new Error('Khung nền phải là ảnh xám hoặc RGB.');
  // Mỗi cột của D dài bằng số điểm ảnh nhân số kênh.
  const rows = pixelCount * channels;
  // Kiểm tra số mẫu và độ dài mọi cột trước khi ghép ma trận.
  if (frames.length < 2 || !frames.every((frame) => frame.length === rows)) {
    // Báo cho giao diện thu lại nếu thiếu mẫu hoặc kích thước thay đổi.
    throw new Error('Cần ít nhất hai khung nền cùng kích thước.');
  }
  // Cấp mảng liên tục cho D có rows hàng và frames.length cột.
  const matrix = new Float64Array(rows * frames.length);
  // Lưu riêng nền trung bình để ước lượng độ sáng và đối chiếu.
  const reference = new Float64Array(rows);
  // Cố định một vị trí trong vectơ ảnh rồi xét nó qua thời gian.
  for (let row = 0; row < rows; row++) {
    // Ma trận lưu theo hàng, nên hàng r bắt đầu tại r nhân số khung.
    const rowOffset = row * frames.length;
    // Chỉ số mẫu cũng là chỉ số cột thời gian t.
    for (let sample = 0; sample < frames.length; sample++) {
      // Đọc phần tử r của khung thứ t.
      const value = frames[sample][row];
      // Ghi D[r,t] vào vị trí tương ứng trong mảng phẳng.
      matrix[rowOffset + sample] = value;
      // Mỗi khung đóng góp 1/T giá trị vào trung bình của hàng này.
      reference[row] += value / frames.length;
    }
  }
  // Phân rã trực tiếp D chưa trừ trung bình, ghép kết quả với nền tham chiếu và số kênh.
  return { ...svd(matrix, rows, frames.length), reference, channels };
}

// Đo độ sáng của một điểm ảnh để so sánh hai khung.
function luminance(frame, pixel, pixelCount, rgb) {
  // Ảnh xám đã có đúng một mức sáng tại mỗi vị trí.
  if (!rgb) return frame[pixel];
  // RGB lưu thành ba khối R, G, B dài N. Lấy tổng có trọng số ở p, p+N, p+2N.
  return 0.2126 * frame[pixel] + 0.7152 * frame[pixel + pixelCount] + 0.0722 * frame[pixel + 2 * pixelCount];
}

// Tính độ lệch màu tại một điểm bằng căn trung bình bình phương ba kênh.
function rgbResidual(frame, background, pixel, pixelCount) {
  // Khối đỏ bắt đầu ở chỉ số 0.
  const red = frame[pixel] - background[pixel];
  // Khối xanh lá bắt đầu sau N giá trị đỏ.
  const green = frame[pixel + pixelCount] - background[pixel + pixelCount];
  // Khối xanh dương bắt đầu sau 2N giá trị đỏ và xanh lá.
  const blue = frame[pixel + 2 * pixelCount] - background[pixel + 2 * pixelCount];
  // Bình phương trước khi cộng để các sai lệch trái dấu không triệt tiêu nhau.
  return Math.sqrt((red ** 2 + green ** 2 + blue ** 2) / 3);
}

// ƯỚC LƯỢNG ÁNH SÁNG — Tìm đường thẳng khớp nhiều điểm nền, hạn chế ảnh hưởng của vật mới.
function estimateLighting(reference, frame, pixelCount, rgb, previous) {
  // Giới hạn tối đa 512 điểm để giảm chi phí trên mỗi khung.
  const count = Math.min(512, pixelCount);
  // Hạt giống cố định giúp chọn cùng vị trí mẫu ở những khung cùng kích thước.
  let seed = 391;
  // Sinh dãy giả ngẫu nhiên cục bộ.
  const next = () => {
    // Nhân và cộng theo modulo 2³², rồi diễn giải kết quả là số không dấu.
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    // Đổi số nguyên 32 bit thành giá trị thuộc [0, 1).
    return seed / (2 ** 32);
  };
  // Chia dãy điểm ảnh thành count khoảng để mẫu trải đều trên khung.
  const samples = Array.from({ length: count }, (_, i) => {
    // Chọn một vị trí ngẫu nhiên trong khoảng thứ i rồi lấy chỉ số nguyên.
    const pixel = Math.floor((i + next()) * pixelCount / count);
    // Ghép hai mức sáng tại cùng một tọa độ.
    return {
      // Trục x của phép khớp là mức sáng nền tham chiếu.
      reference: luminance(reference, pixel, pixelCount, rgb),
      // Trục y là mức sáng đo được ở khung hiện tại.
      current: luminance(frame, pixel, pixelCount, rgb),
    };
  });
  // Khởi tạo bằng phép hiệu chỉnh trước, chưa có mẫu ủng hộ.
  let best = { ...previous, support: 0, error: Infinity };
  // Chấm điểm một giả thuyết y = gain · x + offset.
  const consider = (gain, offset) => {
    // Loại phép hiệu chỉnh vượt giới hạn thực nghiệm.
    if (gain < 0.45 || gain > 2.2 || Math.abs(offset) > 120) return;
    // Đếm điểm phù hợp với giả thuyết.
    let support = 0;
    // Chỉ cộng sai số của các điểm phù hợp.
    let error = 0;
    // Lần lượt kiểm tra mọi cặp mức sáng đã lấy.
    for (const sample of samples) {
      // Mô phỏng giới hạn cảm biến 8 bit sau khi đổi sáng.
      const predicted = Math.max(0, Math.min(255, gain * sample.reference + offset));
      // Tính khoảng cách tuyệt đối giữa dự đoán và quan sát.
      const difference = Math.abs(sample.current - predicted);
      // Chấp nhận sai lệch tối đa 6 mức sáng.
      if (difference <= 6) {
        // Tăng số điểm ủng hộ giả thuyết.
        support++;
        // Cộng sai số để phân xử khi hai mô hình có cùng số điểm phù hợp.
        error += difference;
      }
    }
    // Ưu tiên nhiều điểm phù hợp hơn, sau đó ưu tiên tổng sai số nhỏ hơn.
    if (support > best.support || (support === best.support && error < best.error)) {
      // Ghi lại cả tham số và điểm số của giả thuyết tốt nhất.
      best = { gain, offset, support, error };
    }
  };
  // Thử dùng lại tham số từ khung trước.
  consider(previous.gain, previous.offset);
  // Thử giả thuyết ánh sáng giữ nguyên.
  consider(1, 0);
  // Sắp xếp độ dịch sáng tại các điểm để tìm giá trị giữa.
  const offsets = samples.map(({ current, reference }) => current - reference).sort((a, b) => a - b);
  // Thử mô hình chỉ cộng độ dịch giữa, ít bị kéo lệch bởi vài giá trị cực đoan.
  consider(1, offsets[Math.floor(count / 2)]);
  // Thử thêm 48 đường thẳng đi qua các cặp mẫu ngẫu nhiên.
  for (let i = 0; i < 48; i++) {
    // Chọn điểm thứ nhất để xác định đường thẳng.
    const a = samples[Math.floor(next() * count)];
    // Chọn điểm thứ hai từ cùng tập mẫu.
    const b = samples[Math.floor(next() * count)];
    // Tính chênh lệch mức sáng tham chiếu của hai điểm.
    const dx = a.reference - b.reference;
    // Bỏ cặp có mẫu số quá nhỏ hoặc giá trị đo gần đen tuyệt đối hay bão hòa.
    if (Math.abs(dx) < 24 || Math.min(a.current, b.current) <= 3 || Math.max(a.current, b.current) >= 252) continue;
    // Hệ số góc bằng Δy/Δx.
    const gain = (a.current - b.current) / dx;
    // Dùng một điểm để tính tung độ gốc b = y − ax rồi chấm điểm.
    consider(gain, a.current - gain * a.reference);
  }
  // Khi dưới 55% mẫu đồng thuận, giữ hiệu chỉnh cũ và báo độ tin cậy thấp.
  if (best.support < count * 0.55) return { ...previous, confident: false };
  // Trả về phép đổi sáng được nhiều điểm ủng hộ.
  return { gain: best.gain, offset: best.offset, confident: true };
}

// TẠO MẶT NẠ — So sánh từng điểm của khung phân tích với nền dự đoán.
function measureDifference(frame, background, pixelCount, rgb, threshold) {
  // Lưu phần dư dạng số thực để vẽ nhiệt đồ.
  const residual = new Float32Array(pixelCount);
  // Mặt nạ mặc định đen, mỗi điểm chiếm một byte.
  const mask = new Uint8ClampedArray(pixelCount);
  // Đếm số điểm thuộc tiền cảnh.
  let foregroundPixels = 0;
  // Tích lũy trị tuyệt đối để tính MAE.
  let absoluteSum = 0;
  // Tích lũy bình phương để tính RMSE.
  let squareSum = 0;
  // Xét từng vị trí không gian một lần.
  for (let pixel = 0; pixel < pixelCount; pixel++) {
    // Ảnh RGB dùng độ lệch màu, ảnh xám dùng hiệu có dấu x − b.
    const difference = rgb ? rgbResidual(frame, background, pixel, pixelCount) : frame[pixel] - background[pixel];
    // Cả điểm tối hơn lẫn sáng hơn nền đều có thể là vật thể.
    const magnitude = Math.abs(difference);
    // Giữ giá trị gốc của phần dư để còn biết dấu ở ảnh xám.
    residual[pixel] = difference;
    // Cộng độ lớn sai lệch của điểm này.
    absoluteSum += magnitude;
    // Cộng bình phương sai lệch của điểm này.
    squareSum += difference ** 2;
    // Chỉ chọn điểm vượt hẳn ngưỡng do người dùng đặt.
    if (magnitude > threshold) {
      // Ghi màu trắng cho tiền cảnh, các điểm còn lại vẫn bằng 0.
      mask[pixel] = 255;
      // Tăng diện tích tiền cảnh thêm một điểm ảnh.
      foregroundPixels++;
    }
  }
  // Chia các tổng cho số điểm và lấy căn của sai số bình phương trung bình.
  return { residual, mask, foregroundPixels, mae: absoluteSum / pixelCount, rmse: Math.sqrt(squareSum / pixelCount) };
}

// CHIẾU — Tính cᵢ = uᵢᵀx cho mọi hướng có giá trị kỳ dị khác 0 về mặt số học.
function projectionCoefficients(basis, frame) {
  // Mỗi hướng độc lập của nền cần một hệ số.
  const coefficients = new Float64Array(basis.rank);
  // Duyệt theo hàng để đọc liên tiếp các phần tử của U.
  for (let row = 0; row < basis.rows; row++) {
    // Lấy x[r] dùng chung cho mọi tích vô hướng.
    const value = frame[row];
    // Mỗi hàng U chứa p phần tử, kể cả khi hạng số nhỏ hơn p.
    const offset = row * basis.p;
    // Cộng U[r,i] · x[r] vào hệ số cᵢ của hướng thứ i.
    for (let i = 0; i < coefficients.length; i++) coefficients[i] += basis.U[offset + i] * value;
  }
  // Trả về các tọa độ của khung trên cơ sở nền.
  return coefficients;
}

// DỰNG NỀN — Các hạng k được truyền vào theo thứ tự tăng để tái dùng tổng từng phần.
function rankEstimates(basis, coefficients, ranks) {
  // Mỗi hạng cần một vectơ kết quả có cùng số hàng với U.
  const byRank = new Map(ranks.map((rank) => [rank, new Float64Array(basis.rows)]));
  // Tính riêng từng phần tử của ảnh nền.
  for (let row = 0; row < basis.rows; row++) {
    // Xác định đầu hàng đang đọc trong U.
    const offset = row * basis.p;
    // Bắt đầu ở hướng thứ nhất, có chỉ số 0.
    let i = 0;
    // Với k = 0, nền khởi đầu là vectơ không.
    let sum = 0;
    // Duyệt lần lượt các mốc k đã sắp xếp.
    for (const [rank, estimate] of byRank) {
      // Chỉ cộng thêm những hướng chưa dùng ở mốc trước.
      while (i < rank) {
        // Đóng góp của hướng i tại hàng r là U[r,i] · cᵢ.
        sum += basis.U[offset + i] * coefficients[i];
        // Chuyển sang hướng kế tiếp.
        i++;
      }
      // Lưu bₖ[r] vừa tính tại mốc hạng hiện tại.
      estimate[row] = sum;
    }
  }
  // Tra cứu nền từng hạng bằng khóa k.
  return byRank;
}

// TÁCH NỀN — Chuẩn hóa sáng nếu được bật, chiếu lên Uₖ rồi đặt ngưỡng phần dư.
export function separateBackground(basis, frame, requestedRank, threshold, stabilize = false, previous = identity, options = {}) {
  // Khung mới phải nằm trong cùng không gian với các cột đã học.
  if (!basis || frame.length !== basis.rows) throw new Error('Hãy thu nền ở độ phân giải đang sử dụng.');
  // Chọn cách đọc dữ liệu dựa trên mô hình lúc thu nền.
  const rgb = basis.channels === 3;
  // Ảnh RGB có ba hàng dữ liệu ứng với mỗi vị trí không gian.
  const pixelCount = rgb ? basis.rows / 3 : basis.rows;
  // Chuẩn hóa k thành số nguyên trong [0, rank], dùng 0 khi đầu vào không hữu hạn.
  const clampRank = (rank) => Number.isFinite(rank) ? Math.min(basis.rank, Math.max(0, Math.floor(rank))) : 0;
  // Xác định số hướng được giữ cho kết quả chính.
  const rank = clampRank(requestedRank);
  // Chuẩn hóa và loại trùng các hạng cần so sánh thêm.
  const requestedRanks = [...new Set((options.ranks ?? []).map(clampRank))];
  // Chỉ tạo ảnh xem trước khi nhận được hạng hữu hạn.
  const previewRank = Number.isFinite(options.previewRank) ? clampRank(options.previewRank) : undefined;
  // Gộp các hạng cần dựng, loại trùng rồi sắp tăng để cộng dồn.
  const ranks = [...new Set([rank, ...requestedRanks, ...(previewRank === undefined ? [] : [previewRank])])].sort((a, b) => a - b);
  // Khi tắt ổn định sáng, dùng phép biến đổi đồng nhất.
  const lighting = stabilize ? estimateLighting(basis.reference, frame, pixelCount, rgb, previous) : identity;
  // Tách hai hệ số của mô hình ánh sáng.
  const { gain, offset } = lighting;
  // Đưa ảnh về thang sáng lúc học bằng x = (y − offset)/gain.
  const normalized = gain === 1 && offset === 0 ? frame : frame.map((value) => (value - offset) / gain);
  // Ban đầu, vectơ đem chiếu là chính khung đã chuẩn hóa.
  let projectionInput = normalized;
  // Nếu có cơ sở nền và bật ổn định sáng, giảm ảnh hưởng của điểm ngoại lai lên phép chiếu.
  if (stabilize && basis.rank > 0) {
    // Sao chép trước khi sửa để giữ khung thật cho phép tính phần dư.
    projectionInput = normalized.slice();
    // Dùng trung bình các khung nền làm mốc nhận diện ngoại lai.
    const reference = basis.reference;
    // Đặt mức sàn 12 để dao động nhỏ không bị thay thế quá dễ.
    const outlierThreshold = Math.max(12, threshold);
    // So sánh mỗi điểm ảnh với mốc tham chiếu.
    for (let pixel = 0; pixel < pixelCount; pixel++) {
      // Với màu, dùng RMS của sai lệch trên ba kênh.
      const difference = rgb ? rgbResidual(normalized, reference, pixel, pixelCount)
        // Với ảnh xám, dùng trị tuyệt đối của hiệu.
        : Math.abs(normalized[pixel] - reference[pixel]);
      // Giữ nguyên điểm còn đủ gần nền.
      if (difference <= outlierThreshold) continue;
      // Với điểm ngoại lai, sửa đồng bộ các kênh.
      for (let channel = 0; channel < (rgb ? 3 : 1); channel++) {
        // Vị trí của kênh c là p + cN trong vectơ ghép.
        const index = pixel + channel * pixelCount;
        // Chỉ thay điểm của vectơ dùng để tính hệ số chiếu.
        projectionInput[index] = reference[index];
      }
    }
  }
  // Tính các hệ số c = Uᵀz trên vectơ đem chiếu z.
  const coefficients = projectionCoefficients(basis, projectionInput);
  // Dựng từng nền bₖ = Uₖcₖ.
  const estimates = rankEstimates(basis, coefficients, ranks);
  // Giữ nền hạng đã chọn ở độ chính xác đầy đủ.
  const estimateRaw = estimates.get(rank);
  // So khung thật đã chuẩn hóa với nền số thực trước khi làm tròn để hiển thị.
  const { residual, mask, ...svdMetrics } = measureDifference(normalized, estimateRaw, pixelCount, rgb, threshold);
  // Gom các chỉ số đánh giá của phương pháp SVD.
  const metrics = { svd: svdMetrics };
  // Chuẩn bị chỗ cho dữ liệu đối chiếu tùy chọn.
  const comparison = {};
  // Theo mặc định, tính thêm kết quả trừ nền trung bình.
  if (options.compareMean !== false) {
    // Đổi tên phần dư và mặt nạ để phân biệt hai phương pháp.
    const { residual: meanResidual, mask: meanMask, ...meanMetrics } = measureDifference(
      // Dùng cùng khung và ngưỡng, với nền cố định bằng trung bình lúc học.
      normalized, basis.reference, pixelCount, rgb, threshold,
    );
    // Gắn ảnh chênh lệch và mặt nạ của phương pháp đối chiếu.
    Object.assign(comparison, { meanResidual, meanMask });
    // Lưu MAE, RMSE và số điểm tiền cảnh của nền trung bình.
    metrics.mean = meanMetrics;
  }
  // Đổi nền sang byte 0–255 dành cho hiển thị.
  const estimate = new Uint8ClampedArray(estimateRaw);
  // Tạo kết quả cho từng hạng được yêu cầu thêm.
  const rankViews = requestedRanks.map((viewRank) => {
    // Tái sử dụng kết quả nếu hạng trùng với ảnh chính.
    if (viewRank === rank) return { rank, estimate, residual, mask };
    // Lấy nền số thực của hạng đang xét.
    const raw = estimates.get(viewRank);
    // Đánh giá bằng cùng tiêu chí và ngưỡng.
    const difference = measureDifference(normalized, raw, pixelCount, rgb, threshold);
    // Trả ảnh nền dạng byte kèm phần dư và mặt nạ.
    return { rank: viewRank, estimate: new Uint8ClampedArray(raw), residual: difference.residual, mask: difference.mask };
  });
  // Đóng gói cả dữ liệu hiển thị lẫn số liệu dùng để phân tích.
  return {
    // Giữ cả hai phiên bản nền và số điểm vượt ngưỡng.
    estimate, estimateRaw, residual, mask, lighting, foregroundPixels: svdMetrics.foregroundPixels,
    // Trả khung chuẩn hóa, tọa độ chiếu và chỉ số đối chiếu.
    analysisFrame: normalized, coefficients, ...comparison, metrics,
    // Chỉ lượng tử hóa ảnh xem trước khi có yêu cầu.
    rankViews, previewEstimate: previewRank === undefined ? undefined : new Uint8ClampedArray(estimates.get(previewRank)),
  };
}

// Lấy một cột U để quan sát hướng nền tương ứng.
function basisMode(basis, index) {
  // Kiểm tra chỉ số nguyên thuộc các cột độc lập đã học.
  if (!basis || !Number.isInteger(index) || index < 0 || index >= basis.rank) {
    // Báo lỗi thay vì đọc ngoài mảng.
    throw new RangeError('Thành phần cơ sở nền không hợp lệ.');
  }
  // Trích U[r,index] ở từng hàng, dùng số thực 32 bit để truyền ảnh cơ sở.
  return Float32Array.from({ length: basis.rows }, (_, row) => basis.U[row * basis.p + index]);
}

// GIAO TIẾP WORKER — Chỉ đăng ký bộ nhận khi có môi trường self.
if (typeof self !== 'undefined') {
  // Giữ kết quả phân rã để dùng cho nhiều khung liên tiếp.
  let basis;
  // Bắt đầu với ánh sáng chưa hiệu chỉnh.
  let lighting = identity;
  // Xử lý từng yêu cầu từ luồng giao diện.
  self.onmessage = async ({ data: message }) => {
    // id ghép phản hồi với yêu cầu, kind chọn phép xử lý.
    const { id, kind } = message;
    // Đánh dấu thời điểm bắt đầu để đo thời gian xử lý.
    const started = performance.now();
    try {
      if (kind === 'load-study' || kind === 'learn') {
        if (kind === 'load-study') {
          // Nạp trực tiếp các thừa số đã lưu để bắt đầu chiếu khung mô phỏng.
          const response = await fetch(studyBackgroundUrl);
          if (!response.ok) throw new Error('Không nạp được tệp nền mô phỏng. Hãy bấm Chạy mô phỏng để thử lại.');
          basis = decodeStudyBackground(await response.arrayBuffer(), message.width, message.height);
        } else {
          // Chỉ phân rã SVD khi nhận đủ khung từ camera.
          basis = learnBackground(message.frames, message.pixelCount, message.channels);
        }
        // Bỏ tham số sáng cũ vì nền tham chiếu đã đổi.
        lighting = identity;
        // Lấy các thông số ma trận cần gửi cho giao diện.
        const { reference: mean, Vt, rows, cols, p } = basis;
        // Trích tối đa ba hướng đầu để xem trước.
        const modes = Array.from({ length: Math.min(3, basis.rank) }, (_, index) => basisMode(basis, index));
        // Gửi tóm tắt mô hình, giữ U đầy đủ trong Worker.
        self.postMessage({
          // Kèm thời gian học và hạng số của D.
          id, kind, elapsed: performance.now() - started, numericalRank: basis.rank,
          // Kèm phổ kỳ dị, hướng mẫu, trung bình và kích thước phân rã.
          spectrum: Array.from(basis.s), modes, mean, Vt, rows, cols, p,
        // Chuyển quyền sở hữu bộ đệm các bản sao cột U để tránh sao chép thêm.
        }, modes.map((mode) => mode.buffer));
      }
      // Đáp ứng yêu cầu xem một hướng cụ thể.
      if (kind === 'mode') {
        // Đọc chỉ số cột cần trích.
        const { index } = message;
        // Tách cột này khỏi cơ sở đang giữ.
        const mode = basisMode(basis, index);
        // Gửi trực tiếp bộ đệm của cột đã sao chép.
        self.postMessage({ id, kind, index, mode }, [mode.buffer]);
      }
      // Xử lý một khung mới bằng cơ sở có sẵn.
      if (kind === 'separate') {
        // Đọc vectơ ảnh từ yêu cầu.
        const { frame } = message;
        // Dùng hạng, ngưỡng và lựa chọn ổn định sáng của giao diện.
        const result = separateBackground(basis, frame, message.rank, message.threshold, message.stabilize, lighting, message);
        // Lưu lại tham số sáng cho lần ước lượng kế tiếp.
        lighting = result.lighting;
        // Tập hợp các mảng của khung và các ảnh so sánh.
        const arrays = [frame, ...Object.values(result), ...result.rankViews.flatMap((view) => Object.values(view))];
        // Chọn các ArrayBuffer duy nhất để tránh chuyển một bộ đệm hai lần.
        const transfer = [...new Set(arrays.map((value) => value?.buffer).filter((buffer) => buffer instanceof ArrayBuffer))];
        // Gửi kết quả và chuyển quyền sở hữu các bộ đệm đã chọn.
        self.postMessage({ id, kind, elapsed: performance.now() - started, frame, ...result }, transfer);
      }
      // Đặt lại trạng thái khi giao diện kết thúc phiên.
      if (kind === 'reset') {
        // Bỏ tham chiếu đến cơ sở cũ để có thể thu hồi bộ nhớ.
        basis = undefined;
        // Đưa hệ số sáng về mặc định.
        lighting = identity;
      }
    // Bắt lỗi tính toán để Worker tiếp tục nhận yêu cầu khác.
    } catch (error) {
      // Gửi mô tả lỗi kèm mã yêu cầu cho giao diện.
      self.postMessage({ id, kind: 'error', message: error.message });
    }
  };
}
