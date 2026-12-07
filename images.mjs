const number = new Intl.NumberFormat('vi-VN', {maximumFractionDigits: 2});
const matrixNumber = new Intl.NumberFormat('vi-VN', {maximumFractionDigits: 4});
const tabData = {
  compression: {
    matrix: 'A', fit: 'Ảnh sau nén', error: 'Phần mất khi nén · A − Aₖ',
    prompt: 'Giữ bao nhiêu thành phần để còn đọc được chữ hoặc thấy đường viền?',
    formula: 'Aₖ = ∑ᵢ₌₁ᵏ σᵢuᵢvᵢᵀ',
    notes: 'Một ảnh xám là ma trận H × W. Ảnh RGB phân rã riêng ba kênh. Giữ k cặp vectơ và giá trị kỳ dị cần k(H + W + 1) hệ số mỗi kênh. Bản dựng vẫn có H × W pixel. Kích thước tệp PNG do bộ mã hóa PNG quyết định.',
  },
  denoise: {
    matrix: 'Y', fit: 'Ảnh sau khử nhiễu', error: 'Phần dư Y − Yₖ',
    prompt: 'Tăng k làm ảnh gần ảnh nhiễu hơn. Chất lượng so với ảnh sạch thay đổi thế nào?',
    formula: 'Y = A + N,  Yₖ = ∑ᵢ₌₁ᵏ σᵢ(Y)uᵢvᵢᵀ',
    notes: 'Ảnh có cấu trúc lặp có thể tập trung năng lượng vào vài thành phần. Giữ quá ít thành phần làm mất chi tiết. Giữ đủ hạng dựng lại cả nhiễu. MSE và PSNR dùng pixel 8 bit và chỉ hiện khi có ảnh sạch tham chiếu.',
  },
  background: {
    matrix: 'A', fit: 'Nền ước lượng', error: 'Độ lớn phần dư',
    prompt: 'Khi nào một vùng rõ ràng là vật thể nhưng vẫn biến mất khỏi mặt nạ?',
    formula: 'L = Aₖ,  R = A − L,  Mᵢⱼ = 1 nếu |Rᵢⱼ| > τ',
    notes: 'SVD dựng phần hạng thấp. Ngưỡng hóa phần dư tạo mặt nạ, sau đó mặt nạ được gắn vào kênh alpha của ảnh gốc. Vật thể hình chữ nhật trên nền đen có thể thuộc hạng 1 và biến mất hoàn toàn khỏi phần dư.',
  },
};

function createFrame(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d', {willReadFrequently: true});
  draw(g, width, height);
  return g.getImageData(0, 0, width, height);
}

function landscape(g, w, h, texture) {
  g.save();
  g.scale(w / 160, h / 112);
  const grad = g.createLinearGradient(0, 0, 0, 100);
  grad.addColorStop(0, '#213b67');
  grad.addColorStop(0.62, '#8cacbc');
  grad.addColorStop(1, '#f8ddab');
  g.fillStyle = grad;
  g.fillRect(0, 0, 160, 112);
  const poly = (color, points) => {
    g.fillStyle = color;
    g.beginPath();
    points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
    g.closePath();
    g.fill();
  };
  g.fillStyle = '#f9da9b';
  g.beginPath();
  g.arc(113, 33, 14, 0, 2 * Math.PI);
  g.fill();
  poly('#8492ac', [[0, 64], [25, 41], [44, 61], [67, 30], [91, 62], [126, 44], [160, 62], [160, 112], [0, 112]]);
  poly('#e9e0cf', [[54, 47], [67, 30], [81, 49], [69, 43], [65, 47], [61, 41]]);
  poly('#536a7b', [[0, 78], [22, 71], [52, 74], [77, 54], [112, 76], [147, 57], [160, 70], [160, 112], [0, 112]]);
  const lake = g.createLinearGradient(0, 77, 0, 112);
  lake.addColorStop(0, '#6c9da2');
  lake.addColorStop(1, '#263f57');
  g.fillStyle = lake;
  g.fillRect(0, 79, 160, 33);
  poly('#2a434e', [[0, 94], [21, 95], [41, 99], [63, 98], [88, 111], [0, 112]]);
  poly('#243d4a', [[120, 110], [141, 95], [147, 84], [160, 83], [160, 112]]);
  for (let i = 0; i < (texture ? 82 : 14); i++) {
    const x = (i * 29 + 19) % 155;
    const y = 81 + (i * 17) % 28;
    g.strokeStyle = i % 3 ? '#c1dfd547' : '#e5c58a9b';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 2 + i % 13, y);
    g.stroke();
  }
  if (texture) {
    g.fillStyle = '#fff3d9';
    g.font = 'bold 11px system-ui';
    g.fillText('S V D', 9, 19);
    g.font = '5px system-ui';
    g.fillText('XẤP XỈ HẠNG THẤP', 9, 26);
  }
  g.restore();
}

