import { lirePeriode, nombre } from '../../src/format.ts'
import type { Question } from '../../src/modele.ts'
import { CATNAT, telechargerCatastrophes, TEMPETES, type Reconnaissances } from '../catastrophes.ts'
import { fichiersCommunes } from '../communes.ts'
import { ecolab, jeuDatagouv, jeuEcolab, REVUE } from '../datagouv.ts'
import { eurostat, texte, valeur, type Ligne, type Observation } from '../lecteurs.ts'
import type { Collecteur } from '../moteur.ts'
import { choisir, exigerDepartements, jeuEurostat, nomDepartement } from '../organismes.ts'
import { arrondir, direEcart, liste, maximum } from '../phrases.ts'

const AIR = '6af2797dd30fe9ddb6cbd68c'
const CHALEUR = '6b22b0b8aadc54c8ad722d7c'
const RADON = '6adffb69047a1040af6990ee'
const OUTRE_MER = ['971', '972', '973', '974', '976']

const AZOTE = "Dioxyde d'azote"
/** La série saute entre 2015 et 2016 dans presque tous les départements. */
const RUPTURE_AZOTE = '2016'
const POLLUANTS = [['NO2', AZOTE], ['PM10', 'Particules PM10'], ['PM2.5', 'Particules fines PM2,5'], ['O3', 'Ozone']] as const
/** Moyenne annuelle conseillée par l'Organisation mondiale de la santé depuis 2021, en µg/m³. */
const SEUIL_OMS = 5

/** Les engins agricoles et les serres vont avec l'agriculture ; les fuites de gaz et de pétrole, avec l'énergie. */
const SECTEURS: Record<string, string[]> = {
  Transports: ['CRF1A3'],
  Agriculture: ['CRF3', 'CRF1A4C'],
  Industrie: ['CRF1A2', 'CRF2'],
  Bâtiments: ['CRF1A4A', 'CRF1A4B'],
  "Production d'énergie": ['CRF1A1', 'CRF1B'],
}
const DECHETS_GAZ = 'CRF5'
const TOTAL_GAZ = 'TOTX4_MEMO'

const DESTINATIONS = [['RCY', 'Recyclage et compost'], ['DSP_I_RCV_E', 'Incinération'], ['DSP_L_OTH', 'Décharge']] as const

/** Lit une valeur obligatoire d'un tableau d'Eurostat. */
function lecteur(observations: Observation[], dim: string, quoi: string) {
  const valeurs = new Map(observations.map((o) => [`${o.dims[dim]} ${o.dims.time}`, o.y]))
  return (code: string, annee: string): number => {
    const y = valeurs.get(`${code} ${annee}`)
    if (y === undefined || y === null) throw new Error(`${quoi} ${annee} : ${code} absent`)
    return y
  }
}
const anneesDe = (observations: Observation[]) => [...new Set(observations.filter((o) => o.y !== null).map((o) => o.dims.time!))].sort()

