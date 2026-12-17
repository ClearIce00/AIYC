<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import AppIcon from './AppIcon.vue';

const props = withDefaults(defineProps<{
  open: boolean;
  title?: string;
  subtitle?: string;
  width?: number;
  closeOnBackdrop?: boolean;
  closable?: boolean;
}>(), {
  width: 520,
  closeOnBackdrop: true,
  closable: true,
});

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'close'): void;
}>();

const dialogRef = ref<HTMLDialogElement | null>(null);
let scrollLocked = false;

function lockScroll() {
  if (scrollLocked) return;
  scrollLocked = true;
  document.documentElement.style.overflow = 'hidden';
}

function unlockScroll() {
  if (!scrollLocked) return;
  scrollLocked = false;
  document.documentElement.style.overflow = '';
}

function sync(value: boolean) {
  const el = dialogRef.value;
  if (!el) return;
  if (value) {
    if (!el.open) {
      if (typeof el.showModal === 'function') {
        try {
          el.showModal();
        } catch {
          el.setAttribute('open', '');
        }
      } else {
        el.setAttribute('open', '');
      }
    }
    lockScroll();
  } else {
    if (el.open) el.close();
    unlockScroll();
  }
}

function requestClose() {
  if (!props.closable) return;
  emit('update:open', false);
  emit('close');
}

function onBackdrop(event: MouseEvent) {
  if (event.target === dialogRef.value && props.closeOnBackdrop) requestClose();
}

function onCancel(event: Event) {
  event.preventDefault();
  requestClose();
}

function onNativeClose() {
  unlockScroll();
  if (props.open) {
    emit('update:open', false);
    emit('close');
  }
}

watch(() => props.open, value => sync(value), { flush: 'post' });
watch(() => props.closable, value => { if (value && dialogRef.value && !dialogRef.value.open) sync(props.open); });

onMounted(() => {
  nextTick(() => sync(props.open));
});

onBeforeUnmount(unlockScroll);

defineExpose({ close: requestClose });
</script>

<template>
  <dialog
    ref="dialogRef"
    class="base-dialog"
    :style="{ '--dialog-w': `${width}px` }"
    :aria-label="title"
    @click="onBackdrop"
    @cancel="onCancel"
    @close="onNativeClose"
  >
    <div class="dialog-card">
      <header v-if="title || $slots.header" class="dialog-head">
        <slot name="header">
          <div class="dialog-titles">
            <h3 class="dialog-title">{{ title }}</h3>
            <p v-if="subtitle" class="dialog-sub">{{ subtitle }}</p>
          </div>
        </slot>
        <button v-if="closable" type="button" class="dialog-close" aria-label="关闭" @click="requestClose">
          <AppIcon name="close" :size="18" />
        </button>
      </header>
      <div class="dialog-body">
        <slot />
      </div>
      <footer v-if="$slots.footer" class="dialog-foot">
        <slot name="footer" />
      </footer>
    </div>
  </dialog>
</template>
