import { expect, test } from 'vitest'
import { COLONNES_LISTES, COLONNES_VOTES, compterListes, compterVotes, departementDe, dernier, retenir } from '../collecte/elections.ts'
import { compterMaires, compterRessources, partDesFemmes } from '../collecte/elus.ts'
import { construireElections, type SourcesElections } from '../collecte/sources/elections.ts'
import { chiffresCles } from '../src/chiffres.ts'
import type { Question } from '../src/modele.ts'
import { lisible, verifier } from './outils/economie.ts'
import { extrait, lignes, suite } from './outils/public.ts'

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

const texte = (f: string) => extrait(f).toString()
const maires = compterMaires(texte('maires.csv'), '2026-11-20')
const partis = compterRessources(texte('partis.csv'))
const duel = (listes: number, ecart: number | null, tour: 1 | 2 = 1) => ({ listes, ecart, tour })
const communes = new Map(
  [duel(1, null), duel(1, null), duel(1, null), duel(2, null), duel(2, 0, 2), duel(3, 1, 2), duel(2, 1), duel(2, 4), duel(4, 10), duel(7, 11)].map((d, i) => [`0100${i}`, d] as const),
)
const sources: SourcesElections = {
  scrutins: await compterVotes(lignes('departements.csv', COLONNES_VOTES)),
  listes: { annee: '2026', communes },
  maires,
  mois: '2026-11',
  femmes: new Map([['cr', 48.9], ['cd', 50], ['cm', 48.1], ['sen', 38.8], ['dep', 38.3], ['mai', 22.9]]),
  partis,
}
const questions = construireElections(sources)
const q = (id: string, liste: Question[] = questions) => liste.find((x) => x.id === `elections-${id}`)!

test('les neuf questions sont valides', () => {
  verifier(questions, ['participation', 'departements', 'blancs', 'listes', 'une-voix', 'femmes', 'maires', 'metiers', 'partis'].map((i) => `elections-${i}`))
})
test('chaque élection a un point, sans année inventée', () => {
  const { points, retenir: phrase, limite } = q('participation')
  const serie = (nom: string) => points.filter((p) => p.serie === nom)
  expect(serie('Présidentielle').map((p) => [p.x, p.y])).toEqual([['2002', 72.1], ['2007', 84.7], ['2012', 79.5], ['2017', 77.8], ['2022', 73.7]])
  expect(serie('Municipales').map((p) => p.x)).toEqual(['2014', '2020', '2026'])
  expect(points.every((p) => p.y !== null)).toBe(true)
  expect(lisible(phrase)).toContain('73,7 % des inscrits ont voté au premier tour en 2022, contre 84,7 % en 2007, le record depuis 2002')
  expect(limite).toContain('2012')
})
test('un nouveau record se dit comme un record', () => {
  const pres = sources.scrutins.get('2022_pres_t1')!
  const avec = new Map(sources.scrutins).set('2027_pres_t1', { ...pres, annee: '2027', france: { ...pres.france, votants: pres.france.inscrits * 0.9 } })
  const suivantes = construireElections({ ...sources, scrutins: avec })
  expect(lisible(q('participation', suivantes).retenir)).toMatch(/90,0 % .* en 2027.*plus forte/)
  expect(q('departements', suivantes).periode.fin).toBe('2027')
})
test('la participation classe les 101 départements', () => {
  const { points, limite } = q('departements')
  expect([points[0], points.at(-1)]).toEqual([{ x: 'Gers', y: 80.8 }, { x: 'Guyane', y: 36.2 }])
  expect(points).toHaveLength(10)
  expect(limite).toContain('étranger')
  const sans = new Map(sources.scrutins)
  const pres = sans.get('2022_pres_t1')!
  sans.set('2022_pres_t1', { ...pres, communes: new Map([...pres.communes].filter(([c]) => !c.startsWith('48'))) })
  expect(() => construireElections({ ...sources, scrutins: sans })).toThrow(/Lozère/)
})
test('blancs et nuls ne sont séparés que quand la source le fait', () => {
  expect(q('blancs').points.map((p) => p.y)).toEqual([5.4, 4.2, 5.8, 11.5, 8.7])
  expect(lisible(q('blancs').retenir)).toMatch(/8,7 % .*6,4 % de blancs et 2,3 % de nuls/)
  const ancien = new Map([...sources.scrutins].filter(([k]) => !/(2017|2022)_pres_t2/.test(k)))
  expect(q('blancs', construireElections({ ...sources, scrutins: ancien })).retenir).not.toMatch(/de blancs et/)
})
test('des blancs séparés dans une partie des bureaux arrêtent la collecte, au lieu de disparaître', async () => {
  const melange = await compterVotes(suite(bureau('2027_pres_t2', '01001'), bureau('2027_pres_t2', '01002', { blancs: '' })))
  expect(() => construireElections({ ...sources, scrutins: new Map([...sources.scrutins, ...melange]) })).toThrow(/blancs.*2027/)
})
test('le nombre de listes couvre toutes les communes', () => {
  expect(q('listes').points.map((p) => [p.x, p.y])).toEqual([['1 liste', 30], ['2 listes', 40], ['3 listes', 10], ['4 listes', 10], ['5 listes ou plus', 10]])
  expect(q('listes').limite).toMatch(/1 000 habitants|petites communes/)
})
test('une égalité compte parmi les élections serrées', () => {
  expect(q('une-voix').points.map((p) => p.y)).toEqual([1, 2, 1, 1])
  expect(lisible(q('une-voix').retenir)).toContain('3 communes')
})
test('la part de femmes vient de la seule colonne « Code sexe »', async () => {
  expect(await partDesFemmes(suite({ 'Code sexe': 'F' }, { 'Code sexe': 'M' }, { 'Code sexe': 'M' }, { 'Code sexe': 'M' }))).toBe(25)
  await expect(partDesFemmes(suite({ 'Code sexe': '' }))).rejects.toThrow(/sexe/)
  expect(q('femmes').points.map((p) => p.x)).toEqual(['Conseils départementaux', 'Conseils régionaux', 'Conseils municipaux', 'Sénat', 'Assemblée nationale', 'Maires'])
})

