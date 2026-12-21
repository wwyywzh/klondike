import { SCORING_MODES, createDefaultStats } from './engine/constants.js';
import { generateWinningDeal } from './engine/deck.js';
import { GameState } from './engine/gameState.js';
import { normalizeSeed, randomSeed } from './engine/prng.js';
import {
  canAutoComplete,
  canRecycleStock,
  findAutoCollectMove,
  findHintMove,
  findLegalFoundationIndex,
  findSmartTapMove,
  isStockBlockedByVegas,
} from './engine/rules.js';
import { formatScore, formatTime } from './engine/scoring.js';
import {
  exportBackupJson,
  importBackupJson,
  loadSavedGame,
  loadSettings,
  loadStats,
  recordGameAbandoned,
  recordGamePlayed,
  recordGameWon,
  saveActiveGame,
  saveSettings,
  saveStats,
} from './engine/storage.js';
import { DialogController } from './ui/dialogs.js';
import { InputController } from './ui/input.js';
import { BoardRenderer } from './ui/renderer.js';
import { SoundManager } from './ui/sound.js';
import { VictoryWaterfall } from './ui/victoryCanvas.js';

const THEME_META_COLORS = {
  emerald: '#0f4d25',
  blue: '#0d365c',
  classic: '#065c2f',
};

const SOUND_ICON_ON = `<path d="M11 5L6 9H3v6h3l5 4V5Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
  <path d="M15.5 8.5a5 5 0 0 1 0 7M18.6 5.6a9 9 0 0 1 0 12.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`;
const SOUND_ICON_OFF = `<path d="M11 5L6 9H3v6h3l5 4V5Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
  <path d="M16 9l5 6M21 9l-5 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`;

