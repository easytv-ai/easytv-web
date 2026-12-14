/** 语言变化复用页面，同时尊重播放页等页面显式声明的实例标识。 */
export function studioPageKey(page: ReturnType<typeof useRoute>, baseName: string) {
  const key = page.meta.key
  if (typeof key === 'function')
    return key(page)
  if (key !== undefined)
    return key || ''
  return `${baseName}:${JSON.stringify(page.params)}`
}
