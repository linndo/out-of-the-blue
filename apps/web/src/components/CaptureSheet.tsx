// „Was ist dir aufgefallen?“ – vom Öffnen bis zum Speichern reichen drei
// Tipper plus Text: Plus-Knopf, Päckchen, Speichern.
import type { GroupDetail, Idea, IdeaKind, LinkPreview } from '@psst/contract'
import { LIMITS } from '@psst/contract'
import { ui } from '@psst/contract/de'
import { useQueries } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ToggleButton, ToggleButtonGroup } from 'react-aria-components'
import { api, unwrap } from '../api/client.ts'
import { fetchLinkPreview, imageUrl } from '../api/images.ts'
import { saveEntry, useOutbox } from '../api/outbox.ts'
import { keys } from '../api/queries.ts'
import { newId } from '../lib/browser.ts'
import { extractUrl, hostOf } from '../lib/links.ts'
import { tagLetter } from '../lib/names.ts'
import { PhotoUnreadable, resizePhoto } from '../lib/photo.ts'
import { similar } from '../lib/similar.ts'
import { recentRecipients, rememberLastGroup, rememberRecipients } from '../lib/storage.ts'
import { splitText } from '../lib/text.ts'
import { ribbonColor, useDark } from '../lib/theme.ts'
import { Gift } from './Gift.tsx'
import { ClaimBadge, claimLabel, VetoStamp, vetoLabel } from './IdeaRow.tsx'
import { useToast } from './Toast.tsx'
import { Button, CameraIcon, CloseIcon, cx, Field, LinkIcon, Segmented, Sheet } from './ui.tsx'

export type CaptureDefaults = {
  recipientIds?: string[]
  text?: string
  kind?: IdeaKind
  /** Von der Seite eines Anlasses: Die Idee wird diesem Anlass zugeordnet. */
  occasionId?: string
}

type Photo = { blob: Blob; url: string }
type Preview = { url: string; data: LinkPreview | null; loading: boolean }

