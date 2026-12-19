import { describe, expect, it } from 'vitest'
import { basemapFor } from './basemaps.ts'
import { fitQuality, fittedScale, gridName, searchPlaces } from './places.ts'

describe('basemapFor', () => {
  it('picks Kartverket in Norway and OpenStreetMap elsewhere', () => {
    expect(basemapFor([10.4, 63.43])).toBe('topo') // Trondheim
    expect(basemapFor([10.75, 59.91])).toBe('topo') // Oslo
    expect(basemapFor([5.32, 60.39])).toBe('topo') // Bergen
    expect(basemapFor([18.96, 69.65])).toBe('topo') // Tromsø
    expect(basemapFor([18.07, 59.33])).toBe('osm') // Stockholm
    expect(basemapFor([11.97, 57.71])).toBe('osm') // Gothenburg
    expect(basemapFor([24.94, 60.17])).toBe('osm') // Helsinki
    expect(basemapFor(null)).toBe('osm')
  })
})

describe('gridName', () => {
  it('names the usual grids', () => {
    expect(gridName(32632)).toBe('UTM zone 32N')
    expect(gridName(32721)).toBe('UTM zone 21S')
    expect(gridName(25833)).toBe('ETRS89 UTM zone 33N')
    expect(gridName(5110)).toBe('NTM zone 10')
    expect(gridName(3006)).toBe('SWEREF99 TM')
    expect(gridName(31467)).toBe('EPSG:31467')
  })
})

describe('fitQuality', () => {
  it('measures the error on the map itself', () => {
    expect(fitQuality(3, 4000)).toBe('good')
    expect(fitQuality(6, 4000)).toBe('rough')
    expect(fitQuality(13, 4000)).toBe('poor')
    expect(fitQuality(13, 15000)).toBe('good')
  })
})

describe('fittedScale', () => {
  it('says the scale the points give when it is more than 3 % off', () => {
    expect(fittedScale(1.02, 15000)).toBeNull()
    expect(fittedScale(2, 5000)).toBe(10000)
    expect(fittedScale(0.75, 10000)).toBe(7500)
    expect(fittedScale(1.07, 15000)).toBe(16000)
  })
})

describe('searchPlaces', () => {
  it('asks Nominatim once and reads its places', async () => {
    const asked: string[] = []
    const fake = (async (url: string) => {
      asked.push(url)
      return new Response(
        JSON.stringify([
          { display_name: 'Trondheim, Norge', lat: '63.43', lon: '10.40', boundingbox: ['63.41', '63.45', '10.33', '10.46'] },
        ]),
      )
    }) as typeof fetch
    const found = await searchPlaces('Trondheim sentrum', 'nb', fake)
    expect(asked).toEqual(['https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=Trondheim%20sentrum'])
    expect(found).toEqual([{ name: 'Trondheim, Norge', lonLat: [10.4, 63.43], bbox: [10.33, 63.41, 10.46, 63.45] }])
  })

  it('fails on an error from the service', async () => {
    const fake = (async () => new Response('busy', { status: 429 })) as unknown as typeof fetch
    await expect(searchPlaces('x', 'en', fake)).rejects.toThrow('429')
  })
})
