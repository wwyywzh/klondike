import { SUITS, SUIT_META } from '../engine/constants.js';
import { createDeck } from '../engine/deck.js';
import { canRecycleStock, isStockBlockedByVegas } from '../engine/rules.js';
import { getCardBackSvg, getCardFaceSvg, getSuitPath } from './cardsSvg.js';
import {
  computeLayout,
  computeTableauColumnOffsets,
  getTableauSlotRect,
  getWasteCardPos,
} from './layout.js';

export class BoardRenderer {
  constructor({ playfield, slotsLayer, highlightLayer, cardsLayer }) {
    this.playfield = playfield;
    this.slotsLayer = slotsLayer;
    this.highlightLayer = highlightLayer;
    this.cardsLayer = cardsLayer;

    this.layout = null;
    this.cardEls = new Map();
    this.slotEls = {
      stock: null,
      waste: null,
      foundations: [],
      tableau: [],
    };
    this.cardMeta = new Map(); // id -> { zone, index, cardIndex, faceUp, suit, rank }
    this.renderedFaceMode = new Map(); // id -> 'back:<id>' | 'face:<fourColor>'
    this.lastRects = new Map(); // id -> { x, y, w, h }

    this.initSlots();
    this.initCardPool();
  }

  initSlots() {
    this.slotsLayer.innerHTML = '';

    const makeSlot = (zone, index = 0, innerHtml = '') => {
      const el = document.createElement('div');
      el.className = 'pile-slot';
      el.dataset.zone = zone;
      el.dataset.index = String(index);
      if (innerHtml) el.innerHTML = innerHtml;
      this.slotsLayer.appendChild(el);
      return el;
    };

    this.slotEls.stock = makeSlot('stock', 0, '<div class="slot-glyph"></div>');
    this.slotEls.waste = makeSlot('waste', 0);

    for (let i = 0; i < 4; i += 1) {
      const suit = SUITS[i];
      const svg = `<div class="slot-glyph" title="${SUIT_META[suit].label}"><svg viewBox="0 0 24 24"><path d="${getSuitPath(suit)}" fill="currentColor"/></svg></div>`;
      this.slotEls.foundations.push(makeSlot('foundation', i, svg));
    }

    for (let c = 0; c < 7; c += 1) {
      this.slotEls.tableau.push(
        makeSlot('tableau', c, '<div class="slot-glyph king-mark">K</div>')
      );
    }
  }

  initCardPool() {
    this.cardsLayer.innerHTML = '';
    const deck = createDeck();
    for (const card of deck) {
      const el = document.createElement('div');
      el.className = 'card-el face-down';
      el.dataset.cardId = card.id;
      el.dataset.suit = card.suit;
      el.dataset.rank = String(card.rank);
      this.cardsLayer.appendChild(el);
      this.cardEls.set(card.id, el);
    }
  }

  measureLayout(leftHanded = false) {
    const rect = this.playfield.getBoundingClientRect();
    const w = Math.max(300, Math.floor(rect.width));
    const h = Math.max(240, Math.floor(rect.height));
    this.layout = computeLayout(w, h, { leftHanded });
    this.positionSlots();
    return this.layout;
  }

  positionSlots() {
    if (!this.layout) return;
    const { cardW, cardH, stock, waste, foundations } = this.layout;
    const place = (el, x, y) => {
      el.style.width = `${cardW}px`;
      el.style.height = `${cardH}px`;
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    };
    place(this.slotEls.stock, stock.x, stock.y);
    place(this.slotEls.waste, waste.x, waste.y);
    foundations.forEach((f, i) => place(this.slotEls.foundations[i], f.x, f.y));
    for (let c = 0; c < 7; c += 1) {
      const tr = getTableauSlotRect(c, this.layout);
      const el = this.slotEls.tableau[c];
      place(el, tr.x, tr.y);
      el.querySelector('.king-mark').style.fontSize = `${Math.round(cardW * 0.34)}px`;
    }
  }

  updateStockGlyph(state) {
    const glyph = this.slotEls.stock.querySelector('.slot-glyph');
    if (state.stock.length > 0) {
      glyph.className = 'slot-glyph';
      glyph.innerHTML = '';
      return;
    }
    if (isStockBlockedByVegas(state)) {
      glyph.className = 'slot-glyph recycle-blocked';
      glyph.innerHTML = `<svg viewBox="0 0 24 24" aria-label="已达维加斯翻牌上限">
        <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2.4"/>
        <path d="M8 8l8 8M16 8l-8 8" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
      </svg>`;
      return;
    }
    if (canRecycleStock(state)) {
      glyph.className = 'slot-glyph recycle-ready';
      glyph.innerHTML = `<svg viewBox="0 0 24 24" aria-label="重洗牌库">
        <circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-dasharray="38 14" stroke-linecap="round"/>
        <path d="M16.5 4.5l3.3 2.7-4.1 1.4" fill="currentColor"/>
      </svg>`;
      return;
    }
    glyph.className = 'slot-glyph';
    glyph.innerHTML = '';
  }

