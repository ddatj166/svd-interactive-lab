const steps = [
  {
    id: 'history',
    stage: 'capture',
    title: 'Vì sao cần nhiều khung hình?',
    explanation: 'Chọn một điểm ảnh để xem độ sáng thay đổi trong các khung nền đã thu.',
    notes: 'Dù phòng trống, ánh sáng và nhiễu cảm biến có thể làm giá trị pixel thay đổi. Nhiều khung hình cho mô hình cơ hội quan sát các dạng biến thiên đó.',
    math: 'D = [d₁ ⋯ dₘ]',
    seconds: 18,
  },
  {
    id: 'matrix',
    stage: 'capture',
    title: 'Từ video đến ma trận',
    explanation: 'Mỗi khung nền được trải thành một cột của ma trận D.',
    notes: 'Chỉ vào khung hình, rồi chỉ vào cột số tương ứng. Với RGB, mỗi cột chứa toàn bộ kênh R, rồi G, rồi B.',
    math: 'D = [d₁ d₂ ⋯ dₘ] ∈ ℝᴺˣᵐ',
    seconds: 17,
  },
  {
    id: 'basis',
    stage: 'model',
    title: 'Không gian nền',
    explanation: 'Đọc biểu đồ giá trị kỳ dị và thử giữ một vài vector cơ sở.',
    notes: 'SVD sắp xếp các hướng theo mức độ đóng góp vào năng lượng của dữ liệu nền. Giữ k hướng đầu để mô hình nền bằng một không gian có số chiều thấp hơn.',
    math: 'D = UΣVᵀ,    Uₖ = [u₁ ⋯ uₖ]',
    seconds: 20,
  },
  {
    id: 'projection',
    stage: 'model',
    title: 'Chiếu và tái tạo nền',
    explanation: 'Quan sát các hệ số của khung hình mới và cộng lần lượt các ảnh thành phần.',
    notes: 'Vector cơ sở được giữ cố định sau khi thu nền. Với mỗi khung hình mới, hệ số chiếu thay đổi, nên ảnh nền ước lượng cũng có thể thay đổi. Ở bước này hãy dùng chế độ không hiệu chỉnh để thấy phép chiếu trực giao lên khung đầu vào.',
    math: 'c = Uₖᵀx,    x̂ = Uₖc = Σᵢ₌₁ᵏ cᵢuᵢ',
    seconds: 22,
  },
  {
    id: 'comparison',
    stage: 'detect',
    title: 'SVD khi ánh sáng đổi',
    explanation: 'Thay đổi ánh sáng trong giả lập và quan sát phần dư ở cảnh trống.',
    notes: 'Khi ánh sáng thay đổi theo hướng đã thu, phép chiếu SVD có thể tái tạo nền gần với khung hiện tại. Quan sát phần dư rồi thử thay đổi k.',
    math: 'r = x − UₖUₖᵀx',
    seconds: 23,
  },
  {
    id: 'detection',
    stage: 'detect',
    title: 'Từ phần dư tới tiền cảnh',
    explanation: 'Cho đối tượng xuất hiện, rồi theo dõi phần dư, mặt nạ và kết quả tách.',
    notes: 'Những pixel có độ lớn phần dư vượt ngưỡng được giữ làm tiền cảnh. Với RGB, quyết định dựa trên RMS của phần dư ba kênh tại từng pixel.',
    math: 'Mⱼ = 𝟙[δⱼ > τ]',
    seconds: 19,
  },
  {
    id: 'rank',
    stage: 'detect',
    title: 'Cùng một khung hình, nhiều hạng k',
    explanation: 'Đóng băng khung hình để chỉ thay đổi hạng và dùng chung một ngưỡng.',
    notes: 'Hạng quá thấp có thể bỏ sót hướng biến thiên của nền. Hạng quá cao có thể tái tạo cả một phần đối tượng, làm nó khó xuất hiện trong mặt nạ. Với SVD trực tiếp, k = 0 cho ảnh nền bằng 0.',
    math: 'x̂ₖ = Σᵢ₌₁ᵏ cᵢuᵢ',
    seconds: 22,
  },
  {
    id: 'limits',
    stage: 'detect',
    title: 'Khi nào mô hình gặp khó khăn?',
    explanation: 'Thử dịch camera hoặc tạo ánh sáng chưa xuất hiện trong dữ liệu nền.',
    notes: 'Camera dịch chuyển làm lệch vị trí pixel so với dữ liệu đã học. Một biến thiên chưa được thu cũng có thể tạo phần dư lớn. Bản đồ phần dư đo sự khác biệt với mô hình nền, nên bóng đổ hay đồ vật cũng có thể được đánh dấu.',
    math: 'r = x − x̂',
    seconds: 17,
  },
];

