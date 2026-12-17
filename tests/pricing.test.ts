import { describe, expect, it } from 'vitest';
import {
  calcInvoiceFee, calcSubscriptionRefund, computeCheckout, INVOICE_FEE_RATE, isBenefitEligibleProduct, isCouponEligibleProduct,
  isValidEmail, maskEmail, normalizeQuantity, parseSessionAccount, REFUND_CYCLE_DAYS, round2,
} from '../server/pricing.mjs';

const now = Date.UTC(2026, 11, 17, 8, 0, 0);
const DAY = 24 * 60 * 60 * 1000;

const plusProduct = {
  id: 1, title: 'ChatGPT Plus', kind: 'subscription', category: 'ChatGPT', limitPerOrder: 1,
};
const upgradeProduct = {
  id: 18, title: '套餐升级', kind: 'upgrade', category: 'ChatGPT', limitPerOrder: 1,
};
const benefitCardProduct = {
  id: 6, title: '优惠权益卡', kind: 'benefit-card', category: '优惠权益', limitPerOrder: 1,
};
const toolProduct = {
  id: 16, title: 'Codex 手机验证', kind: 'tool', category: 'Codex', limitPerOrder: 1,
};
const multiLimitProduct = {
  id: 99, title: '多份商品', kind: 'subscription', category: 'ChatGPT', limitPerOrder: 3,
};
const soldOutProduct = {
  id: 20, title: 'Gemini Pro', kind: 'subscription', category: 'Gemini', soldOut: true, limitPerOrder: 1,
};

function coupon(overrides: Record<string, unknown> = {}) {
  return {
    id: 'c1', planId: 1, name: '新人券', discount: 10, threshold: 100,
    state: 'available', expiresAt: now + 7 * DAY, ...overrides,
  };
}

function benefit(overrides: Record<string, unknown> = {}) {
  return {
    id: 'b1', discount: 20, totalUses: 10, remainingUses: 10,
    expiresAt: now + 100 * DAY, ...overrides,
  };
}

describe('round2 / normalizeQuantity', () => {
  it('rounds to two decimals', () => {
    expect(round2(0.1 + 0.2)).toBe(0.3);
    expect(round2(148.005)).toBe(148.01);
  });

  it('clamps quantity between 1 and limitPerOrder', () => {
    expect(normalizeQuantity(0, plusProduct)).toBe(1);
    expect(normalizeQuantity(-5, plusProduct)).toBe(1);
    expect(normalizeQuantity(9, plusProduct)).toBe(1);
    expect(normalizeQuantity('2', multiLimitProduct)).toBe(2);
    expect(normalizeQuantity(99, multiLimitProduct)).toBe(3);
    expect(normalizeQuantity(undefined, multiLimitProduct)).toBe(1);
  });
});

describe('isValidEmail / maskEmail', () => {
  it('validates email format', () => {
    expect(isValidEmail('user@example.com')).toBe(true);
    expect(isValidEmail('  User.Name+tag@sub.example.cn  ')).toBe(true);
    expect(isValidEmail('not-an-email')).toBe(false);
    expect(isValidEmail('a@b')).toBe(false);
    expect(isValidEmail('')).toBe(false);
    expect(isValidEmail(null)).toBe(false);
  });

  it('masks email keeping first two characters and domain', () => {
    expect(maskEmail('alice@gmail.com')).toBe('al***@gmail.com');
    expect(maskEmail('Bob@Example.COM')).toBe('bo***@example.com');
    expect(maskEmail('a@x.com')).toBe('a***@x.com');
    expect(maskEmail('')).toBe('');
  });
});

describe('parseSessionAccount', () => {
  it('parses demo-session format', () => {
    expect(parseSessionAccount('demo-session:You@Example.com')).toBe('you@example.com');
    expect(parseSessionAccount('  demo-session :  abc@qq.com  ')).toBe('abc@qq.com');
  });

  it('parses JSON sessions with user.email / email / account.email', () => {
    expect(parseSessionAccount(JSON.stringify({ user: { email: 'Json@User.com' } }))).toBe('json@user.com');
    expect(parseSessionAccount(JSON.stringify({ email: 'flat@user.com' }))).toBe('flat@user.com');
    expect(parseSessionAccount(JSON.stringify({ account: { email: 'nested@user.com' } }))).toBe('nested@user.com');
  });

  it('extracts the first email from arbitrary text', () => {
    expect(parseSessionAccount('my token blob, contact Someone@Mail.org please')).toBe('someone@mail.org');
  });

  it('returns null for invalid input', () => {
    expect(parseSessionAccount('')).toBeNull();
    expect(parseSessionAccount('   ')).toBeNull();
    expect(parseSessionAccount('no email here')).toBeNull();
    expect(parseSessionAccount(JSON.stringify({ user: { email: 'bad' } }))).toBeNull();
    expect(parseSessionAccount(null)).toBeNull();
    expect(parseSessionAccount(undefined)).toBeNull();
  });
});

