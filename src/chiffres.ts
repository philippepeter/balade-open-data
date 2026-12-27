import { lirePeriode, nombre } from './format.ts'
import type { Point, Question, ThemePret } from './modele.ts'

export interface Chiffre {
  valeur: string
  nom: string
  detail: string
}

type Trouver = (id: string) => Question

const premier = (q: Question) => q.points[0]!
const dernier = (q: Question, serie?: string) => q.points.filter((p) => serie === undefined || p.serie === serie).at(-1)!
const somme = (points: Point[]) => points.reduce((s, p) => s + (p.y ?? 0), 0)

const CHIFFRES: Record<ThemePret, (q: Trouver) => Chiffre[]> = {
  energie: (q) => {
    const origine = q('energie-origine')
    const annee = origine.periode.fin
    const pointe = Math.max(...q('energie-heure-de-pointe').points.map((p) => p.y ?? 0))
    return [
      { valeur: nombre(premier(origine).y, '%'), nom: `de l'électricité vient de la filière ${premier(origine).x.toLowerCase()}`, detail: `en ${annee}` },
      { valeur: nombre(somme(q('energie-solaire-eolien').points.filter((p) => p.x === annee)), '%'), nom: 'vient du soleil et du vent', detail: `en ${annee}` },
      { valeur: nombre(pointe / 1000, 'GW', 1), nom: "appelés à l'heure la plus chargée", detail: `moyenne ${annee}` },
    ]
  },
  immobilier: (q) => {
    const national = q('immobilier-evolution').points.filter((p) => p.territoire === 'France').at(-1)!
    const cher = premier(q('immobilier-plus-cher'))
    const { debut, fin } = q('immobilier-plus-cher').periode
    return [
      { valeur: nombre(national.y, '€'), nom: 'le mètre carré en France', detail: lirePeriode(national.x) },
      { valeur: nombre(cher.y, '€'), nom: `le mètre carré, département de ${cher.x}`, detail: `de ${debut.slice(0, 4)} à ${fin.slice(0, 4)}` },
      { valeur: nombre(somme(q('immobilier-dpe').points.filter((p) => p.x === 'F' || p.x === 'G')), '%', 1), nom: 'des logements diagnostiqués sont classés F ou G', detail: 'depuis juillet 2021' },
    ]
  },
  climat: (q) => {
    const [t, c, g] = [dernier(q('climat-plus-chaud')), dernier(q('climat-jours-chauds')), dernier(q('climat-gel'))]
    return [
      { valeur: nombre(t.y, '°C', 1), nom: 'de température moyenne dans 12 villes', detail: `en ${t.x}` },
      { valeur: nombre(c.y, 'jours'), nom: 'à 30 °C ou plus', detail: `en ${c.x}` },
      { valeur: nombre(g.y, 'jours'), nom: 'de gel', detail: `en ${g.x}` },
    ]
  },
  croissance: (q) => {
    const [richesse, variation, secteur] = [dernier(q('croissance-richesse')), dernier(q('croissance-annees')), premier(q('croissance-secteurs'))]
    return [
      { valeur: nombre(richesse.y, '€'), nom: 'produits par habitant', detail: `en ${richesse.x}` },
      { valeur: nombre(variation.y, '%', 1), nom: 'de croissance', detail: `en ${variation.x}` },
      { valeur: nombre(secteur.y, '%', 1), nom: `de la richesse vient du secteur « ${secteur.x.toLowerCase()} »`, detail: `en ${q('croissance-secteurs').periode.fin}` },
    ]
  },
  prix: (q) => {
    const [mois, cent, hausse] = [dernier(q('prix-inflation')), q('prix-cent-euros'), q('prix-hausses')]
    return [
      { valeur: nombre(Math.abs(mois.y!), '%', 1), nom: `de ${mois.y! < 0 ? 'baisse' : 'hausse'} des prix en un an`, detail: lirePeriode(mois.x) },
      { valeur: nombre(premier(cent).y, '€'), nom: `pour acheter ce que 100 € achetaient en ${cent.periode.debut}`, detail: `en ${cent.periode.fin}` },
      { valeur: nombre(premier(hausse).y, '%', 1), nom: `de hausse pour la catégorie « ${premier(hausse).x.toLowerCase()} »`, detail: `de ${hausse.periode.debut} à ${hausse.periode.fin}` },
    ]
  },
  emploi: (q) => {
    const [taux, salaires, fh] = [dernier(q('emploi-chomage')), q('emploi-salaires'), q('emploi-femmes-hommes')]
    const [femmes, hommes] = [dernier(fh, 'Femmes'), dernier(fh, 'Hommes')]
    const ecart = 100 * (1 - femmes.y! / hommes.y!)
    return [
      { valeur: nombre(taux.y, '%', 1), nom: 'des actifs sont au chômage', detail: lirePeriode(taux.x) },
      { valeur: nombre(salaires.points.find((p) => p.x === 'Secteur privé')!.y, '€'), nom: 'net par mois en moyenne dans le privé', detail: `en ${salaires.periode.fin}` },
      { valeur: nombre(Math.abs(ecart), '%', 1), nom: `de salaire en ${ecart < 0 ? 'plus' : 'moins'} pour les femmes dans le privé`, detail: `en ${femmes.x}` },
    ]
  },
  entreprises: (q) => {
    const [creations, secteurs, faillites] = [q('entreprises-creations'), q('entreprises-secteurs'), dernier(q('entreprises-faillites'))]
    return [
      { valeur: nombre(faillites.y), nom: 'entreprises ont fait faillite', detail: `en ${faillites.x}` },
      { valeur: nombre(premier(creations).y), nom: `créations pour 10 000 habitants, département de ${premier(creations).x}`, detail: `en ${creations.periode.fin}` },
      { valeur: nombre(premier(secteurs).y, '%', 1), nom: `des créations concernent la catégorie « ${premier(secteurs).x.toLowerCase()} »`, detail: `en ${secteurs.periode.fin}` },
    ]
  },
  epargne: (q) => {
    const [credit, menages, livret] = [dernier(q('epargne-taux-logement')), dernier(q('epargne-menages')), dernier(q('epargne-livrets'), 'Livrets')]
    return [
      { valeur: nombre(credit.y, '%', 2), nom: "de taux d'intérêt moyen pour un logement", detail: lirePeriode(credit.x) },
      { valeur: nombre(menages.y, '%', 1), nom: 'du revenu des ménages est mis de côté', detail: `en ${menages.x}` },
      { valeur: nombre(livret.y, '%', 2), nom: 'de rendement moyen des livrets', detail: lirePeriode(livret.x) },
    ]
  },
  'argent-public': (q) => {
    const [dette, depenses, impot] = [dernier(q('argent-public-dette')), q('argent-public-depenses'), q('argent-public-impot')]
    return [
      { valeur: nombre(dette.y, '%', 1), nom: 'du produit intérieur brut : la dette publique', detail: lirePeriode(dette.x) },
      { valeur: nombre(premier(depenses).y, '%', 1), nom: `des dépenses vont au domaine « ${premier(depenses).x.toLowerCase()} »`, detail: `en ${depenses.periode.fin}` },
      { valeur: nombre(premier(impot).y, '€'), nom: `d'impôt sur le revenu par foyer, département de ${premier(impot).x}`, detail: `revenus de ${impot.periode.fin}` },
    ]
  },
  commerce: (q) => {
    const solde = q('commerce-solde')
    const [ventes, achats] = [dernier(solde, 'Exportations'), dernier(solde, 'Importations')]
    const ecart = ventes.y! - achats.y!
    return [
      { valeur: nombre(Math.abs(ecart), 'Md€', 1), nom: ecart < 0 ? "de déficit : la France achète plus qu'elle ne vend" : "d'excédent : la France vend plus qu'elle n'achète", detail: `en ${ventes.x}` },
      { valeur: nombre(ventes.y, 'Md€', 1), nom: "de marchandises vendues à l'étranger", detail: `en ${ventes.x}` },
      { valeur: nombre(achats.y, 'Md€', 1), nom: "de marchandises achetées à l'étranger", detail: `en ${achats.x}` },
    ]
  },
  population: (q) => {
    const [naissances, departements, age] = [q('population-naissances'), q('population-departements'), dernier(q('population-meres'))]
    const [ne, mort, haut] = [dernier(naissances, 'Naissances'), dernier(naissances, 'Décès'), premier(departements)]
    const solde = ne.y! - mort.y!
    return [
      { valeur: nombre(Math.abs(solde)), nom: solde < 0 ? 'décès de plus que de naissances' : 'naissances de plus que de décès', detail: `en ${ne.x}` },
      { valeur: nombre(age.y, 'ans', 1), nom: "en moyenne à la naissance d'un enfant, pour les mères", detail: `en ${age.x}` },
      { valeur: nombre(haut.y, '%', 1), nom: `par an, l'évolution de la population la plus forte : ${haut.x}`, detail: `de ${departements.periode.debut} à ${departements.periode.fin}` },
    ]
  },
  sante: (q) => {
    const [vie, medecins, medicaments] = [q('sante-esperance'), q('sante-medecins'), premier(q('sante-medicaments'))]
    const [femmes, hommes, bas] = [dernier(vie, 'Femmes'), dernier(vie, 'Hommes'), dernier(medecins)]
    return [
      { valeur: nombre(femmes.y, 'ans', 1), nom: `d'espérance de vie pour une femme, ${nombre(hommes.y, 'ans', 1)} pour un homme`, detail: `en ${femmes.x}` },
      { valeur: nombre(bas.y), nom: `généralistes pour 100 000 habitants, département de ${bas.x}`, detail: `en ${medecins.periode.fin}` },
      { valeur: nombre(medicaments.y, 'Md€', 1), nom: `remboursés pour la famille « ${medicaments.x.toLowerCase()} »`, detail: `en ${q('sante-medicaments').periode.fin}` },
    ]
  },
  solidarite: (q) => {
    const [pauvrete, ecart, retraites] = [q('solidarite-pauvrete'), q('solidarite-ecart'), q('solidarite-retraites')]
    const [femmes, hommes] = [dernier(retraites, 'Femmes'), dernier(retraites, 'Hommes')]
    const modestes = dernier(ecart, 'Une personne sur dix a moins')
    return [
      { valeur: nombre(femmes.y, '€'), nom: `de retraite brute moyenne pour les femmes, ${nombre(hommes.y, '€')} pour les hommes`, detail: `en ${femmes.x}` },
      { valeur: nombre(modestes.y, '€'), nom: 'par an : une personne sur dix vit avec moins', detail: `en ${modestes.x}` },
      { valeur: nombre(premier(pauvrete).y, '%', 1), nom: `de personnes pauvres, département de ${premier(pauvrete).x}`, detail: `en ${pauvrete.periode.fin}` },
    ]
  },
  education: (q) => {
    const [bac, generation, milieu] = [dernier(q('education-bac')), dernier(q('education-generation')), q('education-milieu')]
    return [
      { valeur: nombre(generation.y, '%', 1), nom: "d'une génération a le bac", detail: `en ${generation.x}` },
      { valeur: nombre(bac.y, '%', 1), nom: 'de réussite au bac', detail: `en ${bac.x}` },
      { valeur: nombre(milieu.points.find((p) => p.x === 'Ouvriers')!.y, '%', 1), nom: `de bacs généraux chez les bacheliers enfants d'ouvriers, ${nombre(premier(milieu).y, '%', 1)} chez les enfants de cadres`, detail: `en ${milieu.periode.fin}` },
    ]
  },
  superieur: (q) => {
    const [etudiants, villes, theses] = [q('superieur-etudiants'), premier(q('superieur-villes')), q('superieur-theses')]
    const soutenues = (serie?: string) => theses.points.reduce((s, p) => s + (!serie || p.serie === serie ? p.y! : 0), 0)
    return [
      { valeur: nombre(dernier(etudiants).y! / 1e6, 'millions', 2), nom: "d'étudiants, sans les apprentis en BTS", detail: `à la rentrée ${etudiants.periode.fin}` },
      { valeur: nombre(villes.y), nom: `étudiants dans l'agglomération de ${villes.x}`, detail: `à la rentrée ${q('superieur-villes').periode.fin}` },
      { valeur: nombre(soutenues()), nom: `thèses soutenues, dont ${nombre((100 * soutenues('Femmes')) / soutenues(), '%')} par des femmes`, detail: `en ${theses.periode.fin}` },
    ]
  },
  eau: (q) => {
    const [robinet, usages, secours] = [q('eau-robinet'), q('eau-usages'), dernier(q('eau-sauvetages'))]
    const chimie = dernier(robinet, 'Substances chimiques')
    return [
      { valeur: nombre(secours.y), nom: 'opérations de secours en mer', detail: `en ${secours.x}` },
      { valeur: nombre(chimie.y, '%', 1), nom: "des prélèvements d'eau du robinet dépassent une limite chimique", detail: `en ${chimie.x}` },
      { valeur: nombre(usages.points.reduce((s, p) => s + p.y!, 0), 'milliards', 1), nom: "de m³ d'eau douce prélevés dans les rivières et les nappes", detail: `en ${usages.periode.fin}` },
    ]
  },
  nature: (q) => {
    const [oiseaux, foret, sols] = [dernier(q('nature-oiseaux'), 'Espèces des champs'), premier(q('nature-foret')), q('nature-sols')]
    return [
      { valeur: nombre(oiseaux.y), nom: "pour 100 en 1990 : les oiseaux des champs dans l'Union européenne", detail: `en ${oiseaux.x}` },
      { valeur: nombre(premier(sols).y, '%', 1), nom: `du territoire : « ${premier(sols).x.toLowerCase()} »`, detail: `en ${sols.periode.fin}` },
      { valeur: nombre(foret.y, '%'), nom: `de forêt, département de ${foret.x}`, detail: `en ${q('nature-foret').periode.fin}` },
    ]
  },
  risques: (q) => {
    const [gaz, dechets, chaleur] = [q('risques-gaz'), q('risques-dechets'), dernier(q('risques-chaleur'))]
    const transports = dernier(gaz, 'Transports')
    return [
      { valeur: nombre(dernier(dechets, 'Recyclage et compost').y, 'kg'), nom: 'de déchets recyclés ou compostés par habitant', detail: `en ${dechets.periode.fin}` },
      { valeur: nombre(transports.y, 'millions'), nom: 'de tonnes de gaz à effet de serre émises par les transports', detail: `en ${transports.x}` },
      { valeur: nombre(100 * Math.round(chaleur.y! / 100)), nom: 'décès environ attribués à la chaleur', detail: `à l'été ${chaleur.x}` },
    ]
  },
  agriculture: (q) => {
    const [part, vaches, cultures] = [dernier(q('agriculture-bio-evolution')), dernier(q('agriculture-vaches')), q('agriculture-cultures')]
    const premiere = cultures.points[0]!
    return [
      { valeur: nombre(part.y, '%', 1), nom: 'des terres agricoles en bio', detail: `en ${part.x}` },
      { valeur: nombre(vaches.y, 'millions', 1), nom: 'de vaches laitières', detail: `fin ${vaches.x}` },
      { valeur: nombre(premiere.y! / 1000, 'millions', 1), nom: `d'hectares pour la première culture : ${premiere.x.toLowerCase()}`, detail: `en ${cultures.periode.fin}` },
    ]
  },
  transports: (q) => {
    const victimes = q('transports-victimes')
    const [electrique, essence] = [dernier(q('transports-voitures'), 'Électriques'), dernier(q('transports-carburants'), 'Sans-plomb 95')]
    return [
      { valeur: nombre(somme(victimes.points)), nom: 'morts sur la route, outre-mer compris', detail: `en ${victimes.periode.fin}` },
      { valeur: nombre(electrique.y, '%', 1), nom: 'des voitures neuves sont électriques', detail: `en ${electrique.x}` },
      { valeur: nombre(essence.y, '€', 2), nom: 'le litre de sans-plomb 95', detail: `en ${lirePeriode(essence.x)}` },
    ]
  },
  numerique: (q) => {
    const [fibre, mobile, sms] = [dernier(q('numerique-fibre')), q('numerique-mobile'), dernier(q('numerique-sms'))]
    return [
      { valeur: nombre(fibre.y, 'millions', 1), nom: 'de logements et de locaux raccordables à la fibre', detail: lirePeriode(fibre.x) },
      { valeur: nombre(mobile.points.find((p) => p.x === 'Campagne')!.y, '%', 1), nom: 'des pages web se chargent en moins de 10 secondes à la campagne', detail: `en ${mobile.periode.fin}` },
      { valeur: nombre(sms.y, 'milliards', 1), nom: 'de SMS envoyés', detail: `en ${sms.x}` },
    ]
  },
  territoires: (q) => {
    const [permis, communes, voiture] = [dernier(q('territoires-permis')), q('territoires-communes'), q('territoires-travail')]
    const haut = voiture.points[0]!
    return [
      { valeur: nombre(permis.y), nom: 'logements autorisés', detail: `en ${permis.x}` },
      { valeur: nombre(communes.points.at(-1)!.y, '%', 1), nom: 'des habitants vivent dans une commune de 50 000 habitants ou plus', detail: `en ${communes.periode.fin}` },
      { valeur: nombre(haut.y, '%', 1), nom: `des actifs vont travailler en voiture, le record des départements : ${haut.x}`, detail: `en ${voiture.periode.fin}` },
    ]
  },
  elections: (q) => {
    const [vote, listes, femmes] = [dernier(q('elections-participation'), 'Présidentielle'), q('elections-listes'), q('elections-femmes')]
    return [
      { valeur: nombre(vote.y, '%', 1), nom: 'des inscrits ont voté au premier tour de la présidentielle', detail: `en ${vote.x}` },
      { valeur: nombre(premier(listes).y, '%', 1), nom: "des communes n'avaient qu'une liste aux municipales", detail: `en ${listes.periode.fin}` },
      { valeur: nombre(femmes.points.find((p) => p.x === 'Maires')!.y, '%', 1), nom: 'des maires sont des femmes', detail: `en ${lirePeriode(femmes.periode.fin)}` },
    ]
  },
  justice: (q) => {
    const [prisons, motifs, depenses] = [q('justice-prisons'), q('justice-motifs'), q('justice-depenses')]
    const [detenus, places] = [dernier(prisons, 'Détenus'), dernier(prisons, 'Places')]
    return [
      { valeur: nombre((100 * detenus.y!) / places.y!), nom: 'détenus pour 100 places de prison', detail: `au 1er janvier ${detenus.x}` },
      { valeur: nombre(premier(motifs).y, '%', 1), nom: `des condamnés : « ${premier(motifs).x.toLowerCase()} », premier motif`, detail: `au 1er janvier ${motifs.periode.fin}` },
      { valeur: nombre(depenses.points.find((p) => p.x === 'France')!.y, '€'), nom: 'dépensés par habitant pour les tribunaux', detail: `en ${depenses.periode.fin}` },
    ]
  },
  securite: (q) => {
    const [feux, delits, armee] = [dernier(q('securite-incendies')), dernier(q('securite-delits'), 'Violences sexuelles'), dernier(q('securite-defense'), 'France')]
    return [
      { valeur: nombre(feux.y), nom: 'incendies ont mobilisé les pompiers', detail: `en ${feux.x}` },
      { valeur: nombre(delits.y), nom: 'victimes de violences sexuelles enregistrées par la police et la gendarmerie', detail: `en ${delits.x}` },
      { valeur: nombre(armee.y, '%', 1), nom: 'de la richesse produite consacrés à la défense', detail: `en ${armee.x}` },
    ]
  },
  culture: (q) => {
    const [cinema, musee, particuliers] = [q('culture-sorties'), q('culture-musees'), q('culture-proprietaires')]
    return [
      { valeur: nombre(cinema.points.find((p) => p.x === 'Cinéma')!.y, '%'), nom: "des 16 ans et plus sont allés au cinéma dans l'année", detail: `en ${cinema.periode.fin}` },
      { valeur: nombre(premier(musee).y! / 1e6, 'millions', 1), nom: `d'entrées au musée le plus visité : ${premier(musee).x}`, detail: `en ${musee.periode.fin}` },
      { valeur: nombre(particuliers.points.find((p) => p.x === 'Particuliers et sociétés')!.y, '%'), nom: 'des monuments historiques appartiennent à des particuliers ou à des sociétés', detail: `en ${particuliers.periode.fin}` },
    ]
  },
  sport: (q) => {
    const [licences, associations, europe] = [q('sport-licences'), dernier(q('sport-associations')), q('sport-europe')]
    return [
      { valeur: nombre(premier(licences).y! / 1e6, 'millions', 1), nom: `de licences pour le premier sport : ${premier(licences).x.toLowerCase()}`, detail: `en ${licences.periode.fin}` },
      { valeur: nombre(associations.y), nom: "associations créées dans l'année", detail: `en ${associations.x}` },
      { valeur: nombre(europe.points.find((p) => p.x === 'France')!.y, '%'), nom: "des habitants font au moins 150 minutes d'activité physique par semaine", detail: `en ${europe.periode.fin}` },
    ]
  },
  monde: (q) => {
    const [arrivees, expatries, aide] = [dernier(q('monde-arrivees'), 'Arrivées'), q('monde-expatries'), dernier(q('monde-aide'), 'France')]
    return [
      { valeur: nombre(1000 * Math.round(arrivees.y!)), nom: "personnes venues s'installer en France, Français de retour compris", detail: `en ${arrivees.x}, environ` },
      { valeur: nombre(premier(expatries).y), nom: `Français inscrits dans le premier pays d'accueil : ${premier(expatries).x}`, detail: `en ${expatries.periode.fin}` },
      { valeur: nombre(aide.y, '%', 2), nom: "de la richesse nationale va à l'aide au développement", detail: `en ${aide.x}` },
    ]
  },
  tourisme: (q) => {
    const [visites, vacances, destinations] = [dernier(q('tourisme-nuits'), "Venus de l'étranger"), dernier(q('tourisme-vacances'), 'Tous les ménages, France'), q('tourisme-destinations')]
    return [
      { valeur: nombre(visites.y, 'millions', 0), nom: "de nuits passées en France par des visiteurs venus de l'étranger", detail: `en ${visites.x}` },
      { valeur: nombre(vacances.y, '%'), nom: "des habitants n'ont pas les moyens d'une semaine de vacances", detail: `en ${vacances.x}` },
      { valeur: nombre(premier(destinations).y, 'millions', 1), nom: `de voyages vers la première destination à l'étranger : ${premier(destinations).x}`, detail: `en ${destinations.periode.fin}` },
    ]
  },
}

export function chiffresCles(theme: ThemePret, questions: Question[]): Chiffre[] {
  return CHIFFRES[theme]((id) => {
    const trouvee = questions.find((x) => x.id === id)
    if (!trouvee) throw new Error(`question ${id} absente`)
    return trouvee
  })
}
