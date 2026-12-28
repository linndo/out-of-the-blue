// Seite eines Anlasses (Spezifikation 7): die gefeierten Personen mit ihren
// offenen Ideen, passend zugeordnete zuerst. Ohne gefeierte Personen gilt der
// Anlass für alle. Wichtelrunden (Spezifikation 8) zeigen stattdessen
// Teilnehmende, Ausschlüsse, Auslosen und das eigene Los.
import type { Member, MemberRef, Occasion, Pair } from '@psst/contract'
import { berlinToday, canDraw, MIN_PARTICIPANTS, normalizePair } from '@psst/contract'
import { formatBudget, ui } from '@psst/contract/de'
import { Link, useNavigate, useParams } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { Button as AriaButton, ToggleButton, ToggleButtonGroup } from 'react-aria-components'
import { errorText } from '../api/client.ts'
import { useMemberIdeas, useMyDraw, useOccasion, useOccasionActions } from '../api/queries.ts'
import { Gift, OwnGift } from '../components/Gift.tsx'
import { IdeaRow } from '../components/IdeaRow.tsx'
import { LosReveal } from '../components/LosReveal.tsx'
import { OccasionIcon } from '../components/OccasionIcon.tsx'
import { OccasionSheet } from '../components/OccasionSheet.tsx'
import { useToast } from '../components/Toast.tsx'
import {
  BackIcon,
  Button,
  backLink,
  CloseIcon,
  Confirm,
  cx,
  ErrorNote,
  Sheet,
  Spinner,
  selectClass,
  textLink,
} from '../components/ui.tsx'
import { tagLetter } from '../lib/names.ts'
import { occasionWhen } from '../lib/occasions.ts'
import { rememberSeenDraw, seenDraw } from '../lib/storage.ts'
import { ribbonColor, useDark } from '../lib/theme.ts'
import { useGroupContext } from './GroupLayout.tsx'

export function OccasionPage() {
  const { occasionId } = useParams({ from: '/g/$groupId/anlass/$occasionId' })
  const query = useOccasion(occasionId)
  if (query.isPending) return <Spinner />
  if (!query.data) {
    return (
      <div className="px-5 pt-10">
        <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
      </div>
    )
  }
  return query.data.type === 'secret_santa' ? (
    <RoundView occasion={query.data} />
  ) : (
    <OccasionView occasion={query.data} />
  )
}

// ---------- Kopf mit Bearbeiten und Löschen ----------

