import { feature } from 'topojson-client'
import type { GeometryCollection, Topology } from 'topojson-specification'
import * as Plot from '@observablehq/plot'
import { PAYS_MAX, afficher, classer, direMontant, ecrireAdresse, lireAdresse, phrase, phraseMontants, type Choix } from '../comparaison.ts'
import type { Pays } from '../donnees.ts'
import { nombre, typo } from '../format.ts'
import type { Indicateur } from '../modele.ts'
import type { Globe } from './globe.ts'
import { animer, courbe } from './trace.ts'

const racine = document.querySelector<HTMLElement>('[data-comparateur]')!
const un = <T extends HTMLElement>(nom: string) => racine.querySelector<T>(`[data-${nom}]`)!
const liste = JSON.parse(un('liste').textContent!) as { pays: Pays[]; dates: Record<string, string>; indicateurs: string[] }
const base = racine.dataset.base!
const toile = un('toile')
const menu = racine.querySelector<HTMLSelectElement>('#indicateur')!
const champ = racine.querySelector<HTMLInputElement>('#pays')!

const noms = new Map(liste.pays.map((p) => [p.code, p.nom]))
const nom = (code: string) => noms.get(code) ?? code
const parNumero = new Map(liste.pays.filter((p) => p.numero).map((p) => [p.numero, p.code]))
const sansAccent = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

let choix: Choix = lireAdresse(location.search, new Set(liste.indicateurs), new Set(noms.keys()))
let vue = 'courbes'
let donnees: Indicateur | undefined
let globe: Globe | undefined
/** Numéros du dernier affichage et de la dernière demande : une réponse en retard ne remplace rien. */
let affichage = 0
let demande = 0

/** Un pays garde sa couleur tant qu'il est choisi, même si d'autres partent. */
const places: (string | null)[] = Array<string | null>(PAYS_MAX).fill(null)
function couleurs(): Map<string, string> {
  places.forEach((c, i) => { if (c && !choix.pays.includes(c)) places[i] = null })
  for (const c of choix.pays) if (!places.includes(c)) places[places.indexOf(null)] = c
  return new Map(choix.pays.map((c) => [c, `var(--serie-${places.indexOf(c) + 1})`]))
}

const cache = new Map<string, Promise<unknown>>()
function charger<T>(chemin: string): Promise<T> {
  let p = cache.get(chemin)
  if (!p) {
    p = fetch(base + chemin).then((r) => {
      if (!r.ok) throw new Error(String(r.status))
      return r.json()
    })
    p.catch(() => cache.delete(chemin))
    cache.set(chemin, p)
  }
  return p as Promise<T>
}

function creer<K extends keyof HTMLElementTagNameMap>(balise: K, texte = '', classe = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(balise)
  if (texte) e.textContent = texte
  if (classe) e.className = classe
  return e
}

function dessinerPays() {
  const c = couleurs()
  un('pays').replaceChildren(
    ...choix.pays.map((code) => {
      const bouton = creer('button')
      bouton.type = 'button'
      bouton.setAttribute('aria-label', `Retirer ${nom(code)}`)
      const trait = creer('i')
      trait.style.setProperty('--c', c.get(code)!)
      bouton.append(trait, nom(code), creer('span', '✕', 'discret'))
      bouton.addEventListener('click', () => {
        basculer(code)
        un('pays').querySelector('button')?.focus()
      })
      const li = creer('li')
      li.append(bouton)
      return li
    }),
  )
}

const dire = (texte: string) => (un('message').textContent = texte)

function basculer(code: string) {
  if (choix.pays.includes(code)) {
    if (choix.pays.length === 1) return dire('Gardez au moins un pays.')
    choix = { ...choix, pays: choix.pays.filter((c) => c !== code) }
    dire(`${nom(code)} : retiré.`)
  } else {
    if (choix.pays.length === PAYS_MAX) return dire(`${PAYS_MAX} pays au plus : retirez-en un pour ajouter ${nom(code)}.`)
    choix = { ...choix, pays: [...choix.pays, code] }
    dire(`${nom(code)} : ajouté.`)
  }
  void actualiser()
}

