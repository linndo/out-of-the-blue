/** Wohin es nach dem Anmelden weitergeht: nur bekannte Seiten der App. */
export function safeNext(value: unknown): string | undefined {
  return typeof value === 'string' &&
    /^\/(e\/[A-Za-z0-9]{10}(\?switch=true)?|g\/[0-9a-f-]{36}|profil(\?gruppe=[0-9a-f-]{36}(&sichern=true)?)?)$/.test(
      value,
    )
    ? value
    : undefined
}
