import { SCORING_MODES } from './constants.js';

export const VEGAS_BUY_IN = 52;

export function getInitialScore(scoringMode, { vegasCumulative = false, vegasBankroll = 0 } = {}) {
  if (scoringMode === SCORING_MODES.VEGAS) {
    const base = vegasCumulative ? vegasBankroll : 0;
    return base - VEGAS_BUY_IN;
  }
  return 0;
}

export function clampScore(score, scoringMode) {
  if (scoringMode === SCORING_MODES.STANDARD) {
    return Math.max(0, score);
  }
  if (scoringMode === SCORING_MODES.NONE) {
    return 0;
  }
  return score;
}

/**
 * Compute score delta for a legal card move following Windows Klondike rules.
 */
export function getMoveScoreDelta(scoringMode, { fromZone, toZone, revealedCard = false }) {
  if (scoringMode === SCORING_MODES.NONE) return 0;

  if (scoringMode === SCORING_MODES.VEGAS) {
    let delta = 0;
    if (toZone === 'foundation' && fromZone !== 'foundation') delta += 5;
    if (fromZone === 'foundation' && toZone === 'tableau') delta -= 5;
    return delta;
  }

  // Standard Windows Solitaire scoring
  let delta = 0;
  if (fromZone === 'waste' && toZone === 'tableau') delta += 5;
  if (toZone === 'foundation' && (fromZone === 'waste' || fromZone === 'tableau')) delta += 10;
  if (fromZone === 'foundation' && toZone === 'tableau') delta -= 15;
  if (revealedCard) delta += 5;
  return delta;
}

export function applyMoveScore(currentScore, scoringMode, moveInfo) {
  if (scoringMode === SCORING_MODES.NONE) return 0;
  const delta = getMoveScoreDelta(scoringMode, moveInfo);
  return clampScore(currentScore + delta, scoringMode);
}

/**
 * Compute score after recycling Waste back into Stock.
 * `newRecycleCount` is 1 after the first recycle (starting pass #2), 2 after pass #2, 3 after pass #3 (starting pass #4).
 */
export function applyRecycleScore(currentScore, scoringMode, drawCount, newRecycleCount) {
  if (scoringMode !== SCORING_MODES.STANDARD) {
    return scoringMode === SCORING_MODES.NONE ? 0 : currentScore;
  }
  let delta = 0;
  if (drawCount === 1) {
    if (newRecycleCount >= 1) delta = -100;
  } else if (newRecycleCount >= 3) {
    delta = -20;
  }
  return clampScore(currentScore + delta, scoringMode);
}

/**
 * Windows Timed mode subtracts 2 points every 10 elapsed seconds.
 */
export function applyTimedPenalty(currentScore, scoringMode, timed, elapsedSeconds) {
  if (scoringMode !== SCORING_MODES.STANDARD || !timed) {
    return scoringMode === SCORING_MODES.NONE ? 0 : currentScore;
  }
  if (elapsedSeconds > 0 && elapsedSeconds % 10 === 0) {
    return clampScore(currentScore - 2, scoringMode);
  }
  return currentScore;
}

/**
 * Windows Klondike victory bonus: floor(700000 / seconds) when Timed is enabled and seconds >= 30.
 */
export function computeVictoryBonus(scoringMode, timed, elapsedSeconds) {
  if (scoringMode !== SCORING_MODES.STANDARD || !timed) return 0;
  if (elapsedSeconds < 30) return 0;
  return Math.floor(700000 / elapsedSeconds);
}

export function formatScore(score, scoringMode) {
  if (scoringMode === SCORING_MODES.NONE) return '—';
  if (scoringMode === SCORING_MODES.VEGAS) {
    const abs = Math.abs(score);
    return score < 0 ? `-$${abs}` : `$${abs}`;
  }
  return String(score);
}

export function formatTime(seconds) {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (hrs > 0) return `${hrs}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}
