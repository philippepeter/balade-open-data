# Univers Sortir et découvrir : plan de réalisation

**Goal:** Ouvrir les 4 derniers thèmes, soit 34 questions, dire à chacun ce qu'on peut faire dans sa commune, et ajouter 2 indicateurs au comparateur de pays. Les 29 thèmes du site sont alors ouverts.

**Architecture:** Un collecteur par thème, comme pour les univers précédents. Les gros fichiers (licences sportives, 256 Mo ; monuments, 100 Mo) sont lus au fil de l'eau. Les annonces du Journal officiel et les équipements sportifs ne sont jamais téléchargés : leur interface compte à notre place. La recherche de commune reçoit un quatrième sujet. Le reste de la chaîne ne change pas : collecte → JSON contrôlé → site.

**Tech Stack:** celle du site, sans nouvelle dépendance.

**Spec:** `docs/conception/specs/2026-12-27-balade-open-data-design.md`

## Global Constraints

- Site et textes en français ; code en français pour les noms du domaine.
- Aucune clé d'API, aucun traceur, aucun compte.
- Licences ouvertes sans obligation de partage à l'identique : Licence Ouverte ; réutilisation libre d'Eurostat ; Banque mondiale CC BY 4.0.
- Une donnée absente vaut `null` et s'affiche « non disponible », jamais 0. Une case non vide et illisible arrête la collecte.
- Chaque question affiche titre interrogatif, graphique, phrase calculée, source, période et date de collecte.
- Chaque fichier JSON fait moins de 200 Ko.
- Un département manquant fait échouer la collecte, sauf dispense écrite et dite dans la limite.
- Mobile et ordinateur, clair et sombre, tableau de chiffres pour chaque graphique.
- Le nom d'un collecteur est l'identifiant de son thème : `culture`, `sport`, `tourisme`, `monde`.
- Chaque constructeur est une fonction pure testée sur un extrait réel, sans réseau. Les phrases ne contiennent aucun nombre ni sens de variation écrit en dur.
- **Neutralité.** Sur l'immigration, l'asile et l'aide aux pays pauvres, les phrases décrivent, sans juger ni expliquer par une cause que la source ne donne pas. « Immigré », « étranger » et « né à l'étranger » ne sont jamais échangés, et la limite dit ce que le mot compte.
- **Aucune donnée personnelle.** Ne sortent jamais des collecteurs : l'adresse électronique et l'adresse des festivals, les personnes citées dans la base des monuments, le texte des annonces d'associations. Dans les extraits de test, ces colonnes sont vidées, métadonnées des fichiers comprises.

## Review Focus

1. Un musée ne répond pas une année : le total baisse sans que les visites aient baissé. L'évolution est calculée sur les musées qui ont répondu tous les ans, et la phrase le dit (tâche 1).
2. Quelqu'un lit « licences » comme « sportifs » : une personne peut avoir deux licences, et beaucoup font du sport sans club. La limite le dit (tâche 2).
3. L'année en cours est incomplète (associations : décembre manque ; campings : saison en cours) : le site s'arrête à la dernière année complète (tâches 2 et 3).
4. L'interface du Journal officiel ou celle des équipements change, ou rend une liste coupée à sa limite : la collecte échoue au lieu de publier un total trop bas (tâche 2).
5. Une commune n'a aucun équipement recensé, ou porte trois codes comme Paris, Lyon et Marseille : la recherche répond par une phrase juste (tâche 5).

## Les 34 questions

`C` courbe, `B` barres. « 5+5 » : les cinq premiers et les cinq derniers, `coupure: 5`. Valeurs relevées le 27/12/2026.

