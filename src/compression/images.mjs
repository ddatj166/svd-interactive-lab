// Tạo và giải mã ảnh đầu vào trước khi chuyển dữ liệu sang images-worker.mjs.
import { createFrame, landscape, stillBackground, sequenceSample, uploadedFrame, catSamples, catFrame, cameramanFrame } from './image-sources.mjs';

// Giao diện ảnh. Luồng chính đi từ chooseSource → prepare → schedule → present.
// Worker chịu trách nhiệm tính SVD và dựng ảnh, còn tệp này đọc nguồn và hiển thị kết quả.

// Số đo trên giao diện dùng dấu phẩy thập phân và tối đa hai chữ số lẻ.
const number = new Intl.NumberFormat('vi-VN', {maximumFractionDigits: 2});
// Bảng ma trận cần thêm hai chữ số lẻ để phân biệt các hệ số nhỏ.
const matrixNumber = new Intl.NumberFormat('vi-VN', {maximumFractionDigits: 4});
// Nội dung từng bài được tra theo khóa kind. Trang trình chiếu dùng compression.
const tabData = {
  // Khi nén, A là ảnh gốc và Aₖ là tổng k thành phần đầu.
  compression: {
    matrix: 'A', fit: 'Ảnh sau nén', error: 'Phần mất khi nén · A − Aₖ',
    prompt: 'Giữ bao nhiêu thành phần để còn đọc được chữ hoặc thấy đường viền?',
    formula: 'Aₖ = ∑ᵢ₌₁ᵏ σᵢuᵢvᵢᵀ',
    notes: 'Một ảnh xám là ma trận H × W. Ảnh RGB phân rã riêng ba kênh. Giữ k cặp vectơ và giá trị kỳ dị cần k(H + W + 1) hệ số mỗi kênh. Bản dựng vẫn có H × W pixel. Kích thước tệp PNG do bộ mã hóa PNG quyết định.',
  },
  // Khi khử nhiễu, Y là ảnh quan sát, A là ảnh sạch nếu có.
  denoise: {
    matrix: 'Y', fit: 'Ảnh sau khử nhiễu', error: 'Phần dư Y − Yₖ',
    prompt: 'Tăng k làm ảnh gần ảnh nhiễu hơn. Chất lượng so với ảnh sạch thay đổi thế nào?',
    formula: 'Y = A + N,  Yₖ = ∑ᵢ₌₁ᵏ σᵢ(Y)uᵢvᵢᵀ',
    notes: 'Ảnh có cấu trúc lặp có thể tập trung năng lượng vào vài thành phần. Giữ quá ít thành phần làm mất chi tiết. Giữ đủ hạng dựng lại cả nhiễu. MSE và PSNR dùng pixel 8 bit và chỉ hiện khi có ảnh sạch tham chiếu.',
  },
  // Với ảnh tĩnh, ngưỡng τ biến độ lớn phần dư thành mặt nạ nhị phân.
  background: {
    matrix: 'A', fit: 'Nền ước lượng', error: 'Độ lớn phần dư',
    prompt: 'Khi nào một vùng rõ ràng là vật thể nhưng vẫn biến mất khỏi mặt nạ?',
    formula: 'L = Aₖ,  R = A − L,  Mᵢⱼ = 1 nếu |Rᵢⱼ| > τ',
    notes: 'SVD dựng phần hạng thấp. Ngưỡng hóa phần dư tạo mặt nạ, sau đó mặt nạ được gắn vào kênh alpha của ảnh gốc. Vật thể hình chữ nhật trên nền đen có thể thuộc hạng 1 và biến mất hoàn toàn khỏi phần dư.',
  },
};

// Mỗi ô kết quả có một canvas và chú thích dùng chung nhãn.
function canvasPane(label, key, extra = '') {
  // Khóa data-pane nối ô ảnh với đúng mảng pixel do Worker trả về.
  return `<figure class="image-pane ${extra}" data-pane="${key}">
    <div class="image-canvas-wrap"><canvas role="img" aria-label="${label}"></canvas></div>
    <figcaption>${label}</figcaption></figure>`;
}

// Đặt một mảng RGBA lên canvas theo đúng kích thước ảnh.
function put(canvas, data, w, h) {
  // Cập nhật chiều rộng bộ đệm.
  canvas.width = w;
  // Cập nhật chiều cao trước khi ghi vì đổi cỡ sẽ xóa canvas.
  canvas.height = h;
  // Ghi trực tiếp các byte màu, bắt đầu từ pixel (0, 0).
  canvas.getContext('2d').putImageData(new ImageData(data, w, h), 0, 0);
}

// Tím đánh dấu các giá trị kỳ dị được giữ.
const retainedColor = '#6745a9';
// Nâu đánh dấu phần bỏ đi.
const discardedColor = '#a75c36';

// Vẽ phổ σ giảm dần và đường phân chia ở hạng k.
function plotCompressionSpectrum(canvas, values, k) {
  // Lấy bút vẽ 2D của biểu đồ.
  const g = canvas.getContext('2d');
  // Đổi chiều rộng bộ đệm, đồng thời xóa biểu đồ cũ.
  const width = canvas.width = 640;
  // Dùng chiều cao cố định để so sánh giữa các lần vẽ.
  const height = canvas.height = 228;
  // Chừa lề hai bên.
  const padding = 10;
  // Các cột cùng xuất phát từ đường đáy.
  const baseline = height - padding;
  // Chia đều vùng ngang cho số cột, tránh chia cho 0 nếu mảng rỗng.
  const step = (width - 2 * padding) / Math.max(1, values.length);
  // Khe hở chiếm 24% mỗi ô và tối đa 6 pixel.
  const gap = Math.min(6, step * 0.24);
  // Chuẩn hóa theo σ₁ lớn nhất, dùng 1 khi toàn bộ phổ bằng 0.
  const max = values[0] || 1;
  // Duyệt từng σ theo thứ tự đã sắp.
  values.forEach((value, index) => {
    // Bỏ qua cột bằng 0 để không vẽ nhầm thành một giá trị dương.
    if (value <= 0) return;
    // Trừ khe hở khỏi khoảng cách giữa hai tâm cột.
    const barWidth = step - gap;
    // Giữ cột dương cao ít nhất một pixel để nhìn thấy các σ nhỏ.
    const barHeight = Math.max(1, value / max * (baseline - 20));
    // Chỉ số mảng bắt đầu từ 0 nên k cột đầu thỏa index < k.
    g.fillStyle = index < k ? retainedColor : discardedColor;
    // Mỗi cột có đường bao riêng.
    g.beginPath();
    // Neo góc trên trái theo chỉ số cột và chiều cao tính từ đáy.
    g.roundRect(padding + index * step + gap / 2, baseline - barHeight,
      // Giới hạn bán kính bo góc theo cả hai chiều cột.
      barWidth, barHeight, Math.min(4, barWidth / 2, barHeight / 2));
    // Tô cột bằng màu của nhóm giữ hoặc bỏ.
    g.fill();
  });
  // Chọn xám nhạt cho trục ngang.
  g.strokeStyle = '#a4a9b0';
  // Bắt đầu đường trục riêng.
  g.beginPath();
  // Đặt đầu trục sát dưới đáy cột.
  g.moveTo(padding, baseline + 1);
  // Kéo trục tới lề phải.
  g.lineTo(width - padding, baseline + 1);
  // Vẽ trục liền nét.
  g.stroke();
  // Chỉ kẻ ranh giới khi cả hai nhóm đều có phần tử trong vùng đang vẽ.
  if (k > 0 && k < values.length) {
    // Sau k khoảng ngang là vị trí phân chia.
    const boundary = padding + k * step;
    // Xen kẽ 6 pixel nét và 5 pixel trống.
    g.setLineDash([6, 5]);
    // Bắt đầu đường phân chia.
    g.beginPath();
    // Đặt bút tại đáy.
    g.moveTo(boundary, baseline);
    // Kéo thẳng lên lề trên.
    g.lineTo(boundary, padding);
    // Vẽ đường đứt nét.
    g.stroke();
  }
}

