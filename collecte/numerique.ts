import { parse } from 'csv-parse/sync'
import { lireNombre } from '../src/format.ts'
import { lireFeuilles } from './classeurs.ts'
import { lignesCsv } from './datagouv.ts'
import { lireLignes, texte } from './lecteurs.ts'

/** Années du plan de fermeture du réseau en cuivre. */
export const FERMETURES = ['2025', '2026', '2027', '2028', '2029', '2030']

/** Une commune, ou un morceau de commune quand deux réseaux de fibre se la partagent. */
export interface Zone {
  commune: string
  nom: string
  departement: string
  locaux: number
  /** Locaux raccordables à la fibre ; null quand la case est vide. */
  fibre: number | null
  /** Locaux où le cuivre sera fermé à la fin de l'année, en cumul. */
  fermetures: Record<string, number>
}
export interface Zones {
  /** 2026-T2 */
  trimestre: string
  zones: Zone[]
}

export async function lireZones(flux: AsyncIterable<Uint8Array>): Promise<Zones> {
  const quoi = 'fibre et cuivre'
  const colonne = (annee: string) => `ferm_cu${annee.slice(2)}`
  const colonnes = ['insee_com', 'com_lib', 'insee_dep', 'locaux_arcep', 'locaux_ftth', ...FERMETURES.map(colonne), 'trimestre']
  const trimestres = new Set<string>()
  const zones: Zone[] = []
  for await (const l of lignesCsv(flux, { colonnes, quoi })) {
    trimestres.add(l.trimestre!)
    const lire = (c: string) => {
      const n = lireNombre(l[c])
      if (n === null && l[c]!.trim()) throw new Error(`${quoi} : case ${c} illisible, « ${l[c]} »`)
      return n
    }
    const exiger = (c: string) => {
      const n = lire(c)
      if (n === null) throw new Error(`${quoi} : case ${c} vide pour ${l.com_lib}`)
      return n
    }
    const derniere = FERMETURES.at(-1)!
    // Avant la dernière année, une case vide veut dire qu'aucun local n'est encore concerné.
    const fermetures = Object.fromEntries(FERMETURES.map((a) => [a, a === derniere ? exiger(colonne(a)) : (lire(colonne(a)) ?? 0)]))
    zones.push({ commune: l.insee_com!, nom: l.com_lib!, departement: l.insee_dep!, locaux: exiger('locaux_arcep'), fibre: lire('locaux_ftth'), fermetures })
  }
  const trimestre = /^(\d{4}) (T[1-4])$/.exec([...trimestres].join())
  if (!trimestre) throw new Error(`${quoi} : trimestre « ${[...trimestres].join()} » illisible`)
  return { trimestre: `${trimestre[1]}-${trimestre[2]}`, zones }
}

export interface LigneDeTrain {
  nom: string
  mesures: number
  /** Pages web chargées en moins de 10 secondes, en %. */
  taux: number
  /** Marge d'erreur, en points. */
  precision: number
}
export interface Mobile {
  /** Même mesure, par « lieu, situation ». */
  lieux: Record<string, number>
  lignes: LigneDeTrain[]
}

/** Le classeur écrit les villes en capitales, sans accents. */
const ACCENTS: Record<string, string> = { angouleme: 'angoulême', die: 'dié', etienne: 'étienne', st: 'saint', chambery: 'chambéry', bethune: 'béthune', hyeres: 'hyères', selestat: 'sélestat', ferrand: 'ferrand' }
const SIGLES = new Set(['LGV', 'CDG', 'MLV', 'TGV'])
const PETITS = new Set(['de', 'des', 'du', 'en', 'le', 'la', 'les'])
const TRAINS: Record<string, string> = { TGV: 'TGV', TER: 'TER', TET: 'Intercités', Train: 'Train' }

function nommerLigne(brut: string): string | null {
  const lu = /^(TGV|TER|TET|Train)\s+(.+)$/.exec(brut.trim())
  if (!lu) return null
  const mot = (m: string, i: number) => {
    if (SIGLES.has(m)) return m
    const [, article = '', reste = ''] = /^([DL]')?(.*)$/.exec(m)!
    const bas = ACCENTS[reste.toLowerCase()] ?? reste.toLowerCase()
    return article.toLowerCase() + (i > 0 && PETITS.has(bas) ? bas : bas.replace(/^\p{L}/u, (l) => l.toUpperCase()))
  }
  const gare = (nom: string) => nom.trim().split(/([\s-]+)/).map((m, i) => (i % 2 ? m : mot(m, i))).join('')
  return `${TRAINS[lu[1]!]} ${lu[2]!.split(/\s+-\s+/).map(gare).join(' – ')}`
}

export function lireMobile(classeur: Buffer): Mobile {
  const { 'Indicateurs globaux': globaux, 'KPI data par axe transport': axes } = lireFeuilles(classeur, ['Indicateurs globaux', 'KPI data par axe transport'])
  // Colonnes : profil, lieu, situation, service, indicateur, puis deux par opérateur, le nombre de mesures, la moyenne et sa précision.
  const web = globaux!.filter((l) => l[0] === '2G/3G/4G/5G' && l[3] === 'WEB' && /inférieur à 10\s?s/.test(String(l[4])))
  const lieux: Record<string, number> = {}
  for (const l of web) {
    const cle = `${String(l[1]).trim()}, ${String(l[2]).trim().toLowerCase()}`
    if (cle in lieux || typeof l[14] !== 'number') throw new Error(`enquête mobile : « ${cle} » en double ou illisible`)
    lieux[cle] = 100 * l[14]
  }
  const lignes = axes!.flatMap((l) => {
    const nom = l[0] === 'WEB' && /< 10\s?s/.test(String(l[1])) ? nommerLigne(String(l[3])) : null
    return nom && typeof l[12] === 'number' && typeof l[13] === 'number' && typeof l[14] === 'number' ? [{ nom, mesures: l[12], taux: 100 * l[13], precision: 100 * l[14] }] : []
  })
  if (!web.length || !lignes.length) throw new Error('enquête mobile : mesures introuvables')
  return { lieux, lignes }
}

export interface Alerte {
  /** 2025-01 */
  mois: string
  theme: string
  nombre: number
}
/** Le fichier de l'Arcep n'est pas en UTF-8. */
export function lireAlertes(contenu: Buffer): Alerte[] {
  const quoi = 'alertes'
  const [mois, nombre, theme] = ['Mois de dépôt', "Nombre d'alertes", 'Sous-thème principal']
  const csv = new TextDecoder('windows-1252').decode(contenu)
  const lignes = lireLignes(parse(csv, { columns: (noms: string[]) => noms.map((n) => n.trim()), delimiter: ';', skip_empty_lines: true }), [mois, nombre, theme], quoi)
  return lignes.map((l) => {
    const n = lireNombre(texte(l, nombre))
    if (n === null || !/^\d{4}-\d\d$/.test(texte(l, mois))) throw new Error(`${quoi} : ligne illisible`)
    return { mois: texte(l, mois), theme: texte(l, theme), nombre: n }
  })
}
