// 种子数据：全部为自有演示数据
export const SITE = {
  brand: 'AI云充',
  tagline: 'GPT订阅服务',
  domainTip: '演示站点 · 仅供学习交流，支付与验证码均为模拟',
  footerSlogan: '全自动兑换 · 失败退款 · 专属客服',
  benefitDiscount: 20,
  benefitUses: 10,
  benefitValidDays: 100,
  benefitShareLimit: 2,
  payExpireMinutes: 15,
  deliverDelayMs: 4000,
  refundDelayMs: 3000,
};

export const CATEGORIES = ['热销', '优惠权益', 'ChatGPT', 'Codex', 'Gemini'];

export const COUPON_PLANS = [
  {
    id: 1, kind: 'newcomer', name: '新人券', discount: 10, threshold: 100, validDays: 7,
    stackable: true, note: '首次认证自动送 · 7天有效',
    description: '首次认证新邮箱后自动赠送，每个账号一次；有效期7天。',
  },
  {
    id: 4, kind: 'manual', name: '回购券', discount: 10, threshold: 100, validDays: 33,
    stackable: true, note: '点击领取 · 33天有效',
    description: '新老认证账号都可以领取。已有同种未用券时无需再领，用完或过期后随时再来。',
  },
  {
    id: 2, kind: 'manual', name: '大额券', discount: 50, threshold: 500, validDays: 33,
    stackable: true, note: '点击领取 · 33天有效',
    description: '新老认证账号都可以领取。已有同种未用券时无需再领，用完或过期后随时再来。',
  },
  {
    id: 3, kind: 'manual', name: '大额券', discount: 100, threshold: 1000, validDays: 33,
    stackable: true, note: '点击领取 · 33天有效',
    description: '新老认证账号都可以领取。已有同种未用券时无需再领，用完或过期后随时再来。',
  },
];

