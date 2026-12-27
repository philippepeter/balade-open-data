# Balade dans l'open data français : conception

Statut : validé le 27/12/2026. Nom du site provisoire.

## Intention

Un site pour curieux, qui permet de se promener dans les données publiques françaises par thème, avec des statistiques et des tableaux de bord. Il raconte et surprend ; ce n'est pas un catalogue de plus.

**Décisions du porteur de projet** : public de curieux, entrée par thèmes, collecte régulière (approche B), aucun thème des sources oublié, sources internationales incluses, comparaison de pays par indicateur.
Le reste relève de choix de conception, validés avec le document.

## Objectifs

- Comprendre un graphique en quelques secondes, sans connaissance préalable.
- Passer facilement d'une découverte à une autre.
- Rester en ligne même quand une API publique est en panne.
- Ajouter un thème sans toucher aux autres.

**Hors périmètre** : comptes, exports, filtres d'expert, temps réel, statistiques étrangères à l'échelle infranationale, exploration automatique de n'importe quel jeu de données.

**Ce qui serait un échec** : un mur de graphiques sans explication, un chiffre sans source, une donnée manquante affichée comme un zéro.

## Approches étudiées

| Approche | Compromis | Décision |
|---|---|---|
| A. Appels en direct depuis le navigateur | Frais, mais lent et dépendant de chaque API | Écartée |
| B. Collecte quotidienne et site statique | Rapide, peu coûteux, robuste ; pas de temps réel | **Retenue** |
| C. Serveur et base de données | Exploration libre ; coût et entretien | Écartée |

## Ce que voit le visiteur

**Accueil** : 6 univers regroupant 29 thèmes, une carte par thème (un chiffre, une mini-courbe, une question) et le bouton « Surprends-moi ».

En haut de l'accueil, un relief 3D montre le CO₂ par habitant de dix pays : une rangée par pays, une barre par an, la France en orange. On le tourne au doigt, on lit une barre en la touchant ou avec les réglages « Pays » et « Année ». Un dessin fixe s'affiche d'abord et reste en place si la 3D n'est pas disponible. Le mouvement s'arrête avec un bouton, et ne démarre pas si le visiteur a réduit les animations.

**Page de thème** : 3 ou 4 chiffres clés, puis au moins 2 « questions » (4 pour les trois thèmes pilotes), puis « À voir aussi ».

**Une question** comprend : un titre sous forme de question, un graphique, une phrase à retenir, la source, la période couverte et la date de collecte. Elle a sa propre adresse, pour être partagée. Un filtre par région ou département apparaît seulement si les données le permettent.

**Surprends-moi** : ouvre une question au hasard, différente de celle affichée.

**Comparer les pays** : voir la section dédiée. Accessible depuis l'accueil et depuis les thèmes concernés.

**Pages annexes** : « Sources et méthode ».

Le site est en français, utilisable sur téléphone, en thème clair et sombre. Chaque graphique a une alternative textuelle. Les graphiques s'animent, sauf si le visiteur a désactivé les animations.

## Les 29 thèmes

Inventaire du 27/12/2026 sur data.gouv.fr (78 320 jeux, 1 655 API) : les 200 jeux et 100 API les plus consultés, plus 45 mots-clés. L'économie a été complétée à part : l'Insee et la Banque de France diffusent surtout leurs séries sur leurs propres portails. « Aucun thème oublié » veut dire que chaque sujet repéré a une place ci-dessous, pas que chaque jeu de données est affiché.

