import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { generated, response } from '../fixtures/cards'

const key = 'temporary-test-value'
async function setup(page: Page) {
  await page.goto('./')
  await page.getByRole('heading', { name: '오늘의 학습' }).waitFor()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.waitForFunction(
    async () => !!navigator.serviceWorker.controller && !!(await caches.match('./index.html')),
    null,
    { timeout: 7000 },
  )
}
async function keyEntry(page: Page) {
  await page.getByRole('link', { name: '설정', exact: true }).click()
  await page.getByLabel('Gemini API 키', { exact: true }).fill(key)
  await page.getByRole('button', { name: '키 확인' }).click()
  await page.getByRole('button', { name: '키 삭제' }).waitFor()
  await page.getByRole('link', { name: '보관함', exact: true }).click()
}
async function upload(page: Page) {
  await page.locator('input[accept*=".md"]').setInputFiles('tests/fixtures/lecture.md')
  await expect(page.getByText('lecture.md', { exact: true })).toBeVisible()
}
async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
}

test('직접 접근, 뒤로/앞으로 이동, 작은 화면, 테마와 새로고침', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await setup(page)
  await page.getByRole('button', { name: '다크 모드' }).click()
  await expect(page.locator('html')).toHaveClass('dark')
  await page.getByRole('link', { name: '복습', exact: true }).click()
  await expect(page.getByRole('heading', { name: '복습', exact: true })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('heading', { name: '오늘의 학습' })).toBeVisible()
  await page.goForward()
  await expect(page.getByText('지금 복습할 카드가 없어요')).toBeVisible()
  for (const route of ['library', 'settings', 'review', '', 'bad']) {
    await page.goto('./#/' + route)
    await page.reload()
    await page.locator('h1').waitFor()
    await expect(page.locator('html')).toHaveClass('dark')
    for (const width of [360, 412, 768, 1440]) {
      await page.setViewportSize({ width, height: 850 })
      await fits(page)
    }
  }
  await expect(page.getByRole('heading', { name: '오늘의 학습' })).toBeVisible()
  expect(errors).toEqual([])
})