| Id | Titre | Graphique | Source et valeur repère |
|---|---|---|---|
| `culture-sorties` | Où sort-on le plus ? | B, 4 sorties, % des 16 ans et plus au moins une fois dans l'année | Eurostat `ilc_scp03`, 2022. Cinéma 40,5, sites culturels 32,4, spectacles 22,2, matchs 19,5 ; cinéma 58,0 en 2015 |
| `culture-musees` | Quels sont les musées les plus visités ? | B, 10 musées, entrées | Ministère de la Culture, 2024. Louvre 8 681 079, Versailles 8 358 074, Orsay 3 751 681 |
| `culture-visites` | Va-t-on plus au musée qu'avant ? | C, millions d'entrées des musées présents chaque année, depuis 2014 | même fichier. 708 musées ayant répondu en 2014, 2019, 2023 et 2024 : 57,5 puis 60,0, 64,9 et 64,6 millions |
| `culture-siecles` | De quand datent les monuments historiques ? | B, 10 périodes | Ministère de la Culture, base Mérimée : 46 370 édifices, dont 7 054 sans date. 16e siècle 5 307, 12e 5 077, 18e 5 041, préhistoire 1 816 |
| `culture-monuments` | Où y a-t-il le plus de monuments historiques ? | B, 5+5 départements | même base. Paris 1 894, Gironde 1 092, Morbihan 1 001 |
| `culture-proprietaires` | À qui appartiennent les monuments historiques ? | B, 6 propriétaires, % | même base. Communes 19 113, particuliers 18 318, sociétés 2 160, État 1 518 |
| `culture-livres` | Où achète-t-on ses livres ? | C, 4 lieux (librairies, grandes surfaces culturelles, internet, vente par correspondance et clubs), % des achats, depuis 1993 | Ministère de la Culture, 2025. Librairies 31 en 1993 et 26 en 2025 ; correspondance et clubs 40 et 2 ; internet 20 |
| `culture-journaux` | De quoi parlent les journaux télévisés ? | C, 4 sujets (international, société, économie, santé), % du temps, 2000 à 2020 | INA, journaux du soir de 5 chaînes. Santé 3,7 en 2019 et 36,2 en 2020 ; international 17,7 en 2000 |
| `culture-festivals` | Quels festivals trouve-t-on en France ? | B, 6 disciplines | Ministère de la Culture : 7 283 festivals. Musique 3 229, spectacle vivant 1 634, livre 892, cinéma 684 |
| `sport-licences` | Quel sport compte le plus de licenciés ? | B, 10 fédérations | Injep, 2023. Football 2 215 848, tennis 1 106 989, équitation 675 186, basket 594 408 |
| `sport-femmes` | Quels sports attirent le plus les femmes ? | B, 5+5 fédérations d'au moins 100 000 licences, % de femmes | même fichier. Équitation 85, gymnastique 84, football 10, tir 11 ; ensemble 37, hors sport scolaire |
| `sport-ages` | À quel âge s'inscrit-on dans un club ? | B, 9 tranches d'âge, licences pour 100 habitants | même fichier, hors sport scolaire ; population de l'Insee |
| `sport-equipements` | Quels équipements sportifs voit-on le plus ? | B, 10 familles | Ministère des Sports, Data ES : 333 632 équipements. Sports de nature 42 118, grands terrains 41 381, tennis 38 327, boulodromes 28 630 |
| `sport-piscines` | Quand a-t-on construit les piscines ? | B, 7 décennies, bassins | même source : 5 363 bassins datés sur 6 293. Années 1960 689, 1970 1 219, 1980 413, 2000 1 106 |
| `sport-europe` | Bouge-t-on assez ? | B, 7 à 10 pays, % des adultes à 150 minutes par semaine | Eurostat `hlth_ehis_pe9e`, 2019. Pays-Bas 61,4, France 27,4, Roumanie 7,9 |
| `sport-associations` | Combien d'associations naissent chaque année ? | C, depuis 1901 | Journal officiel. 1 153 en 1902, 627 en 1915, 14 292 en 1945, 72 125 en 2019, 60 064 en 2020, 77 606 en 2025 |
| `sport-projets` | Pourquoi crée-t-on une association ? | B, 10 domaines, % des thèmes déclarés | même source, 2025 : 125 201 thèmes. Culture 29 547, sport 18 410, loisirs 11 796, entraide 10 329 |
| `tourisme-nuits` | Le tourisme a-t-il retrouvé son niveau d'avant 2020 ? | C, 2 séries (habitants de France, venus de l'étranger), millions de nuits, depuis 2010 | Eurostat `tour_occ_ninat`. 2025 : 320,9 et 150,8 ; 2020 : 212,8 et 45,1 |
| `tourisme-europe` | La France est-elle le pays qui attire le plus ? | B, 7 à 10 pays, millions de nuits de visiteurs étrangers | même source, 2025. Espagne 328,9, Italie 301,6, Turquie 154,8, France 150,8 |
| `tourisme-logement` | Où dort-on en vacances ? | B, 7 logements, % des nuits | Insee, enquête sur les voyages, 2025. Famille et amis 386,6 millions sur 1 020,6, location 176,9, hôtel 171,3, camping 70,8 |
| `tourisme-destinations` | Dans quels pays partent les Français ? | B, 10 pays, millions de voyages | Eurostat `tour_dem_ttw`, 2025. Espagne 6,3, Italie 4,5, Belgique 2,4 ; 196 millions de voyages en France, 36 à l'étranger |
| `tourisme-saison` | Quand les hôtels sont-ils les plus pleins ? | B, 12 mois, millions de nuits | Insee, 2025. Janvier 12,7, août 24,8 |
| `tourisme-campings` | Où y a-t-il le plus de campings ? | B, 5+5 départements, emplacements | Insee, 2026 : 848 302. Vendée 52 275, Charente-Maritime 49 351, Hérault 45 536 |
| `tourisme-vacances` | Qui ne peut pas partir en vacances ? | C, 3 séries (ménages pauvres, ensemble, Union européenne), % | Eurostat `ilc_mdes02`. 2025 : 53,0, 23,2 et 27,5 |
| `tourisme-autour` | Que peut-on faire près de chez soi ? | B, 8 équipements, % des communes qui en ont au moins un ; recherche de commune | Insee, base des équipements 2025. Bibliothèque 13 951 communes, cinéma 1 596 |
| `monde-origines` | D'où viennent les immigrés ? | B, 8 à 11 pays ou groupes de pays, % | Insee, recensement 2023 : 7 257 155 immigrés. Algérie 920 322, Maroc 868 029, Portugal 585 679, Tunisie 348 188 |
| `monde-departements` | Où vivent les immigrés ? | B, 5+5 départements, % de la population | même source. Seine-Saint-Denis 540 336 personnes, Cantal 4 237 |
| `monde-arrivees` | Combien de personnes arrivent et repartent ? | C, 2 séries, milliers, depuis 2006 | Eurostat `migr_imm8` et `migr_emi2`. 2024 : 438,6 arrivées et 263,2 départs, Français compris |
| `monde-raisons` | Pourquoi vient-on s'installer en France ? | C, 4 motifs, milliers de premiers titres de séjour, depuis 2008 | Eurostat `migr_resfirst`. 2025 : études 118,4, famille 91,0, travail 50,8, autres motifs dont l'asile 117,3 |
| `monde-asile` | Où demande-t-on l'asile en Europe ? | B, 7 à 10 pays, pour 100 000 habitants | Eurostat `migr_asyappctza`, 2025. Grèce 534, France 169 (12e sur 32), Union européenne 149 |
| `monde-nationalite` | Combien de personnes deviennent françaises ? | C, depuis 1998 | Eurostat `migr_acq`. 130 385 en 2021, 103 661 en 2024 |
| `monde-expatries` | Où vivent les Français de l'étranger ? | B, 10 pays, inscrits au registre | Ministère de l'Europe et des Affaires étrangères, 2020 : 1 685 638. Suisse 176 425, États-Unis 148 468, Royaume-Uni 144 084 |
| `monde-poids` | Que pèse la France dans l'Union européenne ? | B, 5 mesures, % du total | Eurostat, dernière année. Population 15,3, superficie 15,1, richesse produite 15,8, électricité 22,4, nuits de visiteurs étrangers 9,8 |
| `monde-aide` | Combien la France donne-t-elle aux pays pauvres ? | C, France et Union européenne, % du revenu national | Eurostat `sdg_17_10`, d'après l'OCDE. 2024 : 0,48 et 0,50 |