| Univers | Thème | Deux premières questions | Source envisagée |
|---|---|---|---|
| **Vivre et apprendre** | Population et prénoms | Quels prénoms ont marqué chaque époque ? Où la population augmente-t-elle ? | Insee |
|  | Santé | Quels médicaments pèsent le plus dans les dépenses ? Où manque-t-on de médecins ? | Assurance maladie (Open Medic), Insee, Drees. L'Annuaire Santé est écarté : il liste des personnes |
|  | Revenus et solidarité (retraites, handicap, égalité) | Où vit-on avec le moins ? Peut-on entrer partout en fauteuil roulant ? | Insee, Drees, Acceslibre |
|  | Logement et immobilier | *Pilote, voir plus bas* | DVF, DPE |
|  | Éducation | Comment évolue la réussite au bac ? Le milieu social pèse-t-il sur le bac obtenu ? | Éducation nationale |
|  | Enseignement supérieur et recherche | Sur quoi portent les thèses ? Où étudie-t-on ? | Enseignement supérieur. Le fichier de theses.fr (2 Go) est remplacé par les totaux du ministère |
| **L'économie** | Croissance et activité | La France s'enrichit-elle ? Quels secteurs portent l'activité ? | Insee |
|  | Prix et pouvoir d'achat | Qu'est-ce qui a le plus augmenté ? Que valent 100 € d'il y a 20 ans ? | Insee (indices des prix) |
|  | Emploi, chômage, salaires et formation | Comment évolue le chômage ? Combien gagne-t-on dans le privé et le public ? | Insee ; France Travail et France compétences plus tard |
|  | Entreprises | Où crée-t-on des entreprises ? Combien font faillite ? | Insee (totaux tirés de Sirene et du BODACC) |
|  | Épargne, crédit et monnaie | À quel taux emprunte-t-on pour un logement ? Combien les Français épargnent-ils ? | BCE (taux transmis par la Banque de France, sans compte), Insee |
|  | Argent public (dette, impôts, marchés publics) | Comment a évolué la dette ? Où paie-t-on l'impôt sur le revenu ? | Insee, Eurostat, DGFiP ; DECP plus tard |
|  | Commerce extérieur | Avec qui commerce-t-on ? Que vend et qu'achète la France ? | Eurostat (Comext) : les fichiers des Douanes sur data.gouv.fr datent de juin 2024 |
| **La planète** | Énergie | *Pilote, voir plus bas* | éCO2mix |
|  | Climat et météo | *Pilote, voir plus bas* | Météo-France |
|  | Eau et mer | L'eau du robinet est-elle conforme ? Combien de sauvetages en mer ? | Ministère de la Santé, ministère de la Transition écologique, CROSS (SECMAR) |
|  | Nature, forêt et biodiversité | Comment nos sols sont-ils occupés ? Où observe-t-on quelles espèces ? | Eurostat, ministère de la Transition écologique, GBIF |
|  | Pollution, déchets et risques | Quelles catastrophes touchent nos communes ? Que deviennent nos poubelles ? | Base Gaspar, Eurostat, Ineris et Santé publique France (via le ministère) |
|  | Agriculture et alimentation | Où cultive-t-on bio ? Quels aliments réchauffent le climat ? | Ministère de la Transition écologique, Eurostat, Ademe (Agribalyse) |
| **Circuler et se connecter** | Transports et routes | Quand ont lieu les accidents ? Où covoiture-t-on ? | Ministère de l'Intérieur, Registre de covoiturage, Aviation civile, Insee, Eurostat |
|  | Numérique et télécoms | Où en est la fibre ? Où capte-t-on mal ? | Arcep, ANCT, Eurostat |
|  | Territoires et urbanisme (outre-mer) | Où construit-on ? Quelles friches attendent une nouvelle vie ? | API Géo, Insee, SDES, Eurostat, Cartofriches (Cerema) |
| **La vie publique** | Élections et politique (Parlement, élus) | Vote-t-on moins qu'avant ? Où vote-t-on le plus ? | Ministère de l'Intérieur (résultats réunis sur data.gouv.fr, Répertoire national des élus), Commission des comptes de campagne |
|  | Justice et droit | Les prisons sont-elles pleines ? Pourquoi est-on en prison ? | Ministère de la Justice, Eurostat. Le nombre de lois (LEGI) est reporté : son hébergement n'est pas ouvert à la collecte |
|  | Sécurité, secours et défense | Quelles infractions augmentent ? Pourquoi appelle-t-on les pompiers ? | Ministère de l'Intérieur, Ministère des Armées, Eurostat |
| **Sortir et découvrir** | Culture, médias et patrimoine | Où sont les monuments historiques ? De quoi parlent les journaux télévisés ? | Ministère de la Culture, INA, Eurostat |
|  | Sport et associations | Quels sports pratique-t-on, et où ? Combien d'associations naissent chaque année ? | Ministère des Sports, Eurostat, Journal officiel des associations |
|  | Tourisme et loisirs | Que peut-on faire près de chez soi ? La France est-elle le pays qui attire le plus ? | Insee (équipements, hébergements), Eurostat. DATAtourisme est écarté : sa liste est remplie très inégalement selon les régions |
|  | La France et le monde (immigration, Europe) | D'où viennent les immigrés qui vivent en France ? Que pèse la France dans l'Union européenne ? | Insee, Eurostat, ministère des Affaires étrangères |

