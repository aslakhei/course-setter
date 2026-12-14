// Space+drag pans the map, as in OCAD, whatever the tool and also over the printed page: while Space is
// held, the maps leave presses to OpenLayers' panning. Space only counts with the focus on the map or on
// nothing, so a focused button or field keeps its own Space.
import { useEffect } from 'react'

let held = false

/** Whether Space is held for panning. */
export const spaceHeld = () => held

/** Tracks Space for panning while the editor is open; the body carries `data-panning` meanwhile (the cursor). */
export function useSpacePan() {
  useEffect(() => {
    const release = () => {
      held = false
      delete document.body.dataset.panning
    }
    const onDown = (e: KeyboardEvent) => {
      if (e.key !== ' ') return
      const target = e.target as HTMLElement
      if (target !== document.body && !target.closest('[role="application"]')) return
      e.preventDefault()
      held = true
      document.body.dataset.panning = ''
    }
    const onUp = (e: KeyboardEvent) => e.key === ' ' && release()
    document.addEventListener('keydown', onDown)
    document.addEventListener('keyup', onUp)
    window.addEventListener('blur', release)
    return () => {
      document.removeEventListener('keydown', onDown)
      document.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', release)
      release()
    }
  }, [])
}
