import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { app, type BrowserWindow } from 'electron'
import readline from 'node:readline'

export type KwsStatus = 'idle' | 'listening' | 'unsupported' | 'error'

const ASR_DIR_NAME = 'sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17'
const VAD_FILE_NAME = 'silero_vad.onnx'

export class LocalKwsService {
  private worker: ChildProcessWithoutNullStreams | null = null
  private ready = false
  private muted = false
  private status: KwsStatus = 'idle'
  private window: BrowserWindow | null = null

  setWindow(win: BrowserWindow | null): void {
    this.window = win
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    if (muted) {
      this.send({ type: 'reset' })
    }
  }

  resetStream(): void {
    this.send({ type: 'reset' })
  }

  getStatus(): KwsStatus {
    return this.status
  }

  resolveModelDir(): string | null {
    const roots = [
      path.join(app.getAppPath(), 'resources', 'models', 'asr'),
      path.join(process.cwd(), 'resources', 'models', 'asr'),
      path.join(process.resourcesPath, 'models', 'asr'),
    ]

    for (const root of roots) {
      const modelDir = path.join(root, ASR_DIR_NAME)
      const tokens = path.join(modelDir, 'tokens.txt')
      const onnx = path.join(modelDir, 'model.int8.onnx')
      if (fs.existsSync(tokens) && fs.existsSync(onnx)) {
        return modelDir
      }
    }
    return null
  }

