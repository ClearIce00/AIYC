export type PayMethod = 'alipay' | 'wechat';

export interface SiteConfig {
  brand: string;
  tagline: string;
  domainTip: string;
  footerSlogan: string;
  benefitDiscount: number;
  benefitUses: number;
  benefitValidDays: number;
  benefitShareLimit: number;
  payExpireMinutes: number;
  deliverDelayMs: number;
  refundDelayMs: number;
  mode?: 'real' | 'demo';
  demo?: boolean;
  payMethods?: PayMethod[];
  footerNote?: string;
  supportQq?: string;
  supportQrUrl?: string;
  supportEmail?: string;
  tutorialVideoUrl?: string;
}

export interface Sku {
  id: number;
  name: string;
  price: number;
  unit: string;
  stock: string;
  note?: string;
}

export type ProductIcon = 'gpt' | 'codex' | 'gemini' | 'coupon';
export type ProductKind = 'subscription' | 'benefit-card' | 'tool' | 'upgrade';

export interface Product {
  id: number;
  title: string;
  category: string;
  corner?: string;
  icon: ProductIcon;
  kind: ProductKind;
  badges: string[];
  desc: string;
  chips?: string[];
  fromPrice?: number;
  priceText?: string;
  unit?: string;
  hint?: string;
  soldOut?: boolean;
  published?: boolean;
  limitPerOrder?: number;
  detailKey?: string;
  pageTitle?: string;
  skus: Sku[];
}

export interface CouponPlan {
  id: number;
  kind: 'newcomer' | 'manual';
  name: string;
  discount: number;
  threshold: number;
  validDays: number;
  stackable: boolean;
  note: string;
  description: string;
  enabled?: boolean;
}

export interface Catalog {
  site: SiteConfig;
  categories: string[];
  products: Product[];
  couponPlans: CouponPlan[];
}

export interface UserInfo {
  id: string;
  email: string;
  createdAt: number;
  newcomerGranted: boolean;
}

export type CouponState = 'available' | 'locked' | 'used' | 'expired';

export interface CouponInstance {
  id: string;
  planId: number;
  name: string;
  discount: number;
  threshold: number;
  stackable: boolean;
  state: CouponState;
  claimedAt: number;
  expiresAt: number;
  usedAt: number | null;
  orderId: string | null;
}

export interface BenefitShare {
  email: string;
  sharedAt: number;
}

export interface BenefitCard {
  id: string;
  discount: number;
  totalUses: number;
  remainingUses: number;
  createdAt: number;
  expiresAt: number;
  expired: boolean;
  revoked: boolean;
  revokedAt: number | null;
  active: boolean;
  orderId: string | null;
  role: 'owner' | 'shared';
  ownerEmail: string | null;
  sharedWith: BenefitShare[];
  shareLimit: number;
}

export interface PreviewResult {
  quantity: number;
  subtotal: number;
  couponDiscount: number;
  benefitDiscount: number;
  total: number;
  coupon: { id: string; planId: number; name: string; discount: number; threshold: number } | null;
  benefit: { id: string; discount: number; remainingUses: number } | null;
  notes: string[];
  loggedIn: boolean;
  benefitUses: number;
}

export interface UpgradeQuoteOption {
  skuId: number;
  name: string;
  price: number;
  unit: string;
  stock: string;
  note: string;
}

export interface UpgradeQuote {
  account: string;
  region: string;
  currentPlan: string;
  remainingDays: number;
  cycleDays: number;
  targetPlan: string;
  options: UpgradeQuoteOption[];
  checkedAt: number;
}

export type OrderStatus =
  | 'pending_payment'
  | 'awaiting_redeem'
  | 'delivering'
  | 'delivered'
  | 'cancelled'
  | 'refunding'
  | 'refunded';

export interface TimelineItem {
  at: number;
  text: string;
}

export interface PaymentInfo {
  qrDataUrl: string;
  payUrl: string;
  expiresAt: number;
}