  ensureCardArt(el, card, settings) {
    const key = card.faceUp ? `face:${settings.fourColorDeck ? 4 : 2}` : `back:${settings.cardBack}`;
    if (this.renderedFaceMode.get(card.id) === key) return;
    this.renderedFaceMode.set(card.id, key);
    if (card.faceUp) {
      el.innerHTML = getCardFaceSvg(card.suit, card.rank, { fourColor: settings.fourColorDeck });
      el.classList.remove('face-down');
    } else {
      el.innerHTML = getCardBackSvg(settings.cardBack);
      el.classList.add('face-down');
    }
  }

  invalidateArtCache() {
    this.renderedFaceMode.clear();
  }

  render(state, settings, { instant = false, revealedCardId = null, staggerDeal = false } = {}) {
    if (!this.layout || this.layout.leftHanded !== settings.leftHanded) {
      this.measureLayout(settings.leftHanded);
    }
    const layout = this.layout;
    const { cardW, cardH } = layout;

    this.updateStockGlyph(state);
    this.cardMeta.clear();

    const applyCard = (card, x, y, z, meta, extraClass = '') => {
      const el = this.cardEls.get(card.id);
      if (!el) return;
      this.ensureCardArt(el, card, settings);

      el.style.width = `${cardW}px`;
      el.style.height = `${cardH}px`;
      el.style.zIndex = String(z);
      el.dataset.zone = meta.zone;
      el.dataset.index = String(meta.index ?? 0);
      el.dataset.cardIndex = String(meta.cardIndex ?? 0);

      el.classList.toggle('in-stock', meta.zone === 'stock');
      el.classList.toggle('no-transition', instant);

      const tf = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
      el.style.setProperty('--card-tf', tf);
      el.style.transform = tf;

      if (extraClass === 'flip-pop') {
        el.classList.remove('flip-pop');
        void el.offsetWidth;
        el.classList.add('flip-pop');
      }

      if (staggerDeal) {
        const delayMs = Math.min(260, z * 4);
        el.style.transitionDelay = `${delayMs}ms`;
      } else {
        el.style.transitionDelay = '0ms';
      }

      this.cardMeta.set(card.id, { ...meta, card });
      this.lastRects.set(card.id, { x: Math.round(x), y: Math.round(y), w: cardW, h: cardH });
    };

    // Stock (slight depth stacking)
    const stockLen = state.stock.length;
    for (let i = 0; i < stockLen; i += 1) {
      const card = state.stock[i];
      const depth = i >= stockLen - 3 ? stockLen - 1 - i : 2;
      applyCard(card, layout.stock.x, layout.stock.y - depth * 1, 10 + i, {
        zone: 'stock',
        index: 0,
        cardIndex: i,
        draggable: false,
      });
    }

    // Waste (exact Draw 3 fan)
    for (let i = 0; i < state.waste.length; i += 1) {
      const card = state.waste[i];
      const pos = getWasteCardPos(state, i, layout);
      applyCard(card, pos.x, pos.y, 40 + i, {
        zone: 'waste',
        index: 0,
        cardIndex: i,
        draggable: pos.isTop,
      });
    }

    // Foundations
    for (let f = 0; f < 4; f += 1) {
      const pile = state.foundations[f];
      const slot = layout.foundations[f];
      for (let i = 0; i < pile.length; i += 1) {
        const card = pile[i];
        applyCard(card, slot.x, slot.y, 80 + f * 2 + i, {
          zone: 'foundation',
          index: f,
          cardIndex: i,
          draggable: i === pile.length - 1,
        });
      }
    }

    // Tableau
    for (let c = 0; c < 7; c += 1) {
      const pile = state.tableau[c];
      const offsets = computeTableauColumnOffsets(pile, layout);
      const colX = layout.colX[c];
      for (let i = 0; i < pile.length; i += 1) {
        const card = pile[i];
        const extra = card.id === revealedCardId ? 'flip-pop' : '';
        applyCard(
          card,
          colX,
          layout.tableauY + offsets[i],
          120 + c * 24 + i,
          {
            zone: 'tableau',
            index: c,
            cardIndex: i,
            draggable: card.faceUp,
          },
          extra
        );
      }
    }

    if (instant) {
      // Force layout flush so subsequent moves animate cleanly
      void this.cardsLayer.offsetWidth;
      for (const el of this.cardEls.values()) {
        el.classList.remove('no-transition');
      }
    }
  }

