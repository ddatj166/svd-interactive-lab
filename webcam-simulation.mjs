const baseControls = {
  global: 0, left: 0, right: 0, local: 0, noise: 0,
  x: 53, y: 47, size: 24, color: '#eea32c', object: false,
};

export const simulationPresets = [
  {
    id: 'static', label: 'Nền tĩnh', rank: 1, threshold: 18,
    goal: 'Kiểm tra cảnh trống khi ánh sáng ổn định.',
    formula: 'x = μ,  ‖x − μ‖ ≈ 0',
    description: 'Cảnh đang trống, ánh sáng giữ nguyên. Quan sát phần dư và mặt nạ của SVD.',
  },
  {
    id: 'global', label: 'Độ sáng toàn cảnh', rank: 1, threshold: 18,
    controls: {global: 35},
    goal: 'Đo số điểm báo nhầm khi cùng một cảnh sáng lên.',
    formula: 'x ≈ αb,  x̂ = u₁(u₁ᵀx)',
    description: 'Các mẫu nền được thu ở nhiều mức sáng toàn cảnh. Hãy kéo độ sáng để quan sát phần dư sau phép chiếu.',
  },
  {
    id: 'local', label: 'Ánh sáng cục bộ', rank: 4, threshold: 14,
    controls: {left: 38, right: -22, local: 35},
    goal: 'Thử từng nguồn sáng và so sánh các hạng nền.',
    formula: 'x̂ = Σᵢ₌₁ᵏ cᵢuᵢ',
    description: 'Khi thu nền, đèn trái, đèn phải và vùng sáng trên tường thay đổi độc lập. So sánh k = 1 với k = 4.',
  },
  {
    id: 'foreground', label: 'Vật thể xuất hiện', rank: 1, threshold: 18,
    controls: {object: true},
    goal: 'Xác định vùng vật thể xuất hiện trước nền đã học.',
    formula: 'mask(p) = 1 khi d(p) > τ',
    description: 'Các mẫu nền không có vật thể. Bật, tắt hoặc dịch chuyển vật thể để xem mặt nạ phản ứng.',
  },
  {
    id: 'rank', label: 'So sánh hạng k', rank: 1, threshold: 14, freeze: true,
    controls: {object: true, left: 35, right: -30, local: 35},
    goal: 'Đối chiếu các phần dư trên cùng một khung hình.',
    formula: 'rₖ = x − Uₖ(Uₖᵀx)',
    description: 'Giữ một khung hình có cả thay đổi ánh sáng và vật thể. Thử các giá trị k trên cùng khung hình.',
  },
  {
    id: 'rgb', label: 'Cùng độ xám, khác màu', rank: 1, threshold: 18,
    controls: {object: true, x: 53, y: 46, size: 21, color: '#a45a2d'},
    goal: 'Kiểm tra điều gì xảy ra khi bỏ thông tin màu.',
    formula: 'Y = 0,2126R + 0,7152G + 0,0722B',
    description: 'Vật thể nâu và bảng xanh có độ chói gần bằng nhau. Chuyển giữa ảnh xám và RGB để thấy thông tin màu giúp tách vật thể.',
  },
  {
    id: 'movement', label: 'Camera dịch chuyển', rank: 1, threshold: 18,
    goal: 'Nhận ra các viền báo nhầm khi camera đổi vị trí.',
    formula: 'd(p) = khoảng cách giữa x(p) và b(p)',
    description: 'Khung hiện tại lệch góc nhìn so với các khung nền. Viền đồ vật có thể bị nhận nhầm là tiền cảnh dù cảnh trống.',
  },
  {
    id: 'unseen', label: 'Ánh sáng chưa từng thu', rank: 4, threshold: 14,
    goal: 'Kiểm tra giới hạn trước một kiểu thay đổi mới.',
    formula: 'r = x − Uₖ(Uₖᵀx)',
    description: 'Một dải sáng chéo xuất hiện sau khi thu nền. Các biến thiên đã học có thể không biểu diễn được dải sáng mới.',
  },
].map(preset => ({...preset, controls: {...baseControls, ...preset.controls}}));

const colors = {
  ceiling: [84, 91, 104], wall: [117, 128, 147], floor: [92, 76, 69], seam: [69, 57, 54],
  skirting: [63, 71, 84], windowFrame: [58, 76, 86], glass: [143, 169, 186],
  glassLower: [117, 150, 163], windowSill: [161, 163, 167], boardFrame: [51, 66, 87],
  board: [80, 102, 158], cabinet: [97, 82, 73], drawer: [77, 66, 61], handle: [149, 136, 117],
  lampBase: [61, 63, 75], lampShade: [175, 149, 112], table: [142, 109, 81],
  tableLeg: [75, 63, 64], shadow: [75, 64, 64],
};