export function construireRisques({ communes, jusqua }: Reconnaissances, air: Ligne[], chaleur: Ligne[], gaz: Observation[], dechets: Observation[]): Question[] {
  const commun = { theme: 'risques' as const }

  const totaux = new Map<string, number>()
  for (const { types } of communes.values()) for (const [type, n] of Object.entries(types)) totaux.set(type, (totaux.get(type) ?? 0) + n)
  const tempetes = TEMPETES.map(({ type, nom }) => {
    const n = totaux.get(type)
    if (!n) throw new Error(`catastrophes naturelles : ${type} absente`)
    return `${nom} (${nombre(n)} communes)`
  })
  const catastrophes = [...totaux].filter(([type]) => type !== 'Autre' && !TEMPETES.some((t) => t.type === type)).map(([x, y]) => ({ x, y })).sort((a, b) => b.y - a.y)
  const [c1, c2] = catastrophes as [{ x: string; y: number }, { x: string; y: number }]

  const anneesAir = [...new Set(air.map((l) => texte(l, 'annee')))].sort()
  const mesurer = (polluant: string, annee: string) => {
    const lignes = air.filter((l) => l.polluant === polluant && l.annee === annee && valeur(l, 'valeur') !== null)
    exigerDepartements(lignes.map((l) => nomDepartement(texte(l, 'code')) ?? ''), `air ${polluant} ${annee}`, OUTRE_MER)
    return lignes.map((l) => valeur(l, 'valeur')!)
  }
  const moyenne = (v: number[]) => v.reduce((s, y) => s + y, 0) / v.length
  const [a0, a1] = [anneesAir[0]!, anneesAir.at(-1)!]
  const pollution = POLLUANTS.map(([code, serie]) => ({ serie, points: anneesAir.map((x) => ({ x, y: moyenne(mesurer(code, x)), serie })) }))
  const variation = (points: { x: string; y: number }[], depuis = a0) => Math.round(100 * (points.at(-1)!.y / points.find((p) => p.x === depuis)!.y - 1))
  const evolutions = pollution.filter(({ serie }) => serie !== AZOTE).map(({ serie, points }) => {
    const ecart = variation(points)
    return `${serie.charAt(0).toLowerCase()}${serie.slice(1)} (${ecart < 0 ? '−' : '+'}${nombre(Math.abs(ecart), '%')})`
  })
  const azote = variation(pollution.find(({ serie }) => serie === AZOTE)!.points, RUPTURE_AZOTE)
  const fines = mesurer('PM2.5', a1)

  const anneesChaleur = [...new Set(chaleur.map((l) => texte(l, 'annee')))].sort()
  const deces = (annee: string, age: string) => {
    const lignes = chaleur.filter((l) => l.annee === annee && l.classe_age_deces_chaleur === age && l.type_periode === 'surveillance')
    exigerDepartements(lignes.map((l) => nomDepartement(texte(l, 'code')) ?? ''), `chaleur ${annee}`, OUTRE_MER)
    return lignes.reduce((s, l) => s + (valeur(l, 'valeur') ?? 0), 0)
  }
  const etes = anneesChaleur.map((x) => ({ x, y: deces(x, 'Tous Ages') }))
  const [ete, pire] = [etes.at(-1)!, maximum(etes)]
  const ages = (100 * deces(ete.x, 'Plus de 75 ans')) / ete.y
  const environ = (y: number) => `environ ${nombre(100 * Math.round(y / 100))}`

  const anneesGaz = anneesDe(gaz)
  const lireGaz = lecteur(gaz, 'src_crf', 'gaz à effet de serre')
  const secteurs = Object.entries(SECTEURS).map(([serie, codes]) => ({ serie, points: anneesGaz.map((x) => ({ x, y: codes.reduce((s, c) => s + lireGaz(c, x), 0), serie })) }))
  for (const [i, annee] of anneesGaz.entries()) {
    const [somme, total] = [secteurs.reduce((s, { points }) => s + points[i]!.y, lireGaz(DECHETS_GAZ, annee)), lireGaz(TOTAL_GAZ, annee)]
    if (Math.abs(somme / total - 1) > 0.02) throw new Error(`gaz à effet de serre ${annee} : les secteurs ne retrouvent pas le total`)
  }
  const [g0, g1] = [anneesGaz[0]!, anneesGaz.at(-1)!]
  const premierSecteur = maximum(secteurs.map(({ serie, points }) => ({ serie, avant: points[0]!.y, y: points.at(-1)!.y })))

  const anneesDechets = anneesDe(choisir(dechets, { wst_oper: 'GEN' }))
  const lireDechets = lecteur(dechets, 'wst_oper', 'déchets')
  const [d0, d1] = [anneesDechets[0]!, anneesDechets.at(-1)!]
  const destinations = DESTINATIONS.map(([code, serie]) => ({ serie, avant: lireDechets(code, d0), apres: lireDechets(code, d1), points: anneesDechets.map((x) => ({ x, y: lireDechets(code, x), serie })) }))
  const verbe = { 'Recyclage et compost': 'recyclés ou compostés', Incinération: 'incinérés', Décharge: 'mis en décharge' }

  return [
    {
      ...commun,
      id: 'risques-catastrophes',
      titre: 'Quelles catastrophes touchent nos communes ?',
      retenir: `Depuis 1982, les deux causes les plus fréquentes de reconnaissance en catastrophe naturelle sont « ${c1.x.toLowerCase()} » (${nombre(c1.y)} fois) et « ${c2.x.toLowerCase()} » (${nombre(c2.y)} fois). Deux tempêtes hors norme sont comptées à part : ${liste(tempetes)}.`,
      graphique: { type: 'barres', unite: '', mesure: 'Reconnaissances, commune par commune', axeX: 'Catastrophe', decimales: 0 },
      points: catastrophes,
      source: jeuDatagouv(CATNAT, 'Ministère de la Transition écologique, arrêtés de catastrophe naturelle (base Gaspar)'),
      periode: { debut: '1982', fin: jusqua },
      limite: `Une inondation qui touche dix communes compte dix fois, et un même événement peut avoir plusieurs causes, comme une inondation avec un mouvement de terrain. Un arrêté permet d'être indemnisé : il ne mesure pas la gravité. « Cyclone ou tempête » date surtout des années 1980 : depuis 1990, l'assurance habituelle couvre les dégâts du vent en métropole. Les derniers arrêtés du fichier datent de ${lirePeriode(jusqua)}.`,
    },
    {
      ...commun,
      id: 'risques-air',
      titre: "L'air est-il plus propre qu'avant ?",
      retenir: `Entre ${a0} et ${a1} : ${liste(evolutions)}. Le dioxyde d'azote a ${azote < 0 ? 'baissé' : 'augmenté'} de ${nombre(Math.abs(azote), '%')} depuis ${RUPTURE_AZOTE}. En ${a1}, les particules fines dépassent encore la moyenne conseillée par l'OMS (${SEUIL_OMS} µg/m³) dans ${fines.filter((y) => y > SEUIL_OMS).length} départements sur ${fines.length}.`,
      graphique: { type: 'courbe', unite: 'µg/m³', mesure: 'Moyenne des départements', axeX: 'Année', decimales: 1 },
      points: pollution.flatMap(({ points }) => points.map((p) => ({ ...p, y: arrondir(p.y, 1) }))),
      source: jeuEcolab(AIR, "concentration de polluants dans l'air, d'après l'Ineris"),
      periode: { debut: a0, fin: a1 },
      limite: "Pollution de fond, en France métropolitaine : près d'une route à fort trafic, l'air est plus chargé. Mesures des stations complétées par un modèle. Chaque département pèse autant, quelle que soit sa population. Le dioxyde d'azote chute d'un coup entre 2015 et 2016, sans doute à cause d'un changement de calcul : mieux vaut ne pas comparer avant et après. L'ozone se forme au soleil à partir d'autres polluants." + REVUE,
    },
    {
      ...commun,
      id: 'risques-chaleur',
      titre: 'Combien de décès sont dus à la chaleur chaque été ?',
      retenir: `À l'été ${ete.x}, ${environ(ete.y)} décès sont attribués à la chaleur, dont ${nombre(ages, '%')} chez les 75 ans et plus. Depuis ${etes[0]!.x}, le nombre le plus élevé est celui de ${pire.x} (${environ(pire.y)}).`,
      graphique: { type: 'barres', unite: '', mesure: 'Décès attribués à la chaleur, de juin à mi-septembre', axeX: 'Année', decimales: 0 },
      points: etes,
      source: jeuEcolab(CHALEUR, "décès attribuables à la chaleur, d'après Santé publique France"),
      periode: { debut: etes[0]!.x, fin: ete.x },
      limite: "France métropolitaine, du 1er juin au 15 septembre, pendant les canicules et en dehors. C'est une estimation statistique, avec une marge d'erreur : la chaleur est rarement inscrite comme cause de décès, car elle aggrave surtout des maladies. La série commence après l'été 2003." + REVUE,
    },
    {
      ...commun,
      id: 'risques-gaz',
      titre: "D'où viennent nos gaz à effet de serre ?",
      retenir: `En ${g1}, la France a émis ${nombre(lireGaz(TOTAL_GAZ, g1), 'millions', 0)} de tonnes, ${direEcart(lireGaz(TOTAL_GAZ, g0), lireGaz(TOTAL_GAZ, g1), g0)}. Premier secteur : « ${premierSecteur.serie.toLowerCase()} », ${nombre((100 * premierSecteur.y) / lireGaz(TOTAL_GAZ, g1), '%')} du total et ${direEcart(premierSecteur.avant, premierSecteur.y, g0)}.`,
      graphique: { type: 'courbe', unite: 'Mt', mesure: "Millions de tonnes d'équivalent CO₂", axeX: 'Année', decimales: 1 },
      points: secteurs.flatMap(({ points }) => points.map((p) => ({ ...p, y: arrondir(p.y, 1) }))),
      source: jeuEurostat('env_air_gge', 'émissions de gaz à effet de serre'),
      periode: { debut: g0, fin: g1 },
      limite: `Gaz émis en France, sans ceux des produits que nous importons, ni des avions et des bateaux internationaux. Le CO₂ que captent les forêts n'est pas retiré. Les déchets (${nombre((100 * lireGaz(DECHETS_GAZ, g1)) / lireGaz(TOTAL_GAZ, g1), '%')} du total) ne sont pas tracés. L'électricité et le chauffage urbain comptent dans la production d'énergie.`,
    },
    {
      ...commun,
      id: 'risques-dechets',
      titre: 'Que deviennent nos poubelles ?',
      retenir: `En ${d1}, chaque habitant a produit en moyenne ${nombre(lireDechets('GEN', d1), 'kg')} de déchets : ${liste(destinations.map((d) => `${nombre(d.apres, 'kg')} ${verbe[d.serie]}`))}. En ${d0}, ${nombre(destinations[0]!.avant, 'kg')} étaient recyclés ou compostés et ${nombre(destinations[2]!.avant, 'kg')} mis en décharge.`,
      graphique: { type: 'courbe', unite: 'kg', mesure: 'Déchets par habitant et par an', axeX: 'Année', decimales: 0 },
      points: destinations.flatMap(({ points }) => points),
      source: jeuEurostat('env_wasmun', 'déchets municipaux'),
      periode: { debut: d0, fin: d1 },
      limite: "Déchets des ménages et des petits commerces, apports en déchèterie compris ; pas ceux des usines ni des chantiers. Déchets produits et déchets traités sont comptés séparément : les trois parts ne tombent pas exactement sur le total. La méthode a changé en 2024 : cette année se compare avec prudence aux précédentes. Presque toute l'incinération produit de la chaleur ou de l'électricité. Une partie de ce qui est trié ne peut pas être recyclée.",
    },
  ]
}

export const risques: Collecteur = {
  nom: 'risques',
  async collecter() {
    const [reconnaissances, air, chaleur, gaz, dechets, radon] = await Promise.all([
      telechargerCatastrophes(),
      ecolab(AIR, 'departement', ['polluant', 'valeur'], "qualité de l'air"),
      ecolab(CHALEUR, 'departement', ['classe_age_deces_chaleur', 'type_periode', 'valeur'], 'décès dus à la chaleur'),
      eurostat('statistics', 'env_air_gge', { geo: 'FR', unit: 'MIO_T', airpol: 'GHG', src_crf: [TOTAL_GAZ, DECHETS_GAZ, ...Object.values(SECTEURS).flat()] }),
      eurostat('statistics', 'env_wasmun', { geo: 'FR', unit: 'KG_HAB', wst_oper: ['GEN', ...DESTINATIONS.map(([code]) => code)] }),
      ecolab(RADON, 'commune', ['classe_potentiel_radon'], 'radon'),
    ])
    return { questions: construireRisques(reconnaissances, air, chaleur, gaz, dechets), documents: fichiersCommunes(reconnaissances, radon) }
  },
}
