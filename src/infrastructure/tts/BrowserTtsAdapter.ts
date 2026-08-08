export interface TextToSpeech {
  speak(text: string, lang?: string): Promise<void>
  cancel(): void
}

function pickAmericanVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !window.speechSynthesis) {
    return null
  }
  const voices = window.speechSynthesis.getVoices()
  const usVoices = voices.filter((voice) =>
    /en-US/i.test(voice.lang) || /United States/i.test(voice.name),
  )
  if (usVoices.length === 0) {
    return (
      voices.find((voice) => /^en(-|$)/i.test(voice.lang)) ?? null
    )
  }
  const preferred =
    usVoices.find((voice) => /samantha|alex|allison|ava|susan|karen|google us/i.test(voice.name)) ??
    usVoices.find((voice) => voice.localService) ??
    usVoices[0]
  return preferred ?? null
}

function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      resolve([])
      return
    }
    const existing = window.speechSynthesis.getVoices()
    if (existing.length > 0) {
      resolve(existing)
      return
    }
    const onChange = () => {
      window.speechSynthesis.onvoiceschanged = null
      resolve(window.speechSynthesis.getVoices())
    }
    window.speechSynthesis.onvoiceschanged = onChange
    // Fallback if voiceschanged never fires.
    setTimeout(() => {
      window.speechSynthesis.onvoiceschanged = null
      resolve(window.speechSynthesis.getVoices())
    }, 500)
  })
}

export class BrowserTtsAdapter implements TextToSpeech {
  async speak(text: string, lang = 'en-US'): Promise<void> {
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      throw new Error('Speech synthesis is not available')
    }

    await loadVoices()

    return new Promise((resolve, reject) => {
      window.speechSynthesis.cancel()
      const utterance = new SpeechSynthesisUtterance(text)
      utterance.lang = 'en-US'
      utterance.rate = 0.7
      utterance.pitch = 1
      const voice = pickAmericanVoice()
      if (voice) {
        utterance.voice = voice
        utterance.lang = voice.lang || 'en-US'
      } else {
        utterance.lang = lang || 'en-US'
      }
      utterance.onend = () => resolve()
      utterance.onerror = () => reject(new Error('Speech synthesis failed'))
      window.speechSynthesis.speak(utterance)
    })
  }

  cancel(): void {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel()
    }
  }
}
