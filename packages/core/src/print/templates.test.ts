import { describe, expect, it } from 'vitest'
import { addControl, addCourse, insertCourseControl, setPrintSettings, updateCourse } from '../course/commands.ts'
import { courseById, type EventDoc, emptyDoc, eventDocSchema, type PrintSettings } from '../course/doc.ts'
import { type Bounds, primitivesBounds } from '../render/primitives.ts'
import type { PlacedElement } from './compose.ts'
import { detachLayout, setElementOverride, setMapAreaBands, setMapAreaRadius, setMapAreaStroke } from './edit.ts'
import type { PageElementSpec, PrintLayout } from './elements.ts'
import { printPage } from './layout.ts'
import {
  applyLayout,
  type Branding,
  clubColours,
  DARK_TEXT,
  DEFAULT_COLOUR,
  fitImages,
  NO_BRANDING,
  parseTemplate,
  resolveTemplate,
  sponsorToken,
  TOKENS,
  textOn,
  tokenizeLayout,
} from './templates.ts'
import { UNIVERSAL_TEMPLATES, universalLayout } from './universal.ts'

const settings: PrintSettings = { paper: 'A4', orientation: 'portrait', center: [0, 0], margin: 5, layout: [] }
const BRANDING: Branding = { logo: 'logo-id', colour: '#1f5a3a', colour2: '#d9b44a', colour3: null, sponsors: ['s1', 's2'] }

function event(): EventDoc {
  let doc = emptyDoc(10000)
  doc = addControl(doc, { id: 'a', kind: 'control', position: [0, 0] })
  for (const id of ['A', 'B']) {
    doc = addCourse(doc, { id, name: id, printScale: 10000 })
    doc = insertCourseControl(doc, id, 'a')
  }
  return doc
}

const counter = () => {
  let n = 0
  return () => `id-${++n}`
}

const template: PrintLayout = {
  mapArea: { stroke: { color: TOKENS.colour2, width: 1 } },
  elements: [
    {
      id: 'band',
      kind: 'shape',
      shape: 'rect',
      anchor: 'tl',
      offset: [0, 0],
      stretch: [0, 0],
      size: [1, 20],
      fill: { color: TOKENS.colour, opacity: 1 },
    },
    { id: 'logo', kind: 'image', anchor: 'tr', offset: [5, 5], size: [10, 10], asset: TOKENS.logo },
    ...[1, 2, 3].map(
      (n): PageElementSpec => ({ id: `s${n}`, kind: 'image', anchor: 'br', offset: [n * 20, 5], size: [15, 8], asset: sponsorToken(n) }),
    ),
  ],
}

