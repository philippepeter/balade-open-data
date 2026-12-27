import * as tableur from '@e965/xlsx'
import { expect, test } from 'vitest'
import { lireFeuilles } from '../collecte/classeurs.ts'
import type { Observation } from '../collecte/lecteurs.ts'
import { palmares } from '../collecte/organismes.ts'
import { choisirDensites, choisirInfractions, compterInfractions, lireDensites, nommerPrison } from '../collecte/prisons.ts'
import { construireJustice, type SourcesJustice } from '../collecte/sources/justice.ts'
import { chiffresCles } from '../src/chiffres.ts'
import type { Question } from '../src/modele.ts'
import { lisible, verifier } from './outils/economie.ts'
import { europe, extrait } from './outils/public.ts'

const texte = (f: string) => extrait(f).toString()
const sources: SourcesJustice = {
  suivi: texte('sous-main.csv'),
  capacite: texte('capacite.csv'),
  densites: lireDensites(extrait('prisons.xlsx')),
  motifs: texte('motifs.csv'),
  ages: texte('ages.csv'),
  infractions: { mois: '2026-10', ...compterInfractions(extrait('infractions.csv')) },
  depenses: europe('tribunaux.json').filter((x) => x.dims.unit === 'EUR_HAB'),
  confiance: europe('confiance.json'),
}
const questions = construireJustice(sources)
const q = (id: string, liste: Question[] = questions) => liste.find((x) => x.id === `justice-${id}`)!

