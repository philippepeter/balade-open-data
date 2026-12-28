import { expect, test } from 'vitest'
import { lireFeuilles } from '../collecte/classeurs.ts'
import { construireMonde, lireRegistre, type SourcesMonde } from '../collecte/sources/monde.ts'
import { INDICATEURS } from '../collecte/sources/pays.ts'
import { chiffresCles } from '../src/chiffres.ts'
import { lisible, verifier } from './outils/economie.ts'
import { europe, extrait, insee } from './outils/sortir.ts'

const sources: SourcesMonde = {
  immigres: insee('immigres.json'),
  habitants: insee('habitants.json'),
  arrivees: europe('arrivees.json'),
  departs: europe('departs.json'),
  titres: europe('titres.json'),
  asile: europe('asile.json'),
  population: europe('population.json'),
  nationalite: europe('nationalite.json'),
  registre: lireRegistre(Object.values(lireFeuilles(extrait('registre.xlsx'), ['communaute_francaise_2017_v2']))[0]!),
  aide: europe('aide.json'),
  poids: { superficie: europe('superficie.json'), richesse: europe('pib.json'), electricite: europe('electricite.json'), nuits: europe('nuits-union.json') },
}
const questions = construireMonde(sources)
const q = (id: string, liste = questions) => liste.find((x) => x.id === `monde-${id}`)!
const somme = (points: { y: number | null }[]) => points.reduce((s, p) => s + p.y!, 0)

