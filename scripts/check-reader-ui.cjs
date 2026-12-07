// Run against a served build: node scripts/check-reader-ui.cjs <base URL> [Playwright module path]
const assert = require('node:assert/strict')
const { chromium } = require(process.argv[3] || 'playwright')
const base = process.argv[2]
if (!base) throw new Error('Pass the base URL of the build to check')

async function checkMasthead(page, width) {
  await page.setViewportSize({ width, height: 390 })
  const brand = page.locator('.a-title')
  for (const route of ['why', 'desk', 'plans', 'pilot']) {
    await page.goto(base + '/#/' + route)
    await brand.waitFor()
    await page.evaluate(() => document.fonts.ready)
    const current = page.locator('.a-nav a[aria-current="page"]')
    assert.equal(await current.getAttribute('href'), '#/' + route)
    assert.equal(await page.title(), 'Therapy Start Desk · ' + await current.innerText())
    for (const link of await page.locator('.a-mast a').all()) {
      const rect = await link.boundingBox()
      assert.ok(rect.width >= 44 && rect.height >= 44, 'Masthead touch target')
    }
    const mast = page.locator('.a-mast-in')
    assert.equal(await mast.locator(':scope > *').count(), 2, 'Masthead contains only the brand and navigation')
    assert.doesNotMatch(await mast.innerText(), /store\s*#?\s*\d+|synthetic patients|\b20\d\d\b/i)
    const bounds = await mast.locator('a').evaluateAll(elements =>
      elements.map(el => {
        const range = document.createRange()
        range.selectNodeContents(el)
        const rect = range.getBoundingClientRect()
        return { text: el.textContent, left: rect.left, right: rect.right }
      }))
    assert.equal(bounds.length, 5)
    for (const { text, left, right } of bounds)
      assert.ok(left >= -1 && right <= width + 1, `${width}px ${route}: "${text}" at ${left}..${right}`)
  }
}

async function checkDanaOpening(page, width, height) {
  await page.setViewportSize({ width, height })
  await page.goto(base + '/')
  const request = page.locator('.a-lead').getByRole('link', { name: 'Open Dana’s refill request', exact: true })
  await request.waitFor()
  assert.equal(await request.getAttribute('href'), '#/desk?p=G-301')
  const colors = await request.evaluate(el => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor])
  assert.notEqual(colors[0], colors[1], 'The opening link label is visible on its background')
  const box = await request.boundingBox()
  assert.ok(box.height >= 44 && box.y + box.height <= height)
  await request.focus()
  await page.keyboard.press('Enter')
  await page.waitForURL(/#\/desk\?p=G-301$/)
  const encounter = page.getByRole('article')
  await encounter.waitFor()
  assert.equal(await encounter.getByRole('heading', { level: 1 }).innerText(), 'Ask Dana’s prescriber which dose to fill')
  assert.equal(await page.locator('.a-row').count(), 0, 'The direct encounter shows one patient')
  assert.match(await encounter.locator('.a-stand').innerText(), /2 days of Wegovy left/)
  const statement = encounter.getByRole('link', { name: 'See the employer’s statement' })
  assert.equal(await statement.getAttribute('href'), '#/plans?section=report')
  const mark = encounter.getByRole('button', { name: 'Mark fax as sent' })
  await page.evaluate(() => document.fonts.ready)
  const bounds = await mark.boundingBox()
  assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= height, `Mark fax as sent is visible at entry: ${JSON.stringify(bounds)}`)
  const question = await encounter.locator('.a-ask').innerText()
  await mark.click()
  assert.equal(await encounter.getByRole('heading', { level: 1 }).innerText(), 'Check the prescriber’s reply for Dana')
  const receipt = encounter.getByRole('region', { name: 'Fax handoff' })
  assert.match(await receipt.getByRole('status').innerText(), /estimated runout Nov 26/i)
  assert.match(await receipt.innerText(), /Next-shift pharmacist/)
  assert.match(await receipt.innerText(), /by Nov 25/)
  await receipt.locator('summary').first().click()
  assert.match(await receipt.innerText(), /Nov 24, 2026 · Pharmacist RPh-07/)
  assert.equal(await receipt.locator('dt:text-is("Question sent") + dd').innerText(), question)
  assert.match(await receipt.innerText(), /Chris Malloy, PA, Oak Hollow Clinic/)
  assert.match(await receipt.innerText(), /No counseling or patient response recorded/)
  const enteredAt = await receipt.locator('time').getAttribute('datetime')
  assert.ok(Math.abs(Date.now() - Date.parse(enteredAt)) < 60_000)
  await statement.click()
  await page.getByRole('article', { name: 'Employer service statement' }).waitFor()
  await page.goBack()
  await page.reload()
  await receipt.waitFor()
  assert.equal(await receipt.locator('time').getAttribute('datetime'), enteredAt)
  assert.equal(await mark.count(), 0, 'Reopening does not offer to send a second fax')
  assert.equal(await receipt.count(), 1)
  await encounter.getByRole('link', { name: 'Open the full work list' }).click()
  await page.waitForURL(/#\/desk$/)
  assert.equal(await page.getByRole('button', { name: /Dana Archer/ }).locator('.a-due').innerText(), 'fax sent')
  assert.equal(await page.locator('.a-row').count(), 32)
  await page.getByRole('button', { name: /Dana Archer/ }).click()
  assert.equal(await page.locator('.a-handoff time').getAttribute('datetime'), enteredAt)
}

async function checkFax(page) {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(base + '/')
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Work list' }).click()
  await page.getByRole('button', { name: /Dana Archer/ }).click()
  const detail = page.getByRole('dialog')
  await detail.waitFor()
  for (const media of ['screen', 'print']) {
    await page.emulateMedia({ media })
    assert.match(await detail.innerText(), /synthetic patient/i)
    assert.doesNotMatch(await page.locator('body').innerText(), /\bstore\s*#?\s*\d+\b/i)
    assert.equal(await detail.locator('.a-fax dt:text-is("From") + dd').innerText(), 'Pharmacist, example pharmacy')
    assert.match(await detail.locator('.a-ask').innerText(), /in 2 days/)
  }
  await page.emulateMedia({ media: 'screen' })
  assert.match(await detail.locator('.a-stand').innerText(), /no prescription on file for 0\.5\s*mg/i)
  const supply = await detail.locator('.a-two .a-block').last().innerText()
  await detail.getByRole('button', { name: 'Mark fax as sent' }).click()
  assert.match(await detail.locator('.a-handoff').innerText(), /Prescriber fax logged/)
  await detail.locator('.a-handoff summary').click()
  assert.match(await detail.locator('.a-handoff').innerText(), /last dispensing record shows Oct 29, 0.25 mg for 28 days/)
  assert.match(await detail.locator('.a-handoff').innerText(), /authorization includes 0.5 mg/)
  await detail.getByText('Chart at the time of the fax', { exact: true }).click()
  assert.equal(await detail.locator('.a-two .a-block').last().innerText(), supply)
  await detail.getByRole('button', { name: /Back to work list/ }).click()
  assert.equal(await page.locator('.a-row.on .a-due').innerText(), 'fax sent')
}

async function checkEmployerStatement(page) {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto(base + '/#/plans')
  const openStatement = page.getByRole('link', { name: 'See the employer’s statement', exact: true })
  await openStatement.focus()
  await page.keyboard.press('Enter')
  await page.waitForURL(/#\/plans\?section=report$/)
  const report = page.getByRole('article', { name: 'Employer service statement' })
  await report.waitFor()
  const statementText = await report.innerText()
  assert.match(statementText, /6 member-months × \$30/)
  assert.equal(await report.locator('.statement-total strong').innerText(), '$180')
  assert.equal(await report.locator('.statement-activity .statement-marks i').count(), 9)
  assert.equal(await report.locator('.statement-billing .statement-marks i').count(), 6)
  assert.match(statementText, /2 requests await a prescriber reply/)
  const audit = report.locator('summary')
  await audit.focus()
  await page.keyboard.press('Enter')
  assert.match(await report.locator('details[open]').innerText(), /8 roster entries − 1 unenrolled − 1 past month 3 = 6 billable member-months/)
  assert.equal(await report.locator('a[href*="desk"]').count(), 0)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.reload()
  await report.waitFor()
  assert.equal(await report.innerText(), statementText)
  await page.goBack()
  await openStatement.waitFor()
  assert.equal(await page.getByRole('slider').count(), 1)
}

async function checkTooltipBox(tip) {
  const box = await tip.evaluate(el => {
    const r = el.getBoundingClientRect()
    const range = document.createRange()
    range.selectNodeContents(el)
    const t = range.getBoundingClientRect()
    const mastBottom = document.querySelector('.a-mast').getBoundingClientRect().bottom
    return {
      text: el.textContent,
      radius: getComputedStyle(el).borderRadius,
      textInsets: [t.left - r.left, t.top - r.top, r.right - t.right, r.bottom - t.bottom],
      viewportInsets: [r.left, r.top - mastBottom, innerWidth - r.right, innerHeight - r.bottom],
    }
  })
  assert.equal(box.radius, '4px', 'All four tooltip corners must compute to 4px')
  assert.ok([...box.textInsets, ...box.viewportInsets].every(inset => inset >= -1), JSON.stringify(box))
  return box.text
}

async function checkChartNotes(page) {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto(base + '/#/why')
  const figure = page.locator('.a-fig.wide')
  assert.deepEqual(await figure.locator('dt').allTextContents(), ['Today (Nov 24)', 'Next fill'])
  assert.match(await figure.locator('dd').last().innerText(), /call or fax may be due earlier/)
  const summary = figure.locator('summary')
  await summary.focus()
  await page.keyboard.press('Enter')
  const workItems = figure.locator('details[open]').getByRole('link')
  assert.equal(await workItems.count(), 22)
  await page.keyboard.press('Tab')
  assert.ok(await workItems.first().evaluate(el => el === document.activeElement))
  const key = page.getByRole('list', { name: 'Visibility key' })
  assert.equal(await key.getByRole('listitem').count(), 3)
  assert.match(await page.locator('.a-visibility figcaption p').innerText(), /Visibility was not measured/)
  const footer = page.getByRole('contentinfo')
  assert.match(await footer.innerText(), /only public or synthetic data/)
  const pilotLink = footer.getByRole('link', { name: 'See the pilot design' })
  assert.equal(await pilotLink.getAttribute('href'), '#/pilot')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await pilotLink.focus()
  await page.keyboard.press('Enter')
  await page.waitForURL(/#\/pilot$/)
}

async function checkTimeline(page) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(base + '/#/why')
  await page.evaluate(() => document.fonts.ready)
  const plot = page.locator('.a-strip')
  await plot.scrollIntoViewIfNeeded()
  const links = plot.getByRole('link')
  assert.equal(await links.count(), 22, 'Every plotted patient has a keyboard-operable link')
  const tip = page.getByRole('tooltip')
  const dates = []
  for (const link of await links.all()) {
    await link.locator('circle').hover()
    await tip.waitFor()
    await page.waitForFunction(() => {
      const tip = document.querySelector('[role="tooltip"]')
      return tip && document.querySelector('.a-strip a:hover')?.getAttribute('aria-describedby') === tip.id
    })
    dates.push(await checkTooltipBox(tip))
  }
  assert.equal(new Set(dates).size, 22)
  assert.ok(dates.some(text => text.includes('Hana Calloway') && text.includes('Next fill Nov 29. Fax prescriber today (Nov 24).')))
  assert.ok(dates.some(text => text.includes('Hector Iqbal') && text.includes('Next fill Dec 15. Fax prescriber by Dec 12.')))
  await page.keyboard.press('Escape')
  await tip.waitFor({ state: 'hidden' })
  await page.mouse.move(1,1)
  await links.first().focus()
  await tip.waitFor()
  assert.equal(await links.first().getAttribute('aria-describedby'), await tip.getAttribute('id'))
  await page.keyboard.press('Tab')
  assert.ok(await links.nth(1).evaluate(el => el === document.activeElement && el.matches(':focus-visible')))
  assert.equal(await links.nth(1).getAttribute('aria-describedby'), await tip.getAttribute('id'))
  await checkTooltipBox(tip)
  await page.keyboard.press('Escape')
  await tip.waitFor({ state: 'hidden' })
  await page.keyboard.press('Enter')
  await page.waitForURL(/#\/desk\?p=/)
}

;(async () => {
  const browser = await chromium.launch()
  const failures = []
  try {
    for (const [name, run] of [
      ...[320,390,430,760,761,768,844,1024,1440].map(w => [`Masthead at ${w}px`, page => checkMasthead(page,w)]),
      ...[[1440,900],[430,932],[390,844]].map(([w,h]) => [`One-click Dana encounter at ${w}px`, page => checkDanaOpening(page,w,h)]),
      ['Synthetic fax in screen and print', checkFax],
      ['Employer statement and roster reconciliation', checkEmployerStatement],
      ['Timeline hover and keyboard', checkTimeline],
      ['Narrow chart notes and dated work items', checkChartNotes],
    ]) {
      const page = await browser.newPage({ reducedMotion: 'reduce' })
      page.setDefaultTimeout(5000)
      try { await run(page); console.log('PASS', name) }
      catch (error) { failures.push(name); console.error('FAIL', name, error.message) }
      finally { await page.close() }
    }
  } finally { await browser.close() }
  assert.deepEqual(failures, [])
})().catch(error => { console.error(error.message); process.exitCode = 1 })
