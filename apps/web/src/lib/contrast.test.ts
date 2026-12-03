import { describe, expect, it } from 'vitest'
import { contrast, parseHex, readableTextOn } from './contrast.ts'

describe('contrast', () => {
  it('reads short and long hex', () => {
    expect(parseHex('#fff')).toEqual([255, 255, 255])
    expect(parseHex('#7A1A6C')).toEqual([122, 26, 108])
    expect(parseHex('purple')).toBeNull()
    expect(parseHex('#12345')).toBeNull()
  })

  it('gives the WCAG ratios', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrast('#ffffff', '#ffffff')).toBe(1)
    // Order does not matter.
    expect(contrast('#7a1a6c', '#ffffff')).toBeCloseTo(contrast('#ffffff', '#7a1a6c'), 10)
    // #767676 on white is the well-known 4.54:1.
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2)
  })

  it('picks black or white text, whichever reads better on a club colour', () => {
    expect(readableTextOn('#f2c200')).toBe('#000000') // yellow
    expect(readableTextOn('#ffffff')).toBe('#000000')
    expect(readableTextOn('#1f5a3a')).toBe('#ffffff') // dark green
    expect(readableTextOn('#0b4f8a')).toBe('#ffffff') // dark blue
    expect(readableTextOn('#7a1a6c')).toBe('#ffffff')
    expect(readableTextOn('not a colour')).toBe('#ffffff')
  })

  it('leaves at least 4.5:1 on any colour', () => {
    // Mid-grey is the worst case: whichever of black and white is chosen still reaches 4.5:1.
    for (let v = 0; v < 256; v += 5) {
      const hex = `#${v.toString(16).padStart(2, '0').repeat(3)}`
      expect(contrast(hex, readableTextOn(hex))).toBeGreaterThanOrEqual(4.5)
    }
    for (const hex of ['#ff0000', '#00ff00', '#0000ff', '#ff00ff', '#00ffff', '#c8102e', '#f08a24', '#2e7d32']) {
      expect(contrast(hex, readableTextOn(hex))).toBeGreaterThanOrEqual(4.5)
    }
  })
})
