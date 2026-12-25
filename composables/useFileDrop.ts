import { getCurrentInstance, onBeforeUnmount, onMounted, ref } from 'vue'

export interface UseFileDropOptions {
  isDisabled: () => boolean
  onDropFiles: (files: FileList) => void
}

function hasDraggedFiles(e: DragEvent): boolean {
  return Boolean(e.dataTransfer?.types?.includes('Files'))
}

/**
 * Tracks nested file drag-enter/leave events and dispatches dropped files.
 */
export function useFileDrop(options: UseFileDropOptions) {
  const isDraggingOver = ref(false)
  let dragDepth = 0

  function resetDragState(): void {
    dragDepth = 0
    isDraggingOver.value = false
  }

  function onDragEnter(e: DragEvent): void {
    if (options.isDisabled() || !hasDraggedFiles(e)) return
    dragDepth++
    isDraggingOver.value = true
  }

  function onDragOver(e: DragEvent): void {
    if (options.isDisabled() || !hasDraggedFiles(e)) return
    isDraggingOver.value = true
  }

  function onDragLeave(e: DragEvent): void {
    if (!hasDraggedFiles(e)) return
    dragDepth = Math.max(0, dragDepth - 1)
    if (dragDepth === 0) {
      isDraggingOver.value = false
    }
  }

  function onDrop(e: DragEvent): void {
    resetDragState()
    if (options.isDisabled()) return
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      options.onDropFiles(e.dataTransfer.files)
    }
  }

  if (getCurrentInstance()) {
    onMounted(() => {
      if (typeof window === 'undefined') return
      window.addEventListener('dragend', resetDragState)
      window.addEventListener('blur', resetDragState)
    })

    onBeforeUnmount(() => {
      if (typeof window === 'undefined') return
      window.removeEventListener('dragend', resetDragState)
      window.removeEventListener('blur', resetDragState)
    })
  }

  return {
    isDraggingOver,
    resetDragState,
    onDragEnter,
    onDragOver,
    onDragLeave,
    onDrop,
  }
}
