import { gzipSync } from 'node:zlib'
import { expect, test } from 'vitest'
import { choisirAnnee, lienMedicaments, lireMedicaments } from '../collecte/medicaments.ts'
import { construireSante, lireCauses } from '../collecte/sources/sante.ts'
import { lisible, verifier } from './outils/economie.ts'
import { extrait, insee, json } from './outils/vivre.ts'

const [esperance, medecins, population] = [insee('esperance.json'), insee('medecins.json'), insee('population-2025.json')]
const medicaments = lireMedicaments(extrait('medicaments.csv.gz'))
const causes = lireCauses(extrait('causes-deces.csv').toString())
const construire = (m = medecins, d = medicaments, c = causes) => construireSante(esperance, m, population, d, 2025, c)
const question = (id: string, ...args: Parameters<typeof construire>) => construire(...args).find((q) => q.id === id)!

test('quatre questions complètes', () => {
  verifier(construire(), ['sante-esperance', 'sante-medecins', 'sante-medicaments', 'sante-deces'])
})
test('l’espérance de vie', () => {
  const q = question('sante-esperance')
  expect(q.points).toHaveLength(160)
  expect(q.points.slice(-2)).toEqual([{ x: '2025', y: 85.9, serie: 'Femmes' }, { x: '2025', y: 80.4, serie: 'Hommes' }])
  expect(lisible(q.retenir)).toContain('85,9 ans pour une femme et 80,4 ans pour un homme')
})
test('les généralistes rapportés à la population', () => {
  const q = question('sante-medecins')
  expect(q.points).toHaveLength(10)
  expect(q.points[0]).toEqual({ x: 'Hautes-Alpes', y: 139 })
  expect(q.points.at(-1)).toEqual({ x: 'Mayotte', y: 12 })
  expect(() => construire(medecins.filter((o) => o.dims.GEO !== 'DEP-48'))).toThrow('Lozère')
})

test('le lien national, sans découpage par âge ni région', () => {
  expect(lienMedicaments(extrait('medicaments.html').toString(), 2025)).toBe('https://open-data-assurance-maladie.ameli.fr/medicaments/download_file.php?token=abc123&file=Open_MEDIC_Bases_Complementaires/2025_ATC2/NB_2025_atc2.CSV.gz')
  expect(() => lienMedicaments('<p>Maintenance</p>', 2025)).toThrow('médicaments 2025 : fichier introuvable')
})
test('l’année la plus récente des médicaments', () => {
  expect(choisirAnnee(json('medicaments-jeu.json'))).toEqual({ annee: 2025, page: 'https://open-data-assurance-maladie.ameli.fr/medicaments/download2.php?Dir_Rep=2025_ATC2' })
  expect(() => choisirAnnee({ resources: [] })).toThrow('médicaments')
})
test('les montants français des médicaments', () => {
  expect(medicaments).toHaveLength(79)
  expect(medicaments.reduce((s, m) => s + m.rembourse, 0) / 1e9).toBeCloseTo(27.44, 2)
  expect(() => lireMedicaments(gzipSync('ATC2;libelle;autre\nL01;X;1\n'))).toThrow('REM')
})
test('dix familles de médicaments en mots courants', () => {
  const q = question('sante-medicaments')
  expect(q.points).toHaveLength(10)
  expect(q.points[0]).toEqual({ x: 'Cancers', y: 3.3 })
  expect(lisible(q.retenir)).toContain('27,4 Md€')
  expect(() => construire(medecins, [...medicaments, { code: 'Z99', rembourse: 9e9 }])).toThrow('Z99')
})

test('les causes de décès, sans double compte', () => {
  const q = question('sante-deces')
  expect(q.periode.fin).toBe('2024')
  expect(q.points[0]).toEqual({ x: 'Cancers et autres tumeurs', y: 27.1 })
  expect(q.points.map((p) => p.x)).toContain('Covid-19')
  expect(q.points.at(-1)!.x).toBe('Autres causes')
  expect(q.points.reduce((s, p) => s + p.y!, 0)).toBeCloseTo(100, 0)
  expect(lisible(q.retenir)).toContain('641 046')
  expect(lisible(q.limite!)).toContain('10,5 %')
})
test('une cause oubliée ou comptée deux fois est refusée', () => {
  expect(() => construire(medecins, medicaments, causes.filter((c) => c.cause !== 'Tumeurs'))).toThrow('Tumeurs')
  expect(() => construire(medecins, medicaments, causes.map((c) => (c.cause === 'Toutes causes' ? { ...c, deces: c.deces + 9000 } : c)))).toThrow('causes de décès')
})

test('un changement d’écriture des montants est refusé, pas lu cent fois trop grand', () => {
  expect(() => lireMedicaments(gzipSync('ATC2;l_atc2;REM\nL01;X;3310000000.55\n'))).toThrow('REM illisible')
  expect(lireMedicaments(gzipSync('ATC2;l_atc2;REM\nL01;X;3.310.000,55\n'))[0]!.rembourse).toBe(3310000.55)
})
test('les limites disent le provisoire et ce qui n’est pas compté', () => {
  expect(question('sante-esperance').limite).toContain('Chiffres de 2023, 2024 et 2025 provisoires.')
  expect(question('sante-medecins').limite).toContain('provisoire')
  expect(question('sante-medicaments').limite).toContain('remises')
  expect(lisible(question('sante-deces').retenir)).toContain('résidant en France')
  expect(construireSante(esperance.map((o) => ({ ...o, dims: { ...o.dims, OBS_STATUS_FR: 'D' } })), medecins, population, medicaments, 2025, causes)[0]!.limite).not.toContain('provisoire')
})
