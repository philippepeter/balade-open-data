import { expect, test } from 'vitest'
import { lireFeuilles } from '../collecte/classeurs.ts'
import { choisirParAnnee } from '../collecte/datagouv.ts'
import { compterIncendies, compterInterventions, dernieresInterventions, reperer } from '../collecte/pompiers.ts'
import { INDICATEURS } from '../collecte/sources/pays.ts'
import { construireSecurite, type SourcesSecurite } from '../collecte/sources/securite.ts'
import { chiffresCles } from '../src/chiffres.ts'
import type { Question } from '../src/modele.ts'
import { lisible, verifier } from './outils/economie.ts'
import { europe, extrait } from './outils/public.ts'

const pompiers = extrait('pompiers-2024.csv')
const sources: SourcesSecurite = {
  delinquance: extrait('delinquance.csv').toString(),
  homicides: europe('homicides.json'),
  quartier: europe('quartier.json').filter((o) => o.dims.rskpovth === 'TOTAL'),
  interventions: compterInterventions(pompiers)!,
  incendies: reperer(['2008', '2018', '2024'].map((a) => compterIncendies(extrait(`pompiers-${a}.csv`)))),
  defense: europe('defense.json'),
  militaires: lireFeuilles(extrait('militaires.xlsx'), ['Militaires']).Militaires!,
}
const questions = construireSecurite(sources)
const q = (id: string, liste: Question[] = questions) => liste.find((x) => x.id === `securite-${id}`)!
const texte = (b: Buffer) => new TextDecoder('windows-1252').decode(b)
const tampon = (s: string) => Buffer.from(s, 'latin1')

