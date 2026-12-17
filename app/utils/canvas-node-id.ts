/** 序号只用于命名。删节点再打开画布时序号可复用，任务和批次引用的完整 ID 不能复用。 */
export function canvasNodeId(kind: string, index: number) {
  const suffix = Array.from(crypto.getRandomValues(new Uint32Array(2)), n => n.toString(16).padStart(8, '0')).join('')
  return `${kind}-${index}-${suffix}`
}

/** 同时兼容旧画布的 video-1、group-1 和带随机后缀的新节点。 */
export function canvasNodeNumber(id: string) {
  const match = /^([a-z]+)-(\d+)(?:-[a-f0-9]{16})?$/.exec(id)
  return match ? { kind: match[1]!, index: Number(match[2]) } : null
}
