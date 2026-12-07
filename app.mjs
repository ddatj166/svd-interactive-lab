const tabs = [
  {
    id: 'svd', label: 'Hiểu SVD', title: 'SVD hoạt động thế nào?',
    description: 'Theo dõi phép biến đổi của một ma trận, rồi dựng lại chính ma trận ấy từ các thành phần hạng 1.',
    formula: '<i>A</i><span>=</span><strong>U</strong><strong>Σ</strong><strong>V<sup>T</sup></strong>',
    demo: '90 giây · Chạy từng bước của ellipse, sau đó thử ví dụ 3 × 2 của sách với k = 1 và k = 2.',
    load: () => import('./theory.mjs?v=14'), mount: 'mountTheory',
  },
  {
    id: 'compression', label: 'Nén ảnh', title: 'Nén ảnh bằng SVD',
    description: 'Giữ một số thành phần kỳ dị để dựng lại ảnh. So sánh chi tiết còn thấy được với số hệ số phải lưu.',
    formula: '<i>A<sub>k</sub></i><span>=</span><strong>U<sub>k</sub></strong><strong>Σ<sub>k</sub></strong><strong>V<sub>k</sub><sup>T</sup></strong>',
    demo: '90 giây · Dán ảnh hoặc chọn ảnh mẫu, đổi k qua hai mốc và đối chiếu chi tiết ảnh với số hệ số cần lưu.',
    load: () => import('./images.mjs?v=20'), mount: 'mountCompression',
  },
  {
    id: 'webcam', label: 'Webcam', title: 'Xóa nền webcam',
    description: 'Thu các khung hình nền ở góc máy cố định. Chiếu từng khung hình mới lên cơ sở nền rồi dùng phần dư để tạo mask.',
    formula: '<i>b</i><span>=</span><strong>U<sub>k</sub></strong><span>(</span><strong>U<sub>k</sub><sup>T</sup></strong><i>x</i><span>)</span>',
    demo: 'Thu nền, thử đổi sáng rồi xem cách phần dư tạo mặt nạ.',
    load: () => import('./webcam.mjs?v=22'), mount: 'mountWebcam',
  },
];

const get = (id) => document.getElementById(id);
const experiment = get('experiment');
const links = tabs.map((tab) => {
  const link = document.createElement('a');
  link.href = '#' + tab.id;
  link.textContent = tab.label;
  get('tabs').append(link);
  return link;
});
let activeIndex = -1;
let version = 0;
let cleanup;
let presenting = true;
const firstTabIndex = () => presenting ? 1 : 0;

function updateDemo() {
  const current = tabs[activeIndex];
  if (!current) return;
  get('demo').hidden = !presenting;
  get('demo-step').textContent = `Bước ${activeIndex - firstTabIndex() + 1}/${tabs.length - firstTabIndex()} · ${current.label}`;
  get('demo-note').textContent = current.demo;
  get('demo-prev').disabled = activeIndex === firstTabIndex();
  get('demo-next').disabled = activeIndex === tabs.length - 1;
}

async function showTab() {
  const requestedIndex = tabs.findIndex((tab) => '#' + tab.id === location.hash);
  const index = Math.max(firstTabIndex(), requestedIndex);
  if (presenting && requestedIndex < firstTabIndex()) {
    history.replaceState(history.state, '', '#' + tabs[index].id);
  }
  if (index === activeIndex) return;
  const localVersion = ++version;
  cleanup?.();
  cleanup = undefined;
  activeIndex = index;
  const tab = tabs[index];
  links.forEach((link, position) => {
    if (index === position) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  links[index].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  get('page-title').textContent = tab.title;
  get('page-description').textContent = tab.description;
  get('identity').innerHTML = tab.formula;
  document.title = `${tab.label} · SVD Interactive Lab`;
  updateDemo();
  experiment.innerHTML = '<p class="panel muted" role="status">Đang mở thí nghiệm…</p>';
  try {
    const mod = await tab.load();
    if (localVersion !== version) return;
    experiment.replaceChildren();
    cleanup = mod[tab.mount](experiment, { isPresentation: () => presenting });
  } catch (error) {
    if (localVersion !== version) return;
    console.error(error);
    experiment.innerHTML = '<p class="panel" role="alert">Không mở được thí nghiệm. Hãy tải lại trang từ địa chỉ localhost.</p>';
  }
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function applyPresentationMode() {
  document.body.classList.toggle('presentation', presenting);
  get('present').setAttribute('aria-pressed', String(presenting));
  get('present').textContent = presenting ? 'Khám phá' : 'Trình chiếu';
  links[0].hidden = presenting;
  document.querySelector('.brand').href = '#' + tabs[firstTabIndex()].id;
  updateDemo();
}

get('present').addEventListener('click', () => {
  presenting = !presenting;
  applyPresentationMode();
  void showTab();
  window.dispatchEvent(new Event('svd:presentationchange'));
  window.dispatchEvent(new Event('resize'));
});
get('fullscreen').addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    get('fullscreen').textContent = 'Toàn màn hình (F11)';
  }
});
document.addEventListener('fullscreenchange', () => {
  get('fullscreen').textContent = document.fullscreenElement ? 'Thoát toàn màn hình' : 'Toàn màn hình';
});
get('demo-prev').addEventListener('click', () => {
  if (activeIndex > firstTabIndex()) location.hash = tabs[activeIndex - 1].id;
});
get('demo-next').addEventListener('click', () => {
  if (activeIndex < tabs.length - 1) location.hash = tabs[activeIndex + 1].id;
});
window.addEventListener('hashchange', showTab);
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) cleanup?.();
});
applyPresentationMode();
showTab();
