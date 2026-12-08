const ROMS = {
  'game.nes': '53970a2b25819f9514bb7f32a7b568a3f4bdbd8754da9e7b9142020f1ab8ea62',
  'game-ru.nes': '33f04ac3953e7d6d3dd88083cd6f90ffddc805683d20fa8407d8c2d835b11d46'
};

const assets = new Map([
  ...['arrow', 'block', 'frame', 'well', 'title', 'title-motion', 'title-ru', 'title-ru-motion']
    .map(name => [`assets/${name}.png`, { type: 'image/png', limit: 256 * 1024 }]),
  ['assets/tengen.ttf', { type: 'font/ttf', limit: 128 * 1024 }],
  ...[1, 2, 3, 4].map(track => [`assets/music/${track}.flac`, { type: 'audio/flac', limit: 1024 * 1024 }])
]);
const entries = new Map([...Object.keys(ROMS).map(name => [name, { limit: 49168 }]), ...assets]);
const decoder = new TextDecoder();
const maxZipSize = 8 * 1024 * 1024;
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value;
});

function crc32(data) {
  let sum = 0xffffffff;
  for (const byte of data) sum = (sum >>> 8) ^ crcTable[(sum ^ byte) & 255];
  return (sum ^ 0xffffffff) >>> 0;
}

export class PackageFormatError extends Error {}

function requireFormat(condition) {
  if (!condition) throw new PackageFormatError('Invalid or incompatible game ZIP.');
}

async function decompress(source, method, size) {
  if (method === 0) {
    requireFormat(source.length === size);
    return source;
  }
  requireFormat(method === 8 && typeof DecompressionStream !== 'undefined');
  const reader = new Blob([source]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const result = new Uint8Array(size);
  let position = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      requireFormat(position + value.length <= size);
      result.set(value, position);
      position += value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  requireFormat(position === size);
  return result;
}

async function validateContents(name, data, spec) {
  if (!spec.type) {
    requireFormat(data.length === spec.limit);
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
    const hex = Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('');
    requireFormat(hex === ROMS[name]);
    return;
  }
  const header = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (spec.type === 'image/png') {
    requireFormat(data.length >= 33 && header.getUint32(0) === 0x89504e47 && header.getUint32(4) === 0x0d0a1a0a);
    requireFormat(header.getUint32(12) === 0x49484452 && header.getUint32(16) <= 512 && header.getUint32(20) <= 512);
  } else if (spec.type === 'font/ttf') {
    requireFormat(data.length >= 12 && header.getUint32(0) === 0x00010000);
  } else {
    requireFormat(data.length >= 42 && header.getUint32(0) === 0x664c6143);
  }
}

export async function readPackage(file) {
  requireFormat(file.size >= 22 && file.size <= maxZipSize);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const u16 = n => view.getUint16(n, true);
  const u32 = n => view.getUint32(n, true);
  const earliest = Math.max(0, bytes.length - 22 - 65535);
  let end = bytes.length - 22;
  while (end >= earliest && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)) end--;
  requireFormat(end >= earliest);
  requireFormat(u16(end + 4) === 0 && u16(end + 6) === 0);
  requireFormat(u16(end + 8) === entries.size && u16(end + 10) === entries.size);
  const directory = u32(end + 16);
  requireFormat(directory + u32(end + 12) === end);
  const parts = {};
  let position = directory;
  for (let count = 0; count < entries.size; count++) {
    requireFormat(position + 46 <= end && u32(position) === 0x02014b50);
    const flags = u16(position + 8);
    const method = u16(position + 10);
    const checksum = u32(position + 16);
    const packedSize = u32(position + 20);
    const size = u32(position + 24);
    const nameSize = u16(position + 28);
    const offset = u32(position + 42);
    const nameStart = position + 46;
    requireFormat((flags & ~0x080e) === 0 && u16(position + 34) === 0);
    position = nameStart + nameSize + u16(position + 30) + u16(position + 32);
    requireFormat(position <= end);
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameSize));
    const spec = entries.get(name);
    requireFormat(spec && !Object.hasOwn(parts, name) && size > 0 && size <= spec.limit);
    requireFormat(offset + 30 <= directory && u32(offset) === 0x04034b50);
    requireFormat(u16(offset + 6) === flags && u16(offset + 8) === method && u16(offset + 26) === nameSize);
    const dataStart = offset + 30 + nameSize + u16(offset + 28);
    requireFormat(dataStart + packedSize <= directory);
    requireFormat(decoder.decode(bytes.subarray(offset + 30, offset + 30 + nameSize)) === name);
    const data = await decompress(bytes.subarray(dataStart, dataStart + packedSize), method, size)
      .catch(() => { throw new PackageFormatError('Unable to decompress the game ZIP.'); });
    requireFormat(crc32(data) === checksum);
    await validateContents(name, data, spec);
    parts[name] = data.slice();
  }
  requireFormat(position === end);
  return parts;
}

async function usePackageStore(mode, run) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('tetris-dendy-personal-package', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('packages');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('packages', mode);
      const request = run(transaction.objectStore('packages'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export function loadPackage() {
  return usePackageStore('readonly', store => store.get('active'));
}

export function savePackage(parts) {
  return usePackageStore('readwrite', store => store.put(parts, 'active'));
}

async function goldTrim(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const palette = new Map([
    [0x0000b4, [105, 50, 10]],
    [0x3cabff, [197, 124, 22]],
    [0xbef2ff, [250, 201, 97]]
  ]);
  for (let i = 0; i < frame.data.length; i += 4) {
    const color = (frame.data[i] << 16) | (frame.data[i + 1] << 8) | frame.data[i + 2];
    const gold = palette.get(color);
    if (gold) frame.data.set(gold, i);
  }
  ctx.putImageData(frame, 0, 0);
  return canvas.toDataURL('image/png');
}

export async function mountPackage(parts) {
  // Store bytes rather than Blobs, which some WebKit storage sessions cannot
  // write to IndexedDB. Blob URLs are created only in the current document.
  const blob = name => parts[name] instanceof Blob ? parts[name] : new Blob([parts[name]], { type: assets.get(name).type });
  const images = Object.fromEntries([...assets]
    .filter(([, spec]) => spec.type === 'image/png')
    .map(([name]) => [name, URL.createObjectURL(blob(name))]));
  const root = document.documentElement;
  for (const name of ['arrow', 'block', 'frame']) {
    root.style.setProperty('--cart-' + name, `url("${images['assets/' + name + '.png']}")`);
  }
  const [trim, well] = await Promise.all(['frame', 'well'].map(name => {
    const url = images[`assets/${name}.png`];
    return goldTrim(url).catch(() => url);
  }));
  root.style.setProperty('--cart-trim', `url("${trim}")`);
  root.dataset.packageMounted = '';
  const font = new FontFace('Cart', await blob('assets/tengen.ttf').arrayBuffer());
  await Promise.all([
    font.load().then(loaded => document.fonts.add(loaded), () => {}),
    document.fonts.load('16px "Cart Cyrillic"', 'РЕКОРД').catch(() => {})
  ]);
  const previews = Object.fromEntries([1, 2, 3, 4].map(track => [track, blob(`assets/music/${track}.flac`)]));
  return { images, previews, well };
}
