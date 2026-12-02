/**
 * nuxt generate / build 只把语言包留在服务端路由 /_i18n/<hash>/<locale>/messages.json。
 * 静态托管没有这个接口，页面就会把键名原样显示出来。
 * 构建结束后按客户端包里的哈希，把同一份 JSON 写进 .output/public/_i18n。
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const publicDir = join(root, '.output', 'public')
const nuxtDir = join(publicDir, '_nuxt')

const files = {
  zh: 'zh.json',
  'zh-tw': 'zh-TW.json',
  en: 'en.json',
  fr: 'fr.json',
  ja: 'ja.json',
  ru: 'ru.json',
  vi: 'vi.json',
}

// 与 i18n/i18n.config.ts 的 fallbackLocale 一致。接口一次返回当前语言和它的回退。
const fallbacks = {
  'zh-tw': ['zh'],
  ja: ['zh'],
  en: ['zh'],
  fr: ['en', 'zh'],
  ru: ['en', 'zh'],
  vi: ['en', 'zh'],
}

function localeHash() {
  let hash = ''
  for (const name of readdirSync(nuxtDir)) {
    if (!name.endsWith('.js'))
      continue
    const text = readFileSync(join(nuxtDir, name), 'utf8')
    const found = text.match(/\/_i18n\/\$\{[^}]+\}\/\$\{[^}]+\}\/messages\.json/)
    if (!found)
      continue
    const hashes = text.match(/\{zh:"([0-9a-f]{8})"/)
    if (hashes)
      hash = hashes[1]
  }
  if (!hash)
    throw new Error('客户端包里没有 /_i18n/ 语言包地址，无法写出静态文件')
  return hash
}

const messages = Object.fromEntries(
  Object.entries(files).map(([code, file]) => [code, JSON.parse(readFileSync(join(root, 'i18n', 'locales', file), 'utf8'))]),
)

function payload(code) {
  const body = {}
  for (const fallback of fallbacks[code] ?? [])
    body[fallback] = messages[fallback]
  body[code] = messages[code]
  return body
}

const hash = localeHash()
for (const code of Object.keys(files)) {
  const dir = join(publicDir, '_i18n', hash, code)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'messages.json'), JSON.stringify(payload(code)))
}

console.log(`已写入 .output/public/_i18n/${hash}（${Object.keys(files).length} 种语言）`)
