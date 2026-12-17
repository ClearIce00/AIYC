import { defineStore } from 'pinia';
import { ref } from 'vue';

export interface ToastItem {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
}

export const useUiStore = defineStore('ui', () => {
  const toasts = ref<ToastItem[]>([]);
  let seq = 0;

  function dismissToast(id: number) {
    toasts.value = toasts.value.filter(t => t.id !== id);
  }

  function toast(text: string, tone: ToastItem['tone'] = 'info', duration = 2600) {
    const id = ++seq;
    toasts.value.push({ id, text, tone });
    window.setTimeout(() => dismissToast(id), duration);
  }

  const tutorialOpen = ref(false);
  const csOpen = ref(false);
  const shareOpen = ref(false);
  const shareText = ref('');
  const shareTitle = ref('复制分享内容');

  function openTutorial() {
    tutorialOpen.value = true;
  }
  function openCustomerService() {
    csOpen.value = true;
  }
  function openShareManual(text: string, title = '复制分享内容') {
    shareText.value = text;
    shareTitle.value = title;
    shareOpen.value = true;
  }

  return {
    toasts, toast, dismissToast,
    tutorialOpen, csOpen, shareOpen, shareText, shareTitle,
    openTutorial, openCustomerService, openShareManual,
  };
});
