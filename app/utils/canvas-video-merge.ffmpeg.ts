/**
 * 浏览器里用 ffmpeg.wasm 把多段视频拼成一条 mp4。
 * 核心文件随前端发布，不走第三方 CDN。只在用户点「合并」时加载。
 */

import { authUserHeaders } from '~/utils/auth-user'
import { arrangeClips, drawCaption, fitLayers, sceneArgs, sceneTimes, timelineArgs, type EditClip, type EditLayer, type RenderLayer } from '~/utils/canvas-timeline'
import { canCopyTimelineVideo, timelineCopyPlan, validTimelineCopy, type CopyInput, type TimelineStream } from '~/utils/canvas-timeline-copy'
import { renderScore } from '~/utils/canvas-agent-score'
import { resolveMediaUrl } from '~/utils/media'
import {
  concatOutputTruncated,
  extractAudioArgs,
  speechAudioArgs,
  keepRanges,
  mergeReadableUrl,
  mergeReencodeArgs,
  mergeToTsArgs,
  mergeTsConcatArgs,
  MergeVideoError,
  mixBgmArgs,
  mixBgmFade,
  mixBgmFilter,
  mixBgmVolume,
  muteVideoCopyArgs,
  muteVideoReencodeArgs,
  parseClockDuration,
  parseSilenceIntervals,
  removeSilenceAudioArgs,
  removeSilenceVideoArgs,
  silenceDetectArgs,
  silenceKeepTotal,
  silenceSelectExpr,
  isWholeClipSilence,
  SILENCE_MAX_SEGMENTS,
  trimCopyArgs,
  trimVideoArgs,
  videoCropArgs,
  videoCropFilter,
  type MergeVideoProgress,
  type VideoCropRect,
} from '~/utils/canvas-video-merge'

type FfmpegHandle = {
  load: (config: { coreURL: string, wasmURL: string }) => Promise<unknown>
  writeFile: (path: string, data: Uint8Array) => Promise<unknown>
  readFile: (path: string) => Promise<Uint8Array | string>
  deleteFile: (path: string) => Promise<unknown>
  exec: (args: string[]) => Promise<number>
  ffprobe: (args: string[]) => Promise<number>
  on: {
    (event: 'progress', callback: (event: { progress: number }) => void): void
    (event: 'log', callback: (event: { message: string }) => void): void
  }
  off: {
    (event: 'progress', callback: (event: { progress: number }) => void): void
    (event: 'log', callback: (event: { message: string }) => void): void
  }
  terminate?: () => void
}

let ffmpegPromise: Promise<FfmpegHandle> | null = null

async function loadFfmpeg(onProgress?: (progress: MergeVideoProgress) => void) {
  if (!ffmpegPromise) {
    ffmpegPromise = (async () => {
      const { FFmpeg } = await import('@ffmpeg/ffmpeg')
      const { toBlobURL } = await import('@ffmpeg/util')
      const core = await import('@ffmpeg/core?url')
      const wasm = await import('@ffmpeg/core/wasm?url')
      const ffmpeg = new FFmpeg() as FfmpegHandle
      onProgress?.({ phase: 'loading', progress: 0 })
      let coreURL = ''
      let wasmURL = ''
      try {
        coreURL = await toBlobURL(core.default, 'text/javascript')
        wasmURL = await toBlobURL(wasm.default, 'application/wasm')
        await ffmpeg.load({ coreURL, wasmURL })
      }
      catch (cause) {
        ffmpeg.terminate?.()
        throw new MergeVideoError('load', cause instanceof Error ? cause.message : undefined)
      }
      finally {
        // 核心已经装进 worker，这两份拷贝不再需要
        if (coreURL)
          URL.revokeObjectURL(coreURL)
        if (wasmURL)
          URL.revokeObjectURL(wasmURL)
      }
      return ffmpeg
    })()
  }
  try {
    return await ffmpegPromise
  }
  catch (error) {
    ffmpegPromise = null
    throw error
  }
}

/**
 * 全站共用一个 ffmpeg 实例，虚拟文件系统里的文件名也是固定的。
 * 两个作业同时跑会互相覆盖输入输出，所以排队一个一个来。
 */
let ffmpegQueue: Promise<unknown> = Promise.resolve()
let ffmpegWaiting = 0
let ffmpegIdleTimer: number | undefined
/** 空闲这么久就把实例销毁：wasm 内存只涨不退，处理过大文件后会一直占着 */
const FFMPEG_IDLE_MS = 3 * 60 * 1000

function releaseIdleFfmpeg() {
  ffmpegIdleTimer = undefined
  if (ffmpegWaiting > 0 || !ffmpegPromise)
    return
  const loaded = ffmpegPromise
  ffmpegPromise = null
  void loaded.then(ffmpeg => ffmpeg.terminate?.()).catch(() => undefined)
}

