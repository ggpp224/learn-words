# Learn Words 设计文档

| 属性 | 内容 |
|------|------|
| 产品 | Learn Words |
| 对应需求 | [requirements.md](./requirements.md) |
| 版本 | v0.3（自定义生字库） |
| 更新日期 | 2026-09-23 |

---

## 1. 设计目标

在**不重写默写引擎**的前提下，将产品从「英语默写」水平扩展为「英语 + 语文」双学科：

1. **统一词条模型**：同一套 `Word` / 表结构承载拼写与汉字。
2. **学科作为一级变点**：导航、文案、TTS、错本过滤、seed 均围绕 `Subject` 扩展。
3. **分层清晰**：View → Store → Domain → Infrastructure；主进程只负责持久化与 ASR sidecar。

---

## 2. 架构总览

### 2.1 进程与分层

```
┌─────────────────────────────────────────────────────────────┐
│ Renderer                                                      │
│  View: App / WordBank / Dictation / WrongBook / TtsSettings │
│    ↓                                                          │
│  Store: nav / wordBank / dictation / wrongBook / ttsSettings│
│    ↓                                                          │
│  Domain: Session / Judge / ScopeFilter / TtsPrefs / VoiceCmd│
│    ↓                                                          │
│  Infra: BrowserTtsAdapter / MicPcmCapture / KwsRecognizer   │
└────────────────────────────┬────────────────────────────────┘
                             │ preload (contextBridge)
┌────────────────────────────▼────────────────────────────────┐
│ Main                                                          │
│  IPC handlers → SqliteRepos / seed / LocalKwsService         │
└─────────────────────────────────────────────────────────────┘
```

### 2.2 模块职责

| 层 | 职责 | 禁止 |
|----|------|------|
| View | 渲染、交互呈现、学科文案 | 业务规则、SQL、直接 TTS 策略细节 |
| Store | UI 状态、会话编排、偏好持久化 | 核心判题/口令解析算法 |
| Domain | 判题、状态机、筛选语义、prefs 规范化 | React / Electron / DOM API |
| Infrastructure | Web Speech、麦克风、IPC 适配 | 产品文案与页面流转 |
| Main DB | Schema、迁移、查询、seed | UI 决策 |

### 2.3 关键数据流（词库默写）

```
切学科(navStore)
  → 同步 subject 到 wordBank / wrongBook / dictation / ttsSettings
  → dictation.stop()
  → wordBank.load() → IPC ensureSeed → listWordbooks(subject)
  → 用户筛选 → listWordsByBook(id, filter)
  → startFromWordbook → 打乱 → DictationSession
  → BrowserTtsAdapter.speak(lang, prefs)
  → 用户提交 → SpellingJudge → 错则 recordWrongWord
  → skipToNext / replay（按钮 | 快捷键 | 语音口令）
```

---

## 3. 核心领域设计

### 3.1 稳定点 vs 变点

| 稳定（不宜随意改形状） | 可变（扩展点） |
|------------------------|----------------|
| 统一 `Word` 行模型 | 学科集合 `Subject` |
| `DictationSession` 状态机 | 词库 seed 内容与册次 |
| 错词表结构（按 word_id） | TTS 语言策略 / 音色过滤 |
| IPC channel 命名与 API 形状 | 范围维度（已有 grade/term/unit/lesson/entryKind） |
| 口令闭集解析框架 | 口令别名表 |

### 3.2 Subject 策略

当前实现：联合类型 `'en' | 'zh'` + 各层显式分支（文案、TTS lang、朗读序列）。

**设计选择**：先用显式分支，避免过早引入学科注册表。当出现第三学科或大量 `if (subject)` 时，再抽：

```
SubjectProfile {
  id, label, ttsLang, speakPipeline, copy, defaultWordbookHint
}
```

### 3.3 统一词条模型

同一 `words` 表，语义由词库 `subject` 解释：

