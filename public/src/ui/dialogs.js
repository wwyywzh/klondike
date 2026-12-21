import { CARD_BACKS, SCORING_MODES, TABLE_THEMES } from '../engine/constants.js';
import { formatScore, formatTime } from '../engine/scoring.js';
import { getCardBackSvg } from './cardsSvg.js';

export class DialogController {
  constructor({ backdrop, titleEl, bodyEl, closeBtn, onClose }) {
    this.backdrop = backdrop;
    this.titleEl = titleEl;
    this.bodyEl = bodyEl;
    this.closeBtn = closeBtn;
    this.onClose = onClose;
    this.isOpen = false;

    this.closeBtn.addEventListener('click', () => this.close());
    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) this.close();
    });
  }

  open(title, contentEl) {
    this.titleEl.textContent = title;
    this.bodyEl.innerHTML = '';
    this.bodyEl.appendChild(contentEl);
    this.backdrop.classList.remove('hidden');
    this.isOpen = true;
  }

  close() {
    if (!this.isOpen) return;
    this.backdrop.classList.add('hidden');
    this.bodyEl.innerHTML = '';
    this.isOpen = false;
    this.onClose?.();
  }

  openNewDeal({ state, settings, onStartWinning, onStartRandom, onReplay, onStartSeed, onChangeDrawCount }) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="section-group">
        <div class="section-label">翻牌模式</div>
        <div class="segmented" role="group" aria-label="翻牌模式">
          <button type="button" class="seg-btn ${settings.drawCount === 1 ? 'active' : ''}" data-draw="1">翻 1 张（经典休闲）</button>
          <button type="button" class="seg-btn ${settings.drawCount === 3 ? 'active' : ''}" data-draw="3">翻 3 张（原版挑战）</button>
        </div>
      </div>

      <div class="section-group">
        <div class="section-label">开始新局</div>
        <div class="deal-action-list">
          <button type="button" class="btn btn-primary btn-full" id="dlg-btn-winning">新必胜牌局（保证有解）</button>
          <button type="button" class="btn btn-secondary btn-full" id="dlg-btn-random">新随机牌局（纯随机洗牌）</button>
          <button type="button" class="btn btn-ghost btn-full" id="dlg-btn-replay">重玩本局（局号 #${state.seed}）</button>
        </div>
      </div>

      <div class="section-group">
        <div class="section-label">指定局号发牌</div>
        <div class="seed-row">
          <input type="text" class="text-input" id="dlg-seed-input" placeholder="输入数字局号或自定义种子" inputmode="numeric" />
          <button type="button" class="btn btn-secondary" id="dlg-btn-seed">发牌</button>
        </div>
      </div>
    `;

    wrap.querySelectorAll('[data-draw]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dc = Number(btn.dataset.draw);
        wrap.querySelectorAll('[data-draw]').forEach((b) => b.classList.toggle('active', b === btn));
        onChangeDrawCount(dc);
      });
    });

    wrap.querySelector('#dlg-btn-winning').addEventListener('click', () => {
      this.close();
      onStartWinning();
    });
    wrap.querySelector('#dlg-btn-random').addEventListener('click', () => {
      this.close();
      onStartRandom();
    });
    wrap.querySelector('#dlg-btn-replay').addEventListener('click', () => {
      this.close();
      onReplay();
    });
    const seedInput = wrap.querySelector('#dlg-seed-input');
    const launchSeed = () => {
      const val = seedInput.value.trim();
      if (!val) return;
      this.close();
      onStartSeed(val);
    };
    wrap.querySelector('#dlg-btn-seed').addEventListener('click', launchSeed);
    seedInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') launchSeed();
    });

    this.open('新局与模式', wrap);
  }

  openSettings({ settings, canInstallPwa, onInstallPwa, onUpdate, onOpenBackup }) {
    const isIos =
      typeof navigator !== 'undefined' &&
      /iPad|iPhone|iPod/.test(navigator.userAgent) &&
      !window.matchMedia('(display-mode: standalone)').matches;
    const isStandalone =
      typeof window !== 'undefined' &&
      (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true);

    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="section-group">
        <div class="section-label">规则设置</div>
        <div class="segmented" style="margin-bottom:10px">
          <button type="button" class="seg-btn ${settings.drawCount === 1 ? 'active' : ''}" data-set-draw="1">翻 1 张</button>
          <button type="button" class="seg-btn ${settings.drawCount === 3 ? 'active' : ''}" data-set-draw="3">翻 3 张</button>
        </div>
        <div class="segmented" style="margin-bottom:6px">
          <button type="button" class="seg-btn ${settings.scoringMode === SCORING_MODES.STANDARD ? 'active' : ''}" data-score="standard">标准计分</button>
          <button type="button" class="seg-btn ${settings.scoringMode === SCORING_MODES.VEGAS ? 'active' : ''}" data-score="vegas">维加斯</button>
          <button type="button" class="seg-btn ${settings.scoringMode === SCORING_MODES.NONE ? 'active' : ''}" data-score="none">不计分</button>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">维加斯累计盈亏</div>
            <div class="setting-desc">跨局累计维加斯模式总金额</div>
          </div>
          <label class="switch">
            <input type="checkbox" data-toggle="vegasCumulative" ${settings.vegasCumulative ? 'checked' : ''} />
            <span class="switch-track"></span>
          </label>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">计时与时间奖惩</div>
            <div class="setting-desc">标准模式每 10 秒 -2 分，通关 ≥30 秒有速度奖</div>
          </div>
          <label class="switch">
            <input type="checkbox" data-toggle="timed" ${settings.timed ? 'checked' : ''} />
            <span class="switch-track"></span>
          </label>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">默认必胜发牌</div>
            <div class="setting-desc">开新局时保证生成经求解验证有解的牌局</div>
          </div>
          <label class="switch">
            <input type="checkbox" data-toggle="winningDeals" ${settings.winningDeals ? 'checked' : ''} />
            <span class="switch-track"></span>
          </label>
        </div>
      </div>

      <div class="section-group">
        <div class="section-label">操作与显示</div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">单击智能移牌</div>
            <div class="setting-desc">轻点牌面自动移至最优合法位置（手机端推荐）</div>
          </div>
          <label class="switch">
            <input type="checkbox" data-toggle="singleTapMove" ${settings.singleTapMove ? 'checked' : ''} />
            <span class="switch-track"></span>
          </label>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">左手模式</div>
            <div class="setting-desc">镜像调换牌库/废牌堆与收牌堆位置</div>
          </div>
          <label class="switch">
            <input type="checkbox" data-toggle="leftHanded" ${settings.leftHanded ? 'checked' : ''} />
            <span class="switch-track"></span>
          </label>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">四色牌面</div>
            <div class="setting-desc">方块蓝色、梅花绿色，小屏更易区分</div>
          </div>
          <label class="switch">
            <input type="checkbox" data-toggle="fourColorDeck" ${settings.fourColorDeck ? 'checked' : ''} />
            <span class="switch-track"></span>
          </label>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <div class="setting-name">音效</div>
            <div class="setting-desc">发牌、翻牌、收牌递增音阶与胜利音效</div>
          </div>
          <label class="switch">
            <input type="checkbox" data-toggle="soundEnabled" ${settings.soundEnabled ? 'checked' : ''} />
            <span class="switch-track"></span>
          </label>
        </div>
      </div>

      <div class="section-group">
        <div class="section-label">牌桌主题</div>
        <div class="theme-grid">
          ${TABLE_THEMES.map(
            (t) => `<button type="button" class="theme-chip ${settings.tableTheme === t.id ? 'active' : ''}" data-theme-id="${t.id}">
              <span class="theme-swatch" style="background:${t.swatch}"></span>
              <span>${t.name}</span>
            </button>`
          ).join('')}
        </div>
      </div>

      <div class="section-group">
        <div class="section-label">卡背款式</div>
        <div class="back-grid">
          ${CARD_BACKS.map(
            (b) => `<button type="button" class="back-choice ${settings.cardBack === b.id ? 'active' : ''}" data-back-id="${b.id}">
              <span class="back-thumb">${getCardBackSvg(b.id)}</span>
              <span>${b.name}</span>
            </button>`
          ).join('')}
        </div>
      </div>

      <div class="section-group">
        <div class="section-label">安装到主屏幕 (PWA) & 存档</div>
        ${
          canInstallPwa
            ? `<button type="button" class="btn btn-primary btn-full" id="dlg-install-pwa" style="margin-bottom:10px">安装为全屏应用</button>`
            : isStandalone
              ? `<div class="info-box" style="margin-bottom:10px">当前已以全屏应用模式运行，支持离线游玩。</div>`
              : isIos
                ? `<div class="info-box" style="margin-bottom:10px">iPhone / iPad 安装方法：在 Safari 点击底部「分享」按钮 → 选择「添加到主屏幕」，即可像原生 App 一样全屏离线游玩。</div>`
                : `<div class="info-box" style="margin-bottom:10px">在手机浏览器菜单中选择「添加到主屏幕」或「安装应用」，即可全屏离线游玩。</div>`
        }
        <button type="button" class="btn btn-secondary btn-full" id="dlg-open-backup">导出 / 导入存档备份</button>
      </div>
    `;

    wrap.querySelectorAll('[data-set-draw]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = Number(btn.dataset.setDraw);
        wrap.querySelectorAll('[data-set-draw]').forEach((b) => b.classList.toggle('active', b === btn));
        onUpdate({ drawCount: val }, { restartNote: true });
      });
    });

    wrap.querySelectorAll('[data-score]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.score;
        wrap.querySelectorAll('[data-score]').forEach((b) => b.classList.toggle('active', b === btn));
        onUpdate({ scoringMode: mode }, { restartNote: true });
      });
    });

    wrap.querySelectorAll('[data-toggle]').forEach((input) => {
      input.addEventListener('change', () => {
        onUpdate({ [input.dataset.toggle]: input.checked });
      });
    });

    wrap.querySelectorAll('[data-theme-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        wrap.querySelectorAll('[data-theme-id]').forEach((b) => b.classList.toggle('active', b === btn));
        onUpdate({ tableTheme: btn.dataset.themeId });
      });
    });

    wrap.querySelectorAll('[data-back-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        wrap.querySelectorAll('[data-back-id]').forEach((b) => b.classList.toggle('active', b === btn));
        onUpdate({ cardBack: btn.dataset.backId });
      });
    });

    const installBtn = wrap.querySelector('#dlg-install-pwa');
    if (installBtn) {
      installBtn.addEventListener('click', () => {
        onInstallPwa?.();
      });
    }

    wrap.querySelector('#dlg-open-backup').addEventListener('click', () => {
      onOpenBackup();
    });

    this.open('游戏设置', wrap);
  }

  openStats({ stats, activeDrawCount, onResetStats, onOpenBackup }) {
    let tab = activeDrawCount === 3 ? 'draw3' : 'draw1';
    const wrap = document.createElement('div');

    const renderBody = () => {
      const b = stats[tab];
      const winRate = b.played > 0 ? Math.round((b.won / b.played) * 100) : 0;
      wrap.innerHTML = `
        <div class="segmented" role="tablist">
          <button type="button" class="seg-btn ${tab === 'draw1' ? 'active' : ''}" data-stat-tab="draw1">翻 1 张战绩</button>
          <button type="button" class="seg-btn ${tab === 'draw3' ? 'active' : ''}" data-stat-tab="draw3">翻 3 张战绩</button>
        </div>

        <div class="stats-grid">
          <div class="stat-card">
            <div class="stat-card-label">已玩局数</div>
            <div class="stat-card-val">${b.played}</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-label">胜场 / 胜率</div>
            <div class="stat-card-val">${b.won} <span style="font-size:13px;color:var(--text-muted)">(${winRate}%)</span></div>
          </div>
          <div class="stat-card">
            <div class="stat-card-label">最短用时</div>
            <div class="stat-card-val">${b.bestTime === null ? '—' : formatTime(b.bestTime)}</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-label">最高分数（标准）</div>
            <div class="stat-card-val">${b.bestScore === null ? '—' : b.bestScore}</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-label">最少步数</div>
            <div class="stat-card-val">${b.bestMoves === null ? '—' : b.bestMoves}</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-label">当前 / 最高连胜</div>
            <div class="stat-card-val">${b.currentStreak} / ${b.bestStreak}</div>
          </div>
        </div>

        <div class="info-box" style="margin-top:12px;display:flex;justify-content:space-between;align-items:center">
          <span>维加斯累计盈亏</span>
          <strong style="font-size:16px;color:${stats.vegasBankroll >= 0 ? '#6cf29c' : '#ff9898'}">${formatScore(stats.vegasBankroll, SCORING_MODES.VEGAS)}</strong>
        </div>

        <div class="deal-action-list" style="margin-top:14px">
          <button type="button" class="btn btn-secondary btn-full" id="dlg-stats-backup">导出 / 导入存档备份</button>
          <button type="button" class="btn btn-danger btn-full" id="dlg-stats-reset">重置全部统计数据</button>
        </div>
      `;

      wrap.querySelectorAll('[data-stat-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          tab = btn.dataset.statTab;
          renderBody();
        });
      });
      wrap.querySelector('#dlg-stats-backup').addEventListener('click', () => onOpenBackup());
      wrap.querySelector('#dlg-stats-reset').addEventListener('click', () => {
        onResetStats();
        this.close();
      });
    };

    renderBody();
    this.open('战绩统计', wrap);
  }

  openBackup({ getExportJson, onImportJson, onNotify }) {
    const jsonText = getExportJson();
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="info-box" style="margin-bottom:14px">
        游戏进度与战绩保存在当前浏览器本地。你可以在电脑与手机之间通过「复制存档码」或「JSON 文件」手动迁移和备份。
      </div>

      <div class="section-group">
        <div class="section-label">导出当前存档</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
          <button type="button" class="btn btn-primary" id="dlg-backup-download">下载 JSON</button>
          <button type="button" class="btn btn-secondary" id="dlg-backup-copy">复制存档码</button>
        </div>
        <textarea class="text-area" id="dlg-backup-export" readonly></textarea>
      </div>

      <div class="section-group">
        <div class="section-label">导入并恢复存档</div>
        <div style="margin-bottom:8px">
          <input type="file" id="dlg-backup-file" accept=".json,application/json" style="font-size:12.5px;color:var(--text-secondary)" />
        </div>
        <textarea class="text-area" id="dlg-backup-import" placeholder="在此粘贴之前导出的 JSON 存档内容…"></textarea>
        <button type="button" class="btn btn-secondary btn-full" id="dlg-backup-apply" style="margin-top:8px">恢复存档</button>
      </div>
    `;

    const exportArea = wrap.querySelector('#dlg-backup-export');
    const importArea = wrap.querySelector('#dlg-backup-import');
    exportArea.value = jsonText;

    wrap.querySelector('#dlg-backup-download').addEventListener('click', () => {
      const blob = new Blob([jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `klondike-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify?.('已下载 JSON 存档文件');
    });

    wrap.querySelector('#dlg-backup-copy').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(jsonText);
        onNotify?.('存档码已复制到剪贴板');
      } catch {
        exportArea.select();
        document.execCommand?.('copy');
        onNotify?.('已选中存档码，请手动复制');
      }
    });

    wrap.querySelector('#dlg-backup-file').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        importArea.value = String(reader.result || '');
      };
      reader.readAsText(file);
    });

    wrap.querySelector('#dlg-backup-apply').addEventListener('click', () => {
      try {
        onImportJson(importArea.value);
        this.close();
      } catch (err) {
        onNotify?.(err instanceof Error ? err.message : '导入失败');
      }
    });

    this.open('导出 / 导入存档', wrap);
  }

  openHelp() {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="section-group">
        <div class="section-label">核心规则（还原 Windows Klondike）</div>
        <ul class="help-list">
          <li><strong>收牌堆</strong>：右上 4 堆按同花色从 <strong>A → K</strong> 递增归位，全部收齐即通关。</li>
          <li><strong>牌列区</strong>：红黑交替、点数递减 1，支持整段有序牌组拖动；空列仅允许放置 <strong>K</strong>。</li>
          <li><strong>翻 3 张细节</strong>：每次翻出 3 张错开显示，仅顶张可用；移走顶张不会提前补出第 4 张。</li>
          <li><strong>计分方式</strong>：支持标准计分（含计时奖惩与通关速度奖）、维加斯计分（-$52 起步与轮次限制）及不计分。</li>
        </ul>
      </div>

      <div class="section-group">
        <div class="section-label">快捷操作</div>
        <div class="shortcut-grid">
          <kbd>单击 / 轻点</kbd><span>智能移牌（可在设置中关闭）</span>
          <kbd>双击 / 双击</kbd><span>快速将该牌送入收牌堆</span>
          <kbd>右键单张牌</kbd><span>电脑端快速收牌</span>
          <kbd>右键空白牌桌</kbd><span>一键级联收取所有安全可收牌</span>
          <kbd>Ctrl+Z / U</kbd><span>撤销上一步</span>
          <kbd>H</kbd><span>显示智能提示</span>
          <kbd>Space / D</kbd><span>翻牌或重洗牌库</span>
          <kbd>A</kbd><span>条件满足时自动完成</span>
          <kbd>F2 / N</kbd><span>新局</span>
          <kbd>R</kbd><span>重玩本局</span>
          <kbd>M</kbd><span>静音切换</span>
        </div>
      </div>
    `;
    this.open('玩法与快捷键', wrap);
  }
}
