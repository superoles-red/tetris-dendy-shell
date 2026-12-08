import { readGameMode } from './cartridge.js';

// Crops use the uncropped 256 × 240 cartridge frame.
const LABELS = {
  next: [17, 16, 31, 8],
  score: [108, 16, 40, 8],
  lines: [108, 32, 40, 8],
  level: [108, 48, 40, 8],
  high: [160, 16, 80, 8],
  stats: [176, 48, 40, 8],
  ranking: [64, 80, 136, 8]
};
const RU_LABELS = {
  ...LABELS,
  score: [112, 16, 32, 8],
  high: [168, 16, 48, 8],
  stats: [152, 48, 80, 8],
  ranking: [104, 80, 48, 8]
};
const NUMBERS = {
  score: [7, 12, 2], lines: [9, 12, 4], level: [11, 12, 6], withLevel: [2, 5, 12], high: [19, 29, 4]
};
const GAME = new Set(['play', 'pause', 'gameover', 'dance']);
const BLACK = 0xff000000;
const SRC_WIDTH = 256;
const STAGE_WIDTH = 33;
const SOLO_DANCERS = 6;
const WELL_W = 88;
const SHARED_WELL_W = 104;
const WELL_H = 184;
const PAUSE_CORNER = 64;
const round = Math.round;

function numberBox(ppu, key) {
  let [first, last, row] = NUMBERS[key];
  const addr = 0x2000 + 32 * row;
  while (first < last && !ppu.vramMem[addr + first]) first++;
  while (last > first && !ppu.vramMem[addr + last]) last--;
  return [first * 8, row * 8, (last - first + 1) * 8, 8];
}

// OAM slots 0–3 are the live piece and 8–11 the preview. The first two
// spawn rows share the native HUD. Copy the original sprite tiles there
// independently so those rows and the preview have a clean black backing.
function copyPiece(ppu, pixels, first, originX, originY, destX, destY, width, height) {
  const oam = ppu.spriteMem;
  for (let index = first; index < first + 4; index++) {
    const i = index * 4;
    const left = oam[i + 3] - originX;
    const top = oam[i] + 1 - originY;
    if (left >= width || top >= height || left <= -8 || top <= -8) continue;
    const attr = oam[i + 2];
    const tile = ppu.ptTile[256 * ppu.f_spPatternTable + oam[i + 1]].pix;
    for (let y = Math.max(0, -top); y < Math.min(8, height - top); y++) {
      const row = (attr & 128 ? 7 - y : y) * 8;
      const offset = (destY + top + y) * SRC_WIDTH + destX + left;
      for (let x = Math.max(0, -left); x < Math.min(8, width - left); x++) {
        const ink = tile[row + (attr & 64 ? 7 - x : x)];
        if (ink) pixels[offset + x] = BLACK | ppu.sprPalette[(attr & 3) * 4 + ink];
      }
    }
  }
}

function copySpawn(ppu, buffer, pixels, sourceX, width, height, destX, firstSprites) {
  // Only copy settled blocks from the HUD rows behind the spawn area.
  for (let row = 0; row < height / 8; row++) {
    for (let col = 0; col < width / 8; col++) {
      const tile = ppu.vramMem[0x2000 + (row + 6) * 32 + col + sourceX / 8];
      if (tile === 0 || tile > 15) continue;
      for (let line = 0; line < 8; line++) {
        const from = (48 + row * 8 + line) * SRC_WIDTH + sourceX + col * 8;
        const to = (240 + row * 8 + line) * SRC_WIDTH + destX + col * 8;
        for (let j = 0; j < 8; j++) pixels[to + j] = BLACK | buffer[from + j];
      }
    }
  }
  for (const first of firstSprites) {
    copyPiece(ppu, pixels, first, sourceX, 48, destX, 240, width, height);
  }
}

export class Compositor {
  constructor(canvas, resultBar) {
    this.canvas = canvas;
    this.resultBar = resultBar;
    this.game = canvas.closest('#game');
    this.moves = this.game.querySelector('.pad .moves');
    this.drop = this.game.querySelector('.pad [data-button="down"]');
    this.pause = this.game.querySelector('#pause-key');
    this.ctx = canvas.getContext('2d');
    this.source = document.createElement('canvas');
    this.source.width = SRC_WIDTH;
    this.source.height = 272;
    this.sourceCtx = this.source.getContext('2d', { alpha: false });
    this.image = this.sourceCtx.createImageData(SRC_WIDTH, 272);
    this.pixels = new Uint32Array(this.image.data.buffer);
    this.frame = new Image();
    this.frame.onload = () => this.paint();
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    this.resize();
  }

