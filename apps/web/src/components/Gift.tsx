// Leitmotiv: Jede Person ist ein Geschenkpäckchen. Alle lassen sich öffnen,
// nur das eigene bleibt zu. Farben dürfen CSS-Werte sein (auch var(...)),
// deshalb stehen sie in style statt in SVG-Attributen.
import { useId } from 'react'

const lighten = (color: string, amount: number) =>
  `color-mix(in oklab, ${color} ${100 - amount}%, white)`
const darken = (color: string, amount: number) =>
  `color-mix(in oklab, ${color} ${100 - amount}%, black)`

const BODY = 'M14 52 H86 V84 a10 10 0 0 1 -10 10 H24 a10 10 0 0 1 -10 -10 Z'

function Bow({ ribbon }: { ribbon: string }) {
  const inner = darken(ribbon, 22)
  return (
    <g>
      <path d="M50 30 C40 14 18 12 20 24 C21 32 38 33 50 30 Z" style={{ fill: ribbon }} />
      <path d="M50 30 C60 14 82 12 80 24 C79 32 62 33 50 30 Z" style={{ fill: ribbon }} />
      <path
        d="M46 29 C38 21 28 20 28 25 C28 29 38 30 46 29 Z"
        style={{ fill: inner, opacity: 0.55 }}
      />
      <path
        d="M54 29 C62 21 72 20 72 25 C72 29 62 30 54 29 Z"
        style={{ fill: inner, opacity: 0.55 }}
      />
      <rect x="44" y="25" width="12" height="9" rx="4" style={{ fill: ribbon }} />
    </g>
  )
}

type SvgProps = { size?: number; className?: string }

function Svg({ size = 96, className, children }: SvgProps & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  )
}

/** Ein Päckchen in der Gruppenfarbe mit Schleife und Anhänger. */
export function Gift({
  color,
  ribbon,
  letter,
  ...svg
}: SvgProps & { color: string; ribbon: string; letter?: string }) {
  return (
    <Svg {...svg}>
      <Bow ribbon={ribbon} />
      <rect x="8" y="32" width="84" height="20" rx="7" style={{ fill: lighten(color, 16) }} />
      <path d={BODY} style={{ fill: color }} />
      <rect x="45" y="32" width="10" height="62" style={{ fill: ribbon }} />
      {letter ? (
        <g transform="rotate(-8 78 66)">
          <rect x="64" y="54" width="26" height="24" rx="6" style={{ fill: '#ffffff' }} />
          <text
            x="77"
            y="72"
            textAnchor="middle"
            fontFamily="'Bagel Fat One', system-ui"
            fontSize="17"
            style={{ fill: '#33203A' }}
          >
            {letter}
          </text>
        </g>
      ) : null}
    </Svg>
  )
}

/** Das eigene Päckchen: weiß mit farbiger Kontur, kreuzweise verschnürt, „Du“. */
export function OwnGift({ color, label, ...svg }: SvgProps & { color: string; label: string }) {
  const clip = useId()
  const ribbon = lighten(color, 55)
  const outline = { fill: '#ffffff', stroke: color, strokeWidth: 3.5 }
  return (
    <Svg {...svg}>
      <Bow ribbon={ribbon} />
      <defs>
        <clipPath id={clip}>
          <path d={BODY} />
        </clipPath>
      </defs>
      <path d={BODY} style={outline} />
      <g clipPath={`url(#${clip})`}>
        <rect x="14" y="68" width="72" height="9" style={{ fill: ribbon }} />
      </g>
      <rect x="8" y="32" width="84" height="20" rx="7" style={outline} />
      <rect x="45" y="33.75" width="10" height="58.5" style={{ fill: ribbon }} />
      <g transform="rotate(-10 76 66)">
        <rect x="60" y="54" width="34" height="24" rx="6" style={{ fill: color }} />
        <text
          x="77"
          y="71.5"
          textAnchor="middle"
          fontFamily="'Bagel Fat One', system-ui"
          fontSize="15"
          style={{ fill: 'var(--c-on-brand)' }}
        >
          {label}
        </text>
      </g>
    </Svg>
  )
}

/** Platzhalter „Person hinzufügen“: gestrichelt mit Plus. */
export function AddGift({ color, ...svg }: SvgProps & { color: string }) {
  return (
    <Svg {...svg}>
      <rect
        x="16"
        y="22"
        width="68"
        height="66"
        rx="12"
        style={{ fill: 'none', stroke: color, strokeWidth: 3.5, strokeDasharray: '9 7' }}
      />
      <path
        d="M50 38 V72 M33 55 H67"
        style={{ stroke: color, strokeWidth: 7, strokeLinecap: 'round' }}
      />
    </Svg>
  )
}
