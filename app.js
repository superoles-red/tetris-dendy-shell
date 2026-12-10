import { Engine } from './engine.js';
import { Compositor } from './compositor.js';
import { readScene, createGameStart, gameModes, readGameMode, versusPlayerOut, reseedGame,
  enteringInitials, gameOverReady, endGameWait } from './cartridge.js';
import { SHUFFLE, TRACKS } from './cartridge-audio.js';
import { bindControls } from './controls.js';
import { bindInstall } from './install.js';
import { translations, preferredLanguage } from './locale.js';
import { bindPhoneInsets } from './viewport.js';
import { openSavedRun, saveOnExit } from './saved-run.js';
import { openShareBuild } from './share-build.mjs';
import { exportGameZip, loadPackage, mountPackage, PackageFormatError, readPackage, savePackage } from './game-package.js';
import { bindTitleCanvas, titleBorder } from './title-screen.js';
import { addRecord, bestForMode, editingRecord, limitRecordName, loadRecords, readPlayerLevel,
  readPlayerResult, readRankedResult, recordName, seedRanking } from './rankings.js';

bindPhoneInsets();

const byId = id => document.getElementById(id);
const game = byId('game');
const overlay = byId('overlay');
const notice = byId('notice');
const afterGame = byId('after-game');
const gameOverNext = byId('game-over-next');
const resultBar = byId('result-bar');
const recordInput = byId('record-input');
const recordsTable = byId('records-table');
const packageFile = byId('package-file');
const titleCanvas = byId('title-animation');
const paintTitle = bindTitleCanvas(titleCanvas);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const packageText = {
  en: {
    add: 'Add game ZIP', replace: 'Replace game ZIP',
    hint: 'Select your game ZIP from Files. You only need to do this once.',
    importing: 'Checking and saving your game ZIP…',
    invalid: 'This ZIP is incomplete or incompatible. Select a Tetris Dendy game package.',
    storage: 'Could not open or save the game on this device. Check available storage and try again.',
    saving: 'Preparing offline play…',
    failed: 'Offline startup is unavailable. Reopen the game online and try again.',
    update: 'Check for update', checking: 'Checking for an update…',
    latest: 'You have the latest version.', reloading: 'Applying the update…',
    offline: 'Connect to the internet to check for updates.',
    pending: 'Reopen the game to finish updating.', updateFailed: 'Could not check for updates. Try again.'
  },
  ru: {
    add: 'Загрузить пакет игры', replace: 'Заменить пакет игры',
    hint: 'Выбери ZIP с игрой в «Файлах». Это нужно сделать один раз.',
    importing: 'Проверяем и сохраняем ZIP…',
    invalid: 'ZIP неполный или несовместимый. Выбери пакет игры Tetris Dendy.',
    storage: 'Не удалось открыть или сохранить игру. Проверь свободное место и попробуй снова.',
    saving: 'Готовим запуск без интернета…',
    failed: 'Не удалось подготовить запуск офлайн. Открой игру с интернетом и попробуй снова.',
    update: 'Проверить обновление', checking: 'Проверяем обновление…',
    latest: 'У вас последняя версия игры.', reloading: 'Устанавливаем обновление…',
    offline: 'Для проверки обновлений нужен интернет.',
    pending: 'Открой игру заново, чтобы применить обновление.', updateFailed: 'Не удалось проверить обновление. Попробуй ещё раз.'
  }
};
const renderer = new Compositor(byId('picture'), resultBar);
const menus = ['home', 'confirm', 'setup', 'pause', 'settings', 'records', 'record-edit', 'record-confirm'];
const SAVE_INTERVAL = 6000;
const bindings = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'down',
  ArrowUp: 'a', KeyX: 'a', KeyZ: 'b'
};
const levels = Array.from({ length: 10 }, (_, n) => n);
const rows = [0, 3, 6, 9, 12];
const volumes = [0, 10, 25, 50, 100];
const musicTracks = [SHUFFLE, ...TRACKS];
const settings = { mode: 'solo', level: 0, handicap: 0, track: SHUFFLE, sound: 100, musicVolume: 100, language: preferredLanguage() };
try {
  const s = JSON.parse(localStorage.getItem('tengen-settings')) || {};
  if (s.language === 'en' || s.language === 'ru') settings.language = s.language;
  if (gameModes.includes(s.mode)) settings.mode = s.mode;
  if (levels.includes(s.level)) settings.level = s.level;
  if (rows.includes(s.handicap)) settings.handicap = s.handicap;
  const track = s.track ?? s.music;
  if (musicTracks.includes(track)) settings.track = track;
  if (s.muted) settings.sound = 0;
  if (s.muted || track === 0) settings.musicVolume = 0;
  if (volumes.includes(s.sound)) settings.sound = s.sound;
  if (volumes.includes(s.musicVolume)) settings.musicVolume = s.musicVolume;
} catch { /* Storage is optional. */ }