  resize() {
    // Measure the content box. Styles arrange the canvas and touch controls.
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w < 2 || h < 2) return;
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    this.ctx.imageSmoothingEnabled = false;
    this.landscape = window.matchMedia('(orientation: landscape)').matches;
    if (!this.landscape) {
      this.keyHeight = this.moves.offsetHeight;
      this.railWidth = this.drop.offsetWidth;
      this.dropHeight = this.drop.offsetHeight;
      this.pauseBottom = this.pause.offsetTop + this.pause.offsetHeight;
    }
    this.paint();
  }

  draw(buffer, scene, nes) {
    if (!buffer || !nes?.ppu) return;
    this.nes = nes;
    const language = nes.cartridgeLanguage ?? (nes.rom.mapperType === 3 ? 'ru' : 'en');
    this.labels = language === 'ru' ? RU_LABELS : LABELS;
    this.scene = scene;
    this.mode = readGameMode(nes);
    const pixels = this.pixels;
    for (let i = 0; i < 256 * 240; i++) pixels[i] = BLACK | buffer[i];
    if (scene === 'scores') {
      // Use the border's sky blue for ordinary table glyphs. The cartridge
      // flashes the edited letter in a separate sprite palette; leave it live.
      const tableInk = 0xdc0e22, borderInk = 0xffab3c; // JSNES BGR colors
      for (let y = 96; y < 216; y++) {
        for (let x = 56; x < 200; x++) {
          const i = y * 256 + x;
          if ((buffer[i] & 0xffffff) === tableInk) pixels[i] = BLACK | borderInk;
        }
      }
    }
    if (GAME.has(scene)) {
      const ppu = nes.ppu;
      pixels.fill(BLACK, 256 * 240);
      if (this.mode === 'with') {
        copySpawn(ppu, buffer, pixels, 80, 96, 32, 0, [0, 4]);
        this.preview = this.inkBounds(16, 24, 32, 24);
        this.cpuPreview = this.inkBounds(208, 24, 32, 24);
      } else {
        copySpawn(ppu, buffer, pixels, 16, 80, 16, 0, [0]);
        copyPiece(ppu, pixels, 8, 16, 24, 80, 240, 32, 24);
        this.preview = this.inkBounds(80, 240, 32, 24);
        if (this.mode === 'vs') copySpawn(ppu, buffer, pixels, 160, 80, 16, 160, [4]);
      }
      if (this.mode === 'solo') this.graph = this.graphBox(buffer);
      if (this.mode === 'solo' && scene === 'dance') {
        const ram = nes.cpu.mem;
        this.firstFloor = SOLO_DANCERS;
        // While points are being staged, this part of the native frame
        // can still hold the vertical title from the playfield.
        if (ram[0x6a] >= 0x7c) {
          for (let i = 0; i < SOLO_DANCERS; i++) {
            if (ram[0x01a2 + i]) this.firstFloor = Math.min(this.firstFloor, SOLO_DANCERS - i - 1);
          }
        }
      }
    }
    this.sourceCtx.putImageData(this.image, 0, 0);
    this.paint();
  }

  inkBounds(x, y, w, h) {
    let x1 = w, x2 = -1, y1 = h, y2 = -1;
    for (let row = 0; row < h; row++) {
      for (let col = 0; col < w; col++) {
        if ((this.pixels[(y + row) * 256 + x + col] & 0xffffff) === 0) continue;
        x1 = Math.min(x1, col); x2 = Math.max(x2, col);
        y1 = Math.min(y1, row); y2 = Math.max(y2, row);
      }
    }
    return x2 < 0 ? null : [x + x1, y + y1, x2 - x1 + 1, y2 - y1 + 1];
  }

  graphBox(buffer) {
    // The seven original counters grow up from the tetromino-shaped key.
    // Retain the full height, including counters in a long-running game.
    for (let y = 64; y < 208; y++) {
      for (let x = 168; x < 224; x++) {
        if (buffer[y * 256 + x] & 0xffffff) return [168, y, 56, 224 - y];
      }
    }
    return [168, 208, 56, 16];
  }

  blit(rect, x, y, width, height) {
    if (!rect || width <= 0 || height <= 0) return;
    const x1 = round(x), y1 = round(y);
    this.ctx.drawImage(this.source, ...rect, x1, y1, round(x + width) - x1, round(y + height) - y1);
  }

  fit(rect, cx, y, scale, maxWidth = Infinity) {
    if (!rect) return;
    const size = Math.min(scale, maxWidth / rect[2]);
    this.blit(rect, cx - rect[2] * size / 2, y, rect[2] * size, rect[3] * size);
  }

  metric(key, cx, y, width, scale, previewHeight = Infinity) {
    if (key === 'level' && this.mode === 'with') {
      this.caption(this.words.level, cx, y, width, 8 * scale);
      this.fit(numberBox(this.nes.ppu, 'withLevel'), cx, y + 12 * scale, scale * 1.4, width);
      return;
    }
    if (key === 'best' || key === 'cpuNext') {
      const tag = this.words[key];
      this.caption(tag, cx, y, width, 8 * scale);
      const top = y + 12 * scale;
      if (key === 'best') this.caption(String(this.bestScore), cx, top, width, 11 * scale, '#f4ce79');
      else if (this.cpuPreview) {
        this.fit(this.cpuPreview, cx, top, Math.min(scale * 1.35, previewHeight / this.cpuPreview[3]), width);
      }
      return;
    }
    const label = this.labels[key];
    const small = Math.min(scale, width / label[2]);
    this.fit(label, cx, y, small);
    const top = y + 8 * small + 4 * scale;
    if (key === 'next') {
      if (this.preview) this.fit(this.preview, cx, top, Math.min(scale * 1.4, previewHeight / this.preview[3]), width);
    } else {
      this.fit(numberBox(this.nes.ppu, key), cx, top, scale * 1.4, width);
    }
  }

  stats(cx, y, width, height, scale) {
    this.fit(this.labels.stats, cx, y, scale, width);
    const top = y + 11 * scale;
    this.chart(cx, top, width, height - 11 * scale, scale * 1.3);
  }

  chart(cx, y, width, height, scale, bottomAlign = false) {
    const graph = this.graph;
    // Keep the native key legible as its counters grow. Only the variable-
    // height stalks compress vertically on a small display.
    const designRows = bottomAlign ? 30 : 20;
    const zoom = Math.min(scale, width / 56, Math.max(.5, height / designRows));
    const keyHeight = 16 * zoom;
    const bars = graph[3] - 16;
    const barHeight = Math.max(0, Math.min(bars * zoom, height - keyHeight));
    const top = y + (bottomAlign ? height - barHeight - keyHeight : 0);
    if (bars) this.blit([168, graph[1], 56, bars], cx - 28 * zoom, top, 56 * zoom, barHeight);
    this.blit([168, 208, 56, 16], cx - 28 * zoom, top + barHeight, 56 * zoom, keyHeight);
  }

  well(left, top, k) {
    const x = left + 4 * k, y = top + 4 * k;
    this.wellRect = [round(left), round(top), round(WELL_W * k), round(WELL_H * k)];
    this.wellFrame(left, top, WELL_W * k, WELL_H * k, k);
    if (this.scene === 'dance') {
      this.dance(x, y, k);
      return;
    }
    this.blit([0, 240, 80, 16], x, y, 80 * k, 16 * k);
    this.blit([16, 64, 80, 160], x, y + 16 * k, 80 * k, 160 * k);
    if (this.scene === 'pause') this.fit([96, 64, 64, 16], x + 40 * k, y + 70 * k, k);
  }

  thumbnail() {
    if (!this.wellRect || this.wellRect[2] < 1 || this.wellRect[3] < 1) return null;
    const preview = document.createElement('canvas');
    preview.width = this.mode === 'with' ? SHARED_WELL_W : WELL_W;
    preview.height = WELL_H;
    const ctx = preview.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.canvas, ...this.wellRect, 0, 0, preview.width, WELL_H);
    return preview.toDataURL('image/png');
  }

  dance(x, y, k) {
    // Remove the large vertical gaps in the bonus table, preserving all
    // five live subtotal rows. Reuse the newly available well for the stage.
    const tally = [88, 120, 152, 184, 208];
    this.fit([16, 64, 80, 16], x + 40 * k, y + 3 * k, .9 * k);
    for (let i = 0; i < tally.length; i++) {
      this.fit([16, tally[i], 80, 16], x + 40 * k, y + (21 + 16.5 * i) * k, .86 * k);
    }
    // Each occupied story keeps its original floor and sprite animation.
    const count = SOLO_DANCERS - this.firstFloor;
    if (count === 0) return;
    const cols = count >= 3 ? 2 : 1;
    const rows = Math.ceil(count / cols);
    const s = Math.min(72 / (cols * STAGE_WIDTH + (cols - 1) * 4), 69 / (rows * 24 + (rows - 1) * 2));
    const sceneTop = 104 + (69 - (rows * 24 + (rows - 1) * 2) * s) / 2;
    for (let i = 0; i < count; i++) {
      const row = Math.floor(i / cols);
      const inRow = Math.min(cols, count - row * cols);
      const start = 40 - ((STAGE_WIDTH * inRow + (inRow - 1) * 4) * s) / 2;
      const floor = this.firstFloor + i;
      // The black edge at x=144 can show one extra pixel of a moving limb.
      this.blit([112, 85 + 24 * floor, STAGE_WIDTH, 24], x + (start + (i % cols) * (STAGE_WIDTH + 4) * s) * k,
        y + (sceneTop + row * 26 * s) * k, STAGE_WIDTH * s * k, 24 * s * k);
    }
  }

  sideHUD(x, top, width, height, keys, framed = false) {
    if (this.scene === 'dance') keys = keys.filter(key => key !== 'next' && key !== 'cpuNext');
    const cx = x + width / 2;
    const slots = keys.map(key => key === 'next' || key === 'cpuNext' || key === 'stats' ? 38 : 25);
    const slotTotal = slots.reduce((a, b) => a + b, 0);
    const gaps = keys.length - 1;
    const scale = Math.min(width / 50, height / (slotTotal + 6 * gaps), 2);
    const gap = gaps ? Math.min((framed ? 12 : 24) * scale, (height - slotTotal * scale) / gaps) : 0;
    const total = slotTotal * scale + gap * gaps;
    let y = top + (framed ? 0 : Math.max(0, (height - total) / 2));
    if (framed) this.hudPanel(x - 3, y - 4, width + 6, total + 8);
    keys.forEach((key, i) => {
      const slot = slots[i] * scale;
      if (key === 'stats') this.stats(cx, y, width, slot, scale);
      else this.metric(key, cx, y, width, scale, slot - 12 * scale);
      y += slot + gap;
    });
  }

  scores(w, h) {
    const gap = Math.min(20, w * .035);
    const wide = this.landscape && w > h * 1.22;
    const rail = wide ? Math.min(140, w * .27) : 0;
    const designHeight = wide ? 164 : 202;
    const cx = wide ? (w + rail) / 2 : w / 2;
    // Fit the table above the result controls, on the same canvas as the well.
    const k = Math.min(3.5, (w - 2 * gap - rail) / 144, (h - 2 * gap) / designHeight);
    const listW = 144 * k;
    const top = (h - designHeight * k) / 2;
    this.fit(this.labels.ranking, cx, top, k);
    if (wide) {
      const x = cx - listW / 2 - gap - rail;
      this.sideHUD(x, top, rail, 164 * k, ['score', 'lines', 'level']);
    } else {
      const slot = listW / 3;
      ['score', 'lines', 'level'].forEach((key, i) => {
        this.metric(key, cx + (i - 1) * slot, top + 18 * k, slot - 3, k * .78);
      });
    }
    const first = top + (wide ? 16 : 54) * k;
    for (let i = 0; i < 15; i++) this.fit([56, 96 + 8 * i, 144, 8], cx, first + 10 * i * k, k);
  }

  hudPanel(x, y, w, h) {
    x = round(x);
    y = round(y);
    w = round(w);
    h = round(h);
    if (w < 3 || h < 3) return;
    this.ctx.fillStyle = '#27374b';
    this.ctx.fillRect(x, y, w, h);
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  }

  portrait(w, h) {
    const pad = 8;
    const gap = 8;
    const shared = this.mode === 'with';
    const wellWidth = shared ? SHARED_WELL_W : WELL_W;
    const railWidth = this.railWidth;
    const fieldWidth = w - railWidth - 2 * pad - gap;
    const fieldHeight = h - this.keyHeight - 2 * pad - gap;
    const k = Math.min(fieldWidth / wellWidth, fieldHeight / WELL_H);
    if (!(k > 0)) return;
    const height = WELL_H * k;
    const top = pad + round((fieldHeight - height) * .58);
    const deckTop = round(top + height) + gap;
    if (deckTop !== this.deckTop) {
      this.deckTop = deckTop;
      this.game.style.setProperty('--deck-top', deckTop + 'px');
    }

    const x = pad + (fieldWidth - wellWidth * k) / 2;
    if (this.mode === 'solo') this.well(x, top, k);
    else this.computerWell(x, top, k);

    const railLeft = pad + fieldWidth + gap;
    const railTop = Math.max(top, this.pauseBottom + gap);
    const railHeight = deckTop - gap - this.dropHeight - gap - railTop;
    if (railHeight <= 0) return;
    this.hudPanel(railLeft, railTop, railWidth, railHeight);
    const center = railLeft + railWidth / 2;
    const inner = railWidth - 14;
    const insets = 8;
    const keys = shared ? ['next', 'cpuNext'] : ['next'];
    const previews = this.scene === 'dance' ? 0 : keys.length;
    const previewScale = Math.min(1.6, inner / 44, railHeight / 210);
    const previewHeight = previews * (38 * previewScale + 5);
    let statsTop = railTop + insets;
    for (let i = 0; i < previews; i++) {
      this.metric(keys[i], center, statsTop, inner, previewScale, 22 * previewScale);
      statsTop += 38 * previewScale + 5;
    }
    const stats = ['score', 'lines', 'level', 'best'];
    let statsHeight = railHeight - insets * 2 - previewHeight;
    if (this.mode === 'vs' && statsHeight > 110) {
      const cpuScale = Math.min(inner / WELL_W, statsHeight * .50 / WELL_H);
      const cpuWidth = WELL_W * cpuScale;
      const cpuHeight = WELL_H * cpuScale + 22;
      const railBottom = railTop + railHeight - insets;
      this.caption(this.words.cpu, center, railBottom - cpuHeight, inner, 9);
      this.modeWell(center - cpuWidth / 2, railBottom - WELL_H * cpuScale, cpuScale, 160, 160, 80, 16);
      statsHeight -= cpuHeight;
    } else if (this.mode === 'solo' && statsHeight > 310) {
      stats.push('stats');
    }
    if (statsHeight > 0) this.sideHUD(railLeft + 7, statsTop, inner, statsHeight, stats);
  }

  landscapeGame(w, h) {
    const pad = Math.min(9, Math.max(3, h * .012));
    const k = Math.min((h - 2 * pad) / WELL_H, (w - 2 * (58 + pad)) / WELL_W);
    const fieldW = WELL_W * k, left = (w - fieldW) / 2;
    this.well(left, (h - WELL_H * k) / 2, k);

    // Keep each rail close to the field and in the upper part of the
    // viewport. The lower corners are reserved for the player's hands.
    const gap = Math.min(38, Math.max(10, left * .09));
    const side = Math.max(20, Math.min(180, left - gap - pad));
    const rightX = left + fieldW + gap;
    const clearRight = w - (this.scene === 'dance' ? pad : PAUSE_CORNER) - rightX;
    const rightW = clearRight >= 66 ? Math.min(side, clearRight) : side;
    const y = Math.min(38, Math.max(9, h * .05));
    const rightY = clearRight < 66 ? Math.max(PAUSE_CORNER + 2, y) : y;
    const bottom = Math.min(h - 112, h * .68);
    // On narrower screens the right rail can share the drop glyph's
    // horizontal position. End the rail above that glyph's upper edge.
    const nearDrop = rightX + rightW > w * .875 - 18;
    const rightBottom = nearDrop && this.scene !== 'dance' ? Math.min(bottom, h * .60 - 18) : bottom;
    const leftX = left - gap - side;
    const leftHeight = Math.max(48, bottom - y);
    const rightHeight = Math.max(48, rightBottom - rightY);
    this.sideHUD(leftX, y, side, leftHeight, ['score', 'lines', 'level'], true);
    this.sideHUD(rightX, rightY, rightW, rightHeight, ['next', 'high', 'stats'], true);
  }

  wellFrame(x, y, width, height, scale) {
    const left = round(x), top = round(y), right = round(x + width), bottom = round(y + height);
    const w = right - left, h = bottom - top;
    const sourceWidth = this.frame.naturalWidth, sourceHeight = this.frame.naturalHeight;
    if (!sourceWidth) {
      this.hudPanel(left, top, w, h);
    } else if (width === WELL_W * scale) {
      this.ctx.drawImage(this.frame, left, top, w, h);
    } else {
      // Fit the wider shared well while keeping the side trim at tile scale.
      const edge = Math.max(1, round(4 * scale));
      this.ctx.drawImage(this.frame, 0, 0, 8, sourceHeight, left, top, edge, h);
      this.ctx.drawImage(this.frame, 8, 0, sourceWidth - 16, sourceHeight, left + edge, top, w - 2 * edge, h);
      this.ctx.drawImage(this.frame, sourceWidth - 8, 0, 8, sourceHeight, right - edge, top, edge, h);
    }
  }

  modeWell(left, top, scale, sourceX, destX, width, spawnHeight) {
    this.wellFrame(left, top, (width + 8) * scale, WELL_H * scale, scale);
    const x = left + 4 * scale;
    const y = top + 4 * scale;
    this.blit([destX, 240, width, spawnHeight], x, y, width * scale, spawnHeight * scale);
    this.blit([sourceX, 48 + spawnHeight, width, 176 - spawnHeight],
      x, y + spawnHeight * scale, width * scale, (176 - spawnHeight) * scale);
  }

  computerWell(x, y, scale) {
    const shared = this.mode === 'with';
    const width = shared ? SHARED_WELL_W : WELL_W;
    this.modeWell(x, y, scale, shared ? 80 : 16, 0, width - 8, shared ? 32 : 16);
    this.wellRect = [round(x), round(y), round(width * scale), round(WELL_H * scale)];
  }

  caption(text, x, y, width, size, color = '#bef2ff') {
    this.ctx.font = `${size}px Cart, monospace`;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'top';
    this.ctx.fillStyle = color;
    this.ctx.fillText(text, x, y, width);
  }

  landscapeComputerGame(w, h) {
    const shared = this.mode === 'with';
    const pad = 6;
    const headerWidth = Math.min(w - PAUSE_CORNER - 2 * pad, 440);
    const headerX = (w - headerWidth) / 2;
    const unit = Math.min(1.6, headerWidth / 230);
    const headerBottom = Math.max(41, 37 * unit + 2);
    const pair = !shared;
    const playTop = headerBottom + (pair ? 16 : 7);
    const playHeight = h - playTop - 2 * pad;
    const lane = Math.min(w * .28, 202) + pad;
    const fieldWidth = w - 2 * lane;
    const playerWell = shared ? SHARED_WELL_W : WELL_W;
    const fieldGap = pair ? 14 : 0;
    const scale = Math.min((fieldWidth - fieldGap - 2 * pad) / (playerWell + (pair ? WELL_W : 0)), playHeight / WELL_H);
    if (scale <= 0 || unit <= 0) return;

    this.hudPanel(headerX, 3, headerWidth, headerBottom - 3);
    const cell = headerWidth / 4;
    const center = slot => headerX + cell * (slot + .5);
    this.metric('next', center(0), 8, cell - 5, unit, 16 * unit);
    this.metric('score', center(1), 8, cell - 5, unit);
    this.metric(shared ? 'cpuNext' : 'lines', center(2), 8, cell - 5, unit, 16 * unit);
    this.metric('best', center(3), 8, cell - 5, unit);

    const playerWidth = playerWell * scale;
    const playerX = lane + (fieldWidth - (pair ? playerWidth * 2 + fieldGap : playerWidth)) / 2;
    this.computerWell(playerX, playTop, scale);
    if (shared) {
      const railWidth = lane - 16;
      this.metric('lines', w - lane + railWidth / 2, Math.max(playTop, PAUSE_CORNER + pad),
        railWidth, Math.min(unit, railWidth / 46));
    } else {
      const cpuX = playerX + playerWidth + fieldGap;
      this.modeWell(cpuX, playTop, scale, 160, 160, 80, 16);
      this.caption(this.words.cpu, cpuX + playerWidth / 2, playTop - 14,
        playerWidth - 4, Math.min(10, 8 * unit));
    }
  }

  paint() {
    if (!this.nes) return;
    const w = this.canvas.width, h = this.canvas.height;
    if (w < 2 || h < 2) return;
    this.ctx.clearRect(0, 0, w, h);
    if (this.scene === 'scores') {
      if (!this.resultBar.hidden) {
        const available = this.resultBar.offsetTop - 14;
        this.hudPanel(3, 3, w - 6, available);
        this.scores(w, available);
      }
      return;
    }
    if (!GAME.has(this.scene) || (this.mode !== 'solo' && this.scene === 'dance')) {
      const k = Math.min(w / 256, h / 240);
      this.blit([0, 0, 256, 240], (w - 256 * k) / 2, (h - 240 * k) / 2, 256 * k, 240 * k);
      return;
    }

    if (!this.landscape) this.portrait(w, h);
    else if (this.mode === 'solo') this.landscapeGame(w, h);
    else this.landscapeComputerGame(w, h);
  }
}
