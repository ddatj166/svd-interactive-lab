// Cảnh được dựng theo thời gian, độc lập với hạng k đang chọn.
import { studyConfig, studyFrame, toVector } from './webcam-simulation.mjs';

const dimensions = new Intl.NumberFormat('vi-VN');
// Mức xám 8 bit nằm từ 0 đến 255, nên thanh ngưỡng dừng ở 255.
const maxResidualThreshold = 255;
// Mặc định học nền từ 30 khung hình trống. Webcam rải mẫu trong 5 giây.
const defaultSampleCount = 30;
const webcamCaptureDurationMs = 5_000;
// Giới hạn số cột của ma trận nền để kiểm soát chi phí phân rã.
const sampleLimits = { min: 2, max: 150 };
// Gắn tên trường, giới hạn và số mẫu mặc định vào ô nhập số.
const sampleInput = (key) => `<input type="number" data-${key} min="${sampleLimits.min}" max="${sampleLimits.max}" step="1" value="${defaultSampleCount}">`;
// Chia trục độ lớn phần dư thành 48 khoảng để đếm pixel.
const residualBins = 48;
// Mỗi mốc màu có dạng [độ lớn phần dư, đỏ, lục, lam].
const residualColors = [
  // Dùng tông xanh cho vùng ít khác nền, chuyển sang vàng khi sai khác tăng.
  [0, 28, 39, 92], [24, 54, 91, 171], [64, 231, 190, 42],
  // Dùng cam và đỏ cho vùng sai khác lớn.
  [128, 244, 110, 38], [255, 217, 39, 53],
];
// Tính trước màu của từng mức nguyên để tra nhanh khi xử lý từng khung.
const residualPalette = Array.from({ length: maxResidualThreshold + 1 }, (_, value) => {
  // Tìm mốc đầu tiên lớn hơn hoặc bằng mức cần tô.
  const upper = residualColors.findIndex(([limit]) => value <= limit);
  // Mức 0 lấy thẳng ba kênh màu của mốc đầu.
  if (upper === 0) return residualColors[0].slice(1);
  // Lấy đầu dưới của đoạn nội suy.
  const low = residualColors[upper - 1];
  // Lấy đầu trên của cùng đoạn.
  const high = residualColors[upper];
  // Quy đổi mức đang xét thành vị trí tương đối từ 0 đến 1 trong đoạn.
  const fraction = (value - low[0]) / (high[0] - low[0]);
  // Nội suy tuyến tính từng kênh RGB và làm tròn về số nguyên.
  return low.slice(1).map((channel, i) => Math.round(channel + fraction * (high[i + 1] - channel)));
});
// Chỉ số của mỗi mục cũng là mã bước dùng trên các nút và trong hàm vẽ.
const presentationSteps = [
  // Bước 0 giới thiệu các mẫu dùng để tìm cơ sở nền.
  { title: 'Học nền', explanation: 'Thu nhiều khung hình khi cảnh trống. SVD học các hướng dùng để tái tạo nền cho từng khung mới.' },
  // Bước 1 minh họa việc giữ lại pixel tiền cảnh bằng mặt nạ.
  { title: 'Tách vật thể', explanation: 'Lấy khung hiện tại trừ nền ước lượng. Chỉ giữ màu gốc của những pixel có độ lệch vượt ngưỡng. Phần còn lại được làm trong suốt.' },
];

