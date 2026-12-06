// Values a new member's contact starts with.

export const DEFAULT_VERWENDUNGSZWECK = 'Mitgliedsbeitrag'

/** Today as TT.MM.JJJJ, the format dates are stored in. */
export function todayGerman(now = new Date()): string {
  return `${String(now.getDate()).padStart(2, '0')}.${String(now.getMonth() + 1).padStart(2, '0')}.${now.getFullYear()}`
}
