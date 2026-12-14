/** 侧栏和顶部标签共用目标地址，等待路由期间立即展示目标选中态。 */
export function useStudioNavigation() {
  const router = useRouter()
  const pending = useState<string | null>('studio-pending-navigation', () => null)
  const sequence = useState('studio-navigation-sequence', () => 0)
  const indicator = useLoadingIndicator()
  const toast = useToast()
  const { t } = useI18n()
  const displayRoute = computed(() => pending.value
    ? router.resolve(pending.value)
    : router.currentRoute.value)

  async function navigate(event: MouseEvent, to: string, follow: (event: MouseEvent) => unknown) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return follow(event)
    const current = ++sequence.value
    pending.value = to
    indicator.start({ force: true })
    try {
      await follow(event)
    }
    catch {
      if (current === sequence.value)
        toast.add({ title: t('加载失败，请稍后重试'), color: 'error' })
    }
    finally {
      if (current === sequence.value) {
        pending.value = null
        indicator.finish()
      }
    }
  }

  return { displayRoute, navigate }
}
