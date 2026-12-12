// Vẽ ảnh mẫu hoặc ảnh đã giải mã vào bộ nhớ để lấy các pixel RGBA.
function createFrame(width, height, draw) {
  // Dùng canvas ngoài trang, không thay đổi vùng trình chiếu.
  const canvas = document.createElement('canvas');
  // Số cột của ảnh đầu ra.
  canvas.width = width;
  // Số hàng của ảnh đầu ra.
  canvas.height = height;
  // Báo trước cho trình duyệt rằng mã sẽ đọc lại pixel.
  const g = canvas.getContext('2d', {willReadFrequently: true});
  // Gọi hàm vẽ do từng nguồn ảnh cung cấp.
  draw(g, width, height);
  // Lấy cả khung từ góc trên trái, mỗi pixel gồm bốn byte R, G, B, A.
  return g.getImageData(0, 0, width, height);
}

// Hai mẫu phong cảnh dùng chung bố cục, khác số gợn sóng và chữ.
function landscape(g, w, h, texture) {
  // Lưu trạng thái để phép co giãn chỉ áp dụng trong lần vẽ này.
  g.save();
  // Đổi hệ tọa độ thiết kế 160 × 112 sang kích thước đích.
  g.scale(w / 160, h / 112);
  // Cho màu trời chuyển dọc từ trên xuống dưới.
  const grad = g.createLinearGradient(0, 0, 0, 100);
  // Xanh đậm ở đỉnh.
  grad.addColorStop(0, '#213b67');
  // Xanh nhạt ở 62% chiều dài dải màu.
  grad.addColorStop(0.62, '#8cacbc');
  // Vàng nhạt sát đường chân trời.
  grad.addColorStop(1, '#f8ddab');
  // Chọn dải màu vừa tạo làm màu tô.
  g.fillStyle = grad;
  // Phủ nền trước khi vẽ núi và hồ lên trên.
  g.fillRect(0, 0, 160, 112);
  // Dùng lại cách nối các đỉnh để vẽ từng mảng cảnh.
  const poly = (color, points) => {
    // Mỗi mảng có màu riêng.
    g.fillStyle = color;
    // Tách đường bao mới khỏi hình đã vẽ.
    g.beginPath();
    // Đặt bút ở đỉnh đầu, sau đó nối lần lượt các đỉnh còn lại.
    points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
    // Nối đỉnh cuối về đỉnh đầu.
    g.closePath();
    // Tô kín đa giác.
    g.fill();
  };
  // Chọn vàng nhạt cho mặt trời.
  g.fillStyle = '#f9da9b';
  // Bắt đầu đường tròn riêng.
  g.beginPath();
  // Tâm (113, 33), bán kính 14, góc quét đủ 2π.
  g.arc(113, 33, 14, 0, 2 * Math.PI);
  // Tô đĩa mặt trời.
  g.fill();
  // Vẽ dãy núi xa trước.
  poly('#8492ac', [[0, 64], [25, 41], [44, 61], [67, 30], [91, 62], [126, 44], [160, 62], [160, 112], [0, 112]]);
  // Phủ tuyết lên đỉnh cao nhất.
  poly('#e9e0cf', [[54, 47], [67, 30], [81, 49], [69, 43], [65, 47], [61, 41]]);
  // Chồng dãy núi gần lên chân núi xa.
  poly('#536a7b', [[0, 78], [22, 71], [52, 74], [77, 54], [112, 76], [147, 57], [160, 70], [160, 112], [0, 112]]);
  // Dải màu hồ chạy từ đường bờ xuống đáy ảnh.
  const lake = g.createLinearGradient(0, 77, 0, 112);
  // Nước sáng ở xa.
  lake.addColorStop(0, '#6c9da2');
  // Nước đậm hơn ở gần.
  lake.addColorStop(1, '#263f57');
  // Dùng dải màu nước cho vùng hồ.
  g.fillStyle = lake;
  // Phủ phần dưới của cảnh từ hàng 79.
  g.fillRect(0, 79, 160, 33);
  // Tạo bờ bên trái.
  poly('#2a434e', [[0, 94], [21, 95], [41, 99], [63, 98], [88, 111], [0, 112]]);
  // Tạo bờ bên phải.
  poly('#243d4a', [[120, 110], [141, 95], [147, 84], [160, 83], [160, 112]]);
  // Mẫu nhiều chi tiết có 82 nét, mẫu đơn giản có 14 nét.
  for (let i = 0; i < (texture ? 82 : 14); i++) {
    // Lấy phần dư để phân bố vị trí ngang lặp lại được giữa các lần chạy.
    const x = (i * 29 + 19) % 155;
    // Giữ nét phản chiếu trong các hàng 81 đến 108.
    const y = 81 + (i * 17) % 28;
    // Cứ ba nét có một nét vàng, hai nét xanh nhạt.
    g.strokeStyle = i % 3 ? '#c1dfd547' : '#e5c58a9b';
    // Tách riêng từng gợn sóng.
    g.beginPath();
    // Đặt đầu nét tại tọa độ vừa tính.
    g.moveTo(x, y);
    // Biến thiên chiều dài ngang từ 2 đến 14 đơn vị.
    g.lineTo(x + 2 + i % 13, y);
    // Vẽ nét bằng màu đã chọn.
    g.stroke();
  }
  // Thêm chữ để thử mức hạng k cần thiết cho chi tiết nhỏ.
  if (texture) {
    // Màu chữ sáng tương phản với nền trời.
    g.fillStyle = '#fff3d9';
    // Chữ SVD lớn, nét đậm.
    g.font = 'bold 11px system-ui';
    // Đặt tiêu đề ở góc trên trái.
    g.fillText('S V D', 9, 19);
    // Dòng phụ nhỏ hơn để dễ thấy tác động của nén.
    g.font = '5px system-ui';
    // Vẽ dòng phụ ngay dưới tiêu đề.
    g.fillText('XẤP XỈ HẠNG THẤP', 9, 26);
  }
  // Khôi phục tỷ lệ và màu vẽ ban đầu.
  g.restore();
}

