<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { errorMessage } from '@/api/http';
import type { Order } from '@/api/types';
import { useAppStore } from '@/stores/app';
import { useOrdersStore } from '@/stores/orders';
import AppIcon from './AppIcon.vue';
import BaseDialog from './BaseDialog.vue';

const props = defineProps<{
  open: boolean;
  order: Order | null;
}>();

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'done', order: Order): void;
}>();

const BENEFIT_REASONS = ['买错规格或区域', '重复下单', '未使用，申请退款', '其他原因'];
const REFUND_CYCLE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_LEN = 200;

const app = useAppStore();
const orders = useOrdersStore();

const reason = ref('');
const submitting = ref(false);
const submitError = ref('');

const open = computed({
  get: () => props.open,
  set: (value: boolean) => emit('update:open', value),
});

const isBenefit = computed(() => props.order?.productKind === 'benefit-card');

const estimate = computed(() => {
  const o = props.order;
  if (!o) return null;
  if (isBenefit.value) {
    return { total: o.total, remainingDays: null as number | null, cycleDays: REFUND_CYCLE_DAYS, usedDays: null as number | null, refundAmount: o.total };
  }
  const base = o.finishedAt || Date.now();
  const remainingDays = Math.min(REFUND_CYCLE_DAYS, Math.max(0, Math.ceil((base + REFUND_CYCLE_DAYS * DAY_MS - Date.now()) / DAY_MS)));
  const refundAmount = Math.round((o.total * remainingDays / REFUND_CYCLE_DAYS + Number.EPSILON) * 100) / 100;
  return {
    total: o.total,
    remainingDays: remainingDays as number | null,
    cycleDays: REFUND_CYCLE_DAYS,
    usedDays: (REFUND_CYCLE_DAYS - remainingDays) as number | null,
    refundAmount,
  };
});

watch(() => props.open, value => {
  if (value) {
    reason.value = '';
    submitError.value = '';
    submitting.value = false;
  }
});

function pick(text: string) {
  reason.value = text;
  submitError.value = '';
}

