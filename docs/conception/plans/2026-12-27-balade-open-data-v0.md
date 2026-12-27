# Balade open data V0 : plan de réalisation

**Goal:** Mettre en ligne un site statique avec les thèmes Énergie, Immobilier et Climat, un comparateur de pays et l'annonce des 26 thèmes à venir.

**Architecture:** Un collecteur Node écrit des JSON contrôlés dans `data/`. Astro lit ces fichiers et génère le site. Une action GitHub lance la collecte chaque nuit, enregistre les changements et publie.

**Tech Stack:** Node 22, TypeScript, Astro 7.5, Observable Plot 0.6, Three.js, csv-parse, world-atlas, i18n-iso-countries, Vitest 5, Playwright 1.66 (fichier de verrouillage versionné).

**Spec:** `docs/conception/specs/2026-12-27-balade-open-data-design.md`

## Global Constraints

- Site et textes en français ; code en français pour les noms du domaine.
- Aucune clé d'API, aucun traceur, aucun compte.
- Une donnée absente vaut `null` et s'affiche « non disponible », jamais 0.
- Chaque question affiche titre interrogatif, graphique, phrase calculée, source, période et date de collecte.
- Chaque fichier JSON fait moins de 200 Ko.
- Une année incomplète n'est jamais comparée à une année complète.
- Mobile et ordinateur, thèmes clair et sombre, alternative textuelle (tableau) pour chaque graphique.
- Site servi sous `/<nom-du-dépôt>/` : tous les liens passent par `import.meta.env.BASE_URL`.

## Review Focus

1. Une API répond 200 avec un contenu vide ou tronqué : la dernière version valide reste en place (tâche 2).
2. Alsace, Moselle et Mayotte sont vides dans DVF : « non disponible », pas 0 € (tâche 4).
3. L'année en cours est partielle : elle est exclue des comparaisons annuelles (tâches 3 et 5).
4. Une adresse de comparateur contient un pays ou un indicateur inconnu : il est ignoré et la page reste utilisable (tâche 7).
5. Une source est en panne : les autres sont publiées et l'ancienne date reste affichée (tâche 2).

## Fichiers

| Chemin | Rôle |
|---|---|
| `src/modele.ts` | Types partagés |
| `src/format.ts` | Nombres et dates en français |
| `collecte/moteur.ts`, `collecte/controle.ts`, `collecte/index.ts` | Exécution, contrôles, commande |
| `collecte/sources/{energie,immobilier,climat,pays}.ts` | Une source chacun |
| `data/questions/<id>.json`, `data/pays/<id>.json`, `data/etat.json` | Données produites |
| `src/themes.ts` | Les 29 thèmes, 6 univers et passerelles |
| `src/components/`, `src/pages/` | Site |
| `tests/`, `tests/extraits/`, `e2e/` | Tests et extraits réels |
| `.github/workflows/{verifier,publier}.yml` | Automatisation |

---

### Task 1: Socle, types et formats

**Files:** Create `package.json`, `tsconfig.json`, `astro.config.mjs`, `.gitignore`, `src/modele.ts`, `src/format.ts` ; Test `tests/format.test.ts`

**Interfaces — Produces:**

```ts
type Valeur = number | null
interface Point { x: string; y: Valeur; serie?: string; territoire?: string }
interface Source { nom: string; url: string; licence: string }
interface Question {
  id: string; theme: 'energie' | 'immobilier' | 'climat'; titre: string; retenir: string
  graphique: { type: 'courbe' | 'barres' | 'aires'; unite: string; axeX: string }
  points: Point[]; source: Source; periode: { debut: string; fin: string }; limite?: string
}
interface Indicateur {
  id: string; titre: string; domaine: string; unite: string; definition: string; source: Source
  valeurs: Record<string, [annee: number, valeur: number][]>   // clé ISO alpha-3
}
interface Etat { [source: string]: { collecteLe: string; statut: 'ok' | 'echec'; erreur?: string } }
// format.ts
nombre(v: Valeur, unite?: string, decimales?: number): string
lireNombre(texte: string | null | undefined): Valeur
```

