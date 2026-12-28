import type { GroupColor, Member } from '@psst/contract'
import { GROUP_COLORS, LIMITS } from '@psst/contract'
import { ui } from '@psst/contract/de'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { type ReactNode, useEffect, useState } from 'react'
import { Radio, RadioGroup } from 'react-aria-components'
import { api, errorText, unwrap } from '../api/client.ts'
import { useOutbox } from '../api/outbox.ts'
import { keys, useAccount, useUpdateGroup } from '../api/queries.ts'
import { Gift } from '../components/Gift.tsx'
import { useToast } from '../components/Toast.tsx'
import { BirthdayFields, Button, Confirm, Field, Segmented, textLink } from '../components/ui.tsx'
import { clearCaches } from '../lib/caches.ts'
import { promptInstall, useInstallState } from '../lib/install.ts'
import {
  groupHex,
  setThemeSetting,
  swatchRibbon,
  type ThemeSetting,
  useDark,
  useThemeSetting,
} from '../lib/theme.ts'
import { useGroupContext } from './GroupLayout.tsx'

/** Teilen-Menü des Geräts. Wer es ohne Teilen schließt, hat keinen Fehler gemacht. */
async function share(data: ShareData) {
  try {
    await navigator.share(data)
  } catch (err) {
    if (!(err instanceof DOMException && err.name === 'AbortError')) throw err
  }
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h3 className="text-[15px] font-bold uppercase tracking-wide text-muted">{title}</h3>
      {children}
    </section>
  )
}

