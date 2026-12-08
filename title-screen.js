const FRAME_WIDTH = 256;
const ART_LEFT = 32;
const ART_TOP = 32;
const ART_WIDTH = 192;
const ART_HEIGHT = 176;

export function titleBorder(frame) {
  // The title uses two 16-pixel bands. Sample both together at native
  // resolution. The cartridge clips the far-left columns on a TV, so use
  // the complete right side as the source for the left ornaments.
  const slice = 32;
  const edge = 128;
  const far = slice + edge;
  const size = far + slice;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  const pixels = new Uint32Array(image.data.buffer);
  function copy(sx, sy, width, height, dx, dy, mirror = false) {
    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width; col++) {
        const source = (sy + row) * FRAME_WIDTH + sx + (mirror ? width - col - 1 : col);
        pixels[(dy + row) * size + dx + col] = 0xff000000 | frame[source];
      }
    }
  }
  copy(224, 0, slice, slice, 0, 0, true);
  copy(224, 0, slice, slice, far, 0);
  copy(224, 208, slice, slice, 0, far, true);
  copy(224, 208, slice, slice, far, far);
  copy(64, 0, edge, slice, slice, 0);
  copy(64, 208, edge, slice, slice, far);
  copy(224, 32, slice, edge, 0, slice, true);
  copy(224, 32, slice, edge, far, slice);
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL('image/png');
}

export function bindTitleCanvas(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const image = ctx.createImageData(ART_WIDTH, ART_HEIGHT);
  const pixels = new Uint32Array(image.data.buffer);
  return frame => {
    let changed = canvas.hidden;
    for (let row = 0; row < ART_HEIGHT; row++) {
      const source = (ART_TOP + row) * FRAME_WIDTH + ART_LEFT;
      const target = row * ART_WIDTH;
      for (let col = 0; col < ART_WIDTH; col++) {
        const color = (0xff000000 | frame[source + col]) >>> 0;
        if (pixels[target + col] !== color) {
          pixels[target + col] = color;
          changed = true;
        }
      }
    }
    if (changed) ctx.putImageData(image, 0, 0);
    canvas.hidden = false;
  };
}
