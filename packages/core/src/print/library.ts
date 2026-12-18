// A course for the club library: an event document with only that course in it, which prints the page
// the event prints for it. The library keeps it as the entry's snapshot and the worker prints from it, on
// the map version the event was on.

import {
  ALL_CONTROLS,
  CourseError,
  controlById,
  courseById,
  type EventDoc,
  type Point,
  type PrintSettings,
  specialShownOn,
} from '../course/doc.ts'
import { courseLength } from '../course/length.ts'
import type { PrintLayout } from './elements.ts'
import { printSettingsOf, withSharedPrint } from './layout.ts'

/**
 * The event with only the course `courseId`: its controls, the special symbols shown on it, and the
 * event's layout, note and look. A course without print settings of its own takes them from the event's
 * shared page, which other courses help decide (and its description sheet's corner from the layout), so
 * the snapshot keeps the settings as they are now: the page stays the same without the other courses.
 * `title` is the event's name (heading the description sheet); `fallback` is where the map area is
 * centred when the event has no controls at all (the map's centre).
 */
export function libraryDoc(doc: EventDoc, courseId: string, title: string, fallback?: Point): EventDoc {
  if (courseId === ALL_CONTROLS) throw new CourseError('unknown_course', 'The all-controls page is not a course')
  const shared = withSharedPrint(doc, fallback)
  const course = courseById(shared, courseId)
  const print = printSettingsOf(shared, course, title, fallback)
  const stops = new Set(course.controls)
  const { allControls: _, ...rest } = shared
  return {
    ...rest,
    controls: shared.controls.filter(c => stops.has(c.id)),
    courses: [{ ...course, print }],
    specials: shared.specials.filter(s => specialShownOn(s, course.id)).map(s => (s.courses ? { ...s, courses: [course.id] } : s)),
  }
}

/** What the library lists about a course: length (m), climb (m, if set) and the number of controls. */
export function libraryFacts(doc: EventDoc, courseId: string): { lengthM: number; climbM: number | null; controlCount: number } {
  const course = courseById(doc, courseId)
  return {
    lengthM: Math.round(courseLength(doc, course)),
    climbM: course.climb ?? null,
    controlCount: course.controls.filter(id => controlById(doc, id).kind === 'control').length,
  }
}

/**
 * The document without image elements whose picture is not among `available` (deleted since the course
 * was published): the page prints without them instead of failing.
 */
export function withoutMissingImages(doc: EventDoc, available: ReadonlySet<string>): EventDoc {
  const keep = (layout: PrintLayout): PrintLayout => ({
    ...layout,
    elements: layout.elements.filter(e => e.kind !== 'image' || available.has(e.asset)),
  })
  const print = (p: PrintSettings | undefined) => (p?.ownLayout ? { ...p, ownLayout: keep(p.ownLayout) } : p)
  return {
    ...doc,
    ...(doc.printLayout ? { printLayout: keep(doc.printLayout) } : {}),
    courses: doc.courses.map(c => (c.print?.ownLayout ? { ...c, print: print(c.print) as PrintSettings } : c)),
    ...(doc.allControls?.print?.ownLayout
      ? { allControls: { ...doc.allControls, print: print(doc.allControls.print) as PrintSettings } }
      : {}),
  }
}
