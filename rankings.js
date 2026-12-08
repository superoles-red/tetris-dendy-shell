import { gameModes } from './cartridge.js';

const storageKey = 'tengen-local-records';
const maxRecords = 15;
const scoreAddress = 0x043c;
const linesAddress = 0x0496;
const nameAddress = 0x04c3;
const alphabet = {
  en: ' ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  ru: ' АБВГДЕЖЁИЙКЛМНЪПРСТУФХШЭЮЯ'
};

export function recordName(record) {
  if (typeof record.name === 'string') return record.name;
  return record.initials.map(letter => alphabet[record.language][letter]).join('');
}

const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

export function limitRecordName(value) {
  const characters = segmenter ? Array.from(segmenter.segment(value), part => part.segment) : Array.from(value);
  return characters.slice(0, 10).join('');
}

export function loadRecords() {
  try {
    const entries = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(entries)) return trimRecords(entries.filter(validRecord));
  } catch { /* Some browsers block local storage. */ }
  return [];
}

function recordsForMode(records, mode) {
  return records.filter(entry => (entry.mode ?? 'solo') === mode);
}

function trimRecords(records) {
  return gameModes.flatMap(mode => recordsForMode(records, mode).sort((a, b) => b.score - a.score).slice(0, maxRecords))
    .sort((a, b) => b.score - a.score);
}

export function bestForMode(records, mode) {
  return recordsForMode(records, mode)[0]?.score ?? 0;
}

function validResult(entry) {
  return entry && (entry.language === 'ru' || entry.language === 'en') &&
    Number.isInteger(entry.score) && entry.score >= 0 && entry.score <= 999999 &&
    Number.isInteger(entry.lines) && entry.lines >= 0 && entry.lines <= 999;
}

function validRecord(entry) {
  if (!validResult(entry) || (entry.mode != null && !gameModes.includes(entry.mode))) return false;
  if (typeof entry.name === 'string') {
    return entry.name.trim().length > 0 && limitRecordName(entry.name) === entry.name;
  }
  return Array.isArray(entry.initials) && entry.initials.length === 3 &&
    entry.initials.every(letter => Number.isInteger(letter) && letter >= 0 && letter < 27);
}

export function addRecord(record, current) {
  const latest = loadRecords();
  const previous = latest.length ? latest : current;
  const entries = trimRecords([record, ...previous]);
  try { localStorage.setItem(storageKey, JSON.stringify(entries)); } catch {}
  return entries;
}

function writeDigits(ram, address, value, width) {
  const digits = String(value).padStart(width, '0');
  for (let i = 0; i < width; i++) ram[address + i] = digits.charCodeAt(i);
}

export function seedRanking(nes, records, mode) {
  const ram = nes.cpu.mem;
  const ranking = recordsForMode(records, mode);
  for (let row = 0; row < maxRecords; row++) {
    const entry = ranking[row];
    writeDigits(ram, scoreAddress + row * 6, entry?.score ?? 0, 6);
    writeDigits(ram, linesAddress + row * 3, entry?.lines ?? 0, 3);
    // The native table still needs its three tile codes when scoring a run.
    const letters = Array.from(entry ? recordName(entry).toUpperCase() : '');
    for (let i = 0; i < 3; i++) {
      ram[nameAddress + row * 3 + i] = entry ? Math.max(0, alphabet[nes.cartridgeLanguage ?? entry.language].indexOf(letters[i] ?? ' ')) : 0;
    }
  }
}

export function editingRecord(nes) {
  const ram = nes.cpu.mem;
  for (let offset = 0; offset < maxRecords * 3; offset++) {
    // The native initials cursor sets the high bits of the selected row.
    if (ram[nameAddress + offset] & 0xc0) return Math.floor(offset / 3);
  }
  return null;
}

export function readRankedResult(nes, row, language, mode) {
  const ram = nes.cpu.mem;
  const digits = (start, count) => Number(String.fromCharCode(...ram.subarray(start, start + count)));
  const result = { language, mode, score: digits(scoreAddress + row * 6, 6), lines: digits(linesAddress + row * 3, 3) };
  return validResult(result) ? result : null;
}

function readHudNumber(nes, row, first, count) {
  const start = 0x2000 + 32 * row + first;
  let value = null;
  for (let i = start; i < start + count; i++) {
    const tile = nes.ppu.vramMem[i];
    if (tile >= 0x30 && tile <= 0x39) value = (value ?? 0) * 10 + tile - 0x30;
  }
  return value;
}

export function readPlayerResult(nes, language, mode) {
  const score = readHudNumber(nes, 2, 7, 6);
  const lines = readHudNumber(nes, 4, 9, 4);
  const result = { score, lines, language, mode };
  return validResult(result) ? result : null;
}

export function readPlayerLevel(nes, mode) {
  return mode === 'with' ? readHudNumber(nes, 12, 2, 4) : readHudNumber(nes, 6, 11, 2);
}
