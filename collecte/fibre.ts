import type { CommunesFibre } from '../src/fibre.ts'
import type { Zone, Zones } from './numerique.ts'
import { exigerDepartements, nomDepartement } from './organismes.ts'

/** Un fichier par département. Une commune partagée entre deux réseaux de fibre occupe deux lignes : on les réunit. */
export function regrouperFibre({ trimestre, zones }: Zones): Record<string, CommunesFibre> {
  const fichiers: Record<string, CommunesFibre> = {}
  for (const [code, lignes] of Map.groupBy(zones, (z) => z.commune)) {
    const { nom, departement } = lignes[0]!
    const nomComplet = nomDepartement(departement)
    // Saint-Martin, Saint-Barthélemy et Saint-Pierre-et-Miquelon sont hors des départements.
    if (!nomComplet) continue
    const somme = (lire: (z: Zone) => number) => lignes.reduce((s, z) => s + lire(z), 0)
    const total = somme((z) => z.locaux)
    const annees = Object.keys(lignes[0]!.fermetures).sort()
    const ferme = (annee: string) => somme((z) => z.fermetures[annee]!)
    const debut = annees.find((a) => ferme(a) > 0)
    // Les locaux sont des estimations, avec des décimales.
    const fermeture = total > 0 ? (annees.find((a) => ferme(a) > total - 0.5) ?? null) : null
    const locaux = Math.round(total)
    const fibre = lignes.some((z) => z.fibre === null) ? null : Math.min(locaux, Math.round(somme((z) => z.fibre!)))
    const { communes } = (fichiers[`fibre/${departement}`] ??= { departement: nomComplet, trimestre, communes: {} })
    // Quelques communes ont plus de locaux raccordables que de locaux estimés.
    communes[code] = { nom, locaux, fibre, ...(debut && debut !== fermeture && { debut }), fermeture }
  }
  exigerDepartements(Object.values(fichiers).map((f) => f.departement), 'fibre par commune')
  return fichiers
}
