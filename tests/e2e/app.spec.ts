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
  await expect(page.getByRole('button', { name: '보관함으로 돌아가기' })).toHaveCount(0)
  await confirmKey(page)
  await page.getByRole('link', { name: '보관함', exact: true }).click()
}
async function confirmKey(page: Page) {
  await page.getByLabel('Gemini API 키', { exact: true }).fill(key)
  await page.getByRole('button', { name: '키 확인' }).click()
  await page.getByRole('button', { name: '키 삭제' }).waitFor()
}
async function upload(page: Page) {
  await page.locator('input[accept*=".md"]').setInputFiles('tests/fixtures/lecture.md')
  await expect(page.getByText('lecture.md', { exact: true })).toBeVisible()
}
async function fits(page: Page) {
  const shortControls = await page
    .locator('button, .button, input, select, textarea, summary')
    .evaluateAll((nodes) =>
      nodes
        .filter(
          (node) =>
            node.getClientRects().length &&
            node instanceof HTMLElement &&
            node.offsetHeight < (node.matches('button.chip') ? 36 : 48),
        )
        .map((node) => [node.outerHTML.slice(0, 100), node.getBoundingClientRect().height]),
    )
  expect(shortControls).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
}

test('학습 전 성과 요약과 달력을 화면 너비에 맞게 표시한다', async ({ page }) => {
  await page.goto('./')
  const nav = page.getByRole('navigation', { name: '주 메뉴' })
  const achievements = nav.getByRole('link', { name: '성과' })
  const chart = page.getByRole('list', { name: '날짜별 복습 횟수' })
  await expect(chart.getByRole('listitem')).toHaveCount(7)
  await expect(chart.locator('[aria-current="date"]')).toContainText('0회 복습')
  await expect(page.getByText(/API 사용량|토큰|유료 요율/)).toHaveCount(0)
  await page.getByRole('link', { name: '성과', exact: true }).click()
  await expect(page.getByText('첫 학습을 시작해 보세요')).toBeVisible()
  const prev = page.getByRole('button', { name: '이전 달' })
  const next = page.getByRole('button', { name: '다음 달' })
  const title = page.getByRole('button', { name: /^\d{4}년 \d{2}월$/ })
  await expect(title).toBeVisible()
  const initial = await title.innerText()
  await prev.click()
  await expect(title).not.toHaveText(initial)
  await next.click()
  await expect(title).toHaveText(initial)
  await next.click()
  await expect(title).not.toHaveText(initial)
  await prev.click()
  await page.setViewportSize({ width: 320, height: 800 })
  await title.click()
  await fits(page)
  const selectedYear = Number(initial.slice(0, 4))
  await page.getByRole('button', { name: selectedYear - 1 + '년', exact: true }).click()
  await page.getByRole('button', { name: '12월', exact: true }).click()
  await expect(title).toHaveText(selectedYear - 1 + '년 12월')
  await next.click()
  await expect(title).toHaveText(selectedYear + '년 01월')
  await expect(page.locator('.calendar time').first()).toHaveAttribute('datetime', selectedYear + '-01-01')
  for (const width of [360, 412, 768, 1440]) {
    await page.setViewportSize({ width, height: 820 })
    await nav.getByRole('link', { name: '홈' }).click()
    await achievements.click()
    await expect(achievements).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('heading', { name: '학습 성과' })).toBeVisible()
    for (const link of await nav.getByRole('link').all())
      await expect(link).toBeInViewport({ ratio: 1 })
    await fits(page)
  }
})

