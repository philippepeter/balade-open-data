# Univers La planète : plan de réalisation

**Goal:** Ouvrir les 4 thèmes restants de l'univers, soit 24 questions, et laisser chacun chercher sa commune.

**Architecture:** Un collecteur par thème, comme pour les univers précédents. Un seul lecteur nouveau, pour les fichiers rangés sur data.gouv.fr, dont l'adresse change à chaque mise à jour. Les gros fichiers (eau du robinet, sauvetages, catastrophes naturelles) sont lus au fil de l'eau, sans être écrits sur le disque. Le reste de la chaîne ne change pas : collecte → JSON contrôlé → site.

**Tech Stack:** celle du site, sans nouvelle dépendance. `csv-parse` et `@e965/xlsx` sont déjà là.

**Spec:** `docs/conception/specs/2026-12-27-balade-open-data-design.md`

## Global Constraints

- Site et textes en français ; code en français pour les noms du domaine.
- Aucune clé d'API, aucun traceur, aucun compte.
- Licences ouvertes sans obligation de partage à l'identique : Licence Ouverte ; réutilisation libre d'Eurostat ; CC BY 4.0 et CC0 pour les observations du GBIF.
- Une donnée absente vaut `null` et s'affiche « non disponible », jamais 0.
- Chaque question affiche titre interrogatif, graphique, phrase calculée, source, période et date de collecte.
- Chaque fichier JSON fait moins de 200 Ko.
- Une année incomplète ou provisoire n'est pas présentée comme définitive.
- Un département manquant fait échouer la collecte, sauf dispense écrite et dite dans la limite.
- Mobile et ordinateur, clair et sombre, tableau de chiffres pour chaque graphique.
- Le nom d'un collecteur est l'identifiant de son thème : `eau`, `nature`, `risques`, `agriculture`.
- Chaque constructeur est une fonction pure testée sur un extrait réel, sans réseau. Les phrases ne contiennent aucun nombre ni sens de variation écrit en dur.
- Aucun nom de personne dans les extraits de test, métadonnées des fichiers comprises.

## Review Focus

