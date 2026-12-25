export interface WelcomeGift {
  userId: string
  points: number
  validDays: number
}

export function signupGift(userId: unknown, raw: unknown): WelcomeGift | null {
  if (!userId || !raw || typeof raw !== 'object')
    return null
  const gift = raw as Record<string, unknown>
  const points = Number(gift.points)
  if (!Number.isSafeInteger(points) || points <= 0)
    return null
  return { userId: String(userId), points, validDays: Number(gift.valid_days) || 0 }
}

export function welcomeGiftShownKey(userId: string) {
  return `easytv_welcome_gift_shown_${userId}`
}
