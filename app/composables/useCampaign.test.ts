import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { campaignApi } from '~/api/campaign'
import http from '~/api/http'
import { useCampaign } from './useCampaign'

vi.mock('~/api/http', () => ({ default: { post: vi.fn() } }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('活动重投', () => {
  it('旧版本在发奖前失效时不再显示已通过，保留已经结算的历史名次', () => {
    vi.stubGlobal('useState', (_key: string, init: () => unknown) => ref(init()))
    vi.stubGlobal('useServerClock', () => ({ now: () => 0 }))
    vi.stubGlobal('useI18n', () => ({ t: (key: string) => key }))
    vi.stubGlobal('computed', computed)
    const { entryStatusLabel } = useCampaign()
    expect(entryStatusLabel({ status: 1, rank: 0 })).toBe('已通过')
    expect(entryStatusLabel({ status: 1, rank: 0, invalid: true })).toBe('studio.publish.entryInvalid')
    expect(entryStatusLabel({ status: 1, rank: 1, invalid: true })).toBe('第 {n} 名')
  })

  it('仅在确认后向原活动和作品回传重投凭据', async () => {
    await campaignApi.enter(8, 19)
    await campaignApi.enter(8, 19, 'latest')
    expect(http.post).toHaveBeenNthCalledWith(1, '/user/work/8/enter', { campaign_id: 19, resubmit_token: undefined })
    expect(http.post).toHaveBeenNthCalledWith(2, '/user/work/8/enter', { campaign_id: 19, resubmit_token: 'latest' })
  })
})
