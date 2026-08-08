#!/usr/bin/env node
/**
 * Sidecar speech worker (system Node, not Electron ABI).
 * VAD (Silero) + offline SenseVoice ASR — emit finalized utterance text.
 *
 * In:  { type: 'init', modelDir, vadPath }
 *      { type: 'start' }
 *      { type: 'audio', sampleRate, pcmBase64 }
 *      { type: 'reset' }
 *      { type: 'stop' }
 * Out: { type: 'ready' }
 *      { type: 'partial', text }   // speech activity hint
 *      { type: 'final', text }     // SenseVoice utterance result
 *      { type: 'audioStats', chunks, samples }
 *      { type: 'status', status, message? }
 *      { type: 'error', message }
 */

'use strict'

const path = require('node:path')
const fs = require('node:fs')
const readline = require('node:readline')

function platformArch() {
  const platform = process.platform === 'win32' ? 'win' : process.platform
  return `${platform}-${process.arch}`
}

function ensureNativeLibPath() {
  const pkgName = `sherpa-onnx-${platformArch()}`
  let libDir
  try {
    libDir = path.dirname(require.resolve(`${pkgName}/package.json`))
  } catch {
    libDir = path.join(__dirname, '..', '..', 'node_modules', pkgName)
  }
  if (process.platform === 'darwin') {
    process.env.DYLD_LIBRARY_PATH = `${libDir}${path.delimiter}${process.env.DYLD_LIBRARY_PATH || ''}`
  } else if (process.platform === 'linux') {
    process.env.LD_LIBRARY_PATH = `${libDir}${path.delimiter}${process.env.LD_LIBRARY_PATH || ''}`
  }
  return libDir
}

