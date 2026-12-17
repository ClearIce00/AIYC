import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { api, errorMessage } from '@/api/http';
import type { Catalog, PayMethod } from '@/api/types';

type Theme = 'light' | 'dark';

export const useAppStore = defineStore('app', () => {
  const catalog = ref<Catalog | null>(null);
  const loading = ref(false);
  const loadError = ref('');
  const theme = ref<Theme>(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

  async function loadCatalog(force = false): Promise<Catalog> {
    if (catalog.value && !force) return catalog.value;
    loading.value = true;
    loadError.value = '';
    try {
      catalog.value = await api<Catalog>('/api/catalog');
      return catalog.value;
    } catch (error) {
      loadError.value = errorMessage(error, '商品信息加载失败，请刷新重试');
      throw error;
    } finally {
      loading.value = false;
    }
  }

  function toggleTheme() {
    theme.value = theme.value === 'dark' ? 'light' : 'dark';
    if (theme.value === 'dark') document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
    try {
      localStorage.setItem('ai-theme', theme.value);
    } catch {
      /* ignore */
    }
  }

  const products = computed(() => catalog.value?.products ?? []);
  const categories = computed(() => catalog.value?.categories ?? []);
  const couponPlans = computed(() => catalog.value?.couponPlans ?? []);
  const site = computed(() => catalog.value?.site ?? null);
  /** 当前是否为模拟演示模式（由服务端运行模式决定；真实模式下为 false） */
  const isDemo = computed(() => site.value?.mode === 'demo' || site.value?.demo === true);
  const payMethods = computed<PayMethod[]>(() => {
    const list = site.value?.payMethods;
    if (list && list.length) return list;
    return isDemo.value ? ['alipay', 'wechat'] : [];
  });

  function findProduct(id: number | string) {
    const num = Number(id);
    return products.value.find(p => p.id === num) || null;
  }

  return {
    catalog, loading, loadError, theme, products, categories, couponPlans, site, isDemo, payMethods,
    loadCatalog, toggleTheme, findProduct,
  };
});
