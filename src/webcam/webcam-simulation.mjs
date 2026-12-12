import { roomFrame } from './room.mjs';

export const studyConfig = { width: 160, height: 120, samples: 30 };

// Chuyển ảnh thành một vectơ cột x theo thứ tự pixel từ trái qua phải, trên xuống dưới.
export function toVector(image) {
  // ImageData lưu bốn byte R, G, B, A liên tiếp cho mỗi pixel.
  const data = image.data;
  // Chia cho bốn để lấy số pixel, tức số hàng trong một cột dữ liệu.
  const size = data.length / 4;
  // Dùng số thực 64 bit để giữ độ chính xác khi chiếu lên cơ sở nền.
  const frame = new Float64Array(size);
  // Duyệt mỗi pixel đúng một lần.
  for (let i = 0; i < size; i++) {
    // Tìm vị trí byte đỏ của pixel i.
    const offset = 4 * i;
    // Tính mức xám theo trọng số RGB, bỏ qua kênh trong suốt.
    frame[i] = .2126 * data[offset] + .7152 * data[offset + 1] + .0722 * data[offset + 2];
  }
  // Trả về 19.200 giá trị khi khung có kích thước 160 × 120.
  return frame;
}

// Học một chu kỳ trọn vẹn, bỏ điểm cuối vì trùng với mẫu đầu.
// Khi phát, người đi qua phòng trong 10 giây, dừng ở giữa trong 2 giây.
// Các nguồn sáng vẫn biến thiên trong lúc người dừng.
export function studyFrame(width, height, { sample, samples = studyConfig.samples, elapsed = 0, object = true } = {}) {
  const training = Number.isInteger(sample);
  const time = elapsed % 10;
  // Chậm lại quanh thời điểm ba nguồn sáng cùng đạt biên độ lớn.
  // Mẫu học vẫn cách đều theo pha, độc lập với tốc độ phát lại.
  const angle = 2 * Math.PI * time / 5;
  // Pha 3π/2 cũng là một mẫu nền trống để đối chiếu khi người đứng giữa phòng.
  const phase = training ? 2 * Math.PI * (sample / samples + 0.75) : angle - 0.85 * Math.cos(angle);
  let personX = null;
  if (!training && object) {
    const beforeStop = Math.min(0, time - 2.75);
    const afterStop = Math.max(0, time - 4.75);
    personX = 0.48 + 0.22 * beforeStop + 0.14 * afterStop;
  }

  return roomFrame(width, height, { phase, personX });
}

// Giá trị chung khi kịch bản chỉ khai báo một phần tham số.
const baseControls = {
  // global là phần trăm thay đổi độ sáng, còn các nguồn cục bộ cộng trực tiếp vào RGB.
  global: 0, left: 0, right: 0, local: 0, noise: 0,
  // Tâm và kích thước tính theo phần trăm, đối tượng ban đầu được ẩn.
  x: 53, y: 47, size: 24, color: '#eea32c', object: false,
};