function write(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`)
}

ensureNativeLibPath()

let sherpa
try {
  sherpa = require('sherpa-onnx-node')
} catch (error) {
  write({
    type: 'error',
    message: `Failed to load sherpa-onnx-node: ${error instanceof Error ? error.message : String(error)}`,
  })
  process.exit(1)
}

let recognizer = null
let vad = null
let listening = false
let audioChunks = 0
let audioSamples = 0
let lastSpeechHint = ''
const SAMPLE_RATE = 16000

function pickModelFile(modelDir, names) {
  for (const name of names) {
    const full = path.join(modelDir, name)
    if (fs.existsSync(full)) {
      return full
    }
  }
  return null
}

function stripSenseVoiceTags(text) {
  return String(text || '')
    .replace(/<\|[^|>]+\|>/g, '')
    .replace(/\s+/g, '')
    .trim()
}

function init(modelDir, vadPath) {
  const model = pickModelFile(modelDir, ['model.int8.onnx', 'model.onnx'])
  const tokens = path.join(modelDir, 'tokens.txt')
  if (!model || !fs.existsSync(tokens)) {
    throw new Error(`Missing SenseVoice model/tokens under ${modelDir}`)
  }
  if (!vadPath || !fs.existsSync(vadPath)) {
    throw new Error(`Missing Silero VAD model: ${vadPath || '(empty)'}`)
  }

  recognizer = new sherpa.OfflineRecognizer({
    featConfig: {
      sampleRate: SAMPLE_RATE,
      featureDim: 80,
    },
    modelConfig: {
      senseVoice: {
        model,
        language: 'zh',
        useInverseTextNormalization: 1,
      },
      tokens,
      numThreads: 2,
      provider: 'cpu',
      debug: 0,
    },
  })

  vad = new sherpa.Vad(
    {
      sileroVad: {
        model: vadPath,
        threshold: 0.5,
        minSilenceDuration: 0.45,
        minSpeechDuration: 0.2,
        windowSize: 512,
        maxSpeechDuration: 20,
      },
      sampleRate: SAMPLE_RATE,
      numThreads: 1,
      provider: 'cpu',
      debug: 0,
    },
    60,
  )
}

function startSession() {
  if (!recognizer || !vad) {
    throw new Error('ASR not initialized')
  }
  vad.reset()
  vad.clear()
  listening = true
  audioChunks = 0
  audioSamples = 0
  lastSpeechHint = ''
  write({ type: 'status', status: 'listening' })
}

function resetStream() {
  if (!vad) {
    return
  }
  vad.reset()
  vad.clear()
  lastSpeechHint = ''
}

function stopSession() {
  listening = false
  lastSpeechHint = ''
  if (vad) {
    vad.reset()
    vad.clear()
  }
  write({ type: 'status', status: 'idle' })
}

function pcm16Base64ToFloat32(b64) {
  const buf = Buffer.from(b64, 'base64')
  const int16 = new Int16Array(
    buf.buffer,
    buf.byteOffset,
    Math.floor(buf.byteLength / 2),
  )
  const out = new Float32Array(int16.length)
  for (let i = 0; i < int16.length; i += 1) {
    out[i] = (int16[i] ?? 0) / 32768
  }
  return out
}

function decodeSegment(samples) {
  if (!recognizer || !samples || samples.length === 0) {
    return ''
  }
  const stream = recognizer.createStream()
  stream.acceptWaveform({ sampleRate: SAMPLE_RATE, samples })
  recognizer.decode(stream)
  const result = recognizer.getResult(stream)
  return stripSenseVoiceTags(result && result.text ? result.text : '')
}

function emitFinal(text) {
  const cleaned = stripSenseVoiceTags(text)
  if (!cleaned) {
    return
  }
  lastSpeechHint = ''
  write({ type: 'final', text: cleaned })
}

function acceptAudio(sampleRate, pcmBase64) {
  if (!recognizer || !vad || !listening || !pcmBase64) {
    return
  }
  let floatSamples = pcm16Base64ToFloat32(pcmBase64)
  if (floatSamples.length === 0) {
    return
  }

  // SenseVoice/VAD expect 16 kHz; MicPcmCapture already resamples, but guard anyway.
  if (sampleRate && sampleRate !== SAMPLE_RATE) {
    const ratio = sampleRate / SAMPLE_RATE
    const outLen = Math.floor(floatSamples.length / ratio)
    const resampled = new Float32Array(outLen)
    for (let i = 0; i < outLen; i += 1) {
      resampled[i] = floatSamples[Math.floor(i * ratio)] ?? 0
    }
    floatSamples = resampled
  }

  audioChunks += 1
  audioSamples += floatSamples.length
  if (audioChunks === 1 || audioChunks % 15 === 0) {
    write({ type: 'audioStats', chunks: audioChunks, samples: audioSamples })
  }

  vad.acceptWaveform(floatSamples)

  if (vad.isDetected()) {
    if (lastSpeechHint !== '…') {
      lastSpeechHint = '…'
      write({ type: 'partial', text: '…' })
    }
  }

  while (!vad.isEmpty()) {
    const segment = vad.front()
    vad.pop()
    const samples =
      segment && segment.samples
        ? segment.samples instanceof Float32Array
          ? segment.samples
          : new Float32Array(segment.samples)
        : null
    if (!samples || samples.length < SAMPLE_RATE * 0.15) {
      continue
    }
    try {
      const text = decodeSegment(samples)
      emitFinal(text)
    } catch (error) {
      write({
        type: 'error',
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity })

rl.on('line', (line) => {
  const trimmed = line.trim()
  if (!trimmed) return
  let msg
  try {
    msg = JSON.parse(trimmed)
  } catch {
    write({ type: 'error', message: `Invalid JSON: ${trimmed.slice(0, 80)}` })
    return
  }

  try {
    switch (msg.type) {
      case 'init':
        init(msg.modelDir, msg.vadPath)
        write({ type: 'ready' })
        break
      case 'start':
        startSession()
        break
      case 'reset':
        resetStream()
        break
      case 'stop':
        stopSession()
        break
      case 'audio':
        acceptAudio(msg.sampleRate || SAMPLE_RATE, msg.pcmBase64)
        break
      default:
        write({ type: 'error', message: `Unknown message type: ${msg.type}` })
    }
  } catch (error) {
    write({
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
    })
    write({
      type: 'status',
      status: 'error',
      message: error instanceof Error ? error.message : String(error),
    })
  }
})

write({ type: 'status', status: 'idle', message: 'worker-started' })
