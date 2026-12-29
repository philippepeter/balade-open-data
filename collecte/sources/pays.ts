import { parse } from 'csv-parse/sync'
import { lireNombre } from '../../src/format.ts'
import type { Indicateur, Source } from '../../src/modele.ts'
import { telecharger, type Collecteur } from '../moteur.ts'

type Valeurs = Indicateur['valeurs']
type Fiche = Omit<Indicateur, 'valeurs'>
type Origine = { type: 'banque-mondiale'; code: string } | { type: 'fmi' } | { type: 'owid' }

const DEBUT = 1990

/** Chaque organisme a ses codes pour quelques territoires. */
const CODES: Record<string, string> = { UVK: 'XKX', OWID_KOS: 'XKX', WBG: 'PSE' }
const normaliser = (code: string) => CODES[code] ?? code

const banqueMondiale = (code: string, origine: string): Source => ({
  nom: `Banque mondiale (${origine})`,
  url: `https://data.worldbank.org/indicator/${code}?locale=fr`,
  licence: 'CC BY 4.0',
})

type Description = [id: string, code: string, origine: string, titre: string, unite: string, definition: string]
const bm = (domaine: string, liste: Description[]): (Fiche & { origine: Origine })[] =>
  liste.map(([id, code, origine, titre, unite, definition]) => ({
    id,
    titre,
    domaine,
    unite,
    definition,
    source: banqueMondiale(code, origine),
    origine: { type: 'banque-mondiale', code },
  }))

