<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { Upload, FolderOpen, RefreshCw } from '@lucide/vue'
import { useApp } from '../stores/app'
defineProps<{ compact?: boolean }>()
const app = useApp()
const router = useRouter()
const files = ref<HTMLInputElement>(),
  folder = ref<HTMLInputElement>()
async function picked(e: Event) {
  const el = e.target as HTMLInputElement
  const selection = Array.from(el.files ?? [])
  el.value = ''
  if (selection.length && (await app.importFiles(selection))) await router.push('/library')
}
async function choose() {
  if (app.settings.folderHandle) await app.sync(true)
  else if (app.canPick) {
    if (await app.connect()) await router.push('/library')
  } else folder.value?.click()
}
</script>
<template>
  <div class="row">
    <input hidden ref="files" type="file" accept=".md,text/markdown" multiple @change="picked" />
    <input
      v-if="app.canUpload"
      hidden
      ref="folder"
      type="file"
      webkitdirectory
      multiple
      @change="picked"
    />
    <button class="primary" :disabled="app.busy" @click="files?.click()">
      <Upload />필기 가져오기
    </button>
    <button
      v-if="!compact && (app.canPick || app.canUpload)"
      :disabled="app.syncing"
      @click="choose"
    >
      <RefreshCw v-if="app.settings.folderHandle" /><FolderOpen v-else />
      {{
        app.settings.folderHandle
          ? app.syncing
            ? '확인 중'
            : '동기화'
          : app.canPick
            ? '폴더 연결'
            : '폴더 가져오기'
      }}
    </button>
  </div>
</template>
