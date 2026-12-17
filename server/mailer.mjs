import nodemailer from 'nodemailer';
import { SERVER_CONFIG } from './config.mjs';

export function isMailConfigured() {
  const cfg = SERVER_CONFIG.smtp;
  return Boolean(cfg.host && cfg.user && cfg.pass);
}

let transporter = null;

function getTransporter() {
  if (!transporter) {
    const cfg = SERVER_CONFIG.smtp;
    transporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      auth: { user: cfg.user, pass: cfg.pass },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });
  }
  return transporter;
}

export async function sendMail({ to, subject, text, html }) {
  if (!isMailConfigured()) {
    const error = new Error('邮件服务未配置，请联系站点管理员');
    error.status = 503;
    throw error;
  }
  const cfg = SERVER_CONFIG.smtp;
  await getTransporter().sendMail({
    from: cfg.from || cfg.user,
    to,
    subject,
    text,
    html,
  });
}

const PURPOSE_TEXT = {
  login: '登录 / 注册',
  checkout: '下单确认',
  register: '注册',
};

export function buildVerificationEmail({ code, purpose = 'login', brand = 'AI云充', ttlMinutes = 10 }) {
  const purposeText = PURPOSE_TEXT[purpose] || '身份验证';
  const subject = `【${brand}】${purposeText}验证码：${code}`;
  const text = [
    `你正在使用${brand}进行${purposeText}，本次验证码为：${code}`,
    `验证码 ${ttlMinutes} 分钟内有效，请勿转发或泄露给他人。`,
    '如果这不是你本人的操作，请忽略本邮件，你的账号不会受到影响。',
  ].join('\n');
  const html = `
  <div style="max-width:520px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;color:#111827;">
    <h2 style="margin:0 0 12px;font-size:18px;">${brand} · ${purposeText}验证码</h2>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#4b5563;">你正在使用${brand}进行${purposeText}，请在页面中输入以下验证码：</p>
    <div style="font-size:30px;font-weight:700;letter-spacing:8px;text-align:center;padding:14px 0;background:#f3f4f6;border-radius:10px;">${code}</div>
    <p style="margin:16px 0 0;font-size:13px;line-height:1.6;color:#6b7280;">验证码 ${ttlMinutes} 分钟内有效，请勿转发或泄露给他人。<br>如果这不是你本人的操作，请忽略本邮件。</p>
  </div>`.trim();
  return { subject, text, html };
}
