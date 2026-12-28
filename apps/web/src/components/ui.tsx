// Bedienelemente auf Basis von React Aria Components: Tastatur, Screenreader,
// sichtbarer Fokus, Tippflächen ab 44 Pixeln. Keine Schatten.
import { monthName, ui } from '@psst/contract/de'
import { type ReactNode, useId, useState } from 'react'
import {
  Button as AriaButton,
  type ButtonProps as AriaButtonProps,
  Dialog,
  Heading,
  Input,
  Label,
  Modal,
  ModalOverlay,
  TextArea,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
} from 'react-aria-components'
import { errorText } from '../api/client.ts'

const cx = (...classes: (string | false | null | undefined)[]) => classes.filter(Boolean).join(' ')

export { cx }

/** Unterstrichener Link im Text, 44 Pixel hoch. */
export const textLink =
  'inline-flex min-h-11 w-fit items-center font-semibold text-brand-ink underline underline-offset-4'

/** „‹ Personen“: eine Ebene nach oben, auf jeder Seite an derselben Stelle. */
export const backLink =
  '-ml-2 inline-flex min-h-11 w-fit items-center gap-1 rounded-chip pr-3 font-semibold text-ink'

/** Auswahlfeld des Geräts. */
export const selectClass =
  'min-h-12 w-full rounded-chip border-2 border-line bg-surface px-3 text-base text-ink focus:border-brand-ink focus:outline-none disabled:opacity-60'

type Variant = 'primary' | 'secondary' | 'quiet' | 'danger' | 'strong' | 'claim'

const variants: Record<Variant, string> = {
  primary: 'bg-brand text-on-brand',
  secondary: 'bg-soft text-ink',
  quiet: 'bg-transparent text-brand-ink underline-offset-4 hover:underline',
  danger: 'bg-transparent text-veto border-2 border-veto',
  strong: 'bg-strong text-on-strong',
  claim: 'bg-claim text-on-claim',
}

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: AriaButtonProps & { variant?: Variant; size?: 'md' | 'lg' | 'sm'; className?: string }) {
  return (
    <AriaButton
      {...props}
      className={cx(
        'inline-flex select-none items-center justify-center gap-2 rounded-button font-semibold transition-opacity',
        'disabled:cursor-not-allowed disabled:opacity-50 data-[pressed]:opacity-80',
        size === 'lg' && 'min-h-14 px-6 text-lg',
        size === 'md' && 'min-h-12 px-5 text-base',
        size === 'sm' && 'min-h-11 px-4 text-[15px]',
        variants[variant],
        className,
      )}
    />
  )
}

export function Field({
  label,
  value,
  onChange,
  multiline = false,
  placeholder,
  autoFocus,
  maxLength,
  type = 'text',
  inputMode,
  isRequired,
  className,
  name,
  description,
  autoComplete,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  multiline?: boolean
  placeholder?: string
  autoFocus?: boolean
  maxLength?: number
  type?: string
  inputMode?: 'text' | 'url' | 'decimal' | 'numeric' | 'email'
  isRequired?: boolean
  className?: string
  name?: string
  description?: string
  autoComplete?: string
}) {
  const inputClass =
    'w-full rounded-field border-2 border-line bg-surface px-4 py-3 text-base text-ink placeholder:text-muted focus:border-brand-ink focus:outline-none'
  return (
    <TextField
      value={value}
      onChange={onChange}
      autoFocus={autoFocus}
      maxLength={maxLength}
      type={type}
      inputMode={inputMode}
      isRequired={isRequired}
      name={name}
      autoComplete={autoComplete}
      className={cx('flex flex-col gap-1.5', className)}
    >
      <Label className="text-[15px] font-semibold text-ink">{label}</Label>
      {multiline ? (
        <TextArea placeholder={placeholder} rows={3} className={cx(inputClass, 'resize-none')} />
      ) : (
        <Input placeholder={placeholder} className={cx(inputClass, 'min-h-12')} />
      )}
      {description ? <span className="text-[14px] text-muted">{description}</span> : null}
    </TextField>
  )
}

/** Kalendertag (JJJJ-MM-TT) mit der Datumsauswahl des Geräts. */
export function DateField({
  label,
  value,
  onChange,
  min,
  isRequired,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  min?: string
  isRequired?: boolean
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[15px] font-semibold text-ink">
        {label}
      </label>
      <input
        id={id}
        type="date"
        value={value}
        min={min}
        required={isRequired}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-12 w-full rounded-field border-2 border-line bg-surface px-4 py-3 text-base text-ink focus:border-brand-ink focus:outline-none"
      />
    </div>
  )
}

