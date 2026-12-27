import { expect, test } from 'vitest'
import { compterCatastrophes, type Reconnaissances } from '../collecte/catastrophes.ts'
import { construireRisques } from '../collecte/sources/risques.ts'
import { lisible, verifier } from './outils/economie.ts'
import { ecolab, europe, extrait, flux } from './outils/planete.ts'

const reconnaissances = await compterCatastrophes(flux(extrait('catnat.csv'), 500))
const [air, chaleur] = [ecolab('air.csv', ['polluant', 'valeur']), ecolab('chaleur.csv', ['classe_age_deces_chaleur', 'type_periode', 'valeur'])]
const [gaz, dechets] = [europe('gaz.json'), europe('dechets.json')]
const construire = (r: Reconnaissances = reconnaissances, a = air, c = chaleur, g = gaz, d = dechets) => construireRisques(r, a, c, g, d)
const question = (id: string, ...args: Parameters<typeof construire>) => construire(...args).find((q) => q.id === id)!

test('cinq questions complètes', () => {
  verifier(construire(), ['risques-catastrophes', 'risques-air', 'risques-chaleur', 'risques-gaz', 'risques-dechets'])
})

const ligne = (code: string, type: string, debut: string, fin = debut) => `1;${code};Aix;;;13;Bouches-du-Rhône;93;;;;;${type};${debut} 00:00:00.000;${fin} 00:00:00.000;2025-07-09 00:00:00.000\n`
test('une catastrophe répétée, ou inscrite sous deux causes, est un seul événement', async () => {
  const lire = (...lignes: string[]) => compterCatastrophes(flux(Buffer.from(lignes.join(''))))
  const r = await lire(
    ligne('13001', 'Inondations', '2020-01-01'), ligne('13001', 'Inondations', '2020-01-01'), ligne('13001', 'Inondations', '2021-01-01'),
    ligne('13001', 'Sécheresse', '2022-04-01'), ligne('13001', 'Retrait-gonflement des argiles', '2022-04-01'),
    ligne('13001', 'Mouvements de terrain', '2021-01-01'),
    ligne('13001', 'Cyclones / Tempêtes', '1982-11-06', '1982-11-10'), ligne('13001', 'Inondations', '1982-11-06', '1982-11-10'),
    ligne('13001', 'Inondations', '1999-12-25', '1999-12-29'), ligne('13001', 'Mouvements de terrain', '1999-12-25', '1999-12-29'),
  )
  expect(r.communes.get('13001')).toEqual({ nom: 'Aix', departement: '13', types: { Inondation: 2, Sécheresse: 1, 'Mouvement de terrain': 1, 'Tempête de 1982': 1, 'Tempête de 1999': 1 }, evenements: 5, derniere: '2022' })
  expect(r.jusqua).toBe('2025-07')
  await expect(lire(ligne('13001', 'Météorite', '2020-01-01'))).rejects.toThrow('Météorite')
  await expect(compterCatastrophes(flux(Buffer.from('1;2;3\n')))).rejects.toThrow('3 colonnes au lieu de 16')
})
test('le classement met à part les tempêtes de 1982 et de 1999', () => {
  const q = question('risques-catastrophes', { ...reconnaissances, jusqua: '2025-07' })
  expect(q.points.map((p) => p.x)).not.toEqual(expect.arrayContaining([expect.stringMatching(/^Tempête de/)]))
  expect(q.points.every((p) => p.y! > 0)).toBe(true)
  expect(lisible(q.retenir)).toMatch(/novembre 1982 \(\d+ communes\) et décembre 1999 \(\d+ communes\)/)
  expect(q.limite).toContain('juillet 2025')
  expect(q.limite).toContain('un même événement peut avoir plusieurs causes')
  expect(q.periode.debut).toBe('1982')
})
test('l’air, polluant par polluant', () => {
  const q = question('risques-air')
  expect(q.points).toHaveLength(12)
  expect(q.points[0]).toEqual({ x: '2009', y: 17.2, serie: "Dioxyde d'azote" })
  expect(lisible(q.retenir)).toContain('particules PM10 (−49 %)')
  // La série saute entre 2015 et 2016 : la baisse se lit seulement après.
  expect(lisible(q.retenir)).toContain("Le dioxyde d'azote a baissé de 44 % depuis 2016")
  expect(q.retenir).not.toContain('69')
  expect(lisible(q.retenir)).toContain('ozone (+3 %)')
  expect(lisible(q.retenir)).toContain('96 départements sur 96')
  expect(() => construire(reconnaissances, air.filter((l) => l.code !== '33'))).toThrow('Gironde')
})
test('les décès dus à la chaleur, sans compter deux fois les canicules', () => {
  const q = question('risques-chaleur')
  expect(q.points).toEqual([{ x: '2014', y: 1105 }, { x: '2022', y: 6965 }, { x: '2025', y: 5725 }])
  expect(lisible(q.retenir)).toContain('environ 5 700')
  expect(lisible(q.retenir)).toContain('2022 (environ 7 000)')
  expect(q.limite).toContain('estimation')
})
test('les gaz à effet de serre : la somme des secteurs retrouve le total', () => {
  const q = question('risques-gaz')
  expect(q.points.filter((p) => p.x === '2024').map((p) => [p.serie, p.y])).toEqual([['Transports', 122.4], ['Agriculture', 78.7], ['Industrie', 68.3], ['Bâtiments', 46], ["Production d'énergie", 30.8]])
  expect(lisible(q.retenir)).toContain('367 millions de tonnes')
  expect(lisible(q.retenir)).toContain("33 % de moins qu'en 1990")
  expect(() => construire(reconnaissances, air, chaleur, gaz.map((o) => (o.dims.src_crf === 'CRF3' ? { ...o, y: o.y! * 2 } : o)))).toThrow('total')
})
test('les déchets ménagers et leurs trois destinations', () => {
  const q = question('risques-dechets')
  expect(q.points.filter((p) => p.x === '2024').map((p) => [p.serie, p.y])).toEqual([['Recyclage et compost', 228], ['Incinération', 183], ['Décharge', 93]])
  expect(lisible(q.retenir)).toContain('501 kg')
  expect(q.limite).toContain('2024')
})