test('파일에서 복습까지, 오프라인 유지와 백업', async ({ page, context }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const requests: string[] = []
  await context.route('https://generativelanguage.googleapis.com/**', async (r) => {
    const request = r.request()
    requests.push(request.url())
    expect(request.headers()['x-goog-api-key']).toBe(key)
    const options = request.postDataJSON()
    expect(options.contents[0].parts[0].text).toBe('고대\n' + generated.evidence)
    expect(options.generationConfig.thinkingConfig.thinkingLevel).toBe('LOW')
    await r.fulfill({
      json: response([generated, { ...generated, question: '근거 확인?', evidence: '없는 근거' }]),
    })
  })
  await setup(page)
  await upload(page)
  await expect(page.getByRole('button', { name: '카드 생성' })).toBeDisabled()
  await keyEntry(page)
  await page.getByRole('button', { name: '카드 생성' }).click()
  await expect(page.getByText('생성 완료 / 카드 2장')).toBeVisible()
  await page.locator('input[accept*=".md"]').setInputFiles({
    name: 'lecture.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from(readFileSync('tests/fixtures/lecture.md', 'utf8').replace('[ ]', '[x]')),
  })
  await expect(page.getByRole('button', { name: '카드 생성' })).toHaveCount(0)
  expect(requests).toEqual([
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-helium:generateContent',
  ])
  await page.getByRole('link', { name: '카드 2' }).click()
  await page.getByText('근거 확인?').click()
  await expect(page.getByRole('button', { name: '저장하고 승인' })).toBeVisible()
  await page.getByRole('button', { name: '닫기', exact: true }).click()
  await context.setOffline(true)
  await expect(page.getByText('오프라인에서도 기존 카드를 복습할 수 있습니다.')).toBeVisible()
  const offlinePage = await page.reload()
  expect(offlinePage?.fromServiceWorker()).toBe(true)
  await expect(page.getByText('근거 확인?')).toBeVisible()
  await page.getByRole('link', { name: '복습', exact: true }).click()
  await expect(page.getByText(generated.question)).toBeVisible()
  await expect(page.getByRole('button', { name: /보통/ })).toBeDisabled()
  await page.keyboard.press('Space')
  await expect(page.getByRole('heading', { name: generated.answer })).toBeVisible()
  for (const width of [360, 412, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    await fits(page)
    await expect(page.getByRole('heading', { name: generated.answer })).toBeVisible()
  }
  await page.keyboard.press('3')
  await expect(page.getByText('1장 학습을 마쳤어요')).toBeVisible()
  await page.getByRole('button', { name: '평가 취소' }).click()
  await page.getByText(generated.question).click()
  await page.getByRole('button', { name: /쉬움/ }).click()
  await expect(page.getByText('1장 학습을 마쳤어요')).toBeVisible()
  await page.reload()
  await expect(page.getByText('지금 복습할 카드가 없어요')).toBeVisible()
  await page.getByRole('link', { name: '홈', exact: true }).click()
  await page.getByText('학습 통계와 API 사용량').click()
  await expect(page.getByText(/누적 1회/)).toBeVisible()
  await page.getByRole('link', { name: '설정', exact: true }).click()
  await expect(page.getByLabel('Gemini API 키', { exact: true })).toHaveValue('')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'JSON 내보내기' }).click()
  const file = await (await download).path()
  const backup = readFileSync(file, 'utf8')
  expect(backup).not.toContain(key)
  expect(backup).not.toContain('folderHandle')
  expect(JSON.parse(backup).reviews).toHaveLength(2)
  page.on('dialog', (d) => d.accept())
  await page.getByRole('button', { name: '데이터 초기화' }).click()
  await expect(page.getByText('데이터를 초기화했습니다.')).toBeVisible()
  await page.locator('input[accept*=".json"]').setInputFiles(file)
  await expect(page.getByText(/평가 기록 2건/)).toBeVisible()
  await page.getByRole('button', { name: '전체 교체' }).click()
  await expect(page.getByText('백업을 복원했습니다.')).toBeVisible()
  await page.getByRole('link', { name: '보관함', exact: true }).click()
  await expect(page.getByText('생성 완료 / 카드 2장')).toBeVisible()
  await page.getByRole('link', { name: '카드 2' }).click()
  await page.getByText('근거 확인?').click()
  await page.getByLabel('질문', { exact: true }).fill('수정한 질문')
  await page.getByRole('button', { name: '저장하고 승인' }).click()
  await expect(page.getByText('수정한 질문')).toBeVisible()
  await page.getByText('수정한 질문').click()
  await page.getByRole('button', { name: '보관', exact: true }).click()
  await expect(page.getByText('수정한 질문')).toHaveCount(0)
  await page.getByLabel('카드 상태').selectOption('archive')
  await page.getByText('수정한 질문').click()
  await page.getByRole('button', { name: '복원', exact: true }).click()
  await page.getByRole('button', { name: '필터 초기화' }).click()
  await expect(page.getByText('수정한 질문')).toBeVisible()
  expect(requests).toHaveLength(1)
  expect(errors).toEqual([])
})

test('Helium 503 이후 Hydrogen에서 생성한 카드를 한 번만 저장한다', async ({ page, context }) => {
  const urls: string[] = []
  await context.route('https://generativelanguage.googleapis.com/**', async (route) => {
    urls.push(route.request().url())
    if (urls.length === 1) await route.fulfill({ status: 503 })
    else await route.fulfill({ json: response() })
  })
  await setup(page)
  await upload(page)
  await keyEntry(page)
  await page.getByRole('button', { name: '카드 생성' }).click()
  await expect(page.getByText('생성 완료 / 카드 1장')).toBeVisible()
  expect(urls).toEqual([
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-helium:generateContent',
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent',
  ])
  await page.reload()
  await expect(page.getByText('생성 완료 / 카드 1장')).toBeVisible()
})