**Comparateur, 2 indicateurs de plus** : `immigres`, Banque mondiale `SM.POP.TOTL.ZS`, ONU, « % de la population » (France 13,8 en 2024), nommé « Habitants nés dans un autre pays » ; `transferts`, `BX.TRF.PWKR.DT.GD.ZS`, « Argent envoyé par les proches partis à l'étranger », « % du PIB » (France 1,3 en 2025). Le site passe de 21 à 23 indicateurs.

**Écarté :** ce qu'on regarde à la télévision et les entrées au cinéma, année par année : aucun fichier ouvert à jour (les tableaux du CNC sont sur son site, sans jeu de données lisible) ; `culture-journaux` parle des journaux télévisés à la place. DATAtourisme : la liste des lieux est remplie très inégalement selon les régions (392 Mo pour la Normandie, rien en Guyane), un classement serait trompeur. Le patrimoine mondial : pas de liste nationale ouverte. Le temps de parole des femmes : mesures arrêtées en 2019 et 2020. Les titres de séjour et l'asile par département : fichiers du ministère de l'Intérieur dispersés, sans série. Le nombre de voyageurs venus en France : la Banque mondiale s'arrête à 2020.

**Reporté :** les collections des musées (base Joconde, 1,3 Go) ; les librairies par commune ; le passe Culture ; les enquêtes de l'Arcom réponse par réponse ; les nationalités des nouveaux Français, dont le fichier d'Eurostat est incomplet pour la France.

