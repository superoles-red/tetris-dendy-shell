const words = {
  en: {
    title: 'Install Tetris?', install: 'INSTALL GAME', play: 'OPEN IN BROWSER',
    open: 'INSTALL GAME', ios: 'Open the game in Safari. Tap Share, choose Add to Home Screen, then tap Add. Tetris will always be on your Home Screen.',
    chrome: 'In the browser menu, choose Install app or Add to Home screen, then Install.',
    samsung: 'Tap the install icon or choose Add page to → Home screen in the Samsung Internet menu.',
    safari: 'In Safari, choose File → Add to Dock.',
    desktop: 'Use the install option in the address bar or browser menu. You can also play here.',
    saving: 'Saving the game for offline play…',
    failed: 'Offline storage is unavailable. You can still play online.'
  },
  ru: {
    title: 'Установить Тетрис?', install: 'Установить игру', play: 'Открыть в браузере',
    open: 'Установить игру', ios: 'Откройте игру в Safari. Нажмите «Поделиться», выберите «На экран Домой» и нажмите «Добавить». Теперь Тетрис всегда будет с вами.',
    chrome: 'В меню браузера выберите «Установить приложение» или «Добавить на главный экран» → «Установить».',
    samsung: 'Нажмите значок установки или выберите «Добавить страницу» → «Главный экран» в меню Samsung Internet.',
    safari: 'В Safari выберите «Файл» → «Добавить в Dock».',
    desktop: 'Выберите установку в адресной строке или меню браузера. Можно также играть здесь.',
    saving: 'Сохраняем игру для запуска без интернета…',
    failed: 'Браузер не смог сохранить игру. Можно играть с подключением к сети.'
  }
};

const storageKey = 'tengen-install:' + new URL('.', import.meta.url).pathname;
const display = window.matchMedia('(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)');
function standalone() { return display.matches || navigator.standalone === true; }
function platformHint() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  if (/SamsungBrowser/i.test(ua)) return 'samsung';
  if (/Android/i.test(ua)) return 'chrome';
  if (/Macintosh.*Safari/i.test(ua) && !/Chrome|Chromium|Edg/i.test(ua)) return 'safari';
  return 'desktop';
}

let nativePrompt;
let installed = false;
let notify = () => {};
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  nativePrompt = event;
  installed = false;
  notify();
});
window.addEventListener('appinstalled', () => {
  installed = true;
  nativePrompt = null;
  notify();
});

function preference() {
  try { return localStorage.getItem(storageKey); } catch { return null; }
}
function remember(value) {
  try { localStorage.setItem(storageKey, value); } catch {}
}

function prepareOffline(status, canReload) {
  const workers = navigator.serviceWorker;
  if (!window.isSecureContext || !workers) {
    return { checkReady() {}, requestUpdate: async () => 'updateFailed' };
  }
  let reg;
  let reloading = false;
  let checking = false;
  let manualCheck = false;

  function releaseState() {
    const worker = workers.controller;
    if (!worker) return Promise.resolve(null);
    return new Promise(resolve => {
      const channel = new MessageChannel();
      const finish = result => {
        clearTimeout(timer);
        channel.port1.close();
        resolve(result);
      };
      const timer = setTimeout(() => finish(null), 1500);
      channel.port1.onmessage = event => finish(event.data);
      try { worker.postMessage({ type: 'tetris-check-release' }, [channel.port2]); }
      catch { finish(null); }
    });
  }

  function applyUpdate(manual) {
    if (reloading || document.hidden || !canReload(manual)) return false;
    reloading = true;
    location.reload();
    return true;
  }

  async function checkReady() {
    if (reloading || checking || manualCheck || document.hidden || !canReload()) return;
    checking = true;
    try {
      if ((await releaseState())?.fresh === false && !manualCheck) applyUpdate(false);
    } finally { checking = false; }
  }

  async function requestUpdate() {
    if (!navigator.onLine) return 'offline';
    manualCheck = true;
    try {
      const url = new URL('./release.json', import.meta.url);
      url.searchParams.set('check', Date.now());
      const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
      if (!response.ok) return 'updateFailed';
      const { build } = await response.json();
      if (!/^[a-f0-9]{20}$/.test(build)) return 'updateFailed';
      if ((await releaseState())?.documentBuild === build) return 'latest';

      const registration = reg ?? await workers.getRegistration();
      if (!registration) return 'updateFailed';
      registration.update().catch(() => {});
      const deadline = performance.now() + 6500;
      do {
        registration.waiting?.postMessage({ type: 'tetris-activate-release' });
        const release = await releaseState();
        if (release?.documentBuild === build) return 'latest';
        if (release?.activeBuild === build) return applyUpdate(true) ? 'reloading' : 'pending';
        await new Promise(resolve => setTimeout(resolve, 250));
      } while (performance.now() < deadline);
      return 'pending';
    } catch {
      return navigator.onLine ? 'updateFailed' : 'offline';
    } finally {
      manualCheck = false;
    }
  }

  function checkNetwork() {
    checkReady();
    if (reg && navigator.onLine && !document.hidden) reg.update().catch(() => {});
  }
  // A cached launch already has an active worker, even if register() is still
  // waiting for the network to check for a newer copy of the script.
  if (workers.controller?.state === 'activated') status('ready');
  workers.addEventListener('controllerchange', () => {
    if (workers.controller?.state === 'activated') status('ready');
    checkReady();
  });
  workers.addEventListener('message', event => {
    if (event.data?.type === 'tetris-release-ready') checkReady();
  });
  window.addEventListener('online', checkNetwork);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkNetwork(); });
  window.setInterval(checkNetwork, 5 * 60 * 1000);
  workers.ready.then(registration => {
    reg ??= registration;
    status('ready');
    checkReady();
  });
  workers.register(new URL('./sw.js', import.meta.url), { updateViaCache: 'none' }).then(registration => {
    reg = registration;
    if (reg.active) status('ready');
    const watch = () => {
      const worker = reg.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'redundant' && !reg.active) status('failed');
        if (worker.state === 'activated') { status('ready'); checkReady(); }
      });
    };
    watch();
    reg.addEventListener('updatefound', watch);
    checkReady();
  }).catch(() => { if (!workers.controller && !reg?.active) status('failed'); });
  return { checkReady, requestUpdate };
}

