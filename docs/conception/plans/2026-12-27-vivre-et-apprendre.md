# Univers Vivre et apprendre : plan de réalisation

**Goal:** Ouvrir les 5 thèmes restants de l'univers, soit 21 questions, et laisser chacun chercher son prénom.

**Architecture:** Un collecteur par thème, comme pour l'économie. Un seul lecteur nouveau, pour les portails des ministères (Éducation, Enseignement supérieur, Santé), qui partagent la même interface. Le reste de la chaîne ne change pas : collecte → JSON contrôlé → site.

**Tech Stack:** celle du site, sans nouvelle dépendance. `@e965/xlsx` et `csv-parse` sont déjà là.

**Spec:** `docs/conception/specs/2026-12-27-balade-open-data-design.md`

## Global Constraints

- Site et textes en français ; code en français pour les noms du domaine.
- Aucune clé d'API, aucun traceur, aucun compte.
- Licences ouvertes sans obligation de partage à l'identique : Licence Ouverte seulement. Les jeux de l'Assurance Maladie sous ODbL sont écartés.
- Une donnée absente vaut `null` et s'affiche « non disponible », jamais 0.
- Chaque question affiche titre interrogatif, graphique, phrase calculée, source, période et date de collecte.
- Chaque fichier JSON fait moins de 200 Ko.
- Une année incomplète ou provisoire n'est pas présentée comme définitive.
- Un département manquant fait échouer la collecte, sauf dispense écrite et dite dans la limite.
- Mobile et ordinateur, clair et sombre, tableau de chiffres pour chaque graphique.
- Le nom d'un collecteur est l'identifiant de son thème.
- Chaque constructeur est une fonction pure testée sur un extrait réel, sans réseau. Les phrases ne contiennent aucun nombre ni sens de variation écrit en dur.
- Aucun nom de personne dans les extraits de test, métadonnées des fichiers comprises.

## Review Focus

1. Les courbes des naissances et des décès se croisent dans un sens ou dans l'autre selon l'année : la phrase suit (tâche 3).
2. Une personne tape son prénom avec des accents, en minuscules, avec un tiret ou une faute : accents, casse et tirets sont ignorés ; un prénom absent donne un message clair, pas un graphique vide (tâche 4).
3. Un portail renvoie moins de lignes que prévu ou renomme une colonne : la collecte échoue en nommant la colonne, l'ancienne version reste en ligne (tâche 1).
4. Un sujet sensible (causes de décès, pauvreté, milieu social, handicap) est lu comme un jugement ou une cause : la limite dit ce que le chiffre ne dit pas (tâches 5 à 8).
5. L'année la plus récente est encore provisoire ou partielle (bac, thèses, entrées du recensement) : c'est écrit, ou elle est écartée (tâches 3, 7 et 8).

## Les 21 questions

`C` courbe, `B` barres. « 5+5 » : les cinq premiers et les cinq derniers départements, `coupure: 5`. Valeurs relevées le 27/12/2026.

