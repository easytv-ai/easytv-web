import { describe, expect, it } from 'vitest'
import { buildLegalDocuments } from './index'

describe('buildLegalDocuments', () => {
  it('按语言返回对应标题', () => {
    expect(buildLegalDocuments('', 'EasyTV', 'zh').privacyDocument.title).toBe('隐私政策')
    expect(buildLegalDocuments('', 'EasyTV', 'zh-tw').privacyDocument.title).toBe('隱私政策')
    expect(buildLegalDocuments('', 'EasyTV', 'en').privacyDocument.title).toBe('Privacy Policy')
    expect(buildLegalDocuments('', 'EasyTV', 'ja').privacyDocument.title).toBe('プライバシーポリシー')
    expect(buildLegalDocuments('', 'EasyTV', 'fr').termsDocument.title).toBe('Conditions d’utilisation')
    expect(buildLegalDocuments('', 'EasyTV', 'ru').aiGuidelinesDocument.title).toContain('ИИ')
    expect(buildLegalDocuments('', 'EasyTV', 'vi').privacyDocument.title).toBe('Chính sách quyền riêng tư')
  })

  it('未知语言回落到简体中文', () => {
    expect(buildLegalDocuments('', 'EasyTV', 'de').termsDocument.title).toBe('用户服务协议')
  })

  it('站点名和联系邮箱会写进正文', () => {
    const docs = buildLegalDocuments('hi@example.com', 'Acme', 'en')
    expect(docs.termsDocument.intro[0]).toContain('Acme')
    expect(docs.privacyDocument.sections.at(-1)?.paragraphs?.[0]).toContain('hi@example.com')
  })
})
