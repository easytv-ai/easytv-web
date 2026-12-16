import subjectApi, { type SubjectViewQuote } from '~/api/subject'
import type { GenerationTask, Subject } from '~/types/creative'
import { startHiddenAwarePoll } from '~/utils/hidden-poll'

type Progress = { done: number, total: number, failed: string[], error?: string }
const MAX_REFS = 6

export function useSubjectGeneration(onChange: () => void) {
  const { t } = useI18n()
  const { teamId, canGenerate } = useWorkspace()
  const { wallet, refresh } = useWallet()
  const toast = useToast()
  const states = reactive(new Map<number, Progress>())
  const running = reactive(new Map<number, () => void>())
  const progress = (id: number) => states.get(id)
  const generating = (id: number) => running.has(id)
  const row = ref<Subject>()
  const quote = ref<SubjectViewQuote>()
  const selected = ref<string[]>([])
  const options = ref<string[]>([])
  const quoting = ref(false)
  const submitting = ref(false)
  const error = ref('')
  const retrying = ref(false)
  const balance = computed(() => wallet.value?.balance)
  const existing = computed(() => (row.value?.refs ?? []).map(ref => ref.label))
  const overLimit = computed(() => existing.value.length + selected.value.filter(label => !existing.value.includes(label)).length > MAX_REFS)
  const insufficient = computed(() => balance.value != null && balance.value < (quote.value?.points ?? 0))
  const missingInput = computed(() => !!quote.value && !row.value?.look?.trim() && !(quote.value.can_reference && existing.value.length))
  const ready = computed(() => !!quote.value && selected.value.length > 0 && !quoting.value && !submitting.value
    && !overLimit.value && !insufficient.value && !missingInput.value && canGenerate.value)
  let ticket = 0
  let requestId = ''

  function close() {
    if (submitting.value)
      return
    ticket++
    row.value = undefined
    quoting.value = false
  }

  async function price(views?: string[]) {
    const current = row.value
    if (!current || submitting.value)
      return
    const token = ++ticket
    const model = quote.value?.model
    quote.value = undefined
    error.value = ''
    quoting.value = !!(views?.length ?? true)
    if (!quoting.value)
      return
    try {
      const res = await subjectApi.quote(current.id, views, model)
      if (token !== ticket)
        return
      if (!res.success || !res.data) {
        error.value = res.message || t('assets.subject.genQuoteFail')
        return
      }
      const data = res.data
      options.value = data.options
      selected.value = data.views
      if (!views && existing.value.length) {
        // 默认只补充空缺角度，替换已有图必须由用户主动勾选。
        const available = data.views.filter(label => !existing.value.includes(label)).slice(0, Math.max(0, MAX_REFS - existing.value.length))
        if (available.length !== data.views.length) {
          selected.value = available
          await price(available)
          return
        }
      }
      quote.value = data
    }
    catch {
      if (ticket === token)
        error.value = t('assets.subject.genQuoteFail')
    }
    finally {
      if (ticket === token)
        quoting.value = false
    }
  }

  function generate(subject: Subject, failedLabels?: string[]) {
    if (!subject.mine || !canGenerate.value || generating(subject.id) || submitting.value)
      return
    row.value = subject
    options.value = []
    selected.value = failedLabels ?? []
    retrying.value = !!failedLabels?.length
    quote.value = undefined
    requestId = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
    void refresh()
    void price(failedLabels)
  }

  function toggle(label: string) {
    if (submitting.value)
      return
    selected.value = selected.value.includes(label)
      ? selected.value.filter(item => item !== label)
      : [...selected.value, label]
    void price(selected.value)
  }

  function track(id: number, count: number, initial?: GenerationTask[]) {
    if (generating(id))
      return
    let pending = false
    let attempts = 0
    const state = reactive<Progress>({ done: 0, total: count, failed: [] })
    states.set(id, state)
    const stop = startHiddenAwarePoll(poll, 3000)
    running.set(id, stop)
    const active = () => running.get(id) === stop
    function finish() {
      stop()
      running.delete(id)
    }
    async function poll(first?: GenerationTask[]) {
      if (pending || !active())
        return
      pending = true
      try {
        const tasks = first ?? (await subjectApi.generation(id)).data?.tasks
        if (!active())
          return
        if (!tasks?.length)
          throw new Error()
        state.total = tasks.length
        state.failed = tasks.filter(task => task.status === 'failed' || task.status === 'cancelled')
          .map(task => task.node_id.slice(`subject-${id}-`.length))
        state.done = state.failed.length + tasks.filter(task => task.status === 'succeeded').length
        if (state.done < state.total) {
          attempts = 0
          return
        }
        const res = await subjectApi.sync(id, tasks.map(task => task.id))
        if (!active())
          return
        if (!res.success)
          throw new Error()
        finish()
        if (!state.failed.length) {
          states.delete(id)
          toast.add({ title: t('assets.subject.genSuccess'), color: 'success' })
        }
        void refresh()
        onChange()
      }
      catch {
        if (active() && ++attempts >= 3) {
          finish()
          state.error = t('assets.subject.genSyncFail')
        }
      }
      finally {
        pending = false
      }
    }
    void poll(initial)
  }

  async function submit() {
    const subject = row.value
    const cost = quote.value
    if (!subject || !cost || !ready.value || generating(subject.id))
      return
    const token = ticket
    submitting.value = true
    error.value = ''
    try {
      const res = await subjectApi.generate(subject.id, {
        model: cost.model, views: cost.views, expected_points: cost.points, request_id: requestId,
      })
      if (token !== ticket)
        return
      const tasks = res.data?.tasks
      if (!res.success || !tasks?.length) {
        quote.value = undefined
        error.value = res.message || t('生成失败')
        return
      }
      row.value = undefined
      track(subject.id, tasks.length, tasks)
      void refresh()
    }
    catch {
      if (ticket === token)
        error.value = t('生成失败')
    }
    finally {
      if (ticket === token)
        submitting.value = false
    }
  }

  function resume(rows: Subject[]) {
    for (const subject of rows) {
      const count = subject.generation_task_ids?.length
      if (count && subject.mine && !progress(subject.id)?.error)
        track(subject.id, count)
    }
  }

  function retry(subject: Subject) {
    const state = progress(subject.id)
    if (state?.error)
      track(subject.id, state.total)
    else
      generate(subject, state?.failed)
  }

  function reset() {
    submitting.value = false
    close()
    for (const stop of running.values())
      stop()
    running.clear()
    states.clear()
  }
  watch(teamId, reset, { flush: 'sync' })
  onScopeDispose(reset)
  onDeactivated(close)

  const dialog = reactive({
    row, quote, selected, options, existing, quoting, submitting, retrying, error, balance,
    overLimit, insufficient, missingInput, ready, toggle, submit, close,
    reprice: () => price(selected.value.length ? selected.value : undefined),
  })
  return { generate, generating, progress, resume, retry, dialog }
}