// Khởi tạo một phiên webcam trong vùng hiển thị root. Hàm trả về thao tác dọn dẹp khi đổi tab.
export function mountWebcam(root) {
  // Các thuộc tính data-* liên kết điều khiển và canvas với mã xử lý phía dưới.
  root.innerHTML = `
    <div class="lab-grid webcam-lab" data-mirrored>
      <div class="content-stack webcam-workspace">
        <!-- Vùng trạng thái thông báo tiến độ thu nền và lỗi thiết bị. -->
        <div class="webcam-statusbar muted" role="status" data-status></div>
        <section class="panel webcam-quick" data-quick aria-label="Trình chiếu webcam rút gọn">
          <!-- Tạo một nút cho mỗi bước. Chỉ số trong data-quick-step xác định nội dung khi bấm. -->
          <nav class="webcam-quick-steps" aria-label="Các bước trình chiếu">
            ${presentationSteps.map(({ title }, i) => `<button type="button" data-quick-step="${i}">${i + 1}. ${title}</button>`).join('')}
          </nav>
          <!-- Lời giải thích thay đổi theo bước đang trình chiếu. -->
          <p class="webcam-quick-explanation" data-quick-explanation></p>
          <!-- Thanh công cụ chọn nguồn hình, thu mẫu và tạm giữ khung để so sánh. -->
          <div class="actions webcam-quick-toolbar">
            <button type="button" data-quick-sim>Chạy mô phỏng</button>
            <button type="button" data-quick-camera>Bật camera</button>
            <button type="button" data-quick-collect hidden>Thu nền trống</button>
            <button type="button" data-quick-freeze disabled>Đóng băng khung</button>
            <!-- Ô nhập quy định số cột của ma trận nền cho lần học tiếp theo. -->
            <label class="webcam-quick-samples" data-quick-sample-control hidden>Số khung thu nền ${sampleInput('quick-samples')}</label>
          </div>
          <div class="webcam-quick-adjustments">
            <!-- Ghép thanh chọn số hướng k với phổ σ để thấy những hướng đang dùng. -->
            <div class="webcam-quick-rank">
              <label for="webcam-quick-rank">Hạng nền <i>k</i>
                <small>Số hướng dùng để dựng nền SVD</small>
              </label>
              <output for="webcam-quick-rank" data-quick-rank-value>—</output>
              <input type="range" id="webcam-quick-rank" data-quick-rank min="0" max="0" step="1" value="0" disabled>
              <canvas class="webcam-quick-chart" data-quick-spectrum-chart width="420" height="112" role="img" aria-label="Phổ giá trị kỳ dị"></canvas>
              <small class="webcam-quick-chart-note">Tím là các hướng được giữ. Chiều cao cột theo căn bậc hai của σ.</small>
            </div>
            <!-- Đặt ngưỡng phân loại pixel cạnh biểu đồ tần số của độ lớn phần dư. -->
            <div class="webcam-quick-rank">
              <label for="webcam-quick-threshold">Ngưỡng phần dư
                <small>Chỉ giữ pixel có phần dư vượt ngưỡng</small>
              </label>
              <output for="webcam-quick-threshold" data-quick-threshold-value>24</output>
              <input type="range" id="webcam-quick-threshold" data-quick-threshold min="0" max="${maxResidualThreshold}" step="1" value="24" disabled>
              <canvas class="webcam-quick-chart" data-quick-histogram width="420" height="112" role="img" aria-label="Phân bố phần dư theo ngưỡng"></canvas>
              <small class="webcam-quick-chart-note">Vạch đỏ là ngưỡng. Cột tím đếm pixel vượt ngưỡng.</small>
            </div>
            <!-- Bật tùy chọn hiệu chỉnh sáng của Worker sau khi đã có mô hình nền. -->
            <label class="webcam-quick-stabilize">
              <input type="checkbox" data-quick-stabilize disabled> Ổn định sáng sau khi thu nền
            </label>
            <small class="webcam-quick-stabilize muted" data-quick-stabilize-note hidden>Tắt ổn định sáng để xem riêng tác động của ngưỡng lên mặt nạ.</small>
          </div>
          <!-- Hai ô đầu so sánh khung gốc với nền ước lượng hoặc mặt nạ. -->
          <div class="webcam-quick-frames">
            <figure class="webcam-figure"><figcaption>Khung hiện tại</figcaption><canvas data-quick-input role="img" aria-label="Khung đầu vào"></canvas></figure>
            <figure class="webcam-figure"><figcaption id="quick-svd-title">Nền SVD ước lượng</figcaption><canvas data-quick-svd role="img" aria-labelledby="quick-svd-title"></canvas></figure>
            <!-- Ở bước tách vật thể, tô màu phần dư và giữ màu gốc của pixel tiền cảnh. -->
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
          <!-- Dòng thông tin ghi lại số khung đã thu hoặc hướng dẫn trước khi thu. -->
          <p class="muted webcam-quick-detail" data-quick-detail></p>
        </section>
      </div>
    </div>`;

  // Tìm phần tử theo thuộc tính data-* trong riêng phiên webcam này.
  const get = (name) => root.querySelector(`[data-${name}]`);
  // Phần tử bao ngoài nhận cờ lật ngang khi dùng camera thật.
  const lab = root.querySelector('.webcam-lab');
  // Tạo thẻ video làm nguồn khung hình cho canvas.
  const video = document.createElement('video');
  // Tắt tiếng để có thể phát luồng mà không phát âm thanh.
  video.muted = true;
  // Giữ video trong trang trên thiết bị di động.
  video.playsInline = true;
  // Dùng CSS thu nhỏ video nguồn vì người xem quan sát qua canvas.
  video.className = 'webcam-video-source';
  // Trình đọc màn hình chỉ cần đọc các hình kết quả.
  video.setAttribute('aria-hidden', 'true');
  // Gắn video vào vùng webcam để quản lý cùng vòng đời với tab.
  lab.append(video);
  // Tạo vùng vẽ ngoài màn hình để cắt và thu nhỏ ảnh camera.
  const sourceCanvas = document.createElement('canvas');
  // Báo trước cho trình duyệt rằng mã sẽ thường xuyên đọc ngược dữ liệu pixel.
  const sourceContext = sourceCanvas.getContext('2d', { willReadFrequently: true });
  // Ô ảnh gốc giúp đối chiếu trực tiếp với kết quả.
  const quickInput = get('quick-input');
  // Ô thứ hai hiển thị nền ước lượng hoặc mặt nạ, tùy bước.
  const quickSvd = get('quick-svd');
  // Ô nhiệt đồ biểu diễn độ lớn sai khác với nền.
  const quickHeat = get('quick-heat');
  // Ô cuối giữ màu của vật thể và làm trong suốt vùng nền.
  const quickForeground = get('quick-foreground');
  // Biểu đồ thứ nhất cho biết các giá trị kỳ dị của nền.
  const quickSpectrumChart = get('quick-spectrum-chart');
  // Biểu đồ thứ hai đếm số pixel trong từng khoảng phần dư.
  const quickHistogram = get('quick-histogram');
  // Lấy bề mặt 2D để vẽ khung đầu vào.
  const quickInputContext = quickInput.getContext('2d');
  // Lấy bề mặt 2D để vẽ kết quả xám của phép chiếu hoặc mặt nạ.
  const quickSvdContext = quickSvd.getContext('2d');
  // Lấy bề mặt 2D để ghi các màu tra từ bảng phần dư.
  const quickHeatContext = quickHeat.getContext('2d');
  // Lấy bề mặt 2D để hiển thị ảnh có kênh trong suốt.
  const quickForegroundContext = quickForeground.getContext('2d');
  // Tái sử dụng một bộ đệm RGBA cho các lần vẽ kết quả.
  let quickPixels;
  // Bắt đầu ở bước học nền.
  let quickStep = 0;

  const { width, height } = studyConfig;
  // Nguồn hiện tại là camera, mô phỏng hoặc chưa có nguồn.
  let source;
  // Giữ luồng MediaStream để có thể tắt phần cứng khi rời trang.
  let stream;
  // Mỗi lần đổi nguồn tăng mã phiên để vô hiệu hóa các tác vụ cũ.
  let generation = 0;
  // Lưu mã lịch vẽ để hủy khi đóng nguồn.
  let raf;
  // Worker chạy phép phân rã và tách nền ngoài luồng giao diện.
  let worker;
  // Cấp số thứ tự riêng cho từng yêu cầu gửi sang Worker.
  let serial = 0;
  // Lưu yêu cầu đang xử lý để ghép đúng kết quả với khung gốc.
  let pending;
  // Trong lúc thu, mỗi phần tử là một cột của ma trận nền D.
  let captureFrames;
  // Giữ tập mẫu đã thu đủ để gửi đi học và hiển thị số mẫu.
  let frames;
  // Kết quả học chứa phổ kỳ dị và hạng số của D.
  let trained;
  // Ghi nhớ khung mới nhận để tính lại khi đổi thông số.
  let lastInput;
  // Giữ một khung cố định để so sánh nhiều k hoặc ngưỡng trên cùng ảnh.
  let frozen;
  // Lưu kết quả gần nhất để đổi cách hiển thị mà không phải học lại.
  let lastResult;
  // Cờ đánh dấu tham số đã đổi trong khi Worker còn bận.
  let dirty = false;
  // Cờ báo tab đã đóng để bỏ qua các phản hồi muộn.
  let disposed = false;
  // Cho phép xử lý khung đầu tiên ngay lập tức.
  let lastTick = -Infinity;
  // Nhớ thời điểm video để tránh lấy trùng cùng một khung.
  let lastMediaTime;
  // Đồng hồ mô phỏng chỉ chạy khi đang phát, kể cả sau khi đóng băng.
  let elapsed = 0;
  let previousTime;
  // Nhớ riêng lựa chọn ổn định sáng của camera khi đổi nguồn.
  let cameraStabilization = false;


  // Đổi chuỗi trong ô nhập thành số trước khi tính toán.
  const numeric = (name) => Number(get(name).value);
  // Khởi tạo số mẫu người dùng yêu cầu từ giá trị mặc định.
  let requestedSamples = defaultSampleCount;
  let captureStartedAt;
  // Đọc số mẫu mục tiêu tại thời điểm thu.
  const sampleCount = () => requestedSamples;
  // Lấy k đang chọn, tức số vectơ kỳ dị trái dùng để dựng nền.
  const currentRank = () => numeric('quick-rank');
  // Cập nhật đồng thời nội dung thông báo và kiểu hiển thị.
  const status = (message, state = '') => {
    // Ghi văn bản thuần vào thanh trạng thái.
    get('status').textContent = message;
    // CSS chọn màu theo trạng thái làm việc, đang chạy hoặc lỗi.
    get('status').dataset.state = state;
  };

  // Đồng bộ giao diện với nguồn hình, tiến độ học và khung đang xử lý.
  function updateControls() {
    // Đang chờ nếu còn thu mẫu hoặc đã gửi mẫu nhưng chưa nhận kết quả học.
    const waiting = Boolean(captureFrames || (frames && !trained));
    // Cho phép cùng một nút bật và dừng camera.
    get('quick-camera').textContent = source === 'camera' ? 'Dừng camera' : 'Bật camera';
    // Chỉ camera thật cần người dùng chủ động bấm thu nền trống.
    get('quick-collect').hidden = source !== 'camera';
    get('quick-sample-control').hidden = source !== 'camera';
    // Chỉ có thể giữ khung sau khi đã nhận kết quả tách nền.
    get('quick-freeze').disabled = !lastResult;
    // Nhãn cho biết bấm tiếp sẽ phát tiếp hay dừng hình.
    get('quick-freeze').textContent = frozen ? 'Tiếp tục trực tiếp' : 'Đóng băng khung';
    // Báo trạng thái nhấn của nút cho trình đọc màn hình.
    get('quick-freeze').setAttribute('aria-pressed', String(Boolean(frozen)));
    // Cần có dữ liệu video hiện tại và hoàn tất đợt học trước mới cho thu.
    get('quick-collect').disabled = video.readyState < 2 || waiting;
    // Đổi lời nhắc khi đã có mô hình nền để thay thế.
    get('quick-collect').textContent = trained ? 'Thu lại nền trống' : 'Thu nền trống';
    // Điều chỉnh thang hạng theo cơ sở vừa học.
    updateQuickRank();
    // Đồng bộ nhãn và độ dài thanh ngưỡng.
    updateQuickThreshold();
    // Hiệu chỉnh sáng cần mô hình nền làm tham chiếu.
    get('quick-stabilize').disabled = !trained;
    // Chỉ hiện gợi ý khi đang bật hiệu chỉnh trên mô hình đã học.
    get('quick-stabilize-note').hidden = !trained || !get('quick-stabilize').checked;
    if (source === 'simulation') {
      get('quick-detail').textContent = trained ? `Nền mô phỏng đã lưu · ${trained.cols} khung` : '';
    } else {
      const learned = captureFrames?.length ?? trained?.cols ?? sampleCount();
      get('quick-detail').textContent = trained
        ? `Đã thu ${learned} khung nền${learned === sampleCount() ? '' : ` · Lần thu tiếp theo dùng ${sampleCount()} khung`}`
        : waiting ? `Đang học nền · ${learned} / ${sampleCount()} khung`
          : 'Với camera, hãy bước ra khỏi khung hình trước khi bấm Thu nền trống.';
    }
  }

  // Điều chỉnh thanh k theo số hướng nền có ý nghĩa số học.
  function updateQuickRank() {
    // Lấy thanh hạng để cập nhật nhiều thuộc tính cùng lúc.
    const slider = get('quick-rank');
    // Khi chưa có SVD, chưa có hướng nào để chọn.
    const max = trained?.numericalRank ?? 0;
    // Chỉ dùng giá trị thanh trượt sau khi học xong.
    const k = trained ? currentRank() : 0;
    // Giới hạn k bằng hạng số của ma trận mẫu.
    slider.max = max;
    // Đưa k hiện tại lên thanh trượt.
    slider.value = k;
    // Khóa điều khiển khi cơ sở rỗng.
    slider.disabled = max === 0;
    // Tô phần thanh tương ứng tỉ lệ k trên hạng tối đa, tránh chia cho 0.
    slider.style.setProperty('--rank-progress', `${max ? 100 * k / max : 0}%`);
    // Hiển thị k và giới hạn bằng số để người xem dễ đối chiếu.
    get('quick-rank-value').value = trained ? `${k} / ${max}` : '—';
  }

  // Đồng bộ thanh ngưỡng với trạng thái học.
  function updateQuickThreshold() {
    // Đọc ngưỡng theo đơn vị mức xám.
    const threshold = numeric('quick-threshold');
    // Lấy điều khiển dùng để chọn ngưỡng.
    const slider = get('quick-threshold');
    // Khóa thanh cho đến khi có thể tính phần dư.
    slider.disabled = !trained;
    // Đổi mức 0–255 sang phần trăm chiều dài thanh.
    slider.style.setProperty('--rank-progress', `${100 * threshold / maxResidualThreshold}%`);
    // Ghi mức ngưỡng hiện tại bên cạnh thanh.
    get('quick-threshold-value').value = threshold;
  }

  // Áp dụng cùng một quy tắc cho giá trị từ kịch bản và người dùng.
  function setThreshold(value) {
    // Chặn giá trị trong khoảng từ 0 đến 255.
    const threshold = Math.min(maxResidualThreshold, Math.max(0, value));
    // Đặt ngưỡng mới vào ô điều khiển.
    get('quick-threshold').value = threshold;
    // Cập nhật nhãn và phần thanh đã tô.
    updateQuickThreshold();
  }

  // Xử lý thao tác kéo ngưỡng.
  function changeThreshold(event) {
    // Đọc giá trị số từ chính thanh vừa phát sự kiện.
    setThreshold(Number(event.currentTarget.value));
    // Cập nhật mặt nạ trên khung đang xem.
    reprocess();
  }

  // Xử lý thao tác bật hoặc tắt hiệu chỉnh sáng.
  function changeStabilization(event) {
    // Chỉ lưu lựa chọn lâu hơn cho camera thật.
    if (source === 'camera') cameraStabilization = event.currentTarget.checked;
    // Đổi trạng thái lời nhắc đi kèm.
    updateControls();
    // Tính lại kết quả để thấy ngay tác động lên khung hiện tại.
    reprocess();
  }

  // Hiển thị một giá trị xám cho mỗi pixel của nền hoặc mặt nạ.
  function paintQuick(context, values) {
    // Ghi trực tiếp vào bốn kênh của bộ đệm dùng chung.
    const data = quickPixels.data;
    // Cần tô đủ số pixel trên cả khung.
    const count = width * height;
    // Đi từ pixel đầu tới pixel cuối theo thứ tự dàn phẳng.
    for (let i = 0; i < count; i++) {
      // Tìm đầu bộ bốn byte RGBA.
      const offset = 4 * i;
      // Đặt kênh đỏ bằng mức xám.
      data[offset] = values[i];
      // Kênh lục nhận cùng cường độ.
      data[offset + 1] = values[i];
      // Kênh lam cũng bằng hai kênh kia để tạo màu trung tính.
      data[offset + 2] = values[i];
      // Cho mỗi pixel hiện hoàn toàn, kể cả vùng màu đen.
      data[offset + 3] = 255;
    }
    // Chép bộ đệm lên canvas đích tại góc trên bên trái.
    context.putImageData(quickPixels, 0, 0);
  }

  // Dùng mặt nạ nhị phân để giữ màu gốc của vật thể.
  function paintQuickForeground(context, image, mask) {
    // Mượn lại bộ đệm của khung trước.
    const pixels = quickPixels.data;
    // Chép cả bốn kênh từ ảnh gốc để khôi phục màu và độ đục.
    pixels.set(image.data);
    // Mỗi phần tử mặt nạ ứng với một pixel ảnh.
    for (let i = 0; i < mask.length; i++) {
      // Đặt alpha của pixel nền bằng 0, các pixel khác giữ nguyên.
      if (!mask[i]) pixels[4 * i + 3] = 0;
    }
    // Vẽ kết quả có nền trong suốt lên ô tiền cảnh.
    context.putImageData(quickPixels, 0, 0);
  }

  // Tạo nhiệt đồ từ độ lớn phần dư giữa khung phân tích và nền.
  function paintResidual(values) {
    // Tái sử dụng vùng nhớ RGBA cho nhiệt đồ.
    const pixels = quickPixels.data;
    // Tô một màu cho mỗi sai số điểm ảnh.
    for (let i = 0; i < values.length; i++) {
      // Lấy trị tuyệt đối, làm tròn và giới hạn ở màu cuối bảng.
      const color = residualPalette[Math.min(maxResidualThreshold, Math.round(Math.abs(values[i])))];
      // Chép ba kênh RGB vào đúng vị trí của pixel.
      pixels.set(color, 4 * i);
      // Khôi phục độ đục vì ảnh tách trước đó có pixel trong suốt.
      pixels[4 * i + 3] = 255;
    }
    // Ghi nhiệt đồ đã hoàn chỉnh lên canvas.
    quickHeatContext.putImageData(quickPixels, 0, 0);
  }

  // Vẽ các giá trị kỳ dị theo thứ tự giảm dần và đánh dấu k hướng đầu.
  function drawQuickSpectrum() {
    // Chọn canvas phổ của ma trận nền.
    const canvas = quickSpectrumChart;
    // Lấy ngữ cảnh đồ họa để vẽ cột.
    const context = canvas.getContext('2d');
    // Xóa phổ cũ kể cả khi chưa có mô hình mới.
    context.clearRect(0, 0, canvas.width, canvas.height);
    // Lấy dãy σ mà Worker trả về sau khi học.
    const sigma = trained?.spectrum;
    // Bỏ qua phổ trống hoặc toàn 0 để tránh chia cho 0.
    if (!sigma?.length || !sigma[0]) return;
    // Chia đều chiều ngang theo số giá trị kỳ dị.
    const bar = canvas.width / sigma.length;
    // Đọc số hướng cần tô đậm.
    const k = currentRank();
    // Mỗi giá trị kỳ dị tương ứng một cột.
    for (let i = 0; i < sigma.length; i++) {
      // Lấy căn tỉ lệ so với σ lớn nhất để các giá trị nhỏ dễ thấy hơn.
      const h = Math.sqrt(sigma[i] / sigma[0]) * (canvas.height - 5);
      // Các chỉ số từ 0 đến k−1 có màu tím, phần còn lại màu xám.
      context.fillStyle = i < k ? '#5b3c9b' : '#a39bb4';
      // Vẽ cột từ đáy lên, chừa khe giữa hai cột.
      context.fillRect(i * bar, canvas.height - h, Math.max(1, bar - 2), h);
    }
    // Mô tả số hướng đang dùng cho người đọc qua công cụ hỗ trợ.
    canvas.setAttribute('aria-label', `Phổ giá trị kỳ dị. Giữ ${k} hướng nền`);
  }

  // Đếm pixel theo độ lớn phần dư và tách riêng phần vượt ngưỡng.
  function drawQuickHistogram(result) {
    // Chọn canvas phân bố phần dư.
    const canvas = quickHistogram;
    // Lấy bề mặt để vẽ các cột và vạch ngưỡng.
    const context = canvas.getContext('2d');
    // Xóa phân bố của khung trước.
    context.clearRect(0, 0, canvas.width, canvas.height);
    // Mỗi phần tử đếm tổng số pixel trong một khoảng.
    const bins = new Uint32Array(residualBins);
    // Mảng thứ hai chỉ đếm pixel được giữ lại trong cùng khoảng.
    const above = new Uint32Array(residualBins);
    // Duyệt các sai số của khung đã xử lý.
    for (let i = 0; i < result.residual.length; i++) {
      // Chia trục 0–255 thành các khoảng đều, gom cả phần vượt thang vào khoảng cuối.
      const bin = Math.min(residualBins - 1, Math.floor(Math.abs(result.residual[i]) * residualBins / maxResidualThreshold));
      // Đếm pixel này vào tổng của khoảng.
      bins[bin]++;
      // Nếu mặt nạ giữ pixel, tăng thêm số đếm tiền cảnh.
      if (result.mask[i]) above[bin]++;
    }
    // Dùng số đếm lớn nhất làm chuẩn chiều cao, tối thiểu là 1 để tránh chia cho 0.
    const peak = Math.max(1, ...bins);
    // Dành 19 pixel dưới đáy cho nhãn trục.
    const bottom = canvas.height - 19;
    // Chia đều chiều ngang cho 48 cột.
    const bar = canvas.width / residualBins;
    // Duyệt các khoảng từ sai khác nhỏ đến lớn.
    for (let i = 0; i < bins.length; i++) {
      // Chiều cao toàn cột tỉ lệ với tổng số pixel trong khoảng.
      const h = bins[i] / peak * (bottom - 5);
      // Chiều cao phần tím dùng chung thang đo với toàn cột.
      const hot = above[i] / peak * (bottom - 5);
      // Chọn màu xám cho pixel nền.
      context.fillStyle = '#a39bb4';
      // Vẽ phần nền từ đáy đến chỗ tiếp giáp phần tím.
      context.fillRect(i * bar, bottom - h + hot, Math.max(1, bar - 2), h - hot);
      // Chọn màu tím cho pixel tiền cảnh.
      context.fillStyle = '#5b3c9b';
      // Chồng phần tiền cảnh lên phần xám để tổng chiều cao đúng bằng h.
      context.fillRect(i * bar, bottom - h, Math.max(1, bar - 2), hot);
    }
    // Đổi ngưỡng sang tọa độ ngang, lùi một pixel ở hai mép để thấy trọn nét.
    const cutoffX = Math.min(canvas.width - 1, Math.max(1, result.threshold / maxResidualThreshold * canvas.width));
    // Chọn màu đỏ cho vạch phân loại.
    context.strokeStyle = '#ba2835';
    // Dùng vạch dày hai pixel.
    context.lineWidth = 2;
    // Vẽ nét dài 5 pixel xen khoảng hở 3 pixel.
    context.setLineDash([5, 3]);
    // Tạo đường mới để không tô lại các đường trước.
    context.beginPath();
    // Bắt đầu ở mép trên tại đúng hoành độ ngưỡng.
    context.moveTo(cutoffX, 0);
    // Kéo thẳng xuống đáy vùng cột.
    context.lineTo(cutoffX, bottom);
    // Hiển thị đường vừa dựng.
    context.stroke();
    // Khôi phục nét liền cho lần vẽ sau.
    context.setLineDash([]);
    // Chọn màu chữ của trục.
    context.fillStyle = '#655b73';
    // Đặt cỡ chữ và phông hệ thống.
    context.font = '12px system-ui';
    // Ghi gốc trục phần dư ở mép trái.
    context.fillText('0', 0, canvas.height - 3);
    // Nhãn cuối nhắc rằng sai số từ 255 trở lên được gộp chung.
    context.fillText('≥255', canvas.width - 34, canvas.height - 3);
    // Đọc được cả ngưỡng và số pixel tiền cảnh qua nhãn hỗ trợ.
    canvas.setAttribute('aria-label', `Phân bố phần dư. Ngưỡng ${result.threshold}; ${result.metrics.svd.foregroundPixels} pixel vượt ngưỡng`);
  }

  // Vẽ mọi ô kết quả từ cùng một yêu cầu đã hoàn thành.
  function drawQuick(result) {
    // Hiện đúng ảnh gốc đi kèm kết quả dù luồng đã có khung mới hơn.
    quickInputContext.putImageData(result.rawImage, 0, 0);
    // Luôn đặt nền ước lượng bên cạnh ảnh gốc.
    paintQuick(quickSvdContext, result.estimate);
    const count = result.metrics.svd.foregroundPixels;
    // Thêm dấu phân cách hàng nghìn vào chú thích.
    const marked = `${dimensions.format(count)} pixel được đánh dấu`;
    // Mô phỏng luôn hiển thị cùng bốn ô để tiện đối chiếu.
    if (quickStep === 1 || source === 'simulation') {
      // Tô màu độ lớn sai khác để giải thích vùng nào nổi bật.
      paintResidual(result.residual);
      // Kết hợp ảnh màu và mặt nạ từ cùng khung.
      paintQuickForeground(quickForegroundContext, result.rawImage, result.mask);
      // Đặt số đếm ngay dưới vật thể đã tách.
      get('quick-foreground-count').textContent = marked;
    }
    // Cập nhật phân bố sai số theo khung vừa vẽ.
    drawQuickHistogram(result);
  }

  // Chuyển bước và chỉ thay nội dung cảnh khi người dùng chủ động chọn bước.
  function setQuickStep(index, { changeScene = false } = {}) {
    // Lưu mã bước để lần vẽ kế tiếp chọn đúng loại ảnh.
    quickStep = index;
    // Đưa phần giải thích của bước lên trang.
    get('quick-explanation').textContent = presentationSteps[index].explanation;
    // Camera chỉ cần hai ô trong lúc học nền.
    for (const panel of root.querySelectorAll('[data-quick-detection-only]')) panel.hidden = source !== 'simulation' && index === 0;
    // Xét từng nút điều hướng trong khu vực webcam.
    for (const button of root.querySelectorAll('[data-quick-step]')) {
      // Đánh dấu đúng nút đang chọn cho CSS và trình đọc màn hình.
      button.setAttribute('aria-pressed', String(Number(button.dataset.quickStep) === index));
    }
    // Khi đổi bước trên mô phỏng, phát lại cảnh từ đầu.
    if (changeScene && source === 'simulation') {
      // Thoát chế độ giữ khung để sự thay đổi xuất hiện trên ảnh.
      resumeLive();
      elapsed = 0;
      previousTime = undefined;
    }
    if (source === 'simulation' && index === 0) {
      get('quick-explanation').textContent = 'SVD đã học các hướng nền từ phòng trống. Mô phỏng dùng lại các hướng đã lưu.';
    }
    if (source === 'simulation' && index === 1) {
      get('quick-explanation').textContent = 'Khi nhân vật dừng giữa phòng, đóng băng khung rồi tăng k để xem từng vùng nền biến mất khỏi ảnh đã tách.';
    }
    // Ẩn hoặc hiện các điều khiển phù hợp bước mới.
    updateControls();
    // Tô lại các hướng đang sử dụng.
    drawQuickSpectrum();
    // Dùng ngay kết quả đã có trong lúc chờ khung mới.
    if (lastResult) drawQuick(lastResult);
  }

  // Đồng nhất độ phân giải tính toán và bộ đệm hiển thị.
  function resizeInput() {
    // Áp dụng cùng kích thước cho nguồn, nền, nhiệt đồ và vật thể.
    for (const canvas of [sourceCanvas, quickInput, quickSvd, quickHeat, quickForeground]) {
      // Số cột trên mỗi khung là 160.
      canvas.width = width;
      // Số hàng trên mỗi khung là 120.
      canvas.height = height;
    }
    // Cấp phát một ảnh RGBA để dùng chung cho các lần vẽ.
    quickPixels = quickSvdContext.createImageData(width, height);
  }

  // Xóa mô hình đã học nhưng vẫn cho phép thu lại trên nguồn hiện tại.
  function clearLearning() {
    // Dừng ngay phép tính và giải phóng cơ sở lưu trong Worker cũ.
    worker?.terminate();
    // Bỏ tham chiếu tới các yêu cầu, mẫu, mô hình và ảnh thuộc lần học trước.
    worker = pending = captureFrames = frames = trained = lastInput = frozen = lastResult = undefined;
    // Hủy yêu cầu tính lại của khung cũ.
    dirty = false;
    // Xóa các ảnh suy ra từ mô hình vừa bỏ.
    for (const context of [quickSvdContext, quickHeatContext, quickForegroundContext]) context.clearRect(0, 0, width, height);
    // Xóa cả biểu đồ sai số để tránh nhầm với mô hình mới.
    quickHistogram.getContext('2d').clearRect(0, 0, quickHistogram.width, quickHistogram.height);
    // Bỏ số đếm dưới mặt nạ.
    // Bỏ số đếm dưới vật thể.
    get('quick-foreground-count').textContent = '';
    // Xóa phổ vì lúc này chưa có giá trị kỳ dị.
    drawQuickSpectrum();
    // Khóa các nút phụ thuộc vào mô hình.
    updateControls();
  }

  // Dừng cả nguồn hình và các phép tính liên quan khi đổi nguồn hay rời tab.
  function releaseSource() {
    // Làm mất hiệu lực các tác vụ bất đồng bộ thuộc nguồn cũ.
    generation++;
    // Hủy lần vẽ tiếp theo đang được trình duyệt lên lịch.
    cancelAnimationFrame(raf);
    // Đánh dấu hiện không có nguồn phát.
    source = undefined;
    // Dừng phát video trước khi tháo luồng.
    video.pause();
    // Dừng từng track để trả lại camera cho máy.
    stream?.getTracks().forEach((track) => track.stop());
    // Giải phóng tham chiếu đến luồng đã dừng.
    stream = undefined;
    // Ngắt kết nối giữa thẻ video và MediaStream.
    video.srcObject = null;
    // Xóa địa chỉ nguồn dự phòng của thẻ video.
    video.removeAttribute('src');
    // Đưa bộ phát về trạng thái ban đầu.
    video.load();
    // Xóa dữ liệu nền và dừng Worker tương ứng.
    clearLearning();
    // Xóa ảnh đầu vào cuối cùng khi camera ngừng phát.
    quickInputContext.clearRect(0, 0, width, height);
  }

  // Đổi số hướng nền mà không cần phân rã lại ma trận mẫu.
  function setRank(requested) {
    // Giới hạn giá trị yêu cầu từ 0 đến số hướng mà mô hình cung cấp.
    get('quick-rank').value = Math.min(trained?.numericalRank ?? 1, Math.max(0, requested));
    // Cập nhật số k và độ dài thanh màu.
    updateQuickRank();
    // Tô lại đúng k cột đầu tiên trên biểu đồ phổ.
    drawQuickSpectrum();
    // Chiếu lại khung hiện tại trên cơ sở đã cắt hạng.
    reprocess();
  }

  // Tạo kênh làm việc với luồng nền chịu trách nhiệm tính SVD và tách ảnh.
  function initializeWorker() {
    // Tìm mô-đun Worker tương đối với tệp hiện tại, độc lập vị trí trang HTML.
    const current = new Worker(new URL('./webcam-worker.mjs?v=15', import.meta.url), { type: 'module' });
    // Ghi nhớ Worker đang hoạt động để nhận diện phản hồi cũ.
    worker = current;
    // Dùng chung một cách xử lý khi khởi chạy hoặc tính toán thất bại.
    const fail = (message) => {
      // Bỏ mô hình dở dang để lần thu sau có thể khởi động lại.
      clearLearning();
      // Đưa thông báo lỗi lên thanh trạng thái.
      status(message, 'error');
    };
    // Bắt lỗi thực thi của Worker, kể cả lỗi nạp mô-đun.
    current.onerror = () => {
      // Chỉ báo lỗi nếu Worker gây lỗi vẫn thuộc phiên hiện tại.
      if (worker === current) fail('Không khởi chạy được Worker SVD.');
    };
    // Mỗi phản hồi từ Worker có loại tác vụ và mã yêu cầu đi kèm.
    current.onmessage = ({ data }) => {
      // Bỏ phản hồi muộn sau khi đổi Worker hoặc rời tab.
      if (worker !== current || disposed) return;
      // Chỉ xử lý câu trả lời đúng mã đang chờ, bỏ dữ liệu chế độ xem riêng từng vectơ.
      if (data.kind === 'mode' || !pending || data.id !== pending.id) return;
      // Giữ tham số đã gửi để kết quả khớp với chính khung được xử lý.
      const request = pending;
      // Đánh dấu Worker sẵn sàng nhận yêu cầu tiếp theo.
      pending = undefined;
      // Nhận diện lỗi mà Worker chủ động gửi về.
      if (data.kind === 'error') {
        // Dọn trạng thái và hiện lý do cụ thể.
        fail(data.message);
        // Ngừng đọc gói lỗi như dữ liệu hình ảnh.
        return;
      }
      // Phân biệt kết quả học cơ sở với kết quả tách một khung.
      if (data.kind === 'learn' || data.kind === 'load-study') {
        // Lưu thông tin phổ và hạng của mô hình vừa học.
        trained = data;
        // Cho phép chọn tối đa bằng hạng số của ma trận nền.
        get('quick-rank').max = data.numericalRank;
        // Bắt đầu từ hướng có năng lượng lớn nhất.
        // Nếu nền có hạng thấp hơn, giảm k cho phù hợp.
        get('quick-rank').value = Math.min(data.numericalRank, 1);
        // Vẽ phổ lần đầu sau khi nhận các giá trị kỳ dị.
        drawQuickSpectrum();
        // Báo chuyển từ học nền sang chiếu từng khung.
        const saved = data.kind === 'load-study';
        status(saved ? 'Đang chạy mô phỏng với nền đã lưu.' : 'Đã học nền. Đang chiếu khung hình lên không gian nền SVD.', 'active');
        if (saved) schedule(generation);
        // Mở các điều khiển cần cơ sở SVD.
        updateControls();
        // Kết thúc xử lý gói học vì chưa có ảnh tách để vẽ.
        return;
      }
      // Ghép kết quả tách nền với thông tin đầu vào của cùng yêu cầu.
      lastResult = {
        // Giữ ảnh màu gốc và mặt nạ chuẩn nếu nguồn mô phỏng cung cấp.
        ...data, rawImage: request.sample.image, truth: request.sample.truth,
        // Lưu ngưỡng và hạng lúc gửi vì người dùng có thể đã kéo thanh trong lúc tính.
        threshold: request.threshold, rank: request.rank,
      };
      // Với khung đang giữ, chờ thông số mới nhất thay vì vẽ kết quả đã cũ.
      if (!dirty || !frozen) drawQuick(lastResult);
      // Đồng bộ các nút sau khi có kết quả.
      updateControls();
      // Gom nhiều lần kéo thanh lúc Worker bận thành một yêu cầu mới nhất.
      if (dirty && (frozen || lastInput)) sendFrame(frozen ?? lastInput);
    };
    // Cho phép hàm học gửi yêu cầu ngay sau khi khởi tạo Worker.
    return current;
  }

  // Kết thúc thu mẫu và yêu cầu phân rã ma trận D = [x₁ … xₜ].
  function learn() {
    // Giữ trọn danh sách vectơ nền đã thu, mỗi vectơ ứng với một khung.
    frames = captureFrames;
    // Ngừng nối khung mới vào ma trận mẫu.
    captureFrames = undefined;
    // Tạo mã riêng cho lượt học.
    const id = ++serial;
    // Đánh dấu đang chờ Worker trả về cơ sở.
    pending = { id };
    // Thông báo bắt đầu phần tính toán nặng.
    status('Đang phân rã SVD các khung nền…', 'working');
    // Giữ các nút liên quan ở trạng thái chờ.
    updateControls();
    // Gửi t cột xám, mỗi cột dài 160 × 120. Worker sẽ dựng D rồi gọi svd().
    (worker ?? initializeWorker()).postMessage({ id, kind: 'learn', frames, pixelCount: width * height, channels: 1 });
  }

  // Gửi một ảnh để ước lượng nền bằng phép chiếu lên k hướng đã học.
  function sendFrame(sample) {
    // Chỉ gửi khi đã có mô hình, có ảnh và Worker đang rảnh.
    if (!trained || pending || !sample || !worker) return;
    // Yêu cầu này đã mang các thay đổi tham số mới nhất.
    dirty = false;
    // Đặt mã để đối chiếu khi nhận kết quả.
    const id = ++serial;
    // Chụp lại số hướng dùng cho chính lần chiếu này.
    const rank = currentRank();
    // Lưu ngưỡng phân loại tiền cảnh cùng thời điểm.
    const threshold = numeric('quick-threshold');
    // Dàn ảnh màu thành một vectơ mức xám x.
    const frame = toVector(sample.image);
    // Giữ cả ảnh gốc để khôi phục màu khi nhận mặt nạ.
    pending = { id, sample, rank, threshold };
    // Chuyển tác vụ tách nền sang luồng tính toán.
    worker.postMessage({
      // Chỉ yêu cầu kết quả SVD và truyền lựa chọn hiệu chỉnh sáng hiện tại.
      id, kind: 'separate', frame, rank, threshold, compareMean: false, stabilize: get('quick-stabilize').checked,
    // Chuyển quyền sở hữu vùng nhớ của vectơ, tránh sao chép thêm 19.200 số.
    }, [frame.buffer]);
  }

  // Đề nghị tính lại sau khi thay hạng, ngưỡng hoặc tùy chọn ổn định sáng.
  function reprocess() {
    // Đợi học xong trước khi áp dụng tham số.
    if (!trained) return;
    // Nếu Worker bận, cờ này sẽ nhắc gửi lại lúc có phản hồi.
    dirty = true;
    // Ưu tiên ảnh đã giữ, nếu không thì dùng ảnh mới nhất.
    sendFrame(frozen ?? lastInput);
  }

  // Cố định một ảnh để so sánh các tham số trên cùng dữ liệu.
  function freezeFrame() {
    // Chỉ giữ khi đã có kết quả và khung chưa bị đóng băng.
    if (!lastResult || frozen) return;
    // Dùng ảnh gốc đúng với kết quả người xem đang thấy.
    frozen = { image: lastResult.rawImage, truth: lastResult.truth };
    // Hiển thị lại khung đã chọn, tránh lệch với khung camera vừa tới.
    quickInputContext.putImageData(frozen.image, 0, 0);
    // Tính lại trên chính ảnh cố định.
    reprocess();
    // Đổi nhãn nút thành thao tác phát tiếp.
    updateControls();
    // Nhắc người xem có thể điều chỉnh k và ngưỡng ngay cả khi dừng hình.
    status('Đã đóng băng khung hiện tại. Bạn có thể đổi k và ngưỡng.', 'active');
  }

  // Cho vòng xử lý tiếp tục nhận ảnh mới.
  function resumeLive() {
    // Nếu đang phát trực tiếp thì giữ nguyên trạng thái.
    if (!frozen) return;
    // Bỏ tham chiếu tới ảnh cố định để vòng vẽ lấy khung tiếp theo.
    frozen = undefined;
    // Cập nhật nút đóng băng.
    updateControls();
    // Báo đã trở lại chế độ trực tiếp.
    status('Đang phân tích trực tiếp.', 'active');
  }

  // Lấy một khung từ nguồn đang chọn rồi đưa vào nhánh thu nền hoặc nhánh tách vật.
  function emitFrame(now) {
    // Biến chung cho ảnh RGBA của cả hai loại nguồn.
    let image;
    // Chỉ cảnh mô phỏng mới có mặt nạ chuẩn để tham chiếu.
    let truth;
    if (source === 'simulation') {
      if (previousTime !== undefined) elapsed += (now - previousTime) / 1000;
      previousTime = now;
      const result = studyFrame(width, height, { elapsed, object: quickStep === 1 });
      // Bọc các byte RGBA thành ảnh mà canvas có thể hiển thị.
      image = new ImageData(result.data, width, height);
      // Giữ lại mặt nạ thật do bộ mô phỏng biết sẵn.
      truth = result.truth;
    // Với camera, cần cắt ảnh về cùng tỉ lệ trước khi đổi kích thước.
    } else {
      // Đọc chiều ngang thực tế của video.
      const w = video.videoWidth;
      // Đọc chiều cao thực tế của video.
      const h = video.videoHeight;
      // Lấy bề rộng lớn nhất của khung 4:3 nằm trong ảnh nguồn.
      const cropW = Math.min(w, h * 4 / 3);
      // Tìm chiều cao tương ứng, tránh kéo méo đối tượng.
      const cropH = Math.min(h, w * 3 / 4);
      // Cắt chính giữa video rồi thu nhỏ vào canvas tạm 160 × 120.
      sourceContext.drawImage(video, (w - cropW) / 2, (h - cropH) / 2, cropW, cropH, 0, 0, width, height);
      // Đọc lại ảnh RGBA để vẽ hoặc chuyển thành vectơ.
      image = sourceContext.getImageData(0, 0, width, height);
    }
    // Hiện khung nguồn ngay trong lúc đang học nền.
    quickInputContext.putImageData(image, 0, 0);
    // Nếu danh sách thu mẫu còn hoạt động, ảnh này thuộc tập học.
    if (captureFrames) {
      if (captureFrames.length === 0) captureStartedAt = now;
      const sampleInterval = webcamCaptureDurationMs / (sampleCount() - 1);
      if (now - captureStartedAt < captureFrames.length * sampleInterval) return;
      // Nối vectơ điểm ảnh làm cột tiếp theo của D.
      captureFrames.push(toVector(image));
      // Khi đủ số cột, chuyển sang tính SVD.
      if (captureFrames.length === sampleCount()) learn();
      // Khi còn thiếu, cập nhật bộ đếm số khung.
      else updateControls();
    // Ngoài quá trình thu, ảnh mới là dữ liệu cần tách.
    } else {
      // Giữ lại ảnh gần nhất để xử lý lại khi người dùng thay đổi tham số.
      lastInput = { image, truth };
      // Gửi ảnh nếu mô hình đã sẵn sàng.
      sendFrame(lastInput);
    }
  }

  // Lên lịch xử lý khung theo nhịp vẽ của trình duyệt, mỗi nguồn có mã phiên riêng.
  function schedule(token) {
    // Nhận thời gian tính bằng mili giây và lưu mã để có thể hủy.
    raf = requestAnimationFrame((now) => {
      // Dừng hẳn vòng lặp nếu tab đóng, nguồn đã đổi hoặc bị ngắt.
      if (disposed || generation !== token || !source) return;
      // Đặt lịch trước để lần vẽ sau vẫn chạy khi khung này bị bỏ qua.
      schedule(token);
      // Giới hạn gần 15 khung/giây với dung sai 4 ms, bỏ qua khi đang giữ ảnh.
      if (frozen || now - lastTick < 1000 / 15 - 4) return;
      // Kiểm tra trạng thái giải mã riêng cho video camera.
      if (source !== 'simulation') {
        // Bỏ qua khi video tạm dừng, chưa có dữ liệu hoặc vẫn là khung đã đọc.
        if (video.paused || video.readyState < 2 || video.currentTime === lastMediaTime) return;
        // Ghi nhớ dấu thời gian để lần sau phát hiện ảnh trùng.
        lastMediaTime = video.currentTime;
      }
      // Khi đang tách, bỏ qua khung nếu Worker bận để tránh tích lũy độ trễ.
      if (!captureFrames && pending) return;
      // Ghi thời điểm bắt đầu của khung được nhận.
      lastTick = now;
      // Lấy ảnh và xử lý theo giai đoạn hiện tại.
      emitFrame(now);
    });
  }

  // Bắt đầu một đợt thu nền mới trên nguồn đang mở.
  function startCapture() {
    // Chặn thao tác nếu chưa có nguồn hoặc camera chưa xuất được ảnh.
    if (source !== 'camera' || video.readyState < 2) return;
    // Dừng tính trên mẫu cũ trước khi thu lại.
    clearLearning();
    // Mảng rỗng báo cho vòng phát biết cần tích lũy các cột nền.
    captureFrames = [];
    // Cho phép thu khung đầu ngay ở nhịp vẽ kế tiếp.
    lastTick = -Infinity;
    // Thông báo chuyển sang trạng thái đang thu.
    status('Đang thu các khung hình nền…', 'working');
    // Hiển thị tiến độ ban đầu và khóa thao tác trùng.
    updateControls();
  }

  // Nạp cơ sở đã tính trước rồi mới khởi động vòng phát.
  function startQuickSimulation() {
    // Ngắt nguồn trước, kể cả camera thật nếu đang mở.
    releaseSource();
    setThreshold(18);
    // Giữ hướng tự nhiên của cảnh tổng hợp.
    lab.toggleAttribute('data-mirrored', false);
    // Mặc định tắt hiệu chỉnh sáng để thấy riêng tác động của phép chiếu.
    get('quick-stabilize').checked = false;
    // Chọn nhánh sinh ảnh trong vòng xử lý.
    source = 'simulation';
    setQuickStep(1);
    elapsed = 0;
    previousTime = undefined;
    lastTick = -Infinity;
    const id = ++serial;
    pending = { id };
    status('Đang nạp nền mô phỏng đã lưu…', 'working');
    initializeWorker().postMessage({ id, kind: 'load-study', width, height });
  }

  // Xin quyền sử dụng camera và nhận luồng video bất đồng bộ.
  async function startCamera() {
    // Dừng mô phỏng hoặc camera cũ trước khi yêu cầu luồng khác.
    releaseSource();
    // Ghi nhận lựa chọn camera trong thời gian chờ cấp quyền.
    source = 'camera';
    setQuickStep(quickStep);
    // Dùng CSS lật ngang các ô ảnh như khi nhìn gương.
    lab.toggleAttribute('data-mirrored', true);
    // Khôi phục tùy chọn ổn định sáng từ lần dùng camera trước.
    get('quick-stabilize').checked = cameraStabilization;
    // Giữ mã phiên để kiểm tra sau từng lần chờ bất đồng bộ.
    const token = generation;
    // Giải thích vì sao chưa có ảnh khi trình duyệt đang xin quyền.
    status('Đang chờ quyền camera…', 'working');
    // Xử lý chung các lỗi mở thiết bị và phát luồng.
    try {
      // Kiểm tra khả năng truy cập camera trong ngữ cảnh hiện tại.
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera cần localhost hoặc HTTPS.');
      // Chỉ yêu cầu hình ảnh, không thu âm thanh.
      const active = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
      // Trong khi chờ cấp quyền, người dùng có thể đã đổi tab hoặc nguồn.
      if (token !== generation || disposed) {
        // Đóng ngay luồng vừa nhận nếu phiên đó không còn hiệu lực.
        active.getTracks().forEach((track) => track.stop());
        // Ngăn luồng cũ ghi đè lên nguồn mới.
        return;
      }
      // Lưu luồng để có thể dừng mọi track khi rời tab.
      stream = active;
      // Nối luồng camera với phần tử video làm nguồn hình.
      video.srcObject = stream;
      // Theo dõi trường hợp thiết bị bị ngắt khi đang sử dụng.
      for (const track of stream.getVideoTracks()) track.addEventListener('ended', () => {
        // Bỏ qua sự kiện đến từ phiên đã kết thúc.
        if (generation !== token || disposed) return;
        // Dừng vòng vẽ và bỏ mô hình của camera đã ngắt.
        releaseSource();
        // Cho người xem biết có thể chuyển sang mô phỏng.
        status('Camera đã ngắt. Hãy mở lại hoặc dùng mô phỏng.', 'error');
      // Mỗi track chỉ cần xử lý sự kiện kết thúc một lần.
      }, { once: true });
      // Đợi trình duyệt bắt đầu phát video.
      await video.play();
      // Kiểm tra lại mã phiên sau khi chờ phát.
      if (token !== generation || disposed) return;
      // Cho phép nhận khung đầu tiên dù thời gian trùng với video trước.
      lastMediaTime = undefined;
      // Bỏ giới hạn thời gian của phiên xử lý trước.
      lastTick = -Infinity;
      // Nhắc người dùng để trống cảnh trước khi bấm thu.
      status('Camera đã mở. Hãy bước ra khỏi khung hình rồi thu nền.', 'active');
      // Mở nút thu nếu video đã có dữ liệu.
      updateControls();
      // Bắt đầu vòng đọc camera bằng mã đã kiểm tra.
      schedule(token);
    // Đón lỗi cấp quyền, thiếu thiết bị hoặc không phát được luồng.
    } catch (error) {
      // Tránh báo lỗi của nguồn cũ lên giao diện đang chạy.
      if (token !== generation || disposed) return;
      // Tra lời giải thích tiếng Việt theo tên lỗi của trình duyệt.
      const reason = ({
        // Phân biệt trường hợp bị từ chối quyền với không có thiết bị.
        NotAllowedError: 'Quyền camera bị từ chối.', NotFoundError: 'Không tìm thấy camera.',
        // Báo riêng lỗi phần cứng hoặc luồng không đọc được.
        NotReadableError: 'Không đọc được camera.',
      // Giữ thông báo gốc khi gặp tên lỗi chưa liệt kê.
      })[error.name] ?? error.message;
      // Dọn cả trường hợp đã mở được camera nhưng phát video thất bại.
      releaseSource();
      // Đưa lý do và cách tiếp tục bằng mô phỏng lên trang.
      status(`${reason} Bạn có thể dùng mô phỏng.`, 'error');
    }
  }

  // Kiểm tra và áp dụng số khung nền do người dùng nhập.
  function changeSampleCount(event) {
    // Đọc số trực tiếp từ ô nhập, ô trống sẽ cho NaN.
    const value = event.currentTarget.valueAsNumber;
    // Chỉ chấp nhận giá trị hữu hạn.
    const next = Number.isFinite(value)
      // Làm tròn thành số khung nguyên và chặn trong khoảng giới hạn của ô nhập.
      ? Math.min(sampleLimits.max, Math.max(sampleLimits.min, Math.round(value)))
      // Nếu nhập lỗi, dùng lại số lượng hợp lệ trước đó.
      : requestedSamples;
    // Hiện chính xác giá trị sau khi chuẩn hóa.
    get('quick-samples').value = next;
    // Không làm gián đoạn đợt học nếu số mẫu thực tế không đổi.
    if (next === requestedSamples) return;
    // Ghi nhận số cột mục tiêu cho lần thu.
    requestedSamples = next;
    // Học lại nếu camera còn đang thu hoặc phân rã.
    if (source === 'camera' && (captureFrames || (frames && !trained))) startCapture();
    // Nếu camera đã học xong, giữ mô hình cho tới lúc bấm thu lại.
    else updateControls();
  }

  // Gắn thao tác điều hướng cho mỗi nút bước của trình chiếu.
  for (const button of root.querySelectorAll('[data-quick-step]')) {
    // Đọc mã bước từ nút và cho phép thay đổi cảnh tương ứng.
    button.addEventListener('click', () => setQuickStep(Number(button.dataset.quickStep), { changeScene: true }));
  }
  // Nút mô phỏng phát lại cảnh với cơ sở đã lưu.
  get('quick-sim').addEventListener('click', startQuickSimulation);
  // Nút camera thực hiện cả mở và đóng tùy nguồn hiện tại.
  get('quick-camera').addEventListener('click', () => {
    // Khởi động bất đồng bộ, lỗi được xử lý trong startCamera.
    if (source !== 'camera') void startCamera();
    // Nếu đang dùng camera, lần bấm này có nghĩa là dừng.
    else {
      // Trả lại thiết bị và hủy tác vụ tính toán còn chạy.
      releaseSource();
      // Gợi ý tiếp tục trình chiếu bằng cảnh tổng hợp.
      status('Camera đã dừng. Bạn có thể chạy mô phỏng.');
    }
  });
  // Thu cảnh trống sau khi người dùng đã ra khỏi khung hình.
  get('quick-collect').addEventListener('click', startCapture);
  // Chuyển giữa giữ khung và phát trực tiếp.
  get('quick-freeze').addEventListener('click', () => frozen ? resumeLive() : freezeFrame());
  // Khi kéo k, cập nhật số hướng và tính lại phép chiếu.
  get('quick-rank').addEventListener('input', () => setRank(numeric('quick-rank')));
  // Khi kéo ngưỡng, cập nhật mặt nạ theo mức mới.
  get('quick-threshold').addEventListener('input', changeThreshold);
  // Khi đổi trạng thái ô chọn, áp dụng hoặc bỏ hiệu chỉnh sáng.
  get('quick-stabilize').addEventListener('change', changeStabilization);
  // Chỉ đổi số mẫu sau khi người dùng xác nhận giá trị nhập.
  get('quick-samples').addEventListener('change', changeSampleCount);
  // Chuẩn bị kích thước và bộ đệm trước lần vẽ đầu tiên.
  resizeInput();
  // Tự chạy trình chiếu mô phỏng mà chưa cần xin quyền camera.
  startQuickSimulation();
  // Trả cho bộ điều hướng một hàm để gọi khi rời tab webcam.
  return () => {
    // Đánh dấu phiên đã đóng trước khi dừng các tác vụ đang chờ.
    disposed = true;
    // Tắt camera, hủy lịch vẽ và giải phóng Worker.
    releaseSource();
  };
}