| 列 | 英语语义 | 语文语义 |
|----|----------|----------|
| spelling | 拼写 | 汉字 / 词语 |
| phonetic | IPA | 拼音 |
| meaning | 中文释义 | 释义 / 组词说明 |
| entry_kind | NULL | `char` / `word` |
| grade/term/unit/lesson | 教材范围 | 教材范围 |

**唯一约束**（迁移后）：

`(wordbook_id, grade, term, unit, lesson, entry_kind, spelling)`

保证同课节可同时存在生字「倦」与生词「疲倦」。

### 3.4 判题

`SpellingJudge`：**学科无关**的精确匹配（trim + 英语 lower case）。

语文专项判题（形近字、同音）若未来需要，以 **Strategy** 按 `Subject` 注入，而不是改 Session。

### 3.5 范围筛选

- **运行时**：`SqliteRepos.listWordsByBook` SQL 过滤（权威路径）。
- **Domain `WordScopeFilter`**：单测与 seed 校验；与 SQL 语义应对齐。
- **Scoped 判定**：当前以词库名常量识别（北师大 / 统编版）。后续应改为 wordbook 元数据（如 `has_scope`），避免第三本分级词库改 Store 硬编码。

### 3.6 默写会话

`DictationSession` 状态机负责队列游标、听读/作答相位；是否朗读释义由 **Store 编排**（语文：spelling → pause → meaning），Domain 保持通用。

提交后不自动 `advance`：由用户显式「下一个」驱动，降低误跳与口令冲突。

---

## 4. 数据设计

### 4.1 Schema

```
wordbooks(
  id INTEGER PK,
  name TEXT UNIQUE,
  created_at INTEGER,
  subject TEXT DEFAULT 'en',   -- 'en' | 'zh'
  origin TEXT DEFAULT 'seed'   -- 'seed' | 'custom'
)

words(
  id INTEGER PK,
  wordbook_id INTEGER FK,
  spelling TEXT,
  phonetic TEXT,
  meaning TEXT,
  grade INTEGER,
  term INTEGER,
  unit INTEGER,
  lesson INTEGER,
  unit_title TEXT,
  entry_kind TEXT             -- NULL | 'char' | 'word'
)

wrong_words(
  word_id INTEGER PK FK,
  wrong_count INTEGER,
  last_wrong_at INTEGER,
  last_wrong_input TEXT       -- NULL = 标记「不会」
)
```

- `origin=seed`：内置词库，只读浏览与默写。
- `origin=custom`：用户生字库；可删（级联 words / wrong_words）；可批量导入。

错词本按学科隔离：列表查询 `JOIN wordbooks` 并 `WHERE subject = ?`。

### 4.2 种子数据

| 词库 | subject | 来源模块 |
|------|---------|----------|
| CET 样例词库 | en | `seedWords` |
| 北师大版小学英语（三年级起点） | en | `electron/db/bnu/` |
| 小学语文：统编版 | zh | `electron/db/chinese/` |

语文 seed 使用 `lessonEntries(...)` 将课节元组展开为 `ChineseWordSeed[]`，再统一入库。

策略：

- `INSERT OR IGNORE` 增量幂等
- 必要时 `repairChineseSeedContent` 修正已知脏数据
- 词表整体替换：替换 `chinese/grade*.ts` 即可，不必改表结构

### 4.3 迁移要点

1. 为旧表补 `subject`、`entry_kind`、范围列。
2. 英语存量词库 `subject` backfill 为 `en`。
3. 重建唯一索引（含 `entry_kind`）。
4. 保留崩溃恢复路径（如 `words_migrated`）以避免半迁移库损坏。

### 4.4 客户端偏好（localStorage）

| Key | 内容 |
|-----|------|
| `learn-words.nav` | `{ subject, tab }` |
| `learn-words.word-bank`（或等价） | 各学科筛选条件 |
| `learn-words.tts-settings` | `{ en: TtsVoicePrefs, zh: TtsVoicePrefs }` |

---

## 5. IPC 契约

共享类型：`src/shared/ipc.ts`。