function stillBackground(g, w, h, preset) {
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  if (preset === 'rectangle') {
    g.fillStyle = '#e4e4e4';
    g.fillRect(w >> 2, h >> 2, w >> 1, h >> 1);
    return;
  }
  if (preset === 'texture') {
    landscape(g, w, h, true);
  } else {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#556a83');
    grad.addColorStop(1, '#9faeab');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  }
  g.fillStyle = '#ffbd70';
  g.beginPath();
  g.arc(w * 0.64, h * 0.46, h * 0.19, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#28374e';
  g.beginPath();
  g.arc(w * 0.69, h * 0.42, h * 0.14, 0, Math.PI * 2);
  g.fill();
}

function sequenceSample(preset) {
  return Array.from({length: 12}, (_, t) => createFrame(128, 84, (g, w, h) => {
    if (preset === 'texture') {
      landscape(g, w, h, true);
    } else {
      const grad = g.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#738098');
      grad.addColorStop(1, '#3e5661');
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#729290';
      g.fillRect(0, h * 0.72, w, h * 0.28);
      g.fillStyle = '#4e6169';
      g.fillRect(w * 0.12, h * 0.24, w * 0.17, h * 0.51);
      g.fillStyle = '#b5c2b9';
      g.fillRect(w * 0.76, h * 0.16, w * 0.14, h * 0.19);
    }
    if (t >= 2) {
      const x = 15 + (t - 2) * 10;
      g.fillStyle = '#ffbd73';
      g.beginPath();
      g.arc(x, h * 0.57, 10, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#c66c43';
      g.fillRect(x - 7, h * 0.65, 14, 10);
    }
    if (preset === 'texture' && t > 6) {
      g.fillStyle = 'rgba(255,246,205,.17)';
      g.fillRect(0, 0, w, h);
    }
  }));
}

async function uploadedFrame(file, limit) {
  if (file.size > 18 * 1024 * 1024) throw new Error('Mỗi tệp ảnh cần nhỏ hơn 18 MB.');
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('Không đọc được tệp ảnh. Hãy thử PNG, JPEG hoặc WebP.');
  });
  const scale = Math.min(1, limit / Math.max(bitmap.width, bitmap.height));
  try {
    return createFrame(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)),
      (g, w, h) => g.drawImage(bitmap, 0, 0, w, h));
  } finally {
    bitmap.close();
  }
}

const catSamples = {
  'cat-color': { label: 'Mèo · ảnh màu', color: 'rgb' },
  'cat-gray': { label: 'Mèo · ảnh xám', color: 'gray' },
};

async function catFrame(preset) {
  const response = await fetch(new URL(`./assets/${preset}.png`, import.meta.url));
  if (!response.ok) throw new Error('Không mở được ảnh mẫu mèo.');
  return uploadedFrame(await response.blob(), 192);
}

async function cameramanFrame() {
  const response = await fetch(new URL('./assets/cameraman-source.png', import.meta.url));
  if (!response.ok) throw new Error('Không mở được ảnh Người quay phim.');
  // The first image panel in the supplied SVD figure occupies this rectangle.
  const bitmap = await createImageBitmap(await response.blob(), 23, 44, 333, 333);
  try {
    return createFrame(192, 192, (context, width, height) => context.drawImage(bitmap, 0, 0, width, height));
  } finally {
    bitmap.close();
  }
}

function canvasPane(label, key, extra = '') {
  return `<figure class="image-pane ${extra}" data-pane="${key}">
    <div class="image-canvas-wrap"><canvas role="img" aria-label="${label}"></canvas></div>
    <figcaption>${label}</figcaption></figure>`;
}

function put(canvas, data, w, h) {
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').putImageData(new ImageData(data, w, h), 0, 0);
}

const retainedColor = '#6745a9';
const discardedColor = '#a75c36';

function plotCompressionSpectrum(canvas, values, k) {
  const g = canvas.getContext('2d');
  const width = canvas.width = 640;
  const height = canvas.height = 228;
  const padding = 10;
  const baseline = height - padding;
  const step = (width - 2 * padding) / Math.max(1, values.length);
  const gap = Math.min(6, step * 0.24);
  const max = values[0] || 1;
  values.forEach((value, index) => {
    if (value <= 0) return;
    const barWidth = step - gap;
    const barHeight = Math.max(1, value / max * (baseline - 20));
    g.fillStyle = index < k ? retainedColor : discardedColor;
    g.beginPath();
    g.roundRect(padding + index * step + gap / 2, baseline - barHeight,
      barWidth, barHeight, Math.min(4, barWidth / 2, barHeight / 2));
    g.fill();
  });
  g.strokeStyle = '#a4a9b0';
  g.beginPath();
  g.moveTo(padding, baseline + 1);
  g.lineTo(width - padding, baseline + 1);
  g.stroke();
  if (k > 0 && k < values.length) {
    const boundary = padding + k * step;
    g.setLineDash([6, 5]);
    g.beginPath();
    g.moveTo(boundary, baseline);
    g.lineTo(boundary, padding);
    g.stroke();
  }
}