| Id | Titre | Graphique | Source et valeur repère |
|---|---|---|---|
| `population-prenoms` | Quels prénoms ont marqué chaque époque ? | B, 13 décennies, filles et garçons | Melodi `DS_PRENOM`, rangs 1 à 15. Marie 490 380 naissances dans les années 1900, Louise 20 370 depuis 2020 |
| `population-naissances` | Naît-on encore plus qu'on ne meurt ? | C, 2 séries, depuis 1957 | Melodi `DS_NAISSANCES_FECONDITE_SERIES` et `DS_DECES_MORTALITE_SERIES`. 2025 : 643 905 naissances, 647 818 décès |
| `population-departements` | Où la population augmente-t-elle ? | B, 5+5, % par an, négatifs | Melodi `DS_ESTIMATION_POPULATION`, `EVO_POP_REF_PERIOD_RT`, 2023-2026. Mayotte +2,9, Paris −0,9 |
| `population-meres` | À quel âge a-t-on des enfants ? | C, ans, depuis 1901 | `AVERAGE_MOTHER`, métropole. 29,4 en 1901, 31,2 en 2025 |
| `sante-esperance` | Jusqu'à quel âge vit-on ? | C, 2 séries, depuis 1946 | Melodi `DS_DECES_MORTALITE_SERIES`, `LEXPEC`, `Y0`, métropole. 2025 : 85,9 et 80,4 ans |
| `sante-medecins` | Où manque-t-on de médecins ? | B, 5+5, pour 100 000 habitants | Melodi `DS_BPE`, `D265`, sur la population. Hautes-Alpes 139, Mayotte 12 |
| `sante-medicaments` | Quels médicaments pèsent le plus dans les dépenses ? | B, 10 familles, Md€ | Open Medic, classes ATC2. Cancers 3,3, immunosuppresseurs 3,0, diabète 2,1, sur 27,4 Md€ en 2025 |
| `sante-deces` | De quoi meurt-on en France ? | B, % des décès | Drees, causes de décès 2024. Tumeurs 173 502 sur 641 046 |
| `solidarite-pauvrete` | Où vit-on avec le moins ? | B, 5+5, % | Melodi `DS_FILOSOFI_CC`, `PR_MD60`, 2023. Réunion 36,4, Vendée 9,2 |
| `solidarite-ecart` | L'écart se creuse-t-il entre les plus modestes et les plus aisés ? | C, 2 séries, € par an, depuis 1996 | Melodi `DS_ERFS_RETROPOLE`, `D1_SL` et `D9_SL`. 2024 : 13 970 et 48 580 € |
| `solidarite-privations` | De quoi se prive-t-on faute d'argent ? | B, 13 réponses, % | Melodi `DS_SRCV_PMS`, `Y_GE16`. Dépense imprévue 27,1, vacances 22,8 en 2025 |
| `solidarite-retraites` | Femmes et hommes ont-ils la même retraite ? | C, 2 séries, € par mois, depuis 2004 | Drees, enquête auprès des caisses. 2024 : 1 320 et 2 017 € |
| `solidarite-accessibilite` | Peut-on entrer partout en fauteuil roulant ? | B, 12 types de lieux, % | Acceslibre, 528 000 entrées décrites. Hôpital 99,8, mairie 87,1, bureau de poste 66,4 |
| `education-bac` | Comment évolue la réussite au bac ? | C, %, depuis 1997 | Éducation nationale. 77,3 en 1997, 95,0 en 2020, 91,6 en 2025 |
| `education-generation` | Combien de jeunes ont le bac ? | C, %, depuis 1970 | Éducation nationale. 20,1 en 1970, 80,1 en 2025 (provisoire) |
| `education-milieu` | Le milieu social pèse-t-il sur le bac obtenu ? | B, % de bacs généraux parmi les bacheliers | Éducation nationale, 2025. Enfants de cadres 77,6, d'ouvriers 38,5 |
| `education-public-prive` | Collèges publics et privés accueillent-ils les mêmes élèves ? | C, 2 séries, %, depuis 2014 | Éducation nationale, élèves très favorisés. 2025 : privé 43,4, public 20,3 |
| `superieur-etudiants` | Y a-t-il de plus en plus d'étudiants ? | C, depuis 2001 | Enseignement supérieur. 2,17 millions en 2001, 3,12 millions en 2025 |
| `superieur-villes` | Où étudie-t-on ? | B, 10 agglomérations | même jeu, unités urbaines. Paris 854 983, Lyon 197 069 |
| `superieur-pays` | D'où viennent les étudiants étrangers ? | B, 10 pays | Enseignement supérieur, étudiants en mobilité, 2025. Maroc 37 029, Algérie 30 105 |
| `superieur-theses` | Sur quoi portent les thèses, et qui les écrit ? | B, 10 domaines, femmes et hommes | Enseignement supérieur, soutenances 2025. Biologie et santé 2 898, dont 1 750 par des femmes |

**Écarté :** l'Annuaire Santé, qui liste des personnes ; l'Insee compte déjà les généralistes par département. Le fichier de theses.fr (2 Go) est remplacé par les totaux du ministère. **Reporté :** allocation adulte handicapé et minima sociaux par département (données disponibles), attente chez le médecin et taille des classes dans le temps (pas de série publique trouvée).

