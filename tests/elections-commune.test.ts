import { expect, test } from 'vitest'
import { COLONNES_LISTES, COLONNES_VOTES, compterListes, compterVotes, regrouperElections, type Duel, type Scrutin } from '../collecte/elections.ts'
import DEPARTEMENTS from '../collecte/departements.json'
import { chercher } from '../src/communes.ts'
import { raconterElections, type CommuneElections, type CommunesElections } from '../src/elections.ts'
import { DEPARTEMENTS_ELECTIONS } from '../src/donnees.ts'
import { lisible } from './outils/economie.ts'
import { lignes } from './outils/public.ts'

const fichier: CommunesElections = { departement: 'Essai', municipales: '2026', presidentielle: '2022', france: 57.12, communes: {} }
const dire = (c: Partial<CommuneElections>, d: Partial<CommunesElections> = {}) =>
  lisible(raconterElections({ nom: 'Ici', listes: 1, tour: 1, ecart: null, participation: 61.8, presidentielle: 80.6, ...c }, { ...fichier, ...d }))

test('une seule liste', () => {
  expect(dire({})).toBe('Aux municipales de 2026, une seule liste se présentait. 62 % des inscrits ont voté au premier tour, contre 57 % en France. À la présidentielle de 2022, 81 % des inscrits avaient voté au premier tour.')
})
test('plusieurs listes, et l’écart quand il est petit', () => {
  expect(dire({ listes: 3, tour: 2, ecart: 1 })).toContain("3 listes se présentaient. L'élection s'est jouée au second tour, à une voix près.")
  expect(dire({ listes: 2, tour: 2, ecart: 0 })).toContain("L'élection s'est jouée au second tour, à égalité de voix : la loi donne alors la victoire à la liste dont les candidats sont en moyenne les plus âgés.")
  expect(dire({ listes: 2, ecart: 20 })).toContain("L'élection s'est jouée dès le premier tour, à 20 voix près.")
  expect(dire({ listes: 2, ecart: 21 })).toContain("L'élection s'est jouée dès le premier tour. 62 %")
})
test('sans élu, on ne dit pas que l’élection s’est jouée', () => {
  expect(dire({ listes: 2, ecart: null })).not.toContain("s'est jouée")
})
test('une participation inconnue n’est pas un pourcentage', () => {
  const texte = dire({ participation: null, presidentielle: null })
  expect(texte).toContain('Participation au premier tour : non disponible. Participation à la présidentielle de 2022 : non disponible.')
  expect(texte).not.toMatch(/%|null|NaN/)
})
test('jamais 100 % s’il manque un votant, ni 0 % s’il y en a un', () => {
  expect(dire({ participation: 99.7 })).toContain('Plus de 99 % des inscrits ont voté')
  expect(dire({ participation: 0.4 })).toContain('Moins de 1 % des inscrits ont voté')
  expect(dire({ participation: 100 })).toContain('100 % des inscrits ont voté')
  expect(dire({ presidentielle: 99.7 })).toContain('À la présidentielle de 2022, plus de 99 % des inscrits')
})
test('une commune sans vote aux municipales', () => {
  expect(dire({ listes: 0, participation: null })).toBe("Aux municipales de 2026, aucun vote n'est connu sous ce nom : la commune n'avait pas de liste candidate, ou elle a fusionné avec une autre. À la présidentielle de 2022, 81 % des inscrits avaient voté au premier tour.")
})
test('une présidentielle plus récente que les municipales se dit au passé composé', () => {
  expect(dire({}, { presidentielle: '2027' })).toContain('À la présidentielle de 2027, 81 % des inscrits ont voté')
})

