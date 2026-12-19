// Colours that stand for print or map ink, or are drawn on the map and the printed page. They stay the
// same in both themes, since the map and page are shown as printed (paper-white). The app's own colours
// are tokens in index.css; a test keeps colour literals out of every other file.

/** Course overprint purple (ISOM "purple", close to Pantone Purple C), drawn with Multiply. */
export const COURSE_PURPLE = '#b5179e'

/** Measurements, markers, the selected control and the print frame on the map: blue, never like a course. */
export const MAP_BLUE = '#0b62a4'
/** Layout guides and handles on the printed page. */
export const MAP_PINK = '#d0368a'
/** Halos round marks on the map, the page, white areas. */
export const WHITE = '#ffffff'
export const BLACK = '#000000'
/** A marker label's ground on the map. */
export const MAP_LABEL_GROUND = 'rgba(255, 255, 255, 0.85)'
/** Outside the print page on the map. */
export const MAP_DIM = 'rgba(42, 36, 48, 0.38)'
/** The map's stand-in in small page previews. */
export const MAP_BEIGE = '#f1ecdf'
/** The club's maps drawn on a background map: the app's plum, so an outline never looks like a course. */
export const MAP_OUTLINE = '#7a1a6c'
export const MAP_OUTLINE_FILL = 'rgba(122, 26, 108, 0.1)'
export const MAP_OUTLINE_FILL_SELECTED = 'rgba(122, 26, 108, 0.22)'
/** Control description symbols and text. */
export const DESCRIPTION_INK = '#1d1b20'

/** Colours offered for text, lines and areas on the printed page. */
export const SWATCHES = ['#000000', '#ffffff', '#7a1a6c', '#0b62a4', '#2e7d32', '#c8102e', '#f08a24', '#f2c200'] as const
