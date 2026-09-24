# Learn Words

本地优先的英语 / 语文默写桌面应用（Electron + React + SQLite）。

## 功能

- **两级导航**：侧栏按学科「英语 / 语文」；英语下挂词库 · 默写 · 课文（点读·跟读·对话） · 错词本（语文为生字词库 / 默写 / 错字本）
- **英语词库**：CET 样例 +「北师大版小学英语（三年级起点）」（三至六年级 · 上/下册，按单元/课节）
- **英语课文**：自有课页整本或单课导入一次写入台词+课页；页内点读（列表朗读）、跟读评分、剧本对话
- **语文词库**：「小学语文：统编版」一至六年级上/下册生字、生词（可按年级 → 册 → 单元 → 课节 → 生字/生词筛选）
- **自定义生字库（语文）**：可新建 / 删除；上传照片经本地 Ollama Qwen2.5-VL 识别后划选/确认入库
- **分层默写**：有范围的词库可筛选后再开始；英语 TTS `en-US`，语文 TTS `zh-CN`
- **朗读设置**：默写页可调性别 / 语速 / 音调 / 音色，按学科持久化；可下载系统「优化版」音色后点「刷新音色」
- **默写**：听读 → 键盘输入并判对错（英语拼写 / 语文汉字词语；语文会再读释义）
- **语音口令（本地）**：SenseVoice + VAD；「好了/下一个」切词、「重读/再读一遍/repeat」重读
- **错词本按学科隔离**：英语错词与语文错字分册；记录错误输入与频次，可一键复习
- **偏好持久化**：当前学科、子页、词库筛选写入 `localStorage`

## 环境要求

- Node.js 20+（本地口令会再拉起系统 `node` 子进程加载 Sherpa，请保证终端里 `node` 可用）
- 本地 [Ollama](https://ollama.com) 已安装，并已拉取识字模型：`ollama pull qwen2.5vl:3b`
- macOS / Windows / Linux
- 麦克风权限；朗读使用系统 TTS（英语 / 中文音色）。macOS 可在「系统设置 → 辅助功能 → 朗读内容」下载更多优化版声音。

## 安装与启动

```bash
# 终端另开窗口保持 Ollama 可用（若未作为服务常驻）
ollama serve
ollama pull qwen2.5vl:3b

npm install          # 会重建原生依赖，并下载 ASR/VAD 模型
npm run models:download   # 若语音模型缺失可手动再跑
npm run dev
```

开发模式会启动 Vite，并自动拉起 Electron 窗口。

```bash
npm test      # 运行单测
npm run build # 构建前端与 Electron 产物
```

## 本地语音口令说明

- 模型：SenseVoice int8 + Silero VAD（`npm run models:download`，约 230MB）
- 流程：麦克风连续采集 → VAD 切句 → 整句离线识别
- 说完一句后才会出字；说话过程中调试区可能显示「…」
- 口令：
  - 切词：「好了 / 下一个」等
  - 重读：「重读 / 重新读 / 再读一遍 / repeat」
- 提交答案后不会自动跳词；也可用按钮 **下一个** 或快捷键 **⌘/Ctrl + →**

可用环境变量：

- `LEARN_WORDS_NODE_BIN`：指定 sidecar 使用的 node 路径（默认 `node`）
- `LEARN_WORDS_DEVTOOLS=1`：开发模式打开 DevTools
- `OLLAMA_HOST`：Ollama 地址（默认 `http://127.0.0.1:11434`）
- `LEARN_WORDS_OLLAMA_MODEL`：识字视觉模型（默认 `qwen2.5vl:3b`）

## 本地图片识字说明

- 引擎：Ollama 多模态模型（默认 Qwen2.5-VL 3B）
- 上传课本照片 → 返回全文（可划选生字词）+ 模型标出的圈/划线词候选
- 入库前需人工确认；识别失败时请确认 `ollama serve` 与模型已拉取

## 麦克风权限（macOS）

1. 首次启动会请求麦克风权限，请选择允许。
2. 若已拒绝：打开 **系统设置 → 隐私与安全性 → 麦克风**，为 Terminal / Cursor / Learn Words（打包后）开启权限。

## 数据位置

SQLite 数据库保存在 Electron `userData` 目录下的 `learn-words.sqlite`（本地、无云同步）。

统编版语文词表为公开资料整理，个别课节可能与纸质书略异；数据在 `electron/db/chinese/`，可整体替换而不改架构。

## 架构摘要

- **View**：按学科切换的词库 / 默写 / 错词本页面
- **Store**：导航、会话编排与 UI 状态（含 subject）
- **Domain**：判题、口令解析、默写状态机、范围筛选、错词频次策略
- **Infrastructure**：SQLite（主进程）、系统 TTS（渲染进程）、SenseVoice sidecar、本地 Ollama 视觉识字