export interface Order {
  id: string;
  orderNo: string;
  email: string;
  productId: number;
  productTitle: string;
  productIcon: ProductIcon;
  productKind: ProductKind;
  skuId: number;
  skuName: string;
  quantity: number;
  unitPrice: number;
  unit: string;
  subtotal: number;
  couponDiscount: number;
  benefitDiscount: number;
  total: number;
  couponId?: string;
  couponName?: string;
  benefitCardId?: string;
  paymentMethod: 'alipay' | 'wechat';
  redeemMode: 'now' | 'later';
  account?: string;
  status: OrderStatus;
  createdAt: number;
  paidAt?: number;
  deliverAt?: number;
  finishedAt?: number;
  expiresAt: number;
  timeline: TimelineItem[];
  deliveryNote?: string;
  cancelReason?: string;
  refundReason?: string;
  refundReasonType?: 'offline' | 'benefit';
  refundStatus?: 'pending' | 'approved' | 'rejected';
  refundAmount?: number;
  refundRemainingDays?: number | null;
  refundRequestedAt?: number;
  refundReviewedAt?: number;
  refundReviewedBy?: string;
  refundRejectReason?: string;
  refundedAt?: number;
  invoiceRequested?: boolean;
  invoiceRequestedAt?: number;
  invoiceAmount?: number;
  invoiceServiceFee?: number;
  invoiceFeePaidAt?: number;
  invoicePayment?: PaymentInfo | null;
  pendingExpiresIn?: number;
  payment?: PaymentInfo;
  hasSession?: boolean;
}

export interface SendCodeResult {
  ok: boolean;
  email: string;
  cooldown: number;
  expiresIn: number;
  devCode?: string;
  demo?: boolean;
}

export interface InvoiceResult {
  order: Order;
  payment?: PaymentInfo | null;
}

export interface SliderChallenge {
  id: string;
  targetPercent: number;
  expiresIn: number;
}

export interface SliderVerifyResult {
  ticket: string;
  expiresIn: number;
}

export interface VerifyResult {
  token: string;
  user: UserInfo;
  registered: boolean;
  newcomerGranted: boolean;
  newcomerCoupon: CouponInstance | null;
}

export interface MyData {
  user: UserInfo;
  coupons: CouponInstance[];
  benefits: BenefitCard[];
}

export interface ClaimResult {
  state: 'CLAIMED' | 'ALREADY_OWNED';
  coupon: CouponInstance;
}

/* ------------------------------- 管理后台 ------------------------------- */

export interface AdminLoginResult {
  token: string;
  username: string;
}

export interface ProductSalesStats {
  orders: number;
  paidOrders: number;
  revenue: number;
}

export interface AdminProduct extends Product {
  published: boolean;
  stats: ProductSalesStats;
}

export interface AdminOverview {
  ordersTotal: number;
  paidOrders: number;
  revenue: number;
  refundedOrders: number;
  refundAmount: number;
  pendingRefunds: number;
  pendingOrders: number;
  users: number;
  productsTotal: number;
  productsOnSale: number;
  productsSoldOut: number;
  productsOffShelf: number;
  plansTotal: number;
  plansActive: number;
}

export interface AdminOrder extends Order {
  userId: string;
}

export interface AdminProductOrdersRow {
  productId: number;
  productTitle: string;
  orders: number;
  paidOrders: number;
  revenue: number;
  refundedOrders: number;
}

export interface AdminOrdersResponse {
  orders: AdminOrder[];
  stats: {
    count: number;
    paidCount: number;
    revenue: number;
    refundedCount: number;
    refundAmount: number;
    overall: {
      count: number;
      paidCount: number;
      revenue: number;
      refundedCount: number;
      refundAmount: number;
      byStatus: Partial<Record<OrderStatus, number>>;
    };
    byProduct: AdminProductOrdersRow[];
  };
}

export interface AdminPlan extends CouponPlan {
  enabled: boolean;
  stats: { issued: number; available: number; used: number };
}

export type RefundViewStatus = 'pending' | 'approved' | 'rejected';

export interface AdminRefundOrder extends AdminOrder {
  refundViewStatus: RefundViewStatus;
}

export interface AdminRefundsResponse {
  refunds: AdminRefundOrder[];
  stats: {
    total: number;
    pending: number;
    approved: number;
    rejected: number;
    pendingAmount: number;
    refundedAmount: number;
  };
}

export interface AdminUserStats {
  orders: number;
  paidOrders: number;
  revenue: number;
  lastOrderAt: number;
  coupons: number;
  availableCoupons: number;
  lockedCoupons: number;
  usedCoupons: number;
  benefits: number;
  activeBenefits: number;
}

export interface AdminUserRow {
  id: string;
  email: string;
  seq: number;
  createdAt: number;
  newcomerGranted: boolean;
  lastLoginAt: number;
  online: boolean;
  stats: AdminUserStats;
}

export interface AdminUsersResponse {
  users: AdminUserRow[];
  stats: {
    total: number;
    today: number;
    last7Days: number;
    orderedUsers: number;
    paidUsers: number;
    onlineUsers: number;
  };
}
