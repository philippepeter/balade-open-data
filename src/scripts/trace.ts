import * as Plot from '@observablehq/plot'
import { lirePeriode, lireValeur, nombre, precision } from '../format.ts'
import type { Point, Question } from '../modele.ts'
import { estHorizontal, HAUTEUR_GROUPE, HAUTEUR_LIGNE, nommerRepere, reperesAnnees, reperesTemps, seriesDe } from '../reperes.ts'

const CALME = matchMedia('(prefers-reduced-motion: reduce)')

type Mesure = { unite: string; decimales?: number }
const valeur = (v: number, g: Mesure) => nombre(v, g.unite, precision(g, v))
/** Au bout d'une barre, « €/m² » se lit « € ». */
const etiquette = (p: Plein, g: Mesure) => lireValeur(p, g, g.unite.replace('/m²', ''))
const couleur = (rang: number) => `var(--serie-${rang + 1})`
const graduation = (v: number) => nombre(v, undefined, Number.isInteger(v) ? 0 : 1)
const style = { fontSize: '14px', color: 'var(--encre-2)', background: 'transparent' }
const bulle = { fill: 'var(--surface)', stroke: 'var(--trait)', fontSize: 14, textPadding: 9 }

/** Joue une fois, à l'entrée dans l'écran. Le graphique est complet dès le départ : rien n'attend l'animation. */
export function animer(svg: Element) {
  if (CALME.matches) return
  const jouer = () => {
    for (const p of svg.querySelectorAll<SVGPathElement>('.trace-ligne path')) {
      const l = p.getTotalLength()
      p.animate([{ strokeDasharray: `${l} ${l}`, strokeDashoffset: l }, { strokeDasharray: `${l} ${l}`, strokeDashoffset: 0 }], { duration: 1000, easing: 'cubic-bezier(.4,0,.2,1)' })
    }
    for (const [classe, depart, origine] of [['trace-colonnes', 'scaleY(0)', '50% 100%'], ['trace-colonnes-moins', 'scaleY(0)', '50% 0'], ['trace-barres', 'scaleX(0)', '0 50%'], ['trace-barres-moins', 'scaleX(0)', '100% 50%'], ['trace-aires', 'scaleY(0)', '50% 100%']] as const) {
      const marques = [...svg.querySelectorAll<SVGElement>(`.${classe} > *`)]
      marques.forEach((m, i) => {
        m.style.transformBox = 'fill-box'
        m.style.transformOrigin = origine
        m.animate([{ transform: depart }, { transform: 'none' }], { duration: 550, delay: (350 * i) / marques.length, fill: 'backwards', easing: 'cubic-bezier(.2,.8,.2,1)' })
      })
    }
  }
  const vue = new IntersectionObserver((entrees) => {
    if (!entrees.some((e) => e.isIntersecting)) return
    vue.disconnect()
    jouer()
  }, { threshold: 0.15 })
  vue.observe(svg)
}

export interface Ligne {
  x: number | string
  y: number
  serie: string
}

interface OptionsCourbe {
  largeur: number
  unite: string
  decimales?: number | undefined
  /** Couleur de chaque série : elle suit la série, jamais son rang. */
  couleurs: Map<string, string>
  description: string
}