关键新增：

- `Subject`、`EntryKind`、`WordbookOrigin`
- `Word.entryKind`、`Wordbook.subject` / `Wordbook.origin`
- `WordListFilter.entryKind`
- 列表类 API 增加可选 `subject?: Subject`
- 写路径：`wordbook:create` / `wordbook:delete` / `word:importBatch`
- OCR：`ocr:recognizeMarked`（图片 base64 → Ollama VL 全文 `fullText` + 圈画候选，不自动入库）

Channel 保持既有命名；**不**为语文单独开一套 IPC，避免双轨 API。

### 5.1 本地视觉识字流水线

```
上传图片 (renderer)
  → IPC ocr:recognizeMarked
  → sharp 缩放
  → OllamaVlEngine（qwen2.5vl:3b /api/chat）
  → fullText + markedWords
  → UI：划选生字词 / 确认候选 → word:importBatch
```

职责：Domain 负责 VL JSON 解析、候选规范化与划选切片；Main 负责读图与 Ollama 调用；View 负责确认编辑与划选交互。

依赖本机 Ollama（`OLLAMA_HOST`、`LEARN_WORDS_OLLAMA_MODEL`）。

---

## 6. TTS 设计

### 6.1 抽象

```
TextToSpeech (port)
  └── BrowserTtsAdapter (Web Speech API)

TtsVoicePrefs (domain)     -- pitch / rate / voiceURI / voiceName
ttsSettingsStore           -- 按 Subject 分桶持久化
TtsSettingsPanel (view)    -- 嵌在默写页工具栏
```

### 6.2 中文策略（Infrastructure）

| 策略 | 行为 |
|------|------|
| 文本清洗 | 剥离拼音与拉丁，避免念标注 |
| 语速 | 按字数设 baseRate，再乘用户 rate |
| 音色池 | 优先大陆普通话；过滤粤语等 |
| 朗读序列 | Store：字词 → 短暂停 → 释义（保留中文标点） |

### 6.3 与 ASR 协同

朗读开始：`setSpeechMuted(true)`；结束后冷却（约 1.2s）再解除，抑制回声触发口令。

---

## 7. 导航与 UX 结构

```
侧栏
├── 英语 ── 词库 / 默写 / 课文（点读·跟读·对话） / 错词本
└── 语文 ── 生字词库 / 默写 / 错字本
主区：按 tab 渲染 Page；英语课文三种练法共用 `en_scripts` 导入
```

设计原则：

- **同一默写页面组件，学科参数化**，避免 `EnDictationPage` / `ZhDictationPage` 双份 UI。
- **课文**一体：点读（课页预览 + 列表点选朗读）、跟读、对话，同一导入（台词 + 课页）。
- 学科切换是硬边界：停会话 + 重载列表，保证数据隔离简单可靠。

### 7.1 英语课文剧本

- 表：`en_scripts`、`en_lines`、`en_script_pages`。
- 导入：`enScript:import` / `enScript:importBook`（整本先清空再写入台词+课页）。
- 点读：课页预览（`enScript:getPageDataUrl`）+ 列表点选 TTS；跟读：`EnglishShadowScorer`；对话：`ScriptedDialogueSession`。
---

## 8. 扩展指南

### 8.1 新增一本英语/语文教材词库

1. 新增 seed 数据模块（仿 `bnu/` 或 `chinese/`）。
2. 在 `seed.ts` 注册词库名与 `subject`。
3. 若需筛选：补齐范围字段；将 Store 中「是否 scoped」改为元数据判断（推荐同步做）。

### 8.2 新增学科（如未来）

1. 扩展 `Subject` 联合类型。
2. 补 seed、TTS lang、导航文案、错本文案。
3. 评估是否抽取 `SubjectProfile` 注册表（当分支 ≥ 3 处重复时再抽）。

### 8.3 替换 TTS 实现

实现 `TextToSpeech` 即可；Session / Store 编排不变。

### 8.4 增强判题

