import { useEffect, useState } from 'react'

/** Light or dark, or whatever the system uses. Remembered per browser. */
export type ThemeChoice = 'system' | 'light' | 'dark'

export const THEME_CHOICES: readonly ThemeChoice[] = ['system', 'light', 'dark']

const KEY = 'theme'

export function storedTheme(): ThemeChoice {
  try {
    const value = localStorage.getItem(KEY)
    return value === 'light' || value === 'dark' ? value : 'system'
  } catch {
    // Storage can be blocked (private modes, policies): follow the system.
    return 'system'
  }
}

/** Sets the theme on the page: `data-theme` on <html> forces one, none follows the system (index.css). */
export function applyTheme(choice: ThemeChoice, root: HTMLElement = document.documentElement): void {
  if (choice === 'system') delete root.dataset.theme
  else root.dataset.theme = choice
}

export function saveTheme(choice: ThemeChoice): void {
  try {
    if (choice === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, choice)
  } catch {
    // Not remembered, but still applied for this page.
  }
  applyTheme(choice)
}

/** The current choice and a setter; follows changes made in other tabs. */
export function useTheme(): [ThemeChoice, (choice: ThemeChoice) => void] {
  const [choice, setChoice] = useState(storedTheme)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY && e.key !== null) return
      const next = storedTheme()
      applyTheme(next)
      setChoice(next)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])
  return [
    choice,
    next => {
      saveTheme(next)
      setChoice(next)
    },
  ]
}
