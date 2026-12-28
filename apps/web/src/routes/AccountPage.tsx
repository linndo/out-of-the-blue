import { LIMITS } from '@psst/contract'
import { ui } from '@psst/contract/de'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import { useState } from 'react'
import { api, ensureSession, errorText, unwrap } from '../api/client.ts'
import { flushOutbox, useWaitingCount } from '../api/outbox.ts'
import { useAccount } from '../api/queries.ts'
import { useToast } from '../components/Toast.tsx'
import { Button, Confirm, ErrorNote, Field, Spinner } from '../components/ui.tsx'
import { clearEverything } from '../lib/caches.ts'
import { PageShell } from './StartPages.tsx'

/** Anmelden mit Code per E-Mail; angemeldet: abmelden oder Konto löschen. */
export function AccountPage() {
  const query = useAccount()
  const { next } = useSearch({ from: '/konto' })
  return (
    <PageShell back backTo={next?.split('?')[0]}>
      {query.isPending ? <Spinner /> : null}
      {query.error && !query.data ? (
        <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
      ) : null}
      {query.data ? (
        query.data.email ? (
          <ManageAccount email={query.data.email} />
        ) : (
          <SignIn />
        )
      ) : null}
    </PageShell>
  )
}

function SignIn() {
  const toast = useToast()
  const router = useRouter()
  const { next } = useSearch({ from: '/konto' })
  const waiting = useWaitingCount()
  const [email, setEmail] = useState('')
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [askPending, setAskPending] = useState(false)

  async function run(fn: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  const sendCode = (address: string) =>
    run(async () => {
      await unwrap(api.account.code.$post({ json: { email: address } }))
      if (sentTo) toast.show(ui.account.newCodeSent)
      setSentTo(address)
      setCode('')
    })

  /**
   * Hat das Konto in einer Gruppe schon ein Profil, gilt danach dieses. Das ist
   * ein Profilwechsel: Erst Wartendes senden, sonst nachfragen, dann alle
   * Zwischenspeicher leeren (Kernregel).
   */
  const signIn = (address: string, evenIfWaiting = false) =>
    run(async () => {
      if (waiting > 0 && !evenIfWaiting) {
        if ((await flushOutbox()) > 0) {
          setAskPending(true)
          return
        }
      }
      const before = await unwrap(api.groups.$get())
      await unwrap(api.account['sign-in'].$post({ json: { email: address, code } }))
      await clearEverything({ keepOutbox: true })
      const after = await unwrap(api.groups.$get()).catch(() => [])
      const changed = after.find((g) =>
        before.some((old) => old.id === g.id && old.me.id !== g.me.id),
      )
      if (changed) toast.show(ui.account.nowSomeoneElse(changed.me.name))
      // Fragt die nächste Seite gleich nach dem Sichern, läge der Hinweis über dem Knopf.
      else if (!next?.endsWith('sichern=true')) toast.show(ui.account.signedIn)
      router.history.push(next ?? '/?all=true')
    })

  if (!sentTo) {
    const address = email.trim()
    return (
      <>
        <h1 className="font-display text-[36px] leading-none">{ui.account.signInTitle}</h1>
        <p className="text-lg">{ui.account.signInText}</p>
        <form
          noValidate
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault()
            if (/^\S+@\S+\.\S+$/.test(address)) void sendCode(address)
            else setError(ui.account.emailInvalid)
          }}
        >
          <Field
            label={ui.account.email}
            value={email}
            onChange={(v) => {
              setEmail(v)
              setError(null)
            }}
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder={ui.account.emailPlaceholder}
            maxLength={LIMITS.email}
            autoFocus
          />
          <FormError text={error} />
          <Button type="submit" size="lg" isDisabled={busy || !address}>
            {ui.account.sendCode}
          </Button>
        </form>
      </>
    )
  }

  return (
    <>
      <h1 className="font-display text-[36px] leading-none">{ui.account.signInTitle}</h1>
      <div className="flex flex-col gap-1">
        <p className="break-words text-lg">{ui.account.codeSent(sentTo)}</p>
        <p className="text-muted">{ui.account.codeHint}</p>
      </div>
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (code.length === 6) void signIn(sentTo)
        }}
      >
        <Field
          label={ui.account.code}
          value={code}
          // Auch „123 456“ aus der Zwischenablage annehmen.
          onChange={(v) => {
            setCode(v.replace(/\D/g, '').slice(0, 6))
            setError(null)
          }}
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          className="[&_input]:font-mono [&_input]:text-2xl [&_input]:tracking-[0.3em]"
        />
        <FormError text={error} />
        <Button type="submit" size="lg" isDisabled={busy || code.length !== 6}>
          {ui.account.submit}
        </Button>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" isDisabled={busy} onPress={() => void sendCode(sentTo)}>
            {ui.account.newCode}
          </Button>
          <Button
            variant="quiet"
            isDisabled={busy}
            onPress={() => {
              setSentTo(null)
              setError(null)
            }}
          >
            {ui.account.otherEmail}
          </Button>
        </div>
      </form>
      <Confirm
        isOpen={askPending}
        onOpenChange={setAskPending}
        title={ui.account.pendingTitle}
        text={ui.account.pendingText(waiting)}
        confirmLabel={ui.account.pendingYes}
        danger
        onConfirm={() => void signIn(sentTo, true)}
      />
    </>
  )
}

function ManageAccount({ email }: { email: string }) {
  const toast = useToast()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const waiting = useWaitingCount()
  const [confirm, setConfirm] = useState<null | 'signOut' | 'delete'>(null)
  const [busy, setBusy] = useState(false)

  async function act(fn: () => Promise<void>, done: string) {
    setBusy(true)
    try {
      await fn()
      toast.show(done)
    } catch (err) {
      toast.show(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <h1 className="font-display text-[36px] leading-none">{ui.account.title}</h1>
      <p className="break-words text-lg">{ui.account.signedInAs(email)}</p>
      <div className="flex flex-col gap-3">
        <Button variant="secondary" isDisabled={busy} onPress={() => setConfirm('signOut')}>
          {ui.account.signOut}
        </Button>
        <Button variant="danger" isDisabled={busy} onPress={() => setConfirm('delete')}>
          {ui.account.delete}
        </Button>
      </div>
      <Confirm
        isOpen={confirm === 'signOut'}
        onOpenChange={() => setConfirm(null)}
        title={ui.account.signOutTitle}
        text={
          waiting > 0
            ? `${ui.account.signOutText} ${ui.account.signOutPending(waiting)}`
            : ui.account.signOutText
        }
        confirmLabel={ui.account.signOut}
        onConfirm={() =>
          void act(async () => {
            await unwrap(api.account.session.$delete())
            await clearEverything()
            await ensureSession()
            await navigate({ to: '/', search: { all: true } })
          }, ui.account.signedOut)
        }
      />
      <Confirm
        isOpen={confirm === 'delete'}
        onOpenChange={() => setConfirm(null)}
        title={ui.account.deleteTitle}
        text={ui.account.deleteText}
        confirmLabel={ui.account.delete}
        danger
        onConfirm={() =>
          void act(async () => {
            await unwrap(api.account.$delete())
            await qc.invalidateQueries()
            await navigate({ to: '/', search: { all: true } })
          }, ui.account.deleted)
        }
      />
    </>
  )
}

function FormError({ text }: { text: string | null }) {
  return text ? (
    <p role="alert" className="font-semibold text-veto">
      {text}
    </p>
  ) : null
}
