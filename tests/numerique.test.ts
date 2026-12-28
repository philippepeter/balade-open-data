import { expect, test } from 'vitest'
import { choisirDernier } from '../collecte/datagouv.ts'
import { lireAlertes, lireMobile, lireZones } from '../collecte/numerique.ts'
import { construireNumerique, type SourcesNumerique } from '../collecte/sources/numerique.ts'
import { lireFeuilles } from '../collecte/classeurs.ts'
import { chiffresCles } from '../src/chiffres.ts'
import { lisible, verifier } from './outils/economie.ts'
import { europe, extrait, feuille, flux } from './outils/circuler.ts'

const sources: SourcesNumerique = {
  fibre: lireFeuilles(extrait('fibre.xlsx'), ['FttH', 'Couverture', 'Départements', 'Fermeture du cuivre']),
  zones: await lireZones(flux(extrait('zones.csv'), 1000)),
  mobile: lireMobile(extrait('mobile.xlsx')), enquete: '2026',
  usages: europe('usages.json'), jamais: europe('jamais.json'), annuel: feuille('observatoire.xlsx', 'Open Data'), alertes: lireAlertes(extrait('alertes.csv')),
}
const construire = (autres: Partial<SourcesNumerique> = {}) => construireNumerique({ ...sources, ...autres })
const question = (id: string, autres?: Partial<SourcesNumerique>) => construire(autres).find((q) => q.id === id)!

test('huit questions complètes et trois chiffres clés', () => {
  const questions = construire()
  verifier(questions, ['numerique-fibre', 'numerique-fibre-departements', 'numerique-cuivre', 'numerique-mobile', 'numerique-trains', 'numerique-usages', 'numerique-sms', 'numerique-arnaques'])
  for (const c of chiffresCles('numerique', questions)) expect(c.detail).toMatch(/\d{4}/)
})
test('le plus récent de plusieurs fichiers', () => {
  const jeu = { resources: ['2026T2-obs', '2026T3-Commune', '2026T3-obs', '2025T4-obs'].map((title) => ({ title, url: `https://exemple/${title}` })) }
  expect(choisirDernier(jeu, /^\d{4}T\d-obs$/, 'fibre')).toBe('https://exemple/2026T3-obs')
  expect(() => choisirDernier(jeu, /^x/, 'fibre')).toThrow('fibre : fichier introuvable')
})

test('la fibre depuis 2012', () => {
  const q = question('numerique-fibre')
  expect(q.points).toHaveLength(59)
  expect(q.points.at(-1)).toEqual({ x: '2026-T3', y: 43.3 })
  expect(lisible(q.retenir)).toContain('Au 3e trimestre 2026, 43,3 millions de logements et de locaux professionnels peuvent être raccordés à la fibre, soit 95,7 % du total')
  expect(q.limite).toContain('Raccordable ne veut pas dire raccordé')
})
test('la fibre par département, sans les territoires hors département', () => {
  const q = question('numerique-fibre-departements')
  expect(q.points).toHaveLength(10)
  expect(q.points.slice(-3)).toEqual([{ x: 'Cantal', y: 82 }, { x: 'Martinique', y: 70.8 }, { x: 'Mayotte', y: 29.4 }])
  expect(q.points[0]).toEqual({ x: 'Indre', y: 99.2 })
  expect(q.limite).toContain('Saint-Martin')
  const troue = { ...sources.fibre, Départements: sources.fibre['Départements']!.filter((l) => l[0] !== '15') }
  expect(() => construire({ fibre: troue })).toThrow('Cantal')
})
test('la fermeture du cuivre s’additionne et finit à 100', () => {
  const q = question('numerique-cuivre')
  expect(q.points.map((p) => p.x)).toEqual(['2025', '2026', '2027', '2028', '2029', '2030'])
  const y = q.points.map((p) => p.y!)
  expect(y).toEqual([...y].sort((a, b) => a - b))
  expect(y.at(-1)).toBe(100)
  expect(lisible(q.retenir)).toContain('Au 3e trimestre 2026, il est déjà fermé pour 2,5 % des logements et des locaux.')
  expect(lisible(q.retenir)).toMatch(/Il est prévu de le fermer pour (.* fin 20\d\d et pour )?100 % fin 2030/)
  expect(q.retenir).not.toContain('fin 2026')
  expect(q.limite).toContain('dès ses premiers mois')
  expect(q.limite).toContain('peut changer')
  const recul = sources.zones.zones.map((z) => ({ ...z, fermetures: { ...z.fermetures, 2029: 0 } }))
  expect(() => construire({ zones: { ...sources.zones, zones: recul } })).toThrow('cuivre : le cumul baisse en 2029')
})

const zonesDe = (...lignes: string[]) => lireZones(flux(Buffer.from(['insee_com,com_lib,insee_dep,locaux_arcep,locaux_ftth,ferm_cu25,ferm_cu26,ferm_cu27,ferm_cu28,ferm_cu29,ferm_cu30,trimestre', ...lignes].join('\n'))))
test('une case vide n’est un zéro que pour une fermeture à venir', async () => {
  const { zones } = await zonesDe('44224,La Grigonnais,44,40,,,,,,,40,2026 T2')
  expect(zones[0]).toMatchObject({ locaux: 40, fibre: null, fermetures: { 2025: 0, 2029: 0, 2030: 40 } })
})
test('une case illisible arrête la collecte', async () => {
  await expect(zonesDe('15001,Allanche,15,900,n.d.,0,0,0,0,0,900,2026 T2')).rejects.toThrow('locaux_ftth')
  await expect(zonesDe('15001,Allanche,15,,800,0,0,0,0,0,900,2026 T2')).rejects.toThrow('locaux_arcep')
  await expect(zonesDe('15001,Allanche,15,900,800,0,0,0,0,0,,2026 T2')).rejects.toThrow('ferm_cu30')
})