test('보관함 필기 개별 선택과 전체 선택', async ({ page }) => {
  await setup(page)
  await page.locator('input[accept*=".md"]').setInputFiles(
    ['첫 필기.md', '긴 이름의 한국사 강의 필기 자료.md', '빈 필기.md'].map((name) => ({
      name,
      mimeType: 'text/markdown',
      buffer: Buffer.from(name === '빈 필기.md' ? '' : name + generated.evidence),
    })),
  )
  const ready = page.getByRole('region', { name: '생성 대상' })
  const all = ready.getByRole('checkbox', { name: /선택됨|전체 선택/ })
  await expect(page.getByRole('region', { name: '확인 필요' })).toContainText('빈 필기.md')
  await expect(ready.getByRole('checkbox')).toHaveCount(3)
  const notes = ready.locator('.entry')
  await expect(notes.first()).toHaveCSS('border-top-width', '0px')
  await expect(notes.last()).toHaveCSS('border-top-width', '1px')
  await expect(notes.last()).toHaveCSS('border-bottom-width', '0px')
  const first = page.getByRole('checkbox', { name: '첫 필기.md 선택' })
  await expect(all).toBeChecked()
  await expect(page.getByRole('button', { name: '카드 생성' })).toHaveCSS('border-top-width', '0px')
  await first.uncheck()
  await expect(all).toBeChecked({ indeterminate: true })
  await expect(all).toHaveAccessibleName('1 / 2개 선택됨')
  const chips = page.getByRole('group', { name: '필기 상태' })
  const chipButtons = chips.getByRole('button')
  await expect(chipButtons).toHaveCount(4)
  for (const chip of await chipButtons.all()) {
    await expect(chip).toHaveCSS('height', '36px')
    await expect(chip).toHaveCSS('border-radius', '8px')
  }
  const choose = (name: string) => chips.getByRole('button', { name }).click()
  await choose('미생성')
  await expect(page.getByText('빈 필기.md')).toHaveCount(0)
  await choose('생성 완료')
  await expect(page.getByText('이 상태에 해당하는 필기가 없어요', { exact: true })).toBeVisible()
  await choose('확인 필요')
  await expect(page.getByText('빈 필기.md')).toBeVisible()
  await expect(page.getByRole('button', { name: '카드 생성' })).toHaveCount(0)
  await choose('전체')
  await expect(all).toBeChecked({ indeterminate: true })
  for (const width of [320, 360, 412, 768, 1440]) {
    await page.setViewportSize({ width, height: 850 })
    await fits(page)
    const tops = await chips
      .getByRole('button')
      .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().top))
    expect(new Set(tops).size).toBe(1)
    const boxes = page.getByRole('group', { name: '필기 목록' }).locator('.box, .note-icon')
    await expect(boxes).toHaveCount(4)
    const positions = await boxes.evaluateAll((nodes) =>
      nodes.map((node) => {
        const { left, width } = node.getBoundingClientRect()
        return left + width / 2
      }),
    )
    expect(new Set(positions).size).toBe(1)
  }
  await all.press('Space')
  await expect(first).toBeChecked()
  await all.uncheck()
  await expect(all).toHaveAccessibleName('전체 선택')
  await expect(ready.getByRole('button', { name: '카드 생성' })).toHaveCount(0)
  await first.check()
  await expect(ready.getByRole('button', { name: '카드 생성' })).toBeVisible()
  await first.uncheck()
  await expect(first).not.toBeChecked()
})

test('카드 범위는 방향키로 변경하고 선택한 항목의 테두리와 배경을 강조한다', async ({ page }) => {
  await page.goto('./#/study-room')
  const group = page.getByRole('group', { name: '학습할 카드' })
  const today = group.getByRole('radio', { name: '오늘의 학습' })
  const all = group.getByRole('radio', { name: '전체 카드' })
  await expect(today).toBeChecked()
  await expect(today).toHaveCSS('opacity', '0')
  await today.press('ArrowDown')
  await expect(all).toBeChecked()
  await expect(all).toBeFocused()
  for (const prop of ['border-color', 'background-color']) {
    await expect
      .poll(() =>
        group.locator('label').evaluateAll((labels, key) => {
          const colors = labels.map((label) => getComputedStyle(label).getPropertyValue(key))
          return colors[1] !== colors[0] && colors[0] === colors[2] && colors[2] === colors[3]
        }, prop),
      )
      .toBe(true)
  }
})

