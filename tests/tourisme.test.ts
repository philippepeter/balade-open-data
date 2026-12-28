import { expect, test } from 'vitest'
import { ouvrirZip } from '../collecte/archives.ts'
import { COLONNES_EQUIPEMENTS, compterEquipements } from '../collecte/equipements.ts'
import { construireTourisme, type SourcesTourisme } from '../collecte/sources/tourisme.ts'
import { chiffresCles } from '../src/chiffres.ts'
import { lisible, verifier } from './outils/economie.ts'
import { europe, extrait, insee, lignes } from './outils/sortir.ts'

const equipements = extrait('equipements-communes.csv').toString()
const compter = (texte = equipements) => compterEquipements(lignes('equipements-communes.csv', COLONNES_EQUIPEMENTS, ';', Buffer.from(texte)))
const sources: SourcesTourisme = {
  nuits: europe('nuits.json'),
  nuitsEurope: europe('nuits-europe.json'),
  hebergements: insee('hebergements.json'),
  destinations: europe('destinations.json'),
  saison: insee('saison.json'),
  campings: insee('campings.json'),
  vacances: europe('vacances.json'),
  equipements: await compter(),
  communes: 34969,
}
const questions = construireTourisme(sources)
const q = (id: string, liste = questions) => liste.find((x) => x.id === `tourisme-${id}`)!
const somme = (points: { y: number | null }[]) => points.reduce((s, p) => s + p.y!, 0)

