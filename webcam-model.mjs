const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const integer = new Intl.NumberFormat('vi-VN');
const trim = value => number.format(Math.abs(value) < 1e-8 ? 0 : value);
const palette = [
  [35, 97, 167],
  [245, 245, 249],
  [178, 63, 77],
];

function canvasPlot(label, name) {
  return `<canvas data-model-${name} width="640" height="180" role="img" aria-label="${label}"></canvas>`;
}

function matrixTable(label, rows, headings = []) {
  const heading = headings.length
    ? `<thead><tr>${headings.map(value => `<th scope="col">${value}</th>`).join('')}</tr></thead>`
    : '';
  return `<table aria-label="${label}">${heading}<tbody>${rows.map(row =>
    `<tr>${row.map(value => `<td>${value == null ? '…' : trim(value)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

function chartContext(canvas) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = '13px system-ui';
  ctx.lineWidth = 1;
  return ctx;
}

function coefficientBars(canvas, values, rank, selected) {
  const ctx = chartContext(canvas);
  if (!values?.length) return;
  const { width, height } = canvas;
  const margin = 42;
  const middle = height / 2;
  const slot = (width - margin - 14) / values.length;
  const max = Math.max(1, ...values.map(Math.abs));
  ctx.strokeStyle = '#bec7d1';
  ctx.beginPath();
  ctx.moveTo(margin - 4, middle);
  ctx.lineTo(width - 12, middle);
  ctx.stroke();
  ctx.fillStyle = '#475970';
  ctx.fillText('0', 17, middle + 4);
  for (const [index, value] of values.entries()) {
    const x = margin + slot * index;
    const barHeight = (middle - 21) * Math.abs(value) / max;
    if (index === selected) {
      ctx.fillStyle = '#eee6fe';
      ctx.fillRect(x, 8, slot, height - 19);
    }
    ctx.fillStyle = index < rank ? '#7450ad' : '#8994a5';
    ctx.fillRect(x + 2, value >= 0 ? middle - barHeight : middle, Math.max(1, slot - 4), Math.max(1, barHeight));
    if (slot > 31 || index === selected || index === values.length - 1) {
      ctx.fillStyle = '#475970';
      ctx.fillText(String(index + 1), x + 3, height - 4);
    }
  }
  canvas.setAttribute('aria-label', `Hệ số chiếu hiện tại, ${rank} thành phần giữ lại, c${selected + 1} = ${trim(values[selected] ?? 0)}.`);
}

function coefficientHistory(canvas, samples, selected) {
  const ctx = chartContext(canvas);
  if (!samples.length) return;
  const { width, height } = canvas;
  const values = samples.map(sample => sample.values[selected] ?? 0);
  const max = Math.max(1, ...values.map(Math.abs));
  const mid = (height - 15) / 2;
  const last = samples.at(-1).time;
  const duration = Math.max(1000, last - samples[0].time);
  const xAt = time => 43 + (width - 57) * (time - last + duration) / duration;
  ctx.strokeStyle = '#bec7d1';
  ctx.beginPath();
  ctx.moveTo(43, mid);
  ctx.lineTo(width - 14, mid);
  ctx.stroke();
  ctx.fillStyle = '#475970';
  ctx.fillText('0', 17, mid + 4);
  ctx.fillText(`−${trim(duration / 1000)} s`, 43, height - 3);
  ctx.fillText('Hiện tại', width - 65, height - 3);
  ctx.beginPath();
  ctx.strokeStyle = '#7450ad';
  ctx.lineWidth = 2;
  for (const [index, value] of values.entries()) {
    const y = mid - (mid - 9) * value / max;
    if (index === 0) ctx.moveTo(xAt(samples[index].time), y);
    else ctx.lineTo(xAt(samples[index].time), y);
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.fillStyle = '#7450ad';
  ctx.arc(xAt(last), mid - (mid - 9) * values.at(-1) / max, 3, 0, 2 * Math.PI);
  ctx.fill();
  canvas.setAttribute('aria-label', `Lịch sử c${selected + 1}, ${values.length} mẫu, giá trị cuối ${trim(values.at(-1))}.`);
}

function paintVector(canvas, model, values, channel, factor = 1) {
  if (!model || !values?.length) return;
  const { width, height } = model;
  const ctx = canvas.getContext('2d');
  const pixels = width * height;
  canvas.width = width;
  canvas.height = height;
  const rgba = ctx.createImageData(width, height);
  let largest = 0;
  for (let i = 0; i < values.length; i++) largest = Math.max(largest, Math.abs(values[i]));
  for (let i = 0; i < pixels; i++) {
    const value = largest && factor ? values[channel * pixels + i] * Math.sign(factor) / largest : 0;
    const extreme = value < 0 ? palette[0] : palette[2];
    const intensity = Math.abs(value);
    for (let c = 0; c < 3; c++) rgba.data[4 * i + c] = palette[1][c] + intensity * (extreme[c] - palette[1][c]);
    rgba.data[4 * i + 3] = 255;
  }
  ctx.putImageData(rgba, 0, 0);
}

function paintEstimate(canvas, model, values) {
  if (!values) return;
  const { width, height, channels } = model;
  const ctx = canvas.getContext('2d');
  const pixels = width * height;
  canvas.width = width;
  canvas.height = height;
  const rgba = ctx.createImageData(width, height);
  for (let i = 0; i < pixels; i++) {
    for (let channel = 0; channel < 3; channel++) {
      rgba.data[4 * i + channel] = values[i + (channels === 3 ? channel * pixels : 0)];
    }
    rgba.data[4 * i + 3] = 255;
  }
  ctx.putImageData(rgba, 0, 0);
}

function mountGeometry(get) {
  const canvas = get('geometry');
  const sliderX = get('geo-x');
  const sliderY = get('geo-y');
  const center = [canvas.width / 2, canvas.height / 2];
  const unit = Math.min(canvas.width, canvas.height) / 20;
  const position = ([x, y]) => [center[0] + x * unit, center[1] - y * unit];
  const direction = [0.8, 0.6];

  function draw() {
    const ctx = chartContext(canvas);
    ctx.fillStyle = '#f8faff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    function segment(a, b, color, lineWidth = 1, dash = []) {
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(...position(a));
      ctx.lineTo(...position(b));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    function dot(point, label, color, offset = [7, -10]) {
      const [x, y] = position(point);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
      if (label) ctx.fillText(label, x + offset[0], y + offset[1]);
    }
    function vector(a, b, color, dashed = false) {
      segment(a, b, color, 2.5, dashed ? [5, 4] : []);
      const [ax, ay] = position(a);
      const [bx, by] = position(b);
      const angle = Math.atan2(by - ay, bx - ax);
      if (Math.hypot(bx - ax, by - ay) < 10) return;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx - 10 * Math.cos(angle - 0.48), by - 10 * Math.sin(angle - 0.48));
      ctx.lineTo(bx - 10 * Math.cos(angle + 0.48), by - 10 * Math.sin(angle + 0.48));
      ctx.closePath();
      ctx.fill();
    }
    segment([-30, 0], [30, 0], '#d6dfea');
    segment([0, -10], [0, 10], '#d6dfea');
    segment(direction.map(v => -28 * v), direction.map(v => 28 * v), '#a683d6', 2);
    const samples = [-2.4, 1.6, 4.5, 7.1];
    for (const t of samples) dot(direction.map(v => v * t), '', '#9a85b7');
    const x = [Number(sliderX.value), Number(sliderY.value)];
    const c = x[0] * direction[0] + x[1] * direction[1];
    const projection = direction.map(v => c * v);
    const residual = x.map((v, i) => v - projection[i]);
    vector([0, 0], x, '#2364a5');
    vector([0, 0], projection, '#217a58');
    vector(projection, x, '#ba4652', true);
    if (Math.hypot(...residual) > 0.5) {
      const midpoint = x.map((value, i) => (value + projection[i]) / 2);
      const [mx, my] = position(midpoint);
      ctx.fillStyle = '#ba4652';
      ctx.fillText('e', mx + 8, my - 7);
    }
    dot(projection, 'x̂', '#217a58', [9, 13]);
    dot(x, 'x', '#2364a5');
    dot([0, 0], '0', '#56667a', [-17, 15]);
    get('geo-values').textContent = `c = ${trim(c)} · x̂ = (${trim(projection[0])}; ${trim(projection[1])}) · ‖e‖ = ${trim(Math.hypot(...residual))} · uᵀe = ${trim(residual[0] * direction[0] + residual[1] * direction[1])}`;
    canvas.setAttribute('aria-label', `Minh họa hình chiếu ${get('geo-values').textContent}`);
  }
  function pointToInput(event) {
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) * canvas.width / rect.width - center[0]) / unit;
    const y = (center[1] - (event.clientY - rect.top) * canvas.height / rect.height) / unit;
    sliderX.value = Math.max(-8, Math.min(8, x));
    sliderY.value = Math.max(-8, Math.min(8, y));
    draw();
  }
  canvas.addEventListener('pointerdown', event => {
    canvas.setPointerCapture(event.pointerId);
    pointToInput(event);
  });
  canvas.addEventListener('pointermove', event => {
    if (canvas.hasPointerCapture(event.pointerId)) pointToInput(event);
  });
  sliderX.addEventListener('input', draw);
  sliderY.addEventListener('input', draw);
  draw();
}

export function mountModel(host, { requestMode, requestPreview }) {
  host.innerHTML = `<div class="webcam-model">
    <section data-model-topic="basis">
      <details data-model-factors>
        <summary>Ma trận D và các thừa số SVD</summary>
        <p data-model-dimensions data-guide-math>Thu nền để xem các ma trận.</p>
        <div class="webcam-model-factor-grid" data-model-matrices></div>
      </details>
      <details data-model-basis>
        <summary>Khám phá vector cơ sở</summary>
        <fieldset data-model-basis-controls disabled>
          <label>Thành phần <select data-model-mode aria-label="Vector cơ sở"></select></label>
          <label data-model-channel-wrap hidden>Kênh xem <select data-model-channel aria-label="Kênh xem vector"><option value="0">R</option><option value="1">G</option><option value="2">B</option></select></label>
        </fieldset>
        <p data-model-description>Thu nền để xem vector cơ sở.</p>
        <div class="webcam-model-visuals">
          <figure><canvas data-model-basis-image data-model-mirror role="img" aria-label="Ảnh vector kỳ dị trái"></canvas><figcaption>Vector uᵢ</figcaption></figure>
          <figure><canvas data-model-term-image data-model-mirror role="img" aria-label="Thành phần nền có trọng số"></canvas><figcaption>Thành phần cᵢuᵢ</figcaption></figure>
        </div>
        <p class="webcam-model-note"><i class="webcam-model-negative"></i> Âm <i class="webcam-model-neutral"></i> 0 <i class="webcam-model-positive"></i> Dương. Mỗi ảnh được chuẩn hóa theo biên độ lớn nhất của vector tương ứng. Hệ số cᵢ cho biết độ lớn của thành phần.</p>
      </details>
    </section>
    <section data-model-topic="projection">
      <details data-model-reconstruction>
        <summary>Cộng từng thành phần để dựng nền</summary>
        <p data-guide-explanation>Các vector uᵢ giữ nguyên sau khi thu nền. Hệ số chiếu thay đổi theo từng khung, nên nền dựng lại cũng thay đổi.</p>
        <p data-guide-math>cᵢ = uᵢᵀx · bₖ = ∑ᵢ₌₁ᵏ cᵢuᵢ</p>
        <div class="actions webcam-model-playback">
          <button type="button" data-model-play disabled>Phát</button>
          <button type="button" data-model-next disabled>Thêm thành phần</button>
          <output data-model-partial aria-live="polite">Chưa có mô hình</output>
        </div>
        <figure class="webcam-model-preview"><canvas data-model-partial-image data-model-mirror role="img" aria-label="Nền dựng từ các thành phần đã cộng"></canvas><figcaption>Nền cộng dồn từ 0 trong SVD trực tiếp</figcaption></figure>
      </details>
      <details data-model-coefficient-panel>
        <summary>Hệ số chiếu theo thời gian</summary>
        <p class="webcam-model-note">Tím là hệ số đang dùng, xám là hệ số của hướng đang bỏ qua. Đổi vector trong phần khám phá cơ sở để xem lịch sử của hệ số tương ứng.</p>
        ${canvasPlot('Hệ số chiếu của khung hiện tại', 'coefficients')}
        ${canvasPlot('Lịch sử hệ số chiếu đã chọn', 'history')}
      </details>
      <details data-model-geometry-panel>
        <summary>Hình học của phép chiếu trực giao</summary>
        <p data-guide-explanation>Minh họa 2D với k = 1. Đường tím là không gian nền đi qua gốc. Chấm xám là các mẫu nền giả định.</p>
        <canvas data-model-geometry width="640" height="272" role="img" aria-label="Minh họa hình học của phép chiếu"></canvas>
        <div class="webcam-model-geo-controls">
          <label>Tọa độ ngang của x <input data-model-geo-x type="range" min="-8" max="8" step="0.1" value="4.5"></label>
          <label>Tọa độ dọc của x <input data-model-geo-y type="range" min="-8" max="8" step="0.1" value="-3"></label>
        </div>
        <output data-model-geo-values></output>
        <p class="webcam-model-note" data-guide-explanation>Kéo điểm xanh dương hoặc dùng thanh trượt. Phép chiếu x̂ màu xanh lá nằm trên đường nền. Phần dư e màu đỏ luôn vuông góc với đường đó. Hai hướng độc lập tạo thành mặt phẳng nền.</p>
      </details>
    </section>
  </div>`;
  const get = name => host.querySelector(`[data-model-${name}]`);
  const modeCache = new Map();
  let model;
  let rank = 0;
  let coefficients;
  let selected = 0;
  let partial;
  let drawnPartial;
  let playing = false;
  let timer;
  let history = [];
  let estimate;
  const clearCanvases = names => {
    for (const name of names) chartContext(get(name));
  };

  function dimensions() {
    if (!model) return;
    const { rows, cols, p, elapsed } = model;
    const size = (r, c) => `${integer.format(r)} × ${integer.format(c)}`;
    get('dimensions').textContent = `D (${size(rows, cols)}) = U (${size(rows, p)}) · Σ (${size(p, p)}) · Vᵀ (${size(p, cols)}). Hạng hữu hiệu ${model.numericalRank} · ${trim(elapsed)} ms. D là ma trận chưa trừ trung bình.`;
  }

  function drawMatrices() {
    if (!model || !get('factors').open || get('factors').closest('[hidden]')) return;
    const { frames, Vt, cols, p, rows, spectrum } = model;
    const lineCount = Math.min(4, rows);
    const sampleCount = Math.min(4, cols);
    const diagonalCount = Math.min(4, p);
    const entries = (height, width, at) => Array.from({ length: height }, (_, row) =>
      Array.from({ length: width }, (_, col) => at(row, col)));
    const frameHeads = Array.from({ length: sampleCount }, (_, index) => `x${index + 1}`);
    const mode = modeCache.get(selected);
    const tables = [
      ['D · các cột đầu', matrixTable('Lát cắt D', entries(lineCount, sampleCount, (row, col) => frames?.[col]?.[row]), frameHeads)],
      [`U · cột ${selected + 1}`, matrixTable('Lát cắt U', entries(lineCount, 1, row => mode?.[row]), [`u${selected + 1}`])],
      ['Σ · đường chéo', matrixTable('Lát cắt Sigma', entries(diagonalCount, diagonalCount, (row, col) => row === col ? spectrum[row] : 0))],
      ['Vᵀ · góc trên', matrixTable('Lát cắt V chuyển vị', entries(diagonalCount, sampleCount, (row, col) => Vt?.[row * cols + col]))],
    ];
    get('matrices').innerHTML = tables.map(([title, table]) => `<section><h4>${title}</h4>${table}</section>`).join('');
  }

  function drawBasis(drawVector = true) {
    if (!model?.numericalRank || !get('basis').open || get('basis').closest('[hidden]')) return;
    const sigma = model.spectrum[selected];
    const allEnergy = model.spectrum.reduce((total, value) => total + value ** 2, 0);
    const usage = selected < rank ? 'Đang dùng' : 'Đang bỏ qua';
    const coefficient = coefficients?.[selected];
    get('description').textContent = `u${selected + 1} · σ${selected + 1} = ${trim(sigma)} · ${trim(allEnergy ? 100 * sigma ** 2 / allEnergy : 0)}% năng lượng · ${usage} · c${selected + 1} = ${coefficient === undefined ? '—' : trim(coefficient)}`;
    const array = modeCache.get(selected);
    const channel = Number(get('channel').value);
    if (drawVector) paintVector(get('basis-image'), model, array, channel);
    paintVector(get('term-image'), model, array, channel, coefficient ?? 0);
  }

  function drawCoefficients() {
    if (!get('coefficient-panel').open || get('coefficient-panel').closest('[hidden]')) return;
    coefficientBars(get('coefficients'), coefficients, rank, selected);
    coefficientHistory(get('history'), history, selected);
  }

  function stop() {
    clearTimeout(timer);
    timer = undefined;
    playing = false;
    get('play').textContent = 'Phát';
    get('play').setAttribute('aria-pressed', 'false');
  }

  function playbackUI() {
    const hasRank = model && rank > 0 && coefficients?.length;
    get('play').disabled = !hasRank;
    get('next').disabled = !hasRank || (partial >= rank && drawnPartial !== partial);
    if (!model) get('partial').textContent = 'Chưa có mô hình';
    else if (partial === undefined) get('partial').textContent = `Chọn Phát hoặc Thêm thành phần · k = ${rank}`;
    else get('partial').textContent = drawnPartial === partial
      ? `Đã cộng ${partial}/${rank} · ∑ cᵢuᵢ` : `Đang dựng ${partial}/${rank}…`;
  }

  function setPartial(value) {
    partial = value;
    playbackUI();
    requestPreview(partial);
  }

  function queueNext() {
    clearTimeout(timer);
    if (!playing || drawnPartial !== partial) return;
    if (partial >= rank) {
      stop();
      return;
    }
    timer = setTimeout(() => {
      timer = undefined;
      if (playing) setPartial(partial + 1);
    }, 620);
  }

  function requestSelected() {
    if (model?.numericalRank && !modeCache.has(selected)) requestMode(selected);
  }

  function showTopic(topic) {
    if (topic === 'basis') {
      get('basis').open = true;
      requestSelected();
      drawBasis();
    } else if (topic === 'projection') {
      get('reconstruction').open = true;
      get('geometry-panel').open = true;
    }
  }

  get('mode').addEventListener('change', () => {
    selected = Number(get('mode').value);
    clearCanvases(['basis-image', 'term-image']);
    requestSelected();
    drawBasis();
    drawMatrices();
    drawCoefficients();
  });
  get('channel').addEventListener('change', () => drawBasis());
  for (const name of ['factors', 'basis']) {
    get(name).addEventListener('toggle', () => {
      if (!get(name).open) return;
      requestSelected();
      drawMatrices();
      drawBasis();
    });
  }
  get('coefficient-panel').addEventListener('toggle', drawCoefficients);
  get('reconstruction').addEventListener('toggle', () => {
    if (get('reconstruction').open) {
      if (model && estimate) paintEstimate(get('partial-image'), model, estimate);
    } else stop();
  });
  function setPlaying(next) {
    if (!next) {
      stop();
      return;
    }
    if (playing || get('play').disabled) return;
    get('reconstruction').open = true;
    playing = true;
    get('play').textContent = 'Tạm dừng';
    get('play').setAttribute('aria-pressed', 'true');
    if (partial === undefined || partial >= rank) setPartial(1);
    else if (drawnPartial === partial) queueNext();
    else setPartial(partial);
  }

  get('play').addEventListener('click', () => setPlaying(!playing));
  get('next').addEventListener('click', () => {
    stop();
    setPartial(partial === undefined || partial >= rank ? 1 : partial + 1);
  });
  mountGeometry(get);

  function setMirror(mirrored) {
    if (mirrored === undefined) return;
    host.querySelector('.webcam-model').toggleAttribute('data-mirrored', mirrored);
  }

  function clear() {
    stop();
    model = undefined;
    rank = 0;
    selected = 0;
    partial = undefined;
    drawnPartial = undefined;
    coefficients = undefined;
    estimate = undefined;
    history = [];
    modeCache.clear();
    get('basis-controls').disabled = true;
    get('mode').replaceChildren();
    get('channel-wrap').hidden = true;
    get('dimensions').textContent = 'Thu nền để xem các ma trận.';
    get('description').textContent = 'Thu nền để xem vector cơ sở.';
    get('matrices').replaceChildren();
    clearCanvases(['basis-image', 'term-image', 'partial-image', 'coefficients', 'history']);
    playbackUI();
  }

  return {
    learn(data) {
      clear();
      model = data;
      setMirror(data.mirrored);
      get('basis-controls').disabled = !model.numericalRank;
      get('mode').replaceChildren(...Array.from({ length: model.numericalRank }, (_, index) =>
        new Option(`u${index + 1}`, String(index))));
      get('channel-wrap').hidden = model.channels !== 3;
      get('channel').value = '0';
      dimensions();
      if (model.numericalRank) {
        get('description').textContent = 'Chọn vector để xem ảnh cơ sở.';
        if (get('factors').open || get('basis').open) requestSelected();
      } else get('description').textContent = 'Ma trận nền có hạng hữu hiệu bằng 0.';
      drawMatrices();
      playbackUI();
    },
    mode(index, array) {
      if (!model || !array || index >= model.numericalRank) return;
      modeCache.set(index, array);
      if (index !== selected) return;
      drawMatrices();
      drawBasis();
    },
    update(data) {
      if (!model) return;
      const rankChanged = rank !== data.rank;
      rank = data.rank;
      coefficients = data.coefficients;
      setMirror(data.mirrored);
      if (partial > rank) {
        stop();
        drawnPartial = undefined;
        setPartial(rank);
      }
      const now = performance.now();
      if (coefficients?.length && (!history.length || now - history.at(-1).time >= 175)) {
        history.push({ time: now, values: coefficients.slice() });
        if (history.length > 72) history.shift();
        drawCoefficients();
        drawBasis(false);
      } else if (rankChanged) {
        drawCoefficients();
        drawBasis(false);
      }
      const received = data.previewRank ?? partial;
      if (data.previewEstimate && received === partial) {
        estimate = data.previewEstimate;
        if (get('reconstruction').open && !get('reconstruction').closest('[hidden]')) {
          paintEstimate(get('partial-image'), model, estimate);
        }
        if (drawnPartial !== partial) {
          drawnPartial = partial;
          queueNext();
        }
      }
      playbackUI();
    },
    clear,
    showTopic,
    setPlaying,
    dispose() {
      clear();
      host.replaceChildren();
    },
  };
}
