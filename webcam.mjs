import { mountCapture } from './webcam-capture.mjs?v=2';
import { mountDetection } from './webcam-detect.mjs?v=2';
import { mountGuide } from './webcam-guide.mjs?v=3';
import { mountModel } from './webcam-model.mjs?v=2';
import { simulationFrame, simulationPresets } from './webcam-simulation.mjs?v=2';

const sampleVideo = new URL('./assets/canh-mau.webm?v=2', import.meta.url).href;
const dimensions = new Intl.NumberFormat('vi-VN');
const stages = ['capture', 'model', 'detect'];
const maxResidualThreshold = 255;
const defaultSampleCount = 24;
const sampleLimits = { min: 2, max: 64 };
const sampleInput = (key) => `<input type="number" data-${key} min="${sampleLimits.min}" max="${sampleLimits.max}" step="1" value="${defaultSampleCount}">`;
const residualBins = 48;
const residualColors = [
  [0, 28, 39, 92], [24, 54, 91, 171], [64, 231, 190, 42],
  [128, 244, 110, 38], [255, 217, 39, 53],
];
const residualPalette = Array.from({ length: maxResidualThreshold + 1 }, (_, value) => {
  const upper = residualColors.findIndex(([limit]) => value <= limit);
  if (upper === 0) return residualColors[0].slice(1);
  const low = residualColors[upper - 1];
  const high = residualColors[upper];
  const fraction = (value - low[0]) / (high[0] - low[0]);
  return low.slice(1).map((channel, i) => Math.round(channel + fraction * (high[i + 1] - channel)));
});
const stageNames = ['Thu dữ liệu nền', 'Mô hình hóa bằng SVD', 'Phát hiện tiền cảnh'];
const presentationSteps = [
  { title: 'Học nền', explanation: 'Thu nhiều khung hình khi cảnh trống. SVD học các hướng dùng để tái tạo nền cho từng khung mới.' },
  { title: 'Thử đổi sáng', explanation: 'SVD chiếu khung mới lên các hướng nền đã học. Đổi độ sáng và quan sát vùng trắng trên mặt nạ khi cảnh vẫn trống.' },
  { title: 'Tách vật thể', explanation: 'Lấy khung hiện tại trừ nền ước lượng. Chỉ giữ màu gốc của những pixel có độ lệch vượt ngưỡng. Phần còn lại được làm trong suốt.' },
];

const field = (label, control) => `<label class="webcam-field"><span>${label}</span>${control}</label>`;
const slider = (key, min, max, value) =>
  `<input data-${key} type="range" min="${min}" max="${max}" value="${value}">`;
const selection = (key, options) => `<select data-${key}>${options.map(
  ([value, label, selected]) => `<option value="${value}" ${selected ? 'selected' : ''}>${label}</option>`,
).join('')}</select>`;

const simulationInputs = [
  ['global', 'Ánh sáng toàn cảnh', -60, 60], ['left', 'Ánh sáng bên trái', -60, 60],
  ['right', 'Ánh sáng bên phải', -60, 60], ['local', 'Ánh sáng cục bộ', -60, 60],
  ['noise', 'Nhiễu', 0, 25], ['x', 'Vị trí ngang', 0, 100], ['y', 'Vị trí dọc', 0, 100],
  ['size', 'Kích thước vật', 5, 45],
];

function toVector(image, channels) {
  const data = image.data;
  const size = data.length / 4;
  const frame = new Float64Array(size * channels);
  for (let i = 0; i < size; i++) {
    const offset = 4 * i;
    if (channels === 3) {
      frame[i] = data[offset];
      frame[size + i] = data[offset + 1];
      frame[2 * size + i] = data[offset + 2];
    } else frame[i] = .2126 * data[offset] + .7152 * data[offset + 1] + .0722 * data[offset + 2];
  }
  return frame;
}

