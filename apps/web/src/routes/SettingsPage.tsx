// Einstellungen der Gruppe: Name und Farbe, Personen, verlassen und löschen.
// Das eigene Profil hat eine eigene Seite (ProfilePage), Einladen steht im Kopf
// der Gruppe (AddPersonSheet).
import type { GroupColor, Member } from '@psst/contract'
import { GROUP_COLORS, LIMITS } from '@psst/contract'
import { ui } from '@psst/contract/de'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { Radio, RadioGroup } from 'react-aria-components'
import { api, errorText, unwrap } from '../api/client.ts'
import { useOutbox } from '../api/outbox.ts'
import { keys, useUpdateGroup } from '../api/queries.ts'
import { Gift } from '../components/Gift.tsx'
import { useToast } from '../components/Toast.tsx'
import { Button, Confirm, Field, Section, textLink } from '../components/ui.tsx'
import { clearCaches } from '../lib/caches.ts'
import { groupHex, swatchRibbon, useDark } from '../lib/theme.ts'
import { useGroupContext } from './GroupLayout.tsx'

export function SettingsPage() {
  const { group } = useGroupContext()
  const qc = useQueryClient()
  const toast = useToast()
  const navigate = useNavigate()
  const isOrganizer = group.me.role === 'organizer'
  const writable = group.archivedAt === null
  const waiting = useOutbox(group.id).length
  const [confirm, setConfirm] = useState<
    null | 'leave' | 'delete' | { remove: Member } | { release: Member }
  >(null)

  const refresh = () => qc.invalidateQueries({ queryKey: keys.group(group.id) })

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
