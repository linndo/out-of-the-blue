// Muster im Kopfbereich (Spezifikation 11). Es kommt vom nächsten Anlass:
// Konfetti beim Geburtstag, Sterne beim Wichteln, Tannenzweige an
// Weihnachten, Girlanden bei Hochzeiten, sonst ruhige Punkte.
//
// Muster laufen nie hinter Text: Sie liegen nur in Streifen, die der Kopf
// freihält, oben und unten (nur auf der Startseite der Gruppe) und am rechten
// Rand. Die Texte im Kopf sind höchstens 75 % breit und lassen den Rand frei.
// Jeder Streifen kachelt ein festes Motiv, damit nichts verzerrt.
import type { OccasionType } from '@psst/contract'
import { type ReactNode, useId } from 'react'
import { cx } from './ui.tsx'

export type PatternKind = 'confetti' | 'stars' | 'fir' | 'garland' | 'dots'

export function patternFor(type: OccasionType | null | undefined): PatternKind {
  switch (type) {
    case 'birthday':
      return 'confetti'
    case 'secret_santa':
      return 'stars'
    case 'christmas':
      return 'fir'
    case 'wedding':
      return 'garland'
    default:
      return 'dots'
  }
}

/** Farben: [0] Schrift auf der Gruppenfarbe, danach Akzente (Schleifenfarben). */
type Colors = readonly [string, string, string, string]

const INK = 0

function Band({
  className,
  width,
  height,
  offset = 0,
  children,
}: {
  className: string
  width: number
  height: number
  offset?: number
  children: ReactNode
}) {
  const id = useId()
  return (
    <svg
      className={cx('pointer-events-none absolute', className)}
      aria-hidden="true"
      focusable="false"
      data-pattern-band=""
    >
      <defs>
        <pattern
          id={id}
          width={width}
          height={height}
          patternUnits="userSpaceOnUse"
          patternTransform={offset ? `translate(${offset} 0)` : undefined}
        >
          {children}
        </pattern>
      </defs>
      <rect width="100%" height="100%" style={{ fill: `url(#${id})` }} />
    </svg>
  )
}

// ---------- Motive ----------

/** Streusel: [x, y, Drehung, Farbe]. */
function Sprinkles({ items, colors }: { items: number[][]; colors: Colors }) {
  return (
    <>
      {items.map(([x = 0, y = 0, angle = 0, color = 0]) => (
        <rect
          key={`${x}-${y}`}
          x={x - 7}
          y={y - 2.25}
          width="14"
          height="4.5"
          rx="2.25"
          transform={`rotate(${angle} ${x} ${y})`}
          style={{ fill: colors[color], opacity: color === INK ? 0.75 : 1 }}
        />
      ))}
    </>
  )
}

/** Vierzackiger Stern mit nach innen gewölbten Seiten. */
function sparkle(x: number, y: number, r: number): string {
  return `M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r} Z`
}

function Stars({ items, colors }: { items: number[][]; colors: Colors }) {
  return (
    <>
      {items.map(([x = 0, y = 0, r = 0, color = 0]) =>
        r > 2.5 ? (
          <path
            key={`${x}-${y}`}
            d={sparkle(x, y, r)}
            style={{ fill: colors[color], opacity: color === INK ? 0.6 : 1 }}
          />
        ) : (
          <circle
            key={`${x}-${y}`}
            cx={x}
            cy={y}
            r={r}
            style={{ fill: colors[color], opacity: 0.5 }}
          />
        ),
      )}
    </>
  )
}

/** Tannenzweig: Stiel von (x1, y1) nach (x2, y2) mit Nadeln zu beiden Seiten. */
function branch(x1: number, y1: number, x2: number, y2: number): string {
  const length = Math.hypot(x2 - x1, y2 - y1)
  const ux = (x2 - x1) / length
  const uy = (y2 - y1) / length
  const parts = [`M${x1} ${y1} L${x2} ${y2}`]
  for (let d = 4; d < length - 1; d += 4.5) {
    const px = x1 + ux * d
    const py = y1 + uy * d
    const needle = 7 * (1 - (d / length) * 0.45)
    for (const side of [1, -1]) {
      // Nadeln schräg nach vorn, 55° zum Stiel.
      const angle = side * ((55 * Math.PI) / 180)
      const nx = ux * Math.cos(angle) - uy * Math.sin(angle)
      const ny = ux * Math.sin(angle) + uy * Math.cos(angle)
      parts.push(
        `M${px.toFixed(1)} ${py.toFixed(1)} L${(px + nx * needle).toFixed(1)} ${(py + ny * needle).toFixed(1)}`,
      )
    }
  }
  return parts.join(' ')
}

function Fir({
  branches,
  baubles,
  colors,
}: {
  branches: number[][]
  baubles: number[][]
  colors: Colors
}) {
  return (
    <>
      {branches.map(([x1 = 0, y1 = 0, x2 = 0, y2 = 0]) => (
        <path
          key={`${x1}-${y1}`}
          d={branch(x1, y1, x2, y2)}
          style={{
            fill: 'none',
            stroke: colors[INK],
            strokeWidth: 2,
            strokeLinecap: 'round',
            opacity: 0.6,
          }}
        />
      ))}
      {baubles.map(([x = 0, y = 0, color = 1]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="3.6" style={{ fill: colors[color] }} />
      ))}
    </>
  )
}

