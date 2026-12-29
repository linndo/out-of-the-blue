// Muss vor allen Schemas geladen werden, also als Erstes in main.tsx: Zod prüft
// schon beim Anlegen, ob es Code zur Laufzeit erzeugen darf. Das verbieten die
// Sicherheitsregeln der Auslieferung (apps/api/src/web.ts).
import { z } from 'zod'

z.config({ jitless: true })