let view = 'home';
let settingsReturn = 'home';
let activeScene = 'boot';
let activeMode = 'solo';
let playerOut = false;
let lastResult = null;
let runStart = null;
let menuCheckpoint = null;
let observedEnd = false;
let loaded = false;
let packageBusy = true;
let packageStatus = '';
let updateStatus = '';
let offlineStatus = window.isSecureContext && 'serviceWorker' in navigator ? 'saving' : 'failed';
let packageImages = null;
let records = loadRecords();
let pendingRecord = null;
let recordsAfterGame = false;
let menuMusicUnlocked = false;
let runStore = null;
let activeRun = null;
let savedInfo = null;
let confirmIntent = null;
let nextSaveAt = 0;
let savePending = 0;
let saveRevision = 0;
let pageLeaving = false;
const runId = () => globalThis.crypto?.randomUUID?.() ?? Date.now() + '-' + Math.random();
const owner = runId();
const heldInputs = new Map();
const padButtons = new Map([...document.querySelectorAll('[data-button]')].map(node => [node.dataset.button, node]));
const engine = new Engine({ onFrame, onError: fail });
const controls = bindControls({ pad: document.querySelector('.pad'), setInput, pause });
const installation = bindInstall({
  language: settings.language,
  canReload: manual => !packageBusy && savePending === 0 &&
    (view === 'home' || (manual && view === 'settings' && !isPauseSettings())),
  onOfflineStatus: state => {
    offlineStatus = state;
    renderPackageMenu();
  },
  onContinue: () => {
    byId(view === 'settings' ? 'reopen-install' : homeAction()).focus({ preventScroll: true });
    unlockMenuMusic();
  }
});
const refreshChoices = [];

function homeAction() {
  if (!loaded) return 'load-package';
  return savedInfo ? 'continue-run' : 'play';
}

function renderPackageMenu() {
  const text = packageText[settings.language];
  const home = view === 'home';
  const frontSettings = view === 'settings' && !isPauseSettings();
  byId('art').hidden = !home || !loaded;
  byId('package-title').hidden = !home || loaded;
  byId('panel').classList.toggle('awaiting-package', home && !loaded);
  byId('package-hint').hidden = loaded;
  byId('package-hint').textContent = text.hint;
  byId('load-package').hidden = loaded;
  byId('load-package').disabled = packageBusy;
  byId('load-package').textContent = text.add;
  byId('maintenance').hidden = !frontSettings;
  byId('share-build-action').hidden = !frontSettings;
  byId('share-build-action').textContent = settings.language === 'ru' ? 'Поделиться сборкой' : 'Share build';
  byId('replace-package').hidden = !frontSettings || !loaded;
  byId('replace-package').disabled = packageBusy;
  byId('replace-package').textContent = text.replace;
  byId('check-update').textContent = text.update;
  byId('check-update').disabled = packageBusy || updateStatus === 'checking' || updateStatus === 'reloading';
  const maintenanceStatus = packageStatus || updateStatus;
  byId('update-status').textContent = text[maintenanceStatus] || '';
  byId('update-status').hidden = !maintenanceStatus;
  byId('play').hidden = byId('records').hidden = !loaded;
  byId('play').disabled = byId('continue-run').disabled = packageBusy;
  byId('start').disabled = !loaded;
  byId('package-offline').hidden = !home || !loaded || offlineStatus === 'ready';
  byId('package-offline').textContent = text[offlineStatus] || '';
  byId('package-status').hidden = !packageStatus || !home;
  byId('package-status').textContent = text[packageStatus] || '';
}

function syncMenuMusic() {
  if (!loaded || document.hidden || !isFrontMenu()) return;
  const animate = view === 'home' && !reducedMotion.matches;
  if (!animate) titleCanvas.hidden = true;
  engine.playMenuMusic(menuMusicUnlocked ? settings.musicVolume : 0, animate ? paintTitle : null);
}
reducedMotion.addEventListener('change', syncMenuMusic);
function unlockMenuMusic() {
  if (isFrontMenu()) {
    menuMusicUnlocked = true;
    syncMenuMusic();
  }
}
function isFrontMenu() {
  return view === 'home' || view === 'setup' || (view === 'confirm' && !isPauseConfirmation()) || view === 'records' ||
    (view === 'settings' && !isPauseSettings());
}

function isPauseSettings() {
  return view === 'settings' && settingsReturn === 'pause';
}

function isPauseConfirmation() {
  return view === 'confirm' && (confirmIntent === 'restart' || confirmIntent === 'exit');
}

