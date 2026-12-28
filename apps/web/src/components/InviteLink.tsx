// Einladen per Link oder Code: teilen oder kopieren. Wer die Gruppe gegründet
// hat, kann den Code hier auch erneuern.
import type { GroupDetail } from '@psst/contract'
import { ui } from '@psst/contract/de'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, errorText, unwrap } from '../api/client.ts'
import { keys } from '../api/queries.ts'
import { copyText } from '../lib/browser.ts'
import { useToast } from './Toast.tsx'
import { Button, Confirm } from './ui.tsx'

/** Teilen-Menü des Geräts. Wer es ohne Teilen schließt, hat keinen Fehler gemacht. */
async function share(data: ShareData) {
  try {
    await navigator.share(data)
  } catch (err) {
    if (!(err instanceof DOMException && err.name === 'AbortError')) throw err
  }
}

export function InviteLink({ group }: { group: GroupDetail }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [renewing, setRenewing] = useState(false)
  const url = `${window.location.origin}/e/${group.inviteCode}`
  // Ohne Teilen-Menü (Computer, ohne HTTPS) ist Kopieren der Hauptweg.
  const canShare = typeof navigator.share === 'function'

  async function run(fn: () => Promise<unknown>, done?: string) {
    try {
      await fn()
      if (done) toast.show(done)
    } catch (err) {
      toast.show(errorText(err))
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-ink">{ui.group.inviteHint}</p>
      <div className="flex flex-col gap-1 rounded-field bg-surface p-4">
        <span className="break-all font-semibold">{url}</span>
        <span className="text-muted">
          {ui.group.code}:{' '}
          <span className="font-mono text-lg tracking-widest text-ink">{group.inviteCode}</span>
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {canShare ? (
          <Button
            onPress={() =>
              void run(() =>
                share({ title: group.name, text: ui.group.shareText(group.name), url }),
              )
            }
          >
            {ui.group.share}
          </Button>
        ) : null}
        <Button
          variant={canShare ? 'secondary' : 'primary'}
          onPress={() => void run(() => copyText(url), ui.group.copied)}
        >
          {ui.group.copyLink}
        </Button>
        {group.me.role === 'organizer' ? (
          <Button variant="quiet" className="px-2!" onPress={() => setRenewing(true)}>
            {ui.group.renewCode}
          </Button>
        ) : null}
      </div>
      <Confirm
        isOpen={renewing}
        onOpenChange={setRenewing}
        title={ui.group.renewCode}
        text={ui.group.renewCodeHint}
        confirmLabel={ui.group.renewCode}
        onConfirm={() =>
          void run(async () => {
            await unwrap(api.groups[':id']['invite-code'].$post({ param: { id: group.id } }))
            await qc.invalidateQueries({ queryKey: keys.group(group.id) })
          }, ui.group.renewed)
        }
      />
    </div>
  )
}