/** Une ligne à la valeur vide interrompt le tracé, sans le relier d'un bord à l'autre du trou. */
export function courbe(toutes: (Omit<Ligne, 'y'> & { y: number | null })[], { largeur, unite, decimales, couleurs, description }: OptionsCourbe) {
  const mesure: Mesure = { unite, ...(decimales !== undefined && { decimales }) }
  const lignes = toutes.filter((l): l is Ligne => l.y !== null)
  const plusieurs = couleurs.size > 1
  const xs = [...new Set(lignes.map((l) => l.x))]
  const nombres = typeof xs[0] === 'number'
  if (nombres) (xs as number[]).sort((a, b) => a - b)
  const parX = Map.groupBy(lignes, (l) => l.x)
  const bulles = xs.map((x) => {
    const ici = [...parX.get(x)!].sort((a, b) => b.y - a.y)
    const detail = ici.map((l) => (plusieurs ? `${valeur(l.y, mesure)}  ${l.serie}` : valeur(l.y, mesure)))
    return { x, y: ici[0]!.y, texte: [lirePeriode(String(x)), ...detail].join('\n') }
  })
  const fins = [...Map.groupBy(lignes, (l) => l.serie).values()].map((s) => s.at(-1)!)
  const bornes = nombres ? [Math.min(...toutes.map((l) => l.x as number)), Math.max(...toutes.map((l) => l.x as number))] : []
  return Plot.plot({
    width: largeur,
    height: Math.max(300, Math.min(420, largeur * 0.5)),
    marginLeft: 62,
    marginRight: 18,
    marginTop: 28,
    style,
    ariaLabel: description,
    x: nombres
      ? { type: 'linear', domain: bornes, label: null, tickFormat: (d: number) => String(d), ticks: reperesTemps(Array.from({ length: bornes[1]! - bornes[0]! + 1 }, (_, i) => String(bornes[0]! + i)), largeur).map(Number) }
      : { type: 'point', domain: xs, label: null, ticks: reperesTemps(xs.map(String), largeur), tickFormat: nommerRepere },
    y: { label: unite, labelArrow: 'none', tickFormat: graduation, ticks: 5, nice: true },
    marks: [
      Plot.gridY({ stroke: 'var(--grille)', strokeOpacity: 1, ticks: 5 }),
      ...(lignes.some((l) => l.y < 0) ? [Plot.ruleY([0], { stroke: 'var(--encre-2)' })] : []),
      Plot.ruleX(bulles, Plot.pointerX({ x: 'x', stroke: 'var(--encre-2)' })),
      Plot.line(toutes, { x: 'x', y: 'y', z: 'serie', stroke: (l: Ligne) => couleurs.get(l.serie), strokeWidth: 2.25, strokeLinejoin: 'round', strokeLinecap: 'round', className: 'trace-ligne' }),
      Plot.dot(fins, { x: 'x', y: 'y', r: 4.5, fill: (l: Ligne) => couleurs.get(l.serie), stroke: 'var(--surface)', strokeWidth: 2 }),
      Plot.tip(bulles, Plot.pointerX({ x: 'x', y: 'y', title: 'texte', ...bulle })),
    ],
  })
}

type Plein = Point & { y: number }

/** Aux deux bouts, l'étiquette s'aligne vers l'intérieur pour ne pas couvrir l'axe. */
function ancrage(position: number, bande: number): { textAnchor: 'start' | 'middle' | 'end'; dx: number } {
  if (position < 0.15) return { textAnchor: 'start', dx: -bande / 2 + 2 }
  if (position > 0.85) return { textAnchor: 'end', dx: bande / 2 - 2 }
  return { textAnchor: 'middle', dx: 0 }
}

/** Rappel sous le doigt ou la souris : le nom, puis chaque valeur. */
const rappel = (p: Plein, g: Mesure) => [lirePeriode(p.x), `${lireValeur(p, g, g.unite)}${p.serie ? `  ${p.serie}` : ''}`].join('\n')

/** Nombre de lignes qu'un nom occupera, coupé entre ses mots. */
function lignesDe(nom: string, place: number): number {
  let [lignes, reste] = [1, 0]
  for (const mot of nom.split(/ |(?<=-)/)) {
    if (reste && reste + 1 + mot.length > place) [lignes, reste] = [lignes + 1, 0]
    reste += (reste ? 1 : 0) + mot.length
  }
  return lignes
}

