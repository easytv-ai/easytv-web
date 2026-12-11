import { buildLegalDocuments } from '~/content/legal'

/** 登录弹窗和独立协议页共用：界面语言一变，三份协议正文跟着换。 */
export function useLegalDocuments() {
  const { locale } = useI18n()
  const config = useRuntimeConfig()

  return computed(() =>
    buildLegalDocuments(
      String(config.public.contactEmail || ''),
      String(config.public.siteName || 'EasyTV'),
      locale.value,
    ),
  )
}
