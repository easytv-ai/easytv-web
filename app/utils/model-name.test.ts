import { describe, expect, it } from 'vitest'
import { prettyModelSlug, shortModelName } from './model-name'

describe('shortModelName', () => {
  it('配置了展示名就原样用', () => {
    expect(shortModelName({ model: 'x', label: 'GPT Image 2.5' })).toBe('GPT Image 2.5')
  })

  it('展示名再长也不丢，交给界面截断', () => {
    expect(shortModelName({
      model: 'openai/gpt-image-2.5-sunburst',
      label: 'Flexible sizing and high-fidelity rendering for production stills',
    })).toBe('Flexible sizing and high-fidelity rendering for production stills')
  })

  it('没配展示名时回退到模型标识的可读形式', () => {
    expect(shortModelName({ model: 'openai/gpt-image-2.5-sunburst', label: '' }))
      .toBe('Gpt Image 2.5 Sunburst')
  })

  it('展示名与模型标识相同视为没配', () => {
    expect(shortModelName({ model: 'gpt-image-2', label: 'gpt-image-2' })).toBe('Gpt Image 2')
  })
})

describe('prettyModelSlug', () => {
  it('去掉 provider 前缀并把连字符收成词', () => {
    expect(prettyModelSlug('easyapi/seedance-1.5')).toBe('Seedance 1.5')
  })
})
