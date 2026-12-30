<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Upload, FolderOpen, RefreshCw } from '@lucide/vue'
import { useApp } from '../stores/app'
defineProps<{ compact?: boolean }>()
const app = useApp()
const syncLabel = computed(() => (app.syncing ? '확인 중' : '동기화'))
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
  if (app.settings.folderHandle) await app.sync()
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
    <button
      class="primary"
      :class="{ 'import-action': !compact }"
      :disabled="app.busy"
      @click="files?.click()"
    >
      <Upload />필기 가져오기
    </button>
    <button
      v-if="!compact && (app.canPick || app.canUpload)"
      :class="{ icon: app.settings.folderHandle }"
      :aria-label="app.settings.folderHandle ? syncLabel : undefined"
      :title="app.settings.folderHandle ? syncLabel : undefined"
      :disabled="app.syncing"
      @click="choose"
    >
      <RefreshCw v-if="app.settings.folderHandle" aria-hidden="true" />
      <template v-else><FolderOpen />{{ app.canPick ? '폴더 연결' : '폴더 가져오기' }}</template>
    </button>
  </div>
</template>

<style scoped lang="scss">
.import-action {
  position: fixed;
  z-index: 1;
  right: var(--gutter);
  bottom: calc(82px + env(safe-area-inset-bottom));
  min-height: 52px;
  padding-inline: 20px;
  border-radius: 28px;
  box-shadow: 0 4px 16px #0002;

  @media (min-width: 820px) {
    bottom: 28px;
    right: max(var(--gutter), (100vw - var(--rail) - 1056px) / 2);
  }
}
</style>
