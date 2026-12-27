import { expect, test } from 'vitest'
import { FAMILLES } from '../collecte/produits.ts'
import { construireCommerce } from '../collecte/sources/commerce.ts'
import { europe, lisible, verifier } from './outils/economie.ts'

const [pays, produits, solde] = [europe('commerce-pays.json'), europe('commerce-produits.json'), europe('commerce-solde.json')]
const questions = construireCommerce(pays, produits, solde)
const q = (id: string) => questions.find((x) => x.id === id)!
const somme = (id: string, serie: string) => q(id).points.filter((p) => p.serie === serie).reduce((s, p) => s + p.y!, 0)

test('trois questions valides', () => {
  verifier(questions, ['commerce-partenaires', 'commerce-produits', 'commerce-solde'])
})
test('chaque chapitre a une seule famille', () => {
  const chapitres = FAMILLES.flatMap((f) => f.chapitres)
  expect(new Set(chapitres).size).toBe(chapitres.length)
})
test('dix pays, sans le monde ni les zones, nommés en français', () => {
  const { points, retenir } = q('commerce-partenaires')
  const noms = [...new Set(points.map((p) => p.x))]
  expect(noms).toHaveLength(10)
  expect(noms).toEqual(expect.arrayContaining(['Allemagne', 'Royaume-Uni', 'États-Unis', 'Chine']))
  expect(points.slice(0, 2)).toEqual([{ x: 'Allemagne', y: 80.3, serie: 'Exportations' }, { x: 'Allemagne', y: 108, serie: 'Importations' }])
  expect(retenir).toContain('Allemagne')
})
test('les familles totalisent les échanges avec le monde', () => {
  expect(somme('commerce-produits', 'Exportations')).toBeCloseTo(608.8, 0)
  expect(somme('commerce-produits', 'Importations')).toBeCloseTo(698.4, 0)
  expect(q('commerce-produits').points.at(-1)!.x).toBe('Autres')
})
test('le solde s’arrête à la dernière année complète', () => {
  const { points, periode, retenir } = q('commerce-solde')
  expect(periode).toEqual({ debut: '2002', fin: '2025' })
  expect(points).toHaveLength(48)
  expect(points.slice(-2)).toEqual([{ x: '2025', y: 608.8, serie: 'Exportations' }, { x: '2025', y: 698.4, serie: 'Importations' }])
  expect(lisible(retenir)).toContain('déficit de 89,6 Md€')
})
test('un excédent se lit comme un excédent', () => {
  const inverse = solde.map((o) => ({ ...o, dims: { ...o.dims, flow: o.dims.flow === '1' ? '2' : '1' } }))
  expect(construireCommerce(pays, produits, inverse)[2]!.retenir).toContain('excédent')
})
test('des années différentes entre les jeux sont refusées', () => {
  const vieux = produits.map((o) => ({ ...o, dims: { ...o.dims, time: '2024' } }))
  expect(() => construireCommerce(pays, vieux, solde)).toThrow('2025')
})

const sans = (o: typeof pays, garder: (d: Record<string, string>) => boolean) => o.map((x) => (garder(x.dims) ? x : { ...x, y: null }))
test('un grand partenaire incomplet fait échouer la collecte', () => {
  expect(() => construireCommerce(sans(pays, (d) => !(d.partner === 'DE' && d.flow === '1')), produits, solde)).toThrow('Allemagne')
})
test('un chapitre incomplet n’est jamais compté zéro', () => {
  expect(() => construireCommerce(pays, sans(produits, (d) => !(d.product === '87' && d.flow === '1')), solde)).toThrow('87')
})
