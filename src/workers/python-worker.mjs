// Mỗi tab giữ một Worker. Python giữ mô hình đến khi thay dữ liệu hoặc đóng tab.
const version = '0.27.7';
const cdn = 'https://cdn.jsdelivr.net/pyodide/v' + version + '/full/';
const local = new URL('../../vendor/pyodide-' + version + '/', import.meta.url).href;

async function loadRuntime() {
  const offline = self.name === 'offline';
  const indexURL = offline ? local : cdn;
  try {
    const {loadPyodide} = await import(indexURL + 'pyodide.mjs');
    const py = await loadPyodide({indexURL});
    await py.loadPackage('numpy');
    return py;
  } catch (error) {
    console.error(error);
    throw new Error(offline
      ? 'Thiếu gói Pyodide hoặc NumPy ngoại tuyến. Xem README để cài đặt.'
      : 'Không tải được Pyodide hoặc NumPy. Kiểm tra kết nối rồi thử lại.');
  }
}

async function fetchBytes(path) {
  const response = await fetch(new URL(path, import.meta.url));
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return new Uint8Array(await response.arrayBuffer());
}

async function initialize() {
  const py = await loadRuntime();
  const moduleDirectory = '/svd_lab';
  py.FS.mkdir(moduleDirectory);
  await Promise.all(['svd', 'low_rank', 'compression', 'webcam'].map(async name => {
    const file = name + '.py';
    try {
      py.FS.writeFile(moduleDirectory + '/' + file, await fetchBytes('../python/' + file));
    } catch {
      throw new Error('Không nạp được mô-đun Python ' + file + '. Hãy tải lại trang.');
    }
  }));
  py.runPython("import sys\nsys.path.insert(0, '/svd_lab')\nimport compression, webcam");
  return py;
}

// toJs sao chép dữ liệu ra khỏi bộ nhớ WebAssembly. Chỉ chuyển mỗi bộ đệm một lần.
function buffers(value, found = new Set()) {
  if (ArrayBuffer.isView(value)) found.add(value.buffer);
  else if (value && typeof value === 'object') {
    for (const child of Object.values(value)) buffers(child, found);
  }
  return found;
}

function compute(py, message) {
  const input = py.toPy(message);
  let output;
  try {
    py.globals.set('request_data', input);
    output = py.runPython(message.action ? 'compression.handle(request_data)' : 'webcam.handle(request_data)');
    return output?.toJs({dict_converter: Object.fromEntries, create_pyproxies: false});
  } finally {
    py.globals.delete('request_data');
    input.destroy();
    output?.destroy();
  }
}

let runtime;
let hasStudy = false;
async function processMessage(message) {
  const {id, action, kind} = message;
  try {
    if (!runtime) runtime = initialize().catch(error => {
      runtime = undefined;
      throw error;
    });
    const py = await runtime;
    const start = performance.now();
    if (kind === 'load-study' && !hasStudy) {
      try {
        py.FS.writeFile('/study.npz', await fetchBytes('../../assets/study.npz'));
        hasStudy = true;
      } catch {
        throw new Error('Không nạp được nền mô phỏng. Hãy bấm Chạy mô phỏng để thử lại.');
      }
    }
    const result = compute(py, message);
    if (!result) return;
    result[action ? 'milliseconds' : 'elapsed'] = performance.now() - start;
    self.postMessage(result, [...buffers(result)]);
  } catch (error) {
    const detail = error.message.trim().split('\n').at(-1);
    self.postMessage(action ? {id, action, error: detail} : {id, kind: 'error', message: detail});
  }
}

// Xử lý tuần tự để reset hoặc đổi nguồn không vượt qua yêu cầu đang tải nền.
let queue = Promise.resolve();
self.onmessage = ({data}) => {
  queue = queue.then(() => processMessage(data));
};
