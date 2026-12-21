import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { SCORING_MODES, createDefaultSettings, createDefaultStats } from '../public/src/engine/constants.js';
import { dealFromSeed } from '../public/src/engine/deck.js';
import { GameState } from '../public/src/engine/gameState.js';
import {
  canAutoComplete,
  canPlaceOnFoundation,
  canPlaceOnTableau,
  canRecycleStock,
  findAutoCollectMove,
  findHintMove,
  findSmartTapMove,
  isSafeForFoundation,
  isStockBlockedByVegas,
} from '../public/src/engine/rules.js';
import {
  applyMoveScore,
  applyRecycleScore,
  applyTimedPenalty,
  computeVictoryBonus,
  formatScore,
  formatTime,
} from '../public/src/engine/scoring.js';
import {
  exportBackupJson,
  importBackupJson,
  recordGamePlayed,
  recordGameWon,
  recordGameAbandoned,
} from '../public/src/engine/storage.js';

function card(suit, rank, faceUp = true) {
  return { id: `${suit}-${rank}`, suit, rank, faceUp };
}

function emptyGame(overrides = {}) {
  return new GameState({
    seed: 1,
    drawCount: 1,
    scoringMode: SCORING_MODES.STANDARD,
    timed: true,
    stock: [],
    waste: [],
    wasteFanCount: 0,
    foundations: [[], [], [], []],
    tableau: [[], [], [], [], [], [], []],
    score: 0,
    moves: 0,
    recycles: 0,
    elapsedSeconds: 0,
    hasStarted: false,
    won: false,
    history: [],
    ...overrides,
  });
}

describe('Deck and deterministic dealing', () => {
  it('deals 52 unique cards in standard Klondike layout', () => {
    const deal = dealFromSeed(12345);
    assert.equal(deal.stock.length, 24);
    assert.equal(deal.waste.length, 0);
    assert.equal(deal.foundations.length, 4);
    assert.equal(deal.tableau.length, 7);

    const seen = new Set();
    for (const c of deal.stock) {
      assert.equal(c.faceUp, false);
      assert.ok(!seen.has(c.id));
      seen.add(c.id);
    }
    for (let col = 0; col < 7; col += 1) {
      assert.equal(deal.tableau[col].length, col + 1);
      for (let r = 0; r <= col; r += 1) {
        const c = deal.tableau[col][r];
        assert.equal(c.faceUp, r === col);
        assert.ok(!seen.has(c.id));
        seen.add(c.id);
      }
    }
    assert.equal(seen.size, 52);
  });

  it('reproduces identical deals for Replay Deal', () => {
    const game = GameState.newDeal({ seed: 987654, drawCount: 3 });
    const snapshot = JSON.stringify(game.tableau);
    game.drawStock();
    game.drawStock();
    game.replayDeal();
    assert.equal(JSON.stringify(game.tableau), snapshot);
    assert.equal(game.moves, 0);
    assert.equal(game.elapsedSeconds, 0);
    assert.equal(game.hasStarted, false);
    assert.equal(game.waste.length, 0);
    assert.equal(game.stock.length, 24);
  });
});

