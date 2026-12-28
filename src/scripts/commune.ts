import { chercher, estArrondissement, proposer, raconter, typesDe, type Communes } from '../communes.ts'
import { raconterElections, type CommunesElections } from '../elections.ts'
import { raconterFibre, type CommunesFibre } from '../fibre.ts'
import type { Question } from '../modele.ts'
import { raconterSorties, type CommunesSorties } from '../sorties.ts'
import { animer, dessiner } from './trace.ts'

const GRAPHIQUE: Question['graphique'] = { type: 'barres', unite: '', axeX: 'Catastrophe', decimales: 0 }

interface Liste {
  departement: string
  communes: Record<string, { nom: string }>
}
interface Reponse {
  nom: string
  texte: string
  /** Les barres à dessiner : une seule n'apprendrait rien de plus que la phrase. */
  points: { x: string; y: number }[]
}
/** Ce que l'on dit d'une commune, selon le sujet de la question. */
const SUJETS: Record<string, (liste: Liste, code: string) => Reponse> = {
  risques(liste, code) {
    const { communes, jusqua } = liste as Communes
    const commune = communes[code]!
    return { nom: commune.nom, texte: raconter(commune, jusqua), points: typesDe(commune).map(([x, y]) => ({ x, y })) }
  },
  fibre(liste, code) {
    const { communes, trimestre } = liste as CommunesFibre
    return { nom: communes[code]!.nom, texte: raconterFibre(communes[code]!, trimestre), points: [] }
  },
  sorties(liste, code) {
    const sorties = liste as CommunesSorties
    const commune = sorties.communes[code]!
    return { nom: commune.nom, texte: raconterSorties(commune, sorties), points: [] }
  },
  elections(liste, code) {
    const elections = liste as CommunesElections
    const commune = elections.communes[code]!
    return { nom: commune.nom, texte: raconterElections(commune, elections), points: [] }
  },
}

const zone = document.querySelector<HTMLElement>('[data-commune]')
if (zone) preparer(zone)

function preparer(zone: HTMLElement) {
  const departement = zone.querySelector('select')!
  const champ = zone.querySelector('input')!
  const nom = zone.querySelector<HTMLElement>('[data-commune-nom]')!
  const resultat = zone.querySelector<HTMLElement>('[data-commune-resultat]')!
  const figure = zone.querySelector<HTMLElement>('[data-commune-figure]')
  const toile = zone.querySelector<HTMLElement>('[data-commune-toile]')
  const repondre = SUJETS[zone.dataset.sujet!]!
  const chargees = new Map<string, Promise<Liste>>()
  let montree: Reponse | null = null
  let demande = 0

  /** Un fichier par département, chargé une fois ; une panne n'empêche pas de réessayer. */
  const charger = (code: string) => {
    const connue = chargees.get(code)
    if (connue) return connue
    const demandee = fetch(`${zone.dataset.commune}${code}.json`).then(async (r) => {
      if (!r.ok) throw new Error(String(r.status))
      return (await r.json()) as Liste
    })
    chargees.set(code, demandee)
    demandee.catch(() => chargees.delete(code))
    return demandee
  }

  const rendre = (anime: boolean) => {
    if (!montree || !toile?.clientWidth) return
    const svg = dessiner(GRAPHIQUE, montree.points, Math.floor(toile.clientWidth), `Reconnaissances en catastrophe naturelle, commune : ${montree.nom}`)
    toile.replaceChildren(...(svg ? [svg] : []))
    if (svg && anime) animer(svg)
  }

  const montrer = (texte: string, reponse: Reponse | null = null, ou = '') => {
    montree = reponse
    nom.hidden = !reponse
    nom.textContent = reponse ? `${reponse.nom} (${ou})` : ''
    resultat.textContent = texte
    if (!figure || !toile) return
    figure.hidden = !reponse || reponse.points.length < 2
    toile.replaceChildren()
    if (!figure.hidden) rendre(true)
  }

  const lire = async (code: string) => {
    const ordre = ++demande
    try {
      const communes = await charger(code)
      return ordre === demande ? communes : null
    } catch {
      if (ordre === demande) montrer("La liste des communes n'a pas pu être chargée. Vérifiez votre connexion, puis réessayez.")
      return null
    }
  }

  const adresse = (code: string | null) => history.replaceState(null, '', code ? `#commune=${code}` : location.pathname + location.search)

  const montrerCommune = (liste: Liste, code: string, precision = '') => {
    const reponse = repondre(liste, code)
    montrer(precision + reponse.texte, reponse, liste.departement)
  }

  const lister = (communes: Liste) =>
    zone.querySelector('datalist')!.replaceChildren(...Object.values(communes.communes).map((c) => new Option(c.nom, c.nom)))

  departement.addEventListener('change', async () => {
    demande++ // Une réponse encore en route ne doit plus s'afficher.
    // Une saisie faite avant de choisir le département est gardée.
    if (montree) champ.value = ''
    montrer('')
    adresse(null)
    zone.querySelector('datalist')!.replaceChildren()
    if (!departement.value) return
    const communes = await lire(departement.value)
    if (communes) lister(communes)
  })

  zone.querySelector('form')!.addEventListener('submit', async (e) => {
    e.preventDefault()
    demande++
    const saisie = champ.value.trim()
    adresse(null)
    if (!departement.value) return montrer("Choisissez d'abord votre département.")
    if (!saisie) return montrer('Écrivez le nom de votre commune.')
    const communes = await lire(departement.value)
    if (!communes) return
    const code = chercher(communes, saisie)
    if (code) {
      adresse(code)
      return montrerCommune(communes, code, estArrondissement(saisie) ? 'Ces chiffres portent sur la ville entière. ' : '')
    }
    const proches = proposer(communes, saisie)
    montrer(`Aucune commune « ${saisie} » dans ce département.${proches.length ? ` Noms proches : ${proches.join(', ')}.` : ' Une commune qui a fusionné porte son nouveau nom.'}`)
  })

  const depuisAdresse = async () => {
    const code = new URLSearchParams(location.hash.slice(1)).get('commune')
    if (!code) return
    const dep = code.startsWith('97') ? code.slice(0, 3) : code.slice(0, 2)
    if (![...departement.options].some((o) => o.value === dep)) return
    departement.value = dep
    const communes = await lire(dep)
    if (!communes) return
    lister(communes)
    const commune = communes.communes[code]
    champ.value = commune?.nom ?? ''
    if (commune) montrerCommune(communes, code)
    else montrer('')
  }
  addEventListener('hashchange', () => void depuisAdresse())
  void depuisAdresse()

  if (!toile) return
  let largeur = 0
  new ResizeObserver(() => {
    if (toile.clientWidth === largeur) return
    largeur = toile.clientWidth
    rendre(false)
  }).observe(toile)
}
