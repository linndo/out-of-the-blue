// Kurze Hinweise unten am Bildschirm, für Screenreader per aria-live.
import { AnimatePresence, motion } from 'motion/react'
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from 'react'
import { Button } from 'react-aria-components'

type Toast = { id: number; text: string; action?: { label: string; onPress: () => void } }
type ToastApi = { show: (text: string, action?: Toast['action']) => void }

const ToastContext = createContext<ToastApi>({ show: () => {} })
let nextId = 1

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.filter((t) => t.id !== id))
  }, [])
  const show = useCallback(
    (text: string, action?: Toast['action']) => {
      const id = nextId++
      setToasts((list) => [...list.slice(-2), { id, text, action }])
      window.setTimeout(() => dismiss(id), action ? 6000 : 4000)
    },
    [dismiss],
  )
  const api = useMemo(() => ({ show }), [show])
  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-28 z-[60] flex flex-col items-center gap-2 px-4"
      >
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="pointer-events-auto flex min-h-12 w-full max-w-md items-center justify-between gap-3 rounded-button bg-strong px-5 py-2 text-on-strong"
              role="status"
            >
              <span className="font-semibold">{t.text}</span>
              {t.action ? (
                <Button
                  onPress={() => {
                    t.action?.onPress()
                    dismiss(t.id)
                  }}
                  className="min-h-11 rounded-chip px-3 font-bold underline underline-offset-4"
                >
                  {t.action.label}
                </Button>
              ) : null}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  )
}

export const useToast = () => useContext(ToastContext)
