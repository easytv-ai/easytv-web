export function useStudioNav() {
  const localePath = useLocalePath()

  /**
   * 左侧主导航：首页是 EasyTV Agent + 精选成片，探索是全部已发布作品；
   * 创作是一句话成片；技能是技能库。资产入口收主体和提示词，
   * 画布从侧栏「我的项目」进。任务收进积分钱包，设置等收进右上角头像菜单。match 里的路径访问时高亮对应入口。
   * auth：未登录点击时不跳转，先弹登录框，登录成功后再进入该页。
   */
  const resourceLinks = [
    { to: '/agent', label: '首页', icon: 'i-lucide-house', match: [], auth: false },
    { to: '/explore', label: '探索', icon: 'i-lucide-compass', match: ['/following', '/rank'], auth: false },
    { to: '/create', label: '创作', icon: 'i-lucide-wand-sparkles', match: [], auth: true },
    { to: '/assets', label: '资产', icon: 'i-lucide-images', match: ['/subjects', '/prompts'], auth: true },
    { to: '/skills', label: '技能', icon: 'i-lucide-sparkles', match: [], auth: false },
    { to: '/campaign', label: '活动', icon: 'i-lucide-trophy', match: [], auth: false },
  ] as const

  /** 探索顶部标签：全部成片 / 我关注的作者 / 榜单 */
  const exploreTabs = [
    { to: '/explore', label: '探索' },
    { to: '/following', label: '关注', auth: true },
    { to: '/rank', label: '榜单' },
  ] as const

  /**
   * 资产顶部标签，顺序对齐 LibTV 选择器：生成历史、我保存的（这里是主体库）、我上传的。
   * 生成历史和我上传的都在资产页，用 source 区分。回收站是最后一项，不走独立路由。
   */
  const libraryTabs = [
    { to: '/assets', label: '生成历史', source: 'generated' },
    { to: '/subjects', label: '主体库' },
    { to: '/assets', label: '我上传的', source: 'upload' },
    { to: '/prompts', label: '提示词库' },
  ] as const

  /** 新建项目：直接进空白画布，首次保存时生成项目 */
  function openNewProject() {
    void navigateTo(localePath('/canvas'))
  }

  /** 打开项目：有画布进画布，没有就以项目为参数新建 */
  function openProject(item: { id: number, name?: string, canvas_id?: number }) {
    const params = new URLSearchParams()
    if (item.canvas_id)
      params.set('id', String(item.canvas_id))
    else
      params.set('project_id', String(item.id))
    if (item.name)
      params.set('name', item.name)
    void navigateTo(localePath(`/canvas?${params.toString()}`))
  }

  return {
    resourceLinks,
    exploreTabs,
    libraryTabs,
    openNewProject,
    openProject,
  }
}
