export type RichTone = 'red' | 'blue' | 'green' | 'purple' | 'amber' | 'muted';

export interface DetailPart {
  text: string;
  tone?: RichTone;
  bold?: boolean;
  href?: string;
}

export interface DetailRichLine {
  parts: DetailPart[];
  kind?: 'p' | 'head' | 'item';
}

export interface DetailBlock {
  title?: string;
  titleTone?: 'red' | 'blue' | 'green' | 'amber' | 'indigo';
  tone?: 'default' | 'warn' | 'info' | 'good';
  paragraphs?: string[];
  rich?: DetailRichLine[];
  bullets?: string[];
  table?: { head: string[]; rows: string[][] };
  steps?: { title: string; text: string }[];
  footnote?: string;
}

export interface ProductDetail {
  blocks: DetailBlock[];
  notice?: string;
}

function line(...parts: (string | DetailPart)[]): DetailRichLine {
  return { parts: parts.map(part => (typeof part === 'string' ? { text: part } : part)) };
}

function head(...parts: (string | DetailPart)[]): DetailRichLine {
  return { parts: parts.map(part => (typeof part === 'string' ? { text: part } : part)), kind: 'head' };
}

function item(...parts: (string | DetailPart)[]): DetailRichLine {
  return { parts: parts.map(part => (typeof part === 'string' ? { text: part } : part)), kind: 'item' };
}

const GENERIC_NOTICE = '下单前请确认商品详情与适用条件。订阅充值可选择马上或稍后兑换，按页面提示提交并确认充值账号的 Session；无需提供账号密码或验证码。充值失败可按原订单规则申请退款，交付结果未知时先核实原任务。本服务不提供 ChatGPT 账号、软件安装、网络环境配置或基础使用教学。普通商品退款申请由人工审核，实际退款及到账以原订单和支付平台核实结果为准。';

const UPGRADE_NOTICE = '下单前请确认商品详情与适用条件。仅限菲律宾（非区）的有效套餐升级，当前账号、具体档位、地区和账期须经本站核实。旧套餐抵扣不作为现金退款；无法核实或交付结果未知时请联系客服，以原订单处理结果为准。本服务不提供 ChatGPT 账号、软件安装、网络环境配置或基础使用教学。普通商品退款申请由人工审核，实际退款及到账以原订单和支付平台核实结果为准。';

const HOW_TO_USE: DetailBlock = {
  title: '使用与交付',
  tone: 'info',
  steps: [
    { title: '选择规格并认证邮箱', text: '选择需要的规格，完成邮箱认证，优惠券与权益卡会自动匹配到订单。' },
    { title: '提交订单并完成支付', text: '确认订单时可选择“马上兑换”粘贴 Session，或选择“稍后兑换”在订单页继续。' },
    { title: '系统自动充值', text: '支付成功后系统自动提交充值通道，通常 1–2 分钟完成；可在“我的订单”查看进度。' },
    { title: '核对订阅', text: '登录 GPT 官网，左下角头像 → 设置 → 账单，确认订阅状态与到期时间。' },
  ],
};

const WARRANTY_BLOCK: DetailBlock = {
  title: '质保范围',
  paragraphs: [
    '充值完成后 30 天内，如出现非人为、非官方封禁导致的订阅失效，可凭订单号联系专属客服申请售后补充或退款。',
    '因自行修改账号密码后未重新登录、使用共享账号、违反平台使用条款导致的封禁，不在质保范围内。',
  ],
};

const DEMO_BULLET = '本站为演示站点，所有支付、验证码与充值流程均为本地模拟，不会产生真实扣款，也不会访问任何外部服务。';
const REAL_BULLET = '本站支付通过支付宝 / 微信官方渠道完成，验证码发送至你的认证邮箱，Session 加密保存并仅用于为你完成本次充值。';
const DELIVER_STEP_TITLE = '系统自动充值';
const REAL_DELIVER_STEP = { title: '进入充值处理', text: '支付成功并提交 Session 后进入充值处理，通常 1–2 分钟完成；可在“我的订单”查看进度。' };

const SELF_SERVICE_NOTE: DetailBlock = {
  title: '温馨提示',
  tone: 'warn',
  bullets: [
    DEMO_BULLET,
    '我们不会索要你的账号密码或邮箱验证码；充值仅依赖订单中提交的 Session。',
    '为保障账号安全，建议使用本人常用邮箱，并为 GPT 账号单独设置强密码。',
  ],
};

