import type { RouterConfig } from '@nuxt/schema'
import type { RouteLocationGeneric, RouteLocationRaw } from 'vue-router'

/** 旧首页地址。完整请求由 Nitro 301；这里兜住客户端导航，并保留查询参数。 */
const legacyHomes = [
  { path: '/agent', to: '/' },
  { path: '/zh-tw/agent', to: '/zh-tw' },
  { path: '/en/agent', to: '/en' },
  { path: '/fr/agent', to: '/fr' },
  { path: '/ja/agent', to: '/ja' },
  { path: '/ru/agent', to: '/ru' },
  { path: '/vi/agent', to: '/vi' },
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
