import { lirePeriode, nombre } from './format.ts'
import type { Point, Question, ThemePret } from './modele.ts'

export interface Chiffre {
  valeur: string
  nom: string
  detail: string
}

export function chiffresCles(theme: ThemePret, questions: Question[]): Chiffre[] {
  const q = (id: string) => {
    const trouvee = questions.find((x) => x.id === id)
    if (!trouvee) throw new Error(`question ${id} absente`)
    return trouvee
  }
  const points = (id: string, filtre: (p: Point) => boolean = () => true) => q(id).points.filter(filtre)

  if (theme === 'energie') {
    const annee = q('energie-origine').periode.fin
    const premiere = points('energie-origine')[0]!
    const pointe = Math.max(...points('energie-heure-de-pointe').map((p) => p.y ?? 0))
    const renouvelables = points('energie-solaire-eolien', (p) => p.x === annee).reduce((s, p) => s + (p.y ?? 0), 0)
    return [
      { valeur: nombre(premiere.y, '%'), nom: `de l'électricité vient de la filière ${premiere.x.toLowerCase()}`, detail: `en ${annee}` },
      { valeur: nombre(renouvelables, '%'), nom: "vient du soleil et du vent", detail: `en ${annee}` },
      { valeur: nombre(pointe / 1000, 'GW', 1), nom: "appelés à l'heure la plus chargée", detail: `moyenne ${annee}` },
    ]
  }

  if (theme === 'immobilier') {
    const national = points('immobilier-evolution', (p) => p.territoire === 'France').at(-1)!
    const [cher] = points('immobilier-plus-cher')
    const passoires = points('immobilier-dpe', (p) => p.x === 'F' || p.x === 'G').reduce((s, p) => s + (p.y ?? 0), 0)
    const { debut, fin } = q('immobilier-plus-cher').periode
    return [
      { valeur: nombre(national.y, '€'), nom: 'le mètre carré en France', detail: lirePeriode(national.x) },
      { valeur: nombre(cher!.y, '€'), nom: `le mètre carré, département de ${cher!.x}`, detail: `de ${debut.slice(0, 4)} à ${fin.slice(0, 4)}` },
      { valeur: nombre(passoires, '%', 1), nom: 'des logements diagnostiqués sont classés F ou G', detail: 'depuis juillet 2021' },
    ]
  }

  const dernier = (id: string) => points(id).at(-1)!
  const [t, c, g] = [dernier('climat-plus-chaud'), dernier('climat-jours-chauds'), dernier('climat-gel')]
  return [
    { valeur: nombre(t.y, '°C', 1), nom: 'de température moyenne dans 12 villes', detail: `en ${t.x}` },
    { valeur: nombre(c.y, 'jours'), nom: 'à 30 °C ou plus', detail: `en ${c.x}` },
    { valeur: nombre(g.y, 'jours'), nom: 'de gel', detail: `en ${g.x}` },
  ]
}