describe('eligibility helpers', () => {
  it('coupons apply to subscription and upgrade, excluding sold out / benefit-card / tool', () => {
    expect(isCouponEligibleProduct(plusProduct)).toBe(true);
    expect(isCouponEligibleProduct(upgradeProduct)).toBe(true);
    expect(isCouponEligibleProduct(benefitCardProduct)).toBe(false);
    expect(isCouponEligibleProduct(toolProduct)).toBe(false);
    expect(isCouponEligibleProduct(soldOutProduct)).toBe(false);
  });

  it('benefit cards apply to ChatGPT subscriptions and upgrades only', () => {
    expect(isBenefitEligibleProduct(plusProduct)).toBe(true);
    expect(isBenefitEligibleProduct(upgradeProduct)).toBe(true);
    expect(isBenefitEligibleProduct({ ...plusProduct, category: 'Codex' })).toBe(false);
    expect(isBenefitEligibleProduct(benefitCardProduct)).toBe(false);
    expect(isBenefitEligibleProduct(toolProduct)).toBe(false);
    expect(isBenefitEligibleProduct(soldOutProduct)).toBe(false);
  });
});

describe('computeCheckout', () => {
  const sku = { id: 1, name: '菲区', price: 148 };

  it('computes subtotal without any discounts', () => {
    const res = computeCheckout({ product: plusProduct, sku, quantity: 1, now });
    expect(res.subtotal).toBe(148);
    expect(res.couponDiscount).toBe(0);
    expect(res.benefitDiscount).toBe(0);
    expect(res.total).toBe(148);
    expect(res.coupon).toBeNull();
    expect(res.benefit).toBeNull();
  });

  it('picks the best coupon by discount among eligible ones', () => {
    const coupons = [
      coupon({ id: 'a', planId: 1, name: '新人券', discount: 10, threshold: 100 }),
      coupon({ id: 'b', planId: 4, name: '回购券', discount: 10, threshold: 100 }),
      coupon({ id: 'c', planId: 2, name: '大额券', discount: 50, threshold: 500 }),
      coupon({ id: 'd', planId: 3, name: '大额券', discount: 100, threshold: 1000 }),
    ];
    const res = computeCheckout({ product: plusProduct, sku, quantity: 1, coupons, now });
    expect(res.coupon?.id).toBe('a');
    expect(res.couponDiscount).toBe(10);
    expect(res.total).toBe(138);
    expect(res.notes.some(n => n.includes('已自动选择最优优惠券'))).toBe(true);
  });

  it('ignores coupons below threshold, expired, locked or used', () => {
    const coupons = [
      coupon({ id: 'low', threshold: 500, discount: 50 }),
      coupon({ id: 'expired', expiresAt: now - 1 }),
      coupon({ id: 'locked', state: 'locked' }),
      coupon({ id: 'used', state: 'used' }),
    ];
    const res = computeCheckout({ product: plusProduct, sku, quantity: 1, coupons, now });
    expect(res.coupon).toBeNull();
    expect(res.couponDiscount).toBe(0);
    expect(res.total).toBe(148);
  });

  it('suggests the next coupon plan when nothing is usable', () => {
    const plans = [
      { id: 1, kind: 'newcomer', name: '新人券', discount: 10, threshold: 100 },
      { id: 4, kind: 'manual', name: '回购券', discount: 10, threshold: 100 },
      { id: 2, kind: 'manual', name: '大额券', discount: 50, threshold: 500 },
      { id: 3, kind: 'manual', name: '大额券', discount: 100, threshold: 1000 },
    ];
    const res = computeCheckout({ product: plusProduct, sku, quantity: 1, plans, now });
    expect(res.notes.some(n => n.includes('满 ¥500'))).toBe(true);
  });

  it('stacks benefit card on top of coupon, capped at remaining subtotal', () => {
    const res = computeCheckout({
      product: plusProduct, sku, quantity: 1,
      coupons: [coupon()], benefits: [benefit()], now,
    });
    expect(res.couponDiscount).toBe(10);
    expect(res.benefitDiscount).toBe(20);
    expect(res.total).toBe(118);
    expect(res.benefit?.remainingUses).toBe(10);
    expect(res.notes.some(n => n.includes('权益卡'))).toBe(true);
  });

  it('picks the benefit card that expires first and skips exhausted / expired cards', () => {
    const benefits = [
      benefit({ id: 'exhausted', remainingUses: 0, expiresAt: now + DAY }),
      benefit({ id: 'expired', expiresAt: now - DAY }),
      benefit({ id: 'later', expiresAt: now + 30 * DAY }),
      benefit({ id: 'sooner', expiresAt: now + 5 * DAY, remainingUses: 3 }),
    ];
    const res = computeCheckout({ product: upgradeProduct, sku: { id: 181, name: '菲区', price: 128 }, quantity: 1, benefits, now });
    expect(res.benefit?.id).toBe('sooner');
    expect(res.benefit?.remainingUses).toBe(3);
    expect(res.benefitDiscount).toBe(20);
    expect(res.total).toBe(108);
  });

  it('never lets discounts push total below zero', () => {
    const res = computeCheckout({
      product: plusProduct, sku: { id: 1, name: '低价', price: 25 }, quantity: 1,
      coupons: [coupon({ discount: 10, threshold: 10 })], benefits: [benefit()], now,
    });
    expect(res.couponDiscount).toBe(10);
    expect(res.benefitDiscount).toBe(15);
    expect(res.total).toBe(0);
  });

  it('does not apply coupons or benefit cards to benefit-card or tool products', () => {
    const first = computeCheckout({
      product: benefitCardProduct, sku: { id: 61, name: '权益卡', price: 29.9 }, quantity: 1,
      coupons: [coupon({ threshold: 10, discount: 10 })], benefits: [benefit()], now,
    });
    expect(first.coupon).toBeNull();
    expect(first.benefit).toBeNull();
    expect(first.total).toBe(29.9);
    expect(first.notes.some(n => n.includes('仅适用于'))).toBe(true);

    const second = computeCheckout({
      product: toolProduct, sku: { id: 161, name: '手机验证', price: 0 }, quantity: 1, now,
    });
    expect(second.total).toBe(0);
    expect(second.couponDiscount).toBe(0);
    expect(second.benefitDiscount).toBe(0);
  });

  it('keeps the full benefit card note for tools and benefit cards without benefit notes', () => {
    const res = computeCheckout({
      product: toolProduct, sku: { id: 161, name: '手机验证', price: 0 }, quantity: 1,
      benefits: [benefit()], now,
    });
    expect(res.notes.some(n => n.includes('已使用优惠权益卡'))).toBe(false);
  });

  it('clamps quantity by limitPerOrder and multiplies subtotal', () => {
    const res = computeCheckout({
      product: multiLimitProduct, sku: { id: 5, name: '标准', price: 148 }, quantity: 9, now,
    });
    expect(res.quantity).toBe(3);
    expect(res.subtotal).toBe(444);
    expect(res.total).toBe(444);
  });

  it('throws when product or sku is missing', () => {
    // @ts-expect-error 传入空商品以验证入参保护
    expect(() => computeCheckout({ product: null, sku, quantity: 1, now })).toThrow();
    // @ts-expect-error 传入空规格以验证入参保护
    expect(() => computeCheckout({ product: plusProduct, sku: null, quantity: 1, now })).toThrow();
  });
});

