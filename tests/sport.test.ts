import { expect, test } from 'vitest'
import { COLONNES_LICENCES, compterLicences, nommerFederation } from '../collecte/licences.ts'
import { lireComptes } from '../collecte/opendatasoft.ts'
import { derniereAnneeClose, construireSport, type SourcesSport } from '../collecte/sources/sport.ts'
import { chiffresCles } from '../src/chiffres.ts'
import { lisible, verifier } from './outils/economie.ts'
import { europe, extrait, json, lignes } from './outils/sortir.ts'

const licences = extrait('licences.csv').toString()
const compter = (texte = licences) => compterLicences(lignes('licences.csv', COLONNES_LICENCES, ';', Buffer.from(texte)))
const comptes = (f: string, par: string) => lireComptes(json(f), par, f)
const sources: SourcesSport = {
  annee: '2023',
  licences: await compter(),
  ages: europe('ages.json'),
  equipements: comptes('equipements.json', 'equip_type_famille'),
  bassins: comptes('bassins.json', 'equip_service_date'),
  activite: europe('activite.json'),
  naissances: comptes('naissances.json', 'year(dateparution)'),
  projets: comptes('projets.json', 'domaine_activite_libelle_categorise'),
  anneeEnCours: '2026',
  anneeProjets: '2025',
}
const seuil = 20
const questions = construireSport({ ...sources, seuil })
const q = (id: string, liste = questions) => liste.find((x) => x.id === `sport-${id}`)!
const somme = (points: { y: number | null }[]) => points.reduce((s, p) => s + p.y!, 0)

