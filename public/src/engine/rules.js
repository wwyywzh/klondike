import { SCORING_MODES, SUIT_META } from './constants.js';

export function cardColor(card) {
  return SUIT_META[card.suit].color;
}

export function canPlaceOnFoundation(card, foundationPile) {
  if (!card) return false;
  if (foundationPile.length === 0) {
    return card.rank === 1;
  }
  const top = foundationPile[foundationPile.length - 1];
  return top.suit === card.suit && card.rank === top.rank + 1;
}

export function canPlaceOnTableau(movingCard, tableauPile) {
  if (!movingCard) return false;
  if (tableauPile.length === 0) {
    return movingCard.rank === 13;
  }
  const top = tableauPile[tableauPile.length - 1];
  if (!top.faceUp) return false;
  return cardColor(top) !== cardColor(movingCard) && movingCard.rank === top.rank - 1;
}

export function isValidTableauStack(pile, startIndex) {
  if (startIndex < 0 || startIndex >= pile.length) return false;
  if (!pile[startIndex].faceUp) return false;
  for (let i = startIndex; i < pile.length - 1; i += 1) {
    const upper = pile[i];
    const lower = pile[i + 1];
    if (!upper.faceUp || !lower.faceUp) return false;
    if (cardColor(upper) === cardColor(lower) || lower.rank !== upper.rank - 1) {
      return false;
    }
  }
  return true;
}

export function getFoundationTopRanks(foundations) {
  let minRed = Infinity;
  let minBlack = Infinity;
  const ranks = [0, 0, 0, 0];
  for (let i = 0; i < 4; i += 1) {
    const pile = foundations[i];
    const topRank = pile.length > 0 ? pile[pile.length - 1].rank : 0;
    ranks[i] = topRank;
    if (i === 1 || i === 3) {
      if (topRank < minRed) minRed = topRank;
    } else if (topRank < minBlack) {
      minBlack = topRank;
    }
  }
  return { ranks, minRed, minBlack };
}

/**
 * Returns true if moving `card` to its foundation can never hurt future tableau building.
 * Aces and 2s are always safe; other ranks are safe when both opposite-color foundations
 * are at least (rank - 1) — or (rank - 2) if the same-color opposite suit is also safe.
 */
export function isSafeForFoundation(card, foundations) {
  if (card.rank <= 2) return true;
  const { minRed, minBlack } = getFoundationTopRanks(foundations);
  const oppositeMin = cardColor(card) === 'red' ? minBlack : minRed;
  return oppositeMin >= card.rank - 1;
}

export function findLegalFoundationIndex(card, foundations) {
  for (let i = 0; i < 4; i += 1) {
    if (canPlaceOnFoundation(card, foundations[i])) return i;
  }
  return -1;
}

export function getMaxRecycles(scoringMode, drawCount) {
  if (scoringMode !== SCORING_MODES.VEGAS) return Infinity;
  return drawCount === 3 ? 2 : 0;
}

export function canRecycleStock(state) {
  if (state.stock.length > 0) return false;
  if (state.waste.length === 0) return false;
  return state.recycles < getMaxRecycles(state.scoringMode, state.drawCount);
}

export function isStockBlockedByVegas(state) {
  return (
    state.stock.length === 0 &&
    state.waste.length > 0 &&
    state.recycles >= getMaxRecycles(state.scoringMode, state.drawCount)
  );
}

export function isWon(state) {
  return (
    state.foundations[0].length === 13 &&
    state.foundations[1].length === 13 &&
    state.foundations[2].length === 13 &&
    state.foundations[3].length === 13
  );
}

export function allTableauFaceUp(state) {
  for (let c = 0; c < 7; c += 1) {
    const pile = state.tableau[c];
    for (let i = 0; i < pile.length; i += 1) {
      if (!pile[i].faceUp) return false;
    }
  }
  return true;
}

export function canAutoComplete(state) {
  if (isWon(state)) return false;
  if (!allTableauFaceUp(state)) return false;
  if (state.stock.length === 0 && state.waste.length === 0) return true;
  if (state.drawCount === 1 && state.scoringMode !== SCORING_MODES.VEGAS) return true;
  if (state.stock.length === 0 && state.waste.length <= 1) return true;
  return false;
}

export function getCardsAtSource(state, source) {
  if (!source) return null;
  if (source.zone === 'waste') {
    if (state.waste.length === 0) return null;
    return [state.waste[state.waste.length - 1]];
  }
  if (source.zone === 'foundation') {
    const pile = state.foundations[source.index];
    if (!pile || pile.length === 0) return null;
    return [pile[pile.length - 1]];
  }
  if (source.zone === 'tableau') {
    const pile = state.tableau[source.index];
    if (!pile || source.cardIndex < 0 || source.cardIndex >= pile.length) return null;
    if (!isValidTableauStack(pile, source.cardIndex)) return null;
    return pile.slice(source.cardIndex);
  }
  return null;
}