  resolveVadPath(): string | null {
    const candidates = [
      path.join(app.getAppPath(), 'resources', 'models', 'vad', VAD_FILE_NAME),
      path.join(process.cwd(), 'resources', 'models', 'vad', VAD_FILE_NAME),
      path.join(process.resourcesPath, 'models', 'vad', VAD_FILE_NAME),
    ]
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate
      }
    }
    return null
  }

  async ensureStarted(): Promise<{ ok: boolean; message?: string }> {
    if (this.worker && this.ready) {
      return { ok: true }
    }

    const modelDir = this.resolveModelDir()
    if (!modelDir) {
      this.setStatus('unsupported')
      return {
        ok: false,
        message: '本地 SenseVoice 模型未下载，请运行 npm run models:download',
      }
    }
    const vadPath = this.resolveVadPath()
    if (!vadPath) {
      this.setStatus('unsupported')
      return {
        ok: false,
        message: '本地 VAD 模型未下载，请运行 npm run models:download',
      }
    }

    try {
      await this.spawnWorker(modelDir, vadPath)
      return { ok: true }
    } catch (error) {
      this.setStatus('error')
      return {
        ok: false,
        message: error instanceof Error ? error.message : String(error),
      }
    }
  }

  async startListening(): Promise<{ ok: boolean; message?: string }> {
    const ensured = await this.ensureStarted()
    if (!ensured.ok) {
      return ensured
    }
    this.send({ type: 'start' })
    return { ok: true }
  }

  stopListening(): void {
    if (!this.worker) {
      this.setStatus('idle')
      return
    }
    this.send({ type: 'stop' })
    this.setStatus('idle')
  }

  pushAudio(sampleRate: number, pcmBase64: string): void {
    if (!this.worker || !this.ready || this.muted) {
      return
    }
    this.send({ type: 'audio', sampleRate, pcmBase64 })
  }

  dispose(): void {
    if (this.worker) {
      try {
        this.worker.stdin.end()
        this.worker.kill()
      } catch {
        // ignore
      }
      this.worker = null
    }
    this.ready = false
    this.setStatus('idle')
  }

  private setStatus(status: KwsStatus, message?: string): void {
    this.status = status
    this.window?.webContents.send('speech:status', { status, message })
  }

  private send(msg: Record<string, unknown>): void {
    if (!this.worker || !this.worker.stdin.writable) {
      return
    }
    this.worker.stdin.write(`${JSON.stringify(msg)}\n`)
  }

  private spawnWorker(modelDir: string, vadPath: string): Promise<void> {
    this.dispose()

    const workerPath = this.resolveWorkerPath()
    if (!fs.existsSync(workerPath)) {
      return Promise.reject(new Error(`Speech worker not found: ${workerPath}`))
    }

    const nodeBin = this.resolveNodeBinary()
    const libDir = this.resolveSherpaLibDir()
    const env = { ...process.env }
    if (process.platform === 'darwin' && libDir) {
      env.DYLD_LIBRARY_PATH = `${libDir}${path.delimiter}${env.DYLD_LIBRARY_PATH || ''}`
    } else if (process.platform === 'linux' && libDir) {
      env.LD_LIBRARY_PATH = `${libDir}${path.delimiter}${env.LD_LIBRARY_PATH || ''}`
    }

    return new Promise((resolve, reject) => {
      const worker = spawn(nodeBin, [workerPath], {
        env,
        stdio: ['pipe', 'pipe', 'pipe'],
      })
      this.worker = worker

      let settled = false
      const fail = (message: string) => {
        if (settled) return
        settled = true
        this.dispose()
        this.setStatus('error', message)
        reject(new Error(message))
      }

      worker.on('error', (error) => {
        fail(error.message)
      })

      worker.stderr.on('data', (buf: Buffer) => {
        console.error('[speech-worker]', buf.toString())
      })

      const rl = readline.createInterface({ input: worker.stdout })
      rl.on('line', (line) => {
        let msg: {
          type?: string
          keyword?: string
          text?: string
          status?: KwsStatus
          message?: string
          chunks?: number
          samples?: number
        }
        try {
          msg = JSON.parse(line)
        } catch {
          return
        }

        if (msg.type === 'ready') {
          this.ready = true
          if (!settled) {
            settled = true
            resolve()
          }
          return
        }

        if ((msg.type === 'partial' || msg.type === 'final') && msg.text) {
          if (!this.muted) {
            this.window?.webContents.send('speech:transcript', {
              text: msg.text,
              final: msg.type === 'final',
            })
          }
          return
        }

        // Backward compatible if old worker emits keyword.
        if (msg.type === 'keyword' && msg.keyword) {
          if (!this.muted) {
            this.window?.webContents.send('speech:transcript', {
              text: msg.keyword,
              final: true,
            })
          }
          return
        }

        if (msg.type === 'audioStats') {
          this.window?.webContents.send('speech:audioStats', {
            chunks: msg.chunks ?? 0,
            samples: msg.samples ?? 0,
          })
          return
        }

        if (msg.type === 'status' && msg.status) {
          this.setStatus(msg.status, msg.message)
          return
        }

        if (msg.type === 'error') {
          const message = msg.message || 'Speech worker error'
          if (!this.ready && !settled) {
            fail(message)
          } else {
            this.setStatus('error', message)
          }
        }
      })

      worker.on('exit', (code) => {
        this.worker = null
        this.ready = false
        if (!settled) {
          fail(`Speech worker exited before ready (code ${code})`)
        } else if (code && code !== 0) {
          this.setStatus('error', `Speech worker exited (${code})`)
        } else {
          this.setStatus('idle')
        }
      })

      this.send({ type: 'init', modelDir, vadPath })

      setTimeout(() => {
        if (!settled) {
          fail('Speech worker init timeout')
        }
      }, 90000)
    })
  }

  private resolveWorkerPath(): string {
    const candidates = [
      path.join(app.getAppPath(), 'electron', 'speech', 'kws-worker.cjs'),
      path.join(process.cwd(), 'electron', 'speech', 'kws-worker.cjs'),
      path.join(__dirname, 'kws-worker.cjs'),
      path.join(__dirname, '..', 'speech', 'kws-worker.cjs'),
    ]
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate
      }
    }
    return candidates[0]!
  }

  private resolveNodeBinary(): string {
    return process.env.LEARN_WORDS_NODE_BIN || 'node'
  }

  private resolveSherpaLibDir(): string | null {
    const platform = process.platform === 'win32' ? 'win' : process.platform
    const pkg = `sherpa-onnx-${platform}-${process.arch}`
    const candidates = [
      path.join(process.cwd(), 'node_modules', pkg),
      path.join(app.getAppPath(), 'node_modules', pkg),
    ]
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate
      }
    }
    return null
  }
}