function plot(canvas, result, mode) {
  const isCurve = mode === 'mse' || mode === 'count';
  const {width, height, ks, channel} = result;
  const k = ks[channel];
  const spectrum = mode === 'mse' ? result.curve : mode === 'count'
    ? Float64Array.from(result.curve, (_, rank) => rank * (width + height + 1) * ks.length)
    : result.spectrum;
  const clean = isCurve ? null : result.cleanSpectrum;
  const g = canvas.getContext('2d');
  const w = canvas.width = 580;
  const h = canvas.height = 175;
  const left = 52;
  const right = w - 18;
  const bottom = h - 30;
  const top = 16;
  const max = Math.max(1, ...spectrum, ...(clean || []));
  const x = i => left + i / Math.max(1, spectrum.length - 1) * (right - left);
  const extent = bottom - top;
  g.clearRect(0, 0, w, h);
  g.font = '12px system-ui';
  const axisColor = '#615b6d';
  const seriesColor = '#6745a9';
  g.fillStyle = axisColor;
  g.strokeStyle = '#ded7e9';
  for (let i = 0; i <= 4; i++) {
    const y = bottom - i / 4 * extent;
    g.beginPath();
    g.moveTo(left, y);
    g.lineTo(right, y);
    g.stroke();
    g.fillText(mode === 'energy' ? (i * 25) + '%' : number.format(i / 4 * max), 3, y + 4);
  }
  function draw(values, color) {
    const sum = mode === 'energy' ? values.reduce((n, s) => n + s * s, 0) : 0;
    let cumulative = 0;
    g.beginPath();
    values.forEach((value, i) => {
      cumulative += value * value;
      const relative = mode === 'energy' ? (sum ? cumulative / sum : 0) : value / max;
      const y = bottom - relative * extent;
      if (i === 0) g.moveTo(x(i), y);
      else g.lineTo(x(i), y);
      if (values.length === 1) g.lineTo(x(i) + 2, y);
    });
    g.strokeStyle = color;
    g.lineWidth = 2;
    g.stroke();
  }
  if (clean) draw(clean, '#b17d49');
  draw(spectrum, seriesColor);
  if (k > 0 || isCurve) {
    const position = x(isCurve ? k : k - 1);
    g.setLineDash([4, 4]);
    g.strokeStyle = seriesColor;
    g.beginPath();
    g.moveTo(position, bottom);
    g.lineTo(position, top);
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = seriesColor;
    g.fillText('k = ' + k, Math.min(right - 45, position + 6), top + 10);
  }
  g.fillStyle = axisColor;
  g.fillText(isCurve ? '0' : '1', left, h - 8);
  g.fillText(isCurve ? 'Hạng k' : 'Chỉ số i', (left + right) / 2 - 23, h - 8);
  g.textAlign = 'right';
  g.fillText(String(spectrum.length - Number(isCurve)), right, h - 8);
}

