import type { Idea } from '@psst/contract'
import { formatPrice, ui } from '@psst/contract/de'
import { Link } from '@tanstack/react-router'
import { ideaImageUrl } from '../api/images.ts'
import { hostOf } from '../lib/links.ts'
import { cx, SafeImage } from './ui.tsx'

export function claimLabel(idea: Idea): string | null {
  if (!idea.claim) return null
  if (idea.claim.isMine) return ui.idea.claimedByMe
  if (idea.claim.isAnonymous) return ui.idea.claimedAnonymous
  return ui.idea.claimedBy(idea.claim.member.name)
}

export function vetoLabel(idea: Idea): string | null {
  const veto = idea.vetoes[0]
  if (!veto) return null
  return veto.reason === 'already_has'
    ? ui.idea.vetoAlreadyHas(idea.recipients.map((r) => r.name))
    : ui.idea.vetoDoesNotFit
}

/** Gekauft: gefülltes Schild in Tanne. */
export function ClaimBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex min-h-8 shrink-0 items-center rounded-chip bg-claim px-3 text-[15px] font-bold text-on-claim">
      {label}
    </span>
  )
}

/** Veto: Stempel, leicht gedreht. */
export function VetoStamp({ label }: { label: string }) {
  return (
    <span className="inline-flex min-h-8 shrink-0 -rotate-3 items-center rounded-[10px] border-2 border-veto px-3 text-[15px] font-bold text-veto">
      {label}
    </span>
  )
}

/** Eine Zeile in einer Ideenliste (Zeilen statt Kartenstapel). */
export function IdeaRow({
  idea,
  groupId,
  hint,
}: {
  idea: Idea
  groupId: string
  /** Zusatz vorn in der zweiten Zeile, z. B. „passt zum Anlass“. */
  hint?: string
}) {
  const veto = vetoLabel(idea)
  const claim = claimLabel(idea)
  const meta = [
    hint ?? null,
    idea.priceCents !== null ? formatPrice(idea.priceCents) : null,
    idea.url ? hostOf(idea.url) : null,
    idea.commentCount > 0 ? ui.idea.commentCount(idea.commentCount) : null,
  ].filter(Boolean)
  return (
    <li className="border-b-2 border-line last:border-b-0">
      <Link
        to="/g/$groupId/i/$ideaId"
        params={{ groupId, ideaId: idea.id }}
        className="flex min-h-14 items-center justify-between gap-3 px-1 py-3"
      >
        {idea.image ? (
          <SafeImage
            src={ideaImageUrl(idea) ?? ''}
            alt=""
            loading="lazy"
            placeholder
            className="size-12 shrink-0 rounded-[12px] object-cover"
          />
        ) : null}
        <span className="min-w-0 flex-1">
          <span
            className={cx(
              'block text-[17px]',
              veto ? 'text-muted line-through decoration-2' : 'text-ink',
            )}
          >
            {idea.title}
          </span>
          {meta.length > 0 ? (
            <span className="block truncate text-[15px] text-muted">{meta.join(' · ')}</span>
          ) : null}
        </span>
        {veto ? <VetoStamp label={veto} /> : claim ? <ClaimBadge label={claim} /> : null}
      </Link>
    </li>
  )
}
