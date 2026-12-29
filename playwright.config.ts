import { chromium, defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'

const baseURL = 'http://127.0.0.1:4173' + (process.env.RECALL_BASE || '/')
const channel =
  process.env.PW_CHANNEL ||
  (!existsSync(chromium.executablePath()) &&
  existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')
    ? 'chrome'
    : undefined)
export default defineConfig({
  testDir: 'tests/e2e',
  use: {
    baseURL,
    channel,
    locale: 'ko-KR',
    viewport: { width: 1440, height: 900 },
    actionTimeout: 8000,
  },
  webServer: {
    command: 'pnpm preview --host 127.0.0.1 --port 4173 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
  },
  timeout: 45000,
  workers: 1,
})
