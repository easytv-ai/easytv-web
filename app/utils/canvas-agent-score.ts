import { composeClipSeconds, type ComposeSource } from './canvas-compose'

// 轻量器乐底轨，低音和玻璃音落在剪辑点。只用本地合成音，不调用语音模型。
export function renderCutScore(clips: Pick<ComposeSource, 'duration' | 'trimIn' | 'trimOut'>[]) {
  return renderScore(clips.map(clip => composeClipSeconds(clip)))
}

export type ScoreMood = 'calm' | 'pulse' | 'cinema'

export function renderScore(lengths: number[], mood: ScoreMood = 'calm') {
  const rate = 24000
  const seconds = lengths.reduce((sum, n) => sum + n, 0)
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 180.001 || lengths.some(n => n <= 0))
    return null
  const samples = new Float32Array(Math.round(seconds * rate))
  const chords = [
    [38, 53, 57, 64, 72],
    [34, 50, 57, 60, 77],
    [41, 53, 57, 64, 72],
    [36, 52, 55, 62, 76],
  ]
  function tone(at: number, length: number, midi: number, gain: number, bell = false) {
    const start = Math.round(at * rate)
    const count = Math.min(Math.round(length * rate), samples.length - start)
    const phase = 2 * Math.PI * 440 * 2 ** ((midi - 69) / 12) / rate
    const attack = rate * (bell ? 0.009 : 0.35)
    const release = rate * (bell ? 0.28 : 0.85)
    for (let i = 0; i < count; i++) {
      const envelope = Math.min(1, i / attack, (count - i) / release)
      const wave = Math.sin(i * phase) + 0.16 * Math.sin(i * phase * (bell ? 2.006 : 1.004))
      samples[start + i]! += gain * envelope * wave * (bell ? Math.exp(-3.3 * i / rate) : 1)
    }
  }
  let offset = 0
  let bar = 0
  for (const length of lengths) {
    const bars = Math.max(1, Math.round(length / (mood === 'pulse' ? 2 : 4.5)))
    const span = length / bars
    for (let i = 0; i < bars; i++) {
      const chord = chords[bar++ % chords.length]!.map(n => mood === 'cinema' ? n - 5 : n)
      chord.slice(0, 4).forEach((note, j) => tone(offset, span + 0.6, note, j ? 0.105 : 0.17))
      tone(offset, 2, chord[4]!, 0.21, true)
      tone(offset + span * 0.625, 1.6, chord[2]! + 12, 0.115, true)
      if (mood === 'pulse') {
        for (let beat = 0; beat < 8; beat++) {
          const at = offset + beat * span / 8
          tone(at, 0.25, chord[1 + beat % 3]!, 0.12, true)
          if (beat % 2 === 0)
            tone(at, 0.32, chord[0]! - 12, 0.38, true)
        }
      }
      if (mood === 'cinema') {
        tone(offset, span, chord[0]! - 12, 0.2)
        tone(offset + span * 0.4, span * 0.8, chord[3]! + 12, 0.14)
      }
      offset += span
    }
  }
  const buffer = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(buffer)
  const tag = (at: number, name: string) => [...name].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)))
  tag(0, 'RIFF')
  view.setUint32(4, buffer.byteLength - 8, true)
  tag(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  tag(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  samples.forEach((v, i) => {
    const fade = Math.min(1, (samples.length - 1 - i) / rate)
    view.setInt16(44 + 2 * i, Math.round(Math.tanh(v) * fade * 32767), true)
  })
  return new Blob([buffer], { type: 'audio/wav' })
}
