import type { GroupColor, GroupMode } from '@psst/contract'
import { berlinToday, INVITE_ALPHABET, LIMITS } from '@psst/contract'
import { ui } from '@psst/contract/de'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useRouter } from '@tanstack/react-router'
import { type ReactNode, useEffect, useState } from 'react'
import { Button as AriaButton } from 'react-aria-components'
import { api, errorText, unwrap } from '../api/client.ts'
import { keys, useAccount, useGroups } from '../api/queries.ts'
import { Gift } from '../components/Gift.tsx'
import { PageHeader } from '../components/PageHeader.tsx'
import {
  BackIcon,
  Button,
  backLink,
  cx,
  DateField,
  ErrorNote,
  Field,
  Segmented,
  Spinner,
  textLink,
} from '../components/ui.tsx'
import { parsePrice } from '../lib/text.ts'
import { applyGroupColor, groupHex, swatchRibbon, useDark } from '../lib/theme.ts'
import { ColorPicker } from './SettingsPage.tsx'

/**
 * Seite außerhalb einer Gruppe, mit demselben Kopf wie in der Gruppe.
 * `columns`: am Computer zwei Spalten, wie dort.
 */
export function PageShell({
  title,
  subtitle,
  color,
  back,
  columns = false,
  children,
}: {
  title: string
  subtitle?: string | undefined
  color?: GroupColor | undefined
  /** Pfad für „Zurück“. */
  back?: string
  columns?: boolean
  children: ReactNode
}) {
  const router = useRouter()
  useEffect(() => applyGroupColor(color ?? null), [color])
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} color={color ?? 'raspberry'} />
      <main className="mx-auto w-full max-w-6xl px-5 pt-6 lg:px-6">
        {back ? (
          <AriaButton className={cx(backLink, 'mb-2')} onPress={() => router.history.push(back)}>
            <BackIcon />
            {ui.common.back}
          </AriaButton>
        ) : null}
        <div
          className={
            columns
              ? 'grid gap-10 pt-4 lg:grid-cols-[minmax(340px,420px)_1fr] lg:gap-16'
              : cx('flex max-w-md flex-col gap-6', !back && 'pt-4')
          }
        >
          {children}
        </div>
      </main>
    </>
  )
}

const bigLink =
  'flex min-h-14 items-center justify-center rounded-button px-6 text-lg font-semibold'