// Các cảnh đối chứng dùng để kiểm tra riêng từng loại biến thiên.
export const simulationPresets = [
  {
    // Cảnh đối chứng có một nền cố định để đo số điểm bị nhận nhầm.
    id: 'static', label: 'Nền tĩnh', rank: 1, threshold: 18,
    goal: 'Kiểm tra cảnh trống khi ánh sáng ổn định.',
    formula: 'x = μ,  ‖x − μ‖ ≈ 0',
    description: 'Cảnh đang trống, ánh sáng giữ nguyên. Quan sát phần dư và mặt nạ của SVD.',
  },
  {
    // Khi chỉ nhân toàn ảnh với một hệ số, các cột nền lý tưởng cùng phương.
    id: 'global', label: 'Độ sáng toàn cảnh', rank: 1, threshold: 18,
    // Khung đối chứng sáng hơn nền ban đầu 35%.
    controls: {global: 35},
    goal: 'Đo số điểm báo nhầm khi cùng một cảnh sáng lên.',
    formula: 'x ≈ αb,  x̂ = u₁(u₁ᵀx)',
    description: 'Các mẫu nền được thu ở nhiều mức sáng toàn cảnh. Hãy kéo độ sáng để quan sát phần dư sau phép chiếu.',
  },
  {
    // Bốn hướng dự kiến gồm nền gốc và ba vùng sáng độc lập.
    id: 'local', label: 'Ánh sáng cục bộ', rank: 4, threshold: 14,
    // Làm sáng phía trái và vùng giữa, đồng thời giảm sáng bên phải.
    controls: {left: 38, right: -22, local: 35},
    goal: 'Thử từng nguồn sáng và so sánh các hạng nền.',
    formula: 'x̂ = Σᵢ₌₁ᵏ cᵢuᵢ',
    description: 'Khi thu nền, đèn trái, đèn phải và vùng sáng trên tường thay đổi độc lập. So sánh k = 1 với k = 4.',
  },
  {
    // Kiểm tra mặt nạ khi chỉ có đối tượng thay đổi.
    id: 'foreground', label: 'Vật thể xuất hiện', rank: 1, threshold: 18,
    // Chỉ thêm hình người sau khi hoàn tất thu nền.
    controls: {object: true},
    goal: 'Xác định vùng vật thể xuất hiện trước nền đã học.',
    formula: 'mask(p) = 1 khi d(p) > τ',
    description: 'Các mẫu nền không có vật thể. Bật, tắt hoặc dịch chuyển vật thể để xem mặt nạ phản ứng.',
  },
  {
    // Cố định khung thử để so sánh nhiều giá trị k trên cùng dữ liệu.
    id: 'rank', label: 'So sánh hạng k', rank: 1, threshold: 14, freeze: true,
    // Trộn tín hiệu tiền cảnh với ba nguồn sáng để thử tăng hạng.
    controls: {object: true, left: 35, right: -30, local: 35},
    goal: 'Đối chiếu các phần dư trên cùng một khung hình.',
    formula: 'rₖ = x − Uₖ(Uₖᵀx)',
    description: 'Giữ một khung hình có cả thay đổi ánh sáng và vật thể. Thử các giá trị k trên cùng khung hình.',
  },
  {
    // Hai màu gần bằng độ chói có thể khó phân biệt khi chuyển sang ảnh xám.
    id: 'rgb', label: 'Cùng độ xám, khác màu', rank: 1, threshold: 18,
    // Đặt đối tượng nâu lên vùng bảng xanh ở giữa khung.
    controls: {object: true, x: 53, y: 46, size: 21, color: '#a45a2d'},
    goal: 'Kiểm tra điều gì xảy ra khi bỏ thông tin màu.',
    formula: 'Y = 0,2126R + 0,7152G + 0,0722B',
    description: 'Vật thể nâu và bảng xanh có độ chói gần bằng nhau. Chuyển giữa ảnh xám và RGB để thấy thông tin màu giúp tách vật thể.',
  },
  {
    // Dịch góc nhìn sau khi học để kiểm tra độ nhạy tại các đường biên.
    id: 'movement', label: 'Camera dịch chuyển', rank: 1, threshold: 18,
    goal: 'Nhận ra các viền báo nhầm khi camera đổi vị trí.',
    formula: 'd(p) = khoảng cách giữa x(p) và b(p)',
    description: 'Khung hiện tại lệch góc nhìn so với các khung nền. Viền đồ vật có thể bị nhận nhầm là tiền cảnh dù cảnh trống.',
  },
  {
    // Dải sáng mới dùng để thử giới hạn biểu diễn của cơ sở nền.
    id: 'unseen', label: 'Ánh sáng chưa từng thu', rank: 4, threshold: 14,
    goal: 'Kiểm tra giới hạn trước một kiểu thay đổi mới.',
    formula: 'r = x − Uₖ(Uₖᵀx)',
    description: 'Một dải sáng chéo xuất hiện sau khi thu nền. Các biến thiên đã học có thể không biểu diễn được dải sáng mới.',
  },
// Mỗi kịch bản nhận một bản sao độc lập, tham số riêng ghi đè mặc định.
].map(preset => ({...preset, controls: {...baseControls, ...preset.controls}}));