---

### Task 1: Lire les portails des ministères

**Files:** Modify `collecte/lecteurs.ts`, `tests/lecteurs.test.ts`. Create `tests/extraits/vivre/ods-theses.json`.

**Interfaces — Produces:**
```ts
type Ligne = Record<string, unknown>
lireLignes(reponse: unknown, champs: string[], quoi: string): Ligne[]
ministere(hote: string, jeu: string, filtres: { select: string; where?: string; group_by?: string }): Promise<Ligne[]>
texte(l: Ligne, champ: string): string          // lève si absent
valeur(l: Ligne, champ: string): Valeur         // « <5 », « NA », « nd » et null → null
```

- [ ] **Step 1: Écrire les tests**
  - `lit les lignes d'un portail` : 10 domaines pour 2025, biologie et santé 2 898.
  - `une colonne renommée est nommée dans l'erreur` : `lireLignes` lève `/colonne nombre_soutenances absente/`.
  - `aucune ligne` lève `/aucune observation/`.
  - `valeur` : `"<5"`, `"NA"`, `"nd"` et `null` donnent `null` ; `"43.4"` donne 43,4.
- [ ] **Step 2:** `npx vitest run tests/lecteurs.test.ts`. Expected: FAIL, fonction absente.
- [ ] **Step 3: Implémenter** sur `https://{hote}/api/explore/v2.1/catalog/datasets/{jeu}/exports/json` : pas de limite à 100 lignes, contrairement à `/records`.
- [ ] **Step 4:** même commande. Expected: PASS.
- [ ] **Step 5:** `git commit -m "Lire les portails de données des ministères"`

### Task 2: Contrôles, sources multiples et étiquettes

**Files:** Modify `src/modele.ts`, `collecte/controle.ts`, `src/components/Graphique.astro`, `src/scripts/trace.ts`, `src/pages/sources.astro`, `tests/moteur.test.ts`, `e2e/graphiques.spec.ts`.

**Interfaces — Produces:**
```ts
Point { …; nom?: string }                 // écrit devant la valeur : « Marie, 490 380 »
Question { …; autreSource?: Source }      // deux jeux : deux liens
```

- [ ] **Step 1: Écrire les tests**
  - Bornes : `population-departements` accepte −0,9 et refuse −30 ; `ans` hors de [10, 110] est refusé.
  - Navigateur : une barre avec `nom` affiche le nom et la valeur, sans sortir du cadre à 360 px ; deux sources donnent deux liens ; le tableau des chiffres contient le nom.
- [ ] **Step 2:** `npx vitest run tests/moteur.test.ts` et `npx playwright test e2e/graphiques.spec.ts --trace off`. Expected: FAIL.
- [ ] **Step 3: Implémenter.** `BORNES` gagne `ans` [10, 110] ; `BORNES_QUESTION` gagne `population-departements` [−10, 10]. `HORIZONTALES` gagne `Décennie`, `Cause`, `Famille de médicaments`, `Privation`, `Lieu`, `Milieu`, `Ville`, `Discipline`. Donner `autreSource` aux questions d'économie à deux jeux : `emploi-salaires`, `epargne-livrets`, `entreprises-creations`.
- [ ] **Step 4:** mêmes commandes, puis `npm test`. Expected: PASS.
- [ ] **Step 5:** `git commit -m "Citer deux sources et nommer les barres"`

### Task 3: Population

**Files:** Create `collecte/sources/population.ts`, `tests/population.test.ts`, extraits. Modify les fichiers d'inscription : `collecte/index.ts`, `src/{modele,themes,donnees,chiffres}.ts`, `src/pages/index.astro` (VITRINE), `tests/{themes,chiffres}.test.ts`.

**Interfaces — Produces:** `construirePopulation(prenoms, naissances, deces, evolutions, meres): Question[]`, tous `Observation[]`.

