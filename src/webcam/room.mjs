// Vẽ cảnh trên lưới 160 × 120 để mỗi chi tiết giữ nguyên vị trí khi đổi độ phân giải.
// Ba nguồn sáng có chu kỳ khác nhau. Tất cả chuyển động nền đều có trong lúc học.
const width = 160;
const height = 120;
const ink = 0x302d42;
const timber = 0x955337;
const oak = 0xdf9562;

function drawRoom(phase, personX) {
  const data = new Uint8ClampedArray(width * height * 4);
  const truth = new Uint8Array(width * height);
  let drawingPerson = false;

  function pixel(x, y, color) {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const index = y * width + x;
    data[4 * index] = color >> 16;
    data[4 * index + 1] = (color >> 8) & 255;
    data[4 * index + 2] = color & 255;
    data[4 * index + 3] = 255;
    if (drawingPerson) truth[index] = 255;
  }

  function rect(x, y, w, h, color) {
    for (let row = y; row < y + h; row++) {
      for (let col = x; col < x + w; col++) pixel(col, row, color);
    }
  }

  function oval(x, y, rx, ry, color) {
    for (let i = -ry; i <= ry; i++) {
      const span = Math.round(rx * Math.sqrt(1 - (i / ry) ** 2));
      rect(x - span, y + i, 2 * span + 1, 1, color);
    }
  }

  function stroke(x, y, endX, endY, size, color) {
    const steps = Math.ceil(Math.max(Math.abs(endX - x), Math.abs(endY - y), 1));
    for (let i = 0; i <= steps; i++) {
      const col = Math.round(x + (endX - x) * i / steps);
      const row = Math.round(y + (endY - y) * i / steps);
      rect(col, row, size, size, color);
    }
  }

  // Màu gốc đã vẽ xong mới cộng ánh sáng vào cả ba kênh.
  function illuminate(x, y, change) {
    const offset = 4 * (y * width + x);
    for (let channel = 0; channel < 3; channel++) data[offset + channel] += change;
  }

  // Tường, ván sàn và thảm dệt.
  rect(0, 0, width, height, 0xeac5a0);
  rect(0, 84, width, 5, 0x854837);
  rect(0, 85, width, 2, oak);
  rect(0, 89, width, 31, 0xc27d55);
  for (let y = 90; y < height; y += 7) rect(0, y, width, 1, timber);
  for (let x = 0; x <= width; x += 24) stroke(x, 89, x + (x - 80) / 3, 119, 1, timber);
  oval(74, 108, 59, 10, 0x864430);
  oval(74, 107, 59, 10, 0xc55c46);
  oval(74, 107, 53, 8, 0xf6ba75);
  oval(74, 107, 49, 7, 0xb74f41);

  // Cửa sổ nhìn ra hồ và núi. Bầu trời, mây và mặt nước cùng thay đổi độ sáng.
  rect(5, 8, 56, 65, 0xbe865f);
  rect(4, 7, 55, 64, timber);
  rect(7, 10, 49, 58, 0x6c9eb6);
  oval(22, 21, 7, 7, 0xbba878);
  oval(41, 27, 9, 2, 0xb5bbba);
  oval(44, 25, 4, 3, 0xb5bbba);
  for (let x = 7; x < 56; x++) {
    const peak = Math.round(29 + Math.abs(x - 20) * 0.7);
    rect(x, peak, 1, 60 - peak, 0x7c839e);
    const ridge = Math.round(34 + Math.abs(x - 43) * 0.55);
    rect(x, ridge, 1, 60 - ridge, 0x506880);
  }
  rect(7, 52, 49, 16, 0x5d8a96);
  for (let row = 53; row < 68; row += 3) {
    rect(16 + row % 5, row, row % 8 + 4, 1, 0xb8a87a);
    rect(34 + row % 7, row, 8, 1, 0x86a9ac);
  }
  const daylight = 68 * Math.sin(phase);
  for (let y = 10; y < 68; y++) {
    for (let x = 7; x < 56; x++) illuminate(x, y, daylight);
  }
  rect(29, 9, 3, 60, timber);
  rect(6, 37, 51, 3, timber);
  rect(2, 69, 60, 3, oak);

  // Rèm chuyển động mạnh hơn ở gấu. Các nếp vải dịch theo chiều ngang.
  for (let y = 7; y < 73; y++) {
    const shift = Math.round((y - 7) / 16 * Math.cos(4 * phase));
    rect(0, y, 10 + shift, 1, 0x397373);
    rect(3 + shift, y, 3, 1, 0x599490);
    rect(8 + shift, y, 2, 1, 0x25535d);
    rect(52 + shift, y, 9, 1, 0x397373);
    rect(52 + shift, y, 2, 1, 0x25535d);
    rect(56 + shift, y, 3, 1, 0x599490);
  }
  rect(0, 5, 64, 2, ink);

  // Tranh treo và kệ sách.
  rect(67, 10, 22, 29, timber);
  rect(69, 12, 18, 25, 0xffe2b6);
  oval(79, 20, 5, 5, 0xe37545);
  for (let x = 70; x <= 85; x++) {
    const hill = Math.round(26 + 2 * Math.sin(x / 3));
    rect(x, hill, 1, 36 - hill, 0x508580);
    rect(x, 31 - x % 3, 1, 5 + x % 3, 0x334e60);
  }
  rect(95, 13, 58, 3, timber);
  rect(95, 13, 58, 1, oak);
  const books = [0xac4c38, 0x426675, 0xe8a33b, 0x38534e, 0x6a5064];
  for (let j = 0; j < 9; j++) {
    const top = 2 + (j * 7) % 5;
    rect(98 + j * 4, top, 4, 13 - top, books[j % books.length]);
    rect(99 + j * 4, top + 2, 2, 1, 0xffd294);
  }
  oval(144, 9, 5, 3, 0x558887);
  rect(142, 3, 5, 10, 0x558887);

  // Quạt treo tường ba cánh. Hình ảnh lặp lại năm lần trong mỗi chu kỳ.
  oval(107, 30, 13, 13, ink);
  oval(107, 30, 12, 12, 0xa2b3a4);
  for (let blade = 0; blade < 3; blade++) {
    const angle = (5 * phase + blade * 2 * Math.PI) / 3;
    stroke(105, 28, 105 + 9 * Math.cos(angle), 28 + 9 * Math.sin(angle), 5, 0x39505a);
  }
  oval(107, 30, 3, 3, oak);

  // Vùng hắt sáng trên tường, khung đèn và mặt bàn.
  // Mảng tường sau bàn tối hơn để quầng sáng vẫn rõ ở cả hai cực.
  rect(120, 16, 40, 59, 0x765052);
  const lamp = 65 - 62 * Math.cos(2 * phase);
  for (let y = 17; y < 76; y++) {
    for (let x = 120; x < width; x++) {
      const radius = Math.hypot((x - 143) / 23, (y - 49) / 33);
      const weight = Math.max(0, Math.min(1, (1 - radius) * 4));
      if (weight === 0) continue;
      illuminate(x, y, Math.round(lamp * weight));
    }
  }
  rect(87, 75, 73, 6, timber);
  rect(87, 75, 73, 2, oak);
  rect(90, 81, 5, 19, timber);
  rect(133, 81, 24, 19, timber);
  for (let y = 82; y < 99; y += 6) {
    rect(135, y, 20, 5, oak);
    rect(143, y + 1, 5, 1, ink);
  }
  stroke(146, 73, 152, 55, 2, ink);
  stroke(152, 55, 141, 42, 2, ink);
  rect(139, 73, 15, 2, ink);
  oval(139, 46, 7, 2, 0xffe698);
  for (let row = 0; row <= 6; row++) rect(136 - row, 39 + row, 6 + 2 * row, 1, 0xab4931);

  // Màn hình máy tính và các dòng mã.
  rect(107, 67, 5, 7, ink);
  rect(101, 73, 17, 2, ink);
  rect(92, 46, 35, 24, ink);
  rect(94, 48, 31, 19, 0x416299);
  for (let row = 0; row < 5; row++) {
    rect(97 + row % 3 * 2, 51 + row * 3, 12 + row % 3 * 4, 1, row % 2 ? 0xbfa674 : 0x7bb3c6);
  }
  const screen = 52 * Math.sin(3 * phase);
  for (let y = 48; y < 67; y++) {
    for (let x = 94; x < 125; x++) illuminate(x, y, screen);
  }

  // Chậu cây bên trái.
  for (let j = -2; j <= 2; j++) {
    const top = 59 + j * j * 3;
    stroke(22, 87, 22 + j * 8, top, 2, 0x285354);
    oval(22 + j * 8, top, 5, 8, j % 2 ? 0x32725e : 0x54905e);
    stroke(22 + j * 8, top - 4, 22 + j * 8, top + 5, 1, 0x275f54);
  }
  rect(13, 83, 19, 14, 0xa54d38);
  rect(11, 81, 23, 4, 0xde7946);
  rect(15, 85, 4, 11, 0xd26845);

  if (personX != null) {
    // Chỉ những pixel do người che khuất mới thuộc mặt nạ chuẩn.
    drawingPerson = true;
    const x = Math.round(personX * width);
    const stride = Math.sin(personX * 13 * Math.PI);
    const y = 36 + Math.round(2 * stride ** 2);
    for (const side of [-1, 1]) {
      const foot = x + Math.round(side * (3 + 9 * stride));
      stroke(x + side * 4 - 4, y + 37, foot - 4, 102, 8, side < 0 ? 0x23263b : 0x364466);
      rect(foot - 4, 107, 12, 5, ink);
      rect(foot - 4, 111, 12, 2, 0xffedd3);
    }
    const skin = 0xe79566;
    rect(x - 4, y + 10, 8, 10, skin);
    oval(x, y + 6, 8, 10, ink);
    rect(x - 3, y + 3, 11, 11, skin);
    rect(x + 7, y + 7, 3, 3, skin);
    rect(x + 4, y + 5, 2, 2, ink);
    rect(x - 5, y, 8, 5, ink);
    oval(x - 4, y + 8, 2, 2, skin);
    oval(x, y + 23, 11, 7, 0xd94132);
    rect(x - 10, y + 23, 21, 19, 0xd94132);
    rect(x - 10, y + 39, 21, 3, 0x9c2f32);
    const hand = x + Math.round(10 * stride);
    oval(hand, y + 41, 3, 4, skin);
    stroke(x - 9, y + 20, hand - 3, y + 33, 7, 0xfb6943);
    rect(x - 8, y + 17, 14, 3, 0xff904e);
  }
  return {data, truth};
}

export function roomFrame(outputWidth, outputHeight, {phase = 0, personX = null} = {}) {
  const scene = drawRoom(phase, personX);
  if (outputWidth === width && outputHeight === height) return scene;

  // Lấy mẫu gần nhất để cạnh pixel và mặt nạ luôn khớp nhau.
  const data = new Uint8ClampedArray(outputWidth * outputHeight * 4);
  const truth = new Uint8Array(outputWidth * outputHeight);
  for (let y = 0; y < outputHeight; y++) {
    const row = Math.floor(y * height / outputHeight);
    for (let x = 0; x < outputWidth; x++) {
      const source = row * width + Math.floor(x * width / outputWidth);
      const target = y * outputWidth + x;
      data.set(scene.data.subarray(4 * source, 4 * source + 4), 4 * target);
      truth[target] = scene.truth[source];
    }
  }
  return {data, truth};
}