describe('resolving a template', () => {
  it('fills in the club’s logo, colours and sponsors, with new ids', () => {
    const layout = resolveTemplate(template, BRANDING, counter())
    expect(layout.mapArea?.stroke?.color).toBe('#d9b44a')
    expect(layout.elements.map(e => [e.id, e.kind === 'image' ? e.asset : e.kind === 'shape' ? e.fill?.color : null])).toEqual([
      ['id-1', '#1f5a3a'],
      ['id-2', 'logo-id'],
      ['id-3', 's1'],
      ['id-4', 's2'],
    ])
  })

  it('leaves out images it has nothing for, and takes default colours', () => {
    const layout = resolveTemplate(template, NO_BRANDING, counter())
    expect(layout.elements.map(e => e.kind)).toEqual(['shape'])
    expect(layout.elements[0]?.kind === 'shape' && layout.elements[0].fill?.color).toBe(DEFAULT_COLOUR)
  })

  it('makes a valid layout of every universal template, with and without branding', () => {
    for (const t of UNIVERSAL_TEMPLATES)
      for (const b of [BRANDING, NO_BRANDING, { ...BRANDING, colour3: '#ffffff' }]) {
        const layout = resolveTemplate(universalLayout(t, b), b, counter())
        expect(eventDocSchema.safeParse({ ...event(), printLayout: layout }).success, t.id).toBe(true)
      }
  })

  it('writes text on the club colour in white, or near-black on a light colour', () => {
    const text: PrintLayout = {
      elements: [
        { id: 't', kind: 'text', anchor: 'tl', offset: [5, 5], size: [50, 1], text: 'x', font: 'sans', sizePt: 10, color: TOKENS.onColour },
      ],
    }
    const colourOf = (colour: string) => {
      const [e] = resolveTemplate(text, { ...NO_BRANDING, colour }, counter()).elements
      return e?.kind === 'text' ? e.color : null
    }
    expect(['#1f5a3a', '#17306a', '#b3122e', '#1d4e89'].map(colourOf)).toEqual(['#ffffff', '#ffffff', '#ffffff', '#ffffff'])
    expect(['#f0b323', '#ffd700', '#4fa3d9'].map(colourOf)).toEqual([DARK_TEXT, DARK_TEXT, DARK_TEXT])
    expect(textOn('#000000')).toBe('#ffffff')
    expect(textOn('#ffffff')).toBe(DARK_TEXT)
    // Saved as a template, white stays white: the token is only ever filled in.
    const white = resolveTemplate(text, BRANDING, counter())
    expect(JSON.stringify(tokenizeLayout(white, BRANDING))).not.toContain(TOKENS.onColour)
  })

  it('counts the colours the club has set, gaps closed up, the default when none', () => {
    expect(clubColours(NO_BRANDING)).toEqual([DEFAULT_COLOUR])
    expect(clubColours(BRANDING)).toEqual(['#1f5a3a', '#d9b44a'])
    expect(clubColours({ ...NO_BRANDING, colour: '#111111', colour3: '#333333' })).toEqual(['#111111', '#333333'])
  })

  it('gives a colour the club lacks its last one', () => {
    const three: PrintLayout = {
      elements: [TOKENS.colour, TOKENS.colour2, TOKENS.colour3].map(
        (color, i): PageElementSpec => ({ id: `t${i}`, kind: 'scaleBar', anchor: 'br', offset: [5, 5 + i * 10], size: [30, 6], color }),
      ),
    }
    const colours = (b: Branding) => resolveTemplate(three, b, counter()).elements.map(e => (e.kind === 'scaleBar' ? e.color : null))
    expect(colours({ ...NO_BRANDING, colour: '#111111' })).toEqual(['#111111', '#111111', '#111111'])
    expect(colours(BRANDING)).toEqual(['#1f5a3a', '#d9b44a', '#d9b44a'])
    expect(colours({ ...BRANDING, colour3: '#333333' })).toEqual(['#1f5a3a', '#d9b44a', '#333333'])
  })
})