function serial<A extends unknown[], R>(job: (...args: A) => Promise<R>) {
  return (...args: A): Promise<R> => {
    ffmpegWaiting += 1
    if (ffmpegIdleTimer !== undefined) {
      window.clearTimeout(ffmpegIdleTimer)
      ffmpegIdleTimer = undefined
    }
    const run = ffmpegQueue.then(() => job(...args))
    ffmpegQueue = run.catch(() => undefined).then(() => {
      ffmpegWaiting -= 1
      if (ffmpegWaiting === 0 && typeof window !== 'undefined')
        ffmpegIdleTimer = window.setTimeout(releaseIdleFfmpeg, FFMPEG_IDLE_MS)
    })
    return run
  }
}

function wait(ms: number) {
  return new Promise(resolve => window.setTimeout(resolve, ms))
}

async function fetchFailStatus(response: Response) {
  const status = response.status
  try {
    const body = await response.json() as { statusMessage?: string, message?: string }
    const text = String(body.statusMessage || body.message || '').trim()
    if (text)
      return `${status} ${text}`
  }
  catch {}
  return status
}

function canRetryFetch(error: unknown) {
  if (!(error instanceof MergeVideoError) || error.code !== 'fetch')
    return true
  const status = Number(String(error.detail ?? '').match(/^\d+/)?.[0])
  if (!Number.isFinite(status) || status <= 0)
    return true
  return status >= 500
}

/** 同源和带 CORS 的地址直接拉，才能用到播放器已经缓存的那一份。没有 CORS 再走本站代理。 */
async function openVideo(url: string) {
  const proxied = mergeReadableUrl(url, window.location.origin)
  if (proxied === url)
    return fetch(url)
  try {
    const direct = await fetch(url, { mode: 'cors', cache: 'force-cache' })
    if (direct.ok)
      return direct
    await direct.body?.cancel()
  }
  catch {
    // 跨域没有 CORS 头时浏览器会直接拒绝
  }
  const headers: Record<string, string> = {}
  const apiBase = String(useRuntimeConfig().public.apiBaseUrl || '').replace(/\/$/, '')
  if (apiBase && url.startsWith(apiBase))
    Object.assign(headers, authUserHeaders())
  return fetch(proxied, { headers, cache: 'force-cache' })
}

async function readVideoBlob(url: string) {
  let last: unknown
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await openVideo(url)
      if (!response.ok)
        throw new MergeVideoError('fetch', await fetchFailStatus(response))
      return await response.blob()
    }
    catch (cause) {
      last = cause instanceof MergeVideoError
        ? cause
        : new MergeVideoError('fetch', cause instanceof Error ? cause.message : 'network')
      if (!canRetryFetch(last) || attempt === 2)
        throw last
      await wait(400 * (attempt + 1))
    }
  }
  throw last instanceof MergeVideoError ? last : new MergeVideoError('fetch', 'network')
}

async function readAllVideos(
  urls: string[],
  onProgress?: (progress: MergeVideoProgress) => void,
) {
  const blobs = new Array<Blob>(urls.length)
  let cursor = 0
  let done = 0
  async function next() {
    while (cursor < urls.length) {
      const index = cursor
      cursor += 1
      const blob = await readVideoBlob(urls[index] || '')
      if (!blob.size)
        throw new MergeVideoError('read', index + 1)
      blobs[index] = blob
      done += 1
      onProgress?.({
        phase: 'reading',
        progress: Math.round((done / urls.length) * 45),
        index: done,
        total: urls.length,
      })
    }
  }
  const workers = Math.min(3, urls.length)
  await Promise.all(Array.from({ length: workers }, () => next()))
  return blobs
}

/** 按传入顺序拼接。至少两段，地址要是浏览器能拉到的绝对地址。 */
async function mergeVideoBlobsJob(
  urls: string[],
  onProgress?: (progress: MergeVideoProgress) => void,
) {
  if (!import.meta.client)
    throw new MergeVideoError('browser')
  if (urls.length < 2)
    throw new MergeVideoError('needTwo')
  const ffmpeg = await loadFfmpeg(onProgress)
  const { fetchFile } = await import('@ffmpeg/util')
  const names: string[] = []
  try {
    const blobs = await readAllVideos(urls, onProgress)
    const inputBytes: number[] = []
    for (let index = 0; index < blobs.length; index += 1) {
      const name = `input-${index}.mp4`
      inputBytes.push(blobs[index]!.size)
      await ffmpeg.writeFile(name, await fetchFile(blobs[index]!))
      names.push(name)
      blobs[index] = new Blob()
    }
    onProgress?.({ phase: 'encoding', progress: 55 })
    let exitCode = 1
    const tsNames: string[] = []
    try {
      exitCode = await concatWithTimeline(ffmpeg, names, tsNames, (done, total) => {
        onProgress?.({
          phase: 'encoding',
          progress: Math.min(96, 55 + Math.round((done / Math.max(1, total)) * 41)),
        })
      })
      if (exitCode === 0) {
        const copied = await outputBlob(ffmpeg, 'merged.mp4')
        if (!concatOutputTruncated(copied.size, inputBytes))
          return copied
        exitCode = 1
      }
      if (exitCode !== 0) {
        await ffmpeg.deleteFile('merged.mp4').catch(() => undefined)
        const onEncode = ({ progress }: { progress: number }) => {
          const value = Number(progress)
          if (!Number.isFinite(value))
            return
          onProgress?.({
            phase: 'encoding',
            progress: Math.min(99, 96 + Math.round(Math.max(0, Math.min(1, value)) * 3)),
          })
        }
        ffmpeg.on('progress', onEncode)
        try {
          exitCode = await ffmpeg.exec(mergeReencodeArgs(names, true))
          if (exitCode !== 0) {
            await ffmpeg.deleteFile('merged.mp4').catch(() => undefined)
            exitCode = await ffmpeg.exec(mergeReencodeArgs(names, false))
          }
        }
        finally {
          ffmpeg.off('progress', onEncode)
        }
      }
    }
    finally {
      await Promise.all(tsNames.map(file => ffmpeg.deleteFile(file).catch(() => undefined)))
    }
    if (exitCode !== 0)
      throw new MergeVideoError('encode')
    return await outputBlob(ffmpeg, 'merged.mp4')
  }
  finally {
    await Promise.all([...names, 'merged.mp4'].map(file => ffmpeg.deleteFile(file).catch(() => undefined)))
  }
}

