import type { GroupDetail } from '@psst/contract'
import { ui } from '@psst/contract/de'
import { Link, Outlet, useLocation, useNavigate, useParams } from '@tanstack/react-router'
import { motion, useReducedMotion } from 'motion/react'
import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { Button as AriaButton } from 'react-aria-components'
import { ApiError } from '../api/client.ts'
import { useGroup } from '../api/queries.ts'
import type { CaptureDefaults } from '../components/CaptureSheet.tsx'
import { AddGift, Gift, OwnGift } from '../components/Gift.tsx'
import { PageHeader } from '../components/PageHeader.tsx'
import { patternFor } from '../components/Pattern.tsx'
import { useToast } from '../components/Toast.tsx'
import { cx, ErrorNote, Spinner, textLink } from '../components/ui.tsx'
import { tagLetter } from '../lib/names.ts'
import { occasionTitle } from '../lib/occasions.ts'
import { rememberLastGroup, rememberSeenMembers, seenMembers } from '../lib/storage.ts'
import { applyGroupColor, ribbonColor, useDark } from '../lib/theme.ts'
import { AddPersonSheet } from './AddPersonSheet.tsx'
import { useCapture } from './AppLayout.tsx'
import { GroupBanners } from './GroupBanners.tsx'

type GroupContextValue = {
  group: GroupDetail
  openCapture: (defaults?: CaptureDefaults) => void
  /** „Person hinzufügen“ mit dem Einladungslink. */
  openInvite: () => void
}

const GroupContext = createContext<GroupContextValue | null>(null)

export function useGroupContext(): GroupContextValue {
  const value = useContext(GroupContext)
  if (!value) throw new Error('useGroupContext außerhalb einer Gruppe')
  return value
}

export function GroupLayout() {
  const { groupId } = useParams({ from: '/g/$groupId' })
  const query = useGroup(groupId)
  const toast = useToast()
  const capture = useCapture()
  const [inviteOpen, setInviteOpen] = useState(false)
  const group = query.data

  useEffect(() => {
    if (group) {
      applyGroupColor(group.color)
      rememberLastGroup(group.id)
    }
  }, [group])

  // Kommt eine Person dazu, sehen alle einen kurzen Hinweis.
  useEffect(() => {
    if (!group) return
    const ids = group.members.map((m) => m.id)
    const seen = seenMembers(group.id)
    if (seen) {
      const fresh = group.members.filter((m) => !m.isMe && !seen.includes(m.id))
      if (fresh.length > 0) toast.show(ui.group.joined(fresh.map((m) => m.name)))
    }
    rememberSeenMembers(group.id, ids)
  }, [group, toast])

  const context = useMemo<GroupContextValue | null>(
    () =>
      group
        ? {
            group,
            openCapture: (defaults) => capture(group.id, defaults),
            openInvite: () => setInviteOpen(true),
          }
        : null,
    [group, capture],
  )

  if (query.isPending) return <Spinner />
  const gone = query.error instanceof ApiError && query.error.status === 404
  // Ohne Netz geht es mit dem gemerkten Stand weiter.
  if (gone || !group || !context) {
    return (
      <div className="mx-auto max-w-md p-6">
        <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
        {gone ? (
          <Link to="/konto" search={{ next: `/g/${groupId}` }} className={cx(textLink, 'px-5')}>
            {ui.start.signIn}
          </Link>
        ) : null}
      </div>
    )
  }

  return (
    <GroupContext.Provider value={context}>
      <GroupHeader />
      <div className="mx-auto w-full max-w-6xl lg:grid lg:grid-cols-[minmax(340px,420px)_1fr] lg:gap-8 lg:px-6">
        <aside className="hidden lg:block">
          <PeopleGrid />
        </aside>
        <main className="min-w-0">
          <Outlet />
        </main>
      </div>
      <AddPersonSheet group={group} isOpen={inviteOpen} onOpenChange={setInviteOpen} />
    </GroupContext.Provider>
  )
}

/** Welcher Reiter zu welchen Seiten gehört, auch zu denen eine Ebene tiefer. */
const TABS = [
  { to: '/g/$groupId', label: ui.group.navPeople, pages: ['', 'p', 'i'] },
  { to: '/g/$groupId/anlaesse', label: ui.group.navOccasions, pages: ['anlaesse', 'anlass'] },
  {
    to: '/g/$groupId/einstellungen',
    label: ui.group.navSettings,
    pages: ['einstellungen', 'papierkorb'],
  },
] as const

/**
 * Kopf der Gruppe, auf allen ihren Seiten gleich: Name, „Einladen“, nächster
 * Anlass („Bens Geburtstag ist in 3 Wochen“, daher auch das Muster), Reiter.
 */
