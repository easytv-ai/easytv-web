import type { ViralShot } from './canvas-viral'

export type ViralCue = { start: number, end: number, text: string }

/** 以 50ms 为一格寻找响度突增点，不将持续响声或静音误当成节拍。 */
export function viralAudioAccents(samples: Float32Array, rate: number) {
  const step = Math.max(1, Math.round(rate / 20))
  const accents: number[] = []
  let average = 0
  let previous = 0
  for (let i = 0; i < samples.length; i += step) {
    let energy = 0
    const end = Math.min(i + step, samples.length)
    for (let j = i; j < end; j++)
      energy += samples[j]! ** 2
    const level = Math.sqrt(energy / (end - i))
    const sec = i / rate
    if (level > Math.max(0.04, 2 * average, previous * 1.45) && sec - (accents.at(-1) ?? -1) >= 0.32)
      accents.push(Math.round(sec * 100) / 100)
    previous = level
    average = average * 0.8 + level * 0.2
  }
  return accents
}

export function viralCuesFromSrt(content: string): ViralCue[] {
  const time = (value: string) => value.replace(',', '.').split(':').reduce((n, part) => n * 60 + Number(part), 0)
  const cues: ViralCue[] = []
  for (const block of content.trim().split(/\r?\n\s*\r?\n/)) {
    const match = block.match(/(\d+:\d\d:\d\d[,.]\d+)\s*-->\s*(\d+:\d\d:\d\d[,.]\d+)[^\n]*\n([\s\S]+)/)
    if (match)
      cues.push({ start: time(match[1]!), end: time(match[2]!), text: match[3]!.trim() })
  }
  return cues
}

/** 跨切点的一句话只交给重叠最长的镜头，保留用户已经编辑的口播。 */
export function viralAssignDialogue(shots: ViralShot[], cues: ViralCue[]) {
  const lines = shots.map(() => [] as string[])
  for (const cue of cues) {
    let best = -1
    let overlap = 0
    shots.forEach((shot, i) => {
      const length = Math.min(cue.end, shot.end) - Math.max(cue.start, shot.start)
      if (length > overlap) {
        best = i
        overlap = length
      }
    })
    if (best >= 0 && cue.text.trim())
      lines[best]!.push(cue.text.trim())
  }
  return shots.map((shot, i) => ({ ...shot, dialogue: shot.dialogue ?? lines[i]!.join(' ').slice(0, 400) }))
}

export function viralAccentTimes(accents: number[] | undefined, shot: Pick<ViralShot, 'start' | 'end'>) {
  return (accents || []).filter(time => time >= shot.start && time < shot.end)
    .map(time => Math.round((time - shot.start) * 100) / 100)
}
