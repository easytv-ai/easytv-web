import { getUserId } from '~/utils/auth-user'
import { readWorkspaceTeamId } from '~/utils/workspace'

export type PersonalPromptEntry = { userId: string, teamId: number, text: string }

/** 画布只能接收文字。团队空间需先确认，切换账号或空间后原确认失效。 */
export function personalPromptEntry(text: string, message: string): PersonalPromptEntry | undefined {
  const userId = getUserId()
  const teamId = readWorkspaceTeamId()
  if (!text || userId === '-1' || (teamId && !window.confirm(message)))
    return
  return { userId, teamId, text }
}

export function personalPromptText(entry?: PersonalPromptEntry) {
  return entry && entry.userId === getUserId() && entry.teamId === readWorkspaceTeamId() ? entry.text : ''
}
