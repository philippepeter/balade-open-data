import { Readable } from 'node:stream'
import type { ReadableStream } from 'node:stream/web'
import { createGunzip } from 'node:zlib'
import { parse } from 'csv-parse'
import { lireNombre, nombre } from '../../src/format.ts'
import type { Point, Question, Source } from '../../src/modele.ts'
import { telecharger, type Collecteur } from '../moteur.ts'
import { STATIONS } from '../stations.ts'

type Mesure = 'TM' | 'NBJTX30' | 'NBJGELEE' | 'RR'
export type LigneMens = { NUM_POSTE: string; AAAAMM: string } & Record<Mesure, string>

export { STATIONS }

const DEBUT = 1950
const REFERENCE = { debut: 1961, fin: 1990 }
const NORMALE = { debut: 1991, fin: 2020 }

const SOURCE: Source = {
  nom: 'Données climatologiques de base mensuelles, Météo-France',
  url: 'https://www.data.gouv.fr/datasets/6569b3d7d193b4daf2b43edc/',
  licence: 'Licence Ouverte 2.0',
}
const LIMITE =
  "Moyenne de 12 stations, mesures non corrigées des changements de matériel ou d'emplacement. Ce n'est pas l'indicateur climatique national officiel."

const moyenne = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length
const arrondir = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d

/** Bilan annuel par station : null si un des 12 mois manque ou est vide. */
function bilans(lignes: LigneMens[], mesure: Mesure) {
  const mois = new Map<string, number>()
  for (const l of lignes) {
    const v = lireNombre(l[mesure])
    if (v !== null) mois.set(`${l.NUM_POSTE.trim()}|${l.AAAAMM}`, v)
  }
  return (station: string, annee: number): number | null => {
    const valeurs: number[] = []
    for (let m = 1; m <= 12; m++) {
      const v = mois.get(`${station}|${annee}${String(m).padStart(2, '0')}`)
      if (v === undefined) return null
      valeurs.push(v)
    }
    const somme = valeurs.reduce((s, v) => s + v, 0)
    return mesure === 'TM' ? somme / 12 : somme
  }
}

/** Une année ne compte que si les 12 stations sont complètes, sinon la moyenne changerait de sens. */
function serie(lignes: LigneMens[], mesure: Mesure, anneeCourante: number): { annee: number; valeur: number }[] {
  const bilan = bilans(lignes, mesure)
  const resultat = []
  for (let annee = DEBUT; annee < anneeCourante; annee++) {
    const valeurs = STATIONS.map((s) => bilan(s.id, annee)).filter((v) => v !== null)
    if (valeurs.length === STATIONS.length) resultat.push({ annee, valeur: moyenne(valeurs) })
  }
  return resultat
}

function comparer(s: { annee: number; valeur: number }[]) {
  const reference = s.filter((x) => x.annee >= REFERENCE.debut && x.annee <= REFERENCE.fin)
  const recentes = s.slice(-10)
  if (!reference.length || recentes.length < 10) throw new Error('série climatique trop courte')
  return {
    avant: moyenne(reference.map((x) => x.valeur)),
    apres: moyenne(recentes.map((x) => x.valeur)),
    periode: `${recentes[0]!.annee}-${recentes.at(-1)!.annee}`,
  }
}

const enPoints = (s: { annee: number; valeur: number }[], d: number): Point[] =>
  s.map((x) => ({ x: String(x.annee), y: arrondir(x.valeur, d) }))

/** Les fichiers des deux dernières années sont refaits chaque jour, les autres chaque mois. */
const RECENTES = `${LIMITE} Les mesures des deux dernières années peuvent encore être corrigées.`

