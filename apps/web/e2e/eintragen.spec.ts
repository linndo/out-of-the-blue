// Abnahme Etappe 2: Eintragen mit drei Tippern, Einträge ohne Empfang kommen
// genau einmal an, Foto, „Schon notiert“ und das Symbol auf dem Startbildschirm.

import { type Browser, expect, type Page, test, webkit } from '@playwright/test'
import type { MemberIdeas } from '@psst/contract'
import { ui } from '@psst/contract/de'
import { createGroup, device, joinInNewContext } from './helpers.ts'

type Setup = { anna: Page; benId: string; groupPath: string }

/** Anna gründet eine Gruppe, Ben tritt bei; Anna sieht Ben. */
async function setup(browser: Browser, options: { serviceWorkers?: 'allow' | 'block' } = {}) {
  const context = await browser.newContext(options)
  const anna = await context.newPage()
  const invitePath = await createGroup(anna, 'Familie Test', 'Anna')
  const groupPath = new URL(anna.url()).pathname
  const ben = await joinInNewContext(browser, invitePath, 'Ben')
  await ben.context().close()
  await anna.reload()
  await anna.getByRole('link', { name: /Ben/ }).click()
  const benId = /\/p\/([0-9a-f-]{36})/.exec(anna.url())?.[1] ?? ''
  await anna.goto(groupPath)
  return { anna, benId, groupPath } satisfies Setup
}

/** Ideen für Ben aus Sicht des Backends, mit der Sitzung des Browsers. */
async function titlesFor(page: Page, memberId: string): Promise<string[]> {
  const res = await page.request.get(`/api/members/${memberId}/ideas`)
  expect(res.status()).toBe(200)
  const data = (await res.json()) as MemberIdeas
  return [...data.preferences, ...data.ideas, ...data.given].map((i) => i.title)
}

const count = (titles: string[], title: string) => titles.filter((t) => t === title).length

test('drei Tipper plus Text reichen', async ({ browser }) => {
  const { anna, benId } = await setup(browser)

  // Jeder Tipper (Maus, Finger, Stift) wird mitgezählt.
  await anna.evaluate(() => {
    const w = window as unknown as { taps: number }
    w.taps = 0
    document.addEventListener('pointerdown', () => w.taps++, true)
  })

  await anna.getByRole('button', { name: ui.group.add }).click() // 1
  const sheet = anna.getByRole('dialog')
  const text = sheet.getByRole('textbox', { name: ui.capture.textLabel })
  await expect(text).toBeFocused()
  await anna.keyboard.type('Blaue Teekanne')
  await sheet.getByRole('button', { name: 'Ben', exact: true }).click() // 2
  await sheet.getByRole('button', { name: ui.capture.saveFor(['Ben']) }).click() // 3
  await expect(anna.getByText(ui.capture.saved(['Ben']))).toBeVisible()

  expect(await anna.evaluate(() => (window as unknown as { taps: number }).taps)).toBe(3)
  expect(count(await titlesFor(anna, benId), 'Blaue Teekanne')).toBe(1)

  // „Schon notiert für Ben“ beim nächsten Eintrag.
  await anna.getByRole('button', { name: ui.group.add }).click()
  await anna.keyboard.type('Teekan')
  await sheet.getByRole('button', { name: 'Ben', exact: true }).click()
  const noted = sheet.getByRole('region', { name: ui.capture.alreadyNoted(['Ben']) })
  await expect(noted.getByText('Blaue Teekanne')).toBeVisible()
})