新增 `SpellingJudge` 策略实现并按 subject 选择；保持默认精确匹配为英语/当前语文行为。

---

## 9. 测试策略

| 范围 | 要求 |
|------|------|
| Domain | `SpellingJudge`、`WordScopeFilter`、`TtsVoicePrefs.normalize`、口令解析、`RedMarkDetector`、`OcrCandidateNormalizer` |
| Store 持久化 | nav / tts / wordBank 的读写与默认值 |
| TTS | 中文文本清洗、语速合成 |
| DB | 迁移、`subject` 过滤、`entry_kind` 唯一约束、custom 创建/删除/导入 |

测试文件位置遵循：源码旁 `__tests__/`，命名 `<Module>.<Scenario>.test.ts`。

---

## 10. 风险与权衡

| 决策 | 收益 | 代价 / 风险 |
|------|------|-------------|
| 统一 Word 表 | 复用默写/错本/IPC | 字段语义依赖 subject 解释，文档需清晰 |
| Subject 显式分支 | 实现快、易读 | 第三学科时需重构为 Profile |
| Scoped 靠词库名 | 改动小 | 扩展词库易漏改 |
| SQL 为筛选权威 | 性能与一致性好 | Domain Filter 需人工对齐语义 |
| 系统 TTS | 零成本、离线 | 音色质量依赖 OS；平台差异大 |
| 语文显示拼音/读释义 | 学习友好 | 「严格默写」场景信息泄露 |

---

## 11. ADR 摘要

### ADR-1：统一词条模型而非分表

- **Context**：英语与语文默写流程高度同构。
- **Decision**：一张 `words` 表 + `wordbooks.subject` + 可选 `entry_kind`。
- **Alternatives**：`en_words` / `zh_words` 分表；或两套 IPC。
- **Trade-off**：语义多态 vs 实现复用；选择复用。

### ADR-2：错词按 word_id，学科过滤在查询层

- **Context**：需要错本隔离，但不想拆错词表。
- **Decision**：`wrong_words` 仍按词条；列表 JOIN 词库过滤 `subject`。
- **Trade-off**：查询稍复杂，模型更简单。

### ADR-3：TTS 偏好按学科分桶

- **Context**：中英音色与语速习惯不同。
- **Decision**：`ttsSettingsStore` 以 `Subject` 为 key 持久化。
- **Trade-off**：存储略增；避免来回覆盖。

### ADR-4：运行时筛选以 SQL 为准

- **Context**：词量可达千级，且主进程已持有 DB。
- **Decision**：IPC 带 filter；Domain Filter 服务测试与校验。
- **Trade-off**：双实现需保持语义一致。

---

## 12. 目录索引

| 路径 | 说明 |
|------|------|
| `src/App.tsx` | 两级导航壳 |
| `src/views/*` | 词库 / 默写 / 错本 / TTS 面板 |
| `src/store/*` | 导航与会话编排 |
| `src/domain/*` | 判题、会话、筛选、TTS prefs、口令 |
| `src/infrastructure/tts/*` | 系统 TTS 适配 |
| `src/shared/ipc.ts` | 跨进程契约 |
| `electron/db/SqliteRepos.ts` | Schema / 迁移 / 查询 |
| `electron/db/seed.ts` | 种子编排 |
| `electron/ocr/*` | Ollama 视觉识字编排 |
| `electron/db/chinese/*` | 统编版语文词表 |
| `electron/db/bnu/*` | 北师大英语词表 |

---

## 13. 后续演进（非本版本范围）

1. Wordbook 元数据：`hasScope`、`defaultTtsLang`，去掉名称硬编码。
2. 默写「严格模式」：隐藏拼音/释义，可选关闭释义朗读。
3. 错词掌握/清除与复习调度。
4. 英语自定义词库、导出、云端 VLM 备选。
5. `SubjectProfile` 注册表（第三学科触发）。
6. 补齐更多 DB 迁移与 subject 过滤的自动化测试。