- [ ] **1. Test** : `nombre(null)` → `non disponible` ; `nombre(1234.5, '€', 0)` → `1 235 €` avec espaces insécables normalisées ; `lireNombre('')` → `null` ; `lireNombre('0')` → `0` ; `lireNombre('abc')` → `null`.
- [ ] **2.** Créer les scripts npm `collecte`, `dev`, `build`, `test`, `e2e`, `verifier` (types, tests, build). `astro.config.mjs` lit `SITE` et `BASE` dans l'environnement, défaut `/`.
- [ ] **3.** `npx vitest run tests/format.test.ts` : échec, puis implémenter, puis succès.
- [ ] **4.** Commit `Mettre en place le socle du projet`.

### Task 2: Moteur de collecte et contrôles

**Files:** Create `collecte/moteur.ts`, `collecte/controle.ts`, `collecte/index.ts` ; Test `tests/moteur.test.ts`

**Interfaces — Produces:**

```ts
interface Resultat { questions?: Question[]; indicateurs?: Indicateur[] }
interface Collecteur { nom: string; collecter(): Promise<Resultat> }
controler(nouveau: Resultat, ancien: Resultat | null): string[]        // liste d'erreurs, vide si valide
executer(collecteurs: Collecteur[], dossier: string, maintenant: Date): Promise<Etat>
telecharger(url: string): Promise<Response>   // délai 60 s, 3 essais sur erreur réseau, 429 ou 5xx
```

`controler` refuse : résultat vide, `y` non fini, titre sans `?`, fichier d'au moins 200 000 octets, nombre de points inférieur à 80 % de l'ancien, question ou indicateur disparu.

- [ ] **1. Tests** (dossier temporaire, collecteurs factices) :
  - résultat vide avec ancien fichier : fichier inchangé octet pour octet, statut `echec`, ancienne `collecteLe` conservée ;
  - 79 points au lieu de 100 : refusé ; 80 : accepté ;
  - le premier collecteur lève une erreur : le second est quand même écrit ;
  - `y: null` accepté, `y: NaN` refusé.
- [ ] **2.** Vérifier l'échec, implémenter (écriture dans un fichier temporaire puis renommage), vérifier le succès.
- [ ] **3.** `collecte/index.ts` accepte des noms de sources en arguments. Il sort en code 1 si une source échoue, après avoir écrit les autres.
- [ ] **4.** Commit `Ajouter le moteur de collecte`.

### Task 3: Énergie

**Files:** Create `collecte/sources/energie.ts`, `tests/extraits/energie-*.json` ; Test `tests/energie.test.ts`

**Interfaces — Consumes:** `Collecteur`, `telecharger`. **Produces:** `energie: Collecteur`, `construireEnergie(mois: LigneMois[], heures: LigneHeure[]): Question[]`

Base : `https://odre.opendatasoft.com/api/explore/v2.1/catalog/datasets/eco2mix-national-cons-def/records`, avec `timezone=Europe/Paris`.
- Mois : moyennes de `consommation, nucleaire, gaz, charbon, fioul, hydraulique, eolien, solaire, bioenergies`, `count(consommation) as n`, `group_by=year(date_heure) as annee,month(date_heure) as mois`, `limit=1000`. Trier côté code : l'API ne garantit pas l'ordre.
- Heures : `avg(consommation)`, `where=year(date_heure)=<dernière année complète>`, `group_by=heure`. Écarter les quarts d'heure où `n` vaut 0.
- Année complète : 12 mois présents. Moyenne annuelle pondérée par `n`.

| id | Titre | Graphique |
|---|---|---|
| `energie-heure-de-pointe` | À quelle heure la France consomme-t-elle le plus d'électricité ? | courbe, 48 demi-heures, MW |
| `energie-origine` | D'où vient notre électricité ? | barres, part de chaque filière, dernière année complète, % |
| `energie-hiver-ete` | Combien consomme-t-on de plus en hiver qu'en été ? | barres par mois ; hiver = déc., janv., févr. ; été = juin à août |
| `energie-solaire-eolien` | Quelle place ont prise le solaire et l'éolien ? | aires, part annuelle, % |

- [ ] **1.** Enregistrer les deux réponses réelles comme extraits.
- [ ] **2. Tests** : 4 questions ; 48 points horaires ; parts d'origine de somme 100 ± 0,1 ; 2026, incomplète, absente des séries annuelles ; lignes mélangées → même résultat ; `retenir` contient l'heure du maximum calculé.
- [ ] **3.** Vérifier l'échec, implémenter, vérifier le succès, puis `npm run collecte -- energie` écrit 4 fichiers.
- [ ] **4.** Commit `Ajouter le thème Énergie`.

