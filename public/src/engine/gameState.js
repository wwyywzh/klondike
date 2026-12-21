import { MAX_HISTORY_LENGTH, SCORING_MODES } from './constants.js';
import { dealFromSeed } from './deck.js';
import {
  canRecycleStock,
  isMoveLegal,
  isWon as checkIsWon,
} from './rules.js';
import {
  applyMoveScore,
  applyRecycleScore,
  applyTimedPenalty,
  computeVictoryBonus,
  getInitialScore,
} from './scoring.js';

function cloneCard(card) {
  return {
    id: card.id,
    suit: card.suit,
    rank: card.rank,
    faceUp: Boolean(card.faceUp),
  };
}

function cloneSnapshot(state) {
  return {
    stock: state.stock.map(cloneCard),
    waste: state.waste.map(cloneCard),
    wasteFanCount: state.wasteFanCount,
    foundations: state.foundations.map((p) => p.map(cloneCard)),
    tableau: state.tableau.map((p) => p.map(cloneCard)),
    score: state.score,
    moves: state.moves,
    recycles: state.recycles,
    hasStarted: state.hasStarted,
  };
}

function applySnapshot(target, snap) {
  target.stock = snap.stock.map(cloneCard);
  target.waste = snap.waste.map(cloneCard);
  target.wasteFanCount = snap.wasteFanCount;
  target.foundations = snap.foundations.map((p) => p.map(cloneCard));
  target.tableau = snap.tableau.map((p) => p.map(cloneCard));
  target.score = snap.score;
  target.moves = snap.moves;
  target.recycles = snap.recycles;
  target.hasStarted = snap.hasStarted;
}

export class GameState {
  constructor(initial) {
    this.seed = initial?.seed ?? 1;
    this.isWinningDeal = Boolean(initial?.isWinningDeal);
    this.drawCount = initial?.drawCount === 3 ? 3 : 1;
    this.scoringMode = initial?.scoringMode ?? SCORING_MODES.STANDARD;
    this.vegasCumulative = Boolean(initial?.vegasCumulative);
    this.timed = initial?.timed !== undefined ? Boolean(initial.timed) : true;
    this.stock = initial?.stock ? initial.stock.map(cloneCard) : [];
    this.waste = initial?.waste ? initial.waste.map(cloneCard) : [];
    this.wasteFanCount = initial?.wasteFanCount ?? 0;
    this.foundations = initial?.foundations
      ? initial.foundations.map((p) => p.map(cloneCard))
      : [[], [], [], []];
    this.tableau = initial?.tableau
      ? initial.tableau.map((p) => p.map(cloneCard))
      : [[], [], [], [], [], [], []];
    this.score = initial?.score ?? 0;
    this.moves = initial?.moves ?? 0;
    this.recycles = initial?.recycles ?? 0;
    this.elapsedSeconds = initial?.elapsedSeconds ?? 0;
    this.hasStarted = Boolean(initial?.hasStarted);
    this.won = Boolean(initial?.won);
    this.victoryBonus = initial?.victoryBonus ?? 0;
    this.history = Array.isArray(initial?.history) ? initial.history : [];
  }

  static newDeal({
    seed,
    isWinningDeal = false,
    drawCount = 1,
    scoringMode = SCORING_MODES.STANDARD,
    vegasCumulative = false,
    vegasBankroll = 0,
    timed = true,
  }) {
    const dealt = dealFromSeed(seed);
    return new GameState({
      seed: dealt.seed,
      isWinningDeal,
      drawCount: drawCount === 3 ? 3 : 1,
      scoringMode,
      vegasCumulative,
      timed,
      ...dealt,
      score: getInitialScore(scoringMode, { vegasCumulative, vegasBankroll }),
      moves: 0,
      recycles: 0,
      elapsedSeconds: 0,
      hasStarted: false,
      won: false,
      victoryBonus: 0,
      history: [],
    });
  }

  replayDeal({ vegasBankroll = 0 } = {}) {
    const dealt = dealFromSeed(this.seed);
    this.stock = dealt.stock;
    this.waste = dealt.waste;
    this.wasteFanCount = dealt.wasteFanCount;
    this.foundations = dealt.foundations;
    this.tableau = dealt.tableau;
    this.score = getInitialScore(this.scoringMode, {
      vegasCumulative: this.vegasCumulative,
      vegasBankroll,
    });
    this.moves = 0;
    this.recycles = 0;
    this.elapsedSeconds = 0;
    this.hasStarted = false;
    this.won = false;
    this.victoryBonus = 0;
    this.history = [];
    return this;
  }

  pushHistory() {
    this.history.push(cloneSnapshot(this));
    if (this.history.length > MAX_HISTORY_LENGTH) {
      this.history.shift();
    }
  }

  canUndo() {
    return this.history.length > 0 && !this.won;
  }

  undo() {
    if (!this.canUndo()) return false;
    const prev = this.history.pop();
    applySnapshot(this, prev);
    this.won = false;
    this.victoryBonus = 0;
    return true;
  }

  isWon() {
    return this.won || checkIsWon(this);
  }

