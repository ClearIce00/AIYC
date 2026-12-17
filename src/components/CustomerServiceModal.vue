<script setup lang="ts">
import { computed } from 'vue';
import { useAppStore } from '@/stores/app';
import { useUiStore } from '@/stores/ui';
import { copyText } from '@/utils/format';
import AppIcon from './AppIcon.vue';
import BaseDialog from './BaseDialog.vue';

const ui = useUiStore();
const app = useAppStore();

const DEMO_QQ = '800-123-456';

const open = computed({
  get: () => ui.csOpen,
  set: (value: boolean) => { ui.csOpen = value; },
});

const supportQq = computed(() => (app.isDemo ? DEMO_QQ : (app.site?.supportQq || '')));
const supportQrUrl = computed(() => (app.isDemo ? '' : (app.site?.supportQrUrl || '')));
const supportEmail = computed(() => (app.isDemo ? '' : (app.site?.supportEmail || '')));
const hasSupport = computed(() => !!(supportQq.value || supportQrUrl.value || supportEmail.value));

const notices = computed(() => [
  '下单前请确认邮箱可正常接收通知，并核对所选规格与价格明细。',
  '整个充值流程只需要 Session，客服不会向你索要账号密码或邮箱验证码。',
  app.isDemo
    ? '支付成功后系统自动充值，通常 1–2 分钟完成；超时未支付订单会自动取消并退回优惠。'
    : '支付成功后请留意订单进度，充值完成后订单状态会更新为“已完成”；超时未支付订单会自动取消并退回优惠。',
  '充值完成后 30 天内享质保，掉订阅可凭订单号申请售后或退款。',
]);

async function copyQq() {
  if (!supportQq.value) return;
  const ok = await copyText(supportQq.value);
  const text = `客服 QQ：${supportQq.value}`;
  ui.toast(ok ? `客服 QQ 已复制：${supportQq.value}` : text, ok ? 'success' : 'info');
}

async function copyEmail() {
  if (!supportEmail.value) return;
  const ok = await copyText(supportEmail.value);
  ui.toast(ok ? `客服邮箱已复制：${supportEmail.value}` : `客服邮箱：${supportEmail.value}`, ok ? 'success' : 'info');
}
</script>

<template>
  <BaseDialog v-model:open="open" title="专属客服" :subtitle="app.isDemo ? '购买须知与联系方式（演示占位）' : '购买须知与联系方式'" :width="540">
    <div class="cs-grid">
      <div v-if="app.isDemo" class="cs-qr" role="img" aria-label="客服二维码占位">
        <div class="qr-box">
          <span class="qr-corner qr-corner--tl" />
          <span class="qr-corner qr-corner--tr" />
          <span class="qr-corner qr-corner--bl" />
          <AppIcon name="headset" :size="40" />
        </div>
        <strong>扫码添加专属客服</strong>
        <span>演示站点未接入真实客服二维码</span>
      </div>
      <div v-else-if="supportQrUrl" class="cs-qr">
        <img class="cs-qr-img" :src="supportQrUrl" alt="客服二维码">
        <strong>扫码添加专属客服</strong>
        <span>添加时请备注订单号</span>
      </div>
      <div v-else class="cs-qr cs-qr--info">
        <div class="qr-box">
          <AppIcon name="headset" :size="40" />
        </div>
        <strong>联系专属客服</strong>
        <span v-if="supportQq">客服 QQ：{{ supportQq }}</span>
        <span v-if="supportEmail">客服邮箱：{{ supportEmail }}</span>
        <span v-if="!hasSupport">请通过订单页面或站内公告中的方式联系客服</span>
      </div>

      <div class="cs-notice">
        <h4>购买须知</h4>
        <ul>
          <li v-for="item in notices" :key="item">{{ item }}</li>
        </ul>
      </div>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary" @click="ui.csOpen = false">关闭</button>
      <button v-if="supportQq" type="button" class="btn btn-primary" @click="copyQq">
        <AppIcon name="copy" :size="16" />
        {{ app.isDemo ? '复制客服 QQ（演示）' : '复制客服 QQ' }}
      </button>
      <button v-if="!app.isDemo && supportEmail" type="button" class="btn btn-primary" @click="copyEmail">
        <AppIcon name="copy" :size="16" />
        复制客服邮箱
      </button>
    </template>
  </BaseDialog>
</template>

<style scoped>
.cs-grid {
  display: grid;
  grid-template-columns: 180px 1fr;
  gap: 20px;
  align-items: start;
}

.cs-qr {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 16px 10px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--card-2);
  text-align: center;
  word-break: break-all;
}

.cs-qr-img {
  width: 124px;
  height: 124px;
  margin-bottom: 6px;
  border-radius: 12px;
  object-fit: contain;
  background: #fff;
}

.qr-box {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 104px;
  height: 104px;
  margin-bottom: 6px;
  border-radius: 12px;
  background:
    repeating-linear-gradient(45deg, var(--purple-soft) 0 6px, transparent 6px 12px),
    var(--card);
  color: var(--indigo);
}

.cs-qr--info .qr-box { background: var(--purple-soft); }

.qr-corner {
  position: absolute;
  width: 18px;
  height: 18px;
  border: 3px solid var(--ink);
}

.qr-corner--tl { top: 8px; left: 8px; border-right: none; border-bottom: none; }
.qr-corner--tr { top: 8px; right: 8px; border-left: none; border-bottom: none; }
.qr-corner--bl { bottom: 8px; left: 8px; border-right: none; border-top: none; }

.cs-qr strong { font-size: 13px; color: var(--ink); }
.cs-qr span { font-size: 11px; color: var(--muted); }

.cs-notice h4 {
  margin-bottom: 8px;
  font-size: 14px;
  font-weight: 700;
  color: var(--ink);
}

.cs-notice ul {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.cs-notice li {
  position: relative;
  padding-left: 14px;
  font-size: 13px;
  line-height: 1.65;
  color: var(--muted);
}

.cs-notice li::before {
  content: '';
  position: absolute;
  top: 8px;
  left: 0;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--indigo);
}

@media (max-width: 560px) {
  .cs-grid { grid-template-columns: 1fr; }
  .cs-qr { flex-direction: row; justify-content: flex-start; text-align: left; gap: 12px; flex-wrap: wrap; }
  .cs-qr :deep(strong),
  .cs-qr :deep(span) { display: block; }
  .cs-qr .qr-box { flex: none; width: 76px; height: 76px; margin-bottom: 0; }
  .cs-qr-img { width: 76px; height: 76px; margin-bottom: 0; flex: none; }
}
</style>