function tableau(i: Indicateur) {
  const t = creer('table')
  const tete = t.createTHead().insertRow()
  for (const x of ['Année', ...choix.pays.map(nom)]) {
    const th = creer('th', x)
    th.scope = 'col'
    tete.append(th)
  }
  const series = choix.pays.map((c) => new Map(i.valeurs[c] ?? []))
  const montants = choix.pays.map((c) => new Map(i.montants?.[c] ?? []))
  const annees = [...new Set(series.flatMap((s) => [...s.keys()]))].sort((a, b) => b - a)
  const corps = t.createTBody()
  for (const a of annees) {
    const l = corps.insertRow()
    l.insertCell().textContent = String(a)
    series.forEach((s, n) => {
      const c = l.insertCell()
      c.textContent = s.has(a) ? afficher(i, s.get(a)!) : nombre(null)
      const montant = montants[n]!.get(a)
      if (montant !== undefined) c.append(' ', creer('small', `${direMontant(montant)} de dollars`))
    })
  }
  un('tableau').replaceChildren(t)
}

function vueCourbes(i: Indicateur) {
  const c = couleurs()
  const lignes = choix.pays.flatMap((p) => (i.valeurs[p] ?? []).map(([x, y]) => ({ x, y, serie: nom(p) })))
  const absents = choix.pays.filter((p) => !i.valeurs[p]?.length)
  const elements: Element[] = []
  if (absents.length) elements.push(creer('p', `Non disponible pour : ${absents.map(nom).join(', ')}.`, 'avis'))
  if (lignes.length) {
    const svg = courbe(lignes, { largeur: toile.clientWidth, unite: i.unite, couleurs: new Map([...c].map(([p, k]) => [nom(p), k])), description: `${i.titre}, ${choix.pays.map(nom).join(', ')}` })
    elements.push(svg)
    toile.replaceChildren(...elements)
    animer(svg)
  } else toile.replaceChildren(...elements)
}

function vueClassement(i: Indicateur) {
  const c = couleurs()
  const lignes = classer(i)
  const min = Math.min(0, ...lignes.map((l) => l.valeur))
  const etendue = Math.max(0, ...lignes.map((l) => l.valeur)) - min || 1
  const ligne = (l: (typeof lignes)[number]) => {
    const li = creer('li', '', choix.pays.includes(l.pays) ? 'choisi' : '')
    const piste = creer('span', '', 'piste')
    const barre = creer('i', '', l.valeur < 0 ? 'negatif' : '')
    barre.style.setProperty('--g', `${(100 * (Math.min(0, l.valeur) - min)) / etendue}%`)
    barre.style.setProperty('--l', `${(100 * Math.abs(l.valeur)) / etendue}%`)
    if (c.has(l.pays)) barre.style.setProperty('--c', c.get(l.pays)!)
    piste.append(barre)
    li.append(creer('span', String(l.rang), 'rang'), creer('span', nom(l.pays)), piste, creer('span', `${afficher(i, l.valeur)} (${l.annee})`, 'valeur'))
    return li
  }
  const enTete = creer('ul', '', 'rangs')
  enTete.setAttribute('aria-label', 'Rang des pays choisis')
  enTete.append(...lignes.filter((l) => c.has(l.pays)).map(ligne))
  const ol = creer('ol', '', 'rangs tous')
  ol.tabIndex = 0
  ol.setAttribute('aria-label', `Classement complet : ${i.titre}`)
  ol.append(...lignes.map(ligne))
  const absents = choix.pays.filter((p) => !lignes.some((l) => l.pays === p))
  toile.replaceChildren(...(absents.length ? [creer('p', `Non disponible ou trop ancien pour : ${absents.map(nom).join(', ')}.`, 'avis')] : []), enTete, creer('h3', `Les ${lignes.length} pays et territoires mesurés`), ol)
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    toile.querySelectorAll('.piste i').forEach((b, n) => { if (n < 25) b.animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 500, delay: n * 14, fill: 'backwards', easing: 'cubic-bezier(.2,.8,.2,1)' }) })
  }
}

/** Cinq classes de même effectif : quelques valeurs extrêmes n'écrasent pas les autres. */
function classes(i: Indicateur) {
  const lignes = classer(i)
  const triees = lignes.map((l) => l.valeur).sort((a, b) => a - b)
  const seuils = [1, 2, 3, 4].map((n) => triees[Math.floor((n * triees.length) / 5)]!)
  const classe = (v: number) => seuils.filter((s) => v >= s).length + 1
  const valeurs = new Map(lignes.map((l) => [l.pays, l]))
  const legende = creer('ul', '', 'echelle')
  const ajouter = (couleur: string, texte: string) => {
    const li = creer('li')
    const carre = creer('i')
    carre.style.setProperty('--c', couleur)
    li.append(carre, texte)
    legende.append(li)
  }
  ajouter('var(--seq-1)', `moins de ${afficher(i, seuils[0]!)}`)
  for (const n of [1, 2, 3]) ajouter(`var(--seq-${n + 1})`, `dès ${afficher(i, seuils[n - 1]!)}`)
  ajouter('var(--seq-5)', `${afficher(i, seuils[3]!)} ou plus`)
  ajouter('var(--sans-donnee)', 'non disponible ou trop ancien')
  return { valeurs, classe, legende }
}

