const TARGET_SAMPLE_RATE = 16000

function downsample(
  input: Float32Array,
  inputSampleRate: number,
  outputSampleRate: number,
): Float32Array {
  if (inputSampleRate === outputSampleRate) {
    return input
  }
  const ratio = inputSampleRate / outputSampleRate
  const outputLength = Math.floor(input.length / ratio)
  const output = new Float32Array(outputLength)
  for (let i = 0; i < outputLength; i += 1) {
    const start = Math.floor(i * ratio)
    output[i] = input[start] ?? 0
  }
  return output
}

export function rmsLevel(samples: Float32Array): number {
  if (samples.length === 0) {
    return 0
  }
  let sum = 0
  for (let i = 0; i < samples.length; i += 1) {
    const v = samples[i] ?? 0
    sum += v * v
  }
  return Math.sqrt(sum / samples.length)
}

/** Compact PCM transport for IPC / worker stdin. */
export function floatToBase64Pcm16(samples: Float32Array): string {
  const int16 = new Int16Array(samples.length)
  for (let i = 0; i < samples.length; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i] ?? 0))
    int16[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff)
  }
  const bytes = new Uint8Array(int16.buffer)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!)
  }
  return btoa(binary)
}

export class MicPcmCapture {
  private stream: MediaStream | null = null
  private audioContext: AudioContext | null = null
  private processor: ScriptProcessorNode | null = null
  private source: MediaStreamAudioSourceNode | null = null
  private silent: GainNode | null = null
  private running = false

  constructor(
    private readonly onChunk: (sampleRate: number, samples: Float32Array) => void,
  ) {}

  async start(): Promise<'granted' | 'denied' | 'unavailable'> {
    if (this.running) {
      return 'granted'
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      return 'unavailable'
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          // Keep raw speech continuous for short Chinese commands.
          // AGC/NS/EC often clip the second syllable.
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: true,
        },
      })
    } catch (error) {
      const name = error instanceof DOMException ? error.name : ''
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        return 'denied'
      }
      return 'unavailable'
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext
    this.audioContext = new AudioCtx()
    if (this.audioContext.state === 'suspended') {
      try {
        await this.audioContext.resume()
      } catch {
        // ignore
      }
    }

    this.source = this.audioContext.createMediaStreamSource(this.stream)
    this.processor = this.audioContext.createScriptProcessor(2048, 1, 1)
    this.processor.onaudioprocess = (event) => {
      if (!this.running || !this.audioContext) {
        return
      }
      if (this.audioContext.state === 'suspended') {
        void this.audioContext.resume()
      }
      const input = event.inputBuffer.getChannelData(0)
      const copy = new Float32Array(input.length)
      copy.set(input)
      const resampled = downsample(
        copy,
        this.audioContext.sampleRate,
        TARGET_SAMPLE_RATE,
      )
      if (resampled.length > 0) {
        this.onChunk(TARGET_SAMPLE_RATE, resampled)
      }
    }

    this.source.connect(this.processor)
    this.silent = this.audioContext.createGain()
    this.silent.gain.value = 0
    this.processor.connect(this.silent)
    this.silent.connect(this.audioContext.destination)
    this.running = true
    return 'granted'
  }

  stop(): void {
    this.running = false
    if (this.processor) {
      this.processor.onaudioprocess = null
      try {
        this.processor.disconnect()
      } catch {
        // ignore
      }
      this.processor = null
    }
    if (this.source) {
      try {
        this.source.disconnect()
      } catch {
        // ignore
      }
      this.source = null
    }
    if (this.silent) {
      try {
        this.silent.disconnect()
      } catch {
        // ignore
      }
      this.silent = null
    }
    if (this.audioContext) {
      void this.audioContext.close()
      this.audioContext = null
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop()
      }
      this.stream = null
    }
  }
}
