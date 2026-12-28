// Der Kopf jeder Seite in der Gruppenfarbe, mit Wellenkante. Er ist überall
// gleich aufgebaut, damit Titel, Knopf und Reiter an ihrem Platz bleiben:
// Musterstreifen, Titel (rechts daneben ein Knopf), Unterzeile, Reiter.
import type { GroupColor } from '@psst/contract'
import { ui } from '@psst/contract/de'
import type { ReactNode } from 'react'
import { useOutbox } from '../api/outbox.ts'
import { ribbonColor, useDark } from '../lib/theme.ts'
import { HeaderPattern, type PatternKind } from './Pattern.tsx'

export function PageHeader({
  title,
  subtitle,
  color,
  pattern = 'dots',
  action,
  children,
}: {
  title: string
  subtitle?: string | undefined
  color: GroupColor
  pattern?: PatternKind
  action?: ReactNode
  children?: ReactNode
}) {
  const dark = useDark()
  const colors = [
    'var(--c-on-brand)',
    ribbonColor(color, 0, dark),
    ribbonColor(color, 1, dark),
    ribbonColor(color, 2, dark),
  ] as const
  return (
    <header className="on-brand relative bg-brand text-on-brand">
      <HeaderPattern kind={pattern} colors={colors} />
      <WaitingPill />
      <div className="relative mx-auto flex max-w-6xl flex-col px-5 pb-3 pt-[52px] lg:px-6">
        <div className="flex min-h-11 items-center justify-between gap-3">
          <h1 className="min-w-0 break-words font-display text-[32px] leading-none">{title}</h1>
          {action}
        </div>
        {subtitle ? <p className="mt-1 text-[17px] font-semibold">{subtitle}</p> : null}
        {children}
      </div>
      <div className="wave-edge absolute inset-x-0 top-full" aria-hidden="true" />
    </header>
  )
}

/** Hinweis oben rechts, solange Einträge auf Empfang warten. */
function WaitingPill() {
  const waiting = useOutbox().filter((e) => !e.failed).length
  if (waiting === 0) return null
  return (
    <p
      role="status"
      className="absolute right-4 top-3 z-10 rounded-chip bg-surface px-3 py-1 text-[14px] font-semibold text-ink"
    >
      {ui.outbox.pending(waiting)}
    </p>
  )
}