1. Une même mesure est comptée plusieurs fois (un prélèvement d'eau qui dessert plusieurs réseaux, un arrêté répété pour une commune) : elle ne compte qu'une fois (tâches 2 et 4).
2. Quelqu'un lit « non conforme » comme « dangereux », « prélevé » comme « consommé », ou « jamais reconnue » comme « sans risque » : la limite dit ce que le chiffre ne dit pas (tâches 2, 4 et 5).
3. Une commune a un homonyme, un accent, un article ou un tiret, ou n'a jamais eu d'arrêté : on la trouve dans son département, et l'absence d'arrêté est écrite en toutes lettres (tâche 5).
4. Une source change de méthode ou de logiciel en cours de série (sauvetages en 2021) ou prévient que ses dernières années sont fragiles (prélèvements d'eau après 2020) : la rupture est dite, les années fragiles sont écartées (tâche 2).
5. Un producteur déplace son fichier ou renomme une colonne : la collecte échoue en nommant le jeu ou la colonne, l'ancienne version reste en ligne (tâche 1).

## Les 24 questions

`C` courbe, `B` barres. « 5+5 » : les cinq premiers et les cinq derniers départements, `coupure: 5`. Valeurs relevées le 27/12/2026.

| Id | Titre | Graphique | Source et valeur repère |
|---|---|---|---|
| `eau-robinet` | L'eau du robinet respecte-t-elle les limites ? | C, 2 séries, % de prélèvements hors limite, depuis 2016 | Ministère de la Santé, contrôle sanitaire. 2025 : microbes 1,74, chimie 2,96 ; pic de la chimie 4,09 en 2024 |
| `eau-robinet-departements` | Où l'eau du robinet dépasse-t-elle le plus souvent une limite chimique ? | B, 5+5, % | même jeu, 2025. Aube 19,9, Aisne 17,5, Finistère 0,1 |
| `eau-usages` | À quoi sert l'eau que l'on prélève ? | B, 5 usages, milliards de m³ | Ecolab d'après la BNPE, 2020. Centrales électriques 18,6, eau potable 5,7, agriculture 3,5 |
| `eau-baignade` | Où l'eau de baignade est-elle la meilleure ? | B, 5+5, % de sites excellents | Ecolab, 2024. Landes 95, Pas-de-Calais 0 (25 sites) |
| `eau-sauvetages` | Combien d'opérations de secours en mer ? | C, depuis 1985 | Affaires maritimes, CROSS. 4 184 en 1985, 16 322 en 2025 |
| `eau-secourus` | Quels bateaux et engins appellent à l'aide ? | B, 10 types | même jeu, 2025. Plaisance à moteur 5 217, à voile 3 703, pêche 1 208, kitesurf 392 |
| `nature-sols` | Comment nos sols sont-ils occupés ? | B, 8 types, % | Eurostat `lan_lcv_ovw`, 2022. Bois 33,7, cultures 27,3, prairies 23,8, sols artificiels 5,6 |
| `nature-terres` | Combien de terres construit-on chaque année ? | C, 2 séries (habitat, activité), hectares, depuis 2009 | Ecolab d'après le Cerema. Tous usages : 30 914 en 2009, 19 264 en 2023 |
| `nature-foret` | Où la forêt couvre-t-elle le plus de terrain ? | B, 5+5, % | Ecolab d'après l'IGN, 2024. Corse-du-Sud 74, Manche 6 |
| `nature-oiseaux` | Y a-t-il moins d'oiseaux qu'avant ? | C, 3 séries, 100 en 1990 | Eurostat `env_bio3`, Union européenne. 2024 : toutes espèces 82,8, champs 58,7, forêts 92,5 |
| `nature-hirondelles` | Quand reviennent les hirondelles ? | C, 12 mois, 2 séries (hirondelle rustique, coucou gris), pour 1 000 oiseaux notés | GBIF, 2015-2025. Hirondelle 0,1 en février, 17,1 en avril ; coucou 14,7 en mai, 1,0 en juillet |
| `nature-especes` | Quels oiseaux voit-on le plus ? | B, 10 espèces | GBIF, 2015-2025. Merle noir 1,32 million d'observations, mésange charbonnière 1,29 |
| `risques-catastrophes` | Quelles catastrophes touchent nos communes ? | B, 6 types, reconnaissances depuis 1982 | Gaspar, par commune. Inondations 139 790, sécheresse 44 563, tempêtes et cyclones 16 310 |
| `risques-air` | L'air est-il plus propre qu'avant ? | C, 4 séries, µg/m³, depuis 2009 | Ecolab d'après l'Ineris. Dioxyde d'azote 17,2 → 5,3, particules fines 16,4 → 7,2, ozone 53,9 → 55,6 |
| `risques-chaleur` | Combien de décès sont dus à la chaleur chaque été ? | B, par an depuis 2014 | Ecolab d'après Santé publique France. 6 965 en 2022, 5 725 en 2025 |
| `risques-gaz` | D'où viennent nos gaz à effet de serre ? | C, 5 secteurs, millions de tonnes, depuis 1990 | Eurostat `env_air_gge`. Total 547 → 367 en 2024 ; transports 124 → 122 |
| `risques-dechets` | Que deviennent nos poubelles ? | C, 3 séries, kg par habitant, depuis 1995 | Eurostat `env_wasmun`. 2024 : 501 produits, dont recyclage et compost 228, incinération 183, décharge 93 |
| `agriculture-bio` | Où cultive-t-on le plus en bio ? | B, 5+5, % des surfaces | Ecolab d'après l'Agence Bio, 2025. Alpes-de-Haute-Provence 39,1, Val-d'Oise 1,5 |
| `agriculture-bio-evolution` | Le bio progresse-t-il encore ? | C, %, depuis 2008 | même jeu. 2,0 en 2008, 10,5 en 2022, 10,0 en 2025 |
| `agriculture-cultures` | Que fait-on pousser en France ? | B, 12 cultures, milliers d'hectares | Eurostat `apro_cpsh1`, 2024. Blé tendre 4 215, orge 1 809, colza 1 327, vigne 741 |
| `agriculture-vaches` | Y a-t-il encore autant de vaches ? | C, vaches laitières, milliers, depuis 1961 | Eurostat `apro_mt_lscatl`. 8 344 en 1961, 2 984 en 2025 |
| `agriculture-pesticides` | Vend-on moins de pesticides ? | C, 3 familles, tonnes, depuis 2011 | Eurostat `aei_fm_salpest09`. Total 61 262 en 2011, 83 983 en 2018, 69 831 en 2024 |
| `agriculture-empreinte` | Quels aliments pèsent le plus sur le climat ? | B, 14 aliments, kg de CO₂ par kg | Ademe, Agribalyse 4. Agneau 38,2, bœuf 34,8, poulet 7,2, lentilles 0,7 |
| `agriculture-aliments` | Où se cache le sucre ? | B, 12 aliments du quotidien, g pour 100 g | Anses, Ciqual 2025. **À confirmer** : le site qui l'héberge était en maintenance le 27/12/2026 |

**À confirmer :** `agriculture-aliments` n'entre dans le site que si le fichier s'ouvre et si sa licence convient. Sinon le thème ouvre avec 6 questions et la 24ᵉ est reportée.

**Tranché le 27/12/2026 :** l'entrepôt qui héberge Ciqual est toujours en maintenance (erreur 503). La question est reportée : l'univers ouvre avec 23 nouvelles questions.

**Écarté :** le fichier détaillé des sauvetages, presque vide après 2020 (163 opérations en 2025) ; la synthèse, complète, le remplace. Les émissions de gaz par commune d'Ecolab, dont les totaux s'écartent de l'inventaire national. Les prélèvements d'eau de 2021 et 2022, que le producteur ne dit pas fiables. Les observations du GBIF sous licence non commerciale. Open Food Facts (partage à l'identique).

**Reporté :** déchets par département (dernière année 2021), nombre de fermes par département (dernière année 2020), bouteilles en plastique recyclées par région, produits bio à la cantine, débarquements de pêche, feux de forêt (base BDIFF consultable seulement par formulaire), prix de l'eau (archives à décompresser).

---

### Task 1: Trouver un fichier sur data.gouv.fr et lire au fil de l'eau

**Files:** Create `collecte/datagouv.ts`, `tests/datagouv.test.ts`, `tests/extraits/planete/`. Modify `collecte/controle.ts`, `src/scripts/trace.ts`, `tests/moteur.test.ts`.

**Interfaces — Produces:**
```ts
choisirFichier(jeu: unknown, motif: RegExp, quoi: string): string        // l'adresse du seul fichier dont le titre ou l'adresse convient
fichierDatagouv(id: string, motif: RegExp, quoi: string, delai?: number): Promise<Response>
ecolab(id: string, maille: 'departement' | 'commune', champs: string[]): Promise<Ligne[]>
lignesCsv(flux: AsyncIterable<Buffer>, options: { colonnes: string[]; separateur: ',' | ';'; sansEntete?: string[] }): AsyncIterable<Record<string, string>>
jeuEcolab(id: string, nom: string): Source
```

- [ ] **Step 1: Écrire les tests**
  - `choisirFichier` : trouve le fichier par département parmi 5 ; aucun ou plusieurs candidats lèvent une erreur qui nomme le jeu.
  - `ecolab` : une date `2024-01-01T00:00:00.000` et une date `2024-01-01` donnent toutes deux `2024` ; une colonne absente est nommée dans l'erreur ; une valeur vide vaut `null`.
  - `lignesCsv` : un caractère accentué coupé entre deux morceaux est lu correctement ; un champ entre guillemets avec virgule reste entier ; une colonne attendue absente lève avec son nom ; un fichier sans ligne d'en-tête se lit avec les noms fournis.
  - Bornes : `µg/m³` [0, 200] ; `kg` [0, 1000] ; `nature-oiseaux` accepte 58,7 et refuse 600.
- [ ] **Step 2:** `npx vitest run tests/datagouv.test.ts tests/moteur.test.ts`. Expected: FAIL, fonctions absentes.
- [ ] **Step 3: Implémenter** avec `csv-parse` en flux. `HORIZONTALES` gagne `Usage`, `Type`, `Occupation`, `Espèce`, `Catastrophe`, `Culture`, `Aliment`.
- [ ] **Step 4:** même commande. Expected: PASS.
- [ ] **Step 5:** `git commit -m "Lire les fichiers de data.gouv.fr au fil de l'eau"`

### Task 2: Eau et mer

**Files:** Create `collecte/sources/eau.ts`, `collecte/robinet.ts`, `collecte/sauvetages.ts`, `tests/eau.test.ts`, extraits. Modify les fichiers d'inscription : `collecte/index.ts`, `src/{modele,themes,donnees,chiffres}.ts`, `src/pages/index.astro` (VITRINE), `tests/{themes,chiffres}.test.ts`.

**Interfaces — Produces:**
```ts
compterPrelevements(lignes: AsyncIterable<Record<string, string>>): Promise<Prelevements>   // par année, et par département pour la dernière année complète
compterSauvetages(lignes: AsyncIterable<Record<string, string>>): Promise<Sauvetages>       // opérations par année, engins de la dernière année complète
construireEau(prelevements: Prelevements, usages: Ligne[], baignade: Ligne[], sauvetages: Sauvetages): Question[]
```

- [ ] **Step 1: Écrire les tests**
  - `compterPrelevements` : un même `referenceprel` sur trois réseaux compte une fois ; `S` et vide ne comptent ni au numérateur ni au dénominateur ; `D` compte comme mesuré, pas comme hors limite (sens des lettres à vérifier dans `eau-distrib-documentation.pdf` avant de coder) ; codes `001`, `02A` et `971` ramenés aux départements.
  - `eau-robinet` : 10 années pleines, 2026 écartée ; la phrase donne les deux parts et l'année du pic de la chimie. Limite : « Dépasser une limite ne veut pas dire que l'eau est dangereuse : les limites gardent une marge. On compte des prélèvements, pas des habitants. »
  - `eau-robinet-departements` : 101 départements exigés, 10 montrés. Limite : les substances recherchées ont changé au fil des ans, surtout les restes de pesticides.
  - `eau-usages` : dernière année 2020 ; la phrase donne la part des centrales. Limite : « Prélever n'est pas consommer : les centrales rendent presque toute l'eau à la rivière. Hexagone, données fiables jusqu'en 2020 selon le producteur. »
  - `eau-baignade` : départements d'au moins 20 sites classés ; la phrase dit combien de sites sont insuffisants dans tout le pays. Limite : le nombre de départements comparés, et ce que veut dire « excellente » (moyenne de quatre saisons).
  - `eau-sauvetages` : 1984 et 2026 écartées ; 41 années. Limite : outre-mer compris ; « Nouveau logiciel en 2021 : comparer avant et après avec prudence. Une opération n'est pas toujours un sauvetage : fausses alertes et assistance comptent aussi. »
  - `eau-secourus` : les totaux « plaisance » et « loisirs nautiques » ne sont pas additionnés à leurs détails ; 10 types.
  - Chiffres clés : quatre, chacun daté.
- [ ] **Step 2:** `npx vitest run tests/eau.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implémenter et inscrire.** Eau du robinet : `PLV.csv.gz`, 79 Mo, 4,3 millions de lignes, 25 s de lecture mesurées. Sauvetages : `operations_stats.csv`, 98 Mo. Rien n'est écrit sur le disque.
- [ ] **Step 4:** `npm run collecte -- eau`, puis `npm run verifier`. Expected: `✓ eau`, moins de 2 minutes. Relire les phrases.
- [ ] **Step 5:** `git commit -m "Ouvrir le thème eau et mer"`

### Task 3: Nature et biodiversité

**Files:** Create `collecte/sources/nature.ts`, `collecte/gbif.ts`, `tests/nature.test.ts`, extraits. Modify les fichiers d'inscription.

**Interfaces — Produces:**
```ts
lireFacette(reponse: unknown, champ: string, quoi: string): Map<string, number>
gbif(filtres: Record<string, string | string[]>, facette: string, limite?: number): Promise<Map<string, number>>
construireNature(sols: Observation[], terres: Ligne[], forets: Ligne[], oiseaux: Observation[], mois: { tous: Map<string, number>; especes: Record<string, Map<string, number>> }, especes: Map<string, number>): Question[]
```

- [ ] **Step 1: Écrire les tests**
  - `nature-sols` : 8 types, somme 100 à 0,5 près ; la phrase cite les trois premiers et la part artificielle. Limite : métropole, relevé de terrain sur des points, dernière année 2022.
  - `nature-terres` : 15 années ; la phrase donne le total de la première et de la dernière année, routes et voies ferrées comprises. Limite : terres agricoles, naturelles et forestières devenues constructions, routes ou chantiers.
  - `nature-foret` : 90 lignes. L'IGN regroupe l'ouest et le centre de l'Île-de-France sous le code de Paris : cette ligne est retirée du classement. Dispense pour Paris, Yvelines, Essonne, Hauts-de-Seine, Seine-Saint-Denis, Val-de-Marne, Val-d'Oise et l'outre-mer, dite dans la limite. Le regroupement est à vérifier dans la notice du jeu.
  - `nature-oiseaux` : trois séries, 100 en 1990 ; la phrase nomme le groupe qui a le plus baissé. Limite : « Union européenne : Eurostat ne donne pas la France seule. »
  - `nature-hirondelles` : 12 mois en toutes lettres et dans l'ordre ; le mois d'arrivée est le premier au-dessus du quart du maximum. Limite : « Rapporté à tous les oiseaux notés le même mois, car on observe plus au printemps. »
  - `nature-especes` : noms français par une table écrite pour les 10 clés attendues, une clé sans nom fait échouer. Limite : « Ce que les gens notent, pas ce qui existe : un oiseau de jardin est plus souvent vu qu'un oiseau discret. »
  - Licences : la requête ne demande que `CC_BY_4_0` et `CC0_1_0`.
- [ ] **Step 2:** `npx vitest run tests/nature.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implémenter et inscrire.** GBIF : 4 requêtes, l'une après l'autre ; période de 11 années pleines, la dernière étant l'année précédente.
- [ ] **Step 4:** `npm run collecte -- nature`, puis `npm run verifier`. Expected: `✓ nature`.
- [ ] **Step 5:** `git commit -m "Ouvrir le thème nature et biodiversité"`

### Task 4: Pollution, déchets et risques

**Files:** Create `collecte/sources/risques.ts`, `collecte/catastrophes.ts`, `tests/risques.test.ts`, extraits. Modify les fichiers d'inscription.

**Interfaces — Produces:**
```ts
type Reconnaissances = Map<string, { nom: string; departement: string; types: Map<string, number>; derniere: string }>   // clé : code commune
compterCatastrophes(lignes: AsyncIterable<Record<string, string>>): Promise<Reconnaissances>
construireRisques(reconnaissances: Reconnaissances, air: Ligne[], chaleur: Ligne[], gaz: Observation[], dechets: Observation[]): Question[]
```

- [ ] **Step 1: Écrire les tests**
  - `compterCatastrophes` : même commune, même type, mêmes dates comptent une fois ; « Retrait-gonflement des argiles » rejoint « Sécheresse » ; un type inconnu fait échouer. Le fichier commence par des données, sans ligne d'en-tête : les 16 colonnes sont nommées dans le code et leur nombre est vérifié.
  - `risques-catastrophes` : 6 types, « Divers » écarté ; la phrase dit combien de communes ont été reconnues au moins une fois. Limite : la tempête de décembre 1999 a valu un arrêté à presque toutes les communes ; un arrêté ouvre droit à indemnisation, il ne mesure pas la gravité ; date de la dernière mise à jour du fichier.
  - `risques-air` : moyenne des 96 départements, dite comme telle ; quatre polluants en mots courants ; la phrase dit aussi celui qui ne baisse pas. Limite : pollution de fond, plus forte au bord des routes ; métropole.
  - `risques-chaleur` : tous âges, du 1er juin au 15 septembre ; une ligne « canicule » n'est jamais ajoutée à la période entière. Limite : estimation statistique, métropole. Texte sobre, sans comparaison spectaculaire.
  - `risques-gaz` : cinq secteurs (transports, agriculture, industrie, bâtiments, production d'énergie) dont la somme, avec les déchets cités dans la phrase, retrouve le total à 1 % près. Limite : émis en France, sans ce que nous importons.
  - `risques-dechets` : trois destinations ; la phrase donne la production totale et la destination qui a le plus reculé.
- [ ] **Step 2:** `npx vitest run tests/risques.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implémenter et inscrire.** Catastrophes : 52 Mo, 260 600 lignes, une fois par nuit.
- [ ] **Step 4:** `npm run collecte -- risques`, puis `npm run verifier`. Expected: `✓ risques`.
- [ ] **Step 5:** `git commit -m "Ouvrir le thème pollution, déchets et risques"`

### Task 5: Chercher sa commune

**Files:** Create `src/components/Commune.astro`, `src/scripts/commune.ts`, `src/communes.ts`, `tests/communes.test.ts`, `e2e/commune.spec.ts`. Modify `collecte/sources/risques.ts`, `src/pages/question/[id].astro`, `src/pages/theme/[id].astro`, la route qui sert les documents.

**Interfaces — Produces:**
```ts
type Communes = { departement: string; communes: Record<string, { nom: string; radon: 1 | 2 | 3 | null; types: Record<string, number>; derniere: string | null }> }
fichiersCommunes(reconnaissances: Reconnaissances, radon: Ligne[]): Record<string, Communes>   // « communes/33 » → fichier
chercher(communes: Communes, saisie: string): { code: string; nom: string } | null
raconter(commune: Communes['communes'][string]): string
```

- [ ] **Step 1: Écrire les tests**
  - `fichiersCommunes` : 101 fichiers, chacun moins de 200 Ko (le plus gros mesuré : 73 Ko, Pas-de-Calais) ; une commune sans arrêté y figure, avec `types` vide.
  - `chercher` : « saint etienne », « Saint-Étienne » et « ST ETIENNE » trouvent la même commune ; « le havre » et « Havre » aussi ; une commune d'un autre département donne `null`.
  - `raconter` : aucun arrêté donne « n'a jamais été reconnue en état de catastrophe naturelle depuis 1982 », suivi de « Cela ne veut pas dire qu'elle est sans risque » ; radon 3 s'écrit « potentiel élevé », avec une phrase simple sur ce gaz naturel.
  - Navigateur : choisir un département puis taper une commune affiche la réponse ; tout se fait au clavier ; un seul fichier est chargé, après le choix du département ; `?commune=13055` rouvre Marseille ; une commune inconnue donne un message clair.
- [ ] **Step 2:** `npx vitest run tests/communes.test.ts` et `npx playwright test e2e/commune.spec.ts --trace off`. Expected: FAIL.
- [ ] **Step 3: Implémenter** sur le modèle de « Et le vôtre ? » (prénoms), dont `normaliser` est réutilisé. Titre : « Et chez vous ? ». Lien vers Géorisques pour le détail officiel.
- [ ] **Step 4:** mêmes commandes, puis `npm run collecte -- risques`. Expected: PASS, `✓ risques`.
- [ ] **Step 5:** Captures à 360 et 1 200 px, clair et sombre, regardées. `git commit -m "Chercher sa commune"`

### Task 6: Agriculture et alimentation

**Files:** Create `collecte/sources/agriculture.ts`, `collecte/aliments.ts`, `tests/agriculture.test.ts`, extraits. Modify les fichiers d'inscription.

**Interfaces — Produces:** `ademe(jeu: string, champs: string[]): Promise<Ligne[]>` ; `lireCiqual(classeur: Buffer): Map<string, { sucres: Valeur }>` ; `construireAgriculture(bio: Ligne[], cultures: Observation[], vaches: Observation[], pesticides: Observation[], empreintes: Ligne[], ciqual: Map<string, { sucres: Valeur }> | null): Question[]`

- [ ] **Step 1: Écrire les tests**
  - `agriculture-bio` : 99 départements, dispense pour Paris et les Hauts-de-Seine, dite dans la limite. Limite : terres en conversion comprises.
  - `agriculture-bio-evolution` : somme des surfaces bio sur somme des surfaces ; la phrase dit l'année du maximum et le sens depuis.
  - `agriculture-cultures` : 12 cultures sans recouvrement (jamais « céréales » et « blé » ensemble) ; année la plus récente où les 12 ont une valeur. Limite : sans les prairies.
  - `agriculture-vaches` : cheptel de fin d'année, laitières seules ; la phrase cite aussi l'ensemble des bovins. Limite : une vache donne aujourd'hui bien plus de lait qu'autrefois.
  - `agriculture-pesticides` : trois familles, total dans la phrase, comparaison entre la première et la dernière année et mention du maximum. Limite : « Tonnes de substances vendues, bio comprises (soufre, cuivre). Les achats anticipés avant une hausse de taxe déplacent des ventes d'une année à l'autre » (à vérifier dans la notice avant de l'écrire).
  - `agriculture-empreinte` : 14 aliments choisis par leur code, jamais par leur nom ; un code absent fait échouer. Limite : « Pour un kilo prêt à manger, de la ferme à l'assiette. On ne mange pas un kilo de chocolat comme un kilo de pommes de terre. »
  - `agriculture-aliments`, si Ciqual est confirmé : 12 aliments par code ; « traces » vaut 0, « < 0,5 » et « - » valent `null` ; la licence du fichier est lue et notée. Sinon la question n'est pas produite, et ce choix est écrit dans le plan.
- [ ] **Step 2:** `npx vitest run tests/agriculture.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implémenter et inscrire.** Commencer par ouvrir Ciqual (`doi:10.57745/RDMHWY`) pour trancher la 24ᵉ question.
- [ ] **Step 4:** `npm run collecte -- agriculture`, puis `npm run verifier`. Expected: `✓ agriculture`.
- [ ] **Step 5:** `git commit -m "Ouvrir le thème agriculture et alimentation"`

### Task 7: Ensemble et finitions

**Files:** Modify `README.md`, la spécification (tableau des thèmes : sources réelles), `e2e/site.spec.ts`.

- [ ] **Step 1:** Tests navigateur : l'univers « La planète » montre 6 thèmes ouverts ; chaque nouvelle page n'a ni défilement horizontal ni erreur à 360 et 1 200 px.
- [ ] **Step 2:** `npm run collecte` complète, chronométrée. Expected: toutes les sources `✓`, moins de 8 minutes (limite de la publication de nuit : 20), données inchangées pour les anciens thèmes.
- [ ] **Step 3:** `npm run verifier` et toute la suite navigateur. Expected: PASS.
- [ ] **Step 4:** Captures des 4 thèmes et de la recherche de commune, téléphone et ordinateur, clair et sombre, regardées une à une ; relire toutes les phrases à voix haute.
- [ ] **Step 5:** Recherche de secrets, de données personnelles et de noms dans les fichiers et les métadonnées des extraits.
- [ ] **Step 6:** `git commit -m "Présenter l'univers La planète"`. Mise en ligne seulement après accord.