describe('calcInvoiceFee', () => {
  it('charges 8% of the paid amount as the invoice service fee', () => {
    expect(INVOICE_FEE_RATE).toBe(0.08);
    expect(calcInvoiceFee(148)).toEqual({ amount: 148, fee: 11.84, payable: 159.84 });
  });

  it('rounds the fee to two decimals', () => {
    expect(calcInvoiceFee(29.9)).toEqual({ amount: 29.9, fee: 2.39, payable: 32.29 });
  });

  it('never returns negative values for invalid or zero totals', () => {
    expect(calcInvoiceFee(0)).toEqual({ amount: 0, fee: 0, payable: 0 });
    expect(calcInvoiceFee(-50)).toEqual({ amount: 0, fee: 0, payable: 0 });
    expect(calcInvoiceFee(undefined)).toEqual({ amount: 0, fee: 0, payable: 0 });
  });
});

describe('calcSubscriptionRefund', () => {
  it('uses a 30-day refund cycle', () => {
    expect(REFUND_CYCLE_DAYS).toBe(30);
  });

  it('refunds the full amount right after delivery', () => {
    expect(calcSubscriptionRefund(148, now, now)).toEqual({
      cycleDays: 30, remainingDays: 30, usedDays: 0, refundAmount: 148,
    });
  });

  it('refunds the remaining share by days after partial use', () => {
    const res = calcSubscriptionRefund(148, now, now + 10 * DAY);
    expect(res.remainingDays).toBe(20);
    expect(res.usedDays).toBe(10);
    expect(res.refundAmount).toBe(98.67);
  });

  it('counts a partial day as a full remaining day', () => {
    const res = calcSubscriptionRefund(148, now, now + 10 * DAY + 60 * 60 * 1000);
    expect(res.remainingDays).toBe(20);
    expect(res.refundAmount).toBe(98.67);

    const lastDay = calcSubscriptionRefund(148, now, now + 29 * DAY + 60 * 60 * 1000);
    expect(lastDay.remainingDays).toBe(1);
    expect(lastDay.refundAmount).toBe(4.93);
  });

  it('refunds nothing once the 30-day cycle has elapsed', () => {
    expect(calcSubscriptionRefund(148, now, now + 30 * DAY)).toMatchObject({ remainingDays: 0, refundAmount: 0 });
    expect(calcSubscriptionRefund(148, now, now + 45 * DAY)).toMatchObject({ remainingDays: 0, refundAmount: 0 });
  });

  it('falls back to the current time and guards invalid totals', () => {
    expect(calcSubscriptionRefund(148, undefined, now)).toMatchObject({ remainingDays: 30, refundAmount: 148 });
    expect(calcSubscriptionRefund(-10, now, now)).toMatchObject({ remainingDays: 30, refundAmount: 0 });
    expect(calcSubscriptionRefund('29.9', now, now + 15 * DAY)).toMatchObject({ remainingDays: 15, refundAmount: 14.95 });
  });
});
