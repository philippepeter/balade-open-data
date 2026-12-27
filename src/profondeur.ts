import type { Indicateur } from './modele.ts'
import { nomPays } from './noms-pays.ts'

/** Dix pays connus, aux trajectoires différentes. */
const PAYS_RELIEF = ['USA', 'CHN', 'JPN', 'POL', 'DEU', 'ITA', 'GBR', 'FRA', 'BRA', 'IND']
const DEBUT = 1990

export interface Rangee {
  code: string
  nom: string
  valeurs: number[]
}

/** Une rangée par pays, du plus haut au plus bas la dernière année. La France fixe la période ; un pays à qui il manque une année est laissé de côté. */
export function ranger(i: Indicateur, codes = PAYS_RELIEF): { annees: number[]; rangees: Rangee[] } {
  const annees = (i.valeurs.FRA ?? []).map(([a]) => a).filter((a) => a >= DEBUT)
  if (!annees.length) throw new Error(`${i.id} : aucune valeur pour la France`)
  const rangees = codes
    .map((code) => {
      const serie = new Map(i.valeurs[code])
      return { code, nom: nomPays(code) ?? code, valeurs: annees.map((a) => serie.get(a)) }
    })
    .filter((r): r is Rangee => r.valeurs.every((v) => v !== undefined))
    .sort((a, b) => b.valeurs.at(-1)! - a.valeurs.at(-1)!)
  return { annees, rangees }
}

/** Les pays nommés sur un petit écran : les deux bouts, la France, et un pays entre le premier et la France. */
export function reperesPays(codes: string[]): string[] {
  const france = codes.indexOf('FRA')
  const gardes = new Set([0, Math.floor(france / 2), france, codes.length - 1])
  return codes.filter((_, i) => gardes.has(i))
}

/** Dimensions du relief, communes au dessin fixe et à la 3D. */
export const RELIEF = { largeur: 6.6, profondeur: 5, hauteur: 2.7, serre: 0.72, fin: 0.2 }

export interface Vue {
  /** Rotation autour du relief, en radians. */
  angle: number
  distance: number
  /** Hauteur du regard, de 0 (au sol) à 1 (à la verticale). */
  plongee: number
  /** Hauteur du point visé, au centre du relief. */
  vise: number
  /** Ouverture verticale, en degrés. */
  focale: number
}
export const VUE: Vue = { angle: -0.46, distance: 15, plongee: 0.5, vise: RELIEF.hauteur * 0.3, focale: 26 }

type Point = [x: number, y: number, z: number]

export function camera({ angle, distance, plongee }: Vue): Point {
  const sol = Math.sqrt(1 - plongee ** 2) * distance
  return [Math.sin(angle) * sol, plongee * distance, Math.cos(angle) * sol]
}

/** Position à l'écran, de -1 à 1 en hauteur, dans la même unité en largeur. */
export function projeter([x, y, z]: Point, vue: Vue): [x: number, y: number] {
  const [cx, cy, cz] = camera(vue)
  const avant = [-cx, vue.vise - cy, -cz] as Point
  const norme = Math.hypot(...avant)
  const [ax, ay, az] = avant.map((v) => v / norme) as Point
  const plat = Math.hypot(ax, az)
  const [dx, dz] = [-az / plat, ax / plat]
  const [hx, hy, hz] = [-ay * dz, plat, ay * dx]
  const [px, py, pz] = [x - cx, y - cy, z - cz]
  const loin = px * ax + py * ay + pz * az
  const echelle = 1 / (loin * Math.tan((vue.focale * Math.PI) / 360))
  return [(px * dx + pz * dz) * echelle, (px * hx + py * hy + pz * hz) * echelle]
}
