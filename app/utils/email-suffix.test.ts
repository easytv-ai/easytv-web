import { describe, expect, it } from 'vitest'
import { emailSuggestions } from './email-suffix'

describe('邮箱补全', () => {
  it('保留本地部分并按常用程度列出后缀', () => {
    const items = emailSuggestions(' 3021288470 ')
    expect(items).toHaveLength(12)
    expect(items.slice(0, 4).map(item => item.value)).toEqual([
      '3021288470@qq.com', '3021288470@163.com', '3021288470@126.com', '3021288470@gmail.com',
    ])
    expect(emailSuggestions('3021288470@')).toEqual(items)
  })

  it('忽略域名大小写，只对至少三个字符做包含匹配', () => {
    expect(emailSuggestions('A+b@Gm').map(item => item.value)).toEqual(['A+b@gmail.com'])
    expect(emailSuggestions('a@ma')).toEqual([])
    expect(emailSuggestions('a@mail').map(item => item.domain)).toEqual(['gmail.com', 'hotmail.com', 'foxmail.com'])
  })

  it.each(['', 'a b', '@', 'a@@', 'a@qq.com', 'a@GMAIL.COM', 'a@custom.test', 'a@x y'])('不干扰无效或已完成的输入 %s', (input) => {
    expect(emailSuggestions(input)).toEqual([])
  })
})
