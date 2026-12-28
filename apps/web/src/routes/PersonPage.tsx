import type { Member } from '@psst/contract'
import { ui } from '@psst/contract/de'
import { Link, useParams } from '@tanstack/react-router'
import { discardEntry, type OutboxEntry, useOutbox } from '../api/outbox.ts'
import { useMemberIdeas } from '../api/queries.ts'
import { Gift } from '../components/Gift.tsx'
import { IdeaRow } from '../components/IdeaRow.tsx'
import { BackIcon, Button, backLink, cx, ErrorNote, Spinner } from '../components/ui.tsx'
import { tagLetter } from '../lib/names.ts'
import { ribbonColor, useDark } from '../lib/theme.ts'
import { useGroupContext } from './GroupLayout.tsx'

export function PersonPage() {
  const { memberId } = useParams({ from: '/g/$groupId/p/$memberId' })
  const { group, openCapture } = useGroupContext()
  const query = useMemberIdeas(memberId)
  const pending = useOutbox(group.id).filter((e) => e.body.recipientIds.includes(memberId))
  const writable = group.archivedAt === null
  const known = group.members.find((m) => m.id === memberId)

  if (query.isPending && !known) return <Spinner />
  // Ohne Netz: Kopf und Gemerktes zeigen, darunter den Hinweis.
  if (query.error || !query.data) {
    if (!known || !pending.length) {
      return query.isPending ? (
        <Spinner />
      ) : (
        <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
      )
    }
    return (
      <div className="flex flex-col gap-8 px-5 pb-10 pt-6 lg:pt-10">
        <PersonHead member={known} />
        <PendingList entries={pending} />
        {query.error ? (
          <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
        ) : null}
      </div>
    )
  }
  const { member, preferences, ideas, given } = query.data
  const empty =
    preferences.length === 0 && ideas.length === 0 && given.length === 0 && pending.length === 0

  return (
    <div className="flex flex-col gap-8 px-5 pb-10 pt-6 lg:pt-10">
      <PersonHead member={member} />
      {pending.length > 0 ? <PendingList entries={pending} /> : null}

      {empty ? (
        <div className="flex flex-col items-start gap-4 rounded-field bg-surface p-5">
          <p className="text-lg text-ink">{ui.person.empty(member.name)}</p>
          {writable ? (
            <Button onPress={() => openCapture({ recipientIds: [member.id] })}>
              {ui.person.emptyAction}
            </Button>
          ) : null}
        </div>
      ) : null}

      {preferences.length > 0 ? (
        <section aria-labelledby="prefs">
          <h3 id="prefs" className="mb-2 text-[15px] font-bold uppercase tracking-wide text-muted">
            {ui.person.preferences}
          </h3>
          <ul className="rounded-field bg-surface px-4">
            {preferences.map((p) => (
              <li
                key={p.id}
                className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 border-b-2 border-line py-2 last:border-b-0"
              >
                <Link
                  to="/g/$groupId/i/$ideaId"
                  params={{ groupId: group.id, ideaId: p.id }}
                  className="min-h-11 py-2 text-[17px] text-ink"
                >
                  {p.title}
                </Link>
                {writable ? (
                  <Button
                    variant="quiet"
                    size="sm"
                    className="px-0!"
                    onPress={() =>
                      openCapture({
                        recipientIds: p.recipients.filter((r) => !r.removed).map((r) => r.id),
                        text: p.title,
                        kind: 'idea',
                      })
                    }
                  >
                    {ui.person.makeIdea}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {ideas.length > 0 ? (
        <section aria-labelledby="ideas">
          <h3 id="ideas" className="mb-2 text-[15px] font-bold uppercase tracking-wide text-muted">
            {ui.person.ideas}
          </h3>
          <ul className="rounded-field bg-surface px-4">
            {ideas.map((idea) => (
              <IdeaRow key={idea.id} idea={idea} groupId={group.id} />
            ))}
          </ul>
        </section>
      ) : null}

      {given.length > 0 ? (
        <section aria-labelledby="given">
          <h3 id="given" className="mb-2 text-[15px] font-bold uppercase tracking-wide text-muted">
            {ui.person.given}
          </h3>
          <ul className="rounded-field bg-surface px-4">
            {given.map((idea) => (
              <li key={idea.id} className="border-b-2 border-line last:border-b-0">
                <Link
                  to="/g/$groupId/i/$ideaId"
                  params={{ groupId: group.id, ideaId: idea.id }}
                  className="flex min-h-14 items-center gap-3 py-3"
                >
                  <span className="font-bold text-muted">
                    {new Date(idea.givenAt ?? idea.updatedAt).getFullYear()}
                  </span>
                  <span className="text-[17px] text-ink">{idea.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}

function PersonHead({ member }: { member: Member }) {
  const { group } = useGroupContext()
  const dark = useDark()
  return (
    <div className="flex flex-col gap-2">
      {/* Am Computer stehen alle Personen daneben. */}
      <Link to="/g/$groupId" params={{ groupId: group.id }} className={cx(backLink, 'lg:hidden')}>
        <BackIcon />
        {ui.group.navPeople}
      </Link>
      <div className="flex items-center gap-4">
        <Gift
          color="var(--c-brand)"
          ribbon={ribbonColor(group.color, member.colorIndex, dark)}
          letter={tagLetter(member.name)}
          size={76}
        />
        <div className="min-w-0">
          <h2 className="font-display text-[32px] leading-none text-ink">{member.name}</h2>
          {member.birthDay && member.birthMonth ? (
            <p className="mt-1 text-muted">
              {ui.person.birthday(member.birthDay, member.birthMonth)}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  )
}

/** Gemerkte Einträge, die noch nicht angekommen sind. */
function PendingList({ entries }: { entries: OutboxEntry[] }) {
  return (
    <section aria-labelledby="pending">
      <h3 id="pending" className="mb-2 text-[15px] font-bold uppercase tracking-wide text-muted">
        {ui.outbox.pending(entries.length)}
      </h3>
      <ul className="rounded-field border-2 border-dashed border-line px-4">
        {entries.map((entry) => (
          <li
            key={entry.id}
            className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b-2 border-line py-3 last:border-b-0"
          >
            <span className="min-w-0">
              <span className="block text-[17px] text-ink">{entry.body.title}</span>
              {entry.failed ? (
                <span className="block text-[15px] text-veto">{entry.failed}</span>
              ) : null}
            </span>
            {entry.failed ? (
              <Button
                variant="quiet"
                size="sm"
                className="px-0!"
                onPress={() => void discardEntry(entry.id)}
              >
                {ui.outbox.discard}
              </Button>
            ) : (
              <span className="text-[15px] font-semibold text-muted">{ui.outbox.waiting}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
