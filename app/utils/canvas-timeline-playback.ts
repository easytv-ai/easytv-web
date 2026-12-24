import { AudioBufferSink, Input, MATROSKA, MP4, QTFF, UrlSource, VideoSampleSink, WEBM, type VideoSample, type WrappedAudioBuffer } from 'mediabunny'
import { arrangeClips, type EditClip } from './canvas-timeline'
import { mergeReadableUrl } from './canvas-video-merge'

type Item = ReturnType<typeof arrangeClips>['items'][number]
type Picture = HTMLImageElement | VideoSample

// The first decoded packet can straddle a trim. Keep its samples from the in-point
// onwards, even if the next clip was decoded long before the cut.
export function audioSlice(item: Item, packet: Pick<WrappedAudioBuffer, 'timestamp' | 'duration'>, from: number) {
  const at = item.offset + (packet.timestamp - item.clip.start)
  const start = Math.max(item.offset, from, at)
  const end = Math.min(item.until, at + packet.duration)
  if (end <= start) return
  return { start, offset: start - at, duration: end - start }
}

function openSource(url: string) {
  const proxy = mergeReadableUrl(url, location.origin)
  return new UrlSource(url, {
    maxCacheSize: 16 * 1024 * 1024,
    getRetryDelay: () => null,
    // Try the browser cache / CDN first. The existing same-origin proxy supports ranges.
    async fetchFn(resource, init) {
      const response = await fetch(resource, init).catch(() => undefined)
      if (response?.ok) return response
      if (proxy !== url && !init?.signal?.aborted)
        return fetch(proxy, init)
      throw new Error('Cannot read timeline media')
    },
  })
}

// Each clip owns its decoders. Only a small window of pictures and audio is kept,
// independent of the length of the source or the number of clips on the timeline.
class ClipReader {
  private input?: Input
  private image?: HTMLImageElement
  private video?: AsyncGenerator<VideoSample, void>
  private audio?: AsyncGenerator<WrappedAudioBuffer, void>
  private frames: VideoSample[] = []
  private videoBusy = false
  private audioBusy = false
  private closed = false
  private ready = false
  error?: unknown
  packets: WrappedAudioBuffer[] = []
  audioEnd = 0

  constructor(readonly item: Item, readonly from: number) {
    this.audioEnd = from
    void this.open().catch(error => { this.error = error })
  }

  private async open() {
    const { clip, offset, until } = this.item
    if (clip.kind === 'image') {
      const image = new Image()
      image.src = clip.url
      await image.decode()
      this.image = image
      this.audioEnd = until
      this.ready = true
      return
    }
    const input = this.input = new Input({ formats: [MP4, QTFF, WEBM, MATROSKA], source: openSource(clip.url) })
    const [video, audio] = await Promise.all([
      input.getPrimaryVideoTrack(),
      clip.muted || clip.volume === 0 ? null : input.getPrimaryAudioTrack(),
    ])
    if (this.closed) return
    if (!video) throw new Error('Missing video track')
    const start = clip.start + (this.from - offset)
    this.video = new VideoSampleSink(video).samples(start, clip.end)
    if (audio)
      this.audio = new AudioBufferSink(audio).buffers(start, clip.end)
    else
      this.audioEnd = until
    this.fill(this.from)
  }

  fill(time: number) {
    if (this.closed || this.error) return
    if (this.video && !this.videoBusy && this.frames.length < 4)
      void this.readVideo().catch(error => { this.error = error })
    if (this.audio && !this.audioBusy && this.audioEnd < time + 0.5)
      void this.readAudio(time + 0.5).catch(error => { this.error = error })
  }

  private async readVideo() {
    this.videoBusy = true
    while (!this.closed && this.video && this.frames.length < 4) {
      const frame = await this.video.next()
      if (this.closed) {
        frame.value?.close()
        return
      }
      if (frame.done) {
        this.video = undefined
        if (!this.frames.length) throw new Error('Empty video interval')
        break
      }
      this.frames.push(frame.value)
      this.ready = true
    }
    this.videoBusy = false
  }

  private async readAudio(limit: number) {
    this.audioBusy = true
    while (!this.closed && this.audio && this.audioEnd < limit) {
      const packet = await this.audio.next()
      if (packet.done) {
        this.audioEnd = this.item.until
        this.audio = undefined
        break
      }
      this.packets.push(packet.value)
      this.audioEnd = Math.min(this.item.until, this.item.offset + packet.value.timestamp + packet.value.duration - this.item.clip.start)
    }
    this.audioBusy = false
  }

  get buffered() {
    return this.ready && this.audioEnd >= Math.min(this.item.until, this.from + 0.08)
  }

