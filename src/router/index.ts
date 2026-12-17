import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import { getToken } from '@/api/http';
import HomeView from '@/views/HomeView.vue';

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'home',
    component: HomeView,
    meta: { title: '商品中心' },
  },
  {
    path: '/p/:id',
    name: 'product',
    component: () => import('@/views/ProductView.vue'),
    meta: { title: '商品详情' },
  },
  {
    path: '/login',
    alias: ['/order.html'],
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
    meta: { title: '登录 / 注册' },
  },
  {
    path: '/orders',
    alias: ['/orders.html'],
    name: 'orders',
    component: () => import('@/views/OrdersView.vue'),
    meta: { title: '我的订单', requiresAuth: true },
  },
  {
    path: '/faq',
    alias: ['/faq.html'],
    name: 'faq',
    component: () => import('@/views/FaqView.vue'),
    meta: { title: '常见问题' },
  },
  {
    path: '/admin',
    alias: ['/admin.html'],
    name: 'admin',
    component: () => import('@/views/AdminView.vue'),
    meta: { title: '管理后台', bare: true },
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/views/NotFoundView.vue'),
    meta: { title: '页面不存在' },
  },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, _from, savedPosition) {
    if (savedPosition) return savedPosition;
    if (to.hash) return { el: to.hash, top: 96, behavior: 'smooth' };
    return { top: 0 };
  },
});

router.beforeEach(to => {
  if (to.meta.requiresAuth && !getToken()) {
    return { path: '/login', query: { redirect: to.fullPath } };
  }
  return true;
});

router.afterEach(to => {
  const title = to.meta.title as string | undefined;
  document.title = title ? `${title}｜AI云充` : 'AI云充｜商品中心';
});

export default router;
