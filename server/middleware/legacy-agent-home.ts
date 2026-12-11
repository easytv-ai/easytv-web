/** 旧首页 /agent（及各语言前缀）301 到根路径，查询参数保留给 ?skill= 这类旧链接。 */
const LEGACY_HOME: Record<string, string> = {
  '/agent': '/',
  '/zh-tw/agent': '/zh-tw',
  '/en/agent': '/en',
  '/fr/agent': '/fr',
  '/ja/agent': '/ja',
  '/ru/agent': '/ru',
  '/vi/agent': '/vi',
}

export default defineEventHandler((event) => {
  const url = getRequestURL(event)
  let path = url.pathname
  if (path.length > 1 && path.endsWith('/'))
    path = path.slice(0, -1)
  const target = LEGACY_HOME[path]
  if (!target)
    return
  return sendRedirect(event, `${target}${url.search}`, 301)
})