function barresHorizontales(points: Plein[], q: Question['graphique'], series: string[], largeur: number, description: string) {
  const groupe = series.length > 1
  const noms = [...new Set(points.map((p) => p.x))]
  if (q.coupure) noms.splice(q.coupure, 0, '…')
  const marge = Math.min(largeur * 0.43, 26 + 7.2 * Math.max(...noms.map((n) => n.length)))
  const [min, max] = [Math.min(0, ...points.map((p) => p.y)), Math.max(0, ...points.map((p) => p.y))]
  const [hausses, baisses] = [points.filter((p) => p.y >= 0), points.filter((p) => p.y < 0)]
  // La plus grande échelle où chaque étiquette tient au bout de sa barre.
  const place = (p: Plein) => 14 + 7.6 * Math.max(4, etiquette(p, q).length)
  const largeurUtile = Math.min(...points.map((p) => {
    const part = (Math.max(0, p.y) - min) / (max - min || 1)
    return part ? (largeur - marge - place(p)) / part : Infinity
  }), largeur - marge)
  // Un nom trop long passe sur plusieurs lignes, et les barres s'écartent pour lui faire place.
  const hauteur = groupe ? HAUTEUR_GROUPE : Math.max(HAUTEUR_LIGNE, 4 + 14 * Math.max(...noms.map((n) => lignesDe(n, Math.floor((marge - 14) / 7.6)))))
  const axe = { anchor: 'left' as const, label: null, tickSize: 0, lineWidth: (marge - 14) / 14, fontSize: 14, lineHeight: 1, className: 'noms' }
  const position = groupe ? { x: 'y', y: 'serie', fy: 'x' } : { x: 'y', y: 'x' }
  const barre = { ...position, fill: (p: Plein) => couleur(groupe ? series.indexOf(p.serie!) : 0) }
  const texte = { ...position, text: (p: Plein) => etiquette(p, q), fill: 'var(--encre)', fontSize: 14 }
  return Plot.plot({
    width: largeur,
    height: 24 + noms.length * hauteur,
    marginLeft: marge,
    marginRight: largeur - marge - largeurUtile,
    marginTop: 4,
    marginBottom: 12,
    style,
    ariaLabel: description,
    x: { axis: null, domain: [min, max] },
    ...(groupe
      ? { fy: { domain: noms, axis: null, padding: 0.2 }, y: { domain: series, axis: null, padding: 0.08 } }
      : { y: { domain: noms, axis: null, padding: 0.28 } }),
    marks: [
      groupe
        ? Plot.text(noms.map((nom) => ({ nom })), { fy: 'nom', text: 'nom', frameAnchor: 'left', textAnchor: 'end', dx: -10, lineWidth: axe.lineWidth, lineHeight: 1, fontSize: 14, className: 'noms' })
        : Plot.axisY(noms, axe),
      Plot.barX(hausses, { ...barre, rx2: 4, className: 'trace-barres' }),
      Plot.barX(baisses, { ...barre, rx1: 4, className: 'trace-barres-moins' }),
      ...(baisses.length ? [Plot.ruleX([0], { stroke: 'var(--encre-2)' })] : []),
      Plot.text(hausses, { ...texte, textAnchor: 'start', dx: 7 }),
      Plot.text(baisses, { ...texte, x: () => 0, textAnchor: 'start', dx: 7 }),
      Plot.tip(points, Plot.pointerY({ ...position, title: (p: Plein) => rappel(p, q), ...bulle })),
    ],
  })
}

