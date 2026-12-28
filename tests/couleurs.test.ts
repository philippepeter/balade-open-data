import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'

const css = readFileSync('src/styles/global.css', 'utf8')
const [clair, sombre] = css.split('@media (prefers-color-scheme: dark)')
const lire = (bloc: string) => new Map([...bloc.matchAll(/--([\w-]+): (#[0-9a-f]{6})/g)].map(([, nom, valeur]) => [nom!, valeur!]))
const THEMES = { clair: lire(clair!), sombre: lire(sombre!) }

const luminance = (hex: string) => {
  const [r, v, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number]
  return 0.2126 * r + 0.7152 * v + 0.0722 * b
}
const contraste = (a: string, b: string) => {
  const [fort, faible] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (fort + 0.05) / (faible + 0.05)
}

describe.each(Object.entries(THEMES))('thème %s', (_, c) => {
  test.each([['encre', 'plan'], ['encre', 'surface'], ['encre-2', 'plan'], ['encre-2', 'surface'], ['accent', 'plan'], ['lien', 'plan'], ['lien', 'surface']])('%s se lit sur %s', (texte, fond) => {
    expect(contraste(c.get(texte)!, c.get(fond)!)).toBeGreaterThanOrEqual(4.5)
  })
  test.each(['serie-1', 'serie-2', 'serie-3', 'serie-4', 'serie-5', 'serie-6'])('%s se voit sur un graphique', (serie) => {
    expect(contraste(c.get(serie)!, c.get('surface')!)).toBeGreaterThanOrEqual(3)
  })
  test('le relief se détache du fond', () => {
    expect(contraste(c.get('relief')!, c.get('plan')!)).toBeGreaterThanOrEqual(2)
  })
})
