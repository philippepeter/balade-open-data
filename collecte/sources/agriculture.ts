import { nombre } from '../../src/format.ts'
import type { Question } from '../../src/modele.ts'
import { ademe, versionAdeme } from '../ademe.ts'
import { ecolab, jeuDatagouv, jeuEcolab } from '../datagouv.ts'
import { eurostat, texte, valeur, type Ligne, type Observation } from '../lecteurs.ts'
import type { Collecteur } from '../moteur.ts'
import { choisir, exigerDepartements, jeuEurostat, nomDepartement, parPeriode } from '../organismes.ts'
import { arrondir, direEcart, evolution, extremes, maximum } from '../phrases.ts'

const BIO = '67cad6ef9c8ad4fe75b8b7de'
const AGRIBALYSE = 'shxqzuee9i461wn9lmdsbnvr'
const FICHE_AGRIBALYSE = '6b1661451f9205bdb7c38ecc'
const COUPURE = 5
/** Presque pas de terres agricoles : le fichier ne les donne pas. */
const SANS_CHAMPS = ['75', '92']

/** Cultures sans recouvrement : ni « céréales », ni « oléagineux », qui les engloberaient. */
const CULTURES: Record<string, string> = {
  C1110: 'Blé tendre', C1120: 'Blé dur', C1300: 'Orge', C1500: 'Maïs grain', G3000: 'Maïs fourrage', I1110: 'Colza', I1120: 'Tournesol',
  I2100: 'Lin textile', R1000: 'Pommes de terre', R2000: 'Betteraves à sucre', V0000_S0000: 'Légumes', W1000: 'Vigne',
}
const [LAITIERES, BOVINS] = ['A2300F', 'A2000']
const FAMILLES = [['F', 'Fongicides'], ['H', 'Herbicides'], ['I', 'Insecticides']] as const

/** Codes de la table Ciqual : un libellé peut changer, un code non. */
const ALIMENTS: Record<string, string> = {
  21519: 'Agneau', 6200: 'Bœuf', 31074: 'Chocolat noir', 28101: 'Porc', 36018: 'Poulet', 26230: "Saumon d'élevage", 12115: 'Emmental', 22010: 'Œufs',
  4003: 'Pommes de terre', 9104: 'Riz', 19041: 'Lait', 7001: 'Baguette', 20587: 'Lentilles', 13039: 'Pomme',
}