// Bảng màu RGB của phòng mô phỏng. Mỗi kênh nằm trong khoảng 0 đến 255.
const colors = {
  // Các mảng lớn của phòng và màu đường ghép sàn.
  ceiling: [84, 91, 104], wall: [117, 128, 147], floor: [92, 76, 69], seam: [69, 57, 54],
  // Chân tường, khung và kính cửa sổ.
  skirting: [63, 71, 84], windowFrame: [58, 76, 86], glass: [143, 169, 186],
  // Kính phía dưới, bệ cửa và khung bảng.
  glassLower: [117, 150, 163], windowSill: [161, 163, 167], boardFrame: [51, 66, 87],
  // Mặt bảng cùng các bộ phận của tủ.
  board: [80, 102, 158], cabinet: [97, 82, 73], drawer: [77, 66, 61], handle: [149, 136, 117],
  // Chân đèn, chụp đèn và mặt bàn.
  lampBase: [61, 63, 75], lampShade: [175, 149, 112], table: [142, 109, 81],
  // Chân bàn và bóng đổ trên sàn.
  tableLeg: [75, 63, 64], shadow: [75, 64, 64],
};

// Xác định màu một điểm theo tọa độ chuẩn hóa, gốc ở góc trên trái. Vùng khớp trước được ưu tiên.
function roomColor(x, y) {
  // Dành 10% phía trên làm trần.
  if (y < 0.1) return colors.ceiling;
  // Vẽ bóng sát đáy tủ trước khi xét phần sàn.
  if (y > 0.89 && x > 0.67 && x < 0.92 && y < 0.925) return colors.shadow;
  // Giới hạn hình chữ nhật của tủ ở bên phải.
  if (x > 0.72 && x < 0.93 && y > 0.71 && y < 0.89) {
    // Hai dải ngang ngắn tạo tay nắm ngăn kéo.
    if ((x > 0.79 && x < 0.85) && (Math.abs(y - 0.755) < 0.01 || Math.abs(y - 0.82) < 0.01)) return colors.handle;
    // Dùng đường kẻ và cạnh đáy để phân biệt các ngăn.
    if (Math.abs(y - 0.79) < 0.008 || y > 0.865) return colors.drawer;
    // Các điểm còn lại trong tủ thuộc mặt gỗ.
    return colors.cabinet;
  }
  // Thân đèn là dải dọc hẹp ngay trên tủ.
  if (x > 0.81 && x < 0.83 && y > 0.57 && y < 0.71) return colors.lampBase;
  // Bề rộng chụp đèn tăng theo y tạo thành hình thang.
  if (y > 0.49 && y < 0.59 && Math.abs(x - 0.82) < 0.035 + (y - 0.49) * 0.16) return colors.lampShade;
  // Mặt bàn là một dải ngang ở bên trái.
  if (x > 0.06 && x < 0.31 && y > 0.67 && y < 0.71) return colors.table;
  // Hai chân bàn có cùng bề rộng và chiều cao.
  if ((Math.abs(x - 0.09) < 0.014 || Math.abs(x - 0.285) < 0.014) && y > 0.71 && y < 0.86) return colors.tableLeg;
  // Xét vùng cửa sổ ở phía trên bàn.
  if (x > 0.07 && x < 0.3 && y > 0.19 && y < 0.53) {
    // Dải dưới cùng tạo bệ cửa.
    if (y > 0.5) return colors.windowSill;
    // Viền ngoài và hai thanh vuông góc chia cửa thành bốn ô.
    if (x < 0.085 || x > 0.285 || y < 0.205 || Math.abs(x - 0.185) < 0.008 || Math.abs(y - 0.36) < 0.01) return colors.windowFrame;
    // Đổi màu kính theo đường xiên mô phỏng vùng phản chiếu.
    return y > 0.4 + 0.12 * (x - 0.1) ? colors.glassLower : colors.glass;
  }
  // Đặt bảng trong vùng giữa tường.
  if (x > 0.34 && x < 0.72 && y > 0.22 && y < 0.68) {
    // Tách lòng bảng và đường viền bằng hai hình chữ nhật lồng nhau.
    return x > 0.355 && x < 0.705 && y > 0.24 && y < 0.66 ? colors.board : colors.boardFrame;
  }
  // Phần dưới phòng là sàn.
  if (y > 0.72) {
    // Dùng phép chia lấy dư để tạo các mạch sàn lặp lại theo đường xiên.
    if ((x + 0.6 * y) % 0.21 < 0.012 || Math.abs(y - 0.84) < 0.007) return colors.seam;
    // Các điểm giữa hai mạch nhận màu sàn.
    return colors.floor;
  }
  // Vùng chưa tô là tường, trừ dải sát sàn.
  return y > 0.695 ? colors.skirting : colors.wall;
}