/** Umschalter mit genau einer Auswahl (z. B. Idee/Vorliebe). */
export function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: T
  onChange: (value: T) => void
  options: { id: T; label: string }[]
}) {
  return (
    <ToggleButtonGroup
      aria-label={label}
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[value]}
      onSelectionChange={(keys) => {
        const [first] = [...keys]
        if (first) onChange(first as T)
      }}
      className="inline-flex flex-wrap gap-2"
    >
      {options.map((o) => (
        <ToggleButton
          key={o.id}
          id={o.id}
          className={cx(
            'min-h-12 rounded-button px-5 text-base font-semibold',
            'bg-soft text-ink data-[selected]:bg-strong data-[selected]:text-on-strong',
          )}
        >
          {o.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  )
}

/** Abschnitt mit kleiner Überschrift. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h3 className="text-[15px] font-bold uppercase tracking-wide text-muted">{title}</h3>
      {children}
    </section>
  )
}

/**
 * Blatt über der Seite: auf dem Telefon bildschirmfüllend, am Computer
 * mittig. Schließen mit Escape oder dem X.
 */
export function Sheet({
  isOpen,
  onOpenChange,
  title,
  children,
  hideTitle = false,
}: {
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  title: string
  children: ReactNode
  hideTitle?: boolean
}) {
  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isDismissable
      className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/40 sm:items-center sm:p-6"
    >
      <Modal className="flex h-full w-full flex-col overflow-y-auto bg-bg sm:h-auto sm:max-h-[90dvh] sm:max-w-lg sm:rounded-[28px]">
        <Dialog
          className="flex flex-1 flex-col gap-5 px-5 pb-8 pt-4 outline-none"
          aria-label={title}
        >
          {({ close }) => (
            <>
              <div className="flex items-center">
                <AriaButton
                  onPress={close}
                  aria-label={ui.common.close}
                  className="-ml-2 flex size-12 items-center justify-center rounded-full text-ink"
                >
                  <CloseIcon />
                </AriaButton>
              </div>
              <Heading
                slot="title"
                className={cx(
                  'font-display text-[30px] leading-[1.05] text-ink',
                  hideTitle && 'sr-only',
                )}
              >
                {title}
              </Heading>
              {children}
            </>
          )}
        </Dialog>
      </Modal>
    </ModalOverlay>
  )
}

/** Rückfrage mit zwei Möglichkeiten. */
export function Confirm({
  isOpen,
  onOpenChange,
  title,
  text,
  confirmLabel,
  onConfirm,
  danger = false,
}: {
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  title: string
  text: string
  confirmLabel: string
  onConfirm: () => void
  danger?: boolean
}) {
  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isDismissable
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
    >
      <Modal className="w-full max-w-md rounded-[28px] bg-surface">
        <Dialog role="alertdialog" className="flex flex-col gap-4 p-6 outline-none">
          {({ close }) => (
            <>
              <Heading slot="title" className="font-display text-[26px] leading-tight text-ink">
                {title}
              </Heading>
              <p className="text-base text-ink">{text}</p>
              <div className="flex flex-col gap-2 pt-2">
                <Button
                  variant={danger ? 'danger' : 'primary'}
                  onPress={() => {
                    onConfirm()
                    close()
                  }}
                >
                  {confirmLabel}
                </Button>
                <Button variant="secondary" onPress={close}>
                  {ui.common.cancel}
                </Button>
              </div>
            </>
          )}
        </Dialog>
      </Modal>
    </ModalOverlay>
  )
}

/** Geburtstag aus Tag und Monat, beides freiwillig. */
export function BirthdayFields({
  day,
  month,
  onChange,
}: {
  day: number | null
  month: number | null
  onChange: (day: number | null, month: number | null) => void
}) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-[15px] font-semibold text-ink">{ui.common.birthday}</legend>
      <div className="grid grid-cols-[1fr_2fr] gap-2">
        <label className="flex flex-col gap-1">
          <span className="sr-only">{ui.common.day}</span>
          <select
            className={selectClass}
            value={day ?? ''}
            onChange={(e) => {
              const d = e.target.value ? Number(e.target.value) : null
              onChange(d, d === null ? null : (month ?? 1))
            }}
          >
            <option value="">{ui.common.day}</option>
            {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d}>
                {d}.
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="sr-only">{ui.common.month}</span>
          <select
            className={selectClass}
            value={month ?? ''}
            onChange={(e) => {
              const m = e.target.value ? Number(e.target.value) : null
              onChange(m === null ? null : (day ?? 1), m)
            }}
          >
            <option value="">{ui.common.month}</option>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>
                {monthName(m)}
              </option>
            ))}
          </select>
        </label>
      </div>
    </fieldset>
  )
}

export function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
      <path
        d="M6 6l12 12M18 6L6 18"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function HomeIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      <path
        d="M4.5 13 L14 4.5 L23.5 13 M7 11.5 V22 a1.5 1.5 0 0 0 1.5 1.5 H19.5 A1.5 1.5 0 0 0 21 22 V11.5 M11.5 23 V17 H16.5 V23"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function ProfileIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      <path
        d="M14 13.5 a4.75 4.75 0 1 0 0 -9.5 a4.75 4.75 0 0 0 0 9.5 Z M5 24 c0 -4.6 4 -7 9 -7 s9 2.4 9 7"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function BackIcon() {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
      <path
        d="M15 5l-7 7 7 7"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function PlusIcon({ size = 30 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d="M12 4v16M4 12h16" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
    </svg>
  )
}

export function LinkIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <path
        d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function Spinner() {
  return (
    <div role="status" className="flex justify-center p-8 text-muted">
      {ui.common.loading}
    </div>
  )
}

export function ErrorNote({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 p-5 text-ink">
      <p>{errorText(error)}</p>
      {onRetry ? (
        <Button variant="secondary" size="sm" onPress={onRetry}>
          {ui.common.retry}
        </Button>
      ) : null}
    </div>
  )
}

export function CameraIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <path
        d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.2l1.3-2h6l1.3 2h1.2A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12.5" r="3.4" fill="none" stroke="currentColor" strokeWidth="2.2" />
    </svg>
  )
}

/**
 * Bild, das ohne Netz nicht als kaputtes Symbol erscheint: Bilder hält das
 * Gerät nicht vor (privat), dann bleibt eine ruhige Fläche oder nichts.
 */
export function SafeImage({
  src,
  alt,
  className,
  width,
  height,
  loading,
  placeholder = false,
}: {
  src: string
  alt: string
  className?: string
  width?: number
  height?: number
  loading?: 'lazy' | 'eager'
  placeholder?: boolean
}) {
  const [failed, setFailed] = useState<string | null>(null)
  if (failed === src) {
    return placeholder ? (
      <span aria-hidden="true" className={cx(className, 'block bg-soft')} />
    ) : null
  }
  return (
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={loading}
      className={className}
      onError={() => setFailed(src)}
    />
  )
}