describe('Legality rules', () => {
  it('enforces Foundation same-suit ascending A->K', () => {
    assert.equal(canPlaceOnFoundation(card('hearts', 1), []), true);
    assert.equal(canPlaceOnFoundation(card('hearts', 2), []), false);
    assert.equal(canPlaceOnFoundation(card('hearts', 2), [card('hearts', 1)]), true);
    assert.equal(canPlaceOnFoundation(card('spades', 2), [card('hearts', 1)]), false);
    assert.equal(canPlaceOnFoundation(card('hearts', 4), [card('hearts', 1), card('hearts', 2)]), false);
  });

  it('enforces Tableau alternating-color descending and King-only empty columns', () => {
    assert.equal(canPlaceOnTableau(card('spades', 13), []), true);
    assert.equal(canPlaceOnTableau(card('hearts', 12), []), false);
    assert.equal(canPlaceOnTableau(card('hearts', 8), [card('clubs', 9)]), true);
    assert.equal(canPlaceOnTableau(card('spades', 8), [card('clubs', 9)]), false);
    assert.equal(canPlaceOnTableau(card('hearts', 7), [card('clubs', 9)]), false);
    assert.equal(canPlaceOnTableau(card('hearts', 8), [card('clubs', 9, false)]), false);
  });

  it('supports moving multi-card face-up stacks and pulling back from foundation', () => {
    const g = emptyGame({
      tableau: [
        [card('clubs', 10, false), card('hearts', 6), card('spades', 5), card('diamonds', 4)],
        [card('clubs', 7)],
        [],
        [],
        [],
        [],
        [],
      ],
      foundations: [[card('spades', 1), card('spades', 2)], [], [], []],
    });

    // Move 6H-5S-4D onto 7C -> reveals 10C
    const res = g.moveCards({ zone: 'tableau', index: 0, cardIndex: 1 }, { zone: 'tableau', index: 1 });
    assert.equal(res.ok, true);
    assert.equal(res.revealedCardId, 'clubs-10');
    assert.equal(g.tableau[0].length, 1);
    assert.equal(g.tableau[0][0].faceUp, true);
    assert.equal(g.tableau[1].length, 4);
    // Score: reveal face-down card (+5)
    assert.equal(g.score, 5);

    // Pull back 2S from foundation onto red 3H
    g.tableau[2].push(card('hearts', 3));
    const pull = g.moveCards({ zone: 'foundation', index: 0 }, { zone: 'tableau', index: 2 });
    assert.equal(pull.ok, true);
    assert.equal(g.foundations[0].length, 1);
    assert.equal(g.tableau[2].length, 2);
    // Standard score: 5 - 15 clamped at 0
    assert.equal(g.score, 0);
  });
});

describe('Exact Windows Draw 3 waste fan behavior', () => {
  it('shrinks wasteFanCount without refilling a 4th card when top cards are played', () => {
    const g = emptyGame({
      drawCount: 3,
      stock: [
        card('clubs', 10, false),
        card('diamonds', 9, false),
        card('spades', 8, false),
        card('hearts', 1, false),
        card('clubs', 2, false),
        card('spades', 3, false),
      ],
      foundations: [[], [], [], []],
    });

    // First draw: 3 cards fanned (top is hearts-1)
    g.drawStock();
    assert.equal(g.waste.length, 3);
    assert.equal(g.wasteFanCount, 3);
    assert.equal(g.waste[g.waste.length - 1].id, 'hearts-1');

    // Second draw: 3 more cards fanned (top is clubs-10)
    g.drawStock();
    assert.equal(g.waste.length, 6);
    assert.equal(g.wasteFanCount, 3);
    assert.equal(g.waste[g.waste.length - 1].id, 'clubs-10');

    // Play clubs-10 onto red Jack -> fan shrinks 3 -> 2 (must NOT pull hearts-1 in!)
    g.tableau[0].push(card('hearts', 11));
    assert.equal(g.moveCards({ zone: 'waste' }, { zone: 'tableau', index: 0 }).ok, true);
    assert.equal(g.waste.length, 5);
    assert.equal(g.wasteFanCount, 2);

    // Play diamonds-9 onto clubs-10 -> fan shrinks 2 -> 1
    assert.equal(g.moveCards({ zone: 'waste' }, { zone: 'tableau', index: 0 }).ok, true);
    assert.equal(g.waste.length, 4);
    assert.equal(g.wasteFanCount, 1);

    // Play spades-8 onto diamonds-9 -> fan hits 0 while 3 cards remain -> Windows shows 1 card!
    assert.equal(g.moveCards({ zone: 'waste' }, { zone: 'tableau', index: 0 }).ok, true);
    assert.equal(g.waste.length, 3);
    assert.equal(g.wasteFanCount, 1);
  });

  it('recycles waste preserving exact deck order', () => {
    const g = emptyGame({
      drawCount: 3,
      stock: [card('clubs', 6, false), card('spades', 5, false), card('hearts', 4, false)],
    });
    g.drawStock();
    assert.deepEqual(g.waste.map((c) => c.id), ['hearts-4', 'spades-5', 'clubs-6']);
    assert.equal(g.recycleStock().ok, true);
    assert.equal(g.waste.length, 0);
    assert.equal(g.wasteFanCount, 0);
    assert.deepEqual(g.stock.map((c) => c.id), ['clubs-6', 'spades-5', 'hearts-4']);
    // Next draw yields same order
    g.drawStock();
    assert.deepEqual(g.waste.map((c) => c.id), ['hearts-4', 'spades-5', 'clubs-6']);
  });
});

