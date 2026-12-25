import { useEventListener } from '@vueuse/core'
import { onScopeDispose } from 'vue'

function isTruncated(el: HTMLElement) {
  const style = getComputedStyle(el)
  if (style.textOverflow === 'ellipsis' && style.overflowX !== 'visible' && el.scrollWidth > el.clientWidth)
    return true
  return Number.parseInt(style.webkitLineClamp, 10) > 0 && el.scrollHeight > el.clientHeight
}

/** 只检查鼠标进入的元素和它的父级，弹窗和动态列表也共用这一组监听。 */
export function useOverflowTitles() {
  let active: { el: HTMLElement, title: string } | undefined

  function clear() {
    // 悬停期间组件可能已经更新了自己的提示。
    if (active && active.el.title === active.title)
      active.el.removeAttribute('title')
    active = undefined
  }

  useEventListener('pointerover', (event) => {
    if (event.pointerType === 'touch' || event.buttons)
      return
    clear()
    const target = event.target
    if (!(target instanceof HTMLElement) || target.isContentEditable || target.closest('[title], input, textarea, select, [role="tooltip"]'))
      return

    for (let el: HTMLElement | null = target; el && el !== document.body; el = el.parentElement) {
      if (!isTruncated(el))
        continue
      const title = el.innerText.trim()
      // 有些画布按钮已有包含完整名称的自定义提示。
      const tip = el.closest('button')?.querySelector(':scope > .canvas-tip')
      if (!title || tip?.textContent?.includes(title))
        return
      el.title = title
      active = { el, title }
      return
    }
  }, { capture: true })
  useEventListener('pointerout', clear, { capture: true })
  onScopeDispose(clear)
}
