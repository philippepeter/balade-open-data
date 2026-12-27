import { parse } from 'csv-parse/sync'

const lire = (csv: string) => parse(csv, { bom: true, columns: true, skip_empty_lines: true, delimiter: ';' }) as Record<string, string>[]
const colonne = (l: Record<string, string>, nom: string, quoi: string) => {
  if (l[nom] === undefined) throw new Error(`${quoi} : colonne ${nom} absente`)
  return l[nom]
}

/** Du plus jeune au plus âgé : borne haute, exclue, et nom de la tranche. */
const TRANCHES: [avant: number, nom: string][] = [
  [30, 'Moins de 30 ans'], [40, '30 à 39 ans'], [50, '40 à 49 ans'], [60, '50 à 59 ans'], [70, '60 à 69 ans'], [80, '70 à 79 ans'], [Infinity, '80 ans ou plus'],
]
/** Premier chiffre du code de l'Insee. */
const METIERS: Record<string, string> = {
  1: 'Agriculteurs', 2: "Artisans, commerçants, chefs d'entreprise", 3: 'Cadres et professions libérales', 4: 'Professions intermédiaires',
  5: 'Employés', 6: 'Ouvriers', 7: 'Retraités', 8: 'Autres',
}

export interface Maires {
  total: number
  ages: Map<string, number>
  mediane: number
  metiers: Map<string, number>
}

/** Le fichier contient des noms : seuls l'âge et le métier sont lus, puis aussitôt comptés. */
export function compterMaires(csv: string, auJour: string): Maires {
  const ages = new Map(TRANCHES.map(([, nom]) => [nom, 0]))
  const metiers = new Map(Object.values(METIERS).map((nom) => [nom, 0]))
  const tous: number[] = []
  for (const l of lire(csv)) {
    const naissance = colonne(l, 'Date de naissance', 'maires')
    if (!/^\d{4}-\d\d-\d\d$/.test(naissance)) throw new Error('maires : date de naissance illisible')
    const age = Number(auJour.slice(0, 4)) - Number(naissance.slice(0, 4)) - (auJour.slice(5) < naissance.slice(5) ? 1 : 0)
    const tranche = TRANCHES.find(([avant]) => age < avant)![1]
    const code = colonne(l, 'Code de la catégorie socio-professionnelle', 'maires')
    const metier = /^\d\d$/.test(code) ? METIERS[code[0]!] : undefined
    if (!metier) throw new Error(`maires : métier inconnu « ${l['Libellé de la catégorie socio-professionnelle']} » (${code})`)
    tous.push(age)
    ages.set(tranche, ages.get(tranche)! + 1)
    metiers.set(metier, metiers.get(metier)! + 1)
  }
  if (!tous.length) throw new Error('maires : fichier vide')
  tous.sort((a, b) => a - b)
  return { total: tous.length, ages, mediane: tous[Math.floor(tous.length / 2)]!, metiers }
}

export async function partDesFemmes(lignes: AsyncIterable<Record<string, string>>): Promise<number> {
  const n = { F: 0, M: 0 }
  for await (const l of lignes) {
    const sexe = l['Code sexe']
    if (sexe !== 'F' && sexe !== 'M') throw new Error(`élus : code sexe inconnu « ${sexe} »`)
    n[sexe]++
  }
  if (!n.F && !n.M) throw new Error('élus : fichier vide')
  return (100 * n.F) / (n.F + n.M)
}

const ENTRE_PARTIS = 'Contributions_financieres_de_partis_ou_groupements_politiques'
const TOTAL = 'Total_des_produits_I_+_III_+_V'
const RESSOURCES: Record<string, string[]> = {
  "Aide de l'État": ['Aide_publique_1ere_fraction', 'Aide_publique_2nde_fraction'],
  Dons: ['Dons_de_personne_physique'],
  'Cotisations des adhérents': ['Cotisations_des_adherents'],
  'Versements des élus': ['Cotisations_des_elus'],
  'Ventes et services': [
    'Prestations_de_services_manifestations_et_colloques', 'Prestations_de_services_aux_candidats',
    'Ventes_de_marchandises_productions_vendue_biens_et_services_production_stockee_et_production_immobilisee',
  ],
}

export interface Ressources {
  annee: string
  partis: number
  /** Comptes tenus dans une autre monnaie que l'euro. */
  ecartes: number
  /** Euros, sans l'argent donné par un parti à un autre. */
  total: number
  ressources: Map<string, number>
}

/** « 1 234,5 » ; un tiret veut dire zéro dans ces comptes. */
function montant(l: Record<string, string>, nom: string): number {
  const brut = colonne(l, nom, 'comptes des partis').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')
  const n = brut === '' || brut === '-' ? 0 : Number(brut)
  if (!Number.isFinite(n)) throw new Error(`comptes des partis : ${nom} illisible « ${brut} »`)
  return n
}

export function compterRessources(csv: string): Ressources {
  const lignes = lire(csv)
  const annees = new Set(lignes.map((l) => colonne(l, 'Exercice', 'comptes des partis')))
  if (annees.size !== 1) throw new Error(`comptes des partis : ${annees.size} années dans un même fichier`)
  const enEuros = lignes.filter((l) => colonne(l, 'Unite_monetaire', 'comptes des partis') === 'EUR')
  const somme = (nom: string) => enEuros.reduce((s, l) => s + montant(l, nom), 0)
  const total = somme(TOTAL) - somme(ENTRE_PARTIS)
  const ressources = new Map(Object.entries(RESSOURCES).map(([nom, colonnes]) => [nom, colonnes.reduce((s, c) => s + somme(c), 0)]))
  const autres = total - [...ressources.values()].reduce((s, v) => s + v, 0)
  if (autres < 0) throw new Error('comptes des partis : le détail dépasse le total')
  ressources.set('Autres recettes', autres)
  return { annee: [...annees][0]!, partis: enEuros.length, ecartes: lignes.length - enEuros.length, total, ressources }
}
