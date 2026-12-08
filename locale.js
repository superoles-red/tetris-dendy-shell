// Text drawn by the web controls. The game canvas and title use the selected cartridge.
export const translations = {
  en: {
    pageTitle: 'Tetris · Tengen', titleArt: 'Tengen presents Tetris',
    continueRun: 'CONTINUE', resumePrompt: 'CONTINUE GAME?', replacePrompt: 'START A NEW GAME?',
    replaceNote: 'Starting a new game will replace this saved game.', yes: 'YES', no: 'NO', setup: 'NEW GAME', start: 'START', back: 'BACK',
    restartPrompt: 'RESTART GAME?', restartNote: 'This will overwrite your current game.',
    exitPrompt: 'EXIT TO MAIN MENU?', exitNote: 'Your progress will be saved.',
    saveFailed: 'Could not save your progress. Try again or return to the pause menu.',
    newRecord: 'NEW RECORD', saveRecord: 'SAVE RECORD', saveRecordPrompt: 'SAVE RECORD?',
    showResults: 'VIEW RECORDS',
    records: 'RECORDS', emptyRecords: 'NO RECORDS YET', recordName: 'NAME', recordScore: 'SCORE', recordLines: 'LINES',
    mode: 'MODE', modes: { solo: 'SOLO', vs: 'VERSUS COMPUTER', with: 'WITH COMPUTER' },
    shortModes: { solo: 'SOLO', vs: 'VS CPU', with: 'WITH CPU' },
    best: 'HIGH SCORE', cpu: 'CPU',
    hud: { next: 'NEXT', cpuNext: 'CPU NEXT', score: 'SCORE', lines: 'LINES', level: 'LEVEL' },
    pause: 'PAUSE', resume: 'RESUME', settings: 'SETTINGS', restart: 'RESTART',
    mainMenu: 'MAIN MENU', playAgain: 'PLAY AGAIN',
    support: 'SUPPORT', supportHint: 'Support link coming later',
    level: 'LEVEL', rows: 'GARBAGE ROWS', music: 'MUSIC VOLUME', effects: 'SOUND VOLUME', track: 'TRACK',
    language: 'LANGUAGE', off: 'OFF', shuffle: 'SHUFFLE', tracks: ['SILENCE', 'LOGINSKA', 'BRADINSKY', 'KARINKA', 'TROIKA'],
    previous: 'Previous', next: 'Next', game: 'Game', gameMenu: 'Game menu',
    field: 'Tetris playfield and statistics', controls: 'Game controls',
    left: 'Move left', right: 'Move right', down: 'Soft drop',
    a: 'Rotate clockwise', b: 'Rotate counterclockwise', starting: 'STARTING…',
    error: 'The game could not start. Reload the page to try again.'
  },
  ru: {
    pageTitle: 'Тетрис · Тенген', titleArt: 'Тенген представляет Тетрис',
    continueRun: 'ПРОДОЛЖИТЬ', resumePrompt: 'ПРОДОЛЖИТЬ ИГРУ?', replacePrompt: 'НАЧАТЬ НОВУЮ ИГРУ?',
    replaceNote: 'Когда вы начнёте новую игру, она заменит эту сохранённую партию.', yes: 'ДА', no: 'НЕТ', setup: 'НОВАЯ ИГРА', start: 'СТАРТ', back: 'НАЗАД',
    restartPrompt: 'НАЧАТЬ ЗАНОВО?', restartNote: 'Текущая партия будет перезаписана.',
    exitPrompt: 'ВЫЙТИ В ГЛАВНОЕ МЕНЮ?', exitNote: 'Прогресс сохранится.',
    saveFailed: 'Не удалось сохранить прогресс. Попробуйте снова или вернитесь в меню паузы.',
    newRecord: 'НОВЫЙ РЕКОРД', saveRecord: 'ЗАПИСАТЬ РЕКОРД', saveRecordPrompt: 'ЗАПИСАТЬ РЕКОРД?',
    showResults: 'К РЕКОРДАМ',
    records: 'РЕКОРДЫ', emptyRecords: 'ПОКА НЕТ РЕКОРДОВ', recordName: 'ИМЯ', recordScore: 'СЧЁТ', recordLines: 'ЛИНИИ',
    mode: 'РЕЖИМ', modes: { solo: 'ОДИН ИГРОК', vs: 'ПРОТИВ КОМПЬЮТЕРА', with: 'С КОМПЬЮТЕРОМ' },
    shortModes: { solo: 'ОДИН', vs: 'ПРОТИВ', with: 'ВМЕСТЕ' },
    best: 'РЕКОРД', cpu: 'КОМПЬЮТЕР',
    hud: { next: 'ДАЛЕЕ', cpuNext: 'ФИГУРА ПК', score: 'СЧЁТ', lines: 'ЛИНИИ', level: 'УРОВЕНЬ' },
    pause: 'ПАУЗА', resume: 'ПРОДОЛЖИТЬ', settings: 'НАСТРОЙКИ', restart: 'ЗАНОВО',
    mainMenu: 'ГЛАВНОЕ МЕНЮ', playAgain: 'ИГРАТЬ СНОВА',
    support: 'ПОДДЕРЖАТЬ', supportHint: 'Ссылку для поддержки добавим позже',
    level: 'УРОВЕНЬ', rows: 'РЯДЫ НА СТАРТЕ', music: 'ГРОМКОСТЬ МУЗЫКИ', effects: 'ГРОМКОСТЬ ЗВУКА', track: 'МЕЛОДИЯ',
    language: 'ЯЗЫК', off: 'ВЫКЛ', shuffle: 'СЛУЧАЙНО', tracks: ['БЕЗ МУЗЫКИ', 'ЛОГИНСКА', 'БРАДИНСКИЙ', 'КАЛИНКА', 'ТРОЙКА'],
    previous: 'Назад', next: 'Вперёд', game: 'Игра', gameMenu: 'Игровое меню',
    field: 'Игровое поле Тетриса и статистика', controls: 'Управление',
    left: 'Влево', right: 'Вправо', down: 'Ускорить падение',
    a: 'Повернуть по часовой', b: 'Повернуть против часовой', starting: 'ЗАПУСК…',
    error: 'Не удалось запустить игру. Обновите страницу и попробуйте ещё раз.'
  }
};

export function preferredLanguage() {
  for (const tag of navigator.languages || [navigator.language]) {
    const language = tag.split('-')[0].toLowerCase();
    if (language === 'ru' || language === 'en') return language;
  }
  return 'en';
}