export function CaptureSheet({
  group,
  choices,
  onChoose,
  isOpen,
  onOpenChange,
  defaults,
}: {
  group: GroupDetail
  /** Gruppen zur Auswahl, wenn das Blatt außerhalb einer Gruppe aufgeht. */
  choices: { id: string; name: string }[]
  onChoose: (groupId: string) => void
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  defaults: CaptureDefaults
}) {
  const dark = useDark()
  const toast = useToast()
  const navigate = useNavigate()
  const [text, setText] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [kind, setKind] = useState<IdeaKind>('idea')
  const [showLink, setShowLink] = useState(false)
  const [url, setUrl] = useState('')
  const [preview, setPreview] = useState<Preview | null>(null)
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  // Beim Öffnen: Vorgaben übernehmen (z. B. Person der aktuellen Seite).
  useEffect(() => {
    if (!isOpen) return
    setText(defaults.text ?? '')
    setPicked(defaults.recipientIds ?? [])
    setKind(defaults.kind ?? 'idea')
    setShowLink(false)
    setUrl('')
    setPreview(null)
    setPhoto(null)
    setError(null)
  }, [isOpen, defaults])

  // Vorschaubild des Fotos wieder freigeben.
  useEffect(() => () => (photo ? URL.revokeObjectURL(photo.url) : undefined), [photo])

  // Link-Vorschau, kurz nachdem eine Adresse feststeht.
  const cleanUrl = validHttpUrl(url)
  useEffect(() => {
    if (!cleanUrl) {
      setPreview(null)
      return
    }
    let cancelled = false
    setPreview({ url: cleanUrl, data: null, loading: navigator.onLine })
    if (!navigator.onLine) return
    const timer = setTimeout(() => {
      fetchLinkPreview(group.id, cleanUrl)
        .then((data) => {
          if (!cancelled) setPreview({ url: cleanUrl, data, loading: false })
        })
        .catch(() => {
          // Keine Vorschau: Der Link bleibt mit dem Namen der Website stehen.
          if (!cancelled) setPreview({ url: cleanUrl, data: null, loading: false })
        })
    }, 400)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [cleanUrl, group.id])

  // Personen als Päckchen, zuletzt benutzte zuerst. Das eigene fehlt.
  // biome-ignore lint/correctness/useExhaustiveDependencies: bei jedem Öffnen neu sortieren
  const people = useMemo(() => {
    const others = group.members.filter((m) => !m.isMe)
    const recent = recentRecipients(group.id)
    const rank = (id: string) => {
      const i = recent.indexOf(id)
      return i === -1 ? Number.MAX_SAFE_INTEGER : i
    }
    return [...others].sort((a, b) => rank(a.id) - rank(b.id) || a.colorIndex - b.colorIndex)
  }, [group, isOpen])

  // Nach einem Wechsel der Gruppe zählt nur, wer in dieser Gruppe ist.
  const chosen = people.filter((p) => picked.includes(p.id))
  const selected = chosen.map((p) => p.id)
  const names = chosen.map((p) => p.name)
  // Steht die Adresse noch am Ende des Texts, gilt sie beim Speichern als Link.
  const late = cleanUrl ? null : extractUrl(text)
  const lateUrl = late?.url ? validHttpUrl(late.url) : null
  const linkUrl = cleanUrl ?? lateUrl
  const textOnly = lateUrl && late ? late.rest : text
  const typedTitle = splitText(textOnly).title
  const ready = (typedTitle.length > 0 || linkUrl !== null) && selected.length > 0

  function changeText(value: string) {
    // Eine Adresse im Text wird zum Link: eingefügt sofort, getippt, sobald
    // danach etwas kommt (Leerzeichen, neue Zeile).
    const found = extractUrl(value)
    const pasted = value.length - text.length > 1
    if (found.url && !cleanUrl && (found.complete || pasted)) {
      setUrl(found.url)
      setText(found.rest)
    } else {
      setText(value)
    }
  }

  async function pickPhoto(file: File | undefined) {
    if (!file) return
    setError(null)
    try {
      const blob = await resizePhoto(file)
      setPhoto({ blob, url: URL.createObjectURL(blob) })
    } catch (err) {
      setError(err instanceof PhotoUnreadable ? ui.capture.photoUnreadable : ui.common.offline)
    }
  }

  async function save() {
    if (!ready || saving) return
    const split = splitText(textOnly)
    const title =
      split.title || preview?.data?.title || (linkUrl ? hostOf(linkUrl) : '') || ui.idea.link
    setError(null)
    setSaving(true)
    const result = await saveEntry({
      id: newId(),
      groupId: group.id,
      memberId: group.me.id,
      body: {
        kind,
        title: title.slice(0, LIMITS.title),
        note: split.note,
        url: linkUrl,
        recipientIds: selected,
        ...(defaults.occasionId ? { occasionId: defaults.occasionId } : {}),
      },
      photo: photo?.blob ?? null,
      photoId: photo ? newId() : null,
      imageId: photo ? null : (preview?.data?.image?.id ?? null),
      recipientNames: names,
    })
    setSaving(false)
    if (result.status === 'failed') {
      setError(result.message || ui.common.offline)
      return
    }
    rememberRecipients(group.id, selected)
    rememberLastGroup(group.id)
    onOpenChange(false)
    if (result.status === 'queued') {
      toast.show(ui.capture.savedOffline(names))
      return
    }
    const idea = result.idea
    toast.show(ui.capture.saved(names), {
      label: ui.capture.change,
      onPress: () =>
        void navigate({
          to: '/g/$groupId/i/$ideaId',
          params: { groupId: group.id, ideaId: idea.id },
          search: { edit: true },
        }),
    })
  }

  const buttonLabel =
    selected.length === 0
      ? ui.capture.chooseFirst
      : !ready
        ? ui.capture.writeFirst
        : ui.capture.saveFor(names)

  return (
    <Sheet isOpen={isOpen} onOpenChange={onOpenChange} title={ui.capture.title}>
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <Field
          label={ui.capture.textLabel}
          value={text}
          onChange={changeText}
          multiline
          autoFocus
          placeholder={ui.capture.placeholder}
          maxLength={LIMITS.title + LIMITS.note}
          className="[&_label]:sr-only [&_textarea]:border-brand-ink [&_textarea]:text-lg"
        />

        {photo || preview ? (
          <div className="flex flex-col gap-2">
            {photo ? (
              <Attachment
                imageSrc={photo.url}
                title={ui.capture.photo}
                removeLabel={ui.capture.removePhoto}
                onRemove={() => setPhoto(null)}
              />
            ) : null}
            {preview ? (
              <Attachment
                imageSrc={!photo && preview.data?.image ? imageUrl(preview.data.image) : null}
                title={
                  preview.loading
                    ? ui.capture.previewLoading
                    : (preview.data?.title ?? preview.data?.siteName ?? hostOf(preview.url))
                }
                subtitle={
                  preview.loading || preview.data?.title
                    ? (preview.data?.siteName ?? hostOf(preview.url))
                    : undefined
                }
                removeLabel={ui.capture.removeLink}
                onRemove={() => {
                  setUrl('')
                  setShowLink(false)
                }}
              />
            ) : null}
          </div>
        ) : null}

        {choices.length > 1 ? (
          <Segmented
            label={ui.capture.whichGroup}
            value={group.id}
            onChange={onChoose}
            options={choices.map((g) => ({ id: g.id, label: g.name }))}
          />
        ) : null}

        {people.length === 0 ? (
          <p className="text-muted">{ui.capture.noOthers}</p>
        ) : (
          <ToggleButtonGroup
            aria-label={ui.capture.forWhom}
            selectionMode="multiple"
            selectedKeys={selected}
            onSelectionChange={(k) => setPicked([...k].map(String))}
            className="-mx-5 flex gap-1 overflow-x-auto px-5 pb-1"
          >
            {people.map((p) => (
              <ToggleButton
                key={p.id}
                id={p.id}
                className={cx(
                  'flex min-w-[84px] shrink-0 flex-col items-center gap-1 rounded-chip border-[3px] border-transparent px-2 pb-2 pt-1',
                  'text-muted data-[selected]:border-brand-ink data-[selected]:bg-surface data-[selected]:text-ink',
                )}
              >
                <Gift
                  color="var(--c-brand)"
                  ribbon={ribbonColor(group.color, p.colorIndex, dark)}
                  letter={tagLetter(p.name)}
                  size={52}
                />
                <span className="max-w-[88px] truncate text-[15px] font-semibold">{p.name}</span>
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        )}

        <div className="flex items-center justify-between gap-2">
          <Segmented
            label={ui.capture.kindLabel}
            value={kind}
            onChange={setKind}
            options={[
              { id: 'idea', label: ui.capture.idea },
              { id: 'preference', label: ui.capture.preference },
            ]}
          />
          <div className="flex gap-2">
            <Button
              variant="secondary"
              aria-label={ui.capture.photoLabel}
              className="size-12 px-0!"
              onPress={() => fileInput.current?.click()}
            >
              <CameraIcon />
            </Button>
            <ToggleButton
              aria-label={ui.capture.link}
              isSelected={showLink || cleanUrl !== null}
              onChange={(on) => {
                setShowLink(on)
                if (!on) setUrl('')
              }}
              className="flex size-12 items-center justify-center rounded-button bg-soft text-ink data-[selected]:bg-strong data-[selected]:text-on-strong"
            >
              <LinkIcon />
            </ToggleButton>
          </div>
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            data-testid="photo-input"
            onChange={(e) => {
              void pickPhoto(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </div>

        {showLink && !cleanUrl ? (
          <Field
            label={ui.capture.linkLabel}
            value={url}
            onChange={setUrl}
            type="url"
            inputMode="url"
            placeholder="https://"
            autoFocus
          />
        ) : null}

        {error ? (
          <p role="alert" className="font-semibold text-veto">
            {error}
          </p>
        ) : null}

        <Button type="submit" size="lg" isDisabled={!ready || saving}>
          {saving ? ui.common.saving : buttonLabel}
        </Button>

        <AlreadyNoted group={group} selected={selected} names={names} text={text} />
      </form>
    </Sheet>
  )
}

function validHttpUrl(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  try {
    const url = new URL(trimmed)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

function Attachment({
  imageSrc,
  title,
  subtitle,
  removeLabel,
  onRemove,
}: {
  imageSrc: string | null
  title: string
  subtitle?: string
  removeLabel: string
  onRemove: () => void
}) {
  return (
    <div className="flex items-center gap-3 rounded-field bg-surface p-2 pr-1">
      {imageSrc ? (
        <img src={imageSrc} alt="" className="size-16 shrink-0 rounded-[14px] object-cover" />
      ) : (
        <span className="flex size-16 shrink-0 items-center justify-center rounded-[14px] bg-soft text-ink">
          <LinkIcon />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 font-semibold leading-snug text-ink">{title}</p>
        {subtitle ? <p className="truncate text-[15px] text-muted">{subtitle}</p> : null}
      </div>
      <Button variant="quiet" aria-label={removeLabel} className="size-11 px-0!" onPress={onRemove}>
        <CloseIcon />
      </Button>
    </div>
  )
}

type Noted = { key: string; title: string; idea: Idea | null; waiting: boolean }

/** „Schon notiert für Ben“: ähnliche Einträge beim Tippen, auch mit Veto und Verschenktes. */
function AlreadyNoted({
  group,
  selected,
  names,
  text,
}: {
  group: GroupDetail
  selected: string[]
  names: string[]
  text: string
}) {
  const results = useQueries({
    queries: selected.map((id) => ({
      queryKey: keys.memberIdeas(id),
      queryFn: () => unwrap(api.members[':id'].ideas.$get({ param: { id } })),
    })),
  })
  const waiting = useOutbox(group.id)

  const items: Noted[] = []
  const seen = new Set<string>()
  for (const r of results) {
    const data = r.data
    if (!data) continue
    for (const idea of [...data.preferences, ...data.ideas, ...data.given]) {
      if (seen.has(idea.id)) continue
      seen.add(idea.id)
      items.push({ key: idea.id, title: idea.title, idea, waiting: false })
    }
  }
  for (const entry of waiting) {
    if (seen.has(entry.id) || !entry.body.recipientIds.some((id) => selected.includes(id))) continue
    items.push({ key: entry.id, title: entry.body.title, idea: null, waiting: true })
  }

  const matches = similar(text, items)
  if (selected.length === 0 || matches.length === 0) return null
  return (
    <section aria-label={ui.capture.alreadyNoted(names)} className="flex flex-col gap-2">
      <h3 className="text-[15px] font-bold uppercase tracking-wide text-muted">
        {ui.capture.alreadyNoted(names)}
      </h3>
      <ul className="rounded-field bg-surface px-4">
        {matches.map((m) => {
          const veto = m.idea ? vetoLabel(m.idea) : null
          const claim = m.idea ? claimLabel(m.idea) : null
          const given = m.idea?.givenAt ? new Date(m.idea.givenAt).getFullYear() : null
          return (
            <li
              key={m.key}
              className="flex min-h-14 items-center justify-between gap-3 border-b-2 border-line py-2 last:border-b-0"
            >
              <span
                className={cx(
                  'text-[17px]',
                  veto || given ? 'text-muted line-through' : 'text-ink',
                )}
              >
                {m.title}
              </span>
              {veto ? (
                <VetoStamp label={veto} />
              ) : given ? (
                <span className="text-[15px] text-muted">{ui.idea.givenIn(given)}</span>
              ) : claim ? (
                <ClaimBadge label={claim} />
              ) : m.waiting ? (
                <span className="text-[15px] text-muted">{ui.outbox.waiting}</span>
              ) : null}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
