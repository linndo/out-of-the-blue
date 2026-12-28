// Abnahme Etappe 3 im Browser: Anlässe im Kopf der Gruppe und eine
// Wichtelrunde mit drei Geräten. Jedes Gerät sieht nur das eigene Los, nie den
// eigenen Namen; nach dem Neuauslosen sehen alle den Hinweis.
// Dass kein Profil ein fremdes Los abrufen kann, prüfen die API-Tests.
import { expect, type Page, test } from '@playwright/test'
import { addDays, berlinToday } from '@psst/contract'
import { ui } from '@psst/contract/de'
import { createGroup, invitePathOf, joinInNewContext, joinViaLink } from './helpers.ts'

/** Liest den Namen im geöffneten Los und deckt es wieder zu. */
async function readLos(page: Page, timeout?: number): Promise<string> {
  const heading = page.getByRole('dialog').getByRole('heading')
  await expect(heading).toContainText(ui.round.youGive, timeout ? { timeout } : {})
  const name = ((await heading.locator('span').nth(1).textContent()) ?? '').trim()
  await page.getByRole('button', { name: ui.round.cover }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  return name
}

async function openLosFromGroup(page: Page, groupUrl: string, banner: string) {
  await page.goto(groupUrl)
  await page.getByRole('link', { name: new RegExp(banner) }).click()
  await expect(page).toHaveURL(/\/anlass\//)
  await page.getByRole('button', { name: `${ui.round.yourLos}. ${ui.round.openLos}` }).click()
}

test('Wichtelgruppe: auslosen, jedes Los nur für sich, neu auslosen', async ({ browser }) => {
  // Frieda gründet eine Wichtelgruppe mit Termin und Budget.
  const date = addDays(berlinToday(), 30)
  const frieda = await (await browser.newContext()).newPage()
  await frieda.goto('/')
  await frieda.getByRole('link', { name: ui.start.createGroup }).click()
  await frieda.getByRole('textbox', { name: ui.newGroup.groupName }).fill('Chor Test')
  await frieda.getByRole('textbox', { name: ui.newGroup.myName }).fill('Frieda')
  await frieda.getByRole('radio', { name: ui.newGroup.modeSanta }).click()
  await frieda.getByLabel(ui.newGroup.roundDate).fill(date)
  await frieda.getByRole('textbox', { name: ui.newGroup.roundBudget }).fill('20')
  await frieda.getByRole('button', { name: ui.newGroup.submit }).click()
  await expect(frieda).toHaveURL(/\/g\/[0-9a-f-]{36}$/)
  const groupUrl = frieda.url()
  await expect(frieda.locator('[data-pattern="stars"]')).toHaveCount(1)
  const invitePath = await invitePathOf(frieda)

  // Paul und Sophie treten bei; Sophie mag keine Bewegung.
  const paul = await joinInNewContext(browser, invitePath, 'Paul')
  const sophie = await (await browser.newContext({ reducedMotion: 'reduce' })).newPage()
  await joinViaLink(sophie, invitePath, 'Sophie')

  // Neue in der Gruppe machen automatisch mit.
  await frieda.goto(groupUrl)
  await frieda.getByRole('link', { name: /noch nicht ausgelost/ }).click()
  await expect(frieda).toHaveURL(/\/anlass\//)
  const roundUrl = frieda.url()
  await expect(frieda.getByText(ui.round.participantCount(3))).toBeVisible()

  // Ein Ausschluss bei drei Personen geht nicht auf: Das sagt die App vorab.
  const first = frieda.getByLabel(ui.round.exclusionFirst)
  const second = frieda.getByLabel(ui.round.exclusionSecond)
  await first.selectOption({ label: 'Paul' })
  await second.selectOption({ label: 'Sophie' })
  await expect(frieda.getByText(ui.round.impossible)).toBeVisible()
  await expect(frieda.getByRole('button', { name: ui.round.exclusionAdd })).toBeDisabled()
  await first.selectOption({ label: ui.round.exclusionPick })
  await expect(frieda.getByText(ui.round.impossible)).toHaveCount(0)

  // Frieda lost aus; die Päckchen werden gemischt, dann erscheint ihr Los.
  await frieda.getByRole('button', { name: ui.round.draw, exact: true }).click()
  await expect(frieda.getByText(ui.round.shuffling)).toBeVisible()
  const friedaGives = await readLos(frieda)
  await expect(frieda.getByRole('button', { name: ui.round.redraw })).toBeVisible()

  // Paul öffnet sein Los über den Hinweis auf der Gruppenseite.
  await openLosFromGroup(paul, groupUrl, ui.round.yourLos)
  const paulGives = await readLos(paul)
  await expect(paul.getByText(ui.round.onlyOrganizer('Frieda'))).toBeVisible()
  await expect(paul.getByRole('button', { name: ui.round.redraw })).toHaveCount(0)

  // Bei Sophie steht der Name ohne Bewegung sofort da.
  await openLosFromGroup(sophie, groupUrl, ui.round.yourLos)
  await expect(sophie.getByText(ui.round.shuffling)).toHaveCount(0)
  const sophieGives = await readLos(sophie, 1_000)

  // Niemand zieht sich selbst, alle werden genau einmal gezogen.
  const lose = { Frieda: friedaGives, Paul: paulGives, Sophie: sophieGives }
  for (const [giver, recipient] of Object.entries(lose)) {
    expect(['Frieda', 'Paul', 'Sophie']).toContain(recipient)
    expect(recipient).not.toBe(giver)
  }
  expect(new Set(Object.values(lose)).size).toBe(3)

  // Frieda lost neu aus; Paul sieht den Hinweis und ein neues Los.
  await frieda.goto(roundUrl)
  await frieda.getByRole('button', { name: ui.round.redraw }).click()
  await frieda.getByRole('dialog').getByRole('button', { name: ui.round.redraw }).click()
  await expect(frieda.getByRole('dialog')).toHaveCount(0)
  await expect(frieda.getByText(ui.round.redrawn).first()).toBeVisible()
  await openLosFromGroup(paul, groupUrl, ui.round.redrawnBanner)
  expect(['Frieda', 'Sophie']).toContain(await readLos(paul))
})

test('der Kopf zeigt den nächsten Geburtstag, nur nicht den eigenen', async ({ browser }) => {
  const birthday = addDays(berlinToday(), 21)
  const [, month, day] = birthday.split('-').map(Number)

  const anna = await (await browser.newContext()).newPage()
  const invitePath = await createGroup(anna, 'Familie Kopf', 'Anna')
  await expect(anna.getByText(ui.group.subtitlePeople(1))).toBeVisible()

  // Ben tritt mit Geburtstag in drei Wochen bei.
  const ben = await (await browser.newContext()).newPage()
  await ben.goto(invitePath)
  await ben.getByRole('button', { name: ui.invite.imNew }).click()
  await ben.getByRole('textbox', { name: ui.invite.yourName }).fill('Ben')
  await ben.getByRole('combobox', { name: ui.common.day }).selectOption(String(day))
  await ben.getByRole('combobox', { name: ui.common.month }).selectOption(String(month))
  await ben.getByRole('button', { name: ui.invite.join }).click()
  await expect(ben).toHaveURL(/\/g\/[0-9a-f-]{36}$/)

  // Anna sieht ihn im Kopf, mit Konfetti; Ben sieht den eigenen Geburtstag nicht.
  await anna.reload()
  await expect(anna.getByText(ui.group.nextOccasion('Bens Geburtstag', 21))).toBeVisible()
  await expect(anna.locator('[data-pattern="confetti"]')).toHaveCount(1)
  await expect(ben.getByText(ui.group.subtitlePeople(2))).toBeVisible()
  await expect(ben.locator('[data-pattern="dots"]')).toHaveCount(1)

  // Auf der Seite der Anlässe genauso.
  await anna.getByRole('navigation').getByRole('link', { name: ui.group.navOccasions }).click()
  await expect(anna.getByRole('link', { name: /Bens Geburtstag/ })).toBeVisible()
  await ben.getByRole('navigation').getByRole('link', { name: ui.group.navOccasions }).click()
  await expect(ben.getByText(ui.occasions.empty)).toBeVisible()
  await expect(ben.getByText(/Bens Geburtstag/)).toHaveCount(0)
})
