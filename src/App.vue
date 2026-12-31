<script setup lang="ts">
import { nextTick, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  House,
  Layers,
  LibraryBig,
  Trophy,
  Settings,
  CloudOff,
  X,
  TriangleAlert,
  CheckCircle2,
} from '@lucide/vue'
import { useApp } from './stores/app'

const app = useApp()
const router = useRouter(),
  route = useRoute()
const base = import.meta.env.BASE_URL
const links = [
  ['/', '홈', House],
  ['/study-room', '공부방', Layers],
  ['/library', '보관함', LibraryBig],
  ['/achievements', '성과', Trophy],
  ['/settings', '설정', Settings],
] as const
const update = shallowRef<ServiceWorker>()
const main = ref<HTMLElement>()
watch(
  () => route.path,
  async () => {
    await nextTick()
    main.value?.focus({ preventScroll: true })
  },
)
function reload() {
  location.reload()
}
onMounted(async () => {
  await app.init()
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    try {
      const sw = navigator.serviceWorker
      sw.addEventListener('message', (e) => {
        if (e.data === 'study-room' || e.data === 'review') void router.push('/study-room')
        if (e.data === 'cache-error')
          app.tell('오프라인 파일이 누락됐어요\n연결 후 새로고침하세요', true)
      })
      const reg = await sw.register(base + 'sw.js', { scope: base })
      if (reg.waiting) update.value = reg.waiting
      reg.addEventListener('updatefound', () => {
        const next = reg.installing
        next?.addEventListener('statechange', () => {
          if (next.state === 'installed' && sw.controller) update.value = next
        })
      })
      const verify = () => {
        if (navigator.onLine && !reg.waiting) reg.active?.postMessage('verify')
      }
      window.addEventListener('online', verify)
      await sw.ready
      if (reg.active?.state === 'activated') verify()
      else reg.active?.addEventListener('statechange', verify, { once: true })
    } catch {
      app.tell('오프라인 파일을 설치하지 못했어요\n연결을 확인하고 새로고침하세요', true)
    }
  }
})
function upgrade() {
  navigator.serviceWorker.addEventListener('controllerchange', reload, { once: true })
  update.value?.postMessage('activate')
}
</script>
<template>
  <h1 class="sr">Recall</h1>
  <aside class="sidebar">
    <RouterLink to="/" class="brand"
      ><img :src="base + 'mark.svg'" alt="" width="32" height="32" />Recall</RouterLink
    >
    <nav aria-label="주 메뉴">
      <RouterLink v-for="[to, label, icon] in links" :key="to" :to="to"
        ><component :is="icon" aria-hidden="true" />{{ label }}</RouterLink
      >
    </nav>
  </aside>
  <main ref="main" tabindex="-1">
    <div v-if="update" class="row banner">
      <span>새 버전이 있어요<br />업데이트하면 키를 다시 입력해야 해요</span>
      <button :disabled="app.busy || app.generating" @click="upgrade">업데이트</button>
    </div>
    <p v-if="!app.online" class="banner">
      <CloudOff /> 오프라인에서도 기존 카드를 복습할 수 있어요
    </p>
    <RouterView v-if="app.ready" />
    <p v-else-if="!app.error" role="status">학습 기록을 불러오는 중이에요</p>
    <button v-else @click="reload">다시 불러오기</button>
  </main>
  <div v-if="app.message" class="toast" :role="app.error ? 'alert' : 'status'">
    <TriangleAlert v-if="app.error" /><CheckCircle2 v-else /><span>{{ app.message }}</span>
    <RouterLink v-if="app.messageAction" :to="app.messageAction.to" @click="app.message = ''">{{
      app.messageAction.label
    }}</RouterLink>
    <button class="icon ghost" aria-label="메시지 닫기" @click="app.message = ''"><X /></button>
  </div>
</template>

<style lang="scss" src="./App.scss"></style>