export const PRODUCTS = [
  {
    id: 6, title: '20元优惠权益卡100天10次', category: '优惠权益', corner: '优惠卡',
    icon: 'coupon', kind: 'benefit-card',
    badges: ['超值体验', '10次使用', '支持开票'],
    desc: '100天内10次立减20元，可分享2位朋友一起使用',
    chips: ['100天有效', '支持 Plus / Pro / 套餐升级 下单立减20元'],
    fromPrice: 29.9, unit: '/份', hint: '有效期 100 天 · 可使用 10 次',
    limitPerOrder: 1, detailKey: 'benefit',
    skus: [
      { id: 61, name: '20元优惠权益卡（100天10次）', price: 29.9, unit: '/份', stock: '充足', note: '购买后自动发放至账户，100 天内有效' },
    ],
  },
  {
    id: 1, title: 'ChatGPT Plus 自助充值', category: 'ChatGPT', corner: '菲区充值',
    icon: 'gpt', kind: 'subscription',
    badges: ['自动发货', '质保30天', '支持开票'],
    desc: '原账号升级与续费Plus，充值失败 100% 退款',
    fromPrice: 138, unit: '/月', hint: '领取相应优惠券后可用 · 可叠加适用权益',
    limitPerOrder: 1, detailKey: 'plus', pageTitle: 'ChatGPT Plus 月卡｜自助充值',
    skus: [
      { id: 1, name: '菲区自助充值', price: 148, unit: '/月', stock: '非常多', note: '后续可补差价升级 Pro 推荐选择' },
      // 暂不支持非区之外的渠道，以下规格先注释保留
      // { id: 32, name: '埃及自助充值', price: 152, unit: '/月', stock: '紧张', note: '后续可补差价升级 Pro 推荐选择' },
      // { id: 33, name: '日区自助充值', price: 158, unit: '/月', stock: '紧张', note: '不支持补差价升级 Pro' },
      // { id: 34, name: '美区自助充值', price: 180, unit: '/月', stock: '紧张', note: '不支持补差价升级 Pro' },
      // { id: 2, name: '苹果商店充值', price: 158, unit: '/月', stock: '充足', note: '不支持补差价升级 Pro' },
    ],
  },
  {
    id: 16, title: 'Codex 手机验证', category: 'Codex', corner: '免费',
    icon: 'codex', kind: 'tool',
    badges: ['自助使用', '美 / 英 / 日 等地区'],
    desc: '帮助解决 ChatGPT／Codex 手机验证问题，凭合格订单号免费、自助使用。',
    chips: ['自助使用', '不额外收费', '无需再次下单'],
    fromPrice: 0, hint: '查看自助使用说明', limitPerOrder: 1, detailKey: 'codex',
    skus: [
      { id: 161, name: 'Codex 手机验证自助通道', price: 0, unit: '', stock: '充足', note: '凭合格订单号免费使用' },
    ],
  },
  {
    id: 7, title: 'ChatGPT Pro 10x 自助充值', category: 'ChatGPT', corner: '菲区充值',
    icon: 'gpt', kind: 'subscription',
    badges: ['自动发货', '质保30天', '支持开票'],
    desc: '更充裕的用量，包含 Plus 全部权益与更多的使用配额',
    fromPrice: 680, unit: '/月', hint: '领取相应优惠券后可用 · 可叠加适用权益',
    limitPerOrder: 1, detailKey: 'pro', pageTitle: 'ChatGPT Pro 10x 月卡｜自助充值',
    skus: [
      { id: 71, name: '菲区自助充值', price: 720, unit: '/月', stock: '非常多', note: '后续可补差价升级 Pro 50x 推荐选择' },
      // 暂不支持非区之外的渠道，以下规格先注释保留
      // { id: 72, name: '美区自助充值', price: 860, unit: '/月', stock: '紧张', note: '不支持补差价升级' },
    ],
  },
  {
    id: 8, title: 'ChatGPT Pro 20x 自助充值', category: 'ChatGPT', corner: '菲区充值',
    icon: 'gpt', kind: 'subscription',
    badges: ['自动发货', '质保30天', '支持开票'],
    desc: '适合高强度使用，包含 Plus 全部权益与更多的使用配额',
    fromPrice: 1450, unit: '/月', hint: '领取相应优惠券后可用 · 可叠加适用权益',
    limitPerOrder: 1, detailKey: 'pro', pageTitle: 'ChatGPT Pro 20x 月卡｜自助充值',
    skus: [
      { id: 81, name: '菲区自助充值', price: 1520, unit: '/月', stock: '非常多', note: '后续可补差价升级 Pro 50x 推荐选择' },
      // 暂不支持非区之外的渠道，以下规格先注释保留
      // { id: 82, name: '美区自助充值', price: 1720, unit: '/月', stock: '紧张', note: '不支持补差价升级' },
    ],
  },
  {
    id: 18, title: 'ChatGPT 自助升级', category: 'ChatGPT', corner: '动态报价',
    icon: 'gpt', kind: 'upgrade',
    badges: ['抵扣前会员天数', '升级后全新周期', '支持开票'],
    desc: '目前仅支持 菲区 补差价升级',
    priceText: '动态报价', hint: '核对订阅后计算补差',
    limitPerOrder: 1, detailKey: 'upgrade', pageTitle: 'ChatGPT 套餐自助升级｜补差价升级',
    skus: [
      { id: 181, name: '菲区补差升级', price: 128, unit: '/月', stock: '充足', note: '抵扣前会员天数，升级后全新周期' },
      // 暂不支持非区之外的渠道，以下规格先注释保留
      // { id: 182, name: '埃及补差升级', price: 132, unit: '/月', stock: '充足', note: '抵扣前会员天数，升级后全新周期' },
      // { id: 183, name: '智利补差升级', price: 140, unit: '/月', stock: '紧张', note: '抵扣前会员天数，升级后全新周期' },
    ],
  },
  {
    id: 15, title: 'ChatGPT Pro 50x 自助充值', category: 'ChatGPT', corner: '菲区充值',
    icon: 'gpt', kind: 'subscription',
    badges: ['自动发货', '质保30天', '支持开票'],
    desc: '适合专业人士使用，包含 Plus 全部权益与更多的使用配额',
    fromPrice: 3300, unit: '/月', hint: '领取相应优惠券后可用 · 可叠加适用权益',
    limitPerOrder: 1, detailKey: 'pro', pageTitle: 'ChatGPT Pro 50x 月卡｜自助充值',
    skus: [
      { id: 151, name: '菲区自助充值', price: 3450, unit: '/月', stock: '非常多', note: '高强度专业使用推荐选择' },
      // 暂不支持非区之外的渠道，以下规格先注释保留
      // { id: 152, name: '美区自助充值', price: 3850, unit: '/月', stock: '紧张', note: '不支持补差价升级' },
    ],
  },
  {
    id: 19, title: 'ChatGPT-Go 自助充值', category: 'ChatGPT', corner: '菲区充值',
    icon: 'gpt', kind: 'subscription',
    badges: ['自动发货', '质保30天', '支持开票'],
    desc: '低价入门，轻度使用，不包含Codex',
    fromPrice: 48, unit: '/月',
    limitPerOrder: 1, detailKey: 'go', pageTitle: 'ChatGPT-Go 月卡｜自助充值',
    skus: [
      { id: 191, name: '菲区自助充值', price: 58, unit: '/月', stock: '非常多', note: '入门套餐，不包含 Codex' },
      // 暂不支持非区之外的渠道，以下规格先注释保留
      // { id: 192, name: '日区自助充值', price: 68, unit: '/月', stock: '紧张', note: '入门套餐，不包含 Codex' },
    ],
  },
  {
    id: 20, title: 'Gemini Pro 自助充值', category: 'Gemini', corner: '等待开放',
    icon: 'gemini', kind: 'subscription', soldOut: true,
    badges: ['自动发货', '支持开票'],
    desc: '插件导出 Google Cookie JSON，原账号充值 Gemini Pro 月付。',
    priceText: '即将开放', hint: '领取相应优惠券后可用 · 可叠加适用权益',
    limitPerOrder: 1, detailKey: 'gemini',
    skus: [
      { id: 201, name: 'Gemini Pro 月卡', price: 0, unit: '/月', stock: '暂时缺货', note: '等待开放，暂不可下单' },
    ],
  },
];
