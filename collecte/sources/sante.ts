import { parse } from 'csv-parse/sync'
import { nombre } from '../../src/format.ts'
import type { Question } from '../../src/modele.ts'
import { jeuDrees, LICENCE_ETAT, pieceJointe } from '../drees.ts'
import { melodi, type Observation } from '../lecteurs.ts'
import { telechargerMedicaments, type Medicament } from '../medicaments.ts'
import type { Collecteur } from '../moteur.ts'
import { choisir, derniereAnnee, direProvisoire, exigerDepartements, jeuInsee, nomDepartement, parPeriode, POPULATION, provisoires } from '../organismes.ts'
import { arrondir, extremes, liste, maximum, minimum } from '../phrases.ts'

const COUPURE = 5
const FAMILLES = 10

const NOMS_MEDICAMENTS: Record<string, string> = {
  A02: "Acidité de l'estomac", A10: 'Diabète', A16: 'Maladies métaboliques rares', B01: 'Caillots de sang', B02: 'Hémophilie et saignements', B03: 'Anémie',
  C07: 'Bêtabloquants', C08: 'Tension artérielle', C09: 'Tension et cœur', C10: 'Cholestérol', D11: 'Eczéma et peau',
  G03: 'Hormones sexuelles', H01: 'Hormones de croissance', J01: 'Antibiotiques', J05: 'Antiviraux (VIH, hépatites…)', J07: 'Vaccins',
  L01: 'Cancers', L02: 'Hormones contre le cancer', L03: "Stimulants de l'immunité", L04: 'Maladies auto-immunes', M05: 'Os', N02: 'Douleur', N03: 'Épilepsie',
  N04: 'Parkinson', N05: 'Anxiété et psychoses', N06: 'Dépression', N07: 'Système nerveux (autres)', R03: 'Asthme et bronchite',
  R07: 'Mucoviscidose et respiration', S01: 'Yeux',
}

const MAL_DEFINIES = 'Symptômes et états morbides mal définis'
const NERVEUX = 'Maladies du système nerveux et des organes des sens'
const MENTAUX = 'Troubles mentaux et du comportement'
const VIOLENTES = 'Causes externes de morbidité et mortalité'
const AUTRES = 'Autres causes'
/** Les grands groupes seulement : le fichier donne aussi leurs sous-groupes. */
const GROUPES: Record<string, string> = {
  Tumeurs: 'Cancers et autres tumeurs',
  'Maladies de l’appareil circulatoire': 'Cœur et vaisseaux',
  [MAL_DEFINIES]: 'Cause inconnue ou mal définie',
  'Maladies de l’appareil respiratoire': 'Poumons et bronches',
  [VIOLENTES]: 'Accidents et suicides',
  [NERVEUX]: 'Système nerveux',
  'Maladies de l’appareil digestif': 'Appareil digestif',
  'Maladies endocriniennes, nutritionnelles et métaboliques': 'Diabète et métabolisme',
  [MENTAUX]: 'Troubles mentaux',
  'Maladies de l’appareil génito-urinaire': 'Reins, voies urinaires',
  'Maladies infectieuses et parasitaires': 'Infections',
  'COVID-19': 'Covid-19',
  'Maladies du système ostéo-articulaire, des muscles et du tissu conjonctif': AUTRES,
  'Maladies du sang et des organes hématopoïétiques et certains troubles du système immunitaire': AUTRES,
  'Maladies de la peau et du tissu cellulaire sous-cutané': AUTRES,
  'Malformations congénitales et anomalies chromosomiques': AUTRES,
  'Certaines affections dont l’origine se situe dans la période périnatale': AUTRES,
  'Complications de grossesse, accouchement et puerpéralité': AUTRES,
}

export interface Cause {
  annee: string
  cause: string
  deces: number
}
/** Femmes et hommes de tous âges, toutes années. */
export function lireCauses(csv: string): Cause[] {
  const lignes = parse(csv, { columns: true, skip_empty_lines: true, bom: true }) as Record<string, string>[]
  const causes = lignes
    .filter((l) => l.sexe === 'Tous sexes' && l.classe_age === 'Tous âges')
    .map((l) => ({ annee: l.annee_dc ?? '', cause: l.cause ?? '', deces: Number(l.effectifs || NaN) }))
  if (!causes.length) throw new Error('causes de décès : aucune ligne')
  return causes
}