function mount(root, kind) {
  const config = tabData[kind];
  const background = kind === 'background';
  const denoise = kind === 'denoise';
  const compression = kind === 'compression';
  const acceptsClipboard = compression || denoise;
  const field = (label, control) => `<label class="image-field"><span>${label}</span>${control}</label>`;
  const opts = items => items.map(([value, label]) => `<option value="${value}">${label}</option>`).join('');
  const select = (id, items) => `<select data-input="${id}">${opts(items)}</select>`;
  const slider = (id, min, max, value) =>
    `<div class="image-slider"><input data-input="${id}" type="range" min="${min}" max="${max}" value="${value}">
       <output data-value="${id}">${value}</output></div>`;
  const rankFields = `${field('Cách chọn', select('rule', [['rank', 'Theo hạng k'], ['energy', 'Theo % năng lượng'], ...(denoise ? [['sigma', 'Theo ngưỡng σ']] : [])]))}
      <div data-rule="rank">${compression ? '' : field('Hạng k', slider('rank', 0, 100, background ? 1 : 12))}
      ${field('Nhập k', '<input data-input="rankNumber" type="number" min="0" max="100" value="' + (background ? 1 : 12) + '">')}</div>
      <div data-rule="energy" hidden>${field('Năng lượng giữ lại (%)', slider('energy', 0, 100, 95))}</div>`;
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
        <h2 id="image-components-title">Khám phá thành phần hạng 1</h2>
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

  const query = selector => root.querySelector(selector);
  const input = id => query(`[data-input="${id}"]`);
  const label = (id, value) => { query(`[data-text="${id}"]`).textContent = value; };
  const value = id => Number(input(id)?.value || 0);
  const setReadout = id => {
    const output = query(`[data-value="${id}"]`);
    if (output) {
      const control = input(id);
      output.value = compression && id === 'rank'
        ? `${control.value} / ${lastResult ? lastResult.maxRank : '—'}`
        : control.value;
    }
  };
  let worker;
  let frameData = [];
  let sourceLoading = false;
  let sourceVersion = 0;
  let modelVersion = 0;
  let latestRender = 0;
  let pending = false;
  let queued = 0;
  let prepared = false;
  let disposed = false;
  let lastResult;
  let factorTime = 0;
  let componentStart = 0;
  const defaults = Array.from(root.querySelectorAll('[data-input]'), control => ({
    control, value: control.value, checked: control.checked, max: control.getAttribute('max'),
  }));

  const imageLabels = ['rank', 'energy', ...(denoise ? ['sigma', 'amount'] : []), ...(background ? ['threshold', 'frames', 'frame'] : []), ...(compression ? ['wipe'] : [])];
  function synchronize() {
    const sequence = background && input('method').value === 'sequence';
    if (background) {
      query('[data-sequence]').hidden = !sequence;
      input('files').multiple = sequence;
      input('sample').querySelector('[value="rectangle"]').disabled = sequence;
      if (sequence && input('sample').value === 'rectangle') input('sample').value = 'plain';
      label('formula', sequence ? 'D = [x₁ … xₜ],  L = Dₖ,  R = D − L,  Mₚ = 1 nếu |rₚ| > τ' : config.formula);
      label('notes', sequence
        ? 'Mỗi cột của D là một khung sau khi trải pixel. Mỗi hàng là diễn biến theo thời gian của một pixel. U chứa mẫu theo không gian và mỗi hàng của Vᵀ cho trọng số mẫu qua các khung. Nền cố định thường tập trung vào vài thành phần. Đổi sáng hoặc vật đứng yên có thể làm kết quả lẫn nền. Ngưỡng hóa phần dư tạo mask; với RGB, dùng RMS ba kênh.'
        : config.notes);
    }
    if (denoise) query('[data-noise-fields]').hidden = input('noiseInput').value !== 'simulate';
    query('[data-color-control]').hidden = input('color').value !== 'rgb';
    for (const el of root.querySelectorAll('[data-rule]')) el.hidden = el.dataset.rule !== input('rule').value;
    for (const id of imageLabels) setReadout(id);
  }

  function setCompressionRank(requested) {
    const rank = input('rank');
    const k = Math.max(0, Math.min(Number(rank.max), Math.round(requested)));
    input('rule').value = 'rank';
    rank.value = k;
    input('rankNumber').value = k;
    componentStart = 4 * Math.floor(Math.max(0, k - 1) / 4);
    synchronize();
    requestRender();
  }

  function onRankKey(event) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
      || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') || input('rank').disabled) return;
    const target = event.target;
    if (target !== input('rank') && (target.isContentEditable || target.closest?.('input, select, textarea, [role="slider"]'))) return;
    event.preventDefault();
    setCompressionRank(value('rank') + (event.key === 'ArrowRight' ? 1 : -1));
  }

  function drawComponents(result) {
    const {first, width, height, items} = result.components;
    const k = result.ks[result.channel];
    const channelLabel = input('color').value === 'rgb' ? ` · Kênh ${'RGB'[result.channel]}` : '';
    componentStart = first;
    label('componentRange', `Thành phần ${first + 1}–${first + items.length} / ${result.maxRank}${channelLabel}`);
    query('[data-action="components-prev"]').disabled = first === 0;
    query('[data-action="components-next"]').disabled = first + items.length >= result.maxRank;

    const list = query('[data-area="components"]');
    list.innerHTML = items.map(({index}) => {
      const i = index + 1;
      return `<li data-included="${i <= k}">
        <canvas role="img" aria-label="Thành phần hạng 1 số ${i}"></canvas>
        <div class="image-component-term">σ<sub>${i}</sub>u<sub>${i}</sub>v<sub>${i}</sub><sup>T</sup></div>
        <span class="image-component-status">${i <= k ? 'Đã cộng' : 'Chưa cộng'}</span>
      </li>`;
    }).join('');
    list.querySelectorAll('canvas').forEach((canvas, i) => put(canvas, items[i].pixels, width, height));
  }

  function prepare() {
    if (!frameData.length || disposed || sourceLoading) return;
    if (compression) {
      input('rank').disabled = true;
      query('[data-action="components-prev"]').disabled = true;
      query('[data-action="components-next"]').disabled = true;
    }
    if (worker) worker.terminate();
    prepared = false;
    pending = false;
    if (queued) cancelAnimationFrame(queued);
    queued = 0;
    const current = ++modelVersion;
    worker = new Worker(new URL('./images-worker.mjs?v=2', import.meta.url), {type: 'module'});
    const sequence = background && input('method').value === 'sequence';
    const frames = sequence ? frameData.slice(0, value('frames')) : frameData;
    label('status', 'Đang tính SVD…');
    query('[data-action="download"]').disabled = true;
    worker.onmessage = ({data}) => {
      if (current !== modelVersion || disposed) return;
      if (data.error) {
        pending = false;
        label('status', 'Lỗi tính toán · ' + data.error);
        return;
      }
      if (data.action === 'prepare') {
        factorTime = data.milliseconds;
        prepared = true;
        requestRender();
      } else {
        pending = false;
        if (data.id === latestRender) present(data.result, data.milliseconds);
        else schedule();
      }
    };
    worker.onerror = () => {
      if (current !== modelVersion || disposed) return;
      prepared = false;
      pending = false;
      label('status', 'Không tải được bộ xử lý ảnh. Mở web bằng localhost rồi thử lại.');
    };
    worker.postMessage({
      action: 'prepare', id: current, frames, kind, sequence, color: input('color').value,
      noise: denoise ? {enabled: input('noiseInput').value === 'simulate', noise: input('noise').value, amount: value('amount'), seed: value('seed')} : null,
    });
  }

  function schedule() {
    if (queued || pending || !prepared || disposed) return;
    queued = requestAnimationFrame(() => {
      queued = 0;
      pending = true;
      worker.postMessage({action: 'render', id: latestRender, parameters: {
        componentStart: compression ? componentStart : undefined,
        rank: value('rank'), energy: value('energy'), sigma: value('sigma'), rule: input('rule').value,
        threshold: value('threshold'), frame: Math.max(0, value('frame') - 1),
        channel: value('channel'), signed: input('signed').checked,
        matrix: input('matrix').value, row: Math.max(0, Math.floor(value('row')) - 1), col: Math.max(0, Math.floor(value('col')) - 1),
      }});
    });
  }

  function requestRender() {
    ++latestRender;
    schedule();
  }

  function present(result, renderTime) {
    lastResult = result;
    const {width, height, panes} = result;
    if (compression) {
      label('residualHint', input('signed').checked
        ? 'Xám là 0. Sáng hơn là sai khác dương, tối hơn là sai khác âm. Mức sai khác hiển thị đã được khuếch đại.'
        : 'Vùng càng sáng có sai khác càng lớn. Giá trị hiển thị được khuếch đại để dễ quan sát.');
    }
    for (const figure of root.querySelectorAll('[data-pane]')) {
      const pixels = panes[figure.dataset.pane];
      figure.hidden = !pixels;
      if (pixels) put(figure.querySelector('canvas'), pixels, width, height);
    }
    if (compression) {
      put(query('[data-wipe="original"]'), panes.original, width, height);
      put(query('[data-wipe="fit"]'), panes.fit, width, height);
    }
    input('rank').max = input('rankNumber').max = result.maxRank;
    if (value('rank') > result.maxRank) input('rank').value = input('rankNumber').value = result.maxRank;
    if (compression) {
      input('rank').disabled = false;
      if (input('rule').value === 'energy') {
        input('rank').value = input('rankNumber').value = result.ks[result.channel];
      }
      const kept = result.ks[result.channel];
      label('formulaRank', kept);
      label('formulaLimit', kept);
      label('spectrumEnergy', result.energy === null ? '—' : number.format(result.energy * 100) + '%');
      const progress = query('#compression-energy-meter');
      progress.value = result.energy ?? 0;
      progress.setAttribute('aria-valuetext', result.energy === null ? 'Không xác định' : number.format(result.energy * 100) + '%');
    }
    if (denoise) input('sigma').max = Math.ceil(result.sigmaMax || 1);
    if (background) {
      input('frame').max = result.frames;
      if (value('frame') > result.frames) input('frame').value = result.frames;
    }
    for (const id of imageLabels) setReadout(id);
    label('status', `SVD ${number.format(factorTime)} ms · Dựng ${number.format(renderTime)} ms`);
    query('[data-action="download"]').disabled = false;
    const format = v => v === Infinity ? '+∞' : number.format(v);
    const metrics = [['‖R‖F ' + (result.frames > 1 ? 'cả chuỗi' : 'trước lượng tử hóa'), format(result.frobeniusError)]];
    if (!compression) metrics.unshift(
      ['Hạng giữ lại', result.ks.join(' / ')],
      ['Năng lượng giữ lại', result.energy === null ? '—' : number.format(100 * result.energy) + '%'],
    );
    if (compression) metrics.push(['Hệ số SVD / pixel-kênh', `${format(result.savedCount)} / ${format(result.originalCount)}`],
      ['Mức giảm hệ số', format(100 * (1 - result.savedCount / result.originalCount)) + '%'],
      ['Hệ số nén', result.savedCount ? format(result.originalCount / result.savedCount) + '×' : '—']);
    if (result.metricBefore) metrics.push(['PSNR ảnh nhiễu', format(result.metricBefore.psnr) + ' dB'],
      ['MSE ảnh nhiễu', format(result.metricBefore.mse)]);
    if (result.metricAfter) metrics.push(['PSNR bản dựng', format(result.metricAfter.psnr) + ' dB'],
      ['MSE bản dựng', format(result.metricAfter.mse)]);
    if (result.maskPercent !== null) metrics.push(['Vùng giữ lại', format(100 * result.maskPercent) + '%']);
    query('[data-area="metrics"]').innerHTML = metrics.map(([title, val]) =>
      `<div class="metric"><span>${title}</span><strong>${val}</strong></div>`).join('');
    if (denoise) {
      const comparison = query('[data-area="comparison"]');
      comparison.hidden = !result.comparison.length;
      comparison.innerHTML = result.comparison.length ? `<h3>Cùng nhiễu, ba mức k</h3><div class="actions">` +
        result.comparison.map(({k, psnr}) => `<button type="button" data-use-rank="${k}">k = ${k} · ${format(psnr)} dB</button>`).join('') + '</div>' : '';
    }
    drawPlot(result);
    if (compression && result.components) drawComponents(result);
    const m = result.matrix;
    input('row').max = m.rows;
    input('col').max = m.cols;
    label('matrixTitle', `${m.rows} × ${m.cols} · bắt đầu ở hàng ${m.startRow + 1}, cột ${m.startCol + 1}`);
    const header = m.values[0].map((_, j) => `<th scope="col">${m.startCol + j + 1}</th>`).join('');
    const maximum = Math.max(1e-12, ...m.values.flat().map(Math.abs));
    const data = m.values.map((row, i) => `<tr><th scope="row">${m.startRow + i + 1}</th>` + row.map(v =>
      `<td class="${v < 0 ? 'image-negative' : ''}" style="--heat:${Math.abs(v) / maximum * 0.38}">${matrixNumber.format(Math.abs(v) < 1e-12 ? 0 : v)}</td>`).join('') + '</tr>').join('');
    query('[data-area="matrix"]').innerHTML = `<table><thead><tr><th scope="col">i / j</th>${header}</tr></thead><tbody>${data}</tbody></table>`;
  }

  function drawPlot(result) {
    const mode = input('plot').value;
    const canvas = query('[data-chart]');
    const bars = compression && mode === 'spectrum';
    label('plotTitle', {
      spectrum: 'Giá trị kỳ dị', energy: 'Năng lượng tích lũy', mse: 'MSE theo k', count: 'Số hệ số theo k',
    }[mode]);
    if (compression) query('[data-area="spectrum-legend"]').hidden = !bars;
    if (bars) {
      const kept = result.ks[result.channel];
      const removed = result.spectrum.length - kept;
      const visible = result.spectrum.subarray(0, Math.max(30, kept + 8));
      label('lastIndex', visible.length);
      label('plotLegend', visible.length < result.spectrum.length
        ? `Hiện ${visible.length} giá trị đầu trong tổng số ${result.spectrum.length}.` : '');
      label('retained', `Giữ lại (${kept})`);
      label('discarded', `Loại bỏ (${removed})`);
      canvas.setAttribute('aria-label', `Giá trị kỳ dị theo thứ tự giảm dần. Giữ lại ${kept}, loại bỏ ${removed}.`);
      plotCompressionSpectrum(canvas, visible, kept);
      return;
    }
    canvas.setAttribute('aria-label', input('plot').selectedOptions[0].textContent);
    const description = mode === 'mse' ? 'Sai số trung bình theo mọi pixel và kênh, trước lượng tử hóa'
      : mode === 'count' ? 'Số hệ số lưu theo k trên tất cả các kênh'
      : result.cleanSpectrum ? 'Xanh · ảnh nhiễu   Nâu · ảnh sạch'
      : 'Hạng số của kênh đang xem · ' + result.rank;
    label('plotLegend', description);
    plot(canvas, result, mode);
  }

  async function chooseSource(files = [], sourceLabel) {
    const version = ++sourceVersion;
    if (compression) {
      componentStart = 0;
      input('rank').disabled = true;
      query('[data-action="components-prev"]').disabled = true;
      query('[data-action="components-next"]').disabled = true;
      query('[data-area="components"]').replaceChildren();
      label('componentRange', 'Đang chờ dữ liệu ảnh…');
    }
    if (acceptsClipboard) label('clipboard', 'Bạn cũng có thể nhấn Ctrl+V trong tab này.');
    sourceLoading = true;
    const sequence = background && input('method').value === 'sequence';
    const preset = input('sample').value;
    const cat = compression ? catSamples[preset] : undefined;
    ++modelVersion;
    worker?.terminate();
    prepared = false;
    pending = false;
    if (queued) cancelAnimationFrame(queued);
    queued = 0;
    label('status', files.length ? 'Đang đọc ảnh…' : 'Đang tạo mẫu…');
    query('[data-action="download"]').disabled = true;
    try {
      let frames;
      if (files.length) {
        if (sequence && (files.length < 2 || files.length > 24)) throw new Error('Chọn từ 2 đến 24 ảnh cùng góc chụp.');
        frames = [];
        for (const file of files) {
          if (disposed || sourceVersion !== version) return;
          frames.push(await uploadedFrame(file, sequence ? 144 : 192));
        }
        if (sequence && frames.some(f => f.width !== frames[0].width || f.height !== frames[0].height)) {
          throw new Error('Các ảnh trong chuỗi phải có cùng kích thước xử lý và cùng góc chụp.');
        }
      } else if (sequence) frames = sequenceSample(preset);
      else if (preset === 'cameraman') frames = [await cameramanFrame()];
      else if (cat) frames = [await catFrame(preset)];
      else frames = [createFrame(160, 112, (g, w, h) => background
        ? stillBackground(g, w, h, preset) : landscape(g, w, h, preset === 'texture'))];
      if (version !== sourceVersion || disposed) return;
      sourceLoading = false;
      frameData = frames;
      if (sequence) {
        input('frames').max = frames.length;
        input('frames').value = frames.length;
        input('frame').max = frames.length;
        input('frame').value = Math.min(7, frames.length);
      }
      const sampleLabel = cat?.label ?? (preset === 'cameraman' ? 'Người quay phim' : 'Mẫu dựng tại máy');
      label('source', (sourceLabel ?? (files.length ? (sequence ? files.length + ' ảnh tải lên' : files[0].name) : sampleLabel)) +
        ` · ${frames[0].width} × ${frames[0].height}`);
      synchronize();
      prepare();
    } catch (error) {
      if (version !== sourceVersion || disposed) return;
      sourceLoading = false;
      const description = error.message;
      if (!files.length && (preset === 'cameraman' || cat)) input('sample').value = 'texture';
      else if (!files.length) {
        label('status', description);
        return;
      }
      await chooseSource();
      if (!disposed && sourceVersion === version + 1) {
        label('source', description + ' Đã trở về ảnh mẫu.');
        input('files').value = '';
      }
    }
  }

  let prepareTimer;
  function clearPrepare() { clearTimeout(prepareTimer); }

  function loadPastedImage(image) {
    clearPrepare();
    input('files').value = '';
    void chooseSource([image], 'Ảnh từ clipboard');
  }

  function onPaste(event) {
    if (event.defaultPrevented || event.target.closest?.('input:not([type="file"]), textarea, [contenteditable]:not([contenteditable="false"])')) return;
    const clipboard = event.clipboardData;
    const image = Array.from(clipboard?.files ?? []).find(file => file.type.startsWith('image/'))
      ?? Array.from(clipboard?.items ?? []).find(item => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile();
    if (!image) {
      label('clipboard', 'Clipboard chưa có ảnh. Hãy sao chép ảnh hoặc chụp màn hình rồi dán lại.');
      return;
    }
    event.preventDefault();
    loadPastedImage(image);
  }

  async function readClipboard(button) {
    if (!navigator.clipboard?.read) {
      label('clipboard', 'Hãy nhấn Ctrl+V trong tab này để dán.');
      return;
    }
    const version = sourceVersion;
    button.disabled = true;
    label('clipboard', 'Đang đọc ảnh từ clipboard…');
    const isCurrent = () => !disposed && version === sourceVersion;
    try {
      const items = await navigator.clipboard.read();
      if (!isCurrent()) return;
      for (const item of items) {
        const type = item.types.find(candidate => candidate.startsWith('image/'));
        if (!type) continue;
        const image = await item.getType(type);
        if (isCurrent()) loadPastedImage(image);
        return;
      }
      label('clipboard', 'Clipboard chưa có ảnh. Hãy sao chép ảnh hoặc chụp màn hình rồi dán lại.');
    } catch {
      if (isCurrent()) label('clipboard', 'Không đọc được clipboard bằng nút này. Hãy thử Ctrl+V.');
    } finally {
      if (!disposed) button.disabled = false;
    }
  }

  function changed(event) {
    const id = event.target.dataset.input;
    if (!id) return;
    if (compression && ['rank', 'rankNumber'].includes(id)) {
      if (event.target.value === '') return;
      const requested = Number(event.target.value);
      setCompressionRank(requested);
      return;
    }
    if (id === 'sample' || id === 'method') {
      const cat = compression && catSamples[input('sample').value];
      if (cat) input('color').value = cat.color;
      clearPrepare();
      input('files').value = '';
      synchronize();
      chooseSource();
    } else if (id === 'files') {
      clearPrepare();
      const files = Array.from(input('files').files);
      if (files.length) chooseSource(files);
    } else if (['color', 'noise', 'noiseInput', 'seed', 'amount', 'frames'].includes(id)) {
      synchronize();
      clearPrepare();
      prepareTimer = setTimeout(prepare, id === 'amount' || id === 'frames' ? 150 : 0);
    } else if (id === 'zoom') {
      query('.image-panes').style.setProperty('--image-zoom', input('zoom').value);
    } else if (id === 'wipe') {
      setReadout('wipe');
      query('.image-wipe').style.setProperty('--wipe', input('wipe').value + '%');
    } else {
      if (id === 'rank') input('rankNumber').value = input('rank').value;
      if (id === 'rankNumber') {
        if (input('rankNumber').value === '') return;
        input('rank').value = Math.round(value('rankNumber'));
        if (event.type === 'change') input('rankNumber').value = input('rank').value;
      }
      synchronize();
      if (id === 'plot' && lastResult) drawPlot(lastResult);
      else requestRender();
    }
  }
  function onInput(event) {
    if (event.target.matches('input[type="range"],input[type="number"]')) changed(event);
  }
  function onChange(event) {
    if (!event.target.matches('input[type="range"]') && (!event.target.matches('input[type="number"]') || event.target.dataset.input === 'rankNumber')) changed(event);
  }
  function click(event) {
    const rankButton = event.target.closest('[data-use-rank]');
    if (rankButton) {
      input('rule').value = 'rank';
      input('rank').value = input('rankNumber').value = rankButton.dataset.useRank;
      synchronize();
      requestRender();
      return;
    }
    const actionButton = event.target.closest('[data-action]');
    const action = actionButton?.dataset.action;
    if (action === 'components-prev' || action === 'components-next') {
      componentStart += action === 'components-prev' ? -4 : 4;
      actionButton.disabled = true;
      requestRender();
      return;
    }
    if (action === 'paste-image') {
      void readClipboard(actionButton);
      return;
    }
    if (action === 'reset') {
      clearPrepare();
      for (const item of defaults) {
        if (item.max !== null) item.control.max = item.max;
        item.control.value = item.value;
        if (item.control.type === 'checkbox') item.control.checked = item.checked;
      }
      query('.image-panes').style.removeProperty('--image-zoom');
      if (compression) query('.image-wipe').style.removeProperty('--wipe');
      synchronize();
      chooseSource();
    } else if (action === 'download') {
      const canvas = query(`[data-pane="${background ? 'result' : 'fit'}"] canvas`);
      canvas.toBlob(blob => {
        if (!blob || disposed) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.download = 'svd-' + kind + '.png';
        link.href = url;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }, 'image/png');
    }
  }
  function cleanup() {
    disposed = true;
    clearPrepare();
    worker?.terminate();
    if (queued) cancelAnimationFrame(queued);
    root.removeEventListener('input', onInput);
    root.removeEventListener('change', onChange);
    root.removeEventListener('click', click);
    if (acceptsClipboard) document.removeEventListener('paste', onPaste);
    if (compression) document.removeEventListener('keydown', onRankKey);
  }
  root.addEventListener('input', onInput);
  root.addEventListener('change', onChange);
  root.addEventListener('click', click);
  if (acceptsClipboard) document.addEventListener('paste', onPaste);
  if (compression) document.addEventListener('keydown', onRankKey);
  synchronize();
  chooseSource();
  return cleanup;
}

export function mountCompression(root) {
  return mount(root, 'compression');
}

export function mountDenoise(root) {
  return mount(root, 'denoise');
}

export function mountBackground(root) {
  return mount(root, 'background');
}