test('les huit questions sont valides', () => {
  verifier(questions, ['prisons', 'etablissements', 'motifs', 'ages', 'dehors', 'depenses', 'confiance', 'infractions'].map((i) => `justice-${i}`))
})
test('les détenus se comparent aux places, puis au dernier mois publié', () => {
  const { points, retenir, periode } = q('prisons')
  expect(points.filter((p) => p.x === '2026').map((p) => [p.serie, p.y])).toEqual([['Détenus', 86140], ['Places', 63411]])
  expect(lisible(retenir)).toContain('86 140 personnes étaient détenues pour 63 411 places, soit 136 pour 100 places')
  expect(lisible(retenir)).toContain('Au 1er septembre 2026, on comptait 90 020 détenus')
  expect(lisible(retenir)).toContain('une seule année : 2001')
  expect(periode).toEqual({ debut: '1990', fin: '2026' })
})
test('le tableau des prisons se lit sans ses titres ni ses notes', () => {
  const { date, detenus, places, quartiers } = sources.densites
  expect([date, detenus, places]).toEqual(['2026-09', 90020, 63348])
  expect(quartiers).toHaveLength(136)
  expect(quartiers.reduce((s, x) => s + x.detenus, 0)).toBe(63938)
  expect(quartiers[0]).toEqual({ nom: 'MA ROCHEFORT', places: 52, detenus: 120 })
})
test('un classeur sans date ou sans total arrête la collecte', () => {
  const refaire = (modifier: (f: Record<string, unknown[][]>) => void) => {
    const f = structuredClone(lireFeuilles(extrait('prisons.xlsx'), ['Tab6', 'Tab24']))
    modifier(f)
    const livre = tableur.utils.book_new()
    for (const [nom, t] of Object.entries(f)) tableur.utils.book_append_sheet(livre, tableur.utils.aoa_to_sheet(t), nom)
    return tableur.write(livre, { type: 'buffer', bookType: 'xlsx' }) as Buffer
  }
  expect(() => lireDensites(refaire((f) => { f.Tab6![1] = ['Effectifs'] }))).toThrow(/date/)
  expect(() => lireDensites(refaire((f) => { f.Tab6 = f.Tab6!.filter((l) => l[0] !== 'Total France entière') }))).toThrow(/total/)
  expect(() => lireDensites(refaire((f) => { f.Tab24![1] = ['Effectifs actualisés au 1er mai 2026'] }))).toThrow(/mois/)
  const nimes = (l: unknown[]) => String(l[1]).includes('NIMES')
  expect(() => lireDensites(refaire((f) => { f.Tab24 = f.Tab24!.map((l) => (nimes(l) ? l.map((v) => (typeof v === 'number' ? 'n.d.' : v)) : l)) }))).toThrow(/n\.d\..*NIMES/)
  expect(() => lireDensites(refaire((f) => { f.Tab24 = f.Tab24!.filter((l) => !nimes(l)) }))).toThrow(/total/)
})
test('le dernier classeur se choisit d’après la date de son adresse', () => {
  const url = (f: string) => ({ title: 'Statistiques mensuelles', url: `https://ici.fr/${f}.xlsx` })
  const jeu = { resources: [url('statistique-etablissements-01122025'), url('statistique-etablissements-01092026'), url('statistique-etablissements-personnes-ecrouees-01122024'), url('autre-31122026')] }
  expect(choisirDensites(jeu)).toBe('https://ici.fr/statistique-etablissements-01092026.xlsx')
  expect(() => choisirDensites({ resources: [url('autre')] })).toThrow(/prisons/)
})
test('les plus pleines, à partir de 50 places, une ligne par prison', () => {
  const { points, limite, retenir } = q('etablissements')
  expect(points).toHaveLength(10)
  expect(points[0]).toEqual({ x: 'Majicavo (Mayotte)', y: 274 })
  expect(points.map((p) => p.x)).toEqual(expect.arrayContaining(['Carcassonne', 'Nîmes', 'Saint-Brieuc', "Faa'a (Polynésie française)"]))
  expect(points.map((p) => p.x)).not.toContain('La Roche-sur-Yon')
  expect(new Set(points.map((p) => p.x)).size).toBe(10)
  expect(limite).toMatch(/50 places/)
  expect(lisible(retenir)).toContain("Parmi les quartiers d'au moins 50 places, le plus plein est celui de Majicavo (Mayotte) : 312 détenus pour 114 places")
})
test('un nom de prison non prévu reste lisible', () => {
  expect(['MA ST BRIEUC', 'CP MONT DE MARSAN', 'CSL CORBEIL ESSONNES', 'CP BOIS D ARCY', 'CP VILLE NOUVELLE SUR MER', 'MA  NIMES ', 'CP LE HAVRE', 'MA LE PUY EN VELAY', 'CP FRESNES - VILLEJUIF'].map(nommerPrison)).toEqual(['Saint-Brieuc', 'Mont-de-Marsan', 'Corbeil-Essonnes', "Bois-d'Arcy", 'Ville-Nouvelle-sur-Mer', 'Nîmes', 'Le Havre', 'Le Puy-en-Velay', 'Fresnes - Villejuif'])
})
test('les motifs sont en français courant et font un tout', () => {
  const { points } = q('motifs')
  expect(points).toHaveLength(10)
  expect(points[0]).toEqual({ x: 'Violences', y: 22.7 })
  expect(points.at(-1)!.x).toBe('Autres motifs')
  expect(points.reduce((s, p) => s + p.y!, 0)).toBeCloseTo(100, 0)
  expect(() => construireJustice({ ...sources, motifs: sources.motifs.replaceAll(';vols;', ';vols nouveaux;') })).toThrow(/vols nouveaux/)
})
test('les tranches d’âge se lisent, et le taux compte tout le monde', () => {
  expect(q('ages').points.map((p) => p.x)).toEqual(['13 à 17 ans', '18 à 20 ans', '21 à 24 ans', '25 à 29 ans', '30 à 39 ans', '40 à 49 ans', '50 à 59 ans', '60 ans ou plus'])
  expect(lisible(q('ages').retenir)).toMatch(/21 à 24 ans.*374.*275 hommes.*9 femmes/)
})
test('une année pas encore connue interrompt la ligne, sans zéro', () => {
  const { points } = q('dehors')
  const de = (serie: string, x: string) => points.find((p) => p.serie === serie && p.x === x)?.y
  expect(de('Suivies hors de prison', '2025')).toBe(179552)
  expect(de('Suivies hors de prison', '2026')).toBeNull()
  expect(de('Sous bracelet ou logées dehors', '1995')).toBeNull()
  expect(de('En prison', '2026')).toBe(86140)
  expect(lisible(q('dehors').retenir)).toContain('En 2025')
})
test('les infractions se rangent en quatre familles sans perte', () => {
  const { familles } = compterInfractions(extrait('infractions.csv'))
  expect([...familles.keys()].sort()).toEqual(['Contraventions', 'Crimes', 'Délits', 'Infractions civiles'])
  expect([...familles.values()].reduce((a, b) => a + b, 0)).toBe(texte('infractions.csv').trim().split(/\r?\n/).length - 1)
  const csv = (nature: string) => Buffer.from(`Numéro NATINF;Nature de l'infraction;Qualification de l'infraction;Définie par;Réprimée par\n1;${nature};RIEN;;\n`, 'latin1')
  expect(() => compterInfractions(csv('Félonie'))).toThrow(/Félonie/)
  expect(q('infractions').retenir).toContain('pigeons')
  expect(q('infractions', construireJustice({ ...sources, infractions: { mois: '2026-10', ...compterInfractions(csv('Délit')) } })).retenir).not.toContain('pigeons')
})
test('la dernière liste d’infractions se choisit d’après son mois', () => {
  const jeu = { resources: ['liste-natinf-octobre2026', 'liste-natinf-juillet2026', 'liste-natinf-janvier-2026', 'liste-natinf-octobre-2025', 'glossaire-natinf-novembre2027'].map((f) => ({ title: f, url: `https://ici.fr/${f}.csv` })) }
  expect(choisirInfractions(jeu)).toEqual({ mois: '2026-10', url: 'https://ici.fr/liste-natinf-octobre2026.csv' })
})

