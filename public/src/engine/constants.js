export const SUITS = Object.freeze(['spades', 'hearts', 'clubs', 'diamonds']);

export const SUIT_META = Object.freeze({
  spades: { symbol: '♠', label: '黑桃', color: 'black', index: 0 },
  hearts: { symbol: '♥', label: '红桃', color: 'red', index: 1 },
  clubs: { symbol: '♣', label: '梅花', color: 'black', index: 2 },
  diamonds: { symbol: '♦', label: '方块', color: 'red', index: 3 },
});

export const RANKS = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);

export const RANK_LABELS = Object.freeze({
  1: 'A',
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
});

export const SCORING_MODES = Object.freeze({
  STANDARD: 'standard',
  VEGAS: 'vegas',
  NONE: 'none',
});

export const TABLE_THEMES = Object.freeze([
  { id: 'emerald', name: '经典翠绿', swatch: '#0e6b35' },
  { id: 'blue', name: '深邃海蓝', swatch: '#124b7c' },
  { id: 'classic', name: '复古碧绿', swatch: '#007a3d' },
]);

export const CARD_BACKS = Object.freeze([
  { id: 'msc-blue', name: '微软湛蓝' },
  { id: 'crimson', name: '绯红菱格' },
  { id: 'castle', name: '梦幻城堡' },
  { id: 'beach', name: '夏日海岸' },
  { id: 'botanical', name: '青翠枝叶' },
  { id: 'midnight', name: '星夜鎏金' },
]);

export const MAX_HISTORY_LENGTH = 200;

export const STORAGE_KEYS = Object.freeze({
  SETTINGS: 'klondike_settings_v1',
  GAME: 'klondike_active_game_v1',
  STATS: 'klondike_stats_v1',
});

export function isCoarsePointer() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(pointer: coarse)').matches;
}

export function createDefaultSettings() {
  return {
    drawCount: 1,
    scoringMode: SCORING_MODES.STANDARD,
    vegasCumulative: false,
    timed: true,
    winningDeals: true,
    singleTapMove: isCoarsePointer(),
    leftHanded: false,
    fourColorDeck: false,
    soundEnabled: true,
    tableTheme: 'emerald',
    cardBack: 'msc-blue',
  };
}

export function createEmptyStatBucket() {
  return {
    played: 0,
    won: 0,
    bestTime: null,
    bestScore: null,
    bestMoves: null,
    currentStreak: 0,
    bestStreak: 0,
  };
}

export function createDefaultStats() {
  return {
    draw1: createEmptyStatBucket(),
    draw3: createEmptyStatBucket(),
    vegasBankroll: 0,
  };
}
