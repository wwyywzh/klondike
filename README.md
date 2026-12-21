# 纸牌接龙 Klondike PWA

Windows 10/11 现代风格的 Klondike 经典纸牌网页版，适配电脑与手机浏览器，支持 PWA 安装与离线游玩。

线上体验：[https://klondike.345987.xyz](https://klondike.345987.xyz)

## 特性

- **经典规则还原**：支持翻 1 张 / 翻 3 张（还原原版废牌扇形细节）、标准计分 / 维加斯计分 / 不计分、计时奖惩与通关速度奖。
- **必胜发牌（Winning Deals）**：内置经求解验证有解的牌局种子（40 局翻 1 张 + 60 局翻 3 张），支持重玩本局与自定义局号。
- **现代交互体验**：手机端默认开启单击智能移牌，同时保留拖拽、双击、右键快速收牌与空白处级联收取；支持撤销、智能提示、自动完成、左手模式与四色牌面。
- **视觉与音效**：3 套牌桌主题、6 套卡背款式、Web Audio 合成音效与经典通关瀑布动画。
- **PWA 与本地存档**：支持添加到主屏幕全屏离线游玩；进度、战绩与设置保存在浏览器本地，支持 JSON 导出/导入备份。

## 目录结构

- `public/`：前端静态资源（HTML、CSS、ES Modules、PWA Manifest、Service Worker 与图标）
  - `public/src/engine/`：牌堆、PRNG、规则判定、计分、状态机与本地存储
  - `public/src/ui/`：SVG 牌面、布局、渲染、输入控制、音效、弹窗与胜利瀑布动画
- `tests/`：基于 `node --test` 的核心规则、计分、存档与必胜发牌单元测试
- `scripts/`：图标生成与必胜种子筛选脚本
- `worker.js` & `wrangler.jsonc`：Cloudflare Workers Static Assets 部署配置

## 本地测试

```bash
npm test
```

## 部署（Cloudflare Workers）

项目使用 Cloudflare Workers Static Assets 托管 `public/` 目录，配置文件见 `wrangler.jsonc`。
