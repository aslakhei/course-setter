import { addCourse, emptyDoc } from '@course-setter/core'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { CoursePicker, EditorPanel, modeOf, PanelTabs } from './EditorPanel.tsx'
import { ALL_CONTROLS } from './state.ts'

describe('modeOf', () => {
  it('reads the mode from the URL, old print links included', () => {
    const of = (query: string) => modeOf(new URLSearchParams(query))
    expect(of('')).toBe('courses')
    expect(of('mode=print')).toBe('print')
    expect(of('mode=layout')).toBe('layout')
    expect(of('view=print')).toBe('print')
    expect(of('view=print&mode=layout')).toBe('layout')
    expect(of('mode=nonsense')).toBe('courses')
  })
})

describe('EditorPanel', () => {
  it('is named after the mode and switches modes; Print and Layout need something to print', async () => {
    const onMode = vi.fn()
    const { rerender } = render(
      <EditorPanel mode="courses" onMode={onMode} canPrint={false}>
        <p>Content</p>
      </EditorPanel>,
    )
    expect(screen.getByRole('complementary', { name: 'Courses' })).toBeInTheDocument()
    const modes = screen.getByRole('group', { name: 'Mode' })
    expect(modes).toContainElement(screen.getByRole('button', { name: 'Courses', pressed: true }))
    expect(screen.getByRole('button', { name: 'Print' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Layout' })).toBeDisabled()

    rerender(
      <EditorPanel mode="courses" onMode={onMode} canPrint>
        <p>Content</p>
      </EditorPanel>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Print' }))
    expect(onMode).toHaveBeenCalledWith('print')
    // The mode already shown is not switched to again.
    await userEvent.click(screen.getByRole('button', { name: 'Courses' }))
    expect(onMode).toHaveBeenCalledTimes(1)
  })
})

describe('CoursePicker', () => {
  const doc = addCourse(addCourse(emptyDoc(10000), { id: 'A', name: 'Long', printScale: 10000 }), {
    id: 'B',
    name: 'Short',
    printScale: 10000,
  })

  it('offers all controls and the courses, and makes a new course', async () => {
    const onCourse = vi.fn()
    const onNewCourse = vi.fn()
    render(<CoursePicker doc={doc} value="A" allControls onCourse={onCourse} onNewCourse={onNewCourse} />)
    const picker = screen.getByRole('combobox', { name: 'Course' })
    expect([...picker.querySelectorAll('option')].map(o => o.textContent)).toEqual(['All controls (0)', 'Long · 0.0 km', 'Short · 0.0 km'])
    await userEvent.selectOptions(picker, ALL_CONTROLS)
    expect(onCourse).toHaveBeenCalledWith(ALL_CONTROLS)

    await userEvent.click(screen.getByRole('button', { name: 'New course' }))
    await userEvent.type(screen.getByPlaceholderText('Course name'), 'Beginner{Enter}')
    expect(onNewCourse).toHaveBeenCalledWith('Beginner')
    expect(screen.queryByPlaceholderText('Course name')).toBeNull()
  })

  it('leaves out all controls when it cannot be printed', () => {
    render(<CoursePicker doc={doc} value="A" allControls={false} onCourse={vi.fn()} onNewCourse={vi.fn()} />)
    expect(screen.queryByRole('option', { name: /All controls/ })).toBeNull()
  })
})

function Tabs() {
  const [tab, setTab] = useState<'a' | 'b' | 'c'>('a')
  return (
    <PanelTabs
      label="Things"
      tabs={[
        { id: 'a', label: 'First' },
        { id: 'b', label: 'Second' },
        { id: 'c', label: 'Third' },
      ]}
      value={tab}
      onChange={setTab}
    >
      <p>Shown: {tab}</p>
    </PanelTabs>
  )
}

describe('PanelTabs', () => {
  it('shows one tab at a time; arrow keys move between tabs', async () => {
    render(<Tabs />)
    expect(screen.getByRole('tablist', { name: 'Things' })).toBeInTheDocument()
    expect(screen.getByRole('tabpanel', { name: 'First' })).toHaveTextContent('Shown: a')
    await userEvent.click(screen.getByRole('tab', { name: 'Third' }))
    expect(screen.getByRole('tab', { name: 'Third' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel', { name: 'Third' })).toHaveTextContent('Shown: c')
    // Right from the last goes round to the first, and takes the focus along.
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'First' })).toHaveFocus()
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Shown: a')
    await userEvent.keyboard('{ArrowLeft}')
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Shown: c')
  })
})
