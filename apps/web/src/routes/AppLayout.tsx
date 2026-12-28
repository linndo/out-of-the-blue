// Rahmen um alle Seiten: die Leiste unten (Start · Plus · Profil) und das
// Festhalten. Beides bleibt überall gleich, auch in einer Gruppe.
import { ui } from '@psst/contract/de'
import { useQueryClient } from '@tanstack/react-query'
import { Link, Outlet, useLocation, useParams } from '@tanstack/react-router'
import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { Button as AriaButton } from 'react-aria-components'
import { ApiError, errorText } from '../api/client.ts'
import { onArrived } from '../api/outbox.ts'
import { groupQuery, useGroup, useGroups } from '../api/queries.ts'
import { type CaptureDefaults, CaptureSheet } from '../components/CaptureSheet.tsx'
import { useToast } from '../components/Toast.tsx'
import { cx, HomeIcon, PlusIcon, ProfileIcon } from '../components/ui.tsx'
import { lastGroup } from '../lib/storage.ts'
import { applyGroupColor, currentGroupColor } from '../lib/theme.ts'

type OpenCapture = (groupId: string, defaults?: CaptureDefaults) => void

const CaptureContext = createContext<OpenCapture>(() => {})

/** Öffnet „Was ist dir aufgefallen?“ für eine Gruppe. */
export const useCapture = () => useContext(CaptureContext)

type Request = { groupId: string; defaults: CaptureDefaults }

export function AppLayout() {
  const toast = useToast()
  const groups = useGroups().data ?? []
  // Seite in einer Gruppe: Das Plus gilt für diese Gruppe, bei einer Person für sie.
  const here = useParams({ strict: false })
  const [request, setRequest] = useState<Request | null>(null)

  const writable = groups.filter((g) => g.archivedAt === null)
  const usual = writable.find((g) => g.id === lastGroup()) ?? writable[0]
  const groupId = request?.groupId ?? here.groupId ?? usual?.id

  const open = useCallback<OpenCapture>(
    (id, defaults = {}) => setRequest({ groupId: id, defaults }),
    [],
  )

  // Gemerkte Einträge sind angekommen.
  useEffect(() => {
    const off = onArrived((n) => toast.show(ui.outbox.arrived(n)))
    return () => {
      off()
    }
  }, [toast])

  return (
    <CaptureContext.Provider value={open}>
      <div className="min-h-dvh pb-32">
        <Outlet />
      </div>
      <nav
        aria-label={ui.nav.label}
        className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-line bg-surface pb-[env(safe-area-inset-bottom)]"
      >
        <div className="relative mx-auto grid h-20 max-w-md grid-cols-[1fr_104px_1fr] items-center px-4">
          <BarLink to="/" />
          <span>
            {groupId ? (
              <Capture
                key={here.groupId ?? 'start'}
                groupId={groupId}
                choices={here.groupId ? [] : writable}
                request={request}
                onOpen={() =>
                  open(groupId, here.memberId ? { recipientIds: [here.memberId] } : undefined)
                }
                onChoose={(id) => setRequest((r) => r && { ...r, groupId: id })}
                onClose={() => setRequest(null)}
              />
            ) : null}
          </span>
          <BarLink to="/profil" groupId={here.groupId} />
        </div>
      </nav>
    </CaptureContext.Provider>
  )
}

function BarLink({ to, groupId }: { to: '/' | '/profil'; groupId?: string | undefined }) {
  const { pathname } = useLocation()
  const active = pathname === to || (to === '/profil' && pathname === '/konto')
  return (
    <Link
      to={to}
      search={to === '/profil' && groupId ? { gruppe: groupId } : {}}
      activeOptions={{ exact: true }}
      aria-current={active ? 'page' : undefined}
      className={cx(
        'flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-button text-[15px] font-semibold',
        active ? 'text-ink' : 'text-muted',
      )}
    >
      {to === '/' ? <HomeIcon /> : <ProfileIcon />}
      {to === '/' ? ui.nav.home : ui.nav.profile}
    </Link>
  )
}

/** Plus-Knopf mit seinem Blatt. In archivierten Gruppen gibt es beides nicht. */
function Capture({
  groupId,
  choices,
  request,
  onOpen,
  onChoose,
  onClose,
}: {
  groupId: string
  choices: { id: string; name: string }[]
  request: Request | null
  onOpen: () => void
  onChoose: (groupId: string) => void
  onClose: () => void
}) {
  const qc = useQueryClient()
  const toast = useToast()
  const { data: group, error } = useGroup(groupId)
  const gone = error instanceof ApiError && error.status === 404
  const isOpen = request !== null

  // Außerhalb der Gruppe nimmt die Seite beim Festhalten deren Farbe an.
  const color = isOpen ? group?.color : undefined
  useEffect(() => {
    if (!color) return
    const before = currentGroupColor()
    applyGroupColor(color)
    return () => applyGroupColor(before)
  }, [color])

  if (!group || gone || group.archivedAt !== null) return null
  return (
    <>
      <div className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 rounded-[36px] bg-surface p-2">
        <AriaButton
          aria-label={ui.group.add}
          onPress={onOpen}
          className="flex size-[76px] items-center justify-center rounded-plus bg-brand text-on-brand data-[pressed]:opacity-80"
        >
          <PlusIcon size={34} />
        </AriaButton>
      </div>
      <CaptureSheet
        group={group}
        choices={choices}
        // Erst laden, dann wechseln: So gehören die Päckchen immer zur Gruppe.
        onChoose={(id) =>
          void qc
            .ensureQueryData(groupQuery(id))
            .then(() => onChoose(id))
            .catch((err: unknown) => toast.show(errorText(err)))
        }
        isOpen={isOpen}
        onOpenChange={(open) => !open && onClose()}
        defaults={request?.defaults ?? NO_DEFAULTS}
      />
    </>
  )
}

const NO_DEFAULTS: CaptureDefaults = {}
