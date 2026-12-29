<script setup lang="ts">
import { nextTick, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  House,
  Layers,
  LibraryBig,
  Settings,
  Sun,
  Moon,
  HardDrive,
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
  ['/review', '복습', Layers],
  ['/library', '보관함', LibraryBig],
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
        if (e.data === 'review') void router.push('/review')
        if (e.data === 'cache-error')
          app.tell('오프라인 파일이 누락되었습니다. 연결 후 새로고침하세요.', true)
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
      app.tell('오프라인 파일을 설치하지 못했습니다. 연결을 확인하고 새로고침하세요.', true)
    }
  }
})
function upgrade() {
  navigator.serviceWorker.addEventListener('controllerchange', reload, { once: true })
  update.value?.postMessage('activate')
}
</script>
<template>
  <aside class="sidebar">
    <RouterLink to="/" class="brand"
      ><img :src="base + 'mark.svg'" alt="" width="32" height="32" />Recall</RouterLink
    >
    <nav aria-label="주 메뉴">
      <RouterLink v-for="[to, label, icon] in links" :key="to" :to="to"
        ><component :is="icon" aria-hidden="true" />{{ label }}</RouterLink
      >
    </nav>
    <div class="device">
      <span
        ><HardDrive v-if="app.online" /><CloudOff v-else />{{
          app.online ? '이 기기에 저장' : '오프라인'
        }}</span
      >
      <button
        class="icon ghost"
        :aria-label="app.dark ? '라이트 모드' : '다크 모드'"
        @click="app.update({ theme: app.dark ? 'light' : 'dark' })"
      >
        <Sun v-if="app.dark" /><Moon v-else />
      </button>
    </div>
  </aside>
  <main ref="main" tabindex="-1">
    <div v-if="update" class="row banner">
      새 버전이 있습니다. 업데이트하면 키를 다시 입력해야 합니다.
      <button :disabled="app.busy || app.generating" @click="upgrade">업데이트</button>
    </div>
    <p v-if="!app.online" class="banner">
      <CloudOff /> 오프라인에서도 기존 카드를 복습할 수 있습니다.
    </p>
    <RouterView v-if="app.ready" />
    <p v-else-if="!app.error" role="status">학습 기록을 불러오는 중입니다.</p>
    <button v-else @click="reload">다시 불러오기</button>
  </main>
  <div v-if="app.message" class="toast" :role="app.error ? 'alert' : 'status'">
    <TriangleAlert v-if="app.error" /><CheckCircle2 v-else />{{ app.message }}
    <button class="icon ghost" aria-label="메시지 닫기" @click="app.message = ''"><X /></button>
  </div>
</template>
