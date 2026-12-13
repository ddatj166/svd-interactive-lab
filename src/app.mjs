// Thứ tự phần tử quyết định thứ tự hai bước trình chiếu.
const tabs = [
  {
    // id dùng trong URL, label trên thanh điều hướng và title trên trang.
    id: 'compression', label: 'Nén ảnh', title: 'Nén ảnh bằng SVD',
    // Giới thiệu sự đánh đổi giữa độ chi tiết và số hệ số lưu trữ.
    description: 'Giữ một số thành phần kỳ dị để dựng lại ảnh. So sánh chi tiết còn thấy được với số hệ số phải lưu.',
    // Dùng thẻ chỉ số dưới và trên để viết Aₖ = UₖΣₖVₖᵀ.
    formula: '<i>A<sub>k</sub></i><span>=</span><strong>U<sub>k</sub></strong><strong>Σ<sub>k</sub></strong><strong>V<sub>k</sub><sup>T</sup></strong>',
    // Gợi ý cho người trình bày khi thao tác với ảnh.
    demo: '90 giây · Dán ảnh hoặc chọn ảnh mẫu, đổi k qua hai mốc và đối chiếu chi tiết ảnh với số hệ số cần lưu.',
    // Chỉ tải giao diện nén ảnh khi cần rồi gọi hàm mountCompression.
    load: () => import('./compression/images.mjs?v=33'), mount: 'mountCompression',
  },
  {
    // Liên kết #webcam mở trực tiếp bước thứ hai.
    id: 'webcam', label: 'Webcam', title: 'Xóa nền webcam',
    // Giới thiệu quy trình thu nền, chiếu và tạo mặt nạ.
    description: 'Thu các khung hình nền ở góc máy cố định. Chiếu từng khung hình mới lên cơ sở nền rồi dùng phần dư để tạo mask.',
    // Chiếu x lên các cột của Uₖ rồi đổi về tọa độ điểm ảnh.
    formula: '<i>b</i><span>=</span><strong>U<sub>k</sub></strong><span>(</span><strong>U<sub>k</sub><sup>T</sup></strong><i>x</i><span>)</span>',
    // Gợi ý thử nghiệm trực tiếp trước người xem.
    demo: 'Mở mô phỏng, đóng băng khung rồi tăng k để so sánh phần dư.',
    // Để mô-đun webcam tải riêng khi người dùng chọn bước này.
    load: () => import('./webcam/webcam.mjs'), mount: 'mountWebcam',
  },
];

// Tra phần tử HTML theo id đã khai báo trong index.html.
const get = (id) => document.getElementById(id);
// Hai giao diện lần lượt sử dụng chung vùng này.
const experiment = get('experiment');
// Lưu liên kết theo đúng chỉ số của tab tương ứng.
const links = tabs.map((tab) => {
  // Dùng thẻ liên kết để hỗ trợ cả chuột lẫn bàn phím.
  const link = document.createElement('a');
  // Đổi phần hash để chuyển bước ngay trong trang.
  link.href = '#' + tab.id;
  // Gán nhãn dạng văn bản thuần.
  link.textContent = tab.label;
  // Chèn liên kết vào thanh điều hướng.
  get('tabs').append(link);
  // Giữ tham chiếu để cập nhật trạng thái khi chuyển bước.
  return link;
});
// Giá trị -1 biểu thị trang chưa mở bước nào.
let activeIndex = -1;
// Mỗi lần đổi tab tăng số phiên để bỏ qua kết quả tải cũ.
let version = 0;
// Hàm dừng camera, Worker và các sự kiện của tab đang chạy.
let cleanup;

// Đồng bộ thanh trình chiếu với nội dung hiện tại.
function updateDemo() {
  // Lấy dữ liệu của bước đã chọn.
  const current = tabs[activeIndex];
  // Bỏ qua nếu giao diện chưa có bước hợp lệ.
  if (!current) return;
  // Chỉ số mảng bắt đầu từ 0, số bước hiển thị bắt đầu từ 1.
  get('demo-step').textContent = `Bước ${activeIndex + 1}/${tabs.length} · ${current.label}`;
  // Đổi lời nhắc theo thao tác cần minh họa.
  get('demo-note').textContent = current.demo;
  // Khóa nút quay lại ở đầu bài.
  get('demo-prev').disabled = activeIndex === 0;
  // Khóa nút tiếp theo ở cuối bài.
  get('demo-next').disabled = activeIndex === tabs.length - 1;
}

// Hỗ trợ người dùng bàn phím bỏ qua thanh điều hướng.
document.querySelector('.skip-link').addEventListener('click', (event) => {
  // Giữ hash hiện tại để tránh vô tình chuyển về bước đầu.
  event.preventDefault();
  // Chuyển tiêu điểm vào nội dung chính.
  get('workspace').focus();
});

