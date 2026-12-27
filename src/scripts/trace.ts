import * as Plot from '@observablehq/plot'
import { decimalesPour, lirePeriode, nombre } from '../format.ts'
import type { Point, Question } from '../modele.ts'

const CALME = matchMedia('(prefers-reduced-motion: reduce)')
const HORIZONTALES = new Set(['Filière', 'Département', 'Ville', 'Type de logement'])

const valeur = (v: number, unite: string) => nombre(v, unite, decimalesPour(v, unite))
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
    for (const [classe, depart, origine] of [['trace-colonnes', 'scaleY(0)', '50% 100%'], ['trace-barres', 'scaleX(0)', '0 50%'], ['trace-aires', 'scaleY(0)', '50% 100%']] as const) {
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
  /** Couleur de chaque série : elle suit la série, jamais son rang. */
  couleurs: Map<string, string>
  description: string
}

export function courbe(lignes: Ligne[], { largeur, unite, couleurs, description }: OptionsCourbe) {
  const plusieurs = couleurs.size > 1
  const xs = [...new Set(lignes.map((l) => l.x))]
  const nombres = typeof xs[0] === 'number'
  if (nombres) (xs as number[]).sort((a, b) => a - b)
  const parX = Map.groupBy(lignes, (l) => l.x)
  const bulles = xs.map((x) => {
    const ici = [...parX.get(x)!].sort((a, b) => b.y - a.y)
    const detail = ici.map((l) => (plusieurs ? `${valeur(l.y, unite)}  ${l.serie}` : valeur(l.y, unite)))
    return { x, y: ici[0]!.y, texte: [lirePeriode(String(x)), ...detail].join('\n') }
  })
  const fins = [...Map.groupBy(lignes, (l) => l.serie).values()].map((s) => s.at(-1)!)
  const pas = Math.ceil(xs.length / (largeur < 500 ? 4 : 8))
  const heures = xs.every((x) => /^\d\d:\d\d$/.test(String(x)))
  const reperes = heures ? xs.filter((_, i) => i % (largeur < 500 ? 12 : 6) === 0) : xs.filter((x) => String(x).endsWith('-T1')).filter((_, i) => largeur >= 500 || i % 2 === 0)
  return Plot.plot({
    width: largeur,
    height: Math.max(300, Math.min(420, largeur * 0.5)),
    marginLeft: 62,
    marginRight: 18,
    marginTop: 28,
    style,
    ariaLabel: description,
    x: nombres
      ? { label: null, tickFormat: (d: number) => String(d), ticks: Math.max(3, Math.floor(largeur / 90)), interval: 1 }
      : { type: 'point', domain: xs, label: null, ticks: reperes.length ? reperes : xs.filter((_, i) => i % pas === 0), tickFormat: (d: string) => (heures ? `${Number(d.slice(0, 2))} h` : d.slice(0, 4)) },
    y: { label: unite, labelArrow: 'none', tickFormat: graduation, ticks: 5, nice: true },
    marks: [
      Plot.gridY({ stroke: 'var(--grille)', strokeOpacity: 1, ticks: 5 }),
      Plot.ruleX(bulles, Plot.pointerX({ x: 'x', stroke: 'var(--encre-2)' })),
      Plot.line(lignes, { x: 'x', y: 'y', z: 'serie', stroke: (l: Ligne) => couleurs.get(l.serie), strokeWidth: 2.25, strokeLinejoin: 'round', strokeLinecap: 'round', className: 'trace-ligne' }),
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

function barres(points: Plein[], q: Question['graphique'], largeur: number, description: string) {
  const texte = (p: Plein) => `${lirePeriode(p.x)}\n${valeur(p.y, q.unite)}`
  const max = points.reduce((a, b) => (b.y > a.y ? b : a))
  if (HORIZONTALES.has(q.axeX)) {
    const noms = points.map((p) => p.x)
    if (q.coupure) noms.splice(q.coupure, 0, '…')
    const marge = Math.min(largeur * 0.4, 26 + 7.2 * Math.max(...noms.map((n) => n.length)))
    return Plot.plot({
      width: largeur,
      height: 24 + noms.length * 32,
      marginLeft: marge,
      marginRight: 74,
      marginTop: 4,
      marginBottom: 12,
      style,
      ariaLabel: description,
      x: { axis: null, domain: [0, max.y] },
      y: { domain: noms, label: null, tickSize: 0, padding: 0.28 },
      marks: [
        Plot.barX(points, { x: 'y', y: 'x', fill: 'var(--serie-1)', rx2: 4, className: 'trace-barres' }),
        Plot.text(points, { x: 'y', y: 'x', text: (p: Plein) => nombre(p.y, q.unite.replace('/m²', ''), decimalesPour(p.y, q.unite)), textAnchor: 'start', dx: 7, fill: 'var(--encre)', fontSize: 14 }),
        Plot.tip(points, Plot.pointerY({ x: 'y', y: 'x', title: texte, ...bulle })),
      ],
    })
  }
  const noms = points.map((p) => p.x)
  const bande = (largeur - 80) / noms.length
  const pas = Math.ceil(noms.length / Math.max(4, Math.floor(largeur / 80)))
  const annees = noms.every((n) => /^\d{4}$/.test(n))
  return Plot.plot({
    width: largeur,
    height: Math.max(300, Math.min(400, largeur * 0.5)),
    marginLeft: 62,
    marginRight: 18,
    marginTop: 28,
    style,
    ariaLabel: description,
    x: { domain: noms, label: null, tickSize: 0, padding: 0, ticks: annees ? noms.filter((n) => Number(n) % (pas > 10 ? 20 : 10) === 0) : noms, tickFormat: (d: string) => (largeur < 500 && noms.length === 12 ? d.slice(0, 1) : d) },
    y: { label: q.unite, labelArrow: 'none', tickFormat: graduation, ticks: 5, nice: true, zero: true },
    marks: [
      Plot.gridY({ stroke: 'var(--grille)', strokeOpacity: 1, ticks: 5 }),
      Plot.barY(points, { x: 'x', y: 'y', fill: 'var(--serie-1)', inset: 0, insetLeft: Math.max(0.75, (bande - 30) / 2), insetRight: Math.max(0.75, (bande - 30) / 2), ry1: bande > 12 ? 4 : 1, className: 'trace-colonnes' }),
      Plot.ruleY([0], { stroke: 'var(--trait)' }),
      Plot.text([max], { x: 'x', y: 'y', text: (p: Plein) => valeur(p.y, q.unite), dy: -10, ...ancrage(points.indexOf(max) / (points.length - 1), bande), fill: 'var(--encre)', fontSize: 14 }),
      Plot.tip(points, Plot.pointerX({ x: 'x', y: 'y', title: texte, ...bulle })),
    ],
  })
}

function aires(points: Plein[], q: Question['graphique'], largeur: number, description: string) {
  const series = [...new Set(points.map((p) => p.serie!))]
  const lignes = points.map((p) => ({ x: Number(p.x), y: p.y, serie: p.serie! }))
  const totaux = [...Map.groupBy(lignes, (l) => l.x)].map(([x, l]) => ({
    x,
    y: l.reduce((s, p) => s + p.y, 0),
    texte: [String(x), ...l.map((p) => `${valeur(p.y, q.unite)}  ${p.serie}`)].join('\n'),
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
  if (q.type === 'barres') return barres(pleins, q, largeur, description)
  if (q.type === 'aires') return aires(pleins, q, largeur, description)
  const annees = pleins.every((p) => /^\d{4}$/.test(p.x))
  const lignes = pleins.map((p) => ({ x: annees ? Number(p.x) : p.x, y: p.y, serie: '' }))
  return courbe(lignes, { largeur, unite: q.unite, couleurs: new Map([['', 'var(--serie-1)']]), description })
}
