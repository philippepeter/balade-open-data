import type { Communes } from '../src/communes.ts'
import type { Reconnaissances } from './catastrophes.ts'
import { texte, type Ligne } from './lecteurs.ts'
import { exigerDepartements, nomDepartement } from './organismes.ts'

/** Trois villes que le fichier du radon ne connaît que par arrondissements. */
const VILLES: [motif: RegExp, code: string, nom: string][] = [[/^751\d\d$/, '75056', 'Paris'], [/^132\d\d$/, '13055', 'Marseille'], [/^6938\d$/, '69123', 'Lyon']]

const departementDe = (code: string) => (code.startsWith('97') ? code.slice(0, 3) : code.slice(0, 2))

function lireRadon(classe: string): 1 | 2 | 3 {
  const n = Number(/^Categorie ([123])$/.exec(classe)?.[1])
  if (n !== 1 && n !== 2 && n !== 3) throw new Error(`radon : classe « ${classe} » inconnue`)
  return n
}

/** Un fichier par département : le visiteur ne charge que le sien. La liste complète des communes vient du fichier du radon. */
export function fichiersCommunes({ communes: reconnues }: Reconnaissances, radon: Ligne[]): Record<string, Communes> {
  const fichiers: Record<string, Communes> = {}
  const ajouter = (code: string, nom: string, classe: 1 | 2 | 3 | null) => {
    const departement = departementDe(code)
    const nomComplet = nomDepartement(departement)
    // Quelques communes d'outre-mer sont hors des départements.
    if (!nomComplet) return
    const { communes } = (fichiers[`communes/${departement}`] ??= { departement: nomComplet, communes: {} })
    const connue = communes[code]
    // Une ville en arrondissements garde le potentiel le plus fort des siens.
    if (connue) connue.radon = classe && connue.radon ? (Math.max(classe, connue.radon) as 1 | 2 | 3) : (classe ?? connue.radon)
    else communes[code] = { nom, radon: classe, types: reconnues.get(code)?.types ?? {}, derniere: reconnues.get(code)?.derniere ?? null }
  }
  const annee = radon.map((l) => texte(l, 'annee')).reduce((a, b) => (b > a ? b : a))
  for (const l of radon.filter((r) => r.annee === annee)) {
    const code = texte(l, 'code')
    const ville = VILLES.find(([motif]) => motif.test(code))
    ajouter(ville?.[1] ?? code, ville?.[2] ?? texte(l, 'nom'), lireRadon(texte(l, 'classe_potentiel_radon')))
  }
  for (const [code, { nom }] of reconnues) ajouter(code, nom, null)
  exigerDepartements(Object.values(fichiers).map((f) => f.departement), 'communes')
  return fichiers
}
