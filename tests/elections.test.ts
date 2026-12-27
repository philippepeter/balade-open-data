import { expect, test } from 'vitest'
import { COLONNES_LISTES, COLONNES_VOTES, compterListes, compterVotes, departementDe, dernier, retenir } from '../collecte/elections.ts'
import { lignes, suite } from './outils/public.ts'

const votes = await compterVotes(lignes('bureaux.csv', COLONNES_VOTES))
const bureau = (id: string, commune: string, reste = {}) => ({ id_election: id, code_commune: commune, libelle_commune: 'Ici', inscrits: '10', votants: '8', blancs: '1', nuls: '0', ...reste })

test('les bureaux d’une commune s’additionnent', () => {
  const s = votes.get('2002_pres_t2')!
  expect(s).toMatchObject({ type: 'pres', annee: '2002', tour: 2 })
  expect(s.communes.get('32013')).toEqual({ nom: 'Auch', inscrits: 985 + 992 + 776, votants: 806 + 829 + 643, blancs: null, nuls: 51 + 45 + 27 })
  expect(s.france.inscrits).toBe([...s.communes.values()].reduce((t, c) => t + c.inscrits, 0))
})
test('des votes blancs non comptés à part sont absents, pas nuls', async () => {
  expect(votes.get('2002_pres_t2')!.france.blancs).toBeNull()
  expect(votes.get('2022_pres_t1')!.france.blancs).toBeGreaterThan(0)
  const melange = await compterVotes(suite(bureau('2012_pres_t1', '01001'), bureau('2012_pres_t1', '01002', { blancs: '' })))
  expect(melange.get('2012_pres_t1')!.france.blancs).toBeNull()
})
test('une élection locale qui ne sert pas est laissée de côté', () => {
  expect([...votes.keys()].some((k) => k.includes('regi'))).toBe(false)
})
test('une case illisible arrête la collecte, en nommant sa colonne', async () => {
  await expect(compterVotes(suite(bureau('2022_pres_t1', '01001', { votants: 'n/d' })))).rejects.toThrow(/votants/)
  await expect(compterVotes(suite(bureau('2022_pres_t1', '01001', { inscrits: '' })))).rejects.toThrow(/inscrits/)
})
test('une commune garde son code quand son département en change', () => {
  for (const id of ['2022_pres_t1', '2026_muni_t1']) expect(votes.get(id)!.communes.get('97101')!.nom).toBe('Les Abymes')
})
test('le département se lit dans le code de la commune', () => {
  expect(['01001', '2A004', '97101', '97608', '97502', '98818', 'ZZ001'].map(departementDe)).toEqual(['01', '2A', '971', '976', undefined, undefined, undefined])
})
test('la dernière élection complète de chaque type est retenue', () => {
  expect(dernier(votes, 'pres', 1).annee).toBe('2022')
  expect(dernier(votes, 'muni', 1).annee).toBe('2026')
  expect(() => dernier(votes, 'euro', 1)).toThrow(/euro/)
  // Un dépôt partiel, le soir d'une élection, ne remplace pas la précédente.
  expect([...retenir(votes, 9).keys()]).toEqual([...votes].filter(([, s]) => s.communes.size >= 9).map(([k]) => k))
  expect(retenir(votes).size).toBe(0)
})

const listes = await compterListes(lignes('candidats.csv', COLONNES_LISTES))
test('une liste présente dans trois bureaux compte une fois', () => {
  expect(listes.annee).toBe('2026')
  expect(listes.communes.get('04094')).toEqual({ listes: 3, tour: 1, ecart: 1162 - 296 })
})
test('le second tour décide quand il a lieu', () => {
  expect(listes.communes.get('48095')).toEqual({ listes: 4, tour: 2, ecart: 2861 - 2028 })
  expect(listes.communes.get('17301')).toEqual({ listes: 2, tour: 2, ecart: 0 })
})
test('sans adversaire, ou sans élu, il n’y a pas d’écart', () => {
  expect(listes.communes.get('60400')).toEqual({ listes: 1, tour: 1, ecart: null })
  expect(listes.communes.get('89251')).toEqual({ listes: 2, tour: 1, ecart: null })
})
test('des listes sans numéro ne passent pas pour une liste unique', async () => {
  expect(listes.communes.has('98748')).toBe(false)
  const l = (no_panneau: string) => ({ id_election: '2026_muni_t1', code_commune: '01001', no_panneau, voix: '10' })
  const t2 = { ...l('1'), id_election: '2026_muni_t2', code_commune: '01002' }
  expect((await compterListes(suite(t2, l('1'), l('')))).communes.has('01001')).toBe(false)
})
test('la lecture s’arrête dès que les municipales sont passées', async () => {
  let lues = 0
  async function* source() {
    const l = (id: string) => ({ id_election: id, code_commune: '01001', no_panneau: '1', voix: '10' })
    for (const id of ['2027_pres_t1', '2026_muni_t2', '2026_muni_t1', '2022_pres_t1', '2022_pres_t1', '2020_muni_t1']) {
      lues++
      yield l(id)
    }
  }
  expect((await compterListes(source())).annee).toBe('2026')
  expect(lues).toBe(4)
  await expect(compterListes(suite({ id_election: '2022_pres_t1', code_commune: '01001', no_panneau: '1', voix: '1' }))).rejects.toThrow(/municipales/)
})
