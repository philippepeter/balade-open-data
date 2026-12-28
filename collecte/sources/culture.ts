import { parse } from 'csv-parse/sync'
import { nombre } from '../../src/format.ts'
import type { Point, Question } from '../../src/modele.ts'
import { choisirFichier, fichierDatagouv, jeuDatagouv } from '../datagouv.ts'
import { eurostat, lireLignes, texte, valeur, type Observation } from '../lecteurs.ts'
import { telecharger, type Collecteur } from '../moteur.ts'
import { JEU_MONUMENTS, telechargerMonuments, type Monuments } from '../monuments.ts'
import { compterVisites, type Visites } from '../musees.ts'
import { choisir, exigerDepartements, jeuEurostat, nomDepartement, parPeriode } from '../organismes.ts'
import { arrondir, direEcart, extremes, maximum, minimum } from '../phrases.ts'

const COUPURE = 5
const JEUX = { musees: '5af120e7b595087cfabcde82', livres: '64420a8318228ca8eb2ca03c', journaux: '57fe1446c751df182f79df72', festivals: '62cf95993d99f22480f49334' }
const SORTIES: [code: string, nom: string, phrase: string][] = [
  ['AC521', 'Cinéma', 'sont allés au cinéma'],
  ['AC523H', 'Musées, monuments, expositions', 'ont visité un musée, un monument ou une exposition'],
  ['AC522A', 'Théâtre, concerts, danse', 'ont vu un spectacle'],
  ['AC525', 'Matchs et compétitions', 'ont assisté à un match ou à une compétition'],
]
const VENTES: [champ: string, serie: string][] = [
  ['pdm_librairies', 'Librairies'],
  ['pdm_gss', 'Grandes surfaces culturelles'],
  ['pdm_internet', 'Internet'],
  ['pdm_vpc_courtage_club', 'Correspondance et clubs'],
]
const SUJETS: [code: string, serie: string][] = [['International', 'International'], ['Société', 'Société'], ['Economie', 'Économie'], ['Santé', 'Santé']]
const PANDEMIE = '2020'

export interface Festivals {
  /** La liste retient ceux qui ont eu lieu cette année-là. */
  annee: string
  total: number
  disciplines: Map<string, number>
  /** Ceux dont la naissance est connue, et parmi eux ceux nés depuis 2010. */
  dates: number
  recents: number
}

export interface SourcesCulture {
  sorties: Observation[]
  visites: Visites
  monuments: Monuments
  livres: string
  journaux: Map<string, Map<string, number>>
  festivals: Festivals
}

/** Part du temps de chaque sujet, en %, par année. Le fichier n'a pas de ligne d'en-tête. */
export function compterJournaux(csv: string): Map<string, Map<string, number>> {
  const durees = new Map<string, Map<string, number>>()
  for (const ligne of parse(csv, { delimiter: ';', skip_empty_lines: true }) as string[][]) {
    const annee = /^\d\d\/\d\d\/(\d{4})$/.exec(ligne[0]!)?.[1]
    const [sujet, duree] = [ligne[3]!, Number(ligne[5])]
    if (!annee || ligne.length !== 6 || !sujet || !ligne[5] || !Number.isFinite(duree)) throw new Error(`journaux télévisés : ligne illisible « ${ligne.join(';')} »`)
    const sujets = durees.get(annee) ?? new Map<string, number>()
    durees.set(annee, sujets.set(sujet, (sujets.get(sujet) ?? 0) + duree))
  }
  return new Map([...durees].sort(([a], [b]) => a.localeCompare(b)).map(([annee, sujets]) => {
    const total = [...sujets.values()].reduce((a, b) => a + b, 0)
    return [annee, new Map([...sujets].map(([s, d]) => [s, (100 * d) / total]))]
  }))
}

/** L'année n'est écrite que dans la fiche : une nouvelle liste ne doit pas garder l'ancienne date. */
export function anneeFestivals(fiche: unknown): string {
  const annee = /avoir eu lieu en (\d{4})/.exec(String((fiche as { description?: string }).description))?.[1]
  if (!annee) throw new Error('festivals : année introuvable dans la fiche')
  return annee
}

