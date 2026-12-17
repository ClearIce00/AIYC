<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import AppFooter from '@/components/AppFooter.vue';
import AppHeader from '@/components/AppHeader.vue';
import CustomerServiceModal from '@/components/CustomerServiceModal.vue';
import QuickRail from '@/components/QuickRail.vue';
import ShareManualDialog from '@/components/ShareManualDialog.vue';
import ToastHost from '@/components/ToastHost.vue';
import TutorialDialog from '@/components/TutorialDialog.vue';
import { useAppStore } from '@/stores/app';
import { useUserStore } from '@/stores/user';

const app = useAppStore();
const user = useUserStore();
const route = useRoute();
const bare = computed(() => !!route.meta.bare);

onMounted(() => {
  app.loadCatalog().catch(() => { /* 页面内展示错误并提供重试 */ });
  user.refreshMe();
});
</script>

<template>
  <div class="app-shell">
    <template v-if="!bare">
      <AppHeader />
      <main class="app-main">
        <RouterView />
      </main>
      <AppFooter />
      <QuickRail />
      <TutorialDialog />
      <CustomerServiceModal />
      <ShareManualDialog />
    </template>
    <RouterView v-else />
    <ToastHost />
  </div>
</template>

<style scoped>
.app-shell {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
}

.app-main { flex: 1; }
</style>