export function mountGuide(host, handlers = {}) {
  const lab = host.closest('.webcam-lab') ?? host.parentElement ?? host;
  const doc = host.ownerDocument;
  host.classList.add('webcam-guide');
  host.innerHTML = `
    <button type="button" class="button-primary" data-guide-start>Bắt đầu demo có hướng dẫn</button>
    <section class="webcam-guide-panel" aria-label="Demo webcam có hướng dẫn" data-guide-panel hidden>
      <div class="webcam-guide-heading">
        <div class="webcam-guide-step" aria-live="polite" aria-atomic="true">
          <span data-guide-count></span>
          <h2 data-guide-title></h2>
        </div>
        <button type="button" data-guide-action="exit">Về chế độ lab</button>
      </div>
      <progress data-guide-progress aria-label="Tiến độ bài trình bày" max="${steps.length}" value="1"></progress>
      <p data-guide-instructions data-guide-explanation></p>
      <p class="formula webcam-guide-formula" data-guide-formula data-guide-math hidden></p>
      <p class="webcam-guide-notes" data-guide-notes hidden></p>
      <div class="webcam-guide-controls">
        <div class="actions">
          <button type="button" data-guide-action="previous">Quay lại</button>
          <button type="button" class="button-primary" data-guide-action="next">Tiếp theo</button>
          <button type="button" data-guide-action="play" aria-keyshortcuts="Space">Phát minh họa</button>
        </div>
        <div class="actions">
          <button type="button" data-guide-action="freeze">Đóng băng</button>
          <button type="button" data-guide-action="resume">Tiếp tục trực tiếp</button>
          <button type="button" data-guide-action="fullscreen">Toàn màn hình</button>
          <button type="button" data-guide-action="reset">Bắt đầu lại</button>
        </div>
      </div>
      <div class="webcam-guide-options">
        <label><input type="checkbox" data-guide-show-math> Công thức</label>
        <label><input type="checkbox" data-guide-show-explanation checked> Giải thích</label>
        <label><input type="checkbox" data-guide-show-notes> Lời thuyết trình</label>
        <span data-guide-status role="status"></span>
      </div>
    </section>`;

  const get = (name) => host.querySelector(`[data-guide-${name}]`);
  const button = (name) => get(`action="${name}"`);
  let current = -1;
  let playing = false;

  function syncOptions() {
    const active = current >= 0;
    const showMath = get('show-math').checked;
    const showExplanation = get('show-explanation').checked;
    lab.toggleAttribute('data-guide-math-hidden', active && !showMath);
    lab.toggleAttribute('data-guide-explanation-hidden', active && !showExplanation);
    get('formula').hidden = !showMath;
    get('instructions').hidden = !showExplanation;
    get('notes').hidden = !get('show-notes').checked;
  }

  function syncPlayButton() {
    const step = steps[current];
    button('play').hidden = step?.id !== 'matrix' && step?.id !== 'projection';
    button('play').textContent = playing ? 'Tạm dừng minh họa' : 'Phát minh họa';
  }

  function show(index) {
    if (index < 0 || index >= steps.length) return;
    current = index;
    const step = steps[current];
    lab.dataset.guideStep = step.id;
    get('count').textContent = `Bước ${index + 1}/${steps.length} · khoảng ${step.seconds} giây`;
    get('title').textContent = step.title;
    get('instructions').textContent = step.explanation;
    get('formula').textContent = step.math;
    get('notes').textContent = step.notes;
    get('progress').value = index + 1;
    button('previous').disabled = index === 0;
    button('next').textContent = index === steps.length - 1 ? 'Kết thúc' : 'Tiếp theo';
    button('freeze').hidden = step.stage !== 'detect';
    button('resume').hidden = step.stage !== 'detect';
    get('status').textContent = '';
    syncOptions();
    syncPlayButton();
    handlers.onStep?.(step);
    handlers.onPlayState?.(playing, step);
  }

  function start(reset = false) {
    playing = true;
    get('start').hidden = true;
    get('panel').hidden = false;
    if (reset) handlers.onReset?.();
    else handlers.onStart?.();
    show(0);
    button('next').focus();
  }

  function leave({notify = true, focus = true} = {}) {
    if (current < 0) return;
    if (notify) handlers.onPlayState?.(false, steps[current]);
    current = -1;
    playing = false;
    delete lab.dataset.guideStep;
    get('start').hidden = false;
    get('panel').hidden = true;
    syncOptions();
    if (doc.fullscreenElement === lab) void doc.exitFullscreen().catch(() => {});
    if (notify) handlers.onExit?.();
    if (focus) get('start').focus();
  }

  function forward() {
    if (current === steps.length - 1) leave();
    else show(current + 1);
  }

  function togglePlay() {
    if (button('play').hidden) return;
    playing = !playing;
    syncPlayButton();
    handlers.onPlayState?.(playing, steps[current]);
  }

  async function fullscreen() {
    try {
      if (doc.fullscreenElement === lab) await doc.exitFullscreen();
      else await lab.requestFullscreen();
    } catch {
      get('status').textContent = 'Bạn có thể dùng F11 để bật toàn màn hình.';
    }
  }

  function syncFullscreen() {
    button('fullscreen').textContent = doc.fullscreenElement === lab ? 'Thoát toàn màn hình' : 'Toàn màn hình';
  }

  function onClick(event) {
    if (event.target.closest('[data-guide-start]')) start();
    const action = event.target.closest('[data-guide-action]')?.dataset.guideAction;
    switch (action) {
      case 'previous': show(current - 1); break;
      case 'next': forward(); break;
      case 'play': togglePlay(); break;
      case 'fullscreen': void fullscreen(); break;
      case 'reset': start(true); break;
      case 'exit': leave(); break;
      case 'freeze': handlers.onFreeze?.(); break;
      case 'resume': handlers.onResume?.(); break;
    }
  }

  function onKey(event) {
    if (current < 0 || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.target?.closest?.('input, textarea, select, [contenteditable], [role="slider"]')) return;
    if (event.key === 'ArrowLeft') show(current - 1);
    else if (event.key === 'ArrowRight') forward();
    else if ((event.code === 'Space' || event.key === ' ') && !button('play').hidden
      && (!event.target?.closest?.('button, a, summary') || event.target?.matches?.('[data-guide-action="previous"], [data-guide-action="next"]'))) {
      if (!event.repeat) togglePlay();
    } else return;
    event.preventDefault();
  }

  host.addEventListener('click', onClick);
  host.addEventListener('change', syncOptions);
  doc.addEventListener('keydown', onKey);
  doc.addEventListener('fullscreenchange', syncFullscreen);

  return {
    get active() { return current >= 0; },
    get step() { return steps[current]; },
    get playing() { return playing; },
    exit() { leave({focus: false}); },
    dispose() {
      leave({notify: false, focus: false});
      host.removeEventListener('click', onClick);
      host.removeEventListener('change', syncOptions);
      doc.removeEventListener('keydown', onKey);
      doc.removeEventListener('fullscreenchange', syncFullscreen);
    },
  };
}
