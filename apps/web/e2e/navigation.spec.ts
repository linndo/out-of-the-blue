// Wege durch die App: Start zeigt alle Gruppen, die Leiste unten und der Kopf
// der Gruppe bleiben auf jeder Seite an ihrem Platz, Einladen geht direkt in
// der Gruppe, das eigene Profil von überall.
import { expect, type Page, test } from '@playwright/test'
import { ui } from '@psst/contract/de'
import { createGroup, navLink, openProfile } from './helpers.ts'

test.use({ viewport: { width: 360, height: 740 } })

async function addPerson(page: Page, name: string) {
  await page.getByRole('button', { name: ui.group.addPerson }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('textbox', { name: ui.common.name }).fill(name)
  await sheet.getByRole('button', { name: ui.group.addPersonSubmit }).click()
  await expect(sheet).toHaveCount(0)
}

const plus = (page: Page) => page.getByRole('button', { name: ui.group.add })

test('Leiste und Kopf bleiben auf jeder Seite an ihrem Platz', async ({ page }) => {
  // Die Sicherheitsregeln der Auslieferung (web.ts) dürfen nirgends etwas sperren.
  const blocked: string[] = []
  await page.exposeFunction('reportBlocked', (rule: string) => blocked.push(rule))
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      const { reportBlocked } = window as unknown as { reportBlocked: (rule: string) => void }
      reportBlocked(`${event.violatedDirective}: ${event.blockedURI}`)
    })
  })

  const invitePath = await createGroup(page, 'Familie Platz', 'Anna')
  const group = new URL(page.url()).pathname
  await addPerson(page, 'Ben')
  await page.getByRole('link', { name: /Ben/ }).click()
  await expect(page).toHaveURL(/\/p\//)
  const person = new URL(page.url()).pathname

  const inGroup = [
    group,
    person,
    `${group}/anlaesse`,
    `${group}/einstellungen`,
    `${group}/papierkorb`,
  ]
  const outside = ['/', '/profil', '/konto', '/neu', '/code', invitePath]

  const box = async (locator: ReturnType<Page['locator']>) => {
    await expect(locator).toBeVisible()
    return locator.boundingBox()
  }
  const bar = () =>
    Promise.all([
      box(navLink(page, ui.nav.home)),
      box(plus(page)),
      box(navLink(page, ui.nav.profile)),
    ])
  const head = () =>
    Promise.all([
      box(page.getByRole('heading', { level: 1 })),
      box(page.getByRole('button', { name: ui.group.invite, exact: true })),
      ...[ui.group.navPeople, ui.group.navOccasions, ui.group.navSettings].map((name) =>
        box(navLink(page, name)),
      ),
    ])

  await page.goto(group)
  const places = { bar: await bar(), head: await head() }
  for (const path of [...inGroup, ...outside]) {
    await page.goto(path)
    expect(await bar(), path).toEqual(places.bar)
    if (inGroup.includes(path)) expect(await head(), path).toEqual(places.head)
    // Nichts ragt bei 360 Pixeln seitlich heraus.
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(360)
  }

  expect(blocked).toEqual([])

  // Von überall führt „Start“ zu den Gruppen.
  await page.goto(person)
  await navLink(page, ui.nav.home).click()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('link', { name: /Familie Platz/ })).toBeVisible()
})

test('Start zeigt alle Gruppen, das Plus geht auch von dort mit drei Tippern', async ({ page }) => {
  await createGroup(page, 'Chor', 'Lina')
  await addPerson(page, 'Paul')
  await createGroup(page, 'Familie', 'Anna')
  await addPerson(page, 'Ben')

  // Die App öffnet auf Start und bleibt dort.
  await page.goto('/')
  await expect(page.getByRole('link', { name: /Chor/ })).toContainText(ui.start.asName('Lina'))
  await expect(page.getByRole('link', { name: /Familie/ })).toContainText(ui.start.asName('Anna'))
  await expect(page).toHaveURL('/')

  await page.evaluate(() => {
    const w = window as unknown as { taps: number }
    w.taps = 0
    document.addEventListener('pointerdown', () => w.taps++, true)
  })
  // Vorgewählt ist die zuletzt benutzte Gruppe.
  const sheet = page.getByRole('dialog')
  await plus(page).click() // 1
  await expect(sheet.getByRole('textbox', { name: ui.capture.textLabel })).toBeFocused()
  await page.keyboard.type('Gelbe Gießkanne')
  await sheet.getByRole('button', { name: 'Ben', exact: true }).click() // 2
  await sheet.getByRole('button', { name: ui.capture.saveFor(['Ben']) }).click() // 3
  await expect(page.getByText(ui.capture.saved(['Ben']))).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { taps: number }).taps)).toBe(3)

  // Andere Gruppe: Der Text bleibt stehen, die Personen wechseln.
  await plus(page).click()
  await page.keyboard.type('Notenständer')
  await sheet.getByRole('button', { name: 'Ben', exact: true }).click()
  await sheet.getByRole('radio', { name: 'Chor' }).click()
  await expect(sheet.getByRole('button', { name: 'Ben', exact: true })).toHaveCount(0)
  await expect(sheet.getByRole('button', { name: ui.capture.chooseFirst })).toBeDisabled()
  await sheet.getByRole('button', { name: 'Paul', exact: true }).click()
  await sheet.getByRole('button', { name: ui.capture.saveFor(['Paul']) }).click()
  await expect(page.getByText(ui.capture.saved(['Paul']))).toBeVisible()
  await page.getByRole('link', { name: /Chor/ }).click()
  await page.getByRole('link', { name: /Paul/ }).click()
  await expect(page.getByRole('link', { name: /Notenständer/ })).toBeVisible()
})

