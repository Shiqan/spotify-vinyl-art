import { ref, computed } from 'vue'
import { getPosterPalette, type PosterTheme } from '~/utils/poster/palette'

export type ThemePreference = 'system' | 'light' | 'dark'

const STORAGE_KEY = 'vinyl-theme-preference'

const preference = ref<ThemePreference>('system')
const systemPrefersDark = ref<boolean>(false)
let initialized = false

function applyThemeToDom(theme: PosterTheme): void {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.theme = theme
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) {
    meta.setAttribute('content', getPosterPalette(theme).paper)
  }
}

export function useThemeMode() {
  const resolvedTheme = computed<PosterTheme>(() => {
    if (preference.value === 'system') {
      return systemPrefersDark.value ? 'dark' : 'light'
    }
    return preference.value
  })

  function initThemeClient(): void {
    if (typeof window === 'undefined' || initialized) return
    initialized = true

    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    systemPrefersDark.value = mq.matches

    try {
      const saved = window.localStorage.getItem(STORAGE_KEY)
      if (saved === 'light' || saved === 'dark' || saved === 'system') {
        preference.value = saved
      }
    } catch {
      // Ignore storage errors when browser settings block localStorage.
    }

    applyThemeToDom(resolvedTheme.value)

    mq.addEventListener('change', (e) => {
      systemPrefersDark.value = e.matches
      if (preference.value === 'system') {
        applyThemeToDom(e.matches ? 'dark' : 'light')
      }
    })
  }

  function setThemePreference(next: ThemePreference): void {
    preference.value = next
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, next)
      } catch {
        // Ignore storage errors when browser settings block localStorage.
      }
    }
    applyThemeToDom(resolvedTheme.value)
  }

  function toggleTheme(): void {
    const next: PosterTheme = resolvedTheme.value === 'dark' ? 'light' : 'dark'
    setThemePreference(next)
  }

  return {
    preference,
    resolvedTheme,
    initThemeClient,
    setThemePreference,
    toggleTheme,
  }
}