- [ ] **Step 1: Écrire les tests**
  - `population-prenoms` : 26 barres ; années 1900 Marie et Jean ; depuis 2020 Louise et Gabriel. Noms écrits « Marie », « Léa » (accents par table pour les premiers rangs, l'Insee n'en donne pas), jamais « MARIE_1 ». La dernière décennie est dite « depuis 2020 ». Phrase : premier prénom de la première et de la dernière décennie, et leurs naissances. Limite : « Les bébés nés en France, premier prénom seulement. La dernière décennie n'est pas finie. »
  - `population-naissances` : deux séries de même longueur ; 2025, plus de décès que de naissances ; la phrase dit depuis quand et change si l'ordre s'inverse.
  - `population-departements` : 101 départements exigés, 10 montrés. Limite : l'écart vient des naissances, des décès et des déménagements ; estimations encore provisoires.
  - `population-meres` : 1901 → 29,4, 2025 → 31,2 ; la phrase cite aussi le point le plus bas et sa date. Limite : « Toutes les naissances comptent, pas seulement la première. France métropolitaine. »
  - Chiffres clés : trois, chacun daté.
- [ ] **Step 2:** `npx vitest run tests/population.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implémenter et inscrire.** Les 15 premiers rangs par an et par sexe font 3 780 lignes, sous la limite de 5 000.
- [ ] **Step 4:** `npm run collecte -- population`, puis `npm run verifier`. Expected: `✓ population`. Relire les phrases.
- [ ] **Step 5:** `git commit -m "Ouvrir le thème population et prénoms"`

### Task 4: Chercher son prénom

**Files:** Create `src/components/Prenom.astro`, `src/scripts/prenom.ts`, `src/prenoms.ts`, `tests/prenoms.test.ts`, `e2e/prenom.spec.ts`. Modify `collecte/sources/population.ts`, `collecte/moteur.ts` (un collecteur peut rendre `fichiers`), `src/pages/question/[id].astro`.

**Interfaces — Produces:**
```ts
type Prenoms = { debut: number; fin: number; noms: Record<string, [sexe: 'F' | 'M', annee: number, nombre: number][]> }
normaliser(saisie: string): string            // « Léa », « lea » et « LEA » → « LEA »
trouver(prenoms: Prenoms, saisie: string): { nom: string; F?: Point[]; M?: Point[] } | null
```

- [ ] **Step 1: Écrire les tests**
  - `normaliser` : `"  Zoé "` → `ZOE`, `"jean pierre"` → `JEAN-PIERRE`.
  - `trouver` : Marie donne 1900 à 2025 ; un prénom porté par les deux sexes donne deux séries ; un prénom hors classement donne `null` ; une année hors classement vaut `null`, pas 0.
  - Fichier : les 100 premiers prénoms par an et par sexe depuis 1900, moins de 200 Ko.
  - Navigateur : taper « lea » dessine la courbe ; un prénom inconnu affiche « Ce prénom n'a jamais été dans les 100 premiers » ; tout se fait au clavier ; la saisie ne quitte pas le navigateur (aucune requête réseau après le chargement du fichier) ; l'adresse `?prenom=lea` rouvre le même prénom.
- [ ] **Step 2:** `npx vitest run tests/prenoms.test.ts` et `npx playwright test e2e/prenom.spec.ts --trace off`. Expected: FAIL.
- [ ] **Step 3: Implémenter.** 7 requêtes de 15 rangs. Le fichier n'est chargé qu'au premier usage du champ. Si 200 Ko sont dépassés, garder les 80 premiers et l'écrire.
- [ ] **Step 4:** mêmes commandes, puis `npm run collecte -- population`. Expected: PASS, `✓ population`.
- [ ] **Step 5:** Captures à 360 et 1 200 px, clair et sombre, regardées. `git commit -m "Chercher son prénom"`

### Task 5: Santé

**Files:** Create `collecte/sources/sante.ts`, `collecte/medicaments.ts`, `tests/sante.test.ts`, extraits. Modify les fichiers d'inscription.

**Interfaces — Produces:** `lienMedicaments(page: string, annee: number): string` ; `lireMedicaments(gz: Buffer): { code: string; rembourse: number }[]` ; `construireSante(esperance, medecins, population, medicaments, annee, deces): Question[]`

- [ ] **Step 1: Écrire les tests**
  - `sante-esperance` : 85,9 et 80,4 ans ; la phrase donne le gain depuis 1946 et l'écart. Limite : ce que vivrait un bébé si les risques de l'année ne changeaient pas ; métropole.
  - `sante-medecins` : 101 départements exigés ; Hautes-Alpes 139, Mayotte 12. Limite : « Médecins généralistes installés, sans dire s'ils prennent de nouveaux patients. »
  - `lienMedicaments` trouve le fichier national de la page (le jeton de l'adresse change à chaque visite) et lève si la page ne le contient plus. L'année la plus récente vient des titres du jeu `566e964188ee3875beaf0bf5` de data.gouv.fr.
  - `lireMedicaments` : `9.131.587,13` vaut 9 131 587,13 ; encodage latin1 ; 10 familles nommées en mots courants, une famille sans nom fait échouer. Limite : médicaments remboursés en ville, hors remises obtenues des laboratoires (à vérifier dans le descriptif Open Medic avant de l'écrire) et hors hôpital.
  - `sante-deces` : grands groupes seulement, jamais un sous-groupe compté deux fois ; somme 100 à 0,5 près ; « Covid-19 » à part. Limite : pour une cause sur dix environ, le certificat ne permet pas de conclure (part calculée).
- [ ] **Step 2:** `npx vitest run tests/sante.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implémenter et inscrire.** Le fichier des causes de décès se choisit par sa date dans la liste des pièces jointes, pas par une adresse fixe.
- [ ] **Step 4:** `npm run collecte -- sante`, puis `npm run verifier`. Expected: `✓ sante`.
- [ ] **Step 5:** `git commit -m "Ouvrir le thème santé"`