const o = (geo: string, time: string, y: number | null): Observation => ({ dims: { geo, time }, y })
test('le palmarès montre toujours la France, sans classer l’Union européenne', () => {
  const pays = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI'].map((geo, i) => o(geo, '2024', 100 - i))
  const p = palmares([...pays, o('FR', '2024', 50), o('EU27_2020', '2024', 99.5), o('LI', '2024', 500), o('DE', '2024', 10), o('UKC-L', '2024', 1), o('FR', '2025', null), o('AT', '2025', 1)], 'essai')
  expect(p.annee).toBe('2024')
  expect([p.rang, p.pays]).toEqual([10, 11])
  expect(p.points.map((x) => x.x)).toEqual(['Autriche', 'Union européenne', 'Belgique', 'Bulgarie', 'Finlande', 'France', 'Allemagne'])
  expect([p.haut.x, p.bas.x, p.france.y]).toEqual(['Autriche', 'Allemagne', 50])
  expect(p.provisoire).toBe(false)
  expect(palmares([{ ...o('FR', '2024', 1), dims: { geo: 'FR', time: '2024', OBS_FLAG: 'bp' } }], 'essai').provisoire).toBe(true)
  // Une année où peu de pays ont déjà répondu ne ferait pas un classement.
  const partielle = palmares([...pays, o('FR', '2024', 50), o('FR', '2025', 51), o('AT', '2025', 1)], 'essai')
  expect(partielle.annee).toBe('2024')
  expect(() => palmares(pays, 'essai')).toThrow(/France/)
})
test('le palmarès nomme la Grèce et le Royaume-Uni malgré leurs codes', () => {
  expect(palmares([o('EL', '2024', 1), o('UK', '2024', 2), o('FR', '2024', 3)], 'essai').points.map((p) => p.x)).toEqual(['France', 'Royaume-Uni', 'Grèce'])
})
test('la France se situe parmi les pays d’Europe', () => {
  expect(lisible(q('depenses').retenir)).toMatch(/En 2024.*121 € par habitant.*131 € en moyenne.*14e sur 30 pays.*52 € \(Chypre\) à 314 € \(Luxembourg\)/)
  expect(lisible(q('confiance').retenir)).toMatch(/En 2025, 51 %.*54 %/)
})
test('trois chiffres clés datés', () => {
  expect(chiffresCles('justice', questions).map((c) => lisible(c.valeur))).toEqual(['136', '22,7 %', '121 €'])
})
