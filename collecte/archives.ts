import { pipeline, Readable } from 'node:stream'
import { createInflateRaw } from 'node:zlib'

const [FIN, ENTREE] = [0x06054b50, 0x02014b50]
const [SANS_COMPRESSION, DEFLATE] = [0, 8]

/** Le contenu d'un seul fichier d'une archive zip, décompressé au fil de l'eau. */
export function ouvrirZip(zip: Buffer, motif: RegExp): AsyncIterable<Uint8Array> {
  let fin = zip.length - 22
  while (fin >= 0 && zip.readUInt32LE(fin) !== FIN) fin--
  if (fin < 0) throw new Error("ce n'est pas une archive zip")
  let position = zip.readUInt32LE(fin + 16)
  for (let reste = zip.readUInt16LE(fin + 10); reste > 0 && zip.readUInt32LE(position) === ENTREE; reste--) {
    const [longueurNom, extra, commentaire] = [28, 30, 32].map((d) => zip.readUInt16LE(position + d)) as [number, number, number]
    if (motif.test(zip.toString('utf8', position + 46, position + 46 + longueurNom))) {
      const [methode, taille, locale] = [zip.readUInt16LE(position + 10), zip.readUInt32LE(position + 20), zip.readUInt32LE(position + 42)]
      const debut = locale + 30 + zip.readUInt16LE(locale + 26) + zip.readUInt16LE(locale + 28)
      const contenu = zip.subarray(debut, debut + taille)
      if (methode === SANS_COMPRESSION) return Readable.from([contenu])
      if (methode !== DEFLATE) throw new Error(`archive zip : méthode ${methode} inconnue`)
      return pipeline(Readable.from([contenu]), createInflateRaw(), () => {})
    }
    position += 46 + longueurNom + extra + commentaire
  }
  throw new Error(`archive zip : ${motif} absent`)
}