function applyMix() {
  engine.setMix({ sound: settings.sound, music: settings.musicVolume, track: settings.track });
}
function settingsChanged(previewTrack) {
  if (isPauseSettings()) {
    applyMix();
    if (previewTrack) engine.previewMusic(settings.musicVolume);
  } else if (view === 'settings') {
    syncMenuMusic();
  }
  try { localStorage.setItem('tengen-settings', JSON.stringify(settings)); } catch {}
  for (const refresh of refreshChoices) refresh();
}

function setInput(source, button, down) {
  if (down) {
    if (view !== 'game' || playerOut || heldInputs.has(source)) return;
    heldInputs.set(source, button);
    engine.wakeAudio();
    engine.setButton(button, true);
    padButtons.get(button)?.classList.add('held');
  } else {
    const held = heldInputs.get(source);
    heldInputs.delete(source);
    if (held && ![...heldInputs.values()].includes(held)) {
      engine.setButton(held, false);
      padButtons.get(held)?.classList.remove('held');
    }
  }
}
function releaseAll() {
  controls.clear();
  heldInputs.clear();
  for (const node of padButtons.values()) node.classList.remove('held');
  engine.clearButtons();
}

function menu(name) {
  if (packageBusy && packageStatus === 'importing') return;
  if (isPauseSettings()) engine.stopPreview();
  view = name;
  overlay.dataset.menu = name;
  const inGame = name === 'pause' || isPauseSettings() || isPauseConfirmation();
  overlay.hidden = false;
  overlay.classList.toggle('in-game', inGame);
  game.hidden = !inGame;
  game.inert = true;
  byId('panel').className = name === 'home' ? 'panel cover' : 'panel dialog';
  byId('settings-install').hidden = inGame;
  for (const id of menus) byId(id + '-menu').hidden = id !== name;
  notice.hidden = true;
  packageStatus = '';
  if (view !== 'settings' && updateStatus !== 'checking') updateStatus = '';
  renderPackageMenu();
  if (name === 'records') renderRecords();
  const first = {
    home: homeAction(), confirm: 'confirm-no', setup: 'start',
    pause: 'resume', settings: 'settings-back', records: 'records-back',
    'record-edit': 'record-edit-title', 'record-confirm': 'record-confirm-no'
  }[name];
  byId(first).focus({ preventScroll: true });
  if (name === 'home') installation.checkReady();
  syncMenuMusic();
}
function pause(save = true) {
  if (view !== 'game') return;
  releaseAll();
  engine.setPaused(true);
  if (save) saveCurrentRun();
  menu('pause');
}
function resume() {
  engine.wakeAudio();
  view = 'game';
  game.hidden = false;
  game.inert = false;
  overlay.hidden = true;
  renderer.resize();
  engine.start();
  if (document.hidden) pause();
}
function enterRun(scene = 'play') {
  nextSaveAt = 0;
  observedEnd = false;
  pendingRecord = null;
  afterGame.hidden = true;
  gameOverNext.hidden = true;
  resultBar.hidden = true;
  game.classList.remove('scores');
  activeScene = scene;
  activeMode = readGameMode(engine.nes);
  playerOut = false;
  lastResult = null;
  game.dataset.scene = scene;
  delete game.dataset.playerOut;
  renderBestScore();
  applyMix();
  engine.setMuted(false);
  resume();
}
function restart() {
  if (!runStart) return;
  releaseAll();
  engine.restoreStart(runStart);
  // Restoring the start snapshot also restores its piece generator seed.
  reseedGame(engine.nes);
  seedRanking(engine.nes, records, readGameMode(engine.nes));
  if (!activeRun) activeRun = { id: runId(), fresh: true };
  enterRun();
  saveCurrentRun();
}
function home() {
  releaseAll();
  engine.setPaused(true);
  runStart = null;
  activeRun = null;
  menu('home');
}

function renderSavedMenu() {
  const t = translations[settings.language];
  const pauseAction = confirmIntent === 'restart' || confirmIntent === 'exit';
  byId('play').textContent = t.setup;
  byId('play').classList.toggle('primary', !savedInfo);
  byId('continue-run').hidden = !loaded || !savedInfo;
  byId('continue-run').textContent = t.continueRun;
  const action = confirmIntent === 'restart' ? [t.restartPrompt, t.restartNote] :
    confirmIntent === 'exit' ? [t.exitPrompt, t.exitNote] :
    confirmIntent === 'replace' ? [t.replacePrompt, t.replaceNote] : [t.resumePrompt, ''];
  byId('confirm-title').textContent = action[0];
  byId('confirm-note').textContent = action[1];
  byId('confirm-note').hidden = !action[1];
  byId('confirm-preview').hidden = pauseAction;
  byId('confirm-no').textContent = t.no;
  byId('confirm-yes').textContent = t.yes;
  byId('saved-level').textContent = savedInfo ? t.level + ' ' + savedInfo.level : '';
  byId('saved-mode').textContent = savedInfo ? t.modes[savedInfo.mode ?? 'solo'] : '';
  const thumbnail = byId('saved-thumbnail');
  thumbnail.hidden = !savedInfo?.thumbnail;
  if (savedInfo?.thumbnail) thumbnail.src = savedInfo.thumbnail;
  else thumbnail.removeAttribute('src');
}