Les questions et sources des 26 thèmes non pilotes sont des hypothèses : chacune est vérifiée avant sa construction.

**Ordre** : les 3 pilotes pour fixer le modèle, puis le comparateur de pays, puis l'univers Économie, puis les autres. Chaque thème est mis en ligne dès qu'il est prêt. Le projet est terminé quand les 29 et le comparateur y sont. Les thèmes à venir sont annoncés comme tels.

## Comparer les pays

Le visiteur choisit un indicateur, puis jusqu'à 6 pays. La France est présélectionnée avec l'Allemagne, l'Espagne et l'Italie.

    [Espérance de vie ▾]   France ✕  Allemagne ✕  Espagne ✕  + pays
    Courbes dans le temps   |   Classement mondial   |   Carte
    À retenir : une phrase calculée
    Définition · source · année de chaque valeur

- Chaque comparaison a sa propre adresse, pour être partagée.
- Un indicateur vient d'une seule source pour tous les pays : jamais un chiffre national face à un chiffre international.
- Si les années diffèrent entre pays, chaque valeur affiche la sienne. Une valeur en retard de plus de 5 ans sur la plus récente de l'indicateur sort du classement.
- Un pays sans donnée est affiché « non disponible ».
- Les chiffres peuvent différer de ceux des thèmes français (définitions harmonisées) : la page l'explique.

**Globe 3D** : une vue animée du monde, en relief selon l'indicateur, que l'on fait tourner. La carte plate la remplace sur les appareils qui ne la supportent pas.

### 23 indicateurs

