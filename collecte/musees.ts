import { parse } from 'csv-parse/sync'
import { lireLignes, texte, valeur } from './lecteurs.ts'

export interface Visites {
  annee: string
  /** Les plus visités la dernière année, sans leurs annexes. */
  palmares: { nom: string; entrees: number }[]
  /** Entrées de tous les musées qui ont répondu la dernière année, et leur nombre. */
  total: number
  repondants: number
  /** Entrées des seuls musées qui ont répondu tous les ans. */
  evolution: { annee: string; entrees: number }[]
  constants: number
}

/** Les noms officiels des plus visités sont trop longs pour un graphique. */
const NOMS: [motif: RegExp, nom: string][] = [
  [/^musée du Louvre$/, 'Louvre'],
  [/châteaux de Versailles/, 'Château de Versailles'],
  [/Georges Pompidou/, 'Centre Pompidou'],
  [/^muséum national d'histoire naturelle$/, "Muséum d'histoire naturelle"],
  [/^Petit Palais/, 'Petit Palais'],
  [/^musée de l'armée$/, "Musée de l'Armée"],
  [/quai Branly/i, 'Musée du quai Branly'],
  [/Orangerie/, "Musée de l'Orangerie"],
  [/Carnavalet/, 'Musée Carnavalet'],
  [/^musée des arts décoratifs/, 'Musée des Arts décoratifs'],
  [/histoire et des cultures de l'immigration/, "Musée de l'Immigration"],
]
const PETITS_MOTS = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'sur', 'sous', 'en', 'et', 'aux'])
const enVille = (ville: string) => ville.toLowerCase().split(/(?<=[ -])/).map((mot, i) => (i && PETITS_MOTS.has(mot.trim()) ? mot : mot.charAt(0).toUpperCase() + mot.slice(1))).join('')

export function nommerMusee(nom: string, ville: string): string {
  const net = nom.trim()
  if (!net) return `Musée à ${enVille(ville)}`
  return NOMS.find(([motif]) => motif.test(net))?.[1] ?? net.charAt(0).toUpperCase() + net.slice(1)
}

/** En dessous de cette part des réponses de l'année d'avant, la dernière année attend. */
const REPONSES_MIN = 0.8
const AFFICHES = 10

export function compterVisites(csv: string): Visites {
  const lignes = lireLignes(parse(csv, { bom: true, columns: true, skip_empty_lines: true, delimiter: ';', relax_quotes: true }), ['IDPatrimostat', 'nom_du_musee', 'lien_avec', 'ville', 'annee', 'total'], 'musées')
  // Zéro ou rien : le musée n'a pas répondu, ou n'a pas ouvert de l'année.
  const reponses = lignes.flatMap((l) => {
    const entrees = valeur(l, 'total')
    return entrees ? [{ id: texte(l, 'IDPatrimostat'), nom: String(l.nom_du_musee), annexe: l.lien_avec !== '', ville: String(l.ville), annee: texte(l, 'annee'), entrees }] : []
  })
  const parAnnee = new Map([...Map.groupBy(reponses, (r) => r.annee)].sort(([a], [b]) => a.localeCompare(b)))
  const annees = [...parAnnee.keys()]
  while (annees.length > 1 && parAnnee.get(annees.at(-1)!)!.length < REPONSES_MIN * parAnnee.get(annees.at(-2)!)!.length) annees.pop()
  const annee = annees.at(-1)
  if (!annee || annees.length < 2) throw new Error('musées : une seule année')
  const entreesDe = new Map(annees.map((a) => [a, new Map(parAnnee.get(a)!.map((r) => [r.id, r.entrees]))]))
  const constants = [...entreesDe.get(annee)!.keys()].filter((id) => annees.every((a) => entreesDe.get(a)!.has(id)))
  if (!constants.length) throw new Error('musées : aucun n’a répondu chaque année')
  const derniers = parAnnee.get(annee)!
  return {
    annee,
    palmares: derniers.filter((r) => !r.annexe).sort((a, b) => b.entrees - a.entrees).slice(0, AFFICHES).map((r) => ({ nom: nommerMusee(r.nom, r.ville), entrees: r.entrees })),
    total: derniers.reduce((s, r) => s + r.entrees, 0),
    repondants: derniers.length,
    evolution: annees.map((a) => ({ annee: a, entrees: constants.reduce((s, id) => s + entreesDe.get(a)!.get(id)!, 0) })),
    constants: constants.length,
  }
}