test('les huit questions sont valides', () => {
  verifier(questions, ['nuits', 'europe', 'logement', 'destinations', 'saison', 'campings', 'vacances', 'autour'].map((i) => `tourisme-${i}`))
})
test('les nuits commencent après l’année qui manque ; un trou plus tard resterait vide', () => {
  const { points, retenir } = q('nuits')
  expect(points[0]!.x).toBe('2013')
  const trou = sources.nuits.filter((o) => !(o.dims.c_resid === 'DOM' && o.dims.time === '2016'))
  expect(q('nuits', construireTourisme({ ...sources, nuits: trou })).points.find((p) => p.x === '2016' && p.serie === 'Habitants de la France')!.y).toBeNull()
  expect(points.find((p) => p.x === '2025' && p.serie === "Venus de l'étranger")!.y).toBe(150.8)
  expect(new Set(points.map((p) => p.serie)).size).toBe(2)
  expect(lisible(retenir)).toMatch(/2025.*150,8 millions.*11 % de plus qu'en 2019.*320,9 millions/)
})
test('la France parmi les pays qui attirent le plus de nuits', () => {
  const { points, retenir, limite } = q('europe')
  expect(points[0]).toEqual({ x: 'Espagne', y: 328.9 })
  expect(points.map((p) => p.x)).not.toContain('Union européenne')
  expect(lisible(retenir)).toMatch(/4e/)
  expect(limite).toMatch(/nuits.*Royaume-Uni/s)
})
test('les logements font 100 %, sans les voyages professionnels', () => {
  const { points, retenir } = q('logement')
  expect(points).toHaveLength(7)
  expect(somme(points)).toBeCloseTo(100, 0)
  expect(points[0]).toEqual({ x: 'Famille ou amis', y: 37.9 })
  expect(lisible(retenir)).toMatch(/2025 : famille ou amis, avec 38 %/)
  const trou = sources.hebergements.filter((o) => o.dims.TYPE_TOUR_ACCOMODATION !== 'CAMPING')
  expect(() => construireTourisme({ ...sources, hebergements: trou })).toThrow(/CAMPING/)
})
test('les destinations : l’Afrique en un bloc, les chiffres fragiles écartés', () => {
  const { points, limite } = q('destinations')
  expect(points).toHaveLength(10)
  expect(points.slice(0, 3).map((p) => p.x)).toEqual(['Espagne', 'Italie', "Tous les pays d'Afrique"])
  expect(limite).toMatch(/Maroc/)
  const fragile = sources.destinations.map((o) => (o.dims.c_dest === 'BE' ? { ...o, dims: { ...o.dims, OBS_FLAG: 'u' } } : o))
  expect(q('destinations', construireTourisme({ ...sources, destinations: fragile })).points.map((p) => p.x)).not.toContain('Belgique')
})
test('la saison : douze mois ou rien', () => {
  const { points, periode, retenir } = q('saison')
  expect(points.map((p) => p.x)).toEqual(['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'])
  expect(periode.fin).toBe('2025')
  expect(lisible(retenir)).toMatch(/août.*25,2 millions.*janvier.*13,1/)
  const sansDecembre = sources.saison.filter((o) => o.dims.TIME_PERIOD !== '2025-12')
  expect(q('saison', construireTourisme({ ...sources, saison: sansDecembre })).periode.fin).toBe('2024')
})
test('les campings : l’Hexagone et la Corse, un zéro est un vrai zéro', () => {
  const { points, limite } = q('campings')
  expect(points[0]).toEqual({ x: 'Vendée', y: 52275 })
  expect(points.at(-1)).toEqual({ x: 'Hauts-de-Seine', y: 0 })
  expect(limite).toMatch(/outre-mer/i)
  expect(() => construireTourisme({ ...sources, campings: sources.campings.filter((o) => o.dims.GEO !== 'DEP-48') })).toThrow(/Lozère/)
})
test('les vacances : trois séries et le choix de ne pas partir', () => {
  const { points, retenir, limite } = q('vacances')
  expect([...new Set(points.map((p) => p.serie))]).toEqual(['Ménages pauvres, France', 'Tous les ménages, France', 'Union européenne'])
  expect(lisible(retenir)).toMatch(/2025, 23 %.*53 %.*28 %/)
  expect(limite).toMatch(/choix/)
})
test('les équipements : une commune, un type, un nombre', async () => {
  const { annee, communes } = await compter()
  expect(annee).toBe('2025')
  expect(communes.get('48095')!.get('F303')).toBe(1)
  expect(communes.get('48095')!.get('F307')).toBe(2)
  expect(communes.has('F')).toBe(false)
  expect(communes.has('75056')).toBe(true)
})
test('des communes qui ne font pas le total de la France arrêtent la collecte', async () => {
  await expect(compter(equipements.replace(/("F";"FRANCE";"F307";"FACILITIES";"_T";")[\d.]+/, '$1999'))).rejects.toThrow(/F307/)
})
test('près de chez soi : la part se calcule sur toutes les communes', () => {
  const { points } = q('autour')
  expect(points).toHaveLength(8)
  const avec = [...sources.equipements.communes.values()].filter((t) => t.has('F303')).length
  expect(points.find((p) => p.x === 'Cinéma')!.y).toBeCloseTo((100 * avec) / 34969, 1)
})
test('un fichier d’une archive se lit sans les autres', async () => {
  let texte = ''
  for await (const m of ouvrirZip(extrait('archive.zip'), /_data\.csv$/)) texte += Buffer.from(m).toString()
  expect(texte.split('\n')[199]).toBe('198;39204')
  expect(() => ouvrirZip(extrait('archive.zip'), /absent/)).toThrow(/absent/)
  expect(() => ouvrirZip(Buffer.from('pas une archive'), /x/)).toThrow(/archive/)
})
test('trois chiffres clés datés', () => {
  const cles = chiffresCles('tourisme', questions)
  expect(cles).toHaveLength(3)
  for (const c of cles) expect(`${c.valeur} ${c.detail}`).toMatch(/\d.*20\d\d/s)
})
test('les voyages peuvent s’arrêter un an avant les nuits', () => {
  const tard = sources.destinations.filter((o) => o.dims.time !== '2025')
  const liste = construireTourisme({ ...sources, destinations: tard })
  expect(q('destinations', liste).periode.fin).toBe('2024')
  expect(q('nuits', liste).periode.fin).toBe('2025')
})

test('des mois d’hôtel provisoires sont annoncés', () => {
  // Dans l'extrait, décembre 2025 est provisoire.
  expect(q('saison').limite).toContain('Chiffres de 2025 provisoires.')
  const statut = (mois: string) => sources.saison.map((o) => ({ ...o, dims: { ...o.dims, OBS_STATUS_FR: o.dims.TIME_PERIOD === mois ? 'PROV' : 'D' } }))
  expect(q('saison', construireTourisme({ ...sources, saison: statut('2026-10') })).limite).not.toContain('provisoires')
})
