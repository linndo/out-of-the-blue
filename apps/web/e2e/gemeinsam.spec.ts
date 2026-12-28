// Abnahme Etappe 1: Drei Browser treten über den Link bei, sammeln gemeinsam
// und sehen die Änderungen der anderen nach spätestens 30 Sekunden.
// Ein Browser ist WebKit mit iPhone-Größe, damit auch Safari abgedeckt ist.
import { type Browser, expect, test, webkit } from '@playwright/test'
import { ui } from '@psst/contract/de'
import { createGroup, device, joinViaLink, REFRESH } from './helpers.ts'

test('drei Browser sammeln gemeinsam und sehen die Änderungen der anderen', async ({ browser }) => {
  let safari: Browser | undefined
  try {
    const anna = await (await browser.newContext()).newPage()
    safari = await webkit.launch()
    const ben = await (await safari.newContext(device('iPhone 15'))).newPage()
    const mila = await (await browser.newContext(device('Pixel 7'))).newPage()

    // Anna gründet die Gruppe und holt den Einladungslink.
    const invitePath = await createGroup(anna, 'Familie Test', 'Anna')

    // Ben (WebKit) und Mila treten über den Link bei.
    await joinViaLink(ben, invitePath, 'Ben')
    await joinViaLink(mila, invitePath, 'Mila')

    // Anna sieht beide, ohne neu zu laden.
    await expect(anna.getByRole('link', { name: /Ben/ })).toBeVisible({ timeout: REFRESH })
    await expect(anna.getByRole('link', { name: /Mila/ })).toBeVisible({ timeout: REFRESH })
    await anna.getByRole('link', { name: /Mila/ }).click()

    // Ben hält eine Idee für Mila fest, während Anna Milas Seite offen hat.
    await expect(ben.getByRole('link', { name: /Mila/ })).toBeVisible({ timeout: REFRESH })
    await ben.getByRole('button', { name: ui.group.add }).click()
    const sheet = ben.getByRole('dialog')
    await sheet.getByRole('textbox', { name: ui.capture.textLabel }).fill('Blaue Teekanne')
    await sheet.getByRole('button', { name: 'Mila', exact: true }).click()
    await sheet.getByRole('button', { name: ui.capture.saveFor(['Mila']) }).click()
    await expect(ben.getByText(ui.capture.saved(['Mila']))).toBeVisible()

    await expect(anna.getByText('Blaue Teekanne')).toBeVisible({ timeout: REFRESH })

    // Mila erfährt nichts davon.
    await mila.reload()
    await expect(mila.getByRole('link', { name: /Ben/ })).toBeVisible()
    await expect(mila.getByText('Blaue Teekanne')).toHaveCount(0)

    // Ben schaut auf Milas Seite; Anna übernimmt den Kauf.
    await ben.getByRole('link', { name: /Mila/ }).click()
    await expect(ben.getByText('Blaue Teekanne')).toBeVisible()
    await anna.getByText('Blaue Teekanne').click()
    await anna.getByRole('button', { name: ui.idea.claim }).click()
    await expect(anna.getByText(ui.idea.claimedByMe)).toBeVisible()

    await expect(ben.getByText(ui.idea.claimedBy('Anna'))).toBeVisible({ timeout: REFRESH })
  } finally {
    await safari?.close()
  }
})
