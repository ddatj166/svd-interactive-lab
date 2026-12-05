import { expandBasis, reconstruct, spectrumStats, svd, transpose } from './math.mjs';

const presets = [
  { key: 'example', label: 'Co giãn hai hướng · 2×2', values: [[2, 1], [1, 2]] },
  { key: 'ellipse', label: 'Có phản xạ · 2×2', values: [[2, 1], [0.5, -1.5]] },
  { key: 'book', label: 'Ví dụ §4.5.2 · 3×2', values: [[2, -1], [1, 1], [-1, 2]] },
  { key: 'wide', label: 'Ma trận rộng · 2×3', values: [[2, 1, -1], [-1, 1, 2]] },
  { key: 'rank', label: 'Ma trận hạng 1', values: [[2, 4], [1, 2]] },
  { key: 'repeated', label: 'Giá trị kỳ dị lặp', values: [[3, 0, 0], [0, 3, 0], [0, 0, 1]] },
  { key: 'zero', label: 'Ma trận không', values: [[0, 0], [0, 0]] },
];

const stages = [
  { label: 'Đầu vào', symbol: 'x', note: 'Mỗi điểm trên đường tròn là một vectơ có độ dài 1. Chọn một vectơ để theo dõi qua cả ba phép biến đổi.' },
  { label: 'Đổi cơ sở', symbol: 'Vᵀx', note: 'Vᵀ đọc tọa độ của x theo các hướng kỳ dị phải. Độ dài được giữ nguyên. Phép trực giao có thể gồm phản xạ.' },
  { label: 'Co giãn', symbol: 'ΣVᵀx', note: 'Σ nhân từng tọa độ với giá trị kỳ dị σ tương ứng. Nếu σ = 0, tọa độ theo hướng đó mất hẳn.' },
  { label: 'Đưa về đầu ra', symbol: 'UΣVᵀx', note: 'U đưa vectơ đã co giãn về hệ trục đầu ra. Kết quả trùng với phép nhân trực tiếp Ax.' },
];
const textbook = 'Section 4.5.2, trang in 163–164';
const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 5 });
const format = (n) => {
  if (n === 0 || Object.is(n, -0)) return '0';
  return Math.abs(n) < 1e-5 || Math.abs(n) > 1e6 ? n.toExponential(2) : number.format(n);
};

