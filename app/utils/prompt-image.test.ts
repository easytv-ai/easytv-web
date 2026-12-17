import { describe, expect, it } from 'vitest'
import { preparePromptImage, promptCover, promptImageFields } from './prompt-image'

const images = { cover_url: '/upload/cover.jpg', result_url: 'https://example.org/result.jpg' }
const original = { id: 42, title: 'test', tags: [], created_at: 0, updated_at: 0, ...images }

describe('个人提示词配图', () => {
  it('列表优先使用私有缩略图，公共库使用封面，缺省使用效果图', () => {
    expect(promptCover({ ...original, thumbnail_url: 'private' })).toBe('private')
    expect(promptCover(original)).toBe(images.cover_url)
    expect(promptCover({ ...original, cover_url: '' })).toBe(images.result_url)
    expect(promptCover({ ...original, cover_url: '', result_url: '' })).toBe('')
  })

  it('另存使用公共来源校验，保留或替换任一图片', () => {
    expect(promptImageFields(original, false, images)).toEqual({ from_prompt_id: 42, ...images })
    const replaced = { ...images, result_url: 'data:image/jpeg;base64,test' }
    expect(promptImageFields(original, false, replaced)).toEqual({ from_prompt_id: 42, ...replaced })
    expect(promptImageFields(original, false, { ...replaced, cover_url: '' })).toEqual({ ...replaced, cover_url: '' })
  })

  it('编辑只发送变更字段，空字符串明确清除，拒绝不支持或过大的图片', async () => {
    expect(promptImageFields(original, true, images)).toEqual({})
    expect(promptImageFields(original, true, { ...images, cover_url: '' })).toEqual({ cover_url: '' })
    await expect(preparePromptImage(new File(['<svg/>'], 'example.svg', { type: 'image/svg+xml' }))).rejects.toThrow()
    await expect(preparePromptImage({ type: 'image/jpeg', size: 21 * 1024 * 1024 } as File)).rejects.toThrow()
  })
})
