import {
  findLegalFoundationIndex,
  getCardsAtSource,
  getLegalDestinationsForSource,
} from '../engine/rules.js';
import { getTableauDropRect } from './layout.js';

function overlapArea(a, b) {
  const xOverlap = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const yOverlap = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return xOverlap * yOverlap;
}

export class InputController {
  constructor({
    playfield,
    renderer,
    getState,
    getSettings,
    isBlocked,
    onStockClick,
    onCardMove,
    onSmartTap,
    onDoubleTapFoundation,
    onRightClickCard,
    onRightClickTable,
    onShortcut,
    onUserGesture,
  }) {
    this.playfield = playfield;
    this.renderer = renderer;
    this.getState = getState;
    this.getSettings = getSettings;
    this.isBlocked = isBlocked;
    this.onStockClick = onStockClick;
    this.onCardMove = onCardMove;
    this.onSmartTap = onSmartTap;
    this.onDoubleTapFoundation = onDoubleTapFoundation;
    this.onRightClickCard = onRightClickCard;
    this.onRightClickTable = onRightClickTable;
    this.onShortcut = onShortcut;
    this.onUserGesture = onUserGesture;

    this.drag = null;
    this.lastTap = { cardId: null, time: 0 };

    this.boundPointerDown = this.handlePointerDown.bind(this);
    this.boundPointerMove = this.handlePointerMove.bind(this);
    this.boundPointerUp = this.handlePointerUp.bind(this);
    this.boundContextMenu = this.handleContextMenu.bind(this);
    this.boundKeyDown = this.handleKeyDown.bind(this);

    this.attach();
  }

