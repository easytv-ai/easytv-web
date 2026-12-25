import type { Ref } from 'vue'
import styleApi from '~/api/style'
import type { Style } from '~/types/creative'

/** 画布风格库和资产页共用的投稿、撤回、删除操作。 */
export function useMyStyleActions(mine: Ref<Style[]>, changed?: (id: number, removed: boolean) => void) {
  const { t } = useI18n()
  const { confirm } = useConfirm()
  const toast = useToast()
  const busyId = ref(0)

  function notify(title: string, color: 'success' | 'error') {
    toast.add({ title, color, close: false, progress: false, orientation: 'horizontal' })
  }

  function fail(message: string) {
    notify(message, 'error')
  }

  async function toggleSubmission(item: Style) {
    if (busyId.value)
      return
    const withdraw = item.status === 3 || item.status === 4
    const failure = withdraw ? t('撤回失败') : t('投稿失败')
    busyId.value = item.id
    try {
      const res = withdraw ? await styleApi.withdraw(item.id) : await styleApi.submit(item.id)
      if (!res?.success) {
        fail(res?.message || failure)
        return
      }
      const status = withdraw ? 1 : 3
      mine.value = mine.value.map(row => row.id === item.id ? { ...row, ...res.data, status } : row)
      changed?.(item.id, false)
      notify(withdraw ? t('已撤回') : t('已投稿，等待运营审核'), 'success')
    }
    catch (error) {
      fail(error instanceof Error ? error.message : failure)
    }
    finally {
      busyId.value = 0
    }
  }

  async function onRemove(item: Style) {
    if (busyId.value)
      return
    const ok = await confirm({
      title: t('删除风格'),
      message: t('确定删除风格「{name}」？已套用该风格的节点不受影响。', { name: item.name }),
      confirmText: t('删除'),
      danger: true,
    })
    if (!ok)
      return
    busyId.value = item.id
    try {
      const res = await styleApi.remove(item.id)
      if (!res?.success) {
        fail(res?.message || t('删除失败'))
        return
      }
      mine.value = mine.value.filter(row => row.id !== item.id)
      changed?.(item.id, true)
      notify(t('已删除'), 'success')
    }
    catch (error) {
      fail(error instanceof Error ? error.message : t('删除失败'))
    }
    finally {
      busyId.value = 0
    }
  }

  return { busyId, fail, toggleSubmission, onRemove }
}
