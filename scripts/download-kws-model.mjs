#!/usr/bin/env node
/**
 * Download local speech models into resources/models/
 * - ASR: SenseVoice int8 (offline, high-accuracy Chinese+)
 * - VAD: Silero (utterance segmentation)
 */
import { createWriteStream, existsSync, mkdirSync, rmSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')

const ASR_NAME = 'sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17'
const VAD_NAME = 'silero_vad.onnx'

const ASR_URLS = [
  `https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${ASR_NAME}.tar.bz2`,
  `https://ghfast.top/https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${ASR_NAME}.tar.bz2`,
  `https://mirror.ghproxy.com/https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${ASR_NAME}.tar.bz2`,
]

const VAD_URLS = [
  `https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${VAD_NAME}`,
  `https://ghfast.top/https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${VAD_NAME}`,
  `https://mirror.ghproxy.com/https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${VAD_NAME}`,
]

async function download(urls, dest) {
  const list = Array.isArray(urls) ? urls : [urls]
  let lastError = null
  for (const url of list) {
    try {
      console.log(`[models:download] GET ${url}`)
      const response = await fetch(url, { redirect: 'follow' })
      if (!response.ok || !response.body) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`)
      }
      await pipeline(response.body, createWriteStream(dest))
      return
    } catch (error) {
      lastError = error
      console.warn(
        `[models:download] failed: ${error instanceof Error ? error.message : String(error)}`,
      )
      try {
        rmSync(dest, { force: true })
      } catch {
        // ignore
      }
    }
  }
  throw lastError || new Error('Download failed')
}

function extractTarBz2(archive, cwd) {
  execFileSync('tar', ['xjf', archive, '-C', cwd], { stdio: 'inherit' })
}

async function ensureAsr() {
  const outDir = path.join(root, 'resources', 'models', 'asr')
  const modelDir = path.join(outDir, ASR_NAME)
  const marker = path.join(modelDir, 'tokens.txt')
  const onnx = path.join(modelDir, 'model.int8.onnx')
  mkdirSync(outDir, { recursive: true })

  if (existsSync(marker) && existsSync(onnx)) {
    console.log(`[models:download] SenseVoice already present at ${modelDir}`)
    return modelDir
  }

  const archivePath = path.join(outDir, `${ASR_NAME}.tar.bz2`)
  console.log('[models:download] Downloading SenseVoice int8 (~230MB)…')
  await download(ASR_URLS, archivePath)
  console.log('[models:download] Extracting SenseVoice…')
  extractTarBz2(archivePath, outDir)
  rmSync(archivePath, { force: true })

  if (!existsSync(marker) || !existsSync(onnx)) {
    throw new Error(`Expected SenseVoice files missing under ${modelDir}`)
  }
  console.log(`[models:download] SenseVoice ready: ${modelDir}`)
  return modelDir
}

async function ensureVad() {
  const outDir = path.join(root, 'resources', 'models', 'vad')
  const vadPath = path.join(outDir, VAD_NAME)
  mkdirSync(outDir, { recursive: true })

  if (existsSync(vadPath)) {
    console.log(`[models:download] VAD already present at ${vadPath}`)
    return vadPath
  }

  console.log('[models:download] Downloading Silero VAD…')
  await download(VAD_URLS, vadPath)
  if (!existsSync(vadPath)) {
    throw new Error(`Expected VAD missing: ${vadPath}`)
  }
  console.log(`[models:download] VAD ready: ${vadPath}`)
  return vadPath
}

async function main() {
  await ensureAsr()
  await ensureVad()
}

main().catch((error) => {
  console.error('[models:download] Failed:', error)
  process.exitCode = 1
})
