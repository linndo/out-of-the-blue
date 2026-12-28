import type { GroupColor, GroupMode } from '@psst/contract'
import { berlinToday, INVITE_ALPHABET, LIMITS } from '@psst/contract'
import { ui } from '@psst/contract/de'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { Button as AriaButton } from 'react-aria-components'
import { api, errorText, unwrap } from '../api/client.ts'
import { keys, useAccount, useGroups } from '../api/queries.ts'
import { Gift } from '../components/Gift.tsx'
import {
  BackIcon,
  Button,
  DateField,
  ErrorNote,
  Field,
  Segmented,
  Spinner,
} from '../components/ui.tsx'
import { lastGroup } from '../lib/storage.ts'
import { parsePrice } from '../lib/text.ts'
import { applyGroupColor, groupHex, swatchRibbon, useDark } from '../lib/theme.ts'
import { ColorPicker } from './SettingsPage.tsx'

let redirectedOnce = false

export function PageShell({
  children,
  back,
  backTo,
}: {
  children: React.ReactNode
  back?: boolean
  /** Pfad statt der Startseite. */
  backTo?: string | undefined
}) {
  const router = useRouter()
  useEffect(() => applyGroupColor(null), [])
  const backClass =
    '-ml-2 inline-flex min-h-11 w-fit items-center gap-1 rounded-chip pr-3 font-semibold text-ink'
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-5 pb-10 pt-6">
      {backTo ? (
        <AriaButton className={backClass} onPress={() => router.history.push(backTo)}>
          <BackIcon />
          {ui.common.back}
        </AriaButton>
      ) : back ? (
        <Link to="/" search={{ all: true }} className={backClass}>
          <BackIcon />
          {ui.common.back}
        </Link>
      ) : null}
      {children}
    </div>
  )
}

export function StartPage() {
  const query = useGroups()
  const account = useAccount().data
  const navigate = useNavigate()
  const search = useSearch({ from: '/' })
  const dark = useDark()

  // Beim Öffnen der App direkt in die zuletzt benutzte Gruppe.
  useEffect(() => {
    if (redirectedOnce || search.all || !query.data) return
    redirectedOnce = true
    const last = lastGroup()
    const target =
      query.data.find((g) => g.id === last) ?? (query.data.length === 1 ? query.data[0] : null)
    if (target) void navigate({ to: '/g/$groupId', params: { groupId: target.id }, replace: true })
  }, [query.data, navigate, search.all])

  return (
    <PageShell>
      <div className="flex flex-col items-start gap-3 pt-10">
        <Gift
          color={groupHex('raspberry', dark)}
          ribbon={swatchRibbon('raspberry', dark)}
          size={88}
        />
        <h1 className="font-display text-[52px] leading-none text-ink">{ui.appName}</h1>
        <p className="text-lg text-ink">{ui.start.tagline}</p>
      </div>

      {query.isPending ? <Spinner /> : null}
      {query.error ? <ErrorNote error={query.error} onRetry={() => void query.refetch()} /> : null}

      {query.data && query.data.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-[15px] font-bold uppercase tracking-wide text-muted">
            {ui.start.yourGroups}
          </h2>
          <ul className="rounded-field bg-surface px-4">
            {query.data.map((g) => (
              <li key={g.id} className="border-b-2 border-line last:border-b-0">
                <Link
                  to="/g/$groupId"
                  params={{ groupId: g.id }}
                  className="flex min-h-16 items-center gap-3 py-2"
                >
                  <Gift
                    color={groupHex(g.color, dark)}
                    ribbon={swatchRibbon(g.color, dark)}
                    size={44}
                  />
                  <span>
                    <span className="block text-[17px] font-bold text-ink">{g.name}</span>
                    <span className="block text-[15px] text-muted">
                      {ui.start.asName(g.me.name)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="mt-auto flex flex-col gap-3">
        <Link
          to="/neu"
          className="flex min-h-14 items-center justify-center rounded-button bg-brand px-6 text-lg font-semibold text-on-brand"
        >
          {ui.start.createGroup}
        </Link>
        <Link
          to="/code"
          className="flex min-h-14 items-center justify-center rounded-button bg-soft px-6 text-lg font-semibold text-ink"
        >
          {ui.start.enterCode}
        </Link>
        <Link
          to="/konto"
          className="flex min-h-12 items-center justify-center font-semibold text-brand-ink underline underline-offset-4"
        >
          {account?.email ? ui.start.account : ui.start.signIn}
        </Link>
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

  useEffect(() => {
    document.documentElement.dataset.color = color
  }, [color])

  const santa = mode === 'secret_santa'
  const valid = name.trim() && myName.trim() && (!santa || roundDate)

  return (
    <PageShell back>
      <h1 className="font-display text-[36px] leading-none">{ui.newGroup.title}</h1>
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
    <PageShell back>
      <h1 className="font-display text-[36px] leading-none">{ui.enterCode.title}</h1>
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