interface Contour extends GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon, { name: string }> {
  pays?: string
}
async function contours(): Promise<Contour[]> {
  const monde = await charger<Topology<{ countries: GeometryCollection<{ name: string }> }>>('monde.json')
  const { features } = feature(monde, monde.objects.countries)
  return (features as Contour[]).map((f) => {
    const pays = f.properties.name === 'Kosovo' ? 'XKX' : parNumero.get(String(f.id).padStart(3, '0'))
    return { ...f, ...(pays && { pays }) }
  })
}

function lireContour(i: Indicateur, valeurs: ReturnType<typeof classes>['valeurs'], f: Contour) {
  const l = f.pays ? valeurs.get(f.pays) : undefined
  return { titre: f.pays ? nom(f.pays) : f.properties.name, detail: l ? `${afficher(i, l.valeur)} (${l.annee})` : f.pays && i.valeurs[f.pays]?.length ? 'pas de valeur récente' : 'non disponible' }
}

async function vueCarte(i: Indicateur, numero: number, avis = '') {
  const formes = await contours()
  if (numero !== affichage) return
  const { valeurs, classe, legende } = classes(i)
  const couleur = (f: Contour) => {
    const l = f.pays ? valeurs.get(f.pays) : undefined
    return l ? `var(--seq-${classe(l.valeur)})` : 'var(--sans-donnee)'
  }
  const svg = Plot.plot({
    width: toile.clientWidth,
    height: toile.clientWidth * 0.5,
    margin: 2,
    projection: { type: 'equal-earth', domain: { type: 'Sphere' } },
    style: { background: 'transparent', fontSize: '14px' },
    ariaLabel: `Carte du monde : ${i.titre}`,
    marks: [
      Plot.geo(formes, { fill: couleur, stroke: 'var(--surface)', strokeWidth: 0.7 }),
      Plot.geo(formes.filter((f) => f.pays && choix.pays.includes(f.pays)), { fill: 'none', stroke: 'var(--encre)', strokeWidth: 1.6 }),
      Plot.tip(formes, Plot.pointer(Plot.geoCentroid({ title: (f: Contour) => Object.values(lireContour(i, valeurs, f)).join('\n'), fill: 'var(--surface)', stroke: 'var(--trait)', fontSize: 14, textPadding: 9 }))),
    ],
  })
  toile.replaceChildren(...(avis ? [creer('p', avis, 'avis')] : []), svg, legende)
}

const AVIS_3D = "Le globe 3D n'est pas disponible sur cet appareil. Voici la carte."
let webgl: boolean | undefined
/** Un seul essai : les navigateurs limitent le nombre de contextes WebGL ouverts. */
function saitAfficher3D(): boolean {
  if (webgl === undefined) {
    const contexte = document.createElement('canvas').getContext('webgl2')
    webgl = !!contexte
    contexte?.getExtension('WEBGL_lose_context')?.loseContext()
  }
  return webgl
}

function fermerGlobe() {
  globe?.detruire()
  globe = undefined
}

async function vueGlobe(i: Indicateur, numero: number) {
  if (!saitAfficher3D()) return vueCarte(i, numero, AVIS_3D)
  try {
    if (!globe) toile.replaceChildren(creer('p', 'Chargement du globe…', 'avis'))
    const [formes, { creerGlobe }] = await Promise.all([contours(), import('./globe.ts')])
    if (numero !== affichage) return
    const { valeurs, classe, legende } = classes(i)
    if (!globe) {
      const boite = creer('div', '', 'globe')
      toile.replaceChildren(boite)
      globe = creerGlobe(boite, formes, basculer)
    }
    toile.replaceChildren(globe.element, legende, creer('p', 'Faites tourner le globe. Cliquez sur un pays pour l’ajouter ou le retirer. Plus la valeur est haute, plus le pays est en relief.', 'avis'))
    globe.afficher((f) => {
      const l = f.pays ? valeurs.get(f.pays) : undefined
      return { classe: l ? classe(l.valeur) : 0, choisi: !!f.pays && choix.pays.includes(f.pays), ...lireContour(i, valeurs, f) }
    })
  } catch {
    if (numero !== affichage) return
    fermerGlobe()
    await vueCarte(i, numero, AVIS_3D)
  }
}