export function SettingsPage() {
  const { group } = useGroupContext()
  const qc = useQueryClient()
  const toast = useToast()
  const navigate = useNavigate()
  const theme = useThemeSetting()
  const me = group.members.find((m) => m.isMe) as Member
  const isOrganizer = group.me.role === 'organizer'
  const writable = group.archivedAt === null
  const waiting = useOutbox(group.id).length
  const [confirm, setConfirm] = useState<
    null | 'leave' | 'delete' | 'renew' | { remove: Member } | { release: Member }
  >(null)

  const refresh = () => qc.invalidateQueries({ queryKey: keys.group(group.id) })
  const inviteUrl = `${window.location.origin}/e/${group.inviteCode}`

  async function act(fn: () => Promise<unknown>, done?: string) {
    try {
      await fn()
      if (done) toast.show(done)
    } catch (err) {
      toast.show(errorText(err))
    }
  }

  return (
    <div className="flex flex-col gap-10 px-5 pb-10 pt-10">
      <h2 className="font-display text-[32px] leading-none">{ui.settings.title}</h2>

      <Section title={ui.settings.you}>
        {writable ? (
          <ProfileForm member={me} onSaved={refresh} />
        ) : (
          <p className="font-semibold text-ink">{me.name}</p>
        )}
        <Link
          to="/e/$code"
          params={{ code: group.inviteCode }}
          search={{ switch: true }}
          className={textLink}
        >
          {ui.settings.notYou(me.name)}
        </Link>
      </Section>

      <AccountSection member={me} onSecured={refresh} />

      <Section title={ui.settings.appearance}>
        <Segmented<ThemeSetting>
          label={ui.settings.appearance}
          value={theme}
          onChange={setThemeSetting}
          options={[
            { id: 'system', label: ui.settings.themeSystem },
            { id: 'light', label: ui.settings.themeLight },
            { id: 'dark', label: ui.settings.themeDark },
          ]}
        />
      </Section>

      <InstallSection />

      <Section title={ui.settings.invite}>
        <p className="text-ink">{ui.settings.inviteHint}</p>
        <div className="flex flex-col gap-1 rounded-field bg-surface p-4">
          <span className="break-all font-semibold">{inviteUrl}</span>
          <span className="text-muted">
            {ui.settings.code}:{' '}
            <span className="font-mono text-lg tracking-widest text-ink">{group.inviteCode}</span>
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            onPress={() =>
              void act(async () => {
                if (typeof navigator.share === 'function') {
                  await share({
                    title: group.name,
                    text: ui.settings.shareText(group.name),
                    url: inviteUrl,
                  })
                } else {
                  await navigator.clipboard.writeText(inviteUrl)
                  toast.show(ui.settings.copied)
                }
              })
            }
          >
            {ui.settings.share}
          </Button>
          <Button
            variant="secondary"
            onPress={() =>
              void act(() => navigator.clipboard.writeText(inviteUrl), ui.settings.copied)
            }
          >
            {ui.settings.copyLink}
          </Button>
          {isOrganizer ? (
            <Button variant="secondary" onPress={() => setConfirm('renew')}>
              {ui.settings.renewCode}
            </Button>
          ) : null}
        </div>
      </Section>

      {writable ? (
        <Section title={ui.settings.group}>
          <GroupForm />
        </Section>
      ) : null}

      <Section title={ui.settings.people}>
        <ul className="rounded-field bg-surface px-4">
          {group.members.map((m) => (
            <li
              key={m.id}
              className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-b-2 border-line py-2 last:border-b-0"
            >
              <span>
                <span className="font-semibold">{m.name}</span>
                {m.role === 'organizer' ? (
                  <span className="text-muted"> · {ui.settings.organizer}</span>
                ) : null}
                {!m.hasDevice ? (
                  <span className="text-muted"> · {ui.settings.noDevice}</span>
                ) : null}
                {m.isSecured ? (
                  <span className="text-muted"> · {ui.settings.isSecured}</span>
                ) : null}
              </span>
              <span className="flex flex-wrap gap-1">
                {isOrganizer && m.isSecured ? (
                  <Button
                    variant="quiet"
                    size="sm"
                    className="px-2!"
                    aria-label={ui.settings.releaseOf(m.name)}
                    onPress={() => setConfirm({ release: m })}
                  >
                    {ui.settings.release}
                  </Button>
                ) : null}
                {isOrganizer && !m.isMe && m.role !== 'organizer' ? (
                  <Button
                    variant="quiet"
                    size="sm"
                    className="px-2!"
                    onPress={() => setConfirm({ remove: m })}
                  >
                    {ui.settings.remove}
                  </Button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
        <Link to="/g/$groupId/papierkorb" params={{ groupId: group.id }} className={textLink}>
          {ui.settings.trash}
        </Link>
      </Section>

      <div className="flex flex-col gap-3">
        <Button variant="secondary" onPress={() => setConfirm('leave')}>
          {ui.settings.leave}
        </Button>
        {isOrganizer ? (
          <Button variant="danger" onPress={() => setConfirm('delete')}>
            {ui.settings.deleteGroup}
          </Button>
        ) : null}
      </div>

      <Confirm
        isOpen={confirm === 'renew'}
        onOpenChange={() => setConfirm(null)}
        title={ui.settings.renewCode}
        text={ui.settings.renewCodeHint}
        confirmLabel={ui.settings.renewCode}
        onConfirm={() =>
          void act(async () => {
            await unwrap(api.groups[':id']['invite-code'].$post({ param: { id: group.id } }))
            await refresh()
          }, ui.settings.renewed)
        }
      />
      <Confirm
        isOpen={confirm === 'leave'}
        onOpenChange={() => setConfirm(null)}
        title={ui.settings.leaveTitle}
        text={waiting > 0 ? ui.settings.leaveTextPending(waiting) : ui.settings.leaveText}
        confirmLabel={ui.settings.leave}
        onConfirm={() =>
          void act(async () => {
            await unwrap(api.groups[':id'].access.$delete({ param: { id: group.id } }))
            await clearCaches(group.id)
            await navigate({ to: '/' })
          })
        }
      />
      <Confirm
        isOpen={confirm === 'delete'}
        onOpenChange={() => setConfirm(null)}
        title={ui.settings.deleteTitle}
        text={ui.settings.deleteText}
        confirmLabel={ui.settings.deleteGroup}
        danger
        onConfirm={() =>
          void act(async () => {
            await unwrap(api.groups[':id'].$delete({ param: { id: group.id } }))
            await clearCaches(group.id)
            await navigate({ to: '/' })
          })
        }
      />
      {confirm && typeof confirm === 'object' && 'release' in confirm ? (
        <Confirm
          isOpen
          onOpenChange={() => setConfirm(null)}
          title={ui.settings.releaseTitle(confirm.release.name)}
          text={ui.settings.releaseText}
          confirmLabel={ui.settings.release}
          onConfirm={() =>
            void act(async () => {
              await unwrap(api.members[':id'].release.$post({ param: { id: confirm.release.id } }))
              await refresh()
            }, ui.settings.released(confirm.release.name))
          }
        />
      ) : null}
      {confirm && typeof confirm === 'object' && 'remove' in confirm ? (
        <Confirm
          isOpen
          onOpenChange={() => setConfirm(null)}
          title={ui.settings.removeTitle(confirm.remove.name)}
          text={ui.settings.removeText}
          confirmLabel={ui.settings.remove}
          danger
          onConfirm={() =>
            void act(async () => {
              await unwrap(api.members[':id'].$delete({ param: { id: confirm.remove.id } }))
              await refresh()
            }, ui.settings.removed(confirm.remove.name))
          }
        />
      ) : null}
    </div>
  )
}

/** Konto: Profil sichern, mit dem Weg über die Anmeldung. */
function AccountSection({ member, onSecured }: { member: Member; onSecured: () => unknown }) {
  const { group } = useGroupContext()
  const toast = useToast()
  const navigate = useNavigate()
  const search = useSearch({ from: '/g/$groupId/einstellungen' })
  const email = useAccount().data?.email
  const here = `/g/${group.id}/einstellungen`
  const [asking, setAsking] = useState(false)

  // Direkt nach dem Anmelden für „Profil sichern“ weiterfragen, einmal.
  useEffect(() => {
    if (!search.sichern || !email) return
    if (!member.isSecured) setAsking(true)
    void navigate({
      to: '/g/$groupId/einstellungen',
      params: { groupId: group.id },
      replace: true,
    })
  }, [search.sichern, email, member.isSecured, navigate, group.id])

  // Solange unklar ist, ob das Gerät angemeldet ist (kein Netz), nichts zeigen.
  if (email === undefined) return null
  return (
    <Section title={ui.account.title}>
      <p className="text-ink">
        {email === null
          ? ui.account.guestText
          : member.isSecured
            ? ui.account.securedText
            : ui.account.unsecuredText}
      </p>
      {member.isSecured && email !== null ? null : (
        <Button
          className="w-fit"
          onPress={() =>
            email === null
              ? void navigate({ to: '/konto', search: { next: `${here}?sichern=true` } })
              : setAsking(true)
          }
        >
          {ui.account.secure}
        </Button>
      )}
      {email === null ? (
        <Link to="/konto" search={{ next: here }} className={textLink}>
          {ui.start.signIn}
        </Link>
      ) : (
        <div className="flex flex-col">
          <span className="break-words text-muted">{ui.account.signedInAs(email)}</span>
          <Link to="/konto" search={{ next: here }} className={textLink}>
            {ui.account.manage}
          </Link>
        </div>
      )}
      <Confirm
        isOpen={asking}
        onOpenChange={setAsking}
        title={ui.account.secureTitle(member.name)}
        text={ui.account.secureConfirmText}
        confirmLabel={ui.account.secure}
        onConfirm={async () => {
          try {
            await unwrap(api.members[':id'].secure.$post({ param: { id: member.id } }))
            await onSecured()
            toast.show(ui.account.secured)
          } catch (err) {
            toast.show(errorText(err))
          }
        }}
      />
    </Section>
  )
}

/** Symbol auf dem Startbildschirm: Knopf, Anleitung fürs iPhone oder „installiert“. */
function InstallSection() {
  const state = useInstallState()
  // Browser ohne Installation (z. B. Firefox am Computer): nichts anbieten.
  if (state === 'unsupported') return null
  return (
    <Section title={ui.settings.install}>
      {state === 'installed' ? (
        <p className="text-ink">{ui.settings.installed}</p>
      ) : (
        <>
          <p className="text-ink">{ui.settings.installHint}</p>
          {state === 'prompt' ? (
            <Button variant="secondary" className="w-fit" onPress={() => void promptInstall()}>
              {ui.settings.installButton}
            </Button>
          ) : null}
          {state === 'ios' ? <p className="text-muted">{ui.settings.installIos}</p> : null}
        </>
      )}
    </Section>
  )
}

function ProfileForm({ member, onSaved }: { member: Member; onSaved: () => void }) {
  const toast = useToast()
  const [name, setName] = useState(member.name)
  const [day, setDay] = useState(member.birthDay)
  const [month, setMonth] = useState(member.birthMonth)
  useEffect(() => {
    setName(member.name)
    setDay(member.birthDay)
    setMonth(member.birthMonth)
  }, [member])
  const changed =
    name.trim() !== member.name || day !== member.birthDay || month !== member.birthMonth
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault()
        try {
          await unwrap(
            api.members[':id'].$patch({
              param: { id: member.id },
              json: { name: name.trim(), birthDay: day, birthMonth: month },
            }),
          )
          onSaved()
          toast.show(ui.settings.saved)
        } catch (err) {
          toast.show(errorText(err))
        }
      }}
    >
      <Field label={ui.common.name} value={name} onChange={setName} maxLength={LIMITS.memberName} />
      <BirthdayFields
        day={day}
        month={month}
        onChange={(d, m) => {
          setDay(d)
          setMonth(m)
        }}
      />
      {changed ? (
        <Button type="submit" className="self-start" isDisabled={!name.trim()}>
          {ui.common.save}
        </Button>
      ) : null}
    </form>
  )
}

function GroupForm() {
  const { group } = useGroupContext()
  const save = useUpdateGroup(group.id)
  const toast = useToast()
  const [name, setName] = useState(group.name)
  useEffect(() => setName(group.name), [group.name])

  async function update(json: { name?: string; color?: GroupColor }) {
    try {
      await save.mutateAsync(json)
    } catch (err) {
      toast.show(errorText(err))
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim()) void update({ name: name.trim() })
        }}
      >
        <Field
          label={ui.settings.groupName}
          value={name}
          onChange={setName}
          maxLength={LIMITS.groupName}
        />
        {name.trim() !== group.name ? (
          <Button type="submit" className="self-start" isDisabled={!name.trim()}>
            {ui.common.save}
          </Button>
        ) : null}
      </form>
      <ColorPicker value={group.color} onChange={(color) => void update({ color })} />
    </div>
  )
}

/** Die acht Gruppenfarben als Päckchen, wie im Entwurf. */
export function ColorPicker({
  value,
  onChange,
}: {
  value: GroupColor
  onChange: (color: GroupColor) => void
}) {
  const dark = useDark()
  return (
    <RadioGroup
      value={value}
      onChange={(v) => onChange(v as GroupColor)}
      aria-label={ui.settings.color}
      className="flex flex-col gap-2"
    >
      <span className="text-[15px] font-semibold">{ui.settings.color}</span>
      <div className="grid grid-cols-4 gap-2">
        {GROUP_COLORS.map((c) => (
          <Radio
            key={c}
            value={c}
            className="flex cursor-pointer flex-col items-center gap-1 rounded-chip border-[3px] border-transparent p-1 data-[selected]:border-brand-ink data-[selected]:bg-surface"
          >
            <Gift color={groupHex(c, dark)} ribbon={swatchRibbon(c, dark)} size={56} />
            <span className="text-[14px] font-semibold">{ui.colors[c]}</span>
          </Radio>
        ))}
      </div>
    </RadioGroup>
  )
}
