import { nombre } from '../format.ts'
import type { Rangee } from '../profondeur.ts'
import type { Relief } from './relief3d.ts'

export interface Donnees {
  annees: number[]
  rangees: Rangee[]
  /** Codes des pays nommés sur un petit écran. */
  reperes: string[]
}

const racine = document.querySelector<HTMLElement>('[data-profondeur]')!
const un = <T extends Element>(nom: string) => racine.querySelector<T>(`[data-${nom}]`)!
const donnees = JSON.parse(un('relief').textContent!) as Donnees
const [zone, fixe, pays, annee, mouvement] = [un<HTMLElement>('zone'), un<SVGSVGElement>('fixe'), un<HTMLSelectElement>('pays'), un<HTMLInputElement>('annee'), un<HTMLButtonElement>('mouvement')]
let relief: Relief | undefined

function lire() {
  const [l, c] = [Number(pays.value), Number(annee.value)]
  const { nom, valeurs } = donnees.rangees[l]!
  const v = valeurs[c]!
  un('valeur').textContent = nombre(v, v < 2 ? 'tonne' : 'tonnes', 1)
  un('detail').textContent = `de CO₂ par habitant, ${nom}, ${donnees.annees[c]}`
  annee.setAttribute('aria-valuetext', String(donnees.annees[c]))
  fixe.querySelectorAll('path').forEach((p, i) => p.classList.toggle('choisi', i === l))
  relief?.choisir(l, c)
}
pays.addEventListener('change', lire)
annee.addEventListener('input', lire)
lire()

function revenirAuDessin() {
  relief?.detruire()
  relief = undefined
  fixe.style.display = ''
  mouvement.hidden = true
}

/** Le texte et le dessin fixe s'affichent d'abord ; la 3D les rejoint quand la page est au calme. */
async function passerEn3D() {
  const toile = document.createElement('canvas')
  const contexte = toile.getContext('webgl2', { antialias: true, alpha: true })
  if (!contexte) return
  const { creerRelief } = await import('./relief3d.ts')
  relief = creerRelief(zone, toile, contexte, donnees, (l, c) => {
    pays.value = String(l)
    annee.value = String(c)
    lire()
  })
  fixe.style.display = 'none'
  toile.addEventListener('webglcontextlost', revenirAuDessin)
  mouvement.hidden = !relief.animable
  mouvement.addEventListener('click', () => {
    mouvement.textContent = relief?.basculer() ? 'Arrêter le mouvement' : 'Reprendre le mouvement'
  })
  lire()
}
const econome = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
// Hors ligne ou en cas de panne, le dessin fixe reste en place.
if (!econome) (window.requestIdleCallback ?? setTimeout)(() => void passerEn3D().catch(revenirAuDessin))
