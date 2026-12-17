// 算价与优惠规则（纯函数，前后端规则一致，可单元测试）

export function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

/** 开票服务费比例：按订单实付金额额外收取 8% */
export const INVOICE_FEE_RATE = 0.08;

/** 计算开票金额、服务费与合计需支付金额 */
export function calcInvoiceFee(total) {
  const amount = round2(Math.max(0, Number(total) || 0));
  const fee = round2(amount * INVOICE_FEE_RATE);
  return { amount, fee, payable: round2(amount + fee) };
}

/** 优惠券适用的商品类型：订阅类与升级类（不含权益卡本身、工具类） */
export function isCouponEligibleProduct(product) {
  if (!product || product.soldOut) return false;
  return product.kind === 'subscription' || product.kind === 'upgrade';
}

/** 权益卡适用的商品类型：Plus / Pro / 套餐升级 */
export function isBenefitEligibleProduct(product) {
  if (!product || product.soldOut) return false;
  if (product.kind === 'upgrade') return true;
  if (product.kind === 'subscription' && product.category === 'ChatGPT' && product.id !== 6) return true;
  return false;
}

export function normalizeQuantity(quantity, product) {
  const limit = Math.max(1, Number(product?.limitPerOrder) || 1);
  const q = Math.floor(Number(quantity) || 1);
  return Math.min(limit, Math.max(1, q));
}

export function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

/** 校验邮箱格式 */
export function isValidEmail(email) {
  return /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(String(email || '').trim());
}

/** 脱敏邮箱：ab***@gmail.com */
export function maskEmail(email) {
  const e = normalizeEmail(email);
  if (!e) return '';
  const [name, domain] = e.split('@');
  if (!domain) return e;
  const head = name.slice(0, Math.min(2, name.length));
  return `${head}***@${domain}`;
}

/**
 * 从粘贴的 Session 文本中解析充值账号邮箱。
 * 演示模式（allowDemo）支持：Session JSON、demo-session:邮箱、以及任意包含邮箱的文本。
 * 真实模式（allowDemo=false）只接受完整 Session JSON，requireToken 时还要求包含 accessToken/sessionToken。
 */
export function parseSessionAccount(sessionText, { allowDemo = true, requireToken = false } = {}) {
  if (typeof sessionText !== 'string') return null;
  const text = sessionText.trim();
  if (!text) return null;
  if (allowDemo) {
    const demo = /^demo-session\s*:\s*([^\s@]+@[^\s@]+\.[^\s@]+)$/i.exec(text);
    if (demo) return demo[1].toLowerCase();
  }
  try {
    const obj = JSON.parse(text);
    const email = obj?.user?.email || obj?.email || obj?.account?.email;
    if (isValidEmail(email)) {
      if (!requireToken) return normalizeEmail(email);
      const token = obj?.accessToken || obj?.access_token || obj?.sessionToken || obj?.user?.accessToken;
      return typeof token === 'string' && token.trim() ? normalizeEmail(email) : null;
    }
  } catch {
    /* 不是 JSON，仅演示模式继续尝试文本中提取邮箱 */
  }
  if (!allowDemo) return null;
  const found = text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  return found ? found[0].toLowerCase() : null;
}

/** 自助升级已开放的地区（与升级商品规格名称对应） */
export const UPGRADE_REGIONS = [
  { key: 'ph', name: '菲律宾', skuKeyword: '菲区' },
  // 暂不支持非区之外的渠道，以下地区先注释保留
  // { key: 'eg', name: '埃及', skuKeyword: '埃及' },
  // { key: 'cl', name: '智利', skuKeyword: '智利' },
];

export const UPGRADE_CYCLE_DAYS = 30;

/** 订阅类订单质保周期（天），退款按该周期折算剩余天数 */
export const REFUND_CYCLE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 订阅类订单按剩余天数折算退款：
 * 剩余天数 = 质保周期 − 已使用天数（不足一天按一天计，限制在 0–30 天）；
 * 退款金额 = 实付金额 × 剩余天数 ÷ 质保周期（保留两位小数）。
 */
export function calcSubscriptionRefund(total, finishedAt, now = Date.now(), cycleDays = REFUND_CYCLE_DAYS) {
  const paid = Math.max(0, Number(total) || 0);
  const start = Number(finishedAt) || now;
  const cycle = Math.max(1, Math.floor(Number(cycleDays) || REFUND_CYCLE_DAYS));
  const remainingDays = Math.min(cycle, Math.max(0, Math.ceil((start + cycle * DAY_MS - now) / DAY_MS)));
  return {
    cycleDays: cycle,
    remainingDays,
    usedDays: cycle - remainingDays,
    refundAmount: round2((paid * remainingDays) / cycle),
  };
}