// Vẽ đường năng lượng, sai số, số hệ số hoặc phổ theo chế độ được chọn.
function plot(canvas, result, mode) {
  // Đường sai số và số hệ số có cả điểm k = 0.
  const isCurve = mode === 'mse' || mode === 'count';
  // Lấy kích thước ảnh và danh sách hạng theo từng kênh.
  const {width, height, ks, channel} = result;
  // Chọn hạng ứng với kênh đang xem.
  const k = ks[channel];
  // Khi xem MSE, dùng đường sai số đã tính trong Worker.
  const spectrum = mode === 'mse' ? result.curve : mode === 'count'
    // Số hệ số của mỗi thành phần bằng chiều dài u, chiều dài v và một σ cho mỗi kênh.
    ? Float64Array.from(result.curve, (_, rank) => rank * (width + height + 1) * ks.length)
    // Các chế độ còn lại dùng trực tiếp dãy σ.
    : result.spectrum;
  // Chỉ đối chiếu phổ ảnh sạch khi trục ngang là chỉ số kỳ dị.
  const clean = isCurve ? null : result.cleanSpectrum;
  // Lấy ngữ cảnh vẽ của canvas.
  const g = canvas.getContext('2d');
  // Chiều rộng vùng vẽ tính bằng pixel.
  const w = canvas.width = 580;
  // Chiều cao vùng vẽ.
  const h = canvas.height = 175;
  // Chừa chỗ cho nhãn trục tung.
  const left = 52;
  // Giữ phần cuối đường trong lề phải.
  const right = w - 18;
  // Chừa chỗ cho nhãn trục hoành.
  const bottom = h - 30;
  // Chừa khoảng trống phía trên đỉnh đường.
  const top = 16;
  // Dùng cùng thang đo cho hai phổ và giữ mẫu số dương.
  const max = Math.max(1, ...spectrum, ...(clean || []));
  // Ánh xạ chỉ số đầu và cuối vào hai mép vùng đồ thị.
  const x = i => left + i / Math.max(1, spectrum.length - 1) * (right - left);
  // Chiều cao khả dụng sau khi trừ lề.
  const extent = bottom - top;
  // Xóa nét của lần vẽ trước.
  g.clearRect(0, 0, w, h);
  // Đặt cỡ chữ cho các nhãn.
  g.font = '12px system-ui';
  // Màu nhãn trục.
  const axisColor = '#615b6d';
  // Màu đường dữ liệu chính.
  const seriesColor = '#6745a9';
  // Dùng màu trục để ghi số.
  g.fillStyle = axisColor;
  // Kẻ lưới nhạt phía sau đường dữ liệu.
  g.strokeStyle = '#ded7e9';
  // Năm vạch chia trục tung thành bốn khoảng bằng nhau.
  for (let i = 0; i <= 4; i++) {
    // Tọa độ y của canvas giảm khi giá trị tăng.
    const y = bottom - i / 4 * extent;
    // Tạo đường lưới riêng cho mỗi mức.
    g.beginPath();
    // Bắt đầu ở mép trái.
    g.moveTo(left, y);
    // Kết thúc ở mép phải.
    g.lineTo(right, y);
    // Vẽ vạch ngang.
    g.stroke();
    // Thang năng lượng dùng phần trăm, các thang khác dùng giá trị thực.
    g.fillText(mode === 'energy' ? (i * 25) + '%' : number.format(i / 4 * max), 3, y + 4);
  }
  // Vẽ một dãy số theo màu được chỉ định.
  function draw(values, color) {
    // Tổng σ² là bình phương chuẩn Frobenius của ma trận.
    const sum = mode === 'energy' ? values.reduce((n, s) => n + s * s, 0) : 0;
    // Ban đầu chưa giữ thành phần nào.
    let cumulative = 0;
    // Khởi tạo đường gấp khúc.
    g.beginPath();
    // Mỗi phần tử tạo một điểm trên đường.
    values.forEach((value, i) => {
      // Cộng thêm năng lượng của thành phần hiện tại.
      cumulative += value * value;
      // Chuẩn hóa theo tổng năng lượng hoặc theo tung độ lớn nhất.
      const relative = mode === 'energy' ? (sum ? cumulative / sum : 0) : value / max;
      // Đổi tỷ lệ vừa tính thành tọa độ trên canvas.
      const y = bottom - relative * extent;
      // Đặt bút tại điểm đầu.
      if (i === 0) g.moveTo(x(i), y);
      // Nối các điểm sau theo thứ tự.
      else g.lineTo(x(i), y);
      // Dãy chỉ có một điểm cần một đoạn ngắn để nhìn thấy.
      if (values.length === 1) g.lineTo(x(i) + 2, y);
    });
    // Phân biệt đường tham chiếu và đường chính bằng màu.
    g.strokeStyle = color;
    // Nét dày hai pixel.
    g.lineWidth = 2;
    // Vẽ toàn bộ đường một lần.
    g.stroke();
  }
  // Nếu có ảnh sạch, vẽ phổ tham chiếu trước.
  if (clean) draw(clean, '#b17d49');
  // Vẽ dữ liệu đang phân tích lên trên.
  draw(spectrum, seriesColor);
  // Với phổ, k = 0 chưa ứng với cột nào.
  if (k > 0 || isCurve) {
    // Đường theo hạng bắt đầu ở 0, chỉ số σ bắt đầu ở 1.
    const position = x(isCurve ? k : k - 1);
    // Dùng nét đứt để phân biệt mốc k với dữ liệu.
    g.setLineDash([4, 4]);
    // Tô mốc cùng màu đường chính.
    g.strokeStyle = seriesColor;
    // Tạo đường thẳng đứng mới.
    g.beginPath();
    // Xuất phát từ trục hoành.
    g.moveTo(position, bottom);
    // Kéo đến mép trên.
    g.lineTo(position, top);
    // Vẽ mốc k.
    g.stroke();
    // Khôi phục nét liền cho lần vẽ sau.
    g.setLineDash([]);
    // Chữ ghi hạng dùng cùng màu với mốc.
    g.fillStyle = seriesColor;
    // Dịch nhãn sang trái khi k gần mép phải.
    g.fillText('k = ' + k, Math.min(right - 45, position + 6), top + 10);
  }
  // Trở lại màu của nhãn trục.
  g.fillStyle = axisColor;
  // Ghi giá trị đầu trục theo loại đồ thị.
  g.fillText(isCurve ? '0' : '1', left, h - 8);
  // Đặt tên đại lượng ở giữa trục.
  g.fillText(isCurve ? 'Hạng k' : 'Chỉ số i', (left + right) / 2 - 23, h - 8);
  // Căn nhãn cuối về bên trái điểm neo để không tràn khung.
  g.textAlign = 'right';
  // Trừ một nếu chỉ số đầu bằng 0.
  g.fillText(String(spectrum.length - Number(isCurve)), right, h - 8);
}