// Xác định cường độ các nguồn sáng cho khung nền thứ sample, đếm từ 0.
function captureLighting(id, sample, samples) {
  // Chia đều một chu kỳ 2π thành samples góc để tránh lặp lại điểm cuối.
  const phase = (2 * Math.PI * sample) / samples;
  // Độ sáng toàn cảnh dao động từ −20% đến +20%.
  if (id === 'global') return {global: 20 * Math.sin(phase), left: 0, right: 0, local: 0};
  // Các cảnh này cần nhiều hướng biến thiên độc lập khi thu nền.
  if (['local', 'rank', 'unseen'].includes(id)) {
    // Dùng sin, cos và sin tần số gấp đôi để ba vùng sáng không cùng biến thiên.
    return {global: 0, left: 24 * Math.sin(phase), right: 24 * Math.cos(phase), local: 24 * Math.sin(2 * phase)};
  }
  // Với nền tĩnh, giữ nguyên cả bốn thành phần ánh sáng.
  return {global: 0, left: 0, right: 0, local: 0};
}

// Kiểm tra điểm có thuộc hình người hay không để dùng chung cho ảnh và mặt nạ chuẩn.
function objectContains(x, y, centerX, centerY, size, aspect) {
  // Dời gốc về tâm vật và bù tỉ lệ khung để hình tròn không bị kéo ngang.
  const u = (x - centerX) * aspect / size;
  // Quy đổi khoảng cách dọc theo kích thước vật.
  const v = (y - centerY) / size;
  // Đầu là hình tròn có tâm nằm phía trên gốc.
  const head = u ** 2 + (v + 0.33) ** 2 < 0.145 ** 2;
  // Vai là một elip nằm ngang.
  const shoulders = u ** 2 / 0.28 ** 2 + (v + 0.055) ** 2 / 0.16 ** 2 < 1;
  // Thân là vùng chữ nhật ở giữa.
  const torso = Math.abs(u) < 0.185 && v >= -0.07 && v < 0.245;
  // Hai chân đối xứng qua trục dọc và cách nhau một khe nhỏ.
  const legs = Math.abs(u) > 0.028 && Math.abs(u) < 0.155 && v >= 0.23 && v < 0.49;
  // Hợp các vùng cho biết điểm có nằm trong tiền cảnh.
  return head || shoulders || torso || legs;
}

// Tạo nguồn nhiễu có thể lặp lại để kiểm thử cùng một khung nhiều lần.
function noiseSource(seed) {
  // Ép hạt giống về số nguyên không dấu 32 bit.
  let state = seed >>> 0;
  // Hàm trả về giữ trạng thái riêng cho chuỗi số của khung này.
  return () => {
    // Cập nhật bộ sinh đồng dư tuyến tính theo modulo 2³².
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    // Chuẩn hóa thành số trong khoảng [0, 1).
    return state / 0x100000000;
  };
}