export function construireAgriculture(bio: Ligne[], cultures: Observation[], vaches: Observation[], pesticides: Observation[], empreintes: { lignes: Ligne[]; version: string }): Question[] {
  const commun = { theme: 'agriculture' as const }

  const annees = [...new Set(bio.map((l) => texte(l, 'annee')))].sort()
  const evolutionBio = annees.map((x) => {
    const lignes = bio.filter((l) => l.annee === x && valeur(l, 'numerateur') !== null && valeur(l, 'denominateur') !== null)
    const somme = (champ: string) => lignes.reduce((s, l) => s + valeur(l, champ)!, 0)
    return { x, y: (100 * somme('numerateur')) / somme('denominateur') }
  })
  const [bio0, bio1, pic] = [evolutionBio[0]!, evolutionBio.at(-1)!, maximum(evolutionBio)]
  const parDepartement = bio
    .filter((l) => l.annee === bio1.x && valeur(l, 'valeur') !== null)
    .map((l) => ({ x: nomDepartement(texte(l, 'code')) ?? texte(l, 'nom'), y: arrondir(valeur(l, 'valeur')!, 1) }))
  exigerDepartements(parDepartement.map((p) => p.x), 'bio', SANS_CHAMPS)
  const rangs = extremes(parDepartement, COUPURE)
  const [haut, bas] = [rangs[0]!, rangs.at(-1)!]

  const surfaces = (annee: string) =>
    Object.entries(CULTURES).flatMap(([crops, x]) => {
      const y = choisir(cultures, { crops, time: annee })[0]?.y
      return y === undefined || y === null ? [] : [{ x, y: arrondir(y) }]
    })
  const anneesCultures = [...new Set(cultures.map((o) => o.dims.time!))].sort()
  const recolte = anneesCultures.findLast((a) => surfaces(a).length === Object.keys(CULTURES).length)
  if (!recolte) throw new Error('cultures : aucune année complète')
  const semees = surfaces(recolte).sort((a, b) => b.y - a.y)

  const laitieres = parPeriode(choisir(vaches, { animals: LAITIERES }), 'vaches laitières')
  const bovins = parPeriode(choisir(vaches, { animals: BOVINS }), 'bovins')
  const [v0, v1] = [laitieres[0]!, laitieres.at(-1)!]
  const troupeau = bovins.find((p) => p.x === v1.x)
  if (!troupeau) throw new Error(`bovins : ${v1.x} absent`)

  const ventes = parPeriode(choisir(pesticides, { pesticid: 'TOTAL' }), 'pesticides')
  const [p0, p1, picVentes] = [ventes[0]!, ventes.at(-1)!, maximum(ventes)]
  const familles = FAMILLES.flatMap(([pesticid, serie]) => parPeriode(choisir(pesticides, { pesticid }), serie).map(({ x, y }) => ({ x, y: arrondir(y / 1000), serie })))
  const tonnes = (kg: number) => nombre(100 * Math.round(kg / 100_000), 'tonnes')

  const aliments = Object.entries(ALIMENTS)
    .map(([code, x]) => {
      const ligne = empreintes.lignes.find((l) => String(l.Code_CIQUAL) === code)
      const y = ligne && valeur(ligne, 'Changement_climatique')
      if (y === undefined || y === null) throw new Error(`agribalyse : aliment ${code} absent`)
      return { x, y: arrondir(y, 1), exact: y }
    })
    .sort((a, b) => b.exact - a.exact)
  const empreinte = (x: string) => aliments.find((a) => a.x === x)!

  return [
    {
      ...commun,
      id: 'agriculture-bio',
      titre: 'Où cultive-t-on le plus en bio ?',
      retenir: `En ${bio1.x}, la part des terres agricoles en bio va de ${nombre(bas.y, '%', 1)} (${bas.x}) à ${nombre(haut.y, '%', 1)} (${haut.x}). Sur l'ensemble du pays : ${nombre(bio1.y, '%', 1)}.`,
      graphique: { type: 'barres', unite: '%', mesure: 'Part des terres agricoles en bio', axeX: 'Département', coupure: COUPURE, decimales: 1 },
      points: rangs,
      source: jeuEcolab(BIO, "part de l'agriculture biologique"),
      periode: { debut: bio1.x, fin: bio1.x },
      limite: `Les ${COUPURE} parts les plus fortes et les ${COUPURE} plus faibles. Les terres en conversion, qui passent au bio en deux ou trois ans, sont comptées. Les prairies pèsent beaucoup dans les départements de montagne. Paris et les Hauts-de-Seine, presque sans champs, n'ont pas de chiffre.`,
    },
    {
      ...commun,
      id: 'agriculture-bio-evolution',
      titre: 'Le bio progresse-t-il encore ?',
      retenir: `En ${bio1.x}, ${nombre(bio1.y, '%', 1)} des terres agricoles sont en bio, contre ${nombre(bio0.y, '%', 1)} en ${bio0.x}. ${pic.x === bio1.x ? "C'est le maximum de la série." : `La part a atteint son maximum en ${pic.x} (${nombre(pic.y, '%', 1)}).`}`,
      graphique: { type: 'courbe', unite: '%', mesure: 'Part des terres agricoles en bio', axeX: 'Année', decimales: 1 },
      points: evolutionBio.map((p) => ({ ...p, y: arrondir(p.y, 1) })),
      source: jeuEcolab(BIO, "part de l'agriculture biologique"),
      periode: { debut: bio0.x, fin: bio1.x },
      limite: "Somme des surfaces bio des départements, rapportée à la somme de leurs surfaces agricoles. Terres en conversion comprises. Il manque Mayotte avant 2017, et parfois la Seine-Saint-Denis et le Val-de-Marne, qui ont très peu de champs. Part des terres, et non des ventes de produits bio.",
    },
    {
      ...commun,
      id: 'agriculture-cultures',
      titre: 'Que cultive-t-on dans nos champs ?',
      retenir: `En ${recolte}, « ${semees[0]!.x.toLowerCase()} » occupe ${nombre(semees[0]!.y / 1000, 'millions', 1)} d'hectares, devant « ${semees[1]!.x.toLowerCase()} » (${nombre(semees[1]!.y / 1000, 'millions', 1)}) et « ${semees[2]!.x.toLowerCase()} » (${nombre(semees[2]!.y / 1000, 'millions', 1)}).`,
      graphique: { type: 'barres', unite: '', mesure: "Surface, en milliers d'hectares", axeX: 'Culture', decimales: 0 },
      points: semees,
      source: jeuEurostat('apro_cpsh1', 'surfaces des cultures'),
      periode: { debut: recolte, fin: recolte },
      limite: "Douze cultures parmi les plus étendues ou les plus connues, sans les prairies ni les vergers. Le blé tendre donne la farine du pain, le blé dur celle des pâtes. Le maïs fourrage, coupé vert, nourrit surtout les vaches. Un hectare vaut 10 000 m², un peu plus qu'un terrain de football.",
    },
    {
      ...commun,
      id: 'agriculture-vaches',
      titre: 'Combien reste-t-il de vaches laitières ?',
      retenir: `Fin ${v1.x}, la France compte ${nombre(v1.y / 1000, 'millions', 1)} de vaches laitières, ${direEcart(v0.y, v1.y, v0.x)}. Avec les vaches à viande, les veaux et les taureaux, le troupeau fait ${nombre(troupeau.y / 1000, 'millions', 1)} de bêtes.`,
      graphique: { type: 'courbe', unite: '', mesure: 'Millions de vaches laitières, en fin d’année', axeX: 'Année', decimales: 2 },
      points: laitieres.map(({ x, y }) => ({ x, y: arrondir(y / 1000, 2) })),
      source: jeuEurostat('apro_mt_lscatl', 'cheptel bovin'),
      periode: { debut: v0.x, fin: v1.x },
      limite: "Comptage de novembre ou décembre. Moins de vaches ne veut pas dire autant de lait en moins : une vache en donne aujourd'hui bien plus qu'autrefois. La façon de compter a changé au fil du temps.",
    },
    {
      ...commun,
      id: 'agriculture-pesticides',
      titre: 'Vend-on moins de pesticides ?',
      retenir: `En ${p1.x}, ${tonnes(p1.y)} de substances ont été vendues, ${direEcart(p0.y, p1.y, p0.x)}. ${picVentes.x === p1.x ? "C'est le maximum de la série." : `Le maximum date de ${picVentes.x} (${tonnes(picVentes.y)}).`}`,
      graphique: { type: 'courbe', unite: '', mesure: 'Tonnes de substances actives vendues', axeX: 'Année', decimales: 0 },
      points: familles,
      source: jeuEurostat('aei_fm_salpest09', 'ventes de pesticides'),
      periode: { debut: p0.x, fin: p1.x },
      limite: "Les achats anticipés avant la hausse d'une taxe au 1er janvier 2019 ont gonflé 2018 et creusé 2019. Le poids ne dit pas le danger : le soufre, permis en bio, s'emploie en kilos par hectare, d'autres substances en grammes. Le total comprend aussi des familles non tracées.",
    },
    {
      ...commun,
      id: 'agriculture-empreinte',
      titre: 'Quels aliments réchauffent le plus le climat ?',
      retenir: `Un kilo de bœuf émet autant de gaz à effet de serre que ${nombre(empreinte('Bœuf').exact, 'kg')} de CO₂ : ${nombre(empreinte('Bœuf').exact / empreinte('Pommes de terre').exact)} fois plus qu'un kilo de pommes de terre et ${nombre(empreinte('Bœuf').exact / empreinte('Poulet').exact)} fois plus qu'un kilo de poulet.`,
      graphique: { type: 'barres', unite: 'kg', mesure: "Kilos d'équivalent CO₂ par kilo d'aliment", axeX: 'Aliment', decimales: 1 },
      points: aliments.map(({ x, y }) => ({ x, y })),
      source: jeuDatagouv(FICHE_AGRIBALYSE, 'Ademe, Agribalyse 4'),
      periode: { debut: empreintes.version, fin: empreintes.version },
      limite: "Estimation moyenne, du champ à l'assiette, transport et cuisson compris. Elle varie beaucoup selon l'élevage. On ne mange pas un kilo de chocolat comme un kilo de pommes de terre. Le climat n'est qu'un des effets : l'eau, les sols et la nature n'y sont pas.",
    },
  ]
}

export const agriculture: Collecteur = {
  nom: 'agriculture',
  async collecter() {
    const [bio, cultures, vaches, pesticides, lignes, version] = await Promise.all([
      ecolab(BIO, 'departement', ['numerateur', 'denominateur', 'valeur'], 'agriculture biologique'),
      eurostat('statistics', 'apro_cpsh1', { geo: 'FR', strucpro: 'AR_THS_HA', sinceTimePeriod: '2020', crops: Object.keys(CULTURES) }),
      eurostat('statistics', 'apro_mt_lscatl', { geo: 'FR', month: 'M11_M12', unit: 'THS_HD', animals: [LAITIERES, BOVINS] }),
      eurostat('statistics', 'aei_fm_salpest09', { geo: 'FR', unit: 'KG', pesticid: ['TOTAL', ...FAMILLES.map(([code]) => code)] }),
      ademe(AGRIBALYSE, ['Code_CIQUAL', 'Changement_climatique']),
      versionAdeme(AGRIBALYSE),
    ])
    return { questions: construireAgriculture(bio, cultures, vaches, pesticides, { lignes, version }) }
  },
}