const DETAILS: Record<string, ProductDetail> = {
  plus: {
    blocks: [
      {
        rich: [
          line({ text: '近期，部分使用 QQ 邮箱新注册的 ChatGPT 账号 容易出现限流。（出现机率 约5%左右）', tone: 'red', bold: true }),
          line({ text: '建议优先使用 Gmail（谷歌邮箱）注册 ChatGPT 账号，再进行订阅充值。', tone: 'red', bold: true }),
          line({ text: '如已经使用 QQ 邮箱注册了 ChatGPT 账号，建议静放几天左右，确定使用正常后再来订阅充值。', tone: 'red', bold: true }),
        ],
      },
      {
        rich: [
          head('商品内容：ChatGPT Plus 1个月【质保30天】'),
          line({ text: '充值过程期间，请不要退出登录！！！', tone: 'red', bold: true }),
        ],
      },
      {
        // 暂仅支持非区（菲律宾）渠道，其余渠道说明先注释保留
        // title: '谷歌Play与非区与 iOS 之间区别',
        title: '非区渠道说明',
        rich: [
          line(
            { text: '非区：', bold: true },
            { text: '在 菲律宾 地区 为您订阅，不能提前充值，必须等会员到期之后才可以充值。', tone: 'blue' },
            { text: '支持补差价升级。', tone: 'green', bold: true },
          ),
          // 暂不支持非区之外的渠道，以下说明先注释保留
          // line(
          //   { text: '埃及：', bold: true },
          //   { text: '在 埃及 地区 为您订购，不能提前充值，必须等会员到期之后才可以充值。', tone: 'blue' },
          //   { text: '支持补差价升级。', tone: 'green', bold: true },
          // ),
          // line(
          //   { text: '日区：', bold: true },
          //   { text: '在 日本 地区 为您订购，不能提前充值，必须等会员到期之后才可以充值。', tone: 'blue' },
          //   { text: '不支持补差价升级。', tone: 'red', bold: true },
          // ),
          // line(
          //   { text: '美区：', bold: true },
          //   { text: '在 美国 地区 为您订购，不能提前充值，必须等会员到期之后才可以充值。', tone: 'blue' },
          //   { text: '不支持补差价升级。', tone: 'red', bold: true },
          // ),
          // line(
          //   { text: '谷歌商店：', bold: true },
          //   { text: '在 谷歌 Play 商店 为您订阅。支持覆盖现有订阅，覆盖后按新的订阅计算时间。覆盖后：额度不会重置恢复。建议等会员到期了在订购。', tone: 'blue' },
          //   { text: '不支持补差价升级。', tone: 'red', bold: true },
          // ),
          // line(
          //   { text: '苹果商店：', bold: true },
          //   { text: '在 苹果 App Store 商店 为您订阅，支持覆盖现有订阅，覆盖后按新订阅计算时间。覆盖后：额度不会重置恢复。建议等会员到期了在订购。', tone: 'blue' },
          //   { text: '不支持补差价升级。', tone: 'red', bold: true },
          // ),
          // line({ text: '关于渠道：只是订阅方式不同。不影响在哪里使用。安卓、windows电脑、iphone、ipad、mac电脑、等等都能使用。', tone: 'red', bold: true }),
          // line({ text: '关于覆盖：会员未到期时充值，会替换原有会员。原会员剩余天数作废，不叠加、不退款，新会员从充值成功时重新计时。', tone: 'red', bold: true }),
        ],
      },
      // 暂不支持非区之外的渠道，以下提示先注释保留
      // {
      //   title: '关于其它',
      //   rich: [
      //     line({ text: '谷歌Play订阅渠道有 2% 机率掉订阅（无需担心，掉会员按天退款，以反馈客服时间为准）非区、埃及、苹果ios、不会掉订阅。', tone: 'red' }),
      //     line({ text: '使用Google邮箱登录GPT，可以使用任何渠道订阅，不一定非要 谷歌 Play 渠道订阅。', tone: 'red' }),
      //   ],
      // },
      {
        title: '产品亮点',
        rich: [
          line({ text: '官方代充，正规资金，正规卡代付。', bold: true }),
          // 暂不支持非区之外的渠道，原多渠道成功率文案先注释保留
          // line({ text: '谷歌Play / ios渠道 充值成功率 100%；非区充值成功率95%；充值不成功全额退款。', tone: 'green', bold: true }),
          line({ text: '非区充值成功率95%；充值不成功全额退款。', tone: 'green', bold: true }),
          line(
            { text: '官方自动发订阅邮件，账单与收据可以自行在 GPT 官网下载（左下角头像-设置-账单-查看）。', tone: 'green', bold: true },
            { text: ' 点击去GPT官网查看账单', tone: 'green', bold: true, href: 'https://chatgpt.com/' },
          ),
          line({ text: '30天质保不掉订阅（封号除外），按剩余天数退差价。', tone: 'blue', bold: true }),
        ],
      },
      {
        title: '使用与交付',
        titleTone: 'red',
        rich: [
          line({ text: '付款确认后，系统会按订单流程自动兑换：选择“马上兑换”可在付款前提交 Session；选择“稍后兑换”可在付款后通过订单查询提交 Session 并确认兑换账号。', tone: 'red', bold: true }),
          line({ text: '该账号没有进行过任何低价 CDK 充值（0刀、黑充等）；充过低价 CDK 的账号，可能会导致支付卡被划扣，但是账号订阅不到账。', tone: 'red', bold: true }),
          line({ text: '加入了 TEAM 的账号无法充值，必须退出，也可以切到个人账户。', tone: 'red', bold: true }),
        ],
      },
      {
        title: '质保范围',
        titleTone: 'red',
        rich: [
          line({ text: '充值成功后，质保30天订阅，质保跟随 OpenAI 官方。即便遇到掉订阅情况，会按照剩余天数退款；退款时间以 OpenAI 官方为准，一般也就几个工作日。', tone: 'red', bold: true }),
          line({ text: '若充值账号以前有过低价 CDK 充值订阅的记录、黑充号或风险号，故意隐瞒并继续充值，最后导致被官方风控，则不在质保范围内。', tone: 'red', bold: true }),
          line({ text: '仅限个人正常使用；若拿去中转反代、代认证过 KYC 或其它可能会导致封号的行为，则不在质保范围内。【封号官方一般不退款】', tone: 'red', bold: true }),
          line({ text: '充值成功后，不退不换。', tone: 'red', bold: true }),
          line({ text: '不质保封号！！！', tone: 'red', bold: true }),
        ],
      },
    ],
    notice: GENERIC_NOTICE,
  },
  pro: {
    blocks: [
      SELF_SERVICE_NOTE,
      {
        title: '商品内容',
        paragraphs: [
          'ChatGPT Pro 月卡自助充值，包含 Plus 全部权益，并提供更充裕的使用配额，适合重度使用与专业工作场景。',
          'Pro 分为 10x、20x、50x 三种用量档位：档位越高，可用配额越多，请按实际需求选择对应商品。',
        ],
      },
      {
        title: '档位说明',
        table: {
          head: ['档位', '适用场景'],
          rows: [
            ['Pro 10x', '日常高频使用，需要比 Plus 更充裕的配额。'],
            ['Pro 20x', '高强度创作者与开发者，长时间深度使用。'],
            ['Pro 50x', '专业人士与团队重度依赖场景，最大化用量配额。'],
          ],
        },
      },
      {
        title: '关于其它',
        bullets: [
          // 暂不支持非区之外的渠道，原多渠道文案先注释保留
          // '各渠道权益一致，仅计费区域不同；下单前请确认所选规格与库存状态。',
          '下单前请确认所选规格与库存状态。',
          '已有 Plus 的账号无需重复购买，可选择“ChatGPT 自助升级”补差价升级，更划算。',
        ],
      },
      HOW_TO_USE,
      WARRANTY_BLOCK,
    ],
    notice: GENERIC_NOTICE,
  },
  upgrade: {
    blocks: [
      {
        rich: [
          line('先检查当前订阅的地区、套餐与剩余天数，抵扣升级前会员未使用天数，并匹配可用的升级套餐。'),
        ],
      },
      {
        rich: [
          item('Go → Plus / 10x / 20x / 50x'),
          item('Plus → 10x / 20x / 50x'),
          item('10x → 20x / 50x'),
          item('20x → 50x'),
          line('目标套餐从升级充值成功当天起重新计算一个全新的月度周期。具体可升级套餐、库存及优惠以订阅检查后的页面为准。'),
          // 暂不支持非区之外的渠道，原多地区文案先注释保留
          // line('支持当前有效的非区、埃及及月付订阅；系统核验后只提供同地区且已有货源的升级套餐。升级后的目标套餐从充值成功当天起重新计算全新周期。'),
          line('目前仅支持当前有效的非区月付订阅；系统核验后只提供已有货源的升级套餐。升级后的目标套餐从充值成功当天起重新计算全新周期。'),
        ],
      },
    ],
    notice: UPGRADE_NOTICE,
  },
  go: {
    blocks: [
      SELF_SERVICE_NOTE,
      {
        title: '商品内容',
        paragraphs: [
          'ChatGPT-Go 月卡自助充值，低价入门，适合轻度使用人群。',
          '请注意：ChatGPT-Go 不包含 Codex 相关权益，如需使用 Codex，请选择 ChatGPT Plus 或更高档位。',
        ],
      },
      {
        title: '适合谁',
        bullets: [
          '偶尔使用对话、写作与轻量问答场景。',
          '希望以更低成本体验 GPT 订阅服务的用户。',
          '不需要 Codex 与高用量配额的用户。',
        ],
      },
      HOW_TO_USE,
      WARRANTY_BLOCK,
    ],
    notice: GENERIC_NOTICE,
  },
  codex: {
    blocks: [
      SELF_SERVICE_NOTE,
      {
        title: '服务说明',
        paragraphs: [
          '帮助解决 ChatGPT / Codex 使用过程中出现的手机验证问题。凭合格的订阅订单号，可免费、自助使用本通道，无需额外付费，也无需再次下单。',
          '本商品价格为 ¥0，下单后订单直接完成，订单号即可作为使用凭证。',
        ],
      },
      {
        title: '支持地区',
        bullets: [
          '美国 / 英国 / 日本 等地区手机验证。',
          '自助提交，随时可用，不收取任何费用。',
          '仅限在本站有合格订阅订单的账号使用；如遇问题可联系专属客服。',
        ],
      },
      {
        title: '使用步骤',
        steps: [
          { title: '获取订单号', text: '在本页完成 ¥0 下单，或使用已有的 Plus / Pro 订阅订单号。' },
          { title: '进入自助通道', text: '按页面提示提交订单号与验证所需信息（演示站点仅展示流程）。' },
          { title: '完成验证', text: '收到验证结果后，回到 GPT / Codex 客户端继续登录即可。' },
        ],
      },
    ],
    notice: GENERIC_NOTICE,
  },
  benefit: {
    blocks: [
      SELF_SERVICE_NOTE,
      {
        title: '权益卡说明',
        paragraphs: [
          '“20 元优惠权益卡”是本站推出的省钱权益包：购买后自动发放至账户，100 天内有效，共可使用 10 次。',
          '每次购买支持的订阅类商品时，系统会自动使用权益卡立减 20 元（订单商品金额需不低于 20 元），并可与满减优惠券叠加。',
        ],
      },
      {
        title: '适用范围',
        table: {
          head: ['适用', '不适用'],
          rows: [
            ['ChatGPT Plus 自助充值', '优惠权益卡本身'],
            ['ChatGPT Pro 系列自助充值', 'Codex 手机验证'],
            ['ChatGPT 自助升级', 'Gemini Pro（即将开放）'],
            ['ChatGPT-Go 自助充值', '—'],
          ],
        },
      },
      {
        title: '分享与有效期',
        bullets: [
          '权益卡可分享给 2 位朋友一起使用，每笔订单扣减 1 次使用次数。',
          '有效期 100 天，自支付成功发放时起算，到期未用完的次数自动失效。',
          '订单取消或超时未支付时，占用的次数会自动退回；支付成功后正式扣减。',
          '支持开票，购买后可申请。',
        ],
      },
    ],
    notice: GENERIC_NOTICE,
  },
  gemini: {
    blocks: [
      SELF_SERVICE_NOTE,
      {
        title: '即将开放',
        paragraphs: [
          'Gemini Pro 自助充值正在接入中，当前暂未开放下单，敬请期待。',
          '开放后支持：从浏览器插件导出 Google Cookie JSON，为原账号开通 Gemini Pro 月付订阅。',
        ],
      },
      {
        title: '上线前准备',
        bullets: [
          '准备一个可正常登录的 Google 账号。',
          '开放后按页面指引安装导出插件并导出 Cookie JSON。',
          '全程无需提供 Google 账号密码。',
        ],
      },
    ],
    notice: GENERIC_NOTICE,
  },
};

const DEFAULT_DETAIL: ProductDetail = {
  blocks: [SELF_SERVICE_NOTE, HOW_TO_USE, WARRANTY_BLOCK],
  notice: GENERIC_NOTICE,
};

export function getProductDetail(key?: string, options: { demo?: boolean } = {}): ProductDetail {
  const detail = (key && DETAILS[key]) || DEFAULT_DETAIL;
  if (options.demo) return detail;
  return {
    ...detail,
    blocks: detail.blocks.map(block => {
      let next = block;
      if (next.bullets?.includes(DEMO_BULLET)) {
        next = { ...next, bullets: next.bullets.map(b => (b === DEMO_BULLET ? REAL_BULLET : b)) };
      }
      if (next.steps?.some(s => s.text.includes('演示站点') || s.title === DELIVER_STEP_TITLE)) {
        next = {
          ...next,
          steps: next.steps.map(s => {
            if (s.title === DELIVER_STEP_TITLE) return REAL_DELIVER_STEP;
            if (s.text.includes('演示站点')) return { ...s, text: s.text.replace('（演示站点仅展示流程）', '') };
            return s;
          }),
        };
      }
      return next;
    }),
  };
}
