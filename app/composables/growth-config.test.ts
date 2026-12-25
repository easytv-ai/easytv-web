import { afterEach, expect, it, vi } from 'vitest'
import { computed, effectScope, ref, watch } from 'vue'
import { useGrowth } from './useGrowth'
import { normalizeGrowth, useStudioAppConfig } from './useStudioAppConfig'
import { signupGift } from '~/utils/welcome-gift'

const api = vi.hoisted(() => ({ tasks: vi.fn(), checkinStatus: vi.fn(), checkin: vi.fn(), config: vi.fn() }))
vi.mock('~/api/growth', () => ({ default: api }))
vi.mock('~/api/app', () => ({ default: api }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
  vi.useRealTimers()
})

function setup() {
  const user = ref({ id: 7 })
  const isLoggedIn = ref(true)
  const state = new Map()
  vi.stubGlobal('useState', (key: string, init: () => unknown) => {
    if (!state.has(key))
      state.set(key, ref(init()))
    return state.get(key)
  })
  vi.stubGlobal('computed', computed)
  vi.stubGlobal('watch', watch)
  vi.stubGlobal('useServerClock', () => ({ now: Date.now, calibrateFromUnix: vi.fn() }))
  vi.stubGlobal('useAuth', () => ({ user, isLoggedIn }))
  vi.stubGlobal('useTrack', () => ({ track: vi.fn() }))
  vi.stubGlobal('useWallet', () => ({ refresh: vi.fn() }))
  vi.stubGlobal('useI18n', () => ({ t: vi.fn() }))
  vi.stubGlobal('useToast', () => ({ add: vi.fn() }))
  const scope = effectScope()
  return { user, isLoggedIn, scope, growth: scope.run(useGrowth)!, config: scope.run(useStudioAppConfig)! }
}

it('账号切换丢弃旧任务响应，退出清除签到、奖励与进度', async () => {
  const { user, isLoggedIn, growth, scope } = setup()
  let finish!: (response: unknown) => void
  api.tasks.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  const pending = growth.loadTasks()
  user.value = { id: 9 }
  api.tasks.mockResolvedValueOnce({ success: true, data: { tasks: [{ key: 'first_video', points: 0 }] } })
  await growth.loadTasks()
  finish({ success: true, data: { tasks: [{ key: 'first_canvas', points: 50 }] } })
  await pending
  expect(growth.tasks.value?.tasks).toEqual([])
  expect(growth.allDone.value).toBe(true)
  growth.lastCompleted.value = { title: 'video', points: 1, at: 2 }
  isLoggedIn.value = false
  expect(growth.tasks.value).toBeNull()
  expect(growth.lastCompleted.value).toBeNull()
  scope.stop()
})

it('北京时间跨天重新获取签到状态，同一天复用，签到后用服务器状态', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-02T15:59:59Z'))
  const { growth, scope } = setup()
  const status = (done: boolean) => ({ success: true, data: { today_done: done, points_today: 0, month_days: [] } })
  api.checkinStatus.mockResolvedValueOnce(status(true)).mockResolvedValueOnce(status(false)).mockResolvedValueOnce(status(true))
  await growth.loadCheckin()
  await growth.loadCheckin()
  expect(api.checkinStatus).toHaveBeenCalledTimes(1)
  expect(growth.todayDone.value).toBe(true)
  vi.advanceTimersByTime(2000)
  await growth.loadCheckin()
  expect(growth.checkinPending.value).toBe(true)
  api.checkin.mockResolvedValueOnce({ success: true, data: { already: true, streak: 2 } })
  await growth.doCheckin()
  expect(growth.todayDone.value).toBe(true)
  expect(growth.checkin.value?.points_today).toBe(0)
  scope.stop()
})

it('配置支持显式关闭、按需刷新和请求失败保留原值', async () => {
  const { config, scope } = setup()
  const growth = { signup_points: 0, invite_invitee_points: 0, partner_rebate_rate: 0.07, partner_rebate_months: 0, transcribe_model: ' model-b ' }
  expect(normalizeGrowth(growth)).toMatchObject({ ...growth, transcribe_model: 'model-b' })
  api.config.mockResolvedValueOnce({ success: true, data: { growth, registration_enabled: false, password_login_enabled: false } })
  await config.load()
  expect(config.login.value).toMatchObject({ register: false, password: false })
  api.config.mockResolvedValueOnce({ success: false })
  await config.load(true)
  expect(config.growth.value?.partner_rebate_rate).toBe(0.07)
  api.config.mockResolvedValueOnce({ success: true, data: { growth: { ...growth, signup_points: 88 } } })
  await config.load(true)
  expect(config.growth.value?.signup_points).toBe(88)
  scope.stop()
})

it('礼包只提示当前注册实际发放的积分', () => {
  expect(signupGift(1, null)).toBeNull()
  expect(signupGift(1, { points: 0 })).toBeNull()
  expect(signupGift(2, { points: 17, valid_days: 6 })).toEqual({ userId: '2', points: 17, validDays: 6 })
})

it('已完成三项时按当前规则显示 35 / 135，保留 200 实发，配置刷新不重复提示到账', async () => {
  const { growth, config, scope } = setup()
  const tasks = [
    { key: 'first_canvas', status: 1, points: 50 },
    { key: 'first_video', status: 1, points: 50 },
    { key: 'first_work', status: 1, points: 100 },
    { key: 'first_invite', status: 0, points: 100 },
  ]
  const rates = { first_canvas: 5, first_video: 10, first_work: 20, first_invite: 100 }
  api.tasks.mockResolvedValue({ success: true, data: { tasks } })
  await growth.loadTasks()
  expect(growth.tasks.value).toMatchObject({ completedPoints: 200, total_points: 300, rewardsChanged: false })
  api.config.mockResolvedValueOnce({ success: true, data: { growth: { task_points: rates } } })
  await config.load(true)
  expect(growth.tasks.value?.tasks.map(task => task.points)).toEqual([5, 10, 20, 100])
  expect(growth.tasks.value).toMatchObject({ done: 3, completedPoints: 35, total_points: 135, earned_points: 200, rewardsChanged: true })
  expect(tasks[0]?.points).toBe(50)
  api.config.mockResolvedValueOnce({ success: true, data: { growth: { task_points: { ...rates, first_canvas: 0, first_invite: 0 } } } })
  await config.load(true)
  expect(growth.tasks.value?.tasks.map(task => task.key)).toEqual(['first_video', 'first_work'])
  expect(growth.tasks.value).toMatchObject({ done: 2, completedPoints: 30, total_points: 30, earned_points: 150 })
  expect(growth.lastCompleted.value).toBeNull()
  expect(growth.allDone.value).toBe(true)
  scope.stop()
})

it('新任务到账提示用实发积分，显示分值随后台配置更新', async () => {
  const { growth, config, scope } = setup()
  api.config.mockResolvedValueOnce({ success: true, data: { growth: { task_points: { first_canvas: 5 } } } })
  await config.load(true)
  const task = { key: 'first_canvas', title: '画布', points: 50 }
  api.tasks.mockResolvedValueOnce({ success: true, data: { tasks: [{ ...task, status: 0 }] } })
  await growth.loadTasks()
  api.tasks.mockResolvedValueOnce({ success: true, data: { tasks: [{ ...task, status: 1 }] } })
  await growth.loadTasks()
  expect(growth.tasks.value?.completedPoints).toBe(5)
  expect(growth.lastCompleted.value?.points).toBe(50)
  scope.stop()
})