| Domaine | Indicateurs |
|---|---|
| Économie | PIB par habitant (pouvoir d'achat), croissance, inflation, chômage, dette publique (FMI), argent reçu de l'étranger |
| Population et santé | Population, part des 65 ans et plus, habitants nés dans un autre pays, fécondité, espérance de vie, dépenses de santé |
| Société | Inégalités (indice de Gini), dépenses d'éducation, femmes au Parlement, recherche, homicides, dépenses militaires |
| Planète et numérique | CO₂ par habitant, part des renouvelables, forêts, CO₂ de l'électricité (Our World in Data), accès à internet |

19 viennent de la Banque mondiale. Couverture mesurée depuis 2020 : de 110 pays (recherche) à 217 (population), et 116 pour les inégalités. Écartés : la dette vue par la Banque mondiale (rien pour la France) et les arrivées de touristes (rien après 2020 pour la France).

## Sources internationales

Toutes ont répondu sans clé le 27/12/2026, sauf mention contraire. Licences à confirmer une par une avant publication.

| Source | Sert à | Remarque |
|---|---|---|
| Banque mondiale | Base du comparateur | 217 pays et territoires |
| Eurostat | Comparaisons européennes fines | Le jeu d'inflation testé s'arrête à 2025 : trouver son successeur |
| BCE | Taux de change, monnaie, crédit | |
| OCDE | Économie, éducation, société | Seul le catalogue a été testé ; format complexe |
| FMI | Dette, prévisions | Croissance et dette testées |
| OMS | Santé | |
| UNESCO | Éducation, culture | |
| OIT | Emploi, chômage | |
| FAO | Agriculture, alimentation | Catalogue testé ; gros fichiers à télécharger |
| ONU (objectifs de développement durable) | Pauvreté, égalité, environnement | Liste des objectifs testée |
| Our World in Data | Énergie, climat, séries longues | Réassemble d'autres sources, à citer aussi |
| GBIF | Biodiversité | 217 millions d'observations en France ; reflète aussi l'effort d'observation |
| NASA GISS | Température mondiale depuis 1880 | |
| USGS | Séismes dans le monde | |
| Wikidata | Noms, drapeaux, repères | Pas une source statistique |

Non testées, car elles demandent une inscription : Copernicus (climat, satellite), UN Comtrade (commerce), Ember (électricité).

**Apport aux thèmes** : GBIF fournit la source qui manquait à la biodiversité. Santé, Éducation, Économie, Énergie, Climat, Agriculture et Risques gagnent chacun un lien vers une comparaison ou un repère mondial.

## Les trois thèmes pilotes

### Énergie : éCO2mix (RTE, via ODRÉ)
1. À quelle heure la France consomme-t-elle le plus d'électricité ?
2. D'où vient notre électricité ?
3. Combien consomme-t-on de plus en hiver qu'en été ?
4. Quelle place ont prise le solaire et l'éolien ?

### Immobilier : Statistiques DVF (Etalab) et DPE (ADEME)
1. Où le mètre carré est-il le plus cher ?
2. Une maison ou un appartement : quel écart de prix au m² ?
3. Comment les prix ont-ils évolué récemment ?
4. Quelles étiquettes énergie ont les logements diagnostiqués ?

Limites à afficher : DVF ne couvre ni l'Alsace-Moselle ni Mayotte. Les DPE ne représentent pas tout le parc de logements.

### Climat : données climatologiques de base (Météo-France)
1. Fait-il vraiment plus chaud qu'avant ?
2. Combien de jours de forte chaleur par an ?
3. Gèle-t-il encore autant ?
4. Où pleut-il le plus ?

Les séries reposent sur un petit panel fixe de stations à longue historique, listé dans la page méthode. Ces mesures ne sont pas homogénéisées : le site ne les présente pas comme l'indicateur climatique officiel national.

### Passerelles
- Énergie ↔ Climat : consommation et froid
- Climat ↔ Immobilier : chaleur et étiquettes énergie
- Immobilier ↔ Énergie : logements et consommation

## Fonctionnement

    API et fichiers publics → collecte → contrôle → fichiers JSON → site statique

- **Collecte** : un module indépendant par source, lancé chaque nuit. Une source peu changeante n'est retéléchargée que si elle a été modifiée.
- **Contrôle** : colonnes attendues, bornes plausibles, volume non anormalement réduit.
- **En cas d'échec** : on garde la dernière version valide, avec sa date réelle, on publie les autres sources et on signale l'erreur.
- **Phrases à retenir** : calculées à partir de modèles de texte et des données, jamais écrites en dur avec un chiffre.
- **Fichiers** : agrégés à l'avance, visés sous 200 Ko par question.
- **Ajout d'un thème** : un module de collecte et un fichier décrivant ses questions.

## Choix techniques

- TypeScript partout, Astro pour le site statique, Observable Plot pour les graphiques.
- Dépôt GitHub public, GitHub Actions pour la collecte, GitHub Pages pour l'hébergement.
- Aucun traceur, aucune clé d'API pour les pilotes ; pour les autres thèmes, fichiers sans clé en priorité.

## Tests

- Transformation de chaque source, sur de petits extraits réels enregistrés.
- Contrôles : données tronquées, colonne absente, valeur manquante, source en panne.
- Parcours dans le navigateur : accueil, thème, question, « Surprends-moi », sur mobile et ordinateur.

## Vérifié le 27/12/2026 sur les sources des pilotes

- **éCO2mix** : 2012 à octobre 2026, accès sans clé, calcul des moyennes par l'API, Licence Ouverte 2.0.
- **Statistiques DVF** : juillet 2021 à juin 2026, soit cinq ans seulement, Licence Ouverte 2.0. Fichier mensuel de 272 Mo, à réduire pendant la collecte.
- **DPE** : 16,2 millions de logements existants, comptage par étiquette fait par l'API, Licence Ouverte 2.0.
- **Météo-France** : relevés quotidiens par département, Licence Ouverte 2.0. Paris-Montsouris remonte à 1872.

- **Insee** (API Melodi) : le catalogue répond sans clé et contient notamment le PIB ; séries économiques à tester une par une.

Reste à vérifier : les quotas des API, le choix des stations météo et les sources des 26 autres thèmes.

Si une source ne permet pas de répondre à une question, celle-ci est remplacée et le changement est signalé.
