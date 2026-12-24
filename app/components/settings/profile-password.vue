<script setup lang="ts">
import accountApi from '~/api/account'
import { PASSWORD_MAX, PASSWORD_MIN } from '~/utils/password'

const props = defineProps<{ email: string }>()
const { t } = useI18n()
const { user, setUser } = useAuth()
const { closeSettings } = useSettingsModal()
const { openLogin } = useLoginModal()
const toast = useToast()
const editing = ref(false)
const saving = ref(false)
const error = ref('')
const form = reactive({ current: '', next: '', confirm: '' })
const fields = computed(() => [
  { key: 'current', label: t('account.password.current') },
  { key: 'next', label: t('account.password.next') },
  { key: 'confirm', label: t('account.password.confirm') },
] as const)

function cancel() {
  if (saving.value)
    return
  editing.value = false
  error.value = ''
  form.current = form.next = form.confirm = ''
}

onDeactivated(cancel)

async function submit() {
  if (saving.value)
    return
  if (Array.from(form.next).length < PASSWORD_MIN || form.next.length > PASSWORD_MAX) {
    error.value = t('auth.errors.passwordLength', { hint: t('auth.passwordLengthHint') })
    return
  }
  if (form.next === form.current) {
    error.value = t('account.password.same')
    return
  }
  if (form.next !== form.confirm) {
    error.value = t('auth.errors.passwordMismatch')
    return
  }
  const accountId = user.value?.id
  saving.value = true
  error.value = ''
  try {
    const res = await accountApi.changePassword(form.current, form.next)
    if (!res.success) {
      error.value = res.code === 'incorrect_password' ? t('account.password.incorrect') : t('account.password.failed')
      return
    }
    if (!user.value || user.value.id !== accountId)
      return
    closeSettings()
    setUser(null)
    openLogin({ email: props.email })
    toast.add({ title: t('account.password.success'), color: 'success' })
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="profile-line">
    <span>{{ t('登录密码') }}</span>
    <b aria-hidden="true">••••••••</b>
    <button type="button" class="profile-pill" :disabled="saving" :aria-expanded="editing" @click="editing ? cancel() : editing = true">
      {{ editing ? t('取消') : t('account.password.change') }}
    </button>
  </div>
  <form v-if="editing" class="grid gap-3" @submit.prevent="submit" @keydown.esc.stop.prevent="cancel" @input="error = ''">
    <input type="text" :value="email" autocomplete="username" hidden readonly>
    <label v-for="field in fields" :key="field.key" class="grid gap-1 text-sm">
      {{ field.label }}
      <input
        v-model="form[field.key]"
        class="settings-input w-full"
        type="password"
        :autocomplete="field.key === 'current' ? 'current-password' : 'new-password'"
        :maxlength="field.key === 'current' ? undefined : PASSWORD_MAX"
        :placeholder="field.key === 'next' ? t('auth.passwordLengthHint') : undefined"
        :disabled="saving"
        required
      >
    </label>
    <p class="settings-hint">{{ t('account.password.hint') }}</p>
    <p v-if="error" class="publish-error" role="alert">{{ error }}</p>
    <button type="submit" class="profile-pill justify-self-end" :disabled="saving">
      {{ saving ? t('保存中…') : t('保存') }}
    </button>
  </form>
</template>