describe('the universal templates', () => {
  const clubs: Branding[] = [
    { logo: 'logo', colour: '#1f5a3a', colour2: null, colour3: null, sponsors: [] },
    { logo: 'logo', colour: '#17306a', colour2: '#f0b323', colour3: null, sponsors: [] },
    { logo: 'logo', colour: '#b3122e', colour2: '#1b2a4a', colour3: '#4fa3d9', sponsors: ['s1', 's2', 's3'] },
  ]
  const resolved = (t: (typeof UNIVERSAL_TEMPLATES)[number], b: Branding) => resolveTemplate(universalLayout(t, b), b, counter())
  const context = { eventDate: '2026-12-18', map: { name: 'Nordåsen', contour: 5, mapper: 'Ola', year: 2024 } }
  const papers = [
    ['A4', 'portrait'],
    ['A4', 'landscape'],
    ['A3', 'portrait'],
    ['A3', 'landscape'],
  ] as const
  /** The page of course A with the template, for an event with a long-ish name and a climb. */
  const pageWith = (layout: PrintLayout, paper: 'A4' | 'A3', orientation: 'portrait' | 'landscape') => {
    let doc = updateCourse(event(), 'A', { name: 'H21 Elite', climb: 210 })
    doc = { ...doc, printLayout: layout, printNote: 'Water at control 4. Bring a headlamp, it gets dark at four.' }
    return printPage(doc, courseById(doc, 'A'), 'Autumn cup, round 3', { ...settings, paper, orientation }, context)
  }
  const inkOf = (e: PlacedElement) => primitivesBounds(e.primitives.filter(p => p.type === 'textLine'))
  const apart = (a: Bounds, b: Bounds) => a.maxX <= b.minX || b.maxX <= a.minX || a.maxY <= b.minY || b.maxY <= a.minY

  it('are the nine picked, those in club colours using every colour the club has', () => {
    expect(UNIVERSAL_TEMPLATES.map(t => t.id)).toEqual([
      'summit',
      'rail',
      'mat',
      'card',
      'brackets',
      'ribbons',
      'offset',
      'hairline',
      'round-line',
    ])
    for (const t of UNIVERSAL_TEMPLATES.filter(t => t.club))
      for (const b of clubs) {
        const json = JSON.stringify(resolved(t, b))
        for (const colour of clubColours(b)) expect(json, `${t.id} ${colour}`).toContain(colour)
      }
  })

  it('have no scale bar, and print the scale large by the title', () => {
    for (const t of UNIVERSAL_TEMPLATES)
      for (const b of clubs) {
        const layout = resolved(t, b)
        expect(
          layout.elements.some(e => e.kind === 'scaleBar'),
          t.id,
        ).toBe(false)
        const texts = layout.elements.filter(e => e.kind === 'text')
        const title = texts.find(e => e.text.includes('{event}'))
        const scale = texts.find(e => e.text.includes('{scale}'))
        expect(
          texts.some(e => e.text.includes('{contour}')),
          t.id,
        ).toBe(true)
        expect(scale?.sizePt ?? 0, t.id).toBeGreaterThanOrEqual(18)
        expect(scale?.sizePt ?? 0, t.id).toBeGreaterThanOrEqual(0.8 * (title?.sizePt ?? 100))
        // By the title on every paper: in the same row, or under it in the same column.
        for (const [paper, orientation] of papers) {
          const page = pageWith(layout, paper, orientation)
          const [a, c] = [page.elements.find(e => e.id === title?.id), page.elements.find(e => e.id === scale?.id)]
          if (!a || !c) throw new Error(`${t.id}: no title or scale`)
          const row = a.box.minY < c.box.maxY && c.box.minY < a.box.maxY
          const column = a.box.minX < c.box.maxX && c.box.minX < a.box.maxX && a.box.minY - c.box.maxY <= 45
          expect(row || column, `${t.id} ${paper} ${orientation}`).toBe(true)
        }
      }
  })

  it('give the logo a box at least 20 mm on its long side', () => {
    for (const t of UNIVERSAL_TEMPLATES) {
      const logos = universalLayout(t, clubs[0] as Branding).elements.filter(e => e.kind === 'image' && e.asset === TOKENS.logo)
      expect(logos, t.id).toHaveLength(1)
      for (const l of logos) expect(Math.max(...l.size), t.id).toBeGreaterThanOrEqual(20)
    }
  })

  it('keep texts and the logo apart and on the page, on A4 and A3 either way round', () => {
    for (const t of UNIVERSAL_TEMPLATES)
      for (const b of clubs)
        for (const [paper, orientation] of papers) {
          const page = pageWith(resolved(t, b), paper, orientation)
          const where = `${t.id}, ${clubColours(b).length} colours, ${paper} ${orientation}`
          const boxes = page.elements.flatMap(e => {
            const box = e.kind === 'text' ? inkOf(e) : e.kind === 'image' ? e.box : null
            return box ? [{ id: e.id, box }] : []
          })
          for (const { id, box } of boxes) {
            expect(box.minX, `${where}: ${id}`).toBeGreaterThanOrEqual(0)
            expect(box.minY, `${where}: ${id}`).toBeGreaterThanOrEqual(0)
            expect(box.maxX, `${where}: ${id}`).toBeLessThanOrEqual(page.size[0])
            expect(box.maxY, `${where}: ${id}`).toBeLessThanOrEqual(page.size[1])
          }
          boxes.forEach((a, i) => {
            for (const z of boxes.slice(i + 1)) expect(apart(a.box, z.box), `${where}: ${a.id} and ${z.id}`).toBe(true)
          })
        }
  })

  it('print the note in the map’s bottom-left corner, and nothing without one', () => {
    for (const t of UNIVERSAL_TEMPLATES) {
      const layout = resolved(t, clubs[0] as Branding)
      const page = pageWith(layout, 'A4', 'portrait')
      const note = page.elements.at(-1)
      expect(
        note?.primitives.some(p => p.type === 'textLine' && p.text.startsWith('Water at control 4')),
        t.id,
      ).toBe(true)
      expect(note?.box.minX, t.id).toBeCloseTo(page.mapArea.minX + 5, 6)
      expect(note?.box.minY, t.id).toBeCloseTo(page.mapArea.minY + 5, 6)
      let doc = updateCourse(event(), 'A', { name: 'H21 Elite' })
      doc = { ...doc, printLayout: layout }
      const bare = printPage(doc, courseById(doc, 'A'), 'Autumn cup', settings, context)
      expect(bare.elements.at(-1)?.primitives, t.id).toEqual([])
    }
  })

  it('show sponsors along the foot only when the club has them', () => {
    for (const id of ['summit', 'hairline'] as const) {
      const t = UNIVERSAL_TEMPLATES.find(u => u.id === id) as (typeof UNIVERSAL_TEMPLATES)[number]
      const [without, withSponsors] = [clubs[0], clubs[2]].map(b => pageWith(resolved(t, b as Branding), 'A4', 'landscape'))
      expect(without?.elements.filter(e => e.kind === 'image')).toHaveLength(1)
      expect(withSponsors?.elements.filter(e => e.kind === 'image')).toHaveLength(4)
      expect(withSponsors?.mapArea.minY ?? 0).toBeGreaterThan((without?.mapArea.minY ?? 0) + 10)
    }
  })
})

