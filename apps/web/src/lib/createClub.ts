// Making a club: the club itself (its maker is its first admin), then, if given, its logo in the club
// images and the club colours chosen from it, so universal templates look like the club's from the start.
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ApiError, setBranding } from './api.ts'
import { uploadAsset, waitUntilReady } from './assets.ts'
import { supabase } from './supabase.ts'

/** What is being done: making the club, or adding its logo (upload and the worker's check). */
export type CreateStage = 'club' | 'logo'

export type NewClub = {
  name: string
  /** The logo file, or null for none. */
  logo: File | null
  /** Up to three club colours (#rrggbb), in order. */
  colours: string[]
  onStage?: (stage: CreateStage) => void
}

/** The new club's id, and whether its logo was added (false when one was given and could not be). */
export type CreatedClub = { clubId: string; logoAdded: boolean }

export function useCreateClub() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ name, logo, colours, onStage }: NewClub): Promise<CreatedClub> => {
      onStage?.('club')
      const { data: clubId, error } = await supabase.rpc('create_club', { club_name: name })
      if (error) throw new ApiError(error)
      let logoAssetId: string | null = null
      if (logo) {
        onStage?.('logo')
        // The club exists whatever happens to the logo: it can be added later in the club's settings.
        try {
          const id = await uploadAsset({ scope: 'club', clubId }, logo, 'Logo')
          if (await waitUntilReady(id)) logoAssetId = id
        } catch {
          logoAssetId = null
        }
      }
      const [colour = null, colour2 = null, colour3 = null] = colours
      if (logoAssetId || colour) await setBranding(clubId, { logoAssetId, colour, colour2, colour3 })
      return { clubId, logoAdded: logo === null || logoAssetId !== null }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['my-clubs'] }),
  })
}