  animateDealFromStock(state, settings) {
    if (!this.layout || this.layout.leftHanded !== settings.leftHanded) {
      this.measureLayout(settings.leftHanded);
    }
    const { stock } = this.layout;
    // Start all cards parked neatly at the stock slot
    for (const el of this.cardEls.values()) {
      el.classList.add('no-transition');
      el.style.transform = `translate3d(${stock.x}px, ${stock.y}px, 0)`;
    }
    void this.cardsLayer.offsetWidth;
    for (const el of this.cardEls.values()) {
      el.classList.remove('no-transition');
    }
    this.render(state, settings, { instant: false, staggerDeal: true });
    // Clear stagger delays after animation settles
    window.setTimeout(() => {
      for (const el of this.cardEls.values()) {
        el.style.transitionDelay = '0ms';
      }
    }, 520);
  }

  shakeCard(cardId) {
    const el = this.cardEls.get(cardId);
    if (!el) return;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
    window.setTimeout(() => el.classList.remove('shake'), 280);
  }

  clearHighlights() {
    this.highlightLayer.innerHTML = '';
  }

  addHighlightBox(rect, className) {
    const box = document.createElement('div');
    box.className = `hl-box ${className}`;
    box.style.width = `${Math.round(rect.w)}px`;
    box.style.height = `${Math.round(rect.h)}px`;
    box.style.transform = `translate3d(${Math.round(rect.x)}px, ${Math.round(rect.y)}px, 0)`;
    this.highlightLayer.appendChild(box);
    return box;
  }

  showDropTarget(target, state) {
    this.clearHighlights();
    if (!target || !this.layout) return;
    if (target.zone === 'foundation') {
      const f = this.layout.foundations[target.index];
      this.addHighlightBox({ x: f.x - 2, y: f.y - 2, w: f.w + 4, h: f.h + 4 }, 'hl-drop');
    } else if (target.zone === 'tableau') {
      const pile = state.tableau[target.index];
      const base = getTableauSlotRect(target.index, this.layout);
      if (pile.length === 0) {
        this.addHighlightBox({ x: base.x - 2, y: base.y - 2, w: base.w + 4, h: base.h + 4 }, 'hl-drop');
      } else {
        const offsets = computeTableauColumnOffsets(pile, this.layout);
        const y = base.y + offsets[offsets.length - 1];
        this.addHighlightBox({ x: base.x - 2, y: y - 2, w: base.w + 4, h: base.h + 4 }, 'hl-drop');
      }
    }
  }

  showHint(hint, state) {
    this.clearHighlights();
    if (!hint || !this.layout) return;
    const { cardW, cardH, stock } = this.layout;

    if (hint.type === 'draw' || hint.type === 'recycle') {
      this.addHighlightBox({ x: stock.x - 3, y: stock.y - 3, w: cardW + 6, h: cardH + 6 }, 'hl-hint-src');
      return;
    }

    if (hint.type !== 'move') return;

    // Source highlight
    if (hint.from.zone === 'waste' && state.waste.length > 0) {
      const rect = this.lastRects.get(state.waste[state.waste.length - 1].id);
      if (rect) {
        this.addHighlightBox({ x: rect.x - 3, y: rect.y - 3, w: rect.w + 6, h: rect.h + 6 }, 'hl-hint-src');
      }
    } else if (hint.from.zone === 'tableau') {
      const pile = state.tableau[hint.from.index];
      const first = pile[hint.from.cardIndex];
      const last = pile[pile.length - 1];
      const r1 = first ? this.lastRects.get(first.id) : null;
      const r2 = last ? this.lastRects.get(last.id) : null;
      if (r1 && r2) {
        this.addHighlightBox(
          { x: r1.x - 3, y: r1.y - 3, w: r1.w + 6, h: r2.y + r2.h - r1.y + 6 },
          'hl-hint-src'
        );
      }
    }

    // Destination highlight
    if (hint.to.zone === 'foundation') {
      const f = this.layout.foundations[hint.to.index];
      this.addHighlightBox({ x: f.x - 3, y: f.y - 3, w: f.w + 6, h: f.h + 6 }, 'hl-hint-dst');
    } else if (hint.to.zone === 'tableau') {
      const pile = state.tableau[hint.to.index];
      const base = getTableauSlotRect(hint.to.index, this.layout);
      let y = base.y;
      if (pile.length > 0) {
        const offsets = computeTableauColumnOffsets(pile, this.layout);
        y = base.y + offsets[offsets.length - 1];
      }
      this.addHighlightBox({ x: base.x - 3, y: y - 3, w: cardW + 6, h: cardH + 6 }, 'hl-hint-dst');
    }
  }

  getFoundationViewportRects() {
    if (!this.layout) return [];
    const playRect = this.playfield.getBoundingClientRect();
    return this.layout.foundations.map((f) => ({
      x: playRect.left + f.x,
      y: playRect.top + f.y,
      w: f.w,
      h: f.h,
    }));
  }
}