describe('applying a layout', () => {
  const layout = resolveTemplate(template, BRANDING, counter())

  it('to every course: the shared layout, without the courses’ changes to the old one', () => {
    let doc: EventDoc = {
      ...event(),
      printLayout: {
        elements: [{ id: 'old', kind: 'scaleBar', anchor: 'br', offset: [5, 5], size: [30, 6], color: '#000000' } as PageElementSpec],
      },
    }
    doc = setElementOverride(doc, 'A', settings, 'old', { hidden: true })
    doc = detachLayout(doc, 'B', settings)
    doc = applyLayout(doc, layout, 'all')
    expect(doc.printLayout).toEqual(layout)
    expect(courseById(doc, 'A').print?.overrides).toBeUndefined()
    // B keeps its own layout.
    expect(courseById(doc, 'B').print?.ownLayout?.elements.map(e => e.id)).toEqual(['old'])
  })

  it('to one course: its own layout', () => {
    const doc = applyLayout(event(), layout, { courseId: 'A', settings })
    expect(courseById(doc, 'A').print?.ownLayout).toEqual(layout)
    expect(doc.printLayout).toBeUndefined()
  })
})

describe('a line round the map area', () => {
  it('is drawn round the (rounded) map area when the layout has one', () => {
    let doc = setMapAreaStroke(event(), 'A', settings, { color: '#1f5a3a', width: 1.2 })
    doc = setMapAreaRadius(doc, 'A', settings, 6)
    expect(doc.printLayout?.mapArea).toEqual({ stroke: { color: '#1f5a3a', width: 1.2 }, radius: 6 })
    const page = printPage(doc, courseById(doc, 'A'), 'x', settings)
    expect(page.mapOutline).toEqual([
      { type: 'path', role: 'layout', commands: page.mapClip, lineWidth: 1.2, join: 'round', color: '#1f5a3a' },
    ])
    const none = setMapAreaRadius(setMapAreaStroke(doc, 'A', settings, null), 'A', settings, 0)
    expect(none.printLayout?.mapArea).toBeUndefined()
    expect(printPage(none, courseById(none, 'A'), 'x', settings).mapOutline).toEqual([])
  })

  it('has coloured bands round it, outermost first, taking their width from the map area', () => {
    const plain = printPage(event(), courseById(event(), 'A'), 'x', settings)
    let doc = setMapAreaBands(event(), 'A', settings, [
      { color: '#111111', width: 2 },
      { color: '#222222', width: 1 },
    ])
    doc = setMapAreaStroke(doc, 'A', settings, { color: '#000000', width: 0.2 })
    const page = printPage(doc, courseById(doc, 'A'), 'x', settings)
    expect(page.mapArea).toEqual({
      minX: plain.mapArea.minX + 3,
      minY: plain.mapArea.minY + 3,
      maxX: plain.mapArea.maxX - 3,
      maxY: plain.mapArea.maxY - 3,
    })
    // The bands fill the space between the margin and the map, the line on the map's edge last.
    expect(page.mapOutline.map(p => (p.type === 'path' ? [p.color, p.lineWidth, p.commands[0]] : null))).toEqual([
      ['#111111', 2, ['M', plain.mapArea.minX + 1, plain.mapArea.maxY - 1]],
      ['#222222', 1, ['M', plain.mapArea.minX + 2.5, plain.mapArea.maxY - 2.5]],
      ['#000000', 0.2, ['M', page.mapArea.minX, page.mapArea.maxY]],
    ])
    // The map stays where it was: only less of it shows.
    expect(page.groundArea.minX).toBeGreaterThan(plain.groundArea.minX)
    expect((page.groundArea.minX + page.groundArea.maxX) / 2).toBeCloseTo((plain.groundArea.minX + plain.groundArea.maxX) / 2)
    expect(setMapAreaBands(doc, 'A', settings, [])?.printLayout?.mapArea).toEqual({ stroke: { color: '#000000', width: 0.2 } })
  })

  it('keeps the course’s other print settings when applied to one course', () => {
    const doc = setPrintSettings(event(), 'A', { ...settings, paper: 'A3' })
    const applied = applyLayout(doc, { elements: [] }, { courseId: 'A', settings: courseById(doc, 'A').print as PrintSettings })
    expect(courseById(applied, 'A').print?.paper).toBe('A3')
  })
})

