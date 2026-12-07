const format = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const signed = (n) => format.format(n);
const percent = (n) => `${signed(100 * n)}%`;
const ramp = [[19, 40, 89], [53, 131, 184], [137, 207, 222], [250, 208, 97], [213, 52, 53]];
const residualMax = 120;
const overlayColor = [235, 89, 42];

const views = {
  foreground: 'Tiền cảnh',
  background: 'Nền ước lượng',
  residual: 'Nhiệt đồ phần dư',
  grayscale: 'Phần dư xám',
  mask: 'Mặt nạ nhị phân',
  overlay: 'Phủ mặt nạ lên ảnh',
};

const steps = [
  ['input', 'Khung đầu vào', 'x ∈ ℝᴺ sau bước tiền xử lý.'],
  ['background', 'Chiếu và ước lượng nền', 'bₖ = Uₖ(Uₖᵀz). z = x khi tắt ổn định sáng.'],
  ['residual', 'Phần dư', 'r = x − b; so sánh độ lớn của r theo pixel.'],
  ['mask', 'Ngưỡng và mặt nạ', 'Mᵢ = 1 khi sᵢ > τ; ngược lại Mᵢ = 0.'],
  ['foreground', 'Tiền cảnh', 'Giữ các pixel của x tại vị trí có Mᵢ = 1.'],
];

function figure(key, label) {
  return `<figure class="detect-figure" data-det-figure="${key}">
    <figcaption>${label}<button type="button" data-det-zoom="${key}" aria-label="Phóng to ${label}">Phóng to</button></figcaption>
    <canvas data-det-canvas="${key}" aria-label="${label}"></canvas>
  </figure>`;
}

function metricsTable() {
  return `<table class="detect-metrics">
    <thead><tr><th scope="col">Chỉ số</th><th scope="col">SVD</th></tr></thead>
    <tbody>
      <tr><th scope="row">MAE của độ lệch pixel</th><td data-det-text="svd-mae">—</td></tr>
      <tr><th scope="row">RMSE của độ lệch pixel</th><td data-det-text="svd-rmse">—</td></tr>
      <tr><th scope="row">Pixel được gán là tiền cảnh</th><td data-det-text="svd-foreground">—</td></tr>
      <tr data-det-eval hidden><th scope="row">IoU với mặt nạ mô phỏng</th><td data-det-text="svd-iou">—</td></tr>
      <tr data-det-eval hidden><th scope="row">Precision · Recall</th><td data-det-text="svd-pr">—</td></tr>
    </tbody>
  </table>`;
}

function truthMetrics(mask, truth) {
  if (!truth || truth.length !== mask.length) return null;
  let intersection = 0;
  let predicted = 0;
  let actual = 0;
  for (let i = 0; i < truth.length; i++) {
    if (mask[i]) predicted++;
    if (truth[i]) actual++;
    if (mask[i] && truth[i]) intersection++;
  }
  const union = predicted + actual - intersection;
  return {
    iou: union ? intersection / union : null,
    precision: predicted ? intersection / predicted : null,
    recall: actual ? intersection / actual : null,
  };
}

