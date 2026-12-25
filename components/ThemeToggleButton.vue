<script setup lang="ts">
import { computed, ref, onMounted } from 'vue'
import { useThemeMode } from '~/composables/useThemeMode'

const props = defineProps<{
  /** Render with an opaque paper pill backing when floating over artwork */
  floating?: boolean
}>()

const { resolvedTheme, toggleTheme } = useThemeMode()
const isMounted = ref(false)

onMounted(() => {
  isMounted.value = true
})

const actionLabel = computed(() => {
  if (!isMounted.value) return 'Toggle color theme'
  return resolvedTheme.value === 'dark'
    ? 'Switch to light cream stock'
    : 'Switch to dark obsidian stock'
})
</script>

<template>
  <button
    type="button"
    class="theme-toggle-btn"
    :class="{ 'is-floating': props.floating }"
    :aria-label="actionLabel"
    :title="actionLabel"
    @click="toggleTheme"
  >
    <span class="theme-icon-stack" aria-hidden="true">
      <svg
        class="theme-icon icon-sun"
        width="15"
        height="15"
        viewBox="0 0 16 16"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <circle cx="8" cy="8" r="3.2" stroke="currentColor" stroke-width="1.2" />
        <path
          d="M8 1.5V3M8 13V14.5M1.5 8H3M13 8H14.5M3.4 3.4L4.45 4.45M11.55 11.55L12.6 12.6M12.6 3.4L11.55 4.45M4.45 11.55L3.4 12.6"
          stroke="currentColor"
          stroke-width="1.2"
          stroke-linecap="round"
        />
      </svg>

      <svg
        class="theme-icon icon-moon"
        width="15"
        height="15"
        viewBox="0 0 16 16"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <path
          d="M13.35 9.85A5.5 5.5 0 0 1 6.15 2.65a5.5 5.5 0 1 0 7.2 7.2Z"
          stroke="currentColor"
          stroke-width="1.2"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </span>
  </button>
</template>

<style scoped>
.theme-toggle-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 1px solid var(--border-control);
  border-radius: 6px;
  background-color: transparent;
  color: var(--ink-muted);
  cursor: pointer;
  flex-shrink: 0;
  transition:
    color 0.2s var(--ease-out-expo),
    border-color 0.2s var(--ease-out-expo),
    background-color 0.2s var(--ease-out-expo);
}

.theme-toggle-btn.is-floating {
  background-color: var(--bg-paper);
  box-shadow: var(--shadow-soft);
  color: var(--ink-primary);
}

.theme-toggle-btn:hover {
  color: var(--ink-primary);
  border-color: var(--ink-muted);
  background-color: var(--surface-hover-subtle);
}

.theme-toggle-btn.is-floating:hover {
  background-color: var(--bg-paper-elevated);
}

.theme-icon-stack {
  position: relative;
  width: 15px;
  height: 15px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.theme-icon {
  position: absolute;
  inset: 0;
  transition:
    opacity 0.26s var(--ease-out-expo),
    transform 0.32s var(--ease-out-expo);
}

.icon-sun {
  opacity: var(--theme-sun-opacity);
  transform: var(--theme-sun-transform);
}

.icon-moon {
  opacity: var(--theme-moon-opacity);
  transform: var(--theme-moon-transform);
}

@media (max-width: 640px) {
  .theme-toggle-btn {
    width: 44px;
    height: 44px;
  }
}
</style>
