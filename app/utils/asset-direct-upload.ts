export const DIRECT_UPLOAD_THRESHOLD = 64 * 1024 * 1024
const PART_TIMEOUT = 300_000
const PART_CONCURRENCY = 4

export type DirectUploadPart = { number: number, url: string }

export type DirectUploadSession = {
  ticket: string
  key: string
  upload_id: string
  part_size: number
  part_count: number
  parts: DirectUploadPart[]
  expires_at?: number
  asset?: { id: number, url: string }
}

export async function fileHeaderBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.slice(0, 512).arrayBuffer())
  let binary = ''
  for (const byte of bytes)
    binary += String.fromCharCode(byte)
  return btoa(binary)
}

export async function putDirectParts(
  file: File,
  partSize: number,
  parts: DirectUploadPart[],
  onProgress?: (percent: number) => void,
): Promise<void> {
  if (!parts.length || partSize <= 0)
    throw new Error('直传分片无效')
  const loaded = Array.from({ length: parts.length }, () => 0)
  const report = () => {
    const total = Math.max(file.size, 1)
    const sum = loaded.reduce((a, b) => a + b, 0)
    onProgress?.(Math.min(99, Math.floor(sum / total * 100)))
  }
  let next = 0
  const worker = async () => {
    while (next < parts.length) {
      const index = next++
      const part = parts[index]!
      const start = (part.number - 1) * partSize
      const blob = file.slice(start, Math.min(file.size, start + partSize))
      await putPart(part.url, blob, PART_TIMEOUT, (bytes) => {
        loaded[index] = bytes
        report()
      })
      loaded[index] = blob.size
      report()
    }
  }
  await Promise.all(Array.from({ length: Math.min(PART_CONCURRENCY, parts.length) }, worker))
}

function putPart(
  url: string,
  blob: Blob,
  timeout: number,
  onProgress: (loaded: number) => void,
) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.timeout = timeout
    xhr.upload.onprogress = ({ lengthComputable, loaded, total }) => {
      if (lengthComputable && total > 0)
        onProgress(loaded)
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300)
        resolve()
      else
        reject(Object.assign(new Error('分片上传失败'), { status: xhr.status }))
    }
    xhr.onerror = xhr.onabort = () => reject(new Error('Network error'))
    xhr.ontimeout = () => reject(new DOMException('Upload timeout', 'TimeoutError'))
    blob.arrayBuffer().then(buf => xhr.send(buf), reject)
  })
}
