import { expect, test } from 'vitest'
import { choisirAccidents, compterAccidents, type Accidents } from '../collecte/accidents.ts'
import { compterAvions } from '../collecte/avions.ts'
import { compterCovoiturages, MOTIF_MOIS, type Covoiturages } from '../collecte/covoiturage.ts'
import { choisirDernier, lignesCsv } from '../collecte/datagouv.ts'
import { habitantsParDepartement } from '../collecte/organismes.ts'
import { construireTransports, type SourcesTransports } from '../collecte/sources/transports.ts'
import { chiffresCles } from '../src/chiffres.ts'
import { lisible, verifier } from './outils/economie.ts'
import { europe, extrait, flux, insee, json, series } from './outils/circuler.ts'

const sources: SourcesTransports = {
  accidents: json<Accidents>('accidents.json'), morts: europe('morts.json'), covoiturages: json<Covoiturages>('covoiturages.json'), habitants: habitantsParDepartement(insee('habitants.json')),
  voitures: europe('voitures.json'), carburants: series('carburants.xml'), train: europe('train.json'), modes: europe('modes.json'), avions: compterAvions(extrait('avions.zip')),
}
const construire = (autres: Partial<SourcesTransports> = {}) => construireTransports({ ...sources, ...autres })
const question = (id: string, autres?: Partial<SourcesTransports>) => construire(autres).find((q) => q.id === id)!

test('huit questions complètes et trois chiffres clés', () => {
  const questions = construire()
  verifier(questions, ['transports-heures', 'transports-morts', 'transports-victimes', 'transports-covoiturage', 'transports-voitures', 'transports-carburants', 'transports-train', 'transports-avion'])
  const cles = chiffresCles('transports', questions)
  expect(cles).toHaveLength(3)
  for (const c of cles) expect(c.detail).toMatch(/\d{4}/)
})

