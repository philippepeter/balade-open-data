import { expect, test } from 'vitest'
import { compterEntrees, FICHIER_LIEUX, type Entrees } from '../collecte/acceslibre.ts'
import { choisirFichier } from '../collecte/datagouv.ts'
import { lireRetraites } from '../collecte/retraites.ts'
import { construireSolidarite, LIEUX } from '../collecte/sources/solidarite.ts'
import type { Observation } from '../collecte/lecteurs.ts'
import { insee as economie, lisible, verifier } from './outils/economie.ts'
import { extrait, insee } from './outils/vivre.ts'

const [pauvrete, niveaux, privations, coefficients] = [insee('pauvrete.json'), insee('niveaux.json'), insee('privations.json'), economie('coefficients.json')]
const retraites = lireRetraites(extrait('retraites.xlsx'))
const entrees: Entrees = new Map(Object.keys(LIEUX).map((l, i) => [l, { oui: 9000 - 500 * i, non: 1000 + 500 * i }]))
const construire = (p = pauvrete, n = niveaux, e = entrees, pr = privations) => construireSolidarite(p, n, pr, retraites, coefficients, e)
const question = (id: string, ...args: Parameters<typeof construire>) => construire(...args).find((q) => q.id === id)!

test('cinq questions complètes', () => {
  verifier(construire(), ['solidarite-pauvrete', 'solidarite-ecart', 'solidarite-privations', 'solidarite-retraites', 'solidarite-accessibilite'])
})
test('la pauvreté par département, sans ceux que l’Insee ne couvre pas', () => {
  const q = question('solidarite-pauvrete')
  expect(q.points[0]).toEqual({ x: 'La Réunion', y: 36.4 })
  expect(q.points.at(-1)).toEqual({ x: 'Vendée', y: 9.2 })
  expect(q.limite).toContain('Guadeloupe, Guyane, Martinique et Mayotte')
  expect(lisible(q.retenir)).toContain('97 départements mesurés')
  expect(() => construire(pauvrete.filter((o) => o.dims.GEO !== 'DEP-85'))).toThrow('Vendée')
})
test('l’écart entre modestes et aisés suit les chiffres', () => {
  const q = question('solidarite-ecart')
  expect(q.points).toHaveLength(58)
  expect(lisible(q.retenir)).toContain('48 580 €')
  expect(lisible(q.retenir)).toContain('3,5 fois')
  expect(q.retenir).toContain('presque le même écart')
  const changer = (f: number): Observation[] => niveaux.map((o) => (o.dims.ERFS_MEASURE === 'D9_SL' && o.dims.TIME_PERIOD === '2024' ? { ...o, y: o.y! * f } : o))
  expect(question('solidarite-ecart', pauvrete, changer(1.5)).retenir).toContain("plus grand qu'en 1996")
  expect(question('solidarite-ecart', pauvrete, changer(0.6)).retenir).toContain("plus petit qu'en 1996")
  // 14 200 et 49 300 € : 3,47 contre 3,51 en 1996, soit « 3,5 fois » des deux côtés.
  const proches = niveaux.map((o) => (o.dims.TIME_PERIOD === '2024' ? { ...o, y: o.dims.ERFS_MEASURE === 'D1_SL' ? 14200 : o.dims.ERFS_MEASURE === 'D9_SL' ? 49300 : o.y } : o))
  expect(question('solidarite-ecart', pauvrete, proches).retenir).toContain('presque le même écart')
})
test('treize privations, l’indicateur global à part', () => {
  const q = question('solidarite-privations')
  expect(q.points).toHaveLength(13)
  expect(q.points[0]).toEqual({ x: 'Dépense imprévue', y: 27.1 })
  expect(lisible(q.retenir)).toContain('12,6 %')
  expect(() => construire(pauvrete, niveaux, entrees, privations.filter((o) => o.dims.SRCV_MEASURE !== 'DIF_VIANDE'))).toThrow('DIF_VIANDE')
})
test('la retraite des femmes et des hommes', () => {
  expect(retraites).toHaveLength(21)
  expect(retraites.at(-1)).toEqual({ annee: '2024', femmes: 1349.1, hommes: 2123.3 })
  const q = question('solidarite-retraites')
  expect(q.points.slice(-2)).toEqual([{ x: '2024', y: 1349, serie: 'Femmes' }, { x: '2024', y: 2123, serie: 'Hommes' }])
  expect(q.points[0]!.y).toBeGreaterThan(900)
  expect(lisible(q.retenir)).toContain('36,5 %')
  expect(q.retenir).toContain('brute')
  expect(q.limite).toContain('prélèvements sociaux')
  expect(() => lireRetraites(Buffer.from('a;b'))).toThrow('retraites')
})

test('entrer sans marche : plain-pied, rampe, ascenseur ou entrée dédiée', async () => {
  const entete = 'id,activite,entree_plain_pied,entree_ascenseur_pmr,entree_marches_rampe,entree_pmr\n'
  const lignes = ['1,Mairie,True,,,', '2,Mairie,False,,fixe,', '3,Mairie,False,,amovible,', '4,Mairie,False,True,aucune,', '5,Mairie,False,,aucune,True', '6,Mairie,False,,aucune,False', '7,Mairie,,,,', '8,"Café, bar",False,,,']
  const texte = Buffer.from(entete + lignes.join('\n') + '\n')
  // Coupé au milieu d'un caractère accentué, comme un vrai téléchargement.
  const coupure = texte.indexOf(Buffer.from('é')) + 1
  const compte = await compterEntrees((async function* () { yield texte.subarray(0, coupure); yield texte.subarray(coupure) })())
  expect(compte.get('Mairie')).toEqual({ oui: 5, non: 1 })
  expect(compte.get('Café, bar')).toEqual({ oui: 0, non: 1 })
})
test('les vraies fiches se lisent', async () => {
  const compte = await compterEntrees((async function* () { yield extrait('acceslibre.csv') })())
  expect([...compte.keys()].sort()).toEqual(['Bureau de poste', 'Mairie', 'Pharmacie', 'Restaurant'])
  expect(compte.get('Bureau de poste')).toEqual({ oui: 60, non: 6 })
  await expect(compterEntrees((async function* () { yield Buffer.from('id,nom\n1,a\n') })())).rejects.toThrow('activite')
})
test('un téléchargement coupé échoue au lieu d’attendre', async () => {
  const coupe = (async function* () { yield Buffer.from('id,activite,entree_plain_pied,entree_ascenseur_pmr,entree_marches_rampe,entree_pmr\n1,Mairie,True,,,\n'); throw new Error('connexion coupée') })()
  await expect(compterEntrees(coupe)).rejects.toThrow('connexion coupée')
}, 2000)
test('l’accessibilité par type de lieu', () => {
  const q = question('solidarite-accessibilite')
  expect(q.points).toHaveLength(12)
  expect(lisible(q.limite!)).toContain('120 000 fiches')
  expect(q.points.map((p) => p.y)).toEqual([...q.points.map((p) => p.y!)].sort((a, b) => b - a))
  const peu = new Map(entrees).set('Mairie', { oui: 900, non: 100 })
  expect(() => construire(pauvrete, niveaux, peu)).toThrow('Mairie')
  expect(choisirFichier({ resources: [{ title: 'acceslibre-with-web-url.csv', url: 'a' }, { title: 'acceslibre.csv', url: 'b' }] }, FICHIER_LIEUX, 'lieux')).toBe('b')
})
