import { SUITS } from '../engine/constants.js';
import { getCardFaceSvg } from './cardsSvg.js';

/**
 * Iconic Windows Solitaire bouncing card waterfall victory animation.
 * Launches cards K -> A from the 4 foundations with gravity, floor bounce, and persistent opaque trails.
 */
export class VictoryWaterfall {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.rafId = null;
    this.running = false;
    this.queue = [];
    this.active = [];
    this.imageCache = new Map();
    this.launchTimer = 0;
    this.lastTs = 0;
    this.width = 0;
    this.height = 0;
  }

  loadCardImage(suit, rank, fourColor) {
    const key = `${suit}-${rank}-${fourColor ? 4 : 2}`;
    if (this.imageCache.has(key)) return this.imageCache.get(key);
    const svg = getCardFaceSvg(suit, rank, { fourColor });
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    this.imageCache.set(key, img);
    return img;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(300, Math.floor(rect.width || window.innerWidth));
    this.height = Math.max(240, Math.floor(rect.height || window.innerHeight));
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  start({ foundationRects, fourColor = false }) {
    this.stop();
    this.resize();
    this.ctx.clearRect(0, 0, this.width, this.height);
    this.running = true;
    this.active = [];
    this.queue = [];
    this.launchTimer = 0;
    this.lastTs = 0;

    // Preload all 52 images and enqueue in classic K -> A order cycling across 4 foundations
    const fallbackRects = [0, 1, 2, 3].map((i) => ({
      x: this.width * (0.44 + i * 0.12),
      y: 72,
      w: Math.max(60, Math.min(100, this.width / 8.5)),
      h: Math.max(84, Math.min(140, (this.width / 8.5) * 1.4)),
    }));
    const origins = foundationRects && foundationRects.length === 4 ? foundationRects : fallbackRects;

    for (let rank = 13; rank >= 1; rank -= 1) {
      for (let f = 3; f >= 0; f -= 1) {
        const suit = SUITS[f];
        const img = this.loadCardImage(suit, rank, fourColor);
        this.queue.push({
          suit,
          rank,
          img,
          origin: origins[f],
        });
      }
    }

    const step = (ts) => {
      if (!this.running) return;
      const dt = this.lastTs ? Math.min(0.04, (ts - this.lastTs) / 1000) : 0.016;
      this.lastTs = ts;

      this.launchTimer += dt;
      if (this.queue.length > 0 && (this.active.length === 0 || this.launchTimer >= 0.42)) {
        this.launchTimer = 0;
        const next = this.queue.shift();
        const dir = Math.random() < 0.5 ? -1 : 1;
        const vx = dir * (135 + Math.random() * 165);
        const vy = -(180 + Math.random() * 160);
        this.active.push({
          x: next.origin.x,
          y: next.origin.y,
          w: next.origin.w,
          h: next.origin.h,
          vx,
          vy,
          img: next.img,
        });
      }

      const gravity = Math.max(980, this.height * 1.65);
      const stillActive = [];

      for (const c of this.active) {
        c.vy += gravity * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;

        // Floor bounce with classic slight energy loss
        if (c.y + c.h > this.height) {
          c.y = this.height - c.h;
          c.vy = -Math.abs(c.vy) * 0.84;
          if (Math.abs(c.vy) < 120) {
            c.vy = -(220 + Math.random() * 120);
          }
        }

        // Draw WITHOUT clearRect so the classic Windows card trail persists!
        if (c.img.complete && c.img.naturalWidth > 0) {
          this.ctx.drawImage(c.img, Math.round(c.x), Math.round(c.y), Math.round(c.w), Math.round(c.h));
        }

        if (c.x + c.w > -40 && c.x < this.width + 40) {
          stillActive.push(c);
        }
      }

      this.active = stillActive;

      if (this.queue.length > 0 || this.active.length > 0) {
        this.rafId = window.requestAnimationFrame(step);
      } else {
        this.rafId = null;
      }
    };

    this.rafId = window.requestAnimationFrame(step);
  }

  stop() {
    this.running = false;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.active = [];
    this.queue = [];
    if (this.ctx && this.width > 0) {
      this.ctx.clearRect(0, 0, this.width, this.height);
    }
  }
}