describe('Windows Standard, Vegas, and None scoring', () => {
  it('computes Standard scoring deltas, recycle penalties, timed penalty, and victory bonus', () => {
    let s = 0;
    s = applyMoveScore(s, SCORING_MODES.STANDARD, { fromZone: 'waste', toZone: 'tableau' });
    assert.equal(s, 5);
    s = applyMoveScore(s, SCORING_MODES.STANDARD, { fromZone: 'waste', toZone: 'foundation' });
    assert.equal(s, 15);
    s = applyMoveScore(s, SCORING_MODES.STANDARD, { fromZone: 'tableau', toZone: 'foundation', revealedCard: true });
    assert.equal(s, 30);
    s = applyMoveScore(s, SCORING_MODES.STANDARD, { fromZone: 'foundation', toZone: 'tableau' });
    assert.equal(s, 15);
    // Floor at 0
    s = applyMoveScore(s, SCORING_MODES.STANDARD, { fromZone: 'foundation', toZone: 'tableau' });
    assert.equal(s, 0);

    // Draw 1 recycle: -100 immediately after 1st pass
    assert.equal(applyRecycleScore(150, SCORING_MODES.STANDARD, 1, 1), 50);
    assert.equal(applyRecycleScore(60, SCORING_MODES.STANDARD, 1, 1), 0);

    // Draw 3 recycle: free for passes 2 & 3 (recycles 1, 2), -20 starting 4th pass (recycles >= 3)
    assert.equal(applyRecycleScore(100, SCORING_MODES.STANDARD, 3, 1), 100);
    assert.equal(applyRecycleScore(100, SCORING_MODES.STANDARD, 3, 2), 100);
    assert.equal(applyRecycleScore(100, SCORING_MODES.STANDARD, 3, 3), 80);
    assert.equal(applyRecycleScore(80, SCORING_MODES.STANDARD, 3, 4), 60);

    // Timed penalty: -2 every 10s
    assert.equal(applyTimedPenalty(50, SCORING_MODES.STANDARD, true, 9), 50);
    assert.equal(applyTimedPenalty(50, SCORING_MODES.STANDARD, true, 10), 48);
    assert.equal(applyTimedPenalty(50, SCORING_MODES.STANDARD, false, 10), 50);

    // Victory bonus: floor(700000 / seconds) for seconds >= 30
    assert.equal(computeVictoryBonus(SCORING_MODES.STANDARD, true, 29), 0);
    assert.equal(computeVictoryBonus(SCORING_MODES.STANDARD, true, 30), Math.floor(700000 / 30));
    assert.equal(computeVictoryBonus(SCORING_MODES.STANDARD, true, 100), 7000);
    assert.equal(computeVictoryBonus(SCORING_MODES.STANDARD, false, 100), 0);
  });

  it('enforces Vegas buy-in, pass limits, pull-back penalty, and cumulative bankroll', () => {
    const g1 = GameState.newDeal({
      seed: 42,
      drawCount: 1,
      scoringMode: SCORING_MODES.VEGAS,
      vegasCumulative: true,
      vegasBankroll: 15,
    });
    assert.equal(g1.score, -37); // 15 - 52
    assert.equal(formatScore(g1.score, SCORING_MODES.VEGAS), '-$37');

    // Empty stock in Vegas Draw 1: 0 recycles allowed -> blocked
    const emptyDraw1 = emptyGame({
      drawCount: 1,
      scoringMode: SCORING_MODES.VEGAS,
      waste: [card('hearts', 5)],
      recycles: 0,
    });
    assert.equal(canRecycleStock(emptyDraw1), false);
    assert.equal(isStockBlockedByVegas(emptyDraw1), true);

    // Vegas Draw 3: 3 passes total (2 recycles allowed, blocked after 2nd recycle)
    const v3 = emptyGame({
      drawCount: 3,
      scoringMode: SCORING_MODES.VEGAS,
      waste: [card('hearts', 5)],
      recycles: 0,
    });
    assert.equal(canRecycleStock(v3), true);
    v3.recycleStock();
    assert.equal(v3.recycles, 1);
    v3.drawStock();
    assert.equal(canRecycleStock(v3), true);
    v3.recycleStock();
    assert.equal(v3.recycles, 2);
    v3.drawStock();
    assert.equal(canRecycleStock(v3), false);
    assert.equal(isStockBlockedByVegas(v3), true);

    // None mode stays 0
    assert.equal(formatScore(0, SCORING_MODES.NONE), '—');
    assert.equal(formatTime(75), '01:15');
    assert.equal(formatTime(3665), '1:01:05');
  });

  it('starts timer only on first valid move', () => {
    const g = GameState.newDeal({ seed: 77, drawCount: 1, timed: true });
    assert.equal(g.hasStarted, false);
    g.tickSecond();
    assert.equal(g.elapsedSeconds, 0);
    g.drawStock();
    assert.equal(g.hasStarted, true);
    g.tickSecond();
    assert.equal(g.elapsedSeconds, 1);
  });
});