function drawError(canvas, history, series) {
  const width = Math.max(280, canvas.clientWidth || 580);
  const height = 148;
  const scale = Math.min(2, globalThis.devicePixelRatio || 1);
  if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const left = 47;
  const bottom = height - 24;
  const top = 14;
  const right = width - 15;
  ctx.clearRect(0, 0, width, height);
  const values = history.map((entry) => series === 'elapsed'
    ? [entry.elapsed]
    : [entry.svd[series]]);
  const max = series === 'foregroundPixels' ? 100 : Math.max(10, ...values.flat());
  ctx.font = '12px system-ui';
  ctx.strokeStyle = '#ddd6e6';
  ctx.fillStyle = '#5e536d';
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const y = bottom - i / 4 * (bottom - top);
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
    ctx.fillText(signed(i / 4 * max), left - 5, y + 4);
  }
  ctx.textAlign = 'left';
  ctx.fillText('Cũ nhất', left, height - 5);
  ctx.textAlign = 'right';
  ctx.fillText('Mới nhất', right, height - 5);
  {
    ctx.strokeStyle = series === 'elapsed' ? '#5d3c91' : '#277654';
    ctx.lineWidth = 2;
    ctx.beginPath();
    values.forEach((sample, i) => {
      const x = left + i / Math.max(1, values.length - 1) * (right - left);
      const y = bottom - sample[0] / max * (bottom - top);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
}

export function mountDetection(host, { onInspect = () => {}, onRanks = () => {} } = {}) {
  host.classList.add('detect-lab');
  host.innerHTML = `
    <div class="detect-overview">
      <nav class="detect-pipeline" aria-label="Các bước phát hiện tiền cảnh">
        ${steps.map(([key, label]) => `<button type="button" data-det-pipeline="${key}" aria-pressed="${key === 'input'}">${label}</button>`).join('')}
      </nav>
      <p class="detect-equation formula" data-det-text="equation" data-guide-math>${steps[0][2]}</p>
      <p class="detect-empty muted" data-det-empty>Thu nền để bắt đầu tách tiền cảnh bằng SVD.</p>
      <div data-det-live hidden>
        <div class="detect-input" data-det-input>
          ${figure('input', 'Khung phân tích')}
          <label class="detect-raw"><input type="checkbox" data-det-raw> Xem khung gốc trước hiệu chỉnh</label>
          <p class="muted" data-det-text="lighting" data-guide-explanation></p>
        </div>
        <div class="detect-toolbar">
          <label>Góc nhìn <select data-det-view>
            ${Object.entries(views).map(([key, title]) => `<option value="${key}">${title}</option>`).join('')}
          </select></label>
          <span class="muted" data-det-text="settings"></span>
        </div>
        <div class="detect-pair">
          ${figure('svd', 'Nền SVD')}
        </div>
        <div class="detect-heat-legend" data-det-heat hidden>
          <span>0</span><i role="img" aria-label="Xanh đậm đến đỏ biểu thị sai khác tăng"></i><span>≥ 120</span>
        </div>
        ${metricsTable()}
        <p class="detect-performance muted" data-det-text="performance"></p>
      </div>
    </div>
    <details class="detect-inspector" data-det-advanced="inspector">
      <summary>Kiểm tra quyết định tại một pixel</summary>
      <p class="muted">Bấm vào khung đầu vào hoặc nhập tọa độ 0-based theo ảnh xử lý.</p>
      <div class="detect-coordinate">
        <label>x <input type="number" min="0" step="1" value="0" data-det-x></label>
        <label>y <input type="number" min="0" step="1" value="0" data-det-y></label>
        <strong data-det-text="pixel-coordinates"></strong>
      </div>
      <table class="detect-metrics">
        <thead><tr><th scope="col" data-det-text="pixel-channel">Giá trị</th><th scope="col">SVD</th></tr></thead>
        <tbody>
          <tr><th scope="row" data-det-text="pixel-input">Đầu vào</th><td data-det-text="pixel-svd">—</td></tr>
          <tr><th scope="row" data-det-text="pixel-threshold">Phần dư và ngưỡng</th><td data-det-text="pixel-svd-residual">—</td></tr>
          <tr><th scope="row">Quyết định</th><td data-det-text="pixel-svd-mask">—</td></tr>
        </tbody>
      </table>
    </details>
    <details class="detect-ranks" data-det-advanced="rank">
      <summary>So sánh hạng trên cùng khung đóng băng</summary>
      <p class="muted" data-det-text="rank-help">Đóng băng khung để so sánh nhiều hạng trên cùng đầu vào.</p>
      <div class="detect-toolbar">
        <label>Thêm hạng k <input type="number" min="0" step="1" data-det-custom></label>
        <label>Góc nhìn <select data-det-rank-view><option value="background">Nền tái tạo</option><option value="residual">Nhiệt đồ phần dư</option><option value="mask">Mặt nạ nhị phân</option></select></label>
      </div>
      <div class="detect-rank-grid" data-det-ranks></div>
      <p class="muted" data-guide-explanation>SVD trực tiếp tại k = 0 cho nền bằng 0. Hạng cao có thể hấp thụ một phần đối tượng, hạng thấp có thể bỏ sót biến thiên nền.</p>
    </details>
    <details class="detect-error" data-det-advanced="timeline">
      <summary>Biến thiên sai số theo thời gian</summary>
      <div class="detect-toolbar">
        <label>Chỉ số <select data-det-metric><option value="mae">MAE</option><option value="rmse">RMSE</option><option value="foregroundPixels">Pixel gán tiền cảnh (%)</option><option value="elapsed">Tổng thời gian xử lý (ms)</option><option value="fps">FPS kết quả</option></select></label>
        <span class="muted" data-det-text="error-legend">Xanh lá: SVD</span>
      </div>
      <canvas data-det-history width="580" height="148" aria-label="Lịch sử mẫu sai số"></canvas>
    </details>
    <details class="detect-limits" data-det-advanced="limits">
      <summary>Khi nào mô hình tách nền không hiệu quả?</summary>
      <ul>
        <li>Camera dịch chuyển làm các tọa độ pixel của nền không còn khớp.</li>
        <li>Bóng đổ hoặc nguồn sáng mới ngoài không gian đã học có thể bị đánh dấu là tiền cảnh.</li>
        <li>Đối tượng có độ sáng gần nền có thể khó thấy trong ảnh xám. RGB khai thác thêm khác biệt giữa các kênh.</li>
        <li>Vật lọt vào các khung thu nền, hoặc một phần của vật nằm trong không gian nền, có thể bị bỏ sót.</li>
      </ul>
      <p class="muted">Mặt nạ chỉ biểu diễn sai khác so với mô hình nền. Các thí nghiệm mô phỏng có mặt nạ đối tượng để đo IoU, Precision và Recall.</p>
    </details>
    <dialog data-det-dialog>
      <div class="detect-dialog-header"><strong data-det-zoom-title></strong><button type="button" data-det-close>Đóng</button></div>
      <canvas data-det-canvas="zoom" aria-label="Ảnh phóng to"></canvas>
    </dialog>`;

  const get = (name) => host.querySelector(`[data-det-${name}]`);
  const canvases = Object.fromEntries(Array.from(host.querySelectorAll('[data-det-canvas]'), (el) => [el.dataset.detCanvas, el]));
  const spare = document.createElement('canvas');
  const buffers = new WeakMap();
  const history = [];
  const rankCanvas = new Map();
  const precisionRow = Array.from(host.querySelectorAll('[data-det-eval]'));
  let model;
  let current;
  let x = 0;
  let y = 0;
  let zoomKey;
  let lastSample = -Infinity;
  let lastFrame = -Infinity;
  let lastRanks = '';
  let rankTiles = '';
  let previousLab;
  let lastFps = 0;

  function putText(name, value) {
    const el = get(`text="${name}"`);
    if (el.textContent !== String(value)) el.textContent = value;
  }

  function bufferFor(canvas) {
    const { width, height } = model;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      buffers.delete(canvas);
    }
    if (!buffers.has(canvas)) buffers.set(canvas, canvas.getContext('2d').createImageData(width, height));
    return buffers.get(canvas);
  }

  function draw(canvas, values, channels = model.channels) {
    if (!values) return;
    const image = bufferFor(canvas);
    const out = image.data;
    const n = model.width * model.height;
    for (let i = 0; i < n; i++) {
      const j = 4 * i;
      out[j] = values[i];
      out[j + 1] = values[channels === 1 ? i : i + n];
      out[j + 2] = values[channels === 1 ? i : i + 2 * n];
      out[j + 3] = 255;
    }
    canvas.getContext('2d').putImageData(image, 0, 0);
  }

  function drawHeat(canvas, values, binary, color) {
    const image = bufferFor(canvas);
    const out = image.data;
    for (let i = 0; i < values.length; i++) {
      const offset = 4 * i;
      const magnitude = binary ? Number(Boolean(values[i])) : Math.min(1, Math.abs(values[i]) / residualMax);
      if (color) {
        const index = magnitude * (ramp.length - 1);
        const lo = Math.min(ramp.length - 2, Math.floor(index));
        for (let c = 0; c < 3; c++) out[offset + c] = ramp[lo][c] + (ramp[lo + 1][c] - ramp[lo][c]) * (index - lo);
      } else {
        out[offset] = out[offset + 1] = out[offset + 2] = magnitude * 255;
      }
      out[offset + 3] = 255;
    }
    canvas.getContext('2d').putImageData(image, 0, 0);
  }

  function drawForeground(canvas, mask, overlay) {
    const image = bufferFor(canvas);
    const { brightness = 1, contrast = 1, fill = 'transparent' } = current.display ?? {};
    const background = fill === 'olive' ? [217, 229, 218] : [54, 62, 67];
    const out = image.data;
    const n = mask.length;
    // Keep the camera's color in the output, even when separation uses luminance.
    const raw = current.rawImage?.data;
    const { gain = 1, offset = 0 } = current.lighting ?? {};
    for (let i = 0; i < n; i++) {
      const p = i * 4;
      for (let c = 0; c < 3; c++) {
        if (overlay || mask[i]) {
          const sample = raw ? (raw[p + c] - offset) / gain : current.analysisFrame[i + (model.channels === 1 ? 0 : c * n)];
          const adjusted = (sample * brightness - 127.5) * contrast + 127.5;
          out[p + c] = overlay && mask[i] ? .52 * adjusted + .48 * overlayColor[c] : adjusted;
        } else {
          out[p + c] = background[c];
        }
      }
      out[p + 3] = !overlay && !mask[i] && fill === 'transparent' ? 0 : 255;
    }
    canvas.getContext('2d').putImageData(image, 0, 0);
  }

  function rankOptions() {
    const max = model?.numericalRank ?? 0;
    const custom = get('custom').value.trim();
    const requested = custom ? Math.round(Number(custom)) : null;
    const defaults = host.classList.contains('detect-topic-rank') ? [0, Math.min(3, max), max] : [0, 1, 3, 5, 10];
    return [...new Set([...defaults, requested].filter((k) => k !== null && Number.isFinite(k) && k <= max && k >= 0))]
      .sort((a, b) => a - b);
  }

  function requestRanks() {
    const ranks = current?.frozen && get('advanced="rank"').open && !get('advanced="rank"').hidden ? rankOptions() : [];
    get('custom').disabled = !current?.frozen;
    get('rank-view').disabled = !current?.frozen;
    const key = ranks.join(',');
    if (key === lastRanks) return;
    lastRanks = key;
    onRanks(ranks);
  }

  function renderRanks() {
    const grid = get('ranks');
    const open = current?.frozen && get('advanced="rank"').open && !get('advanced="rank"').hidden;
    const allowed = open ? rankOptions() : [];
    const results = open ? (current.rankViews ?? []).filter(({ rank }) => allowed.includes(rank)) : [];
    putText('rank-help', open
      ? (results.length ? `Cùng một khung, τ = ${current.threshold}. Chọn góc nhìn để đối chiếu.` : 'Đang dựng các hạng trên cùng khung.')
      : 'Đóng băng khung để so sánh nhiều hạng trên cùng đầu vào.');
    const key = results.map(({ rank }) => rank).join(',');
    if (key !== rankTiles) {
      rankTiles = key;
      grid.innerHTML = results.map(({ rank }) => figure(`rank-${rank}`, `k = ${rank}`)).join('');
      rankCanvas.clear();
      for (const canvas of grid.querySelectorAll('canvas')) rankCanvas.set(canvas.dataset.detCanvas, canvas);
    }
    for (const result of results) {
      const canvas = rankCanvas.get(`rank-${result.rank}`);
      const view = get('rank-view').value;
      if (view === 'background') draw(canvas, result.estimate);
      else drawHeat(canvas, result[view], view === 'mask', view === 'residual');
    }
  }

  function inspect() {
    if (!model || !current?.analysisFrame) return;
    const { width, height, channels } = model;
    const idx = x + width * y;
    const getPixel = (values) => Array.from({ length: channels }, (_, c) => signed(values[idx + c * width * height])).join(' / ');
    const estimate = current.estimateRaw ?? current.estimate;
    putText('pixel-coordinates', `(${x}, ${y})`);
    putText('pixel-channel', channels === 3 ? 'Giá trị R / G / B' : 'Giá trị mức xám');
    putText('pixel-input', `x = ${getPixel(current.analysisFrame)}`);
    putText('pixel-svd', getPixel(estimate));
    putText('pixel-threshold', `s so với τ = ${current.threshold}`);
    putText('pixel-svd-residual', signed(Math.abs(current.residual[idx])));
    putText('pixel-svd-mask', current.mask[idx] ? '1 · Tiền cảnh' : '0 · Nền');
  }

  function zoom() {
    if (!zoomKey) return;
    const source = canvases[zoomKey] ?? rankCanvas.get(zoomKey);
    if (!source) return;
    const canvas = canvases.zoom;
    canvas.width = source.width;
    canvas.height = source.height;
    canvas.getContext('2d').drawImage(source, 0, 0);
  }

  function redraw() {
    if (!model || !current?.analysisFrame) return;
    const view = get('view').value;
    if (get('raw').checked && current.rawImage) {
      const image = bufferFor(canvases.input);
      image.data.set(current.rawImage.data);
      canvases.input.getContext('2d').putImageData(image, 0, 0);
    } else {
      draw(canvases.input, current.analysisFrame);
    }
    const canvas = canvases.svd;
    if (view === 'background') draw(canvas, current.estimate);
    else if (view === 'foreground' || view === 'overlay') drawForeground(canvas, current.mask, view === 'overlay');
    else drawHeat(canvas, view === 'mask' ? current.mask : current.residual, view === 'mask', view === 'residual');
    get('heat').hidden = view !== 'residual';
    renderRanks();
    if (get('advanced="inspector"').open && !get('advanced="inspector"').hidden) inspect();
    zoom();
  }

  function renderTimeline() {
    if (!get('advanced="timeline"').open || get('advanced="timeline"').hidden) return;
    const key = get('metric').value;
    putText('error-legend', key === 'elapsed' ? 'Tím: thời gian xử lý trên worker'
      : key === 'fps' ? 'Tím: số kết quả xử lý mỗi giây'
      : 'Xanh lá: SVD');
    if (key === 'fps') drawError(get('history'), history.map((point) => ({ elapsed: point.fps })), 'elapsed');
    else drawError(get('history'), history, key);
  }

  function applyMetrics(data) {
    const count = model.width * model.height;
    precisionRow.forEach((el) => { el.hidden = !data.truth; });
    const metrics = data.metrics.svd;
    for (const metric of ['mae', 'rmse']) putText(`svd-${metric}`, signed(metrics[metric]));
    putText('svd-foreground', percent(metrics.foregroundPixels / count));
    const result = truthMetrics(data.mask, data.truth);
    if (result) {
      const rate = (value) => value === null ? '—' : percent(value);
      putText('svd-iou', rate(result.iou));
      putText('svd-pr', `${rate(result.precision)} · ${rate(result.recall)}`);
    }
    const now = performance.now();
    if (!data.frozen && data.sample !== false) {
      lastFps = Number.isFinite(data.fps) ? data.fps
        : Number.isFinite(lastFrame) && now > lastFrame ? 1000 / (now - lastFrame) : 0;
      lastFrame = now;
    }
    const fpsLabel = typeof data.fps === 'string' ? data.fps : `${signed(lastFps)} FPS`;
    putText('performance', `${signed(data.elapsed)} ms trên worker · ${data.frozen ? 'Đang đóng băng' : fpsLabel}`);
    if (data.frozen || data.sample === false || now - lastSample < 200) return;
    const summarize = ({ mae, rmse, foregroundPixels }) => ({ mae, rmse, foregroundPixels: 100 * foregroundPixels / count });
    lastSample = now;
    history.push({ svd: summarize(data.metrics.svd), elapsed: data.elapsed, fps: lastFps });
    if (history.length > 90) history.shift();
    renderTimeline();
  }

  function update(data) {
    if (!model || !data.analysisFrame || !data.mask || !data.metrics?.svd) return;
    current = data;
    host.toggleAttribute('data-detect-mirrored', Boolean(data.mirrored));
    get('live').hidden = false;
    get('empty').hidden = true;
    putText('settings', `k = ${data.rank} · τ = ${data.threshold} · ${model.channels === 3 ? 'RGB · RMS' : 'Ảnh xám · |r|'}`);
    const enabled = data.lighting?.confident !== undefined;
    const light = enabled ? `Khung phân tích đã cân sáng: gain ${signed(data.lighting.gain)}, offset ${signed(data.lighting.offset)}.${data.lighting.confident ? '' : ' Đang dùng hệ số từ khung trước.'}`
      : 'Khung phân tích được chiếu lên không gian nền SVD.';
    putText('lighting', light);
    applyMetrics(data);
    redraw();
    requestRanks();
  }

  function clear() {
    model = current = undefined;
    lastSample = -Infinity;
    lastFrame = -Infinity;
    lastFps = 0;
    history.length = 0;
    lastRanks = '';
    rankTiles = '';
    get('live').hidden = true;
    get('empty').hidden = false;
    get('ranks').replaceChildren();
    rankCanvas.clear();
    spare.width = 0;
    for (const key of ['coordinates', 'svd', 'svd-residual', 'svd-mask']) {
      putText(`pixel-${key}`, '—');
    }
    putText('pixel-input', 'Đầu vào');
    putText('pixel-threshold', 'Phần dư và ngưỡng');
    putText('pixel-channel', 'Giá trị');
    putText('rank-help', 'Đóng băng khung để so sánh nhiều hạng trên cùng đầu vào.');
    requestRanks();
    if (get('dialog').open) get('dialog').close();
    renderTimeline();
  }

  function learn(data) {
    clear();
    model = data;
    for (const [name, max] of [['x', data.width - 1], ['y', data.height - 1], ['custom', data.numericalRank]]) get(name).max = max;
    x = Number(get('x').value = Math.max(0, Math.floor(data.width / 2)));
    y = Number(get('y').value = Math.max(0, Math.floor(data.height / 2)));
    get('custom').value = '';
  }

  function inspectAt(px, py) {
    if (!model || !current) return;
    x = Math.min(model.width - 1, Math.max(0, Math.round(px)));
    y = Math.min(model.height - 1, Math.max(0, Math.round(py)));
    get('x').value = x;
    get('y').value = y;
    get('advanced="inspector"').open = true;
    inspect();
    onInspect(x, y);
  }

  function click(event) {
    const step = event.target.closest('[data-det-pipeline]')?.dataset.detPipeline;
    if (step) {
      putText('equation', steps.find(([key]) => key === step)[2]);
      for (const button of host.querySelectorAll('[data-det-pipeline]')) button.setAttribute('aria-pressed', String(button.dataset.detPipeline === step));
      if (step !== 'input') get('view').value = step;
      else if (!get('live').hidden) canvases.input.focus();
      redraw();
      return;
    }
    const zoomButton = event.target.closest('[data-det-zoom]');
    if (zoomButton) {
      zoomKey = zoomButton.dataset.detZoom;
      get('zoom-title').textContent = zoomButton.getAttribute('aria-label').replace(/^Phóng to /, '');
      if (!get('dialog').open) get('dialog').showModal();
      zoom();
    } else if (event.target.closest('[data-det-close]')) {
      get('dialog').close();
    } else if (event.target === canvases.input && model) {
      const rect = canvases.input.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const ratio = (event.clientX - rect.left) / rect.width;
      inspectAt(Math.floor((current?.mirrored ? 1 - ratio : ratio) * model.width),
        Math.floor((event.clientY - rect.top) / rect.height * model.height));
    }
  }

  function change(event) {
    if (event.target === get('x') || event.target === get('y')) inspectAt(Number(get('x').value), Number(get('y').value));
    else if (event.target === get('custom')) requestRanks();
    else if (event.target === get('metric')) renderTimeline();
    else redraw();
  }

  function toggle(event) {
    if (event.target === get('advanced="rank"')) {
      requestRanks();
      renderRanks();
    } else if (event.target === get('advanced="timeline"')) renderTimeline();
    else if (event.target === get('advanced="inspector"') && event.target.open) inspect();
  }

  function showTopic(topic = '') {
    const advanced = Array.from(host.querySelectorAll('[data-det-advanced]'));
    if (topic && !previousLab) {
      previousLab = { view: get('view').value, opening: advanced.map((section) => section.open) };
    }
    get('input').hidden = topic === 'comparison' || topic === 'rank' || topic === 'limits';
    host.classList.toggle('detect-topic-rank', topic === 'rank');
    advanced.forEach((section, i) => {
      section.hidden = Boolean(topic) && section.dataset.detAdvanced !== topic;
      if (topic && !section.hidden) section.open = true;
      else if (!topic && previousLab) section.open = previousLab.opening[i];
    });
    if (!topic && previousLab) {
      get('view').value = previousLab.view;
      previousLab = undefined;
    } else if (topic === 'comparison') {
      get('view').value = 'residual';
    } else if (topic === 'detection' || topic === 'limits') {
      get('view').value = 'mask';
    }
    requestRanks();
    redraw();
  }

  function snapshot() {
    if (!current?.mask) return null;
    drawForeground(spare, current.mask, false);
    return spare;
  }

  const closeZoom = () => { zoomKey = undefined; };
  canvases.input.tabIndex = 0;
  host.addEventListener('click', click);
  host.addEventListener('change', change);
  host.addEventListener('toggle', toggle, true);
  get('dialog').addEventListener('close', closeZoom);

  return {
    learn, update, showTopic, snapshot, clear,
    dispose() {
      clear();
      host.removeEventListener('click', click);
      host.removeEventListener('change', change);
      host.removeEventListener('toggle', toggle, true);
      get('dialog').removeEventListener('close', closeZoom);
    },
  };
}