class KlondikeApp {
  constructor() {
    this.settings = loadSettings();
    this.stats = loadStats();
    this.state = null;
    this.autoCompleting = false;
    this.autoTimer = null;
    this.toastTimer = null;
    this.timerInterval = null;
    this.deferredInstallPrompt = null;
    this.countedCurrentAsPlayed = false;

    this.dom = {
      score: document.getElementById('hud-score'),
      time: document.getElementById('hud-time'),
      moves: document.getElementById('hud-moves'),
      metricTime: document.getElementById('metric-time'),
      dealBadge: document.getElementById('deal-badge'),
      dealModeText: document.getElementById('deal-mode-text'),
      dealTagText: document.getElementById('deal-tag-text'),
      btnSound: document.getElementById('btn-sound'),
      iconSound: document.getElementById('icon-sound'),
      btnHelp: document.getElementById('btn-help'),
      btnNewDeal: document.getElementById('btn-new-deal'),
      btnReplay: document.getElementById('btn-replay'),
      btnHint: document.getElementById('btn-hint'),
      btnUndo: document.getElementById('btn-undo'),
      btnStats: document.getElementById('btn-stats'),
      btnSettings: document.getElementById('btn-settings'),
      btnAutoComplete: document.getElementById('btn-autocomplete'),
      toast: document.getElementById('toast'),
      victoryOverlay: document.getElementById('victory-overlay'),
      victoryCanvas: document.getElementById('victory-canvas'),
      victoryCard: document.getElementById('victory-card'),
      victorySubtitle: document.getElementById('victory-subtitle'),
      victoryStats: document.getElementById('victory-stats'),
      victoryRecords: document.getElementById('victory-records'),
      btnVictoryWatch: document.getElementById('btn-victory-watch'),
      btnVictoryNew: document.getElementById('btn-victory-new'),
      btnVictoryFab: document.getElementById('btn-victory-fab'),
      themeMeta: document.getElementById('theme-color-meta'),
    };

    this.sound = new SoundManager(this.settings.soundEnabled);
    this.renderer = new BoardRenderer({
      playfield: document.getElementById('playfield'),
      slotsLayer: document.getElementById('slots-layer'),
      highlightLayer: document.getElementById('highlight-layer'),
      cardsLayer: document.getElementById('cards-layer'),
    });
    this.waterfall = new VictoryWaterfall(this.dom.victoryCanvas);
    this.dialogs = new DialogController({
      backdrop: document.getElementById('modal-backdrop'),
      titleEl: document.getElementById('modal-title'),
      bodyEl: document.getElementById('modal-body'),
      closeBtn: document.getElementById('btn-modal-close'),
    });
    this.input = new InputController({
      playfield: document.getElementById('playfield'),
      renderer: this.renderer,
      getState: () => this.state,
      getSettings: () => this.settings,
      isBlocked: () => this.dialogs.isOpen || this.autoCompleting || this.state?.isWon(),
      onStockClick: () => this.handleStockAction(),
      onCardMove: (from, to) => this.executeMove(from, to),
      onSmartTap: (source, cardId) => this.handleSmartTap(source, cardId),
      onDoubleTapFoundation: (from, to) => this.executeMove(from, to),
      onRightClickCard: (source, cardId) => this.handleRightClickCard(source, cardId),
      onRightClickTable: () => this.runSafeCascadeCollect(),
      onShortcut: (cmd) => this.handleShortcut(cmd),
      onUserGesture: () => this.sound.unlock(),
    });

    this.applyTheme();
    this.bindUi();
    this.restoreOrStart();
    this.startTimerLoop();
    this.registerServiceWorker();
    this.setupInstallPrompt();

    window.addEventListener('resize', () => this.handleResize());
    window.addEventListener('orientationchange', () => window.setTimeout(() => this.handleResize(), 120));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.persistGame();
      }
    });
  }

  applyTheme() {
    document.body.dataset.theme = this.settings.tableTheme;
    if (this.dom.themeMeta) {
      this.dom.themeMeta.content = THEME_META_COLORS[this.settings.tableTheme] || '#0f4d25';
    }
    this.dom.iconSound.innerHTML = this.settings.soundEnabled ? SOUND_ICON_ON : SOUND_ICON_OFF;
    this.dom.btnSound.setAttribute('aria-pressed', String(this.settings.soundEnabled));
  }

  bindUi() {
    this.dom.btnSound.addEventListener('click', () => {
      this.sound.unlock();
      this.updateSettings({ soundEnabled: !this.settings.soundEnabled });
      this.showToast(this.settings.soundEnabled ? '音效已开启' : '音效已静音');
    });
    this.dom.btnHelp.addEventListener('click', () => this.dialogs.openHelp());
    this.dom.dealBadge.addEventListener('click', () => this.openNewDealModal());
    this.dom.btnNewDeal.addEventListener('click', () => this.openNewDealModal());
    this.dom.btnReplay.addEventListener('click', () => this.replayCurrentDeal());
    this.dom.btnHint.addEventListener('click', () => this.showHint());
    this.dom.btnUndo.addEventListener('click', () => this.undo());
    this.dom.btnStats.addEventListener('click', () => this.openStatsModal());
    this.dom.btnSettings.addEventListener('click', () => this.openSettingsModal());
    this.dom.btnAutoComplete.addEventListener('click', () => this.startAutoComplete());

    this.dom.btnVictoryWatch.addEventListener('click', () => {
      this.dom.victoryCard.classList.add('hidden');
      this.dom.btnVictoryFab.classList.remove('hidden');
    });
    this.dom.btnVictoryNew.addEventListener('click', () => {
      this.hideVictory();
      this.startNewDeal({ winning: this.settings.winningDeals });
    });
    this.dom.btnVictoryFab.addEventListener('click', () => {
      this.hideVictory();
      this.startNewDeal({ winning: this.settings.winningDeals });
    });
    this.dom.victoryCanvas.addEventListener('click', () => {
      if (this.dom.victoryCard.classList.contains('hidden')) {
        this.hideVictory();
        this.startNewDeal({ winning: this.settings.winningDeals });
      }
    });
  }

  restoreOrStart() {
    const saved = loadSavedGame();
    const hydrated = saved ? GameState.hydrateState(saved) : null;
    if (hydrated && !hydrated.isWon()) {
      this.state = hydrated;
      this.countedCurrentAsPlayed = hydrated.hasStarted;
      this.renderer.measureLayout(this.settings.leftHanded);
      this.renderer.render(this.state, this.settings, { instant: true });
      this.updateHud();
    } else {
      this.renderer.measureLayout(this.settings.leftHanded);
      this.startNewDeal({ winning: this.settings.winningDeals, animate: false });
    }
  }

  markGameStartedIfNeeded() {
    if (!this.countedCurrentAsPlayed && this.state.hasStarted) {
      this.countedCurrentAsPlayed = true;
      this.stats = recordGamePlayed(this.stats, this.state.drawCount);
      saveStats(this.stats);
    }
  }

  startNewDeal({ winning = this.settings.winningDeals, customSeed = null, animate = true } = {}) {
    this.stopAutoComplete();
    this.hideVictory();
    this.renderer.clearHighlights();

    if (this.state && this.state.hasStarted && !this.state.isWon()) {
      this.stats = recordGameAbandoned(this.stats, this.state.drawCount);
      if (this.state.scoringMode === SCORING_MODES.VEGAS && this.state.vegasCumulative) {
        this.stats.vegasBankroll = this.state.score;
      }
      saveStats(this.stats);
    }

    let seed;
    let isWinningDeal = false;
    if (customSeed !== null) {
      seed = normalizeSeed(customSeed) ?? randomSeed();
    } else if (winning) {
      const gen = generateWinningDeal(this.settings.drawCount, {
        avoidSeed: this.state?.seed ?? null,
      });
      seed = gen.seed;
      isWinningDeal = gen.isWinningDeal;
    } else {
      seed = randomSeed();
    }

    this.state = GameState.newDeal({
      seed,
      isWinningDeal,
      drawCount: this.settings.drawCount,
      scoringMode: this.settings.scoringMode,
      vegasCumulative: this.settings.vegasCumulative,
      vegasBankroll: this.stats.vegasBankroll,
      timed: this.settings.timed,
    });
    this.countedCurrentAsPlayed = false;

    if (animate) {
      this.sound.deal();
      this.renderer.animateDealFromStock(this.state, this.settings);
    } else {
      this.renderer.render(this.state, this.settings, { instant: true });
    }
    this.updateHud();
    this.persistGame();
  }

  replayCurrentDeal() {
    if (!this.state) return;
    this.stopAutoComplete();
    this.hideVictory();
    this.renderer.clearHighlights();

    this.state.replayDeal({ vegasBankroll: this.stats.vegasBankroll });
    this.countedCurrentAsPlayed = false;
    this.sound.deal();
    this.renderer.animateDealFromStock(this.state, this.settings);
    this.updateHud();
    this.persistGame();
    this.showToast(`已重开局号 #${this.state.seed}`);
  }

  handleStockAction() {
    if (!this.state || this.state.isWon()) return;
    this.renderer.clearHighlights();

    if (this.state.stock.length > 0) {
      const res = this.state.drawStock();
      if (res.ok) {
        this.markGameStartedIfNeeded();
        this.sound.flip();
        this.renderer.render(this.state, this.settings);
        this.updateHud();
        this.persistGame();
      }
      return;
    }

    if (canRecycleStock(this.state)) {
      const res = this.state.recycleStock();
      if (res.ok) {
        this.markGameStartedIfNeeded();
        this.sound.recycle();
        this.renderer.render(this.state, this.settings);
        this.updateHud();
        this.persistGame();
      }
      return;
    }

    if (isStockBlockedByVegas(this.state)) {
      this.sound.invalid();
      this.showToast('维加斯模式已达翻牌轮次上限');
    }
  }

  executeMove(from, to, { silent = false } = {}) {
    if (!this.state || this.state.isWon()) return false;
    const res = this.state.moveCards(from, to);
    if (!res.ok) {
      this.sound.invalid();
      this.renderer.render(this.state, this.settings);
      return false;
    }

    this.markGameStartedIfNeeded();
    this.renderer.clearHighlights();

    if (!silent) {
      if (to.zone === 'foundation') {
        const rank = this.state.foundations[to.index].length;
        this.sound.foundation(rank);
      } else if (res.revealedCardId) {
        this.sound.flip();
      } else {
        this.sound.snap();
      }
    }

    this.renderer.render(this.state, this.settings, {
      revealedCardId: res.revealedCardId,
    });
    this.updateHud();
    this.persistGame();

    if (res.justWon) {
      this.onVictory();
    }
    return true;
  }

  handleSmartTap(source, cardId) {
    if (!this.state || this.state.isWon()) return;
    const move = findSmartTapMove(this.state, source);
    if (!move) {
      this.sound.invalid();
      this.renderer.shakeCard(cardId);
      return;
    }
    this.executeMove(move.from, move.to);
  }

  handleRightClickCard(source, cardId) {
    if (!this.state || this.state.isWon()) return;
    const pile =
      source.zone === 'waste'
        ? this.state.waste
        : this.state.tableau[source.index];
    const card =
      source.zone === 'waste'
        ? pile[pile.length - 1]
        : source.cardIndex === pile.length - 1
          ? pile[pile.length - 1]
          : null;
    if (!card) return;
    const fIdx = findLegalFoundationIndex(card, this.state.foundations);
    if (fIdx !== -1) {
      this.executeMove(source, { zone: 'foundation', index: fIdx });
    } else {
      this.sound.invalid();
      this.renderer.shakeCard(cardId);
    }
  }

  runSafeCascadeCollect() {
    if (!this.state || this.state.isWon()) return;
    const step = () => {
      if (!this.state || this.state.isWon()) return;
      const move = findAutoCollectMove(this.state, true);
      if (!move || !move.from) return;
      this.executeMove(move.from, move.to);
      if (!this.state.isWon()) {
        window.setTimeout(step, 95);
      }
    };
    step();
  }

  showHint() {
    if (!this.state || this.state.isWon() || this.autoCompleting) return;
    const hint = findHintMove(this.state);
    this.renderer.showHint(hint, this.state);
    if (hint.type === 'draw') {
      this.showToast('提示：点击牌库翻牌');
    } else if (hint.type === 'recycle') {
      this.showToast('提示：点击空牌库重洗废牌');
    } else if (hint.type === 'none') {
      this.showToast('暂无明显可走步数，可撤销或开新局');
    } else {
      window.setTimeout(() => {
        if (!this.input.drag) this.renderer.clearHighlights();
      }, 2400);
    }
  }

  undo() {
    if (!this.state || this.autoCompleting || !this.state.canUndo()) return;
    this.renderer.clearHighlights();
    if (this.state.undo()) {
      this.sound.undo();
      this.renderer.render(this.state, this.settings);
      this.updateHud();
      this.persistGame();
    }
  }

  startAutoComplete() {
    if (!this.state || this.autoCompleting || !canAutoComplete(this.state)) return;
    this.autoCompleting = true;
    this.dom.btnAutoComplete.classList.add('hidden');
    this.renderer.clearHighlights();

    const step = () => {
      if (!this.autoCompleting || !this.state || this.state.isWon()) {
        this.stopAutoComplete();
        return;
      }
      const next = findAutoCollectMove(this.state, false);
      if (!next) {
        this.stopAutoComplete();
        return;
      }
      if (next.type === 'draw') {
        this.state.drawStock();
        this.sound.flip();
        this.renderer.render(this.state, this.settings);
        this.updateHud();
      } else if (next.type === 'recycle') {
        this.state.recycleStock();
        this.sound.recycle();
        this.renderer.render(this.state, this.settings);
        this.updateHud();
      } else {
        this.executeMove(next.from, next.to);
      }
      if (this.state && !this.state.isWon()) {
        this.autoTimer = window.setTimeout(step, 85);
      } else {
        this.stopAutoComplete();
      }
    };
    step();
  }

  stopAutoComplete() {
    this.autoCompleting = false;
    if (this.autoTimer !== null) {
      window.clearTimeout(this.autoTimer);
      this.autoTimer = null;
    }
  }

  onVictory() {
    this.stopAutoComplete();
    this.sound.victory();

    const bucketKey = this.state.drawCount === 3 ? 'draw3' : 'draw1';
    const prev = this.stats[bucketKey];
    const records = [];
    if (prev.bestTime === null || this.state.elapsedSeconds < prev.bestTime) {
      records.push('最短用时纪录');
    }
    if (
      this.state.scoringMode === SCORING_MODES.STANDARD &&
      (prev.bestScore === null || this.state.score > prev.bestScore)
    ) {
      records.push('最高分纪录');
    }
    if (prev.bestMoves === null || this.state.moves < prev.bestMoves) {
      records.push('最少步数纪录');
    }

    this.markGameStartedIfNeeded();
    this.stats = recordGameWon(this.stats, this.state.drawCount, {
      elapsedSeconds: this.state.elapsedSeconds,
      finalScore: this.state.score,
      moves: this.state.moves,
      scoringMode: this.state.scoringMode,
    });
    if (this.state.scoringMode === SCORING_MODES.VEGAS && this.state.vegasCumulative) {
      this.stats.vegasBankroll = this.state.score;
    }
    saveStats(this.stats);
    this.persistGame();

    this.dom.victorySubtitle.textContent = `${this.state.drawCount === 3 ? '翻 3 张' : '翻 1 张'} · ${this.state.isWinningDeal ? '必胜牌局' : '随机牌局'} · 局号 #${this.state.seed}`;
    this.dom.victoryStats.innerHTML = `
      <div class="vstat-box">
        <div class="vstat-label">最终分数</div>
        <div class="vstat-val">${formatScore(this.state.score, this.state.scoringMode)}</div>
      </div>
      <div class="vstat-box">
        <div class="vstat-label">时间奖励</div>
        <div class="vstat-val">${this.state.victoryBonus > 0 ? `+${this.state.victoryBonus}` : '—'}</div>
      </div>
      <div class="vstat-box">
        <div class="vstat-label">用时</div>
        <div class="vstat-val">${formatTime(this.state.elapsedSeconds)}</div>
      </div>
      <div class="vstat-box">
        <div class="vstat-label">步数</div>
        <div class="vstat-val">${this.state.moves}</div>
      </div>
    `;
    this.dom.victoryRecords.innerHTML = records
      .map((r) => `<span class="record-chip">${r}</span>`)
      .join('');

    this.dom.victoryCard.classList.remove('hidden');
    this.dom.btnVictoryFab.classList.add('hidden');
    this.dom.victoryOverlay.classList.remove('hidden');

    this.waterfall.start({
      foundationRects: this.renderer.getFoundationViewportRects(),
      fourColor: this.settings.fourColorDeck,
    });
  }

  hideVictory() {
    this.waterfall.stop();
    this.dom.victoryOverlay.classList.add('hidden');
  }

  updateHud() {
    if (!this.state) return;
    this.dom.score.textContent = formatScore(this.state.score, this.state.scoringMode);
    this.dom.time.textContent = formatTime(this.state.elapsedSeconds);
    this.dom.moves.textContent = String(this.state.moves);
    this.dom.metricTime.classList.toggle('hidden', !this.state.timed && this.state.scoringMode === SCORING_MODES.STANDARD);
    this.dom.dealModeText.textContent = this.state.drawCount === 3 ? '翻3张' : '翻1张';
    this.dom.dealTagText.textContent = this.state.isWinningDeal ? '必胜' : `#${this.state.seed % 10000}`;
    this.dom.btnUndo.disabled = !this.state.canUndo();
    const showAuto = !this.autoCompleting && canAutoComplete(this.state);
    this.dom.btnAutoComplete.classList.toggle('hidden', !showAuto);
  }

  updateSettings(patch, { restartNote = false } = {}) {
    const prevBack = this.settings.cardBack;
    const prevFour = this.settings.fourColorDeck;
    const prevLeft = this.settings.leftHanded;

    this.settings = { ...this.settings, ...patch };
    saveSettings(this.settings);
    this.sound.setEnabled(this.settings.soundEnabled);
    this.applyTheme();

    if (prevBack !== this.settings.cardBack || prevFour !== this.settings.fourColorDeck) {
      this.renderer.invalidateArtCache();
    }
    if (prevLeft !== this.settings.leftHanded) {
      this.renderer.measureLayout(this.settings.leftHanded);
    }
    if (this.state) {
      if (patch.timed !== undefined) {
        this.state.timed = this.settings.timed;
      }
      this.renderer.render(this.state, this.settings, { instant: prevLeft !== this.settings.leftHanded });
      this.updateHud();
      this.persistGame();
    }

    if (restartNote) {
      this.showToast('模式已更新，将在下一局生效');
    }
  }

  openNewDealModal() {
    this.dialogs.openNewDeal({
      state: this.state,
      settings: this.settings,
      onChangeDrawCount: (dc) => this.updateSettings({ drawCount: dc }),
      onStartWinning: () => this.startNewDeal({ winning: true }),
      onStartRandom: () => this.startNewDeal({ winning: false }),
      onReplay: () => this.replayCurrentDeal(),
      onStartSeed: (val) => this.startNewDeal({ winning: false, customSeed: val }),
    });
  }

  openSettingsModal() {
    this.dialogs.openSettings({
      settings: this.settings,
      canInstallPwa: Boolean(this.deferredInstallPrompt),
      onInstallPwa: () => this.triggerInstallPwa(),
      onUpdate: (patch, opts) => this.updateSettings(patch, opts),
      onOpenBackup: () => this.openBackupModal(),
    });
  }

  openStatsModal() {
    this.dialogs.openStats({
      stats: this.stats,
      activeDrawCount: this.state.drawCount,
      onResetStats: () => {
        this.stats = createDefaultStats();
        saveStats(this.stats);
        this.showToast('统计数据已重置');
      },
      onOpenBackup: () => this.openBackupModal(),
    });
  }

  openBackupModal() {
    this.dialogs.openBackup({
      getExportJson: () =>
        exportBackupJson({
          settings: this.settings,
          stats: this.stats,
          activeGame: this.state ? this.state.getSerializableState() : null,
        }),
      onImportJson: (text) => {
        const restored = importBackupJson(text);
        this.settings = restored.settings;
        this.stats = restored.stats;
        saveSettings(this.settings);
        saveStats(this.stats);
        this.sound.setEnabled(this.settings.soundEnabled);
        this.applyTheme();
        this.renderer.invalidateArtCache();
        this.renderer.measureLayout(this.settings.leftHanded);
        if (restored.activeGame) {
          const h = GameState.hydrateState(restored.activeGame);
          if (h) this.state = h;
        }
        this.renderer.render(this.state, this.settings, { instant: true });
        this.updateHud();
        this.persistGame();
        this.showToast('存档已成功恢复');
      },
      onNotify: (msg) => this.showToast(msg),
    });
  }

  handleShortcut(cmd) {
    if (cmd === 'escape') {
      if (this.dialogs.isOpen) this.dialogs.close();
      return;
    }
    if (cmd === 'undo') this.undo();
    else if (cmd === 'hint') this.showHint();
    else if (cmd === 'draw') this.handleStockAction();
    else if (cmd === 'autocomplete') this.startAutoComplete();
    else if (cmd === 'newDeal') this.startNewDeal({ winning: this.settings.winningDeals });
    else if (cmd === 'replay') this.replayCurrentDeal();
    else if (cmd === 'mute') {
      this.updateSettings({ soundEnabled: !this.settings.soundEnabled });
      this.showToast(this.settings.soundEnabled ? '音效已开启' : '音效已静音');
    }
  }

  startTimerLoop() {
    this.timerInterval = window.setInterval(() => {
      if (document.hidden || this.dialogs.isOpen || !this.state || !this.state.hasStarted || this.state.isWon()) {
        return;
      }
      this.state.tickSecond();
      this.dom.time.textContent = formatTime(this.state.elapsedSeconds);
      this.dom.score.textContent = formatScore(this.state.score, this.state.scoringMode);
    }, 1000);
  }

  handleResize() {
    this.renderer.measureLayout(this.settings.leftHanded);
    if (this.state) {
      this.renderer.render(this.state, this.settings, { instant: true });
    }
    if (!this.dom.victoryOverlay.classList.contains('hidden')) {
      this.waterfall.resize();
    }
  }

  persistGame() {
    if (this.state) {
      saveActiveGame(this.state.getSerializableState());
    }
  }

  showToast(message) {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.dom.toast.textContent = message;
    this.dom.toast.classList.remove('hidden');
    this.toastTimer = window.setTimeout(() => {
      this.dom.toast.classList.add('hidden');
      this.toastTimer = null;
    }, 2200);
  }

  registerServiceWorker() {
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
      });
    }
  }

  setupInstallPrompt() {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredInstallPrompt = e;
    });
    window.addEventListener('appinstalled', () => {
      this.deferredInstallPrompt = null;
      this.showToast('已成功安装到主屏幕！');
    });
  }

  async triggerInstallPwa() {
    if (!this.deferredInstallPrompt) return;
    this.deferredInstallPrompt.prompt();
    await this.deferredInstallPrompt.userChoice.catch(() => {});
    this.deferredInstallPrompt = null;
    this.dialogs.close();
  }
}

window.__klondikeApp = new KlondikeApp();