const CATALOGUE: (Fiche & { origine: Origine })[] = [
  ...bm('Économie', [
    ['pib-habitant', 'NY.GDP.PCAP.PP.KD', 'Programme de comparaison internationale', 'PIB par habitant', '$ internationaux', "Richesse produite par habitant, corrigée de l'inflation et des différences de prix entre pays (dollars de 2021)."],
    ['croissance', 'NY.GDP.MKTP.KD.ZG', 'comptes nationaux', 'Croissance économique', '%', "Variation du PIB sur un an, corrigée de l'inflation."],
    ['inflation', 'FP.CPI.TOTL.ZG', 'FMI', 'Inflation', '%', 'Hausse des prix à la consommation sur un an.'],
    ['chomage', 'SL.UEM.TOTL.ZS', 'OIT', 'Chômage', '%', "Part de la population active sans emploi et qui en cherche un, estimée par l'OIT."],
    ['transferts', 'BX.TRF.PWKR.DT.GD.ZS', 'balances des paiements et estimations', "Argent reçu de l'étranger", '% du PIB', "Argent envoyé par des proches installés dans un autre pays et salaires des travailleurs frontaliers ou saisonniers, rapportés à la richesse du pays qui les reçoit."],
  ]),
  {
    id: 'dette',
    titre: 'Dette publique',
    domaine: 'Économie',
    unite: '% du PIB',
    definition: "Dette brute de l'ensemble des administrations publiques, rapportée à la richesse produite en un an. Le montant est calculé : cette part, appliquée au PIB en dollars de l'année. Il varie donc aussi avec le cours du dollar. Les dernières années peuvent être des estimations.",
    source: { nom: "FMI, Perspectives de l'économie mondiale", url: 'https://www.imf.org/external/datamapper/GGXWDG_NGDP', licence: 'Conditions du FMI : réutilisation non commerciale avec mention de la source' },
    origine: { type: 'fmi' },
  },
  ...bm('Population et santé', [
    ['population', 'SP.POP.TOTL', 'Nations unies', 'Population', 'habitants', "Nombre d'habitants au milieu de l'année."],
    ['plus-65-ans', 'SP.POP.65UP.TO.ZS', 'Nations unies', 'Part des 65 ans et plus', '%', 'Part de la population âgée de 65 ans ou plus.'],
    ['immigres', 'SM.POP.TOTL.ZS', 'Nations unies', 'Habitants nés dans un autre pays', '% de la population', "Part des habitants nés dans un autre pays que celui où ils vivent. Quelques pays comptent plutôt les personnes de nationalité étrangère. Estimations."],
    ['fecondite', 'SP.DYN.TFRT.IN', 'Nations unies', 'Fécondité', 'enfants par femme', "Nombre d'enfants qu'aurait une femme au cours de sa vie si les taux de l'année se maintenaient."],
    ['esperance-vie', 'SP.DYN.LE00.IN', 'Nations unies', 'Espérance de vie', 'ans', "Durée de vie moyenne d'un nouveau-né si la mortalité de l'année se maintenait."],
    ['sante', 'SH.XPD.CHEX.GD.ZS', 'OMS', 'Dépenses de santé', '% du PIB', 'Dépenses de santé publiques et privées, rapportées à la richesse produite.'],
  ]),
  ...bm('Société', [
    ['inegalites', 'SI.POV.GINI', 'Plateforme pauvreté et inégalités', 'Inégalités', 'indice de Gini', "De 0 (tout le monde a le même niveau de vie) à 100 (une personne a tout). Selon les pays, l'enquête mesure le revenu ou la consommation."],
    ['education', 'SE.XPD.TOTL.GD.ZS', 'UNESCO', "Dépenses d'éducation", '% du PIB', "Dépenses publiques d'éducation, rapportées à la richesse produite."],
    ['femmes-parlement', 'SG.GEN.PARL.ZS', 'Union interparlementaire', 'Femmes au Parlement', '%', 'Part des sièges occupés par des femmes à la chambre basse ou unique du Parlement.'],
    ['homicides', 'VC.IHR.PSRC.P5', "Office des Nations unies contre la drogue et le crime", 'Homicides', 'pour 100 000 habitants', "Personnes tuées volontairement par quelqu'un d'autre, hors guerres, pour 100 000 habitants. Chaque pays compte à sa façon."],
    ['defense', 'MS.MIL.XPND.GD.ZS', "Institut international de recherche sur la paix de Stockholm", 'Dépenses militaires', '% du PIB', 'Dépenses pour les armées, pensions des militaires comprises, rapportées à la richesse produite.'],
    ['recherche', 'GB.XPD.RSDV.GD.ZS', 'UNESCO', 'Dépenses de recherche', '% du PIB', 'Dépenses publiques et privées de recherche et développement, rapportées à la richesse produite.'],
  ]),
  ...bm('Planète et numérique', [
    ['co2-habitant', 'EN.GHG.CO2.PC.CE.AR5', 'EDGAR, Commission européenne', 'CO₂ par habitant', 'tonnes', "CO₂ émis dans le pays, par habitant. Les produits importés et l'usage des sols ne sont pas comptés."],
    ['renouvelables', 'EG.FEC.RNEW.ZS', "Agence internationale de l'énergie", 'Énergies renouvelables', '%', "Part des renouvelables dans toute l'énergie consommée, pas seulement l'électricité. Le bois de chauffe est compté."],
    ['forets', 'AG.LND.FRST.ZS', 'FAO', 'Forêts', '% du territoire', 'Part des terres couvertes de forêts.'],
    ['internet', 'IT.NET.USER.ZS', 'Union internationale des télécommunications', 'Accès à internet', '%', 'Part des habitants ayant utilisé internet au cours des trois derniers mois.'],
  ]),
  {
    id: 'co2-electricite',
    titre: "CO₂ de l'électricité",
    domaine: 'Planète et numérique',
    unite: 'g/kWh',
    definition: "Gaz à effet de serre émis pour produire un kilowattheure d'électricité, sur l'ensemble du cycle de vie.",
    source: { nom: 'Ember, via Our World in Data', url: 'https://ourworldindata.org/grapher/carbon-intensity-electricity', licence: 'CC BY 4.0' },
    origine: { type: 'owid' },
  },
]

export const INDICATEURS: Fiche[] = CATALOGUE.map(({ origine: _, ...fiche }) => fiche)

type ReponsePays = [unknown, { id: string; region: { value: string } }[]]
export function codesPays([, liste]: ReponsePays): Set<string> {
  return new Set(liste.filter((p) => p.region.value !== 'Aggregates').map((p) => p.id))
}

function ranger(lignes: { code: string; annee: number; valeur: number | null }[], codes: Set<string>): Valeurs {
  const valeurs: Valeurs = {}
  for (const l of lignes) {
    const code = normaliser(l.code)
    if (l.valeur === null || l.annee < DEBUT || !codes.has(code)) continue
    ;(valeurs[code] ??= []).push([l.annee, Number(l.valeur.toPrecision(6))])
  }
  for (const s of Object.values(valeurs)) s.sort(([a], [b]) => a - b)
  return valeurs
}

type ReponseBm = [{ pages: number }, { countryiso3code: string; date: string; value: number | null }[] | null]
export function lireBanqueMondiale([, lignes]: ReponseBm, codes: Set<string>): Valeurs {
  return ranger((lignes ?? []).map((l) => ({ code: l.countryiso3code, annee: Number(l.date), valeur: l.value })), codes)
}

