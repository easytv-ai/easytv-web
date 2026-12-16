export const ALL_TAG = '全部'

// 顶栏和列表在服务端首屏就使用同一份分类和选中项。分类请求仍由列表发起。
export function useWorkFeedView(featured: boolean) {
  const feedScope = featured ? 'featured' : 'all'
  const viewSnap = useState(`studio-work-feed-view:${feedScope}`, () => ({
    keyword: '',
    tag: ALL_TAG,
  }))
  const { names: baseTags, load: loadCategories } = useContentCategories('work')
  const featuredTags = computed(() => baseTags.value.filter(tag => tag && tag !== ALL_TAG))
  const selectedTag = toRef(viewSnap.value, 'tag')
  // 首页只用顶部的具体分类。首次打开或上次的分类已停用时，按后台顺序选第一项。
  const activeTag = computed(() => {
    if (!featured)
      return selectedTag.value || ALL_TAG
    return featuredTags.value.includes(selectedTag.value) ? selectedTag.value : featuredTags.value[0] || ''
  })
  return { feedScope, viewSnap, baseTags, loadCategories, featuredTags, selectedTag, activeTag }
}
