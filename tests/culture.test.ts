import { expect, test } from 'vitest'
import { COLONNES_MONUMENTS, compterMonuments, siecleDe } from '../collecte/monuments.ts'
import { compterVisites, nommerMusee } from '../collecte/musees.ts'
import { anneeFestivals, compterFestivals, compterJournaux, construireCulture, type SourcesCulture } from '../collecte/sources/culture.ts'
import { chiffresCles } from '../src/chiffres.ts'
import { lisible, verifier } from './outils/economie.ts'
import { europe, extrait, lignes } from './outils/sortir.ts'

const musees = extrait('musees.csv').toString()
const monuments = extrait('monuments.csv').toString()
const compter = (texte = monuments) => compterMonuments(lignes('monuments.csv', COLONNES_MONUMENTS, '|', Buffer.from(texte)))
const sources: SourcesCulture = {
  sorties: europe('sorties.json'),
  visites: compterVisites(musees),
  monuments: await compter(),
  livres: extrait('livres.csv').toString(),
  journaux: compterJournaux(new TextDecoder('windows-1252').decode(extrait('journaux.csv'))),
  festivals: compterFestivals(extrait('festivals.csv').toString(), '2019'),
}
const questions = construireCulture(sources)
const q = (id: string, liste = questions) => liste.find((x) => x.id === `culture-${id}`)!
const somme = (points: { y: number | null }[]) => points.reduce((s, p) => s + p.y!, 0)

