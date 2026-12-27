import { chercher, proposer, raconter, typesDe, type Commune, type Communes } from '../communes.ts'
import type { Question } from '../modele.ts'
import { animer, dessiner } from './trace.ts'

const GRAPHIQUE: Question['graphique'] = { type: 'barres', unite: '', axeX: 'Catastrophe', decimales: 0 }

const zone = document.querySelector<HTMLElement>('[data-commune]')
if (zone) preparer(zone)

function preparer(zone: HTMLElement) {
  const departement = zone.querySelector('select')!
  const champ = zone.querySelector('input')!
  const nom = zone.querySelector<HTMLElement>('[data-commune-nom]')!
  const resultat = zone.querySelector<HTMLElement>('[data-commune-resultat]')!
  const figure = zone.querySelector<HTMLElement>('[data-commune-figure]')!
  const toile = zone.querySelector<HTMLElement>('[data-commune-toile]')!
  const chargees = new Map<string, Promise<Communes>>()
  let montree: Commune | null = null
  let demande = 0

  /** Un fichier par département, chargé une fois ; une panne n'empêche pas de réessayer. */
  const charger = (code: string) => {
    const connue = chargees.get(code)
    if (connue) return connue
    const demandee = fetch(`${zone.dataset.commune}${code}.json`).then(async (r) => {
      if (!r.ok) throw new Error(String(r.status))
      return (await r.json()) as Communes
    })
    chargees.set(code, demandee)
    demandee.catch(() => chargees.delete(code))
    return demandee
  }

  const rendre = (anime: boolean) => {
    if (!montree || !toile.clientWidth) return
    const points = typesDe(montree).map(([x, y]) => ({ x, y }))
    const svg = dessiner(GRAPHIQUE, points, Math.floor(toile.clientWidth), `Reconnaissances en catastrophe naturelle, commune : ${montree.nom}`)
    toile.replaceChildren(...(svg ? [svg] : []))
    if (svg && anime) animer(svg)
  }

  const montrer = (texte: string, commune: Commune | null = null, ou = '') => {
    montree = commune
    nom.hidden = !commune
    nom.textContent = commune ? `${commune.nom} (${ou})` : ''
    resultat.textContent = texte
    // Une seule barre n'apprend rien de plus que la phrase.
    figure.hidden = !commune || Object.keys(commune.types).length < 2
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

  const lister = (communes: Communes) =>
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
      return montrer(raconter(communes.communes[code]!, communes.jusqua), communes.communes[code]!, communes.departement)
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
    if (commune) montrer(raconter(commune, communes.jusqua), commune, communes.departement)
    else montrer('')
  }
  addEventListener('hashchange', () => void depuisAdresse())
  void depuisAdresse()

  let largeur = 0
  new ResizeObserver(() => {
    if (toile.clientWidth === largeur) return
    largeur = toile.clientWidth
    rendre(false)
  }).observe(toile)
}
