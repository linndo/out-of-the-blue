// Alle Anlässe der Gruppe nach Datum (Spezifikation 7). Geburtstage kommen aus
// den Profilen und führen zur Person; der eigene fehlt, ebenso Anlässe, bei
// denen man selbst gefeiert wird (das filtert das Backend).
import type { OccasionSummary } from '@psst/contract'
import { berlinToday } from '@psst/contract'
import { formatBudget, ui } from '@psst/contract/de'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useOccasions } from '../api/queries.ts'
import { OccasionIcon } from '../components/OccasionIcon.tsx'
import { OccasionSheet } from '../components/OccasionSheet.tsx'
import { Button, ErrorNote, Spinner } from '../components/ui.tsx'
import { occasionTitle, occasionWhen } from '../lib/occasions.ts'
import { useGroupContext } from './GroupLayout.tsx'

export function OccasionsPage() {
  const { group } = useGroupContext()
  const navigate = useNavigate()
  const query = useOccasions(group.id)
  const [sheet, setSheet] = useState<'occasion' | 'round' | null>(null)
  const today = berlinToday()

  if (query.isPending) return <Spinner />
  if (!query.data) return <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
  const { upcoming, past } = query.data
  const hasRound = upcoming.some((o) => o.type === 'secret_santa')
  const writable = group.archivedAt === null

  return (
    <div className="flex flex-col gap-8 px-5 pb-10 pt-10">
      <h2 className="font-display text-[32px] leading-none text-ink">{ui.occasions.title}</h2>

      {upcoming.length === 0 && past.length === 0 ? (
        <p className="text-lg text-ink">{ui.occasions.empty}</p>
      ) : null}

      {upcoming.length > 0 ? (
        <OccasionList id="upcoming" label={ui.occasions.upcoming} items={upcoming} today={today} />
      ) : null}

      {writable ? (
        <div className="flex flex-wrap gap-2">
          <Button onPress={() => setSheet('occasion')}>{ui.occasions.add}</Button>
          {!hasRound ? (
            <Button variant="secondary" onPress={() => setSheet('round')}>
              {ui.round.start}
            </Button>
          ) : null}
        </div>
      ) : null}

      {past.length > 0 ? (
        <OccasionList id="past" label={ui.occasions.past} items={past} today={today} />
      ) : null}

      <OccasionSheet
        group={group}
        isOpen={sheet !== null}
        onOpenChange={(open) => !open && setSheet(null)}
        round={sheet === 'round'}
        onSaved={(occasion) => {
          if (occasion.type === 'secret_santa') {
            void navigate({
              to: '/g/$groupId/anlass/$occasionId',
              params: { groupId: group.id, occasionId: occasion.id },
            })
          }
        }}
      />
    </div>
  )
}

function OccasionList({
  id,
  label,
  items,
  today,
}: {
  id: string
  label: string
  items: OccasionSummary[]
  today: string
}) {
  return (
    <section aria-labelledby={id}>
      <h3 id={id} className="mb-2 text-[15px] font-bold uppercase tracking-wide text-muted">
        {label}
      </h3>
      <ul className="rounded-field bg-surface px-4">
        {items.map((o) => (
          <OccasionRow key={o.id ?? `birthday-${o.people[0]?.id}`} occasion={o} today={today} />
        ))}
      </ul>
    </section>
  )
}

function OccasionRow({ occasion, today }: { occasion: OccasionSummary; today: string }) {
  const { group } = useGroupContext()
  const details = [
    occasion.type === 'birthday' || occasion.type === 'secret_santa'
      ? null
      : occasion.people.length > 0
        ? ui.occasions.forPeople(occasion.people.map((p) => p.name))
        : ui.occasions.forAll,
    occasion.budgetCents !== null ? ui.occasions.budget(formatBudget(occasion.budgetCents)) : null,
  ].filter(Boolean)
  const content = (
    <>
      <OccasionIcon type={occasion.type} />
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-bold text-ink">{occasionTitle(occasion)}</span>
        <span className="block text-[15px] text-muted">
          {occasionWhen(occasion.date, occasion.daysUntil, today)}
        </span>
        {details.length > 0 ? (
          <span className="block truncate text-[15px] text-muted">{details.join(' · ')}</span>
        ) : null}
      </span>
    </>
  )
  const className = 'flex min-h-16 items-center gap-3 py-3'
  const person = occasion.people[0]
  return (
    <li className="border-b-2 border-line last:border-b-0">
      {occasion.id ? (
        <Link
          to="/g/$groupId/anlass/$occasionId"
          params={{ groupId: group.id, occasionId: occasion.id }}
          className={className}
        >
          {content}
        </Link>
      ) : person ? (
        <Link
          to="/g/$groupId/p/$memberId"
          params={{ groupId: group.id, memberId: person.id }}
          className={className}
        >
          {content}
        </Link>
      ) : (
        <div className={className}>{content}</div>
      )}
    </li>
  )
}