**Hébergements à lire :** deux nouveaux, déjà autorisés : `ministere-culture.s3.sbg.io.cloud.ovh.net` et `journal-officiel-datadila.opendatasoft.com`. Le second publie sous Licence Ouverte 2.0, d'après ses conditions d'utilisation.

---

### Task 1: Culture, médias et patrimoine

**Files:** Create `collecte/sources/culture.ts`, `collecte/musees.ts`, `collecte/monuments.ts`, `tests/culture.test.ts`, `tests/extraits/sortir/`. Modify les fichiers d'inscription : `collecte/index.ts`, `src/{modele,themes,donnees,chiffres,reperes}.ts`, `src/pages/index.astro` (VITRINE), `tests/{themes,chiffres}.test.ts`.

**Interfaces — Consumes:** `lignesCsv`, `corps`, `jeuDatagouv`, `fichierDatagouv` de `collecte/datagouv.ts` ; `exigerDepartements`, `extremes` ; `lireNombre`.

**Interfaces — Produces:**
```ts
compterVisites(csv: string): { annee: string; palmares: { nom: string; entrees: number }[]; evolution: { annee: string; entrees: number }[]; constants: number }
siecleDe(datation: string): string | null                       // « 12e s.;13e s. » → « 12e siècle » ; null : sans date
compterMonuments(lignes: AsyncIterable<Record<string, string>>): Promise<{ total: number; sansDate: number; siecles: Map<string, number>; departements: Map<string, number>; proprietaires: Map<string, number>; communes: Map<string, number> }>
construireCulture(sources: SourcesCulture): Question[]
```

