<script setup lang="ts">
import { computed } from 'vue';
import { useUiStore } from '@/stores/ui';
import { copyText } from '@/utils/format';
import AppIcon from './AppIcon.vue';
import BaseDialog from './BaseDialog.vue';

const ui = useUiStore();

const DEMO_QQ = '800-123-456';

const open = computed({
  get: () => ui.csOpen,
  set: (value: boolean) => { ui.csOpen = value; },
});

const notices = [
  '下单前请确认邮箱可正常接收通知，并核对所选规格与价格明细。',
  '整个充值流程只需要 Session，客服不会向你索要账号密码或邮箱验证码。',
  '支付成功后系统自动充值，通常 1–2 分钟完成；超时未支付订单会自动取消并退回优惠。',
  '充值完成后 30 天内享质保，掉订阅可凭订单号申请售后或退款。',
];

async function copyQq() {
  const ok = await copyText(DEMO_QQ);
  ui.toast(ok ? `客服 QQ 已复制：${DEMO_QQ}（演示）` : `客服 QQ：${DEMO_QQ}（演示）`, ok ? 'success' : 'info');
}
</script>

<template>
  <BaseDialog v-model:open="open" title="专属客服" subtitle="购买须知与联系方式（演示占位）" :width="540">
    <div class="cs-grid">
      <div class="cs-qr" role="img" aria-label="客服二维码占位">
        <div class="qr-box">
          <span class="qr-corner qr-corner--tl" />
          <span class="qr-corner qr-corner--tr" />
          <span class="qr-corner qr-corner--bl" />
          <AppIcon name="headset" :size="40" />
        </div>
        <strong>扫码添加专属客服</strong>
        <span>演示站点未接入真实客服二维码</span>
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
      <button type="button" class="btn btn-primary" @click="copyQq">
        <AppIcon name="copy" :size="16" />
        复制客服 QQ（演示）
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
  .cs-qr { flex-direction: row; justify-content: flex-start; text-align: left; gap: 12px; }
  .cs-qr :deep(strong),
  .cs-qr :deep(span) { display: block; }
  .cs-qr .qr-box { flex: none; width: 76px; height: 76px; margin-bottom: 0; }
}
</style>