test('les neuf questions sont valides', () => {
  verifier(questions, ['origines', 'departements', 'arrivees', 'raisons', 'asile', 'nationalite', 'expatries', 'poids', 'aide'].map((i) => `monde-${i}`))
})
test('aucun mot ne juge ni n’alarme', () => {
  for (const { id, titre, retenir, limite = '' } of questions) expect(`${titre} ${retenir} ${limite}`, id).not.toMatch(/\btrop\b|seulement|afflux|\bvagues?\b|\brecord|explos|clandestin|massif|fardeau|envahi/i)
})
test('les origines : les pays d’abord, les groupes de pays ensuite', () => {
  const { points, retenir, limite } = q('origines')
  expect(points.map((p) => p.x)).toEqual(['Algérie', 'Maroc', 'Portugal', 'Tunisie', 'Italie', 'Turquie', 'Espagne', "Reste de l'Afrique", "Reste de l'Union européenne", "Reste de l'Europe", 'Reste du monde'])
  expect(somme(points)).toBeCloseTo(100, 0)
  expect(lisible(retenir)).toMatch(/7,3 millions.*2023.*Algérie \(13 %\)/)
  expect(limite).toMatch(/née étrangère à l'étranger.*devenue française/)
  expect(() => construireMonde({ ...sources, immigres: sources.immigres.filter((o) => o.dims.AREA_COUNTRY !== '620') })).toThrow(/Portugal/)
})
test('les départements : une part de la population, sans Mayotte', () => {
  const { points, retenir, limite } = q('departements')
  expect(points).toHaveLength(10)
  expect(points[0]!.x).toBe('Seine-Saint-Denis')
  expect(points.map((p) => p.x)).toContain('Guyane')
  expect(points.at(-1)!.y).toBeLessThan(4)
  expect(lisible(retenir)).toMatch(/En moyenne.*11 %|11 %/)
  expect(limite).toContain('Mayotte')
})
test('les arrivées et les départs, Français compris', () => {
  const { points, retenir, limite } = q('arrivees')
  expect(points.filter((p) => p.x === '2024').map((p) => p.y)).toEqual([438.6, 263.2])
  expect(lisible(retenir)).toMatch(/2024, environ 439 000 .*263 000/)
  expect(limite).toMatch(/Français.*Chiffres de 2022, 2023 et 2024 provisoires/s)
})
test('les titres de séjour : quatre motifs qui font le total', () => {
  const { points, retenir, limite } = q('raisons')
  expect([...new Set(points.map((p) => p.serie))]).toEqual(['Études', 'Famille', 'Travail', 'Autres motifs'])
  expect(lisible(retenir)).toMatch(/2025.*377 462.*études.*31 %/i)
  expect(limite).toMatch(/asile.*Union européenne/s)
  const faux = sources.titres.map((o) => (o.dims.reason === 'EMP' && o.dims.time === '2025' ? { ...o, y: 1 } : o))
  expect(() => construireMonde({ ...sources, titres: faux })).toThrow(/2025/)
})
test('l’asile : pour 100 000 habitants, une demande n’est pas un accord', () => {
  const { points, retenir, limite } = q('asile')
  expect(points[0]).toEqual({ x: 'Grèce', y: 534 })
  expect(points.map((p) => p.x)).toContain('Union européenne')
  expect(lisible(retenir)).toMatch(/2025.*169 .*11e.*31 pays.*149/)
  expect(limite).toMatch(/accord/)
})
test('la nationalité : première, plus haute et dernière année', () => {
  const { points, retenir } = q('nationalite')
  expect(points.at(-1)).toEqual({ x: '2024', y: 103661 })
  expect(lisible(retenir)).toMatch(/2024, 103 661/)
})
test('les Français de l’étranger : l’année du registre est dite', () => {
  const { points, retenir, limite, periode } = q('expatries')
  expect(points.slice(0, 3)).toEqual([{ x: 'Suisse', y: 176425 }, { x: 'États-Unis', y: 148468 }, { x: 'Royaume-Uni', y: 144084 }])
  expect(points).toHaveLength(10)
  expect(periode).toEqual({ debut: '2020', fin: '2020' })
  expect(lisible(retenir)).toMatch(/1 685 638.*2020/)
  expect(limite).toMatch(/obligatoire/)
  expect(() => lireRegistre([['ISO', 'PAYS', 'Autre'], ['CH', 'SUISSE', 3]])).toThrow(/inscrits/)
})
test('le poids de la France : cinq parts, chacune de son année', () => {
  const { points, retenir, limite } = q('poids')
  expect(points.map((p) => p.x).sort()).toEqual(['Habitants', 'Nuits de visiteurs étrangers', 'Production d’électricité', 'Richesse produite', 'Superficie'])
  expect(points.find((p) => p.x === 'Habitants')!.y).toBe(15.3)
  expect(points.find((p) => p.x === 'Richesse produite')!.y).toBe(15.8)
  expect(lisible(retenir)).toMatch(/15 % des habitants/)
  expect(limite).toMatch(/électricité.*2024/s)
})
test('l’aide : la France, l’Union et l’objectif de l’ONU', () => {
  const { points, retenir } = q('aide')
  expect(points.filter((p) => p.x === '2024').map((p) => [p.serie, p.y])).toEqual([['France', 0.48], ['Union européenne', 0.5]])
  expect(lisible(retenir)).toMatch(/0,48 %.*2024.*0,50 %.*0,7 %/)
})
test('le comparateur gagne les migrations', () => {
  expect(INDICATEURS.find((i) => i.id === 'immigres')!.titre).toBe('Habitants nés dans un autre pays')
  expect(INDICATEURS.find((i) => i.id === 'transferts')!.unite).toBe('% du PIB')
})
test('trois chiffres clés datés', () => {
  const cles = chiffresCles('monde', questions)
  expect(cles).toHaveLength(3)
  for (const c of cles) expect(`${c.valeur} ${c.detail}`).toMatch(/\d.*20\d\d/s)
})

test('une année publiée d’un seul côté attend l’autre', () => {
  const [departs, aide] = [sources.departs.filter((o) => o.dims.time !== '2024'), sources.aide.filter((o) => !(o.dims.geo === 'EU27_2020' && o.dims.time === '2024'))]
  const liste = construireMonde({ ...sources, departs, aide })
  expect(q('arrivees', liste).periode.fin).toBe('2023')
  expect(q('arrivees', liste).points.some((p) => p.x === '2024')).toBe(false)
  expect(q('arrivees', liste).limite).toMatch(/2022 et 2023 provisoires/)
  expect(lisible(q('aide', liste).retenir)).toMatch(/en 2023/)
})

test('les mesures provisoires de la France dans l’Union sont nommées', () => {
  expect(q('poids').limite).toMatch(/Chiffres? provisoires? : .*richesse produite/)
  const definitif = sources.poids.richesse.map(({ dims: { OBS_FLAG: _, ...dims }, y }) => ({ dims, y }))
  expect(q('poids', construireMonde({ ...sources, poids: { ...sources.poids, richesse: definitif } })).limite).not.toMatch(/provisoires? : .*richesse/)
})