- [ ] **Step 1: Écrire les tests**
  - `compterVisites` : seuls les musées ayant plus de 0 entrée **chaque** année de la série entrent dans l'évolution, et leur nombre est dit ; un total vide ou à 0 est une absence de réponse. Le palmarès garde la ligne principale d'un musée (`lien_avec` vide) : les catacombes ne s'ajoutent pas à Carnavalet. Une dernière année où moins de 80 % des musées de l'année précédente répondent n'est pas retenue.
  - Noms de musées lisibles : « musée national des châteaux de Versailles et de Trianon » devient « Château de Versailles » ; un nom non prévu garde sa forme avec une majuscule.
  - `siecleDe` : premier siècle cité ; « Antiquité » réunit les cinq premiers siècles ; les siècles du 6e au 11e forment une seule période ; « Moyen Age » sans siècle est compté avec les édifices sans date ; « 20 s. » lu « 20e s. » ; « limite 12e s. 13e s. » donne le 12e ; un libellé inconnu lève s'il dépasse 1 % des lignes.
  - `compterMonuments` : les notices de renvoi et les lignes sans protection « MH » sont écartées ; un édifice à plusieurs propriétaires va dans « Plusieurs propriétaires » ; 101 départements exigés ; les colonnes de personnes ne sont jamais lues.
  - `culture-visites` : la phrase compare la première et la dernière année, et donne le creux de la série. `culture-monuments` : nombre d'édifices protégés, pas de visites. `culture-proprietaires` : la somme des parts fait 100, propriétaire inconnu compris.
  - `culture-siecles`, limite : date de la première partie construite, et nombre d'édifices sans date.
  - `culture-sorties`, limite : enquête de 2022, sur douze mois en partie touchés par les fermetures liées au Covid. La comparaison avec 2015 est dite avec cette réserve.
  - `culture-livres` : « 0,31 » lu comme 31 % ; les années sans chiffre restent vides, sans zéro.
  - `culture-journaux` : fichier en Windows-1252 et sans en-tête ; la somme des parts d'une année fait 100. Limite : série arrêtée en 2020 par l'INA, dite dans la phrase par son année.
  - `culture-festivals` : « Saison » et « saison » ne font qu'un ; les adresses électroniques ne sont jamais lues.
  - Chiffres clés : trois, chacun daté.
- [ ] **Step 2:** `npx vitest run tests/culture.test.ts`. Expected: FAIL, module absent.
- [ ] **Step 3: Implémenter et inscrire.** VITRINE : `culture-musees`.
- [ ] **Step 4:** `npm run collecte -- culture`, puis `npm run verifier`. Expected: `✓ culture`, moins de 2 minutes. Relire les phrases.
- [ ] **Step 5:** `git commit -m "Ouvrir le thème culture, médias et patrimoine"`

### Task 2: Sport et associations

**Files:** Create `collecte/sources/sport.ts`, `collecte/licences.ts`, `collecte/opendatasoft.ts`, `tests/sport.test.ts`, extraits. Modify les fichiers d'inscription ; `collecte/sources/education.ts` et les autres collecteurs qui interrogent déjà cette interface, si le même code s'y trouve.

**Interfaces — Consumes:** `palmares` de `collecte/organismes.ts` ; `lignesCsv`.

**Interfaces — Produces:**
```ts
compter(base: string, jeu: string, options: { par: string; ou?: string }): Promise<Map<string, number>>   // opendatasoft.ts ; passe par l'export, qui n'est pas coupé à 100 lignes
compterLicences(lignes: AsyncIterable<Record<string, string>>): Promise<{ total: number; federations: Map<string, { code: string; femmes: number; hommes: number; total: number }>; ages: Map<string, number> }>   // hors fédérations scolaires et universitaires, codes 601 à 605
nommerFederation(nom: string): string                                                          // « FF de Judo, Jujitsu, Kendo et DA » → « Judo et arts martiaux associés »
construireSport(sources: SourcesSport): Question[]
```