test('ohne Netz gespeichert, kommt später genau einmal an', async ({ browser }) => {
  const { anna, benId } = await setup(browser)
  const context = anna.context()

  // Der Service Worker hält die App vor, damit sie auch ohne Netz öffnet.
  await anna.waitForFunction(() => navigator.serviceWorker.controller !== null)

  await anna.getByRole('link', { name: /Ben/ }).click()
  await expect(anna.getByRole('heading', { name: 'Ben' })).toBeVisible()
  await context.setOffline(true)

  await anna.getByRole('button', { name: ui.group.add }).click()
  const sheet = anna.getByRole('dialog')
  await anna.keyboard.type('Wollsocken')
  await sheet.getByRole('button', { name: ui.capture.saveFor(['Ben']) }).click()
  await expect(anna.getByText(ui.capture.savedOffline(['Ben']))).toBeVisible()

  const pending = anna.getByRole('region', { name: ui.outbox.pending(1) })
  await expect(pending.getByText('Wollsocken')).toBeVisible()
  await expect(pending.getByText(ui.outbox.waiting, { exact: true })).toBeVisible()
  await expect(anna.getByRole('status').getByText(ui.outbox.pending(1))).toBeVisible()

  // Auch nach dem Neuladen ohne Netz bleibt der Eintrag sichtbar.
  await anna.reload()
  await expect(anna.getByRole('heading', { name: 'Ben' })).toBeVisible()
  await expect(pending.getByText('Wollsocken')).toBeVisible()

  // Netz zurück: Der Eintrag geht raus.
  await context.setOffline(false)
  await expect(anna.getByText(ui.outbox.arrived(1))).toBeVisible()
  await expect(pending).toHaveCount(0)
  await expect(anna.getByRole('link', { name: /Wollsocken/ })).toBeVisible()

  // Weitere Anlässe zum Senden ändern nichts mehr.
  await anna.reload()
  await expect(anna.getByRole('link', { name: /Wollsocken/ })).toBeVisible()
  expect(count(await titlesFor(anna, benId), 'Wollsocken')).toBe(1)
})

test('Antwort geht verloren: trotzdem genau einmal', async ({ browser }) => {
  // Ohne Service Worker, damit die Anfragen über page.route laufen.
  const { anna, benId } = await setup(browser, { serviceWorkers: 'block' })

  // Die erste Anfrage kommt beim Backend an, die Antwort aber nicht beim Gerät.
  let lost = 0
  await anna.route('**/api/groups/*/ideas', async (route) => {
    if (route.request().method() !== 'POST' || lost > 0) return route.fallback()
    lost++
    await route.fetch()
    await route.abort('connectionreset')
  })

  await anna.getByRole('button', { name: ui.group.add }).click()
  const sheet = anna.getByRole('dialog')
  await anna.keyboard.type('Mütze mit Bommel')
  await sheet.getByRole('button', { name: 'Ben', exact: true }).click()
  await sheet.getByRole('button', { name: ui.capture.saveFor(['Ben']) }).click()
  await expect(anna.getByText(ui.capture.savedOffline(['Ben']))).toBeVisible()
  expect(lost).toBe(1)

  // Beim nächsten Öffnen wird erneut gesendet; das Backend legt nichts doppelt an.
  await anna.reload()
  await expect(anna.getByText(ui.outbox.arrived(1))).toBeVisible()
  expect(count(await titlesFor(anna, benId), 'Mütze mit Bommel')).toBe(1)
})

test('Foto und Link aus dem Textfeld', async ({ browser }) => {
  const { anna, benId } = await setup(browser)

  // Ein Testbild, im Browser gemalt.
  const jpeg = await anna.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 2400
    canvas.height = 1200
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
    ctx.fillStyle = '#c2255c'
    ctx.fillRect(0, 0, 2400, 1200)
    return canvas.toDataURL('image/jpeg', 0.8).split(',')[1] ?? ''
  })

  await anna.getByRole('button', { name: ui.group.add }).click()
  const sheet = anna.getByRole('dialog')
  await anna.keyboard.type('Schal https://shop.invalid/schal ')
  // Die Adresse wird zum Link, sobald danach etwas kommt; im Text bleibt „Schal“.
  await expect(sheet.getByRole('textbox', { name: ui.capture.textLabel })).toHaveValue('Schal')
  await expect(sheet.getByRole('button', { name: ui.capture.removeLink })).toBeVisible()
  await expect(sheet.getByText('shop.invalid').first()).toBeVisible()

  await sheet.getByTestId('photo-input').setInputFiles({
    name: 'schal.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(jpeg, 'base64'),
  })
  await expect(sheet.getByRole('button', { name: ui.capture.removePhoto })).toBeVisible()
  await sheet.getByRole('button', { name: 'Ben', exact: true }).click()
  await sheet.getByRole('button', { name: ui.capture.saveFor(['Ben']) }).click()
  await expect(anna.getByText(ui.capture.saved(['Ben']))).toBeVisible()

  const res = await anna.request.get(`/api/members/${benId}/ideas`)
  const idea = ((await res.json()) as MemberIdeas).ideas.find((i) => i.title === 'Schal')
  expect(idea?.url).toBe('https://shop.invalid/schal')
  // Im Browser auf höchstens 1600 px verkleinert.
  expect(idea?.image).toMatchObject({ width: 1600, height: 800 })

  const image = await anna.request.get(`/api/ideas/${idea?.id}/image`)
  expect(image.status()).toBe(200)
  expect(image.headers()['content-type']).toBe('image/webp')

  // Auf der Seite der Idee groß zu sehen.
  await anna.getByRole('link', { name: /Ben/ }).click()
  await anna.getByRole('link', { name: /Schal/ }).click()
  await expect(anna.getByRole('img', { name: ui.idea.photoAlt('Schal') })).toBeVisible()
})

