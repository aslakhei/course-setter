import type { PostgrestError } from '@supabase/supabase-js'
import type { TFunction } from 'i18next'
import { describe, expect, it, vi } from 'vitest'
import i18n from '../i18n.ts'
import { ApiError } from '../lib/api.ts'
import { deleteError } from './MapPage.tsx'

vi.mock('../lib/supabase.ts', () => ({ supabase: {} }))

const t = i18n.t.bind(i18n) as TFunction
const error = (hint: string, details = '') => new ApiError({ message: 'no', code: '23503', hint, details } as PostgrestError)

describe('why a map version could not be deleted', () => {
  it('names the library courses that use it', () => {
    expect(deleteError(error('version_in_library', '["Long A", "Night run"]'), t)).toBe(
      'Courses in the club library use this version: Long A, Night run. Delete them from the library first, or keep the version.',
    )
  })

  it('says when events use it, and otherwise that something went wrong', () => {
    expect(deleteError(error('version_in_use'), t)).toBe('Events use this version. Move them to another version first.')
    expect(deleteError(new Error('offline'), t)).toBe('Something went wrong. Reload the page and try again.')
  })
})