- [ ] **Step 1: Écrire les tests**
  - `compterLicences` : codes 601 à 605 écartés ; `sport-licences` ne garde que les fédérations d'un seul sport (codes sous 400) ; la somme des âges et des sexes égale le total de la ligne, sinon la lecture lève ; « NR » compté dans le total, pas dans les âges.
  - `sport-licences`, limite : « Une licence n'est pas une personne : on peut en avoir deux. Le sport à l'école et le sport sans club ne sont pas comptés. »
  - `sport-femmes` : fédérations d'au moins 100 000 licences.
  - `sport-ages` : tranches de l'Insee et du fichier alignées ; pas de rapport calculé sur « 80 à 99 ans ».
  - `compter` : une réponse sans résultat lève ; le total des groupes est comparé au nombre d'enregistrements annoncé.
  - `sport-equipements` : libellés en français courant (« Terrain de grands jeux » : « Terrains de football, rugby… ») ; un court compte pour un équipement, dit dans la limite. `sport-europe` : par `palmares`, activité d'endurance seule, chiffres déclarés par les personnes interrogées en 2019.
  - `sport-piscines` : décennie de mise en service ; les bassins sans date sont comptés dans la limite ; une décennie en cours est dite « depuis 2020 ». Limite : bassins encore ouverts seulement, un site peut en avoir plusieurs.
  - `sport-associations` : dernière année complète, jamais l'année en cours ; 1901 commence en juillet, donc la courbe commence en 1902 ; créations seulement, annonces initiales, sans les rectificatifs. La phrase donne le premier, le dernier et le record. Limite : une annonce ne dit pas si l'association vit encore ; l'Alsace et la Moselle ont leur propre registre, à confirmer sur le site du Journal officiel avant de l'écrire.
  - `sport-projets` : une association peut déclarer plusieurs thèmes, la limite le dit ; libellés raccourcis par une table, un libellé inconnu lève.
  - Aucun titre, objet ni nom d'association dans `data/` ni dans les extraits.
  - Chiffres clés : trois, chacun daté.
- [ ] **Step 2:** `npx vitest run tests/sport.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implémenter et inscrire.** VITRINE : `sport-associations`.
- [ ] **Step 4:** `npm run collecte -- sport`, puis `npm run verifier`. Expected: `✓ sport`, moins de 2 minutes.
- [ ] **Step 5:** `git commit -m "Ouvrir le thème sport et associations"`

### Task 3: Tourisme et loisirs

**Files:** Create `collecte/sources/tourisme.ts`, `collecte/equipements.ts`, `tests/tourisme.test.ts`, extraits. Modify les fichiers d'inscription.

**Interfaces — Consumes:** `palmares` ; le lecteur des fichiers Melodi de l'Insee déjà utilisé par les autres thèmes ; `extremes`.

**Interfaces — Produces:**
```ts
compterEquipements(lignes: AsyncIterable<Record<string, string>>): Promise<Map<string, Map<string, number>>>   // commune → type → nombre ; BPE_MEASURE = FACILITIES, GEO_OBJECT = COM
construireTourisme(sources: SourcesTourisme): Question[]
```

- [ ] **Step 1: Écrire les tests**
  - `tourisme-nuits` : une année où l'un des deux chiffres manque reste vide (2012) ; la phrase compare la dernière année à 2019 pour chaque série. Limite : hôtels, campings et résidences ; les locations entre particuliers n'y sont pas.
  - `tourisme-europe` : par `palmares` ; la phrase donne le rang de la France, quel qu'il soit. Limite : nuits et non visiteurs ; la France passe pour le pays le plus visité quand on compte les arrivées, donc beaucoup de courts séjours : cette phrase n'est écrite que si une source ouverte la confirme.
  - `tourisme-logement` : la somme des parts fait 100 ; les voyages professionnels sont écartés.
  - `tourisme-destinations` : une valeur marquée peu fiable par Eurostat n'est pas montrée. Limite : voyages d'au moins une nuit, tous motifs.
  - `tourisme-saison` : la dernière année où les 12 mois existent.
  - `tourisme-campings` : 101 départements, un département sans camping vaut 0 et la limite le dit.
  - `tourisme-vacances`, limite : « Ne pas avoir les moyens d'une semaine de vacances par an hors de chez soi. Ne pas partir par choix n'est pas compté. »
  - `compterEquipements` : la somme des communes égale la ligne France pour les bibliothèques, les cinémas et les piscines ; sinon la collecte lève.
  - `tourisme-autour` : le nombre total de communes vient du recensement, car les communes sans équipement ne sont pas dans le fichier.
  - Chiffres clés : trois, chacun daté.
- [ ] **Step 2:** `npx vitest run tests/tourisme.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implémenter et inscrire.** VITRINE : `tourisme-europe`.
- [ ] **Step 4:** `npm run collecte -- tourisme`, puis `npm run verifier`. Expected: `✓ tourisme`.
- [ ] **Step 5:** `git commit -m "Ouvrir le thème tourisme et loisirs"`