test('les huit questions sont valides', () => {
  verifier(questions, ['delits', 'cambriolages', 'homicides', 'quartier', 'pompiers', 'incendies', 'defense', 'femmes'].map((i) => `securite-${i}`))
})
test('les violences physiques réunissent la famille et le reste', () => {
  const { points, retenir, limite } = q('delits')
  expect(points.filter((p) => p.x === '2025').map((p) => [p.serie, p.y])).toEqual([['Violences physiques', 472409], ['Escroqueries', 445463], ['Cambriolages', 211596], ['Violences sexuelles', 132143]])
  expect(lisible(retenir)).toMatch(/violences sexuelles.*2,5 fois plus qu'en 2016.*cambriolages reculent.*15 % de moins/)
  expect(limite).toMatch(/enregistrés?.*plainte/s)
})
test('une hausse générale ne parle pas de baisse', () => {
  const hausse = sources.delinquance.replaceAll(/"(2016)";"Cambriolages de logement";"Infraction";"\d+"/g, '"$1";"Cambriolages de logement";"Infraction";"1"')
  expect(q('delits', construireSecurite({ ...sources, delinquance: hausse })).retenir).not.toMatch(/moins/)
})
test('les cambriolages se rapportent aux logements des 101 départements', () => {
  const { points, retenir } = q('cambriolages')
  expect(points).toHaveLength(10)
  expect(points[0]).toEqual({ x: 'Guyane', y: 9.8 })
  expect(lisible(retenir)).toContain('pour 1 000 logements')
  const sans = sources.delinquance.split('\n').filter((l) => !l.startsWith('"48"')).join('\n')
  expect(() => construireSecurite({ ...sources, delinquance: sans })).toThrow(/Lozère/)
  const cassee = sources.delinquance.replace(/("973";"\d+";"2025";"Cambriolages de logement";"Infraction";")\d+/, '$199')
  expect(() => construireSecurite({ ...sources, delinquance: cassee })).toThrow(/taux/)
})
test('un indicateur absent arrête la collecte', () => {
  expect(() => construireSecurite({ ...sources, delinquance: sources.delinquance.replaceAll('Violences sexuelles', 'Autre') })).toThrow(/Violences sexuelles/)
})
test('la France se situe parmi les pays d’Europe pour les homicides', () => {
  expect(lisible(q('homicides').retenir)).toMatch(/^En 2024, la police et la gendarmerie ont enregistré 1,3 homicide pour 100 000 habitants en France\. La France est 9e sur 34 pays/)
  expect(q('homicides').graphique.mesure).toMatch(/enregistrés/)
  expect(q('homicides').points.map((p) => p.x)).toContain('France')
})
test('le quartier : la France et l’Union européenne', () => {
  const { points, retenir } = q('quartier')
  expect([...new Set(points.map((p) => p.serie))]).toEqual(['France', 'Union européenne'])
  expect(lisible(retenir)).toMatch(/14,7 %.*2023.*22,3 % en 2004.*10,0 %/)
})
test('les huit motifs des pompiers font le total', () => {
  const { annee, total, motifs, guepes } = sources.interventions
  expect([annee, total, guepes, motifs.size]).toEqual(['2024', 4754811, 17156, 8])
  expect([...motifs.values()].reduce((a, b) => a + b, 0)).toBe(total)
  expect(lisible(q('pompiers').retenir)).toMatch(/4,8 millions.*80 %.*5 %.*17 156/)
  expect(q('pompiers').points.at(-1)!.x).toBe('Autres')
})
test('un total faux arrête le compte des motifs', () => {
  const [tete, ...lignes] = texte(pompiers).split(/\r?\n/)
  const cases = lignes[0]!.split(';')
  cases[cases.length - 1] = '7'
  expect(() => compterInterventions(tampon([tete, cases.join(';'), ...lignes.slice(1)].join('\n')))).toThrow(/total/)
})
test('un département sans chiffre est nommé, jamais compté pour zéro', () => {
  expect(sources.incendies.map(({ annee, incendies, absents }) => ({ annee, incendies, absents }))).toEqual([
    { annee: '2008', incendies: 309878, absents: ['Guadeloupe', 'Mayotte'] }, { annee: '2018', incendies: 304876, absents: ['Martinique'] }, { annee: '2024', incendies: 234702, absents: [] },
  ])
  expect(q('incendies').limite).toContain('Chiffres manquants : Guadeloupe (2008), Mayotte (2008), Martinique (2018).')
  expect(q('incendies').points.map((p) => [p.x, p.y])).toEqual([['2008', 309878], ['2018', 304876], ['2024', 234702]])
})
test('des années qui se suivent se disent d’un trait', () => {
  const incendies = ['2008', '2009', '2010', '2011', '2013'].map((annee) => ({ annee, incendies: 10, absents: annee === '2011' ? [] : ['Mayotte'] }))
  expect(q('incendies', construireSecurite({ ...sources, incendies })).limite).toContain('Mayotte (2008 à 2010, 2013).')
})
test('un grand département absent arrête la collecte', () => {
  const sans = (motif: RegExp) => tampon(texte(pompiers).split('\n').filter((l) => !motif.test(l)).join('\n'))
  const annees = (dernier: Buffer) => [extrait('pompiers-2018.csv'), dernier].map(compterIncendies)
  expect(() => reperer(annees(sans(/;59;Nord;/)))).toThrow(/Nord.*2024/)
  expect(reperer(annees(sans(/;976;Mayotte;/)))[1]!.absents).toEqual(['Mayotte'])
})
test('un tableau de motifs incomplet laisse la place à l’année d’avant', () => {
  const manque = tampon(texte(pompiers).replace(/^(2024;(?:[^;]*;){16})[^;]*/m, '$1..'))
  const sansMayotte = tampon(texte(pompiers).split('\n').filter((l) => !/;976;Mayotte;/.test(l)).join('\n'))
  const avant = tampon(texte(pompiers).replace(/^2024;/gm, '2023;'))
  expect(compterInterventions(manque)).toBeNull()
  expect(dernieresInterventions([avant, manque]).annee).toBe('2023')
  expect(dernieresInterventions([avant, sansMayotte]).annee).toBe('2023')
  expect(dernieresInterventions([avant, pompiers]).annee).toBe('2024')
  expect(() => dernieresInterventions([manque])).toThrow(/aucune année complète/)
})
test('un tableau de pompiers illisible arrête la collecte', () => {
  const illisible = tampon(texte(pompiers).replace(/^(2024;(?:[^;]*;){16})[^;]*/m, '$1beaucoup'))
  expect(() => compterIncendies(illisible)).toThrow(/beaucoup/)
})
test('la défense en part de la richesse', () => {
  const { retenir, limite, points } = q('defense')
  expect(lisible(retenir)).toMatch(/1,9 %.*2024.*2,5 % en 1995.*1,7 %.*Union européenne.*1,5 %/)
  expect(limite).toContain('provisoire')
  expect(points.every((p) => p.y !== null)).toBe(true)
})
test('les femmes dans l’armée, par grade', () => {
  const { points, retenir } = q('femmes')
  expect([...new Set(points.map((p) => p.serie))]).toEqual(['Officiers', 'Sous-officiers', 'Militaires du rang'])
  expect(points.find((p) => p.serie === 'Officiers' && p.x === '2025')!.y).toBe(18.8)
  expect(lisible(retenir)).toMatch(/17,6 %.*2025.*10,1 % en 2001/)
  expect(lisible(q('femmes').limite!)).toContain('« officiers » en 2007 (14,5 %).')
  expect(() => construireSecurite({ ...sources, militaires: sources.militaires.filter((l) => l[0] !== 'Officiers') })).toThrow(/Officiers/)
  expect(() => construireSecurite({ ...sources, militaires: sources.militaires.map((l) => (l[0] === 'Officiers' ? l.map((v, i) => (i === 5 ? 'n.d.' : v)) : l)) })).toThrow(/n\.d\./)
})
test('le fichier de la dernière année se choisit d’après son adresse', () => {
  const jeu = { resources: [{ title: 'Interventions-SIS-2025', url: 'https://ici.fr/interventions2025.csv' }, { title: 'interventions-SIS-2024', url: 'https://ici.fr/interventions2024.csv' }] }
  expect(choisirParAnnee(jeu, /^interventions-SIS-(\d{4})$/i, 'pompiers')).toEqual([{ annee: '2024', url: 'https://ici.fr/interventions2024.csv' }, { annee: '2025', url: 'https://ici.fr/interventions2025.csv' }])
  expect(() => choisirParAnnee({}, /(\d{4})/, 'pompiers')).toThrow(/pompiers/)
})
test('trois chiffres clés datés', () => {
  expect(chiffresCles('securite', questions).map((c) => lisible(c.valeur))).toEqual(['234 702', '132 143', '1,9 %'])
})
test('le comparateur connaît les homicides et la défense', () => {
  expect(INDICATEURS.filter((i) => ['homicides', 'defense'].includes(i.id)).map((i) => [i.domaine, i.unite])).toEqual([['Société', 'pour 100 000 habitants'], ['Société', '% du PIB']])
})
