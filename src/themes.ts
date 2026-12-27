import type { ThemePret } from './modele.ts'

export interface Univers {
  id: string
  nom: string
}

export interface Theme {
  id: string
  nom: string
  univers: string
  pret: boolean
  voirAussi: string[]
}

export const UNIVERS: Univers[] = [
  { id: 'vivre', nom: 'Vivre et apprendre' },
  { id: 'economie', nom: "L'économie" },
  { id: 'planete', nom: 'La planète' },
  { id: 'circuler', nom: 'Circuler et se connecter' },
  { id: 'public', nom: 'La vie publique' },
  { id: 'sortir', nom: 'Sortir et découvrir' },
]

const PRETS = new Set<string>(['energie', 'immobilier', 'climat', 'croissance', 'prix', 'emploi', 'entreprises', 'epargne', 'argent-public', 'commerce', 'population', 'sante', 'solidarite', 'education', 'superieur', 'eau', 'nature', 'risques', 'agriculture', 'transports', 'numerique', 'territoires', 'elections', 'justice', 'securite', 'culture', 'sport', 'tourisme', 'monde'] satisfies ThemePret[])

const liste: [univers: string, id: string, nom: string, voirAussi: string[]][] = [
  ['vivre', 'population', 'Population et prénoms', ['sante', 'monde']],
  ['vivre', 'sante', 'Santé', ['population', 'eau']],
  ['vivre', 'solidarite', 'Revenus et solidarité', ['prix', 'emploi']],
  ['vivre', 'immobilier', 'Logement et immobilier', ['energie', 'climat']],
  ['vivre', 'education', 'Éducation', ['superieur', 'solidarite']],
  ['vivre', 'superieur', 'Enseignement supérieur et recherche', ['education', 'emploi']],
  ['economie', 'croissance', 'Croissance et activité', ['entreprises', 'commerce']],
  ['economie', 'prix', "Prix et pouvoir d'achat", ['emploi', 'epargne']],
  ['economie', 'emploi', 'Emploi, salaires et formation', ['prix', 'superieur']],
  ['economie', 'entreprises', 'Entreprises', ['croissance', 'emploi']],
  ['economie', 'epargne', 'Épargne, crédit et monnaie', ['immobilier', 'prix']],
  ['economie', 'argent-public', 'Argent public', ['croissance', 'elections']],
  ['economie', 'commerce', 'Commerce extérieur', ['croissance', 'monde']],
  ['planete', 'energie', 'Énergie', ['climat', 'immobilier']],
  ['planete', 'climat', 'Climat et météo', ['energie', 'immobilier']],
  ['planete', 'eau', 'Eau et mer', ['climat', 'nature']],
  ['planete', 'nature', 'Nature et biodiversité', ['eau', 'agriculture']],
  ['planete', 'risques', 'Pollution, déchets et risques', ['climat', 'sante']],
  ['planete', 'agriculture', 'Agriculture et alimentation', ['nature', 'sante']],
  ['circuler', 'transports', 'Transports et routes', ['energie', 'territoires']],
  ['circuler', 'numerique', 'Numérique et télécoms', ['territoires', 'entreprises']],
  ['circuler', 'territoires', 'Territoires et urbanisme', ['immobilier', 'transports']],
  ['public', 'elections', 'Élections et politique', ['argent-public', 'justice']],
  ['public', 'justice', 'Justice et droit', ['securite', 'elections']],
  ['public', 'securite', 'Sécurité, secours et défense', ['justice', 'risques']],
  ['sortir', 'culture', 'Culture, médias et patrimoine', ['tourisme', 'education']],
  ['sortir', 'sport', 'Sport et associations', ['sante', 'culture']],
  ['sortir', 'tourisme', 'Tourisme et loisirs', ['culture', 'transports']],
  ['sortir', 'monde', 'La France et le monde', ['commerce', 'population']],
]

export const THEMES: Theme[] = liste.map(([univers, id, nom, voirAussi]) => ({ id, nom, univers, pret: PRETS.has(id), voirAussi }))
