import type { InviteInfo } from '@psst/contract'
import { LIMITS } from '@psst/contract'
import { ui } from '@psst/contract/de'
import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { Button as AriaButton } from 'react-aria-components'
import { ApiError, api, errorText, unwrap } from '../api/client.ts'
import { useOutbox } from '../api/outbox.ts'
import { useAccount, useInvite } from '../api/queries.ts'
import { Gift } from '../components/Gift.tsx'
import { BirthdayFields, Button, Confirm, cx, Field, Spinner } from '../components/ui.tsx'
import { clearCaches } from '../lib/caches.ts'
import { tagLetter } from '../lib/names.ts'
import { applyGroupColor, ribbonColor, useDark } from '../lib/theme.ts'

/** Einladung per Link /e/{code}; auch für „Profil wechseln“. */
export function InvitePage() {
  const { code } = useParams({ from: '/e/$code' })
  const search = useSearch({ from: '/e/$code' })
  const query = useInvite(code.toUpperCase())
  const invite = query.data

  useEffect(() => {
    if (invite) applyGroupColor(invite.color)
  }, [invite])

  if (query.isPending) return <Spinner />
  if (!invite) {
    return (
      <div className="mx-auto max-w-md p-6">
        <p role="alert" className="text-lg">
          {query.error instanceof ApiError && query.error.status === 404
            ? ui.invite.notFound
            : errorText(query.error)}
        </p>
      </div>
    )
  }
  return (
    <InviteContent invite={invite} code={code.toUpperCase()} switching={Boolean(search.switch)} />
  )
}