function renderBestScore() {
  byId('game-best-label').textContent = translations[settings.language].best;
  byId('game-best-value').textContent = String(bestForMode(records, activeMode)).padStart(6, '0');
}

function observeSave(operation) {
  const revision = ++saveRevision;
  savePending++;
  return operation.then(info => {
    if (revision === saveRevision) {
      savedInfo = info;
      renderSavedMenu();
    }
    return info;
  }).finally(() => {
    savePending--;
    if (view === 'home') installation.checkReady();
  });
}

function saveCurrentRun(exiting = false) {
  const run = activeRun;
  if (!runStore || !run || !runStart) return;
  const nes = engine.nes;
  if (!['play', 'dance'].includes(readScene(nes))) return;
  const info = {
    id: run.id, owner, savedAt: Date.now(),
    mode: activeMode,
    level: readPlayerLevel(nes, activeMode) ?? settings.level,
    thumbnail: renderer.thumbnail()
  };
  const initial = run.fresh ? runStart : undefined;
  const checkpoint = engine.captureProgress();
  if (exiting) saveOnExit(info, checkpoint);
  const operation = runStore.save(info, checkpoint, initial);
  run.fresh = false;
  nextSaveAt = performance.now() + SAVE_INTERVAL;
  return observeSave(operation).then(saved => saved?.id === run.id && saved?.owner === owner, () => {
    if (initial && activeRun === run) run.fresh = true;
    return false;
  });
}

function finishCurrentRun() {
  if (!runStore || !activeRun) return;
  const id = activeRun.id;
  activeRun = null;
  if (savedInfo?.id === id) {
    savedInfo = null;
    renderSavedMenu();
  }
  observeSave(runStore.finish(id, owner)).catch(() => {});
}

function confirmRun(intent) {
  confirmIntent = intent;
  byId('confirm-status').hidden = true;
  renderSavedMenu();
  menu('confirm');
}

function cancelConfirmation() {
  if (byId('confirm-no').disabled) return;
  if (!isPauseConfirmation()) {
    menu('home');
    return;
  }
  const trigger = confirmIntent === 'exit' ? 'main-menu' : 'restart';
  menu('pause');
  byId(trigger).focus({ preventScroll: true });
}

async function exitCurrentRun() {
  const yes = byId('confirm-yes'), no = byId('confirm-no');
  yes.disabled = no.disabled = true;
  try {
    if (!activeRun || await saveCurrentRun()) {
      home();
    } else {
      const status = byId('confirm-status');
      status.textContent = translations[settings.language].saveFailed;
      status.hidden = false;
    }
  } finally {
    yes.disabled = no.disabled = false;
  }
}

async function continueSavedRun() {
  if (!savedInfo || !runStore) return;
  const yes = byId('confirm-yes');
  yes.disabled = true;
  try {
    const slot = await runStore.take(savedInfo.id, owner);
    if (view !== 'confirm' || confirmIntent !== 'continue') return;
    if (!slot) {
      await observeSave(runStore.read());
      menu('home');
      return;
    }
    engine.setPaused(true);
    engine.restoreProgress(slot.checkpoint);
    settings.mode = readGameMode(engine.nes);
    seedRanking(engine.nes, records, settings.mode);
    settingsChanged(false);
    runStart = slot.initial;
    activeRun = { id: slot.info.id, fresh: false };
    enterRun(readScene(engine.nes));
  } catch {
    menu('home');
  } finally {
    yes.disabled = false;
  }
}

function fitRecordNames() {
  if (recordsTable.hidden || view !== 'records') return;
  for (const slot of recordsTable.querySelectorAll('.record-name-slot')) {
    const name = slot.firstElementChild;
    name.style.fontSize = '';
    const width = name.getBoundingClientRect().width;
    if (width > slot.clientWidth) {
      const size = parseFloat(getComputedStyle(name).fontSize);
      name.style.fontSize = (size * slot.clientWidth / width) + 'px';
    }
  }
}
new ResizeObserver(() => requestAnimationFrame(fitRecordNames)).observe(recordsTable);
document.fonts.ready.then(fitRecordNames);

