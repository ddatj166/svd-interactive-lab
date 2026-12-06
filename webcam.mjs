const clipUrl = new URL('./assets/canh-mau.webm?v=2', import.meta.url).href;
const posterUrl = new URL('./assets/canh-mau.webp', import.meta.url).href;

const lessons = {
  idle: 'Chọn camera hoặc video mẫu để bắt đầu.',
  ready: 'Bước ra khỏi khung hình rồi bấm Thu nền.',
  demo: 'Video mẫu · Bắt đầu bằng khung cảnh trống, sau đó vật thể đi qua.',
};

export function mountWebcam(root) {
  root.innerHTML = `
    <div class="lab-grid webcam-lab" data-mirrored>
      <aside class="panel controls webcam-controls">
        <div class="section-head"><h2>Nguồn video</h2></div>
        <div class="actions">
          <button type="button" class="button-primary" data-camera>Bật camera</button>
          <button type="button" data-demo>Video mẫu</button>
        </div>
        <label class="webcam-mirror-toggle"><input type="checkbox" data-mirror checked> Lật ngang</label>
        <label class="webcam-field"><span>Chế độ xử lý</span><select data-color-space>
          <option value="gray">Ảnh xám</option><option value="rgb">RGB</option>
        </select></label>
        <label><input type="checkbox" data-stabilize checked> Ổn định độ sáng sau khi thu nền</label>
        <p class="muted webcam-empty-note">Giữ camera cố định. Khi thu nền, bước ra ngoài khung hình.</p>
        <div class="actions">
          <button type="button" data-collect disabled>Thu nền</button>
          <button type="button" data-stop disabled>Dừng</button>
          <button type="button" data-reset disabled>Xóa nền đã học</button>
        </div>
        <label class="webcam-field"><span>Hạng nền <output data-rank-value>1</output></span>
          <input data-rank type="range" min="0" max="1" value="1" aria-label="Hạng nền" disabled>
        </label>
        <label class="webcam-field"><span>Ngưỡng phần dư <output data-threshold-value>24</output></span>
          <input data-threshold type="range" min="0" max="120" value="24" aria-label="Ngưỡng phần dư">
        </label>
        <label class="webcam-field"><span>Nền hiển thị</span><select data-fill>
          <option value="transparent">Trong suốt</option><option value="olive">Xanh nhạt</option>
          <option value="slate">Xám đậm</option></select>
        </label>
        <div class="detail-only">
          <label class="webcam-field"><span>Độ phân giải xử lý</span><select data-size>
            <option value="96">Nhẹ · 96 × 72</option><option value="160" selected>Cân bằng · 160 × 120</option>
            <option value="240">Cao · 240 × 180</option></select>
          </label>
          <label class="webcam-field"><span>Số khung thu nền</span><select data-samples>
            <option value="12">12</option><option value="24" selected>24</option><option value="32">32</option></select>
          </label>
          <label class="webcam-field"><span>Giới hạn tốc độ xử lý</span><select data-rate>
            <option value="8">8 khung/s</option><option value="15" selected>15 khung/s</option><option value="24">24 khung/s</option></select>
          </label>
          <button type="button" data-snapshot disabled>Tải ảnh kết quả</button>
        </div>
      </aside>
      <div class="content-stack">
        <section class="panel">
          <div class="section-head"><h2>Tiền cảnh theo thời gian</h2></div>
          <div class="webcam-statusbar muted" role="status" aria-live="polite" data-status></div>
          <div class="webcam-media">
            <figure class="webcam-figure"><figcaption id="webcam-preview-label" data-preview-label>Khung gốc</figcaption><canvas data-input width="160" height="120" aria-labelledby="webcam-preview-label"></canvas></figure>
            <figure class="webcam-figure"><figcaption>Kết quả ghép nền</figcaption><canvas data-output width="160" height="120" data-transparent="true" aria-label="Kết quả ghép nền"></canvas></figure>
          </div>
          <div class="webcam-telemetry metrics">
            <div class="metric"><span>Khung nền</span><strong data-trained>0 / 24</strong></div>
            <div class="metric"><span>Ma trận học D</span><strong data-dims>19.200 × 24</strong></div>
            <div class="metric"><span>SVD nền</span><strong data-time>—</strong></div>
            <div class="metric"><span>FPS vào / xử lý</span><strong data-fps>—</strong></div>
          </div>
          <div class="webcam-stages detail-only">
            <figure class="webcam-figure"><figcaption>Nền ước lượng</figcaption><canvas data-estimate width="160" height="120" aria-label="Nền ước lượng B"></canvas></figure>
            <figure class="webcam-figure"><figcaption data-residual-label>Phần dư |x − b|</figcaption><canvas data-residual width="160" height="120" aria-label="Độ lớn của phần dư"></canvas></figure>
            <figure class="webcam-figure"><figcaption>Mask tiền cảnh</figcaption><canvas data-mask width="160" height="120" aria-label="Mask tiền cảnh"></canvas></figure>
          </div>
        </section>
        <section class="panel">
          <div class="section-head"><h2>Chiếu lên không gian nền</h2></div>
          <p data-frame-explanation></p>
          <div class="formula">
            b = Uₖ(Uₖᵀx), &nbsp; r = x − b, &nbsp; <span data-mask-formula></span>
          </div>
          <p class="muted">Bóng đổ hoặc đổi ánh sáng cũng làm tăng phần dư. Nếu camera đổi góc, hãy thu nền lại.</p>
          <p class="muted">Ổn định sáng dùng các vùng nền còn nhìn thấy để hiệu chỉnh khung mới trước khi chiếu. Với RGB, cả ba kênh dùng cùng một mức hiệu chỉnh.</p>
          <div class="detail-only">
            <h3>Phổ giá trị kỳ dị của D</h3>
            <canvas data-spectrum class="webcam-spectrum" width="640" height="160" aria-label="Phổ giá trị kỳ dị của các khung nền"></canvas>
            <p class="muted" data-energy>Thu nền để xem phổ và năng lượng theo hạng k.</p>
            <div class="webcam-basis" data-basis hidden>
              <figure class="webcam-figure"><figcaption>Vectơ kỳ dị trái uᵢ dưới dạng ảnh</figcaption>
                <canvas data-mode-image width="160" height="120" aria-label="Ảnh cơ sở nền"></canvas>
              </figure>
              <div>
                <label class="webcam-field"><span>Thành phần cơ sở</span><select data-mode></select></label>
                <p class="muted" data-mode-summary></p>
              </div>
            </div>
            <p class="muted" data-performance></p>
            <p class="muted">Trong video mẫu, miếng màu vàng có mức xám gần với tường. Xem mặt nạ khi vật đi ngang giữa khung, rồi đổi giữa Ảnh xám và RGB để đối chiếu.</p>
          </div>
        </section>
      </div>
    </div>`;

  const get = (name) => root.querySelector(`[data-${name}]`);
  const lab = root.querySelector('.webcam-lab');
  const input = get('input');
  const resultCanvas = get('output');
  const estimates = [get('estimate'), get('residual'), get('mask')];
  const modeCanvas = get('mode-image');
  const spectrumCanvas = get('spectrum');
  const contexts = [input, resultCanvas, ...estimates].map((canvas) => canvas.getContext('2d'));
  const [inputContext, outputContext] = contexts;
  const captureCanvas = document.createElement('canvas');
  const captureContext = captureCanvas.getContext('2d', { willReadFrequently: true });
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.className = 'webcam-video-source';
  video.setAttribute('aria-hidden', 'true');
  root.querySelector('.webcam-media').append(video);
  const poster = new Image();
  let width = 160;
  let height = 120;
  let generation = 0;
  let requestId = 0;
  let callbackId;
  let callbackKind;
  let source;
  let stream;
  let worker;
  let captureFrames;
  let training = false;
  let pending;
  let spectrum;
  let modes;
  let processed;
  let disposed = false;
  let lastTime = -Infinity;
  let lastMediaTime = -1;
  let telemetryStart = 0;
  let inputCount = 0;
  let outputCount = 0;
  let latestFrameTime = 0;
  let learnedCount = 0;
  let frameBuffer;
  let canvasPixels;
  let compositePixels;

  const sampleCount = () => Number(get('samples').value);
  const currentRank = () => Number(get('rank').value);
  const isRgb = () => get('color-space').value === 'rgb';
  const stabilization = { gray: true, rgb: false };
  const useStabilization = () => get('stabilize').checked;
  const status = (message, state = '') => {
    get('status').textContent = message;
    get('status').dataset.state = state;
  };

  function updateControls() {
    const hasSource = video.readyState >= 2 && Boolean(source);
    get('camera').textContent = source === 'camera' ? 'Khởi động lại camera' : 'Bật camera';
    get('collect').disabled = !hasSource || training || Boolean(captureFrames);
    get('collect').textContent = spectrum ? 'Thu lại nền' : 'Thu nền';
    get('stop').disabled = !source;
    get('reset').disabled = !spectrum && !training && !captureFrames;
    get('rank').disabled = !spectrum;
    get('snapshot').disabled = !processed;
    get('trained').textContent = `${captureFrames?.length ?? learnedCount} / ${sampleCount()}`;
    const rows = width * height * (isRgb() ? 3 : 1);
    get('dims').textContent = `${rows.toLocaleString('vi-VN')} × ${sampleCount()}`;
  }

  function updateColorSpace() {
    const rgb = isRgb();
    get('stabilize').checked = stabilization[get('color-space').value];
    get('residual-label').textContent = rgb ? 'Phần dư RMS của RGB' : 'Phần dư |x − b|';
    get('frame-explanation').textContent = rgb
      ? 'Mỗi khung là một cột của D, ghép lần lượt ba kênh R, G và B. Phép chiếu dựng cả ba kênh từ cùng một cơ sở nền. Mặt nạ dùng độ lớn phần dư RGB tại mỗi pixel.'
      : 'Mỗi khung xám được trải thành một cột của D. SVD chọn các mẫu không gian uᵢ từ các khung đã thu. Với khung mới x, phép chiếu giữ phần biểu diễn được bằng các mẫu nền.';
    get('mask-formula').textContent = rgb
      ? 'sᵢ = √((r(R)² + r(G)² + r(B)²) / 3), Mᵢ = 1 nếu sᵢ > τ'
      : 'Mᵢ = 1 nếu |rᵢ| > τ';
  }

  function fit(sourceImage, widthFrom, heightFrom) {
    const cropWidth = Math.min(widthFrom, heightFrom * 4 / 3);
    const cropHeight = Math.min(heightFrom, widthFrom * 3 / 4);
    captureContext.drawImage(sourceImage, (widthFrom - cropWidth) / 2, (heightFrom - cropHeight) / 2,
      cropWidth, cropHeight, 0, 0, width, height);
  }

  function drawPoster() {
    if (!disposed && poster.naturalWidth && (!source || video.readyState < 2)) {
      fit(poster, poster.naturalWidth, poster.naturalHeight);
      inputContext.drawImage(captureCanvas, 0, 0);
    }
  }

  function resizeCanvases() {
    width = Number(get('size').value);
    height = width * 3 / 4;
    for (const canvas of [captureCanvas, input, resultCanvas, ...estimates, modeCanvas]) {
      canvas.width = width;
      canvas.height = height;
    }
    canvasPixels = outputContext.createImageData(width, height);
    compositePixels = outputContext.createImageData(width, height);
    drawPoster();
  }

  function clearLearning() {
    get('preview-label').textContent = 'Khung gốc';
    worker?.terminate();
    worker = undefined;
    captureFrames = undefined;
    training = false;
    pending = undefined;
    spectrum = undefined;
    modes = undefined;
    processed = undefined;
    frameBuffer = undefined;
    latestFrameTime = 0;
    learnedCount = 0;
    telemetryStart = performance.now();
    inputCount = outputCount = 0;
    get('time').textContent = '—';
    get('fps').textContent = '—';
    get('performance').textContent = '';
    get('rank').value = '1';
    get('rank-value').textContent = '1';
    for (const context of contexts.slice(1)) context.clearRect(0, 0, width, height);
    renderSpectrum();
    get('basis').hidden = true;
    updateControls();
  }

  function cancelFrame() {
    if (callbackId === undefined) return;
    if (callbackKind === 'video') video.cancelVideoFrameCallback(callbackId);
    else cancelAnimationFrame(callbackId);
    callbackId = undefined;
  }

  function releaseSource() {
    generation++;
    cancelFrame();
    video.pause();
    if (stream) stream.getTracks().forEach((track) => track.stop());
    stream = undefined;
    video.srcObject = null;
    video.removeAttribute('src');
    video.load();
    source = undefined;
    clearLearning();
    drawPoster();
  }

  function fail(message) {
    releaseSource();
    status(message, 'error');
  }

  function renderSpectrum() {
    const chart = spectrumCanvas.getContext('2d');
    const { width: cw, height: ch } = spectrumCanvas;
    chart.clearRect(0, 0, cw, ch);
    chart.strokeStyle = '#879992';
    chart.beginPath();
    chart.moveTo(42, 14);
    chart.lineTo(42, ch - 26);
    chart.lineTo(cw - 18, ch - 26);
    chart.stroke();
    chart.font = '13px system-ui';
    chart.fillStyle = '#6b7973';
    if (!spectrum?.length) {
      chart.fillText('Phổ sẽ xuất hiện sau khi thu nền.', 61, 42);
      get('energy').textContent = 'Thu nền để xem phổ và năng lượng theo hạng k.';
      return;
    }
    const peak = spectrum[0];
    const step = (cw - 65) / spectrum.length;
    let total = 0;
    let retained = 0;
    for (let i = 0; i < spectrum.length; i++) {
      const value = spectrum[i];
      const h = peak > 0 ? value / peak * (ch - 47) : 0;
      const kept = i < currentRank();
      chart.fillStyle = kept ? '#478777' : '#a9b6ad';
      chart.fillRect(46 + i * step, ch - 27 - h, Math.max(1, step - 3), h);
      total += value ** 2;
      if (kept) retained += value ** 2;
    }
    chart.fillStyle = '#6b7973';
    chart.fillText('σᵢ', 17, 27);
    chart.fillText('1', 45, ch - 9);
    chart.fillText(String(spectrum.length), cw - 32, ch - 9);
    get('energy').textContent = total > 0
      ? `σ₁ = ${peak.toFixed(2)} · Giữ ${(100 * retained / total).toFixed(2)}% năng lượng ở k = ${currentRank()}.`
      : 'Tất cả khung nền bằng 0. Tỷ lệ năng lượng không xác định.';
  }

  function renderPixels(context, pixels, channels = 1, transform = (value) => value) {
    const values = canvasPixels.data;
    const count = width * height;
    for (let pixel = 0; pixel < count; pixel++) {
      const offset = pixel * 4;
      const red = transform(pixels[pixel]);
      values[offset] = red;
      values[offset + 1] = channels === 3 ? transform(pixels[pixel + count]) : red;
      values[offset + 2] = channels === 3 ? transform(pixels[pixel + 2 * count]) : red;
      values[offset + 3] = 255;
    }
    context.putImageData(canvasPixels, 0, 0);
  }

  function renderBasisMode() {
    const index = Number(get('mode').value);
    const mode = modes?.[index];
    get('basis').hidden = !mode;
    if (!mode) return;
    let magnitude = 0;
    for (const coefficient of mode) magnitude = Math.max(magnitude, Math.abs(coefficient));
    const scale = magnitude > 0 ? 127 / magnitude : 0;
    renderPixels(modeCanvas.getContext('2d'), mode, isRgb() ? 3 : 1, (value) => 128 + value * scale);
    const coefficients = Array.from(mode.subarray(0, 6), (value) => value.toExponential(2));
    get('mode-summary').textContent = `σ${index + 1} = ${spectrum[index].toFixed(2)}. Sáu hệ số đầu [${coefficients.join(', ')}]. Màu xám giữa biểu thị 0.`;
  }

  function renderComposite() {
    if (!processed) return;
    const { image, mask } = processed;
    const scheme = get('fill').value;
    const fill = scheme === 'olive' ? [217, 229, 218] : [54, 62, 67];
    const output = compositePixels;
    output.data.set(image.data);
    for (let pixel = 0; pixel < mask.length; pixel++) {
      const offset = pixel * 4;
      if (mask[pixel]) continue;
      if (scheme === 'transparent') output.data[offset + 3] = 0;
      else {
        output.data[offset] = fill[0];
        output.data[offset + 1] = fill[1];
        output.data[offset + 2] = fill[2];
      }
    }
    resultCanvas.dataset.transparent = String(scheme === 'transparent');
    outputContext.putImageData(output, 0, 0);
  }

  function workerForSession() {
    if (worker) return worker;
    const current = new Worker(new URL('./webcam-worker.mjs?v=12', import.meta.url), { type: 'module' });
    current.onerror = () => {
      if (worker !== current) return;
      clearLearning();
      if (source) void video.play().catch(() => {});
      status('Không tính được nền. Hãy thử độ phân giải thấp hơn hoặc tải lại trang.', 'error');
    };
    current.onmessage = ({ data }) => {
      if (worker !== current || pending?.id !== data.id) return;
      const { image, stabilize } = pending;
      pending = undefined;
      if (data.kind === 'error') {
        clearLearning();
        if (source) void video.play().catch(() => {});
        status(data.message, 'error');
      } else if (data.kind === 'learn') {
        training = false;
        spectrum = data.spectrum;
        modes = data.modes;
        get('mode').replaceChildren(...modes.map((_, i) => new Option(`u${i + 1}`, String(i))));
        get('rank').max = String(data.numericalRank);
        get('rank').value = String(Math.min(1, data.numericalRank));
        get('rank-value').textContent = get('rank').value;
        get('time').textContent = `${Math.round(data.elapsed)} ms`;
        renderSpectrum();
        renderBasisMode();
        status(`${source === 'demo' ? 'Video mẫu' : 'Camera trực tiếp'} · Đang chiếu khung mới lên nền đã thu.`, 'active');
        if (video.paused) void video.play().catch(() => {});
        updateControls();
      } else if (data.kind === 'separate') {
        frameBuffer = data.frame;
        if (stabilize !== useStabilization()) return;
        outputCount++;
        latestFrameTime = data.elapsed;
        let caption = 'Khung gốc';
        if (stabilize) {
          const { gain, offset, confident } = data.lighting;
          if (gain !== 1 || offset !== 0) {
            for (let i = 0; i < image.data.length; i += 4) {
              image.data[i] = (image.data[i] - offset) / gain;
              image.data[i + 1] = (image.data[i + 1] - offset) / gain;
              image.data[i + 2] = (image.data[i + 2] - offset) / gain;
            }
          }
          caption = confident ? 'Khung đã ổn định sáng' : 'Khung xem trước · giữ mức bù gần nhất';
        }
        if (stabilize || isRgb()) inputContext.putImageData(image, 0, 0);
        if (get('preview-label').textContent !== caption) get('preview-label').textContent = caption;
        processed = { image, mask: data.mask };
        renderPixels(contexts[2], data.estimate, isRgb() ? 3 : 1);
        renderPixels(contexts[3], data.residual, 1, (value) => Math.min(255, Math.abs(value) * 2));
        renderPixels(contexts[4], data.mask);
        renderComposite();
        get('snapshot').disabled = false;
      }
    };
    worker = current;
    return current;
  }

  function learn(frames) {
    training = true;
    learnedCount = frames.length;
    if (source === 'demo') video.pause();
    status('Đang phân rã SVD các khung nền…', 'working');
    updateControls();
    const id = ++requestId;
    pending = { id };
    workerForSession().postMessage({ id, kind: 'learn', frames, pixelCount: width * height, channels: isRgb() ? 3 : 1 },
      frames.map((frame) => frame.buffer));
  }

  function capture() {
    fit(video, video.videoWidth, video.videoHeight);
    const image = captureContext.getImageData(0, 0, width, height);
    const rgb = isRgb();
    const stabilize = Boolean(spectrum) && useStabilization();
    if (!stabilize && (!rgb || !processed)) {
      inputContext.putImageData(image, 0, 0);
      if (get('preview-label').textContent !== 'Khung gốc') get('preview-label').textContent = 'Khung gốc';
    }
    if (!captureFrames && (!spectrum || pending)) return;
    const count = width * height;
    const frame = frameBuffer ?? new Float64Array(count * (rgb ? 3 : 1));
    frameBuffer = undefined;
    const rgba = image.data;
    for (let i = 0; i < count; i++) {
      const offset = i * 4;
      if (rgb) {
        frame[i] = rgba[offset];
        frame[i + count] = rgba[offset + 1];
        frame[i + 2 * count] = rgba[offset + 2];
      } else {
        frame[i] = .2126 * rgba[offset] + .7152 * rgba[offset + 1] + .0722 * rgba[offset + 2];
      }
    }
    if (captureFrames) {
      captureFrames.push(frame);
      if (captureFrames.length === sampleCount()) {
        const frames = captureFrames;
        captureFrames = undefined;
        learn(frames);
      } else {
        get('trained').textContent = `${captureFrames.length} / ${sampleCount()}`;
      }
      return;
    }
    const id = ++requestId;
    pending = { id, image, stabilize };
    workerForSession().postMessage({
      id, kind: 'separate', frame, rank: currentRank(), threshold: Number(get('threshold').value), stabilize,
    }, [frame.buffer]);
  }

  function schedule(token) {
    if (generation !== token || !source || disposed) return;
    const onFrame = (now, metadata) => {
      callbackId = undefined;
      if (generation !== token || disposed || !source) return;
      schedule(token);
      const mediaTime = metadata?.mediaTime ?? video.currentTime;
      if (video.paused || video.readyState < 2 || mediaTime === lastMediaTime) return;
      lastMediaTime = mediaTime;
      inputCount++;
      const interval = 1000 / (captureFrames ? (source === 'demo' ? 15 : 16) : Number(get('rate').value));
      if (now - lastTime >= interval - 6) {
        lastTime = now;
        capture();
      }
      if (now - telemetryStart > 950) {
        const duration = (now - telemetryStart) / 1000;
        get('fps').textContent = `${Math.round(inputCount / duration)} / ${Math.round(outputCount / duration)}`;
        get('performance').textContent = spectrum
          ? `Phép chiếu và mask trên Worker · ${latestFrameTime.toFixed(1)} ms mỗi khung gần nhất.`
          : '';
        telemetryStart = now;
        inputCount = outputCount = 0;
      }
    };
    if (typeof video.requestVideoFrameCallback === 'function') {
      callbackKind = 'video';
      callbackId = video.requestVideoFrameCallback(onFrame);
    } else {
      callbackKind = 'animation';
      callbackId = requestAnimationFrame(onFrame);
    }
  }

  function startCapture() {
    if (!source || video.readyState < 2) return;
    clearLearning();
    captureFrames = [];
    lastTime = -Infinity;
    status(source === 'demo' ? 'Đang thu nền từ phần mở đầu của video mẫu…' : 'Đang thu khung nền. Hãy giữ cảnh trống.', 'working');
    updateControls();
  }

  async function start(nextSource) {
    if (disposed) return;
    releaseSource();
    source = nextSource;
    const token = generation;
    updateControls();
    status(nextSource === 'camera' ? 'Đang chờ quyền truy cập camera…' : 'Đang mở video mẫu…', 'working');
    try {
      if (nextSource === 'camera') {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera cần được mở qua localhost hoặc HTTPS.');
        const activeStream = await navigator.mediaDevices.getUserMedia({
          audio: false, video: true,
        });
        if (token !== generation || disposed) {
          activeStream.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = activeStream;
        video.loop = false;
        video.srcObject = stream;
        for (const track of stream.getVideoTracks()) {
          track.addEventListener('ended', () => {
            if (token === generation && !disposed) fail('Camera đã ngắt. Bạn có thể mở lại hoặc dùng video mẫu.');
          }, { once: true });
        }
      } else {
        video.loop = true;
        video.src = clipUrl;
      }
      await video.play();
      if (token !== generation || disposed) return;
      telemetryStart = performance.now();
      inputCount = outputCount = 0;
      lastTime = -Infinity;
      lastMediaTime = -1;
      if (nextSource === 'demo') startCapture();
      else status(lessons.ready, 'active');
      updateControls();
      schedule(token);
    } catch (error) {
      if (token !== generation || disposed) return;
      if (nextSource === 'camera') {
        const reason = ({ NotAllowedError: 'Quyền camera bị từ chối.', NotFoundError: 'Không tìm thấy camera.',
          NotReadableError: 'Camera đang bận hoặc không đọc được.' })[error.name] ?? error.message;
        fail(`${reason} Chọn Video mẫu để tiếp tục.`);
      } else {
        fail('Không đọc được video mẫu. Hãy kiểm tra tệp assets/canh-mau.webm và thử lại.');
      }
    }
  }

  get('camera').addEventListener('click', () => void start('camera'));
  get('demo').addEventListener('click', () => void start('demo'));
  get('stop').addEventListener('click', () => {
    releaseSource();
    status(lessons.idle);
  });
  get('reset').addEventListener('click', () => {
    clearLearning();
    if (source) void video.play().catch(() => {});
    status(source === 'demo' ? lessons.demo : lessons.ready, 'active');
  });
  get('collect').addEventListener('click', () => {
    if (source === 'demo') void start('demo');
    else startCapture();
  });
  get('rank').addEventListener('input', () => {
    get('rank-value').textContent = get('rank').value;
    renderSpectrum();
  });
  get('threshold').addEventListener('input', () => {
    get('threshold-value').textContent = get('threshold').value;
  });
  get('fill').addEventListener('change', renderComposite);
  get('mirror').addEventListener('change', (event) => {
    lab.toggleAttribute('data-mirrored', event.currentTarget.checked);
  });
  get('mode').addEventListener('change', renderBasisMode);
  get('stabilize').addEventListener('change', () => {
    stabilization[get('color-space').value] = useStabilization();
  });
  get('color-space').addEventListener('change', () => {
    updateColorSpace();
    if (source === 'demo') {
      void start('demo');
      return;
    }
    clearLearning();
    if (source) status('Đã đổi chế độ xử lý. Bấm Thu nền để ghi lại.', 'active');
  });
  get('size').addEventListener('change', () => {
    resizeCanvases();
    clearLearning();
    if (source === 'demo') void start('demo');
    else if (source) status('Đã đổi độ phân giải. Thu lại nền ở kích thước mới.', 'active');
  });
  get('samples').addEventListener('change', () => {
    clearLearning();
    if (source === 'demo') void start('demo');
    else if (source) status('Đã đổi số khung. Bấm Thu nền để ghi lại.', 'active');
  });
  get('snapshot').addEventListener('click', () => {
    if (!processed) return;
    const mirror = get('mirror').checked;
    let snapshot = resultCanvas;
    if (mirror) {
      snapshot = document.createElement('canvas');
      snapshot.width = resultCanvas.width;
      snapshot.height = resultCanvas.height;
      const context = snapshot.getContext('2d');
      context.translate(snapshot.width, 0);
      context.scale(-1, 1);
      context.drawImage(resultCanvas, 0, 0);
    }
    snapshot.toBlob((blob) => {
      if (!blob || disposed) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'svd-webcam.png';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }, 'image/png');
  });
  poster.onload = drawPoster;
  poster.src = posterUrl;
  resizeCanvases();
  renderSpectrum();
  updateColorSpace();
  status(lessons.idle);
  updateControls();

  return () => {
    disposed = true;
    poster.onload = null;
    releaseSource();
  };
}
