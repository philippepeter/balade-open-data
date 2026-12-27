import { expect, test } from 'vitest'
import { choisirPiece } from '../collecte/drees.ts'

const pieces = (...ids: string[]) => ({ attachments: ids.map((id) => ({ metas: { id, title: id, url: `https://exemple/${id}` } })) })
const MOTIF = /^ensemble_tableaux_(\d{4})_csv$/

test('la pièce jointe la plus récente est choisie', () => {
  expect(choisirPiece(pieces('ensemble_tableaux_2023_csv', 'taux_2025_csv', 'ensemble_tableaux_2024_csv'), MOTIF, 'causes')).toBe('https://exemple/ensemble_tableaux_2024_csv')
})
test('un fichier renommé est signalé', () => {
  expect(() => choisirPiece(pieces('tableaux_csv'), MOTIF, 'causes')).toThrow('causes : fichier introuvable')
  expect(() => choisirPiece(null, MOTIF, 'causes')).toThrow('causes : fichier introuvable')
})
