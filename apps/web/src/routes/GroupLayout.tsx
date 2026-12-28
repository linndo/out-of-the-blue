import type { GroupDetail } from '@psst/contract'
import { ui } from '@psst/contract/de'
import { Link, Outlet, useMatchRoute, useNavigate, useParams } from '@tanstack/react-router'
import { motion, useReducedMotion } from 'motion/react'
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { Button as AriaButton } from 'react-aria-components'
import { ApiError } from '../api/client.ts'
import { onArrived, useOutbox } from '../api/outbox.ts'
import { useGroup } from '../api/queries.ts'
import { type CaptureDefaults, CaptureSheet } from '../components/CaptureSheet.tsx'
import { AddGift, Gift, OwnGift } from '../components/Gift.tsx'
import { HeaderPattern, patternFor } from '../components/Pattern.tsx'
import { useToast } from '../components/Toast.tsx'
import { BackIcon, cx, ErrorNote, PlusIcon, Spinner, textLink } from '../components/ui.tsx'
import { tagLetter } from '../lib/names.ts'
import { occasionTitle } from '../lib/occasions.ts'
import { rememberLastGroup, rememberSeenMembers, seenMembers } from '../lib/storage.ts'
import { applyGroupColor, ribbonColor, useDark } from '../lib/theme.ts'
import { AddPersonSheet } from './AddPersonSheet.tsx'
import { GroupBanners } from './GroupBanners.tsx'

type GroupContextValue = {
  group: GroupDetail
  openCapture: (defaults?: CaptureDefaults) => void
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
  const [captureOpen, setCaptureOpen] = useState(false)
  const [captureDefaults, setCaptureDefaults] = useState<CaptureDefaults>({})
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

  // Gemerkte Einträge sind angekommen.
  useEffect(() => {
    const off = onArrived((n) => toast.show(ui.outbox.arrived(n)))
    return () => {
      off()
    }
  }, [toast])

  const openCapture = useCallback((defaults: CaptureDefaults = {}) => {
    setCaptureDefaults(defaults)
    setCaptureOpen(true)
  }, [])

  const context = useMemo(() => (group ? { group, openCapture } : null), [group, openCapture])

  if (query.isPending) return <Spinner />
  const gone = query.error instanceof ApiError && query.error.status === 404
  // Ohne Netz geht es mit dem gemerkten Stand weiter.
  if (gone || !group || !context) {
    return (
      <div className="mx-auto max-w-md p-6">
        <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
        <div className="flex flex-col items-start">
          {gone ? (
            <Link to="/konto" search={{ next: `/g/${groupId}` }} className={cx(textLink, 'px-5')}>
              {ui.start.signIn}
            </Link>
          ) : null}
          <Link to="/" search={{ all: true }} className={cx(textLink, 'px-5')}>
            {ui.common.back}
          </Link>
        </div>
      </div>
    )
  }

  return (
    <GroupContext.Provider value={context}>
      <div className="min-h-dvh pb-32">
        <GroupHeader group={group} />
        <div className="mx-auto w-full max-w-6xl lg:grid lg:grid-cols-[minmax(340px,420px)_1fr] lg:gap-8 lg:px-6">
          <aside className="hidden lg:block">
            <PeopleGrid group={group} />
          </aside>
          <main className="min-w-0">
            <Outlet />
          </main>
        </div>
        <BottomBar group={group} />
      </div>
      <CaptureSheet
        group={group}
        isOpen={captureOpen}
        onOpenChange={setCaptureOpen}
        defaults={captureDefaults}
      />
    </GroupContext.Provider>
  )
}

/**
 * Kopfbereich in der Gruppenfarbe mit Wellenkante. Das Muster und die
 * Unterzeile kommen vom nächsten Anlass („Bens Geburtstag ist in 3 Wochen“).
 * Texte bleiben schmaler als 75 %, damit kein Muster dahinter liegt.
 */
function GroupHeader({ group }: { group: GroupDetail }) {
  const matchRoute = useMatchRoute()
  const dark = useDark()
  const isHome = Boolean(matchRoute({ to: '/g/$groupId', params: { groupId: group.id } }))
  const next = group.nextOccasion
  const colors = [
    'var(--c-on-brand)',
    ribbonColor(group.color, 0, dark),
    ribbonColor(group.color, 1, dark),
    ribbonColor(group.color, 2, dark),
  ] as const
  return (
    <header className="on-brand relative bg-brand text-on-brand">
      <HeaderPattern kind={patternFor(next?.type)} colors={colors} full={isHome} />
      <OutboxPill groupId={group.id} />
      <div
        className={cx(
          'relative mx-auto flex max-w-6xl flex-col px-6',
          isHome ? 'pb-14 pt-14' : 'pb-4 pt-6',
        )}
      >
        {!isHome ? (
          <Link
            to="/g/$groupId"
            params={{ groupId: group.id }}
            className="-ml-2 mb-1 inline-flex min-h-11 w-fit items-center gap-1 rounded-chip pr-3 font-semibold lg:hidden"
          >
            <BackIcon />
            {ui.group.navGroup}
          </Link>
        ) : null}
        <h1
          className={cx(
            'w-fit max-w-[75%] font-display leading-none',
            isHome ? 'text-[40px]' : 'text-[28px]',
          )}
        >
          {group.name}
        </h1>
        {isHome ? (
          <p className="mt-2 w-fit max-w-[75%] text-lg font-semibold">
            {next
              ? ui.group.nextOccasion(occasionTitle(next), next.daysUntil)
              : ui.group.subtitlePeople(group.members.length)}
          </p>
        ) : null}
      </div>
      <div className="wave-edge absolute inset-x-0 top-full" aria-hidden="true" />
    </header>
  )
}

