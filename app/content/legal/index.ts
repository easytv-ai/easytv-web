import { buildEnLegalDocuments } from './en'
import { buildFrLegalDocuments } from './fr'
import { buildJaLegalDocuments } from './ja'
import { buildRuLegalDocuments } from './ru'
import { buildViLegalDocuments } from './vi'
import { buildZhLegalDocuments } from './zh'
import { buildZhTwLegalDocuments } from './zh-TW'
import type { LegalDocuments } from './types'

export type { LegalDocument, LegalDocuments, LegalSection } from './types'

/** 按当前界面语言取三份协议正文。对不上的语言回落到简体中文。 */
export function buildLegalDocuments(
  contactEmail: string,
  siteName = 'EasyTV',
  locale = 'zh',
): LegalDocuments {
  const code = (locale || 'zh').toLowerCase().replace(/_/g, '-')
  if (code === 'zh-tw' || code.startsWith('zh-hant') || code.startsWith('zh-hk') || code.startsWith('zh-mo'))
    return buildZhTwLegalDocuments(contactEmail, siteName)
  if (code === 'zh' || code.startsWith('zh-hans') || code.startsWith('zh-cn') || code.startsWith('zh-sg'))
    return buildZhLegalDocuments(contactEmail, siteName)
  if (code.startsWith('ja'))
    return buildJaLegalDocuments(contactEmail, siteName)
  if (code.startsWith('fr'))
    return buildFrLegalDocuments(contactEmail, siteName)
  if (code.startsWith('ru'))
    return buildRuLegalDocuments(contactEmail, siteName)
  if (code.startsWith('vi'))
    return buildViLegalDocuments(contactEmail, siteName)
  if (code.startsWith('en'))
    return buildEnLegalDocuments(contactEmail, siteName)
  return buildZhLegalDocuments(contactEmail, siteName)
}
