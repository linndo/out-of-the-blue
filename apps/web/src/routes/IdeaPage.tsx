import type { Comment, Idea, IdeaKind, UpdateIdeaBody, VetoReason } from '@psst/contract'
import { berlinToday, LIMITS } from '@psst/contract'
import { formatDay, formatPrice, relativeTime, ui } from '@psst/contract/de'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { ToggleButton, ToggleButtonGroup } from 'react-aria-components'
import { ApiError, errorText } from '../api/client.ts'
import { ideaImageUrl, uploadImage } from '../api/images.ts'
import {
  keys,
  useCommentActions,
  useComments,
  useIdea,
  useIdeaAction,
  useOccasions,
  useUpdateIdea,
} from '../api/queries.ts'
import { ClaimBadge, claimLabel, VetoStamp, vetoLabel } from '../components/IdeaRow.tsx'
import { useToast } from '../components/Toast.tsx'
import {
  BackIcon,
  Button,
  backLink,
  Confirm,
  cx,
  ErrorNote,
  Field,
  SafeImage,
  Segmented,
  Sheet,
  Spinner,
  selectClass,
  textLink,
} from '../components/ui.tsx'
import { newId } from '../lib/browser.ts'
import { hostOf } from '../lib/links.ts'
import { PhotoUnreadable, resizePhoto } from '../lib/photo.ts'
import { parsePrice, priceInput } from '../lib/text.ts'
import { useGroupContext } from './GroupLayout.tsx'

