<script setup lang="ts">
import { ref, computed, watch, nextTick, onBeforeUnmount, useId } from 'vue'

const props = withDefaults(
  defineProps<{
    years: number[]
    modelValue: number | null
    placeholder?: string
  }>(),
  {
    placeholder: 'Year',
  },
)

const emit = defineEmits<{
  'update:modelValue': [year: number]
}>()

const instanceId = useId()
const listboxId = `year-listbox-${instanceId}`

const rootRef = ref<HTMLDivElement | null>(null)
const triggerRef = ref<HTMLButtonElement | null>(null)
const optionRefs = ref<HTMLLIElement[]>([])

const isOpen = ref(false)
const highlightedIndex = ref(-1)

const isActive = computed(() => props.modelValue !== null)
const displayLabel = computed(() =>
  props.modelValue !== null ? String(props.modelValue) : props.placeholder,
)
const activeOptionId = computed(() => {
  if (!isOpen.value || highlightedIndex.value < 0) return undefined
  const year = props.years[highlightedIndex.value]
  return year !== undefined ? `${listboxId}-opt-${year}` : undefined
})

function setOptionRef(el: unknown, idx: number): void {
  if (el instanceof HTMLLIElement) {
    optionRefs.value[idx] = el
  }
}

function scrollHighlightedIntoView(): void {
  const el = optionRefs.value[highlightedIndex.value]
  el?.scrollIntoView({ block: 'nearest' })
}

function openMenu(initialIndex?: number): void {
  if (props.years.length === 0) return
  isOpen.value = true
  if (initialIndex !== undefined) {
    highlightedIndex.value = Math.max(0, Math.min(props.years.length - 1, initialIndex))
  } else {
    const selectedIdx =
      props.modelValue !== null ? props.years.indexOf(props.modelValue) : -1
    highlightedIndex.value = selectedIdx >= 0 ? selectedIdx : 0
  }
  nextTick(() => {
    scrollHighlightedIntoView()
  })
}

function closeMenu(restoreFocus = false): void {
  if (!isOpen.value) return
  isOpen.value = false
  highlightedIndex.value = -1
  if (restoreFocus) {
    triggerRef.value?.focus()
  }
}

function toggleMenu(): void {
  if (isOpen.value) {
    closeMenu(false)
  } else {
    openMenu()
  }
}

function selectYear(year: number): void {
  emit('update:modelValue', year)
  closeMenu(true)
}

function moveHighlight(delta: number): void {
  if (props.years.length === 0) return
  if (!isOpen.value) {
    openMenu()
    return
  }
  const next =
    highlightedIndex.value < 0
      ? 0
      : (highlightedIndex.value + delta + props.years.length) % props.years.length
  highlightedIndex.value = next
  nextTick(() => {
    scrollHighlightedIntoView()
  })
}

function onTriggerKeydown(e: KeyboardEvent): void {
  switch (e.key) {
    case 'ArrowDown':
      e.preventDefault()
      if (!isOpen.value) {
        openMenu()
      } else {
        moveHighlight(1)
      }
      break
    case 'ArrowUp':
      e.preventDefault()
      if (!isOpen.value) {
        openMenu(props.years.length - 1)
      } else {
        moveHighlight(-1)
      }
      break
    case 'Home':
      if (isOpen.value) {
        e.preventDefault()
        highlightedIndex.value = 0
        nextTick(scrollHighlightedIntoView)
      }
      break
    case 'End':
      if (isOpen.value) {
        e.preventDefault()
        highlightedIndex.value = props.years.length - 1
        nextTick(scrollHighlightedIntoView)
      }
      break
    case 'Enter':
    case ' ':
      e.preventDefault()
      if (!isOpen.value) {
        openMenu()
      } else {
        const year = props.years[highlightedIndex.value]
        if (year !== undefined) {
          selectYear(year)
        }
      }
      break
    case 'Escape':
      if (isOpen.value) {
        e.preventDefault()
        closeMenu(true)
      }
      break
    case 'Tab':
      if (isOpen.value) {
        closeMenu(false)
      }
      break
  }
}

function onOutsidePointerDown(e: PointerEvent): void {
  if (!rootRef.value) return
  if (e.target instanceof Node && !rootRef.value.contains(e.target)) {
    closeMenu(false)
  }
}

watch(isOpen, (open) => {
  if (typeof document === 'undefined') return
  if (open) {
    document.addEventListener('pointerdown', onOutsidePointerDown)
  } else {
    document.removeEventListener('pointerdown', onOutsidePointerDown)
  }
})

watch(
  () => props.years,
  () => {
    optionRefs.value = []
    if (isOpen.value) {
      closeMenu(false)
    }
  },
)

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') {
    document.removeEventListener('pointerdown', onOutsidePointerDown)
  }
})
</script>

