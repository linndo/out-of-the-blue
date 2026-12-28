// „Person hinzufügen“: einladen per Link oder, für Leute ohne eigenes Gerät,
// gleich hier anlegen. Archivierte Gruppen bieten nur das Einladen an.
import { type GroupDetail, LIMITS, type Member } from '@psst/contract'
import { ui } from '@psst/contract/de'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, errorText, unwrap } from '../api/client.ts'
import { keys } from '../api/queries.ts'
import { InviteLink } from '../components/InviteLink.tsx'
import { useToast } from '../components/Toast.tsx'
import { BirthdayFields, Button, Field, Section, Sheet } from '../components/ui.tsx'

export function AddPersonSheet({
  group,
  isOpen,
  onOpenChange,
}: {
  group: GroupDetail
  isOpen: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Sheet isOpen={isOpen} onOpenChange={onOpenChange} title={ui.group.addPersonTitle}>
      <Section title={ui.group.invite}>
        <InviteLink group={group} />
      </Section>
      {group.archivedAt === null ? (
        <Section title={ui.group.withoutDevice}>
          <AddPersonForm group={group} onAdded={() => onOpenChange(false)} />
        </Section>
      ) : null}
    </Sheet>
  )
}

function AddPersonForm({ group, onAdded }: { group: GroupDetail; onAdded: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [name, setName] = useState('')
  const [day, setDay] = useState<number | null>(null)
  const [month, setMonth] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit() {
    if (!name.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      const member: Member = await unwrap(
        api.groups[':id'].members.$post({
          param: { id: group.id },
          json: { name: name.trim(), birthDay: day, birthMonth: month },
        }),
      )
      await qc.invalidateQueries({ queryKey: keys.group(group.id) })
      onAdded()
      toast.show(ui.group.joined([member.name]))
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <p className="text-ink">{ui.group.withoutDeviceHint}</p>
      <Field label={ui.common.name} value={name} onChange={setName} maxLength={LIMITS.memberName} />
      <BirthdayFields
        day={day}
        month={month}
        onChange={(d, m) => {
          setDay(d)
          setMonth(m)
        }}
      />
      {error ? (
        <p role="alert" className="font-semibold text-veto">
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" isDisabled={!name.trim() || busy}>
        {ui.group.addPersonSubmit}
      </Button>
    </form>
  )
}
