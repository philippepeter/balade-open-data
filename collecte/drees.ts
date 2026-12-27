import { telecharger } from './moteur.ts'

export const HOTE_DREES = 'data.drees.solidarites-sante.gouv.fr'
export const LICENCE_ETAT = 'Licence Ouverte 2.0'
export const jeuDrees = (jeu: string, nom: string) => ({ nom: `Drees, ${nom}`, url: `https://${HOTE_DREES}/explore/dataset/${jeu}/`, licence: LICENCE_ETAT })

interface ReponsePieces {
  attachments?: { metas: { id: string; url: string } }[]
}
/** Les fichiers changent de nom à chaque millésime : on prend le plus grand numéro que le motif capture. */
export function choisirPiece(reponse: unknown, motif: RegExp, quoi: string): string {
  const { attachments = [] } = (reponse ?? {}) as ReponsePieces
  const pieces = attachments.flatMap(({ metas }) => {
    const rang = motif.exec(metas.id)?.[1]
    return rang ? [{ rang: Number(rang), url: metas.url }] : []
  })
  if (!pieces.length) throw new Error(`${quoi} : fichier introuvable`)
  return pieces.reduce((a, b) => (b.rang > a.rang ? b : a)).url
}

export async function pieceJointe(jeu: string, motif: RegExp, quoi: string, delai?: number): Promise<Response> {
  const liste = await (await telecharger(`https://${HOTE_DREES}/api/explore/v2.1/catalog/datasets/${jeu}/attachments`)).json()
  return telecharger(choisirPiece(liste, motif, quoi), delai ? { delai } : {})
}