export function IdeaPage() {
  const { ideaId } = useParams({ from: '/g/$groupId/i/$ideaId' })
  const search = useSearch({ from: '/g/$groupId/i/$ideaId' })
  const navigate = useNavigate()
  const { group } = useGroupContext()
  const toast = useToast()
  const query = useIdea(ideaId)
  const action = useIdeaAction(ideaId)
  const [editOpen, setEditOpen] = useState(false)
  const [vetoOpen, setVetoOpen] = useState(false)
  const [confirmClaim, setConfirmClaim] = useState(false)

  useEffect(() => {
    if (search.edit) setEditOpen(true)
  }, [search.edit])

  if (query.isPending) return <Spinner />
  if (query.error || !query.data) {
    return <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
  }
  const idea = query.data
  const veto = vetoLabel(idea)
  const claim = claimLabel(idea)
  const myVeto = idea.vetoes.find((v) => v.isMine)
  const deleted = idea.deletedAt !== null
  const given = idea.givenAt !== null
  const writable = group.archivedAt === null
  // Eine Ebene höher: die erste Person, für die der Eintrag ist.
  const back = idea.recipients.find((r) => !r.removed)

  async function run(a: Parameters<typeof action.mutateAsync>[0], done?: string) {
    try {
      const result = await action.mutateAsync(a)
      if (done) toast.show(done)
      return result
    } catch (err) {
      toast.show(errorText(err))
      return null
    }
  }

  async function remove() {
    const result = await run({ type: 'delete' })
    if (!result) return
    toast.show(ui.idea.deleted, {
      label: ui.common.undo,
      onPress: () => void run({ type: 'restore' }),
    })
    if (back) {
      void navigate({
        to: '/g/$groupId/p/$memberId',
        params: { groupId: group.id, memberId: back.id },
      })
    } else {
      void navigate({ to: '/g/$groupId', params: { groupId: group.id } })
    }
  }

  return (
    <article className="flex flex-col gap-6 px-5 pb-10 pt-6">
      <Link
        {...(back
          ? {
              to: '/g/$groupId/p/$memberId',
              params: { groupId: group.id, memberId: back.id },
            }
          : { to: '/g/$groupId', params: { groupId: group.id } })}
        className={cx(backLink, '-mb-4')}
      >
        <BackIcon />
        {back?.name ?? ui.group.navPeople}
      </Link>
      {deleted ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-field bg-soft p-4">
          <span className="font-semibold">{ui.idea.inTrash}</span>
          {writable ? (
            <Button size="sm" onPress={() => void run({ type: 'restore' }, ui.trash.restored)}>
              {ui.idea.restore}
            </Button>
          ) : null}
        </div>
      ) : null}

      <header className="flex flex-col gap-2">
        <span className="text-[15px] font-bold uppercase tracking-wide text-muted">
          {idea.kind === 'idea' ? ui.idea.kindIdea : ui.idea.kindPreference} · {ui.idea.for}{' '}
          {idea.recipients
            .map((r) => (r.removed ? `${r.name} ${ui.common.removedSuffix}` : r.name))
            .join(', ')}
        </span>
        <h2
          className={cx(
            'font-display text-[30px] leading-[1.1] text-ink',
            veto && 'text-muted line-through decoration-[3px]',
          )}
        >
          {idea.title}
        </h2>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {veto ? <VetoStamp label={veto} /> : null}
          {claim ? <ClaimBadge label={claim} /> : null}
          {given ? (
            <ClaimBadge label={ui.idea.givenIn(new Date(idea.givenAt ?? '').getFullYear())} />
          ) : null}
        </div>
      </header>

      {idea.image ? (
        <SafeImage
          src={ideaImageUrl(idea) ?? ''}
          alt={ui.idea.photoAlt(idea.title)}
          width={idea.image.width}
          height={idea.image.height}
          className="h-auto max-h-[60vh] w-full rounded-field bg-surface object-contain"
        />
      ) : null}

      {idea.note || idea.url || idea.priceCents !== null || idea.occasion ? (
        <dl className="flex flex-col gap-3 rounded-field bg-surface p-4">
          {idea.note ? (
            <div>
              <dt className="sr-only">{ui.idea.note}</dt>
              <dd className="whitespace-pre-wrap text-[17px] text-ink">{idea.note}</dd>
            </div>
          ) : null}
          {idea.priceCents !== null ? (
            <div className="flex gap-2">
              <dt className="text-muted">{ui.idea.price}:</dt>
              <dd className="font-semibold">{formatPrice(idea.priceCents)}</dd>
            </div>
          ) : null}
          {idea.occasion ? (
            <div className="flex flex-wrap items-center gap-x-2">
              <dt className="text-muted">{ui.idea.occasion}:</dt>
              <dd>
                <Link
                  to="/g/$groupId/anlass/$occasionId"
                  params={{ groupId: idea.groupId, occasionId: idea.occasion.id }}
                  className={textLink}
                >
                  {idea.occasion.title}
                </Link>
                <span className="text-muted">
                  {' · '}
                  {formatDay(idea.occasion.date, berlinToday())}
                </span>
              </dd>
            </div>
          ) : null}
          {idea.url ? (
            <div>
              <dt className="sr-only">{ui.idea.link}</dt>
              <dd>
                <a
                  href={idea.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className={textLink}
                >
                  {hostOf(idea.url)}
                </a>
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      {idea.vetoes.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {idea.vetoes.map((v) => (
            <li key={v.member.id} className="text-[15px] text-ink">
              <span className="font-semibold text-veto">{ui.idea.vetoBy(v.member.name)}:</span>{' '}
              {v.reason === 'already_has'
                ? ui.idea.vetoAlreadyHas(idea.recipients.map((r) => r.name))
                : ui.idea.vetoDoesNotFit}
              {v.note ? ` – ${v.note}` : ''}
            </li>
          ))}
        </ul>
      ) : null}

      {!deleted && writable ? (
        <div className="flex flex-col gap-3">
          {idea.kind === 'idea' && !given ? (
            idea.claim?.isMine ? (
              <div className="grid grid-cols-2 gap-2">
                <Button variant="claim" onPress={() => void run({ type: 'given' })}>
                  {ui.idea.markGiven}
                </Button>
                <Button variant="secondary" onPress={() => void run({ type: 'unclaim' })}>
                  {ui.idea.unclaim}
                </Button>
              </div>
            ) : !idea.claim ? (
              <Button
                size="lg"
                onPress={() => {
                  if (idea.vetoes.length > 0) setConfirmClaim(true)
                  else void run({ type: 'claim' })
                }}
              >
                {ui.idea.claim}
              </Button>
            ) : null
          ) : null}
          {given && idea.claim?.isMine ? (
            <Button variant="secondary" onPress={() => void run({ type: 'unclaim' })}>
              {ui.idea.unclaim}
            </Button>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onPress={() => setEditOpen(true)}>
              {ui.common.edit}
            </Button>
            {myVeto ? (
              <Button variant="secondary" size="sm" onPress={() => void run({ type: 'unveto' })}>
                {ui.idea.vetoRemove}
              </Button>
            ) : (
              <Button variant="secondary" size="sm" onPress={() => setVetoOpen(true)}>
                {ui.idea.vetoAction}
              </Button>
            )}
            <Button variant="secondary" size="sm" onPress={() => void remove()}>
              {ui.common.delete}
            </Button>
          </div>
        </div>
      ) : null}

      <p className="text-[15px] text-muted">
        {ui.idea.lastChanged(idea.updatedBy.name, relativeTime(idea.updatedAt))}
        {idea.createdBy.id !== idea.updatedBy.id
          ? ` · ${ui.idea.createdBy(idea.createdBy.name)}`
          : ''}
      </p>

      <Comments ideaId={idea.id} readOnly={deleted || !writable} />

      <EditSheet idea={idea} isOpen={editOpen && writable} onOpenChange={setEditOpen} />
      <VetoSheet idea={idea} isOpen={vetoOpen} onOpenChange={setVetoOpen} />
      <Confirm
        isOpen={confirmClaim}
        onOpenChange={setConfirmClaim}
        title={ui.idea.claimDespiteVetoTitle}
        text={ui.idea.claimDespiteVetoText}
        confirmLabel={ui.idea.claimDespiteVetoYes}
        onConfirm={() => void run({ type: 'claim', confirmVeto: true })}
      />
    </article>
  )
}

type Draft = {
  kind: IdeaKind
  title: string
  note: string
  url: string
  price: string
  recipientIds: string[]
  occasionId: string | null
}

const draftOf = (idea: Idea): Draft => ({
  kind: idea.kind,
  title: idea.title,
  note: idea.note ?? '',
  url: idea.url ?? '',
  price: priceInput(idea.priceCents),
  recipientIds: idea.recipients.filter((r) => !r.removed).map((r) => r.id),
  occasionId: idea.occasion?.id ?? null,
})

type PhotoChange =
  { mode: 'keep' } | { mode: 'remove' } | { mode: 'new'; blob: Blob; url: string; id: string }

function shownPhoto(idea: Idea, change: PhotoChange): string | null {
  if (change.mode === 'new') return change.url
  if (change.mode === 'remove') return null
  return ideaImageUrl(idea)
}

function EditSheet({
  idea,
  isOpen,
  onOpenChange,
}: {
  idea: Idea
  isOpen: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { group } = useGroupContext()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const update = useUpdateIdea(idea.id)
  const occasions = useOccasions(group.id)
  const [draft, setDraft] = useState<Draft>(() => draftOf(idea))
  const [error, setError] = useState<string | null>(null)
  const [conflict, setConflict] = useState<Idea | null>(null)
  const [photo, setPhoto] = useState<PhotoChange>({ mode: 'keep' })
  const [uploading, setUploading] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  // Nur beim Öffnen übernehmen, nicht bei jeder Aktualisierung im Hintergrund.
  // biome-ignore lint/correctness/useExhaustiveDependencies: absichtlich nur isOpen
  useEffect(() => {
    if (isOpen) {
      setDraft(draftOf(idea))
      setError(null)
      setConflict(null)
      setPhoto({ mode: 'keep' })
    }
  }, [isOpen])

  useEffect(
    () => () => (photo.mode === 'new' ? URL.revokeObjectURL(photo.url) : undefined),
    [photo],
  )

  async function pickPhoto(file: File | undefined) {
    if (!file) return
    setError(null)
    try {
      const blob = await resizePhoto(file)
      setPhoto({ mode: 'new', blob, url: URL.createObjectURL(blob), id: newId() })
    } catch (err) {
      setError(err instanceof PhotoUnreadable ? ui.capture.photoUnreadable : ui.common.offline)
    }
  }

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }))

  function close() {
    onOpenChange(false)
    void navigate({ to: '.', search: {}, replace: true })
  }

  async function save(version: number) {
    const price = parsePrice(draft.price)
    if (price === 'invalid') {
      setError(ui.common.priceInvalid)
      return
    }
    let imageId: string | null | undefined
    if (photo.mode === 'remove') imageId = null
    if (photo.mode === 'new') {
      setUploading(true)
      try {
        imageId = (await uploadImage(group.id, photo.blob, photo.id)).id
      } catch (err) {
        setError(errorText(err))
        return
      } finally {
        setUploading(false)
      }
    }
    const body: UpdateIdeaBody = {
      ...(imageId !== undefined ? { imageId } : {}),
      version,
      kind: draft.kind,
      title: draft.title.trim(),
      note: draft.note.trim() || null,
      url: draft.url.trim() || null,
      priceCents: price,
      recipientIds: draft.recipientIds,
      // Nur bei Änderung senden: Einen Anlass, den das Profil nicht sieht,
      // darf das Bearbeiten nicht stillschweigend entfernen.
      ...(draft.occasionId !== (idea.occasion?.id ?? null) ? { occasionId: draft.occasionId } : {}),
    }
    try {
      await update.mutateAsync(body)
      setConflict(null)
      close()
    } catch (err) {
      if (err instanceof ApiError && err.code === 'version_conflict' && err.problem?.current) {
        setConflict(err.problem.current as Idea)
      } else {
        setError(errorText(err))
      }
    }
  }

  const people = group.members.filter((m) => !m.isMe)
  const valid = draft.title.trim().length > 0 && draft.recipientIds.length > 0
  // Zuordnen lassen sich gespeicherte Anlässe (Geburtstage haben keine ID).
  const choices = (occasions.data?.upcoming ?? []).flatMap((o) =>
    o.id && o.title ? [{ id: o.id, title: o.title, date: o.date }] : [],
  )
  if (idea.occasion && !choices.some((c) => c.id === idea.occasion?.id)) {
    choices.unshift({ id: idea.occasion.id, title: idea.occasion.title, date: idea.occasion.date })
  }
  const today = berlinToday()

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={(open) => (open ? onOpenChange(true) : close())}
      title={ui.idea.editTitle}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (valid) void save(idea.version)
        }}
      >
        <Segmented
          label={ui.capture.kindLabel}
          value={draft.kind}
          onChange={(v) => set('kind', v)}
          options={[
            { id: 'idea', label: ui.capture.idea },
            { id: 'preference', label: ui.capture.preference },
          ]}
        />
        <Field
          label={ui.idea.title}
          value={draft.title}
          onChange={(v) => set('title', v)}
          maxLength={LIMITS.title}
        />
        <Field
          label={ui.idea.note}
          value={draft.note}
          onChange={(v) => set('note', v)}
          multiline
          maxLength={LIMITS.note}
        />
        <Field
          label={ui.idea.link}
          value={draft.url}
          onChange={(v) => set('url', v)}
          type="url"
          inputMode="url"
          placeholder="https://"
        />
        <Field
          label={ui.idea.price}
          value={draft.price}
          onChange={(v) => set('price', v)}
          inputMode="decimal"
          placeholder={ui.idea.pricePlaceholder}
        />
        <div className="flex flex-col gap-2">
          <span className="text-[15px] font-semibold">{ui.idea.photo}</span>
          <div className="flex flex-wrap items-center gap-3">
            {shownPhoto(idea, photo) ? (
              <img
                src={shownPhoto(idea, photo) ?? undefined}
                alt=""
                className="size-24 rounded-[14px] object-cover"
              />
            ) : null}
            <Button variant="secondary" size="sm" onPress={() => fileInput.current?.click()}>
              {shownPhoto(idea, photo) ? ui.idea.changePhoto : ui.idea.addPhoto}
            </Button>
            {shownPhoto(idea, photo) ? (
              <Button variant="quiet" size="sm" onPress={() => setPhoto({ mode: 'remove' })}>
                {ui.idea.removePhoto}
              </Button>
            ) : null}
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => {
                void pickPhoto(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </div>
        </div>
        {choices.length > 0 ? (
          <label className="flex flex-col gap-1.5">
            <span className="text-[15px] font-semibold">{ui.idea.occasion}</span>
            <select
              value={draft.occasionId ?? ''}
              onChange={(e) => set('occasionId', e.target.value || null)}
              className={selectClass}
            >
              <option value="">{ui.idea.noOccasion}</option>
              {choices.map((c) => (
                <option key={c.id} value={c.id}>
                  {`${c.title} · ${formatDay(c.date, today)}`}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div className="flex flex-col gap-2">
          <span className="text-[15px] font-semibold">{ui.idea.recipients}</span>
          <ToggleButtonGroup
            aria-label={ui.idea.recipients}
            selectionMode="multiple"
            selectedKeys={draft.recipientIds}
            onSelectionChange={(k) => set('recipientIds', [...k].map(String))}
            className="flex flex-wrap gap-2"
          >
            {people.map((p) => (
              <ToggleButton
                key={p.id}
                id={p.id}
                className="min-h-11 rounded-chip border-2 border-line bg-surface px-4 font-semibold text-muted data-[selected]:border-brand-ink data-[selected]:text-ink"
              >
                {p.name}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </div>
        {error ? (
          <p role="alert" className="font-semibold text-veto">
            {error}
          </p>
        ) : null}
        <Button type="submit" size="lg" isDisabled={!valid || update.isPending || uploading}>
          {update.isPending || uploading ? ui.common.saving : ui.common.save}
        </Button>
      </form>
      {conflict ? (
        <ConflictChoice
          mine={draft}
          theirs={conflict}
          onKeepMine={() => void save(conflict.version)}
          onKeepTheirs={() => {
            qc.setQueryData(keys.idea(conflict.id), conflict)
            setConflict(null)
            close()
          }}
        />
      ) : null}
    </Sheet>
  )
}

/** 409: beide Fassungen zur Auswahl. */
function ConflictChoice({
  mine,
  theirs,
  onKeepMine,
  onKeepTheirs,
}: {
  mine: Draft
  theirs: Idea
  onKeepMine: () => void
  onKeepTheirs: () => void
}) {
  const other = draftOf(theirs)
  const rows: { label: string; a: string; b: string }[] = [
    { label: ui.idea.title, a: mine.title, b: other.title },
    { label: ui.idea.note, a: mine.note, b: other.note },
    { label: ui.idea.link, a: mine.url, b: other.url },
    { label: ui.idea.price, a: mine.price, b: other.price },
  ].filter((r) => r.a.trim() !== r.b.trim())
  return (
    <section
      role="alertdialog"
      aria-labelledby="conflict-title"
      className="flex flex-col gap-4 rounded-field border-2 border-brand-ink bg-surface p-4"
    >
      <h3 id="conflict-title" className="font-display text-[24px] leading-tight">
        {ui.idea.conflictTitle}
      </h3>
      <p>{ui.idea.conflictText(theirs.updatedBy.name)}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-2 rounded-chip bg-soft p-3">
          <h4 className="font-bold">{ui.idea.conflictMine}</h4>
          {rows.map((r) => (
            <p key={r.label}>
              <span className="text-muted">{r.label}:</span> {r.a || '–'}
            </p>
          ))}
          <Button size="sm" onPress={onKeepMine}>
            {ui.idea.conflictKeepMine}
          </Button>
        </div>
        <div className="flex flex-col gap-2 rounded-chip bg-soft p-3">
          <h4 className="font-bold">{ui.idea.conflictTheirs(theirs.updatedBy.name)}</h4>
          {rows.map((r) => (
            <p key={r.label}>
              <span className="text-muted">{r.label}:</span> {r.b || '–'}
            </p>
          ))}
          <Button size="sm" variant="secondary" onPress={onKeepTheirs}>
            {ui.idea.conflictKeepTheirs}
          </Button>
        </div>
      </div>
    </section>
  )
}

function VetoSheet({
  idea,
  isOpen,
  onOpenChange,
}: {
  idea: Idea
  isOpen: boolean
  onOpenChange: (open: boolean) => void
}) {
  const action = useIdeaAction(idea.id)
  const toast = useToast()
  const [reason, setReason] = useState<VetoReason>('already_has')
  const [note, setNote] = useState('')

  useEffect(() => {
    if (isOpen) {
      setReason('already_has')
      setNote('')
    }
  }, [isOpen])

  return (
    <Sheet isOpen={isOpen} onOpenChange={onOpenChange} title={ui.idea.vetoTitle}>
      <form
        className="flex flex-col gap-5"
        onSubmit={async (e) => {
          e.preventDefault()
          try {
            await action.mutateAsync({ type: 'veto', body: { reason, note: note.trim() || null } })
            onOpenChange(false)
          } catch (err) {
            toast.show(errorText(err))
          }
        }}
      >
        <Segmented
          label={ui.idea.vetoTitle}
          value={reason}
          onChange={setReason}
          options={[
            {
              id: 'already_has',
              label: ui.idea.vetoAlreadyHas(idea.recipients.map((r) => r.name)),
            },
            { id: 'does_not_fit', label: ui.idea.vetoDoesNotFit },
          ]}
        />
        <Field
          label={ui.idea.vetoNote}
          value={note}
          onChange={setNote}
          maxLength={LIMITS.vetoNote}
        />
        <Button type="submit" size="lg" isDisabled={action.isPending}>
          {ui.idea.vetoSubmit}
        </Button>
      </form>
    </Sheet>
  )
}

function Comments({ ideaId, readOnly }: { ideaId: string; readOnly: boolean }) {
  const query = useComments(ideaId)
  const { add } = useCommentActions(ideaId)
  const toast = useToast()
  const [text, setText] = useState('')
  const items = query.data?.items ?? []

  return (
    <section aria-labelledby="comments" className="flex flex-col gap-3">
      <h3 id="comments" className="text-[15px] font-bold uppercase tracking-wide text-muted">
        {ui.idea.comments}
      </h3>
      {items.length === 0 ? <p className="text-muted">{ui.idea.noComments}</p> : null}
      <ul className="flex flex-col gap-2">
        {items.map((c) => (
          <CommentItem key={c.id} comment={c} ideaId={ideaId} readOnly={readOnly} />
        ))}
      </ul>
      {!readOnly ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!text.trim()) return
            try {
              await add.mutateAsync(text.trim())
              setText('')
            } catch (err) {
              toast.show(errorText(err))
            }
          }}
        >
          <Field
            label={ui.idea.commentPlaceholder}
            value={text}
            onChange={setText}
            maxLength={LIMITS.comment}
            className="[&_label]:sr-only"
            placeholder={ui.idea.commentPlaceholder}
          />
          <Button type="submit" variant="secondary" isDisabled={!text.trim() || add.isPending}>
            {ui.idea.commentSend}
          </Button>
        </form>
      ) : null}
    </section>
  )
}

function CommentItem({
  comment,
  ideaId,
  readOnly,
}: {
  comment: Comment
  ideaId: string
  readOnly: boolean
}) {
  const { edit, remove } = useCommentActions(ideaId)
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(comment.text)
  return (
    <li className="rounded-field bg-surface p-3">
      <p className="text-[15px] text-muted">
        <span className="font-bold text-ink">{comment.member.name}</span> ·{' '}
        {relativeTime(comment.createdAt)}
        {comment.editedAt ? ` · ${ui.idea.commentEdited}` : ''}
      </p>
      {editing ? (
        <form
          className="mt-2 flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault()
            try {
              await edit.mutateAsync({ id: comment.id, text: text.trim() })
              setEditing(false)
            } catch (err) {
              toast.show(errorText(err))
            }
          }}
        >
          <Field
            label={ui.idea.comments}
            value={text}
            onChange={setText}
            maxLength={LIMITS.comment}
            className="[&_label]:sr-only"
          />
          <div className="flex gap-2">
            <Button type="submit" size="sm" isDisabled={!text.trim()}>
              {ui.common.save}
            </Button>
            <Button size="sm" variant="secondary" onPress={() => setEditing(false)}>
              {ui.common.cancel}
            </Button>
          </div>
        </form>
      ) : (
        <p className="mt-1 whitespace-pre-wrap text-[17px] text-ink">{comment.text}</p>
      )}
      {comment.isMine && !editing && !readOnly ? (
        <div className="mt-1 flex gap-1">
          <Button variant="quiet" size="sm" className="px-2!" onPress={() => setEditing(true)}>
            {ui.common.edit}
          </Button>
          <Button
            variant="quiet"
            size="sm"
            className="px-2!"
            onPress={() =>
              remove.mutate(comment.id, { onError: (err) => toast.show(errorText(err)) })
            }
          >
            {ui.common.delete}
          </Button>
        </div>
      ) : null}
    </li>
  )
}
