import { onBeforeUnmount, onMounted } from "vue";
import { useQuasar } from "quasar";
import { useAppContextStore } from "~/store/appContext";
import type { Ref } from "vue";

interface HeaderShortcuts {
  currentProject: Ref<string | null>;
  showNewProject: Ref<boolean>;
  showOpenProject: Ref<boolean>;
  compileActiveTab: () => Promise<void>;
}

export function useHeaderShortcuts(actions: HeaderShortcuts) {
  const $q = useQuasar();
  const store = useAppContextStore();

  async function undo() {
    try {
      await store.undoActiveTab();
    } catch (error) {
      $q.notify({ type: "negative", message: `Undo failed: ${String(error)}` });
    }
  }

  async function redo() {
    try {
      await store.redoActiveTab();
    } catch (error) {
      $q.notify({ type: "negative", message: `Redo failed: ${String(error)}` });
    }
  }

  function handleEditorShortcut(event: KeyboardEvent) {
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable || target.closest("input, textarea, [contenteditable=true]"))
    ) {
      return;
    }

    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && key === "n") {
      event.preventDefault();
      actions.showNewProject.value = true;
    } else if ((event.ctrlKey || event.metaKey) && key === "o") {
      event.preventDefault();
      actions.showOpenProject.value = true;
    } else if ((event.ctrlKey || event.metaKey) && key === "z") {
      event.preventDefault();
      void (event.shiftKey ? redo() : undo());
    } else if ((event.ctrlKey || event.metaKey) && key === "y") {
      event.preventDefault();
      void redo();
    } else if (key === "f5" && actions.currentProject.value) {
      event.preventDefault();
      void actions.compileActiveTab();
    }
  }

  onMounted(() => window.addEventListener("keydown", handleEditorShortcut));
  onBeforeUnmount(() => window.removeEventListener("keydown", handleEditorShortcut));

  return { undo, redo };
}
