const plage = (debut: number, fin: number) => Array.from({ length: fin - debut + 1 }, (_, i) => String(debut + i).padStart(2, '0'))

/** Familles de produits, par chapitre de la nomenclature douanière. */
export const FAMILLES: { nom: string; chapitres: string[] }[] = [
  { nom: 'Alimentation et boissons', chapitres: plage(1, 24) },
  { nom: 'Énergie et minerais', chapitres: plage(25, 27) },
  { nom: 'Médicaments', chapitres: ['30'] },
  { nom: 'Parfums et cosmétiques', chapitres: ['33'] },
  { nom: 'Chimie et plastiques', chapitres: ['28', '29', '31', '32', ...plage(34, 40)] },
  { nom: 'Mode et textile', chapitres: [...plage(41, 43), ...plage(50, 67)] },
  { nom: 'Métaux', chapitres: [...plage(72, 76), ...plage(78, 83)] },
  { nom: 'Machines et électronique', chapitres: ['84', '85', '90'] },
  { nom: 'Automobile', chapitres: ['87'] },
  { nom: 'Avions, trains et bateaux', chapitres: ['86', '88', '89'] },
]
/** Tous les chapitres sauf le 77, réservé et vide. */
export const CHAPITRES = plage(1, 97).filter((c) => c !== '77')
