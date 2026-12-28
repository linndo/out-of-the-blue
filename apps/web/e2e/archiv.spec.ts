// Archivierte Gruppen lassen sich ansehen, aber nicht ändern: Die App zeigt
// keine Knöpfe, die nur eine Fehlermeldung brächten. Außerdem: das Teilen-Menü.
import { expect, test } from '@playwright/test'
import { ui } from '@psst/contract/de'
import { createGroup, openProfile, openSettings } from './helpers.ts'

test('Archivierte Gruppe: ansehen ja, ändern nein', async ({ page }) => {
  await createGroup(page, 'Archiv Test', 'Anna')
  const groupUrl = page.url()
  const groupId = groupUrl.split('/').at(-1) ?? ''

  await page.getByRole('button', { name: ui.group.addPerson }).click()
  const person = page.getByRole('dialog')
  await person.getByRole('textbox', { name: ui.common.name }).fill('Ben')
  await person.getByRole('button', { name: ui.group.addPersonSubmit }).click()
  await page.getByRole('link', { name: /Ben/ }).click()
  await expect(page).toHaveURL(/\/p\//)
  const personUrl = page.url()

  await page.getByRole('button', { name: ui.group.add }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('textbox', { name: ui.capture.textLabel }).fill('Rote Laterne')
  await sheet.getByRole('button', { name: ui.capture.saveFor(['Ben']) }).click()
  await page.getByRole('link', { name: /Rote Laterne/ }).click()
  await expect(page).toHaveURL(/\/i\//)
  const ideaUrl = page.url()
  await page.getByRole('textbox', { name: ui.idea.commentPlaceholder }).fill('Gute Idee')
  await page.getByRole('button', { name: ui.idea.commentSend }).click()
  await expect(page.getByText('Gute Idee')).toBeVisible()
  const edit = page.getByRole('button', { name: ui.common.edit })
  await expect(edit).toHaveCount(2)

  const setArchived = (archived: boolean) =>
    page.evaluate(
      async ([id, value]) => {
        const res = await fetch(`/api/groups/${id}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ archived: value }),
        })
        return res.status
      },
      [groupId, archived] as const,
    )
  expect(await setArchived(true)).toBe(200)

  // Idee: alles lesbar, kein Knopf zum Ändern, auch nicht über die Adresse.
  await page.goto(`${ideaUrl}?edit=true`)
  await expect(page.getByRole('heading', { name: 'Rote Laterne' })).toBeVisible()
  await expect(page.getByText('Gute Idee')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(edit).toHaveCount(0)
  for (const name of [ui.idea.claim, ui.idea.vetoAction, ui.common.delete, ui.idea.commentSend]) {
    await expect(page.getByRole('button', { name })).toHaveCount(0)
  }

  await page.goto(personUrl)
  await expect(page.getByRole('link', { name: /Rote Laterne/ })).toBeVisible()
  await expect(page.getByRole('button', { name: ui.group.add })).toHaveCount(0)

  await page.goto(groupUrl)
  await expect(page.getByText(ui.round.archived)).toBeVisible()
  await expect(page.getByRole('button', { name: ui.group.addPerson })).toHaveCount(0)
  // Einladen geht weiter, nur jemanden anlegen nicht.
  await page.getByRole('button', { name: ui.group.invite, exact: true }).click()
  await expect(page.getByRole('button', { name: ui.group.copyLink })).toBeVisible()
  await expect(page.getByRole('textbox')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await openSettings(page)
  await expect(page.getByRole('button', { name: ui.settings.leave })).toBeVisible()
  await expect(page.getByRole('textbox')).toHaveCount(0)
  await openProfile(page)
  await expect(page.getByRole('link', { name: ui.profile.notYou('Anna') })).toBeVisible()
  await expect(page.getByRole('textbox')).toHaveCount(0)

  // Wieder geöffnet sind die Knöpfe zurück.
  expect(await setArchived(false)).toBe(200)
  await page.goto(ideaUrl)
  await expect(edit).toHaveCount(2)
})

test('Teilen abgebrochen: keine Fehlermeldung', async ({ page }) => {
  await page.addInitScript(() => {
    const names = ['AbortError', 'NotAllowedError']
    navigator.share = () => Promise.reject(new DOMException('', names.shift()))
  })
  await createGroup(page, 'Teilen Test', 'Anna')
  await page.getByRole('button', { name: ui.group.invite, exact: true }).click()
  const share = page.getByRole('button', { name: ui.group.share, exact: true })

  await share.click()
  await page.waitForTimeout(500)
  await expect(page.getByText(ui.common.offline)).toHaveCount(0)

  // Gegenprobe: Ein echter Fehler wird gemeldet.
  await share.click()
  await expect(page.getByText(ui.common.offline)).toBeVisible()
})