test('기존 공부방 북마크를 새 주소로 연결한다', async ({ page }) => {
  await page.goto('./#/review')
  await expect(page).toHaveURL(/#\/study-room$/)
  await page.goto('./#/review/general')
  await expect(page).toHaveURL(/#\/study-room\/general$/)
  await expect(page.getByRole('heading', { name: '일반 학습' })).toBeVisible()
  await page.getByRole('button', { name: '공부방으로' }).click()
  await expect(page).toHaveURL(/#\/study-room$/)
})

test('공부방과 주요 화면에서 좁은 너비에도 아이콘 크기를 유지한다', async ({ page }) => {
  await page.goto('./#/study-room')
  await expect(page).toHaveTitle('공부방 | Recall')
  await expect(page.getByRole('link', { name: '공부방', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  for (const [path, heading] of [
    ['study-room', '공부방'],
    ['', '오늘의 학습'],
    ['library', '보관함'],
    ['achievements', '학습 성과'],
    ['settings', '설정'],
    ['study-room/general', '일반 학습'],
  ] as const) {
    await page.goto('./#/' + path)
    await expect(page.locator('.page-head > h2')).toHaveText(heading)
    await expect(page.locator('h1')).toHaveText(['Recall'])
    await expect(page.getByRole('heading', { level: 1, name: 'Recall' })).toBeVisible()
    if (path === 'settings') {
      await expect(page.getByRole('heading', { level: 3, name: '학습 계획' })).toBeVisible()
    }
    const icons = page.locator('main .lucide:visible, nav .lucide:visible')
    const sizes = () =>
      icons.evaluateAll((nodes) =>
        nodes.map((node) => {
          const { width, height } = node.getBoundingClientRect()
          return [width, height]
        }),
      )
    await page.setViewportSize({ width: 1280, height: 850 })
    const desktop = await sizes()
    expect(desktop.length).toBeGreaterThanOrEqual(5)
    for (const width of [320, 395]) {
      await page.setViewportSize({ width, height: 850 })
      await fits(page)
      expect(await sizes()).toEqual(desktop)
      if (path === 'study-room') {
        const modes = page.getByRole('group', { name: '학습 방법' })
        await expect(modes.locator('svg')).toHaveCount(2)
        await expect(modes.locator('svg').first()).toHaveCSS('width', '24px')
        await expect(page.getByRole('button', { name: '학습 시작' }).locator('svg')).toHaveCSS(
          'width',
          '20px',
        )
      }
      if (path === 'library') {
        const action = page.getByRole('button', { name: '필기 가져오기' })
        await expect(action).toHaveCSS('position', 'fixed')
        const rect = await action.boundingBox()
        expect(rect!.y + rect!.height).toBeLessThan((await page.locator('nav').boundingBox())!.y)
      }
    }
  }
})

test('직접 접근, 뒤로/앞으로 이동, 작은 화면, 테마와 새로고침', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await setup(page)
  await page.getByRole('link', { name: '설정', exact: true }).click()
  await page.getByRole('button', { name: '다크', exact: true }).click()
  await page.getByRole('link', { name: '홈', exact: true }).click()
  await expect(page.locator('html')).toHaveClass('dark')
  await page.getByRole('link', { name: '공부방', exact: true }).click()
  await expect(page.getByRole('heading', { name: '공부방', exact: true })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('heading', { name: '오늘의 학습' })).toBeVisible()
  await page.goForward()
  await expect(page.getByRole('group', { name: '학습 방법' }).getByRole('radio')).toHaveCount(2)
  await expect(page.getByRole('group', { name: '학습할 카드' }).getByRole('radio')).toHaveCount(4)
  await page.getByRole('button', { name: '학습 시작' }).click()
  await expect(page.getByText('복습 카드를 만들어 보세요')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('group', { name: '학습 방법' })).toBeVisible()
  await page.getByRole('radio', { name: '직접 입력' }).check()
  await page.getByRole('button', { name: '학습 시작' }).click()
  await page.getByRole('button', { name: '공부방으로' }).click()
  await expect(page.getByRole('group', { name: '학습 방법' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('heading', { name: '오늘의 학습' })).toBeVisible()
  for (const route of ['library', 'settings', 'study-room', '', 'bad']) {
    await page.goto('./#/' + route)
    await page.reload()
    await page.locator('.page-head > h2').waitFor()
    await expect(page.locator('html')).toHaveClass('dark')
    for (const width of [360, 412, 768, 1440]) {
      await page.setViewportSize({ width, height: 850 })
      await fits(page)
    }
  }
  await expect(page.getByRole('heading', { name: '오늘의 학습' })).toBeVisible()
  expect(errors).toEqual([])
})

test('모바일 카드 필터는 적용할 때만 반영하고 검색어를 유지한다', async ({ page, context }) => {
  await context.route('https://generativelanguage.googleapis.com/**', (r) =>
    r.fulfill({
      json: response([generated, { ...generated, question: '근거 확인?', evidence: '없는 근거' }]),
    }),
  )
  await setup(page)
  await upload(page)
  await keyEntry(page)
  await page.getByRole('button', { name: '카드 생성' }).click()
  await page.getByText('생성 완료 / 카드 2장').waitFor()
  await page.setViewportSize({ width: 320, height: 600 })
  await page.getByRole('link', { name: '카드 2' }).click()
  const search = page.getByRole('searchbox', { name: '카드 검색' })
  const trigger = page.getByRole('button', { name: '필터 열기' })
  const dialog = page.getByRole('dialog', { name: '카드 필터' })
  const status = page.getByLabel('카드 상태')
  const apply = dialog.getByRole('button', { name: '적용' })
  const count = (n: number) => page.getByText('카드 ' + n + '장', { exact: true })
  await expect(count(2)).toBeVisible()
  const rows = page.locator('main .entry')
  await expect(rows.last()).toHaveCSS('border-top-width', '1px')
  await expect(rows.last()).toHaveCSS('border-bottom-width', '0px')
  await expect(status).toBeHidden()
  await fits(page)
  await trigger.click()
  await expect(dialog.getByRole('combobox')).toHaveCount(4)
  await status.selectOption('check')
  await expect(count(2)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await trigger.click()
  await expect(status).toHaveValue('active')
  await status.selectOption('check')
  await apply.click()
  await expect(count(1)).toBeVisible()
  await expect(rows).toHaveCount(1)
  await expect(rows).toHaveCSS('border-top-width', '0px')
  await expect(rows).toHaveCSS('border-bottom-width', '0px')
  await search.fill('세운')
  await expect(count(0)).toBeVisible()
  await trigger.click()
  await dialog.getByRole('button', { name: '필터 초기화' }).click()
  await expect(count(0)).toBeVisible()
  await apply.click()
  await expect(search).toHaveValue('세운')
  await expect(count(1)).toBeVisible()
  await search.clear()
  await expect(count(2)).toBeVisible()
  await trigger.click()
  await status.selectOption('archive')
  await page.setViewportSize({ width: 820, height: 800 })
  await expect(dialog).toHaveCount(0)
  await expect(trigger).toHaveCount(0)
  await expect(status).toBeVisible()
  await expect(status).toHaveValue('active')
  await fits(page)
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
  await page.getByRole('button', { name: '카드 생성' }).click()
  const toast = page.getByRole('alert')
  await expect(toast).toContainText('Gemini API 키')
  await toast.getByRole('link', { name: '설정으로' }).click()
  await expect(page).toHaveURL(/settings\?section=ai$/)
  await expect(page.getByLabel('Gemini API 키', { exact: true })).toBeVisible()
  await expect(toast).toHaveCount(0)
  expect(requests).toHaveLength(0)
  const back = page.getByRole('button', { name: '보관함으로 돌아가기' })
  await expect(back).toBeInViewport()
  await confirmKey(page)
  await back.click()
  await expect(page).toHaveURL(/\/library$/)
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
  await expect(
    page.getByText('오프라인에서도 기존 카드를 복습할 수 있어요', { exact: true }),
  ).toBeVisible()
  const offlinePage = await page.reload()
  expect(offlinePage?.fromServiceWorker()).toBe(true)
  await expect(page.getByText('근거 확인?')).toBeVisible()
  await page.getByRole('link', { name: '공부방', exact: true }).click()
  await page.getByRole('button', { name: '학습 시작' }).click()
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
  await expect(page.getByText('연속 1일째 학습 중이에요')).toBeVisible()
  await page.getByRole('link', { name: '홈', exact: true }).click()
  await expect(page.getByText('연속 1일째 학습 중이에요')).toBeVisible()
  await expect(page.getByText('다음 복습은 3일 뒤예요', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: '집중 암기 연습하기' })).toHaveAttribute(
    'href',
    /study-room\/focus$/,
  )
  await page.getByRole('link', { name: '성과', exact: true }).click()
  await expect(page.getByRole('heading', { name: '학습 성과' })).toBeVisible()
  await expect(page.getByText('1일 연속 학습 중')).toBeVisible()
  const week = page.getByRole('list', { name: '이번 주 학습 기록' })
  await expect(week.getByRole('listitem')).toHaveCount(7)
  await expect(week.locator('[aria-current="date"]')).toContainText('1회 학습')
  await expect(page.getByText('최장 연속 학습')).toBeVisible()
  await expect(page.getByText('전체 1장 중 0장 남음')).toBeVisible()
  await expect(page.getByText('100%', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('heading', { name: '시대별 진도' })).toBeVisible()
  await expect(page.getByText(/^첫 학습 \d{4}/)).toBeVisible()
  await expect(page.getByText(/API 사용량|토큰|유료 요율/)).toHaveCount(0)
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
  await expect(page.getByText('데이터를 초기화했어요')).toBeVisible()
  await page.locator('input[accept*=".json"]').setInputFiles(file)
  await expect(page.getByText(/평가 기록 2건/)).toBeVisible()
  await page.getByRole('button', { name: '전체 교체' }).click()
  await expect(page.getByText('백업을 복원했어요')).toBeVisible()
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
  await expect(page.getByText('2 / 2개 선택됨')).toBeVisible()
  await keyEntry(page)
  await page.getByRole('button', { name: '카드 생성' }).click()
  await expect(page.getByRole('alert')).toContainText('503')
  await expect(page.getByText('생성 완료 / 카드 1장')).toBeVisible()
  const doneGroup = page.getByRole('region', { name: '생성 완료' })
  await expect(doneGroup).toContainText('0.md')
  await expect(doneGroup.getByRole('checkbox')).toHaveCount(0)
  await expect(page.getByRole('region', { name: '생성 대상' })).toContainText('1.md')
  await expect(page.getByText(/2개 구간 중 1개 완료\) .* 카드 0장/)).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: '이어서 생성' }).click()
  await expect(page.getByRole('alert').getByRole('link', { name: '설정으로' })).toBeVisible()
  await page.getByRole('button', { name: '메시지 닫기' }).click()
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
  await expect(page.locator('.generation [role="status"]')).toHaveText('카드 생성 중한국사.md')
  const progress = page.getByRole('progressbar', { name: '카드 생성 진행률' })
  await expect(progress).toHaveAttribute('aria-valuenow', '0')
  await expect(progress).toHaveAttribute('aria-valuemax', '1')
  await expect(progress).toHaveCSS('animation-name', 'none')
  await expect(page.getByRole('button', { name: '카드 생성 중' })).toBeDisabled()
  await expect(page.getByRole('button', { name: '중단', exact: true })).toBeEnabled()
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

test('학습 방법과 카드 범위를 조합하고 평가를 취소한다', async ({ page, context }) => {
  await context.route('https://generativelanguage.googleapis.com/**', (r) =>
    r.fulfill({ json: response() }),
  )
  await setup(page)
  await upload(page)
  await keyEntry(page)
  await page.getByRole('button', { name: '카드 생성' }).click()
  await expect(page.getByText('생성 완료 / 카드 1장')).toBeVisible()
  await page.goto('./#/study-room')
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  const input = page.getByLabel('내 답', { exact: true })
  const done = page.getByText('1장 학습을 마쳤어요')
  const choose = (name: string) => page.getByRole('radio', { name, exact: true }).check()
  await expect(page.getByText(generated.question)).toHaveCount(0)
  await choose('직접 입력')
  await click('학습 시작')
  await expect(input).toBeVisible()
  await click('학습 중단')
  await choose('전체 카드')
  await choose('카드 뒤집기')
  await click('학습 시작')
  await expect(input).toHaveCount(0)
  await expect(page.getByText(generated.question)).toBeVisible()
  await click('학습 중단')
  await choose('직접 입력')
  await expect(page.getByRole('radio', { name: '전체 카드' })).toBeChecked()
  await click('학습 시작')
  await expect(page).toHaveURL(/#\/study-room\/focus$/)
  await expect(page.getByRole('group', { name: '학습 방법' })).toHaveCount(0)
  await page.goBack()
  await expect(page.getByRole('group', { name: '학습 방법' })).toBeVisible()
  await page.goForward()
  await expect(input).toBeVisible()
  await page.setViewportSize({ width: 360, height: 800 })
  await fits(page)
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: '정답 확인' })).toBeDisabled()
  await input.fill('주 몽')
  await input.press('Enter')
  await expect(page.getByText('정답과 일치해요', { exact: true })).toBeVisible()
  await page.keyboard.press('1')
  await expect(done).toBeVisible()
  await click('공부방으로')
  await choose('취약점 복습')
  await click('학습 시작')
  await expect(input).toHaveValue('')
  await click('모르겠어요')
  await page.keyboard.press('3')
  await expect(done).toBeVisible()
  await click('평가 취소')
  await expect(input).toHaveValue('')
  await click('학습 중단')
  await choose('오늘의 학습')
  await choose('카드 뒤집기')
  await click('학습 시작')
  await page.getByText(generated.question).click()
  await page.keyboard.press('4')
  await expect(done).toBeVisible()
  await click('공부방으로')
  await choose('장기기억 점검')
  await choose('직접 입력')
  await click('학습 시작')
  await expect(page.getByText('지금 장기기억을 점검할 카드가 없어요')).toBeVisible()
  await page.clock.setFixedTime(new Date(Date.now() + 7 * 86400000))
  await page.reload()
  await expect(page.locator('.page-head > h2')).toHaveText('장기기억 점검')
  await input.fill('온조')
  await click('정답 확인')
  await expect(page.getByText('온조', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: generated.answer })).toBeVisible()
  await page.keyboard.press('1')
  await expect(done).toBeVisible()
  await expect(page.getByText(/^다음 복습 10분 뒤$/)).toBeVisible()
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
  await page.goto('./#/study-room/general')
  const other = await context.newPage()
  await other.goto('./#/study-room/general')
  for (const tab of [page, other]) await tab.getByText(generated.question).click()
  await page.keyboard.press('4')
  await expect(page.getByText('1장 학습을 마쳤어요')).toBeVisible()
  await other.keyboard.press('1')
  await expect(other.getByRole('alert')).toContainText('데이터가 바뀌었어요')
  await other.reload()
  await expect(other.getByText('연속 1일째 학습 중이에요')).toBeVisible()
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

test.describe('브라우저 시간대', () => {
  test.use({ timezoneId: 'America/Los_Angeles' })
  test('현지 날짜로 오늘을 표시한다', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-30T02:00:00Z'))
    await page.goto('./')
    await expect(page.locator('time.date')).toHaveAttribute('datetime', '2026-12-29')
    await expect(page.locator('time.date')).toContainText('12월 29일')
  })
})

test('시험일과 캘린더 종료일 선택', async ({ page }) => {
  await setup(page)
  await page.getByRole('link', { name: '설정', exact: true }).click()
  const exam = page.getByLabel('시험일', { exact: true })
  await exam.fill('2028-01-31')
  await page.getByRole('button', { name: '시험일 달력 열기' }).click()
  const calendar = page.getByRole('dialog')
  await expect(calendar.getByRole('button', { name: /31일/ })).toBeFocused()
  await expect
    .poll(async () => {
      const box = await calendar.boundingBox()
      return box && Math.round(box.y + box.height)
    })
    .toBe(page.viewportSize()!.height)
  await page.keyboard.press('PageDown')
  await expect(calendar.getByRole('button', { name: /29일/ })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(exam).toHaveValue('2028-02-29')
  await page.getByRole('button', { name: '시험일 달력 열기' }).click()
  await calendar.getByRole('button', { name: '2028년 02월', exact: true }).click()
  await calendar.getByRole('button', { name: '이전 12년' }).click()
  await calendar.getByRole('button', { name: '2019년', exact: true }).click()
  await calendar.getByRole('button', { name: '2월', exact: true }).click()
  await expect(exam).toHaveValue('2028-02-29')
  await expect(calendar.getByRole('button', { name: /28일/ })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(exam).toHaveValue('2019-02-28')
  await expect(calendar).toBeHidden()
  await page.setViewportSize({ width: 360, height: 850 })
  await expect(page.getByText('시간대', { exact: true })).toHaveCount(0)
  await fits(page)
  const until = page.getByLabel('캘린더 종료일', { exact: true })
  await until.fill('')
  await page.getByRole('button', { name: '캘린더 종료일 달력 열기' }).click()
  await expect(calendar.getByRole('button', { name: '이전 달' })).toBeDisabled()
  const heading = calendar.getByRole('button', { name: /^\d{4}년 \d{2}월$/ })
  const current = await heading.innerText()
  const year = Number(current.slice(0, 4))
  await heading.click()
  await expect(calendar.getByRole('button', { name: year - 1 + '년', exact: true })).toBeDisabled()
  await calendar.getByRole('button', { name: year + '년', exact: true }).click()
  const currentMonth = Number(current.slice(6, 8))
  if (currentMonth > 1)
    await expect(calendar.getByRole('button', { name: '1월', exact: true })).toBeDisabled()
  await calendar.getByRole('button', { name: currentMonth + '월', exact: true }).click()
  await expect(heading).toHaveText(current)
  await page.keyboard.press('Escape')
  await expect(calendar).toBeHidden()
  await fits(page)
})

test('알림 시각 바텀시트에서 취소하거나 시간을 저장한다', async ({ page }) => {
  await setup(page)
  await page.setViewportSize({ width: 360, height: 800 })
  await page.getByRole('link', { name: '설정', exact: true }).click()
  const trigger = page.getByRole('button', { name: /알림 시각/ })
  await trigger.click()
  const sheet = page.getByRole('dialog', { name: '알림 시각' })
  await sheet.getByRole('radio', { name: '7시', exact: true }).check()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await expect(trigger).toHaveText('20:00')
  await trigger.click()
  await sheet.getByRole('radio', { name: '7시', exact: true }).check()
  await sheet.getByRole('radio', { name: '35분', exact: true }).check()
  await expect(sheet.getByText('07:35')).toBeVisible()
  await sheet.getByRole('button', { name: '시간 저장' }).click()
  await expect(trigger).toHaveText('07:35')
  await expect(page.getByText('설정을 저장했어요')).toHaveCount(0)
  await page.reload()
  await expect(trigger).toHaveText('07:35')
})

test('설정 저장, ICS 다운로드 및 손상된 백업 차단', async ({ page }) => {
  await setup(page)
  await upload(page)
  await page.getByRole('link', { name: '설정', exact: true }).click()
  await page.getByLabel('하루 신규 카드').fill('9')
  await page.getByLabel('목표 기억 유지율').fill('92')
  await page.getByRole('button', { name: '학습 계획 저장' }).click()
  await expect(page.getByText('설정을 저장했어요')).toHaveCount(0)
  await page.reload()
  await expect(page.getByLabel('하루 신규 카드')).toHaveValue('9')
  await expect(page.getByLabel('목표 기억 유지율')).toHaveValue('92')
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  await page.getByLabel('캘린더 종료일', { exact: true }).fill(tomorrow)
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
  await expect(page.getByText('3 / 3개 선택됨')).toBeVisible()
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
  const sync = page.getByRole('button', { name: '동기화', exact: true })
  await expect(sync).toHaveText('')
  await sync.click()
  await expect(page.getByText('manual.md', { exact: true })).toBeVisible()
})
