import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { useOverflowTitles } from './useOverflowTitles'

const handlers = vi.hoisted(() => new Map<string, (event: object) => void>())
vi.mock('@vueuse/core', () => ({
  useEventListener: (type: string, handler: (event: object) => void) => handlers.set(type, handler),
}))

class Label {
  title = ''
  innerText = '完整名称'
  parentElement?: Label
  style = { textOverflow: 'ellipsis', overflowX: 'hidden', webkitLineClamp: 'none' }
  clientWidth = 100
  scrollWidth = 150
  clientHeight = 20
  scrollHeight = 20
  closest = () => this.title ? this : null
  removeAttribute = () => { this.title = '' }
}

let scope: ReturnType<typeof effectScope>
beforeEach(() => {
  vi.stubGlobal('HTMLElement', Label)
  vi.stubGlobal('document', { body: {} })
  vi.stubGlobal('getComputedStyle', (el: Label) => el.style)
  scope = effectScope()
  scope.run(useOverflowTitles)
})
afterEach(() => {
  scope.stop()
  vi.unstubAllGlobals()
})

it('悬停在子元素上时检查父级，移出后清理并按新宽度重新判断', () => {
  const parent = new Label()
  const target = new Label()
  target.parentElement = parent
  target.scrollWidth = target.clientWidth
  handlers.get('pointerover')!({ target })
  expect(parent.title).toBe(parent.innerText)
  expect(target.title).toBe('')
  handlers.get('pointerout')!({})
  expect(parent.title).toBe('')
  parent.clientWidth = parent.scrollWidth
  handlers.get('pointerover')!({ target })
  expect(parent.title).toBe('')
})

it('多行省略按高度判断，保留组件后来设置的提示', () => {
  const target = new Label()
  target.style.textOverflow = 'clip'
  target.scrollHeight = 60
  handlers.get('pointerover')!({ target })
  expect(target.title).toBe('')
  target.style.webkitLineClamp = '2'
  handlers.get('pointerover')!({ target })
  expect(target.title).toBe(target.innerText)
  target.title = '已有说明'
  handlers.get('pointerout')!({})
  handlers.get('pointerover')!({ target })
  expect(target.title).toBe('已有说明')
})