test('l’enquête mobile, une mesure par lieu', () => {
  const { lieux, lignes } = sources.mobile
  expect(lieux['Zones rurales, outdoor']).toBeCloseTo(87.81, 2)
  // « intrain » pour une mesure, « Intrain » pour l'autre : même lieu, et jamais le taux à 5 secondes.
  expect(lieux['Transports - Intercites et TER, intrain']).toBeCloseTo(78.48, 2)
  expect(lignes.some((l) => /Global|Metro|RER/.test(l.nom))).toBe(false)
  expect(lignes.find((l) => l.nom === 'TGV Dijon – Frasne')).toMatchObject({ mesures: 3731 })
  expect(lignes.map((l) => l.nom)).toContain('Intercités Paris – Caen – Cherbourg')
  expect(lignes.map((l) => l.nom)).toContain("TGV Nantes – Les Sables d'Olonne")
  expect(lignes.map((l) => l.nom)).toContain('TGV Angoulême – Libourne')
})
test('où l’on capte mal', () => {
  const q = question('numerique-mobile')
  expect(q.points).toEqual([
    { x: 'Grandes villes', y: 98.8 }, { x: 'Métro', y: 98.4 }, { x: 'Villes moyennes', y: 97.8 }, { x: 'RER et Transilien', y: 93.6 },
    { x: 'Routes', y: 91.6 }, { x: 'Campagne', y: 87.8 }, { x: 'TGV', y: 79.6 }, { x: 'TER et Intercités', y: 78.5 },
  ])
  expect(lisible(q.retenir)).toContain('98,8 % des cas dans les grandes villes, mais dans 79,6 % des cas en TGV et 78,5 % en TER ou en Intercités.')
  expect(lisible(q.limite!)).toContain("À l'intérieur des bâtiments, le taux est de 83,6 % à la campagne")
  const { 'Zones rurales, outdoor': _, ...lieux } = sources.mobile.lieux
  expect(() => construire({ mobile: { ...sources.mobile, lieux } })).toThrow('Zones rurales')
})
test('dans quels trains, sans les lignes trop peu mesurées', () => {
  const q = question('numerique-trains')
  expect(q.points.slice(0, 4)).toEqual([{ x: 'TGV Dijon – Frasne', y: 47.1 }, { x: 'TER Limoges – Ussel', y: 50.3 }, { x: 'TER Rouen – Dieppe', y: 51.4 }, { x: 'TGV Rennes – Quimper', y: 51.8 }])
  expect(q.points).toHaveLength(10)
  const rare = { nom: 'TER Rare', mesures: 200, taux: 10, precision: 5 }
  expect(question('numerique-trains', { mobile: { ...sources.mobile, lignes: [...sources.mobile.lignes, rare] } }).points).toEqual(q.points)
  expect(lisible(q.limite!)).toMatch(/au moins 1 000 mesures.*2,7 points/)
})

test('les activités sur internet', () => {
  const q = question('numerique-usages')
  expect(q.points).toHaveLength(10)
  expect(q.points[0]).toEqual({ x: 'E-mails', y: 88.5 })
  expect(lisible(q.retenir)).toContain("Et 2,8 % n'ont jamais utilisé internet, contre 45,7 % en 2006")
  // Une activité pas encore publiée pour la dernière année : on prend l'année où les dix existent.
  const sansVente = sources.usages.map((o) => (o.dims.indic_is === 'I_IUSELL' && o.dims.time === '2026' ? { ...o, y: null } : o))
  expect(question('numerique-usages', { usages: sansVente }).periode.fin < '2026').toBe(true)
})
test('les SMS, leur record et leur recul', () => {
  const q = question('numerique-sms')
  expect(q.points).toHaveLength(26)
  expect(lisible(q.retenir)).toContain('202,6 milliards en 2015')
  expect(lisible(q.retenir)).toContain('64,8 milliards en 2025')
  expect(lisible(q.retenir)).toContain('17,9 gigaoctets')
})
test('les alertes, par années pleines', () => {
  const q = question('numerique-arnaques')
  expect(q.points).toHaveLength(8)
  expect(q.points.at(3)).toEqual({ x: '2025', y: 19327, serie: 'Numéro usurpé' })
  expect(q.points.at(-1)).toEqual({ x: '2025', y: 2065, serie: 'Démarchage' })
  expect(lisible(q.retenir)).toContain('19 327')
  const debut = sources.alertes.map((a) => ({ ...a, mois: a.mois.replace('2022-', '2026-') })).filter((a) => a.mois !== '2026-12')
  expect(new Set(question('numerique-arnaques', { alertes: debut }).points.map((p) => p.x))).toEqual(new Set(['2023', '2024', '2025']))
})

test('la fin de la vente du cuivre vient avant sa fermeture', () => {
  expect(lisible(question('numerique-cuivre').retenir)).toContain("Il n'est déjà plus vendu dans des communes qui en réunissent 45,6 %.")
})
test('un seul département en retard', () => {
  const feuille = sources.fibre['Départements']!
  const entete = feuille.find((l) => l[0] === 'Code département')!
  const [dernier, total] = [entete.indexOf('T3 2026'), entete.findIndex((v) => typeof v === 'string' && v.startsWith('Meilleure estimation des locaux'))]
  const presque = feuille.map((l) => (typeof l[total] === 'number' && l[0] !== '976' ? l.with(dernier, l[total]!) : l))
  expect(lisible(question('numerique-fibre-departements', { fibre: { ...sources.fibre, Départements: presque } }).retenir)).toContain('dans 1 département sur 101')
})