  picture(time: number) {
    const at = this.item.clip.start + (time - this.item.offset)
    while (this.frames[1] && this.frames[1].timestamp <= at)
      this.frames.shift()!.close()
    return this.image ?? this.frames[0]
  }

  dispose() {
    this.closed = true
    for (const frame of this.frames) frame.close()
    this.frames.length = 0
    this.input?.dispose()
    void this.video?.return().catch(() => {})
    void this.audio?.return().catch(() => {})
  }
}

export class TimelinePlayback {
  private track: ReturnType<typeof arrangeClips>
  private readers: ClipReader[] = []
  private nodes = new Set<AudioBufferSourceNode>()
  private output?: GainNode
  private epoch?: number
  private scheduled: number
  private previous?: Picture
  private incoming?: Picture

  constructor(clips: EditClip[], readonly start: number) {
    this.track = arrangeClips(clips)
    this.scheduled = start
    const index = this.track.items.findIndex(item => item.until > start)
    if (index >= 0) {
      this.readers.push(new ClipReader(this.track.items[index]!, start))
      this.prepareNext()
    }
  }

  private prepareNext() {
    const next = this.track.items[this.readers[0]!.item.index + 1]
    if (next) this.readers.push(new ClipReader(next, next.offset))
  }

  private schedule(reader: ClipReader) {
    const output = this.output!
    const { clip } = reader.item
    let destination = output
    if (reader.packets.length && clip.volume !== undefined && clip.volume !== 1) {
      destination = output.context.createGain()
      destination.gain.value = clip.volume
      destination.connect(output)
    }
    for (const packet of reader.packets) {
      const slice = audioSlice(reader.item, packet, this.scheduled)
      if (!slice) continue
      const source = output.context.createBufferSource()
      source.buffer = packet.buffer
      source.connect(destination)
      this.nodes.add(source)
      source.onended = () => this.nodes.delete(source)
      source.start(this.epoch! + slice.start, slice.offset, slice.duration)
    }
    reader.packets.length = 0
    this.scheduled = reader.audioEnd
  }

  // Web Audio is the master clock. Crossing a boundary never calls play(), seeks,
  // or waits for a DOM update. On underrun restart at the first unscheduled sample.
  tick(context: AudioContext, muted: boolean, main: HTMLCanvasElement, next: HTMLCanvasElement) {
    if (!this.output) {
      this.output = context.createGain()
      this.output.connect(context.destination)
    }
    this.output.gain.value = muted ? 0 : 1
    const now = context.currentTime
    const time = this.epoch === undefined ? this.start : Math.min(this.scheduled, Math.max(this.start, now - this.epoch))
    if (time >= this.track.total) return
    if (time >= this.readers[0]!.item.until) {
      this.readers.shift()!.dispose()
      this.prepareNext()
    }
    const [current, following] = this.readers
    if (!current || current.error) throw current?.error ?? new Error('Missing clip')
    current.fill(time)
    const waiting = !current.buffered || (this.scheduled <= time && current.audioEnd <= time)
    if (waiting) return { time, waiting, incoming: false }
    if (this.epoch === undefined || now >= this.epoch + this.scheduled)
      this.epoch = now + 0.025 - this.scheduled
    if (current.audioEnd > this.scheduled) this.schedule(current)
    if (following?.buffered && this.scheduled >= current.item.until && following.audioEnd > this.scheduled)
      this.schedule(following)
    const picture = current.picture(time)
    if (picture && picture !== this.previous) {
      draw(main, picture)
      this.previous = picture
    }
    const incoming = current.item.clip.transition && following?.picture(following.item.offset)
    if (incoming && incoming !== this.incoming) draw(next, incoming)
    this.incoming = incoming
    return { time, waiting: false, incoming: !!incoming }
  }

  dispose() {
    for (const node of this.nodes) node.stop()
    this.nodes.clear()
    this.output?.disconnect()
    for (const reader of this.readers) reader.dispose()
    this.readers.length = 0
  }
}

function draw(target: HTMLCanvasElement, picture: Picture) {
  const ctx = target.getContext('2d')!
  ctx.fillStyle = 'black'
  ctx.fillRect(0, 0, target.width, target.height)
  if (!(picture instanceof HTMLImageElement)) {
    picture.drawWithFit(ctx, { fit: 'contain' })
    return
  }
  const { naturalWidth: width, naturalHeight: height } = picture
  const scale = Math.min(target.width / width, target.height / height)
  ctx.drawImage(picture, (target.width - width * scale) / 2, (target.height - height * scale) / 2, width * scale, height * scale)
}
