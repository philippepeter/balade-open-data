# Univers La vie publique : plan de réalisation

**Goal:** Ouvrir les 3 thèmes de l'univers, soit 25 questions, laisser chacun chercher l'élection de sa commune, et ajouter 2 indicateurs au comparateur de pays.

**Architecture:** Un collecteur par thème, comme pour les univers précédents. Les résultats électoraux (405 Mo) sont lus au fil de l'eau et additionnés par commune. Le fichier des candidats (2,4 Go) commence par la dernière élection : la lecture s'arrête dès que les municipales sont passées. La recherche de commune reçoit un troisième sujet. Le reste de la chaîne ne change pas : collecte → JSON contrôlé → site.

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
- Le nom d'un collecteur est l'identifiant de son thème : `elections`, `justice`, `securite`.
- Chaque constructeur est une fonction pure testée sur un extrait réel, sans réseau. Les phrases ne contiennent aucun nombre ni sens de variation écrit en dur.
- **Neutralité.** Aucun nom de candidat, d'élu ou de parti, aucune nuance politique, ni sur le site ni dans les données. Les phrases décrivent, sans juger ni expliquer par une cause que la source ne donne pas.
- **Aucune donnée personnelle.** Les colonnes de noms, prénoms, dates de naissance, nuances et titres de listes ne sortent jamais des collecteurs. Seul l'âge des maires est calculé, puis compté par tranche. Dans les extraits de test, ces colonnes sont vidées ou remplacées par des valeurs inventées, métadonnées des fichiers comprises.
- Un chiffre de la délinquance est toujours dit « enregistré par la police et la gendarmerie ».

## Review Focus

