import { createRouter, createWebHashHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'
export const router = createRouter({
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', component: HomeView, name: '홈' },
    { path: '/review', component: () => import('../views/ReviewView.vue'), name: '복습' },
    { path: '/library', component: () => import('../views/LibraryView.vue'), name: '보관함' },
    { path: '/settings', component: () => import('../views/SettingsView.vue'), name: '설정' },
    { path: '/:unknown(.*)*', redirect: '/' },
  ],
  scrollBehavior(to, from, saved) {
    if (saved) return saved
    if (to.path !== from.path) return { top: 0 }
  },
})
router.afterEach((to) => {
  document.title = String(to.name) + ' | Recall'
})