const lire = (nom: string, colonnes: string[]) => Array.fromAsync(lignesCsv(flux(extrait(`accidents-${nom}.csv`), 1000), { colonnes, quoi: nom, separateur: ';' }))
const [caracteristiques, usagers, vehicules] = await Promise.all([lire('caract', ['Num_Acc', 'an', 'hrmn']), lire('usagers', ['Num_Acc', 'id_vehicule', 'catu', 'grav']), lire('vehicules', ['Num_Acc', 'id_vehicule', 'catv'])])
const somme = (n: number[]) => n.reduce((a, b) => a + b, 0)
test('un accident compte une fois, chaque mort une fois', () => {
  const a = compterAccidents(caracteristiques, usagers, vehicules)
  expect(a.annee).toBe('2025')
  expect(somme(a.accidents)).toBe(180)
  expect(somme(a.morts)).toBe(usagers.filter((u) => u.grav!.trim() === '2').length)
  expect(somme(Object.values(a.victimes))).toBe(somme(a.morts))
})
test('un piéton n’est pas compté avec la voiture qui l’a heurté', () => {
  const c = [{ Num_Acc: '1', an: '2025', hrmn: '17:05' }, { Num_Acc: '2', an: '2025', hrmn: '00:59' }]
  const v = [{ Num_Acc: '1', id_vehicule: 'a', catv: '7' }, { Num_Acc: '2', id_vehicule: 'b', catv: '80' }]
  const u = (Num_Acc: string, id_vehicule: string, catu: string, grav = '2') => ({ Num_Acc, id_vehicule, catu, grav })
  const a = compterAccidents(c, [u('1', 'a', '3'), u('1', 'a', '1', '1'), u('2', 'b', '1'), u('2', 'inconnu', '1')], v)
  expect(a.victimes).toEqual({ Piétons: 1, Vélo: 1, Autres: 1 })
  expect([a.accidents[17], a.accidents[0], a.morts[17], a.morts[0]]).toEqual([1, 1, 1, 2])
  expect(() => compterAccidents([...c, { Num_Acc: '3', an: '2024', hrmn: '10:00' }], [], v)).toThrow('plusieurs années')
  expect(() => compterAccidents([{ Num_Acc: '1', an: '2025', hrmn: '' }], [], v)).toThrow('heure')
})
test('les fichiers de la dernière année complète', () => {
  const r = (title: string) => ({ title, url: `https://exemple/${title}` })
  const jeu = { resources: ['vehicules-immatricule-baac-2026.csv', 'Caract_2026.csv', 'Usagers_2025.csv', 'Vehicules_2025.csv', 'Caract_2025.csv', 'usagers-2023.csv', 'vehicules-2023.csv', 'carcteristiques-2023.csv'].map(r) }
  expect(choisirAccidents(jeu)).toEqual(['Caract_2025.csv', 'Usagers_2025.csv', 'Vehicules_2025.csv'].map((f) => `https://exemple/${f}`))
  expect(() => choisirAccidents({ resources: [] })).toThrow('introuvables')
})
test('l’heure des accidents, et leur gravité la nuit', () => {
  const q = question('transports-heures')
  expect(q.points).toHaveLength(24)
  expect(q.points[17]).toEqual({ x: '17:00', y: 4722 })
  expect(q.points[3]).toEqual({ x: '03:00', y: 647 })
  expect(lisible(q.retenir)).toContain("C'est entre 17 h et 18 h qu'il y a le plus d'accidents avec au moins un blessé ou un mort (4 722 en 2025), et entre 3 h et 4 h qu'il y en a le moins (647).")
  expect(lisible(q.retenir)).toMatch(/Entre 22 h et 6 h, on compte \d+,\d morts pour 100 accidents, contre \d,\d le reste du temps\./)
  expect(q.limite).toContain('moins de monde sur la route')
})
test('les morts sur la route, par type de route', () => {
  const q = question('transports-morts')
  expect(q.points).toHaveLength(75)
  expect(q.points.at(-1)).toEqual({ x: '2024', y: 238, serie: 'Autoroutes' })
  expect(lisible(q.retenir)).toContain("En 2024, 3 181 personnes sont mortes sur la route, 61 % de moins qu'en 2000 (8 079)")
  expect(lisible(q.retenir)).toContain("2 538 en 2020, l'année des confinements. Depuis, le nombre est remonté.")
})
test('qui meurt sur la route', () => {
  const q = question('transports-victimes')
  expect(q.points.map((p) => p.x)).toEqual(['Occupants d’une voiture', 'Motards', 'Piétons', 'Cyclistes', 'Occupants d’une camionnette', 'En trottinette ou semblable', 'Occupants d’un camion', 'Autres'].map((x) => x.replace('’', "'")))
  expect(q.points.map((p) => p.y)).toEqual([1631, 788, 545, 249, 122, 81, expect.any(Number), expect.any(Number)])
  expect(somme(q.points.map((p) => p.y!))).toBe(3515)
  expect(lisible(q.retenir)).toContain('En 2025, 3 515 personnes')
  expect(lisible(q.retenir)).toContain('46 %')
})

