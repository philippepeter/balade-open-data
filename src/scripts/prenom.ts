import type { Point, Question } from '../modele.ts'
import { ecrituresDe, raconter, trouver, type Prenoms } from '../prenoms.ts'
import { seriesDe } from '../reperes.ts'
import { lignesTableau } from './tableau.ts'
import { animer, dessiner } from './trace.ts'

const GRAPHIQUE: Question['graphique'] = { type: 'courbe', unite: '', axeX: 'Année', decimales: 0 }

const zone = document.querySelector<HTMLElement>('[data-prenom]')
if (zone) preparer(zone)

function preparer(zone: HTMLElement) {
  const champ = zone.querySelector('input')!
  const resultat = zone.querySelector<HTMLElement>('[data-prenom-resultat]')!
  const figure = zone.querySelector<HTMLElement>('[data-prenom-figure]')!
  const toile = zone.querySelector<HTMLElement>('[data-prenom-toile]')!
  let liste: Promise<Prenoms> | undefined
  let trace: { points: Point[]; nom: string } | null = null
  let demande = 0

  /** Chargée au premier usage du champ ; une panne n'empêche pas de réessayer. */
  const charger = () => {
    liste ??= fetch(zone.dataset.prenom!).then(async (r) => {
      if (!r.ok) throw new Error(String(r.status))
      const prenoms = (await r.json()) as Prenoms
      zone.querySelector('datalist')!.replaceChildren(...ecrituresDe(prenoms).map((nom) => new Option(nom, nom)))
      return prenoms
    })
    liste.catch(() => (liste = undefined))
    return liste
  }

  const rendre = (anime: boolean) => {
    if (!trace || !toile.clientWidth) return
    const svg = dessiner(GRAPHIQUE, trace.points, Math.floor(toile.clientWidth), `Naissances par an avec le prénom ${trace.nom}`)
    toile.replaceChildren(...(svg ? [svg] : []))
    if (svg && anime) animer(svg)
  }

  const chercher = async (saisie: string) => {
    const ordre = ++demande
    const montrer = (texte: string, trouve: typeof trace = null) => {
      trace = trouve
      resultat.textContent = texte
      figure.hidden = !trouve
      if (!trouve) toile.replaceChildren()
    }
    if (!saisie) return montrer('Écrivez un prénom pour voir sa courbe.')
    let prenoms: Prenoms
    try {
      prenoms = await charger()
    } catch {
      if (ordre === demande) montrer("La liste des prénoms n'a pas pu être chargée. Vérifiez votre connexion, puis réessayez.")
      return
    }
    if (ordre !== demande) return
    const trouve = trouver(prenoms, saisie)
    if (!trouve) return montrer(`« ${saisie} » n'a jamais été dans les ${prenoms.rangs} premiers prénoms de l'année depuis ${prenoms.debut}.`)
    montrer(raconter(trouve, prenoms), trouve)
    figure.querySelector('.legende')!.replaceChildren(...seriesDe(trouve.points).map((serie, i) => {
      const li = document.createElement('li')
      const pastille = document.createElement('i')
      pastille.style.setProperty('--c', `var(--serie-${i + 1})`)
      li.append(pastille, serie)
      return li
    }))
    figure.querySelector('tbody')!.replaceChildren(...lignesTableau(trouve.points, GRAPHIQUE, true))
    rendre(true)
  }

  champ.addEventListener('focus', () => void charger().catch(() => {}), { once: true })
  zone.querySelector('form')!.addEventListener('submit', (e) => {
    e.preventDefault()
    const saisie = champ.value.trim()
    // Un fragment, contrairement à « ?prenom= », n'est jamais envoyé au serveur.
    history.replaceState(null, '', saisie ? `#prenom=${encodeURIComponent(saisie)}` : location.pathname + location.search)
    void chercher(saisie)
  })
  const depuisAdresse = () => {
    const saisie = new URLSearchParams(location.hash.slice(1)).get('prenom')?.trim()
    if (!saisie) return
    champ.value = saisie
    void chercher(saisie)
  }
  addEventListener('hashchange', depuisAdresse)
  depuisAdresse()

  let largeur = 0
  new ResizeObserver(() => {
    if (toile.clientWidth === largeur) return
    largeur = toile.clientWidth
    rendre(false)
  }).observe(toile)
}