function renderRecords() {
  const tbody = byId('record-rows');
  const t = translations[settings.language];
  tbody.replaceChildren();
  records.forEach((entry, index) => {
    const row = tbody.insertRow();
    row.insertCell().textContent = index + 1;
    const slot = document.createElement('span');
    slot.className = 'record-name-slot';
    const name = document.createElement('bdi');
    name.textContent = recordName(entry);
    slot.append(name);
    row.insertCell().append(slot);
    row.insertCell().textContent = t.shortModes[entry.mode ?? 'solo'];
    row.insertCell().textContent = entry.score;
    row.insertCell().textContent = entry.lines;
  });
  recordsTable.hidden = records.length === 0;
  byId('records-empty').hidden = records.length > 0;
  byId('records-replay').hidden = !recordsAfterGame;
  byId('records-back').textContent = recordsAfterGame ? t.mainMenu : t.back;
  fitRecordNames();
}

function openRecordEditor(result) {
  if (!result) return false;
  pendingRecord = result;
  releaseAll();
  engine.setPaused(true);
  recordInput.value = '';
  byId('record-submit').disabled = true;
  menu('record-edit');
  return true;
}

function updateRecordInput(event) {
  if (event.isComposing) return;
  const limited = limitRecordName(recordInput.value);
  if (limited !== recordInput.value) recordInput.value = limited;
  byId('record-submit').disabled = limited.trim().length === 0;
}
recordInput.addEventListener('input', updateRecordInput);
recordInput.addEventListener('compositionend', updateRecordInput);

byId('record-form').addEventListener('submit', event => {
  event.preventDefault();
  if (view !== 'record-edit' || !pendingRecord) return;
  const name = limitRecordName(recordInput.value);
  if (!name.trim()) return;
  pendingRecord.name = name;
  byId('record-confirm-name').firstElementChild.textContent = name;
  menu('record-confirm');
});

byId('record-confirm-no').onclick = () => {
  menu('record-edit');
  recordInput.focus();
};
byId('record-confirm-yes').onclick = () => {
  if (view !== 'record-confirm' || !pendingRecord?.name) return;
  records = addRecord(pendingRecord, records);
  pendingRecord = null;
  recordsAfterGame = true;
  menu('records');
};

function showMessage(message) {
  overlay.dataset.menu = 'notice';
  overlay.hidden = false;
  game.hidden = true;
  byId('art').hidden = true;
  byId('package-title').hidden = true;
  byId('maintenance').hidden = true;
  byId('package-offline').hidden = true;
  byId('package-status').hidden = true;
  byId('panel').className = 'panel dialog';
  for (const id of menus) byId(id + '-menu').hidden = true;
  notice.hidden = false;
  notice.textContent = message;
}
function fail(error) {
  view = 'error';
  engine.setPaused(true);
  showMessage(translations[settings.language].error);
  console.error(error);
}

// Feed the selected options to the native menus. Short batches leave the UI
// responsive during startup on phones.
async function begin() {
  if (!loaded || view === 'starting' || view === 'error') return;
  view = 'starting';
  releaseAll();
  engine.setPaused(true);
  engine.wakeAudio();
  engine.setMuted(true);
  showMessage(translations[settings.language].starting);
  try {
    const scene = readScene(engine.nes);
    if ((scene === 'scores' && !enteringInitials(engine.nes)) || scene === 'title') {
      menuCheckpoint = engine.captureStart();
    } else if (scene !== 'boot') {
      // A fresh run after leaving a game can retain the last completed ranking.
      if (menuCheckpoint) engine.restoreStart(menuCheckpoint);
      else engine.reset();
    }
    const mode = settings.mode;
    const advance = createGameStart({ mode, level: settings.level, handicap: settings.handicap, music: engine.startMusic(settings.track) });
    let frames = 0;
    let rankingSeeded = false;
    while (true) {
      await new Promise(requestAnimationFrame);
      const deadline = performance.now() + 12;
      do {
        if (!rankingSeeded && ['title', 'scores'].includes(readScene(engine.nes))) {
          seedRanking(engine.nes, records, mode);
          rankingSeeded = true;
        }
        if (advance(engine.nes)) {
          if (!rankingSeeded) seedRanking(engine.nes, records, mode);
          applyMix();
          runStart = engine.captureStart();
          activeRun = { id: runId(), fresh: true };
          enterRun();
          return;
        }
        engine.nes.frame();
        if (++frames > 540) throw new Error('Картридж не перешёл в выбранный режим.');
      } while (performance.now() < deadline);
    }
  } catch (error) { fail(error); }
}

