import { nextTick } from 'vue'

type ScrollBox = Pick<HTMLElement, 'scrollTop' | 'clientHeight' | 'scrollHeight'>

/** 修改消息后、Vue 更新 DOM 前判断是否在底部。用户上翻时保留阅读位置。 */
export function followChatEnd(box: ScrollBox | null) {
  if (!box || box.scrollHeight - box.clientHeight - box.scrollTop > 1)
    return
  const top = box.scrollTop
  void nextTick(() => {
    if (box.scrollTop >= top)
      box.scrollTop = box.scrollHeight - box.clientHeight
  })
}