function parGroupe(causes: Cause[]): { annee: string; total: number; groupes: { x: string; y: number }[] } {
  const annee = causes.reduce((a, c) => (c.annee > a ? c.annee : a), '')
  const deces = new Map(causes.filter((c) => c.annee === annee).map((c) => [c.cause, c.deces]))
  const lire = (cause: string) => {
    const n = deces.get(cause)
    if (n === undefined || !Number.isFinite(n)) throw new Error(`causes de décès ${annee} : « ${cause} » absent`)
    return n
  }
  const total = lire('Toutes causes')
  const sommes = new Map<string, number>()
  for (const [cause, groupe] of Object.entries(GROUPES)) sommes.set(groupe, (sommes.get(groupe) ?? 0) + lire(cause))
  const somme = [...sommes.values()].reduce((a, b) => a + b, 0)
  if (Math.abs(somme - total) > 0.005 * total) throw new Error(`causes de décès ${annee} : les groupes font ${somme} pour un total de ${total}`)
  const groupes = [...sommes]
    .map(([x, n]) => ({ x, y: arrondir((100 * n) / total, 1) }))
    .sort((a, b) => Number(a.x === AUTRES) - Number(b.x === AUTRES) || b.y - a.y)
  return { annee, total, groupes }
}

export function construireSante(esperance: Observation[], medecins: Observation[], population: Observation[], medicaments: Medicament[], anneeMedicaments: number, causes: Cause[]): Question[] {
  const commun = { theme: 'sante' as const }
  const [femmes, hommes] = ['F', 'M'].map((SEX) => parPeriode(choisir(esperance, { SEX }), 'espérance de vie')) as [{ x: string; y: number }[], { x: string; y: number }[]]
  if (femmes.map((p) => p.x).join() !== hommes.map((p) => p.x).join()) throw new Error('espérance de vie : femmes et hommes ne couvrent pas les mêmes années')
  const [f0, h0, f1, h1] = [femmes[0]!, hommes[0]!, femmes.at(-1)!, hommes.at(-1)!]

  const annee = derniereAnnee(medecins, 'médecins')
  const habitants = new Map(choisir(population, { TIME_PERIOD: annee }).map((o) => [o.dims.GEO!, o.y]))
  let [medecinsFrance, habitantsFrance] = [0, 0]
  const densites = choisir(medecins, { TIME_PERIOD: annee }).flatMap(({ dims, y }) => {
    const [x, h] = [nomDepartement(dims.GEO!.replace('DEP-', '')), habitants.get(dims.GEO!)]
    if (!x || y === null || !h) return []
    medecinsFrance += y
    habitantsFrance += h
    return [{ x, y: arrondir((100_000 * y) / h) }]
  })
  exigerDepartements(densites.map((d) => d.x), 'médecins')
  const [haut, bas] = [maximum(densites), minimum(densites)]

  const total = medicaments.reduce((s, m) => s + m.rembourse, 0)
  const familles = [...medicaments].sort((a, b) => b.rembourse - a.rembourse).slice(0, FAMILLES).map(({ code, rembourse }) => {
    const x = NOMS_MEDICAMENTS[code]
    if (!x) throw new Error(`médicaments : famille ${code} sans nom`)
    return { x, y: arrondir(rembourse / 1e9, 1) }
  })
  const [premiere, ...suivantes] = familles as [{ x: string; y: number }, ...{ x: string; y: number }[]]

  const deces = parGroupe(causes)
  const inconnue = deces.groupes.find((g) => g.x === GROUPES[MAL_DEFINIES])!
  const [une, deux] = deces.groupes.filter((g) => g !== inconnue) as [{ x: string; y: number }, { x: string; y: number }]

  return [
    {
      ...commun,
      id: 'sante-esperance',
      titre: "Jusqu'à quel âge vit-on ?",
      retenir: `En ${f1.x}, l'espérance de vie est de ${nombre(f1.y, 'ans', 1)} pour une femme et ${nombre(h1.y, 'ans', 1)} pour un homme. En ${f0.x}, c'était ${nombre(f0.y, 'ans', 1)} et ${nombre(h0.y, 'ans', 1)}.`,
      graphique: { type: 'courbe', unite: 'ans', axeX: 'Année', decimales: 1 },
      points: femmes.flatMap((p, i) => [{ ...p, serie: 'Femmes' }, { ...hommes[i]!, serie: 'Hommes' }]),
      source: jeuInsee('DS_DECES_MORTALITE_SERIES', 'décès et mortalité'),
      periode: { debut: f0.x, fin: f1.x },
      limite: `Âge moyen qu'atteindrait un bébé si les risques de mourir à chaque âge restaient ceux de l'année. France métropolitaine.${direProvisoire(provisoires(esperance))}`,
    },
    {
      ...commun,
      id: 'sante-medecins',
      titre: 'Où manque-t-on de médecins ?',
      retenir: `En ${annee}, la France compte ${nombre((100_000 * medecinsFrance) / habitantsFrance)} médecins généralistes pour 100 000 habitants. Cela va de ${nombre(bas.y)} (${bas.x}) à ${nombre(haut.y)} (${haut.x}).`,
      graphique: { type: 'barres', unite: '', mesure: 'Généralistes pour 100 000 habitants', axeX: 'Département', coupure: COUPURE, decimales: 0 },
      points: extremes(densites, COUPURE),
      source: jeuInsee('DS_BPE', 'base permanente des équipements'),
      autreSource: POPULATION,
      periode: { debut: annee, fin: annee },
      limite: `Les ${COUPURE} départements les mieux pourvus et les ${COUPURE} moins bien pourvus. Ce chiffre ne dit ni si ces médecins prennent de nouveaux patients, ni combien d'heures ils travaillent.${provisoires(choisir(population, { TIME_PERIOD: annee })).length ? ` La population de ${annee} est provisoire.` : ''}`,
    },
    {
      ...commun,
      id: 'sante-medicaments',
      titre: 'Quels médicaments pèsent le plus dans les dépenses ?',
      retenir: `En ${anneeMedicaments}, l'Assurance maladie a remboursé ${nombre(total / 1e9, 'Md€', 1)} de médicaments. La première famille : « ${premiere.x} », avec ${nombre(premiere.y, 'Md€', 1)}. Viennent ensuite ${liste(suivantes.slice(0, 2).map((s) => `« ${s.x} »`))}.`,
      graphique: { type: 'barres', unite: 'Md€', axeX: 'Famille de médicaments', decimales: 1 },
      points: familles,
      source: { nom: 'Assurance maladie, Open Medic', url: 'https://www.data.gouv.fr/datasets/566e964188ee3875beaf0bf5', licence: LICENCE_ETAT },
      periode: { debut: String(anneeMedicaments), fin: String(anneeMedicaments) },
      limite: "Médicaments remboursés et délivrés en pharmacie de ville, pas ceux donnés à l'hôpital. Les laboratoires reversent ensuite des remises à l'Assurance maladie, qui ne sont pas déduites ici. Les honoraires des pharmaciens ne sont pas comptés. Le montant dépend du prix autant que du nombre de malades.",
    },
    {
      ...commun,
      id: 'sante-deces',
      titre: 'De quoi meurt-on en France ?',
      retenir: `En ${deces.annee}, ${nombre(deces.total)} personnes résidant en France sont mortes. Les deux premières causes : « ${une.x} » (${nombre(une.y, '%', 1)} des décès) et « ${deux.x} » (${nombre(deux.y, '%', 1)}).`,
      graphique: { type: 'barres', unite: '%', axeX: 'Cause', decimales: 1 },
      points: deces.groupes,
      source: jeuDrees('causes-de-deces', 'causes de décès'),
      periode: { debut: deces.annee, fin: deces.annee },
      limite: `Cause principale notée sur le certificat de décès. Dans ${nombre(inconnue.y, '%', 1)} des cas, elle est inconnue ou mal définie. « ${GROUPES[NERVEUX]} » comprend la maladie d'Alzheimer, « ${GROUPES[MENTAUX]} » les autres démences, « ${GROUPES[VIOLENTES]} » toutes les morts violentes. Ces chiffres ne disent rien du risque de chacun, qui dépend beaucoup de l'âge.`,
    },
  ]
}

export const sante: Collecteur = {
  nom: 'sante',
  async collecter() {
    const [esperance, { annee: anneeMedicaments, medicaments }, causes] = await Promise.all([
      melodi('DS_DECES_MORTALITE_SERIES', { FREQ: 'A', GEO: 'FRANCE-FM', EC_MEASURE: 'LEXPEC', AGE: 'Y0', SEX: ['F', 'M'] }),
      telechargerMedicaments(),
      pieceJointe('causes-de-deces', /^ensemble_tableaux_(\d{4})_csv$/, 'causes de décès').then((r) => r.text()),
    ])
    const medecins = await melodi('DS_BPE', { GEO: 'DEP', FACILITY_TYPE: 'D265', BPE_MEASURE: 'FACILITIES' })
    const population = await melodi('DS_ESTIMATION_POPULATION', { GEO: 'DEP', EP_MEASURE: 'POP_JAN_1ST', SEX: '_T', AGE: '_T', TIME_PERIOD: derniereAnnee(medecins, 'médecins') })
    return { questions: construireSante(esperance, medecins, population, medicaments, anneeMedicaments, lireCauses(causes)) }
  },
}
