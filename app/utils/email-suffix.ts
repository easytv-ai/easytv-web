const domains = [
  'qq.com', '163.com', '126.com', 'gmail.com', 'outlook.com', 'hotmail.com',
  'foxmail.com', 'sina.com', 'icloud.com', 'yahoo.com', '139.com', 'aliyun.com',
]

export function emailSuggestions(input: string) {
  const [local, draft = '', ...extra] = input.trim().split('@')
  if (!local || extra.length || !/^[\w.%+-]+$/.test(local) || !/^[a-z0-9.-]*$/i.test(draft))
    return []

  const query = draft.toLowerCase()
  if (domains.includes(query))
    return []

  // 短片段只匹配开头，避免输入 c 时命中所有 .com。
  const prefixes = domains.filter(domain => domain.startsWith(query))
  const matches = query.length < 3 ? [] : domains.filter(domain => !domain.startsWith(query) && domain.includes(query))
  return [...prefixes, ...matches].map(domain => ({ local, domain, value: `${local}@${domain}` }))
}
