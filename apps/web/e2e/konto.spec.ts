// Abnahme Etappe 4 im Browser: Profil sichern, zweites Gerät, Freigabe und
// Konto löschen. Dass ein beendeter Zugang an keinem Endpunkt mehr etwas
// bekommt, prüfen die API-Tests.
import { rmSync } from 'node:fs'
import { type Browser, expect, type Page, test } from '@playwright/test'
import { ui } from '@psst/contract/de'
import { createGroup, joinInNewContext, openProfile, openSettings, REFRESH } from './helpers.ts'
import { codesFor, MAIL_FILE } from './mail.ts'

test.beforeAll(() => rmSync(MAIL_FILE, { force: true }))

const uniqueEmail = () => `ben-${Date.now()}@example.com`

async function newPage(browser: Browser) {
  return (await browser.newContext()).newPage()
}

/** Füllt auf der Kontoseite Adresse und Code aus. */
async function signIn(page: Page, email: string) {
  const before = codesFor(email).length
  await page.getByRole('textbox', { name: ui.account.email }).fill(email)
  await page.getByRole('button', { name: ui.account.sendCode }).click()
  const field = page.getByRole('textbox', { name: ui.account.code })
  await expect(field).toBeVisible()
  await expect.poll(() => codesFor(email).length).toBe(before + 1)
  const code = codesFor(email).at(-1) as string
  // Ein falscher Code sagt, was zu tun ist.
  await field.fill(code === '000000' ? '111111' : '000000')
  await page.getByRole('button', { name: ui.account.submit, exact: true }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await field.fill(code)
  await page.getByRole('button', { name: ui.account.submit, exact: true }).click()
}

const confirmIn = (page: Page, name: string) =>
  page.getByRole('alertdialog').getByRole('button', { name, exact: true }).click()

test('Profil sichern, zweites Gerät, freigeben, Konto löschen', async ({ browser }) => {
  const email = uniqueEmail()
  const anna = await newPage(browser)
  const invitePath = await createGroup(anna, 'Familie Konto', 'Anna')
  const ben = await joinInNewContext(browser, invitePath, 'Ben')
  const groupUrl = ben.url()

  // Bens altes Telefon nutzt dasselbe Profil als Gast.
  const old = await newPage(browser)
  await old.goto(invitePath)
  await old.getByRole('button', { name: 'Ben' }).click()
  await confirmIn(old, ui.invite.reallyYes('Ben'))
  await expect(old).toHaveURL(groupUrl)
  await expect(old.getByText('Anna').first()).toBeVisible()

  // Ben sichert: erst anmelden, dann fragt die App gleich nach dem Sichern.
  await openProfile(ben)
  await ben.getByRole('button', { name: ui.account.secure }).click()
  await expect(ben).toHaveURL(/\/konto/)
  await signIn(ben, email)
  await expect(ben).toHaveURL(/\/profil/)
  await expect(ben.getByRole('heading', { name: ui.account.secureTitle('Ben') })).toBeVisible()
  await confirmIn(ben, ui.account.secure)
  await expect(ben.getByText(ui.account.securedText)).toBeVisible()

  // Der Gast-Zugang ist sofort beendet, auch in einer schon offenen Ansicht.
  await expect(old.getByRole('link', { name: ui.start.signIn })).toBeVisible({ timeout: REFRESH })
  await expect(old.getByText('Anna')).toHaveCount(0)

  // Ohne Anmeldung ist das Profil nicht mehr wählbar.
  const tablet = await newPage(browser)
  await tablet.goto(invitePath)
  await tablet.getByRole('button', { name: /^Ben/ }).click()
  await expect(tablet.getByRole('heading', { name: ui.account.lockedTitle('Ben') })).toBeVisible()
  await tablet.getByRole('button', { name: ui.common.cancel }).click()

  // Nach der Anmeldung auf dem zweiten Gerät ist die Gruppe da.
  await tablet.goto('/')
  await tablet.getByRole('link', { name: ui.start.signIn }).click()
  await signIn(tablet, email)
  await expect(tablet.getByRole('link', { name: /Familie Konto/ })).toContainText(
    ui.start.asName('Ben'),
  )

  // Anna hat gegründet und kann freigeben.
  await openSettings(anna)
  await anna.getByRole('button', { name: ui.settings.releaseOf('Ben') }).click()
  await confirmIn(anna, ui.settings.release)
  await expect(anna.getByText(ui.settings.released('Ben'))).toBeVisible()
  await expect(anna.getByRole('button', { name: ui.settings.releaseOf('Ben') })).toHaveCount(0)

  // Konto löschen: Dieses Gerät macht als Gast weiter, das andere ist draußen.
  await openProfile(tablet)
  await expect(tablet.getByText(ui.account.signedInAs(email))).toBeVisible()
  await tablet.getByRole('link', { name: ui.account.manage }).click()
  await tablet.getByRole('button', { name: ui.account.delete }).click()
  await confirmIn(tablet, ui.account.delete)
  await expect(tablet.getByRole('link', { name: /Familie Konto/ })).toBeVisible()
  await openProfile(tablet)
  await expect(tablet.getByRole('link', { name: ui.start.signIn })).toBeVisible()
  await ben.goto('/')
  await expect(ben.getByRole('link', { name: ui.start.signIn })).toBeVisible()
  await expect(ben.getByRole('link', { name: /Familie Konto/ })).toHaveCount(0)
})

test('Anmelden mit anderem Profil: Das Konto hat Vorrang; Abmelden räumt auf', async ({
  browser,
}) => {
  const email = uniqueEmail()
  const anna = await newPage(browser)
  const invitePath = await createGroup(anna, 'Familie Vorrang', 'Anna')
  const ben = await joinInNewContext(browser, invitePath, 'Ben')
  await ben.goto('/konto')
  await signIn(ben, email)
  await expect(ben.getByRole('link', { name: /Familie Vorrang/ })).toBeVisible()

  const laptop = await joinInNewContext(browser, invitePath, 'Zoe')
  await laptop.goto('/konto')
  await signIn(laptop, email)
  await expect(laptop.getByText(ui.account.nowSomeoneElse('Ben'))).toBeVisible()
  await expect(laptop.getByRole('link', { name: /Familie Vorrang/ })).toContainText(
    ui.start.asName('Ben'),
  )

  await openProfile(laptop)
  await laptop.getByRole('link', { name: ui.account.manage }).click()
  await laptop.getByRole('button', { name: ui.account.signOut }).click()
  await confirmIn(laptop, ui.account.signOut)
  await expect(laptop.getByRole('link', { name: ui.start.signIn })).toBeVisible()
  await expect(laptop.getByRole('link', { name: /Familie Vorrang/ })).toHaveCount(0)
  const left = await laptop.evaluate(() =>
    Object.keys(localStorage).filter((k) => /^psst\.(group|recent|seen|draws)\./.test(k)),
  )
  expect(left).toEqual([])
  expect(await laptop.evaluate(() => localStorage.getItem('psst.groups') ?? '[]')).toBe('[]')
  // Das andere Gerät bleibt angemeldet.
  await ben.goto('/')
  await expect(ben.getByRole('link', { name: /Familie Vorrang/ })).toBeVisible()
})
