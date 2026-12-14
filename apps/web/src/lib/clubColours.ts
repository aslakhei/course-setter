/** A club's colours 1–3 that are set, in order (none when it has no colours). */
export function clubColours(club: { colour: string | null; colour2: string | null; colour3: string | null }): string[] {
  return [club.colour, club.colour2, club.colour3].filter((c): c is string => Boolean(c))
}
