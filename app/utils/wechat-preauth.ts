interface WechatPreauthData {
  app_id?: string
  appid?: string
  state?: string
  redirect_uri?: string
  scope?: string
}

interface PreauthResponse extends WechatPreauthData {
  success?: boolean
  data?: WechatPreauthData
  message?: string
  code?: string
}

function parsePreauth(res?: PreauthResponse | null): WechatPreauthData | 'notConfigured' | null {
  if (!res?.success) {
    // 现网预授权接口只返回 message。明确未启用时不要再次请求同一处理器的旧路径。
    if (res?.success === false && (res.code === 'missing_config'
      || res.message === '微信扫码登录未开启' || res.message === '微信扫码登录配置缺失'))
      return 'notConfigured'
    return null
  }
  const data = res.data ?? res
  const appId = String(data.app_id ?? data.appid ?? '').trim()
  if (!appId || !String(data.state ?? '').trim() || !String(data.redirect_uri ?? '').trim())
    return null
  return data
}

export async function resolveWechatPreauth(
  primary: PreauthResponse | null,
  legacy: () => Promise<PreauthResponse | null>,
) {
  return parsePreauth(primary) ?? parsePreauth(await legacy())
}
