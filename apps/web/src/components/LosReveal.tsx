// Das eigene Los (Spezifikation 8 und 11): dunkel mit Sternen. Beim ersten
// Öffnen mischen sich drei Päckchen, eines springt auf, der Name erscheint.
// Danach öffnet es ohne Mischen. Bei prefers-reduced-motion erscheint der Name
// ohne Bewegung. „Los wieder zudecken“ verbirgt alles.
import type { MyDraw } from '@psst/contract'
import { berlinToday } from '@psst/contract'
import { formatBudget, formatDay, ui } from '@psst/contract/de'
import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'
import { Button as AriaButton, Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components'
import { Gift } from './Gift.tsx'

// Feste Farben der Los-Ansicht (aus der Palette: Tanne und Honig dunkel).
const NIGHT = '#1D1424'
const MINT = '#79D3AE'
const MINT_LIGHT = '#A8E8CE'
const FIR = '#1B6E52'
const HONEY = '#F6CB52'
const HONEY_DARK = '#C9A13D'
const PINK = '#FF8FB3'
const STAR = '#2C5751'

type Phase = 'shuffle' | 'pop' | 'open'

const SHUFFLE_SECONDS = 1.6
const POP_SECONDS = 0.45

function sparkle(x: number, y: number, r: number): string {
  return `M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r} Z`
}

/** Sternenhimmel hinter allem, ohne Verzerrung auf jeder Bildschirmgröße. */
function Sky() {
  const big = [
    [40, 70, 16],
    [318, 96, 18],
    [64, 330, 13],
    [300, 400, 15],
    [34, 560, 12],
    [326, 610, 14],
    [70, 730, 14],
    [292, 742, 12],
    [180, 770, 9],
  ]
  const dots = [
    [120, 40],
    [250, 60],
    [20, 200],
    [340, 240],
    [150, 470],
    [24, 440],
    [336, 520],
    [210, 700],
    [110, 640],
  ]
  return (
    <svg
      className="pointer-events-none absolute inset-0 h-full w-full"
      viewBox="0 0 360 780"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      {big.map(([x = 0, y = 0, r = 0]) => (
        <path key={`${x}-${y}`} d={sparkle(x, y, r)} style={{ fill: STAR }} />
      ))}
      {dots.map(([x = 0, y = 0]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="2.4" style={{ fill: STAR }} />
      ))}
    </svg>
  )
}

/** Offenes Päckchen: Deckel fliegt, Funkeln drumherum. */
function OpenedGift({ animate }: { animate: boolean }) {
  const lidOpen = { x: 30, y: -36, rotate: -14 }
  return (
    <svg viewBox="0 0 240 230" className="h-auto w-[min(62vw,240px)]" aria-hidden="true">
      {/* Kiste */}
      <rect x="50" y="118" width="140" height="102" rx="16" style={{ fill: MINT }} />
      <ellipse cx="120" cy="120" rx="70" ry="11" style={{ fill: FIR }} />
      <rect x="110" y="126" width="20" height="94" style={{ fill: HONEY }} />
      {/* Deckel mit Schleife */}
      <motion.g
        initial={animate ? { x: 0, y: 18, rotate: 0 } : false}
        animate={lidOpen}
        transition={{ type: 'spring', stiffness: 170, damping: 13, delay: animate ? 0.05 : 0 }}
        style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
      >
        <rect x="36" y="78" width="168" height="34" rx="12" style={{ fill: MINT_LIGHT }} />
        <rect x="110" y="78" width="20" height="34" style={{ fill: HONEY }} />
        <path d="M120 80 C104 52 72 50 76 68 C79 80 104 82 120 80 Z" style={{ fill: HONEY }} />
        <path d="M120 80 C136 52 168 50 164 68 C161 80 136 82 120 80 Z" style={{ fill: HONEY }} />
        <path
          d="M114 78 C102 64 88 63 88 69 C88 75 102 78 114 78 Z"
          style={{ fill: HONEY_DARK, opacity: 0.7 }}
        />
        <path
          d="M126 78 C138 64 152 63 152 69 C152 75 138 78 126 78 Z"
          style={{ fill: HONEY_DARK, opacity: 0.7 }}
        />
      </motion.g>
      {/* Funkeln */}
      <motion.g
        initial={animate ? { opacity: 0, scale: 0.4 } : false}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.4, delay: animate ? 0.25 : 0 }}
        style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
      >
        <path d={sparkle(208, 88, 12)} style={{ fill: HONEY }} />
        <path d={sparkle(36, 140, 9)} style={{ fill: HONEY }} />
        <path d={sparkle(214, 176, 7)} style={{ fill: HONEY }} />
        <circle cx="30" cy="62" r="5" style={{ fill: PINK }} />
        <circle cx="222" cy="134" r="4.5" style={{ fill: PINK }} />
        <circle cx="178" cy="30" r="4" style={{ fill: HONEY }} />
      </motion.g>
    </svg>
  )
}