### Task 4: Immobilier

**Files:** Create `collecte/sources/immobilier.ts`, `tests/extraits/dvf-*.csv`, `tests/extraits/dpe.json` ; Test `tests/immobilier.test.ts`

**Interfaces — Produces:** `immobilier: Collecteur`, `construireImmobilier(total: LigneDvf[], mensuel: LigneDvf[], dpe: { value: string; total: number }[]): Question[]`

- `https://data-pipeline-open.s3.sbg.io.cloud.ovh.net/dvf/stats_whole_period.csv` (31 Mo) et `stats_dvf.csv` (272 Mo) : lire en flux avec `csv-parse`, ne garder que `echelle_geo` égal à `nation` ou `departement`.
- `https://data.ademe.fr/data-fair/api/v1/datasets/meg-83tjwtg8dyz4vv7h1dqe/values_agg?field=etiquette_dpe&agg_size=10`.

| id | Titre | Graphique |
|---|---|---|
| `immobilier-plus-cher` | Où le mètre carré est-il le plus cher ? | barres, 10 départements les plus chers et 10 les moins chers, `med_prix_m2_whole_apt_maison` |
| `immobilier-maison-appartement` | Maison ou appartement : quel écart de prix au m² ? | barres, médianes nationales |
| `immobilier-evolution` | Comment les prix ont-ils évolué récemment ? | courbe mensuelle, `med_prix_m2_apt_maison`, choix France ou département par `territoire` |
| `immobilier-dpe` | Quelles étiquettes énergie ont les logements diagnostiqués ? | barres A à G, % |

`limite` DVF : « Les ventes d'Alsace, de Moselle et de Mayotte ne figurent pas dans ces données. » `limite` DPE : « Seuls les logements diagnostiqués depuis juillet 2021 sont comptés : ils ne représentent pas tout le parc. »

- [ ] **1.** Créer les extraits réels : lignes nation, 75, 23, 57, 67, 68, 976 et une commune.
- [ ] **2. Tests** : 57, 67, 68 et 976 absents du classement et à `null` dans l'évolution ; commune ignorée ; DPE triés A à G, somme 100 ± 0,1 ; `retenir` de l'évolution compare le même mois, premier et dernier disponibles.
- [ ] **3.** Vérifier l'échec, implémenter, vérifier le succès, puis lancer la collecte réelle : chaque fichier fait moins de 200 Ko.
- [ ] **4.** Commit `Ajouter le thème Immobilier`.

### Task 5: Climat

**Files:** Create `collecte/sources/climat.ts`, `tests/extraits/mens-*.csv` ; Test `tests/climat.test.ts`

**Interfaces — Produces:** `climat: Collecteur`, `STATIONS: { id: string; ville: string }[]`, `construireClimat(lignes: LigneMens[]): Question[]`

Relevés **mensuels**, plus légers que les quotidiens. Résoudre les adresses par `https://www.data.gouv.fr/api/1/datasets/6569b3d7d193b4daf2b43edc/` : ressources `MENSQ_<dép>_previous-1950-*` et `MENSQ_<dép>_latest-*`, dont les années changent. Champs : `NUM_POSTE, AAAAMM, TM, NBJTX30, NBJGELEE, RR`.

Stations, complètes de 1950 à 2024 pour jours chauds, gel et pluie : 75114001 Paris, 13054001 Marseille (Marignane), 69029001 Lyon, 33281001 Bordeaux, 31069001 Toulouse, 67124001 Strasbourg, 29075001 Brest, 06088001 Nice, 59343001 Lille, 35281001 Rennes, 44020001 Nantes, 66136001 Perpignan.

Une année compte si les 12 stations ont leurs 12 mois. Utiliser `TM` ((TN+TX)/2) et non `TMM`, qui a des trous.

| id | Titre | Graphique |
|---|---|---|
| `climat-plus-chaud` | Fait-il vraiment plus chaud qu'avant ? | courbe, moyenne annuelle des 12 stations, °C |
| `climat-jours-chauds` | Combien de jours de forte chaleur par an ? | barres, jours à 30 °C ou plus, moyenne des stations |
| `climat-gel` | Gèle-t-il encore autant ? | barres, jours de gel, moyenne des stations |
| `climat-pluie` | Dans quelles grandes villes pleut-il le plus ? | barres, cumul annuel moyen 1991-2020 par ville, mm |