function GroupHeader() {
  const { group, openInvite } = useGroupContext()
  const { pathname } = useLocation()
  const page = pathname.split('/')[3] ?? ''
  const next = group.nextOccasion
  return (
    <PageHeader
      title={group.name}
      subtitle={
        next
          ? ui.group.nextOccasion(occasionTitle(next), next.daysUntil)
          : ui.group.subtitlePeople(group.members.length)
      }
      color={group.color}
      pattern={patternFor(next?.type)}
      action={
        <AriaButton
          onPress={openInvite}
          className="min-h-11 shrink-0 rounded-button bg-surface px-4 font-semibold text-ink data-[pressed]:opacity-80"
        >
          {ui.group.invite}
        </AriaButton>
      }
    >
      <nav aria-label={group.name} className="-mx-3 mt-3 flex flex-wrap gap-x-1">
        {TABS.map((tab) => {
          const active = (tab.pages as readonly string[]).includes(page)
          return (
            <Link
              key={tab.to}
              to={tab.to}
              params={{ groupId: group.id }}
              activeOptions={{ exact: true }}
              aria-current={active ? 'page' : undefined}
              className={cx(
                'flex min-h-11 items-center rounded-button px-3 font-semibold',
                active && 'bg-surface text-ink',
              )}
            >
              {tab.label}
            </Link>
          )
        })}
      </nav>
    </PageHeader>
  )
}

/** Alle Personen als Päckchen. Das eigene bleibt zu und öffnet das eigene Profil. */
function PeopleGrid() {
  const { group, openInvite } = useGroupContext()
  const dark = useDark()
  const navigate = useNavigate()
  const reduceMotion = useReducedMotion()
  const [wiggle, setWiggle] = useState(0)
  const others = group.members.filter((m) => !m.isMe)
  const me = group.members.find((m) => m.isMe)

  return (
    <div className="px-4 pb-6 pt-10">
      <ul className="grid grid-cols-3 gap-x-2 gap-y-6">
        {others.map((m) => (
          <li key={m.id}>
            <Link
              to="/g/$groupId/p/$memberId"
              params={{ groupId: group.id, memberId: m.id }}
              className="flex flex-col items-center rounded-chip p-1 text-center"
              activeProps={{ className: 'bg-soft' }}
            >
              <Gift
                color="var(--c-brand)"
                ribbon={ribbonColor(group.color, m.colorIndex, dark)}
                letter={tagLetter(m.name)}
                size={96}
              />
              <span className="mt-1 line-clamp-2 text-[17px] font-bold leading-tight text-ink">
                {m.name}
              </span>
              <span className="text-[15px] text-muted">
                {ui.group.openIdeas(m.openIdeaCount ?? 0)}
              </span>
            </Link>
          </li>
        ))}
        {me ? (
          <li>
            <AriaButton
              aria-label={`${ui.group.yours}, ${ui.group.yoursClosed}`}
              onPress={() => {
                setWiggle((w) => w + 1)
                window.setTimeout(
                  () => void navigate({ to: '/profil', search: { gruppe: group.id } }),
                  reduceMotion ? 0 : 420,
                )
              }}
              className="flex w-full flex-col items-center rounded-chip p-1 text-center"
            >
              <motion.span
                key={wiggle}
                animate={
                  wiggle > 0 && !reduceMotion ? { rotate: [0, -9, 8, -6, 4, 0] } : { rotate: 0 }
                }
                transition={{ duration: 0.42 }}
                className="block"
              >
                <OwnGift color="var(--c-brand)" label={ui.group.you} size={96} />
              </motion.span>
              <span className="mt-1 text-[17px] font-bold leading-tight text-ink">
                {ui.group.yours}
              </span>
              <span className="text-[15px] text-muted">{ui.group.yoursClosed}</span>
            </AriaButton>
          </li>
        ) : null}
        {group.archivedAt === null ? (
          <li>
            <AriaButton
              onPress={openInvite}
              className="flex w-full flex-col items-center rounded-chip p-1 text-center"
            >
              <AddGift color="var(--c-brand-ink)" size={96} />
              <span className="mt-1 text-[17px] font-bold leading-tight text-ink">
                {ui.group.addPerson}
              </span>
              <span className="text-[15px] text-muted">{ui.group.addPersonSub}</span>
            </AriaButton>
          </li>
        ) : null}
      </ul>
      {others.length === 0 ? <p className="mt-8 px-1 text-lg">{ui.group.emptyGroup}</p> : null}
    </div>
  )
}

/** Startseite der Gruppe: Hinweise, auf dem Telefon das Raster, am Computer ein Hinweis. */
export function GroupHome() {
  const { group } = useGroupContext()
  return (
    <>
      <GroupBanners group={group} />
      <div className="lg:hidden">
        <PeopleGrid />
      </div>
      <p className="hidden p-10 pt-16 text-lg text-muted lg:block">{ui.group.pickPerson}</p>
    </>
  )
}