function barres(points: Plein[], q: Question['graphique'], series: string[], largeur: number, description: string) {
  if (estHorizontal(q)) return barresHorizontales(points, q, series, largeur, description)
  const max = points.reduce((a, b) => (b.y > a.y ? b : a))
  const min = points.reduce((a, b) => (b.y < a.y ? b : a))
  const [hausses, baisses] = [points.filter((p) => p.y >= 0), points.filter((p) => p.y < 0)]
  const noms = points.map((p) => p.x)
  const bande = (largeur - 80) / noms.length
  const annees = noms.every((n) => /^\d{4}$/.test(n))
  const cote = Math.max(0.75, (bande - 30) / 2)
  const arrondi = bande > 12 ? 4 : 1
  const colonne = { x: 'x', y: 'y', fill: 'var(--serie-1)', inset: 0, insetLeft: cote, insetRight: cote }
  const repere = (p: Plein, dy: number) => Plot.text([p], { x: 'x', y: 'y', text: () => valeur(p.y, q), dy, ...ancrage(points.indexOf(p) / (points.length - 1), bande), fill: 'var(--encre)', fontSize: 14 })
  return Plot.plot({
    width: largeur,
    height: Math.max(300, Math.min(400, largeur * 0.5)),
    marginLeft: 62,
    marginRight: 18,
    marginTop: 28,
    style,
    ariaLabel: description,
    x: { domain: noms, label: null, tickSize: 0, padding: 0, ticks: annees ? reperesAnnees(noms, largeur) : noms, tickFormat: (d: string) => (largeur < 500 && noms.length === 12 ? d.slice(0, 1) : d) },
    y: { label: q.unite, labelArrow: 'none', tickFormat: graduation, ticks: 5, nice: true, zero: true, insetBottom: baisses.length ? 18 : 0 },
    marks: [
      Plot.gridY({ stroke: 'var(--grille)', strokeOpacity: 1, ticks: 5 }),
      Plot.barY(hausses, { ...colonne, ry1: arrondi, className: 'trace-colonnes' }),
      Plot.barY(baisses, { ...colonne, ry2: arrondi, className: 'trace-colonnes-moins' }),
      Plot.ruleY([0], { stroke: baisses.length ? 'var(--encre-2)' : 'var(--trait)' }),
      repere(max, -10),
      ...(min.y < 0 ? [repere(min, 12)] : []),
      Plot.tip(points, Plot.pointerX({ x: 'x', y: 'y', title: (p: Plein) => rappel(p, q), ...bulle })),
    ],
  })
}

function aires(points: Plein[], q: Question['graphique'], largeur: number, description: string) {
  const series = [...new Set(points.map((p) => p.serie!))]
  const lignes = points.map((p) => ({ x: Number(p.x), y: p.y, serie: p.serie! }))
  const totaux = [...Map.groupBy(lignes, (l) => l.x)].map(([x, l]) => ({
    x,
    y: l.reduce((s, p) => s + p.y, 0),
    texte: [String(x), ...l.map((p) => `${valeur(p.y, q)}  ${p.serie}`)].join('\n'),
  }))
  return Plot.plot({
    width: largeur,
    height: Math.max(300, Math.min(420, largeur * 0.5)),
    marginLeft: 62,
    marginRight: 18,
    marginTop: 28,
    style,
    ariaLabel: description,
    x: { label: null, tickFormat: (d: number) => String(d), ticks: Math.max(3, Math.floor(largeur / 90)) },
    y: { label: q.unite, labelArrow: 'none', tickFormat: graduation, ticks: 5, nice: true },
    marks: [
      Plot.gridY({ stroke: 'var(--grille)', strokeOpacity: 1, ticks: 5 }),
      Plot.areaY(lignes, { x: 'x', y: 'y', z: 'serie', order: series, fill: (l: Ligne) => `var(--serie-${series.indexOf(l.serie) + 1})`, stroke: 'var(--surface)', strokeWidth: 2, className: 'trace-aires' }),
      Plot.ruleX(totaux, Plot.pointerX({ x: 'x', stroke: 'var(--encre-2)' })),
      Plot.tip(totaux, Plot.pointerX({ x: 'x', y: 'y', title: 'texte', ...bulle })),
    ],
  })
}

/** null si aucun point n'a de valeur. */
export function dessiner(q: Question['graphique'], points: Point[], largeur: number, description: string) {
  const pleins = points.filter((p): p is Plein => p.y !== null)
  if (!pleins.length) return null
  const series = seriesDe(points)
  if (q.type === 'barres') return barres(pleins, q, series, largeur, description)
  if (q.type === 'aires') return aires(pleins, q, largeur, description)
  const annees = points.every((p) => /^\d{4}$/.test(p.x))
  const lignes = points.map((p) => ({ x: annees ? Number(p.x) : p.x, y: p.y, serie: p.serie ?? '' }))
  const couleurs = new Map((series.length ? series : ['']).map((s, i) => [s, couleur(i)]))
  return courbe(lignes, { largeur, unite: q.unite, decimales: q.decimales, couleurs, description })
}
