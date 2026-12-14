import teamApi, { type TeamSpace } from '~/api/team'
import { AUTH_USER_STORAGE_KEY } from '~/utils/auth-user'
import { parseStoredAuthUser } from '~/utils/auth-login-parse'
import { parseSpaceHint, readWorkspaceTeamId, SPACE_HINT_COOKIE, writeWorkspaceTeamId, type SpaceHint } from '~/utils/workspace'

/**
 * 个人空间 / 团队空间（API.md 20）。切换后留在当前页并整页刷新，项目、资产、主体、任务、钱包按新空间重新拉。
 */
export function useWorkspace() {
  const teamId = useState('workspace-team-id', () => readWorkspaceTeamId())
  const teams = useState<TeamSpace[]>('workspace-teams', () => [])
  const loaded = useState('workspace-teams-loaded', () => false)
  /** 第一次拉取结束（成功或失败）。侧边栏据此决定团队空间要不要继续留骨架。 */
  const teamsSettled = useState('workspace-teams-settled', () => false)
  const teamsFailed = useState('workspace-teams-failed', () => false)
  const localePath = useLocalePath()
  const { t } = useI18n()
  const spaceHintCookie = useCookie<SpaceHint | null>(SPACE_HINT_COOKIE, {
    path: '/',
    maxAge: 120,
    sameSite: 'lax',
    default: () => null,
  })
  /** 团队列表回来之前，侧栏用这份已知目标画空间行 */
  const spaceHint = computed(() => parseSpaceHint(spaceHintCookie.value))

  const isTeam = computed(() => teamId.value > 0)
  const currentTeam = computed(() => teams.value.find(item => item.id === teamId.value) ?? null)
  /** 团队里的查看者不能生成、不能改队友画布 */
  const canGenerate = computed(() => !isTeam.value || currentTeam.value?.permission !== 'viewer')
  const isTeamAdmin = computed(() => isTeam.value && currentTeam.value?.permission === 'admin')

  async function loadTeams(force = false) {
    if (!import.meta.client)
      return
    // useState 的初值来自服务端（服务端读不到 localStorage，恒为 0），挂载后再以本地记录为准
    const stored = readWorkspaceTeamId()
    if (teamId.value !== stored)
      teamId.value = stored
    if (loaded.value && !force) {
      teamsSettled.value = true
      return
    }
    try {
      const res = await teamApi.spaces()
      if (!res?.success || !res.data) {
        teamsFailed.value = teams.value.length === 0
        return
      }
      teams.value = res.data.items ?? []
      teamsFailed.value = false
      loaded.value = true
    }
    catch {
      teamsFailed.value = teams.value.length === 0
      return
    }
    finally {
      teamsSettled.value = true
      // 正在跳走时这份提示是给下一页用的，不能在这里清掉
      if (!import.meta.client || !document.documentElement.classList.contains('is-switching-space'))
        spaceHintCookie.value = null
    }
    // 已被移出团队 / 团队解散：自动回到个人空间
    if (teamId.value > 0 && !teams.value.some(item => item.id === teamId.value))
      switchTo(0)
  }

  function switchTo(id: number, path?: string) {
    if (!import.meta.client)
      return
    const root = document.documentElement
    // 整页重载要等新文档，旧内容会停在屏幕上。先盖上加载态，画完一帧再走。
    if (root.classList.contains('is-switching-space'))
      return
    writeWorkspaceTeamId(id)
    teamId.value = id
    spaceHintCookie.value = spaceHintFor(id)
    root.classList.add('is-switching-space')
    let left = false
    const go = () => {
      if (left)
        return
      left = true
      if (!path) {
        window.location.reload()
        return
      }
      window.location.assign(localePath(path))
    }
    requestAnimationFrame(go)
    window.setTimeout(go, 80)
  }

  function spaceHintFor(id: number): SpaceHint {
    if (id > 0) {
      const team = teams.value.find(item => item.id === id)
      const name = team?.name || t('团队空间')
      return { id, name, letter: name.slice(0, 1), avatar: '' }
    }
    const stored = parseStoredAuthUser(localStorage.getItem(AUTH_USER_STORAGE_KEY))
    const nickname = String(stored?.nickname || stored?.username || '').trim()
    const avatar = String(stored?.avatar || '')
    return {
      id: 0,
      name: t('个人空间'),
      letter: nickname.slice(0, 1).toUpperCase() || 'E',
      avatar: avatar.length < 500 ? avatar : '',
    }
  }

  return { teamId, teams, teamsFailed, teamsSettled, isTeam, currentTeam, spaceHint, canGenerate, isTeamAdmin, loadTeams, switchTo }
}
