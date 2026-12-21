const CARD_ASPECT = 1.4; // height / width

/**
 * Computes exact pixel geometry for the 7-column Klondike layout from container dimensions.
 * Automatically compresses tall tableau columns so no card ever overflows vertically.
 */
export function computeLayout(width, height, { leftHanded = false } = {}) {
  const isCompact = width < 640;
  const isLandscapeShort = height < 440 && width > height;

  const padX = isCompact ? 6 : Math.min(28, Math.max(12, Math.round(width * 0.025)));
  const padTop = isLandscapeShort ? 8 : isCompact ? 10 : Math.min(20, Math.max(12, Math.round(height * 0.024)));
  const padBottom = isLandscapeShort ? 8 : isCompact ? 10 : 16;
  const gapX = isCompact ? 4 : Math.min(18, Math.max(8, Math.round(width * 0.014)));
  const rowGap = isLandscapeShort ? 10 : isCompact ? 14 : Math.min(28, Math.max(16, Math.round(height * 0.032)));

  // Max board width keeps cards comfortable on ultrawide monitors
  const maxBoardW = 1060;
  const availW = Math.min(width - padX * 2, maxBoardW);
  const rawCardW = (availW - gapX * 6) / 7;

  // Also cap cardW by vertical height so at least top row + reasonable tableau fit nicely
  const availH = Math.max(200, height - padTop - padBottom - rowGap);
  const maxCardHByHeight = availH * (isLandscapeShort ? 0.42 : isCompact ? 0.25 : 0.28);
  const cardW = Math.floor(Math.max(42, Math.min(rawCardW, maxCardHByHeight / CARD_ASPECT, 132)));
  const cardH = Math.round(cardW * CARD_ASPECT);

  const boardW = cardW * 7 + gapX * 6;
  const originX = Math.round((width - boardW) / 2);
  const topRowY = padTop;
  const tableauY = topRowY + cardH + rowGap;

  const colX = Array.from({ length: 7 }, (_, c) => originX + c * (cardW + gapX));

  // Left-handed mode mirrors Stock/Waste (right) and Foundations (left)
  const stockSlot = leftHanded ? colX[6] : colX[0];
  const wasteSlot = leftHanded ? colX[5] : colX[1];
  const foundationCols = leftHanded ? [0, 1, 2, 3] : [3, 4, 5, 6];
  const foundations = foundationCols.map((c) => ({ x: colX[c], y: topRowY, w: cardW, h: cardH }));

  // Horizontal offset for Draw 3 Waste fan cards (wide enough for full "10" + mini suit pip)
  const wasteFanStep = Math.round(Math.max(18, Math.min(cardW * 0.36, 46)));
  const wasteFanDir = leftHanded ? -1 : 1;

  // Base face-down / face-up vertical step ratios
  const baseDownStep = Math.round(Math.max(7, Math.min(cardH * 0.115, 16)));
  const baseUpStep = Math.round(Math.max(22, Math.min(cardH * 0.245, 34)));
  const maxTableauBottom = height - padBottom;
  const maxStackTravel = Math.max(cardH * 0.8, maxTableauBottom - tableauY - cardH);

  return {
    width,
    height,
    cardW,
    cardH,
    gapX,
    rowGap,
    originX,
    topRowY,
    tableauY,
    colX,
    leftHanded,
    stock: { x: stockSlot, y: topRowY, w: cardW, h: cardH },
    waste: { x: wasteSlot, y: topRowY, w: cardW, h: cardH },
    wasteFanStep,
    wasteFanDir,
    foundations,
    baseDownStep,
    baseUpStep,
    maxStackTravel,
    maxTableauBottom,
  };
}

/**
 * Computes exact {x, y} coordinates for every card in a tableau column,
 * dynamically compressing spacing if the stack would exceed viewport height.
 */
export function computeTableauColumnOffsets(pile, layout) {
  const n = pile.length;
  if (n === 0) return [];
  if (n === 1) return [0];

  let downCount = 0;
  let upCount = 0;
  for (let i = 0; i < n - 1; i += 1) {
    if (pile[i].faceUp) upCount += 1;
    else downCount += 1;
  }

  let downStep = layout.baseDownStep;
  let upStep = layout.baseUpStep;
  const needed = downCount * downStep + upCount * upStep;

  if (needed > layout.maxStackTravel && needed > 0) {
    const scale = layout.maxStackTravel / needed;
    // Try squeezing face-down cards slightly harder first so face-up headers stay large & readable
    if (downCount > 0) {
      downStep = Math.max(4, Math.floor(downStep * Math.max(0.45, scale * 0.85)));
    }
    const remaining = Math.max(0, layout.maxStackTravel - downCount * downStep);
    if (upCount > 0) {
      upStep = Math.max(15, Math.min(layout.baseUpStep, Math.floor(remaining / upCount)));
    }
    // If still slightly taller (extreme mobile landscape case), proportionally scale both
    const check = downCount * downStep + upCount * upStep;
    if (check > layout.maxStackTravel) {
      const k = layout.maxStackTravel / check;
      downStep = Math.max(3, downStep * k);
      upStep = Math.max(12, upStep * k);
    }
  }

  const offsets = [0];
  let y = 0;
  for (let i = 0; i < n - 1; i += 1) {
    y += pile[i].faceUp ? upStep : downStep;
    offsets.push(Math.round(y));
  }
  return offsets;
}

export function getWasteCardPos(state, wasteIndex, layout) {
  const total = state.waste.length;
  const fanCount = Math.min(Math.max(1, state.wasteFanCount || 1), total);
  const fanStart = total - fanCount;
  const posInFan = wasteIndex < fanStart ? 0 : wasteIndex - fanStart;
  return {
    x: layout.waste.x + posInFan * layout.wasteFanStep * layout.wasteFanDir,
    y: layout.waste.y,
    isTop: wasteIndex === total - 1,
    isVisibleInFan: wasteIndex >= fanStart - 1,
  };
}

export function getTableauSlotRect(colIndex, layout) {
  return {
    x: layout.colX[colIndex],
    y: layout.tableauY,
    w: layout.cardW,
    h: layout.cardH,
  };
}

export function getTableauDropRect(pile, colIndex, layout) {
  const base = getTableauSlotRect(colIndex, layout);
  if (pile.length === 0) {
    return { x: base.x, y: base.y, w: base.w, h: Math.max(base.h * 1.4, layout.maxTableauBottom - base.y) };
  }
  const offsets = computeTableauColumnOffsets(pile, layout);
  const topY = base.y + offsets[offsets.length - 1];
  return {
    x: base.x,
    y: base.y,
    w: base.w,
    h: Math.max(topY + base.h - base.y, layout.cardH * 1.2),
  };
}