function rendre() {
  if (!donnees) return
  const numero = ++affichage
  if (vue !== 'globe') fermerGlobe()
  if (vue === 'courbes') vueCourbes(donnees)
  else if (vue === 'classement') vueClassement(donnees)
  else {
    void (vue === 'carte' ? vueCarte(donnees, numero) : vueGlobe(donnees, numero)).catch(() => {
      if (numero === affichage) toile.replaceChildren(creer('p', 'La carte ne se charge pas. Rechargez la page pour réessayer.', 'avis'))
    })
  }
}

/** Efface aussi les textes de l'indicateur précédent, qui ne correspondraient plus au menu. */
function signalerPanne() {
  affichage++
  donnees = undefined
  fermerGlobe()
  un('titre').textContent = menu.selectedOptions[0]?.text ?? ''
  for (const bloc of ['phrase', 'montants', 'definition', 'source', 'tableau']) un(bloc).replaceChildren()
  toile.replaceChildren(creer('p', 'Les données ne se chargent pas. Vérifiez la connexion, puis rechargez la page.', 'avis'))
}

async function actualiser() {
  menu.value = choix.indicateur
  dessinerPays()
  history.replaceState(null, '', ecrireAdresse(choix))
  const voulu = choix.indicateur
  const numero = ++demande
  toile.setAttribute('aria-busy', 'true')
  try {
    const i = await charger<Indicateur>(`donnees/pays/${voulu}.json`)
    if (numero !== demande) return
    donnees = i
    un('titre').textContent = i.titre
    un('phrase').textContent = typo(phrase(i, choix.pays, nom))
    const montants = phraseMontants(i, choix.pays, nom)
    un('montants').textContent = typo(montants ?? '')
    un('montants').hidden = !montants
    un('definition').textContent = i.definition
    const lien = creer('a', i.source.nom)
    lien.href = i.source.url
    un('source').replaceChildren('Source : ', lien, ` (${i.source.licence}). Données collectées le ${liste.dates[voulu]}.`)
    tableau(i)
    rendre()
  } catch {
    if (numero === demande) signalerPanne()
  } finally {
    if (numero === demande) toile.removeAttribute('aria-busy')
  }
}

menu.addEventListener('change', () => {
  choix = { ...choix, indicateur: menu.value }
  dire('')
  void actualiser()
})

un<HTMLFormElement>('ajout').addEventListener('submit', (e) => {
  e.preventDefault()
  const saisie = sansAccent(champ.value)
  if (!saisie) return dire("Écrivez le nom d'un pays.")
  const debut = liste.pays.filter((p) => sansAccent(p.nom).startsWith(saisie))
  const trouve = liste.pays.find((p) => sansAccent(p.nom) === saisie) ?? (debut.length === 1 ? debut[0] : undefined)
  if (!trouve) return dire(debut.length ? `Plusieurs pays possibles : ${debut.slice(0, 4).map((p) => p.nom).join(', ')}.` : `Aucun pays nommé « ${champ.value} ».`)
  if (choix.pays.includes(trouve.code)) return dire(`${trouve.nom} est déjà choisi.`)
  basculer(trouve.code)
  if (choix.pays.includes(trouve.code)) champ.value = ''
})

const onglets = [...racine.querySelectorAll<HTMLButtonElement>('[data-vue]')]
function ouvrir(onglet: HTMLButtonElement) {
  vue = onglet.dataset.vue!
  for (const o of onglets) {
    o.setAttribute('aria-selected', String(o === onglet))
    o.tabIndex = o === onglet ? 0 : -1
  }
  racine.querySelector('#vue')!.setAttribute('aria-labelledby', onglet.id)
  rendre()
}
onglets.forEach((o, n) => {
  o.addEventListener('click', () => ouvrir(o))
  o.addEventListener('keydown', (e) => {
    const sens = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!sens) return
    const suivant = onglets[(n + sens + onglets.length) % onglets.length]!
    suivant.focus()
    ouvrir(suivant)
  })
})

let largeur = toile.clientWidth
new ResizeObserver(() => {
  if (toile.clientWidth === largeur) return
  largeur = toile.clientWidth
  if (vue === 'courbes' || vue === 'carte') rendre()
}).observe(toile)

void actualiser()