test('출제 실패 후 새로고침해도 완료한 파일과 구간은 다시 보내지 않는다', async ({
  page,
  context,
}) => {
  const first = '가'.repeat(11997)
  const last = '백제를 세운 인물은 온조이다.'
  const sent: string[] = []
  await context.route('https://generativelanguage.googleapis.com/**', async (route) => {
    const part = route.request().postDataJSON().contents[0].parts[0].text
    sent.push(part)
    if (sent.length === 3) {
      await route.fulfill({
        status: 503,
        headers: { 'Retry-After': '121', 'Access-Control-Expose-Headers': 'Retry-After' },
      })
      return
    }
    await route.fulfill({
      json: response([
        { ...generated, question: part.slice(0, 5) + ' 질문', evidence: part.slice(0, 5) },
      ]),
    })
  })
  await setup(page)
  await page.locator('input[accept*=".md"]').setInputFiles(
    [generated.evidence, first + '\n' + last].map((text, index) => ({
      name: index + '.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from(text),
    })),
  )
  await expect(page.getByText('생성 대상 2 / 2개')).toBeVisible()
  await keyEntry(page)
  await page.getByRole('button', { name: '카드 생성' }).click()
  await expect(page.getByRole('alert')).toContainText('503')
  await expect(page.getByText('생성 완료 / 카드 1장')).toBeVisible()
  await expect(page.getByText(/2개 구간 중 1개 완료 .* 카드 0장/)).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: '이어서 생성' })).toBeDisabled()
  await keyEntry(page)
  await page.setViewportSize({ width: 360, height: 800 })
  await fits(page)
  await page.getByRole('button', { name: '이어서 생성' }).click()
  await expect(page.getByText('생성 완료 / 카드 2장')).toBeVisible()
  await expect(page.getByRole('link', { name: '카드 3' })).toBeVisible()
  expect(sent).toEqual([generated.evidence, first, last, last])
})

test('다른 탭의 출제는 보호하고 도중에 닫힌 탭의 작업은 즉시 이어서 생성한다', async ({
  page,
  context,
}) => {
  const last = '고려를 세운 인물은 왕건이다.'
  const sent: string[] = []
  await context.route('https://generativelanguage.googleapis.com/**', async (route) => {
    sent.push(route.request().postDataJSON().contents[0].parts[0].text)
    if (sent.length === 2) {
      await route.fulfill({
        status: 503,
        headers: { 'Retry-After': '90', 'Access-Control-Expose-Headers': 'Retry-After' },
      })
    } else await route.fulfill({ json: response() })
  })
  await setup(page)
  await page.locator('input[accept*=".md"]').setInputFiles({
    name: '한국사.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('가'.repeat(11997) + '\n' + last),
  })
  await keyEntry(page)
  const waiting = page.waitForResponse((response) => response.status() === 503)
  await page.getByRole('button', { name: '카드 생성' }).click()
  await waiting
  const other = await context.newPage()
  await setup(other)
  await keyEntry(other)
  await other.getByRole('button', { name: '카드 생성' }).click()
  await expect(other.getByRole('alert')).toContainText('다른 탭')
  expect(sent).toHaveLength(2)
  await page.close()
  await other.reload()
  await expect(other.getByText(/2개 구간 중 1개 완료/)).toBeVisible()
  await keyEntry(other)
  await other.getByRole('button', { name: '이어서 생성' }).click()
  await expect(other.getByText('생성 완료 / 카드 1장')).toBeVisible()
  expect(sent.slice(1)).toEqual([last, last])
})

test('두 탭에서 같은 카드를 평가해도 한 번만 저장', async ({ page, context }) => {
  await context.route('https://generativelanguage.googleapis.com/**', (r) =>
    r.fulfill({ json: response() }),
  )
  await setup(page)
  await upload(page)
  await keyEntry(page)
  await page.getByRole('button', { name: '카드 생성' }).click()
  await expect(page.getByText('생성 완료 / 카드 1장')).toBeVisible()
  await page.goto('./#/review')
  const other = await context.newPage()
  await other.goto('./#/review')
  for (const tab of [page, other]) await tab.getByText(generated.question).click()
  await page.keyboard.press('4')
  await expect(page.getByText('1장 학습을 마쳤어요')).toBeVisible()
  await other.keyboard.press('1')
  await expect(other.getByRole('alert')).toContainText('데이터가 바뀌었습니다')
  await other.reload()
  await expect(other.getByText('지금 복습할 카드가 없어요')).toBeVisible()
})

test('폴더 권한 거부 후 모바일 파일 가져오기와 긴 경로', async ({ page }) => {
  await page.addInitScript(() => {
    window.showDirectoryPicker = async (options) => {
      if (options?.mode !== 'read') throw new Error('Expected read-only')
      throw new DOMException('denied', 'NotAllowedError')
    }
  })
  await page.setViewportSize({ width: 360, height: 760 })
  await setup(page)
  await page.getByRole('button', { name: /필기 폴더 연결/ }).click()
  await expect(page.getByRole('alert')).toContainText('권한')
  const name = 'Korea'.repeat(35) + '.md'
  await page
    .locator('input[accept*=".md"]')
    .setInputFiles({ name, mimeType: 'text/markdown', buffer: Buffer.from(generated.evidence) })
  await page.getByText(name).click()
  await expect(page.getByText(generated.evidence)).toBeVisible()
  await fits(page)
})

