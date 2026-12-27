import type { CommunesSorties } from '../src/sorties.ts'
import { nomDepartement } from './organismes.ts'

export const COLONNES_EQUIPEMENTS = ['GEO', 'GEO_OBJECT', 'FACILITY_TYPE', 'BPE_MEASURE', 'TIME_PERIOD', 'OBS_VALUE']

export interface Equipements {
  annee: string
  /** Code de commune, puis type d'équipement de l'Insee. Une commune sans aucun équipement est absente. */
  communes: Map<string, Map<string, number>>
}

/** Le fichier détaille chaque équipement (douche, éclairage…) : une ligne par combinaison, à additionner. */
export async function compterEquipements(lignes: AsyncIterable<Record<string, string>>): Promise<Equipements> {
  const communes: Equipements['communes'] = new Map()
  const [somme, france] = [new Map<string, number>(), new Map<string, number>()]
  const ajouter = (compte: Map<string, number>, cle: string, n: number) => compte.set(cle, (compte.get(cle) ?? 0) + n)
  let annee = ''
  for await (const l of lignes) {
    if (l.BPE_MEASURE !== 'FACILITIES') continue
    const type = l.FACILITY_TYPE!
    const commune = l.GEO_OBJECT === 'COM'
    if (!commune && !(l.GEO_OBJECT === 'FRANCE' && l.GEO === 'F')) continue
    const n = Number(l.OBS_VALUE)
    if (l.OBS_VALUE === '' || !Number.isFinite(n)) throw new Error(`équipements : nombre illisible « ${l.OBS_VALUE} »`)
    annee = l.TIME_PERIOD!
    if (!commune) {
      ajouter(france, type, n)
      continue
    }
    const types = communes.get(l.GEO!) ?? new Map<string, number>()
    ajouter(types, type, n)
    ajouter(somme, type, n)
    communes.set(l.GEO!, types)
  }
  if (!france.size) throw new Error('équipements : total de la France absent')
  for (const [type, n] of france) if (somme.get(type) !== n) throw new Error(`équipements ${type} : ${somme.get(type) ?? 0} dans les communes, ${n} en France`)
  return { annee, communes }
}

/** Les communes d'aujourd'hui, et celles qu'elles ont absorbées. */
export interface Territoire {
  communes: { code: string; nom: string; codeDepartement: string }[]
  anciennes: { code: string; chefLieu: string }[]
}
/** Une notice sur cent peut porter un code qui n'existe plus nulle part. */
const PERDUS_MAX = 0.01
/** Les arrondissements de Paris, Marseille et Lyon. */
const ARRONDISSEMENTS: [motif: RegExp, commune: string][] = [[/^751(0[1-9]|1\d|20)$/, '75056'], [/^132(0[1-9]|1[0-6])$/, '13055'], [/^6938[1-9]$/, '69123']]

/** Un fichier par département : ce que l'on trouve dans chaque commune d'aujourd'hui. */
export function regrouperSorties({ annee, communes: equipements }: Equipements, monuments: Map<string, number>, { communes, anciennes }: Territoire): Record<string, CommunesSorties> {
  const fichiers: Record<string, CommunesSorties> = {}
  const fiches = new Map<string, CommunesSorties['communes'][string]>()
  for (const { code, nom, codeDepartement } of [...communes].sort((a, b) => a.code.localeCompare(b.code))) {
    const departement = nomDepartement(codeDepartement)
    // Saint-Martin, la Polynésie et les autres collectivités sont hors des départements.
    if (!departement) continue
    const fiche = { nom, lieux: {} }
    fiches.set(code, fiche)
    ;(fichiers[`sorties/${codeDepartement}`] ??= { departement, annee, communes: {} }).communes[code] = fiche
  }
  const nouvelles = new Map(anciennes.map((a) => [a.code, a.chefLieu]))
  const trouver = (code: string) => fiches.get(code) ?? fiches.get(ARRONDISSEMENTS.find(([motif]) => motif.test(code))?.[1] ?? nouvelles.get(code) ?? '')
  const repartir = <T>(source: Map<string, T>, quoi: string, combien: (v: T) => number, ajouter: (fiche: CommunesSorties['communes'][string], v: T) => void) => {
    let [total, perdus, exemple] = [0, 0, '']
    for (const [code, v] of source) {
      const fiche = trouver(code)
      total += combien(v)
      if (fiche) ajouter(fiche, v)
      else [perdus, exemple] = [perdus + combien(v), code]
    }
    if (perdus > PERDUS_MAX * total) throw new Error(`${quoi} : ${perdus} sur ${total} dans des communes inconnues, dont ${exemple}`)
  }
  repartir(equipements, 'équipements', () => 1, (fiche, types) => {
    for (const [type, n] of types) fiche.lieux[type] = (fiche.lieux[type] ?? 0) + n
  })
  repartir(monuments, 'monuments', (n) => n, (fiche, n) => { fiche.monuments = (fiche.monuments ?? 0) + n })
  return fichiers
}
