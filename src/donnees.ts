import isoPays from 'i18n-iso-countries'
import etat from '../data/etat.json'
import type { Communes } from './communes.ts'
import type { CommunesElections } from './elections.ts'
import type { CommunesFibre } from './fibre.ts'
import type { Etat, Indicateur, Question } from './modele.ts'
import { nomPays } from './noms-pays.ts'
import type { CommunesSorties } from './sorties.ts'

const ORDRE = [
  'energie-heure-de-pointe', 'energie-origine', 'energie-hiver-ete', 'energie-solaire-eolien',
  'immobilier-plus-cher', 'immobilier-maison-appartement', 'immobilier-evolution', 'immobilier-dpe',
  'climat-plus-chaud', 'climat-jours-chauds', 'climat-gel', 'climat-pluie',
  'croissance-richesse', 'croissance-annees', 'croissance-secteurs',
  'prix-hausses', 'prix-cent-euros', 'prix-inflation',
  'emploi-chomage', 'emploi-departements', 'emploi-salaires', 'emploi-femmes-hommes',
  'entreprises-creations', 'entreprises-secteurs', 'entreprises-faillites',
  'epargne-taux-logement', 'epargne-menages', 'epargne-livrets',
  'argent-public-dette', 'argent-public-depenses', 'argent-public-impot',
  'commerce-partenaires', 'commerce-produits', 'commerce-solde',
  'population-prenoms', 'population-naissances', 'population-departements', 'population-meres',
  'sante-esperance', 'sante-medecins', 'sante-medicaments', 'sante-deces',
  'solidarite-pauvrete', 'solidarite-ecart', 'solidarite-privations', 'solidarite-retraites', 'solidarite-accessibilite',
  'education-bac', 'education-generation', 'education-milieu', 'education-public-prive',
  'superieur-etudiants', 'superieur-villes', 'superieur-pays', 'superieur-theses',
  'eau-robinet', 'eau-robinet-departements', 'eau-usages', 'eau-baignade', 'eau-sauvetages', 'eau-secourus',
  'nature-sols', 'nature-terres', 'nature-foret', 'nature-oiseaux', 'nature-hirondelles', 'nature-especes',
  'risques-catastrophes', 'risques-air', 'risques-chaleur', 'risques-gaz', 'risques-dechets',
  'agriculture-bio', 'agriculture-bio-evolution', 'agriculture-cultures', 'agriculture-vaches', 'agriculture-pesticides', 'agriculture-empreinte',
  'transports-heures', 'transports-morts', 'transports-victimes', 'transports-covoiturage', 'transports-voitures', 'transports-carburants', 'transports-train', 'transports-avion',
  'numerique-fibre', 'numerique-fibre-departements', 'numerique-cuivre', 'numerique-mobile', 'numerique-trains', 'numerique-usages', 'numerique-sms', 'numerique-arnaques',
  'territoires-communes', 'territoires-permis', 'territoires-construction', 'territoires-secondaires', 'territoires-friches', 'territoires-travail', 'territoires-outre-mer',
  'elections-participation', 'elections-departements', 'elections-blancs', 'elections-listes', 'elections-une-voix', 'elections-femmes', 'elections-maires', 'elections-metiers', 'elections-partis',
  'justice-prisons', 'justice-etablissements', 'justice-motifs', 'justice-ages', 'justice-dehors', 'justice-depenses', 'justice-confiance', 'justice-infractions',
  'securite-delits', 'securite-cambriolages', 'securite-homicides', 'securite-quartier', 'securite-pompiers', 'securite-incendies', 'securite-defense', 'securite-femmes',
  'culture-sorties', 'culture-musees', 'culture-visites', 'culture-monuments', 'culture-siecles', 'culture-proprietaires', 'culture-livres', 'culture-journaux', 'culture-festivals',
  'sport-licences', 'sport-femmes', 'sport-ages', 'sport-equipements', 'sport-piscines', 'sport-europe', 'sport-associations', 'sport-projets',
  'tourisme-europe', 'tourisme-nuits', 'tourisme-saison', 'tourisme-logement', 'tourisme-destinations', 'tourisme-campings', 'tourisme-vacances', 'tourisme-autour',
  'monde-poids', 'monde-expatries', 'monde-arrivees', 'monde-origines', 'monde-departements', 'monde-raisons', 'monde-asile', 'monde-nationalite', 'monde-aide',
]
const ORDRE_INDICATEURS = [
  'pib-habitant', 'croissance', 'inflation', 'chomage', 'dette', 'transferts',
  'population', 'plus-65-ans', 'immigres', 'fecondite', 'esperance-vie', 'sante',
  'inegalites', 'education', 'femmes-parlement', 'recherche', 'homicides', 'defense',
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

export interface Pays {
  code: string
  nom: string
  numero: string
}
export const PAYS: Pays[] = [...new Set(INDICATEURS.flatMap((i) => Object.keys(i.valeurs)))]
  .map((code) => ({ code, nom: nomPays(code) ?? code, numero: isoPays.alpha3ToNumeric(code) ?? '' }))
  .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))

/** Les fichiers de communes, un par département, dans l'ordre des codes. */
const parDepartement = <T>(modules: Record<string, { default: unknown }>) =>
  Object.entries(modules)
    .map(([chemin, module]) => ({ code: /([^/]+)\.json$/.exec(chemin)![1]!, communes: module.default as T }))
    .sort((a, b) => a.code.localeCompare(b.code))
export const DEPARTEMENTS = parDepartement<Communes>(import.meta.glob('../data/documents/communes/*.json', { eager: true }))
export const DEPARTEMENTS_FIBRE = parDepartement<CommunesFibre>(import.meta.glob('../data/documents/fibre/*.json', { eager: true }))
export const DEPARTEMENTS_SORTIES = parDepartement<CommunesSorties>(import.meta.glob('../data/documents/sorties/*.json', { eager: true }))
export const DEPARTEMENTS_ELECTIONS = parDepartement<CommunesElections>(import.meta.glob('../data/documents/elections/*.json', { eager: true }))
