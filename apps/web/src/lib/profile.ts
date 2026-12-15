// The signed-in user's editor level (Simple or Advanced), stored on their profile so it follows them
// to every browser. New users start in Simple; users from before it existed are Advanced.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '../auth/useSession.ts'
import { ApiError } from './api.ts'
import { supabase } from './supabase.ts'

export type EditorLevel = 'simple' | 'advanced'

export const EDITOR_LEVELS: readonly EditorLevel[] = ['simple', 'advanced']

const levelKey = (userId: string) => ['editor-level', userId] as const

/**
 * The user's editor level and a setter. While it loads, and if it cannot be read, the editor is
 * Advanced: nothing is hidden from someone who may need it, and Simple hides only, never changes data.
 */
export function useEditorLevel(): {
  level: EditorLevel
  /** False until the level is known (or could not be read): the editor waits for it, so it does not flash Advanced. */
  ready: boolean
  setLevel: (level: EditorLevel) => void
  /** The last switch could not be stored. */
  failed: boolean
} {
  const session = useSession()
  const userId = session?.user.id ?? ''
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: levelKey(userId),
    enabled: userId !== '',
    queryFn: async (): Promise<EditorLevel> => {
      const { data, error } = await supabase.from('profiles').select('editor_level').eq('id', userId).single()
      if (error) throw new ApiError(error)
      return data.editor_level === 'simple' ? 'simple' : 'advanced'
    },
  })
  const mutation = useMutation({
    mutationFn: async (level: EditorLevel) => {
      const { error } = await supabase.from('profiles').update({ editor_level: level }).eq('id', userId)
      if (error) throw new ApiError(error)
    },
    // Switch at once; afterwards, show what is stored (a failed switch, or one of two quick ones, is
    // put right).
    onMutate: async level => {
      await queryClient.cancelQueries({ queryKey: levelKey(userId) })
      const before = queryClient.getQueryData<EditorLevel>(levelKey(userId))
      queryClient.setQueryData(levelKey(userId), level)
      return { before }
    },
    onError: (_error, _level, context) => {
      if (context?.before) queryClient.setQueryData(levelKey(userId), context.before)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: levelKey(userId) }),
  })
  return {
    level: query.data ?? 'advanced',
    ready: !query.isPending,
    setLevel: level => mutation.mutate(level),
    failed: mutation.isError,
  }
}
