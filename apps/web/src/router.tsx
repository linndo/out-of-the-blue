import { createRootRoute, createRoute, createRouter, Outlet } from '@tanstack/react-router'
import { safeNext } from './lib/paths.ts'
import { AccountPage } from './routes/AccountPage.tsx'
import { GroupHome, GroupLayout } from './routes/GroupLayout.tsx'
import { IdeaPage } from './routes/IdeaPage.tsx'
import { InvitePage } from './routes/InvitePage.tsx'
import { OccasionPage } from './routes/OccasionPage.tsx'
import { OccasionsPage } from './routes/OccasionsPage.tsx'
import { PersonPage } from './routes/PersonPage.tsx'
import { SettingsPage } from './routes/SettingsPage.tsx'
import { EnterCodePage, NewGroupPage, StartPage } from './routes/StartPages.tsx'
import { TrashPage } from './routes/TrashPage.tsx'

const rootRoute = createRootRoute({ component: () => <Outlet /> })

const startRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  validateSearch: (s: Record<string, unknown>): { all?: true } =>
    s.all === true || s.all === 'true' ? { all: true } : {},
  component: StartPage,
})

const newGroupRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/neu',
  component: NewGroupPage,
})
const codeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/code',
  component: EnterCodePage,
})

const accountRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/konto',
  validateSearch: (s: Record<string, unknown>): { next?: string } => {
    const next = safeNext(s.next)
    return next ? { next } : {}
  },
  component: AccountPage,
})

const inviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/e/$code',
  validateSearch: (s: Record<string, unknown>): { switch?: true } =>
    s.switch === true || s.switch === 'true' ? { switch: true } : {},
  component: InvitePage,
})

const groupRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/g/$groupId',
  component: GroupLayout,
})
const groupHomeRoute = createRoute({
  getParentRoute: () => groupRoute,
  path: '/',
  component: GroupHome,
})
const personRoute = createRoute({
  getParentRoute: () => groupRoute,
  path: '/p/$memberId',
  component: PersonPage,
})
const ideaRoute = createRoute({
  getParentRoute: () => groupRoute,
  path: '/i/$ideaId',
  validateSearch: (s: Record<string, unknown>): { edit?: true } =>
    s.edit === true || s.edit === 'true' ? { edit: true } : {},
  component: IdeaPage,
})
const trashRoute = createRoute({
  getParentRoute: () => groupRoute,
  path: '/papierkorb',
  component: TrashPage,
})
const occasionsRoute = createRoute({
  getParentRoute: () => groupRoute,
  path: '/anlaesse',
  component: OccasionsPage,
})
const occasionRoute = createRoute({
  getParentRoute: () => groupRoute,
  path: '/anlass/$occasionId',
  component: OccasionPage,
})
const settingsRoute = createRoute({
  getParentRoute: () => groupRoute,
  path: '/einstellungen',
  // Zurück vom Anmelden: gleich nach „Profil sichern“ fragen.
  validateSearch: (s: Record<string, unknown>): { sichern?: true } =>
    s.sichern === true || s.sichern === 'true' ? { sichern: true } : {},
  component: SettingsPage,
})

const routeTree = rootRoute.addChildren([
  startRoute,
  newGroupRoute,
  codeRoute,
  accountRoute,
  inviteRoute,
  groupRoute.addChildren([
    groupHomeRoute,
    personRoute,
    ideaRoute,
    trashRoute,
    occasionsRoute,
    occasionRoute,
    settingsRoute,
  ]),
])

export const router = createRouter({ routeTree, defaultPreload: 'intent', scrollRestoration: true })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