function onFrame(buffer, nes, present = true) {
  if (view !== 'game') return;
  let scene = readScene(nes);
  if (scene === 'boot') scene = activeScene;
  // The cartridge blanks the PPU while it writes the ranking screen.
  // Leave the last complete picture visible until the table is ready.
  if (scene === 'scores' && !nes.ppu.f_bgVisibility) return;
  if (scene !== activeScene) {
    releaseAll();
    activeScene = scene;
    game.dataset.scene = scene;
  }
  if (activeMode !== 'solo' && scene === 'play' && !playerOut) {
    lastResult = readPlayerResult(nes, engine.language, activeMode) ?? lastResult;
    if (activeMode === 'vs' && versusPlayerOut(nes)) {
      playerOut = true;
      game.dataset.playerOut = '';
      releaseAll();
    }
  }
  if (!observedEnd && (playerOut || scene === 'gameover' || scene === 'scores')) {
    observedEnd = true;
    finishCurrentRun();
  }
  if (observedEnd && ['title','demo','mode','level','music','handicap'].includes(scene)) {
    home();
    return;
  }
  const canAdvance = (playerOut && scene !== 'scores') || (scene === 'gameover' && gameOverReady(nes));
  if (gameOverNext.hidden === canAdvance) gameOverNext.hidden = !canAdvance;
  const showResults = scene === 'scores';
  if (resultBar.hidden === showResults) {
    resultBar.hidden = !showResults;
    game.classList.toggle('scores', showResults);
  }
  if (showResults) {
    if (activeMode !== 'solo' && openRecordEditor(lastResult)) return;
    if (enteringInitials(nes)) {
      const row = editingRecord(nes);
      if (row !== null && openRecordEditor(readRankedResult(nes, row, engine.language, activeMode))) return;
    }
    afterGame.hidden = false;
  }
  if (present) {
    renderer.draw(buffer, scene, nes);
    if (runStore && activeRun && ['play', 'dance'].includes(scene) && performance.now() >= nextSaveAt) {
      nextSaveAt = performance.now() + SAVE_INTERVAL;
      // The PPU calls onFrame before the CPU finishes the current frame.
      const run = activeRun;
      setTimeout(() => { if (activeRun === run) saveCurrentRun(); }, 0);
    }
  }
}

function localize() {
  const lang = settings.language;
  const t = translations[lang];
  document.documentElement.lang = lang;
  document.title = t.pageTitle;
  const art = byId('art');
  const title = 'assets/title' + (lang === 'ru' ? '-ru' : '');
  if (packageImages) {
    art.querySelector('img').src = packageImages[title + '.png'];
  }
  art.querySelector('img').alt = t.titleArt;
  const text = {
    '#play': t.setup, '#setup-menu h1': t.setup, '#start': t.start, '#setup-back': t.back,
    '#pause-menu h1': t.pause, '#resume': t.resume, '#restart': t.restart, '#main-menu': t.mainMenu,
    '#pause-settings': t.settings, '#settings-menu h1': t.settings, '#settings-back': t.back, '#after-game': t.playAgain,
    '#record-edit-title': t.newRecord, '#record-label': t.recordName,
    '#record-submit': t.saveRecord, '#game-over-next': t.showResults,
    '#record-confirm-title': t.saveRecordPrompt, '#record-confirm-yes': t.yes, '#record-confirm-no': t.no,
    '#records-replay': t.playAgain,
    '#records': t.records, '#records-menu h1': t.records, '#records-back': t.back,
    '#records-empty': t.emptyRecords, '#records-name': t.recordName, '#records-mode': t.mode,
    '#records-score': t.recordScore, '#records-lines': t.recordLines
  };
  for (const [selector, value] of Object.entries(text)) document.querySelector(selector).textContent = value;
  byId('home-settings').title = t.settings;
  const labels = {
    '#machine': t.pageTitle, '#game': t.game, '#overlay': t.gameMenu, '#picture': t.field,
    '.pad': t.controls, '#pause-key': t.pause, '#home-settings': t.settings
  };
  for (const [selector, label] of Object.entries(labels)) document.querySelector(selector).setAttribute('aria-label', label);
  byId('pause-key').title = t.pause + ' · Esc';
  const shortcuts = { left: '←', right: '→', down: '↓', a: 'X / ↑', b: 'Z' };
  for (const [key, node] of padButtons) {
    node.setAttribute('aria-label', t[key]);
    node.title = t[key] + ' · ' + shortcuts[key];
  }
  installation.setLanguage(lang);
  renderer.words = t;
  renderBestScore();
  renderSavedMenu();
  renderPackageMenu();
}

function addChoice(container, key, values, read, change, format = String) {
  const row = document.createElement('div');
  row.className = 'choice';
  const center = document.createElement('div');
  const heading = document.createElement('small');
  const output = document.createElement('output');
  center.append(heading, output);
  function arrow(direction) {
    const button = document.createElement('button');
    const image = document.createElement('img');
    image.className = 'package-arrow';
    image.alt = '';
    button.append(image);
    button.onclick = () => {
      change(values[(values.indexOf(read()) + direction + values.length) % values.length]);
      settingsChanged(key === 'music' || key === 'track');
    };
    return button;
  }
  const previous = arrow(-1), next = arrow(1);
  function refresh() {
    const t = translations[settings.language];
    const label = t[key];
    heading.textContent = label;
    output.setAttribute('aria-label', label);
    output.textContent = format(read(), t);
    previous.setAttribute('aria-label', t.previous + ' ' + label.toLowerCase());
    next.setAttribute('aria-label', t.next + ' ' + label.toLowerCase());
  }
  refresh();
  refreshChoices.push(refresh);
  row.append(previous, center, next);
  byId(container + '-choices').append(row);
}

