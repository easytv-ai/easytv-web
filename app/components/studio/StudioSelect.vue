<script setup lang="ts">
/**
 * 站点下拉。原生 option 在 Windows 上是系统蓝条，跟黑色主题对不上，
 * 所以用手搓一层：按钮 + 浮层，点外面和 Esc 关掉。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

export type StudioSelectOption = {
  value: string | number
  label: string
  title?: string
  disabled?: boolean
}

const props = withDefaults(defineProps<{
  modelValue: string | number | null | undefined
  options: StudioSelectOption[]
  srLabel: string
  menuClass?: string
  disabled?: boolean
  /** default 跟设置页输入框齐高；compact 跟创作台圆角选择框齐高 */
  size?: 'default' | 'compact'
  /** 工具条可固定向上，滚动区域用 auto 按视口剩余空间翻转。 */
  placement?: 'down' | 'up' | 'auto'
}>(), {
  disabled: false,
  size: 'default',
  placement: 'down',
})

const emit = defineEmits<{
  'update:modelValue': [value: string | number]
}>()

const open = ref(false)
const rootRef = ref<HTMLElement | null>(null)
const triggerRef = ref<HTMLElement | null>(null)
const listRef = ref<HTMLElement | null>(null)

const currentOption = computed(() => props.options.find(item => item.value === props.modelValue))
const currentLabel = computed(() => currentOption.value?.label ?? (props.modelValue == null ? '' : String(props.modelValue)))

function toggle() {
  if (props.disabled)
    return
  open.value = !open.value
}

const menuBox = ref<Record<string, string>>({})
let followFrame = 0

function placeMenu() {
  const el = triggerRef.value || rootRef.value
  if (!el)
    return
  const rect = el.getBoundingClientRect()
  const auto = props.placement === 'auto'
  const gap = 6
  const edge = 8
  const maxHeight = 240
  const above = rect.top - gap - edge
  const below = window.innerHeight - rect.bottom - gap - edge
  const up = props.placement === 'up' || (auto && below < maxHeight && above > below)
  const width = Math.min(Math.max(rect.width, 148), window.innerWidth - 2 * edge)
  const next = {
    position: 'fixed',
    left: `${Math.max(edge, Math.min(rect.left, window.innerWidth - width - edge))}px`,
    right: 'auto',
    width: `${width}px`,
    bottom: up ? `${window.innerHeight - rect.top + gap}px` : 'auto',
    top: up ? 'auto' : `${rect.bottom + gap}px`,
    maxHeight: auto ? `${Math.min(maxHeight, Math.max(0, up ? above : below))}px` : '',
  }
  const prev = menuBox.value
  if (prev.left === next.left && prev.width === next.width && prev.top === next.top && prev.bottom === next.bottom && prev.maxHeight === next.maxHeight)
    return
  menuBox.value = next
}

function stopFollow() {
  if (!followFrame)
    return
  cancelAnimationFrame(followFrame)
  followFrame = 0
}

/**
 * 菜单挂在 body 上，只在打开时量一次就会停在原地。
 * 画布平移改的是检查器坐标，参数卡内部滚动也不冒泡成 window scroll，
 * 所以打开期间每帧按触发器重新贴位。
 */
function followMenu() {
  followFrame = 0
  if (!open.value)
    return
  placeMenu()
  followFrame = requestAnimationFrame(followMenu)
}

function onDocPointer(event: PointerEvent) {
  if (!open.value)
    return
  const target = event.target as Node
  if (rootRef.value?.contains(target) || listRef.value?.contains(target))
    return
  open.value = false
}

const listbox = useSelectListbox({
  items: () => props.options,
  modelValue: () => props.modelValue,
  open,
  disabled: () => props.disabled,
  trigger: triggerRef,
  list: listRef,
  commit: value => emit('update:modelValue', value),
})

/** 焦点不在触发器上时（Safari 点按钮不给焦点）兜底：Esc 仍能关掉 */
function onKey(event: KeyboardEvent) {
  if (!open.value || event.key !== 'Escape' || event.target === triggerRef.value)
    return
  event.preventDefault()
  open.value = false
}

watch(() => props.disabled, (off) => {
  if (off)
    open.value = false
})

watch(open, async (isOpen) => {
  stopFollow()
  if (!isOpen)
    return
  placeMenu()
  await nextTick()
  if (!open.value)
    return
  followFrame = requestAnimationFrame(followMenu)
})

onMounted(() => {
  document.addEventListener('pointerdown', onDocPointer, true)
  document.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  stopFollow()
  document.removeEventListener('pointerdown', onDocPointer, true)
  document.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div
    ref="rootRef"
    class="studio-select"
    :class="{
      'is-open': open,
      'is-compact': size === 'compact',
      'is-up': placement === 'up',
      'is-disabled': disabled,
    }"
  >
    <button
      ref="triggerRef"
      type="button"
      class="studio-select__trigger"
      :aria-label="srLabel"
      :aria-expanded="open"
      aria-haspopup="listbox"
      :aria-activedescendant="listbox.activeId.value"
      :disabled="disabled"
      @click="toggle"
      @keydown="listbox.onTriggerKeydown"
    >
      <span :title="currentOption?.title">{{ currentLabel }}</span>
      <UIcon name="i-lucide-chevron-down" class="size-4 studio-select__chevron" />
    </button>
    <Teleport to="body">
      <ul
        v-if="open"
        ref="listRef"
        class="studio-select__menu is-portal"
        :class="[menuClass, { 'is-compact': size === 'compact' }]"
        role="listbox"
        :aria-label="srLabel"
        :style="menuBox"
        @wheel.stop
      >
        <li v-for="(option, index) in options" :key="String(option.value)">
          <button
            :id="listbox.optionId(index)"
            type="button"
            tabindex="-1"
            class="studio-select__option"
            :class="{ 'is-on': option.value === modelValue, 'is-active': index === listbox.activeIndex.value }"
            role="option"
            :aria-selected="option.value === modelValue"
            :disabled="option.disabled"
            @click="listbox.onPick(option.value, option.disabled)"
          >
            <span :title="option.title">{{ option.label }}</span>
            <UIcon v-if="option.value === modelValue" name="i-lucide-check" class="size-3.5" />
          </button>
        </li>
      </ul>
    </Teleport>
  </div>
</template>