const TETE = "Nom de l'élu;Prénom de l'élu;Code sexe;Date de naissance;Code de la catégorie socio-professionnelle;Libellé de la catégorie socio-professionnelle\n"
const maire = (naissance: string, code = '74', libelle = 'Ancien cadre') => `NOMINVENTÉ;Prénominventé;F;${naissance};${code};${libelle}\n`
test('l’âge se compte au jour du fichier', () => {
  const { ages, mediane } = compterMaires(TETE + maire('1996-11-21') + maire('1996-11-20') + maire('1940-01-01'), '2026-11-20')
  expect([ages.get('Moins de 30 ans'), ages.get('30 à 39 ans'), ages.get('80 ans ou plus')]).toEqual([1, 1, 1])
  expect(mediane).toBe(30)
  expect(() => compterMaires(TETE + maire('21/11/1996'), '2026-11-20')).toThrow(/naissance/)
})
test('un ancien métier compte comme retraité, et un métier inconnu arrête la collecte', () => {
  const { metiers } = compterMaires(TETE + maire('1950-01-01', '78', 'Ancien ouvrier') + maire('1950-01-01') + maire('1990-01-01', '84', 'Elève, étudiant') + maire('1990-01-01', '69', 'Ouvrier agricole'), '2026-11-20')
  expect(Object.fromEntries([...metiers].filter(([, n]) => n))).toEqual({ Retraités: 2, Ouvriers: 1, Autres: 1 })
  expect(() => compterMaires(TETE + maire('1990-01-01', '95', 'Métier nouveau'), '2026-11-20')).toThrow(/Métier nouveau/)
})
test('les maires de l’extrait sont tous comptés', () => {
  const total = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0)
  expect([maires.total, total(maires.ages), total(maires.metiers)]).toEqual([340, 340, 340])
  expect(q('metiers').points.reduce((s, p) => s + p.y!, 0)).toBeCloseTo(100, 0)
})
test('l’argent versé par un parti à un autre n’est pas compté deux fois', () => {
  const comptes = (...l: string[]) => compterRessources(['Nom_du_parti;Unite_monetaire;Exercice;Cotisations_des_adherents;Cotisations_des_elus;Aide_publique_1ere_fraction;Aide_publique_2nde_fraction;Dons_de_personne_physique;Contributions_financieres_de_partis_ou_groupements_politiques;Prestations_de_services_manifestations_et_colloques;Prestations_de_services_aux_candidats;Ventes_de_marchandises_productions_vendue_biens_et_services_production_stockee_et_production_immobilisee;Total_des_produits_I_+_III_+_V', ...l].join('\n'))
  const r = comptes('A;EUR;2024;10;-;1 000;0;5;200;0;0;0;1 300', 'B;XPF;2024;99;0;0;0;0;0;0;0;0;99')
  expect(r).toMatchObject({ annee: '2024', partis: 1, ecartes: 1, total: 1100 })
  expect(Object.fromEntries(r.ressources)).toEqual({ "Aide de l'État": 1000, Dons: 5, 'Cotisations des adhérents': 10, 'Versements des élus': 0, 'Ventes et services': 0, 'Autres recettes': 85 })
  expect(() => comptes('A;EUR;2024;x;0;0;0;0;0;0;0;0;1')).toThrow(/Cotisations_des_adherents/)
})
test('aucun nom ne sort de la collecte', () => {
  const nommes = compterMaires(TETE + maire('1990-01-01'), '2026-11-20')
  const tout = JSON.stringify([construireElections({ ...sources, maires: nommes }), [...nommes.ages], [...nommes.metiers], [...partis.ressources]])
  expect(tout).not.toMatch(/inventé|témoin/i)
})
test('trois chiffres clés datés', () => {
  const chiffres = chiffresCles('elections', questions)
  expect(chiffres.map((c) => lisible(c.valeur))).toEqual(['73,7 %', '30,0 %', '22,9 %'])
})
