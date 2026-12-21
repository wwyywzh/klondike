import { RANKS, SUITS, SCORING_MODES } from './constants.js';
import { mulberry32, normalizeSeed, randomSeed } from './prng.js';
import {
  canPlaceOnTableau,
  findLegalFoundationIndex,
  isSafeForFoundation,
} from './rules.js';

// Populated by scripts/find-winning-seeds.mjs with solver-verified seeds.
export const VERIFIED_WINNING_SEEDS_DRAW_1 = [
  1001, 1008, 1015, 1029, 1043, 1050, 1057, 1064, 1078, 1099,
  1106, 1113, 1134, 1148, 1155, 1169, 1176, 1190, 1204, 1218,
  1225, 1232, 1239, 1246, 1253, 1267, 1281, 1295, 1302, 1309,
  1337, 1344, 1358, 1365, 1379, 1400, 1428, 1449, 1456, 1463,
];
export const VERIFIED_WINNING_SEEDS_DRAW_3 = [
  50003, 50024, 50038, 50045, 50052, 50059, 50066, 50073, 50080, 50094,
  50101, 50115, 50150, 50157, 50164, 50206, 50220, 50234, 50248, 50255,
  50269, 50332, 50339, 50346, 50353, 50367, 50395, 50402, 50409, 50430,
  50437, 50444, 50451, 50458, 50465, 50472, 50507, 50535, 50542, 50556,
  50570, 50584, 50591, 50619, 50633, 50661, 50668, 50682, 50710, 50745,
  50752, 50759, 50773, 50780, 50794, 50801, 50808, 50815, 50822, 50836,
];

export function createDeck() {
  const deck = [];
  for (let s = 0; s < SUITS.length; s += 1) {
    const suit = SUITS[s];
    for (let r = 0; r < RANKS.length; r += 1) {
      const rank = RANKS[r];
      deck.push({
        id: `${suit}-${rank}`,
        suit,
        rank,
        faceUp: false,
      });
    }
  }
  return deck;
}

