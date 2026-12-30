import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { Etat, EtatSource, Indicateur, Question } from '../src/modele.ts'
import { controler, serialiser } from './controle.ts'

export interface Resultat {
  questions?: Question[]
  indicateurs?: Indicateur[]
  /** Autres fichiers du thème, par nom : écrits dans `documents/`. */
  documents?: Record<string, unknown>
}

export interface Collecteur {
  nom: string
  collecter(): Promise<Resultat>
}

/** L'état sur disque retient aussi les fichiers de chaque source, pour repérer une disparition. */
interface EtatDisque extends EtatSource {
  fichiers?: string[]
}

async function lireJson<T>(chemin: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(chemin, 'utf8')) as T
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw e
  }
}

async function ecrire(chemin: string, contenu: string) {
  await mkdir(dirname(chemin), { recursive: true })
  await writeFile(chemin + '.tmp', contenu)
  await rename(chemin + '.tmp', chemin)
}

async function lireAncien(dossier: string, fichiers: string[]): Promise<Resultat> {
  const ancien = { questions: [] as Question[], indicateurs: [] as Indicateur[], documents: {} as Record<string, unknown> }
  for (const f of fichiers) {
    const contenu = await lireJson<Question | Indicateur>(join(dossier, f))
    if (!contenu) continue
    const document = /^documents\/(.+)\.json$/.exec(f)?.[1]
    if (document) ancien.documents[document] = contenu
    else if ('points' in contenu) ancien.questions.push(contenu)
    else ancien.indicateurs.push(contenu)
  }
  return ancien
}

interface OptionsCollecte {
  /** Temps laissé à chaque source, en millisecondes. */
  limite?: number
  /** Source dont une baisse de volume est acceptée, après vérification humaine. */
  forcer?: string | undefined
}

const LIMITE = 5 * 60_000

/** Un serveur qui ne répond pas ne doit pas priver les autres sources de leur mise à jour. */
async function borner<T>(travail: Promise<T>, limite: number): Promise<T> {
  let minuterie: NodeJS.Timeout | undefined
  const alarme = new Promise<never>((_, refuser) => {
    minuterie = setTimeout(() => refuser(new Error(`pas de réponse complète en ${Math.round(limite / 1000)} s`)), limite)
  })
  try {
    return await Promise.race([travail, alarme])
  } finally {
    clearTimeout(minuterie)
  }
}

async function executerUne(c: Collecteur, dossier: string, avant: EtatDisque | undefined, maintenant: Date, { limite = LIMITE, forcer }: OptionsCollecte): Promise<EtatDisque> {
  try {
    const resultat = await borner(c.collecter(), limite)
    const erreurs = controler(resultat, forcer === c.nom ? null : await lireAncien(dossier, avant?.fichiers ?? []))
    if (erreurs.length) throw new Error(erreurs.join(' ; '))
    const fichiers: string[] = []
    for (const q of resultat.questions ?? []) {
      fichiers.push(`questions/${q.id}.json`)
      await ecrire(join(dossier, `questions/${q.id}.json`), serialiser(q))
    }
    for (const i of resultat.indicateurs ?? []) {
      fichiers.push(`pays/${i.id}.json`)
      await ecrire(join(dossier, `pays/${i.id}.json`), serialiser(i))
    }
    for (const [nom, contenu] of Object.entries(resultat.documents ?? {})) {
      fichiers.push(`documents/${nom}.json`)
      await ecrire(join(dossier, `documents/${nom}.json`), serialiser(contenu))
    }
    return { collecteLe: maintenant.toISOString(), statut: 'ok', fichiers }
  } catch (e) {
    const erreur = e instanceof Error ? e.message : String(e)
    return { collecteLe: avant?.collecteLe ?? '', statut: 'echec', erreur, ...(avant?.fichiers && { fichiers: avant.fichiers }) }
  }
}