async function submit() {
  const order = props.order;
  if (!order || submitting.value) return;
  const benefit = order.productKind === 'benefit-card';
  const text = reason.value.trim();
  if (benefit && !text) {
    submitError.value = '请填写或选择退款原因，方便客服快速审核';
    return;
  }
  submitting.value = true;
  submitError.value = '';
  try {
    const updated = await orders.refundOrder(
      order.id,
      (text || (benefit ? '' : '订阅掉线')).slice(0, MAX_LEN),
      benefit ? 'benefit' : 'offline',
    );
    emit('done', updated);
    open.value = false;
  } catch (err) {
    submitError.value = errorMessage(err, '退款申请提交失败，请稍后重试');
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <BaseDialog
    v-model:open="open"
    title="申请退款"
    :subtitle="app.isDemo ? '30 天质保期内可申请，提交后需后台审核，审核通过后原路退回（演示为模拟退款）' : '30 天质保期内可申请，提交后需后台审核，审核通过后原路退回'"
    :width="520"
    :closable="!submitting"
    :close-on-backdrop="!submitting"
  >
    <div v-if="order" class="refund-brief">
      <div class="brief-main">
        <strong>{{ order.productTitle }}</strong>
        <span>{{ order.skuName }} ×{{ order.quantity }} · 订单号 {{ order.orderNo }}</span>
      </div>
      <span class="brief-amount">¥{{ order.total.toFixed(2) }}</span>
    </div>

    <template v-if="order && isBenefit">
      <div class="warn-tip">
        <AppIcon name="info" :size="15" />
        <span>权益卡订单退款：若权益卡已产生使用次数（含好友共享使用），将无法退款；退款申请提交后权益卡立即作废，并同步取消所有好友的权益分享。</span>
      </div>

      <label class="field-label" for="refund-reason">退款原因</label>
      <div class="quick-list">
        <button
          v-for="item in BENEFIT_REASONS"
          :key="item"
          type="button"
          class="quick-chip"
          :class="{ 'is-active': reason === item }"
          :disabled="submitting"
          @click="pick(item)"
        >{{ item }}</button>
      </div>
      <textarea
        id="refund-reason"
        v-model="reason"
        class="textarea reason-input"
        rows="3"
        :maxlength="MAX_LEN"
        placeholder="请补充说明问题，例如：买错规格，希望退款"
        :disabled="submitting"
        @input="submitError = ''"
      />
      <p class="count-hint">{{ reason.length }} / {{ MAX_LEN }}</p>
    </template>

    <template v-else-if="order && estimate">
      <div class="warn-tip">
        <AppIcon name="info" :size="15" />
        <span>仅支持订阅掉线退款（订阅失效 / 掉线 / 被回收）。提交后由后台人工审核，审核通过后按剩余天数折算退款。</span>
      </div>

      <label class="field-label">退款类型</label>
      <div class="quick-list">
        <button type="button" class="quick-chip is-active" :disabled="submitting" @click="submitError = ''">订阅掉线</button>
      </div>

      <div class="estimate-box">
        <div class="est-row">
          <span>订单实付</span>
          <strong>¥{{ estimate.total.toFixed(2) }}</strong>
        </div>
        <div class="est-row">
          <span>剩余天数（不足一天按一天计）</span>
          <strong>{{ estimate.remainingDays }} 天 / {{ estimate.cycleDays }} 天</strong>
        </div>
        <div class="est-row est-row--total">
          <span>预计退款（实付 × 剩余天数 ÷ {{ estimate.cycleDays }}）</span>
          <strong class="est-amount">¥{{ estimate.refundAmount.toFixed(2) }}</strong>
        </div>
      </div>

      <label class="field-label" for="refund-reason">补充说明（选填）</label>
      <textarea
        id="refund-reason"
        v-model="reason"
        class="textarea reason-input"
        rows="2"
        :maxlength="MAX_LEN"
        placeholder="可补充订阅掉线情况、账号邮箱等，便于客服核对"
        :disabled="submitting"
        @input="submitError = ''"
      />
      <p class="count-hint">{{ reason.length }} / {{ MAX_LEN }}</p>
    </template>

    <div v-if="submitError" class="submit-error" role="alert">
      <AppIcon name="info" :size="16" />
      <span>{{ submitError }}</span>
    </div>

    <div class="refund-note">
      <AppIcon name="shield" :size="14" />
      <span v-if="isBenefit">提交后订单将进入“退款审核中”，需由后台管理员审核；权益卡订单退款后权益卡作废并取消分享，使用过的权益次数不会退回；审核驳回后权益卡与分享将恢复。</span>
      <span v-else>提交后订单将进入“退款审核中”，需由后台管理员审核通过后{{ app.isDemo ? '模拟原路退回' : '原路退回' }}；仅支持订阅掉线退款，退款金额按剩余天数折算（剩余天数 ÷ 30 × 实付金额），最终退款金额以审核结果为准；审核驳回后订单恢复为已完成。</span>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="submitting" @click="open = false">再想想</button>
      <button type="button" class="btn btn-danger" :disabled="submitting" @click="submit">
        {{ submitting ? '提交中…' : '提交退款申请' }}
      </button>
    </template>
  </BaseDialog>
</template>

<style scoped>
.refund-brief {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 12px;
  border: 1px solid var(--line);
  border-radius: 13px;
  background: var(--card-2);
}

.brief-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.brief-main strong {
  font-size: 14px;
  font-weight: 700;
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.brief-main span { font-size: 12px; color: var(--muted); }

.brief-amount {
  flex: none;
  font-size: 16px;
  font-weight: 800;
  color: var(--ink);
}

.warn-tip {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 10px;
  padding: 9px 11px;
  border-radius: 11px;
  background: var(--amber-soft);
  color: var(--amber-text);
  font-size: 12.5px;
  line-height: 1.55;
}

.warn-tip :deep(svg) { flex: none; margin-top: 2px; }

.field-label {
  display: block;
  margin: 14px 0 8px;
  font-size: 13px;
  font-weight: 700;
  color: var(--ink-2);
}

.quick-list {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-bottom: 9px;
}

.quick-chip {
  height: 30px;
  padding: 0 11px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--card);
  color: var(--ink-2);
  font-size: 12.5px;
  font-weight: 600;
  transition: border-color 0.2s, background 0.2s, color 0.2s;
}

.quick-chip:hover:not(:disabled) { border-color: color-mix(in srgb, var(--indigo) 45%, var(--line)); }

.quick-chip.is-active {
  border-color: var(--indigo);
  background: var(--purple-soft);
  color: var(--indigo);
}

.quick-chip:disabled { opacity: 0.6; }

.estimate-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 13px;
  background: var(--card-2);
}

.est-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12.5px;
  color: var(--muted);
}

.est-row strong { color: var(--ink); font-weight: 700; }

.est-row--total {
  padding-top: 7px;
  border-top: 1px dashed var(--line);
}

.est-amount {
  font-size: 16px;
  font-weight: 800;
  color: var(--danger);
}

.reason-input {
  min-height: 84px;
  font-size: 13.5px;
  line-height: 1.6;
}

.count-hint {
  margin-top: 4px;
  font-size: 11.5px;
  color: var(--muted);
  text-align: right;
}

.submit-error {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--rose-soft);
  color: var(--danger);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.55;
}

.submit-error :deep(svg) { flex: none; margin-top: 2px; }

.refund-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--line-soft);
  background: var(--card-2);
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--muted);
}

.refund-note :deep(svg) { flex: none; margin-top: 2px; color: var(--indigo); }
</style>