/** Drei Päckchen mischen sich; am Ende steht das gezogene in der Mitte. */
function Shuffle({ phase }: { phase: 'shuffle' | 'pop' }) {
  const step = 104
  // Plätze je Schritt: -1 links, 0 Mitte, 1 rechts. C landet in der Mitte.
  const paths = [
    { slots: [-1, 0, 0, 1, 1], ribbon: PINK },
    { slots: [0, -1, 1, 0, -1], ribbon: '#A9B3FF' },
    { slots: [1, 1, -1, -1, 0], ribbon: HONEY },
  ]
  return (
    <div className="relative flex h-48 w-full items-center justify-center">
      {paths.map((p, i) => {
        const chosen = i === 2
        const pop = phase === 'pop'
        return (
          <motion.div
            key={p.ribbon}
            className="absolute"
            initial={{ x: (p.slots[0] ?? 0) * step, y: 0, scale: 1, opacity: 1 }}
            animate={
              pop
                ? chosen
                  ? { x: 0, y: -14, scale: 1.3, rotate: [0, -8, 8, 0], opacity: 1 }
                  : { x: (p.slots[4] ?? 0) * step, scale: 0.8, opacity: 0 }
                : {
                    x: p.slots.map((s) => s * step),
                    y: [0, -16, 0, -16, 0],
                    rotate: [0, -5, 5, -5, 0],
                  }
            }
            transition={
              pop
                ? { duration: POP_SECONDS, ease: 'easeOut' }
                : { duration: SHUFFLE_SECONDS, ease: 'easeInOut' }
            }
          >
            <Gift color={MINT} ribbon={p.ribbon} size={96} />
          </motion.div>
        )
      })}
    </div>
  )
}

export function LosReveal({
  draw,
  animate,
  ideaCount,
  showIdeas,
  onClose,
  onIdeas,
}: {
  draw: MyDraw
  /** Erstes Öffnen: mit Mischen. */
  animate: boolean
  ideaCount: number
  /** Gibt es die Person noch in der Gruppe? Dann führt ein Knopf zu den Ideen. */
  showIdeas: boolean
  onClose: () => void
  onIdeas: () => void
}) {
  const reduceMotion = useReducedMotion()
  const moving = !reduceMotion
  const [phase, setPhase] = useState<Phase>(animate && moving ? 'shuffle' : 'open')

  useEffect(() => {
    if (phase === 'open') return
    const timer = window.setTimeout(
      () => setPhase(phase === 'shuffle' ? 'pop' : 'open'),
      (phase === 'shuffle' ? SHUFFLE_SECONDS : POP_SECONDS) * 1000,
    )
    return () => window.clearTimeout(timer)
  }, [phase])

  const budget = draw.budgetCents !== null ? formatBudget(draw.budgetCents) : null
  const when = ui.round.budgetAndDate(budget, formatDay(draw.date, berlinToday()))
  const name = draw.recipient.name
  const appear = (delay: number) =>
    moving
      ? {
          initial: { opacity: 0, y: 12 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.35, delay },
        }
      : {}

  return (
    <ModalOverlay
      isOpen
      onOpenChange={(open) => !open && onClose()}
      isDismissable
      className="fixed inset-0 z-50"
      style={{ background: NIGHT }}
    >
      <Modal className="h-full w-full">
        <Dialog
          aria-label={phase === 'open' ? undefined : ui.round.yourLos}
          className="relative flex h-full w-full flex-col items-center overflow-y-auto px-6 pb-10 pt-16 text-center outline-none"
          style={{ color: '#FBEFF3' }}
        >
          <Sky />
          {phase !== 'open' ? (
            <div className="relative flex flex-1 flex-col items-center justify-center gap-6">
              <p role="status" className="text-[20px] font-semibold">
                {ui.round.shuffling}
              </p>
              <Shuffle phase={phase} />
            </div>
          ) : (
            <div className="relative flex w-full max-w-sm flex-col items-center gap-4">
              <Heading slot="title" className="flex flex-col items-center gap-2">
                <motion.span className="block text-[22px] font-semibold" {...appear(0)}>
                  {ui.round.youGive}
                </motion.span>
                <motion.span
                  className="block max-w-full break-words font-display text-[clamp(56px,18vw,84px)] leading-none"
                  style={{ color: HONEY }}
                  initial={moving ? { opacity: 0, scale: 0.4 } : false}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 14, delay: 0.1 }}
                >
                  {name}
                </motion.span>
              </Heading>
              <OpenedGift animate={moving} />
              <motion.p className="text-[20px] font-semibold" {...appear(0.3)}>
                {when}
              </motion.p>
              <motion.div className="flex w-full flex-col items-center gap-3 pt-2" {...appear(0.4)}>
                {showIdeas ? (
                  <AriaButton
                    onPress={onIdeas}
                    className="flex min-h-14 w-full items-center justify-center rounded-button px-6 text-lg font-bold data-[pressed]:opacity-80"
                    style={{ background: MINT, color: NIGHT }}
                  >
                    {ui.round.ideasFor(ideaCount, name)}
                  </AriaButton>
                ) : null}
                <AriaButton
                  onPress={onClose}
                  className="min-h-11 rounded-button px-4 text-lg font-semibold underline-offset-4 data-[hovered]:underline"
                  style={{ color: MINT }}
                >
                  {ui.round.cover}
                </AriaButton>
              </motion.div>
            </div>
          )}
        </Dialog>
      </Modal>
    </ModalOverlay>
  )
}
