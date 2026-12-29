# Balade open data

Un site pour se promener dans les données publiques : la France par thème, et environ 200 pays à comparer.

- **Vingt-neuf thèmes** : vivre et apprendre (population, santé, revenus et solidarité, logement, éducation, enseignement supérieur), l'économie (croissance, prix, emploi, entreprises, épargne, argent public, commerce extérieur), la planète (énergie, climat, eau et mer, nature, pollution et risques, agriculture), circuler et se connecter (transports, numérique, territoires), la vie publique (élections, justice, sécurité et défense), sortir et découvrir (culture, sport et associations, tourisme, la France et le monde).
- **Votre prénom** : combien de bébés l'ont reçu chaque année depuis 1900, quand il est dans les 100 premiers. La recherche se fait dans le navigateur, rien n'est envoyé.
- **Votre commune** : ses reconnaissances en catastrophe naturelle depuis 1982 et son potentiel radon ; la part de logements raccordables à la fibre et la date prévue de fermeture du réseau en cuivre ; le nombre de listes et la participation aux dernières élections ; les cinémas, bibliothèques, piscines, terrains de sport et monuments historiques. Seule la liste du département choisi est chargée.
- **Comparateur** : 23 indicateurs, jusqu'à 6 pays, en courbes, classement, carte ou globe 3D.
- **Sans serveur ni clé d'API** : une collecte nocturne écrit des fichiers JSON, le site est statique.

## Lancer le site

Il faut Node 22 ou plus récent.

```bash
npm ci
```

```bash
npm run dev
```

## Commandes

| Commande | Effet |
|---|---|
| `npm run collecte` | Actualise toutes les données |
| `npm run collecte -- energie climat` | Actualise seulement ces sources |
| `npm run collecte -- energie --forcer energie` | Accepte une forte baisse de volume, une fois vérifiée |
| `npm run verifier` | Types, tests et construction |
| `npm run e2e` | Tests dans un navigateur (`npx playwright install chromium` la première fois) |

Sources disponibles : `energie`, `immobilier`, `climat`, `croissance`, `prix`, `emploi`, `entreprises`, `epargne`, `argent-public`, `commerce`, `population`, `sante`, `solidarite`, `education`, `superieur`, `eau`, `nature`, `risques`, `agriculture`, `transports`, `numerique`, `territoires`, `elections`, `justice`, `securite`, `culture`, `sport`, `tourisme`, `monde`, `pays`, `dette`, `electricite`.

## Publication

`publier.yml` publie sur GitHub Pages à chaque envoi sur `main`, et chaque jour après la collecte. Dans les réglages du dépôt, choisir **Settings → Pages → Source : GitHub Actions**.

Si une source échoue, sa dernière version valide reste en ligne avec sa date, le reste est publié, et le lancement est marqué en échec pour prévenir.

Une collecte est refusée si elle perd plus de 20 % de ses valeurs, si sa période recule ou si la France disparaît. Quand la source a vraiment changé, lancer « Publier » à la main en indiquant son nom dans `forcer`.

## Ajouter un thème

1. Écrire un collecteur dans `collecte/sources/`, avec ses tests sur un extrait réel, et l'inscrire dans `collecte/index.ts`.
2. Ajouter l'identifiant à `ThemePret` (`src/modele.ts`) et à `PRETS` (`src/themes.ts`).
3. Donner ses trois chiffres clés dans `src/chiffres.ts` et l'ordre de ses questions dans `src/donnees.ts`.
4. Choisir sa question d'accueil dans `src/pages/index.astro`.

## Sources des données

La population, les revenus et les médecins viennent de l'Insee ; les médicaments de l'Assurance maladie ; les causes de décès et les retraites de la Drees ; les lieux accessibles d'Acceslibre ; l'école et l'université des portails de leurs ministères.

L'économie vient de l'Insee (API Melodi et BDM), d'Eurostat, de la BCE et de la DGFiP. L'Insee arrête parfois une série pour la remplacer : la collecte échoue alors en donnant son numéro, à changer dans le collecteur.

Les accidents de la route viennent du ministère de l'Intérieur, le covoiturage du Registre de preuve de covoiturage, les vols de l'Aviation civile ; la fibre et le réseau mobile de l'Arcep ; les friches du Cerema. Le classeur de l'enquête mobile se cherche dans un dossier de l'Arcep : s'il change de forme, la collecte échoue en nommant la mesure absente.

Les élections viennent du ministère de l'Intérieur, par les fichiers réunis sur data.gouv.fr, et les élus du Répertoire national. Le site ne montre ni nom, ni parti, ni score, et n'en garde aucun dans ses données. Les prisons viennent du ministère de la Justice. Les chiffres de la délinquance sont ceux que la police et la gendarmerie enregistrent, pas tous les faits commis.

Les musées, les monuments historiques et le livre viennent du ministère de la Culture, le temps d'antenne des journaux télévisés de l'INA, les licences et les équipements sportifs du ministère des Sports, les associations du Journal officiel. Le tourisme vient d'Eurostat et de l'Insee. L'immigration est décrite avec les mots de ces organismes : un immigré est né étranger à l'étranger, et peut être devenu français. Le registre des Français de l'étranger n'est plus publié depuis 2020. Aucun nom, aucune adresse et aucun objet d'association n'est gardé.

Chaque source garde sa licence, affichée sous chaque graphique et sur la page « Sources ». Les données de dette du FMI ne sont pas réutilisables à des fins commerciales sans son accord.
