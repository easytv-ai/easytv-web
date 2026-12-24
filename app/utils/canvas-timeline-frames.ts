import type { EditClip } from './canvas-timeline'

export const FRAME_WIDTH = 144
export const FRAME_HEIGHT = 100

type Frame = { source: string, time: number, image: HTMLCanvasElement }
type Request = {
  start: number
  end: number
  cells: (Frame | undefined)[]
  paint: (cells: (Frame | undefined)[]) => void
}

// Each cell covers a half-open interval in the source, independent of the UI's zoom.
function place(request: Request, frame: Frame) {
  const { start, end, cells } = request
  if (frame.time < start || frame.time >= end) return false
  const index = Math.min(cells.length - 1, Math.floor((frame.time - start) / (end - start) * cells.length))
  if (cells[index]) return false
  cells[index] = frame
  return true
}

function thumbnail(media: HTMLVideoElement | HTMLImageElement, width: number, height: number) {
  if (!width || !height) return
  const canvas = document.createElement('canvas')
  // Keep the original aspect ratio for the monitor, with the same pixel budget per frame.
  const scale = Math.min(1, Math.sqrt(FRAME_WIDTH * FRAME_HEIGHT / (width * height)))
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.drawImage(media, 0, 0, canvas.width, canvas.height)
  return canvas
}

// One decoder per source. The node, dock and split clips can subscribe to it together.
function decode(src: string, still: boolean, requests: Set<Request>, save: (time: number, image: HTMLCanvasElement) => void, done: () => void) {
  if (still) {
    const img = new Image()
    img.onload = () => {
      const image = thumbnail(img, img.naturalWidth, img.naturalHeight)
      if (image) save(0, image)
      done()
    }
    img.onerror = done
    img.src = src
    return () => { img.onload = img.onerror = null }
  }

  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  let time = 0
  function next() {
    const request = requests.values().next().value
    if (!request) return done()
    const { start, end, cells } = request
    const i = cells.indexOf(undefined)
    // Even at t=0, wait for seeked. A draw during loadeddata can still be transparent.
    time = i === 0 ? start : start + (i + 0.5) * (end - start) / cells.length
    video.currentTime = time
  }
  function capture() {
    const image = thumbnail(video, video.videoWidth, video.videoHeight)
    if (!image) return done()
    save(time, image)
    next()
  }
  video.onloadeddata = () => {
    video.onloadeddata = null
    next()
  }
  video.onseeked = capture
  video.onerror = done
  video.src = src
  return () => {
    video.onloadeddata = video.onseeked = video.onerror = null
    video.removeAttribute('src')
    video.load()
  }
}

// Scoped to the workspace. 384 RGBA thumbnails occupy about 21 MiB.
export function createTimelineFrames(limit = 384) {
  const cache = new Set<Frame>()
  const jobs = new Map<string, { requests: Set<Request>, stop: () => void }>()

  function nearest(src: string, clip: EditClip, time: number) {
    const source = clip.kind + ':' + src
    let best: Frame | undefined
    for (const frame of cache) {
      if (frame.source !== source || frame.time < clip.start || frame.time >= clip.end) continue
      if (!best || Math.abs(frame.time - time) < Math.abs(best.time - time))
        best = frame
    }
    return best?.image
  }

  function subscribe(src: string, clip: EditClip, count: number, paint: Request['paint']) {
    const still = clip.kind === 'image'
    const source = clip.kind + ':' + src
    const request: Request = {
      start: still ? 0 : clip.start, end: still ? 1 : clip.end,
      cells: Array(still ? 1 : count).fill(undefined), paint,
    }
    if (!src || !Number.isFinite(request.end - request.start) || !(request.end > request.start)) return
    for (const frame of cache) {
      if (frame.source === source) place(request, frame)
    }
    for (const frame of request.cells) {
      if (!frame) continue
      cache.delete(frame)
      cache.add(frame)
    }
    if (request.cells.some(Boolean)) paint(request.cells)
    if (!request.cells.includes(undefined)) return

    let job = jobs.get(source)
    if (!job) {
      const requests = new Set<Request>()
      const save = (time: number, image: HTMLCanvasElement) => {
        const frame = { source, time, image }
        cache.add(frame)
        if (cache.size > limit) cache.delete(cache.values().next().value!)
        for (const item of requests) {
          if (!place(item, frame)) continue
          item.paint(item.cells)
          if (!item.cells.includes(undefined)) {
            requests.delete(item)
            item.cells = []
          }
        }
      }
      const stop = () => {
        release()
        jobs.delete(source)
      }
      const release = decode(src, still, requests, save, stop)
      job = { requests, stop }
      jobs.set(source, job)
    }
    job.requests.add(request)
    return () => {
      if (!job.requests.delete(request)) return
      // The replacement strip subscribes after its resize and visibility observers
      // run. Don't abort an in-flight video request in the intervening layout pass.
      if (!job.requests.size && jobs.get(source) === job) {
        setTimeout(() => {
          if (!job.requests.size && jobs.get(source) === job) job.stop()
        }, 250)
      }
    }
  }
  return { subscribe, nearest }
}