export function shuffleDeck(deck, seed) {
  const rand = mulberry32(seed);
  const arr = deck.map((c) => ({ ...c }));
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function dealFromSeed(seedInput) {
  const seed = normalizeSeed(seedInput) ?? randomSeed();
  const deck = shuffleDeck(createDeck(), seed);
  const tableau = [[], [], [], [], [], [], []];
  let cursor = 0;

  for (let col = 0; col < 7; col += 1) {
    for (let row = 0; row <= col; row += 1) {
      const card = deck[cursor];
      cursor += 1;
      card.faceUp = row === col;
      tableau[col].push(card);
    }
  }

  const stock = deck.slice(cursor).map((c) => ({ ...c, faceUp: false }));
  return {
    seed,
    stock,
    waste: [],
    wasteFanCount: 0,
    foundations: [[], [], [], []],
    tableau,
  };
}

function cloneNodeState(node) {
  return {
    stock: node.stock.map((c) => ({ ...c })),
    waste: node.waste.map((c) => ({ ...c })),
    wasteFanCount: node.wasteFanCount,
    foundations: node.foundations.map((p) => p.map((c) => ({ ...c }))),
    tableau: node.tableau.map((p) => p.map((c) => ({ ...c }))),
    drawCount: node.drawCount,
    scoringMode: SCORING_MODES.STANDARD,
    recycles: node.recycles,
  };
}

function hashNode(node) {
  let out = `${node.foundations.map((p) => p.length).join(',')}|${node.wasteFanCount}|`;
  out += node.stock.map((c) => c.id[0] + c.rank).join('.');
  out += '|';
  out += node.waste.map((c) => c.id[0] + c.rank).join('.');
  out += '|';
  // Sort tableau columns canonically to prune equivalent empty/column permutations
  const cols = node.tableau
    .map((p) => p.map((c) => `${c.faceUp ? 'U' : 'D'}${c.id[0]}${c.rank}`).join('.'))
    .sort();
  out += cols.join('/');
  return out;
}

function foundationTotal(node) {
  return (
    node.foundations[0].length +
    node.foundations[1].length +
    node.foundations[2].length +
    node.foundations[3].length
  );
}

function applyAction(node, action) {
  const next = cloneNodeState(node);
  if (action.type === 'draw') {
    const count = Math.min(next.drawCount, next.stock.length);
    for (let i = 0; i < count; i += 1) {
      const c = next.stock.pop();
      c.faceUp = true;
      next.waste.push(c);
    }
    next.wasteFanCount = count;
    return next;
  }
  if (action.type === 'recycle') {
    while (next.waste.length > 0) {
      const c = next.waste.pop();
      c.faceUp = false;
      next.stock.push(c);
    }
    next.wasteFanCount = 0;
    next.recycles += 1;
    return next;
  }

  let moving = [];
  if (action.from.zone === 'waste') {
    moving = [next.waste.pop()];
    next.wasteFanCount = Math.max(0, next.wasteFanCount - 1);
    if (next.wasteFanCount === 0 && next.waste.length > 0) {
      next.wasteFanCount = 1;
    }
  } else if (action.from.zone === 'foundation') {
    moving = [next.foundations[action.from.index].pop()];
  } else {
    const src = next.tableau[action.from.index];
    moving = src.splice(action.from.cardIndex);
    if (src.length > 0 && !src[src.length - 1].faceUp) {
      src[src.length - 1].faceUp = true;
    }
  }

  if (action.to.zone === 'foundation') {
    next.foundations[action.to.index].push(moving[0]);
  } else {
    for (const c of moving) {
      c.faceUp = true;
      next.tableau[action.to.index].push(c);
    }
  }
  return next;
}

function autoSafeFoundationMoves(node, moves) {
  let curr = node;
  let moved = true;
  while (moved) {
    moved = false;
    for (let c = 0; c < 7; c += 1) {
      const pile = curr.tableau[c];
      if (pile.length === 0) continue;
      const top = pile[pile.length - 1];
      if (!top.faceUp) continue;
      const fi = findLegalFoundationIndex(top, curr.foundations);
      if (fi !== -1 && isSafeForFoundation(top, curr.foundations)) {
        const action = {
          type: 'move',
          from: { zone: 'tableau', index: c, cardIndex: pile.length - 1 },
          to: { zone: 'foundation', index: fi },
        };
        curr = applyAction(curr, action);
        moves.push(action);
        moved = true;
        break;
      }
    }
    if (moved) continue;
    if (curr.waste.length > 0) {
      const top = curr.waste[curr.waste.length - 1];
      const fi = findLegalFoundationIndex(top, curr.foundations);
      if (fi !== -1 && isSafeForFoundation(top, curr.foundations)) {
        const action = {
          type: 'move',
          from: { zone: 'waste' },
          to: { zone: 'foundation', index: fi },
        };
        curr = applyAction(curr, action);
        moves.push(action);
        moved = true;
      }
    }
  }
  return curr;
}

function scoreNodeHeuristic(node) {
  let hidden = 0;
  let emptyCols = 0;
  let faceUpBonus = 0;
  for (let c = 0; c < 7; c += 1) {
    const pile = node.tableau[c];
    if (pile.length === 0) emptyCols += 1;
    for (let i = 0; i < pile.length; i += 1) {
      if (!pile[i].faceUp) hidden += 1;
      else faceUpBonus += 1;
    }
  }
  const fTotal = foundationTotal(node);
  return fTotal * 12 + (21 - hidden) * 16 + emptyCols * 5 + Math.min(24, faceUpBonus * 0.2);
}

function generateActions(node) {
  const actions = [];

  // Tableau -> Foundation (unsafe ones, since safe ones are auto-forced)
  for (let c = 0; c < 7; c += 1) {
    const pile = node.tableau[c];
    if (pile.length === 0) continue;
    const top = pile[pile.length - 1];
    const fi = findLegalFoundationIndex(top, node.foundations);
    if (fi !== -1) {
      actions.push({
        type: 'move',
        from: { zone: 'tableau', index: c, cardIndex: pile.length - 1 },
        to: { zone: 'foundation', index: fi },
        priority: 45,
      });
    }
  }

  // Waste -> Foundation
  if (node.waste.length > 0) {
    const top = node.waste[node.waste.length - 1];
    const fi = findLegalFoundationIndex(top, node.foundations);
    if (fi !== -1) {
      actions.push({
        type: 'move',
        from: { zone: 'waste' },
        to: { zone: 'foundation', index: fi },
        priority: 46,
      });
    }
  }

  // Tableau -> Tableau (full face-up run to uncover hidden card or empty column)
  for (let c = 0; c < 7; c += 1) {
    const pile = node.tableau[c];
    if (pile.length === 0) continue;
    let runStart = pile.length - 1;
    while (runStart > 0 && pile[runStart - 1].faceUp) runStart -= 1;
    const lead = pile[runStart];
    const reveals = runStart > 0;
    const empties = runStart === 0;
    let usedEmpty = false;

    for (let t = 0; t < 7; t += 1) {
      if (t === c) continue;
      const target = node.tableau[t];
      if (!canPlaceOnTableau(lead, target)) continue;
      if (target.length === 0) {
        if (empties || usedEmpty) continue;
        usedEmpty = true;
      }
      actions.push({
        type: 'move',
        from: { zone: 'tableau', index: c, cardIndex: runStart },
        to: { zone: 'tableau', index: t },
        priority: reveals ? 60 : empties ? 34 : 20,
      });
    }

    // Splitting a face-up stack only if it exposes a card playable to foundation
    for (let i = pile.length - 2; i >= runStart; i -= 1) {
      const below = pile[i];
      if (findLegalFoundationIndex(below, node.foundations) === -1) continue;
      const movingLead = pile[i + 1];
      let splitEmpty = false;
      for (let t = 0; t < 7; t += 1) {
        if (t === c) continue;
        const target = node.tableau[t];
        if (!canPlaceOnTableau(movingLead, target)) continue;
        if (target.length === 0) {
          if (splitEmpty) continue;
          splitEmpty = true;
        }
        actions.push({
          type: 'move',
          from: { zone: 'tableau', index: c, cardIndex: i + 1 },
          to: { zone: 'tableau', index: t },
          priority: 52,
        });
      }
    }
  }

  // Waste -> Tableau
  if (node.waste.length > 0) {
    const top = node.waste[node.waste.length - 1];
    let usedEmpty = false;
    for (let t = 0; t < 7; t += 1) {
      const target = node.tableau[t];
      if (!canPlaceOnTableau(top, target)) continue;
      if (target.length === 0) {
        if (usedEmpty) continue;
        usedEmpty = true;
      }
      actions.push({
        type: 'move',
        from: { zone: 'waste' },
        to: { zone: 'tableau', index: t },
        priority: target.length === 0 ? 38 : 42,
      });
    }
  }

  // Draw / Recycle
  if (node.stock.length > 0) {
    actions.push({ type: 'draw', priority: 26 });
  } else if (node.waste.length > 0 && node.recycles < 8) {
    actions.push({ type: 'recycle', priority: 18 });
  }

  actions.sort((a, b) => b.priority - a.priority);
  return actions;
}

/**
 * Fast bounded greedy best-first Klondike solver used to verify Winning Deals.
 * Returns { solved: true, moves } or { solved: false, expanded }.
 */
export function solveDeal(dealtOrState, { drawCount = 1, maxNodes = 2200, maxMs = 60 } = {}) {
  const startMs = Date.now();
  const rootMoves = [];
  const baseNode = autoSafeFoundationMoves(
    cloneNodeState({
      ...dealtOrState,
      drawCount: drawCount === 3 ? 3 : 1,
      recycles: dealtOrState.recycles ?? 0,
    }),
    rootMoves
  );

  if (foundationTotal(baseNode) === 52) {
    return { solved: true, moves: rootMoves, expanded: 1 };
  }

  const visited = new Set([hashNode(baseNode)]);
  const frontier = [{ node: baseNode, moves: rootMoves, score: scoreNodeHeuristic(baseNode) }];
  let expanded = 0;

  while (frontier.length > 0 && expanded < maxNodes) {
    if (expanded % 64 === 0 && Date.now() - startMs > maxMs) break;

    // Pick best-scoring entry (simple bounded frontier scan keeps code tiny & fast)
    let bestIdx = 0;
    let bestScore = frontier[0].score;
    for (let i = 1; i < frontier.length; i += 1) {
      if (frontier[i].score > bestScore) {
        bestScore = frontier[i].score;
        bestIdx = i;
      }
    }
    const current = frontier.splice(bestIdx, 1)[0];
    expanded += 1;

    const actions = generateActions(current.node);
    for (let i = 0; i < actions.length; i += 1) {
      const action = actions[i];
      if (current.moves.length > 260) continue;
      const stepMoves = [...current.moves, action];
      const nextRaw = applyAction(current.node, action);
      const nextNode = autoSafeFoundationMoves(nextRaw, stepMoves);

      if (foundationTotal(nextNode) === 52) {
        return { solved: true, moves: stepMoves, expanded };
      }

      const key = hashNode(nextNode);
      if (visited.has(key)) continue;
      visited.add(key);

      const hScore = scoreNodeHeuristic(nextNode) - stepMoves.length * 0.12 + action.priority * 0.04;
      frontier.push({ node: nextNode, moves: stepMoves, score: hScore });
    }

    // Keep frontier bounded to avoid memory spikes on mobile devices
    if (frontier.length > 600) {
      frontier.sort((a, b) => b.score - a.score);
      frontier.length = 400;
    }
  }

  return { solved: false, expanded };
}

export function generateWinningDeal(drawCount = 1, { avoidSeed = null, timeBudgetMs = 55 } = {}) {
  const dc = drawCount === 3 ? 3 : 1;
  const start = Date.now();
  const maxAttempts = dc === 1 ? 6 : 10;

  for (let i = 0; i < maxAttempts; i += 1) {
    const remaining = timeBudgetMs - (Date.now() - start);
    if (remaining <= 6) break;
    const candidateSeed = randomSeed();
    if (candidateSeed === avoidSeed) continue;
    const dealt = dealFromSeed(candidateSeed);
    const res = solveDeal(dealt, {
      drawCount: dc,
      maxNodes: dc === 1 ? 900 : 1200,
      maxMs: Math.min(remaining, 22),
    });
    if (res.solved) {
      return { seed: dealt.seed, isWinningDeal: true, source: 'live' };
    }
  }

  const bank = dc === 3 ? VERIFIED_WINNING_SEEDS_DRAW_3 : VERIFIED_WINNING_SEEDS_DRAW_1;
  if (bank.length > 0) {
    let pick = bank[randomSeed() % bank.length];
    if (bank.length > 1 && pick === avoidSeed) {
      pick = bank[(bank.indexOf(pick) + 1) % bank.length];
    }
    return { seed: pick, isWinningDeal: true, source: 'bank' };
  }

  return { seed: randomSeed(), isWinningDeal: false, source: 'fallback' };
}
