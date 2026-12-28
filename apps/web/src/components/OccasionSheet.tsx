// Anlass anlegen oder bearbeiten, auch für Wichtelrunden (Titel, Termin, Budget).
// Wer gefeiert wird, sieht den Anlass nicht: Deshalb fehlen hier das eigene
// Profil und wer den Anlass angelegt hat.
import type { GroupDetail, Occasion, StoredOccasionType } from '@psst/contract'
import { berlinToday, LIMITS } from '@psst/contract'
import { ui } from '@psst/contract/de'
import { useEffect, useState } from 'react'
import { ToggleButton, ToggleButtonGroup } from 'react-aria-components'
import { errorText } from '../api/client.ts'
import { useCreateOccasion, useOccasionActions } from '../api/queries.ts'
import { tagLetter } from '../lib/names.ts'
import { parsePrice, priceInput } from '../lib/text.ts'
import { ribbonColor, useDark } from '../lib/theme.ts'
import { Gift } from './Gift.tsx'
import { Button, cx, DateField, Field, Segmented, Sheet } from './ui.tsx'

type Kind = Exclude<StoredOccasionType, 'secret_santa'>

function nextChristmas(today: string): string {
  const year = Number(today.slice(0, 4))
  return `${year}-12-24` >= today ? `${year}-12-24` : `${year + 1}-12-24`
}

export function OccasionSheet({
  group,
  isOpen,
  onOpenChange,
  round = false,
  occasion,
  onSaved,
}: {
  group: GroupDetail
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  /** Neue Wichtelrunde statt eines Anlasses. */
  round?: boolean
  /** Bearbeiten statt anlegen. */
  occasion?: Occasion
  onSaved?: (occasion: Occasion) => void
}) {
  const dark = useDark()
  const today = berlinToday()
  const isRound = round || occasion?.type === 'secret_santa'
  const create = useCreateOccasion(group.id)
  const actions = useOccasionActions(occasion?.id ?? '')
  const [kind, setKind] = useState<Kind>('other')
  const [title, setTitle] = useState('')
  const [date, setDate] = useState('')
  const [peopleIds, setPeopleIds] = useState<string[]>([])
  const [budget, setBudget] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen) return
    setError(null)
    if (occasion) {
      setKind(occasion.type === 'secret_santa' ? 'other' : occasion.type)
      setTitle(occasion.title)
      setDate(occasion.date)
      setPeopleIds(occasion.people.map((p) => p.id))
      setBudget(priceInput(occasion.budgetCents))
    } else {
      setKind('other')
      setTitle(round ? ui.round.titleDefault : '')
      setDate('')
      setPeopleIds([])
      setBudget('')
    }
  }, [isOpen, occasion, round])

  const creatorId = occasion?.createdBy.id ?? group.me.id
  const candidates = group.members.filter((m) => !m.isMe && m.id !== creatorId)
  const saving = create.isPending || actions.update.isPending

  function changeKind(next: Kind) {
    setKind(next)
    // Weihnachten hat Titel und Datum fast immer schon.
    if (next === 'christmas') {
      if (!title.trim()) setTitle(ui.occasions.types.christmas)
      if (!date) setDate(nextChristmas(today))
    } else if (title === ui.occasions.types.christmas) {
      setTitle('')
    }
  }

  async function save() {
    const price = isRound ? parsePrice(budget) : null
    if (price === 'invalid') {
      setError(ui.common.priceInvalid)
      return
    }
    if (!title.trim() || !date) return
    setError(null)
    try {
      const saved = occasion
        ? await actions.update.mutateAsync({
            title: title.trim(),
            date,
            ...(isRound ? { budgetCents: price } : { peopleIds }),
          })
        : await create.mutateAsync(
            isRound
              ? { type: 'secret_santa', title: title.trim(), date, budgetCents: price }
              : { type: kind, title: title.trim(), date, peopleIds },
          )
      onOpenChange(false)
      onSaved?.(saved)
    } catch (err) {
      setError(errorText(err))
    }
  }

  const sheetTitle = occasion
    ? ui.occasions.editTitle
    : isRound
      ? ui.round.startTitle
      : ui.occasions.addTitle

  return (
    <Sheet isOpen={isOpen} onOpenChange={onOpenChange} title={sheetTitle}>
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        {!occasion && !isRound ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-[15px] font-semibold text-ink">{ui.occasions.kind}</span>
            <Segmented
              label={ui.occasions.kind}
              value={kind}
              onChange={changeKind}
              options={[
                { id: 'christmas', label: ui.occasions.types.christmas },
                { id: 'wedding', label: ui.occasions.types.wedding },
                { id: 'other', label: ui.occasions.types.other },
              ]}
            />
          </div>
        ) : null}

        <Field
          label={ui.occasions.titleLabel}
          value={title}
          onChange={setTitle}
          placeholder={isRound ? ui.round.titleDefault : ui.occasions.titlePlaceholder}
          maxLength={LIMITS.occasionTitle}
          isRequired
        />
        <DateField
          label={isRound ? ui.round.date : ui.occasions.date}
          value={date}
          onChange={setDate}
          min={isRound ? today : undefined}
          isRequired
        />

        {isRound ? (
          <Field
            label={ui.round.budget}
            value={budget}
            onChange={setBudget}
            inputMode="decimal"
            placeholder={ui.round.budgetPlaceholder}
          />
        ) : candidates.length > 0 ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-[15px] font-semibold text-ink">{ui.occasions.people}</span>
            <span className="text-[14px] text-muted">{ui.occasions.peopleHint}</span>
            <ToggleButtonGroup
              aria-label={ui.occasions.people}
              selectionMode="multiple"
              selectedKeys={peopleIds}
              onSelectionChange={(keys) => setPeopleIds([...keys].map(String))}
              className="-mx-5 flex gap-1 overflow-x-auto px-5 pb-1"
            >
              {candidates.map((m) => (
                <ToggleButton
                  key={m.id}
                  id={m.id}
                  className={cx(
                    'flex min-w-[84px] shrink-0 flex-col items-center gap-1 rounded-chip border-[3px] border-transparent px-2 pb-2 pt-1',
                    'text-muted data-[selected]:border-brand-ink data-[selected]:bg-surface data-[selected]:text-ink',
                  )}
                >
                  <Gift
                    color="var(--c-brand)"
                    ribbon={ribbonColor(group.color, m.colorIndex, dark)}
                    letter={tagLetter(m.name)}
                    size={52}
                  />
                  <span className="max-w-[88px] truncate text-[15px] font-semibold">{m.name}</span>
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="font-semibold text-veto">
            {error}
          </p>
        ) : null}

        <Button type="submit" size="lg" isDisabled={!title.trim() || !date || saving}>
          {saving ? ui.common.saving : occasion ? ui.common.save : ui.occasions.create}
        </Button>
      </form>
    </Sheet>
  )
}