/** Girlande: Bogen über die ganze Kachel mit Wimpeln, nahtlos aneinander. */
function Garland({ width, colors }: { width: number; colors: Colors }) {
  const sag = 22
  const point = (t: number) => {
    const x = t * width
    const y = 8 + 4 * sag * t * (1 - t)
    return [x, y] as const
  }
  const flags = [0.12, 0.3, 0.5, 0.7, 0.88]
  return (
    <>
      <path
        d={`M0 8 Q${width / 2} ${8 + 2 * sag} ${width} 8`}
        style={{ fill: 'none', stroke: colors[INK], strokeWidth: 1.8, opacity: 0.6 }}
      />
      {flags.map((t, i) => {
        const [x, y] = point(t)
        return (
          <path
            key={t}
            d={`M${x - 6} ${y} L${x + 6} ${y} L${x} ${y + 12} Z`}
            style={{ fill: colors[1 + (i % 3)] }}
          />
        )
      })}
    </>
  )
}

function Dots({ items, colors }: { items: number[][]; colors: Colors }) {
  return (
    <>
      {items.map(([x = 0, y = 0]) => (
        <circle
          key={`${x}-${y}`}
          cx={x}
          cy={y}
          r="2.2"
          style={{ fill: colors[INK], opacity: 0.3 }}
        />
      ))}
    </>
  )
}

// ---------- Streifen je Muster ----------

const TOP = { width: 180, height: 52 }
const SIDE = { width: 64, height: 110 }

function topTile(kind: PatternKind, colors: Colors): ReactNode {
  switch (kind) {
    case 'confetti':
      return (
        <Sprinkles
          colors={colors}
          items={[
            [14, 16, 35, 1],
            [40, 36, -25, 0],
            [64, 13, 62, 2],
            [90, 34, 18, 3],
            [114, 15, -48, 0],
            [138, 37, 70, 1],
            [160, 17, 24, 2],
          ]}
        />
      )
    case 'stars':
      return (
        <Stars
          colors={colors}
          items={[
            [18, 22, 8, 0],
            [52, 38, 1.8, 0],
            [74, 14, 5, 1],
            [104, 32, 9, 0],
            [134, 12, 1.8, 0],
            [154, 30, 5.5, 1],
          ]}
        />
      )
    case 'fir':
      return (
        <Fir
          colors={colors}
          branches={[
            [6, 6, 70, 30],
            [174, 8, 112, 34],
          ]}
          baubles={[
            [84, 22, 1],
            [96, 40, 2],
          ]}
        />
      )
    case 'garland':
      return <Garland width={TOP.width} colors={colors} />
    case 'dots':
      return (
        <Dots
          colors={colors}
          items={[
            [12, 20],
            [40, 34],
            [68, 16],
            [96, 30],
            [124, 14],
            [152, 32],
          ]}
        />
      )
  }
}

function sideTile(kind: PatternKind, colors: Colors): ReactNode {
  switch (kind) {
    case 'confetti':
      return (
        <Sprinkles
          colors={colors}
          items={[
            [22, 16, -30, 2],
            [44, 46, 55, 1],
            [20, 74, 15, 0],
            [46, 96, -60, 3],
          ]}
        />
      )
    case 'stars':
      return (
        <Stars
          colors={colors}
          items={[
            [24, 20, 6, 0],
            [46, 52, 1.8, 0],
            [30, 78, 8, 1],
            [50, 100, 1.8, 0],
          ]}
        />
      )
    case 'fir':
      return (
        <Fir
          colors={colors}
          branches={[[54, 6, 28, 70]]}
          baubles={[
            [46, 86, 1],
            [24, 98, 3],
          ]}
        />
      )
    case 'garland':
      return (
        <Stars
          colors={colors}
          items={[
            [26, 24, 2.4, 1],
            [44, 58, 2.4, 2],
            [24, 92, 2.4, 3],
          ]}
        />
      )
    case 'dots':
      return (
        <Dots
          colors={colors}
          items={[
            [24, 26],
            [44, 62],
            [26, 96],
          ]}
        />
      )
  }
}

/**
 * Das Muster als Streifen im Kopfbereich. `full` (Startseite der Gruppe):
 * oben, unten und rechts; sonst nur rechts.
 */
export function HeaderPattern({
  kind,
  colors,
  full,
}: {
  kind: PatternKind
  colors: Colors
  full: boolean
}) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" data-pattern={kind}>
      {full ? (
        <>
          <Band className="inset-x-0 top-0 h-[52px] w-full" {...TOP}>
            {topTile(kind, colors)}
          </Band>
          <Band className="inset-x-0 bottom-0 h-[52px] w-full" {...TOP} offset={70}>
            {topTile(kind, colors)}
          </Band>
        </>
      ) : null}
      <Band className={cx('right-0 w-16', full ? 'inset-y-[52px]' : 'inset-y-0')} {...SIDE}>
        {sideTile(kind, colors)}
      </Band>
    </div>
  )
}