export function construireClimat(lignes: LigneMens[], anneeCourante: number): Question[] {
  const temperatures = serie(lignes, 'TM', anneeCourante)
  const chaleur = serie(lignes, 'NBJTX30', anneeCourante)
  const gel = serie(lignes, 'NBJGELEE', anneeCourante)
  const [t, c, g] = [comparer(temperatures), comparer(chaleur), comparer(gel)]
  const ecart = t.apres - t.avant
  const periode = (s: { annee: number }[]) => ({ debut: String(s[0]!.annee), fin: String(s.at(-1)!.annee) })
  const commun = { theme: 'climat' as const, source: SOURCE }
  const jours = (v: number) => nombre(v, 'jours')

  const bilanPluie = bilans(lignes, 'RR')
  const pluie = STATIONS.map(({ id, ville }) => {
    const annees = []
    for (let a = NORMALE.debut; a <= NORMALE.fin; a++) {
      const v = bilanPluie(id, a)
      if (v !== null) annees.push(v)
    }
    if (!annees.length) throw new Error(`aucune pluie pour ${ville}`)
    return { x: ville, y: Math.round(moyenne(annees)) }
  }).sort((a, b) => b.y - a.y)
  const [arrosee, seche] = [pluie[0]!, pluie.at(-1)!]

  return [
    {
      ...commun,
      id: 'climat-plus-chaud',
      titre: "Fait-il vraiment plus chaud qu'avant ?",
      retenir: `Il a fait en moyenne ${nombre(Math.abs(ecart), '°C', 1)} ${ecart >= 0 ? 'de plus' : 'de moins'} en ${t.periode} qu'en ${REFERENCE.debut}-${REFERENCE.fin} dans ces 12 villes.`,
      graphique: { type: 'courbe', unite: '°C', axeX: 'Année' },
      points: enPoints(temperatures, 2),
      periode: periode(temperatures),
      limite: RECENTES,
    },
    {
      ...commun,
      id: 'climat-jours-chauds',
      titre: 'Combien de jours de forte chaleur par an ?',
      retenir: `Ces villes comptent en moyenne ${jours(c.apres)} à 30 °C ou plus par an en ${c.periode}, contre ${jours(c.avant)} en ${REFERENCE.debut}-${REFERENCE.fin}.`,
      graphique: { type: 'barres', unite: 'jours', axeX: 'Année' },
      points: enPoints(chaleur, 1),
      periode: periode(chaleur),
      limite: RECENTES,
    },
    {
      ...commun,
      id: 'climat-gel',
      titre: 'Gèle-t-il encore autant ?',
      retenir: `Ces villes comptent en moyenne ${jours(g.apres)} de gel par an en ${g.periode}, contre ${jours(g.avant)} en ${REFERENCE.debut}-${REFERENCE.fin}.`,
      graphique: { type: 'barres', unite: 'jours', axeX: 'Année' },
      points: enPoints(gel, 1),
      periode: periode(gel),
      limite: RECENTES,
    },
    {
      ...commun,
      id: 'climat-pluie',
      titre: 'Dans quelles grandes villes pleut-il le plus ?',
      retenir: `${arrosee.x} reçoit en moyenne ${nombre(arrosee.y, 'mm')} de pluie par an, contre ${nombre(seche.y, 'mm')} à ${seche.x}, la moins arrosée des 12.`,
      graphique: { type: 'barres', unite: 'mm', axeX: 'Ville' },
      points: pluie,
      periode: { debut: String(NORMALE.debut), fin: String(NORMALE.fin) },
      limite: 'Cumul annuel moyen à la station de chaque ville, souvent située à son aéroport. Seules 12 villes sont comparées.',
    },
  ]
}

const FICHE = 'https://www.data.gouv.fr/api/1/datasets/6569b3d7d193b4daf2b43edc/'

async function lireFichier(url: string): Promise<LigneMens[]> {
  const reponse = await telecharger(url)
  if (!reponse.body) throw new Error(`réponse vide pour ${url}`)
  const ids = new Set(STATIONS.map((s) => s.id))
  const lignes: LigneMens[] = []
  const flux = Readable.fromWeb(reponse.body as ReadableStream)
  const gunzip = createGunzip()
  const lecteur = parse({ columns: true, delimiter: ';' })
  flux.on('error', (e) => lecteur.destroy(e))
  gunzip.on('error', (e) => lecteur.destroy(e))
  for await (const l of flux.pipe(gunzip).pipe(lecteur)) {
    if (!ids.has(l.NUM_POSTE.trim())) continue
    const { NUM_POSTE, AAAAMM, TM, NBJTX30, NBJGELEE, RR } = l
    lignes.push({ NUM_POSTE, AAAAMM, TM, NBJTX30, NBJGELEE, RR })
  }
  return lignes
}

export const climat: Collecteur = {
  nom: 'climat',
  async collecter() {
    const { resources } = (await (await telecharger(FICHE)).json()) as { resources: { url: string }[] }
    // Les années figurent dans le nom des fichiers et changent chaque hiver.
    const urls = STATIONS.flatMap(({ id }) =>
      ['previous-1950', 'latest'].map((periode) => {
        const debut = `MENSQ_${id.slice(0, 2)}_${periode}-`
        const url = resources.map((r) => r.url).find((u) => u.split('/').at(-1)!.startsWith(debut))
        if (!url) throw new Error(`fichier ${debut}* introuvable`)
        return url
      }),
    )
    const lignes: LigneMens[] = []
    for (let i = 0; i < urls.length; i += 6) lignes.push(...(await Promise.all(urls.slice(i, i + 6).map(lireFichier))).flat())
    return { questions: construireClimat(lignes, new Date().getFullYear()) }
  },
}
