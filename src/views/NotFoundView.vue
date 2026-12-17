<script setup lang="ts">
import AppIcon from '@/components/AppIcon.vue';
</script>

<template>
  <div class="notfound shell">
    <div class="nf-card card">
      <span class="nf-code">404</span>
      <h1>页面走丢了</h1>
      <p>你访问的页面不存在或已被移动，可以返回首页继续挑选商品，或查看常见问题。</p>
      <div class="nf-actions">
        <RouterLink to="/" class="btn btn-primary">
          <AppIcon name="bag" :size="17" />
          返回首页
        </RouterLink>
        <RouterLink to="/faq" class="btn btn-secondary">
          <AppIcon name="help" :size="17" />
          常见问题
        </RouterLink>
      </div>
    </div>
  </div>
</template>

<style scoped>
.notfound {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 56vh;
  padding-top: 30px;
  padding-bottom: 30px;
}

.nf-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: 100%;
  max-width: 520px;
  padding: 46px 28px 40px;
  text-align: center;
}

.nf-code {
  font-size: 76px;
  font-weight: 900;
  line-height: 1;
  letter-spacing: -0.04em;
  background: var(--primary-gradient);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.nf-card h1 { margin-top: 6px; font-size: 22px; font-weight: 800; color: var(--ink); }

.nf-card p {
  max-width: 380px;
  font-size: 14px;
  line-height: 1.7;
  color: var(--muted);
}

.nf-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
  margin-top: 14px;
}

@media (max-width: 767px) {
  .nf-card { padding: 34px 18px 30px; }
  .nf-code { font-size: 60px; }
  .nf-actions { width: 100%; flex-direction: column; }
}
</style>
