import { describe, expect, it, vi } from 'vitest'
import { resolveWechatPreauth } from './wechat-preauth'

describe('微信扫码预授权', () => {
  it.each(['微信扫码登录未开启', '微信扫码登录配置缺失'])('识别%s，停止重复请求', async (message) => {
    const legacy = vi.fn(async () => null)
    expect(await resolveWechatPreauth({ success: false, message }, legacy)).toBe('notConfigured')
    expect(legacy).not.toHaveBeenCalled()
  })

  it('当前接口成功时直接使用返回的登录参数', async () => {
    const data = { app_id: 'sample', state: 'sample', redirect_uri: '/callback' }
    const legacy = vi.fn(async () => null)
    expect(await resolveWechatPreauth({ success: true, data }, legacy)).toEqual(data)
    expect(legacy).not.toHaveBeenCalled()
  })

  it('保留旧路径兼容，不把普通失败误报成未配置', async () => {
    const legacy = { success: true, appid: 'sample', state: 'sample', redirect_uri: '/callback' }
    expect(await resolveWechatPreauth(null, async () => legacy)).toEqual(legacy)
    expect(await resolveWechatPreauth({ success: false, message: '服务繁忙' }, async () => null)).toBeNull()
    expect(await resolveWechatPreauth(null, async () => ({ success: false, code: 'missing_config' }))).toBe('notConfigured')
  })
})
