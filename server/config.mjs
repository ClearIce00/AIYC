// 运行模式与真实环境配置
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// ============================ 运行模式开关 ============================
// 'real'：真实使用模式（默认）。邮件验证码走真实 SMTP、支付走真实网关、
//         充值由管理员在后台核对 Session 后完成；前台不展示任何演示/模拟文案与模拟逻辑。
// 'demo'：模拟演示模式。验证码直接展示、模拟支付、自动发货；前台展示演示说明。
// 修改下面这一行即可切换默认模式；也可用环境变量 APP_MODE=real|demo 覆盖（便于测试）。
const CODE_MODE = 'real';
// ======================================================================

try {
  const envFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.env');
  if (fs.existsSync(envFile) && typeof process.loadEnvFile === 'function') process.loadEnvFile(envFile);
} catch {
  // .env 文件可选，不存在或读取失败时忽略
}

const env = process.env;
const str = (key, fallback = '') => String(env[key] ?? fallback).trim();
const num = (key, fallback) => {
  const value = Number(str(key));
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

export const APP_MODE = env.APP_MODE === 'demo' || env.APP_MODE === 'real' ? env.APP_MODE : CODE_MODE;
export const IS_DEMO = APP_MODE === 'demo';

const smtpPort = num('SMTP_PORT', 465);
const smtpSecureRaw = str('SMTP_SECURE').toLowerCase();

export function publicBaseUrl() {
  if (SERVER_CONFIG.publicBaseUrl) return SERVER_CONFIG.publicBaseUrl;
  return `http://127.0.0.1:${env.PORT || 8787}`;
}

export const SERVER_CONFIG = {
  publicBaseUrl: str('PUBLIC_BASE_URL').replace(/\/+$/, ''),
  site: {
    domainTip: str('SITE_DOMAIN_TIP', '官方自助充值 · 失败退款 · 30 天质保'),
    footerNote: str('SITE_FOOTER_NOTE', '本站提供 GPT 订阅自助充值服务，支付成功后请留意订单进度，充值完成前请勿修改账号密码；如有问题可通过「我的订单」或联系客服处理。'),
    supportQq: str('SUPPORT_QQ'),
    supportQrUrl: str('SUPPORT_QR_URL'),
    supportEmail: str('SUPPORT_EMAIL'),
    tutorialVideoUrl: str('TUTORIAL_VIDEO_URL'),
  },
  adminPassword: str('ADMIN_PASSWORD'),
  sessionSecret: str('APP_SECRET'),
  smtp: {
    host: str('SMTP_HOST'),
    port: smtpPort,
    secure: smtpSecureRaw ? smtpSecureRaw === 'true' : smtpPort === 465,
    user: str('SMTP_USER'),
    pass: str('SMTP_PASS'),
    from: str('SMTP_FROM'),
  },
  alipay: {
    appId: str('ALIPAY_APP_ID'),
    privateKey: str('ALIPAY_PRIVATE_KEY'),
    publicKey: str('ALIPAY_PUBLIC_KEY'),
    gateway: str('ALIPAY_GATEWAY', 'https://openapi.alipay.com/gateway.do'),
  },
  wechat: {
    appId: str('WECHAT_APP_ID'),
    mchId: str('WECHAT_MCH_ID'),
    apiV3Key: str('WECHAT_API_V3_KEY'),
    privateKey: str('WECHAT_PRIVATE_KEY'),
    serialNo: str('WECHAT_SERIAL_NO'),
    platformCert: str('WECHAT_PLATFORM_CERT'),
    apiBase: str('WECHAT_API_BASE', 'https://api.mch.weixin.qq.com').replace(/\/+$/, ''),
  },
  chatgpt: {
    apiBase: str('CHATGPT_API_BASE', 'https://chatgpt.com').replace(/\/+$/, ''),
  },
};