test('les huit questions sont valides', () => {
  verifier(questions, ['licences', 'femmes', 'ages', 'equipements', 'piscines', 'europe', 'associations', 'projets'].map((i) => `sport-${i}`))
})
test('le sport scolaire et universitaire est laissé de côté', async () => {
  const { federations, total } = await compter()
  expect([...federations.values()].some((f) => /^60[1-5]$/.test(f.code))).toBe(false)
  expect([...federations.values()].reduce((s, f) => s + f.total, 0)).toBe(total)
  const { total: avecEcole } = await compter(licences.replaceAll('"604"', '"199"'))
  expect(avecEcole).toBeGreaterThan(total)
})
test('un total qui n’est pas la somme des âges arrête la lecture', async () => {
  const [tete, ...suite] = licences.replace('\uFEFF', '').split('\n')
  const premiere = suite.find((l) => l.startsWith('"111"'))
  await expect(compter(`${tete}\n${premiere!.replace(/"(\d+)"$/, '"1$1"')}`)).rejects.toThrow(/somme/)
})
test('les fédérations portent le nom de leur sport', () => {
  const attendus: [string, string][] = [['FF de Football', 'Football'], ["FF d'Équitation", 'Équitation'], ['FF de Judo, Jujitsu, Kendo et DA', 'Judo et disciplines associées'], ['FF de la Randonnée Pédestre', 'Randonnée pédestre'], ['FF de Tennis de Table', 'Tennis de table'], ['FF de Rugby à XIII', 'Rugby à XIII'], ['FF des Clubs Alpins et de Montagne', 'Clubs alpins et de montagne'], ['F de Double Dutch', 'Double dutch'], ['FF Motonautique', 'Motonautique']]
  for (const [nom, attendu] of attendus) expect(nommerFederation(nom)).toBe(attendu)
})
test('les licences : dix sports, sans les fédérations qui en réunissent plusieurs', () => {
  const { points, limite } = q('licences')
  expect(points).toHaveLength(10)
  expect(points.map((p) => p.x).join()).not.toMatch(/Ufolep|Retraite|Volontaire/i)
  expect(limite).toMatch(/pas une personne.*école/s)
})
test('les femmes : les sports trop petits sont écartés', () => {
  const { points, retenir } = q('femmes')
  for (const p of points) expect(sources.licences.federations.get(p.x)!.total).toBeGreaterThanOrEqual(seuil)
  expect(points[0]!.y).toBeGreaterThan(points.at(-1)!.y!)
  expect(lisible(retenir)).toMatch(/%.*%.*%/)
})
test('les âges sont rapportés aux habitants du même âge', () => {
  const { points } = q('ages')
  expect(points.map((p) => p.x)).toEqual(['5 à 9 ans', '10 à 14 ans', '15 à 19 ans', '20 à 29 ans', '30 à 39 ans', '40 à 49 ans', '50 à 59 ans', '60 à 69 ans', '70 à 79 ans'])
  const l = sources.licences.ages.get('10 à 14 ans')!
  const habitants = sources.ages.find((o) => o.dims.age === 'Y10-14' && o.dims.time === '2023')!.y!
  expect(points[1]!.y).toBeCloseTo((100 * l) / habitants, 1)
  expect(() => construireSport({ ...sources, seuil, ages: sources.ages.filter((o) => o.dims.age !== 'Y30-34') })).toThrow(/30 à 39 ans/)
})
test('les équipements portent un nom courant', () => {
  const { points, retenir, limite } = q('equipements')
  expect(points.slice(0, 3)).toEqual([{ x: 'Sports de nature', y: 42118 }, { x: 'Terrains de football, rugby…', y: 41381 }, { x: 'Courts de tennis', y: 38327 }])
  expect(points).toHaveLength(10)
  expect(lisible(retenir)).toContain('333 632')
  expect(limite).toMatch(/court/)
})
test('les piscines par décennie, sans date dans la limite', () => {
  const { points, limite, retenir } = q('piscines')
  expect(points.map((p) => p.x)).toEqual(['Avant 1960', 'Années 1960', 'Années 1970', 'Années 1980', 'Années 1990', 'Années 2000', 'Années 2010', 'Depuis 2020'])
  expect(points[2]!.y).toBe(1219)
  expect(somme(points)).toBe(5363)
  expect(limite).toContain('930')
  expect(lisible(retenir)).toMatch(/1970.*1 219/)
})
test('l’activité physique : la France parmi les pays d’Europe', () => {
  expect(lisible(q('europe').retenir)).toMatch(/2019, 27 %/)
  expect(q('europe').points.map((p) => p.x)).toContain('Pays-Bas')
})
test('les associations : ni l’année en cours, ni celle de la loi', () => {
  const { points, periode, retenir } = q('associations')
  expect(periode).toEqual({ debut: '1902', fin: '2025' })
  expect(points).toHaveLength(124)
  expect(points.at(-1)).toEqual({ x: '2025', y: 77606 })
  expect(lisible(retenir)).toMatch(/77 606/)
  expect(q('associations').limite).toMatch(/Alsace.*Moselle/)
})
test('une année sans annonce arrête la collecte', () => {
  const trou = new Map([...sources.naissances].filter(([a]) => a !== '1950'))
  expect(() => construireSport({ ...sources, seuil, naissances: trou })).toThrow(/1950/)
})
test('les projets : dix domaines en mots courants', () => {
  const { points, limite } = q('projets')
  expect(points).toHaveLength(10)
  expect(points.at(-1)!.x).toBe('Autres')
  expect(somme(points)).toBeCloseTo(100, 0)
  expect(limite).toMatch(/plusieurs/)
  expect(() => construireSport({ ...sources, seuil, projets: new Map([['cirque/clown', 5]]) })).toThrow(/cirque/)
})
test('un compte vide ou sans la bonne colonne est refusé', () => {
  expect(() => lireComptes([], 'annee', 'essai')).toThrow(/essai/)
  expect(() => lireComptes([{ autre: 1, n: 2 }], 'annee', 'essai')).toThrow(/annee/)
  expect(lireComptes([{ annee: 1901, n: 2 }, { annee: null, n: 1 }], 'annee', 'essai')).toEqual(new Map([['1901', 2], ['', 1]]))
})
test('trois chiffres clés datés', () => {
  const cles = chiffresCles('sport', questions)
  expect(cles).toHaveLength(3)
  for (const c of cles) expect(`${c.valeur} ${c.detail}`).toMatch(/\d.*20\d\d/s)
})

test('une année n’est close que lorsque des annonces de la suivante ont paru', () => {
  const [avant, apres] = [new Map([...sources.naissances].filter(([a]) => a !== '2026')), new Map([...sources.naissances, ['2027', 12]])]
  expect(derniereAnneeClose(avant)).toBe('2024')
  expect(derniereAnneeClose(sources.naissances)).toBe('2025')
  expect(derniereAnneeClose(apres)).toBe('2026')
  const associations = construireSport({ ...sources, seuil, naissances: avant }).find((x) => x.id === 'sport-associations')!
  expect(associations.periode.fin).toBe('2024')
})

test('la première place se dit « 1re »', () => {
  const activite = sources.activite.map((o) => (o.dims.geo === 'FR' && o.y !== null ? { ...o, y: 99 } : o))
  expect(construireSport({ ...sources, seuil, activite }).find((x) => x.id === 'sport-europe')!.retenir).toContain('La France est 1re sur')
})