// Tạo ví dụ cho phép tách nền trên một ảnh tĩnh.
function stillBackground(g, w, h, preset) {
  // Chọn nền đen để các pixel nền có giá trị 0.
  g.fillStyle = '#000';
  // Phủ toàn bộ khung.
  g.fillRect(0, 0, w, h);
  // Hình chữ nhật đơn sắc trên nền đen là tích ngoài của hai vectơ, nên có hạng 1.
  if (preset === 'rectangle') {
    // Chọn cùng một độ sáng cho toàn bộ vật.
    g.fillStyle = '#e4e4e4';
    // Dịch bit phải để lấy phần nguyên của một phần tư và một nửa mỗi chiều.
    g.fillRect(w >> 2, h >> 2, w >> 1, h >> 1);
    // Dừng ở đây để giữ cấu trúc hạng 1.
    return;
  }
  // Mẫu nhiều chi tiết dùng phong cảnh đã dựng.
  if (preset === 'texture') {
    // Bật cả chữ và gợn sóng.
    landscape(g, w, h, true);
  // Mẫu đơn giản chỉ cần nền chuyển màu.
  } else {
    // Đổi mức sáng theo chiều dọc.
    const grad = g.createLinearGradient(0, 0, 0, h);
    // Màu mép trên.
    grad.addColorStop(0, '#556a83');
    // Màu mép dưới.
    grad.addColorStop(1, '#9faeab');
    // Chọn dải màu của nền.
    g.fillStyle = grad;
    // Phủ toàn bộ canvas.
    g.fillRect(0, 0, w, h);
  }
  // Tạo vật thể từ hai đĩa màu chồng nhau.
  g.fillStyle = '#ffbd70';
  // Đường bao của đĩa sáng.
  g.beginPath();
  // Định vị theo tỷ lệ khung để giữ bố cục khi đổi cỡ.
  g.arc(w * 0.64, h * 0.46, h * 0.19, 0, Math.PI * 2);
  // Tô phần sáng.
  g.fill();
  // Chọn màu đậm cho đĩa nhỏ.
  g.fillStyle = '#28374e';
  // Tách đường bao thứ hai.
  g.beginPath();
  // Dịch tâm sang phải và lên trên để tạo vành lệch.
  g.arc(w * 0.69, h * 0.42, h * 0.14, 0, Math.PI * 2);
  // Tô phần tối chồng lên đĩa trước.
  g.fill();
}

// Tạo chuỗi cùng góc nhìn cho bài phân rã ma trận nhiều khung.
function sequenceSample(preset) {
  // Sinh 12 khung 128 × 84, t bắt đầu từ 0.
  return Array.from({length: 12}, (_, t) => createFrame(128, 84, (g, w, h) => {
    // Chọn cảnh có nhiều chi tiết nếu được yêu cầu.
    if (preset === 'texture') {
      // Dùng cùng phong cảnh ở mọi thời điểm.
      landscape(g, w, h, true);
    // Cảnh còn lại gồm các mảng màu cố định.
    } else {
      // Cho nền đổi màu theo đường chéo.
      const grad = g.createLinearGradient(0, 0, w, h);
      // Màu góc trên trái.
      grad.addColorStop(0, '#738098');
      // Màu góc dưới phải.
      grad.addColorStop(1, '#3e5661');
      // Dùng dải màu làm nền.
      g.fillStyle = grad;
      // Phủ toàn bộ khung hiện tại.
      g.fillRect(0, 0, w, h);
      // Chọn màu sàn.
      g.fillStyle = '#729290';
      // Sàn chiếm 28% chiều cao bên dưới.
      g.fillRect(0, h * 0.72, w, h * 0.28);
      // Chọn màu khối tối bên trái.
      g.fillStyle = '#4e6169';
      // Đặt khối cố định sát sàn.
      g.fillRect(w * 0.12, h * 0.24, w * 0.17, h * 0.51);
      // Chọn màu ô sáng bên phải.
      g.fillStyle = '#b5c2b9';
      // Giữ ô sáng cố định qua các khung.
      g.fillRect(w * 0.76, h * 0.16, w * 0.14, h * 0.19);
    }
    // Hai khung đầu chỉ có nền.
    if (t >= 2) {
      // Từ khung thứ ba, vật tiến sang phải 10 pixel mỗi lần.
      const x = 15 + (t - 2) * 10;
      // Chọn màu phần đầu.
      g.fillStyle = '#ffbd73';
      // Tạo đường tròn riêng.
      g.beginPath();
      // Tâm thay đổi theo x, độ cao và bán kính cố định.
      g.arc(x, h * 0.57, 10, 0, Math.PI * 2);
      // Tô phần đầu.
      g.fill();
      // Chọn màu phần thân.
      g.fillStyle = '#c66c43';
      // Căn giữa thân theo cùng tọa độ x.
      g.fillRect(x - 7, h * 0.65, 14, 10);
    }
    // Từ khung thứ tám, mô phỏng thay đổi ánh sáng toàn cảnh.
    if (preset === 'texture' && t > 6) {
      // Lớp phủ sáng có độ đục 17%.
      g.fillStyle = 'rgba(255,246,205,.17)';
      // Phủ cả vật và nền.
      g.fillRect(0, 0, w, h);
    }
  }));
}

