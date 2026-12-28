import { type Browser, devices, expect, type Page } from '@playwright/test'
import { ui } from '@psst/contract/de'

/** Ansichten laden alle 30 Sekunden neu; dazu kommt die Ladezeit. */
export const REFRESH = 32_000

export function device(name: string) {
  const { defaultBrowserType: _ignored, ...options } = devices[name] ?? {}
  return options
}

/** Gründet eine Gruppe und gibt den Pfad des Einladungslinks zurück. */
export async function createGroup(page: Page, groupName: string, myName: string) {
  await page.goto('/')
  await page.getByRole('link', { name: ui.start.createGroup }).click()
  await page.getByRole('textbox', { name: ui.newGroup.groupName }).fill(groupName)
  await page.getByRole('textbox', { name: ui.newGroup.myName }).fill(myName)
  await page.getByRole('button', { name: ui.newGroup.submit }).click()
  await expect(page).toHaveURL(/\/g\/[0-9a-f-]{36}/)
  return invitePathOf(page)
}

/** Einladungslink über den Knopf „Einladen“ im Kopf der Gruppe. */
export async function invitePathOf(page: Page): Promise<string> {
  await page.getByRole('button', { name: ui.group.invite, exact: true }).click()
  const sheet = page.getByRole('dialog')
  const link = await sheet.getByText(/\/e\/[A-Z0-9]{10}$/).textContent()
  await sheet.getByRole('button', { name: ui.common.close }).click()
  await expect(sheet).toHaveCount(0)
  return new URL(link ?? '').pathname
}

/** Eintrag in der Leiste unten oder Reiter im Kopf der Gruppe. */
export const navLink = (page: Page, name: string) =>
  page.getByRole('navigation').getByRole('link', { name, exact: true })

export async function openSettings(page: Page) {
  await navLink(page, ui.group.navSettings).click()
  await expect(page).toHaveURL(/\/einstellungen$/)
}

export async function openProfile(page: Page) {
  await navLink(page, ui.nav.profile).click()
  await expect(page).toHaveURL(/\/profil/)
}

export async function joinViaLink(page: Page, invitePath: string, name: string) {
  await page.goto(invitePath)
  await page.getByRole('button', { name: ui.invite.imNew }).click()
  await page.getByRole('textbox', { name: ui.invite.yourName }).fill(name)
  await page.getByRole('button', { name: ui.invite.join }).click()
  await expect(page).toHaveURL(/\/g\/[0-9a-f-]{36}/)
}

/** Neuer Browser-Kontext, der über den Link beitritt. */
export async function joinInNewContext(browser: Browser, invitePath: string, name: string) {
  const page = await (await browser.newContext()).newPage()
  await joinViaLink(page, invitePath, name)
  return page
}