// Tạo một khung RGBA và mặt nạ tham chiếu. sample đánh số khung học, tick đánh số khung phát.
export function simulationFrame(width, height, {preset = 'global', sample, samples = 24, tick = 0, ...overrides} = {}) {
  // Tra kịch bản theo id, dùng nền tĩnh nếu id không hợp lệ.
  const experiment = simulationPresets.find(({id}) => id === preset) ?? simulationPresets[0];
  // Áp dụng lựa chọn hiện tại mà vẫn giữ cấu hình gốc.
  const settings = {...experiment.controls, ...overrides};
  // Mẫu số 0 cũng là khung học nên phải kiểm tra số nguyên.
  const training = Number.isInteger(sample);
  // Khi học dùng lịch ánh sáng định trước, khi trình diễn dùng giá trị người xem chọn.
  const light = training ? captureLighting(experiment.id, sample, samples) : settings;
  // Chỉ dịch camera sau khi thu nền xong.
  const motion = !training && experiment.id === 'movement';
  // Chỉ thêm dải sáng chưa học trong giai đoạn kiểm tra.
  const unseen = !training && experiment.id === 'unseen';
  // Loại đối tượng khỏi mọi khung dùng để học.
  const object = !training && settings.object;
  // Kiểm tra mã màu dạng #RRGGBB trước khi tách kênh.
  const color = /^#[0-9a-f]{6}$/i.test(settings.color) ? settings.color : baseControls.color;
  // Đọc ba cặp chữ số hệ 16 thành các mức đỏ, lục và lam.
  const foreground = [1, 3, 5].map(offset => parseInt(color.slice(offset, offset + 2), 16));
  // Mỗi điểm chiếm bốn byte RGBA, giá trị ghi vào được giới hạn trong [0, 255].
  const data = new Uint8ClampedArray(width * height * 4);
  // Mặt nạ chuẩn dùng một byte mỗi điểm để so với kết quả phân loại.
  const truth = new Uint8Array(width * height);
  // Cùng số thứ tự khung sẽ cho cùng chuỗi nhiễu.
  const noise = noiseSource(391 + (training ? sample : tick));
  // Tỉ lệ ngang trên dọc dùng để giữ đúng hình dáng đối tượng.
  const aspect = width / height;

  // Quét ảnh từ hàng trên cùng xuống dưới.
  for (let row = 0; row < height; row++) {
    // Lấy tọa độ tâm điểm ảnh theo chiều dọc.
    const y = (row + 0.5) / height;
    // Trong một hàng, xét lần lượt các cột từ trái sang phải.
    for (let col = 0; col < width; col++) {
      // Lấy tọa độ tâm điểm ảnh theo chiều ngang.
      const x = (col + 0.5) / width;
      // Đổi cặp hàng, cột sang chỉ số trong mảng một chiều.
      const pixel = row * width + col;
      // Đổi các tỉ lệ phần trăm về đơn vị chuẩn hóa rồi xét hình người.
      const inside = object && objectContains(x, y, settings.x / 100, settings.y / 100, settings.size / 100, aspect);
      // Chọn màu vật hoặc màu phòng. Khi giả lập rung máy, lấy mẫu nền ở vị trí lệch.
      const rgb = inside ? foreground : roomColor(x + (motion ? 0.09 : 0), y + (motion ? 0.045 : 0));
      // Ánh sáng trái giảm tuyến tính và bằng 0 từ x = 0,64.
      const left = Math.max(0, 1 - x / 0.64);
      // Ánh sáng phải tăng dần từ x = 0,36.
      const right = Math.max(0, (x - 0.36) / 0.64);
      // Vệt sáng tròn tắt dần theo khoảng cách tới tâm, bán kính 0,25.
      const local = Math.max(0, 1 - 4 * Math.hypot(x - 0.57, y - 0.47));
      // Độ sáng đạt cực đại trên đường x + 0,65y = 0,88 rồi giảm về hai bên.
      const streak = unseen ? 84 * Math.max(0, 1 - 12 * Math.abs(x + 0.65 * y - 0.88)) : 0;
      // Cộng các nguồn sáng cục bộ và nhiễu đối xứng quanh 0.
      const offset = light.left * left + light.right * right + light.local * local + streak + (2 * noise() - 1) * settings.noise;
      // Tính lần lượt ba kênh màu của cùng một điểm.
      for (let channel = 0; channel < 3; channel++) {
        // Nhân màu gốc với hệ số sáng toàn cục rồi cộng phần thay đổi cục bộ.
        data[4 * pixel + channel] = rgb[channel] * (1 + light.global / 100) + offset;
      }
      // Đặt kênh alpha bằng 255 để ảnh nguồn hoàn toàn đục.
      data[4 * pixel + 3] = 255;
      // Ghi 255 cho vật và 0 cho nền, độc lập với dự đoán của SVD.
      truth[pixel] = inside ? 255 : 0;
    }
  }
  // Trả ảnh để hiển thị và mặt nạ chuẩn để đánh giá.
  return {data, truth};
}