<template>
  <div ref="rootRef" class="year-dropdown">
    <button
      ref="triggerRef"
      type="button"
      class="year-dropdown-trigger tabular-nums"
      :class="{ 'is-active': isActive, 'is-open': isOpen }"
      aria-haspopup="listbox"
      :aria-expanded="isOpen"
      :aria-controls="listboxId"
      :aria-activedescendant="activeOptionId"
      aria-label="Select a specific year"
      @click="toggleMenu"
      @keydown="onTriggerKeydown"
    >
      <span class="year-dropdown-label">{{ displayLabel }}</span>
      <svg
        class="year-dropdown-chevron"
        width="12"
        height="12"
        viewBox="0 0 12 12"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M3 4.5L6 7.5L9 4.5"
          stroke="currentColor"
          stroke-width="1.35"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </button>

    <Transition name="year-menu">
      <ul
        v-if="isOpen"
        :id="listboxId"
        class="year-dropdown-menu"
        role="listbox"
        aria-label="Available years"
        tabindex="-1"
      >
        <li
          v-for="(year, idx) in years"
          :id="`${listboxId}-opt-${year}`"
          :key="year"
          :ref="(el) => setOptionRef(el, idx)"
          role="option"
          class="year-dropdown-option tabular-nums"
          :class="{
            'is-selected': modelValue === year,
            'is-highlighted': highlightedIndex === idx,
          }"
          :aria-selected="modelValue === year"
          @mouseenter="highlightedIndex = idx"
          @mousedown.prevent
          @click="selectYear(year)"
        >
          <span>{{ year }}</span>
          <svg
            v-if="modelValue === year"
            class="year-dropdown-check"
            width="12"
            height="12"
            viewBox="0 0 12 12"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M2.5 6.25L4.85 8.6L9.5 3.75"
              stroke="currentColor"
              stroke-width="1.4"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </li>
      </ul>
    </Transition>
  </div>
</template>

<style scoped>
.year-dropdown {
  position: relative;
  display: inline-flex;
}

.year-dropdown-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-height: 32px;
  min-width: 78px;
  padding: 5px 9px 5px 11px;
  border: 1px solid var(--border-control);
  border-radius: 6px;
  background-color: transparent;
  font-family: var(--font-serif);
  font-size: 0.84375rem;
  line-height: 1.2;
  color: var(--ink-muted);
  cursor: pointer;
  transition:
    background-color 0.18s var(--ease-out-expo),
    color 0.18s var(--ease-out-expo),
    border-color 0.18s var(--ease-out-expo);
}

.year-dropdown-trigger:not(.is-active):hover,
.year-dropdown-trigger:not(.is-active).is-open {
  color: var(--ink-primary);
  border-color: var(--ink-muted);
  background-color: var(--surface-hover-subtle);
}

.year-dropdown-trigger.is-active {
  background-color: var(--ink-primary);
  border-color: var(--ink-primary);
  color: var(--bg-paper);
}

.year-dropdown-trigger.is-active:hover,
.year-dropdown-trigger.is-active.is-open {
  background-color: var(--ink-primary);
  border-color: var(--ink-primary);
  color: var(--bg-paper);
}

.year-dropdown-chevron {
  flex-shrink: 0;
  opacity: 0.78;
  transition: transform 0.2s var(--ease-out-expo);
}

.year-dropdown-trigger.is-open .year-dropdown-chevron {
  transform: rotate(180deg);
}

.year-dropdown-menu {
  position: absolute;
  top: calc(100% + 5px);
  left: 0;
  z-index: 30;
  min-width: 112px;
  max-height: min(224px, 45dvh);
  overflow-y: auto;
  overscroll-behavior: contain;
  margin: 0;
  padding: 4px;
  list-style: none;
  background-color: var(--bg-loupe);
  border: 1px solid var(--border-control);
  border-radius: 8px;
  box-shadow: var(--shadow-loupe);
  transform-origin: top left;
}

.year-dropdown-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  min-height: 30px;
  padding: 5px 9px;
  border-radius: 5px;
  font-size: 0.84375rem;
  line-height: 1.2;
  color: var(--ink-primary);
  background-color: transparent;
  cursor: pointer;
  user-select: none;
  transition:
    background-color 0.14s var(--ease-out-expo),
    color 0.14s var(--ease-out-expo);
}

.year-dropdown-option.is-highlighted:not(.is-selected) {
  background-color: var(--bg-paper-recessed);
  color: var(--ink-primary);
}

.year-dropdown-option.is-selected {
  background-color: var(--ink-primary);
  color: var(--bg-paper);
  font-weight: 500;
}

.year-dropdown-option.is-selected.is-highlighted {
  background-color: var(--ink-primary);
  color: var(--bg-paper);
}

.year-dropdown-check {
  flex-shrink: 0;
}

.year-menu-enter-active {
  transition:
    opacity 0.18s var(--ease-out-expo),
    transform 0.2s var(--ease-out-expo);
}

.year-menu-leave-active {
  transition:
    opacity 0.12s var(--ease-out-expo),
    transform 0.12s var(--ease-out-expo);
}

.year-menu-enter-from,
.year-menu-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.985);
}

@media (max-width: 640px) {
  .year-dropdown-trigger {
    min-height: 44px;
    min-width: 92px;
  }

  .year-dropdown-option {
    min-height: 44px;
    padding: 8px 10px;
  }
}
</style>