describe('saving a layout as a template', () => {
  it('turns the club’s logo, colours and sponsors into tokens, and back for another club', () => {
    const layout = resolveTemplate(template, BRANDING, counter())
    const saved = tokenizeLayout(layout, BRANDING)
    expect(saved.mapArea?.stroke?.color).toBe(TOKENS.colour2)
    expect(saved.elements.map(e => (e.kind === 'image' ? e.asset : e.kind === 'shape' ? e.fill?.color : null))).toEqual([
      TOKENS.colour,
      TOKENS.logo,
      sponsorToken(1),
      sponsorToken(2),
    ])
    // In another club: its logo and colours.
    const other: Branding = { logo: 'their-logo', colour: '#c8102e', colour2: null, colour3: null, sponsors: [] }
    const there = resolveTemplate(saved, other, counter())
    // The club has one colour: it goes where the second one went.
    expect(there.mapArea?.stroke?.color).toBe('#c8102e')
    expect(there.elements.map(e => (e.kind === 'image' ? e.asset : e.kind === 'shape' ? e.fill?.color : null))).toEqual([
      '#c8102e',
      'their-logo',
    ])
  })

  it('keeps colours and images that are not the club’s', () => {
    const layout: PrintLayout = {
      elements: [
        { id: 'x', kind: 'text', anchor: 'tl', offset: [0, 0], size: [10, 1], text: 'Hi', font: 'sans', sizePt: 10, color: '#123456' },
      ],
    }
    expect(tokenizeLayout(layout, BRANDING)).toEqual(layout)
  })

  it('takes a colour the club has once as its first token, in a club with fewer colours', () => {
    const one: Branding = { ...NO_BRANDING, colour: '#c8102e' }
    const layout: PrintLayout = { mapArea: { stroke: { color: '#C8102E', width: 1 } }, elements: [] }
    expect(tokenizeLayout(layout, one).mapArea?.stroke?.color).toBe(TOKENS.colour)
    const three: Branding = { ...BRANDING, colour3: '#333333' }
    expect(tokenizeLayout({ ...layout, mapArea: { stroke: { color: '#333333', width: 1 } } }, three).mapArea?.stroke?.color).toBe(
      TOKENS.colour3,
    )
  })

  it('checks stored templates', () => {
    expect(parseTemplate(template)).toEqual(template)
    expect(parseTemplate(tokenizeLayout(resolveTemplate(template, BRANDING, counter()), BRANDING))).not.toBeNull()
    expect(parseTemplate({ elements: [{ id: 'x', kind: 'nonsense' }] })).toBeNull()
    expect(parseTemplate('no')).toBeNull()
  })
})

describe('fitting images to their pictures', () => {
  type Image = Extract<PageElementSpec, { kind: 'image' }>
  const image = (anchor: Image['anchor'], size: [number, number], extra: Partial<Image> = {}): Image => ({
    id: 'i',
    kind: 'image',
    anchor,
    offset: [5, 5],
    size,
    asset: 'a',
    ...extra,
  })
  const fitted = (e: Image, aspect: number | null) => {
    const out = fitImages({ elements: [e] }, () => aspect).elements[0]
    return out ? { size: out.size, offset: out.offset } : null
  }

  it('makes the box the picture’s shape, as large as fits, centred where the box was', () => {
    expect(fitted(image('tr', [18, 18]), 3)).toEqual({ size: [18, 6], offset: [5, 11] })
    expect(fitted(image('bl', [18, 18]), 0.5)).toEqual({ size: [9, 18], offset: [9.5, 5] })
    expect(fitted(image('br', [36, 14]), 2)).toEqual({ size: [28, 14], offset: [9, 5] })
    // An element in the middle of an edge stays centred on it.
    expect(fitted(image('t', [18, 18]), 3)).toEqual({ size: [18, 6], offset: [5, 11] })
    expect(fitted(image('c', [18, 18]), 3)).toEqual({ size: [18, 6], offset: [5, 5] })
  })

  it('keeps boxes of pictures it does not know, and images stretched across the page', () => {
    expect(fitted(image('tr', [18, 18]), null)).toEqual({ size: [18, 18], offset: [5, 5] })
    expect(fitted(image('tl', [18, 18], { stretch: [0, 0] }), 2)).toEqual({ size: [18, 18], offset: [5, 5] })
  })

  it('leaves other elements alone', () => {
    const layout: PrintLayout = { elements: [{ id: 's', kind: 'scaleBar', anchor: 'br', offset: [5, 5], size: [30, 6], color: '#000000' }] }
    expect(fitImages(layout, () => 2)).toEqual(layout)
  })
})
