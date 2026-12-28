// Hinweise oben auf der Gruppenseite: das eigene Los, eine Runde, die noch
// ausgelost werden will, „Es wurde neu ausgelost“, und nach dem Termin einer
// Wichtelgruppe die Wahl zwischen „Weiter sammeln“ und „Archivieren“.
import type { GroupDetail } from '@psst/contract'
import { inDays, ui } from '@psst/contract/de'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { errorText } from '../api/client.ts'
import { useUpdateGroup } from '../api/queries.ts'
import { Gift } from '../components/Gift.tsx'
import { OccasionIcon } from '../components/OccasionIcon.tsx'
import { useToast } from '../components/Toast.tsx'
import { Button } from '../components/ui.tsx'
import { seenDraw } from '../lib/storage.ts'

export function GroupBanners({ group }: { group: GroupDetail }) {
  const update = useUpdateGroup(group.id)
  const toast = useToast()
  const [error, setError] = useState<string | null>(null)
  const round = group.round
  const archived = group.archivedAt !== null
  const running = round !== null && !round.isPast
  const unseenRedraw =
    round !== null &&
    round.drawnAt !== null &&
    round.drawCount > 1 &&
    seenDraw(group.id, round.occasionId) < round.drawCount

  async function change(body: Parameters<typeof update.mutateAsync>[0], done: string) {
    try {
      await update.mutateAsync(body)
      setError(null)
      toast.show(done)
    } catch (err) {
      setError(errorText(err))
    }
  }

  const banners = []

  if (archived) {
    banners.push(
      <div key="archived" className="flex flex-col items-start gap-3 rounded-field bg-surface p-4">
        <p className="text-lg font-semibold text-ink">{ui.round.archived}</p>
        <Button
          variant="secondary"
          isDisabled={update.isPending}
          onPress={() =>
            void change(
              group.mode === 'secret_santa' ? { mode: 'friends' } : { archived: false },
              ui.round.reopened,
            )
          }
        >
          {ui.round.keepCollecting}
        </Button>
      </div>,
    )
  } else if (group.mode === 'secret_santa' && round?.isPast) {
    banners.push(
      <div key="over" className="flex flex-col gap-3 rounded-field bg-surface p-4">
        <div>
          <p className="text-lg font-semibold text-ink">{ui.round.over}</p>
          <p className="text-muted">{ui.round.whatNext}</p>
        </div>
        <div className="flex flex-col gap-1">
          <Button
            isDisabled={update.isPending}
            onPress={() => void change({ mode: 'friends' }, ui.round.reopened)}
          >
            {ui.round.keepCollecting}
          </Button>
          <p className="text-[15px] text-muted">{ui.round.keepCollectingHint}</p>
        </div>
        <div className="flex flex-col gap-1">
          <Button
            variant="secondary"
            isDisabled={update.isPending}
            onPress={() => void change({ archived: true }, ui.round.archivedDone)}
          >
            {ui.round.archive}
          </Button>
          <p className="text-[15px] text-muted">{ui.round.archiveHint}</p>
        </div>
      </div>,
    )
  }

  if (!archived && round && running) {
    const link = {
      to: '/g/$groupId/anlass/$occasionId' as const,
      params: { groupId: group.id, occasionId: round.occasionId },
    }
    const rowClass = 'flex min-h-16 items-center gap-3 rounded-field bg-surface p-4'
    if (round.drawnAt !== null && round.isParticipant) {
      banners.push(
        <Link key="los" {...link} className={rowClass}>
          <Gift color="var(--c-brand)" ribbon="#F6CB52" size={52} />
          <span className="min-w-0">
            <span className="block text-[17px] font-bold text-ink">
              {unseenRedraw ? ui.round.redrawnBanner : ui.round.yourLos}
            </span>
            <span className="block text-[15px] text-muted">
              {`${round.title} · ${inDays(round.daysUntil)}`}
            </span>
          </span>
        </Link>,
      )
    } else if (round.drawnAt === null) {
      banners.push(
        <Link key="open-round" {...link} className={rowClass}>
          <OccasionIcon type="secret_santa" size={52} />
          <span className="min-w-0">
            <span className="block text-[17px] font-bold text-ink">
              {ui.round.upcoming(inDays(round.daysUntil))}
            </span>
            <span className="block text-[15px] font-semibold text-brand-ink underline underline-offset-4">
              {ui.round.toRound}
            </span>
          </span>
        </Link>,
      )
    } else if (unseenRedraw) {
      banners.push(
        <Link key="redrawn" {...link} className={rowClass}>
          <OccasionIcon type="secret_santa" size={52} />
          <span className="text-[17px] font-bold text-ink">{ui.round.redrawn}</span>
        </Link>,
      )
    }
  }

  if (banners.length === 0) return null
  return (
    <div className="flex flex-col gap-3 px-4 pt-10">
      {banners}
      {error ? (
        <p role="alert" className="font-semibold text-veto">
          {error}
        </p>
      ) : null}
    </div>
  )
}