/** Start: alle eigenen Gruppen. Hier öffnet die App. */
export function StartPage() {
  const query = useGroups()
  const account = useAccount().data
  const dark = useDark()
  const groups = query.data ?? []
  const some = groups.length > 0

  return (
    <PageShell title={ui.appName} subtitle={ui.start.tagline} columns>
      {some ? (
        <section aria-labelledby="groups">
          <h2 id="groups" className="mb-2 text-[15px] font-bold uppercase tracking-wide text-muted">
            {ui.start.yourGroups}
          </h2>
          <ul className="rounded-field bg-surface px-4">
            {groups.map((g) => (
              <li key={g.id} className="border-b-2 border-line last:border-b-0">
                <Link
                  to="/g/$groupId"
                  params={{ groupId: g.id }}
                  className="flex min-h-20 items-center gap-4 py-3"
                >
                  <Gift
                    color={groupHex(g.color, dark)}
                    ribbon={swatchRibbon(g.color, dark)}
                    size={52}
                  />
                  <span className="min-w-0">
                    <span className="block break-words text-[19px] font-bold leading-tight text-ink">
                      {g.name}
                    </span>
                    <span className="block text-[15px] text-muted">
                      {ui.start.asName(g.me.name)}
                      {g.archivedAt ? ` · ${ui.start.archived}` : null}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <div>
          {query.isPending ? <Spinner /> : null}
          {query.error ? (
            <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
          ) : null}
          {query.data ? (
            <Gift
              color={groupHex('raspberry', dark)}
              ribbon={swatchRibbon('raspberry', dark)}
              size={132}
              className="mx-auto lg:mx-0"
            />
          ) : null}
        </div>
      )}

      <div className="flex max-w-md flex-col gap-3">
        <Link
          to="/neu"
          className={cx(bigLink, some ? 'bg-soft text-ink' : 'bg-brand text-on-brand')}
        >
          {ui.start.createGroup}
        </Link>
        <Link to="/code" className={cx(bigLink, 'bg-soft text-ink')}>
          {ui.start.enterCode}
        </Link>
        {!some && account?.email === null ? (
          <Link to="/konto" className={cx(textLink, 'self-center')}>
            {ui.start.signIn}
          </Link>
        ) : null}
      </div>
    </PageShell>
  )
}

export function NewGroupPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [color, setColor] = useState<GroupColor>('raspberry')
  const [myName, setMyName] = useState('')
  const [mode, setMode] = useState<GroupMode>('friends')
  const [roundDate, setRoundDate] = useState('')
  const [budget, setBudget] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const today = berlinToday()

  const santa = mode === 'secret_santa'
  const valid = name.trim() && myName.trim() && (!santa || roundDate)

  return (
    <PageShell title={ui.newGroup.title} color={color} back="/">
      <form
        className="flex flex-col gap-6"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!valid || busy) return
          const budgetCents = santa ? parsePrice(budget) : null
          if (budgetCents === 'invalid') {
            setError(ui.common.priceInvalid)
            return
          }
          setBusy(true)
          setError(null)
          try {
            const group = await unwrap(
              api.groups.$post({
                json: {
                  name: name.trim(),
                  color,
                  myName: myName.trim(),
                  ...(santa
                    ? {
                        mode: 'secret_santa' as const,
                        round: { title: ui.round.titleDefault, date: roundDate, budgetCents },
                      }
                    : {}),
                },
              }),
            )
            qc.setQueryData(keys.group(group.id), group)
            void qc.invalidateQueries({ queryKey: keys.groups })
            await navigate({ to: '/g/$groupId', params: { groupId: group.id } })
          } catch (err) {
            setError(errorText(err))
          } finally {
            setBusy(false)
          }
        }}
      >
        <Field
          label={ui.newGroup.groupName}
          value={name}
          onChange={setName}
          placeholder={ui.newGroup.groupNamePlaceholder}
          maxLength={LIMITS.groupName}
          autoFocus
        />
        <ColorPicker value={color} onChange={setColor} />
        <Field
          label={ui.newGroup.myName}
          value={myName}
          onChange={setMyName}
          placeholder={ui.newGroup.myNamePlaceholder}
          maxLength={LIMITS.memberName}
        />
        <div className="flex flex-col gap-1.5">
          <span className="text-[15px] font-semibold text-ink">{ui.newGroup.mode}</span>
          <Segmented
            label={ui.newGroup.mode}
            value={mode}
            onChange={setMode}
            options={[
              { id: 'friends', label: ui.newGroup.modeFriends },
              { id: 'secret_santa', label: ui.newGroup.modeSanta },
            ]}
          />
          <span className="text-[14px] text-muted">
            {santa ? ui.newGroup.modeSantaHint : ui.newGroup.modeFriendsHint}
          </span>
        </div>
        {santa ? (
          <>
            <DateField
              label={ui.newGroup.roundDate}
              value={roundDate}
              onChange={setRoundDate}
              min={today}
              isRequired
            />
            <Field
              label={ui.newGroup.roundBudget}
              value={budget}
              onChange={setBudget}
              inputMode="decimal"
              placeholder={ui.round.budgetPlaceholder}
            />
          </>
        ) : null}
        {error ? (
          <p role="alert" className="font-semibold text-veto">
            {error}
          </p>
        ) : null}
        <Button type="submit" size="lg" isDisabled={!valid || busy}>
          {ui.newGroup.submit}
        </Button>
      </form>
    </PageShell>
  )
}

export function EnterCodePage() {
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const normalized = code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
  return (
    <PageShell title={ui.enterCode.title} back="/">
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          const ok =
            normalized.length === LIMITS.inviteCodeLength &&
            [...normalized].every((ch) => INVITE_ALPHABET.includes(ch))
          if (!ok) {
            setError(ui.enterCode.invalid)
            return
          }
          void navigate({ to: '/e/$code', params: { code: normalized } })
        }}
      >
        <Field
          label={ui.enterCode.label}
          value={code}
          onChange={(v) => {
            setCode(v)
            setError(null)
          }}
          autoFocus
          maxLength={16}
          description={ui.enterCode.hint}
          className="[&_input]:font-mono [&_input]:text-xl [&_input]:uppercase [&_input]:tracking-[0.2em]"
        />
        {error ? (
          <p role="alert" className="font-semibold text-veto">
            {error}
          </p>
        ) : null}
        <Button type="submit" size="lg">
          {ui.enterCode.submit}
        </Button>
      </form>
    </PageShell>
  )
}