`retenir` des trois premières compare 1961-1990 aux dix dernières années complètes. `limite` : « Moyenne de 12 stations, mesures non corrigées des changements de matériel ou d'emplacement. Ce n'est pas l'indicateur climatique national officiel. »

- [ ] **1.** Extraits réels : 12 stations, 1961 à 2026, champs utiles seulement.
- [ ] **2. Tests** : un mois manquant dans une station exclut l'année ; 2026 exclue ; `NUM_POSTE` avec espaces reconnu ; 12 villes triées pour la pluie.
- [ ] **3.** Vérifier l'échec, implémenter, vérifier le succès, collecte réelle.
- [ ] **4.** Commit `Ajouter le thème Climat`.

### Task 6: Données du comparateur

**Files:** Create `collecte/sources/pays.ts`, `tests/extraits/pays-*.{json,csv}` ; Test `tests/pays.test.ts`

**Interfaces — Produces:** `pays: Collecteur`, `INDICATEURS: Omit<Indicateur, 'valeurs'>[]`, `lireBanqueMondiale(json, codes: Set<string>)`, `lireFmi(json, codes)`, `lireOwid(csv, codes)`, chacun renvoyant `Indicateur['valeurs']`

- Pays : `https://api.worldbank.org/v2/country?format=json&per_page=400`, sans ceux de région `Aggregates` (217).
- Banque mondiale : `/v2/country/all/indicator/<code>?format=json&per_page=20000&date=1990:<année>` ; suivre `pages` si supérieur à 1.
- FMI : `https://www.imf.org/external/datamapper/api/v1/GGXWDG_NGDP` ; écarter les années postérieures à l'année précédente (prévisions).
- Our World in Data : `https://ourworldindata.org/grapher/carbon-intensity-electricity.csv`, colonnes `Code, Year, Carbon intensity`.

| Domaine | id → code |
|---|---|
| Économie | `pib-habitant` NY.GDP.PCAP.PP.KD ; `croissance` NY.GDP.MKTP.KD.ZG ; `inflation` FP.CPI.TOTL.ZG ; `chomage` SL.UEM.TOTL.ZS ; `dette` FMI |
| Population et santé | `population` SP.POP.TOTL ; `plus-65-ans` SP.POP.65UP.TO.ZS ; `fecondite` SP.DYN.TFRT.IN ; `esperance-vie` SP.DYN.LE00.IN ; `sante` SH.XPD.CHEX.GD.ZS |
| Société | `inegalites` SI.POV.GINI ; `education` SE.XPD.TOTL.GD.ZS ; `femmes-parlement` SG.GEN.PARL.ZS ; `recherche` GB.XPD.RSDV.GD.ZS |
| Planète et numérique | `co2-habitant` EN.GHG.CO2.PC.CE.AR5 ; `renouvelables` EG.FEC.RNEW.ZS ; `forets` AG.LND.FRST.ZS ; `co2-electricite` OWID ; `internet` IT.NET.USER.ZS |

- [ ] **1. Tests** : agrégats (« Monde », « Zone euro ») exclus ; valeurs nulles omises ; prévisions du FMI écartées ; années croissantes ; 20 identifiants uniques.
- [ ] **2.** Vérifier l'échec, implémenter, vérifier le succès. Collecte réelle : 20 fichiers, France présente dans chacun.
- [ ] **3.** Relever la licence affichée par chaque source et la renseigner dans `Source.licence`. Si elle interdit la rediffusion, retirer l'indicateur et le signaler.
- [ ] **4.** Commit `Ajouter les données du comparateur de pays`.

### Task 7: Pages du site et comparateur

**Files:** Create `src/themes.ts`, `src/layouts/Page.astro`, `src/styles/global.css`, `src/components/{Graphique,Question,CarteTheme}.astro`, `src/scripts/{graphique,comparateur,globe,surprise}.ts`, `src/comparaison.ts`, `src/pages/{index,sources,comparer}.astro`, `src/pages/theme/[id].astro`, `src/pages/question/[id].astro` ; Test `tests/comparaison.test.ts`, `tests/themes.test.ts`, `e2e/site.spec.ts`

**Interfaces — Produces:**

