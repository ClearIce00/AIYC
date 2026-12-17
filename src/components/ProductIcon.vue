<script setup lang="ts">
withDefaults(defineProps<{ icon: 'gpt' | 'codex' | 'gemini' | 'coupon' | string; size?: number }>(), { size: 44 });
</script>

<template>
  <svg v-if="icon === 'gpt'" :width="size" :height="size" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <g transform="translate(24 24)">
      <circle r="15.5" />
      <g v-for="a in [0, 60, 120]" :key="a" :transform="`rotate(${a})`">
        <path d="M0 -15.5 C 9.5 -13.5 13.5 -4.5 8.5 2 C 5.2 6.2 -2 6.2 -4.2 0.4 C -6 -4.8 -2.2 -9.2 2.8 -9.2" />
      </g>
    </g>
  </svg>
  <svg v-else-if="icon === 'codex'" :width="size" :height="size" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="6.5" y="8.5" width="35" height="31" rx="13" />
    <path d="M16.5 20.5 22 24l-5.5 3.5" />
    <path d="M25 29.5h7.5" />
  </svg>
  <svg v-else-if="icon === 'gemini'" :width="size" :height="size" viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <defs>
      <linearGradient :id="`gem-${size}`" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="#4f8df7" />
        <stop offset="0.5" stop-color="#8b5cf6" />
        <stop offset="1" stop-color="#f59e0b" />
      </linearGradient>
    </defs>
    <path d="M24 3.5C26.2 15.8 32.2 21.8 44.5 24 32.2 26.2 26.2 32.2 24 44.5 21.8 32.2 15.8 26.2 3.5 24 15.8 21.8 21.8 15.8 24 3.5Z" :fill="`url(#gem-${size})`" />
  </svg>
  <svg v-else :width="size" :height="size" viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <defs>
      <linearGradient :id="`coupon-${size}`" x1="8" y1="6" x2="40" y2="42" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="#ff7a6b" />
        <stop offset="1" stop-color="#f43f5e" />
      </linearGradient>
    </defs>
    <circle cx="24" cy="24" r="18.5" :fill="`url(#coupon-${size})`" />
    <circle cx="24" cy="24" r="14" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1.4" stroke-dasharray="2.4 3" />
    <path d="M18.5 15.5 24 23l5.5-7.5M17.5 23.5h13M17.5 28.5h13M24 23v10.5" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
</template>