/** Rien d'autre n'est lu : le fichier contient des adresses électroniques. */
export function compterFestivals(csv: string, annee: string): Festivals {
  const [DISCIPLINE, DECENNIE] = ['Discipline dominante', 'Décennie de création du festival']
  const lignes = lireLignes(parse(csv, { bom: true, columns: true, skip_empty_lines: true, delimiter: ';' }), [DISCIPLINE, DECENNIE], 'festivals')
  const disciplines = new Map<string, number>()
  for (const l of lignes) disciplines.set(texte(l, DISCIPLINE), (disciplines.get(texte(l, DISCIPLINE)) ?? 0) + 1)
  const decennies = lignes.map((l) => String(l[DECENNIE]).trim().toLowerCase()).filter(Boolean)
  const recents = decennies.filter((d) => d === '2010 et après').length
  if (!recents) throw new Error('festivals : décennies de création introuvables')
  return { annee, total: lignes.length, disciplines, dates: decennies.length, recents }
}

function lireVentes(csv: string): Point[] {
  const lignes = lireLignes(parse(csv, { bom: true, columns: (noms: string[]) => noms.map((n) => n.trim()), skip_empty_lines: true, delimiter: ';' }), ['annee', ...VENTES.map(([c]) => c)], 'livres')
  return VENTES.flatMap(([champ, serie]) =>
    lignes.map((l) => {
      const part = valeur({ [champ]: String(l[champ]).trim().replace(',', '.') }, champ)
      return { x: texte(l, 'annee').trim(), y: part === null ? null : arrondir(100 * part, 1), serie }
    }))
}