// Đọc ảnh từ tệp hoặc clipboard và giới hạn kích thước trước khi tính SVD.
async function uploadedFrame(file, limit) {
  // Chặn tệp quá 18 MiB trước khi giải mã.
  if (file.size > 18 * 1024 * 1024) throw new Error('Mỗi tệp ảnh cần nhỏ hơn 18 MB.');
  // Trình duyệt giải mã dữ liệu nhị phân thành bitmap.
  const bitmap = await createImageBitmap(file).catch(() => {
    // Đổi lỗi giải mã thành hướng dẫn chọn định dạng.
    throw new Error('Không đọc được tệp ảnh. Hãy thử PNG, JPEG hoặc WebP.');
  });
  // Giữ tỷ lệ hai chiều và chỉ thu nhỏ khi cạnh dài vượt giới hạn.
  const scale = Math.min(1, limit / Math.max(bitmap.width, bitmap.height));
  // Đảm bảo cả đường thành công và đường lỗi đều giải phóng bitmap.
  try {
    // Làm tròn kích thước mới và giữ mỗi chiều ít nhất một pixel.
    return createFrame(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)),
      // Vẽ lại toàn ảnh theo kích thước đã tính.
      (g, w, h) => g.drawImage(bitmap, 0, 0, w, h));
  // Kết thúc sử dụng ảnh đã giải mã.
  } finally {
    // Giải phóng bộ nhớ của bitmap gốc.
    bitmap.close();
  }
}

// Ghép tên tệp mẫu với nhãn và chế độ màu mặc định.
const catSamples = {
  // Ảnh màu cần phân rã riêng từng kênh R, G, B.
  'cat-color': { label: 'Mèo · ảnh màu', color: 'rgb' },
  // Ảnh xám dùng một ma trận cường độ.
  'cat-gray': { label: 'Mèo · ảnh xám', color: 'gray' },
};

// Đọc đúng ảnh mèo theo lựa chọn trên giao diện.
async function catFrame(preset) {
  // Tính đường dẫn từ vị trí mô-đun để không phụ thuộc URL của trang.
  const response = await fetch(new URL(`../../assets/${preset}.png`, import.meta.url));
  // Báo lỗi HTTP trước khi thử giải mã.
  if (!response.ok) throw new Error('Không mở được ảnh mẫu mèo.');
  // Dùng chung quy trình đọc ảnh với tệp người dùng, cạnh dài tối đa 192 pixel.
  return uploadedFrame(await response.blob(), 192);
}

// Lấy ảnh Người quay phim từ hình minh họa gốc.
async function cameramanFrame() {
  // Đọc tài nguyên đi kèm trang web.
  const response = await fetch(new URL('../../assets/cameraman-source.png', import.meta.url));
  // Cho phép trình chọn nguồn chuyển sang mẫu dự phòng khi thiếu ảnh.
  if (!response.ok) throw new Error('Không mở được ảnh Người quay phim.');
  // Cắt ô đầu tiên tại (23, 44), cỡ 333 × 333 để bỏ viền và các ô khác.
  const bitmap = await createImageBitmap(await response.blob(), 23, 44, 333, 333);
  // Chỉ giữ bitmap trong lúc lấy pixel.
  try {
    // Chuẩn hóa ảnh vuông về ma trận 192 × 192.
    return createFrame(192, 192, (context, width, height) => context.drawImage(bitmap, 0, 0, width, height));
  // Luôn trả bộ nhớ sau khi vẽ.
  } finally {
    // Đóng vùng ảnh đã cắt.
    bitmap.close();
  }
}

// Các hàm và mẫu ảnh mà giao diện dùng để chuẩn bị dữ liệu cho Worker.
export { createFrame, landscape, stillBackground, sequenceSample, uploadedFrame, catSamples, catFrame, cameramanFrame };
