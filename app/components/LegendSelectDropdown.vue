<script setup lang="ts">
import { ref, computed, watch, nextTick, onBeforeUnmount, useId } from 'vue'
import type { LegendMode } from '~/utils/poster/layout'

export interface LegendOption {
  value: LegendMode
  label: string
  description: string
}

const props = defineProps<{
  modelValue: LegendMode
  options: LegendOption[]
}>()

const emit = defineEmits<{
  'update:modelValue': [mode: LegendMode]
}>()

const instanceId = useId()
const listboxId = `legend-listbox-${instanceId}`

const rootRef = ref<HTMLDivElement | null>(null)
const triggerRef = ref<HTMLButtonElement | null>(null)
const optionRefs = ref<HTMLLIElement[]>([])

const isOpen = ref(false)
const highlightedIndex = ref(-1)

const selectedOption = computed(
  () => props.options.find((opt) => opt.value === props.modelValue) ?? props.options[0],
)

const activeOptionId = computed(() => {
  if (!isOpen.value || highlightedIndex.value < 0) return undefined
  const opt = props.options[highlightedIndex.value]
  return opt ? `${listboxId}-opt-${opt.value}` : undefined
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
  if (props.options.length === 0) return
  isOpen.value = true
  if (initialIndex !== undefined) {
    highlightedIndex.value = Math.max(0, Math.min(props.options.length - 1, initialIndex))
  } else {
    const selectedIdx = props.options.findIndex((opt) => opt.value === props.modelValue)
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

function selectOption(mode: LegendMode): void {
  emit('update:modelValue', mode)
  closeMenu(true)
}

function moveHighlight(delta: number): void {
  if (props.options.length === 0) return
  if (!isOpen.value) {
    openMenu()
    return
  }
  highlightedIndex.value =
    highlightedIndex.value < 0
      ? 0
      : (highlightedIndex.value + delta + props.options.length) % props.options.length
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
        openMenu(props.options.length - 1)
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
        highlightedIndex.value = props.options.length - 1
        nextTick(scrollHighlightedIntoView)
      }
      break
    case 'Enter':
    case ' ':
      e.preventDefault()
      if (!isOpen.value) {
        openMenu()
      } else {
        const opt = props.options[highlightedIndex.value]
        if (opt) {
          selectOption(opt.value)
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

function onPointerDownOutside(e: PointerEvent): void {
  if (!isOpen.value) return
  const target = e.target as Node | null
  if (rootRef.value && target && !rootRef.value.contains(target)) {
    closeMenu(false)
  }
}

watch(isOpen, (open) => {
  if (typeof document === 'undefined') return
  if (open) {
    document.addEventListener('pointerdown', onPointerDownOutside, true)
  } else {
    document.removeEventListener('pointerdown', onPointerDownOutside, true)
  }
})

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') {
    document.removeEventListener('pointerdown', onPointerDownOutside, true)
  }
})
</script>

<template>
  <div ref="rootRef" class="legend-select" :class="{ 'is-open': isOpen }">
    <button
      ref="triggerRef"
      type="button"
      class="legend-select-trigger"
      role="combobox"
      aria-haspopup="listbox"
      :aria-expanded="isOpen"
      :aria-controls="listboxId"
      :aria-activedescendant="activeOptionId"
      aria-labelledby="legend-heading"
      @click="toggleMenu"
      @keydown="onTriggerKeydown"
    >
      <span class="legend-select-value">{{ selectedOption?.label }}</span>
      <svg
        class="legend-select-chevron"
        width="13"
        height="13"
        viewBox="0 0 12 12"
        aria-hidden="true"
      >
        <path
          d="M2.5 4.25L6 7.75L9.5 4.25"
          fill="none"
          stroke="currentColor"
          stroke-width="1.35"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </button>

    <Transition name="legend-popover">
      <ul
        v-if="isOpen"
        :id="listboxId"
        class="legend-select-menu"
        role="listbox"
        aria-labelledby="legend-heading"
      >
        <li
          v-for="(opt, idx) in options"
          :id="`${listboxId}-opt-${opt.value}`"
          :key="opt.value"
          :ref="(el) => setOptionRef(el, idx)"
          class="legend-select-option"
          :class="{
            'is-selected': opt.value === modelValue,
            'is-highlighted': idx === highlightedIndex,
          }"
          role="option"
          :aria-selected="opt.value === modelValue"
          @mouseenter="highlightedIndex = idx"
          @mousedown.prevent="selectOption(opt.value)"
        >
          <span class="legend-option-row">
            <span class="legend-option-label">{{ opt.label }}</span>
            <svg
              v-if="opt.value === modelValue"
              class="legend-option-check"
              width="12"
              height="12"
              viewBox="0 0 12 12"
              aria-hidden="true"
            >
              <path
                d="M2.2 6.2L4.8 8.8L9.8 3.2"
                fill="none"
                stroke="currentColor"
                stroke-width="1.4"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </span>
          <span class="legend-option-desc">{{ opt.description }}</span>
        </li>
      </ul>
    </Transition>
  </div>
</template>

<style scoped>
.legend-select {
  position: relative;
  width: 100%;
}

.legend-select-trigger {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 11px;
  font-family: var(--font-serif);
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--ink-primary);
  background: transparent;
  border: 1px solid var(--border-control);
  border-radius: 7px;
  cursor: pointer;
  transition:
    border-color 0.16s ease,
    background-color 0.16s ease,
    color 0.16s ease;
}

.legend-select-trigger:hover {
  background: var(--surface-hover);
  border-color: var(--ink-muted);
}

.legend-select.is-open .legend-select-trigger {
  border-color: var(--accent-terracotta);
  background: var(--surface-hover);
}

.legend-select-trigger:focus-visible {
  outline: 2px solid var(--accent-terracotta);
  outline-offset: 2px;
}

.legend-select-chevron {
  color: var(--ink-muted);
  flex-shrink: 0;
  transition: transform 0.18s var(--ease-out-expo);
}

.legend-select.is-open .legend-select-chevron {
  transform: rotate(180deg);
}

.legend-select-menu {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  z-index: 40;
  margin: 0;
  padding: 5px;
  list-style: none;
  background: var(--bg-loupe);
  border: 1px solid var(--border-control);
  border-radius: 8px;
  box-shadow: var(--shadow-loupe);
}

.legend-select-option {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border-radius: 6px;
  cursor: pointer;
  transition: background-color 0.12s ease;
}

.legend-select-option + .legend-select-option {
  margin-top: 2px;
}

.legend-select-option.is-highlighted {
  background: var(--surface-hover);
}

.legend-select-option.is-selected {
  background: var(--dropzone-drag-tint);
}

.legend-option-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.legend-option-label {
  font-family: var(--font-serif);
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--ink-primary);
}

.legend-option-check {
  color: var(--accent-terracotta);
  flex-shrink: 0;
}

.legend-option-desc {
  font-family: var(--font-serif);
  font-size: 0.75rem;
  line-height: 1.35;
  color: var(--ink-muted);
}

.legend-popover-enter-active,
.legend-popover-leave-active {
  transition:
    opacity 0.14s var(--ease-out-expo),
    transform 0.14s var(--ease-out-expo);
}

.legend-popover-enter-from,
.legend-popover-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

@media (max-width: 640px) {
  .legend-select-trigger {
    min-height: 44px;
  }

  .legend-select-option {
    min-height: 44px;
    justify-content: center;
  }
}

@media (prefers-reduced-motion: reduce) {
  .legend-select-chevron,
  .legend-popover-enter-active,
  .legend-popover-leave-active {
    transition: none;
  }
}
</style>
