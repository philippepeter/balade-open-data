export type Valeur = number | null

export interface Point {
  x: string
  y: Valeur
  serie?: string
  /** Ce que désigne la valeur, écrit devant elle : un prénom pour une décennie. */
  nom?: string
  territoire?: string
}

export interface Source {
  nom: string
  url: string
  licence: string
}

export type ThemePret = 'energie' | 'immobilier' | 'climat' | 'croissance' | 'prix' | 'emploi' | 'entreprises' | 'epargne' | 'argent-public' | 'commerce' | 'population' | 'sante' | 'solidarite' | 'education' | 'superieur' | 'eau' | 'nature' | 'risques' | 'agriculture' | 'transports' | 'numerique' | 'territoires' | 'elections' | 'justice' | 'securite' | 'culture' | 'sport' | 'tourisme' | 'monde'

export interface Question {
  id: string
  theme: ThemePret
  titre: string
  retenir: string
  graphique: { type: 'courbe' | 'barres' | 'aires'; unite: string; /** Ce que comptent les barres quand ce n'est pas une unité simple : écrit au-dessus, les étiquettes restent nues. */ mesure?: string; axeX: string; /** Nombre de barres avant un saut dans le classement. */ coupure?: number; /** Précision de la source ; sinon choisie selon la valeur. */ decimales?: number }
  points: Point[]
  source: Source
  /** Quand la réponse croise deux jeux de données. */
  autreSource?: Source
  periode: { debut: string; fin: string }
  limite?: string
}

export interface Indicateur {
  id: string
  titre: string
  domaine: string
  unite: string
  definition: string
  source: Source
  /** Clé : code ISO alpha-3. Paires [année, valeur], par année croissante. */
  valeurs: Record<string, [annee: number, valeur: number][]>
  /** La même chose en milliards de dollars courants, pour une part du PIB. */
  montants?: Indicateur['valeurs']
}

export interface EtatSource {
  collecteLe: string
  statut: 'ok' | 'echec'
  erreur?: string
}

export type Etat = Record<string, EtatSource>