const votes = await compterVotes(lignes('bureaux.csv', COLONNES_VOTES))
const listes = (await compterListes(lignes('candidats.csv', COLONNES_LISTES))).communes
const ici = (inscrits: number, votants: number, reste = {}) => ({ nom: 'Ici', inscrits, votants, blancs: 0, nuls: 0, ...reste })
/** Les vraies communes de l'extrait, plus une commune inventée par département. */
function preparer(ajouts: Record<string, { muni?: ReturnType<typeof ici>; pres?: ReturnType<typeof ici>; duel?: Duel }> = {}) {
  const remplir = (s: Scrutin): Scrutin => ({ ...s, communes: new Map([...s.communes, ...Object.keys(DEPARTEMENTS).map((d) => [`${d}999`.slice(0, 5).padEnd(5, '9'), ici(100, 60)] as const)]) })
  const [muni, pres] = [remplir(votes.get('2026_muni_t1')!), remplir(votes.get('2022_pres_t1')!)]
  const duels = new Map<string, Duel>([...muni.communes.keys()].map((c) => [c, listes.get(c) ?? { listes: 1, tour: 1, ecart: null }]))
  for (const [code, a] of Object.entries(ajouts)) {
    if (a.muni) muni.communes.set(code, a.muni)
    if (a.pres) pres.communes.set(code, a.pres)
    if (a.muni) duels.set(code, a.duel ?? { listes: 1, tour: 1, ecart: null })
  }
  return regrouperElections(muni, pres, duels)
}
const un = (muni: ReturnType<typeof ici> | undefined, pres?: ReturnType<typeof ici>) => preparer({ '01500': { ...(muni && { muni }), ...(pres && { pres }) } })['elections/01']!.communes['01500']

test('un fichier par département, et eux seulement', () => {
  const fichiers = preparer()
  expect(Object.keys(fichiers)).toHaveLength(101)
  const lozere = fichiers['elections/48']!
  expect(lozere).toMatchObject({ departement: 'Lozère', municipales: '2026', presidentielle: '2022' })
  expect(lozere.france).toBeGreaterThan(40)
  const mende = chercher(lozere, 'mende')!
  expect(lozere.communes[mende]).toMatchObject({ nom: 'Mende', listes: 4, tour: 2, ecart: 833 })
  expect(chercher(fichiers['elections/971']!, 'abymes')).toBe('97101')
})
test('des chiffres impossibles donnent « non disponible »', () => {
  const fichiers = preparer()
  // 212 votants pour 209 inscrits ; aucun votant mais 157 inscrits et des votes négatifs.
  expect(fichiers['elections/60']!.communes['60400']!.participation).toBeNull()
  expect(fichiers['elections/41']!.communes['41205']!.participation).toBeNull()
  expect(un(ici(0, 0))!.participation).toBeNull()
  expect(un(ici(9, 9))!.participation).toBe(100)
})
test('une commune qui a changé de périmètre perd le chiffre de la présidentielle', () => {
  expect(un(ici(136, 100), ici(100, 80))!.presidentielle).toBeNull()
  expect(un(ici(100, 80), ici(136, 100))!.presidentielle).toBeNull()
  expect(un(ici(135, 100), ici(100, 80))!.presidentielle).toBe(80)
  expect(un(ici(135, 100))!.presidentielle).toBeNull()
})
test('une commune sans liste reste trouvable, sauf si son nom sert encore', () => {
  expect(un(undefined, { ...ici(100, 80), nom: 'Ailleurs' })).toEqual({ nom: 'Ailleurs', listes: 0, tour: 1, ecart: null, participation: null, presidentielle: 80 })
  const fichiers = preparer({ '01500': { pres: { ...ici(100, 80), nom: 'Saint-Là' } }, '01501': { muni: { ...ici(300, 80), nom: 'Saint Là' } } })
  expect(Object.keys(fichiers['elections/01']!.communes)).not.toContain('01500')
})
test('un département absent arrête la collecte', () => {
  const muni = votes.get('2026_muni_t1')!
  expect(() => regrouperElections(muni, votes.get('2022_pres_t1')!, listes)).toThrow(/départements absents/)
})

// Toutes les communes de France : quelques secondes sur une machine chargée.
test('les fichiers publiés sont légers et ne nomment personne', { timeout: 30_000 }, () => {
  expect(DEPARTEMENTS_ELECTIONS).toHaveLength(101)
  for (const { communes } of DEPARTEMENTS_ELECTIONS) {
    expect(JSON.stringify(communes).length).toBeLessThan(200_000)
    for (const c of Object.values(communes.communes)) {
      expect(Object.keys(c).sort()).toEqual(['ecart', 'listes', 'nom', 'participation', 'presidentielle', 'tour'])
      expect(raconterElections(c, communes)).not.toMatch(/null|NaN|undefined/)
    }
  }
})