export async function executer(collecteurs: Collecteur[], dossier: string, maintenant: Date, options: OptionsCollecte = {}): Promise<Etat> {
  const chemin = join(dossier, 'etat.json')
  const etat: Record<string, EtatDisque> = (await lireJson<Record<string, EtatDisque>>(chemin)) ?? {}
  for (const c of collecteurs) {
    etat[c.nom] = await executerUne(c, dossier, etat[c.nom], maintenant, options)
    await ecrire(chemin, JSON.stringify(etat, null, 2) + '\n')
  }
  return etat
}

const ESSAIS = 3
const DELAI = 60_000

const patienter = (ms: number) => new Promise((r) => setTimeout(r, ms))

interface Options {
  fetch?: typeof fetch
  pause?: number
  attendre?: (ms: number) => Promise<unknown>
}

const PAUSE_INCOHERENCE = 30_000
/** Un portail qui republie ses données répond quelques instants à côté : on lui redemande. `demander` a déjà ses propres essais. */
export async function redemander<R, T>(demander: () => Promise<R>, lire: (reponse: R) => T, options: Omit<Options, 'fetch'> = {}): Promise<T> {
  const { pause = PAUSE_INCOHERENCE, attendre = patienter } = options
  for (let essai = 1; ; essai++) {
    const reponse = await demander()
    try {
      return lire(reponse)
    } catch (e) {
      if (essai >= ESSAIS) throw e
      await attendre(pause)
    }
  }
}

const ATTENTE_DEBIT = 30_000
const ATTENTE_MAX = 60_000

/** Temps à laisser passer quand un serveur limite le débit. */
function attenteDebit(reponse: Response): number {
  const secondes = Number(reponse.headers.get('retry-after') ?? NaN)
  return secondes > 0 ? Math.min(1000 * secondes, ATTENTE_MAX) : ATTENTE_DEBIT
}

/** Échecs de suite par serveur : une fois en panne, il n'a plus qu'un essai court, pour laisser du temps aux autres sources. */
const echecs = new Map<string, number>()
const DELAI_PANNE = 20_000
/** Au-delà, un fichier est lu au fil de l'eau au lieu d'être gardé entier. */
const TAILLE_MAX = 150_000_000

/** Gardée entière, une réponse coupée en route peut être redemandée. */
async function garder(reponse: Response, gros: boolean): Promise<Response> {
  const taille = Number(reponse.headers.get('content-length') ?? NaN)
  if (gros ? !(taille <= TAILLE_MAX) : taille > TAILLE_MAX) return reponse
  return new Response(await reponse.arrayBuffer(), { status: reponse.status, headers: reponse.headers })
}

/** Le délai couvre aussi la lecture du corps : les gros fichiers en demandent un plus long. */
export async function telecharger(url: string, options: Options & { delai?: number } = {}): Promise<Response> {
  const { fetch: appeler = fetch, pause = 2000, attendre = patienter } = options
  const { host } = new URL(url)
  const enPanne = (echecs.get(host) ?? 0) >= ESSAIS
  const delai = enPanne ? DELAI_PANNE : (options.delai ?? DELAI)
  let derniere: unknown
  let attente = 0
  for (let essai = 1; essai <= (enPanne ? 1 : ESSAIS); essai++) {
    if (essai > 1) await attendre(attente || pause * (essai - 1))
    attente = 0
    let reponse: Response
    try {
      reponse = await appeler(url, { signal: AbortSignal.timeout(delai), headers: { 'user-agent': 'balade-open-data/1.0' } })
      if (reponse.ok) {
        const gardee = await garder(reponse, options.delai !== undefined)
        echecs.delete(host)
        return gardee
      }
    } catch (e) {
      derniere = e
      echecs.set(host, (echecs.get(host) ?? 0) + 1)
      continue
    }
    const motif = (await reponse.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200)
    derniere = new Error(`${reponse.status} pour ${url}${motif && ` : ${motif}`}`)
    if (reponse.status === 429) attente = attenteDebit(reponse)
    else if (reponse.status < 500) break
    else echecs.set(host, (echecs.get(host) ?? 0) + 1)
  }
  throw derniere
}