export function bindInstall({ onContinue, onOfflineStatus, canReload = () => true, language } = {}) {
  let lang = language || (/^ru\b/i.test(navigator.language) ? 'ru' : 'en');
  let text = words[lang] || words.en;
  const dialog = document.createElement('dialog');
  dialog.id = 'install-dialog';
  dialog.lang = lang;
  dialog.setAttribute('aria-labelledby', 'install-heading');
  dialog.innerHTML = `
    <img src="assets/icons/icon-192.png" alt="" width="112" height="112">
    <h1 id="install-heading"></h1>
    <p id="install-hint" hidden></p>
    <p id="install-offline" role="status" hidden></p>
    <button id="install-game" type="button" class="action primary"></button>
    <button id="continue-browser" type="button" class="action"></button>`;
  document.body.append(dialog);
  const install = dialog.querySelector('#install-game');
  const play = dialog.querySelector('#continue-browser');
  const hint = dialog.querySelector('#install-hint');
  const offline = dialog.querySelector('#install-offline');
  const reopen = document.createElement('button');
  reopen.id = 'reopen-install';
  reopen.type = 'button';
  reopen.className = 'action';
  reopen.lang = lang;
  reopen.textContent = text.open;
  reopen.hidden = true;
  document.getElementById('settings-install').append(reopen);
  dialog.querySelector('h1').textContent = text.title;
  install.textContent = text.install;
  play.textContent = text.play;
  let skipped = preference() === 'browser';
  let rememberedInstall = preference() === 'installed';
  let help = false;
  let busy = false;
  let offlineState = 'saving';
  const eligible = window.isSecureContext && 'serviceWorker' in navigator;
  const { checkReady, requestUpdate } = prepareOffline(state => {
    offlineState = state;
    onOfflineStatus?.(state);
    render();
  }, canReload);

  function close() {
    if (!dialog.hasAttribute('open')) return;
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
    onContinue?.();
  }
  function render() {
    if (nativePrompt && rememberedInstall) {
      rememberedInstall = false;
      skipped = true;
      remember('browser');
    }
    if (installed || standalone()) {
      rememberedInstall = true;
      remember('installed');
      close();
    }
    reopen.hidden = !eligible || (!skipped && !help) || installed || standalone() || rememberedInstall;
    hint.textContent = text[platformHint()];
    hint.hidden = !help;
    install.hidden = help && !nativePrompt;
    install.disabled = busy;
    offline.hidden = !help || offlineState === 'ready';
    offline.textContent = text[offlineState] || '';
  }
  function show() {
    if (!eligible || installed || standalone()) return;
    help = platformHint() === 'ios';
    render();
    if (!dialog.hasAttribute('open')) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      (install.hidden ? play : install).focus({ preventScroll: true });
    }
  }
  function continuePlaying() {
    skipped = true;
    remember('browser');
    close();
    render();
  }
  install.addEventListener('click', async () => {
    if (busy) return;
    if (!nativePrompt) {
      help = true;
      render();
      play.focus({ preventScroll: true });
      return;
    }
    const request = nativePrompt;
    nativePrompt = null;
    busy = true;
    try {
      // Trigger the OS dialog synchronously inside the user's click gesture.
      const promptResult = request.prompt();
      render();
      const choice = (await promptResult) || await request.userChoice;
      if (choice?.outcome === 'accepted') {
        installed = true;
        remember('installed');
      } else {
        help = true;
      }
    } catch { help = true; }
    finally {
      busy = false;
      render();
    }
  });
  play.addEventListener('click', continuePlaying);
  reopen.addEventListener('click', show);
  dialog.addEventListener('cancel', event => { event.preventDefault(); continuePlaying(); });
  notify = render;
  display.addEventListener?.('change', render);
  function setLanguage(language) {
    lang = language === 'ru' ? 'ru' : 'en';
    text = words[lang];
    dialog.lang = reopen.lang = lang;
    dialog.querySelector('h1').textContent = text.title;
    install.textContent = text.install;
    play.textContent = text.play;
    reopen.textContent = text.open;
    render();
  }
  render();
  if (!skipped && !rememberedInstall && !standalone()) show();
  return { isOpen: () => dialog.hasAttribute('open'), checkReady, requestUpdate, setLanguage };
}