const DETTE = 'GGXWDG_NGDP'
const PIB = 'NGDPD'
type ReponseFmi = { values: Record<string, Record<string, Record<string, number>>> }
export function lireFmi(json: ReponseFmi, codes: Set<string>, anneeCourante: number, serie = DETTE): Valeurs {
  const pays = json.values[serie]
  if (!pays) throw new Error(`FMI : série ${serie} absente`)
  const lignes = Object.entries(pays).flatMap(([code, annees]) =>
    Object.entries(annees).map(([annee, valeur]) => ({ code, annee: Number(annee), valeur })),
  )
  return ranger(lignes.filter((l) => l.annee < anneeCourante), codes)
}

/** La dette en milliards de dollars : sa part, appliquée au PIB de la même année. */
export function lireMontants(parts: Valeurs, pib: Valeurs): Valeurs {
  const montants = Object.fromEntries(Object.entries(parts).flatMap(([code, serie]) => {
    const richesse = new Map(pib[code])
    const connus = serie.flatMap(([annee, part]): Valeurs[string] => (richesse.has(annee) ? [[annee, Number(((part * richesse.get(annee)!) / 100).toPrecision(4))]] : []))
    return connus.length ? [[code, connus]] : []
  }))
  if (!montants.FRA) throw new Error('dette : aucun montant pour la France')
  return montants
}

export function lireOwid(csv: string, codes: Set<string>): Valeurs {
  const lignes = parse(csv, { columns: true }) as Record<'Code' | 'Year' | 'Carbon intensity', string>[]
  return ranger(lignes.map((l) => ({ code: l.Code, annee: Number(l.Year), valeur: lireNombre(l['Carbon intensity']) })), codes)
}

const BM = 'https://api.worldbank.org/v2/country'
const json = async <T>(url: string) => (await (await telecharger(url)).json()) as T

type Mesures = Pick<Indicateur, 'valeurs' | 'montants'>
async function telechargerDette(codes: Set<string>, annee: number): Promise<Mesures> {
  const [valeurs, pib] = await Promise.all([DETTE, PIB].map(async (serie) => lireFmi(await json(`https://www.imf.org/external/datamapper/api/v1/${serie}`), codes, annee, serie))) as [Valeurs, Valeurs]
  return { valeurs, montants: lireMontants(valeurs, pib) }
}

async function telechargerMesures(origine: Origine, codes: Set<string>, annee: number): Promise<Mesures> {
  return origine.type === 'fmi' ? telechargerDette(codes, annee) : { valeurs: await telechargerValeurs(origine, codes, annee) }
}

async function telechargerValeurs(origine: Exclude<Origine, { type: 'fmi' }>, codes: Set<string>, annee: number): Promise<Valeurs> {
  if (origine.type === 'owid') {
    const reponse = await telecharger('https://ourworldindata.org/grapher/carbon-intensity-electricity.csv')
    return lireOwid(await reponse.text(), codes)
  }
  const reponse = await json<ReponseBm>(`${BM}/all/indicator/${origine.code}?format=json&per_page=20000&date=${DEBUT}:${annee}`)
  if (!reponse[1]) throw new Error(`réponse inattendue pour ${origine.code}`)
  if (reponse[0].pages > 1) throw new Error(`${origine.code} : réponse incomplète`)
  return lireBanqueMondiale(reponse, codes)
}

/** Un collecteur par organisme : la panne de l'un ne fige pas les données des autres. */
function collecteur(nom: string, type: Origine['type']): Collecteur {
  return {
    nom,
    async collecter() {
      const codes = codesPays(await json<ReponsePays>(`${BM}?format=json&per_page=400`))
      const annee = new Date().getFullYear()
      const fiches = CATALOGUE.filter((f) => f.origine.type === type)
      const indicateurs: Indicateur[] = []
      for (let i = 0; i < fiches.length; i += 5) {
        const lot = fiches.slice(i, i + 5).map(async ({ origine, ...fiche }) => ({ ...fiche, ...(await telechargerMesures(origine, codes, annee)) }))
        indicateurs.push(...(await Promise.all(lot)))
      }
      return { indicateurs }
    },
  }
}

export const COLLECTEURS_PAYS = [collecteur('pays', 'banque-mondiale'), collecteur('dette', 'fmi'), collecteur('electricite', 'owid')]
