// The universal templates: built into the app, they take each club's logo and colours (tokens, see
// templates.ts), and the ones in club colours are made for as many colours as the club has (one to
// three). Every element is pinned to a page corner or edge, or to the map area's (breaks in a frame line,
// corner brackets), so each fits A4 and A3 in both orientations. None has a scale bar: the scale and the
// contour interval are printed large by the title, and the logo box is at least 20 mm on its long side.
import type { FontId } from '../text/fonts.ts'
import type { PageElementSpec, PrintLayout } from './elements.ts'
import { type Branding, clubColours, sponsorToken, TOKENS } from './templates.ts'

export type UniversalTemplateId = 'summit' | 'rail' | 'mat' | 'card' | 'brackets' | 'ribbons' | 'offset' | 'hairline' | 'round-line'
/** A template and its layout for a club with `colours` colours (1–3); `club`: made in the club's colours. */
export type UniversalTemplate = { id: UniversalTemplateId; club: boolean; layout: (colours: number) => PrintLayout }

/** The note ({note}) in the map's bottom-left corner on a white box: nothing when the event has none. */
const NOTE: PageElementSpec = {
  id: 'note',
  kind: 'text',
  anchor: 'bl',
  pinTo: 'map',
  offset: [5, 5],
  size: [110, 1],
  text: '{note}',
  font: 'sans-bold',
  sizePt: 9,
  color: '#111111',
  backing: { padding: 1.5 },
}

/** The template's layout for the club: made for as many colours as it has, with the note on top. */
export const universalLayout = (template: UniversalTemplate, branding: Branding): PrintLayout => {
  const layout = template.layout(clubColours(branding).length)
  return { ...layout, elements: [...layout.elements, NOTE] }
}

const COLOURS = [TOKENS.colour, TOKENS.colour2, TOKENS.colour3] as const
const BLACK = '#111111'
const GREY = '#333333'
const WHITE = '#ffffff'
/** The club's colours for a club with this many: the first one to three tokens. */
const coloursFor = (n: number): string[] => COLOURS.slice(0, Math.min(3, Math.max(1, n)))

/** The lines of fields every template prints: the event, the course, the scale and the contour interval. */
const TEXTS = {
  event: '{event}',
  course: '{course} · {length} · {climb}',
  scale: '{scale}',
  contour: 'Contour {contour}',
}

type TextOptions = { font?: FontId; align?: 'left' | 'center' | 'right'; backing?: number; pushMap?: boolean; pinTo?: 'map' }
const text = (
  id: string,
  anchor: PageElementSpec['anchor'],
  offset: [number, number],
  width: number,
  content: string,
  sizePt: number,
  color: string,
  o: TextOptions = {},
): PageElementSpec => ({
  id,
  kind: 'text',
  anchor,
  offset,
  size: [width, 1],
  text: content,
  font: o.font ?? 'sans-bold',
  sizePt,
  color,
  ...(o.align ? { align: o.align } : {}),
  ...(o.backing !== undefined ? { backing: { padding: o.backing } } : {}),
  ...(o.pushMap ? { pushMap: true } : {}),
  ...(o.pinTo ? { pinTo: o.pinTo } : {}),
})

type RectOptions = { radius?: number; stroke?: { color: string; width: number }; pushMap?: boolean; pinTo?: 'map' }
const rect = (
  id: string,
  anchor: PageElementSpec['anchor'],
  offset: [number, number],
  size: [number, number],
  fill: string | null,
  o: RectOptions & { stretch?: [number, number]; stretchY?: [number, number] } = {},
): PageElementSpec => ({
  id,
  kind: 'shape',
  shape: 'rect',
  anchor,
  offset,
  size,
  ...(fill ? { fill: { color: fill, opacity: 1 } } : {}),
  ...(o.radius ? { radius: o.radius } : {}),
  ...(o.stroke ? { stroke: o.stroke } : {}),
  ...(o.stretch ? { stretch: o.stretch } : {}),
  ...(o.stretchY ? { stretchY: o.stretchY } : {}),
  ...(o.pushMap ? { pushMap: true } : {}),
  ...(o.pinTo ? { pinTo: o.pinTo } : {}),
})

