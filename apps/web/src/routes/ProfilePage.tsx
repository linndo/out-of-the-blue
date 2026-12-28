// „Profil“ in der unteren Leiste: das eigene Profil, das Konto und die
// Einstellungen dieses Geräts. Profile gelten je Gruppe; wer in mehreren
// Gruppen ist, wählt oben, um welches es geht. Hier steht nie, ob andere etwas
// für dieses Profil eingetragen haben (Kernregel).
import type { GroupDetail, Member } from '@psst/contract'
import { LIMITS } from '@psst/contract'
import { ui } from '@psst/contract/de'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { api, errorText, unwrap } from '../api/client.ts'
import { keys, useAccount, useGroup, useGroups } from '../api/queries.ts'
import { useToast } from '../components/Toast.tsx'
import {
  BirthdayFields,
  Button,
  Confirm,
  ErrorNote,
  Field,
  Section,
  Segmented,
  Spinner,
  textLink,
} from '../components/ui.tsx'
import { promptInstall, useInstallState } from '../lib/install.ts'
import { lastGroup } from '../lib/storage.ts'
import { setThemeSetting, type ThemeSetting, useThemeSetting } from '../lib/theme.ts'
import { PageShell } from './StartPages.tsx'

export function ProfilePage() {
  const query = useGroups()
  const { gruppe } = useSearch({ from: '/profil' })
  const navigate = useNavigate()
  const groups = query.data ?? []
  const wanted = gruppe ?? lastGroup()
  const current = groups.find((g) => g.id === wanted) ?? groups[0]

  return (
    <PageShell
      title={ui.profile.title}
      subtitle={current ? ui.profile.inGroup(current.me.name, current.name) : undefined}
      color={current?.color}
      columns
    >
      <div className="flex flex-col gap-6">
        {groups.length > 1 && current ? (
          <div className="flex flex-col gap-2">
            <p className="text-ink">{ui.profile.perGroup}</p>
            <Segmented
              label={ui.profile.whichGroup}
              value={current.id}
              onChange={(id) =>
                void navigate({ to: '/profil', search: { gruppe: id }, replace: true })
              }
              options={groups.map((g) => ({ id: g.id, label: g.name }))}
            />
          </div>
        ) : null}
        {current ? <GroupProfile key={current.id} groupId={current.id} /> : null}
        {query.isPending ? <Spinner /> : null}
        {query.error && !query.data ? (
          <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
        ) : null}
        {query.data && !current ? <NoProfile /> : null}
      </div>
      <div className="flex flex-col gap-10">
        <Appearance />
        <Install />
      </div>
    </PageShell>
  )
}

function NoProfile() {
  return (
    <>
      <p className="text-lg text-ink">{ui.profile.noGroup}</p>
      <AccountSection />
    </>
  )
}

function GroupProfile({ groupId }: { groupId: string }) {
  const qc = useQueryClient()
  const query = useGroup(groupId)
  const group = query.data
  const me = group?.members.find((m) => m.isMe)
  if (!group || !me) {
    return query.isPending ? (
      <Spinner />
    ) : (
      <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
    )
  }
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: keys.group(groupId) }),
      qc.invalidateQueries({ queryKey: keys.groups }),
    ])
  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-4">
        {group.archivedAt === null ? <ProfileForm member={me} onSaved={refresh} /> : null}
        <Link
          to="/e/$code"
          params={{ code: group.inviteCode }}
          search={{ switch: true }}
          className={textLink}
        >
          {ui.profile.notYou(me.name)}
        </Link>
      </div>
      <AccountSection profile={{ group, me }} onSecured={refresh} />
    </div>
  )
}

function ProfileForm({ member, onSaved }: { member: Member; onSaved: () => unknown }) {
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
          await onSaved()
          toast.show(ui.profile.saved)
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
      <Button type="submit" className="self-start" isDisabled={!changed || !name.trim()}>
        {ui.common.save}
      </Button>
    </form>
  )
}

/** Konto: Profil sichern, mit dem Weg über die Anmeldung. */
function AccountSection({
  profile,
  onSecured,
}: {
  profile?: { group: GroupDetail; me: Member }
  onSecured?: () => unknown
}) {
  const toast = useToast()
  const navigate = useNavigate()
  const search = useSearch({ from: '/profil' })
  const email = useAccount().data?.email
  const groupId = profile?.group.id
  const isSecured = profile?.me.isSecured ?? false
  const here = groupId ? `/profil?gruppe=${groupId}` : '/profil'
  const [asking, setAsking] = useState(false)

  // Direkt nach dem Anmelden für „Profil sichern“ weiterfragen, einmal.
  useEffect(() => {
    if (!search.sichern || !email || !groupId) return
    if (!isSecured) setAsking(true)
    void navigate({ to: '/profil', search: { gruppe: groupId }, replace: true })
  }, [search.sichern, email, isSecured, navigate, groupId])

  // Solange unklar ist, ob das Gerät angemeldet ist (kein Netz), nichts zeigen.
  if (email === undefined) return null
  return (
    <Section title={ui.account.title}>
      {profile || email === null ? (
        <p className="text-ink">
          {!profile
            ? ui.account.signInText
            : email === null
              ? ui.account.guestText
              : isSecured
                ? ui.account.securedText
                : ui.account.unsecuredText}
        </p>
      ) : null}
      {profile && !(isSecured && email !== null) ? (
        <Button
          className="w-fit"
          onPress={() =>
            email === null
              ? void navigate({ to: '/konto', search: { next: `${here}&sichern=true` } })
              : setAsking(true)
          }
        >
          {ui.account.secure}
        </Button>
      ) : null}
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
      {profile ? (
        <Confirm
          isOpen={asking}
          onOpenChange={setAsking}
          title={ui.account.secureTitle(profile.me.name)}
          text={ui.account.secureConfirmText}
          confirmLabel={ui.account.secure}
          onConfirm={async () => {
            try {
              await unwrap(api.members[':id'].secure.$post({ param: { id: profile.me.id } }))
              await onSecured?.()
              toast.show(ui.account.secured)
            } catch (err) {
              toast.show(errorText(err))
            }
          }}
        />
      ) : null}
    </Section>
  )
}

function Appearance() {
  return (
    <Section title={ui.profile.appearance}>
      <Segmented<ThemeSetting>
        label={ui.profile.appearance}
        value={useThemeSetting()}
        onChange={setThemeSetting}
        options={[
          { id: 'system', label: ui.profile.themeSystem },
          { id: 'light', label: ui.profile.themeLight },
          { id: 'dark', label: ui.profile.themeDark },
        ]}
      />
    </Section>
  )
}

/** Symbol auf dem Startbildschirm: Knopf, Anleitung fürs iPhone oder „installiert“. */
function Install() {
  const state = useInstallState()
  // Browser ohne Installation (z. B. Firefox am Computer): nichts anbieten.
  if (state === 'unsupported') return null
  return (
    <Section title={ui.profile.install}>
      {state === 'installed' ? (
        <p className="text-ink">{ui.profile.installed}</p>
      ) : (
        <>
          <p className="text-ink">{ui.profile.installHint}</p>
          {state === 'prompt' ? (
            <Button variant="secondary" className="w-fit" onPress={() => void promptInstall()}>
              {ui.profile.installButton}
            </Button>
          ) : null}
          {state === 'ios' ? <p className="text-muted">{ui.profile.installIos}</p> : null}
        </>
      )}
    </Section>
  )
}
