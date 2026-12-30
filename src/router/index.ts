import { createRouter, createWebHashHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'
import { studyModes } from '../types/domain'
export const router = createRouter({
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', component: HomeView, name: '홈' },
    {
      path: '/review/:activity?',
      redirect: (to) => ({ path: to.path.replace(/^\/review/, '/study-room') }),
    },
    {
      path: '/study-room',
      component: () => import('../views/StudyRoomView.vue'),
      name: '공부방',
      children: Object.entries(studyModes).map(([activity, name]) => ({
        path: activity,
        name,
        component: () => import('../views/StudySessionView.vue'),
        props: { activity },
      })),
    },
    {
      path: '/achievements',
      component: () => import('../views/AchievementsView.vue'),
      name: '학습 성과',
    },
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