```ts
interface Theme { id: string; nom: string; univers: string; pret: boolean; voirAussi: string[] }
lireAdresse(recherche: string, indicateurs: Set<string>, pays: Set<string>): { indicateur: string; pays: string[] }
ecrireAdresse(choix: { indicateur: string; pays: string[] }): string        // ?i=inflation&p=FRA,DEU
classer(i: Indicateur, anneeCourante: number): { pays: string; annee: number; valeur: number }[]
phrase(i: Indicateur, pays: string[]): string
tirer(ids: string[], actuel?: string): string      // jamais `actuel` s'il existe un autre choix
```

Pages : accueil (6 univers, 29 cartes, 3 actives, « Bientôt » sur les autres, surprise, accès au comparateur) ; thème (3 chiffres clés, 4 questions, voir aussi) ; question (page partageable) ; sources et méthode (dates tirées de `etat.json`, stations, limites).

Animations : courbes qui se tracent, barres qui poussent, transition au changement de pays ou d'indicateur. Aucune si `prefers-reduced-motion`. Les données restent lisibles sans attendre la fin de l'animation.

Globe 3D (Three.js) dans le comparateur : pays en relief et en couleur selon l'indicateur, rotation à la souris et au doigt, clic pour ajouter ou retirer un pays. Three.js n'est chargé que si on ouvre le globe. Sans WebGL, la carte plate le remplace. Les graphiques restent en 2D.

Comparateur : courbes, classement, carte `world-atlas` ; 1 à 6 pays ; défaut `esperance-vie` et `FRA,DEU,ESP,ITA` ; noms français par `i18n-iso-countries` ; carte et classement excluent les valeurs de plus de 5 ans ; année affichée pour chaque valeur ; mention des définitions harmonisées.

- [ ] **1. Tests unitaires** : `lireAdresse('?i=xxx&p=FRA,ZZZ')` → indicateur par défaut et `['FRA']` ; `?p=ZZZ` → 4 pays par défaut ; 7 pays → 6 premiers ; doublons retirés ; aller-retour `ecrireAdresse`/`lireAdresse` ; `classer` exclut 2020 quand l'année courante est 2026 et garde 2021 ; 29 thèmes, 6 univers, chaque `voirAussi` existe.
- [ ] **2.** Vérifier l'échec, implémenter les fonctions, vérifier le succès.
- [ ] **3.** Charger la compétence de conception visuelle et celle de visualisation avant d'écrire pages et graphiques, puis les réaliser.
- [ ] **4. Tests navigateur**, à 390 et 1280 px : accueil → thème → question ; source et date visibles ; « Surprends-moi » change de question ; comparateur : changer d'indicateur, ajouter un pays, recharger l'adresse redonne le même choix ; « non disponible » pour la Moselle ; aucun débordement horizontal ni erreur de console ; tableau alternatif présent. Globe : s'ouvre et réagit au changement d'indicateur ; sans WebGL, la carte plate apparaît ; Three.js n'est pas téléchargé avant l'ouverture.
- [ ] **5.** Regarder des captures en clair et en sombre, corriger, puis `npm run verifier` et `npm run e2e -- --trace off`.
- [ ] **6.** Commit `Construire le site et le comparateur`.

### Task 8: Publication automatique

**Files:** Create `.github/workflows/verifier.yml`, `.github/workflows/publier.yml`, `README.md`

- [ ] **1.** `verifier.yml` : sur demande de fusion, `npm ci`, `npm run verifier`, tests navigateur.
- [ ] **2.** `publier.yml` : sur `push` vers la branche principale, à la main, et chaque nuit (`17 3 * * *` UTC). La nuit et à la main : collecte, commit de `data/` par `github-actions[bot]` avec `Actualiser les données`, build et déploiement **même si une source échoue**, puis une dernière étape met le lancement en échec pour alerter. Droits limités à `contents: write`, `pages: write`, `id-token: write` ; une seule publication à la fois.
- [ ] **3.** README : but, lancement local, ajout d'un thème, sources et licences.
- [ ] **4.** Commit `Publier automatiquement le site`, puis pousser.
- [ ] **5.** Le propriétaire choisit « GitHub Actions » dans Settings → Pages. Lancer `publier.yml`, puis vérifier que l'adresse publique répond et que la collecte passe.

## Après la V0

Un plan séparé par univers : Économie d'abord, puis les autres. Les sources de chaque thème sont vérifiées au début de son plan.