/** 抽出 16k 单声道音轨，给语音转字幕用。 */
async function extractSpeechBlobJob(
  url: string,
  onProgress?: (progress: MergeVideoProgress) => void,
) {
  if (!import.meta.client)
    throw new MergeVideoError('browser')
  const report = (progress: MergeVideoProgress) => onProgress?.({ ...progress, job: 'split-av' })
  const ffmpeg = await loadFfmpeg(report)
  const input = 'speech-in'
  const output = 'speech.m4a'
  try {
    report({ phase: 'reading', progress: 12 })
    await writeSource(ffmpeg, url, input)
    report({ phase: 'encoding', progress: 40 })
    const code = await ffmpeg.exec(speechAudioArgs(input, output))
    if (code !== 0)
      throw new MergeVideoError('encode')
    return await outputBlob(ffmpeg, output, 'audio/mp4')
  }
  finally {
    await Promise.all([input, output].map(file => ffmpeg.deleteFile(file).catch(() => undefined)))
  }
}

/**
 * 片段重拍拼接：源视频的头、新片段、源视频的尾。
 * 新片段比选区长就裁到选区长度；某一头贴着片头或片尾就省掉。
 */
export async function stitchRetakeBlob(
  sourceUrl: string,
  clipUrl: string,
  range: { start: number, end: number, duration: number },
  onProgress?: (progress: MergeVideoProgress) => void,
) {
  if (!import.meta.client)
    throw new MergeVideoError('browser')
  const start = Math.max(0, range.start)
  const end = Math.max(start, range.end)
  const total = Math.max(end, range.duration)
  const owned: string[] = []
  try {
    const parts: string[] = []
    if (start > 0.2) {
      const head = await trimVideoBlob(sourceUrl, 0, start, onProgress)
      const url = URL.createObjectURL(head)
      owned.push(url)
      parts.push(url)
    }
    const span = Math.max(0.3, end - start)
    let middle: Blob
    try {
      middle = await trimVideoBlob(clipUrl, 0, span, onProgress)
    }
    catch {
      middle = await readVideoBlob(clipUrl)
    }
    const midUrl = URL.createObjectURL(middle)
    owned.push(midUrl)
    parts.push(midUrl)
    if (total - end > 0.2) {
      const tail = await trimVideoBlob(sourceUrl, end, total, onProgress)
      const url = URL.createObjectURL(tail)
      owned.push(url)
      parts.push(url)
    }
    if (parts.length < 2)
      return await readVideoBlob(parts[0] || clipUrl)
    return await mergeVideoBlobs(parts, onProgress)
  }
  finally {
    for (const url of owned)
      URL.revokeObjectURL(url)
  }
}

/** 浏览器里裁一段。start / end 是秒。 */
async function trimVideoBlobJob(
  url: string,
  start: number,
  end: number,
  onProgress?: (progress: MergeVideoProgress) => void,
  usage?: 'reference',
) {
  if (!import.meta.client)
    throw new MergeVideoError('browser')
  if (!(end > start + 0.05))
    throw new MergeVideoError('encode')
  const report = (progress: MergeVideoProgress) => onProgress?.({ ...progress, job: 'trim' })
  const ffmpeg = await loadFfmpeg(report)
  const input = 'cut-in.mp4'
  const output = 'cut-out.mp4'
  try {
    report({ phase: 'reading', progress: 12 })
    await writeSource(ffmpeg, url, input)
    report({ phase: 'encoding', progress: 40 })
    const code = await encodeRangeAccurate(ffmpeg, input, output, start, end, (progress) => {
      report({ phase: 'encoding', progress: 40 + Math.round(progress * 55) })
    }, usage)
    if (code !== 0)
      throw new MergeVideoError('encode')
    return await outputBlob(ffmpeg, output)
  }
  finally {
    await Promise.all([input, output].map(file => ffmpeg.deleteFile(file).catch(() => undefined)))
  }
}

/**
 * 按区间切成多段。每段都重编码，保证画面从分割点开始，
 * 不走关键帧拷贝（拷贝经常把整段或切点前的画面留在文件里）。
 */