const logo = (
  anchor: PageElementSpec['anchor'],
  offset: [number, number],
  size: [number, number],
  o: { backing?: number; pushMap?: boolean; pinTo?: 'map' } = {},
): PageElementSpec => ({
  id: 'logo',
  kind: 'image',
  anchor,
  offset,
  size,
  asset: TOKENS.logo,
  ...(o.backing !== undefined ? { backing: { padding: o.backing } } : {}),
  ...(o.pushMap ? { pushMap: true } : {}),
  ...(o.pinTo ? { pinTo: o.pinTo } : {}),
})

/** A row of sponsors along the foot, right to left, keeping the map clear: none without sponsors. */
const sponsors = (bottom: number, right: number): PageElementSpec[] =>
  [1, 2, 3].map(
    (n): PageElementSpec => ({
      id: `sponsor-${n}`,
      kind: 'image',
      anchor: 'br',
      offset: [right + (n - 1) * 40, bottom],
      size: [36, 14],
      asset: sponsorToken(n),
      pushMap: true,
    }),
  )

/**
 * The texts and logo above the map on a white page: the event with the course under it on the left, the
 * scale with the contour interval under it on the right, and the logo in the corner. They keep the map clear.
 */
const header = (colours: { title: string; course: string; scale: string }, scaleFont: FontId = 'display-bold'): PageElementSpec[] => [
  text('title', 'tl', [9, 5], 95, TEXTS.event, 20, colours.title, { font: 'display-bold', pushMap: true }),
  text('course', 'tl', [9, 14.5], 95, TEXTS.course, 10, colours.course, { pushMap: true }),
  text('scale', 'tr', [45, 5], 50, TEXTS.scale, 20, colours.scale, { font: scaleFont, align: 'right', pushMap: true }),
  text('contour', 'tr', [45, 14.5], 50, TEXTS.contour, 10, colours.scale, { align: 'right', pushMap: true }),
  logo('tr', [7, 3], [32, 20], { pushMap: true }),
]

/**
 * The texts and logo in breaks of a frame line `reach` mm wide round the map: the event and course at the
 * top left and the scale and contour at the top right, each on a white box over the line, and the logo
 * standing on the bottom line at the right.
 */
const breaks = (reach: number, colours: { title: string; course: string; scale: string }): PageElementSpec[] => {
  // The title's middle on the middle of the line; the course just under it.
  const top = -reach / 2 - 4.2
  const pin = { pinTo: 'map' as const, backing: 1.8 }
  return [
    text('title', 'tl', [10, top], 95, TEXTS.event, 20, colours.title, { font: 'display-bold', ...pin }),
    text('course', 'tl', [10, top + 9.8], 95, TEXTS.course, 10, colours.course, pin),
    text('scale', 'tr', [10, top], 50, TEXTS.scale, 20, colours.scale, { font: 'display-bold', align: 'right', ...pin }),
    text('contour', 'tr', [10, top + 9.8], 50, TEXTS.contour, 10, colours.scale, { align: 'right', ...pin }),
    logo('br', [12, -reach - 1], [34, 20], { backing: 2, pinTo: 'map' }),
  ]
}