// Gắn giao diện vào root. Mỗi lần mở tab có trạng thái và Worker riêng.
function mount(root, kind) {
  // Chọn nội dung tương ứng với bài đang chạy.
  const config = tabData[kind];
  // Cờ cho bài tách nền ảnh tĩnh hoặc chuỗi ảnh.
  const background = kind === 'background';
  // Cờ cho bài khử nhiễu.
  const denoise = kind === 'denoise';
  // Trang trình chiếu gọi nhánh nén ảnh.
  const compression = kind === 'compression';
  // Hai bài dùng ảnh đơn hỗ trợ dán ảnh.
  const acceptsClipboard = compression || denoise;
  // Ghép nhãn và điều khiển trong cùng phần tử để bấm nhãn cũng chọn được ô.
  const field = (label, control) => `<label class="image-field"><span>${label}</span>${control}</label>`;
  // Mỗi cặp gồm giá trị gửi vào chương trình và chữ người dùng thấy.
  const opts = items => items.map(([value, label]) => `<option value="${value}">${label}</option>`).join('');
  // Dùng data-input để tìm lại danh sách theo tên.
  const select = (id, items) => `<select data-input="${id}">${opts(items)}</select>`;
  // Thanh trượt và ô đọc giá trị dùng chung khóa id.
  const slider = (id, min, max, value) =>
    `<div class="image-slider"><input data-input="${id}" type="range" min="${min}" max="${max}" value="${value}">
       <output data-value="${id}">${value}</output></div>`;
  // Nhóm tùy chọn hạng liên kết k nhập tay với mục tiêu năng lượng hoặc ngưỡng σ.
  const rankFields = `${field('Cách chọn', select('rule', [['rank', 'Theo hạng k'], ['energy', 'Theo % năng lượng'], ...(denoise ? [['sigma', 'Theo ngưỡng σ']] : [])]))}
      <div data-rule="rank">${compression ? '' : field('Hạng k', slider('rank', 0, 100, background ? 1 : 12))}
      ${field('Nhập k', '<input data-input="rankNumber" type="number" min="0" max="100" value="' + (background ? 1 : 12) + '">')}</div>
      <div data-rule="energy" hidden>${field('Năng lượng giữ lại (%)', slider('energy', 0, 100, 95))}</div>`;
  // Cột trái chọn ảnh mẫu, tệp, clipboard và số kênh. Cột phải hiển thị kết quả.
  // Các nhóm HTML bên dưới trao đổi với mã xử lý qua thuộc tính data-*.
  // • image-controls chứa nguồn ảnh, chế độ màu và trạng thái tải.
  // • image-panes gắn mỗi data-pane với ảnh gốc A, ảnh dựng Aₖ hoặc phần dư A − Aₖ.
  // • image-spectrum ghép thanh hạng k với phổ σ, hai nhóm màu và chú giải.
  // • MathML dùng cùng k cho chỉ số dưới A và cận trên tổng σᵢuᵢvᵢᵀ.
  // • compression-energy-meter nhận tỷ lệ tổng σᵢ² được giữ trên tổng σᵢ².
  // • image-components chứa từng nhóm bốn ảnh hạng 1, màu thể hiện dấu của hệ số.
  // • detail-only đánh dấu các ô phụ được ẩn trong trình chiếu.
  root.innerHTML = `<div class="lab-grid image-lab ${compression ? 'image-compression' : ''}">
    <aside class="panel controls image-controls" aria-label="Điều khiển thí nghiệm">
      <h3 class="image-control-title">${compression ? 'Nguồn ảnh' : 'Thiết lập thí nghiệm'}</h3>
      ${background ? field('Phương pháp', select('method', [['single', 'Một ảnh'], ['sequence', 'Chuỗi cùng cảnh']])) : ''}
      ${field('Ảnh mẫu', select('sample', background
        ? [['plain', 'Nền đơn giản'], ['texture', 'Cảnh nhiều chi tiết'], ['rectangle', 'Phản ví dụ hạng 1']]
        : [...(compression ? [['cameraman', 'Người quay phim'], ...Object.entries(catSamples).map(([id, sample]) => [id, sample.label])] : []), ['texture', 'Phong cảnh và chữ'], ['plain', 'Phong cảnh đơn giản']]))}
      ${field(background ? 'Tải ảnh hoặc chuỗi ảnh' : 'Tải ảnh của bạn', '<input data-input="files" type="file" accept="image/*">')}
      ${acceptsClipboard ? `<div>
        <button type="button" data-action="paste-image">Dán ảnh từ clipboard</button>
        <p class="muted" data-text="clipboard" role="status">Bạn cũng có thể nhấn Ctrl+V trong tab này.</p>
      </div>` : ''}
      <p class="image-source muted" data-text="source"></p>
      ${field('Ma trận đầu vào', select('color', [['gray', 'Ảnh xám'], ['rgb', 'RGB · ba kênh']]))}
      ${denoise ? `<h4>Nhiễu đầu vào</h4>
        ${field('Tham chiếu', select('noiseInput', [['simulate', 'Sinh từ ảnh sạch'], ['existing', 'Ảnh đã có nhiễu']]))}
        <div data-noise-fields>
        ${field('Loại nhiễu', select('noise', [['gaussian', 'Gaussian'], ['uniform', 'Phân phối đều'], ['impulse', 'Muối tiêu']]))}
        ${field('Độ nhiễu', slider('amount', 0, 65, 24))}
        ${field('Seed', '<input data-input="seed" type="number" min="0" max="4294967295" value="2026">')}
        </div>` : ''}
      ${compression ? '' : `<h4>Giữ thành phần</h4>${rankFields}`}
      ${denoise ? `<div data-rule="sigma" hidden>${field('Giữ σ lớn hơn ngưỡng', slider('sigma', 0, 100, 20))}</div>` : ''}
      ${background ? `${field('Ngưỡng mask τ (mức sáng)', slider('threshold', 0, 255, 28))}
        <div data-sequence hidden>
          ${field('Số khung dùng', slider('frames', 2, 12, 12))}
          ${field('Chỉ số khung t', slider('frame', 1, 12, 7))}
        </div>` : ''}
      <div class="actions image-actions"><button type="button" data-action="reset">Đặt lại</button>
        <button type="button" data-action="download" disabled>Tải kết quả PNG</button></div>
      <p class="image-status muted" role="status" data-text="status"></p>
    </aside>
    <div class="content-stack image-main">
      <section class="panel image-result-panel">
        <div class="section-head image-panel-head"><div><h2>Kết quả trực quan</h2><p class="muted">${config.prompt}</p></div>
          <label class="image-zoom muted">Zoom ${select('zoom', [['1', '1×'], ['1.5', '1,5×'], ['2', '2×']])}</label></div>
        <div class="image-panes" aria-live="off">
          ${denoise ? canvasPane('Ảnh sạch tham chiếu', 'clean') : ''}
          ${canvasPane(denoise ? 'Ảnh nhiễu' : 'Ảnh gốc', 'original')}
          ${canvasPane(config.fit, 'fit')}
          ${canvasPane(config.error, 'error')}
          ${denoise ? canvasPane('Sai số so với ảnh sạch', 'cleanError', 'detail-only') : ''}
          ${background ? canvasPane('Mặt nạ tiền cảnh', 'mask') + canvasPane('Kết quả nền trong suốt', 'result') : ''}
        </div>
        ${compression ? `<details class="image-comparison detail-only"><summary>So sánh trên cùng một ảnh</summary>
          <div class="image-wipe"><canvas data-wipe="original"></canvas><canvas data-wipe="fit"></canvas></div>
          ${field('Kéo đường chia ảnh', slider('wipe', 0, 100, 50))}</details>` : ''}
        ${compression ? '<p class="image-residual-note muted" data-text="residualHint">Vùng càng sáng có sai khác càng lớn. Giá trị hiển thị được khuếch đại để dễ quan sát.</p>' : ''}
        <label class="image-check detail-only"><input type="checkbox" data-input="signed"> Phần dư có dấu <span class="muted">(xám là 0)</span></label>
        <div class="metrics image-metrics" data-area="metrics"></div>
        ${denoise ? '<div class="image-rank-comparison detail-only" data-area="comparison" hidden></div>' : ''}
      </section>
      <section class="panel image-plot-panel ${compression ? 'image-spectrum' : ''}" aria-label="Phổ giá trị kỳ dị">
        ${compression ? `<div class="image-spectrum-rank">
          <label for="compression-rank">Hạng <i>k</i></label>
          <output data-value="rank" for="compression-rank">12 / —</output>
          <input id="compression-rank" data-input="rank" type="range" min="0" max="100" value="12" disabled aria-keyshortcuts="ArrowLeft ArrowRight">
        </div>
        <div class="image-rank-actions">
          <span aria-label="Mũi tên trái giảm, mũi tên phải tăng hạng k"><kbd>←</kbd> <kbd>→</kbd> ±1</span>
        </div>` : ''}
        <h2 class="image-plot-title" data-text="plotTitle">Giá trị kỳ dị</h2>
        <canvas data-chart role="img" aria-label="Biểu đồ phổ giá trị kỳ dị"></canvas>
        ${compression ? `<div data-area="spectrum-legend" hidden>
          <div class="image-spectrum-axis" aria-hidden="true"><span>1</span><span data-text="lastIndex"></span></div>
          <div class="image-spectrum-legend">
            <span class="image-spectrum-retained" data-text="retained"></span>
            <span class="image-spectrum-discarded" data-text="discarded"></span>
          </div>
        </div>
        <div class="image-spectrum-summary">
          <math display="block">
            <msub><mi>A</mi><mn data-text="formulaRank">12</mn></msub><mo>=</mo>
            <munderover><mo>∑</mo><mrow><mi>i</mi><mo>=</mo><mn>1</mn></mrow><mn data-text="formulaLimit">12</mn></munderover>
            <msub><mi>σ</mi><mi>i</mi></msub><msub><mi>u</mi><mi>i</mi></msub>
            <msubsup><mi>v</mi><mi>i</mi><mi>T</mi></msubsup>
          </math>
          <div class="image-spectrum-energy">
            <label for="compression-energy-meter">Năng lượng giữ lại</label>
            <strong data-text="spectrumEnergy">—</strong>
            <progress id="compression-energy-meter" max="1"></progress>
          </div>
        </div>` : ''}
        ${compression ? '<details class="image-plot-options detail-only"><summary>Tùy chọn biểu đồ và hạng</summary>' : ''}
        <div class="image-plot-controls">
          ${select('plot', [['spectrum', 'Giá trị σ'], ['energy', 'Năng lượng tích lũy'],
          ...(compression ? [['mse', 'MSE theo k'], ['count', 'Số hệ số theo k']] : [])])}
          <span data-color-control hidden>${select('channel', [['0', 'Kênh R'], ['1', 'Kênh G'], ['2', 'Kênh B']])}</span>
        </div>
        ${compression ? `${rankFields}</details>` : ''}
        <p class="muted image-plot-note" data-text="plotLegend">Đang chờ dữ liệu ảnh…</p>
      </section>
      ${compression ? `<section class="panel image-components" aria-labelledby="image-components-title">
        <h2 id="image-components-title">Thành phần hạng 1</h2>
        <div class="image-component-toolbar">
          <span data-text="componentRange">Đang chờ dữ liệu ảnh…</span>
          <div class="actions">
            <button type="button" data-action="components-prev" aria-label="Nhóm thành phần trước" disabled>Trước</button>
            <button type="button" data-action="components-next" aria-label="Nhóm thành phần kế tiếp" disabled>Sau</button>
          </div>
        </div>
        <ol class="image-component-list" data-area="components"></ol>
        <div class="image-component-legend">
          <span><i class="image-component-negative" aria-hidden="true"></i>Âm</span>
          <span><i class="image-component-zero" aria-hidden="true"></i>0</span>
          <span><i class="image-component-positive" aria-hidden="true"></i>Dương</span>
        </div>
        <p class="image-component-note">Mỗi ô dùng thang màu riêng để hiện rõ cấu trúc của thành phần.</p>
      </section>` : ''}
      <section class="panel image-inspector detail-only">
        <h2>Công thức và ma trận</h2>
        <div class="formula" data-text="formula">${config.formula}</div>
        <p class="muted" data-text="notes">${config.notes}</p>
        <div class="image-matrix-controls">
          ${field('Ma trận cần xem', select('matrix', [['A', 'Dữ liệu đầu vào'], ['U', 'Vectơ trái U'], ['Sigma', 'Đường chéo Σ'], ['Vt', 'Vectơ phải Vᵀ'], ['Ak', 'Dựng hạng thấp'], ['residual', 'Phần dư'], ['component', 'Thành phần hạng 1 chỉ số k']]))}
          ${field('Hàng bắt đầu', '<input data-input="row" type="number" min="1" value="1">')}
          ${field('Cột bắt đầu', '<input data-input="col" type="number" min="1" value="1">')}
        </div>
        <p class="muted" data-text="matrixTitle"></p>
        <div class="table-scroll" data-area="matrix"></div>
      </section>
    </div></div>`;

  // Chỉ tìm phần tử trong tab này.
  const query = selector => root.querySelector(selector);
  // Lấy điều khiển theo khóa data-input.
  const input = id => query(`[data-input="${id}"]`);
  // Ghi văn bản thuần để tên tệp không được diễn giải thành HTML.
  const label = (id, value) => { query(`[data-text="${id}"]`).textContent = value; };
  // Đổi chuỗi thành số, dùng 0 nếu điều khiển không có ở bài hiện tại.
  const value = id => Number(input(id)?.value || 0);
  // Cập nhật giá trị chữ bên cạnh một thanh trượt.
  const setReadout = id => {
    // Tìm ô output ghép với thanh trượt.
    const output = query(`[data-value="${id}"]`);
    // Một số điều khiển không có ô chỉ số riêng.
    if (output) {
      // Đọc lại giá trị sau khi trình duyệt áp giới hạn.
      const control = input(id);
      // Hạng nén cần hiển thị cả giá trị tối đa.
      output.value = compression && id === 'rank'
        // Chờ Worker trả kích thước ảnh rồi mới điền mẫu số.
        ? `${control.value} / ${lastResult ? lastResult.maxRank : '—'}`
        // Các thanh khác chỉ hiển thị giá trị hiện tại.
        : control.value;
    }
  };
  // Worker giữ các thừa số SVD để dùng lại khi đổi k.
  let worker;
  // Danh sách khung RGBA của nguồn hiện tại.
  let frameData = [];
  // Khóa tính toán trong lúc giải mã nguồn mới.
  let sourceLoading = false;
  // Mã phiên đọc ảnh giúp bỏ kết quả của tệp đã bị thay thế.
  let sourceVersion = 0;
  // Mã phiên phân rã giúp bỏ phản hồi từ Worker cũ.
  let modelVersion = 0;
  // Số thứ tự lần dựng mới nhất được yêu cầu.
  let latestRender = 0;
  // Đánh dấu Worker đang dựng ảnh.
  let pending = false;
  // Mã lịch vẽ, bằng 0 khi chưa đặt lịch.
  let queued = 0;
  // Chỉ cho dựng ảnh khi các thừa số SVD đã sẵn sàng.
  let prepared = false;
  // Sau khi rời tab, ngăn tác vụ bất đồng bộ ghi vào giao diện.
  let disposed = false;
  // Lưu kết quả để đổi biểu đồ mà không phải dựng lại.
  let lastResult;
  // Thời gian phân rã, tách riêng khỏi thời gian dựng hạng k.
  let factorTime = 0;
  // Chỉ số bắt đầu của nhóm bốn thành phần hạng 1.
  let componentStart = 0;
  // Chụp trạng thái ban đầu để nút Đặt lại khôi phục đồng bộ.
  const defaults = Array.from(root.querySelectorAll('[data-input]'), control => ({
    // Lưu cả giới hạn thanh trượt vì mỗi ảnh có hạng tối đa khác nhau.
    control, value: control.value, checked: control.checked, max: control.getAttribute('max'),
  }));

  // Liệt kê các thanh cần cập nhật số theo bài đang chạy.
  const imageLabels = ['rank', 'energy', ...(denoise ? ['sigma', 'amount'] : []), ...(background ? ['threshold', 'frames', 'frame'] : []), ...(compression ? ['wipe'] : [])];
  // Đồng bộ các điều khiển phụ thuộc nhau trước khi tính.
  function synchronize() {
    // Chỉ đọc ô phương pháp trong bài có hỗ trợ chuỗi.
    const sequence = background && input('method').value === 'sequence';
    // Áp dụng cấu hình riêng của bài tách nền ảnh.
    if (background) {
      // Chỉ hiện bộ chọn khung cho chuỗi.
      query('[data-sequence]').hidden = !sequence;
      // Cho phép chọn nhiều tệp khi cần nhiều khung.
      input('files').multiple = sequence;
      // Mẫu chữ nhật chỉ minh họa trường hợp ảnh đơn.
      input('sample').querySelector('[value="rectangle"]').disabled = sequence;
      // Nếu vừa chuyển sang chuỗi, thay lựa chọn không hợp lệ bằng nền đơn giản.
      if (sequence && input('sample').value === 'rectangle') input('sample').value = 'plain';
      // Chuỗi dùng mỗi cột D cho một khung được trải thành vectơ.
      label('formula', sequence ? 'D = [x₁ … xₜ],  L = Dₖ,  R = D − L,  Mₚ = 1 nếu |rₚ| > τ' : config.formula);
      // Giải thích ý nghĩa hai chiều của D khi xem chuỗi.
      label('notes', sequence
        ? 'Mỗi cột của D là một khung sau khi trải pixel. Mỗi hàng là diễn biến theo thời gian của một pixel. U chứa mẫu theo không gian và mỗi hàng của Vᵀ cho trọng số mẫu qua các khung. Nền cố định thường tập trung vào vài thành phần. Đổi sáng hoặc vật đứng yên có thể làm kết quả lẫn nền. Ngưỡng hóa phần dư tạo mask; với RGB, dùng RMS ba kênh.'
        : config.notes);
    }
    // Chỉ hiện tham số tạo nhiễu khi mô phỏng từ ảnh sạch.
    if (denoise) query('[data-noise-fields]').hidden = input('noiseInput').value !== 'simulate';
    // Chỉ ảnh màu mới có ba kênh để chọn.
    query('[data-color-control]').hidden = input('color').value !== 'rgb';
    // Mỗi lúc chỉ hiện tham số của quy tắc chọn hạng hiện tại.
    for (const el of root.querySelectorAll('[data-rule]')) el.hidden = el.dataset.rule !== input('rule').value;
    // Cập nhật mọi nhãn sau khi đổi cấu hình.
    for (const id of imageLabels) setReadout(id);
  }

  // Dùng chung một đường xử lý cho thanh k, ô nhập và phím mũi tên.
  function setCompressionRank(requested) {
    // Lấy thanh hạng để đọc giới hạn do Worker cung cấp.
    const rank = input('rank');
    // Làm tròn k và chặn trong đoạn từ 0 đến hạng tối đa.
    const k = Math.max(0, Math.min(Number(rank.max), Math.round(requested)));
    // Đổi k trực tiếp sẽ ưu tiên quy tắc chọn theo hạng.
    input('rule').value = 'rank';
    // Phản ánh k trên thanh kéo.
    rank.value = k;
    // Giữ ô nhập số đồng nhất với thanh kéo.
    input('rankNumber').value = k;
    // Chọn nhóm bốn phần tử chứa σₖ. Với k = 0 vẫn xem nhóm đầu.
    componentStart = 4 * Math.floor(Math.max(0, k - 1) / 4);
    // Cập nhật nhãn ngay cả khi Worker còn bận.
    synchronize();
    // Dựng ảnh từ các thừa số hiện có.
    requestRender();
  }

  // Hỗ trợ chuyển hạng từng đơn vị khi thuyết trình.
  function onRankKey(event) {
    // Tôn trọng phím tắt của trình duyệt và các điều khiển khác.
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
      // Chỉ xử lý hai phím ngang khi đã có thể chọn k.
      || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') || input('rank').disabled) return;
    // Xác định phần tử đang nhận phím.
    const target = event.target;
    // Giữ thao tác di chuyển con trỏ hoặc chỉnh giá trị của ô nhập khác.
    if (target !== input('rank') && (target.isContentEditable || target.closest?.('input, select, textarea, [role="slider"]'))) return;
    // Tránh để thanh trượt tự đổi lần thứ hai.
    event.preventDefault();
    // Mũi tên phải tăng một, trái giảm một.
    setCompressionRank(value('rank') + (event.key === 'ArrowRight' ? 1 : -1));
  }

  // Vẽ một trang gồm tối đa bốn ma trận σᵢuᵢvᵢᵀ.
  function drawComponents(result) {
    // Đọc vị trí đầu, kích thước và pixel từng thành phần.
    const {first, width, height, items} = result.components;
    // Hạng được giữ có thể khác giữa các kênh khi chọn theo năng lượng.
    const k = result.ks[result.channel];
    // Chỉ ghi tên kênh đối với ảnh RGB.
    const channelLabel = input('color').value === 'rgb' ? ` · Kênh ${'RGB'[result.channel]}` : '';
    // Đồng bộ với trang mà Worker thực sự trả về sau khi chặn chỉ số.
    componentStart = first;
    // Đổi chỉ số bắt đầu từ 0 thành số thứ tự bắt đầu từ 1.
    label('componentRange', `Thành phần ${first + 1}–${first + items.length} / ${result.maxRank}${channelLabel}`);
    // Khóa nút lùi ở nhóm đầu.
    query('[data-action="components-prev"]').disabled = first === 0;
    // Khóa nút tiến khi đã hiện thành phần cuối.
    query('[data-action="components-next"]').disabled = first + items.length >= result.maxRank;

    // Lấy vùng chứa danh sách hình.
    const list = query('[data-area="components"]');
    // Dựng lại các ô theo thứ tự thành phần.
    list.innerHTML = items.map(({index}) => {
      // Công thức toán học đánh số σ từ 1.
      const i = index + 1;
      // Dùng i ≤ k để tô trạng thái đã cộng vào Aₖ.
      return `<li data-included="${i <= k}">
        <canvas role="img" aria-label="Thành phần hạng 1 số ${i}"></canvas>
        <div class="image-component-term">σ<sub>${i}</sub>u<sub>${i}</sub>v<sub>${i}</sub><sup>T</sup></div>
        <span class="image-component-status">${i <= k ? 'Đã cộng' : 'Chưa cộng'}</span>
      </li>`;
    // Ghép các ô mà không chèn dấu phẩy giữa chúng.
    }).join('');
    // Ghi mảng pixel tương ứng vào từng ô.
    list.querySelectorAll('canvas').forEach((canvas, i) => put(canvas, items[i].pixels, width, height));
  }

  // Phân rã lại khi dữ liệu đầu vào hoặc cách tạo ma trận thay đổi.
  function prepare() {
    // Không khởi tạo Worker với ảnh rỗng, ảnh đang tải hoặc tab đã đóng.
    if (!frameData.length || disposed || sourceLoading) return;
    // Trong lúc phân rã, chưa biết giới hạn hạng của ảnh mới.
    if (compression) {
      // Tạm khóa thanh hạng.
      input('rank').disabled = true;
      // Ngăn lùi về nhóm thành phần của ảnh cũ.
      query('[data-action="components-prev"]').disabled = true;
      // Ngăn tiến sang nhóm chưa tính.
      query('[data-action="components-next"]').disabled = true;
    }
    // Dừng phép phân rã cũ để nhường tài nguyên cho ảnh mới.
    if (worker) worker.terminate();
    // Chờ tín hiệu hoàn tất phân rã.
    prepared = false;
    // Không còn yêu cầu dựng nào của phiên mới đang chạy.
    pending = false;
    // Hủy lần vẽ đã hẹn với mô hình cũ.
    if (queued) cancelAnimationFrame(queued);
    // Cho phép đặt lịch mới.
    queued = 0;
    // Gắn mã phiên vào hàm xử lý phản hồi.
    const current = ++modelVersion;
    // Tách tính toán nặng sang luồng riêng để thao tác giao diện vẫn mượt.
    worker = new Worker(new URL('./images-worker.mjs?v=2', import.meta.url), {type: 'module'});
    // Xác định cách xếp ảnh thành ma trận.
    const sequence = background && input('method').value === 'sequence';
    // Chỉ cắt danh sách khi người dùng giới hạn số khung trong chuỗi.
    const frames = sequence ? frameData.slice(0, value('frames')) : frameData;
    // Thông báo bước phân rã.
    label('status', 'Đang tính SVD…');
    // Ngăn tải nhầm ảnh của lần trước.
    query('[data-action="download"]').disabled = true;
    // Nhận phản hồi từ Worker phân rã hoặc dựng ảnh.
    worker.onmessage = ({data}) => {
      // Bỏ qua phản hồi đến muộn sau khi đổi nguồn hoặc rời tab.
      if (current !== modelVersion || disposed) return;
      // Kiểm tra lỗi tính toán do Worker báo.
      if (data.error) {
        // Bỏ trạng thái bận để lần thử sau có thể chạy.
        pending = false;
        // Hiển thị nguyên nhân tính toán thất bại.
        label('status', 'Lỗi tính toán · ' + data.error);
        // Dừng xử lý vì không có dữ liệu hợp lệ.
        return;
      }
      // Phản hồi prepare nghĩa là Worker đã lưu U, σ và Vᵀ.
      if (data.action === 'prepare') {
        // Lưu thời gian tính SVD một lần cho nguồn này.
        factorTime = data.milliseconds;
        // Cho phép dựng các hạng khác nhau.
        prepared = true;
        // Yêu cầu ảnh đầu tiên theo tham số hiện tại.
        requestRender();
      // Các phản hồi thành công khác chứa ảnh dựng.
      } else {
        // Worker đã xử lý xong yêu cầu trước.
        pending = false;
        // Chỉ hiển thị ảnh khớp với lần thay đổi gần nhất.
        if (data.id === latestRender) present(data.result, data.milliseconds);
        // Nếu đã đổi k khi Worker bận, dựng lại với k mới.
        else schedule();
      }
    };
    // Xử lý lỗi tải hoặc chạy mô-đun Worker.
    worker.onerror = () => {
      // Lỗi của phiên cũ không ảnh hưởng phiên đang xem.
      if (current !== modelVersion || disposed) return;
      // Ngừng gửi yêu cầu dựng khi Worker bị lỗi.
      prepared = false;
      // Xóa trạng thái chờ phản hồi.
      pending = false;
      // Nhắc mở qua máy chủ để trình duyệt tải được Worker dạng mô-đun.
      label('status', 'Không tải được bộ xử lý ảnh. Mở web bằng localhost rồi thử lại.');
    };
    // Gửi khung ảnh một lần cho mỗi đợt phân rã.
    worker.postMessage({
      // Chỉ định bài, mã phiên, cách xếp khung và chế độ màu.
      action: 'prepare', id: current, frames, kind, sequence, color: input('color').value,
      // Chỉ bài khử nhiễu mới cần thông tin về phân phối và hạt giống.
      noise: denoise ? {enabled: input('noiseInput').value === 'simulate', noise: input('noise').value, amount: value('amount'), seed: value('seed')} : null,
    });
  }

  // Gom nhiều thay đổi liên tiếp vào một lần dựng ở khung hình kế tiếp.
  function schedule() {
    // Mỗi lúc chỉ cho một lần đặt lịch hoặc một yêu cầu đang chạy.
    if (queued || pending || !prepared || disposed) return;
    // Đợi nhịp vẽ của trình duyệt rồi đọc tham số mới nhất.
    queued = requestAnimationFrame(() => {
      // Đánh dấu lịch vừa được thực hiện.
      queued = 0;
      // Chờ phản hồi trước khi gửi lượt dựng tiếp theo.
      pending = true;
      // Dùng mã lượt dựng để nhận ra kết quả lỗi thời.
      worker.postMessage({action: 'render', id: latestRender, parameters: {
        // Vị trí nhóm ma trận hạng 1 chỉ cần trong phần nén.
        componentStart: compression ? componentStart : undefined,
        // Gửi cả các ngưỡng và tên quy tắc để Worker chọn cách tính k.
        rank: value('rank'), energy: value('energy'), sigma: value('sigma'), rule: input('rule').value,
        // Đổi số thứ tự khung hiển thị từ 1 về chỉ số mảng từ 0.
        threshold: value('threshold'), frame: Math.max(0, value('frame') - 1),
        // Chọn kênh phân tích và cách mã hóa dấu của phần dư.
        channel: value('channel'), signed: input('signed').checked,
        // Quy đổi vị trí đầu bảng về chỉ số nguyên không âm.
        matrix: input('matrix').value, row: Math.max(0, Math.floor(value('row')) - 1), col: Math.max(0, Math.floor(value('col')) - 1),
      }});
    });
  }

  // Đăng ký thay đổi mà không cần phân rã lại.
  function requestRender() {
    // Tăng mã ngay cả khi chưa thể gửi, để vô hiệu hóa ảnh đang dựng.
    ++latestRender;
    // Nếu Worker đang bận, phản hồi của nó sẽ kích hoạt lịch tiếp theo.
    schedule();
  }

  // Đưa kết quả đúng phiên lên ảnh, số đo và biểu đồ.
  function present(result, renderTime) {
    // Giữ dữ liệu vừa nhận cho thao tác chỉ đổi cách xem.
    lastResult = result;
    // Mỗi khóa panes ứng với một ô canvas.
    const {width, height, panes} = result;
    // Chú thích phần dư tùy theo chế độ hiển thị của ảnh nén.
    if (compression) {
      // Khi giữ dấu, mức xám giữa biểu diễn sai khác bằng 0.
      label('residualHint', input('signed').checked
        ? 'Xám là 0. Sáng hơn là sai khác dương, tối hơn là sai khác âm. Mức sai khác hiển thị đã được khuếch đại.'
        : 'Vùng càng sáng có sai khác càng lớn. Giá trị hiển thị được khuếch đại để dễ quan sát.');
    }
    // Duyệt các ô kết quả mà bài hiện tại đã tạo.
    for (const figure of root.querySelectorAll('[data-pane]')) {
      // Tra mảng RGBA từ tên data-pane.
      const pixels = panes[figure.dataset.pane];
      // Ẩn ô khi thiếu dữ liệu, chẳng hạn ảnh sạch tham chiếu.
      figure.hidden = !pixels;
      // Ghi các pixel lên canvas cùng kích thước với ảnh đầu vào.
      if (pixels) put(figure.querySelector('canvas'), pixels, width, height);
    }
    // Chuẩn bị hai lớp ảnh cho thanh so sánh.
    if (compression) {
      // Đặt ảnh gốc làm lớp nền.
      put(query('[data-wipe="original"]'), panes.original, width, height);
      // Đặt ảnh hạng k làm lớp phủ.
      put(query('[data-wipe="fit"]'), panes.fit, width, height);
    }
    // Đồng bộ giới hạn hạng của thanh kéo và ô nhập.
    input('rank').max = input('rankNumber').max = result.maxRank;
    // Hạ k nếu vừa chuyển sang ảnh nhỏ hơn.
    if (value('rank') > result.maxRank) input('rank').value = input('rankNumber').value = result.maxRank;
    // Cập nhật phần công thức và năng lượng khi nén.
    if (compression) {
      // Cho phép người dùng đổi hạng sau lần dựng thành công.
      input('rank').disabled = false;
      // Chọn theo năng lượng thì k là kết quả Worker tính ra.
      if (input('rule').value === 'energy') {
        // Phản ánh hạng của kênh đang xem trên cả hai điều khiển.
        input('rank').value = input('rankNumber').value = result.ks[result.channel];
      }
      // Số thành phần được giữ trong công thức hiện tại.
      const kept = result.ks[result.channel];
      // Ghi chỉ số dưới của Aₖ.
      label('formulaRank', kept);
      // Đặt cận trên cho tổng các thành phần hạng 1.
      label('formulaLimit', kept);
      // Ma trận toàn 0 có tỷ lệ năng lượng không xác định.
      label('spectrumEnergy', result.energy === null ? '—' : number.format(result.energy * 100) + '%');
      // Lấy thanh đo năng lượng có thang từ 0 tới 1.
      const progress = query('#compression-energy-meter');
      // Dùng tỷ lệ chưa nhân 100 để thanh đo hiển thị đúng.
      progress.value = result.energy ?? 0;
      // Đọc tỷ lệ dưới dạng phần trăm cho trình đọc màn hình.
      progress.setAttribute('aria-valuetext', result.energy === null ? 'Không xác định' : number.format(result.energy * 100) + '%');
    }
    // Giới hạn ngưỡng theo giá trị kỳ dị lớn nhất.
    if (denoise) input('sigma').max = Math.ceil(result.sigmaMax || 1);
    // Đồng bộ bộ chọn khung với số ảnh thực tế.
    if (background) {
      // Đặt khung cuối có thể chọn.
      input('frame').max = result.frames;
      // Đưa lựa chọn về khung cuối nếu chuỗi ngắn hơn trước.
      if (value('frame') > result.frames) input('frame').value = result.frames;
    }
    // Cập nhật các số bên cạnh thanh trượt sau khi chặn giới hạn.
    for (const id of imageLabels) setReadout(id);
    // Hiển thị riêng chi phí phân rã và chi phí dựng ảnh.
    label('status', `SVD ${number.format(factorTime)} ms · Dựng ${number.format(renderTime)} ms`);
    // Ảnh đã vẽ xong nên có thể xuất PNG.
    query('[data-action="download"]').disabled = false;
    // PSNR có thể là vô hạn nếu hai ảnh trùng nhau.
    const format = v => v === Infinity ? '+∞' : number.format(v);
    // Chuẩn Frobenius đo độ lớn của toàn bộ sai số trước khi làm tròn pixel.
    const metrics = [['‖R‖F ' + (result.frames > 1 ? 'cả chuỗi' : 'trước lượng tử hóa'), format(result.frobeniusError)]];
    // Các bài khác đưa hạng và năng lượng lên đầu danh sách số đo.
    if (!compression) metrics.unshift(
      // Tách hạng của từng kênh bằng dấu gạch chéo.
      ['Hạng giữ lại', result.ks.join(' / ')],
      // Đổi tỷ lệ năng lượng thành phần trăm khi xác định được.
      ['Năng lượng giữ lại', result.energy === null ? '—' : number.format(100 * result.energy) + '%'],
    );
    // Đối chiếu số hệ số SVD cần lưu với số giá trị ảnh gốc.
    if (compression) metrics.push(['Hệ số SVD / pixel-kênh', `${format(result.savedCount)} / ${format(result.originalCount)}`],
      // Tỷ lệ giảm có thể âm nếu dùng quá nhiều thành phần.
      ['Mức giảm hệ số', format(100 * (1 - result.savedCount / result.originalCount)) + '%'],
      // Với k = 0, không chia cho số hệ số bằng 0.
      ['Hệ số nén', result.savedCount ? format(result.originalCount / result.savedCount) + '×' : '—']);
    // Đánh giá chất lượng đầu vào nếu có ảnh sạch.
    if (result.metricBefore) metrics.push(['PSNR ảnh nhiễu', format(result.metricBefore.psnr) + ' dB'],
      // MSE đo sai số bình phương trung bình.
      ['MSE ảnh nhiễu', format(result.metricBefore.mse)]);
    // Đánh giá PSNR sau khi dựng lại ảnh.
    if (result.metricAfter) metrics.push(['PSNR bản dựng', format(result.metricAfter.psnr) + ' dB'],
      // Ghi thêm MSE sau xử lý để đối chiếu.
      ['MSE bản dựng', format(result.metricAfter.mse)]);
    // Chỉ có bài tách nền mới trả tỷ lệ diện tích mặt nạ.
    if (result.maskPercent !== null) metrics.push(['Vùng giữ lại', format(100 * result.maskPercent) + '%']);
    // Chuyển từng cặp tên và giá trị thành một ô số liệu.
    query('[data-area="metrics"]').innerHTML = metrics.map(([title, val]) =>
      // Ghép các ô trong cùng vùng kết quả.
      `<div class="metric"><span>${title}</span><strong>${val}</strong></div>`).join('');
    // Bài khử nhiễu có thể so sánh chất lượng tại ba hạng.
    if (denoise) {
      // Tìm khối so sánh trong giao diện.
      const comparison = query('[data-area="comparison"]');
      // Ẩn khối khi thiếu ảnh tham chiếu.
      comparison.hidden = !result.comparison.length;
      // Chỉ dựng các nút chọn nhanh khi có số đo.
      comparison.innerHTML = result.comparison.length ? `<h3>Cùng nhiễu, ba mức k</h3><div class="actions">` +
        // Mỗi nút mang k để xử lý nhấp và PSNR để người xem so sánh.
        result.comparison.map(({k, psnr}) => `<button type="button" data-use-rank="${k}">k = ${k} · ${format(psnr)} dB</button>`).join('') + '</div>' : '';
    }
    // Vẽ phổ hoặc đường theo chế độ hiện tại.
    drawPlot(result);
    // Hiện từng số hạng nếu Worker có trả ảnh thành phần.
    if (compression && result.components) drawComponents(result);
    // Nhận cửa sổ nhỏ của ma trận đang khảo sát.
    const m = result.matrix;
    // Chặn hàng đầu theo số hàng của ma trận.
    input('row').max = m.rows;
    // Chặn cột đầu theo số cột.
    input('col').max = m.cols;
    // Khi ghi nhãn, cộng 1 để khớp cách đánh số trong sách.
    label('matrixTitle', `${m.rows} × ${m.cols} · bắt đầu ở hàng ${m.startRow + 1}, cột ${m.startCol + 1}`);
    // Tạo tiêu đề cột theo vị trí thực trong ma trận đầy đủ.
    const header = m.values[0].map((_, j) => `<th scope="col">${m.startCol + j + 1}</th>`).join('');
    // Lấy trị tuyệt đối lớn nhất trong cửa sổ, chặn dưới để không chia cho 0.
    const maximum = Math.max(1e-12, ...m.values.flat().map(Math.abs));
    // Dựng từng hàng với chỉ số hàng nằm ở cột đầu.
    const data = m.values.map((row, i) => `<tr><th scope="row">${m.startRow + i + 1}</th>` + row.map(v =>
      // Tô theo dấu và độ lớn tương đối, coi nhiễu số cực nhỏ là 0 khi hiển thị.
      `<td class="${v < 0 ? 'image-negative' : ''}" style="--heat:${Math.abs(v) / maximum * 0.38}">${matrixNumber.format(Math.abs(v) < 1e-12 ? 0 : v)}</td>`).join('') + '</tr>').join('');
    // Ghép tiêu đề và dữ liệu thành bảng.
    query('[data-area="matrix"]').innerHTML = `<table><thead><tr><th scope="col">i / j</th>${header}</tr></thead><tbody>${data}</tbody></table>`;
  }

  // Chọn cách vẽ và chú giải tương ứng với đại lượng đang xem.
  function drawPlot(result) {
    // Đọc lựa chọn biểu đồ hiện tại.
    const mode = input('plot').value;
    // Lấy canvas dùng chung cho các loại đồ thị.
    const canvas = query('[data-chart]');
    // Phổ trong phần nén được biểu diễn bằng cột.
    const bars = compression && mode === 'spectrum';
    // Tra tiêu đề bằng khóa chế độ.
    label('plotTitle', {
      spectrum: 'Giá trị kỳ dị', energy: 'Năng lượng tích lũy', mse: 'MSE theo k', count: 'Số hệ số theo k',
    }[mode]);
    // Chú giải hai nhóm màu chỉ áp dụng cho biểu đồ cột.
    if (compression) query('[data-area="spectrum-legend"]').hidden = !bars;
    // Tách riêng cách vẽ phổ nén để thấy ranh giới k.
    if (bars) {
      // Lấy hạng k theo kênh hiện tại.
      const kept = result.ks[result.channel];
      // Các σ từ chỉ số k trở đi bị bỏ qua khi dựng ảnh.
      const removed = result.spectrum.length - kept;
      // Hiện tối đa độ dài phổ, ưu tiên 30 cột đầu và 8 cột sau k.
      const visible = result.spectrum.subarray(0, Math.max(30, kept + 8));
      // Ghi nhãn chỉ số của cột cuối đang thấy.
      label('lastIndex', visible.length);
      // Nếu cắt bớt phần đuôi, cho biết số cột thực so với toàn phổ.
      label('plotLegend', visible.length < result.spectrum.length
        ? `Hiện ${visible.length} giá trị đầu trong tổng số ${result.spectrum.length}.` : '');
      // Đếm thành phần giữ trên toàn bộ phổ.
      label('retained', `Giữ lại (${kept})`);
      // Đếm phần loại bỏ, kể cả các cột ngoài vùng thấy được.
      label('discarded', `Loại bỏ (${removed})`);
      // Mô tả bằng chữ để trình đọc màn hình diễn giải biểu đồ.
      canvas.setAttribute('aria-label', `Giá trị kỳ dị theo thứ tự giảm dần. Giữ lại ${kept}, loại bỏ ${removed}.`);
      // Vẽ phần phổ đã chọn với ranh giới giữ tại k.
      plotCompressionSpectrum(canvas, visible, kept);
      // Không vẽ chồng đường lên biểu đồ cột.
      return;
    }
    // Dùng nhãn đang chọn làm mô tả cho canvas.
    canvas.setAttribute('aria-label', input('plot').selectedOptions[0].textContent);
    // Giải thích đơn vị và phạm vi của từng đường.
    const description = mode === 'mse' ? 'Sai số trung bình theo mọi pixel và kênh, trước lượng tử hóa'
      // Số hệ số tính chung cho tất cả các kênh.
      : mode === 'count' ? 'Số hệ số lưu theo k trên tất cả các kênh'
      // Khi có phổ sạch, chú giải phân biệt hai đường.
      : result.cleanSpectrum ? 'Xanh · ảnh nhiễu   Nâu · ảnh sạch'
      // Trường hợp còn lại dùng hạng số để giải thích phổ.
      : 'Hạng số của kênh đang xem · ' + result.rank;
    // Cập nhật dòng chú giải dưới biểu đồ.
    label('plotLegend', description);
    // Vẽ đường dựa trên dữ liệu đã tính.
    plot(canvas, result, mode);
  }

  // Chọn nguồn, giải mã ảnh rồi chuyển khung hợp lệ sang bước phân rã.
  async function chooseSource(files = [], sourceLabel) {
    // Mỗi lần đổi nguồn được cấp một phiên riêng.
    const version = ++sourceVersion;
    // Đặt lại nhóm hạng 1 trước khi đọc ảnh mới.
    if (compression) {
      // Bắt đầu xem từ σ₁.
      componentStart = 0;
      // Chờ biết kích thước mới trước khi cho đổi k.
      input('rank').disabled = true;
      // Khóa nút xem nhóm trước.
      query('[data-action="components-prev"]').disabled = true;
      // Khóa nút xem nhóm kế tiếp.
      query('[data-action="components-next"]').disabled = true;
      // Xóa các hình của ảnh cũ.
      query('[data-area="components"]').replaceChildren();
      // Thay khoảng chỉ số cũ bằng trạng thái chờ.
      label('componentRange', 'Đang chờ dữ liệu ảnh…');
    }
    // Trả nhãn clipboard về hướng dẫn mặc định.
    if (acceptsClipboard) label('clipboard', 'Bạn cũng có thể nhấn Ctrl+V trong tab này.');
    // Ngăn thay đổi điều khiển kích hoạt phân rã trên ảnh cũ.
    sourceLoading = true;
    // Xác định có cần giải mã nhiều khung cùng kích thước hay không.
    const sequence = background && input('method').value === 'sequence';
    // Lưu lựa chọn mẫu trước các lệnh bất đồng bộ.
    const preset = input('sample').value;
    // Tra thông tin mẫu mèo khi đang nén ảnh.
    const cat = compression ? catSamples[preset] : undefined;
    // Làm mất hiệu lực của tất cả phản hồi tính toán trước đó.
    ++modelVersion;
    // Ngừng Worker cũ nếu có.
    worker?.terminate();
    // Chưa có thừa số cho nguồn mới.
    prepared = false;
    // Xóa cờ bận của Worker vừa dừng.
    pending = false;
    // Hủy lịch vẽ có thể còn dùng dữ liệu cũ.
    if (queued) cancelAnimationFrame(queued);
    // Đưa mã lịch về trạng thái trống.
    queued = 0;
    // Phân biệt đọc tệp và tạo ảnh mẫu.
    label('status', files.length ? 'Đang đọc ảnh…' : 'Đang tạo mẫu…');
    // Chặn tải kết quả trước khi có ảnh mới.
    query('[data-action="download"]').disabled = true;
    // Gom lỗi tải, giải mã và kiểm tra kích thước để xử lý dự phòng.
    try {
      // Giữ dữ liệu cục bộ đến khi đọc xong toàn bộ nguồn.
      let frames;
      // Ưu tiên ảnh người dùng cung cấp.
      if (files.length) {
        // Giới hạn độ dài chuỗi để kiểm soát lượng tính toán.
        if (sequence && (files.length < 2 || files.length > 24)) throw new Error('Chọn từ 2 đến 24 ảnh cùng góc chụp.');
        // Bắt đầu với danh sách khung rỗng.
        frames = [];
        // Giải mã tuần tự để giữ thứ tự tệp và giảm bộ nhớ tạm.
        for (const file of files) {
          // Dừng sớm nếu người dùng đã chuyển tab hoặc đổi nguồn.
          if (disposed || sourceVersion !== version) return;
          // Chuỗi dùng cạnh tối đa 144, ảnh đơn tối đa 192 pixel.
          frames.push(await uploadedFrame(file, sequence ? 144 : 192));
        }
        // Kiểm tra số hàng và cột trước khi ghép các vectơ khung.
        if (sequence && frames.some(f => f.width !== frames[0].width || f.height !== frames[0].height)) {
          // Các cột của cùng một ma trận cần biểu diễn cùng vị trí pixel.
          throw new Error('Các ảnh trong chuỗi phải có cùng kích thước xử lý và cùng góc chụp.');
        }
      // Nếu thiếu tệp chuỗi, dựng chuỗi mô phỏng.
      } else if (sequence) frames = sequenceSample(preset);
      // Mẫu mặc định dùng ảnh cắt từ hình minh họa.
      else if (preset === 'cameraman') frames = [await cameramanFrame()];
      // Hai mẫu mèo dùng chung bộ giải mã.
      else if (cat) frames = [await catFrame(preset)];
      // Mẫu còn lại được vẽ trực tiếp ở kích thước 160 × 112.
      else frames = [createFrame(160, 112, (g, w, h) => background
        // Chọn cảnh theo bài và mức chi tiết được yêu cầu.
        ? stillBackground(g, w, h, preset) : landscape(g, w, h, preset === 'texture'))];
      // Kiểm tra lại phiên sau khi chờ giải mã để tránh ghi đè ảnh vừa chọn.
      if (version !== sourceVersion || disposed) return;
      // Cho phép bắt đầu tính toán.
      sourceLoading = false;
      // Thay nguồn hiện tại bằng toàn bộ khung đã đọc xong.
      frameData = frames;
      // Điều chỉnh các giới hạn chọn khung khi nạp chuỗi.
      if (sequence) {
        // Số khung học không thể vượt số ảnh hiện có.
        input('frames').max = frames.length;
        // Mặc định dùng toàn bộ chuỗi.
        input('frames').value = frames.length;
        // Giới hạn khung cần quan sát.
        input('frame').max = frames.length;
        // Bắt đầu ở khung 7 hoặc khung cuối nếu chuỗi ngắn.
        input('frame').value = Math.min(7, frames.length);
      }
      // Chọn tên mô tả cho nguồn ảnh có sẵn.
      const sampleLabel = cat?.label ?? (preset === 'cameraman' ? 'Người quay phim' : 'Mẫu dựng tại máy');
      // Ưu tiên nhãn clipboard, sau đó tới tên tệp hoặc tên mẫu.
      label('source', (sourceLabel ?? (files.length ? (sequence ? files.length + ' ảnh tải lên' : files[0].name) : sampleLabel)) +
        // Ghi kích thước thực sau khi cắt hoặc thu nhỏ.
        ` · ${frames[0].width} × ${frames[0].height}`);
      // Đồng bộ điều khiển với nguồn mới.
      synchronize();
      // Bắt đầu tính phân rã trong Worker.
      prepare();
    // Xử lý cả tệp không đọc được và tài nguyên mẫu bị thiếu.
    } catch (error) {
      // Không đưa lỗi của nguồn cũ lên tab hiện tại.
      if (version !== sourceVersion || disposed) return;
      // Mở lại quyền chọn nguồn và tính toán.
      sourceLoading = false;
      // Giữ nguyên nguyên nhân để giải thích việc chuyển mẫu.
      const description = error.message;
      // Nếu PNG đi kèm không tải được, dùng phong cảnh vẽ bằng canvas.
      if (!files.length && (preset === 'cameraman' || cat)) input('sample').value = 'texture';
      // Nếu cả mẫu vẽ cũng lỗi, dừng để tránh lặp vô hạn.
      else if (!files.length) {
        // Báo nguyên nhân cuối cùng.
        label('status', description);
        // Kết thúc chuỗi thử lại.
        return;
      }
      // Thử lại bằng mẫu đang chọn thay cho tệp lỗi.
      await chooseSource();
      // Chỉ báo chuyển mẫu nếu người dùng chưa chọn nguồn khác trong lúc chờ.
      if (!disposed && sourceVersion === version + 1) {
        // Ghi rõ lý do ảnh vừa chọn bị thay.
        label('source', description + ' Đã trở về ảnh mẫu.');
        // Xóa tệp lỗi để lần sau có thể chọn lại cùng tệp.
        input('files').value = '';
      }
    }
  }

  // Giữ mã bộ hẹn giờ đang trì hoãn việc tính lại.
  let prepareTimer;
  // Hủy lần tính cũ khi có tham số khác hoặc khi rời tab.
  function clearPrepare() { clearTimeout(prepareTimer); }

  // Đưa ảnh dán vào cùng quy trình với ảnh tải từ đĩa.
  function loadPastedImage(image) {
    // Bỏ lần tính đang chờ của ảnh cũ.
    clearPrepare();
    // Xóa tên tệp cũ vì nguồn mới là clipboard.
    input('files').value = '';
    // Khởi động đọc bất đồng bộ với nhãn riêng cho ảnh dán.
    void chooseSource([image], 'Ảnh từ clipboard');
  }

  // Xử lý thao tác dán do trình duyệt phát ra.
  function onPaste(event) {
    // Giữ cách dán văn bản mặc định khi người dùng đang sửa ô nhập.
    if (event.defaultPrevented || event.target.closest?.('input:not([type="file"]), textarea, [contenteditable]:not([contenteditable="false"])')) return;
    // Dữ liệu clipboard đi cùng sự kiện dán.
    const clipboard = event.clipboardData;
    // Tìm tệp đầu tiên có kiểu MIME ảnh.
    const image = Array.from(clipboard?.files ?? []).find(file => file.type.startsWith('image/'))
      // Nếu trình duyệt chỉ cung cấp items, đổi mục ảnh thành tệp.
      ?? Array.from(clipboard?.items ?? []).find(item => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile();
    // Khi clipboard chỉ có văn bản, giữ ảnh đang trình chiếu.
    if (!image) {
      // Hướng dẫn sao chép đúng dữ liệu ảnh.
      label('clipboard', 'Clipboard chưa có ảnh. Hãy sao chép ảnh hoặc chụp màn hình rồi dán lại.');
      // Dừng trước khi gọi giải mã.
      return;
    }
    // Chặn thao tác dán mặc định khi đã nhận diện được ảnh.
    event.preventDefault();
    // Dùng chung luồng nạp với nút dán.
    loadPastedImage(image);
  }

  // Đọc clipboard theo yêu cầu khi người dùng bấm nút.
  async function readClipboard(button) {
    // Kiểm tra trình duyệt có hỗ trợ đọc trực tiếp hay không.
    if (!navigator.clipboard?.read) {
      // Chỉ cách dán bằng bàn phím nếu thiếu API.
      label('clipboard', 'Hãy nhấn Ctrl+V trong tab này để dán.');
      // Không yêu cầu quyền khi trình duyệt thiếu tính năng.
      return;
    }
    // Ghi lại nguồn hiện tại trước khi chờ cấp quyền.
    const version = sourceVersion;
    // Khóa nút để tránh nhiều yêu cầu đồng thời.
    button.disabled = true;
    // Cho biết trang đang chờ clipboard.
    label('clipboard', 'Đang đọc ảnh từ clipboard…');
    // Chỉ sử dụng kết quả nếu người dùng vẫn ở cùng tab và cùng nguồn.
    const isCurrent = () => !disposed && version === sourceVersion;
    // Trình duyệt có thể từ chối quyền đọc.
    try {
      // Chờ danh sách mục do trình duyệt trả về.
      const items = await navigator.clipboard.read();
      // Bỏ dữ liệu nếu đã chuyển nguồn.
      if (!isCurrent()) return;
      // Một clipboard có thể chứa nhiều mục.
      for (const item of items) {
        // Chọn kiểu ảnh đầu tiên trong các cách biểu diễn cùng một mục.
        const type = item.types.find(candidate => candidate.startsWith('image/'));
        // Bỏ qua văn bản và các tệp khác.
        if (!type) continue;
        // Lấy dữ liệu nhị phân đúng định dạng ảnh.
        const image = await item.getType(type);
        // Kiểm tra phiên lần nữa sau khi chờ dữ liệu.
        if (isCurrent()) loadPastedImage(image);
        // Chỉ nạp một ảnh cho mỗi lần bấm.
        return;
      }
      // Thông báo khi đã duyệt hết mà không thấy ảnh.
      label('clipboard', 'Clipboard chưa có ảnh. Hãy sao chép ảnh hoặc chụp màn hình rồi dán lại.');
    // Nếu bị từ chối hoặc đọc lỗi, vẫn còn cách dán bằng bàn phím.
    } catch {
      // Chỉ hiển thị hướng dẫn trên phiên đang hoạt động.
      if (isCurrent()) label('clipboard', 'Không đọc được clipboard bằng nút này. Hãy thử Ctrl+V.');
    // Mở lại nút dù đọc thành công hay gặp lỗi.
    } finally {
      // Không cập nhật nút của tab đã đóng.
      if (!disposed) button.disabled = false;
    }
  }

  // Phân loại thao tác theo mức xử lý cần làm lại.
  function changed(event) {
    // Lấy tên tham số từ data-input.
    const id = event.target.dataset.input;
    // Bỏ qua phần tử không thuộc nhóm điều khiển.
    if (!id) return;
    // Thanh kéo và ô nhập hạng của phần nén dùng cùng hàm xử lý.
    if (compression && ['rank', 'rankNumber'].includes(id)) {
      // Cho phép xóa số cũ trước khi nhập số mới.
      if (event.target.value === '') return;
      // Đổi giá trị từ chuỗi sang số.
      const requested = Number(event.target.value);
      // Đồng bộ k, chọn nhóm thành phần và dựng lại.
      setCompressionRank(requested);
      // Tránh gửi yêu cầu dựng hai lần.
      return;
    }
    // Thay mẫu hoặc phương pháp làm thay đổi nguồn.
    if (id === 'sample' || id === 'method') {
      // Tra chế độ màu đi kèm hai ảnh mèo.
      const cat = compression && catSamples[input('sample').value];
      // Tự chọn RGB cho mèo màu và một kênh cho mèo xám.
      if (cat) input('color').value = cat.color;
      // Hủy lịch phân rã trước khi đổi nguồn.
      clearPrepare();
      // Bỏ tệp tải lên khi chuyển về mẫu.
      input('files').value = '';
      // Cập nhật các ô phụ thuộc lựa chọn mới.
      synchronize();
      // Đọc lại mẫu.
      chooseSource();
    // Nhánh mở tệp từ máy.
    } else if (id === 'files') {
      // Ngăn bộ hẹn cũ can thiệp lúc đọc tệp.
      clearPrepare();
      // Sao chép FileList thành mảng để dùng ổn định trong quá trình đọc.
      const files = Array.from(input('files').files);
      // Nếu hủy hộp chọn tệp, giữ nguyên ảnh hiện tại.
      if (files.length) chooseSource(files);
    // Những tham số này thay đổi ma trận đầu vào nên phải tính lại SVD.
    } else if (['color', 'noise', 'noiseInput', 'seed', 'amount', 'frames'].includes(id)) {
      // Hiện đúng các tùy chọn phụ thuộc tham số vừa đổi.
      synchronize();
      // Hủy lần tính đã hẹn trong lúc người dùng còn kéo.
      clearPrepare();
      // Với độ nhiễu và số khung, đợi 150 ms sau thay đổi cuối để gom yêu cầu.
      prepareTimer = setTimeout(prepare, id === 'amount' || id === 'frames' ? 150 : 0);
    // Phóng to chỉ thay đổi cách trình bày.
    } else if (id === 'zoom') {
      // CSS đổi tỷ lệ xem mà giữ nguyên dữ liệu ảnh.
      query('.image-panes').style.setProperty('--image-zoom', input('zoom').value);
    // Thanh so sánh điều khiển phần ảnh phủ lên lớp gốc.
    } else if (id === 'wipe') {
      // Hiển thị vị trí mới của đường chia.
      setReadout('wipe');
      // Truyền tỷ lệ cho CSS để cắt lớp phủ.
      query('.image-wipe').style.setProperty('--wipe', input('wipe').value + '%');
    // Các thay đổi còn lại dùng lại thừa số đã lưu.
    } else {
      // Phản ánh thanh trượt vào ô nhập số.
      if (id === 'rank') input('rankNumber').value = input('rank').value;
      // Khi nhập tay, ép về hạng nguyên hợp lệ.
      if (id === 'rankNumber') {
        // Chờ người dùng nhập tiếp nếu ô còn trống.
        if (input('rankNumber').value === '') return;
        // Làm tròn k và để thanh trượt giới hạn giá trị.
        input('rank').value = Math.round(value('rankNumber'));
        // Khi xác nhận, ghi ngược giá trị đã chặn về ô nhập.
        if (event.type === 'change') input('rankNumber').value = input('rank').value;
      }
      // Cập nhật nhãn và quy tắc đang dùng.
      synchronize();
      // Nếu chỉ đổi loại đồ thị, tận dụng dữ liệu lần trước.
      if (id === 'plot' && lastResult) drawPlot(lastResult);
      // Các trường hợp khác yêu cầu dựng lại từ SVD đã có.
      else requestRender();
    }
  }
  // Theo dõi sự kiện phát liên tục trong lúc nhập.
  function onInput(event) {
    // Chỉ cập nhật tức thời với thanh kéo và ô số.
    if (event.target.matches('input[type="range"],input[type="number"]')) changed(event);
  }
  // Xử lý thay đổi khi người dùng xác nhận lựa chọn.
  function onChange(event) {
    // Tránh lặp xử lý input, riêng ô k cần đồng bộ lại khi xác nhận.
    if (!event.target.matches('input[type="range"]') && (!event.target.matches('input[type="number"]') || event.target.dataset.input === 'rankNumber')) changed(event);
  }
  // Dùng một trình xử lý nhấp cho cả các nút được tạo sau.
  function click(event) {
    // Tìm nút chọn nhanh hạng gần phần tử được bấm nhất.
    const rankButton = event.target.closest('[data-use-rank]');
    // Nếu người dùng chọn hạng qua ô so sánh, ưu tiên hạng đó.
    if (rankButton) {
      // Chuyển về quy tắc theo hạng.
      input('rule').value = 'rank';
      // Cập nhật cả hai cách nhập từ dữ liệu trên nút.
      input('rank').value = input('rankNumber').value = rankButton.dataset.useRank;
      // Cập nhật nhãn lựa chọn.
      synchronize();
      // Dựng ảnh với hạng vừa chọn.
      requestRender();
      // Kết thúc xử lý nút chọn hạng.
      return;
    }
    // Tìm nút hành động ngay cả khi người dùng bấm vào phần tử con.
    const actionButton = event.target.closest('[data-action]');
    // Đọc tên thao tác nếu có nút tương ứng.
    const action = actionButton?.dataset.action;
    // Mỗi trang thành phần chứa tối đa bốn ma trận hạng 1.
    if (action === 'components-prev' || action === 'components-next') {
      // Dịch chỉ số đầu lùi hoặc tiến một nhóm.
      componentStart += action === 'components-prev' ? -4 : 4;
      // Khóa tạm nút cho tới khi biết giới hạn nhóm mới.
      actionButton.disabled = true;
      // Nhờ Worker tạo pixel cho các thành phần vừa chọn.
      requestRender();
      // Không xử lý thêm hành động khác trong lần bấm này.
      return;
    }
    // Nút dán dùng API đọc clipboard.
    if (action === 'paste-image') {
      // Giao việc chờ quyền và giải mã cho hàm bất đồng bộ.
      void readClipboard(actionButton);
      // Kết thúc xử lý nhấp trong khi chờ.
      return;
    }
    // Đưa tab về cấu hình lúc mới mở.
    if (action === 'reset') {
      // Hủy mọi lần tính đang đợi.
      clearPrepare();
      // Khôi phục từng điều khiển đã lưu khi tạo giao diện.
      for (const item of defaults) {
        // Đặt giới hạn trước giá trị để tránh bị chặn theo giới hạn cũ.
        if (item.max !== null) item.control.max = item.max;
        // Phục hồi giá trị mặc định, kể cả tên mẫu.
        item.control.value = item.value;
        // Ô đánh dấu lưu trạng thái riêng với chuỗi value.
        if (item.control.type === 'checkbox') item.control.checked = item.checked;
      }
      // Bỏ tỷ lệ phóng to đặt bằng mã.
      query('.image-panes').style.removeProperty('--image-zoom');
      // Trả đường chia ảnh về vị trí CSS mặc định.
      if (compression) query('.image-wipe').style.removeProperty('--wipe');
      // Đồng bộ lại nhãn theo giá trị ban đầu.
      synchronize();
      // Đọc và phân rã ảnh mẫu ban đầu.
      chooseSource();
    // Xuất bản dựng hiện tại dưới dạng ảnh PNG.
    } else if (action === 'download') {
      // Chọn ảnh trong suốt cho bài tách nền, ảnh dựng cho các bài khác.
      const canvas = query(`[data-pane="${background ? 'result' : 'fit'}"] canvas`);
      // Mã hóa các pixel canvas bất đồng bộ.
      canvas.toBlob(blob => {
        // Không tạo liên kết khi mã hóa lỗi hoặc tab đã đóng.
        if (!blob || disposed) return;
        // Tạo URL tạm trỏ vào dữ liệu PNG trong bộ nhớ.
        const url = URL.createObjectURL(blob);
        // Dùng liên kết tạm để kích hoạt tải xuống.
        const link = document.createElement('a');
        // Ghép tên tệp với mã bài.
        link.download = 'svd-' + kind + '.png';
        // Gắn URL tạm vào liên kết.
        link.href = url;
        // Bắt đầu tải về máy.
        link.click();
        // Chờ trình duyệt nhận thao tác rồi giải phóng URL tạm.
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      // Chỉ định bộ mã hóa PNG.
      }, 'image/png');
    }
  }
  // Khi rời tab, giải phóng cả tài nguyên tính toán và các phím tắt.
  function cleanup() {
    // Báo các hàm đang chờ rằng tab đã đóng.
    disposed = true;
    // Hủy lịch tính lại theo tham số.
    clearPrepare();
    // Dừng Worker và giải phóng ma trận.
    worker?.terminate();
    // Hủy lần dựng đang đợi nhịp vẽ.
    if (queued) cancelAnimationFrame(queued);
    // Ngừng xử lý thanh trượt.
    root.removeEventListener('input', onInput);
    // Ngừng theo dõi lựa chọn.
    root.removeEventListener('change', onChange);
    // Gỡ xử lý nhấp của vùng thí nghiệm.
    root.removeEventListener('click', click);
    // Trả thao tác dán cho tab kế tiếp.
    if (acceptsClipboard) document.removeEventListener('paste', onPaste);
    // Tránh để phím mũi tên tiếp tục thay đổi hạng sau khi rời tab.
    if (compression) document.removeEventListener('keydown', onRankKey);
  }
  // Bắt thay đổi tức thời từ các ô con.
  root.addEventListener('input', onInput);
  // Bắt lựa chọn đã xác nhận.
  root.addEventListener('change', onChange);
  // Bắt thao tác trên nút bằng cơ chế nổi bọt sự kiện.
  root.addEventListener('click', click);
  // Đăng ký phím dán trên toàn tài liệu khi bài hỗ trợ.
  if (acceptsClipboard) document.addEventListener('paste', onPaste);
  // Cho phép đổi k bằng mũi tên ngay cả khi thanh trượt chưa được chọn.
  if (compression) document.addEventListener('keydown', onRankKey);
  // Đồng bộ giao diện trước khi đọc ảnh.
  synchronize();
  // Nạp mẫu ban đầu khi mở tab.
  chooseSource();
  // Trả hàm dọn dẹp để bộ điều hướng gọi khi chuyển bước.
  return cleanup;
}

// Điểm vào của bước Nén ảnh trong trình chiếu.
export function mountCompression(root) {
  // Khởi tạo giao diện với cấu hình nén ảnh.
  return mount(root, 'compression');
}

// Điểm vào dùng chung cho bài khử nhiễu.
export function mountDenoise(root) {
  // Chọn bộ điều khiển và dữ liệu khử nhiễu.
  return mount(root, 'denoise');
}

// Điểm vào của bài tách nền ảnh tĩnh hoặc chuỗi.
export function mountBackground(root) {
  // Chọn cách ghép ma trận theo phương pháp tách nền.
  return mount(root, 'background');
}
