import type { RouterConfig } from '@nuxt/schema'
import type { RouteLocationGeneric, RouteLocationRaw } from 'vue-router'

/** 旧地址。完整请求由 Nitro 301；这里兜住客户端导航，并保留查询参数。 */
const localePrefixes = ['', '/zh-tw', '/en', '/fr', '/ja', '/ru', '/vi'] as const
const legacyHomes = [
  ...localePrefixes.map(prefix => ({
    path: `${prefix}/agent`,
    to: prefix || '/',
  })),
  ...localePrefixes.map(prefix => ({
    path: `${prefix}/templates`,
    to: `${prefix}/prompts`,
  })),
]

export default {
  routes: routes => [
    ...legacyHomes.map(item => ({
      name: `legacy-home-${item.path.slice(1).replaceAll('/', '-')}`,
      path: item.path,
      redirect: (to: RouteLocationGeneric): RouteLocationRaw => ({
        path: item.to,
        query: to.query,
        hash: to.hash,
      }),
    })),
    ...routes,
  ],
} satisfies RouterConfig