function roomColor(x, y) {
  if (y < 0.1) return colors.ceiling;
  if (y > 0.89 && x > 0.67 && x < 0.92 && y < 0.925) return colors.shadow;
  if (x > 0.72 && x < 0.93 && y > 0.71 && y < 0.89) {
    if ((x > 0.79 && x < 0.85) && (Math.abs(y - 0.755) < 0.01 || Math.abs(y - 0.82) < 0.01)) return colors.handle;
    if (Math.abs(y - 0.79) < 0.008 || y > 0.865) return colors.drawer;
    return colors.cabinet;
  }
  if (x > 0.81 && x < 0.83 && y > 0.57 && y < 0.71) return colors.lampBase;
  if (y > 0.49 && y < 0.59 && Math.abs(x - 0.82) < 0.035 + (y - 0.49) * 0.16) return colors.lampShade;
  if (x > 0.06 && x < 0.31 && y > 0.67 && y < 0.71) return colors.table;
  if ((Math.abs(x - 0.09) < 0.014 || Math.abs(x - 0.285) < 0.014) && y > 0.71 && y < 0.86) return colors.tableLeg;
  if (x > 0.07 && x < 0.3 && y > 0.19 && y < 0.53) {
    if (y > 0.5) return colors.windowSill;
    if (x < 0.085 || x > 0.285 || y < 0.205 || Math.abs(x - 0.185) < 0.008 || Math.abs(y - 0.36) < 0.01) return colors.windowFrame;
    return y > 0.4 + 0.12 * (x - 0.1) ? colors.glassLower : colors.glass;
  }
  if (x > 0.34 && x < 0.72 && y > 0.22 && y < 0.68) {
    return x > 0.355 && x < 0.705 && y > 0.24 && y < 0.66 ? colors.board : colors.boardFrame;
  }
  if (y > 0.72) {
    if ((x + 0.6 * y) % 0.21 < 0.012 || Math.abs(y - 0.84) < 0.007) return colors.seam;
    return colors.floor;
  }
  return y > 0.695 ? colors.skirting : colors.wall;
}

function captureLighting(id, sample, samples) {
  const phase = (2 * Math.PI * sample) / samples;
  if (id === 'global') return {global: 20 * Math.sin(phase), left: 0, right: 0, local: 0};
  if (['local', 'rank', 'unseen'].includes(id)) {
    return {global: 0, left: 24 * Math.sin(phase), right: 24 * Math.cos(phase), local: 24 * Math.sin(2 * phase)};
  }
  return {global: 0, left: 0, right: 0, local: 0};
}

function objectContains(x, y, centerX, centerY, size, aspect) {
  // Use the same planar coordinates for the rendered silhouette and its ground truth.
  const u = (x - centerX) * aspect / size;
  const v = (y - centerY) / size;
  const head = u ** 2 + (v + 0.33) ** 2 < 0.145 ** 2;
  const shoulders = u ** 2 / 0.28 ** 2 + (v + 0.055) ** 2 / 0.16 ** 2 < 1;
  const torso = Math.abs(u) < 0.185 && v >= -0.07 && v < 0.245;
  const legs = Math.abs(u) > 0.028 && Math.abs(u) < 0.155 && v >= 0.23 && v < 0.49;
  return head || shoulders || torso || legs;
}

function noiseSource(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

export function simulationFrame(width, height, {preset = 'global', sample, samples = 24, tick = 0, ...overrides} = {}) {
  const experiment = simulationPresets.find(({id}) => id === preset) ?? simulationPresets[0];
  const settings = {...experiment.controls, ...overrides};
  const training = Number.isInteger(sample);
  const light = training ? captureLighting(experiment.id, sample, samples) : settings;
  const motion = !training && experiment.id === 'movement';
  const unseen = !training && experiment.id === 'unseen';
  const object = !training && settings.object;
  const color = /^#[0-9a-f]{6}$/i.test(settings.color) ? settings.color : baseControls.color;
  const foreground = [1, 3, 5].map(offset => parseInt(color.slice(offset, offset + 2), 16));
  const data = new Uint8ClampedArray(width * height * 4);
  const truth = new Uint8Array(width * height);
  const noise = noiseSource(391 + (training ? sample : tick));
  const aspect = width / height;

  for (let row = 0; row < height; row++) {
    const y = (row + 0.5) / height;
    for (let col = 0; col < width; col++) {
      const x = (col + 0.5) / width;
      const pixel = row * width + col;
      const inside = object && objectContains(x, y, settings.x / 100, settings.y / 100, settings.size / 100, aspect);
      const rgb = inside ? foreground : roomColor(x + (motion ? 0.09 : 0), y + (motion ? 0.045 : 0));
      const left = Math.max(0, 1 - x / 0.64);
      const right = Math.max(0, (x - 0.36) / 0.64);
      const local = Math.max(0, 1 - 4 * Math.hypot(x - 0.57, y - 0.47));
      const streak = unseen ? 84 * Math.max(0, 1 - 12 * Math.abs(x + 0.65 * y - 0.88)) : 0;
      const offset = light.left * left + light.right * right + light.local * local + streak + (2 * noise() - 1) * settings.noise;
      for (let channel = 0; channel < 3; channel++) {
        data[4 * pixel + channel] = rgb[channel] * (1 + light.global / 100) + offset;
      }
      data[4 * pixel + 3] = 255;
      truth[pixel] = inside ? 255 : 0;
    }
  }
  return {data, truth};
}