function addLanguageSwitch(container) {
  const row = document.createElement('div');
  row.className = 'language-choice';
  row.setAttribute('role', 'group');
  const heading = document.createElement('small');
  row.append(heading);
  for (const [code, label] of [['ru', 'РУС'], ['en', 'ENG']]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.lang = code;
    button.dataset.language = code;
    button.textContent = label;
    button.setAttribute('aria-label', code === 'ru' ? 'Русский' : 'English');
    button.onclick = () => {
      if (code === settings.language) return;
      engine.setLanguage(code);
      settings.language = code;
      localize();
      if (isPauseSettings()) {
        engine.renderPausedFrame((buffer, nes) => renderer.draw(buffer, activeScene, nes));
      }
      settingsChanged(false);
    };
    row.append(button);
  }
  function refresh() {
    heading.textContent = translations[settings.language].language;
    row.setAttribute('aria-label', heading.textContent);
    for (const button of row.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.language === settings.language));
    }
  }
  refresh();
  refreshChoices.push(refresh);
  byId(container + '-choices').append(row);
}

addChoice('setup', 'mode', gameModes, () => settings.mode, mode => { settings.mode = mode; }, (mode, t) => t.modes[mode]);
addChoice('setup', 'level', levels, () => settings.level, n => { settings.level = n; });
addChoice('setup', 'rows', rows, () => settings.handicap, n => { settings.handicap = n; });
const trackText = (track, t) => track === SHUFFLE ? t.shuffle : t.tracks[track];
const volumeText = (n, t) => n ? n + '%' : t.off;
addChoice('settings', 'effects', volumes, () => settings.sound, n => { settings.sound = n; }, volumeText);
addChoice('settings', 'music', volumes, () => settings.musicVolume, n => { settings.musicVolume = n; }, volumeText);
addChoice('settings', 'track', musicTracks, () => settings.track, n => { settings.track = n; }, trackText);
addLanguageSwitch('settings');
localize();

byId('share-build-action').onclick = () => openShareBuild({
  game: 'Tetris Dendy', url: 'https://superoles-red.github.io/tetris-dendy-shell/',
  language: settings.language, exportZip: exportGameZip,
});
byId('load-package').onclick = byId('replace-package').onclick = () => packageFile.click();
byId('check-update').onclick = async () => {
  updateStatus = 'checking';
  renderPackageMenu();
  updateStatus = await installation.requestUpdate();
  renderPackageMenu();
};
packageFile.addEventListener('change', async () => {
  const [file] = packageFile.files;
  packageFile.value = '';
  if (!file || packageBusy) return;
  packageBusy = true;
  packageStatus = 'importing';
  renderPackageMenu();
  try {
    const parts = await readPackage(file);
    await savePackage(parts);
    if (loaded) {
      location.reload();
      return;
    }
    await activatePackage(parts);
    packageStatus = '';
  } catch (error) {
    packageStatus = error instanceof PackageFormatError ? 'invalid' : 'storage';
  }
  packageBusy = false;
  localize();
  installation.checkReady();
});

byId('records').onclick = () => {
  recordsAfterGame = false;
  menu('records');
};
byId('records-back').onclick = () => menu('home');
window.addEventListener('storage', event => {
  if (event.key === 'tengen-local-records' || event.key === null) {
    records = loadRecords();
    renderBestScore();
    if (view === 'records') renderRecords();
  }
});
byId('play').onclick = () => savedInfo ? confirmRun('replace') : menu('setup');
byId('continue-run').onclick = () => confirmRun('continue');
byId('confirm-no').onclick = cancelConfirmation;
byId('confirm-yes').onclick = () => {
  if (confirmIntent === 'restart') return restart();
  if (confirmIntent === 'exit') return exitCurrentRun();
  if (confirmIntent === 'replace') menu('setup');
  else continueSavedRun();
};
byId('setup-back').onclick = home;
byId('start').onclick = begin;
byId('resume').onclick = resume;
byId('restart').onclick = () => confirmRun('restart');
byId('main-menu').onclick = () => confirmRun('exit');
function openSettings(from) {
  settingsReturn = from;
  menu('settings');
}
function closeSettings() {
  menu(settingsReturn);
  byId(settingsReturn === 'pause' ? 'pause-settings' : 'home-settings').focus({ preventScroll: true });
}
byId('home-settings').onclick = () => openSettings('home');
byId('pause-settings').onclick = () => openSettings('pause');
byId('settings-back').onclick = closeSettings;
afterGame.onclick = byId('records-replay').onclick = () => {
  releaseAll();
  engine.setPaused(true);
  menu('setup');
};

