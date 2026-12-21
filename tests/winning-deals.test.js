import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { SCORING_MODES } from '../public/src/engine/constants.js';
import {
  VERIFIED_WINNING_SEEDS_DRAW_1,
  VERIFIED_WINNING_SEEDS_DRAW_3,
  dealFromSeed,
  generateWinningDeal,
  solveDeal,
} from '../public/src/engine/deck.js';
import { GameState } from '../public/src/engine/gameState.js';

function replaySolution(seed, drawCount) {
  const dealt = dealFromSeed(seed);
  const solved = solveDeal(dealt, {
    drawCount,
    maxNodes: drawCount === 1 ? 2500 : 4000,
    maxMs: 400,
  });
  assert.equal(solved.solved, true, `Seed ${seed} (draw ${drawCount}) should be solvable`);

  const game = GameState.newDeal({
    seed,
    isWinningDeal: true,
    drawCount,
    scoringMode: SCORING_MODES.STANDARD,
    timed: false,
  });

  for (const step of solved.moves) {
    if (step.type === 'draw') {
      assert.equal(game.drawStock().ok, true);
    } else if (step.type === 'recycle') {
      assert.equal(game.recycleStock().ok, true);
    } else {
      assert.equal(game.moveCards(step.from, step.to).ok, true);
    }
  }
  assert.equal(game.isWon(), true, `Replaying solution for seed ${seed} must win`);
}

describe('Verified Winning Deals', () => {
  it('embeds 40 Draw 1 and 60 Draw 3 verified winning seeds', () => {
    assert.ok(VERIFIED_WINNING_SEEDS_DRAW_1.length >= 40);
    assert.ok(VERIFIED_WINNING_SEEDS_DRAW_3.length >= 60);
  });

  it('replays sample Draw 1 winning seeds through GameState to victory', () => {
    const sample = [
      VERIFIED_WINNING_SEEDS_DRAW_1[0],
      VERIFIED_WINNING_SEEDS_DRAW_1[12],
      VERIFIED_WINNING_SEEDS_DRAW_1[25],
      VERIFIED_WINNING_SEEDS_DRAW_1[39],
    ];
    for (const seed of sample) {
      replaySolution(seed, 1);
    }
  });

  it('replays sample Draw 3 winning seeds through GameState to victory', () => {
    const sample = [
      VERIFIED_WINNING_SEEDS_DRAW_3[0],
      VERIFIED_WINNING_SEEDS_DRAW_3[19],
      VERIFIED_WINNING_SEEDS_DRAW_3[38],
      VERIFIED_WINNING_SEEDS_DRAW_3[59],
    ];
    for (const seed of sample) {
      replaySolution(seed, 3);
    }
  });

  it('generateWinningDeal produces provably winnable deals for both Draw 1 and Draw 3', () => {
    const d1 = generateWinningDeal(1);
    assert.equal(d1.isWinningDeal, true);
    replaySolution(d1.seed, 1);

    const d3 = generateWinningDeal(3);
    assert.equal(d3.isWinningDeal, true);
    replaySolution(d3.seed, 3);
  });
});