1. Quelqu'un lit « plus de violences sexuelles enregistrées » comme « plus de violences sexuelles commises » : la limite dit que le chiffre dépend aussi des plaintes déposées (tâche 4).
2. Une élection nouvelle arrive (présidentielle d'avril 2027), ou un seul de ses tours : le site prend la dernière élection complète de chaque type, et la phrase nomme son année (tâches 1 et 2).
3. Une commune a fusionné, n'a eu aucune liste, compte 9 inscrits, ou affiche plus de votants que d'inscrits (1 cas) : la recherche répond sans pourcentage absurde (tâche 5).
4. « Une seule liste » est comparé avec 2020 : la règle du scrutin a changé en 2026 pour les communes de moins de 1 000 habitants, la limite le dit et aucune évolution n'est affichée (tâche 2).
5. Une prison de 17 places affiche 271 % : le graphique garde les quartiers d'au moins 50 places, et la phrase donne aussi le nombre de détenus (tâche 3).

## Les 25 questions

`C` courbe, `B` barres. « 5+5 » : les cinq premiers et les cinq derniers, `coupure: 5`. Valeurs relevées le 27/12/2026.

| Id | Titre | Graphique | Source et valeur repère |
|---|---|---|---|
| `elections-participation` | Vote-t-on moins qu'avant ? | C, 4 séries (présidentielle, législatives, européennes, municipales, 1er tour), % des inscrits, depuis 1999 | data.gouv.fr d'après le ministère de l'Intérieur. Présidentielle 79,5 en 2012, 73,7 en 2022 ; législatives 47,5 en 2022, 66,7 en 2024 ; municipales 63,6 en 2014, 44,7 en 2020, 57,1 en 2026 |
| `elections-departements` | Où vote-t-on le plus ? | B, 5+5, dernière présidentielle, 1er tour | même fichier. 2022 : Gers 80,8, Lozère 80,5, Guyane 36,2, Mayotte 40,3 |
| `elections-blancs` | Vote-t-on blanc ? | B, second tour de chaque présidentielle, votes blancs et nuls, % des votants | même fichier. 2002 5,4, 2017 11,5, 2022 8,7 (dont blancs 6,4) |
| `elections-listes` | Avait-on le choix aux municipales ? | B, 1, 2, 3, 4, 5 listes et plus, % des communes ; recherche de commune | même source, candidats. 2026 : 23 733 communes sur 34 884 avec une seule liste, soit 68 % |
| `elections-une-voix` | Une voix peut-elle changer une élection ? | B, communes selon l'avance du gagnant au tour décisif : égalité, 1 voix, 2 à 5, 6 à 10 | même source. 2026 : 117 communes à une voix ou à égalité (7 égalités), 516 à 5 voix au plus, 1 000 à 10 voix au plus |
| `elections-femmes` | Quelle place ont les femmes parmi les élus ? | B, 6 mandats, % | Répertoire national des élus, novembre 2026. Départements 50,0, régions 48,9, conseils municipaux 48,1, Sénat 38,8, Assemblée 38,3, maires 22,9 |
| `elections-maires` | Quel âge ont les maires ? | B, 7 tranches d'âge | même source. 34 845 maires, la moitié a plus de 61 ans ; 169 ont moins de 30 ans, 446 ont 80 ans ou plus |
| `elections-metiers` | Quel est le métier des maires ? | B, 8 groupes, % | même source. Retraités 36, cadres et professions libérales 23, professions intermédiaires 11, agriculteurs 11, ouvriers 3 |
| `elections-partis` | D'où vient l'argent des partis ? | B, 6 ressources, millions d'euros | Commission des comptes de campagne, 2024 : 575 partis. Aide de l'État 70,3, dons 30,2, cotisations des adhérents 23,6, versements des élus 19,1 |
| `justice-prisons` | Les prisons sont-elles pleines ? | C, 2 séries (détenus, places), depuis 1990 | Ministère de la Justice, au 1er janvier. 45 420 détenus pour 36 615 places en 1990 ; 86 140 pour 63 411 en 2026. Dernier mois publié : 90 020 au 1er septembre 2026 |
| `justice-etablissements` | Dans quelles prisons manque-t-on le plus de place ? | B, 10 quartiers d'au moins 50 places, % d'occupation | Ministère de la Justice, dernier mois. Majicavo 274, Carcassonne 245, Faa'a 241, Amiens 240 |
| `justice-motifs` | Pourquoi est-on en prison ? | B, 10 motifs, % des condamnés écroués | même ministère, 1er janvier 2026. Violences 22,7, vols 15,9, stupéfiants 15,9, viols et agressions sexuelles 10,9, route 9,2 |
| `justice-ages` | À quel âge va-t-on en prison ? | B, 7 tranches d'âge, pour 100 000 habitants | même ministère. 25-30 ans 449, 60 ans et plus 22 ; hommes 330, femmes 12 |
| `justice-dehors` | Une peine se passe-t-elle toujours en prison ? | C, 2 séries (personnes écrouées, personnes suivies en milieu ouvert), depuis 1990 | même ministère. 2025 : 96 923 et 179 552 |
| `justice-depenses` | Combien coûtent les tribunaux ? | B, 7 à 11 pays, euros par habitant | Eurostat `sdg_16_30`, 2024. France 121, 14e sur 30 ; Union européenne 131, Luxembourg 314 |
| `justice-confiance` | Croit-on la justice indépendante ? | B, 7 à 10 pays, % de « plutôt bonne » ou « très bonne » | Eurostat `sdg_16_40`, 2025. Finlande 89, Union européenne 54, France 51, Pologne 24 |
| `justice-infractions` | Combien d'infractions existe-t-il ? | B, 4 familles | Ministère de la Justice, Natinf, octobre 2026. 17 239 : délits 9 566, contraventions 6 750, crimes 887 |
| `securite-delits` | Quelles infractions augmentent ? | C, 4 séries (violences physiques, violences sexuelles, escroqueries, cambriolages), milliers, depuis 2016 | Ministère de l'Intérieur (SSMSI). 2016 et 2025 : violences physiques 277 et 472, escroqueries 249 et 445, violences sexuelles 52 et 132, cambriolages 249 et 212 |
| `securite-cambriolages` | Où cambriole-t-on le plus ? | B, 5+5, pour 1 000 logements | même source, 2025. Guyane 9,8, Cher 9,3, Ain 8,7, Haute-Corse 0,8 |
| `securite-homicides` | Tue-t-on plus en France qu'ailleurs ? | B, 7 à 10 pays, pour 100 000 habitants | Eurostat `crim_off_cat`, 2024. France 1,3, 9e sur 34 ; Lituanie 2,6, Italie 0,6 |
| `securite-quartier` | Se plaint-on de la délinquance près de chez soi ? | C, France et Union européenne, % des habitants | Eurostat `sdg_16_20`. France 22,3 en 2004, 14,7 en 2023 ; Union européenne 10,0 |
| `securite-pompiers` | Pourquoi appelle-t-on les pompiers ? | B, 8 motifs, milliers d'interventions | Ministère de l'Intérieur, 2024 : 4 754 811. Secours aux personnes 80 %, accidents de la route 6 %, incendies 5 % ; 17 156 nids de guêpes et autres hyménoptères |
| `securite-incendies` | Y a-t-il plus d'incendies qu'avant ? | C, milliers d'incendies, depuis 2008 | même source, un fichier par an. 309 878 en 2008, 343 301 en 2009, 234 702 en 2024 |
| `securite-defense` | Dépense-t-on plus pour l'armée ? | C, France et Union européenne, % du PIB, depuis 1995 | Eurostat `gov_10a_exp`, GF02. France 2,5 en 1995, 1,9 en 2024 ; Union européenne 1,5 |
| `securite-femmes` | Combien de femmes dans l'armée ? | C, 3 séries (officiers, sous-officiers, militaires du rang), %, depuis 2001 | Ministère des Armées. Ensemble 10,1 en 2001, 17,6 en 2025 |

**Comparateur, 2 indicateurs de plus** (domaine Société) : `homicides`, Banque mondiale `VC.IHR.PSRC.P5`, ONUDC, « pour 100 000 habitants » (France 1,34 en 2023, États-Unis 5,76) ; `defense`, `MS.MIL.XPND.GD.ZS`, SIPRI, « % du PIB » (France 2,03 en 2025). Le site passe de 19 à 21 indicateurs.

**Écarté :** les morts au sein du couple : Eurostat compte 96 femmes en 2024, le bilan officiel du ministère de l'Intérieur 107, et ce bilan n'est pas publié en données ouvertes. Le nombre de juges par pays : le fichier d'Eurostat n'en compte que 396 en Autriche, il est incomplet. La délinquance commune par commune, dont beaucoup de cases sont masquées et où un seul fait change le taux d'un village. Les scores des candidats et des partis, pour rester neutre. L'annuaire des avocats : des données personnelles, et des colonnes qui changent d'un mois à l'autre. Les décomptes de votes au Parlement et de recours au 49.3 publiés par des particuliers : pas de source officielle à jour. La liste des affaires jugées : les fichiers ouverts des condamnations s'arrêtent à 2020.

**Reporté :** le nombre de lois et de codes (fichiers LEGI, sur un hébergement non ouvert aujourd'hui) ; les interventions des pompiers par département ; les policiers municipaux ; le registre des représentants d'intérêts ; l'enquête de victimation après 2021.

**Hébergement à lire :** aucun nouveau. `data-pipeline-open.s3.sbg.io.cloud.ovh.net` et `static.data.gouv.fr` sont déjà autorisés.

---

### Task 1: Lire les résultats électoraux

**Files:** Create `collecte/elections.ts`, `tests/elections.test.ts`, `tests/outils/public.ts`, `tests/extraits/public/`.

**Interfaces — Consumes:** `lignesCsv`, `corps` de `collecte/datagouv.ts` ; `lireNombre` ; `nomDepartement`.

**Interfaces — Produces:**
```ts
interface Bureaux { inscrits: number; votants: number; blancs: number | null; nuls: number }   // blancs null : comptés avec les nuls, avant 2017
interface Scrutin { type: string; annee: string; tour: 1 | 2; france: Bureaux; communes: Map<string, Bureaux & { nom: string }> }   // type : 'pres' | 'legi' | 'euro' | 'muni'…
compterVotes(lignes: AsyncIterable<Record<string, string>>): Promise<Map<string, Scrutin>>        // clé « 2022_pres_t1 »
dernier(scrutins: Map<string, Scrutin>, type: string, tour: 1 | 2): Scrutin
departementDe(commune: string): string | undefined                                               // « 97101 » → « 971 » ; étranger et collectivités du Pacifique : undefined
interface Duel { listes: number; tour: 1 | 2; ecart: number | null }                              // listes : au 1er tour ; ecart null : une seule liste, ou personne d'élu
compterListes(lignes: AsyncIterable<Record<string, string>>): Promise<{ annee: string; communes: Map<string, Duel> }>
```

- [ ] **Step 1: Écrire les tests**
  - `compterVotes` : les bureaux d'une commune s'additionnent ; `blancs` vide donne `null` pour tout le scrutin, jamais 0 ; une case illisible lève en nommant la colonne ; Les Abymes (« ZA » en 2022, « 971 » en 2026) reste une seule commune, 97101.
  - `departementDe` : 2A004 → 2A, 97101 → 971, 98818 et ZZ001 → undefined.
  - `dernier` : entre 2017 et 2022 rend 2022 ; un scrutin de moins de 30 000 communes n'est pas retenu pour un 1er tour, ce qui protège d'un dépôt partiel ; aucun scrutin du type lève.
  - `compterListes` : une liste présente dans trois bureaux compte une fois ; le tour décisif est le second quand il existe ; 126 voix contre 126 au second tour donne un écart de 0 ; 109 contre 109 au premier tour, sans second tour dans le fichier (89251), donne `null` car personne n'est élu ; la lecture s'arrête à la première ligne qui suit les deux tours des municipales, vérifié en comptant les lignes tirées du flux ; des municipales absentes lèvent.
- [ ] **Step 2:** `npx vitest run tests/elections.test.ts`. Expected: FAIL, module absent.
- [ ] **Step 3: Implémenter.** Colonnes lues, et elles seules : `id_election`, `code_commune`, `libelle_commune`, `inscrits`, `votants`, `blancs`, `nuls` ; `id_election`, `code_commune`, `no_panneau`, `voix`. Délai de 5 minutes ; 25 s et 124 Mo mesurés pour le premier fichier, 3 s pour le second. La lecture interrompue annule le téléchargement.
- [ ] **Step 4:** même commande. Expected: PASS.
- [ ] **Step 5:** `git commit -m "Lire les résultats des élections"`

### Task 2: Élections et politique

**Files:** Create `collecte/sources/elections.ts`, `collecte/elus.ts`, extraits. Modify les fichiers d'inscription : `collecte/index.ts`, `src/{modele,themes,donnees,chiffres,reperes}.ts`, `src/pages/index.astro` (VITRINE), `tests/{themes,chiffres,elections}.test.ts`.

**Interfaces — Consumes:** Task 1 ; `exigerDepartements`, `extremes`, `jeuDatagouv`, `fichierDatagouv`.

**Interfaces — Produces:**
```ts
compterMaires(csv: string, auJour: string): { total: number; ages: Map<string, number>; mediane: number; metiers: Map<string, number>; femmes: number }   // auJour : date du fichier, AAAA-MM-JJ
partDesFemmes(lignes: AsyncIterable<Record<string, string>>): Promise<number>                     // lit « Code sexe », rien d'autre
compterRessources(csv: string): { annee: string; partis: number; total: number; ressources: Map<string, number> }
construireElections(sources: SourcesElections): Question[]                                       // SourcesElections : scrutins, listes, maires, femmes (Map<mandat, part>), partis
```

- [ ] **Step 1: Écrire les tests**
  - `elections-participation` : un point par scrutin, aucune année inventée entre deux ; la phrase donne, pour la présidentielle, le plus haut et le dernier. Limite : « Part des inscrits. Avant 2012, une partie des votes de l'étranger et d'outre-mer manque : le chiffre peut différer d'un point du résultat officiel. Seules les grandes communes figurent dans le fichier des municipales de 2008 : elles ne sont pas montrées. »
  - `elections-departements` : 101 départements ; Français de l'étranger et collectivités à statut particulier écartés, dit dans la limite.
  - `elections-blancs` : `null` pour les blancs seuls avant 2017 ; la phrase sépare blancs et nuls pour la dernière élection. Limite : « Depuis 2014, les votes blancs sont comptés à part, mais ne changent pas le résultat. »
  - `elections-listes` : la somme fait 100. Limite : « Depuis 2026, on vote partout pour des listes complètes. Dans les petites communes, on votait avant pour des personnes : la comparaison avec 2020 n'aurait pas de sens. Les communes sans aucune liste ne sont pas comptées. »
  - `elections-une-voix` : les communes à une seule liste sont écartées et leur nombre est dit ; une égalité n'est comptée qu'au second tour. Limite : « À égalité, la liste dont les candidats sont les plus âgés en moyenne l'emporte. » La règle est vérifiée dans le code électoral (article L262) avant d'être écrite ; sinon la phrase est retirée.
  - `elections-femmes` : 6 mandats ; un code sexe autre que M ou F lève.
  - `compterMaires` : né le 21 novembre 1996 et fichier du 20 novembre 2026, il a 29 ans ; « Ancien cadre » et « Ancien ouvrier » vont dans les retraités ; « Elève, étudiant », « Militaire du contingent » et « Personne diverse » dans « Autres » ; une catégorie inconnue lève avec son libellé.
  - `elections-metiers`, limite : « Métier déclaré par l'élu. Un retraité n'est pas compté dans son ancien métier. »
  - `compterRessources` : « - » vaut 0 ; un compte qui n'est pas en euros est écarté et compté ; les versements entre partis ne sont pas additionnés, car ce serait compter deux fois le même argent, et la limite le dit.
  - Aucune phrase, aucun point, aucun fichier de `data/` de ce thème ne contient un nom d'élu ou de parti : test sur les noms de l'extrait.
  - Chiffres clés : trois, chacun daté.
- [ ] **Step 2:** `npx vitest run tests/elections.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implémenter et inscrire.** Barres horizontales pour `Mandat`, `Métier`, `Ressource`. VITRINE : `elections-participation`.
- [ ] **Step 4:** `npm run collecte -- elections`, puis `npm run verifier`. Expected: `✓ elections`, moins de 2 minutes. Relire les phrases.
- [ ] **Step 5:** `git commit -m "Ouvrir le thème élections et politique"`

### Task 3: Justice et droit

**Files:** Create `collecte/sources/justice.ts`, `collecte/prisons.ts`, `tests/justice.test.ts`, extraits. Modify les fichiers d'inscription.

**Interfaces — Consumes:** `lireFeuilles` de `collecte/arcep.ts`, déplacé dans `collecte/classeurs.ts` avec `Tableau` car il ne sert plus à la seule Arcep ; `choisirDernier`.

**Interfaces — Produces:**
```ts
lireDensites(classeur: Buffer): { date: string; detenus: number; places: number; quartiers: { nom: string; places: number; detenus: number }[] }   // feuilles « Tab6 » et « Tab24 »
compterInfractions(csv: string): Map<string, number>
palmares(observations: Observation[], options: { dims: Record<string, string>; quoi: string }): { annee: string; points: Point[]; rang: number; pays: number }   // dans organismes.ts : dernière année où la France figure, Union européenne hors classement
construireJustice(sources: SourcesJustice): Question[]
```

- [ ] **Step 1: Écrire les tests**
  - `justice-prisons` : la phrase donne le taux d'occupation du dernier 1er janvier et le nombre de détenus du dernier mois publié, avec sa date. Limite : « Places réellement utilisables. »
  - `lireDensites` : les titres et les notes de bas de tableau ne sont pas des prisons ; la date vient du classeur, pas de son nom ; le mois le plus récent est choisi d'après l'adresse `JJMMAAAA`.
  - `justice-etablissements` : au moins 50 places ; La Roche-sur-Yon (17 places) absente ; noms lisibles (« Carcassonne », « Tours »), sigle MA ou CP retiré ; un nom non prévu garde sa forme d'origine en capitales réduites. Limite : le seuil, et « quartiers de plus de 120 % seulement ».
  - `justice-motifs` : libellés remis en français courant ; la somme des parts reste entre 99 et 101. Limite : « Condamnés écroués, selon l'infraction principale. Les personnes en attente de jugement n'y figurent pas. »
  - `justice-ages` : « De 25 à  moins de 30 ans » devient « 25 à 29 ans » ; la phrase compare hommes et femmes.
  - `justice-dehors` : les années sans l'un des deux chiffres s'arrêtent, sans zéro ; « milieu ouvert » est expliqué (sursis avec suivi, travail d'intérêt général, contrôle judiciaire…), d'après le schéma du ministère. Limite : une personne sous bracelet est écrouée sans être détenue.
  - `palmares` : les 3 premiers, les 3 derniers, puis la France, l'Allemagne, l'Espagne et l'Italie, sans doublon, triés du plus haut au plus bas ; « EU27_2020 » n'a pas de rang ; le Liechtenstein, 40 000 habitants, est écarté car un seul cas y change tout ; une année où la France manque n'est pas retenue.
  - `justice-depenses`, limite : sans la police ni les prisons ; salaires et prix différents d'un pays à l'autre.
  - `justice-confiance`, limite : sondage, ce que les gens pensent et non une mesure de l'indépendance.
  - `justice-infractions` : délits douaniers et fiscaux avec les délits, contraventions douanières avec les contraventions ; la somme égale le nombre de lignes. Limite : « Une ligne par cas prévu par les textes : un même acte peut en occuper plusieurs selon les circonstances. »
  - Chiffres clés : trois, chacun daté.
- [ ] **Step 2:** `npx vitest run tests/justice.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implémenter et inscrire.** VITRINE : `justice-prisons`.
- [ ] **Step 4:** `npm run collecte -- justice`, puis `npm run verifier`. Expected: `✓ justice`.
- [ ] **Step 5:** `git commit -m "Ouvrir le thème justice et droit"`

### Task 4: Sécurité, secours et défense

**Files:** Create `collecte/sources/securite.ts`, `collecte/pompiers.ts`, `tests/securite.test.ts`, extraits. Modify les fichiers d'inscription ; `collecte/sources/pays.ts`, `tests/pays.test.ts` (2 indicateurs).

**Interfaces — Consumes:** `palmares` (Task 3).

**Interfaces — Produces:**
```ts
compterInterventions(csv: Buffer): { annee: string; total: number; motifs: Map<string, number>; guepes: number }
construireSecurite(sources: SourcesSecurite): Question[]
```

- [ ] **Step 1: Écrire les tests**
  - `securite-delits` : violences physiques = intrafamiliales + hors cadre familial ; la phrase donne la plus forte hausse et la baisse s'il y en a une. Limite : « Faits enregistrés par la police et la gendarmerie. Beaucoup de victimes ne portent pas plainte, et une hausse peut venir de plaintes plus fréquentes. »
  - `securite-cambriolages` : 101 départements ; taux par logement repris du fichier, et recalculé pour vérifier (écart sous 1 %). Limite : tentatives comprises.
  - `securite-homicides` et `securite-quartier` : par `palmares` et par série ; les valeurs marquées peu fiables ne sont jamais citées dans la phrase.
  - `securite-incendies` : un département sans chiffre est nommé dans la limite, jamais compté pour zéro.
  - `compterInterventions` : fichier en Windows-1252 ; « .. » vaut non disponible ; la somme des cinq grands totaux égale le total général ; les sous-lignes « dont » ne sont pas additionnées ; Paris et Marseille, tenus par des militaires, sont compris.
  - `securite-pompiers` : malaises, accidents et blessures, relevage de personnes, route, incendies, eau et gaz, animaux et insectes, autres. La phrase oppose secours et incendies et cite les nids de guêpes.
  - `securite-defense` : la phrase donne le premier, le plus bas et le dernier. Limite : dépenses de toutes les administrations, pensions non comprises, différentes du calcul de l'Otan.
  - `securite-femmes` : taux lus en part et affichés en %. Limite : gendarmerie non comprise, à confirmer dans la notice.
  - Comparateur : 21 indicateurs ; la France a une valeur récente pour les deux nouveaux ; homicides de 0 à 200, défense de 0 à 100.
  - Chiffres clés : trois, chacun daté.
- [ ] **Step 2:** `npx vitest run tests/securite.test.ts tests/pays.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implémenter et inscrire.** VITRINE : `securite-pompiers`.
- [ ] **Step 4:** `npm run collecte -- securite`, puis `npm run collecte -- pays`, puis `npm run verifier`. Expected: `✓` pour les deux.
- [ ] **Step 5:** `git commit -m "Ouvrir le thème sécurité, secours et défense"`

### Task 5: Les élections dans ma commune

**Files:** Create `src/elections.ts`, `src/pages/donnees/elections/[departement].json.ts`, `tests/elections-commune.test.ts`. Modify `collecte/elections.ts`, `src/components/Commune.astro`, `src/scripts/commune.ts`, `src/donnees.ts`, `src/pages/{question,theme}/[id].astro`, `e2e/commune.spec.ts`.

**Interfaces — Consumes:** `Scrutin`, `Duel` (Task 1) ; `chercher`, `proposer`.

**Interfaces — Produces:**
```ts
// src/elections.ts
interface CommuneElections { nom: string; inscrits: number; votants: number; listes: number; tour: 1 | 2; ecart: number | null; presidentielle: number | null }   // presidentielle : % de votants, null si la commune n'existait pas
interface CommunesElections { departement: string; municipales: string; presidentielle: string; france: number; communes: Record<string, CommuneElections> }
raconterElections(commune: CommuneElections, d: CommunesElections): string
// collecte/elections.ts
regrouperElections(municipales: Scrutin, presidentielle: Scrutin, listes: Map<string, Duel>): Record<string, CommunesElections>
```
`Commune.astro` reçoit `sujet: 'risques' | 'fibre' | 'elections'` ; `elections-listes` prend le troisième.

- [ ] **Step 1: Écrire les tests**
  - `raconterElections`, une liste : « Aux municipales de 2026, une seule liste se présentait. 62 % des inscrits ont voté au premier tour, contre 57 % en France. À la présidentielle de 2022, 81 % des inscrits avaient voté. »
  - Plusieurs listes : « 3 listes se présentaient. L'élection s'est jouée au second tour, à une voix près. » ; égalité : « à égalité de voix » ; l'écart n'est dit que s'il est de 20 voix ou moins.
  - `inscrits` à 0, ou plus de votants que d'inscrits : pas de pourcentage, « participation non disponible ».
  - Jamais « 100 % » s'il manque un votant, jamais « 0 % » s'il y en a un.
  - Une commune née d'une fusion après 2022 : si le nombre d'inscrits a augmenté de plus de 35 %, le chiffre de la présidentielle est `null`.
  - Chaque fichier de département pèse moins de 200 Ko ; aucun nom de liste ni de personne dedans.
  - Navigateur : sur `question/elections-listes`, chercher une commune donne une phrase annoncée ; les recherches des risques et de la fibre marchent comme avant.
- [ ] **Step 2:** `npx vitest run tests/elections-commune.test.ts tests/communes.test.ts tests/fibre.test.ts`. Expected: FAIL pour les élections seules.
- [ ] **Step 3: Implémenter.** Un fichier par département sous `data/documents/elections/`.
- [ ] **Step 4:** même commande, puis `npm run collecte -- elections` et `npm run verifier`. Expected: PASS.
- [ ] **Step 5:** `git commit -m "Chercher les élections de sa commune"`

### Task 6: Ensemble et finitions

**Files:** Modify `README.md`, la spécification (tableau des thèmes : sources réelles ; 21 indicateurs), `e2e/site.spec.ts`.

- [ ] **Step 1:** Tests navigateur : l'univers « La vie publique » montre 3 thèmes ouverts, 25 thèmes en tout ; chaque nouvelle page n'a ni défilement horizontal ni erreur à 360 et 1 200 px.
- [ ] **Step 2:** `npm run collecte` complète, chronométrée. Expected: 28 sources `✓`, moins de 8 minutes (limite de la publication de nuit : 20), données inchangées pour les anciens thèmes.
- [ ] **Step 3:** `npm run verifier` et toute la suite navigateur. Expected: PASS.
- [ ] **Step 4:** Captures des 3 thèmes et de la recherche de commune, téléphone et ordinateur, clair et sombre, regardées une à une ; relire toutes les phrases à voix haute, en cherchant un mot qui prendrait parti.
- [ ] **Step 5:** Recherche de secrets, de données personnelles et de noms dans `data/`, les extraits et leurs métadonnées.
- [ ] **Step 6:** `git commit -m "Présenter l'univers La vie publique"`. Mise en ligne seulement après accord.
