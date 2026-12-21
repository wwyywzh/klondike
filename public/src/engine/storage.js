import {
  CARD_BACKS,
  SCORING_MODES,
  STORAGE_KEYS,
  TABLE_THEMES,
  createDefaultSettings,
  createDefaultStats,
  createEmptyStatBucket,
} from './constants.js';

const BACKUP_FORMAT = 'klondike-solitaire-backup';
const BACKUP_VERSION = 1;

function getSafeStorage(storage) {
  if (storage) return storage;
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

const VALID_SCORING = new Set(Object.values(SCORING_MODES));
const VALID_THEMES = new Set(TABLE_THEMES.map((t) => t.id));
const VALID_BACKS = new Set(CARD_BACKS.map((b) => b.id));

export function sanitizeSettings(raw) {
  const defaults = createDefaultSettings();
  if (!raw || typeof raw !== 'object') return defaults;
  return {
    drawCount: raw.drawCount === 3 ? 3 : 1,
    scoringMode: VALID_SCORING.has(raw.scoringMode) ? raw.scoringMode : defaults.scoringMode,
    vegasCumulative: Boolean(raw.vegasCumulative),
    timed: raw.timed === undefined ? defaults.timed : Boolean(raw.timed),
    winningDeals: raw.winningDeals === undefined ? defaults.winningDeals : Boolean(raw.winningDeals),
    singleTapMove: raw.singleTapMove === undefined ? defaults.singleTapMove : Boolean(raw.singleTapMove),
    leftHanded: Boolean(raw.leftHanded),
    fourColorDeck: Boolean(raw.fourColorDeck),
    soundEnabled: raw.soundEnabled === undefined ? defaults.soundEnabled : Boolean(raw.soundEnabled),
    tableTheme: VALID_THEMES.has(raw.tableTheme) ? raw.tableTheme : defaults.tableTheme,
    cardBack: VALID_BACKS.has(raw.cardBack) ? raw.cardBack : defaults.cardBack,
  };
}

function sanitizeBucket(raw) {
  const base = createEmptyStatBucket();
  if (!raw || typeof raw !== 'object') return base;
  const nonNegInt = (v) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  const optNonNegInt = (v) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : null);
  return {
    played: nonNegInt(raw.played),
    won: nonNegInt(raw.won),
    bestTime: optNonNegInt(raw.bestTime),
    bestScore: optNonNegInt(raw.bestScore),
    bestMoves: optNonNegInt(raw.bestMoves),
    currentStreak: nonNegInt(raw.currentStreak),
    bestStreak: nonNegInt(raw.bestStreak),
  };
}

export function sanitizeStats(raw) {
  const base = createDefaultStats();
  if (!raw || typeof raw !== 'object') return base;
  return {
    draw1: sanitizeBucket(raw.draw1),
    draw3: sanitizeBucket(raw.draw3),
    vegasBankroll: Number.isFinite(raw.vegasBankroll) ? Math.floor(raw.vegasBankroll) : 0,
  };
}

export function loadSettings(storage) {
  const store = getSafeStorage(storage);
  if (!store) return createDefaultSettings();
  try {
    const text = store.getItem(STORAGE_KEYS.SETTINGS);
    if (!text) return createDefaultSettings();
    return sanitizeSettings(JSON.parse(text));
  } catch {
    return createDefaultSettings();
  }
}

export function saveSettings(settings, storage) {
  const store = getSafeStorage(storage);
  if (!store) return false;
  try {
    store.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(sanitizeSettings(settings)));
    return true;
  } catch {
    return false;
  }
}

export function loadStats(storage) {
  const store = getSafeStorage(storage);
  if (!store) return createDefaultStats();
  try {
    const text = store.getItem(STORAGE_KEYS.STATS);
    if (!text) return createDefaultStats();
    return sanitizeStats(JSON.parse(text));
  } catch {
    return createDefaultStats();
  }
}

export function saveStats(stats, storage) {
  const store = getSafeStorage(storage);
  if (!store) return false;
  try {
    store.setItem(STORAGE_KEYS.STATS, JSON.stringify(sanitizeStats(stats)));
    return true;
  } catch {
    return false;
  }
}

