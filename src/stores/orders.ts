import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api } from '@/api/http';
import type { InvoiceResult, Order, PaymentInfo, PreviewResult, UpgradeQuote } from '@/api/types';

export interface CreateOrderPayload {
  productId: number;
  skuId: number;
  quantity: number;
  paymentMethod: 'alipay' | 'wechat';
  redeemMode: 'now' | 'later';
  session?: string;
}

export interface OrderPayResponse {
  order: Order;
  payment?: PaymentInfo | null;
  paid?: boolean;
  message?: string;
}

export const useOrdersStore = defineStore('orders', () => {
  const orders = ref<Order[]>([]);
  const loading = ref(false);
  const loaded = ref(false);

  function upsertOrder(order: Order) {
    const index = orders.value.findIndex(o => o.id === order.id);
    if (index >= 0) orders.value[index] = order;
    else orders.value.unshift(order);
  }

  async function fetchOrders() {
    loading.value = true;
    try {
      const res = await api<{ orders: Order[] }>('/api/orders');
      orders.value = res.orders;
      loaded.value = true;
    } finally {
      loading.value = false;
    }
  }

  async function preview(payload: { productId: number; skuId: number; quantity: number }) {
    return api<PreviewResult>('/api/checkout/preview', { method: 'POST', body: payload });
  }

  async function quoteUpgrade(payload: { productId: number; session: string }) {
    return api<UpgradeQuote>('/api/upgrade/quote', { method: 'POST', body: payload });
  }

  async function createOrder(payload: CreateOrderPayload) {
    const res = await api<OrderPayResponse>('/api/orders', { method: 'POST', body: payload });
    upsertOrder(res.order);
    return res;
  }

  async function getOrder(id: string) {
    const res = await api<{ order: Order }>(`/api/orders/${id}`);
    upsertOrder(res.order);
    return res.order;
  }

  async function payOrder(id: string, result: 'success' | 'fail') {
    const res = await api<OrderPayResponse>(`/api/orders/${id}/pay`, { method: 'POST', body: { result } });
    upsertOrder(res.order);
    return res;
  }

  async function switchPayment(id: string, paymentMethod: 'alipay' | 'wechat') {
    const res = await api<{ order: Order; payment: PaymentInfo }>(`/api/orders/${id}/payment-method`, {
      method: 'POST', body: { paymentMethod },
    });
    upsertOrder(res.order);
    return res;
  }

  async function cancelOrder(id: string) {
    const res = await api<{ order: Order }>(`/api/orders/${id}/cancel`, { method: 'POST' });
    upsertOrder(res.order);
    return res.order;
  }

  async function redeemOrder(id: string, session: string) {
    const res = await api<{ order: Order }>(`/api/orders/${id}/redeem`, { method: 'POST', body: { session } });
    upsertOrder(res.order);
    return res.order;
  }

  async function refundOrder(id: string, reason: string, type?: 'offline' | 'benefit') {
    const res = await api<{ order: Order }>(`/api/orders/${id}/refund`, { method: 'POST', body: { reason, type } });
    upsertOrder(res.order);
    return res.order;
  }

  async function invoiceOrder(id: string) {
    const res = await api<InvoiceResult>(`/api/orders/${id}/invoice`, { method: 'POST' });
    upsertOrder(res.order);
    return res;
  }

  function reset() {
    orders.value = [];
    loaded.value = false;
  }

  return {
    orders, loading, loaded,
    fetchOrders, preview, quoteUpgrade, createOrder, getOrder, payOrder, switchPayment,
    cancelOrder, redeemOrder, refundOrder, invoiceOrder, reset,
  };
});