function InviteContent({
  invite,
  code,
  switching,
}: {
  invite: InviteInfo
  code: string
  switching: boolean
}) {
  const dark = useDark()
  const navigate = useNavigate()
  const [confirmFor, setConfirmFor] = useState<{ id: string; name: string } | null>(null)
  const [newOpen, setNewOpen] = useState(false)
  const [name, setName] = useState('')
  const [day, setDay] = useState<number | null>(null)
  const [month, setMonth] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [locked, setLocked] = useState<string | null>(null)
  const account = useAccount().data
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null)
  const mine = invite.members.find((m) => m.id === invite.myMemberId)
  const waiting = useOutbox(invite.groupId).length

  /**
   * Profilwechsel leert alle Zwischenspeicher, auch gemerkte Einträge. Warten
   * noch welche auf Empfang, fragt die App vorher nach.
   */
  function guardSwitch(action: () => void) {
    if (invite.myMemberId && waiting > 0) setPendingAction(() => action)
    else action()
  }

  async function join(body: Parameters<(typeof api.invites)[':code']['join']['$post']>[0]['json']) {
    setBusy(true)
    setError(null)
    try {
      const result = await unwrap(api.invites[':code'].join.$post({ param: { code }, json: body }))
      // Profilwechsel: alle Zwischenspeicher leeren (Kernregel).
      if (invite.myMemberId && invite.myMemberId !== result.memberId)
        await clearCaches(invite.groupId)
      await navigate({ to: '/g/$groupId', params: { groupId: result.groupId } })
    } catch (err) {
      if (err instanceof ApiError && err.code === 'profile_in_use' && body.memberId) {
        const m = invite.members.find((x) => x.id === body.memberId)
        if (m) setConfirmFor({ id: m.id, name: m.name })
      } else {
        setError(errorText(err))
      }
    } finally {
      setBusy(false)
    }
  }

  function pick(member: InviteInfo['members'][number]) {
    if (member.id === invite.myMemberId) {
      void navigate({ to: '/g/$groupId', params: { groupId: invite.groupId } })
    } else if (member.isLocked) {
      // Gesichert: nur mit dem zugehörigen Konto.
      if (account?.email) setError(ui.account.lockedOther)
      else setLocked(member.name)
    } else if (member.inUse) {
      guardSwitch(() => setConfirmFor({ id: member.id, name: member.name }))
    } else {
      guardSwitch(() => void join({ memberId: member.id }))
    }
  }

  return (
    <div className="min-h-dvh pb-10">
      <header className="on-brand relative bg-brand px-6 pb-6 pt-12 text-on-brand">
        <h1 className="mx-auto max-w-md font-display text-[40px] leading-none">{invite.name}</h1>
        <div className="wave-edge absolute inset-x-0 top-full" aria-hidden="true" />
      </header>
      <div className="mx-auto flex max-w-md flex-col gap-6 px-5 pt-10">
        {mine && !switching ? (
          <div className="flex flex-col items-start gap-3 rounded-field bg-surface p-4">
            <p className="text-lg">{ui.invite.alreadyMember(mine.name)}</p>
            <Button
              onPress={() =>
                void navigate({ to: '/g/$groupId', params: { groupId: invite.groupId } })
              }
            >
              {ui.invite.continue}
            </Button>
          </div>
        ) : null}

        <div>
          <h2 className="font-display text-[28px] leading-tight">
            {switching ? ui.invite.switchTitle : ui.invite.whoAreYou}
          </h2>
          <p className="text-muted">{ui.invite.tapYourself}</p>
        </div>

        <ul className="grid grid-cols-3 gap-x-2 gap-y-5">
          {invite.members.map((m) => (
            <li key={m.id}>
              <AriaButton
                onPress={() => pick(m)}
                isDisabled={busy}
                className={cx(
                  'flex w-full flex-col items-center rounded-chip border-[3px] border-transparent p-1 text-center',
                  m.id === invite.myMemberId && 'border-brand-ink bg-surface',
                )}
              >
                <Gift
                  color="var(--c-brand)"
                  ribbon={ribbonColor(invite.color, m.colorIndex, dark)}
                  letter={tagLetter(m.name)}
                  size={84}
                  className={cx(m.isLocked && 'opacity-50')}
                />
                <span className="mt-1 line-clamp-2 text-[17px] font-bold leading-tight">
                  {m.name}
                </span>
                {m.isLocked ? (
                  <span className="text-[14px] text-muted">{ui.settings.isSecured}</span>
                ) : null}
              </AriaButton>
            </li>
          ))}
        </ul>

        {newOpen ? (
          <form
            className="flex flex-col gap-4 rounded-field bg-surface p-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (name.trim()) {
                const newMember = { name: name.trim(), birthDay: day, birthMonth: month }
                guardSwitch(() => void join({ newMember }))
              }
            }}
          >
            <Field
              label={ui.invite.yourName}
              value={name}
              onChange={setName}
              autoFocus
              maxLength={LIMITS.memberName}
            />
            <BirthdayFields
              day={day}
              month={month}
              onChange={(d, m) => {
                setDay(d)
                setMonth(m)
              }}
            />
            <Button type="submit" size="lg" isDisabled={!name.trim() || busy}>
              {ui.invite.join}
            </Button>
          </form>
        ) : (
          <Button variant="secondary" size="lg" onPress={() => setNewOpen(true)}>
            {ui.invite.imNew}
          </Button>
        )}

        {error ? (
          <p role="alert" className="font-semibold text-veto">
            {error}
          </p>
        ) : null}
      </div>

      <Confirm
        isOpen={confirmFor !== null}
        onOpenChange={(open) => !open && setConfirmFor(null)}
        title={ui.invite.reallyTitle(confirmFor?.name ?? '')}
        text={ui.invite.reallyText(confirmFor?.name ?? '')}
        confirmLabel={ui.invite.reallyYes(confirmFor?.name ?? '')}
        onConfirm={() => {
          if (confirmFor) void join({ memberId: confirmFor.id, confirmInUse: true })
        }}
      />
      <Confirm
        isOpen={locked !== null}
        onOpenChange={(open) => !open && setLocked(null)}
        title={ui.account.lockedTitle(locked ?? '')}
        text={ui.account.lockedText}
        confirmLabel={ui.account.submit}
        onConfirm={() =>
          void navigate({
            to: '/konto',
            search: { next: `/e/${code}${switching ? '?switch=true' : ''}` },
          })
        }
      />
      <Confirm
        isOpen={pendingAction !== null}
        onOpenChange={(open) => !open && setPendingAction(null)}
        title={ui.invite.pendingTitle}
        text={ui.invite.pendingText(waiting)}
        confirmLabel={ui.invite.pendingYes}
        danger
        onConfirm={() => {
          const action = pendingAction
          setPendingAction(null)
          action?.()
        }}
      />
    </div>
  )
}