test('Einladen in der Gruppe: Link kopieren, Code erneuern', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const old = await createGroup(page, 'Familie Einladung', 'Anna')
  // Auch auf anderen Seiten der Gruppe, hier bei den Anlässen.
  await navLink(page, ui.group.navOccasions).click()
  await page.getByRole('button', { name: ui.group.invite, exact: true }).click()
  const sheet = page.getByRole('dialog', { name: ui.group.addPersonTitle })
  await sheet.getByRole('button', { name: ui.group.renewCode }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: ui.group.renewCode }).click()
  await expect(page.getByText(ui.group.renewed)).toBeVisible()
  await expect(sheet.getByText(old)).toHaveCount(0)

  await sheet.getByRole('button', { name: ui.group.copyLink }).click()
  await expect(page.getByText(ui.group.copied)).toBeVisible()
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied).toMatch(/\/e\/[A-Z0-9]{10}$/)
  await page.goto(copied)
  await expect(page.getByText(ui.invite.alreadyMember('Anna'))).toBeVisible()
  await page.goto(old)
  await expect(page.getByRole('alert')).toHaveText(ui.invite.notFound)
})

test('Profil: von überall erreichbar, je Gruppe zu ändern', async ({ page }) => {
  await createGroup(page, 'Chor', 'Lina')
  await createGroup(page, 'Familie', 'Anna')

  // Aus der Gruppe heraus geht es um das Profil in dieser Gruppe.
  await page.getByRole('button', { name: `${ui.group.yours}, ${ui.group.yoursClosed}` }).click()
  await expect(page).toHaveURL(/\/profil/)
  const name = page.getByRole('textbox', { name: ui.common.name })
  await expect(name).toHaveValue('Anna')
  await name.fill('Annika')
  await page.getByRole('button', { name: ui.common.save }).click()
  await expect(page.getByText(ui.profile.saved)).toBeVisible()

  await page.getByRole('radio', { name: 'Chor' }).click()
  await expect(name).toHaveValue('Lina')

  await navLink(page, ui.nav.home).click()
  await expect(page.getByRole('link', { name: /Familie/ })).toContainText(ui.start.asName('Annika'))
  await expect(page.getByRole('link', { name: /Chor/ })).toContainText(ui.start.asName('Lina'))
  await openProfile(page)
})

test('Profilwechsel: Eine verspätete Antwort des alten Profils bleibt nicht liegen', async ({
  browser,
}) => {
  const page = await (await browser.newContext({ serviceWorkers: 'block' })).newPage()
  const invitePath = await createGroup(page, 'Familie Wechsel', 'Anna')
  const groupId = page.url().split('/').at(-1) ?? ''
  await addPerson(page, 'Ben')
  await page.goto(`${invitePath}?switch=true`)
  await expect(plus(page)).toBeVisible()

  // Eine Abfrage als Anna ist unterwegs und kommt erst nach dem Wechsel an.
  let release = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  let late = 0
  await page.route(`**/api/groups/${groupId}`, async (route) => {
    if (late > 0) return route.fallback()
    late++
    const response = await route.fetch()
    await held
    await route.fulfill({ response }).catch(() => {})
    late++
  })
  await expect
    .poll(async () => {
      // Wie beim Zurückkehren zur App: Älteres als fünf Sekunden lädt neu.
      await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
      return late
    })
    .toBe(1)

  // Ab hier jede gemerkte Gruppe mitschreiben.
  await page.evaluate(() => {
    const seen: string[] = []
    Object.assign(window, { seen })
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith('psst.group.')) seen.push(JSON.parse(value).me.name)
      set.call(this, key, value)
    }
  })
  await page.getByRole('button', { name: 'Ben' }).click()
  await expect(page).toHaveURL(new RegExp(groupId))
  release()
  await expect.poll(() => late).toBe(2)
  await expect(page.getByRole('link', { name: /Anna/ })).toBeVisible()
  await page.waitForTimeout(500)
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen)
  expect(new Set(seen)).toEqual(new Set(['Ben']))
})

test('Start öffnet auch ohne Netz, das Plus merkt sich den Eintrag', async ({ page }) => {
  await createGroup(page, 'Familie Keller', 'Anna')
  await addPerson(page, 'Ben')
  await page.goto('/')
  await expect(page.getByRole('link', { name: /Familie Keller/ })).toBeVisible()
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await page.context().setOffline(true)
  await page.reload()
  await expect(page.getByRole('link', { name: /Familie Keller/ })).toBeVisible()

  await plus(page).click()
  const sheet = page.getByRole('dialog')
  await page.keyboard.type('Wollsocken')
  await sheet.getByRole('button', { name: 'Ben', exact: true }).click()
  await sheet.getByRole('button', { name: ui.capture.saveFor(['Ben']) }).click()
  await expect(page.getByText(ui.capture.savedOffline(['Ben']))).toBeVisible()

  await page.context().setOffline(false)
  await expect(page.getByText(ui.outbox.arrived(1))).toBeVisible()
})
