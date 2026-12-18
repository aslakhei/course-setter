// A library course prints the page its event prints for it, from a document with only that course.
import { describe, expect, it } from 'vitest'
import { addSpecial, setPrintNote, setSpecialCourses, updateCourse } from '../course/commands.ts'
import { ALL_CONTROLS, courseById, type EventDoc, parseDoc } from '../course/doc.ts'
import { testEvent } from '../course/test-doc.ts'
import { printPage } from './layout.ts'
import { libraryDoc, libraryFacts, withoutMissingImages } from './library.ts'
import { resolveTemplate } from './templates.ts'
import { UNIVERSAL_TEMPLATES, universalLayout } from './universal.ts'

const TITLE = 'Tuesday training'
const branding = { logo: 'logo-1', colour: '#1f5a3a', colour2: '#d9b44a', colour3: null, sponsors: ['sponsor-1'] }

/** The test event with a club layout (logo, sponsor, fields), a note and special symbols, one on course B only. */
function event(): EventDoc {
  let n = 0
  const summit = UNIVERSAL_TEMPLATES.find(t => t.id === 'summit')
  if (!summit) throw new Error('no summit')
  let doc: EventDoc = { ...testEvent(), printLayout: resolveTemplate(universalLayout(summit, branding), branding, () => `e${++n}`) }
  doc = setPrintNote(doc, 'Water at the finish')
  doc = addSpecial(doc, { id: 'aid', kind: 'firstAid', points: [[600, 500]] })
  doc = addSpecial(doc, {
    id: 'oob',
    kind: 'oobArea',
    points: [
      [0, 1200],
      [200, 1200],
      [200, 1400],
    ],
  })
  return setSpecialCourses(doc, 'oob', ['B'])
}

const pageOf = (doc: EventDoc, id: string) =>
  printPage(doc, courseById(doc, id), TITLE, undefined, { eventDate: '2026-12-08', clubName: 'Club' })

describe('libraryDoc', () => {
  it('keeps the course, its controls and the special symbols on it, and nothing else', () => {
    const lib = libraryDoc(event(), 'B', TITLE)
    expect(lib.courses.map(c => c.id)).toEqual(['B'])
    expect(lib.controls.map(c => c.id)).toEqual(['s', 'b', 'f'])
    expect(lib.specials.map(s => s.id)).toEqual(['aid', 'oob'])
    expect(lib.allControls).toBeUndefined()
    expect(lib.printNote).toBe('Water at the finish')
    expect(libraryDoc(event(), 'A', TITLE).specials.map(s => s.id)).toEqual(['aid'])
    // It is a valid event document (the worker parses it).
    expect(parseDoc(JSON.parse(JSON.stringify(lib)), 15000)).toEqual(lib)
  })

  it('prints the same page as the event, though the shared page came from all the courses', () => {
    const doc = event()
    for (const id of ['A', 'B']) {
      const lib = libraryDoc(doc, id, TITLE)
      expect(pageOf(lib, id)).toEqual(pageOf(doc, id))
    }
    // Without the settings kept, course B alone would be centred on itself: a different page.
    const naive: EventDoc = { ...doc, courses: doc.courses.filter(c => c.id === 'B') }
    expect(pageOf(naive, 'B').groundArea).not.toEqual(pageOf(doc, 'B').groundArea)
  })

  it('refuses the all-controls page', () => {
    expect(() => libraryDoc(event(), ALL_CONTROLS, TITLE)).toThrow()
  })
})

describe('libraryFacts', () => {
  it('gives the length, climb and number of controls', () => {
    const doc = updateCourse(event(), 'A', { climb: 145 })
    const facts = libraryFacts(doc, 'A')
    expect(facts.controlCount).toBe(3)
    expect(facts.climbM).toBe(145)
    // s (0,0) - a (300,400) - b (300,1000) - c (900,1000) - f (900,0): 500 + 600 + 600 + 1000 m.
    expect(facts.lengthM).toBe(2700)
    expect(libraryFacts(event(), 'B')).toMatchObject({ controlCount: 1, climbM: null })
  })
})

describe('withoutMissingImages', () => {
  it('leaves out images whose picture is gone, and keeps the rest of the layout', () => {
    const doc = event()
    const images = (d: EventDoc) => (d.printLayout?.elements ?? []).filter(e => e.kind === 'image').map(e => e.kind === 'image' && e.asset)
    expect(images(doc)).toEqual(['logo-1', 'sponsor-1'])
    const without = withoutMissingImages(doc, new Set(['sponsor-1']))
    expect(images(without)).toEqual(['sponsor-1'])
    expect(without.printLayout?.elements.length).toBe((doc.printLayout?.elements.length ?? 0) - 1)
    expect(withoutMissingImages(doc, new Set(['logo-1', 'sponsor-1']))).toEqual(doc)
  })
})