async function splitVideoPartsJob(
  url: string,
  ranges: Array<{ start: number, end: number }>,
  onProgress?: (progress: MergeVideoProgress) => void,
  usage?: 'reference',
) {
  if (!import.meta.client)
    throw new MergeVideoError('browser')
  if (ranges.length < 2 || ranges.some(range => !(range.end > range.start + 0.05)))
    throw new MergeVideoError('encode')
  const report = (progress: MergeVideoProgress) => onProgress?.({ ...progress, job: 'split' })
  const ffmpeg = await loadFfmpeg(report)
  const input = 'split-in.mp4'
  const names = ranges.map((_, index) => `split-part-${index}.mp4`)
  try {
    report({ phase: 'reading', progress: 8, index: 0, total: ranges.length })
    await writeSource(ffmpeg, url, input)
    const blobs: Blob[] = []
    const span = 84 / ranges.length
    for (let index = 0; index < ranges.length; index += 1) {
      const range = ranges[index]!
      const name = names[index]!
      const base = 12 + Math.round(index * span)
      report({ phase: 'encoding', progress: base, index: index + 1, total: ranges.length })
      const code = await encodeRangeAccurate(ffmpeg, input, name, range.start, range.end, (progress) => {
        report({
          phase: 'encoding',
          progress: Math.min(96, base + Math.round(progress * span)),
          index: index + 1,
          total: ranges.length,
        })
      }, usage)
      if (code !== 0)
        throw new MergeVideoError('encode')
      blobs.push(await outputBlob(ffmpeg, name))
      await ffmpeg.deleteFile(name).catch(() => undefined)
    }
    return blobs
  }
  finally {
    await Promise.all([input, ...names].map(file => ffmpeg.deleteFile(file).catch(() => undefined)))
  }
}

/** 在 at 秒处切成前后两段。 */
export async function splitVideoBlob(
  url: string,
  at: number,
  duration: number,
  onProgress?: (progress: MergeVideoProgress) => void,
) {
  if (!(at >= 0.3) || !(duration > at + 0.3))
    throw new MergeVideoError('encode')
  const [head, tail] = await splitVideoParts(url, [
    { start: 0, end: at },
    { start: at, end: duration },
  ], onProgress)
  return { head: head!, tail: tail! }
}

async function writeSource(ffmpeg: FfmpegHandle, url: string, name: string) {
  const blob = await readVideoBlob(url)
  if (!blob.size)
    throw new MergeVideoError('read', 1)
  const { fetchFile } = await import('@ffmpeg/util')
  await ffmpeg.writeFile(name, await fetchFile(blob))
}

