import isoPays from 'i18n-iso-countries'
import francais from 'i18n-iso-countries/langs/fr.json'
import etat from '../data/etat.json'
import type { Etat, Indicateur, Question } from './modele.ts'

const ORDRE = [
  'energie-heure-de-pointe', 'energie-origine', 'energie-hiver-ete', 'energie-solaire-eolien',
  'immobilier-plus-cher', 'immobilier-maison-appartement', 'immobilier-evolution', 'immobilier-dpe',
  'climat-plus-chaud', 'climat-jours-chauds', 'climat-gel', 'climat-pluie',
  'croissance-richesse', 'croissance-annees', 'croissance-secteurs',
  'prix-hausses', 'prix-cent-euros', 'prix-inflation',
  'emploi-chomage', 'emploi-departements', 'emploi-salaires', 'emploi-femmes-hommes',
]
const ORDRE_INDICATEURS = [
  'pib-habitant', 'croissance', 'inflation', 'chomage', 'dette',
  'population', 'plus-65-ans', 'fecondite', 'esperance-vie', 'sante',
  'inegalites', 'education', 'femmes-parlement', 'recherche',
  'co2-habitant', 'renouvelables', 'forets', 'co2-electricite', 'internet',
]
const ranger = <T extends { id: string }>(liste: T[], ordre: string[]) => liste.sort((a, b) => ordre.indexOf(a.id) - ordre.indexOf(b.id))

const fichiers = <T>(modules: Record<string, { default: unknown }>) => Object.values(modules).map((m) => m.default as T)

export const QUESTIONS = ranger(fichiers<Question>(import.meta.glob('../data/questions/*.json', { eager: true })), ORDRE)
export const INDICATEURS = ranger(fichiers<Indicateur>(import.meta.glob('../data/pays/*.json', { eager: true })), ORDRE_INDICATEURS)

const ETAT: Etat = etat as Etat
const COLLECTEURS: Record<string, string> = { dette: 'dette', 'co2-electricite': 'electricite' }
export const collecteQuestion = (q: Question) => ETAT[q.theme]!.collecteLe
export const collecteIndicateur = (i: Indicateur) => ETAT[COLLECTEURS[i.id] ?? 'pays']!.collecteLe

isoPays.registerLocale(francais)
/** Noms absents de la liste ISO, ou plus courants en français. */
const NOMS: Record<string, string> = {
  XKX: 'Kosovo', CHI: 'Îles Anglo-Normandes', USA: 'États-Unis', GBR: 'Royaume-Uni', RUS: 'Russie',
  KOR: 'Corée du Sud', PRK: 'Corée du Nord', IRN: 'Iran', SYR: 'Syrie', LAO: 'Laos', VNM: 'Viêt Nam', CZE: 'Tchéquie',
  TWN: 'Taïwan', PSE: 'Palestine', TZA: 'Tanzanie', MDA: 'Moldavie', MKD: 'Macédoine du Nord', FSM: 'Micronésie',
  BOL: 'Bolivie', VEN: 'Venezuela', BRN: 'Brunei',
}

export interface Pays {
  code: string
  nom: string
  numero: string
}
export const PAYS: Pays[] = [...new Set(INDICATEURS.flatMap((i) => Object.keys(i.valeurs)))]
  .map((code) => ({ code, nom: NOMS[code] ?? isoPays.getName(code, 'fr') ?? code, numero: isoPays.alpha3ToNumeric(code) ?? '' }))
  .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))
