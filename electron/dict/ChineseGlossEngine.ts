const DEFAULT_HOST = 'http://127.0.0.1:11434'
const DEFAULT_MODEL = 'qwen2.5vl:3b'

/**
 * Ask local Ollama for short Chinese glosses (no image).
 * Used when custom imports are missing in the seed dictionary.
 */
export class ChineseGlossEngine {
  private readonly baseUrl: string
  private readonly model: string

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

  async fillMeanings(spellings: string[]): Promise<Map<string, string>> {
    const unique = [
      ...new Set(
        spellings
          .map((s) => s.trim())
          .filter((s) => s.length > 0 && /[\u4e00-\u9fff]/.test(s)),
      ),
    ]
    const out = new Map<string, string>()
    if (unique.length === 0) {
      return out
    }

    const prompt = `你是小学语文词典助手。为下列汉字/词语给出简短中文释义（或生字常用组词）。
只输出 JSON 对象：键是原词，值是释义字符串。不要拼音，不要解释，不要 markdown。
词条：${JSON.stringify(unique)}`

    let response: Response
    try {
      response = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          stream: false,
          format: 'json',
          options: { temperature: 0 },
          messages: [{ role: 'user', content: prompt }],
        }),
      })
    } catch {
      return out
    }
    if (!response.ok) {
      return out
    }

    const body = (await response.json()) as {
      message?: { content?: string }
      response?: string
    }
    const content =
      body.message?.content ??
      (typeof body.response === 'string' ? body.response : '')
    const parsed = parseGlossMap(content)
    for (const spelling of unique) {
      const gloss = parsed.get(spelling)?.trim()
      if (gloss) {
        out.set(spelling, gloss)
      }
    }
    return out
  }
}

function parseGlossMap(raw: string): Map<string, string> {
  const map = new Map<string, string>()
  const text = String(raw ?? '').trim()
  if (!text) {
    return map
  }
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) {
    return map
  }
  try {
    const obj = JSON.parse(text.slice(start, end + 1)) as Record<
      string,
      unknown
    >
    for (const [key, value] of Object.entries(obj)) {
      const spelling = String(key ?? '').trim()
      const gloss = String(value ?? '')
        .replace(/\s+/g, ' ')
        .trim()
      if (spelling && gloss && /[\u4e00-\u9fff]/.test(gloss)) {
        map.set(spelling, gloss)
      }
    }
  } catch {
    // ignore malformed LLM output
  }
  return map
}