export function construireCulture({ sorties, visites, monuments, livres, journaux, festivals }: SourcesCulture): Question[] {
  const commun = { theme: 'culture' as const }
  const MONUMENTS = jeuDatagouv(JEU_MONUMENTS, 'Ministère de la Culture, immeubles protégés au titre des monuments historiques')
  const MUSEES = jeuDatagouv(JEUX.musees, 'Ministère de la Culture, fréquentation des musées de France')

  const enquetes = SORTIES.map(([acl00, nom, phrase]) => {
    const points = parPeriode(choisir(sorties, { acl00 }), `sorties (${nom})`)
    return { nom, phrase, avant: points.at(-2), fin: points.at(-1)! }
  })
  const enquete = enquetes[0]!.fin.x
  if (enquetes.some((e) => e.fin.x !== enquete)) throw new Error('sorties : enquêtes de dates différentes')
  const parAttrait = [...enquetes].sort((a, b) => b.fin.y - a.fin.y)
  const [favorite, ...suivantes] = parAttrait

  const { annee, palmares, evolution, constants } = visites
  const trio = palmares.slice(0, 3)
  const [avant, apres, creux] = [evolution[0]!, evolution.at(-1)!, evolution.reduce((a, b) => (b.entrees < a.entrees ? b : a))]
  const millions = (n: number) => nombre(n / 1e6, 'millions', 1)

  const { total } = monuments
  const siecles = [...monuments.siecles].map(([x, y]) => ({ x, y }))
  const siecle = maximum(siecles)
  const dates = total - monuments.sansDate
  const ANCIENS = siecles.findIndex((s) => s.x === '16e siècle')
  const anciens = siecles.slice(0, ANCIENS).reduce((s, p) => s + p.y, 0)
  const departements = [...monuments.departements].flatMap(([code, y]) => {
    const x = nomDepartement(code)
    return x ? [{ x, y }] : []
  })
  exigerDepartements(departements.map((d) => d.x), 'monuments')
  const [plus, moins] = [maximum(departements), minimum(departements)]
  const part = (nom: string) => (100 * (monuments.proprietaires.get(nom) ?? 0)) / total
  const FIN = ['Plusieurs propriétaires', 'Autre ou inconnu']
  const proprietaires = [...monuments.proprietaires.keys()].map((x) => ({ x, y: part(x) })).sort((a, b) => FIN.indexOf(a.x) - FIN.indexOf(b.x) || b.y - a.y)

  const ventes = lireVentes(livres)
  const connues = (serie: string) => ventes.filter((p): p is Point & { y: number } => p.serie === serie && p.y !== null)
  const [librairies, internet, clubs] = ['Librairies', 'Internet', 'Correspondance et clubs'].map(connues)
  const [venteDebut, venteFin] = [librairies![0]!, librairies!.at(-1)!]

  const annees = [...journaux.keys()]
  const temps = (serie: string, a: string) => {
    const y = journaux.get(a)?.get(SUJETS.find(([, s]) => s === serie)![0])
    if (y === undefined) throw new Error(`journaux télévisés : « ${serie} » absent en ${a}`)
    return y
  }
  const [jtDebut, jtFin, jtAvant] = [annees[0]!, annees.at(-1)!, annees.at(-2)!]
  const disciplines = [...festivals.disciplines].map(([x, y]) => ({ x, y })).sort((a, b) => b.y - a.y)

  return [
    {
      ...commun,
      id: 'culture-sorties',
      titre: 'Où sort-on le plus ?',
      retenir: `En ${enquete}, ${nombre(favorite!.fin.y, '%')} des 16 ans et plus ${favorite!.phrase} au moins une fois dans l'année${favorite!.avant ? `, contre ${nombre(favorite!.avant.y, '%')} en ${favorite!.avant.x}` : ''}. ${suivantes.map((s) => `${nombre(s.fin.y, '%')} ${s.phrase}`).join(', ')}.`,
      graphique: { type: 'barres', unite: '%', mesure: "Part des 16 ans et plus qui sont sortis au moins une fois dans l'année", axeX: 'Sortie', decimales: 1 },
      points: parAttrait.map((s) => ({ x: s.nom, y: s.fin.y })),
      source: jeuEurostat('ilc_scp03', 'participation à des activités culturelles et sportives'),
      periode: { debut: enquete, fin: enquete },
      limite: `L'enquête n'a pas lieu chaque année.${enquete === '2022' ? ' Celle de 2022 porte sur les douze mois précédents, en partie touchés par les restrictions liées au Covid.' : ''}`,
    },
    {
      ...commun,
      id: 'culture-musees',
      titre: 'Quels sont les musées les plus visités ?',
      retenir: `En ${annee}, trois musées arrivent en tête : ${trio.map((m) => `${m.nom} (${millions(m.entrees)} d'entrées)`).join(', ')}. À eux trois, ils reçoivent ${nombre((100 * trio.reduce((s, m) => s + m.entrees, 0)) / visites.total, '%')} des visites des ${nombre(visites.repondants)} musées qui ont donné leurs chiffres.`,
      graphique: { type: 'barres', unite: '', mesure: "Entrées dans l'année", axeX: 'Musée', decimales: 0 },
      points: palmares.map((m) => ({ x: m.nom, y: m.entrees })),
      source: MUSEES,
      periode: { debut: annee, fin: annee },
      limite: "Lieux qui ont le label « Musée de France » et qui ont répondu. La tour Eiffel, l'Arc de triomphe ou les musées sans ce label n'y sont pas.",
    },
    {
      ...commun,
      id: 'culture-visites',
      titre: "Va-t-on plus au musée qu'avant ?",
      retenir: `Les ${nombre(constants)} musées qui ont donné leur chiffre chaque année ont reçu ${millions(apres.entrees)} de visites en ${apres.annee}, ${direEcart(avant.entrees, apres.entrees, avant.annee)}. L'année la plus creuse est ${creux.annee}${creux.annee === PANDEMIE ? ', celle des fermetures liées au Covid' : ''} : ${millions(creux.entrees)}.`,
      graphique: { type: 'courbe', unite: '', mesure: 'Millions de visites, dans les mêmes musées chaque année', axeX: 'Année', decimales: 1 },
      points: evolution.map((e) => ({ x: e.annee, y: arrondir(e.entrees / 1e6, 2) })),
      source: MUSEES,
      periode: { debut: avant.annee, fin: apres.annee },
      limite: "Les musées qui n'ont pas répondu une année, ou qui sont restés fermés toute une année, sont laissés de côté : sinon, le total bougerait sans que les visites changent.",
    },
    {
      ...commun,
      id: 'culture-siecles',
      titre: 'De quand datent les monuments historiques ?',
      retenir: `Période la plus représentée : ${siecle.x}, avec ${nombre(siecle.y)} monuments. ${nombre((100 * anciens) / dates, '%')} des monuments datés ont été commencés avant le 16e siècle.`,
      graphique: { type: 'barres', unite: '', mesure: 'Monuments historiques, selon leur partie la plus ancienne', axeX: 'Période', decimales: 0 },
      points: siecles,
      source: MONUMENTS,
      periode: { debut: monuments.annee, fin: monuments.annee },
      limite: `Quand un monument a été construit en plusieurs fois, c'est le premier siècle cité qui compte. ${nombre(monuments.sansDate)} monuments sans siècle précis ne figurent pas ici.`,
    },
    {
      ...commun,
      id: 'culture-monuments',
      titre: 'Où y a-t-il le plus de monuments historiques ?',
      retenir: `La France compte ${nombre(total)} monuments historiques en ${monuments.annee}. Un département en a de ${nombre(moins.y)} (${moins.x}) à ${nombre(plus.y)} (${plus.x}).`,
      graphique: { type: 'barres', unite: '', mesure: 'Monuments historiques', axeX: 'Département', coupure: COUPURE, decimales: 0 },
      points: extremes(departements, COUPURE),
      source: MONUMENTS,
      periode: { debut: monuments.annee, fin: monuments.annee },
      limite: `Les ${COUPURE} départements qui en ont le plus et les ${COUPURE} qui en ont le moins. Bâtiments, jardins ou vestiges classés ou inscrits, parfois en partie seulement. Beaucoup ne se visitent pas.`,
    },
    {
      ...commun,
      id: 'culture-proprietaires',
      titre: 'À qui appartiennent les monuments historiques ?',
      retenir: `${nombre(part('Particuliers et sociétés'), '%')} des monuments historiques appartiennent à des particuliers ou à des sociétés, ${nombre(part('Communes'), '%')} à des communes et ${nombre(part('État'), '%')} à l'État.`,
      graphique: { type: 'barres', unite: '%', mesure: 'Part des monuments historiques', axeX: 'Propriétaire', decimales: 1 },
      points: proprietaires.map((p) => ({ x: p.x, y: arrondir(p.y, 1) })),
      source: MONUMENTS,
      periode: { debut: monuments.annee, fin: monuments.annee },
      limite: "Propriétaire noté dans la base du ministère, parfois à la date de la protection : il a pu changer depuis. La base ne sépare pas toujours les particuliers des sociétés.",
    },
    {
      ...commun,
      id: 'culture-livres',
      titre: 'Où achète-t-on ses livres ?',
      retenir: `En ${venteFin.x}, ${nombre(venteFin.y, '%')} des achats de livres se font en librairie, contre ${nombre(venteDebut.y, '%')} en ${venteDebut.x}. Internet, compté depuis ${internet![0]!.x}, en représente ${nombre(internet!.at(-1)!.y, '%')}. La vente par correspondance et les clubs passent de ${nombre(clubs![0]!.y, '%')} à ${nombre(clubs!.at(-1)!.y, '%')}.`,
      graphique: { type: 'courbe', unite: '%', mesure: "Part des achats, selon le lieu", axeX: 'Année', decimales: 0 },
      points: ventes,
      source: jeuDatagouv(JEUX.livres, 'Ministère de la Culture, chiffres clés du livre'),
      periode: { debut: venteDebut.x, fin: venteFin.x },
      limite: "Livres imprimés achetés par les particuliers, sans les manuels scolaires. Les grandes surfaces alimentaires et les autres lieux ne sont pas montrés. L'enquête a changé en 2012 : la comparaison avec les années d'avant est approximative.",
    },
    {
      ...commun,
      id: 'culture-journaux',
      titre: 'De quoi parlent les journaux télévisés ?',
      retenir: `En ${jtFin}${jtFin === PANDEMIE ? ', première année du Covid' : ''}, la santé occupe ${nombre(temps('Santé', jtFin), '%')} du temps des journaux du soir, contre ${nombre(temps('Santé', jtAvant), '%')} en ${jtAvant}. L'international en occupe ${nombre(temps('International', jtFin), '%')}, contre ${nombre(temps('International', jtDebut), '%')} en ${jtDebut}.`,
      graphique: { type: 'courbe', unite: '%', mesure: 'Part du temps des journaux télévisés du soir', axeX: 'Année', decimales: 1 },
      points: SUJETS.flatMap(([, serie]) => annees.map((x) => ({ x, y: arrondir(temps(serie, x), 1), serie }))),
      source: jeuDatagouv(JEUX.journaux, 'INA, classement thématique des sujets de journaux télévisés'),
      periode: { debut: jtDebut, fin: jtFin },
      limite: `TF1, France 2, France 3, Arte et M6. La série publiée par l'INA s'arrête en ${jtFin}. Quatre sujets montrés sur quatorze : il y a aussi la politique, la culture, le sport, la justice…`,
    },
    {
      ...commun,
      id: 'culture-festivals',
      titre: 'Quels festivals trouve-t-on en France ?',
      retenir: `La liste du ministère compte ${nombre(festivals.total)} festivals. Discipline la plus fréquente : ${disciplines[0]!.x.toLowerCase()}, avec ${nombre((100 * disciplines[0]!.y) / festivals.total, '%')} d'entre eux. ${nombre((100 * festivals.recents) / festivals.dates, '%')} de ceux dont on connaît la date de création sont nés en 2010 ou après.`,
      graphique: { type: 'barres', unite: '', mesure: 'Festivals', axeX: 'Discipline', decimales: 0 },
      points: disciplines,
      source: jeuDatagouv(JEUX.festivals, 'Ministère de la Culture, liste des festivals'),
      periode: { debut: festivals.annee, fin: festivals.annee },
      limite: `Festivals qui ont eu lieu en ${festivals.annee}, sur plus d'une journée, avec au moins deux éditions et cinq représentations. Certains ont pu disparaître depuis, d'autres sont nés.`,
    },
  ]
}

const lire = async (id: string, motif: RegExp, quoi: string) => (await fichierDatagouv(id, motif, quoi, 120_000)).text()

export const culture: Collecteur = {
  nom: 'culture',
  async collecter() {
    const [sorties, musees, monuments, livres, journaux, festivals] = await Promise.all([
      eurostat('statistics', 'ilc_scp03', { geo: 'FR', isced11: 'TOTAL', sex: 'T', age: 'Y_GE16', frequenc: 'GE1' }),
      lire(JEUX.musees, /\/ENTREES_ET_CATEGORIES_DE_PUBLIC\.csv$/, 'musées'),
      telechargerMonuments(),
      lire(JEUX.livres, /\/\d{6}-chiffres-cles-du-secteur-du-livre\.csv$/, 'livres'),
      fichierDatagouv(JEUX.journaux, /\/ina-barometre-jt-[^/]*\.csv$/, 'journaux télévisés', 120_000).then(async (r) => new TextDecoder('windows-1252').decode(await r.arrayBuffer())),
      telecharger(`https://www.data.gouv.fr/api/1/datasets/${JEUX.festivals}/`).then(async (r) => {
        const fiche = await r.json()
        return compterFestivals(await (await telecharger(choisirFichier(fiche, /\/festivals-global-festivals[^/]*\.csv$/, 'festivals'))).text(), anneeFestivals(fiche))
      }),
    ])
    return { questions: construireCulture({ sorties, visites: compterVisites(musees), monuments, livres, journaux: compterJournaux(journaux), festivals }) }
  },
}
