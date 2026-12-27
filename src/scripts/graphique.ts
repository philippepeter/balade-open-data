import type { Point, Question } from '../modele.ts'
import { seriesDe } from '../reperes.ts'
import { lignesTableau } from './tableau.ts'
import { animer, dessiner } from './trace.ts'

for (const figure of document.querySelectorAll<HTMLElement>('[data-graphique]')) {
  const { graphique, points } = JSON.parse(figure.querySelector('[data-donnees]')!.textContent!) as Pick<Question, 'graphique' | 'points'>
  const toile = figure.querySelector<HTMLElement>('[data-toile]')!
  const choix = figure.querySelector<HTMLSelectElement>('[data-territoire]')
  const visibles = () => (choix ? points.filter((p) => p.territoire === choix.value) : points)

  const rendre = (anime: boolean) => {
    const svg = dessiner(graphique, visibles(), Math.floor(toile.clientWidth), figure.getAttribute('aria-label') ?? '')
    if (svg) {
      toile.replaceChildren(svg)
      if (anime) animer(svg)
    } else {
      const vide = document.createElement('p')
      vide.className = 'vide'
      vide.textContent = `${choix?.value ?? 'Donnée'} : prix non disponible dans cette source.`
      toile.replaceChildren(vide)
    }
  }

  const remplirTableau = (liste: Point[]) => {
    figure.querySelector('[data-lignes]')!.replaceChildren(...lignesTableau(liste, graphique, seriesDe(points).length > 1))
  }

  // Le navigateur peut restaurer un choix précédent au rechargement.
  if (choix) remplirTableau(visibles())
  choix?.addEventListener('change', () => {
    rendre(true)
    remplirTableau(visibles())
  })

  let largeur = 0
  new ResizeObserver(() => {
    if (toile.clientWidth === largeur || !toile.clientWidth) return
    const premier = largeur === 0
    largeur = toile.clientWidth
    rendre(premier)
  }).observe(toile)
}
