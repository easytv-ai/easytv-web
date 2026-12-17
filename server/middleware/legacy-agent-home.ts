/** 旧首页 /agent、旧模板库 /templates（及各语言前缀）301。查询参数保留。 */
const localePrefixes = ['', '/zh-tw', '/en', '/fr', '/ja', '/ru', '/vi'] as const
const LEGACY_HOME: Record<string, string> = {
  ...Object.fromEntries(localePrefixes.map(prefix => [`${prefix}/agent`, prefix || '/'])),
  ...Object.fromEntries(localePrefixes.map(prefix => [`${prefix}/templates`, `${prefix}/prompts`])),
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
