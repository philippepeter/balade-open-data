import type { Valeur } from './modele.ts'

const INSECABLE = '\u00a0'

export function nombre(v: Valeur, unite?: string, decimales = 0): string {
  if (v === null) return 'non disponible'
  const texte = new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  }).format(v)
  if (!unite) return texte
  // « 1,8 million », mais « 2,0 millions » : le pluriel commence à deux.
  const singulier = /^milli(on|ard)s$/.test(unite) && Math.abs(Number(v.toFixed(decimales))) < 2
  return texte + INSECABLE + (singulier ? unite.slice(0, -1) : unite)
}

/** Une case vide n'est pas un zéro : elle devient null. */
export function lireNombre(texte: string | null | undefined): Valeur {
  if (texte === null || texte === undefined || texte.trim() === '') return null
  const n = Number(texte)
  return Number.isFinite(n) ? n : null
}

/** 2025, 2021-07 ou 2021-T3 */
export function lirePeriode(p: string): string {
  const t = /^(\d{4})-T([1-4])$/.exec(p)
  if (t) return `${t[2] === '1' ? '1er' : t[2] + 'e'} trimestre ${t[1]}`
  const m = /^(\d{4})-(\d{2})$/.exec(p)
  if (m) return new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${p}-01`))
  return p
}

export function lireDate(iso: string): string {
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'Europe/Paris' }).format(new Date(iso))
}

/** Assez de décimales pour distinguer les petites valeurs, aucune pour les grandes. */
export function decimalesPour(v: number, unite = ''): number {
  if (unite.startsWith('€') || unite === 'habitants' || unite === 'mm') return 0
  const a = Math.abs(v)
  return a >= 1000 ? 0 : a >= 10 ? 1 : 2
}

/** La précision de la source quand elle est connue. */
export const precision = (g: { unite: string; decimales?: number }, v: number) => g.decimales ?? decimalesPour(v, g.unite)

/** Contenu d'une case : « Marie, 490 380 » quand la valeur porte un nom. */
export function lireValeur(p: { y: Valeur; nom?: string }, g: { unite: string; decimales?: number }, unite?: string): string {
  const v = p.y === null ? nombre(null) : nombre(p.y, unite, precision(g, p.y))
  return p.nom ? `${p.nom}, ${v}` : v
}

export function lireIntervalle(debut: string, fin: string): string {
  if (debut === fin) return lirePeriode(debut)
  if (fin === "aujourd'hui") return `depuis ${lirePeriode(debut)}`
  return debut.includes('-T') ? `du ${lirePeriode(debut)} au ${lirePeriode(fin)}` : `de ${lirePeriode(debut)} à ${lirePeriode(fin)}`
}

/** Espaces insécables devant la ponctuation haute et les unités, dans les guillemets et les milliers ; « a-t-elle » d'un seul tenant. */
export function typo(texte: string): string {
  return texte.replace(/ ([?!:;»€%])/g, '\u00a0$1').replace(/« /g, '«\u00a0').replace(/-(?=(t-)?(ils?|elles?|on)\b)/g, '-\u2060').replace(/(\d) (?=\d{3}\b)/g, '$1\u00a0')
}

/** Valeur écrite sur l'axe, avec juste assez de décimales pour la distinguer de sa voisine. */
export const graduation = (v: number) => nombre(v, undefined, [0, 1].find((d) => Math.abs(Number(v.toFixed(d)) - v) < 1e-9) ?? 2)