export function mountWebcam(root, { isPresentation = () => false } = {}) {
  root.innerHTML = `
    <div class="lab-grid webcam-lab" data-mirrored>
      <aside class="panel controls webcam-controls">
        <h2>Nguồn hình</h2>
        <div class="actions">
          <button type="button" class="button-primary" data-camera>Bật camera</button>
          <button type="button" data-simulation>Mô phỏng</button>
          <button type="button" data-video>Video mẫu</button>
        </div>
        ${field('Chế độ màu', selection('color-space', [['gray', 'Ảnh xám'], ['rgb', 'RGB']]))}
        <label><input type="checkbox" data-mirror checked> Lật ngang</label>
        <p class="muted" data-guide-explanation>Giữ góc camera cố định. Bước khỏi khung hình trước khi thu nền.</p>
        <div class="actions">
          <button type="button" data-collect disabled>Thu nền</button>
          <button type="button" data-stop disabled>Dừng nguồn</button>
          <button type="button" data-reset disabled>Xóa nền đã học</button>
        </div>
        ${field('Hạng nền <output data-rank-value>1</output>', slider('rank', 0, 1, 1))}
        ${field('Ngưỡng phần dư <output data-threshold-value>24</output>', slider('threshold', 0, maxResidualThreshold, 24))}
        <label title="Hiệu chỉnh độ sáng và thay điểm ngoại lai bằng tham chiếu lúc thu nền trước khi chiếu."><input type="checkbox" data-stabilize> Ổn định sáng sau khi thu nền</label>
        <div class="actions">
          <button type="button" data-freeze disabled>Đóng băng</button>
          <button type="button" data-snapshot disabled>Tải ảnh SVD</button>
        </div>
        <details class="webcam-advanced">
          <summary>Hiển thị và hiệu năng</summary>
          ${field('Độ sáng hiển thị <output data-brightness-value>100%</output>', slider('brightness', 50, 150, 100))}
          ${field('Tương phản hiển thị <output data-contrast-value>100%</output>', slider('contrast', 50, 150, 100))}
          ${field('Nền hiển thị', selection('fill', [['transparent', 'Trong suốt'], ['olive', 'Xanh nhạt'], ['slate', 'Xám đậm']]))}
          ${field('Độ phân giải', selection('size', [[96, '96 × 72'], [160, '160 × 120', true], [240, '240 × 180']]))}
          ${field('Số khung thu nền', sampleInput('samples'))}
          ${field('Tốc độ xử lý', selection('rate', [[8, '8 khung/s'], [15, '15 khung/s', true], [24, '24 khung/s']]))}
        </details>
      </aside>
      <div class="content-stack webcam-workspace">
        <div data-guide-host></div>
        <nav class="webcam-stage-nav" aria-label="Giai đoạn thí nghiệm">
          ${stages.map((stage, i) => `<button type="button" data-go="${stage}">${i + 1}. ${stageNames[i]}</button>`).join('')}
        </nav>
        <div class="webcam-statusbar muted" role="status" data-status></div>
        <section class="panel webcam-quick" data-quick hidden aria-label="Trình chiếu webcam rút gọn">
          <nav class="webcam-quick-steps" aria-label="Các bước trình chiếu">
            ${presentationSteps.map(({ title }, i) => `<button type="button" data-quick-step="${i}">${title}</button>`).join('')}
          </nav>
          <p class="webcam-quick-explanation" data-quick-explanation></p>
          <div class="actions webcam-quick-toolbar">
            <button type="button" data-quick-sim>Chạy mô phỏng</button>
            <button type="button" data-quick-camera>Bật camera</button>
            <button type="button" data-quick-collect hidden>Thu nền trống</button>
            <button type="button" data-quick-recapture hidden>Thu lại nền mô phỏng</button>
            <button type="button" data-quick-freeze disabled>Đóng băng khung</button>
            <label class="webcam-quick-samples">Số khung thu nền ${sampleInput('quick-samples')}</label>
            <label data-quick-light-control hidden>Ánh sáng mô phỏng
              <input type="range" data-quick-light min="-60" max="60" value="35">
            </label>
          </div>
          <div class="webcam-quick-adjustments">
            <div class="webcam-quick-rank">
              <label for="webcam-quick-rank">Hạng nền <i>k</i>
                <small>Số hướng dùng để dựng nền SVD</small>
              </label>
              <output for="webcam-quick-rank" data-quick-rank-value>—</output>
              <input type="range" id="webcam-quick-rank" data-quick-rank min="0" max="0" step="1" value="0" disabled>
              <canvas class="webcam-quick-chart" data-quick-spectrum-chart width="420" height="112" role="img" aria-label="Phổ giá trị kỳ dị"></canvas>
              <small class="webcam-quick-chart-note">Tím là các hướng được giữ. Chiều cao cột theo căn bậc hai của σ.</small>
            </div>
            <div class="webcam-quick-rank">
              <label for="webcam-quick-threshold">Ngưỡng phần dư
                <small>Chỉ giữ pixel có phần dư vượt ngưỡng</small>
              </label>
              <output for="webcam-quick-threshold" data-quick-threshold-value>24</output>
              <input type="range" id="webcam-quick-threshold" data-quick-threshold min="0" max="${maxResidualThreshold}" step="1" value="24" disabled>
              <canvas class="webcam-quick-chart" data-quick-histogram width="420" height="112" role="img" aria-label="Phân bố phần dư theo ngưỡng"></canvas>
              <small class="webcam-quick-chart-note">Vạch đỏ là ngưỡng. Cột tím đếm pixel vượt ngưỡng.</small>
            </div>
            <label class="webcam-quick-stabilize">
              <input type="checkbox" data-quick-stabilize disabled> Ổn định sáng sau khi thu nền
            </label>
            <small class="webcam-quick-stabilize muted" data-quick-stabilize-note hidden>Tắt ổn định sáng để xem riêng tác động của ngưỡng lên mặt nạ.</small>
          </div>
          <div class="webcam-quick-frames">
            <figure class="webcam-figure"><figcaption>Khung hiện tại</figcaption><canvas data-quick-input role="img" aria-label="Khung đầu vào"></canvas></figure>
            <figure class="webcam-figure"><figcaption id="quick-svd-title" data-quick-svd-title>Nền SVD</figcaption><canvas data-quick-svd role="img" aria-labelledby="quick-svd-title"></canvas><span data-quick-svd-count></span></figure>
            <figure class="webcam-figure" data-quick-detection-only hidden>
              <figcaption>Nhiệt đồ phần dư <small class="webcam-heat-key">0 <span></span> ≥255</small></figcaption>
              <canvas data-quick-heat role="img" aria-label="Nhiệt đồ độ lớn phần dư"></canvas>
            </figure>
            <figure class="webcam-figure" data-quick-detection-only hidden>
              <figcaption>Ảnh đã tách · SVD</figcaption>
              <canvas data-quick-foreground data-quick-cutout role="img" aria-label="Vật thể được tách nền"></canvas>
              <span data-quick-foreground-count></span>
            </figure>
          </div>
          <p class="muted webcam-quick-detail" data-quick-detail></p>
        </section>
        <details class="panel webcam-simulation" data-simulation-panel hidden>
          <summary>Thí nghiệm mô phỏng</summary>
          <div class="webcam-simulation-header">
            ${field('Kịch bản', selection('preset', simulationPresets.map((item) => [item.id, item.label, item.id === 'global'])))}
            <div class="actions"><button type="button" data-run-preset>Chạy thí nghiệm</button><button type="button" data-reset-preset>Đặt lại thí nghiệm</button></div>
          </div>
          <p class="muted" data-preset-description data-guide-explanation></p>
          <div class="formula" data-preset-math data-guide-math></div>
          <div class="webcam-simulation-inputs">
            ${simulationInputs.map(([key, label, min, max]) => field(`${label} <output data-sim-value="${key}"></output>`,
              `<input type="range" data-sim-control="${key}" min="${min}" max="${max}">`)).join('')}
            ${field('Màu vật', '<input type="color" data-sim-control="color">')}
            <label><input type="checkbox" data-sim-control="object"> Có đối tượng</label>
          </div>
        </details>
        <section class="panel webcam-stage" data-stage="capture">
          <h2>Thu dữ liệu nền</h2>
          <p data-guide-explanation>Mỗi cột của ma trận D là một khung hình nền. Nhiều khung cho thấy những thay đổi xảy ra khi cảnh trống.</p>
          <div class="webcam-capture-overview">
            <figure class="webcam-figure"><figcaption>Khung nguồn</figcaption><canvas data-input role="img" aria-label="Khung hình nguồn"></canvas></figure>
            <div>
              <label for="webcam-progress">Tiến trình thu nền</label>
              <progress id="webcam-progress" data-progress max="24" value="0"></progress>
              <p data-trained></p><p data-dims></p>
              <p class="muted" data-guide-math>D = [x₁ … xₜ]</p>
            </div>
          </div>
          <div data-capture-host></div>
          <button type="button" data-go="model">Tiếp theo · Mô hình nền</button>
        </section>
        <section class="panel webcam-stage" data-stage="model" hidden>
          <h2>Mô hình hóa bằng SVD</h2>
          <p data-guide-explanation>Chọn k hướng của nền. Cơ sở giữ nguyên sau khi thu nền, còn hệ số chiếu thay đổi theo từng khung.</p>
          <div class="formula" data-guide-math>D = UΣVᵀ · c = Uₖᵀz · b = Uₖc</div>
          <p class="muted" data-projection-input data-guide-explanation>z là khung phân tích x.</p>
          <div class="actions webcam-rank-actions">
            <button type="button" data-rank-preset="small">k nhỏ</button>
            <button type="button" data-rank-preset="medium">k vừa</button>
            <button type="button" data-rank-preset="large">k lớn</button>
            ${[90, 95, 99].map((n) => `<button type="button" data-rank-preset="${n}">${n}% năng lượng</button>`).join('')}
          </div>
          <div data-spectrum-section>
            <canvas data-spectrum class="webcam-spectrum" width="640" height="135" role="img" aria-label="Phổ giá trị kỳ dị và số thành phần giữ lại"></canvas>
            <p data-energy class="muted"></p>
          </div>
          <div data-model-host></div>
          <button type="button" data-go="detect">Tiếp theo · Phát hiện tiền cảnh</button>
        </section>
        <section class="panel webcam-stage" data-stage="detect" hidden>
          <h2>Phát hiện tiền cảnh</h2>
          <details class="webcam-analysis-note" data-guide-explanation>
            <summary>Đọc kết quả và giới hạn</summary>
            <p>Ảnh xám dùng |xᵢ − bᵢ|. RGB dùng RMS của sai khác R, G, B tại từng pixel.</p>
            <p>Ổn định sáng là bước tùy chọn, mặc định tắt. Khi bật, khung được hiệu chỉnh sáng và các pixel ngoại lai được thay bằng mẫu tham chiếu trước phép chiếu. Các điều khiển hiển thị chỉ áp dụng lên ảnh xuất ra.</p>
            <p>Bóng đổ, camera dịch chuyển và vật có màu gần nền đều có thể gây lỗi. Hạng lớn hơn có thể hấp thụ một phần đối tượng vào nền.</p>
          </details>
          <div data-detect-host></div>
          <button type="button" data-go="capture">Về phần thu nền</button>
        </section>
      </div>
    </div>`;

  const get = (name) => root.querySelector(`[data-${name}]`);
  const lab = root.querySelector('.webcam-lab');
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.className = 'webcam-video-source';
  video.setAttribute('aria-hidden', 'true');
  lab.append(video);
  const sourceCanvas = document.createElement('canvas');
  const sourceContext = sourceCanvas.getContext('2d', { willReadFrequently: true });
  const input = get('input');
  const inputContext = input.getContext('2d');
  const spectrumCanvas = get('spectrum');
  const quickInput = get('quick-input');
  const quickSvd = get('quick-svd');
  const quickHeat = get('quick-heat');
  const quickForeground = get('quick-foreground');
  const quickSpectrumChart = get('quick-spectrum-chart');
  const quickHistogram = get('quick-histogram');
  const quickInputContext = quickInput.getContext('2d');
  const quickSvdContext = quickSvd.getContext('2d');
  const quickHeatContext = quickHeat.getContext('2d');
  const quickForegroundContext = quickForeground.getContext('2d');
  let quickPixels;
  let quickStep = 0;
  let presenting = false;

  let width = 160;
  let height = 120;
  let source;
  let stream;
  let generation = 0;
  let raf;
  let worker;
  let serial = 0;
  let pending;
  let captureFrames;
  let frames;
  let trained;
  let lastInput;
  let frozen;
  let lastResult;
  let dirty = false;
  let disposed = false;
  let stage = 'capture';
  let topic = '';
  let previewRank;
  let ranks = [];
  let lastTick = -Infinity;
  let lastMediaTime;
  let tick = 0;
  let processedAt = 0;
  let fps;
  let freezeNext = false;
  let guideProjectionPending = false;
  let preset = simulationPresets.find(({ id }) => id === 'global');
  const stabilization = { gray: false, rgb: false };
  const rankButtons = [...root.querySelectorAll('[data-rank-preset]')];

  const numeric = (name) => Number(get(name).value);
  const isRgb = () => get('color-space').value === 'rgb';
  const channels = () => isRgb() ? 3 : 1;
  let requestedSamples = defaultSampleCount;
  const sampleCount = () => requestedSamples;
  const mirrored = () => get('mirror').checked && source !== 'simulation';
  const currentRank = () => numeric('rank');
  const display = () => ({ brightness: numeric('brightness') / 100, contrast: numeric('contrast') / 100, fill: get('fill').value });
  const status = (message, state = '') => {
    get('status').textContent = message;
    get('status').dataset.state = state;
  };

  const captureView = mountCapture(get('capture-host'));
  const detection = mountDetection(get('detect-host'), {
    onRanks(next) {
      ranks = next;
      if (frozen) reprocess();
    },
  });
  const model = mountModel(get('model-host'), {
    requestMode(index) {
      if (trained && worker) worker.postMessage({ id: ++serial, kind: 'mode', index });
    },
    requestPreview(rank) {
      previewRank = rank ?? undefined;
      if (frozen) reprocess();
    },
  });
  const guide = mountGuide(get('guide-host'), {
    onStart: startGuided,
    onReset: startGuided,
    onExit() { showStage(stage); },
    onStep: guidedStep,
    onFreeze() { if (!frozen) freezeFrame(); },
    onResume: resumeLive,
    onPlayState(playing, step) {
      captureView.setMatrixPlaying(playing && step?.id === 'matrix');
      guideProjectionPending = playing && step?.id === 'projection';
      if (!guideProjectionPending) model.setPlaying(false);
      else if (lastResult) renderResult(lastResult, false);
    },
  });

  function refreshQuickControls() {
    const waiting = Boolean(captureFrames || (frames && !trained));
    get('quick-camera').textContent = source === 'camera' ? 'Dừng camera' : 'Bật camera';
    get('quick-collect').hidden = source !== 'camera';
    get('quick-recapture').hidden = source !== 'simulation';
    get('quick-recapture').disabled = waiting;
    get('quick-freeze').disabled = !lastResult;
    get('quick-freeze').textContent = frozen ? 'Tiếp tục trực tiếp' : 'Đóng băng khung';
    get('quick-freeze').setAttribute('aria-pressed', String(Boolean(frozen)));
    get('quick-collect').disabled = video.readyState < 2 || waiting;
    get('quick-collect').textContent = trained ? 'Thu lại nền trống' : 'Thu nền trống';
    let visibleStep = 0;
    for (const button of root.querySelectorAll('[data-quick-step]')) {
      const index = Number(button.dataset.quickStep);
      button.hidden = index === 1 && source !== 'simulation';
      if (!button.hidden) {
        const title = `${++visibleStep}. ${presentationSteps[index].title}`;
        if (button.textContent !== title) button.textContent = title;
      }
    }
    get('quick-light-control').hidden = source !== 'simulation' || quickStep === 0;
    if (source === 'simulation') get('quick-light').value = readSimulation().global;
    updateQuickRank();
    updateQuickThreshold();
    get('quick-stabilize').checked = get('stabilize').checked;
    get('quick-stabilize').disabled = !trained;
    get('quick-stabilize-note').hidden = !trained || !get('stabilize').checked;
    const learned = captureFrames?.length ?? frames?.length ?? 0;
    get('quick-detail').textContent = trained
      ? `Đã thu ${learned} khung nền${learned === sampleCount() ? '' : ` · Lần thu tiếp theo dùng ${sampleCount()} khung`}`
      : waiting ? `Đang học nền · ${learned} / ${sampleCount()} khung`
        : 'Với camera, hãy bước ra khỏi khung hình trước khi bấm Thu nền trống.';
  }

  function updateQuickRank() {
    const slider = get('quick-rank');
    const max = trained?.numericalRank ?? 0;
    const k = trained ? currentRank() : 0;
    slider.max = max;
    slider.value = k;
    slider.disabled = max === 0;
    slider.style.setProperty('--rank-progress', `${max ? 100 * k / max : 0}%`);
    get('quick-rank-value').value = trained ? `${k} / ${max}` : '—';
  }

  function updateQuickThreshold() {
    const threshold = numeric('threshold');
    const slider = get('quick-threshold');
    slider.value = threshold;
    slider.disabled = !trained;
    slider.style.setProperty('--rank-progress', `${100 * threshold / maxResidualThreshold}%`);
    get('quick-threshold-value').value = threshold;
  }

  function setThreshold(value) {
    const threshold = Math.min(maxResidualThreshold, Math.max(0, value));
    get('threshold').value = threshold;
    get('threshold-value').textContent = threshold;
    if (presenting) updateQuickThreshold();
  }

  function changeThreshold(event) {
    setThreshold(Number(event.currentTarget.value));
    reprocess();
  }

  function changeStabilization(event) {
    const enabled = event.currentTarget.checked;
    get('stabilize').checked = enabled;
    if (source !== 'simulation') stabilization[get('color-space').value] = enabled;
    updateControls();
    reprocess();
  }

  function paintQuick(context, values, color = false) {
    const data = quickPixels.data;
    const count = width * height;
    for (let i = 0; i < count; i++) {
      const offset = 4 * i;
      data[offset] = values[i];
      data[offset + 1] = values[color ? i + count : i];
      data[offset + 2] = values[color ? i + 2 * count : i];
      data[offset + 3] = 255;
    }
    context.putImageData(quickPixels, 0, 0);
  }

  function paintQuickForeground(context, image, mask) {
    const pixels = quickPixels.data;
    pixels.set(image.data);
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) pixels[4 * i + 3] = 0;
    }
    context.putImageData(quickPixels, 0, 0);
  }

  function paintResidual(values) {
    const pixels = quickPixels.data;
    for (let i = 0; i < values.length; i++) {
      const color = residualPalette[Math.min(maxResidualThreshold, Math.round(Math.abs(values[i])))];
      pixels.set(color, 4 * i);
      pixels[4 * i + 3] = 255;
    }
    quickHeatContext.putImageData(quickPixels, 0, 0);
  }

  function drawQuickSpectrum() {
    const canvas = quickSpectrumChart;
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);
    const sigma = trained?.spectrum;
    if (!sigma?.length || !sigma[0]) return;
    const bar = canvas.width / sigma.length;
    const k = currentRank();
    for (let i = 0; i < sigma.length; i++) {
      const h = Math.sqrt(sigma[i] / sigma[0]) * (canvas.height - 5);
      context.fillStyle = i < k ? '#5b3c9b' : '#a39bb4';
      context.fillRect(i * bar, canvas.height - h, Math.max(1, bar - 2), h);
    }
    canvas.setAttribute('aria-label', `Phổ giá trị kỳ dị. Giữ ${k} hướng nền`);
  }

  function drawQuickHistogram(result) {
    const canvas = quickHistogram;
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);
    const bins = new Uint32Array(residualBins);
    const above = new Uint32Array(residualBins);
    for (let i = 0; i < result.residual.length; i++) {
      const bin = Math.min(residualBins - 1, Math.floor(Math.abs(result.residual[i]) * residualBins / maxResidualThreshold));
      bins[bin]++;
      if (result.mask[i]) above[bin]++;
    }
    const peak = Math.max(1, ...bins);
    const bottom = canvas.height - 19;
    const bar = canvas.width / residualBins;
    for (let i = 0; i < bins.length; i++) {
      const h = bins[i] / peak * (bottom - 5);
      const hot = above[i] / peak * (bottom - 5);
      context.fillStyle = '#a39bb4';
      context.fillRect(i * bar, bottom - h + hot, Math.max(1, bar - 2), h - hot);
      context.fillStyle = '#5b3c9b';
      context.fillRect(i * bar, bottom - h, Math.max(1, bar - 2), hot);
    }
    const cutoffX = Math.min(canvas.width - 1, Math.max(1, result.threshold / maxResidualThreshold * canvas.width));
    context.strokeStyle = '#ba2835';
    context.lineWidth = 2;
    context.setLineDash([5, 3]);
    context.beginPath();
    context.moveTo(cutoffX, 0);
    context.lineTo(cutoffX, bottom);
    context.stroke();
    context.setLineDash([]);
    context.fillStyle = '#655b73';
    context.font = '12px system-ui';
    context.fillText('0', 0, canvas.height - 3);
    context.fillText('≥255', canvas.width - 34, canvas.height - 3);
    canvas.setAttribute('aria-label', `Phân bố phần dư. Ngưỡng ${result.threshold}; ${result.metrics.svd.foregroundPixels} pixel vượt ngưỡng`);
  }

  function drawQuick(result) {
    quickInputContext.putImageData(result.rawImage, 0, 0);
    const showMask = quickStep === 1;
    paintQuick(quickSvdContext, showMask ? result.mask : result.estimate, !showMask && isRgb());
    const count = result.metrics.svd.foregroundPixels;
    const marked = `${dimensions.format(count)} pixel được đánh dấu`;
    get('quick-svd-count').textContent = showMask ? marked : '';
    if (quickStep === 2) {
      paintResidual(result.residual);
      paintQuickForeground(quickForegroundContext, result.rawImage, result.mask);
      get('quick-foreground-count').textContent = marked;
    }
    drawQuickHistogram(result);
  }

  function setQuickStep(index, { changeScene = false } = {}) {
    if (index === 1 && source !== 'simulation') return;
    quickStep = index;
    get('quick-explanation').textContent = presentationSteps[index].explanation;
    get('quick-svd-title').textContent = index === 1 ? 'Mặt nạ · SVD' : 'Nền SVD ước lượng';
    for (const panel of root.querySelectorAll('[data-quick-detection-only]')) panel.hidden = index !== 2;
    for (const button of root.querySelectorAll('[data-quick-step]')) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.quickStep) === index));
    }
    if (changeScene && source === 'simulation') {
      resumeLive();
      const controls = readSimulation();
      renderSimulationControls({
        ...controls, global: index === 0 ? 0 : index === 1 ? 35 : controls.global,
        object: index === 2,
      });
    }
    refreshQuickControls();
    drawQuickSpectrum();
    if (presenting && lastResult) drawQuick(lastResult);
  }

  function startQuickSimulation() {
    setQuickStep(0);
    usePreset('global', { guided: true });
  }

  function syncPresentation() {
    const next = isPresentation();
    if (next === presenting) return;
    presenting = next;
    lab.toggleAttribute('data-quick-mode', presenting);
    get('quick').hidden = !presenting;
    if (presenting) {
      guide.exit();
      captureView.setMatrixPlaying(false);
      model.setPlaying(false);
      resumeLive();
      setQuickStep(0);
      if (!source) startQuickSimulation();
    } else showStage(stage);
  }

  function showStage(next, focusTopic = '') {
    stage = next;
    topic = focusTopic;
    for (const panel of root.querySelectorAll('[data-stage]')) panel.hidden = panel.dataset.stage !== stage;
    for (const button of root.querySelectorAll('.webcam-stage-nav [data-go]')) {
      if (button.dataset.go === stage) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    }
    for (const panel of root.querySelectorAll('[data-capture-topic]')) {
      panel.hidden = stage === 'capture' && Boolean(topic) && panel.dataset.captureTopic !== topic;
    }
    for (const panel of root.querySelectorAll('[data-model-topic]')) {
      panel.hidden = stage === 'model' && Boolean(topic) && panel.dataset.modelTopic !== topic;
    }
    get('spectrum-section').hidden = topic === 'projection';
    if (topic !== 'matrix') captureView.setMatrixPlaying(false);
    if (stage === 'model' && topic) model.showTopic?.(topic);
    if (stage !== 'model' || topic === 'basis') model.setPlaying?.(false);
    detection.showTopic(stage === 'detect' ? topic : '');
    get('simulation-panel').hidden = source !== 'simulation' || Boolean(topic && !['comparison', 'limits'].includes(topic));
    if (!get('simulation-panel').hidden && topic) get('simulation-panel').open = topic === 'limits';
    if (lastResult) renderResult(lastResult, false);
  }

  function updateControls() {
    get('projection-input').textContent = get('stabilize').checked
      ? 'z là khung phân tích sau khi thay các pixel ngoại lai bằng giá trị nền tham chiếu. Phần dư vẫn so với khung phân tích thực.'
      : 'z là khung phân tích x. Mô hình dùng phép chiếu trực giao trực tiếp.';
    const ready = source === 'simulation' || Boolean(source && video.readyState >= 2);
    get('camera').textContent = source === 'camera' ? 'Khởi động lại camera' : 'Bật camera';
    get('collect').disabled = !ready || Boolean(captureFrames || (frames && !trained));
    get('collect').textContent = trained ? 'Thu lại nền' : 'Thu nền';
    get('stop').disabled = !source;
    get('reset').disabled = !captureFrames && !frames;
    get('rank').disabled = !trained;
    for (const button of rankButtons) button.disabled = !trained;
    get('freeze').disabled = !lastResult;
    get('freeze').textContent = frozen ? 'Trở về trực tiếp' : 'Đóng băng';
    get('snapshot').disabled = !lastResult;
    const count = captureFrames?.length ?? frames?.length ?? 0;
    const progress = get('progress');
    const frameTarget = frames?.length ?? sampleCount();
    progress.max = frameTarget;
    progress.value = count;
    get('trained').textContent = `${count} / ${frameTarget} khung nền`;
    if (presenting) refreshQuickControls();
    get('dims').textContent = `${width} × ${height} · ${dimensions.format(width * height)} pixel. Ma trận D có ${dimensions.format(width * height * channels())} hàng × ${frameTarget} cột.`;
  }

  function resizeInput() {
    width = numeric('size');
    height = width * 3 / 4;
    for (const canvas of [sourceCanvas, input, quickInput, quickSvd, quickHeat, quickForeground]) {
      canvas.width = width;
      canvas.height = height;
    }
    quickPixels = quickSvdContext.createImageData(width, height);
  }

  function clearLearning() {
    worker?.terminate();
    worker = pending = captureFrames = frames = trained = lastInput = frozen = lastResult = undefined;
    dirty = false;
    fps = undefined;
    processedAt = 0;
    ranks = [];
    previewRank = undefined;
    freezeNext = false;
    captureView.clear();
    model.clear();
    detection.clear();
    for (const context of [quickSvdContext, quickHeatContext, quickForegroundContext]) context.clearRect(0, 0, width, height);
    quickHistogram.getContext('2d').clearRect(0, 0, quickHistogram.width, quickHistogram.height);
    get('quick-svd-count').textContent = '';
    get('quick-foreground-count').textContent = '';
    get('rank').max = 1;
    get('rank').value = 1;
    get('rank-value').textContent = '1';
    drawSpectrum();
    updateControls();
  }

  function releaseSource() {
    generation++;
    cancelAnimationFrame(raf);
    source = undefined;
    video.pause();
    stream?.getTracks().forEach((track) => track.stop());
    stream = undefined;
    video.srcObject = null;
    video.removeAttribute('src');
    video.load();
    clearLearning();
    inputContext.clearRect(0, 0, width, height);
    quickInputContext.clearRect(0, 0, width, height);
    get('simulation-panel').hidden = true;
  }

  function drawSpectrum() {
    if (presenting) drawQuickSpectrum();
    const canvas = spectrumCanvas;
    const chart = canvas.getContext('2d');
    chart.clearRect(0, 0, canvas.width, canvas.height);
    const sigma = trained?.spectrum;
    const k = currentRank();
    if (!sigma?.length) {
      get('energy').textContent = 'Thu nền để xem phổ kỳ dị.';
      return;
    }
    const peak = sigma[0] || 1;
    const step = (canvas.width - 24) / sigma.length;
    let total = 0;
    let kept = 0;
    for (let i = 0; i < sigma.length; i++) {
      const h = sigma[i] / peak * (canvas.height - 25);
      chart.fillStyle = i < k ? '#278460' : '#aab2bd';
      chart.fillRect(12 + i * step, canvas.height - 19 - h, Math.max(1, step - 4), h);
      total += sigma[i] ** 2;
      if (i < k) kept += sigma[i] ** 2;
    }
    chart.strokeStyle = '#6d7887';
    chart.beginPath();
    chart.moveTo(12, canvas.height - 18);
    chart.lineTo(canvas.width - 12, canvas.height - 18);
    chart.stroke();
    get('energy').textContent = `Hạng hữu hiệu ${trained.numericalRank} · Không gian nền ${k} chiều · ${total ? `${(100 * kept / total).toFixed(2)}% năng lượng giữ lại` : 'Năng lượng bằng 0'} · SVD ${Math.round(trained.elapsed)} ms`;
  }

  function setRank(requested) {
    get('rank').value = Math.min(trained?.numericalRank ?? 1, Math.max(0, requested));
    get('rank-value').textContent = get('rank').value;
    if (presenting) updateQuickRank();
    drawSpectrum();
    reprocess();
  }

  function applyRankPreset(choice) {
    if (!trained) return;
    const max = trained.numericalRank;
    if (choice === 'small') return setRank(Math.min(1, max));
    if (choice === 'medium') return setRank(Math.ceil(max / 2));
    if (choice === 'large') return setRank(max);
    const squares = trained.spectrum.slice(0, max).map((value) => value ** 2);
    const target = squares.reduce((sum, n) => sum + n, 0) * Number(choice) / 100;
    let k = 0;
    let energy = 0;
    while (k < max && energy < target) energy += squares[k++];
    setRank(k);
  }

  function renderResult(result, sample = true) {
    if (presenting) {
      drawQuick(result);
      return;
    }
    const data = { ...result, width, height, channels: channels(), mirrored: mirrored(), frozen: Boolean(frozen), display: display(), fps };
    if (stage === 'detect') detection.update({ ...data, sample });
    if (stage === 'model') {
      model.update(data);
      if (guideProjectionPending && result.coefficients?.length) {
        guideProjectionPending = false;
        model.setPlaying(true);
      }
    }
  }

  function initializeWorker() {
    const current = new Worker(new URL('./webcam-worker.mjs?v=14', import.meta.url), { type: 'module' });
    worker = current;
    const fail = (message) => {
      clearLearning();
      if (source === 'video') void video.play().catch(() => {});
      status(message, 'error');
    };
    current.onerror = () => {
      if (worker === current) fail('Không khởi chạy được Worker SVD.');
    };
    current.onmessage = ({ data }) => {
      if (worker !== current || disposed) return;
      if (data.kind === 'mode') {
        model.mode(data.index, data.mode);
        return;
      }
      if (data.id !== pending?.id) return;
      const request = pending;
      pending = undefined;
      if (data.kind === 'error') {
        fail(data.message);
        return;
      }
      if (data.kind === 'learn') {
        trained = data;
        get('rank').max = data.numericalRank;
        const initialRank = source === 'simulation' ? preset.rank : 1;
        get('rank').value = Math.min(data.numericalRank, initialRank);
        get('rank-value').textContent = get('rank').value;
        captureView.update({ frames, width, height, channels: channels(), mirrored: mirrored() });
        detection.learn({ width, height, channels: channels(), numericalRank: data.numericalRank });
        model.learn({ ...data, frames, width, height, channels: channels(), mirrored: mirrored() });
        data.modes?.forEach((mode, index) => model.mode(index, mode));
        freezeNext = source === 'simulation' && (preset.freeze || topic === 'rank');
        if (guide.playing && topic === 'matrix') captureView.setMatrixPlaying(true);
        if (source === 'video') void video.play().catch(() => {});
        drawSpectrum();
        status('Đã học nền. Đang chiếu khung hình lên không gian nền SVD.', 'active');
        updateControls();
        return;
      }
      const now = performance.now();
      if (!frozen && processedAt) {
        const intervalFps = 1000 / Math.max(1, now - processedAt);
        fps = fps ? .82 * fps + .18 * intervalFps : intervalFps;
      }
      processedAt = now;
      if (freezeNext) {
        frozen = request.sample;
        freezeNext = false;
      }
      lastResult = {
        ...data, rawImage: request.sample.image, truth: request.sample.truth,
        threshold: request.threshold, rank: request.rank, previewRank: request.previewRank,
      };
      if (!dirty || !frozen) renderResult(lastResult);
      updateControls();
      if (dirty && (frozen || lastInput)) sendFrame(frozen ?? lastInput);
    };
    return current;
  }

  function learn() {
    frames = captureFrames;
    captureFrames = undefined;
    const id = ++serial;
    pending = { id };
    if (source === 'video') video.pause();
    status('Đang phân rã SVD các khung nền…', 'working');
    updateControls();
    (worker ?? initializeWorker()).postMessage({ id, kind: 'learn', frames, pixelCount: width * height, channels: channels() });
  }

  function sendFrame(sample) {
    if (!trained || pending || !sample || !worker) return;
    dirty = false;
    const id = ++serial;
    const rank = currentRank();
    const threshold = numeric('threshold');
    const frame = toVector(sample.image, channels());
    pending = { id, sample, rank, threshold, previewRank };
    worker.postMessage({
      id, kind: 'separate', frame, rank, threshold, compareMean: false, stabilize: get('stabilize').checked,
      ranks: !presenting && frozen && stage === 'detect' ? ranks : undefined,
      previewRank: !presenting && stage === 'model' ? previewRank : undefined,
    }, [frame.buffer]);
  }

  function reprocess() {
    if (!trained) return;
    dirty = true;
    sendFrame(frozen ?? lastInput);
  }

  function freezeFrame() {
    if (!lastResult || frozen) return;
    frozen = { image: lastResult.rawImage, truth: lastResult.truth };
    inputContext.putImageData(frozen.image, 0, 0);
    reprocess();
    updateControls();
    status('Đã đóng băng khung hiện tại. Bạn có thể đổi k và ngưỡng.', 'active');
  }

  function resumeLive() {
    if (!frozen) return;
    frozen = undefined;
    processedAt = 0;
    freezeNext = false;
    ranks = [];
    updateControls();
    status('Đang phân tích trực tiếp.', 'active');
  }

  function readSimulation() {
    return Object.fromEntries([...root.querySelectorAll('[data-sim-control]')].map((element) => [
      element.dataset.simControl,
      element.type === 'checkbox' ? element.checked : element.type === 'range' ? Number(element.value) : element.value,
    ]));
  }

  function renderSimulationControls(controls) {
    for (const element of root.querySelectorAll('[data-sim-control]')) {
      const value = controls[element.dataset.simControl];
      if (element.type === 'checkbox') element.checked = Boolean(value);
      else element.value = value;
      const output = root.querySelector(`[data-sim-value="${element.dataset.simControl}"]`);
      if (output) output.value = element.value;
    }
  }

  function emitFrame() {
    let image;
    let truth;
    if (source === 'simulation') {
      const result = simulationFrame(width, height, {
        ...readSimulation(), preset: preset.id, sample: captureFrames?.length, samples: sampleCount(), tick: tick++,
      });
      image = new ImageData(result.data, width, height);
      truth = result.truth;
    } else {
      const w = video.videoWidth;
      const h = video.videoHeight;
      const cropW = Math.min(w, h * 4 / 3);
      const cropH = Math.min(h, w * 3 / 4);
      sourceContext.drawImage(video, (w - cropW) / 2, (h - cropH) / 2, cropW, cropH, 0, 0, width, height);
      image = sourceContext.getImageData(0, 0, width, height);
    }
    inputContext.putImageData(image, 0, 0);
    if (presenting) quickInputContext.putImageData(image, 0, 0);
    if (captureFrames) {
      captureFrames.push(toVector(image, channels()));
      if (captureFrames.length === sampleCount()) learn();
      else updateControls();
    } else {
      lastInput = { image, truth };
      sendFrame(lastInput);
    }
  }

  function schedule(token) {
    raf = requestAnimationFrame((now) => {
      if (disposed || generation !== token || !source) return;
      schedule(token);
      if (frozen || now - lastTick < 1000 / numeric('rate') - 4) return;
      if (source !== 'simulation') {
        if (video.paused || video.readyState < 2 || video.currentTime === lastMediaTime) return;
        lastMediaTime = video.currentTime;
      }
      if (!captureFrames && pending) return;
      lastTick = now;
      emitFrame();
    });
  }

  function startCapture() {
    if (!source || (source !== 'simulation' && video.readyState < 2)) return;
    clearLearning();
    captureFrames = [];
    lastTick = -Infinity;
    status('Đang thu các khung hình nền…', 'working');
    updateControls();
  }

  function usePreset(id, { guided = false } = {}) {
    releaseSource();
    preset = simulationPresets.find((entry) => entry.id === id) ?? simulationPresets[0];
    get('preset').value = preset.id;
    setThreshold(preset.threshold);
    renderSimulationControls(guided && preset.id === 'global'
      ? { ...preset.controls, global: 0, object: false } : preset.controls);
    get('preset-description').textContent = `${preset.goal} ${preset.description}`;
    get('preset-math').textContent = preset.formula;
    lab.toggleAttribute('data-mirrored', false);
    get('stabilize').checked = false;
    source = 'simulation';
    tick = 0;
    get('simulation-panel').hidden = Boolean(topic && !['comparison', 'limits'].includes(topic));
    get('simulation-panel').open = !guided;
    startCapture();
    schedule(generation);
  }

  async function startVideo(next) {
    releaseSource();
    source = next;
    if (presenting && quickStep === 1) setQuickStep(0);
    lab.toggleAttribute('data-mirrored', mirrored());
    get('stabilize').checked = stabilization[get('color-space').value];
    const token = generation;
    status(next === 'camera' ? 'Đang chờ quyền camera…' : 'Đang mở video mẫu…', 'working');
    try {
      if (next === 'camera') {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera cần localhost hoặc HTTPS.');
        const active = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
        if (token !== generation || disposed) {
          active.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = active;
        video.srcObject = stream;
        for (const track of stream.getVideoTracks()) track.addEventListener('ended', () => {
          if (generation !== token || disposed) return;
          releaseSource();
          status('Camera đã ngắt. Hãy mở lại hoặc dùng mô phỏng.', 'error');
        }, { once: true });
      } else video.src = sampleVideo;
      video.loop = next === 'video';
      await video.play();
      if (token !== generation || disposed) return;
      lastMediaTime = undefined;
      lastTick = -Infinity;
      if (next === 'video') startCapture();
      else status('Camera đã mở. Hãy bước ra khỏi khung hình rồi thu nền.', 'active');
      updateControls();
      schedule(token);
    } catch (error) {
      if (token !== generation || disposed) return;
      const reason = ({
        NotAllowedError: 'Quyền camera bị từ chối.', NotFoundError: 'Không tìm thấy camera.',
        NotReadableError: 'Không đọc được camera.',
      })[error.name] ?? error.message;
      releaseSource();
      status(`${reason} Bạn có thể dùng mô phỏng.`, 'error');
    }
  }

  function startGuided() {
    get('color-space').value = 'gray';
    usePreset('global', { guided: true });
  }

  function guidedStep(step) {
    showStage(step.stage, step.id);
    if (step.id === 'matrix') captureView.showMatrix(0);
    if (source !== 'simulation') return;
    if (step.id === 'projection' && preset.id !== 'local') usePreset('local', { guided: true });
    if (step.id === 'comparison') {
      if (preset.id !== 'global') usePreset('global', { guided: true });
      resumeLive();
      renderSimulationControls({ ...preset.controls, global: 45, object: false });
    }
    if (step.id === 'detection') {
      if (preset.id !== 'global') usePreset('global', { guided: true });
      resumeLive();
      renderSimulationControls({ ...preset.controls, object: true });
    }
    if (step.id === 'rank') {
      if (preset.id !== 'rank') usePreset('rank');
      else if (lastResult) freezeFrame();
      else freezeNext = true;
    }
    if (step.id === 'limits') {
      usePreset('movement', { guided: true });
      get('simulation-panel').open = true;
    }
  }

  function rebuild() {
    const old = source;
    if (old === 'simulation') usePreset(preset.id);
    else if (old === 'video') void startVideo(old);
    else {
      clearLearning();
      if (old) status('Đã đổi cấu hình. Hãy thu lại nền.', 'active');
    }
  }

  function changeSampleCount(event) {
    const value = event.currentTarget.valueAsNumber;
    const next = Number.isFinite(value)
      ? Math.min(sampleLimits.max, Math.max(sampleLimits.min, Math.round(value)))
      : requestedSamples;
    get('samples').value = get('quick-samples').value = next;
    if (next === requestedSamples) return;
    requestedSamples = next;
    if (source === 'simulation' || (source === 'camera' && (captureFrames || (frames && !trained)))) startCapture();
    else if (source === 'video') void startVideo('video');
    else updateControls();
  }

  for (const button of root.querySelectorAll('[data-go]')) button.addEventListener('click', () => showStage(button.dataset.go));
  for (const button of rankButtons) button.addEventListener('click', () => applyRankPreset(button.dataset.rankPreset));
  for (const button of root.querySelectorAll('[data-quick-step]')) {
    button.addEventListener('click', () => setQuickStep(Number(button.dataset.quickStep), { changeScene: true }));
  }
  get('quick-sim').addEventListener('click', startQuickSimulation);
  get('quick-camera').addEventListener('click', () => {
    if (source !== 'camera') void startVideo('camera');
    else {
      releaseSource();
      status('Camera đã dừng. Bạn có thể chạy mô phỏng.');
    }
  });
  get('quick-collect').addEventListener('click', startCapture);
  get('quick-recapture').addEventListener('click', startCapture);
  get('quick-freeze').addEventListener('click', () => frozen ? resumeLive() : freezeFrame());
  get('quick-light').addEventListener('input', () => renderSimulationControls({ ...readSimulation(), global: numeric('quick-light') }));
  get('quick-rank').addEventListener('input', () => setRank(numeric('quick-rank')));
  get('quick-threshold').addEventListener('input', changeThreshold);
  get('quick-stabilize').addEventListener('change', changeStabilization);
  window.addEventListener('svd:presentationchange', syncPresentation);
  get('camera').addEventListener('click', () => void startVideo('camera'));
  get('video').addEventListener('click', () => void startVideo('video'));
  get('simulation').addEventListener('click', () => usePreset(get('preset').value));
  get('run-preset').addEventListener('click', () => {
    usePreset(get('preset').value);
    if (!guide.active) showStage('detect');
  });
  get('reset-preset').addEventListener('click', () => usePreset(preset.id));
  get('preset').addEventListener('change', () => {
    const selected = simulationPresets.find(({ id }) => id === get('preset').value);
    get('preset-description').textContent = `${selected.goal} ${selected.description}`;
    get('preset-math').textContent = selected.formula;
  });
  get('simulation-panel').addEventListener('input', (event) => {
    const key = event.target.dataset.simControl;
    if (!key) return;
    const output = root.querySelector(`[data-sim-value="${key}"]`);
    if (output) output.value = event.target.value;
    if (frozen) status('Thay đổi mô phỏng sẽ áp dụng khi trở về trực tiếp. Khung đã đóng băng được giữ nguyên.', 'active');
  });
  get('stop').addEventListener('click', () => {
    releaseSource();
    status('Chọn camera, mô phỏng hoặc video mẫu.');
  });
  get('reset').addEventListener('click', () => {
    clearLearning();
    if (source === 'video') void video.play().catch(() => {});
    status('Đã xóa nền đã học.');
  });
  get('collect').addEventListener('click', () => {
    if (source === 'video') void startVideo('video');
    else startCapture();
  });
  get('freeze').addEventListener('click', () => frozen ? resumeLive() : freezeFrame());
  get('rank').addEventListener('input', () => setRank(currentRank()));
  get('threshold').addEventListener('input', changeThreshold);
  get('stabilize').addEventListener('change', changeStabilization);
  get('color-space').addEventListener('change', () => {
    get('stabilize').checked = source !== 'simulation' && stabilization[get('color-space').value];
    rebuild();
  });
  get('size').addEventListener('change', () => { resizeInput(); rebuild(); });
  get('samples').addEventListener('change', changeSampleCount);
  get('quick-samples').addEventListener('change', changeSampleCount);
  get('mirror').addEventListener('change', () => {
    lab.toggleAttribute('data-mirrored', mirrored());
    captureView.setMirrored(mirrored());
    if (lastResult) renderResult(lastResult, false);
  });
  for (const name of ['brightness', 'contrast', 'fill']) {
    get(name).addEventListener('input', () => {
      if (name !== 'fill') get(`${name}-value`).textContent = `${numeric(name)}%`;
      const options = display();
      input.style.filter = `brightness(${options.brightness}) contrast(${options.contrast})`;
      if (lastResult) renderResult(lastResult, false);
    });
  }
  get('snapshot').addEventListener('click', () => {
    if (lastResult && stage !== 'detect') {
      detection.update({ ...lastResult, width, height, channels: channels(), mirrored: mirrored(),
        frozen: Boolean(frozen), display: display(), fps, sample: false });
    }
    const canvas = detection.snapshot();
    if (!canvas) return;
    let output = canvas;
    if (mirrored()) {
      output = document.createElement('canvas');
      output.width = canvas.width;
      output.height = canvas.height;
      const context = output.getContext('2d');
      context.translate(output.width, 0);
      context.scale(-1, 1);
      context.drawImage(canvas, 0, 0);
    }
    output.toBlob((blob) => {
      if (!blob || disposed) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'svd-webcam.png';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    });
  });

  resizeInput();
  drawSpectrum();
  showStage('capture');
  status('Chọn camera, mô phỏng hoặc video mẫu.');
  updateControls();
  syncPresentation();
  return () => {
    window.removeEventListener('svd:presentationchange', syncPresentation);
    disposed = true;
    releaseSource();
    guide.dispose();
    captureView.dispose();
    model.dispose();
    detection.dispose();
  };
}