/** 稳定字符串哈希（用于演示环境按账号派生稳定的核验结果） */
export function stableHash(text) {
  let hash = 0;
  for (const ch of String(text || '')) hash = (hash * 31 + (ch.codePointAt(0) || 0)) >>> 0;
  return hash;
}

/**
 * 演示环境的升级核验：按 Session 账号邮箱稳定推导所在地区与当前订阅剩余天数。
 * 同一账号重复查询结果一致，便于核对报价与测试。
 */
export function deriveUpgradeProfile(account) {
  const email = normalizeEmail(account);
  const hash = stableHash(email);
  const region = UPGRADE_REGIONS[hash % UPGRADE_REGIONS.length];
  const remainingDays = 6 + ((hash >>> 5) % (UPGRADE_CYCLE_DAYS - 9));
  return { region, remainingDays };
}

/**
 * 计算订单算价。
 * @param {object} input
 * @param {object} input.product 商品
 * @param {object} input.sku 规格
 * @param {number} input.quantity 数量
 * @param {Array} [input.coupons] 当前用户可用的满减券实例
 * @param {Array} [input.benefits] 当前用户可用的权益卡实例
 * @param {Array} [input.plans] 全部券方案（用于门槛提示）
 * @param {number} [input.now] 当前时间戳
 * @param {number} [input.benefitDiscount=20] 权益卡单次抵扣金额
 */
export function computeCheckout(input) {
  const { product, sku, quantity, coupons = [], benefits = [], plans = [], now = Date.now(), benefitDiscount = 20 } = input || {};
  if (!product || !sku) throw new Error('商品或规格不存在');
  const qty = normalizeQuantity(quantity, product);
  const subtotal = round2(Number(sku.price) * qty);

  const couponEligible = isCouponEligibleProduct(product);
  const benefitEligible = isBenefitEligibleProduct(product);
  const notes = [];

  let coupon = null;
  if (couponEligible) {
    const usable = coupons
      .filter(c => c && c.state === 'available' && c.expiresAt > now && c.threshold <= subtotal)
      .sort((a, b) => b.discount - a.discount || a.threshold - b.threshold);
    if (usable.length) {
      coupon = usable[0];
      notes.push(`已自动选择最优优惠券：${coupon.name}（满${coupon.threshold}减${coupon.discount}）`);
    } else {
      const next = plans
        .filter(p => p.threshold > subtotal)
        .sort((a, b) => a.threshold - b.threshold)[0];
      if (next) notes.push(`商品金额满 ¥${next.threshold} 可使用「${next.name}」立减 ¥${next.discount}`);
      else notes.push('暂无满足使用门槛的优惠券');
    }
  } else if (!product.soldOut) {
    notes.push('优惠券与权益卡仅适用于 Plus / Pro / 套餐升级 商品');
  }

  let benefit = null;
  if (benefitEligible) {
    const active = benefits
      .filter(b => b && b.remainingUses > 0 && b.expiresAt > now)
      .sort((a, b) => a.expiresAt - b.expiresAt)[0];
    if (active && subtotal >= benefitDiscount) {
      benefit = active;
      notes.push(`已使用优惠权益卡，本单立减 ¥${benefitDiscount}（卡内剩余 ${active.remainingUses} 次）`);
    } else if (!active) {
      notes.push('持有优惠权益卡可再减 ¥20，可与优惠券叠加');
    }
  }

  const couponDiscount = coupon ? round2(Math.min(coupon.discount, subtotal)) : 0;
  const benefitRaw = benefit ? round2(Math.min(benefitDiscount, subtotal - couponDiscount)) : 0;
  const benefitDiscountApplied = Math.max(0, benefitRaw);
  const total = round2(Math.max(0, subtotal - couponDiscount - benefitDiscountApplied));

  return {
    quantity: qty,
    subtotal,
    couponDiscount,
    benefitDiscount: benefitDiscountApplied,
    total,
    coupon: coupon
      ? { id: coupon.id, planId: coupon.planId, name: coupon.name, discount: coupon.discount, threshold: coupon.threshold }
      : null,
    benefit: benefit
      ? { id: benefit.id, discount: benefitDiscountApplied, remainingUses: benefit.remainingUses }
      : null,
    notes,
  };
}
