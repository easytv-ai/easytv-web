/**
 * 画布里浏览器本地处理出来的预览地址（blob:）。
 * 节点先用它显示，上传完成后换成正式地址；撤销栈里可能还留着旧快照，
 * 所以不在上传完成时回收，而是登记下来，离开画布时一起释放。
 */
const owned = new Set<string>()

export function canvasLocalUrl(blob: Blob) {
  const url = URL.createObjectURL(blob)
  owned.add(url)
  return url
}

export function releaseCanvasLocalUrls() {
  for (const url of owned)
    URL.revokeObjectURL(url)
  owned.clear()
}