  attach() {
    this.playfield.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);
    window.addEventListener('pointercancel', this.boundPointerUp);
    this.playfield.addEventListener('contextmenu', this.boundContextMenu);
    window.addEventListener('keydown', this.boundKeyDown);
  }

  destroy() {
    this.playfield.removeEventListener('pointerdown', this.boundPointerDown);
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
    window.removeEventListener('pointercancel', this.boundPointerUp);
    this.playfield.removeEventListener('contextmenu', this.boundContextMenu);
    window.removeEventListener('keydown', this.boundKeyDown);
  }

  handlePointerDown(e) {
    if (e.button === 2) return; // Right click handled by contextmenu
    this.onUserGesture?.();
    if (this.isBlocked?.()) return;

    const slotEl = e.target.closest('.pile-slot');
    const cardEl = e.target.closest('.card-el');

    // Clicking empty stock slot recycles stock
    if (!cardEl && slotEl && slotEl.dataset.zone === 'stock') {
      e.preventDefault();
      this.onStockClick?.();
      return;
    }

    if (!cardEl) {
      this.renderer.clearHighlights();
      return;
    }

    const cardId = cardEl.dataset.cardId;
    const meta = this.renderer.cardMeta.get(cardId);
    if (!meta) return;

    if (meta.zone === 'stock') {
      e.preventDefault();
      this.onStockClick?.();
      return;
    }

    if (!meta.draggable) return;

    const state = this.getState();
    const source =
      meta.zone === 'waste'
        ? { zone: 'waste' }
        : meta.zone === 'foundation'
          ? { zone: 'foundation', index: meta.index }
          : { zone: 'tableau', index: meta.index, cardIndex: meta.cardIndex };

    const movingCards = getCardsAtSource(state, source);
    if (!movingCards || movingCards.length === 0) return;

    e.preventDefault();

    const startRects = movingCards.map((c) => this.renderer.lastRects.get(c.id));
    if (startRects.some((r) => !r)) return;

    const movingEls = movingCards.map((c) => this.renderer.cardEls.get(c.id));
    const legalDests = getLegalDestinationsForSource(state, source);

    try {
      cardEl.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer capture support
    }

    this.drag = {
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      source,
      leadCardId: movingCards[0].id,
      movingCards,
      movingEls,
      startRects,
      legalDests,
      startX: e.clientX,
      startY: e.clientY,
      hasMoved: false,
      activeTarget: null,
      liftY: e.pointerType === 'touch' ? -Math.round(this.renderer.layout.cardH * 0.32) : 0,
    };
  }

  findBestDropTarget(leadRect, legalDests, state) {
    const layout = this.renderer.layout;
    let best = null;
    let bestArea = 0;
    const minArea = leadRect.w * leadRect.h * 0.14;

    for (const dest of legalDests) {
      let rect;
      if (dest.zone === 'foundation') {
        rect = layout.foundations[dest.index];
      } else {
        rect = getTableauDropRect(state.tableau[dest.index], dest.index, layout);
      }
      const area = overlapArea(leadRect, rect);
      if (area > minArea && area > bestArea) {
        bestArea = area;
        best = dest;
      }
    }
    return best;
  }

  handlePointerMove(e) {
    if (!this.drag || e.pointerId !== this.drag.pointerId) return;
    const dx = e.clientX - this.drag.startX;
    const dy = e.clientY - this.drag.startY;
    const threshold = this.drag.pointerType === 'touch' ? 9 : 6;

    if (!this.drag.hasMoved) {
      if (Math.hypot(dx, dy) < threshold) return;
      this.drag.hasMoved = true;
      this.renderer.clearHighlights();
      for (const el of this.drag.movingEls) {
        el.classList.add('is-dragging');
      }
    }

    e.preventDefault();
    const state = this.getState();
    const liftY = this.drag.liftY;

    for (let i = 0; i < this.drag.movingEls.length; i += 1) {
      const el = this.drag.movingEls[i];
      const sr = this.drag.startRects[i];
      el.style.zIndex = String(900 + i);
      el.style.transform = `translate3d(${Math.round(sr.x + dx)}px, ${Math.round(sr.y + dy + liftY)}px, 0) scale(1.03)`;
    }

    const leadStart = this.drag.startRects[0];
    const leadRect = {
      x: leadStart.x + dx,
      y: leadStart.y + dy + liftY,
      w: leadStart.w,
      h: leadStart.h,
    };
    const target = this.findBestDropTarget(leadRect, this.drag.legalDests, state);
    const prevKey = this.drag.activeTarget
      ? `${this.drag.activeTarget.zone}:${this.drag.activeTarget.index}`
      : '';
    const nextKey = target ? `${target.zone}:${target.index}` : '';
    if (prevKey !== nextKey) {
      this.drag.activeTarget = target;
      this.renderer.showDropTarget(target, state);
    }
  }

  handlePointerUp(e) {
    if (!this.drag || e.pointerId !== this.drag.pointerId) return;
    const drag = this.drag;
    this.drag = null;

    for (const el of drag.movingEls) {
      el.classList.remove('is-dragging');
    }
    this.renderer.clearHighlights();

    if (drag.hasMoved) {
      if (drag.activeTarget) {
        this.onCardMove?.(drag.source, drag.activeTarget);
      } else {
        // Spring smoothly back to original positions
        this.renderer.render(this.getState(), this.getSettings(), { instant: false });
      }
      return;
    }

    // It was a tap / click
    const now = Date.now();
    const isDouble =
      this.lastTap.cardId === drag.leadCardId && now - this.lastTap.time < 340;
    this.lastTap = isDouble ? { cardId: null, time: 0 } : { cardId: drag.leadCardId, time: now };

    const settings = this.getSettings();
    const state = this.getState();

    if (settings.singleTapMove) {
      this.onSmartTap?.(drag.source, drag.leadCardId);
      return;
    }

    // Double-click / double-tap sends single legal card to foundation even when single-tap is off
    if (isDouble && drag.movingCards.length === 1 && drag.source.zone !== 'foundation') {
      const fIdx = findLegalFoundationIndex(drag.movingCards[0], state.foundations);
      if (fIdx !== -1) {
        this.onDoubleTapFoundation?.(drag.source, { zone: 'foundation', index: fIdx });
      }
    }
  }

  handleContextMenu(e) {
    e.preventDefault();
    this.onUserGesture?.();
    if (this.isBlocked?.()) return;

    const cardEl = e.target.closest('.card-el');
    if (cardEl) {
      const meta = this.renderer.cardMeta.get(cardEl.dataset.cardId);
      if (!meta || !meta.draggable) return;
      const source =
        meta.zone === 'waste'
          ? { zone: 'waste' }
          : meta.zone === 'tableau'
            ? { zone: 'tableau', index: meta.index, cardIndex: meta.cardIndex }
            : null;
      if (source) {
        this.onRightClickCard?.(source, cardEl.dataset.cardId);
      }
      return;
    }

    // Empty table right-click cascades all safe legal cards to foundations (classic Windows Klondike)
    this.onRightClickTable?.();
  }

  handleKeyDown(e) {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

    const key = e.key.toLowerCase();
    if (key === 'escape') {
      this.onShortcut?.('escape');
      return;
    }
    if (this.isBlocked?.()) return;

    if ((e.ctrlKey || e.metaKey) && key === 'z') {
      e.preventDefault();
      this.onShortcut?.('undo');
    } else if (key === 'u') {
      this.onShortcut?.('undo');
    } else if (key === 'h') {
      this.onShortcut?.('hint');
    } else if (key === ' ' || key === 'd') {
      e.preventDefault();
      this.onShortcut?.('draw');
    } else if (key === 'a') {
      this.onShortcut?.('autocomplete');
    } else if (e.key === 'F2' || key === 'n') {
      e.preventDefault();
      this.onShortcut?.('newDeal');
    } else if (key === 'r') {
      this.onShortcut?.('replay');
    } else if (key === 'm') {
      this.onShortcut?.('mute');
    }
  }
}