### Task 6: Revenus et solidarité

**Files:** Create `collecte/sources/solidarite.ts`, `collecte/acceslibre.ts`, `tests/solidarite.test.ts`, extraits. Modify les fichiers d'inscription.

**Interfaces — Produces:** `compterEntrees(flux: AsyncIterable<Buffer>): Promise<Map<string, { oui: number; non: number }>>` ; `lireRetraites(classeur: Buffer): { annee: number; femmes: number; hommes: number }[]` ; `construireSolidarite(pauvrete, niveaux, privations, retraites, coefficients, entrees): Question[]`

- [ ] **Step 1: Écrire les tests**
  - `solidarite-pauvrete` : 97 départements, dispense pour Guadeloupe, Martinique, Guyane et Mayotte, dite dans la limite. La limite définit le seuil (60 % du niveau de vie médian) et rappelle que le coût de la vie varie.
  - `solidarite-ecart` : 29 années ; la phrase compare le rapport entre les deux au début et à la fin (3,5 dans les deux cas) et sait dire stable, plus grand ou plus petit. Limite : 10 % vivent avec moins que le premier montant, 10 % avec plus que le second ; euros de l'année la plus récente.
  - `solidarite-privations` : 13 réponses en mots courants, indicateur global exclu des barres et cité dans la phrase.
  - `solidarite-retraites` : tous régimes, droit direct, une ligne par an et par sexe ; montants ramenés aux euros de la dernière année ; écart 34,5 % en 2024. Limite : avant pensions de réversion ; carrières plus courtes et temps partiel compris.
  - `compterEntrees` : de plain-pied, avec rampe ou avec ascenseur compte comme oui ; une fiche sans réponse n'est pas comptée ; au moins 3 000 fiches par type de lieu ; types montrés : liste fixe de 12 lieux du quotidien. Limite : « Fiches remplies par des volontaires et des communes : ce n'est pas un recensement. Entrer ne veut pas dire que tout l'intérieur est accessible. »
