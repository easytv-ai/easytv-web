export const ALL_TAG = '全部'

export function useWorkFeedView(featured: boolean) {
  const feedScope = featured ? 'featured' : 'all'
  const viewSnap = useState(`studio-work-feed-view:${feedScope}`, () => ({
    keyword: '',
    tag: ALL_TAG,
  }))
  const { names: baseTags, load: loadCategories } = useContentCategories('work')
  const featuredTags = computed(() => [ALL_TAG, ...baseTags.value.filter(tag => tag && tag !== ALL_TAG)])
  const selectedTag = toRef(viewSnap.value, 'tag')
  // 首页「推荐」展示全部精选作品，分类停用时也回到推荐。
  const activeTag = computed(() => {
    if (!featured)
      return selectedTag.value || ALL_TAG
    return featuredTags.value.includes(selectedTag.value) ? selectedTag.value : ALL_TAG
  })
  return { feedScope, viewSnap, baseTags, loadCategories, featuredTags, selectedTag, activeTag }
}
