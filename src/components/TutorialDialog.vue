<script setup lang="ts">
import { computed } from 'vue';
import { useAppStore } from '@/stores/app';
import { useUiStore } from '@/stores/ui';
import AppIcon from './AppIcon.vue';
import BaseDialog from './BaseDialog.vue';

const ui = useUiStore();
const app = useAppStore();

const open = computed({
  get: () => ui.tutorialOpen,
  set: (value: boolean) => { ui.tutorialOpen = value; },
});

const videoUrl = computed(() => (app.isDemo ? '' : (app.site?.tutorialVideoUrl || '')));

const steps = computed(() => [
  { title: '认证邮箱', text: '在登录页或商品详情页输入邮箱完成验证码认证，首次认证自动获赠新人券。' },
  { title: '选择规格', text: '进入商品详情，选择适合的规格；优惠券与优惠权益卡会自动匹配并在价格明细中展示。' },
  { title: '确认订单', text: '选择“马上兑换”并粘贴 Session，或选择“稍后兑换”；确认金额后提交订单。' },
  {
    title: '扫码支付',
    text: app.isDemo
      ? '使用支付宝或微信扫码完成支付（演示站点为模拟支付，可随时切换方式或取消订单）。'
      : '使用支付宝或微信扫码完成支付，可随时切换支付方式或取消订单；支付成功后订单会自动进入充值流程。',
  },
  {
    title: '充值到账',
    text: app.isDemo
      ? '系统自动提交充值通道，通常 1–2 分钟完成；可在“我的订单”中查看进度与售后。'
      : '支付成功后请留意“我的订单”中的充值进度，充值完成后订单状态会更新为“已完成”，请及时核对订阅是否到账。',
  },
]);
</script>

<template>
  <BaseDialog v-model:open="open" title="使用教程" subtitle="5 步完成 GPT 订阅自助充值" :width="600">
    <div v-if="app.isDemo" class="tutorial-video" role="img" aria-label="教程视频演示位">
      <div class="video-glow" aria-hidden="true" />
      <span class="video-play"><AppIcon name="arrow-right" :size="24" /></span>
      <strong>教程视频 · 演示位</strong>
      <span class="video-sub">正式上线时可在此嵌入真实讲解视频（当前为占位画面）</span>
    </div>
    <div v-else-if="videoUrl" class="tutorial-video tutorial-video--real">
      <video :src="videoUrl" controls playsinline preload="metadata" class="tutorial-player" />
    </div>

    <ol class="tutorial-steps">
      <li v-for="(step, index) in steps" :key="step.title" class="tutorial-step">
        <span class="step-no">{{ index + 1 }}</span>
        <div>
          <strong>{{ step.title }}</strong>
          <p>{{ step.text }}</p>
        </div>
      </li>
    </ol>

    <template #footer>
      <button type="button" class="btn btn-primary" @click="ui.tutorialOpen = false">我知道了</button>
    </template>
  </BaseDialog>
</template>

<style scoped>
.tutorial-video {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 190px;
  padding: 20px;
  overflow: hidden;
  border-radius: 16px;
  background: linear-gradient(135deg, #1c1f4a 0%, #3b2f8f 52%, #6d4aff 100%);
  color: #fff;
  text-align: center;
}

.video-glow {
  position: absolute;
  top: -60px;
  right: -40px;
  width: 200px;
  height: 200px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255, 255, 255, 0.28), transparent 65%);
}

.video-play {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 54px;
  height: 54px;
  margin-bottom: 4px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.45);
  transform: rotate(-90deg);
}

.tutorial-video strong { position: relative; font-size: 16px; }
.video-sub { position: relative; font-size: 12px; opacity: 0.82; }

.tutorial-video--real {
  min-height: 0;
  padding: 0;
  background: #000;
}

.tutorial-player {
  display: block;
  width: 100%;
  max-height: 340px;
  border-radius: 16px;
}

.tutorial-steps {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin-top: 18px;
}

.tutorial-step {
  display: flex;
  gap: 12px;
  align-items: flex-start;
}

.step-no {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 9px;
  background: var(--purple-soft);
  color: var(--indigo);
  font-size: 13px;
  font-weight: 700;
}

.tutorial-step strong { font-size: 14px; color: var(--ink); }

.tutorial-step p {
  margin-top: 2px;
  font-size: 13px;
  line-height: 1.65;
  color: var(--muted);
}
</style>