test('Symbol auf dem Startbildschirm: Manifest und Service Worker', async ({ page }) => {
  await page.goto('/')
  const res = await page.request.get('/manifest.webmanifest')
  expect(res.status()).toBe(200)
  const manifest = (await res.json()) as Record<string, unknown>
  expect(manifest).toMatchObject({
    name: 'Psst',
    lang: 'de',
    display: 'standalone',
    start_url: '/',
  })
  expect(manifest.icons).toEqual(
    expect.arrayContaining([expect.objectContaining({ sizes: '512x512', purpose: 'maskable' })]),
  )
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)

  // Antworten von /api hält der Service Worker nicht vor.
  const cached = await page.evaluate(async () => {
    const urls: string[] = []
    for (const name of await caches.keys()) {
      for (const req of await (await caches.open(name)).keys()) urls.push(new URL(req.url).pathname)
    }
    return urls
  })
  expect(cached).toContain('/index.html')
  expect(cached.filter((u) => u.startsWith('/api/'))).toEqual([])
})

const PHOTO = 'public/icons/icon-512.png'

/** Gruppe mit Anna und Ben, das Formular ist offen, Foto und Text stehen drin. */
async function fillWithPhoto(page: Page, title: string) {
  await createGroup(page, 'Foto Test', 'Anna')
  await page.getByRole('button', { name: ui.group.addPerson }).click()
  const person = page.getByRole('dialog')
  await person.getByRole('textbox', { name: ui.common.name }).fill('Ben')
  await person.getByRole('button', { name: ui.group.addPersonSubmit }).click()
  await page.getByRole('link', { name: /Ben/ }).click()
  await page.getByRole('button', { name: ui.group.add }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('textbox', { name: ui.capture.textLabel }).fill(title)
  await sheet.getByTestId('photo-input').setInputFiles(PHOTO)
  await expect(sheet.getByRole('button', { name: ui.capture.removePhoto })).toBeVisible()
  return sheet
}

// Safari nimmt im privaten Modus keine Blobs in IndexedDB an; ohne HTTPS
// (pnpm lan) fehlt außerdem crypto.randomUUID.
test('Foto auf dem iPhone, im privaten Modus und ohne HTTPS', async () => {
  const safari = await webkit.launch()
  try {
    const page = await (await safari.newContext(device('iPhone 15'))).newPage()
    await page.addInitScript(() => {
      Object.defineProperty(crypto, 'randomUUID', { value: undefined })
    })
    const sheet = await fillWithPhoto(page, 'Rote Lampe')
    await sheet.getByRole('button', { name: ui.capture.saveFor(['Ben']) }).click()
    await page.getByRole('link', { name: /Rote Lampe/ }).click()
    await expect(page.getByRole('img', { name: ui.idea.photoAlt('Rote Lampe') })).toBeVisible()
  } finally {
    await safari.close()
  }
})

test('Speicher des Geräts streikt: Meldung statt hängendem Knopf', async ({ page }) => {
  const sheet = await fillWithPhoto(page, 'Grüne Lampe')
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = () => {
      IDBObjectStore.prototype.put = put
      throw new DOMException('voll', 'QuotaExceededError')
    }
  })
  const save = sheet.getByRole('button', { name: ui.capture.saveFor(['Ben']) })
  await save.click()
  await expect(sheet.getByText(ui.capture.notStored)).toBeVisible()
  // Der zweite Versuch klappt, und der Eintrag ist genau einmal da.
  await save.click()
  await expect(page.getByRole('link', { name: /Grüne Lampe/ })).toHaveCount(1)
})