export const UNIVERSAL_TEMPLATES: UniversalTemplate[] = [
  {
    // A tall band in the club colour across the top: event and course on the left, scale and contour as
    // large on the right, the logo on a white card at the end. More colours are stripes under the band.
    id: 'summit',
    club: true,
    layout: n => {
      const [, c2, c3] = coloursFor(n)
      const on = TOKENS.onColour
      const band = (id: string, y: number, height: number, color: string) =>
        rect(id, 'tl', [0, y], [1, height], color, { stretch: [0, 0], pushMap: true })
      return {
        elements: [
          band('band', 0, 30, TOKENS.colour),
          ...(c2 ? [band('stripe-2', 30, 2.5, c2)] : []),
          ...(c3 ? [band('stripe-3', 32.5, 1.5, c3)] : []),
          text('title', 'tl', [8, 5.5], 92, TEXTS.event, 22, on, { font: 'display-bold' }),
          text('course', 'tl', [8, 18], 92, TEXTS.course, 11, on, { font: 'sans' }),
          { id: 'divider', kind: 'shape', shape: 'line', anchor: 'tr', offset: [101, 6], size: [1, 19], stroke: { color: on, width: 0.5 } },
          text('scale', 'tr', [48, 5.5], 50, TEXTS.scale, 22, on, { font: 'display-bold' }),
          text('contour', 'tr', [48, 18], 50, TEXTS.contour, 11, on, { font: 'sans' }),
          logo('tr', [6, 4], [36, 22], { backing: 1.5 }),
          ...sponsors(4, 6),
        ],
      }
    },
  },
  {
    // A rail down the left side carries everything, so the whole map stays clear: logo, event, course,
    // scale and contour. More colours are thin stripes along the rail.
    id: 'rail',
    club: true,
    layout: n => {
      const [, c2, c3] = coloursFor(n)
      const on = TOKENS.onColour
      const side = (id: string, x: number, width: number, color: string) =>
        rect(id, 'tl', [x, 0], [width, 1], color, { stretchY: [0, 0], pushMap: true })
      const w = 46
      return {
        elements: [
          side('rail', 0, 58, TOKENS.colour),
          ...(c2 ? [side('stripe-2', 58, 3, c2)] : []),
          ...(c3 ? [side('stripe-3', 61, 1.5, c3)] : []),
          logo('tl', [8, 8], [42, 26], { backing: 2 }),
          text('title', 'tl', [7, 43], w, TEXTS.event, 15, on, { font: 'display-bold' }),
          { id: 'rule', kind: 'shape', shape: 'line', anchor: 'tl', offset: [7, 60], size: [w, 1], stroke: { color: on, width: 0.5 } },
          text('course', 'tl', [7, 64], w, '{course}', 30, on, { font: 'display-bold' }),
          text('length', 'tl', [7, 80], w, '{length} · {climb}', 10, on, { font: 'sans' }),
          text('scale', 'tl', [7, 90], w, TEXTS.scale, 22, on, { font: 'display-bold' }),
          text('contour', 'tl', [7, 102], w, TEXTS.contour, 10, on, { font: 'sans' }),
          text('date', 'tl', [7, 111], w, '{date}', 9, on, { font: 'sans' }),
        ],
      }
    },
  },
  {
    // A broad frame in the club colour with rounded inner corners, like a picture mount; a tab hangs
    // from the top edge with the event, course, scale and contour, and the logo sits on the foot of the
    // frame. More colours are fine lines inside the frame.
    id: 'mat',
    club: true,
    layout: n => {
      const [, c2, c3] = coloursFor(n)
      const bands = [
        { color: TOKENS.colour, width: 9 },
        ...(c2 ? [{ color: c2, width: 1.6 }] : []),
        ...(c3 ? [{ color: c3, width: 1.2 }] : []),
      ]
      const reach = bands.reduce((sum, band) => sum + band.width, 0)
      const on = TOKENS.onColour
      const pin = { pinTo: 'map' as const }
      return {
        mapArea: { radius: 5, bands },
        elements: [
          rect('tab', 'tl', [10, -reach], [150, 23], TOKENS.colour, { radius: 3, ...pin }),
          text('title', 'tl', [16, -reach + 4], 82, TEXTS.event, 18, on, { font: 'display-bold', ...pin }),
          text('course', 'tl', [16, -reach + 14.5], 82, TEXTS.course, 9.5, on, { font: 'sans', ...pin }),
          {
            id: 'divider',
            kind: 'shape',
            shape: 'line',
            anchor: 'tl',
            offset: [103, -reach + 5],
            size: [1, 17],
            stroke: { color: on, width: 0.5 },
            ...pin,
          },
          text('scale', 'tl', [109, -reach + 4], 48, TEXTS.scale, 18, on, { font: 'display-bold', ...pin }),
          text('contour', 'tl', [109, -reach + 14.5], 48, TEXTS.contour, 9.5, on, { font: 'sans', ...pin }),
          logo('br', [14, -reach], [36, 22], { backing: 2, ...pin }),
        ],
      }
    },
  },
  {
    // The map fills the page; a white card in the corner holds the logo, the event and a large scale and
    // contour interval. The club colours run as a bar down the card's left edge, split in two or three.
    id: 'card',
    club: true,
    layout: n => {
      const colours = coloursFor(n)
      const bar = colours.map((color, i) =>
        rect(`bar-${i + 1}`, 'tl', [11, 11 + (48 / colours.length) * i], [3, 48 / colours.length], color),
      )
      return {
        elements: [
          rect('card', 'tl', [7, 7], [98, 56], WHITE, { radius: 3, stroke: { color: TOKENS.colour, width: 0.8 } }),
          ...bar,
          text('title', 'tl', [18, 11], 54, TEXTS.event, 14, TOKENS.colour, { font: 'display-bold' }),
          text('course', 'tl', [18, 20.5], 54, TEXTS.course, 9, BLACK, { font: 'sans' }),
          logo('tl', [74, 10.5], [28, 22]),
          {
            id: 'rule',
            kind: 'shape',
            shape: 'line',
            anchor: 'tl',
            offset: [18, 35.5],
            size: [83, 1],
            stroke: { color: BLACK, width: 0.25 },
          },
          text('scale', 'tl', [18, 39.5], 56, TEXTS.scale, 22, BLACK, { font: 'display-bold' }),
          text('contour', 'tl', [18, 50.5], 50, TEXTS.contour, 10, GREY),
          text('date', 'tl', [60, 51.5], 41, '{date}', 8, GREY, { font: 'sans', align: 'right' }),
        ],
      }
    },
  },
  {
    // A fine line round the map with heavy corner brackets in the club colours, like a viewfinder:
    // opposite corners match with two colours, the third takes a corner of its own.
    id: 'brackets',
    club: true,
    layout: n => {
      const [c1, c2 = c1, c3 = c2] = coloursFor(n) as [string, string?, string?]
      const [arm, thick] = [30, 3.5]
      const corner = (anchor: 'tl' | 'tr' | 'br' | 'bl', color: string): PageElementSpec[] => [
        rect(`${anchor}-across`, anchor, [-thick, -thick], [arm, thick], color, { pinTo: 'map' }),
        rect(`${anchor}-down`, anchor, [-thick, -thick], [thick, arm], color, { pinTo: 'map' }),
      ]
      return {
        mapArea: { stroke: { color: TOKENS.colour, width: 0.6 }, padding: thick + 1 },
        elements: [
          ...header({ title: TOKENS.colour, course: GREY, scale: BLACK }),
          ...corner('tl', c1),
          ...corner('tr', c2),
          ...corner('br', c1),
          ...corner('bl', n >= 3 ? c3 : c2),
        ],
      }
    },
  },
  {
    // Parallel bands in the club colours round the map with white gaps between them; the texts and the
    // logo sit in breaks in the bands. With one colour, a hairline echoes the main band.
    id: 'ribbons',
    club: true,
    layout: n => {
      const [, c2, c3] = coloursFor(n)
      const gap = { color: WHITE, width: n >= 3 ? 1.2 : 1.4 }
      const bands = [
        { color: TOKENS.colour, width: 5 },
        gap,
        ...(c3 && c2
          ? [{ color: c2, width: 2.2 }, gap, { color: c3, width: 1.2 }]
          : c2
            ? [{ color: c2, width: 2.2 }]
            : [{ color: TOKENS.colour, width: 0.8 }]),
      ]
      const reach = bands.reduce((sum, band) => sum + band.width, 0)
      return {
        mapArea: { radius: 3, bands },
        elements: breaks(reach, { title: TOKENS.colour, course: GREY, scale: BLACK }),
      }
    },
  },
  {
    // A heavy line round the map in the main colour, with the other colours as the same line shifted
    // down and right under it, like a print slightly out of register. With one colour the copy is a tint.
    id: 'offset',
    club: true,
    layout: n => {
      const [, c2, c3] = coloursFor(n)
      const shift = 3.4
      const echoes = c2
        ? [{ color: c2, shift }, ...(c3 ? [{ color: c3, shift: 2 * shift }] : [])]
        : [{ color: TOKENS.colour, shift, opacity: 0.35 }]
      return {
        mapArea: { stroke: { color: TOKENS.colour, width: 2.4 }, echoes, padding: Math.max(...echoes.map(e => e.shift)) + 1.5 },
        elements: header({ title: BLACK, course: TOKENS.colour, scale: BLACK }),
      }
    },
  },
  {
    // The quietest frame, for anyone: a hairline round the map, white margins, the event and course above
    // it, the scale and contour on the right, the logo in the corner, and sponsors along the foot.
    id: 'hairline',
    club: false,
    layout: () => ({
      mapArea: { stroke: { color: BLACK, width: 0.35 }, padding: 3 },
      elements: [...header({ title: BLACK, course: GREY, scale: BLACK }, 'display'), ...sponsors(4, 8)],
    }),
  },
  {
    // A bold black line with round corners, with breaks in it for the title, the scale and the logo.
    id: 'round-line',
    club: false,
    layout: () => ({
      mapArea: { radius: 7, stroke: { color: BLACK, width: 2.4 }, padding: 2 },
      elements: breaks(0, { title: BLACK, course: GREY, scale: BLACK }),
    }),
  },
]
