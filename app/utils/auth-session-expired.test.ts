import { describe, expect, it } from 'vitest'
import { isSessionExpiredResponse } from './auth-session-expired'

describe('登录凭证失效', () => {
  it('带 invalid_token 的响应要退出重登，不能当成普通 message 错误', () => {
    expect(isSessionExpiredResponse({
      success: false,
      message: '无效的登录凭证',
      data: null,
      code: 'invalid_token',
    })).toBe(true)
  })

  it('只有一句 message、没有 code 的旧响应同样算失效', () => {
    expect(isSessionExpiredResponse({
      success: false,
      message: '无效的登录凭证',
    })).toBe(true)
  })

  it('别的接口里带着相似字眼的业务提示不算失效', () => {
    // 第三方登录回调：账号被禁用是登录失败，不是「登录已过期」
    expect(isSessionExpiredResponse({ success: false, message: '该账号已被禁用' })).toBe(false)
    expect(isSessionExpiredResponse({ success: false, message: '该用户已被禁用，无法进入控制台' })).toBe(false)
    expect(isSessionExpiredResponse({ success: false, message: '登录已过期，请重新扫码' })).toBe(false)
  })

  it('中间件原句（没有 code 的旧后端）仍然算失效', () => {
    expect(isSessionExpiredResponse({ success: false, message: '账号已被禁用' })).toBe(true)
    expect(isSessionExpiredResponse({ success: false, message: '用户标识与登录凭证不匹配' })).toBe(true)
  })

  it('权限不足不退出', () => {
    expect(isSessionExpiredResponse({ success: false, message: '权限不足', code: 'insufficient_role' })).toBe(false)
  })

  it('普通业务失败不退出', () => {
    expect(isSessionExpiredResponse({
      success: false,
      message: '加载失败',
      data: null,
    })).toBe(false)
  })
})
