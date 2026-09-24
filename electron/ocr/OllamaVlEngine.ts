import { parseOllamaVlResponse, type OllamaVlRecognizeResult } from '../../src/domain/OllamaVlResponseParser'
import {
  parseEnDialogueScript,
  type EnDialogueScriptDraft,
} from '../../src/domain/EnDialogueScriptParser'

const DEFAULT_HOST = 'http://127.0.0.1:11434'
const DEFAULT_MODEL = 'qwen2.5vl:3b'

const SYSTEM_PROMPT = `你是中文课本/手写笔记照片识字助手。只输出一个 JSON 对象，不要解释，不要 markdown 代码围栏。

JSON 形状（字段名固定）：
{"fullText":"整页汉字按阅读顺序，可用换行分段","markedWords":["词1","词2"]}

标记识别规则（非常重要）：
1. 笔迹颜色不限：黑笔、蓝笔、红笔、铅笔等均可；只要是「圈出」或「下划线」就算标记。
2. markedWords 必须按「每一个独立标记」分别输出：一个圈 = 一项；一段下划线 = 一项。
3. 每一项只取圈内或下划线上的汉字，通常是 1～6 个字的短词；禁止把整行、整句、未标记的字一并塞进同一项。
4. 同一行若有多个圈，必须拆成多个短词，绝不能拼成一行长串。
5. 没有圈/下划线时 markedWords 为 []。忽略箭头、拍照标注等非笔迹装饰。
6. fullText 含全部汉字（含未标记的）；不要拼音、不要额外字段。

正确示例：图片一行写「好业财散件发货-前端套子件结构」，其中「好业财」「前端」「结构」被圈，「公共」被下划线 →
{"fullText":"好业财散件发货-前端套子件结构\\n公共能力。用户故事。","markedWords":["好业财","前端","结构","公共"]}

错误示例（禁止）：
{"markedWords":["好业财散件发货前端套子件结构","公共能力用户故事"]}`

const DIALOGUE_PROMPT = `You extract English textbook dialogue from a lesson page photo.
Output ONE JSON object only. No markdown. No explanation.

JSON shape:
{"title":"Lesson title if visible","lines":[{"role":"SpeakerName","text":"Exact English sentence","lineKind":"dialogue"}]}

Rules:
1. Extract spoken dialogue lines in reading order (speech bubbles / comic panels).
2. role = character name on the page (Julie, Max, Chen Hua, …). Use "Narrator" for stage directions with lineKind "narration".
3. text = exact English wording; keep contractions (I'm, What's).
4. Skip vocabulary lists, page numbers, Chinese glosses, and exercise labels like "Listen, read and find out" unless they are spoken lines.
5. If multiple panels, keep chronological order.`

/**
 * Local Ollama vision engine (qwen2.5vl by default).
 */
export class OllamaVlEngine {
  private readonly baseUrl: string
  private readonly model: string
  private ready = false

  constructor(options?: { baseUrl?: string; model?: string }) {
    this.baseUrl = (
      options?.baseUrl ||
      process.env.OLLAMA_HOST ||
      DEFAULT_HOST
    ).replace(/\/$/, '')
    this.model =
      options?.model ||
      process.env.LEARN_WORDS_OLLAMA_MODEL ||
      DEFAULT_MODEL
  }

  async ensureReady(): Promise<void> {
    if (this.ready) {
      return
    }
    let response: Response
    try {
      response = await fetch(`${this.baseUrl}/api/tags`)
    } catch {
      throw new Error(
        `无法连接 Ollama（${this.baseUrl}）。请先运行 ollama serve`,
      )
    }
    if (!response.ok) {
      throw new Error(
        `Ollama 不可用（HTTP ${response.status}）。请检查 ${this.baseUrl}`,
      )
    }
    const body = (await response.json()) as {
      models?: Array<{ name?: string; model?: string }>
    }
    const names = (body.models ?? [])
      .flatMap((m) => [m.name, m.model])
      .filter((n): n is string => typeof n === 'string' && n.length > 0)

    if (names.length === 0) {
      throw new Error(`Ollama 尚无模型。请执行：ollama pull ${this.model}`)
    }

    const matched = names.some(
      (name) => name === this.model || name.startsWith(`${this.model}`),
    )
    if (!matched) {
      throw new Error(
        `未找到模型「${this.model}」。请执行：ollama pull ${this.model}`,
      )
    }
    this.ready = true
  }

  async recognizeImage(imageBuffer: Buffer): Promise<OllamaVlRecognizeResult> {
    const content = await this.chatWithImage(imageBuffer, SYSTEM_PROMPT)
    return parseOllamaVlResponse(content)
  }

  async recognizeDialogueScript(
    imageBuffer: Buffer,
  ): Promise<EnDialogueScriptDraft> {
    const content = await this.chatWithImage(imageBuffer, DIALOGUE_PROMPT)
    return parseEnDialogueScript(content)
  }

  private async chatWithImage(
    imageBuffer: Buffer,
    prompt: string,
  ): Promise<string> {
    await this.ensureReady()
    const imageBase64 = imageBuffer.toString('base64')
    let response: Response
    try {
      response = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          stream: false,
          format: 'json',
          options: {
            temperature: 0,
          },
          messages: [
            {
              role: 'user',
              content: prompt,
              images: [imageBase64],
            },
          ],
        }),
      })
    } catch {
      this.ready = false
      throw new Error(
        `调用 Ollama 失败。请确认 ollama serve 正在运行（${this.baseUrl}）`,
      )
    }

    if (!response.ok) {
      this.ready = false
      const detail = await response.text().catch(() => '')
      throw new Error(
        `Ollama 识别失败（HTTP ${response.status}）${
          detail ? `：${detail.slice(0, 200)}` : ''
        }`,
      )
    }

    const body = (await response.json()) as {
      message?: { content?: string }
      response?: string
    }
    return (
      body.message?.content ??
      (typeof body.response === 'string' ? body.response : '')
    )
  }
}