function OccasionHead({ occasion, canEdit }: { occasion: Occasion; canEdit: boolean }) {
  const { group } = useGroupContext()
  const navigate = useNavigate()
  const toast = useToast()
  const actions = useOccasionActions(occasion.id)
  const [editing, setEditing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const today = berlinToday()
  const lines = [
    occasionWhen(occasion.date, occasion.daysUntil, today),
    occasion.type === 'secret_santa'
      ? null
      : occasion.people.length > 0
        ? ui.occasions.forPeople(occasion.people.map((p) => p.name))
        : ui.occasions.forAll,
    occasion.budgetCents !== null ? ui.occasions.budget(formatBudget(occasion.budgetCents)) : null,
  ].filter(Boolean)

  return (
    <div className="flex flex-col gap-3">
      <Link
        to="/g/$groupId/anlaesse"
        params={{ groupId: group.id }}
        className={cx(backLink, '-mb-1')}
      >
        <BackIcon />
        {ui.group.navOccasions}
      </Link>
      <div className="flex items-center gap-4">
        <OccasionIcon type={occasion.type} size={64} />
        <div className="min-w-0">
          <h2 className="break-words font-display text-[32px] leading-none text-ink">
            {occasion.title}
          </h2>
          <p className="mt-1 text-muted">{lines.join(' · ')}</p>
        </div>
      </div>
      {canEdit ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onPress={() => setEditing(true)}>
            {ui.common.edit}
          </Button>
          <Button variant="quiet" size="sm" onPress={() => setConfirmDelete(true)}>
            {ui.occasions.remove}
          </Button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="font-semibold text-veto">
          {error}
        </p>
      ) : null}
      <OccasionSheet group={group} isOpen={editing} onOpenChange={setEditing} occasion={occasion} />
      <Confirm
        isOpen={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={ui.occasions.removeTitle}
        text={ui.occasions.removeText}
        confirmLabel={ui.occasions.remove}
        danger
        onConfirm={() => {
          actions.remove
            .mutateAsync()
            .then(() => {
              toast.show(ui.occasions.removed)
              void navigate({ to: '/g/$groupId/anlaesse', params: { groupId: group.id } })
            })
            .catch((err: unknown) => setError(errorText(err)))
        }}
      />
    </div>
  )
}

// ---------- Anlass mit gefeierten Personen ----------

function OccasionView({ occasion }: { occasion: Occasion }) {
  const { group } = useGroupContext()
  const celebrated = occasion.people.map((p) => p.id)
  const people =
    celebrated.length > 0
      ? group.members.filter((m) => celebrated.includes(m.id))
      : group.members.filter((m) => !m.isMe)
  return (
    <div className="flex flex-col gap-8 px-5 pb-10 pt-6">
      <OccasionHead occasion={occasion} canEdit={group.archivedAt === null} />
      {people.map((m) => (
        <PersonIdeas key={m.id} member={m} occasionId={occasion.id} />
      ))}
    </div>
  )
}

const SHOWN_IDEAS = 5

function PersonIdeas({ member, occasionId }: { member: Member; occasionId: string }) {
  const { group, openCapture } = useGroupContext()
  const dark = useDark()
  const query = useMemberIdeas(member.id)
  // Offen = noch nicht verschenkt und ohne Veto. Gekaufte bleiben mit Vermerk
  // sichtbar, damit niemand doppelt kauft.
  const ideas = (query.data?.ideas ?? []).filter((i) => i.vetoes.length === 0)
  const fitting = ideas.filter((i) => i.occasion?.id === occasionId)
  const sorted = [...fitting, ...ideas.filter((i) => i.occasion?.id !== occasionId)]
  const shown = sorted.slice(0, SHOWN_IDEAS)
  const writable = group.archivedAt === null
  const note = () => openCapture({ recipientIds: [member.id], occasionId })
  const headingId = `person-${member.id}`

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <Link
        to="/g/$groupId/p/$memberId"
        params={{ groupId: group.id, memberId: member.id }}
        className="flex w-fit items-center gap-3 rounded-chip pr-2"
      >
        <Gift
          color="var(--c-brand)"
          ribbon={ribbonColor(group.color, member.colorIndex, dark)}
          letter={tagLetter(member.name)}
          size={48}
        />
        <h3 id={headingId} className="font-display text-[26px] leading-none text-ink">
          {member.name}
        </h3>
      </Link>
      {query.isPending ? (
        <Spinner />
      ) : query.error ? (
        <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
      ) : sorted.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-field bg-surface p-4">
          <p className="text-ink">{ui.occasions.noIdeasFor(member.name)}</p>
          {writable ? (
            <Button size="sm" onPress={note}>
              {ui.occasions.noteFor(member.name)}
            </Button>
          ) : null}
        </div>
      ) : (
        <>
          <ul className="rounded-field bg-surface px-4">
            {shown.map((idea) => (
              <IdeaRow
                key={idea.id}
                idea={idea}
                groupId={group.id}
                hint={idea.occasion?.id === occasionId ? ui.occasions.fits : undefined}
              />
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-x-4">
            {sorted.length > shown.length ? (
              <Link
                to="/g/$groupId/p/$memberId"
                params={{ groupId: group.id, memberId: member.id }}
                className={textLink}
              >
                {ui.occasions.moreIdeas(sorted.length - shown.length)}
              </Link>
            ) : null}
            {writable ? (
              <Button variant="quiet" size="sm" className="px-0!" onPress={note}>
                {ui.occasions.noteFor(member.name)}
              </Button>
            ) : null}
          </div>
        </>
      )}
    </section>
  )
}

// ---------- Wichtelrunde ----------

function RoundView({ occasion }: { occasion: Occasion }) {
  const { group } = useGroupContext()
  const navigate = useNavigate()
  const draw = occasion.draw
  const drawn = draw?.drawnAt != null
  const isParticipant = draw?.isParticipant ?? false
  const myDraw = useMyDraw(occasion.id, drawn && isParticipant)
  const actions = useOccasionActions(occasion.id)
  const [reveal, setReveal] = useState<{ animate: boolean } | null>(null)
  const [redrawOpen, setRedrawOpen] = useState(false)
  const isOrganizer = group.me.role === 'organizer'
  const writable = group.archivedAt === null
  const organizer = group.members.find((m) => m.role === 'organizer')
  const drawCount = draw?.drawCount ?? 0
  const [redrawn] = useState(
    () => drawn && drawCount > 1 && seenDraw(group.id, occasion.id) < drawCount,
  )

  // Wer nicht mitmacht, hat den Hinweis mit dem Besuch der Seite gesehen.
  useEffect(() => {
    if (drawn && !isParticipant) rememberSeenDraw(group.id, occasion.id, drawCount)
  }, [drawn, isParticipant, drawCount, group.id, occasion.id])

  const mine = myDraw.data
  const markOpened = actions.open.mutate
  // Sobald das Los zu sehen ist: Hinweis gesehen, erstes Öffnen merken.
  useEffect(() => {
    if (!reveal || !mine) return
    rememberSeenDraw(group.id, occasion.id, drawCount)
    if (!mine.openedAt) markOpened()
  }, [reveal, mine, markOpened, group.id, occasion.id, drawCount])

  if (!draw) return null
  const recipient = mine ? group.members.find((m) => m.id === mine.recipient.id) : undefined

  return (
    <div className="flex flex-col gap-8 px-5 pb-10 pt-6">
      <OccasionHead occasion={occasion} canEdit={writable && (!drawn || isOrganizer)} />

      {drawn ? (
        <>
          {redrawn ? (
            <p role="status" className="rounded-field bg-soft p-4 font-semibold text-ink">
              {ui.round.redrawn}
            </p>
          ) : null}
          {isParticipant ? (
            <LosGift
              loading={myDraw.isPending}
              error={myDraw.error}
              onRetry={() => void myDraw.refetch()}
              onOpen={() => setReveal({ animate: mine?.openedAt === null })}
              ready={Boolean(mine)}
            />
          ) : (
            <div className="flex flex-col gap-1 rounded-field bg-surface p-4">
              <p className="text-lg font-semibold text-ink">{ui.round.notParticipant}</p>
              {organizer && !occasion.isPast ? (
                <p className="text-muted">{ui.round.notParticipantHint(organizer.name)}</p>
              ) : null}
            </div>
          )}
          <section aria-labelledby="participants" className="flex flex-col gap-2">
            <h3
              id="participants"
              className="text-[15px] font-bold uppercase tracking-wide text-muted"
            >
              {ui.round.participantCount(draw.participants.length)}
            </h3>
            <p className="text-ink">{draw.participants.map((p) => p.name).join(', ')}</p>
            <p className="text-muted">{ui.round.drawnNote}</p>
            {!isOrganizer && organizer && !occasion.isPast ? (
              <p className="text-muted">{ui.round.onlyOrganizer(organizer.name)}</p>
            ) : null}
          </section>
          {isOrganizer && writable && !occasion.isPast ? (
            <div className="flex flex-col items-start gap-2">
              <Button variant="secondary" onPress={() => setRedrawOpen(true)}>
                {ui.round.redraw}
              </Button>
              <p className="text-[15px] text-muted">{ui.round.redrawHint}</p>
            </div>
          ) : null}
        </>
      ) : occasion.isPast ? (
        <p className="text-lg text-ink">{ui.round.over}</p>
      ) : (
        <RoundSetup
          occasion={occasion}
          writable={writable}
          onDrawn={() => {
            if (isParticipant) setReveal({ animate: true })
          }}
        />
      )}

      {reveal && mine ? (
        <LosReveal
          draw={mine}
          animate={reveal.animate}
          ideaCount={recipient?.openIdeaCount ?? 0}
          showIdeas={recipient !== undefined}
          onClose={() => setReveal(null)}
          onIdeas={() => {
            setReveal(null)
            void navigate({
              to: '/g/$groupId/p/$memberId',
              params: { groupId: group.id, memberId: mine.recipient.id },
            })
          }}
        />
      ) : null}
      {reveal && !mine && myDraw.isFetching ? <Spinner /> : null}

      {isOrganizer ? (
        <RedrawSheet occasion={occasion} isOpen={redrawOpen} onOpenChange={setRedrawOpen} />
      ) : null}
    </div>
  )
}

/** Das wartende Päckchen mit dem eigenen Los. */
function LosGift({
  loading,
  ready,
  error,
  onRetry,
  onOpen,
}: {
  loading: boolean
  ready: boolean
  error: unknown
  onRetry: () => void
  onOpen: () => void
}) {
  if (error) return <ErrorNote error={error} onRetry={onRetry} />
  return (
    <AriaButton
      onPress={onOpen}
      isDisabled={loading || !ready}
      aria-label={`${ui.round.yourLos}. ${ui.round.openLos}`}
      className="flex w-full flex-col items-center gap-2 rounded-field bg-surface p-6 text-center data-[pressed]:opacity-80"
    >
      <Gift color="var(--c-brand)" ribbon="#F6CB52" size={128} />
      <span className="font-display text-[28px] leading-none text-ink">{ui.round.yourLos}</span>
      <span className="text-muted">{ui.round.tapToOpen}</span>
    </AriaButton>
  )
}

// ---------- Vor der Auslosung: Teilnehmende, Ausschlüsse, Auslosen ----------

function RoundSetup({
  occasion,
  writable,
  onDrawn,
}: {
  occasion: Occasion
  writable: boolean
  onDrawn: () => void
}) {
  const { group } = useGroupContext()
  const actions = useOccasionActions(occasion.id)
  const [error, setError] = useState<string | null>(null)
  const draw = occasion.draw
  if (!draw) return null
  const active = draw.participants.filter((p) => !p.removed)
  const participantIds = active.map((p) => p.id)
  const exclusions = draw.exclusions as Pair[]
  const enough = participantIds.length >= MIN_PARTICIPANTS
  const solvable = canDraw(participantIds, exclusions)
  const busy = actions.update.isPending || actions.exclusions.isPending || actions.draw.isPending

  async function changeParticipants(next: string[]) {
    const remaining = exclusions.filter(([a, b]) => next.includes(a) && next.includes(b))
    if (next.length >= MIN_PARTICIPANTS && !canDraw(next, remaining)) {
      setError(ui.round.impossible)
      return
    }
    try {
      await actions.update.mutateAsync({ participantIds: next })
      setError(null)
    } catch (err) {
      setError(errorText(err))
    }
  }

  async function changeExclusions(next: Pair[]): Promise<boolean> {
    try {
      await actions.exclusions.mutateAsync(next)
      setError(null)
      return true
    } catch (err) {
      setError(errorText(err))
      return false
    }
  }

  async function startDraw() {
    try {
      await actions.draw.mutateAsync({})
      setError(null)
      onDrawn()
    } catch (err) {
      setError(errorText(err))
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <ParticipantPicker
        members={group.members}
        selected={participantIds}
        onChange={(next) => void changeParticipants(next)}
        disabled={!writable || busy}
      />
      <ExclusionEditor
        people={active}
        exclusions={exclusions}
        onChange={changeExclusions}
        disabled={!writable || busy}
      />
      {error ? (
        <p role="alert" className="font-semibold text-veto">
          {error}
        </p>
      ) : null}
      {writable ? (
        <div className="flex flex-col gap-2">
          <Button
            size="lg"
            isDisabled={!enough || !solvable || busy}
            onPress={() => void startDraw()}
          >
            {actions.draw.isPending ? ui.round.drawing : ui.round.draw}
          </Button>
          <p className="text-[15px] text-muted">
            {!enough ? ui.round.tooFew : !solvable ? ui.round.impossible : ui.round.drawHint}
          </p>
        </div>
      ) : null}
    </div>
  )
}

/** Wer macht mit? Alle Personen der Gruppe als Päckchen zum An- und Abwählen. */
function ParticipantPicker({
  members,
  selected,
  onChange,
  disabled,
}: {
  members: Member[]
  selected: string[]
  onChange: (next: string[]) => void
  disabled: boolean
}) {
  const { group } = useGroupContext()
  const dark = useDark()
  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-display text-[24px] leading-tight text-ink">{ui.round.participants}</h3>
      <p className="text-[15px] text-muted">
        {ui.round.participantCount(selected.length)}. {ui.round.participantsHint}
      </p>
      <ToggleButtonGroup
        aria-label={ui.round.participants}
        selectionMode="multiple"
        selectedKeys={selected}
        isDisabled={disabled}
        onSelectionChange={(keys) => {
          const next = [...keys].map(String)
          // Reihenfolge wie in der Gruppe.
          onChange(members.filter((m) => next.includes(m.id)).map((m) => m.id))
        }}
        className="grid grid-cols-3 gap-2 sm:grid-cols-4"
      >
        {members.map((m) => (
          <ToggleButton
            key={m.id}
            id={m.id}
            className={cx(
              'flex flex-col items-center gap-1 rounded-chip border-[3px] border-transparent px-1 pb-2 pt-1 text-muted',
              'data-[selected]:border-brand-ink data-[selected]:bg-surface data-[selected]:text-ink',
              'data-[disabled]:opacity-60',
            )}
          >
            {m.isMe ? (
              <OwnGift color="var(--c-brand)" label={ui.group.you} size={56} />
            ) : (
              <Gift
                color="var(--c-brand)"
                ribbon={ribbonColor(group.color, m.colorIndex, dark)}
                letter={tagLetter(m.name)}
                size={56}
              />
            )}
            <span className="max-w-full truncate text-[15px] font-semibold">{m.name}</span>
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </section>
  )
}

/**
 * Ausschlüsse als Paare. Geht die Runde mit einem neuen Paar nicht mehr auf,
 * sagt das die App sofort beim Auswählen, nicht erst beim Auslosen.
 */
function ExclusionEditor({
  people,
  exclusions,
  onChange,
  disabled,
}: {
  people: MemberRef[]
  exclusions: Pair[]
  onChange: (next: Pair[]) => Promise<boolean> | boolean
  disabled: boolean
}) {
  const [first, setFirst] = useState('')
  const [second, setSecond] = useState('')
  const ids = people.map((p) => p.id)
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? ''
  const visible = exclusions.filter(([a, b]) => ids.includes(a) && ids.includes(b))
  const pair = first && second && first !== second ? normalizePair(first, second) : null
  const exists = pair !== null && visible.some(([a, b]) => a === pair[0] && b === pair[1])
  const breaks =
    pair !== null && !exists && ids.length >= MIN_PARTICIPANTS && !canDraw(ids, [...visible, pair])

  async function add() {
    if (!pair || exists || breaks) return
    if (await onChange([...visible, pair])) {
      setFirst('')
      setSecond('')
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <div>
        <h3 className="font-display text-[24px] leading-tight text-ink">{ui.round.exclusions}</h3>
        <p className="text-[15px] text-muted">{ui.round.exclusionsHint}</p>
      </div>
      {visible.length === 0 ? (
        <p className="text-ink">{ui.round.exclusionNone}</p>
      ) : (
        <ul className="rounded-field bg-surface px-4">
          {visible.map(([a, b]) => (
            <li
              key={`${a}-${b}`}
              className="flex min-h-14 items-center justify-between gap-3 border-b-2 border-line py-1 last:border-b-0"
            >
              <span className="text-[17px] text-ink">
                {ui.round.exclusionPair(name(a), name(b))}
              </span>
              <AriaButton
                aria-label={ui.round.exclusionRemove(name(a), name(b))}
                isDisabled={disabled}
                onPress={() => void onChange(visible.filter(([x, y]) => !(x === a && y === b)))}
                className="flex size-11 items-center justify-center rounded-full text-ink data-[disabled]:opacity-50"
              >
                <CloseIcon />
              </AriaButton>
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1">
          <span className="text-[14px] font-semibold text-muted">{ui.round.exclusionFirst}</span>
          <select
            className={selectClass}
            value={first}
            disabled={disabled}
            onChange={(e) => setFirst(e.target.value)}
          >
            <option value="">{ui.round.exclusionPick}</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[14px] font-semibold text-muted">{ui.round.exclusionSecond}</span>
          <select
            className={selectClass}
            value={second}
            disabled={disabled}
            onChange={(e) => setSecond(e.target.value)}
          >
            <option value="">{ui.round.exclusionPick}</option>
            {people
              .filter((p) => p.id !== first)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </label>
      </div>
      {breaks ? (
        <p role="alert" className="font-semibold text-veto">
          {ui.round.impossible}
        </p>
      ) : null}
      <Button
        variant="secondary"
        className="w-fit"
        isDisabled={disabled || !pair || exists || breaks}
        onPress={() => void add()}
      >
        {ui.round.exclusionAdd}
      </Button>
    </section>
  )
}

/** Neu auslosen (nur die Gründung): Teilnehmende und Ausschlüsse neu festlegen. */
function RedrawSheet({
  occasion,
  isOpen,
  onOpenChange,
}: {
  occasion: Occasion
  isOpen: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { group } = useGroupContext()
  const toast = useToast()
  const actions = useOccasionActions(occasion.id)
  const [participants, setParticipants] = useState<string[]>([])
  const [exclusions, setExclusions] = useState<Pair[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen || !occasion.draw) return
    const activeIds = group.members.map((m) => m.id)
    const current = occasion.draw.participants
      .map((p) => p.id)
      .filter((id) => activeIds.includes(id))
    setParticipants(current)
    setExclusions(
      (occasion.draw.exclusions as Pair[]).filter(
        ([a, b]) => current.includes(a) && current.includes(b),
      ),
    )
    setError(null)
  }, [isOpen, occasion, group.members])

  const people: MemberRef[] = group.members
    .filter((m) => participants.includes(m.id))
    .map((m) => ({ id: m.id, name: m.name, removed: false }))
  const visible = exclusions.filter(
    ([a, b]) => participants.includes(a) && participants.includes(b),
  )
  const enough = participants.length >= MIN_PARTICIPANTS
  const solvable = canDraw(participants, visible)

  async function redraw() {
    try {
      await actions.draw.mutateAsync({
        participantIds: participants,
        exclusions: visible.map(([a, b]) => [a, b] as [string, string]),
      })
      onOpenChange(false)
      toast.show(ui.round.redrawn)
    } catch (err) {
      setError(errorText(err))
    }
  }

  return (
    <Sheet isOpen={isOpen} onOpenChange={onOpenChange} title={ui.round.redrawTitle}>
      <p className="text-ink">{ui.round.redrawText}</p>
      <ParticipantPicker
        members={group.members}
        selected={participants}
        onChange={(next) => {
          if (
            next.length >= MIN_PARTICIPANTS &&
            !canDraw(
              next,
              visible.filter(([a, b]) => next.includes(a) && next.includes(b)),
            )
          ) {
            setError(ui.round.impossible)
            return
          }
          setError(null)
          setParticipants(next)
        }}
        disabled={actions.draw.isPending}
      />
      <ExclusionEditor
        people={people}
        exclusions={visible}
        onChange={(next) => {
          setExclusions(next)
          return true
        }}
        disabled={actions.draw.isPending}
      />
      {error ? (
        <p role="alert" className="font-semibold text-veto">
          {error}
        </p>
      ) : null}
      <Button
        size="lg"
        isDisabled={!enough || !solvable || actions.draw.isPending}
        onPress={() => void redraw()}
      >
        {actions.draw.isPending ? ui.round.drawing : ui.round.redraw}
      </Button>
      {!enough ? <p className="text-[15px] text-muted">{ui.round.tooFew}</p> : null}
    </Sheet>
  )
}