export function isMoveLegal(state, from, to) {
  const cards = getCardsAtSource(state, from);
  if (!cards || cards.length === 0) return false;
  const lead = cards[0];

  if (to.zone === 'foundation') {
    if (cards.length !== 1) return false;
    if (from.zone === 'foundation' && from.index === to.index) return false;
    return canPlaceOnFoundation(lead, state.foundations[to.index]);
  }

  if (to.zone === 'tableau') {
    if (from.zone === 'tableau' && from.index === to.index) return false;
    return canPlaceOnTableau(lead, state.tableau[to.index]);
  }

  return false;
}

export function getLegalDestinationsForSource(state, from) {
  const cards = getCardsAtSource(state, from);
  if (!cards || cards.length === 0) return [];
  const lead = cards[0];
  const dests = [];

  if (cards.length === 1) {
    for (let f = 0; f < 4; f += 1) {
      if (from.zone === 'foundation' && from.index === f) continue;
      if (canPlaceOnFoundation(lead, state.foundations[f])) {
        dests.push({ zone: 'foundation', index: f });
      }
    }
  }

  for (let c = 0; c < 7; c += 1) {
    if (from.zone === 'tableau' && from.index === c) continue;
    if (canPlaceOnTableau(lead, state.tableau[c])) {
      dests.push({ zone: 'tableau', index: c });
    }
  }

  return dests;
}

/**
 * Find the best automatic destination when the player single-taps a card/stack.
 * Foundation is preferred for single cards; otherwise prefer non-empty tableau columns
 * over empty columns, and avoid pointless King moves between empty columns.
 */
export function findSmartTapMove(state, source) {
  const cards = getCardsAtSource(state, source);
  if (!cards || cards.length === 0) return null;
  const lead = cards[0];

  // 1. Foundation first (if single card and not already coming from foundation)
  if (cards.length === 1 && source.zone !== 'foundation') {
    const fIndex = findLegalFoundationIndex(lead, state.foundations);
    if (fIndex !== -1) {
      return { from: source, to: { zone: 'foundation', index: fIndex } };
    }
  }

  // 2. Non-empty tableau targets first (prevents cycling onto empty spots unnecessarily)
  const isBaseKing =
    source.zone === 'tableau' && source.cardIndex === 0 && lead.rank === 13;

  for (let c = 0; c < 7; c += 1) {
    if (source.zone === 'tableau' && source.index === c) continue;
    const targetPile = state.tableau[c];
    if (targetPile.length === 0) continue;
    if (canPlaceOnTableau(lead, targetPile)) {
      return { from: source, to: { zone: 'tableau', index: c } };
    }
  }

  // 3. Empty tableau column for Kings (skip moving a lone base King from empty-backed col to another empty col)
  if (lead.rank === 13 && !isBaseKing) {
    for (let c = 0; c < 7; c += 1) {
      if (source.zone === 'tableau' && source.index === c) continue;
      if (state.tableau[c].length === 0) {
        return { from: source, to: { zone: 'tableau', index: c } };
      }
    }
  }

  return null;
}

/**
 * Find a card to move to a foundation for right-click auto-collect or auto-complete.
 * When `safeOnly` is true, only moves Aces/2s or cards safe relative to opposite-color foundations.
 */
export function findAutoCollectMove(state, safeOnly = true) {
  // Check waste top first
  if (state.waste.length > 0) {
    const card = state.waste[state.waste.length - 1];
    const fIndex = findLegalFoundationIndex(card, state.foundations);
    if (fIndex !== -1 && (!safeOnly || isSafeForFoundation(card, state.foundations))) {
      return { from: { zone: 'waste' }, to: { zone: 'foundation', index: fIndex } };
    }
  }

  // Check tableau tops
  for (let c = 0; c < 7; c += 1) {
    const pile = state.tableau[c];
    if (pile.length === 0) continue;
    const card = pile[pile.length - 1];
    if (!card.faceUp) continue;
    const fIndex = findLegalFoundationIndex(card, state.foundations);
    if (fIndex !== -1 && (!safeOnly || isSafeForFoundation(card, state.foundations))) {
      return {
        from: { zone: 'tableau', index: c, cardIndex: pile.length - 1 },
        to: { zone: 'foundation', index: fIndex },
      };
    }
  }

  // In full auto-complete mode when Draw 1 unlimited and all tableau face up, pull directly from stock
  if (!safeOnly && allTableauFaceUp(state) && state.stock.length > 0 && state.drawCount === 1) {
    return { type: 'draw' };
  }
  if (!safeOnly && allTableauFaceUp(state) && state.stock.length === 0 && canRecycleStock(state)) {
    return { type: 'recycle' };
  }

  return null;
}

