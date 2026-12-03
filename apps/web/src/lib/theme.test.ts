import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { applyTheme, saveTheme, storedTheme, useTheme } from './theme.ts'

afterEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.theme
})

describe('theme', () => {
  it('follows the system until a theme is chosen', () => {
    expect(storedTheme()).toBe('system')
    applyTheme(storedTheme())
    expect(document.documentElement.dataset.theme).toBeUndefined()
  })

  it('remembers a choice and sets it on the page', () => {
    saveTheme('dark')
    expect(storedTheme()).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
    saveTheme('light')
    expect(document.documentElement.dataset.theme).toBe('light')
    saveTheme('system')
    expect(storedTheme()).toBe('system')
    expect(localStorage.getItem('theme')).toBeNull()
    expect(document.documentElement.dataset.theme).toBeUndefined()
  })

  it('ignores values it does not know', () => {
    localStorage.setItem('theme', 'sepia')
    expect(storedTheme()).toBe('system')
  })

  it('follows a choice made in another tab', () => {
    const { result } = renderHook(() => useTheme())
    expect(result.current[0]).toBe('system')
    act(() => result.current[1]('dark'))
    expect(result.current[0]).toBe('dark')
    act(() => {
      localStorage.setItem('theme', 'light')
      window.dispatchEvent(new StorageEvent('storage', { key: 'theme' }))
    })
    expect(result.current[0]).toBe('light')
    expect(document.documentElement.dataset.theme).toBe('light')
  })
})