export function loadSavedGame(storage) {
  const store = getSafeStorage(storage);
  if (!store) return null;
  try {
    const text = store.getItem(STORAGE_KEYS.GAME);
    if (!text) return null;
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveActiveGame(serializedState, storage) {
  const store = getSafeStorage(storage);
  if (!store) return false;
  try {
    store.setItem(STORAGE_KEYS.GAME, JSON.stringify(serializedState));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedGame(storage) {
  const store = getSafeStorage(storage);
  if (!store) return;
  try {
    store.removeItem(STORAGE_KEYS.GAME);
  } catch {
    // Ignore storage errors
  }
}

export function validateBackupCardSet(game) {
  if (!game || typeof game !== 'object') return false;
  if (!Array.isArray(game.stock) || !Array.isArray(game.waste)) return false;
  if (!Array.isArray(game.foundations) || game.foundations.length !== 4) return false;
  if (!Array.isArray(game.tableau) || game.tableau.length !== 7) return false;

  const seen = new Set();
  const visit = (card) => {
    if (!card || typeof card !== 'object') return false;
    if (typeof card.id !== 'string' || seen.has(card.id)) return false;
    if (typeof card.suit !== 'string' || typeof card.rank !== 'number') return false;
    if (card.rank < 1 || card.rank > 13) return false;
    seen.add(card.id);
    return true;
  };

  for (const c of game.stock) if (!visit(c)) return false;
  for (const c of game.waste) if (!visit(c)) return false;
  for (const pile of game.foundations) {
    if (!Array.isArray(pile)) return false;
    for (const c of pile) if (!visit(c)) return false;
  }
  for (const pile of game.tableau) {
    if (!Array.isArray(pile)) return false;
    for (const c of pile) if (!visit(c)) return false;
  }
  return seen.size === 52;
}

export function exportBackupJson({ settings, stats, activeGame }) {
  const payload = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    settings: sanitizeSettings(settings),
    stats: sanitizeStats(stats),
    activeGame: activeGame && validateBackupCardSet(activeGame) ? activeGame : null,
  };
  return JSON.stringify(payload, null, 2);
}

export function importBackupJson(jsonString) {
  if (typeof jsonString !== 'string' || !jsonString.trim()) {
    throw new Error('存档内容为空');
  }
  let parsed;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    throw new Error('JSON 格式无效，请检查存档内容');
  }
  if (!parsed || typeof parsed !== 'object' || parsed.format !== BACKUP_FORMAT) {
    throw new Error('不是有效的 Klondike 纸牌存档文件');
  }
  if (parsed.version !== BACKUP_VERSION) {
    throw new Error(`不支持的存档版本: ${String(parsed.version)}`);
  }
  let activeGame = null;
  if (parsed.activeGame !== null && parsed.activeGame !== undefined) {
    if (!validateBackupCardSet(parsed.activeGame)) {
      throw new Error('存档中的牌局数据已损坏（必须包含 52 张唯一牌）');
    }
    activeGame = parsed.activeGame;
  }
  return {
    settings: sanitizeSettings(parsed.settings),
    stats: sanitizeStats(parsed.stats),
    activeGame,
  };
}

export function recordGamePlayed(stats, drawCount) {
  const bucketKey = drawCount === 3 ? 'draw3' : 'draw1';
  const next = sanitizeStats(stats);
  next[bucketKey].played += 1;
  return next;
}

export function recordGameWon(stats, drawCount, { elapsedSeconds, finalScore, moves, scoringMode }) {
  const bucketKey = drawCount === 3 ? 'draw3' : 'draw1';
  const next = sanitizeStats(stats);
  const b = next[bucketKey];
  b.won += 1;
  b.currentStreak += 1;
  if (b.currentStreak > b.bestStreak) b.bestStreak = b.currentStreak;
  if (b.bestTime === null || elapsedSeconds < b.bestTime) b.bestTime = elapsedSeconds;
  if (scoringMode === SCORING_MODES.STANDARD) {
    if (b.bestScore === null || finalScore > b.bestScore) b.bestScore = finalScore;
  }
  if (b.bestMoves === null || moves < b.bestMoves) b.bestMoves = moves;
  return next;
}

export function recordGameAbandoned(stats, drawCount) {
  const bucketKey = drawCount === 3 ? 'draw3' : 'draw1';
  const next = sanitizeStats(stats);
  next[bucketKey].currentStreak = 0;
  return next;
}
