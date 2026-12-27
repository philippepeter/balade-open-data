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
