// The club mark with the club's logo, when it has one: fetched by its image id.
import { useLogoUrl } from '../lib/assets.ts'
import { ClubMark } from './ui.tsx'

export function ClubBadge({
  name,
  logoAssetId,
  colour,
  size,
  round,
}: {
  name: string
  logoAssetId: string | null
  colour?: string | null
  size?: number
  round?: boolean
}) {
  const url = useLogoUrl(logoAssetId)
  return <ClubMark name={name} logoUrl={url} colour={colour ?? null} {...(size ? { size } : {})} {...(round ? { round } : {})} />
}