test('les neuf questions sont valides', () => {
  verifier(questions, ['sorties', 'musees', 'visites', 'siecles', 'monuments', 'proprietaires', 'livres', 'journaux', 'festivals'].map((i) => `culture-${i}`))
})
test('les sorties : la dernière enquête, comparée à la précédente', () => {
  const { points, retenir, limite, periode } = q('sorties')
  expect(points.map((p) => p.y)).toEqual([40.5, 32.4, 22.2, 19.5])
  expect(points[0]!.x).toBe('Cinéma')
  expect(lisible(retenir)).toMatch(/En 2022, 41 % .*cinéma.*contre 58 % en 2015/)
  expect(limite).toContain('Covid')
  expect(periode).toEqual({ debut: '2022', fin: '2022' })
})
test('les musées les plus visités, sans leurs annexes', () => {
  const { palmares, annee } = compterVisites(musees)
  expect(annee).toBe('2024')
  expect(palmares.slice(0, 3)).toEqual([{ nom: 'Louvre', entrees: 8681079 }, { nom: 'Château de Versailles', entrees: 8358074 }, { nom: "Musée d'Orsay", entrees: 3751681 }])
  // Les catacombes dépendent du musée Carnavalet, qui n'apparaît qu'une fois.
  expect(palmares.filter((m) => /Carnavalet/.test(m.nom))).toEqual([{ nom: 'Musée Carnavalet', entrees: 874743 }])
  expect(q('musees').points).toHaveLength(10)
})
test('le nom d’un musée se lit bien', () => {
  expect(nommerMusee('musée national des châteaux de Versailles et de Trianon', 'VERSAILLES')).toBe('Château de Versailles')
  expect(nommerMusee('musée des Confluences', 'LYON')).toBe('Musée des Confluences')
  expect(nommerMusee('', 'LENS')).toBe('Musée à Lens')
  expect(nommerMusee('', 'ARROMANCHES LES BAINS')).toBe('Musée à Arromanches les Bains')
})
test('l’évolution ne suit que les musées qui répondent chaque année', () => {
  const { evolution, constants } = compterVisites(musees)
  expect(evolution.map((e) => e.annee)).toEqual(['2014', '2015', '2016', '2017', '2018', '2019', '2020', '2021', '2022', '2023', '2024'])
  // Le Louvre sans réponse en 2017 : il quitte toute la série, pas seulement 2017.
  const sans = musees.replace(/^(\d+;musée du Louvre;;PARIS;2017;)\d+$/m, '$1')
  expect(sans).not.toBe(musees)
  const apres = compterVisites(sans)
  expect(apres.constants).toBe(constants - 1)
  expect(evolution[0]!.entrees - apres.evolution[0]!.entrees).toBeGreaterThan(8e6)
  expect(apres.annee).toBe('2024')
  expect(lisible(q('visites').retenir)).toMatch(new RegExp(`^Les ${constants} musées .*2020`))
})
test('une dernière année trop peu remplie attend', () => {
  const partielle = musees.split('\n').filter((l, i) => !/;2024;/.test(l) || i % 3 === 0).join('\n')
  expect(compterVisites(partielle).annee).toBe('2023')
})
test('une case illisible arrête la lecture des musées', () => {
  expect(() => compterVisites(musees.replace('8681079', 'environ 9 millions'))).toThrow(/environ/)
})
test('le premier siècle cité donne la période', () => {
  const attendus: [string, string | null | undefined][] = [
    ['12e s.;13e s.', '12e siècle'], ['16è s.', '16e siècle'], ['18 s.', '18e siècle'], ['limite 12e s. 13e s.', '12e siècle'], ['1er s.', 'Antiquité'], ['Antiquité (?)', 'Antiquité'],
    ['5e s.', 'Antiquité'], ['6e s.', '6e au 11e siècle'], ['11e s.;12e s.', '6e au 11e siècle'], ['20 s.', '20e et 21e siècles'], ['21e s.', '20e et 21e siècles'],
    ['Préhistoire', 'Préhistoire'], ['Protohistoire', 'Préhistoire'], ['Moyen Age', null], ['Temps Modernes', null], ['', null], ['belle époque', undefined],
  ]
  for (const [datation, periode] of attendus) expect(siecleDe(datation), datation).toBe(periode)
})
test('les monuments : renvois et lignes sans protection écartés', async () => {
  const c = await compter()
  const brutes = monuments.trim().split('\n').length - 1
  expect(c.total).toBeLessThan(brutes)
  expect(c.annee).toMatch(/^20\d\d$/)
  for (const compte of [c.departements, c.proprietaires, c.communes]) expect(somme([...compte.values()].map((y) => ({ y })))).toBeLessThanOrEqual(c.total)
  expect(somme([...c.siecles.values()].map((y) => ({ y }))) + c.sansDate).toBe(c.total)
  expect(somme([...c.proprietaires.values()].map((y) => ({ y })))).toBe(c.total)
})
test('trop de siècles inconnus arrêtent la collecte', async () => {
  await expect(compter(monuments.replaceAll('16e s.', 'Renaissance'))).rejects.toThrow(/Renaissance/)
})
test('les propriétaires : particuliers et sociétés ensemble, plusieurs à part', async () => {
  const ligne = (statut: string) => `dossier de protection|48|48095|2026-12-01|classé MH|16e s.|${statut}`
  const { proprietaires } = await compter([COLONNES_MONUMENTS.join('|'), ...['propriété privée', "propriété d'une société privée", 'propriété de la commune\u00a0; propriété privée', 'propriété de l’État', "propriété privée ; propriété d'une société privée", ''].map(ligne)].join('\n'))
  expect(Object.fromEntries(proprietaires)).toEqual({ 'Particuliers et sociétés': 3, 'Plusieurs propriétaires': 1, État: 1, 'Autre ou inconnu': 1 })
})
test('un monument à cheval sur deux communes compte pour la première', async () => {
  const { communes, departements } = await compter(`${COLONNES_MONUMENTS.join('|')}\ndossier de protection|12;81|12001;81002|2026-12-01|classé MH|16e s.|propriété privée`)
  expect([...communes]).toEqual([['12001', 1]])
  expect([...departements]).toEqual([['12', 1]])
})
test('cinq départements en tête, cinq en queue, les 101 exigés', () => {
  expect(q('monuments').points).toHaveLength(10)
  const sans = { ...sources.monuments, departements: new Map([...sources.monuments.departements].filter(([d]) => d !== '48')) }
  expect(() => construireCulture({ ...sources, monuments: sans })).toThrow(/Lozère/)
})
test('les propriétaires font 100 %', () => {
  expect(somme(q('proprietaires').points)).toBeCloseTo(100, 0)
})
test('les livres : une année sans enquête reste vide', () => {
  const { points, retenir } = q('livres')
  expect(points.filter((p) => p.x === '2011').map((p) => p.y)).toEqual([null, null, null, null])
  expect(points.find((p) => p.x === '1993' && p.serie === 'Internet')!.y).toBeNull()
  expect(points.find((p) => p.x === '1993' && p.serie === 'Librairies')!.y).toBe(31)
  expect(lisible(retenir)).toMatch(/En 2025, 26 % .*librairie.*31 % en 1993.*20 %.*40 % à 2 %/)
  expect(() => construireCulture({ ...sources, livres: sources.livres.replace('0,31', 'n. c.') })).toThrow(/n\. c\./)
})
test('les journaux télévisés : les parts de tous les sujets font 100 %', () => {
  for (const [annee, sujets] of sources.journaux) expect(somme([...sujets.values()].map((y) => ({ y }))), annee).toBeCloseTo(100, 6)
  expect([...sources.journaux.keys()].length).toBe(21)
  expect(new Set(q('journaux').points.map((p) => p.serie)).size).toBe(4)
  expect(q('journaux').limite).toMatch(/2020/)
})
test('un sujet de journal inconnu ne change rien, un sujet attendu qui manque arrête', () => {
  const sans = new Map([...sources.journaux].map(([a, s]) => [a, new Map([...s].filter(([k]) => k !== 'Santé'))]))
  expect(() => construireCulture({ ...sources, journaux: sans })).toThrow(/Santé/)
})
test('les festivals : disciplines et naissances', () => {
  const { disciplines, recents, dates, total } = sources.festivals
  expect(total).toBe(264)
  expect(somme([...disciplines.values()].map((y) => ({ y })))).toBe(total)
  expect(disciplines.size).toBe(6)
  expect(recents).toBeLessThan(dates)
  expect(dates).toBeLessThan(total)
  expect(q('festivals').points[0]!.x).toBe('Musique')
  expect(q('festivals').periode.fin).toBe('2019')
})
test('trois chiffres clés datés', () => {
  const cles = chiffresCles('culture', questions)
  expect(cles).toHaveLength(3)
  for (const c of cles) expect(`${c.valeur} ${c.detail}`).toMatch(/\d.*20\d\d/s)
})
test('un guillemet au milieu d’un nom de musée ne gêne pas la lecture', () => {
  const guillemets = musees.replace('8358074', '8358074\n9999999;musée municipal "Untel";;NICE;2024;12000000')
  expect(compterVisites(guillemets).palmares[0]).toEqual({ nom: 'Musée municipal "Untel"', entrees: 12000000 })
})

test('l’année des festivals vient de la fiche du ministère', () => {
  expect(anneeFestivals({ description: 'Critères : \\- avoir eu lieu en 2024 \\- deux éditions' })).toBe('2024')
  expect(() => anneeFestivals({ description: 'Une liste' })).toThrow(/festivals/)
  const festivals = { ...sources.festivals, annee: '2024' }
  const f = construireCulture({ ...sources, festivals }).find((x) => x.id === 'culture-festivals')!
  expect(f.periode).toEqual({ debut: '2024', fin: '2024' })
  expect(f.limite).toContain('en 2024')
})
