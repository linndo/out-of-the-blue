// Kleines Zeichen je Art des Anlasses, damit sich die Terminliste schnell lesen lässt.
import type { OccasionType } from '@psst/contract'

const stroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const

function Glyph({ type }: { type: OccasionType }) {
  switch (type) {
    case 'birthday':
      return (
        <>
          <path
            d="M4 20h16M5.5 20v-7h13v7M5.5 16c2 1.4 3.3-1.4 5 0s3.3 1.4 5 0 2.6 1.2 3 0M12 13V9.5"
            style={stroke}
          />
          <path
            d="M12 4c1.2 1.2 1.2 2.6 0 3.4-1.2-.8-1.2-2.2 0-3.4z"
            style={{ fill: 'currentColor' }}
          />
        </>
      )
    case 'christmas':
      return <path d="M12 3l5 6h-3l4 5h-3.5l3.5 4H6l3.5-4H6l4-5H7zM12 18v3" style={stroke} />
    case 'wedding':
      return (
        <>
          <circle cx="9" cy="14.5" r="5" style={stroke} />
          <circle cx="15" cy="14.5" r="5" style={stroke} />
          <path d="M13 6.5l2-2.5 2 2.5-2 2z" style={stroke} />
        </>
      )
    case 'secret_santa':
      return (
        <path
          d="M12 2.5Q12 12 21.5 12Q12 12 12 21.5Q12 12 2.5 12Q12 12 12 2.5Z"
          style={{ fill: 'currentColor' }}
        />
      )
    case 'other':
      return (
        <>
          <rect x="4" y="5" width="16" height="15" rx="3" style={stroke} />
          <path d="M4 10h16M9 3v4M15 3v4" style={stroke} />
        </>
      )
  }
}

export function OccasionIcon({ type, size = 44 }: { type: OccasionType; size?: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full bg-soft text-brand-ink"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        width={Math.round(size * 0.55)}
        height={Math.round(size * 0.55)}
        aria-hidden="true"
        focusable="false"
      >
        <Glyph type={type} />
      </svg>
    </span>
  )
}