- [ ] **Step 2:** `npx vitest run tests/solidarite.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implémenter et inscrire.** Acceslibre pèse 219 Mo : lecture au fil de l'eau, sans l'écrire sur le disque (20 s mesurées). Les pensions : feuille `A-Cadrage` seulement (24 Mo, 3 s de lecture).
- [ ] **Step 4:** `npm run collecte -- solidarite`, puis `npm run verifier`. Expected: `✓ solidarite`, moins d'une minute.
- [ ] **Step 5:** `git commit -m "Ouvrir le thème revenus et solidarité"`

### Task 7: Éducation

**Files:** Create `collecte/sources/education.ts`, `tests/education.test.ts`, extraits. Modify les fichiers d'inscription.

**Interfaces — Produces:** `construireEducation(reussite: Ligne[], generation: Ligne[], colleges: Ligne[]): Question[]`

- [ ] **Step 1: Écrire les tests**
  - `education-bac` : 29 sessions ; la phrase cite la dernière et le record. Limite : en 2020, les épreuves ont été remplacées par le contrôle continu.
  - `education-generation` : « France hors Mayotte » dès qu'elle existe, « France hors DROM » avant, une seule valeur par an ; « données provisoires » est dit dans la limite. Limite : c'est une part de tous les jeunes, pas des candidats.
  - `education-milieu` : part des bacs généraux parmi les bacheliers ; cadres 77,6 %, ouvriers 38,5 % ; « Ensemble » cité dans la phrase, sous-catégories et « Indéterminé » écartés. Limite : « Un bac général n'est pas meilleur qu'un autre. Le chiffre montre un écart, pas sa cause. »
  - `education-public-prive` : 12 années, ligne « France entière » seule. Limite : privé sous contrat ; élèves très favorisés au sens du ministère (cadres, enseignants, chefs d'entreprise…, à vérifier dans la notice).
- [ ] **Step 2:** `npx vitest run tests/education.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implémenter et inscrire.**
- [ ] **Step 4:** `npm run collecte -- education`, puis `npm run verifier`. Expected: `✓ education`.
- [ ] **Step 5:** `git commit -m "Ouvrir le thème éducation"`

### Task 8: Enseignement supérieur

**Files:** Create `collecte/sources/superieur.ts`, `tests/superieur.test.ts`, extraits. Modify les fichiers d'inscription.

**Interfaces — Produces:** `construireSuperieur(effectifs: Ligne[], villes: Ligne[], pays: Ligne[], theses: Ligne[]): Question[]`

- [ ] **Step 1: Écrire les tests**
  - `superieur-etudiants` : 25 rentrées, 2 169 633 → 3 120 844 ; ligne « Total » seule, sans double compte.
  - `superieur-villes` : 10 agglomérations, Paris premier ; la phrase donne la part de Paris dans le total.
  - `superieur-pays` : étudiants venus pour leurs études seulement, pas ceux qui vivaient déjà en France ; « <5 » vaut `null`. Noms de pays par `src/noms-pays.ts` quand il les connaît.
  - `superieur-theses` : dernière année, 10 domaines, deux séries ; la phrase cite le premier domaine, ceux où les femmes ont le moins soutenu en part, et cette part. Une année à moins de 80 % de la précédente est jugée incomplète et écartée.
- [ ] **Step 2:** `npx vitest run tests/superieur.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implémenter et inscrire.**
- [ ] **Step 4:** `npm run collecte -- superieur`, puis `npm run verifier`. Expected: `✓ superieur`.
- [ ] **Step 5:** `git commit -m "Ouvrir le thème enseignement supérieur et recherche"`

### Task 9: Ensemble et finitions

**Files:** Modify `README.md`, la spécification (tableau des thèmes : sources réelles), `e2e/site.spec.ts`.

- [ ] **Step 1:** Tests navigateur : l'univers « Vivre et apprendre » montre 6 thèmes ouverts ; chaque nouvelle page n'a ni défilement horizontal ni erreur à 360 et 1 200 px.
- [ ] **Step 2:** `npm run collecte` complète, chronométrée. Expected: toutes les sources `✓`, moins de 5 minutes, données inchangées pour les anciens thèmes.
- [ ] **Step 3:** `npm run verifier` et toute la suite navigateur. Expected: PASS.
- [ ] **Step 4:** Captures des 5 thèmes, téléphone et ordinateur, clair et sombre, regardées une à une ; relire les 21 phrases à voix haute.
- [ ] **Step 5:** Recherche de secrets, de données personnelles et de noms dans les fichiers et les métadonnées des extraits.
- [ ] **Step 6:** `git commit -m "Présenter l'univers Vivre et apprendre"`. Mise en ligne seulement après accord.