/** 分割必须重编码。关键帧拷贝的文件经常仍从切点之前开始播。 */
async function encodeRangeAccurate(
  ffmpeg: FfmpegHandle,
  input: string,
  output: string,
  start: number,
  end: number,
  onRatio?: (progress: number) => void,
  usage?: 'reference',
) {
  const onEncode = ({ progress }: { progress: number }) => {
    const value = Number(progress)
    if (Number.isFinite(value))
      onRatio?.(Math.max(0, Math.min(1, value)))
  }
  ffmpeg.on('progress', onEncode)
  try {
    if (usage === 'reference') {
      const fast = await ffmpeg.exec(trimVideoArgs(input, output, start, end, true, usage))
      if (fast === 0)
        return fast
      await ffmpeg.deleteFile(output).catch(() => undefined)
    }
    let code = await ffmpeg.exec(trimVideoArgs(input, output, start, end, true))
    if (code !== 0) {
      await ffmpeg.deleteFile(output).catch(() => undefined)
      code = await ffmpeg.exec(trimVideoArgs(input, output, start, end, false))
    }
    return code
  }
  finally {
    ffmpeg.off('progress', onEncode)
  }
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- 先拷贝后重编码的备用实现，目前没有调用方；确认不要了再删
async function encodeRange(
  ffmpeg: FfmpegHandle,
  input: string,
  output: string,
  start: number,
  end: number,
  onRatio?: (progress: number) => void,
) {
  const onEncode = ({ progress }: { progress: number }) => {
    const value = Number(progress)
    if (Number.isFinite(value))
      onRatio?.(Math.max(0, Math.min(1, value)))
  }
  ffmpeg.on('progress', onEncode)
  try {
    let code = await ffmpeg.exec(trimCopyArgs(input, output, start, end))
    if (code !== 0) {
      await ffmpeg.deleteFile(output).catch(() => undefined)
      code = await ffmpeg.exec(trimVideoArgs(input, output, start, end, true))
    }
    if (code !== 0) {
      await ffmpeg.deleteFile(output).catch(() => undefined)
      code = await ffmpeg.exec(trimVideoArgs(input, output, start, end, false))
    }
    return code
  }
  finally {
    ffmpeg.off('progress', onEncode)
  }
}

async function outputBlob(ffmpeg: FfmpegHandle, name: string, mime = 'video/mp4') {
  const output = await ffmpeg.readFile(name)
  if (typeof output === 'string' || !output.byteLength)
    throw new MergeVideoError('encode')
  const copy = new ArrayBuffer(output.byteLength)
  new Uint8Array(copy).set(output)
  return new Blob([copy], { type: mime })
}

async function execLogged(ffmpeg: FfmpegHandle, args: string[]) {
  const lines: string[] = []
  const onLog = ({ message }: { message: string }) => {
    if (message)
      lines.push(message)
  }
  ffmpeg.on('log', onLog)
  try {
    const code = await ffmpeg.exec(args)
    return { code, log: lines.join('\n') }
  }
  finally {
    ffmpeg.off('log', onLog)
  }
}

async function copyFile(ffmpeg: FfmpegHandle, from: string, to: string) {
  const data = await ffmpeg.readFile(from)
  if (typeof data === 'string')
    throw new MergeVideoError('encode')
  await ffmpeg.writeFile(to, data)
}

/** 抽出音轨 + 无声画面。没有音轨时抛 noAudio。 */
async function splitAvBlobsJob(
  url: string,
  onProgress?: (progress: MergeVideoProgress) => void,
) {
  if (!import.meta.client)
    throw new MergeVideoError('browser')
  const report = (progress: MergeVideoProgress) => onProgress?.({ ...progress, job: 'split-av' })
  const ffmpeg = await loadFfmpeg(report)
  const input = 'split-av-in.mp4'
  const audioOut = 'split-av-audio.m4a'
  const videoOut = 'split-av-mute.mp4'
  try {
    report({ phase: 'reading', progress: 12 })
    await writeSource(ffmpeg, url, input)
    report({ phase: 'encoding', progress: 40 })
    const audio = await ffmpeg.exec(extractAudioArgs(input, audioOut))
    if (audio !== 0)
      throw new MergeVideoError('noAudio')
    report({ phase: 'encoding', progress: 70 })
    let mute = await ffmpeg.exec(muteVideoCopyArgs(input, videoOut))
    if (mute !== 0) {
      await ffmpeg.deleteFile(videoOut).catch(() => undefined)
      mute = await ffmpeg.exec(muteVideoReencodeArgs(input, videoOut))
    }
    if (mute !== 0)
      throw new MergeVideoError('encode')
    return {
      audio: await outputBlob(ffmpeg, audioOut, 'audio/mp4'),
      video: await outputBlob(ffmpeg, videoOut),
    }
  }
  finally {
    await Promise.all([input, audioOut, videoOut].map(file => ffmpeg.deleteFile(file).catch(() => undefined)))
  }
}

/** 去停顿。没检测到可剪的停顿时仍交回一份拷贝，warning = no_silence。 */
async function removeSilenceBlobJob(
  url: string,
  duration: number,
  kind: 'video' | 'audio',
  onProgress?: (progress: MergeVideoProgress) => void,
) {
  if (!import.meta.client)
    throw new MergeVideoError('browser')
  const report = (progress: MergeVideoProgress) => onProgress?.({ ...progress, job: 'silence' })
  const ffmpeg = await loadFfmpeg(report)
  const input = kind === 'audio' ? 'silence-in.m4a' : 'silence-in.mp4'
  const output = kind === 'audio' ? 'silence-out.m4a' : 'silence-out.mp4'
  const mime = kind === 'audio' ? 'audio/mp4' : 'video/mp4'
  try {
    report({ phase: 'reading', progress: 10 })
    await writeSource(ffmpeg, url, input)
    report({ phase: 'encoding', progress: 28 })
    const detected = await execLogged(ffmpeg, silenceDetectArgs(input))
    if (detected.code !== 0)
      throw new MergeVideoError('noAudio')
    const total = duration > 0.2 ? duration : parseClockDuration(detected.log)
    const silences = parseSilenceIntervals(detected.log, total)
    const keep = isWholeClipSilence(silences, total) ? null : keepRanges(silences, total)
    const skip = !keep?.length
      || keep.length > SILENCE_MAX_SEGMENTS
      || silenceKeepTotal(keep) >= total - 0.05
    report({ phase: 'encoding', progress: 55 })
    if (skip) {
      await copyFile(ffmpeg, input, output)
      return { blob: await outputBlob(ffmpeg, output, mime), warning: 'no_silence' as const }
    }
    const expr = silenceSelectExpr(keep)
    const code = await ffmpeg.exec(
      kind === 'audio' ? removeSilenceAudioArgs(input, output, expr) : removeSilenceVideoArgs(input, output, expr),
    )
    if (code !== 0)
      throw new MergeVideoError('encode')
    return { blob: await outputBlob(ffmpeg, output, mime), warning: '' as const }
  }
  finally {
    await Promise.all([input, output].map(file => ffmpeg.deleteFile(file).catch(() => undefined)))
  }
}

/** 把一条音频循环铺进视频时长，尾部淡出后和原声混合。 */
async function mixBgmBlobsJob(
  videoUrl: string,
  audioUrl: string,
  duration: number,
  volume?: number,
  onProgress?: (progress: MergeVideoProgress) => void,
) {
  if (!import.meta.client)
    throw new MergeVideoError('browser')
  if (!(duration > 0.3))
    throw new MergeVideoError('encode')
  const report = (progress: MergeVideoProgress) => onProgress?.({ ...progress, job: 'mix' })
  const ffmpeg = await loadFfmpeg(report)
  const videoIn = 'mix-v.mp4'
  const audioIn = 'mix-a.m4a'
  const output = 'mix-out.mp4'
  const fade = mixBgmFade(duration)
  const vol = mixBgmVolume(volume)
  try {
    report({ phase: 'reading', progress: 10 })
    await writeSource(ffmpeg, videoUrl, videoIn)
    report({ phase: 'reading', progress: 22 })
    await writeSource(ffmpeg, audioUrl, audioIn)
    report({ phase: 'encoding', progress: 40 })
    const attempts: Array<{ hasAudio: boolean, copyVideo: boolean }> = [
      { hasAudio: true, copyVideo: true },
      { hasAudio: false, copyVideo: true },
      { hasAudio: true, copyVideo: false },
      { hasAudio: false, copyVideo: false },
    ]
    let code = 1
    for (const attempt of attempts) {
      await ffmpeg.deleteFile(output).catch(() => undefined)
      const filter = mixBgmFilter(attempt.hasAudio, vol, fade.start, fade.length)
      const audioMap = attempt.hasAudio ? '[a]' : '[bg]'
      code = await ffmpeg.exec(mixBgmArgs(videoIn, audioIn, filter, audioMap, output, duration, attempt.copyVideo))
      if (code === 0)
        break
    }
    if (code !== 0)
      throw new MergeVideoError('encode')
    return await outputBlob(ffmpeg, output)
  }
  finally {
    await Promise.all([videoIn, audioIn, output].map(file => ffmpeg.deleteFile(file).catch(() => undefined)))
  }
}

/** 按归一化框裁画面，优先保留音轨。 */
async function cropVideoBlobJob(
  url: string,
  rect: VideoCropRect,
  onProgress?: (progress: MergeVideoProgress) => void,
) {
  if (!import.meta.client)
    throw new MergeVideoError('browser')
  const report = (progress: MergeVideoProgress) => onProgress?.({ ...progress, job: 'crop' })
  const ffmpeg = await loadFfmpeg(report)
  const input = 'crop-in.mp4'
  const output = 'crop-out.mp4'
  const filter = videoCropFilter(rect)
  try {
    report({ phase: 'reading', progress: 12 })
    await writeSource(ffmpeg, url, input)
    report({ phase: 'encoding', progress: 40 })
    let code = await ffmpeg.exec(videoCropArgs(input, output, filter, true))
    if (code !== 0) {
      await ffmpeg.deleteFile(output).catch(() => undefined)
      code = await ffmpeg.exec(videoCropArgs(input, output, filter, false))
    }
    if (code !== 0)
      throw new MergeVideoError('encode')
    return await outputBlob(ffmpeg, output)
  }
  finally {
    await Promise.all([input, output].map(file => ffmpeg.deleteFile(file).catch(() => undefined)))
  }
}

const VIDEO_BITSTREAM_FILTERS = ['h264_mp4toannexb', 'hevc_mp4toannexb']

async function writeTransportStream(ffmpeg: FfmpegHandle, input: string, output: string) {
  for (const filter of VIDEO_BITSTREAM_FILTERS) {
    const code = await ffmpeg.exec(mergeToTsArgs(input, output, filter))
    if (code === 0)
      return true
    await ffmpeg.deleteFile(output).catch(() => undefined)
  }
  const code = await ffmpeg.exec(mergeToTsArgs(input, output))
  if (code === 0)
    return true
  await ffmpeg.deleteFile(output).catch(() => undefined)
  return false
}

/** 每段先收成 MPEG-TS 再接上，后一段的时间才会从成片结尾继续。 */
async function concatWithTimeline(
  ffmpeg: FfmpegHandle,
  names: string[],
  tsNames: string[],
  onStep?: (done: number, total: number) => void,
) {
  const total = names.length + 1
  onStep?.(0, total)
  for (let index = 0; index < names.length; index += 1) {
    const tsName = `part-${index}.ts`
    const ready = await writeTransportStream(ffmpeg, names[index] || '', tsName)
    if (!ready)
      return 1
    tsNames.push(tsName)
    onStep?.(index + 1, total)
  }
  let code = await ffmpeg.exec(mergeTsConcatArgs(tsNames, true))
  if (code !== 0) {
    await ffmpeg.deleteFile('merged.mp4').catch(() => undefined)
    code = await ffmpeg.exec(mergeTsConcatArgs(tsNames, false))
  }
  if (code === 0)
    onStep?.(total, total)
  return code
}

const DISTILL_FRAME_WIDTH = 1280
const DISTILL_FRAME_INSET = 0.3

function spreadInputName(source: Blob | string) {
  const name = typeof source === 'string'
    ? source.split('?')[0]?.split('#')[0] || ''
    : ('name' in source ? String((source as File).name || '') : '')
  const ext = name.split('.').pop()?.toLowerCase() || ''
  if (ext === 'mov' || ext === 'webm' || ext === 'm4v' || ext === 'mkv')
    return `spread-in.${ext}`
  return 'spread-in.mp4'
}

/** 与后端 spreadFrameTimes 同一口径：均匀铺满，末尾内收 0.3 秒。 */
export function spreadDistillFrameTimes(duration: number, count: number) {
  const n = Math.max(1, Math.floor(count) || 1)
  const end = Math.max(0, duration - DISTILL_FRAME_INSET)
  if (end < 0.2 || n === 1)
    return [0]
  const times: number[] = []
  for (let i = 0; i < n; i++)
    times.push(Math.round((end * i) / (n - 1) * 1000) / 1000)
  return times
}

/** 从视频里均匀抽出几张 jpg。本地 File 直接写进 wasm，不再走服务端 ffmpeg。 */
async function extractSpreadFrameBlobsJob(
  source: Blob | string,
  duration: number,
  count = 2,
) {
  if (!import.meta.client)
    throw new MergeVideoError('browser')
  const ffmpeg = await loadFfmpeg()
  const { fetchFile } = await import('@ffmpeg/util')
  const input = spreadInputName(source)
  const outs: string[] = []
  try {
    if (typeof source === 'string')
      await writeSource(ffmpeg, source, input)
    else
      await ffmpeg.writeFile(input, await fetchFile(source))
    const blobs: Blob[] = []
    for (const start of spreadDistillFrameTimes(duration, count)) {
      const out = `spread-${outs.length}.jpg`
      outs.push(out)
      let at = start
      for (let attempt = 0; attempt < 3 && at >= 0; attempt++) {
        const args = ['-y']
        if (at > 0)
          args.push('-ss', at.toFixed(3))
        args.push('-i', input, '-vf', `scale=${DISTILL_FRAME_WIDTH}:-2`, '-frames:v', '1', '-q:v', '3', out)
        const code = await ffmpeg.exec(args)
        if (code === 0) {
          // 估算时长越过片尾时，FFmpeg 可能成功退出但没有写出文件。
          const frame = await outputBlob(ffmpeg, out, 'image/jpeg').catch(() => null)
          if (frame) {
            blobs.push(frame)
            break
          }
        }
        await ffmpeg.deleteFile(out).catch(() => undefined)
        at = Math.round(Math.max(0, at - 0.5) * 1000) / 1000
      }
    }
    if (!blobs.length)
      throw new MergeVideoError('encode')
    return blobs
  }
  finally {
    await Promise.all([input, ...outs].map(file => ffmpeg.deleteFile(file).catch(() => undefined)))
  }
}

export const hasTimelineAudio = serial(async (url: string) => {
  const ffmpeg = await loadFfmpeg()
  try {
    await writeSource(ffmpeg, url, 'probe.mp4')
    return /Stream #.*Audio:/.test((await execLogged(ffmpeg, ['-i', 'probe.mp4'])).log)
  }
  finally {
    await ffmpeg.deleteFile('probe.mp4').catch(() => undefined)
  }
})

export const detectTimelineCuts = serial(async (clip: EditClip) => {
  const ffmpeg = await loadFfmpeg()
  try {
    await writeSource(ffmpeg, clip.url, 'scene.mp4')
    const { code, log } = await execLogged(ffmpeg, sceneArgs(clip))
    if (code !== 0)
      throw new MergeVideoError('encode')
    return sceneTimes(log)
  }
  finally {
    await ffmpeg.deleteFile('scene.mp4').catch(() => undefined)
  }
})

async function probeTimelineStreams(ffmpeg: FfmpegHandle, file: string): Promise<TimelineStream[] | undefined> {
  const output = 'timeline-probe.json'
  try {
    // 当前 wasm 版 ffprobe 正常写出 JSON 时也可能返回 -1，以本次生成的文件为准。
    // 与 ffmpeg 共用日志级别，保持 info，后续任务依赖 Stream 日志判断音轨。
    await ffmpeg.ffprobe(['-v', 'info', '-show_streams', '-show_data', '-of', 'json', '-o', output, file])
    const data = await ffmpeg.readFile(output)
    const { streams } = JSON.parse(typeof data === 'string' ? data : new TextDecoder().decode(data))
    if (Array.isArray(streams) && streams.some(s => s.codec_type === 'video'))
      return streams
  }
  catch {
    // 不支持探测或输入信息不全时仍可走普通渲染。
  }
  finally {
    await ffmpeg.deleteFile(output).catch(() => undefined)
  }
}

async function tryCopyTimeline(ffmpeg: FfmpegHandle, inputs: (CopyInput & { audio: boolean })[], layers: RenderLayer[]) {
  const plan = timelineCopyPlan(inputs, layers.length > 0)
  if (!plan) return
  const list = 'timeline.ffconcat'
  const videoInput = ['-f', 'concat', '-auto_convert', '0', '-i', list]
  try {
    await ffmpeg.writeFile(list, new TextEncoder().encode(plan.list))
    const attempts = plan.copyAudio ? [true, false] : [false]
    for (const copyAudio of attempts) {
      const args = copyAudio
        ? ['-copyts', ...videoInput, '-map', '0:v:0', '-map', '0:a:0', '-c', 'copy', '-movflags', '+faststart', 'timeline.mp4']
        : timelineArgs(inputs, layers, undefined, videoInput)
      const { code, log } = await execLogged(ffmpeg, args)
      // AAC 编码延迟可能导致接缝时间戳倒退，FFmpeg 此时仍返回成功。仅重做音轨再试。
      if (code !== 0 || /non[- ]monoton|invalid dts|corrupt/i.test(log)) continue
      const streams = await probeTimelineStreams(ffmpeg, 'timeline.mp4')
      if (streams && validTimelineCopy(streams, plan.frames))
        return await outputBlob(ffmpeg, 'timeline.mp4')
    }
  }
  catch {
    // 源文件仍在同一个 FFmpeg 实例中，直接回退，无需再次下载。
  }
  finally {
    await ffmpeg.deleteFile(list).catch(() => undefined)
  }
}

export const renderTimeline = serial(async (clips: EditClip[], report: (progress: MergeVideoProgress) => void, layers: EditLayer[] = [], size?: { width: number, height: number }) => {
  const ffmpeg = await loadFfmpeg(report)
  const layerFiles: string[] = []
  const sources = new Map<string, { file: string, audio: boolean, streams?: TimelineStream[] }>()
  const fitted = fitLayers(layers, arrangeClips(clips).total).filter(layer => !layer.disabled)
  // 指定输出尺寸的合成向导保持原流程。剪辑器默认输出 720p / 30 fps。
  let tryCopy = !size && canCopyTimelineVideo(clips, fitted)
  const progress = ({ progress }: { progress: number }) => {
    if (Number.isFinite(progress))
      report({ phase: 'encoding', progress: 20 + Math.round(75 * Math.min(1, Math.max(0, progress))) })
  }
  try {
    for (const [index, clip] of clips.entries()) {
      if (sources.has(clip.url))
        continue
      report({ phase: 'reading', progress: Math.round(20 * index / clips.length), index: index + 1, total: clips.length })
      const file = `input-${index}.${clip.kind === 'image' ? 'jpg' : 'mp4'}`
      const source: { file: string, audio: boolean, streams?: TimelineStream[] } = { file, audio: false }
      sources.set(clip.url, source)
      await writeSource(ffmpeg, clip.url, file)
      if (tryCopy)
        source.streams = await probeTimelineStreams(ffmpeg, file)
      if (source.streams) {
        source.audio = source.streams.some(s => s.codec_type === 'audio')
        continue
      }
      tryCopy = false
      if (clip.kind === 'video') {
        const { log } = await execLogged(ffmpeg, ['-i', file])
        source.audio = /Stream #.*Audio:/.test(log)
      }
    }
    const extra: RenderLayer[] = []
    fitted.sort((a, b) => Number(a.kind === 'caption') - Number(b.kind === 'caption'))
    for (const layer of fitted) {
      const file = 'layer-' + layerFiles.length + (layer.kind === 'caption' ? '.png' : layer.kind === 'sound' ? '.wav' : '.mp4')
      layerFiles.push(file)
      let audio = false
      if (layer.kind === 'caption') {
        const canvas = document.createElement('canvas')
        drawCaption(canvas, layer)
        const png = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve))
        if (!png) throw new MergeVideoError('encode')
        await ffmpeg.writeFile(file, new Uint8Array(await png.arrayBuffer()))
      }
      else if (layer.kind === 'sound') {
        if ('url' in layer.source)
          await writeSource(ffmpeg, resolveMediaUrl(layer.source.url), file)
        else {
          const wav = renderScore(layer.source.lengths, layer.source.mood)
          if (!wav) throw new MergeVideoError('encode')
          await ffmpeg.writeFile(file, new Uint8Array(await wav.arrayBuffer()))
        }
        audio = true
      }
      else {
        const url = resolveMediaUrl(layer.clip.url)
        const existing = sources.get(url)
        if (existing) {
          extra.push({ layer, ...existing })
          continue
        }
        await writeSource(ffmpeg, url, file)
        if (layer.clip.kind === 'video' && layer.volume)
          audio = /Stream #.*Audio:/.test((await execLogged(ffmpeg, ['-i', file])).log)
      }
      extra.push({ layer, file, audio })
    }
    const inputs = clips.map(clip => ({ clip, ...sources.get(clip.url)! }))
    if (tryCopy) {
      report({ phase: 'encoding', progress: 20 })
      const copied = await tryCopyTimeline(ffmpeg, inputs, extra)
      if (copied) return copied
    }
    const args = timelineArgs(inputs, extra, size)
    ffmpeg.on('progress', progress)
    if (await ffmpeg.exec(args) !== 0)
      throw new MergeVideoError('encode')
    return await outputBlob(ffmpeg, 'timeline.mp4')
  }
  finally {
    ffmpeg.off('progress', progress)
    const files = ['timeline.mp4', ...layerFiles, ...Array.from(sources.values(), s => s.file)]
    await Promise.all(files.map(file => ffmpeg.deleteFile(file).catch(() => undefined)))
  }
})

export const mergeVideoBlobs = serial(mergeVideoBlobsJob)
export const extractSpeechBlob = serial(extractSpeechBlobJob)
export const trimVideoBlob = serial(trimVideoBlobJob)
export const splitVideoParts = serial(splitVideoPartsJob)
export const splitAvBlobs = serial(splitAvBlobsJob)
export const removeSilenceBlob = serial(removeSilenceBlobJob)
export const mixBgmBlobs = serial(mixBgmBlobsJob)
export const cropVideoBlob = serial(cropVideoBlobJob)
export const extractSpreadFrameBlobs = serial(extractSpreadFrameBlobsJob)
