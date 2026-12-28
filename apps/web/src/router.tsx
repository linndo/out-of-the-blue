import { createRootRoute, createRoute, createRouter } from '@tanstack/react-router'
import { safeNext } from './lib/paths.ts'
import { AccountPage } from './routes/AccountPage.tsx'
import { AppLayout } from './routes/AppLayout.tsx'
import { GroupHome, GroupLayout } from './routes/GroupLayout.tsx'
import { IdeaPage } from './routes/IdeaPage.tsx'
import { InvitePage } from './routes/InvitePage.tsx'
import { OccasionPage } from './routes/OccasionPage.tsx'
import { OccasionsPage } from './routes/OccasionsPage.tsx'
import { PersonPage } from './routes/PersonPage.tsx'
import { ProfilePage } from './routes/ProfilePage.tsx'
import { SettingsPage } from './routes/SettingsPage.tsx'
import { EnterCodePage, NewGroupPage, StartPage } from './routes/StartPages.tsx'
import { TrashPage } from './routes/TrashPage.tsx'

const rootRoute = createRootRoute({ component: AppLayout })

const startRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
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

const profileRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/profil',
  // `sichern`: zurück vom Anmelden, gleich nach „Profil sichern“ fragen.
  validateSearch: (s: Record<string, unknown>): { gruppe?: string; sichern?: true } => ({
    ...(typeof s.gruppe === 'string' ? { gruppe: s.gruppe } : {}),
    ...(s.sichern === true || s.sichern === 'true' ? { sichern: true } : {}),
  }),
  component: ProfilePage,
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
  component: SettingsPage,
})

const routeTree = rootRoute.addChildren([
  startRoute,
  newGroupRoute,
  codeRoute,
  profileRoute,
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
