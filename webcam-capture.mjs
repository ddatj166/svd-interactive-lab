const integer = new Intl.NumberFormat('vi-VN');
const decimal = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const captions = ['Khung hình', 'Ma trận ảnh', 'Vectơ cột', 'Ma trận dữ liệu'];
const rgb = ['R', 'G', 'B'];
const chartColors = ['#ad3041', '#246d44', '#235eaa'];

function paint(canvas, pixels, sourceWidth, sourceHeight, channels, mirrored, width = sourceWidth) {
  const height = Math.max(1, Math.round(sourceHeight * width / sourceWidth));
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  const image = context.createImageData(width, height);
  const plane = sourceWidth * sourceHeight;
  for (let row = 0; row < height; row++) {
    const sourceRow = Math.min(sourceHeight - 1, Math.floor((row + .5) * sourceHeight / height));
    for (let col = 0; col < width; col++) {
      const sourceCol = Math.min(sourceWidth - 1, Math.floor((col + .5) * sourceWidth / width));
      const source = sourceRow * sourceWidth + (mirrored ? sourceWidth - 1 - sourceCol : sourceCol);
      const target = 4 * (row * width + col);
      for (let channel = 0; channel < 3; channel++) {
        image.data[target + channel] = pixels[source + (channels === 3 ? channel * plane : 0)];
      }
      image.data[target + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
}

function drawHistory(canvas, series, selected) {
  const g = canvas.getContext('2d');
  const width = canvas.width;
  const height = canvas.height;
  const left = 46;
  const right = width - 20;
  const top = 16;
  const bottom = height - 30;
  const values = series.flat();
  const min = Math.max(0, 5 * Math.floor(Math.min(...values) / 5) - 5);
  const max = Math.min(255, 5 * Math.ceil(Math.max(...values) / 5) + 5);
  const count = series[0].length;
  const x = (index) => left + (count === 1 ? .5 : index / (count - 1)) * (right - left);
  const y = (value) => bottom - (value - min) * (bottom - top) / Math.max(1, max - min);
  g.clearRect(0, 0, width, height);
  g.font = '12px system-ui';
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  g.lineWidth = 1;
  g.fillStyle = '#655b73';
  g.strokeStyle = '#ddd5e8';
  for (let tick = 0; tick <= 4; tick++) {
    const value = min + (max - min) * tick / 4;
    g.beginPath();
    g.moveTo(left, y(value));
    g.lineTo(right, y(value));
    g.stroke();
    g.fillText(decimal.format(value), left - 8, y(value));
  }
  g.textAlign = 'center';
  g.fillText('1', x(0), bottom + 14);
  if (count > 1) g.fillText(String(count), x(count - 1), bottom + 14);
  g.fillText('Khung hình', (left + right) / 2, bottom + 14);
  g.strokeStyle = '#827291';
  g.setLineDash([3, 4]);
  g.beginPath();
  g.moveTo(x(selected), top);
  g.lineTo(x(selected), bottom);
  g.stroke();
  g.setLineDash([]);
  series.forEach((values, channel) => {
    const color = series.length === 3 ? chartColors[channel] : chartColors[2];
    g.strokeStyle = color;
    g.fillStyle = color;
    g.lineWidth = 2;
    g.beginPath();
    values.forEach((value, index) => {
      if (index === 0) g.moveTo(x(index), y(value));
      else g.lineTo(x(index), y(value));
    });
    g.stroke();
    g.beginPath();
    g.arc(x(selected), y(values[selected]), 4, 0, Math.PI * 2);
    g.fill();
  });
}

export function mountCapture(host) {
  host.innerHTML = `
    <section class="panel capture-study" data-capture-topic="history">
      <div class="section-head"><h2>Khung nền và lịch sử pixel</h2><span class="muted" data-capture-size></span></div>
      <p class="muted" data-capture-waiting>Thu nền để xem từng khung và đo biến thiên của một pixel.</p>
      <div data-capture-history-content hidden>
        <div class="capture-image-pair">
          <figure>
            <div class="capture-frame-wrap">
              <canvas data-capture-selected aria-label="Khung nền đã chọn. Nhấp để xem lịch sử pixel."></canvas>
              <i data-capture-marker aria-hidden="true"></i>
            </div>
            <figcaption data-capture-selected-caption></figcaption>
          </figure>
        </div>
        <div class="capture-filmstrip" data-capture-gallery tabindex="0" role="group" aria-label="Chọn khung nền đã thu"></div>
        <div class="capture-pixel-controls" role="group" aria-label="Tọa độ pixel">
          <strong>Lịch sử pixel</strong>
          <span class="muted">Tọa độ từ 0</span>
          <label>Cột <input data-capture-x type="number" min="0" step="1"></label>
          <label>Hàng <input data-capture-y type="number" min="0" step="1"></label>
        </div>
        <canvas class="capture-history-chart" data-capture-history-chart width="720" height="164" role="img" aria-label="Biến thiên pixel qua chuỗi khung nền"></canvas>
        <div data-capture-statistics class="table-scroll capture-stats"></div>
        <details class="capture-explain" data-explanation>
          <summary>Vì sao thu nhiều khung?</summary>
          <p>Cùng một pixel có thể thay đổi khi ánh sáng hoặc nhiễu thay đổi. SVD dùng từng khung làm một cột dữ liệu để học các hướng biến thiên của nền.</p>
          <div class="formula" data-math>D = [x₁ … xₘ]</div>
          <div data-capture-samples class="table-scroll capture-samples"></div>
        </details>
      </div>
    </section>
    <section class="panel capture-study" data-capture-topic="matrix">
      <div class="section-head"><h2>Từ khung hình đến ma trận D</h2></div>
      <p class="muted" data-capture-waiting>Thu nền để xem các giá trị do camera hoặc mô phỏng tạo ra.</p>
      <div data-capture-matrix-content hidden>
        <div class="capture-matrix-steps" role="group" aria-label="Các bước tạo ma trận">
          ${captions.map((caption, index) => `<button type="button" data-capture-step="${index}" aria-pressed="${index === 0}">${caption}</button>`).join('')}
        </div>
        <div class="actions capture-matrix-actions">
          <button type="button" data-capture-matrix-play>Phát từng bước</button>
          <button type="button" data-capture-matrix-next>Bước tiếp</button>
          <label data-capture-channel-wrap hidden>Kênh minh họa
            <select data-capture-channel aria-label="Kênh minh họa">
              <option value="0">R</option>
              <option value="1">G</option>
              <option value="2">B</option>
            </select>
          </label>
        </div>
        <div class="capture-matrix-view" data-capture-matrix-view></div>
        <p class="muted" data-capture-matrix-description></p>
        <div class="formula" data-math>D = [x₁ … xₘ], &nbsp; xⱼ = vec(Fⱼ)</div>
      </div>
    </section>`;

  const get = (name) => host.querySelector(`[data-capture-${name}]`);
  const gallery = get('gallery');
  const xInput = get('x');
  const yInput = get('y');
  const pixelCanvas = get('selected');
  let current;
  let selected = 0;
  let col = 0;
  let row = 0;
  let matrixStep = 0;
  let matrixTimer;

  function paintSelected() {
    const { frames, width, height, channels, mirrored } = current;
    paint(get('selected'), frames[selected], width, height, channels, mirrored);
    get('selected-caption').textContent = `Khung ${selected + 1} / ${frames.length}`;
    for (const button of gallery.children) button.setAttribute('aria-pressed', String(Number(button.dataset.captureFrame) === selected));
  }

  function renderGallery() {
    const { frames, width, height, channels, mirrored } = current;
    gallery.innerHTML = frames.map((_, index) => `<button type="button" data-capture-frame="${index}" aria-label="Khung ${index + 1}" aria-pressed="${index === selected}"><canvas aria-hidden="true"></canvas><span>${index + 1}</span></button>`).join('');
    for (const [index, thumb] of Array.from(gallery.querySelectorAll('canvas')).entries()) {
      paint(thumb, frames[index], width, height, channels, mirrored, Math.min(width, 64));
    }
  }

  function renderPixel() {
    const { frames, width, height, channels, mirrored } = current;
    const labels = channels === 3 ? rgb : ['Xám'];
    const plane = width * height;
    const index = row * width + col;
    const marker = get('marker');
    marker.style.left = `${100 * ((mirrored ? width - 1 - col : col) + .5) / width}%`;
    marker.style.top = `${100 * (row + .5) / height}%`;
    xInput.value = col;
    yInput.value = row;
    const series = labels.map((_, channel) => frames.map((frame) => frame[index + plane * channel]));
    drawHistory(get('history-chart'), series, selected);
    const stats = series.map((values, channel) => {
      const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
      const std = Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);
      const color = labels.length === 3 ? chartColors[channel] : chartColors[2];
      const cells = [values[selected], mean, Math.min(...values), Math.max(...values), std];
      return `<tr><th scope="row"><i class="capture-swatch" aria-hidden="true" style="background:${color}"></i>${labels[channel]}</th>${cells.map((value) => `<td>${decimal.format(value)}</td>`).join('')}</tr>`;
    });
    get('statistics').innerHTML = `<table><thead><tr><th>Kênh</th><th>Khung ${selected + 1}</th><th>TB</th><th>Min</th><th>Max</th><th>σ</th></tr></thead><tbody>${stats.join('')}</tbody></table>`;
    get('samples').innerHTML = `<table><thead><tr><th>Khung</th>${labels.map((label) => `<th>${label}</th>`).join('')}</tr></thead><tbody>${frames.map((_, index) =>
      `<tr><th scope="row">${index + 1}</th>${series.map((values) => `<td>${decimal.format(values[index])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }

  function renderMatrix() {
    if (!current) return;
    const { frames, width, height, channels, mirrored } = current;
    const N = width * height;
    const channel = Number(get('channel').value);
    const offset = channel * N;
    const frame = frames[selected];
    const getColumn = (frame, index) => decimal.format(frame[offset + index]);
    const dimensions = (rows, cols) => `${integer.format(rows)} × ${integer.format(cols)}`;
    const matrix = get('matrix-view');
    const description = get('matrix-description');
    const channelLabel = channels === 3 ? ` · Kênh ${rgb[channel]}` : '';
    for (const [index, button] of Array.from(host.querySelectorAll('[data-capture-step]')).entries()) {
      button.setAttribute('aria-pressed', String(index === matrixStep));
    }
    get('matrix-next').disabled = matrixStep === captions.length - 1;
    if (matrixStep === 0) {
      matrix.innerHTML = '<canvas class="capture-matrix-frame" aria-label="Khung hình nền đang xét"></canvas>';
      paint(matrix.firstElementChild, frame, width, height, channels, mirrored);
      description.textContent = `Khung ${selected + 1} · ${dimensions(height, width)} pixel${channels === 3 ? ' · 3 kênh màu' : ''}.`;
      return;
    }
    if (matrixStep === 1) {
      const cells = Array.from({ length: Math.min(height, 4) }, (_, row) => `<tr>${
        Array.from({ length: Math.min(width, 5) }, (_, col) => {
          const value = frame[offset + row * width + col];
          return `<td style="--cell-light:${95 - value * .16}%">${decimal.format(value)}</td>`;
        }).join('')
      }</tr>`);
      matrix.innerHTML = `<div class="table-scroll"><table aria-label="Góc trên bên trái của ma trận ảnh"><tbody>${cells.join('')}</tbody></table></div>`;
      description.textContent = `Góc trên bên trái của ma trận ${dimensions(height, width)}${channelLabel}.`;
      return;
    }
    const rows = Math.min(N, 6);
    if (matrixStep === 2) {
      matrix.innerHTML = `<div class="capture-column"><span aria-hidden="true">[</span><div>${Array.from({ length: rows }, (_, index) =>
        `<span>${getColumn(frame, index)}</span>`).join('')}${N > rows || channels > 1 ? '<span>⋮</span>' : ''}</div><span aria-hidden="true">]</span></div>`;
      description.textContent = `Vectơ ${dimensions(N * channels, 1)}. Đọc lần lượt theo hàng${channels === 3 ? `; nối ba khối R, G, B. Mẫu đang xem bắt đầu tại dòng ${integer.format(offset + 1)}` : ''}.`;
      return;
    }
    const cols = Math.min(frames.length, 5);
    matrix.innerHTML = `<div class="table-scroll"><table aria-label="Mẫu ma trận dữ liệu D">
      <thead><tr><th>Dòng</th>${Array.from({ length: cols }, (_, index) => `<th scope="col">x<sub>${index + 1}</sub></th>`).join('')}${frames.length > cols ? '<th>…</th>' : ''}</tr></thead>
      <tbody>${Array.from({ length: rows }, (_, row) => `<tr><th scope="row">${integer.format(offset + row + 1)}</th>${
        frames.slice(0, cols).map((frame) => `<td>${getColumn(frame, row)}</td>`).join('')
      }${frames.length > cols ? '<td>…</td>' : ''}</tr>`).join('')}</tbody>
    </table></div>`;
    description.textContent = `D có kích thước ${dimensions(N * channels, frames.length)}${channelLabel}. Mỗi cột là một khung nền. Phân rã SVD trực tiếp trên D.`;
  }

  function stopAnimation() {
    clearInterval(matrixTimer);
    matrixTimer = undefined;
    get('matrix-play').textContent = 'Phát từng bước';
    get('matrix-play').setAttribute('aria-pressed', 'false');
  }

  function showMatrix(step = 0) {
    stopAnimation();
    matrixStep = Math.max(0, Math.min(captions.length - 1, step));
    renderMatrix();
  }

  function setMatrixPlaying(playing) {
    stopAnimation();
    if (!playing || !current) return;
    if (matrixStep === captions.length - 1) {
      matrixStep = 0;
      renderMatrix();
    }
    get('matrix-play').textContent = 'Tạm dừng';
    get('matrix-play').setAttribute('aria-pressed', 'true');
    matrixTimer = setInterval(() => {
      matrixStep++;
      renderMatrix();
      if (matrixStep === captions.length - 1) stopAnimation();
    }, 1450);
  }

  function onClick(event) {
    if (!current) return;
    const frame = event.target.closest('[data-capture-frame]');
    const step = event.target.closest('[data-capture-step]');
    if (frame) {
      selected = Number(frame.dataset.captureFrame);
      paintSelected();
      renderPixel();
      renderMatrix();
    } else if (step) showMatrix(Number(step.dataset.captureStep));
    else if (event.target.closest('[data-capture-matrix-next]')) showMatrix(matrixStep + 1);
    else if (event.target.closest('[data-capture-matrix-play]')) setMatrixPlaying(matrixTimer === undefined);
    else if (event.target === pixelCanvas) {
      const bounds = pixelCanvas.getBoundingClientRect();
      const displayCol = Math.min(current.width - 1, Math.max(0, Math.floor((event.clientX - bounds.left) / bounds.width * current.width)));
      row = Math.min(current.height - 1, Math.max(0, Math.floor((event.clientY - bounds.top) / bounds.height * current.height)));
      col = current.mirrored ? current.width - 1 - displayCol : displayCol;
      renderPixel();
    }
  }

  function onChange(event) {
    if (!current) return;
    if (event.target === xInput || event.target === yInput) {
      col = Math.max(0, Math.min(current.width - 1, Math.round(Number(xInput.value) || 0)));
      row = Math.max(0, Math.min(current.height - 1, Math.round(Number(yInput.value) || 0)));
      renderPixel();
    } else if (event.target === get('channel')) renderMatrix();
  }

  host.addEventListener('click', onClick);
  host.addEventListener('change', onChange);

  function setMirrored(mirrored) {
    if (!current || current.mirrored === mirrored) return;
    current.mirrored = mirrored;
    renderGallery();
    paintSelected();
    renderPixel();
    renderMatrix();
  }

  function update({ frames, width, height, channels, mirrored = false }) {
    if (!frames.length) return;
    current = { frames, width, height, channels, mirrored };
    selected = 0;
    col = Math.floor(width / 2);
    row = Math.floor(height / 2);
    xInput.max = width - 1;
    yInput.max = height - 1;
    const channel = get('channel');
    channel.value = '0';
    get('channel-wrap').hidden = channels !== 3;
    get('size').textContent = `${width} × ${height} · ${integer.format(width * height)} pixel`;
    for (const waiting of host.querySelectorAll('[data-capture-waiting]')) waiting.hidden = true;
    get('history-content').hidden = false;
    get('matrix-content').hidden = false;
    renderGallery();
    paintSelected();
    renderPixel();
    renderMatrix();
  }

  function clear() {
    current = undefined;
    showMatrix(0);
    get('size').textContent = '';
    gallery.replaceChildren();
    get('history-content').hidden = true;
    get('matrix-content').hidden = true;
    for (const waiting of host.querySelectorAll('[data-capture-waiting]')) waiting.hidden = false;
  }

  return {
    update, clear, setMirrored, showMatrix, setMatrixPlaying,
    dispose() {
      stopAnimation();
      current = undefined;
      host.removeEventListener('click', onClick);
      host.removeEventListener('change', onChange);
    },
  };
}