export function mountTheory(root) {
  root.innerHTML = `
    <div class="lab-grid theory-lab">
      <aside class="panel controls">
        <div class="section-head"><h2>Ma trận đầu vào</h2></div>
        <label for="theory-preset">Ma trận mẫu</label>
        <select id="theory-preset">
          ${presets.map(({ key, label }) => `<option value="${key}">${label}</option>`).join('')}
          <option value="manual" disabled>Ma trận tự nhập</option>
        </select>
        <div class="theory-dimensions">
          <label>Hàng <input type="number" id="theory-rows" min="1" max="6" value="2"></label>
          <label>Cột <input type="number" id="theory-cols" min="1" max="6" value="2"></label>
        </div>
        <div class="theory-inputs table-scroll"></div>
        <div class="actions"><button class="button-primary" data-theory-action="evaluate">Tính SVD</button><button data-theory-action="reset">Đặt lại</button></div>
        <p class="muted" id="theory-input-note" aria-live="polite">Nhập ma trận tối đa 6×6.</p>
      </aside>
      <div class="content-stack">
        <nav class="theory-views" aria-label="Các phần tìm hiểu SVD">
          <button type="button" data-theory-view="geometry" aria-controls="theory-geometry-panel">Hình học</button>
          <button type="button" data-theory-view="approx" aria-controls="theory-approx-panel">Xấp xỉ hạng thấp</button>
          <button type="button" data-theory-view="algebra" aria-controls="theory-algebra-panel">Tính từng bước</button>
        </nav>
        <section class="panel theory-geometry" id="theory-geometry-panel" data-theory-panel="geometry">
          <div class="section-head"><div><h2>Từ đường tròn đến ellipse</h2><p class="muted" id="theory-geometry-note"></p></div><span class="formula"><math aria-label="A bằng U nhân Sigma nhân V chuyển vị"><mi>A</mi><mo>=</mo><mi class="theory-u">U</mi><mi class="theory-sigma">Σ</mi><msup><mi class="theory-v">V</mi><mi>T</mi></msup></math></span></div>
          <div class="theory-stages" aria-label="Bước biến đổi">
            ${stages.map(({label, symbol}, stage) => `<button type="button" data-theory-step="${stage}"><span>${label}</span><strong>${symbol}</strong></button>`).join('')}
          </div>
          <div class="theory-experiment">
            <div class="theory-plot">
              <canvas role="img" aria-label="Đường tròn, ellipse và vectơ qua từng bước SVD" class="theory-canvas"></canvas>
              <div class="theory-plot-legend"><span><i class="theory-live-dot"></i> Hình ở bước hiện tại</span><span><i class="theory-target-dot"></i> Đích Ax</span><span><i class="theory-point-dot"></i> Vectơ đang theo dõi</span></div>
            </div>
            <div class="theory-vector">
              <label for="theory-angle">Góc của x <output id="theory-angle-value" for="theory-angle">0°</output></label>
              <input type="range" id="theory-angle" min="0" max="359" value="0">
              <div id="theory-vector-values" class="theory-vector-values"></div>
              <p id="theory-stage-explanation" aria-live="polite"></p>
            </div>
          </div>
          <div class="actions theory-playback">
            <button class="button-primary" data-theory-action="play">Chạy từng bước</button><button data-theory-action="prev">Lùi</button><button data-theory-action="next">Tiếp</button>
            <label for="theory-speed">Tốc độ</label><select id="theory-speed"><option value="1450">0,7×</option><option value="1000" selected>1×</option><option value="600">1,7×</option></select>
          </div>
        </section>
        <section class="panel" id="theory-approx-panel" data-theory-panel="approx" hidden>
          <div class="section-head"><div><h2>Xấp xỉ hạng thấp</h2><p class="muted" id="theory-summary"></p></div><span class="formula">A = ∑ᵢ σᵢ uᵢvᵢᵀ</span></div>
          <div class="theory-rank-control">
            <label for="theory-k">Số thành phần giữ lại <strong id="theory-rank-number"></strong></label>
            <input type="range" id="theory-k" min="0" value="1">
          </div>
          <div class="metrics theory-metrics"></div>
          <div class="theory-spectrum" aria-label="Phổ giá trị kỳ dị"></div>
          <div class="theory-factors"></div>
        </section>
        <section class="panel theory-research" id="theory-algebra-panel" data-theory-panel="algebra" hidden>
          <div class="section-head"><div><h2>Tính SVD từng bước</h2><p class="muted">Đối chiếu với ${textbook}. Ví dụ 3×2 cho σ₁ = 3, σ₂ = √3.</p></div></div>
          <div class="theory-workbench">
            <div class="theory-step-list" aria-label="Các ma trận trung gian"></div>
            <div class="theory-work-view" aria-live="polite"></div>
          </div>
        </section>
      </div>
    </div>`;

  const byId = (id) => root.querySelector(`#theory-${id}`);
  const grid = root.querySelector('.theory-inputs');
  const canvas = root.querySelector('.theory-canvas');
  const ctx = canvas.getContext('2d');
  let rows = 2;
  let cols = 2;
  let inputRows = 2;
  let inputCols = 2;
  let data;
  let factors;
  let selected = new Set();
  let matrixPage = 0;
  let geometry;
  let directTransform;
  let geometryScale = 1;
  let current = 0;
  let previous = 0;
  let transitionStart = -Infinity;
  let playing = false;
  let playbackTimer = 0;
  let raf = 0;
  let stopped = false;
  let detailsMode = false;

  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(draw);
  });
  observer.observe(canvas);

  const steps = [
    ['A', 'A là ma trận đầu vào. Mỗi cột là ảnh của một vectơ cơ sở khi áp dụng A.', () => [data, rows, cols]],
    ['Aᵀ', 'Chuyển vị đổi hàng thành cột.', () => [transpose(data, rows, cols), cols, rows]],
    ['AᵀA', 'Ma trận Gram ở miền vào đối xứng và nửa xác định dương. Phần tử i,j là tích vô hướng của hai cột i,j trong A.', () => [multiply(transpose(data, rows, cols), cols, rows, data, cols), cols, cols]],
    ['AAᵀ', 'Ma trận Gram ở miền ra có cùng các trị riêng dương, kể cả số lần lặp. Nếu hai miền khác số chiều, số trị riêng 0 có thể khác.', () => [multiply(data, rows, cols, transpose(data, rows, cols), rows), rows, rows]],
    ['Trị riêng λ', 'Cột i của V tương ứng với λᵢ = σᵢ² trong AᵀA. Thêm các trị riêng 0 cho phần bù của cơ sở miền vào.', () => [Float64Array.from({ length: cols }, (_, i) => (factors.s[i] ?? 0) ** 2), 1, cols]],
    ['Vectơ riêng vᵢ', 'Các cột của V tạo một cơ sở trực chuẩn ở miền vào nên VᵀV = I. Với trị riêng lặp, có thể chọn nhiều cơ sở khác nhau trong cùng không gian riêng.', () => [fullV(), cols, cols]],
    ['Giá trị σ', 'Lấy căn bậc hai của các trị riêng không âm và sắp theo thứ tự giảm dần.', () => [factors.s, 1, factors.p]],
    ['V', 'V đổi tọa độ từ cơ sở kỳ dị phải về cơ sở chuẩn. Vᵀ thực hiện chiều ngược lại.', () => [fullV(), cols, cols]],
    ['Vᵀ', 'Vᵀ đưa tọa độ của x vào cơ sở kỳ dị phải. Vì trực giao nên Vᵀ = V⁻¹.', () => [transpose(fullV(), cols, cols), cols, cols]],
    ['Σ', 'Σ co giãn mỗi tọa độ theo σᵢ và có đúng kích thước của A trong dạng SVD đầy đủ.', () => [diagonal(), rows, cols]],
    ['U', 'Khi σᵢ > 0, lấy uᵢ = Avᵢ/σᵢ. Với σᵢ = 0, hoàn thiện trực chuẩn trong ker(Aᵀ). Khi ghép đủ các cột, UᵀU = I.', () => [fullU(), rows, rows]],
    ['UΣ', 'Mỗi cột khác 0 trong UΣ là uᵢ được nhân với σᵢ.', () => [multiply(fullU(), rows, rows, diagonal(), cols), rows, cols]],
    ['UΣVᵀ', 'Nhân các thừa số để dựng lại A. SVD số trực tiếp trong thực nghiệm và lập luận qua Gram ở đây cho các đẳng thức tương ứng.', () => [reconstruct(factors, factors.p), rows, cols]],
    ['UᵀU', 'Nhân U chuyển vị với U để kiểm tra các cột trực chuẩn. Kết quả lý thuyết là ma trận đơn vị.', () => {
      const u = fullU();
      return [multiply(transpose(u, rows, rows), rows, rows, u, rows), rows, rows];
    }],
    ['VᵀV', 'Kiểm tra từng cặp vectơ kỳ dị phải. Tích vô hướng bằng 1 trên đường chéo và bằng 0 ngoài đường chéo.', () => {
      const v = fullV();
      return [multiply(transpose(v, cols, cols), cols, cols, v, cols), cols, cols];
    }],
  ];

  function fullV() {
    return expandBasis(transpose(factors.Vt, factors.p, cols), cols, factors.p);
  }
  function fullU() {
    return expandBasis(factors.U, rows, factors.p);
  }
  function diagonal() {
    const sigma = new Float64Array(rows * cols);
    for (let i = 0; i < factors.p; i++) sigma[i * cols + i] = factors.s[i];
    return sigma;
  }

  function fillInputs(values) {
    grid.style.setProperty('--matrix-cols', inputCols);
    grid.innerHTML = `<div class="theory-grid-inputs">${values.map((value, i) =>
      `<input type="text" inputmode="decimal" aria-label="Hàng ${Math.floor(i / inputCols) + 1}, cột ${i % inputCols + 1}" value="${String(value ?? '').replace(/[&"<>]/g, '')}">`
    ).join('')}</div>`;
  }

  function loadPreset(key) {
    const preset = presets.find((entry) => entry.key === key) ?? presets[0];
    byId('preset').value = preset.key;
    inputRows = preset.values.length;
    inputCols = preset.values[0].length;
    byId('rows').value = inputRows;
    byId('cols').value = inputCols;
    fillInputs(preset.values.flat());
    matrixPage = 0;
    evaluate();
  }

  function resizeInputs() {
    const readDimension = (input) => {
      const value = Math.max(1, Math.min(6, Math.trunc(Number(input.value) || 1)));
      input.value = value;
      return value;
    };
    const oldRows = inputRows;
    const oldCols = inputCols;
    const oldValues = Array.from(grid.querySelectorAll('input'), (input) => input.value);
    inputRows = readDimension(byId('rows'));
    inputCols = readDimension(byId('cols'));
    byId('preset').value = 'manual';
    fillInputs(Array.from({ length: inputRows * inputCols }, (_, i) => {
      const y = Math.floor(i / inputCols);
      const x = i % inputCols;
      return y < oldRows && x < oldCols ? oldValues[y * oldCols + x] : (y === x ? 1 : 0);
    }));
    evaluate();
  }

  function evaluate() {
    const values = Array.from(grid.querySelectorAll('input'), (input) => {
      const entry = input.value.trim().replace(',', '.');
      return /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(entry) ? Number(entry) : NaN;
    });
    if (values.some((n) => !Number.isFinite(n) || Math.abs(n) > 1e12)) {
      byId('input-note').textContent = 'Dùng số thực hữu hạn có độ lớn tối đa 10¹². Điền đủ các ô rồi bấm Tính SVD.';
      return;
    }
    rows = inputRows;
    cols = inputCols;
    data = Float64Array.from(values);
    factors = svd(data, rows, cols);
    const maximum = factors.p;
    const slider = byId('k');
    slider.max = maximum;
    slider.value = factors.rank > 0 ? 1 : 0;
    setSelected(Number(slider.value));
    byId('input-note').textContent = `Đã tính ma trận ${rows}×${cols}. Hạng số r = ${factors.rank}.`;
    const showCurrent = rows === 2 && cols === 2;
    directTransform = showCurrent ? data : Float64Array.from(presets[0].values.flat());
    const f = showCurrent ? factors : svd(directTransform, 2, 2);
    const stretch = multiply(new Float64Array([f.s[0], 0, 0, f.s[1]]), 2, 2, f.Vt, 2);
    geometry = [new Float64Array([1, 0, 0, 1]), f.Vt, stretch, multiply(f.U, 2, 2, stretch, 2)];
    geometryScale = Math.max(1, f.s[0]);
    byId('geometry-note').textContent = showCurrent
      ? 'Kéo góc của x, rồi đi từng bước để xem hướng và độ dài thay đổi.'
      : 'Hình học dùng mẫu 2×2. Xấp xỉ và các bước tính dùng ma trận bạn đang chọn.';
    pause();
    goTo(0, false);
    renderMatrixPage();
  }

  function setSelected(k) {
    selected = new Set(Array.from({ length: k }, (_, index) => index));
    renderFactors();
  }

  function renderFactors() {
    const count = Number(byId('k').value);
    const canonical = selected.size === count && [...selected].every((value) => value < count);
    byId('rank-number').textContent = `k = ${count}`;
    const stats = spectrumStats(factors, count);
    const partial = canonical ? reconstruct(factors, count) : reconstructSelected(factors, selected);
    const actualError = Math.hypot(...partial.map((value, i) => data[i] - value));
    const selectedPower = factors.s[0] === 0 ? null :
      [...selected].reduce((sum, i) => sum + (factors.s[i] / factors.s[0]) ** 2, 0) /
      factors.s.reduce((sum, n) => sum + (n / factors.s[0]) ** 2, 0);
    const approximateRank = [...selected].filter((i) => factors.s[i] > 0).length;
    root.querySelector('.theory-metrics').innerHTML = [
      ['Năng lượng giữ lại', selectedPower === null ? '—' : `${format(100 * selectedPower)}%`],
      ['Sai số Frobenius', format(canonical ? stats.frobenius : actualError)],
      ['Sai số phổ', format(canonical ? stats.spectral : Math.max(0, ...factors.s.filter((_, i) => !selected.has(i))))],
      ['Hạng xấp xỉ', approximateRank],
    ].map(([label, value]) => `<div class="metric"><small>${label}</small><strong>${value}</strong></div>`).join('');

    byId('summary').textContent = canonical ?
      'Giữ k giá trị kỳ dị lớn nhất cho sai số nhỏ nhất trong các xấp xỉ có hạng tối đa k (Eckart–Young–Mirsky).' :
      'Đang cộng một tập thành phần tự chọn. Đổi k để trở về phép cắt theo thứ tự giảm dần.';
    const chart = root.querySelector('.theory-spectrum');
    chart.innerHTML = Array.from(factors.s, (s, i) =>
      `<div class="theory-bar-row"><span>σ<sub>${i + 1}</sub></span><span class="theory-bar-track"><i class="${selected.has(i) ? 'is-kept' : ''}" style="width:${factors.s[0] ? 100 * s / factors.s[0] : 0}%"></i></span><span>${format(s)}</span></div>`
    ).join('');
    const output = root.querySelector('.theory-factors');
    output.innerHTML = `<div class="theory-factor-buttons" aria-label="Chọn thành phần hạng 1">${Array.from(factors.s, (s, i) =>
      `<button data-theory-factor="${i}" aria-pressed="${selected.has(i)}">${s ? 'Hạng 1' : 'Hạng 0'} · σ<sub>${i + 1}</sub></button>`
    ).join('')}</div><div class="theory-parts">
      <div><h3>Ma trận gốc A</h3>${matrixTable(data, rows, cols)}</div>
      <div><h3>${canonical ? 'Aₖ' : 'Tổng tự chọn'}</h3>${matrixTable(partial, rows, cols)}</div>
      <div><h3>Phần dư</h3>${matrixTable(data.map((value, i) => value - partial[i]), rows, cols)}</div>
      </div><details class="detail-only"><summary>Vectơ kỳ dị và từng ma trận hạng 1</summary><div class="theory-rank-cards">${Array.from(factors.s, (s, i) => {
        const u = Float64Array.from({ length: rows }, (_, y) => factors.U[y * factors.p + i]);
        const v = factors.Vt.subarray(i * cols, (i + 1) * cols);
        return `<div><h3>σ<sub>${i + 1}</sub> = ${format(s)}</h3><p class="muted">u = (${Array.from(u, format).join(' · ')})ᵀ</p><p class="muted">vᵀ = (${Array.from(v, format).join(' · ')})</p>${matrixTable(Float64Array.from(data, (_, index) => s * u[Math.floor(index / cols)] * v[index % cols]), rows, cols)}</div>`;
      }).join('')}</div></details>`;
    output.querySelector('details').open = detailsMode;
  }

  function renderMatrixPage() {
    root.querySelector('.theory-step-list').innerHTML = steps.map(([name], i) =>
      `<button data-theory-matrix="${i}" aria-pressed="${matrixPage === i}">${name}</button>`
    ).join('');
    const [name, explanation, getMatrix] = steps[matrixPage];
    const [values, m, n] = getMatrix();
    const error = Math.hypot(...reconstruct(factors, factors.p).map((value, i) => data[i] - value));
    root.querySelector('.theory-work-view').innerHTML =
      `<h3>${name} <small class="muted">${m}×${n}</small></h3><p>${explanation}</p>
      ${matrixTable(values, m, n)}
      <p class="muted">Sai số dựng toàn bộ ‖A − UΣVᵀ‖<sub>F</sub> = ${format(error)}.</p>`;
  }

  function showView(name) {
    root.querySelectorAll('[data-theory-view]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.theoryView === name));
    });
    root.querySelectorAll('[data-theory-panel]').forEach((panel) => {
      panel.hidden = panel.dataset.theoryPanel !== name;
    });
    if (name !== 'geometry') pause();
    else {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(draw);
    }
  }

  function inputVector() {
    const radians = Number(byId('angle').value) * Math.PI / 180;
    return [Math.cos(radians), Math.sin(radians)];
  }

  function transformVector(m, [x, y]) {
    return [m[0] * x + m[1] * y, m[2] * x + m[3] * y];
  }

  function renderVectorValues() {
    const vector = inputVector();
    const component = (n) => format(Math.abs(n) < 1e-12 ? 0 : n);
    const row = (label, m, active) => {
      const point = transformVector(m, vector);
      return `<div${active ? ' class="is-current" aria-current="step"' : ''}><dt>${label}</dt><dd>(${point.map(component).join(' | ')})</dd><dd class="theory-vector-norm">${component(Math.hypot(...point))}</dd></div>`;
    };
    byId('angle-value').value = `${byId('angle').value}°`;
    byId('vector-values').innerHTML = `<div class="theory-vector-head"><span>Vectơ</span><span>Tọa độ</span><span>Độ dài</span></div><dl>${geometry.map((m, i) => row(stages[i].symbol, m, i === current)).join('')}${row('Ax', directTransform, false)}</dl>`;
  }

  function goTo(step, animate = true) {
    previous = current;
    current = Math.max(0, Math.min(stages.length - 1, step));
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    transitionStart = animate && !reduced ? performance.now() : -Infinity;
    root.querySelectorAll('[data-theory-step]').forEach((button, i) => {
      button.setAttribute('aria-pressed', String(i === current));
    });
    byId('stage-explanation').textContent = stages[current].note;
    renderVectorValues();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(draw);
  }

  function pause() {
    playing = false;
    clearTimeout(playbackTimer);
    root.querySelector('[data-theory-action="play"]').textContent = 'Chạy từng bước';
  }

  function play() {
    if (playing) {
      pause();
      return;
    }
    playing = true;
    root.querySelector('[data-theory-action="play"]').textContent = 'Tạm dừng';
    goTo(0, false);
    const tick = () => {
      goTo(current + 1);
      if (current === stages.length - 1) pause();
      else playbackTimer = setTimeout(tick, Number(byId('speed').value));
    };
    playbackTimer = setTimeout(tick, Number(byId('speed').value));
  }

  function draw(now = performance.now()) {
    if (stopped || !geometry || !ctx) return;
    if (typeof now !== 'number') now = performance.now();
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = rect.width;
    const height = rect.height;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const duration = Math.min(420, Number(byId('speed').value) / 2);
    const fraction = Math.min(1, Math.max(0, (now - transitionStart) / duration));
    const smooth = fraction * fraction * (3 - 2 * fraction);
    const currentT = geometry[current].map((value, index) =>
      geometry[previous][index] + (value - geometry[previous][index]) * smooth);
    const style = getComputedStyle(canvas);
    const ink = style.getPropertyValue('--theory-ink').trim();
    const gridColor = style.getPropertyValue('--theory-grid').trim();
    const lineColor = style.getPropertyValue('--theory-axis').trim();
    const target = style.getPropertyValue('--theory-target').trim();
    const tracked = style.getPropertyValue('--theory-tracked').trim();
    const scale = Math.min(width, height) / (2.65 * geometryScale);
    const x0 = width / 2;
    const y0 = height / 2;
    const x = (v) => x0 + scale * v;
    const y = (v) => y0 - scale * v;
    const gridUnit = scale < 22 ? Math.max(1, 10 ** Math.ceil(Math.log10(23 / scale))) : 1;
    const line = (from, to) => {
      ctx.beginPath();
      ctx.moveTo(x(from[0]), y(from[1]));
      ctx.lineTo(x(to[0]), y(to[1]));
      ctx.stroke();
    };
    const extentX = Math.ceil(x0 / scale);
    const extentY = Math.ceil(y0 / scale);
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    for (let i = -Math.floor(extentX / gridUnit); i <= extentX / gridUnit; i++) {
      line([i * gridUnit, -extentY], [i * gridUnit, extentY]);
    }
    for (let i = -Math.floor(extentY / gridUnit); i <= extentY / gridUnit; i++) {
      line([-extentX, i * gridUnit], [extentX, i * gridUnit]);
    }
    ctx.strokeStyle = lineColor;
    line([-extentX, 0], [extentX, 0]);
    line([0, -extentY], [0, extentY]);
    ctx.fillStyle = lineColor;
    ctx.font = '12px system-ui';
    ctx.fillText('x₁', width - 22, y0 - 8);
    ctx.fillText('x₂', x0 + 7, 16);
    const apply = (m, vx, vy) => [m[0] * vx + m[1] * vy, m[2] * vx + m[3] * vy];
    const outline = (m, color, dashed, weight) => {
      ctx.beginPath();
      for (let i = 0; i <= 100; i++) {
        const a = i * 2 * Math.PI / 100;
        const p = apply(m, Math.cos(a), Math.sin(a));
        if (i === 0) ctx.moveTo(x(p[0]), y(p[1]));
        else ctx.lineTo(x(p[0]), y(p[1]));
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = weight;
      ctx.setLineDash(dashed ? [5, 5] : []);
      ctx.stroke();
      ctx.setLineDash([]);
    };
    outline(directTransform, target, true, 1.6);
    outline(currentT, ink, false, 2.5);
    for (const [index, [vx, vy]] of [[1, [1, 0]], [2, [0, 1]]]) {
      const tip = apply(currentT, vx, vy);
      ctx.strokeStyle = index === 1 ? ink : target;
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = 2;
      line([0, 0], tip);
      ctx.beginPath();
      ctx.arc(x(tip[0]), y(tip[1]), 3, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillText(`e${index === 1 ? '₁' : '₂'}`, x(tip[0]) + 7, y(tip[1]) - 6);
    }
    const point = transformVector(currentT, inputVector());
    ctx.strokeStyle = tracked;
    ctx.lineWidth = 2.5;
    line([0, 0], point);
    ctx.beginPath();
    ctx.arc(x(point[0]), y(point[1]), 5, 0, 2 * Math.PI);
    ctx.fillStyle = tracked;
    ctx.fill();
    if (fraction < 1) raf = requestAnimationFrame(draw);
  }

  function onChange(event) {
    const node = event.target;
    if (node === byId('preset')) loadPreset(node.value);
    if (node === byId('rows') || node === byId('cols')) {
      resizeInputs();
    }
  }

  function onInput(event) {
    if (event.target === byId('angle')) {
      renderVectorValues();
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(draw);
    }
    if (event.target === byId('k')) {
      detailsMode = root.querySelector('.theory-factors details').open;
      setSelected(Number(event.target.value));
    }
    if (grid.contains(event.target)) byId('preset').value = 'manual';
  }

  function onClick(event) {
    const button = event.target.closest('button');
    if (!button || !root.contains(button)) return;
    if ('theoryView' in button.dataset) showView(button.dataset.theoryView);
    if ('theoryStep' in button.dataset) {
      pause();
      goTo(Number(button.dataset.theoryStep));
    }
    if ('theoryMatrix' in button.dataset) {
      matrixPage = Number(button.dataset.theoryMatrix);
      renderMatrixPage();
      root.querySelector(`[data-theory-matrix="${matrixPage}"]`).focus();
    }
    if ('theoryFactor' in button.dataset) {
      const value = Number(button.dataset.theoryFactor);
      if (selected.has(value)) selected.delete(value);
      else selected.add(value);
      detailsMode = root.querySelector('.theory-factors details').open;
      renderFactors();
      root.querySelector(`[data-theory-factor="${value}"]`).focus();
    }

    switch (button.dataset.theoryAction) {
      case 'evaluate': evaluate(); break;
      case 'reset':
        byId('angle').value = '0';
        loadPreset('example');
        showView('geometry');
        break;
      case 'play': play(); break;
      case 'prev': pause(); goTo(current - 1); break;
      case 'next': pause(); goTo(current + 1); break;
    }
  }

  function onKey(event) {
    if (event.key === 'Enter' && grid.contains(event.target)) evaluate();
  }

  root.addEventListener('change', onChange);
  root.addEventListener('input', onInput);
  root.addEventListener('click', onClick);
  root.addEventListener('keydown', onKey);
  loadPreset('example');
  showView('geometry');

  return () => {
    stopped = true;
    pause();
    cancelAnimationFrame(raf);
    observer.disconnect();
    root.removeEventListener('change', onChange);
    root.removeEventListener('input', onInput);
    root.removeEventListener('click', onClick);
    root.removeEventListener('keydown', onKey);
  };
}

function multiply(a, rows, inner, b, cols) {
  return Float64Array.from({ length: rows * cols }, (_, index) => {
    const i = Math.floor(index / cols);
    const j = index % cols;
    let sum = 0;
    for (let k = 0; k < inner; k++) sum += a[i * inner + k] * b[k * cols + j];
    return sum;
  });
}

function reconstructSelected(f, selected) {
  return Float64Array.from({ length: f.rows * f.cols }, (_, index) => {
    const i = Math.floor(index / f.cols);
    const j = index % f.cols;
    let value = 0;
    for (const k of selected) value += f.U[i * f.p + k] * f.s[k] * f.Vt[k * f.cols + j];
    return value;
  });
}

function matrixTable(values, rows, cols) {
  return `<div class="table-scroll"><table class="theory-matrix"><tbody>${Array.from({ length: rows }, (_, i) =>
    `<tr>${Array.from({ length: cols }, (_, j) => `<td>${format(values[i * cols + j])}</td>`).join('')}</tr>`
  ).join('')}</tbody></table></div>`;
}