test('les covoiturages, un trajet compté une fois', async () => {
  const lignes = () => lignesCsv(flux(extrait('covoiturage.csv')), { colonnes: ['journey_id', 'journey_start_date', 'journey_start_department'], quoi: 'covoiturage', separateur: ';' })
  const c = await compterCovoiturages(lignes())
  expect(c.mois).toBe('2026-11')
  expect(c.total).toBe(43)
  // Trois départs à l'étranger : dans le total, dans aucun département.
  expect(somme(Object.values(c.departements))).toBeLessThanOrEqual(40)
  const deux = async function* () { yield* lignes(); yield* lignes() }
  expect(await compterCovoiturages(deux())).toEqual(c)
  // Un trajet parti après minuit le 1er décembre est dans le fichier de novembre.
  const suivant = async function* (n: number) { yield* lignes(); for (let i = 0; i < n; i++) yield { journey_id: `d${i}`, journey_start_date: '2026-12-01', journey_start_department: '75' } }
  expect(await compterCovoiturages(suivant(1))).toEqual(c)
  await expect(compterCovoiturages(suivant(30))).rejects.toThrow('plusieurs mois')
})
test('le dernier mois, sans ses variantes', () => {
  const jeu = { resources: ['2025-12-sans-covoit-idfm.csv', '2025-12.csv', '2025-11.csv'].map((title) => ({ title, url: `https://exemple/${title}` })) }
  expect(choisirDernier(jeu, MOTIF_MOIS, 'covoiturage')).toBe('https://exemple/2025-12.csv')
})
test('où l’on covoiture, rapporté à la population', () => {
  const q = question('transports-covoiturage')
  expect(q.points).toHaveLength(10)
  expect(q.points[0]!.x).toBe('La Réunion')
  expect(q.periode).toEqual({ debut: '2026-11', fin: '2026-11' })
  expect(lisible(q.retenir)).toContain('En novembre 2026, 996 275 trajets')
  expect(q.limite).toContain('deux passagers compte pour deux trajets')
  expect(() => question('transports-covoiturage', { covoiturages: { ...sources.covoiturages, departements: { 75: 3 } } })).toThrow('covoiturage : 1 départements')
})

test('les voitures neuves, en parts', () => {
  const q = question('transports-voitures')
  expect(q.points.filter((p) => p.x === '2025').map((p) => [p.serie, p.y])).toEqual([['Hybrides sans prise', 41.4], ['Essence', 21.6], ['Électriques', 19.4], ['Diesel', 7.1], ['Hybrides rechargeables', 6.2]])
  for (const a of new Set(q.points.map((p) => p.x))) expect(somme(q.points.filter((p) => p.x === a).map((p) => p.y!))).toBeLessThanOrEqual(100)
  expect(lisible(q.retenir)).toContain('19,4 % des voitures neuves sont électriques, contre 0,5 % en 2013')
})
test('les prix à la pompe, avec le record', () => {
  const q = question('transports-carburants')
  expect(q.points.filter((p) => p.serie === 'Gazole')[0]!.x).toBe('2002-01')
  expect(lisible(q.retenir)).toContain('En novembre 2026, le litre coûte en moyenne 2,15 € pour le gazole et 2,05 € pour le sans-plomb 95.')
  expect(lisible(q.retenir)).toContain('Record du gazole : 2,36 € en octobre 2026')
})
test('le train, avec ses années manquantes', () => {
  const q = question('transports-train')
  expect(q.points[0]).toEqual({ x: '2004', y: 74.4 })
  expect(q.points.filter((p) => p.y === null).map((p) => p.x)).toEqual(['2010', '2011'])
  expect(lisible(q.retenir)).toContain("En 2025, on a parcouru 110,6 milliards de kilomètres en train, 49 % de plus qu'en 2004")
  expect(lisible(q.retenir)).toContain('82,6 en voiture et 11,6 en train')
})
test('les destinations en avion, année entière', () => {
  expect(sources.avions.annee).toBe('2025')
  const q = question('transports-avion')
  expect(q.points.slice(0, 5)).toEqual([{ x: 'Espagne', y: 17.8 }, { x: 'Italie', y: 14.4 }, { x: 'Royaume-Uni', y: 12.8 }, { x: 'Maroc', y: 9.8 }, { x: 'États-Unis', y: 9.3 }])
  expect(q.points).toHaveLength(10)
  expect(lisible(q.retenir)).toContain('Espagne (17,8 millions)')
  // Les regroupements « AFRIQUE_AUTRE » ne sont pas des pays.
  const gonfle = { ...sources.avions, pays: { ...sources.avions.pays, AFRIQUE_AUTRE: 9e7 } }
  expect(question('transports-avion', { avions: gonfle }).points[0]!.x).toBe('Espagne')
})
