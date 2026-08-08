# Learn Words

本地优先的英语单词默写桌面应用（Electron + React + SQLite）。

## 功能

- **词库**：首次启动导入 CET 样例词库，以及「北师大版小学英语（三年级起点）」总词库（三至六年级 · 上/下册，按单元/课节）
- **分层默写**：北师大词库可按年级 → 册 → 单元 → 课节筛选后再开始默写
- **默写**：TTS 朗读英文 → 打字提交拼写并自动判对错
- **语音口令（本地）**：SenseVoice + VAD；支持「好了/下一个」切词、「重读/repeat」重读
- **不会**：手动标记并记入错词本
- **错词本**：记录错误拼写对比与频次，可一键复习

## 环境要求

- Node.js 20+（本地口令会再拉起系统 `node` 子进程加载 Sherpa，请保证终端里 `node` 可用）
- macOS / Windows / Linux
- 麦克风权限；英文朗读使用系统 TTS

## 安装与启动

```bash
npm install          # 会重建原生依赖，并下载 KWS 模型
npm run models:download   # 若模型缺失可手动再跑
npm run dev
```

开发模式会启动 Vite，并自动拉起 Electron 窗口。

```bash
npm test      # 运行单测
npm run build # 构建前端与 Electron 产物
```

## 本地语音口令说明

- 模型：SenseVoice int8 + Silero VAD（`npm run models:download`，约 230MB）
- 流程：麦克风连续采集 → VAD 切句 → 整句离线识别（准确率远高于旧 14M 流式模型）
- 说完一句后才会出字；说话过程中调试区可能显示「…」
- 口令：
  - 切词：「好了 / 下一个」等
  - 重读：「重读 / 重新读 / 再读一遍 / repeat」
- 提交答案后不会自动跳词；也可用按钮 **下一个** 或快捷键 **⌘/Ctrl + →**

可用环境变量：

- `LEARN_WORDS_NODE_BIN`：指定 sidecar 使用的 node 路径（默认 `node`）
- `LEARN_WORDS_DEVTOOLS=1`：开发模式打开 DevTools

## 麦克风权限（macOS）

1. 首次启动会请求麦克风权限，请选择允许。
2. 若已拒绝：打开 **系统设置 → 隐私与安全性 → 麦克风**，为 Terminal / Cursor / Learn Words（打包后）开启权限。

## 数据位置

SQLite 数据库保存在 Electron `userData` 目录下的 `learn-words.sqlite`（本地、无云同步）。

## 架构摘要

- **View**：词库 / 默写 / 错词本页面
- **Store**：会话编排与 UI 状态
- **Domain**：判题、口令解析、默写状态机、错词频次策略
- **Infrastructure**：SQLite（主进程）、系统 TTS（渲染进程）、Sherpa KWS（Node sidecar）
