import { randomInt } from 'node:crypto'
import { INVITE_ALPHABET, LIMITS } from '@psst/contract'

/** Zufälliger Einladungscode, zehn Zeichen, ohne verwechselbare Zeichen. */
export function generateInviteCode(): string {
  let code = ''
  for (let i = 0; i < LIMITS.inviteCodeLength; i++) {
    code += INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)]
  }
  return code
}