// Chuyển tab bất đồng bộ vì trình duyệt phải tải mô-đun tương ứng.
async function showTab() {
  // Tìm bước có id khớp với phần sau dấu #.
  const requestedIndex = tabs.findIndex((tab) => '#' + tab.id === location.hash);
  // Nếu findIndex trả -1, dùng bước nén ảnh ở vị trí 0.
  const index = Math.max(0, requestedIndex);
  // Sửa URL thiếu hash hoặc trỏ tới một tab đã bỏ.
  if (requestedIndex < 0) {
    // Thay địa chỉ hiện tại để nút Back không quay lại hash sai.
    history.replaceState(history.state, '', '#' + tabs[index].id);
  }
  // Giữ trạng thái thí nghiệm khi chọn lại chính tab đang mở.
  if (index === activeIndex) return;
  // Ghi nhớ lần chuyển tab này trước khi chờ tải mã.
  const localVersion = ++version;
  // Giải phóng tài nguyên của tab cũ nếu đã khởi tạo xong.
  cleanup?.();
  // Tránh gọi lại hàm dọn dẹp cũ trong lúc tải tab mới.
  cleanup = undefined;
  // Ghi nhận bước vừa chọn.
  activeIndex = index;
  // Dùng cùng một cấu hình cho nhãn, công thức và hàm khởi tạo.
  const tab = tabs[index];
  // Đánh dấu duy nhất liên kết của tab hiện tại.
  links.forEach((link, position) => {
    // Báo cho trình đọc màn hình biết bước đang mở.
    if (index === position) link.setAttribute('aria-current', 'page');
    // Xóa dấu chọn trên các liên kết còn lại.
    else link.removeAttribute('aria-current');
  });
  // Cuộn tối thiểu để liên kết được chọn nằm trong vùng nhìn thấy.
  links[index].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  // Cập nhật tiêu đề chính.
  get('page-title').textContent = tab.title;
  // Hiện mô tả của bước vừa chọn.
  get('page-description').textContent = tab.description;
  // Công thức HTML lấy từ hằng tabs ở đầu tệp.
  get('identity').innerHTML = tab.formula;
  // Cập nhật tên tab trên trình duyệt.
  document.title = `${tab.label} · SVD Interactive Lab`;
  // Đồng bộ số bước và hai nút chuyển trang.
  updateDemo();
  // Thông báo trong lúc chờ mô-đun sẵn sàng.
  experiment.innerHTML = '<p class="panel muted" role="status">Đang mở thí nghiệm…</p>';
  // Xử lý cả lỗi tải tệp lẫn lỗi dựng giao diện.
  try {
    // Nạp mô-đun gắn với bước đang mở.
    const mod = await tab.load();
    // Người dùng có thể đã chuyển bước trong thời gian chờ.
    if (localVersion !== version) return;
    // Xóa thông báo chờ trước khi gắn các điều khiển mới.
    experiment.replaceChildren();
    // Hàm khởi tạo trả về hàm dọn dẹp dùng khi rời tab.
    cleanup = mod[tab.mount](experiment);
  // Nếu tải hoặc khởi tạo thất bại, báo lỗi ngay trong vùng trình chiếu.
  } catch (error) {
    // Bỏ qua lỗi đến muộn từ tab đã đóng.
    if (localVersion !== version) return;
    // Giữ thông tin chi tiết trong bảng điều khiển của trình duyệt.
    console.error(error);
    // Thông báo cách tải lại cho người xem.
    experiment.innerHTML = '<p class="panel" role="alert">Không mở được thí nghiệm. Hãy tải lại trang từ địa chỉ localhost.</p>';
  }
  // Đưa phần giới thiệu của bước mới về đầu màn hình.
  window.scrollTo({ top: 0, behavior: 'instant' });
}

// Yêu cầu toàn màn hình trực tiếp từ thao tác bấm của người dùng.
get('fullscreen').addEventListener('click', async () => {
  // Trình duyệt có thể từ chối yêu cầu này.
  try {
    // Nếu đã phóng to, trả trang về cửa sổ thường.
    if (document.fullscreenElement) await document.exitFullscreen();
    // Ngược lại, phóng to cả tài liệu để giữ thanh chuyển bước.
    else await document.documentElement.requestFullscreen();
  // Đưa ra cách thay thế khi API bị chặn.
  } catch {
    // Gợi ý phím toàn màn hình của trình duyệt.
    get('fullscreen').textContent = 'Toàn màn hình (F11)';
  }
});
// Đồng bộ nút kể cả khi người dùng thoát bằng Escape.
document.addEventListener('fullscreenchange', () => {
  // Nhãn mô tả hành động của lần bấm tiếp theo.
  get('fullscreen').textContent = document.fullscreenElement ? 'Thoát toàn màn hình' : 'Toàn màn hình';
});
// Xử lý nút Quay lại.
get('demo-prev').addEventListener('click', () => {
  // Chỉ truy cập phần tử trước khi chỉ số còn hợp lệ.
  if (activeIndex > 0) location.hash = tabs[activeIndex - 1].id;
});
// Xử lý nút Tiếp theo.
get('demo-next').addEventListener('click', () => {
  // Đổi hash sang bước sau nếu chưa tới cuối bài.
  if (activeIndex < tabs.length - 1) location.hash = tabs[activeIndex + 1].id;
});
// Dùng chung cách xử lý cho nút bấm, liên kết và lịch sử trình duyệt.
window.addEventListener('hashchange', showTab);
// Xử lý khi rời tài liệu hoặc chuyển sang trang khác.
window.addEventListener('pagehide', (event) => {
  // Giữ trạng thái nếu trình duyệt đưa trang vào bộ nhớ quay lại.
  if (!event.persisted) cleanup?.();
});
// Mở bước tương ứng với URL ngay lần tải đầu.
showTab();