### Task 4: La France et le monde

**Files:** Create `collecte/sources/monde.ts`, `tests/monde.test.ts`, extraits. Modify les fichiers d'inscription ; `collecte/sources/pays.ts`, `tests/pays.test.ts` (2 indicateurs).

**Interfaces — Consumes:** `palmares`, `extremes`, `lireFeuilles`.

**Interfaces — Produces:** `construireMonde(sources: SourcesMonde): Question[]`

- [ ] **Step 1: Écrire les tests**
  - `monde-origines` : les groupes (« Autres pays d'Afrique ») sont placés après les pays et nommés comme des groupes ; la phrase ne cite comme premier qu'un pays. Limite : « Un immigré est une personne née étrangère à l'étranger. Elle peut être devenue française. »
  - `monde-departements` : part calculée sur la population du même recensement ; Mayotte absente du fichier, dit dans la limite.
  - `monde-arrivees` : les Français qui reviennent ou partent sont compris, dit dans la limite ; estimations de l'Insee.
  - `monde-raisons` : le motif « autres » est nommé d'après ce qu'il contient (asile, soins, visiteurs) ; Européens non comptés, dit dans la limite ; dernière année provisoire si Eurostat la marque ainsi.
  - `monde-asile` : premières demandes, pour 100 000 habitants, par `palmares` ; Union européenne hors classement. Limite : une demande n'est pas un accord.
  - `monde-nationalite` : la phrase donne le premier chiffre, le plus haut et le dernier.
  - `monde-expatries` : la date du registre est dans la phrase ; noms de pays en français courant (« ETATS-UNIS » → « États-Unis »). Limite : « S'inscrire n'est pas obligatoire : le nombre réel est plus élevé. Le ministère n'a pas publié de fichier ouvert plus récent. »
  - `monde-poids` : chaque part porte son année ; la phrase compare la plus forte et la plus faible à la part de la population.
  - `monde-aide` : la phrase donne l'écart avec l'objectif de 0,7 % fixé par l'ONU, vérifié avant d'être écrit.
  - Comparateur : 23 indicateurs ; la France a une valeur récente pour les deux nouveaux ; bornes de 0 à 100.
  - Aucune phrase ne contient « trop », « seulement », « afflux », « vague » ni « record » appliqué à des personnes migrantes.
  - Chiffres clés : trois, chacun daté.
- [ ] **Step 2:** `npx vitest run tests/monde.test.ts tests/pays.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implémenter et inscrire.** VITRINE : `monde-poids`.
- [ ] **Step 4:** `npm run collecte -- monde pays`, puis `npm run verifier`. Expected: `✓` pour les deux.
- [ ] **Step 5:** `git commit -m "Ouvrir le thème la France et le monde"`

### Task 5: Sortir dans ma commune

**Files:** Create `src/sorties.ts`, `src/pages/donnees/sorties/[departement].json.ts`, `tests/sorties-commune.test.ts`. Modify `collecte/equipements.ts`, `src/components/Commune.astro`, `src/scripts/commune.ts`, `src/donnees.ts`, `src/pages/{question,theme}/[id].astro`, `e2e/commune.spec.ts`.

**Interfaces — Consumes:** `compterEquipements` (Task 3) ; `compterMonuments().communes` (Task 1), relu par le collecteur `tourisme` ; `chercher`, `proposer`.

**Interfaces — Produces:**
```ts
// src/sorties.ts
interface CommuneSorties { nom: string; monuments: number; culture: Record<string, number>; sport: Record<string, number> }   // clés courtes, types absents non écrits
interface CommunesSorties { departement: string; annee: string; communes: Record<string, CommuneSorties> }
raconterSorties(commune: CommuneSorties, d: CommunesSorties): string
// collecte/equipements.ts
regrouperSorties(equipements: Map<string, Map<string, number>>, monuments: Map<string, number>, noms: Map<string, string>): Record<string, CommunesSorties>
```
`Commune.astro` reçoit `sujet: 'risques' | 'fibre' | 'elections' | 'sorties'` ; `tourisme-autour` prend le quatrième.

- [ ] **Step 1: Écrire les tests**
  - `raconterSorties`, Mende : « À Mende, on trouve 1 cinéma, 2 bibliothèques, 1 piscine… » ; singulier et pluriel ; 6 équipements au plus dans la phrase, du plus rare au plus courant, puis les terrains de sport en un seul nombre ; monuments historiques en dernier.
  - Une commune sans rien : « Aucun équipement de sport, de loisirs ou de culture n'est recensé à … », sans dire qu'il n'y a rien à faire.
  - Paris, Lyon et Marseille : une seule commune chacune, arrondissements additionnés une fois.
  - Une commune fusionnée dans un seul des deux fichiers : ses monuments vont à la commune nouvelle, ou sont dits « non disponibles », jamais 0.
  - Chaque fichier de département pèse moins de 200 Ko, Pas-de-Calais compris.
  - Navigateur : sur `question/tourisme-autour`, chercher une commune donne une phrase annoncée ; les trois autres recherches marchent comme avant.
- [ ] **Step 2:** `npx vitest run tests/sorties-commune.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implémenter.** Un fichier par département sous `data/documents/sorties/`.
- [ ] **Step 4:** même commande, puis `npm run collecte -- tourisme` et `npm run verifier`. Expected: PASS.
- [ ] **Step 5:** `git commit -m "Chercher où sortir dans sa commune"`

### Task 6: Ensemble et finitions

**Files:** Modify `README.md`, la spécification (tableau des thèmes : sources réelles ; 23 indicateurs), `src/pages/index.astro` si un texte annonce encore des thèmes à venir, `e2e/site.spec.ts`.

- [ ] **Step 1:** Tests navigateur : les 6 univers montrent 29 thèmes, tous ouverts ; plus aucune mention « bientôt » ; chaque nouvelle page n'a ni défilement horizontal ni erreur à 360 et 1 200 px.
- [ ] **Step 2:** `npm run collecte` complète, chronométrée. Expected: 32 sources `✓`, moins de 10 minutes (limite de la publication de nuit : 20), données inchangées pour les anciens thèmes.
- [ ] **Step 3:** `npm run verifier` et toute la suite navigateur. Expected: PASS.
- [ ] **Step 4:** Captures des 4 thèmes et de la recherche de commune, téléphone et ordinateur, clair et sombre, regardées une à une ; relire toutes les phrases à voix haute, en cherchant un mot qui prendrait parti.
- [ ] **Step 5:** Recherche de secrets, de données personnelles et de noms dans `data/`, les extraits et leurs métadonnées.
- [ ] **Step 6:** `git commit -m "Présenter l'univers Sortir et découvrir"`. Mise en ligne seulement après accord.
