import { fileURLToPath } from 'node:url'
import { defineNuxtConfig } from 'nuxt/config'

const defaultLocale = 'zh'
// 本机资产升级演练不依赖 Wrangler 或远程绑定，生产构建仍使用原配置。
const localAssetLab = process.env.NODE_ENV === 'development' && process.env.EASYTV_LOCAL_ASSET_LAB === '1'
if (localAssetLab && !/^http:\/\/(?:localhost|127\.0\.0\.1):\d+$/.test(process.env.NUXT_PUBLIC_API_BASE_URL || ''))
  throw new Error('Asset lab requires a loopback API')

export default defineNuxtConfig({
  // home-commerce.ts 是工具函数，与 StudioHomeCommerce.vue 的自动组件名冲突。
  ignore: ['**/pages/**/components/**', '**/components/studio/home-commerce.ts'],
  app: {
    head: {
      script: [
        {
          innerHTML: `(function(){var d=true,r=document.documentElement;try{d=localStorage.getItem('easytv-theme')!=='light'}catch(e){}r.classList.toggle('dark',d);r.style.colorScheme=d?'dark':'light';})();`,
          type: 'text/javascript',
          tagPosition: 'head',
        },
      ],
    },
  },
  ssr: true,
  experimental: {
    renderJsonPayloads: true,
    payloadExtraction: false,
    appManifest: true,
  },
  nitro: {
    // 创作指南正文：sitemap 与 llms.txt 在服务端读它
    serverAssets: [
      { baseName: 'guides', dir: fileURLToPath(new URL('./content/guides', import.meta.url)) },
    ],
    prerender: {
      autoSubfolderIndex: true,
      routes: ['/robots.txt', '/sitemap.xml'],
      crawlLinks: false,
    },

    routeRules: {
      '/oauth/**': { prerender: false, ssr: false },
      // 哈希文件名可变，长期缓存；HTML 不缓存，避免发版后还指向已删除的 /_nuxt/*.js
      '/_nuxt/**': { headers: { 'cache-control': 'public, max-age=31536000, immutable' } },
      '/**': { headers: { 'cache-control': 'no-cache, must-revalidate' } },
    },

    preset: "cloudflare_module",

    cloudflare: {
      deployConfig: true,
      nodeCompat: true
    }
  },
  /**
   * Tres 网格、几何体是自定义标签，只在导演台模板里出现。
   * 不把 @tresjs/nuxt 放进全局 modules，落地页和设置页就不会带上 three。
   * 白名单和 @tresjs/core 的 templateCompilerOptions 一致：TresCanvas 仍是普通组件。
   */
  vue: {
    compilerOptions: {
      isCustomElement: (tag: string) =>
        ((/^Tres[A-Z]/.test(tag) || tag.startsWith('tres-'))
          && tag !== 'TresCanvas'
          && tag !== 'TresCanvasContext'
          && tag !== 'TresLeches'
          && tag !== 'TresScene')
        || tag === 'primitive',
    },
  },
  modules: ['@nuxt/ui', '@nuxtjs/i18n', ...localAssetLab ? [] : ['nitro-cloudflare-dev'], '@nuxt/eslint'],
  ui: {
    colorMode: false,
    fonts: false,
  },
  // 扫描用到的 Lucide 打进客户端，少打 /api/_nuxt_icon；剩下的仍走服务端，相对 URL 由 server/plugins/absolute-request-url.ts 补齐
  icon: {
    clientBundle: {
      scan: true,
    },
  },
  appConfig: {
    ui: {
      colors: {
        primary: 'primary',
        neutral: 'neutral',
      },
    },
  },
  i18n: {
    defaultLocale,
    strategy: 'prefix_except_default',
    baseUrl: (globalThis as any).process?.env?.NUXT_PUBLIC_SITE_URL || 'http://localhost:3005',
    lazy: true,
    langDir: 'locales',
    locales: [
      { code: 'zh', language: 'zh-CN', name: '简体中文', file: 'zh.json' },
      { code: 'zh-tw', language: 'zh-TW', name: '繁體中文', file: 'zh-TW.json' },
      { code: 'en', language: 'en-US', name: 'English', file: 'en.json' },
      { code: 'fr', language: 'fr', name: 'Français', file: 'fr.json' },
      { code: 'ja', language: 'ja', name: '日本語', file: 'ja.json' },
      { code: 'ru', language: 'ru', name: 'Русский', file: 'ru.json' },
      { code: 'vi', language: 'vi', name: 'Tiếng Việt', file: 'vi.json' },
    ],
    detectBrowserLanguage: false,
    // 10.3 的服务端语言检测会在 request 钩子还没写入上下文时就读它，页面直接 500。
    // 浏览器语言检测已关闭，这里不需要 Nitro 侧再检测和跳转。
    experimental: {
      nitroContextDetection: false,
    },
    vueI18n: './i18n.config.ts',
  } as any,
  css: [
    '~/assets/css/main.css',
    '~/assets/css/studio-base.css',
  ],
  build: {
    transpile: ['@kangc/v-md-editor', '@tresjs/core', '@tresjs/cientos'],
  },
  vite: {
    // 开发服务器冷启动时先转换这些按需加载的入口，避免切换空间或打开分享直链时首屏请求超时。
    server: {
      warmup: {
        clientFiles: [
          './pages/{assets,projects,skills,explore}/index.vue',
          './pages/{watch,process}/*.vue',
        ],
      },
    },
    resolve: {
      dedupe: ['three'],
    },
    optimizeDeps: {
      include: [
        '@vue-flow/core',
        '@vue-flow/background',
        '@kangc/v-md-editor/lib/preview',
        '@kangc/v-md-editor/lib/theme/github.js',
        'highlight.js',
        /**
         * cientos 入口会 `import Stats from 'stats.js'`。stats.js 是 UMD，没有 ESM default。
         * 不预打包的话 Vite 会直接吐 /_nuxt/@fs/.../stats.min.js，导演台控制台报
         * "does not provide an export named 'default'"。
         */
        'stats.js',
        '@tresjs/cientos',
        '@tresjs/core',
      ],
      // ffmpeg.wasm 的 worker 靠 import.meta.url 找 worker.js，预打包会把地址改丢
      exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util', '@ffmpeg/core'],
      needsInterop: ['stats.js'],
    },
  },
  components: true,
  router: {
    options: {
      hashMode: false,
    },
  },
  runtimeConfig: {
    public: {
      defaultLocale,
      siteName: (globalThis as any).process?.env?.NUXT_PUBLIC_SITE_NAME || 'EasyTV',
      /** 站点公开地址：canonical、sitemap、OG 图片绝对地址都从这里拼 */
      siteUrl: (globalThis as any).process?.env?.NUXT_PUBLIC_SITE_URL || 'http://localhost:3005',
      apiBaseUrl: (globalThis as any).process?.env?.NUXT_PUBLIC_API_BASE_URL || 'http://localhost:8383',
      /** 运营后台（easytv-manage）地址：模型清单为空时给管理员的「去后台配置」入口；置空则只显示文案 */
      manageUrl: (globalThis as any).process?.env?.NUXT_PUBLIC_MANAGE_URL ?? 'http://localhost:3006',
      /** 服务端媒体代理额外放行的域名（逗号分隔），自托管时填自己的 OSS / CDN 域名 */
      mediaHosts: (globalThis as any).process?.env?.NUXT_PUBLIC_MEDIA_HOSTS || '',
      /** 法务页（协议 / 隐私 / AI 规范）展示的联系邮箱，留空则不展示邮箱 */
      contactEmail: (globalThis as any).process?.env?.NUXT_PUBLIC_CONTACT_EMAIL || '',
      /** 侧栏「开源」入口指向的源码仓库；改过代码再部署的话填自己的仓库，置空则不显示入口 */
      repoUrl: (globalThis as any).process?.env?.NUXT_PUBLIC_REPO_URL ?? 'https://github.com/easytv-ai/easytv-web',
    },
  },
  future: {
    compatibilityVersion: 5,
  },
  compatibilityDate: '2024-11-14',
  hooks: {
    'pages:extend'(pages) {
      for (let i = pages.length - 1; i >= 0; i--) {
        const path = pages[i]?.path ?? ''
        if (path.includes('/components/'))
          pages.splice(i, 1)
        // 导演台调试页只留在本地；生产构建直接拿掉路由
        else if (process.env.NODE_ENV === 'production' && (path === '/director-dev' || path.startsWith('/director-dev/')))
          pages.splice(i, 1)
      }
    },
  },
  devServer: {
    host: '0.0.0.0',
    port: 3005,
  },
})
