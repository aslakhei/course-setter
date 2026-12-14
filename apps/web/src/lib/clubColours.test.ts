import { describe, expect, it } from 'vitest'
import { clubColours } from './clubColours.ts'

describe('clubColours', () => {
  it('gives the colours that are set, in order', () => {
    expect(clubColours({ colour: '#c8102e', colour2: '#ffffff', colour3: '#000000' })).toEqual(['#c8102e', '#ffffff', '#000000'])
    expect(clubColours({ colour: '#c8102e', colour2: null, colour3: '#000000' })).toEqual(['#c8102e', '#000000'])
    expect(clubColours({ colour: null, colour2: '#1f5a3a', colour3: null })).toEqual(['#1f5a3a'])
  })

  it('gives none when the club has no colours', () => {
    expect(clubColours({ colour: null, colour2: null, colour3: null })).toEqual([])
  })
})
