import { lireLignes, ministere, valeur } from './lecteurs.ts'
import { redemander, telecharger } from './moteur.ts'

/** Un nombre d'enregistrements par valeur ; la clé vide réunit ceux qui n'en ont pas. */
export function lireComptes(reponse: unknown, par: string, quoi: string): Map<string, number> {
  const comptes = new Map<string, number>()
  for (const l of lireLignes(reponse, [par, 'n'], quoi)) {
    const cle = l[par] === null ? '' : String(l[par])
    comptes.set(cle, (comptes.get(cle) ?? 0) + (valeur(l, 'n') ?? 0))
  }
  return comptes
}

interface Options {
  par: string
  ou?: string
  /** Un enregistrement peut avoir plusieurs valeurs : la somme dépasse alors le nombre d'enregistrements. */
  plusieurs?: boolean
}
/** Le portail compte à notre place. On vérifie que rien n'a été coupé en chemin. */
export async function compter(hote: string, jeu: string, { par, ou, plusieurs = false }: Options): Promise<Map<string, number>> {
  const filtre = new URLSearchParams({ limit: '1', ...(ou && { where: ou }) })
  const demander = () => Promise.all([
    // Un champ calculé, comme une année, porte son propre nom : le demander en plus le vide.
    ministere(hote, jeu, { select: /\(/.test(par) ? 'count(*) as n' : `${par}, count(*) as n`, group_by: par, ...(ou && { where: ou }) }),
    telecharger(`https://${hote}/api/explore/v2.1/catalog/datasets/${jeu}/records?${filtre}`).then((r) => r.json() as Promise<{ total_count?: number }>),
    plusieurs ? ministere(hote, jeu, { select: `count(distinct ${par}) as n`, ...(ou && { where: ou }) }) : null,
  ])
  return redemander(demander, ([groupes, tous, distincts]) => {
    const comptes = lireComptes(groupes, par, jeu)
    verifierCompte(comptes, { total: tous.total_count, ...(distincts && { groupes: valeur(distincts[0]!, 'n') ?? NaN }) }, jeu)
    return comptes
  })
}

/** Le portail estime le nombre de valeurs distinctes à quelques unités près. */
const GROUPES_MIN = 0.9
/** `groupes` : le nombre de valeurs attendues, quand un enregistrement peut en avoir plusieurs. */
export function verifierCompte(comptes: Map<string, number>, { total, groupes }: { total: number | undefined; groupes?: number }, quoi: string) {
  const somme = [...comptes.values()].reduce((a, b) => a + b, 0)
  if (!total || somme < total || (groupes === undefined && somme !== total)) throw new Error(`${quoi} : ${somme} enregistrements comptés sur ${total ?? 0}`)
  const trouves = [...comptes.keys()].filter(Boolean).length
  if (groupes !== undefined && !(trouves >= GROUPES_MIN * groupes)) throw new Error(`${quoi} : ${trouves} groupes sur ${groupes}`)
}
