import type { Indicateur, Question } from '../src/modele.ts'
import type { Resultat } from './moteur.ts'

const TAILLE_MAX = 200_000
const PART_MINIMALE = 0.8

const PART_MINIMALE_PAYS = 0.95

/** Bornes larges par unité : elles arrêtent une valeur corrompue, pas un record. */
const BORNES: Record<string, [min: number, max: number]> = {
  '%': [0, 100],
  '°C': [-10, 35],
  '€/m²': [100, 50_000],
  MW: [0, 200_000],
  jours: [0, 366],
  mm: [0, 5000],
  ans: [10, 110],
  '€': [0, 1_000_000],
  'Md€': [0, 5000],
  'µg/m³': [0, 200],
  kg: [0, 1000],
}

/** Un pourcentage n'est pas toujours une part : ceux-ci peuvent être négatifs ou dépasser 100. */
const BORNES_QUESTION: Record<string, [min: number, max: number]> = {
  'croissance-annees': [-25, 25],
  'prix-hausses': [-90, 300],
  'prix-inflation': [-5, 30],
  'epargne-livrets': [-5, 30],
  'argent-public-dette': [0, 250],
  'population-departements': [-10, 10],
  'nature-oiseaux': [0, 400],
  'transports-carburants': [0.3, 5],
  'territoires-outre-mer': [50, 250],
}

const mesures = (q: Question) => q.points.filter((p) => p.y !== null).length
const compter = (i: Indicateur) => Object.values(i.valeurs).reduce((n, v) => n + v.length, 0)

function controlerQuestion(q: Question): string[] {
  const erreurs: string[] = []
  if (!q.titre.trim().endsWith('?')) erreurs.push(`${q.id} : le titre n'est pas une question`)
  if (q.points.some((p) => p.y !== null && !Number.isFinite(p.y))) erreurs.push(`${q.id} : valeur illisible`)
  const [min, max] = BORNES_QUESTION[q.id] ?? BORNES[q.graphique.unite] ?? [-Infinity, Infinity]
  const hors = q.points.find((p) => p.y !== null && (p.y < min || p.y > max))
  if (hors) erreurs.push(`${q.id} : ${hors.y} ${q.graphique.unite} est invraisemblable (${hors.x})`)
  if (!mesures(q)) erreurs.push(`${q.id} : aucune valeur`)
  return erreurs
}

function controlerIndicateur(i: Indicateur): string[] {
  if (compter(i) === 0) return [`${i.id} : aucune valeur`]
  const illisible = Object.values(i.valeurs).some((s) => s.some(([, v]) => !Number.isFinite(v)))
  return illisible ? [`${i.id} : valeur illisible`] : []
}

export function serialiser(objet: unknown): string {
  return JSON.stringify(objet) + '\n'
}

const octets = ({ contenu }: { contenu: unknown }) => Buffer.byteLength(serialiser(contenu))

function comparer<T extends { id: string }>(nouveaux: T[], anciens: T[], taille: (t: T) => number): string[] {
  return anciens.flatMap((ancien) => {
    const nouveau = nouveaux.find((n) => n.id === ancien.id)
    if (!nouveau) return [`${ancien.id} : a disparu`]
    return taille(nouveau) < PART_MINIMALE * taille(ancien)
      ? [`${ancien.id} : ${taille(nouveau)} valeurs au lieu de ${taille(ancien)}`]
      : []
  })
}

function comparerPeriode(nouveau: Question, ancien?: Question): string[] {
  return ancien && nouveau.periode.fin < ancien.periode.fin
    ? [`${nouveau.id} : s'arrête à ${nouveau.periode.fin}, avant la version publiée (${ancien.periode.fin})`]
    : []
}

function comparerPays(nouveau: Indicateur, ancien?: Indicateur): string[] {
  if (!ancien) return []
  const [n, a] = [Object.keys(nouveau.valeurs).length, Object.keys(ancien.valeurs).length]
  return [
    ...(ancien.valeurs.FRA && !nouveau.valeurs.FRA ? [`${nouveau.id} : la France a disparu`] : []),
    ...(n < PART_MINIMALE_PAYS * a ? [`${nouveau.id} : ${n} pays au lieu de ${a}`] : []),
  ]
}

/** Liste les raisons de refuser une collecte ; vide si tout est valide. */
export function controler(nouveau: Resultat, ancien: Resultat | null): string[] {
  const questions = nouveau.questions ?? []
  const indicateurs = nouveau.indicateurs ?? []
  const documents = (r: Resultat | null) => Object.entries(r?.documents ?? {}).map(([id, contenu]) => ({ id, contenu }))
  if (questions.length + indicateurs.length === 0) return ['résultat vide']
  return [
    ...questions.flatMap(controlerQuestion),
    ...indicateurs.flatMap(controlerIndicateur),
    ...[...questions.map((q) => ({ id: q.id, contenu: q })), ...indicateurs.map((i) => ({ id: i.id, contenu: i })), ...documents(nouveau)]
      .filter((o) => octets(o) >= TAILLE_MAX)
      .map((o) => `${o.id} : fichier trop lourd`),
    ...comparer(questions, ancien?.questions ?? [], mesures),
    ...questions.flatMap((q) => comparerPeriode(q, ancien?.questions?.find((a) => a.id === q.id))),
    ...indicateurs.flatMap((i) => comparerPays(i, ancien?.indicateurs?.find((a) => a.id === i.id))),
    ...comparer(indicateurs, ancien?.indicateurs ?? [], compter),
    ...comparer(documents(nouveau), documents(ancien), octets),
  ]
}