/**
 * Heuristic hint finder returning the highest-value constructive move.
 */
export function findHintMove(state) {
  const candidates = [];

  // 1. Safe foundation moves from tableau or waste
  for (let c = 0; c < 7; c += 1) {
    const pile = state.tableau[c];
    if (pile.length === 0) continue;
    const topIndex = pile.length - 1;
    const card = pile[topIndex];
    if (!card.faceUp) continue;
    const fIndex = findLegalFoundationIndex(card, state.foundations);
    if (fIndex !== -1) {
      const revealsHidden = topIndex > 0 && !pile[topIndex - 1].faceUp;
      const safe = isSafeForFoundation(card, state.foundations);
      const priority = safe ? (revealsHidden ? 105 : 100) : revealsHidden ? 82 : 68;
      candidates.push({
        type: 'move',
        from: { zone: 'tableau', index: c, cardIndex: topIndex },
        to: { zone: 'foundation', index: fIndex },
        priority,
      });
    }
  }

  if (state.waste.length > 0) {
    const card = state.waste[state.waste.length - 1];
    const fIndex = findLegalFoundationIndex(card, state.foundations);
    if (fIndex !== -1) {
      const safe = isSafeForFoundation(card, state.foundations);
      candidates.push({
        type: 'move',
        from: { zone: 'waste' },
        to: { zone: 'foundation', index: fIndex },
        priority: safe ? 102 : 70,
      });
    }
  }

  // 2. Tableau -> Tableau moves that reveal hidden cards or free a column for a waiting King
  const hasMovableKing =
    (state.waste.length > 0 && state.waste[state.waste.length - 1].rank === 13) ||
    state.tableau.some((pile) => pile.some((c, idx) => c.faceUp && c.rank === 13 && idx > 0));

  for (let c = 0; c < 7; c += 1) {
    const pile = state.tableau[c];
    if (pile.length === 0) continue;
    // Find the deepest valid face-up run root (moving partial face-up run onto same-rank sibling is usually pointless)
    let runStart = pile.length - 1;
    while (runStart > 0 && pile[runStart - 1].faceUp) {
      runStart -= 1;
    }
    const lead = pile[runStart];
    const revealsHidden = runStart > 0 && !pile[runStart - 1].faceUp;
    const clearsColumn = runStart === 0;

    if (clearsColumn && lead.rank === 13) continue; // Moving base King to another empty column is pointless

    for (let t = 0; t < 7; t += 1) {
      if (t === c) continue;
      const target = state.tableau[t];
      if (!canPlaceOnTableau(lead, target)) continue;
      if (target.length === 0 && !revealsHidden) continue; // Don't suggest emptying a column unless it matters or wait — clearsColumn can help if we want a King
      if (revealsHidden) {
        const hiddenCount = runStart;
        candidates.push({
          type: 'move',
          from: { zone: 'tableau', index: c, cardIndex: runStart },
          to: { zone: 'tableau', index: t },
          priority: 90 + Math.min(8, hiddenCount),
        });
      } else if (clearsColumn && target.length > 0 && hasMovableKing) {
        candidates.push({
          type: 'move',
          from: { zone: 'tableau', index: c, cardIndex: runStart },
          to: { zone: 'tableau', index: t },
          priority: 76,
        });
      }
    }

    // Check if splitting a face-up run lets a buried card move to foundation
    for (let i = pile.length - 2; i >= runStart; i -= 1) {
      const cardBelow = pile[i];
      if (findLegalFoundationIndex(cardBelow, state.foundations) === -1) continue;
      const movingCard = pile[i + 1];
      for (let t = 0; t < 7; t += 1) {
        if (t === c) continue;
        if (canPlaceOnTableau(movingCard, state.tableau[t])) {
          candidates.push({
            type: 'move',
            from: { zone: 'tableau', index: c, cardIndex: i + 1 },
            to: { zone: 'tableau', index: t },
            priority: 85,
          });
        }
      }
    }
  }

  // 3. Waste -> Tableau moves
  if (state.waste.length > 0) {
    const card = state.waste[state.waste.length - 1];
    for (let t = 0; t < 7; t += 1) {
      if (canPlaceOnTableau(card, state.tableau[t])) {
        candidates.push({
          type: 'move',
          from: { zone: 'waste' },
          to: { zone: 'tableau', index: t },
          priority: state.tableau[t].length === 0 ? 74 : 78,
        });
        break;
      }
    }
  }

  if (candidates.length > 0) {
    candidates.sort((a, b) => b.priority - a.priority);
    const { type, from, to } = candidates[0];
    return { type, from, to };
  }

  if (state.stock.length > 0) {
    return { type: 'draw' };
  }
  if (canRecycleStock(state)) {
    return { type: 'recycle' };
  }
  return { type: 'none' };
}