/** Hinweis oben rechts, solange Einträge auf Empfang warten. */
function OutboxPill({ groupId }: { groupId: string }) {
  const waiting = useOutbox(groupId).filter((e) => !e.failed).length
  if (waiting === 0) return null
  return (
    <p
      role="status"
      className="absolute right-4 top-3 z-10 rounded-chip bg-surface px-3 py-1 text-[14px] font-semibold text-ink"
    >
      {ui.outbox.pending(waiting)}
    </p>
  )
}

/** Alle Personen als Päckchen. Das eigene bleibt zu und öffnet die Einstellungen. */
export function PeopleGrid({ group }: { group: GroupDetail }) {
  const dark = useDark()
  const navigate = useNavigate()
  const reduceMotion = useReducedMotion()
  const [wiggle, setWiggle] = useState(0)
  const [addOpen, setAddOpen] = useState(false)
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
                  () =>
                    void navigate({
                      to: '/g/$groupId/einstellungen',
                      params: { groupId: group.id },
                    }),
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
              onPress={() => setAddOpen(true)}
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
      {others.length === 0 ? (
        <div className="mt-8 flex flex-col items-start gap-3">
          <p className="text-ink">{ui.group.emptyGroup}</p>
          <Link to="/g/$groupId/einstellungen" params={{ groupId: group.id }} className={textLink}>
            {ui.group.invite}
          </Link>
        </div>
      ) : null}
      <AddPersonSheet group={group} isOpen={addOpen} onOpenChange={setAddOpen} />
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
        <PeopleGrid group={group} />
      </div>
      <p className="hidden p-10 pt-16 text-lg text-muted lg:block">{ui.group.pickPerson}</p>
    </>
  )
}

/** Untere Leiste: Gruppe · Plus · Anlässe. Die Einstellungen öffnet das eigene Päckchen. */
function BottomBar({ group }: { group: GroupDetail }) {
  const { openCapture } = useGroupContext()
  const matchRoute = useMatchRoute()
  const onOccasions =
    Boolean(matchRoute({ to: '/g/$groupId/anlaesse', params: { groupId: group.id } })) ||
    Boolean(
      matchRoute({
        to: '/g/$groupId/anlass/$occasionId',
        params: { groupId: group.id },
        fuzzy: true,
      }),
    )
  const memberMatch = matchRoute({
    to: '/g/$groupId/p/$memberId',
    params: { groupId: group.id },
    fuzzy: true,
  })
  const currentMember =
    memberMatch && typeof memberMatch === 'object' && 'memberId' in memberMatch
      ? String(memberMatch.memberId)
      : null
  // Farbe nie doppelt setzen: Bei zwei Textfarben gewinnt die Reihenfolge im
  // CSS, nicht die in der Klasse.
  const navClass =
    'flex min-h-12 min-w-24 items-center justify-center rounded-button px-4 text-[17px] font-semibold'
  return (
    <nav
      aria-label={group.name}
      className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-line bg-surface pb-[env(safe-area-inset-bottom)]"
    >
      <div className="relative mx-auto flex h-20 max-w-md items-center justify-between px-4">
        <Link
          to="/g/$groupId"
          params={{ groupId: group.id }}
          className={navClass}
          activeOptions={{ exact: true }}
          activeProps={{ className: 'text-ink', 'aria-current': 'page' }}
          inactiveProps={{ className: 'text-muted' }}
        >
          {ui.group.navGroup}
        </Link>
        {group.archivedAt === null ? (
          <div className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 rounded-[36px] bg-surface p-2">
            <AriaButton
              aria-label={ui.group.add}
              onPress={() => openCapture(currentMember ? { recipientIds: [currentMember] } : {})}
              className="flex size-[76px] items-center justify-center rounded-plus bg-brand text-on-brand data-[pressed]:opacity-80"
            >
              <PlusIcon size={34} />
            </AriaButton>
          </div>
        ) : null}
        <Link
          to="/g/$groupId/anlaesse"
          params={{ groupId: group.id }}
          className={cx(navClass, onOccasions ? 'text-ink' : 'text-muted')}
          aria-current={onOccasions ? 'page' : undefined}
        >
          {ui.group.navOccasions}
        </Link>
      </div>
    </nav>
  )
}
