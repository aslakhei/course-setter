import { describe, expect, it } from 'vitest'
import { paletteOf } from './logoColours.ts'

type Rgba = [number, number, number, number]

/** Pixels: each colour repeated `count` times. */
function pixels(...runs: [Rgba, number][]): Uint8ClampedArray {
  return new Uint8ClampedArray(runs.flatMap(([rgba, count]) => Array.from({ length: count }, () => rgba).flat()))
}

const GREEN: Rgba = [31, 90, 58, 255]
const YELLOW: Rgba = [232, 185, 35, 255]
const WHITE: Rgba = [255, 255, 255, 255]
const BLACK: Rgba = [20, 20, 20, 255]

describe('paletteOf', () => {
  it('gives the colours of a logo, the one covering most first', () => {
    expect(paletteOf(pixels([WHITE, 5000], [YELLOW, 300], [GREEN, 1200]))).toEqual(['#1f5a3a', '#e8b923'])
  })

  it('leaves out white, transparent pixels, and black and grey next to other colours', () => {
    const transparentRed: Rgba = [200, 0, 0, 10]
    const grey: Rgba = [128, 128, 128, 255]
    expect(paletteOf(pixels([transparentRed, 4000], [WHITE, 4000], [BLACK, 2000], [grey, 900], [GREEN, 500]))).toEqual(['#1f5a3a'])
  })

  it('merges shades close to each other (edges, gradients) into one colour', () => {
    const palette = paletteOf(pixels([GREEN, 900], [[36, 96, 62, 255], 100], [YELLOW, 400]))
    expect(palette).toHaveLength(2)
    // The pixel-weighted mean of the two greens.
    expect(palette[0]).toBe('#205b3a')
  })

  it('leaves out blends of a colour with white or with another colour (smoothed edges)', () => {
    const paleGreen: Rgba = [143, 172, 156, 255] // halfway from green to white
    const greenYellow: Rgba = [131, 137, 46, 255] // halfway from green to yellow
    expect(paletteOf(pixels([GREEN, 1000], [YELLOW, 600], [paleGreen, 200], [greenYellow, 150]))).toEqual(['#1f5a3a', '#e8b923'])
    // A light colour of its own, not on the way to white from another, stays.
    const sky: Rgba = [150, 200, 240, 255]
    expect(paletteOf(pixels([GREEN, 1000], [sky, 300]))).toEqual(['#1f5a3a', '#96c8f0'])
  })

  it('leaves out colours covering less than 1 % of the coloured logo', () => {
    expect(paletteOf(pixels([GREEN, 1000], [YELLOW, 5]))).toEqual(['#1f5a3a'])
  })

  it('offers black for a logo with no other colour, and nothing for a blank one', () => {
    expect(paletteOf(pixels([WHITE, 1000], [BLACK, 300]))).toEqual(['#141414'])
    expect(paletteOf(pixels([WHITE, 1000]))).toEqual([])
  })

  it('offers at most six colours', () => {
    const many = Array.from({ length: 9 }, (_, i): [Rgba, number] => [[(i * 28) % 256, 255 - i * 28, (i * 90) % 256, 255], 100 + i])
    expect(paletteOf(pixels(...many))).toHaveLength(6)
  })
})