function tapCartridge(button) {
  setInput('tap-' + button, button, true);
  setInput('tap-' + button, button, false);
}
function advanceGameOver() {
  if (view !== 'game') return;
  if (activeMode !== 'solo' && (playerOut || gameOverReady(engine.nes)) && openRecordEditor(lastResult)) return;
  endGameWait(engine.nes);
}
gameOverNext.onclick = advanceGameOver;
byId('screen').addEventListener('click', () => {
  if (view !== 'game') return;
  if (activeScene === 'dance') tapCartridge('a');
  if (activeScene === 'gameover') advanceGameOver();
});

for (const type of ['contextmenu', 'selectstart', 'dragstart', 'dblclick', 'gesturestart', 'gesturechange']) {
  document.addEventListener(type, event => {
    if (event.target === recordInput && ['contextmenu', 'selectstart', 'dblclick'].includes(type)) return;
    event.preventDefault();
  }, { passive: false });
}
document.addEventListener('wheel', event => {
  if (event.ctrlKey) event.preventDefault();
}, { passive: false });
window.addEventListener('keydown', event => {
  if (installation.isOpen() || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target === recordInput) return;
  if (packageBusy && packageStatus === 'importing') return;
  const code = event.code;
  if (event.isTrusted) unlockMenuMusic();
  if (view === 'game') {
    if ((activeScene === 'gameover' || !gameOverNext.hidden) && (code === 'Enter' || code === 'Space')) {
      event.preventDefault();
      if (!event.repeat) advanceGameOver();
    } else if (bindings[code]) {
      event.preventDefault();
      setInput(code, bindings[code], true);
    } else if (['Escape','KeyP','Space','Enter'].includes(code)) {
      event.preventDefault();
      if (!event.repeat) {
        if (code === 'Enter' && !resultBar.hidden && !afterGame.hidden) afterGame.click();
        else pause();
      }
    }
  } else if (code === 'Escape' || (code === 'KeyP' && view === 'pause')) {
    if (view === 'record-confirm' && code === 'Escape') {
      event.preventDefault();
      byId('record-confirm-no').click();
      return;
    }
    if (!['settings', 'pause', 'setup', 'confirm', 'records'].includes(view)) return;
    event.preventDefault();
    if (!event.repeat) {
      if (view === 'settings') closeSettings();
      else if (view === 'pause') resume();
      else if (view === 'confirm') cancelConfirmation();
      else home();
    }
  } else if (view === 'home' && code === 'Enter' && !event.target.closest('button')) {
    event.preventDefault();
    if (!event.repeat) byId(homeAction()).click();
  }
});
window.addEventListener('keyup', event => setInput(event.code, bindings[event.code], false));
window.addEventListener('pointerup', event => {
  // On iOS a touch can grant audio activation on release, after pointerdown.
  if (!event.isTrusted) return;
  if (view === 'game') engine.wakeAudio();
  else if (!installation.isOpen()) unlockMenuMusic();
}, { capture: true });
function suspend(save = true) {
  if (isPauseSettings()) engine.stopPreview();
  pause(save);
}
window.addEventListener('blur', suspend);
function hidePage() {
  if (!pageLeaving && (view === 'game' || view === 'pause' || isPauseSettings() || isPauseConfirmation())) saveCurrentRun(true);
  pageLeaving = true;
  engine.stopMenuMusic();
  suspend(false);
  engine.setAudioPageActive(false);
}
function showPage() {
  if (document.hidden) return;
  pageLeaving = false;
  engine.setAudioPageActive(true);
  syncMenuMusic();
}
window.addEventListener('pagehide', hidePage);
window.addEventListener('pageshow', showPage);
window.addEventListener('focus', showPage);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hidePage();
  else showPage();
});

async function activatePackage(parts) {
  const { images, previews } = await mountPackage(parts);
  packageImages = images;
  const arrow = packageImages['assets/arrow.png'];
  for (const image of document.querySelectorAll('.package-arrow, .direction img')) image.src = arrow;
  renderer.frame.src = images['assets/well.png'];
  engine.audio.previewFiles = previews;
  engine.load({ en: parts['game.nes'], ru: parts['game-ru.nes'] }, settings.language);
  const trim = titleBorder(engine.prepareTitle());
  document.documentElement.style.setProperty('--title-trim', `url("${trim}")`);
  runStore = await openSavedRun();
  if (runStore) await observeSave(runStore.read()).catch(() => {});
  loaded = true;
  syncMenuMusic();
}

try {
  const parts = await loadPackage();
  if (parts) await activatePackage(parts);
} catch {
  packageStatus = 'storage';
} finally {
  packageBusy = false;
  localize();
  installation.checkReady();
}
