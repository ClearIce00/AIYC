import type { OrderStatus } from '@/api/types';

export function fmtPrice(value: number): string {
  const rounded = Math.round(Number(value || 0) * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace(/0+$/, '').replace(/\.$/, '');
}

export function fmtMoney(value: number): string {
  return `¥${Number(value || 0).toFixed(2)}`;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function fmtDateTime(ts?: number | null): string {
  if (!ts) return '—';
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function fmtDateTimeShort(ts?: number | null): string {
  if (!ts) return '—';
  const d = new Date(ts);
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fmtDate(ts?: number | null): string {
  if (!ts) return '—';
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fmtDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
}

export function fmtSeconds(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  if (s < 60) return `${s} 秒`;
  if (s < 3600) return `${Math.ceil(s / 60)} 分钟`;
  if (s < 86400) return `${Math.round(s / 3600)} 小时`;
  return `${Math.round(s / 86400)} 天`;
}

export const ORDER_STATUS_META: Record<OrderStatus, { label: string; tone: string }> = {
  pending_payment: { label: '待支付', tone: 'amber' },
  awaiting_redeem: { label: '待兑换', tone: 'blue' },
  delivering: { label: '充值中', tone: 'purple' },
  delivered: { label: '已完成', tone: 'success' },
  cancelled: { label: '已取消', tone: 'gray' },
  refunding: { label: '退款审核中', tone: 'amber' },
  refunded: { label: '已退款', tone: 'gray' },
};

export const PAYMENT_LABEL: Record<'alipay' | 'wechat', string> = {
  alipay: '支付宝',
  wechat: '微信支付',
};

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 降级到 execCommand */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    area.style.pointerEvents = 'none';
    document.body.appendChild(area);
    area.focus();
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}