describe('Undo, Hint, Smart Tap, Auto-Collect, and Auto-Complete', () => {
  it('restores piles, flips, wasteFanCount, score, and recycles cleanly on Undo', () => {
    const g = emptyGame({
      drawCount: 3,
      stock: [card('spades', 2, false), card('hearts', 1, false), card('clubs', 7, false)],
      tableau: [
        [card('diamonds', 9, false), card('clubs', 8, true)],
        [card('hearts', 9, true)],
        [],
        [],
        [],
        [],
        [],
      ],
    });
    g.drawStock();
    assert.equal(g.wasteFanCount, 3);
    g.moveCards({ zone: 'tableau', index: 0, cardIndex: 1 }, { zone: 'tableau', index: 1 });
    assert.equal(g.tableau[0][0].faceUp, true);
    assert.equal(g.score, 5);

    assert.equal(g.undo(), true);
    assert.equal(g.tableau[0][0].faceUp, false);
    assert.equal(g.tableau[0][1].id, 'clubs-8');
    assert.equal(g.score, 0);
    assert.equal(g.wasteFanCount, 3);

    assert.equal(g.undo(), true);
    assert.equal(g.stock.length, 3);
    assert.equal(g.waste.length, 0);
    assert.equal(g.wasteFanCount, 0);
    assert.equal(g.hasStarted, false);
  });

  it('detects smart tap moves, hints, safe foundation moves, and completes auto-complete to win', () => {
    const suits = ['spades', 'hearts', 'clubs', 'diamonds'];
    const foundations = suits.map((s) =>
      Array.from({ length: 12 }, (_, i) => card(s, i + 1, true))
    );
    const g = emptyGame({
      foundations,
      tableau: [
        [card('spades', 13)],
        [card('hearts', 13)],
        [card('clubs', 13)],
        [card('diamonds', 13)],
        [],
        [],
        [],
      ],
    });

    assert.equal(isSafeForFoundation(card('spades', 13), foundations), true);
    assert.equal(canAutoComplete(g), true);

    const smart = findSmartTapMove(g, { zone: 'tableau', index: 0, cardIndex: 0 });
    assert.deepEqual(smart.to, { zone: 'foundation', index: 0 });

    const hint = findHintMove(g);
    assert.equal(hint.type, 'move');
    assert.equal(hint.to.zone, 'foundation');

    // Run auto-collect to win
    for (let i = 0; i < 4; i += 1) {
      const m = findAutoCollectMove(g, false);
      assert.ok(m);
      g.moveCards(m.from, m.to);
    }
    assert.equal(g.isWon(), true);
    assert.equal(canAutoComplete(g), false);
  });
});

describe('Storage backup export/import round-trip', () => {
  it('validates and round-trips settings, stats, and active game', () => {
    const settings = { ...createDefaultSettings(), drawCount: 3, cardBack: 'castle', leftHanded: true };
    let stats = createDefaultStats();
    stats = recordGamePlayed(stats, 3);
    stats = recordGameWon(stats, 3, {
      elapsedSeconds: 142,
      finalScore: 5400,
      moves: 98,
      scoringMode: SCORING_MODES.STANDARD,
    });
    stats = recordGameAbandoned(stats, 1);

    const game = GameState.newDeal({ seed: 20261219, drawCount: 3 });
    game.drawStock();

    const json = exportBackupJson({
      settings,
      stats,
      activeGame: game.getSerializableState(),
    });
    const restored = importBackupJson(json);
    assert.equal(restored.settings.drawCount, 3);
    assert.equal(restored.settings.cardBack, 'castle');
    assert.equal(restored.settings.leftHanded, true);
    assert.equal(restored.stats.draw3.won, 1);
    assert.equal(restored.stats.draw3.bestTime, 142);
    assert.equal(restored.activeGame.seed, 20261219);
    assert.equal(restored.activeGame.waste.length, 3);

    assert.throws(() => importBackupJson('{bad json'), /JSON/);
    assert.throws(() => importBackupJson('{"format":"wrong"}'), /Klondike/);
  });
});