  /**
   * Draw 1 or 3 cards from Stock to Waste.
   * Exact Windows Draw 3 rule: sets wasteFanCount to the number of cards drawn.
   */
  drawStock() {
    if (this.won || this.stock.length === 0) {
      return { ok: false, drawn: [] };
    }
    this.pushHistory();
    this.hasStarted = true;

    const count = Math.min(this.drawCount, this.stock.length);
    const drawn = [];
    for (let i = 0; i < count; i += 1) {
      const card = this.stock.pop();
      card.faceUp = true;
      this.waste.push(card);
      drawn.push(card.id);
    }
    this.wasteFanCount = count;
    this.moves += 1;
    return { ok: true, drawn };
  }

  /**
   * Recycle Waste back to Stock preserving exact Windows deck order.
   */
  recycleStock() {
    if (this.won || !canRecycleStock(this)) {
      return { ok: false };
    }
    this.pushHistory();
    this.hasStarted = true;

    while (this.waste.length > 0) {
      const card = this.waste.pop();
      card.faceUp = false;
      this.stock.push(card);
    }
    this.wasteFanCount = 0;
    this.recycles += 1;
    this.moves += 1;
    this.score = applyRecycleScore(
      this.score,
      this.scoringMode,
      this.drawCount,
      this.recycles
    );
    return { ok: true, recycles: this.recycles };
  }

  /**
   * Execute a legal card/stack move.
   * Exact Windows Draw 3 Waste rule: popping the top waste card shrinks wasteFanCount
   * without pulling a hidden 4th card into the fan; if wasteFanCount hits 0 while waste
   * still holds cards, display 1 card.
   */
  moveCards(from, to) {
    if (this.won) return { ok: false };
    if (!isMoveLegal(this, from, to)) return { ok: false };

    this.pushHistory();
    this.hasStarted = true;

    let moving = [];
    let revealedCardId = null;

    if (from.zone === 'waste') {
      moving = [this.waste.pop()];
      this.wasteFanCount = Math.max(0, this.wasteFanCount - 1);
      if (this.wasteFanCount === 0 && this.waste.length > 0) {
        this.wasteFanCount = 1;
      }
    } else if (from.zone === 'foundation') {
      moving = [this.foundations[from.index].pop()];
    } else if (from.zone === 'tableau') {
      const sourcePile = this.tableau[from.index];
      moving = sourcePile.splice(from.cardIndex);
      if (sourcePile.length > 0) {
        const nextTop = sourcePile[sourcePile.length - 1];
        if (!nextTop.faceUp) {
          nextTop.faceUp = true;
          revealedCardId = nextTop.id;
        }
      }
    }

    if (to.zone === 'foundation') {
      this.foundations[to.index].push(moving[0]);
    } else if (to.zone === 'tableau') {
      for (const card of moving) {
        card.faceUp = true;
        this.tableau[to.index].push(card);
      }
    }

    this.moves += 1;
    this.score = applyMoveScore(this.score, this.scoringMode, {
      fromZone: from.zone,
      toZone: to.zone,
      revealedCard: Boolean(revealedCardId),
    });

    let justWon = false;
    if (checkIsWon(this)) {
      this.won = true;
      justWon = true;
      this.victoryBonus = computeVictoryBonus(
        this.scoringMode,
        this.timed,
        this.elapsedSeconds
      );
      this.score += this.victoryBonus;
    }

    return {
      ok: true,
      movedIds: moving.map((c) => c.id),
      revealedCardId,
      justWon,
      victoryBonus: this.victoryBonus,
    };
  }

  tickSecond() {
    if (!this.hasStarted || this.won) return false;
    this.elapsedSeconds += 1;
    const nextScore = applyTimedPenalty(
      this.score,
      this.scoringMode,
      this.timed,
      this.elapsedSeconds
    );
    const changed = nextScore !== this.score;
    this.score = nextScore;
    return changed;
  }

  getFinalScoreWithoutBonus() {
    return this.won ? this.score - this.victoryBonus : this.score;
  }

  getSerializableState() {
    return {
      seed: this.seed,
      isWinningDeal: this.isWinningDeal,
      drawCount: this.drawCount,
      scoringMode: this.scoringMode,
      vegasCumulative: this.vegasCumulative,
      timed: this.timed,
      stock: this.stock.map(cloneCard),
      waste: this.waste.map(cloneCard),
      wasteFanCount: this.wasteFanCount,
      foundations: this.foundations.map((p) => p.map(cloneCard)),
      tableau: this.tableau.map((p) => p.map(cloneCard)),
      score: this.score,
      moves: this.moves,
      recycles: this.recycles,
      elapsedSeconds: this.elapsedSeconds,
      hasStarted: this.hasStarted,
      won: this.won,
      victoryBonus: this.victoryBonus,
      history: this.history.slice(-80),
    };
  }

  static hydrateState(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (
      !Array.isArray(raw.stock) ||
      !Array.isArray(raw.waste) ||
      !Array.isArray(raw.foundations) ||
      raw.foundations.length !== 4 ||
      !Array.isArray(raw.tableau) ||
      raw.tableau.length !== 7
    ) {
      return null;
    }
    const seen = new Set();
    const check = (pile) => {
      if (!Array.isArray(pile)) return false;
      for (const c of pile) {
        if (!c || typeof c.id !== 'string' || seen.has(c.id)) return false;
        seen.add(c.id);
      }
      return true;
    };
    if (!check(raw.stock) || !check(raw.waste)) return null;
    for (const f of raw.foundations) if (!check(f)) return null;
    for (const t of raw.tableau) if (!check(t)) return null;
    if (seen.size !== 52) return null;

    return new GameState(raw);
  }
}