test('설정 저장, ICS 다운로드 및 손상된 백업 차단', async ({ page }) => {
  await setup(page)
  await upload(page)
  await page.getByRole('link', { name: '설정', exact: true }).click()
  await page.getByLabel('하루 신규 카드').fill('9')
  await page.getByLabel('목표 기억 유지율').fill('92')
  await page.getByRole('button', { name: '학습 계획 저장' }).click()
  await expect(page.getByText('설정을 저장했습니다.')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('하루 신규 카드')).toHaveValue('9')
  await expect(page.getByLabel('목표 기억 유지율')).toHaveValue('92')
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  await page.getByLabel('캘린더 종료일').fill(tomorrow)
  const downloaded = page.waitForEvent('download')
  await page.getByRole('button', { name: 'ICS 내보내기' }).click()
  expect(readFileSync(await (await downloaded).path(), 'utf8')).toContain('BEGIN:VALARM')
  await page
    .locator('input[accept*=".json"]')
    .setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{') })
  await expect(page.getByRole('alert')).toContainText('JSON')
  await page.getByRole('link', { name: '보관함', exact: true }).click()
  await expect(page.getByText('lecture.md', { exact: true })).toBeVisible()
})

test('직접 가져올 때 .schedule.md만 제외하고 나머지 필기를 출제 대상으로 표시한다', async ({
  page,
}) => {
  await setup(page)
  const names = ['제 82회 한능검 진도표.md', 'schedule.md', '01강.md']
  await page.locator('input[accept*=".md"]').setInputFiles(
    [...names, '제 82회 한능검 진도표.schedule.md'].map((name) => ({
      name,
      mimeType: 'text/markdown',
      buffer: Buffer.from(generated.evidence),
    })),
  )
  await expect(page.getByRole('link', { name: '필기 3' })).toBeVisible()
  await expect(page.getByText('생성 대상 3 / 3개')).toBeVisible()
  for (const name of names) await expect(page.getByText(name, { exact: true })).toBeVisible()
  await expect(page.getByText('제 82회 한능검 진도표.schedule.md', { exact: true })).toHaveCount(0)
})

test('브라우저 내부 테스트 폴더의 읽기 권한과 이름 변경, 삭제', async ({ page }) => {
  await page.addInitScript(() => {
    window.showDirectoryPicker = async (options) => {
      if (options?.mode !== 'read') throw new Error('Expected read-only mode')
      return (await navigator.storage.getDirectory()).getDirectoryHandle('lectures')
    }
  })
  await setup(page)
  await page.evaluate(async (text) => {
    const root = await navigator.storage.getDirectory()
    const folder = await root.getDirectoryHandle('lectures', { create: true })
    for (const name of ['week1', '.obsidian']) {
      const sub = await folder.getDirectoryHandle(name, { create: true })
      const file = await sub.getFileHandle('lecture.md', { create: true })
      const writer = await file.createWritable()
      await writer.write(text)
      await writer.close()
    }
    const tracker = await folder.getFileHandle('제 82회 한능검 진도표.schedule.md', {
      create: true,
    })
    const writer = await tracker.createWritable()
    await writer.write('1강 수강 현황')
    await writer.close()
  }, generated.evidence)
  await page.getByRole('button', { name: /필기 폴더 연결/ }).click()
  await page.getByRole('link', { name: '보관함', exact: true }).click()
  await expect(page.getByText('week1/lecture.md')).toBeVisible()
  await expect(page.getByRole('link', { name: '필기 1' })).toBeVisible()
  await expect(page.getByText('제 82회 한능검 진도표.schedule.md', { exact: true })).toHaveCount(0)
  await expect(page.getByText('.obsidian/lecture.md')).toHaveCount(0)
  await page.evaluate(async (text) => {
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('lectures')
    const sub = await folder.getDirectoryHandle('week1')
    const file = await sub.getFileHandle('renamed.md', { create: true })
    const writer = await file.createWritable()
    await writer.write(text)
    await writer.close()
    await sub.removeEntry('lecture.md')
  }, generated.evidence)
  await expect(page.getByText('week1/renamed.md')).toBeVisible()
  await expect(page.getByRole('link', { name: '필기 1' })).toBeVisible()
  await page.reload()
  await expect(page.getByText('week1/renamed.md')).toBeVisible()
  await page.getByText('week1/renamed.md').click()
  await page.evaluate(async () => {
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('lectures')
    const sub = await folder.getDirectoryHandle('week1')
    const writer = await (await sub.getFileHandle('renamed.md')).createWritable()
    await writer.write('수정한 강의 필기')
    await writer.close()
  })
  await expect(page.getByText('수정한 강의 필기', { exact: true })).toBeVisible()
  await page.evaluate(async () => {
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('lectures')
    await (await folder.getDirectoryHandle('week1')).removeEntry('renamed.md')
  })
  await expect(page.getByText(/원본 없음/)).toBeVisible()
})

test('폴더 읽기 권한이 돌아오면 동기화를 재개하고 연결 해제 시 중단한다', async ({ page }) => {
  await page.addInitScript(() => {
    window.showDirectoryPicker = async () =>
      (await navigator.storage.getDirectory()).getDirectoryHandle('lectures', { create: true })
    FileSystemDirectoryHandle.prototype.queryPermission = async ({ mode } = {}) => {
      if (mode !== 'read') throw new Error('Expected read-only mode')
      return sessionStorage.getItem('folderAccess') === 'prompt' ? 'prompt' : 'granted'
    }
    FileSystemDirectoryHandle.prototype.requestPermission = async ({ mode } = {}) => {
      if (mode !== 'read') throw new Error('Expected read-only mode')
      sessionStorage.setItem('folderAccess', 'granted')
      return 'granted'
    }
  })
  await setup(page)
  await page.getByRole('link', { name: '설정', exact: true }).click()
  const row = page.locator('.setting-row').filter({ hasText: '폴더 읽기 권한' })
  const allow = row.getByRole('button', { name: '권한 허용' })
  await expect(row).toHaveCount(0)
  await page.getByRole('button', { name: '폴더 연결' }).click()
  await expect(row.getByText('허용됨')).toBeVisible()
  await expect(page.getByText(/자동 동기화|수동 동기화|권한 확인 및 동기화/)).toHaveCount(0)

  await page.evaluate(() => {
    sessionStorage.setItem('folderAccess', 'prompt')
    window.dispatchEvent(new Event('focus'))
  })
  await expect(allow).toBeVisible()
  await page.evaluate(async () => {
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('lectures')
    const file = await folder.getFileHandle('new.md', { create: true })
    const writer = await file.createWritable()
    await writer.write('새 필기')
    await writer.close()
  })
  await allow.click()
  await expect(row.getByText('허용됨')).toBeVisible()
  await expect(allow).toHaveCount(0)
  await page.getByRole('link', { name: '보관함', exact: true }).click()
  await expect(page.getByText('new.md', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: '설정', exact: true }).click()
  await page.getByRole('button', { name: '연결 해제' }).click()
  await expect(row).toHaveCount(0)
  await page.evaluate(async () => {
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('lectures')
    await folder.getFileHandle('detached.md', { create: true })
    window.dispatchEvent(new Event('focus'))
  })
  await page.getByRole('link', { name: '보관함', exact: true }).click()
  await expect(page.getByRole('link', { name: '필기 1' })).toBeVisible()
  await expect(page.getByText('detached.md')).toHaveCount(0)
})

test('변경 이벤트가 없으면 화면 복귀와 주기 확인으로 동기화한다', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'FileSystemObserver', { value: undefined })
    window.showDirectoryPicker = async () =>
      (await navigator.storage.getDirectory()).getDirectoryHandle('lectures', { create: true })
  })
  await page.clock.install()
  await setup(page)
  await page.getByRole('button', { name: /필기 폴더 연결/ }).click()
  await page.getByRole('link', { name: '보관함', exact: true }).click()
  const addNote = (name: string) =>
    page.evaluate(async (name) => {
      const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('lectures')
      const file = await folder.getFileHandle(name, { create: true })
      const writer = await file.createWritable()
      await writer.write(name)
      await writer.close()
    }, name)
  await addNote('focus.md')
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(page.getByText('focus.md', { exact: true })).toBeVisible()
  await addNote('timer.md')
  await page.clock.fastForward(15000)
  await expect(page.getByText('timer.md', { exact: true })).toBeVisible()
  await addNote('manual.md')
  await page.getByRole('button', { name: '동기화', exact: true }).click()
  await expect(page.getByText('manual.md', { exact: true })).toBeVisible()
})
