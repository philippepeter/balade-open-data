import { expect, test } from 'vitest'
import { nommerBarre, nommerRepere, reperesAnnees, reperesTemps } from '../src/reperes.ts'

const mois = Array.from({ length: 322 }, (_, i) => `${2000 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`)
const trimestres = Array.from({ length: 124 }, (_, i) => `${1995 + Math.floor((i + 3) / 4)}-T${((i + 3) % 4) + 1}`)
const heures = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)
const annees = (r: string[]) => r.map((x) => x.slice(0, 4))

test.each([['mois', mois, /-01$/], ['trimestres', trimestres, /-T1$/]] as const)('%s : seulement des débuts d’année, chacun une fois', (_, xs, forme) => {
  for (const [largeur, max] of [[900, 8], [360, 4]] as const) {
    const r = reperesTemps([...xs], largeur)
    expect(r.length).toBeGreaterThanOrEqual(2)
    expect(r.length).toBeLessThanOrEqual(max)
    for (const x of r) expect(x).toMatch(forme)
    expect(new Set(annees(r)).size).toBe(r.length)
  }
})
test('les années repères sont rondes', () => {
  expect(annees(reperesTemps(mois, 900))).toEqual(['2000', '2005', '2010', '2015', '2020', '2025'])
})
test('une courte période garde des repères', () => {
  expect(reperesTemps(trimestres.slice(-7), 900).length).toBeGreaterThan(0)
  expect(reperesTemps(['2025-02', '2025-03', '2025-04'], 900)).toEqual(['2025-02'])
})
test('la journée garde un repère toutes les 3 h, ou 6 h sur mobile', () => {
  expect(reperesTemps(heures, 900)).toEqual(['00:00', '03:00', '06:00', '09:00', '12:00', '15:00', '18:00', '21:00'])
  expect(reperesTemps(heures, 360)).toEqual(['00:00', '06:00', '12:00', '18:00'])
})

test('des années seules donnent des repères ronds', () => {
  const annees = (debut: number, fin: number) => Array.from({ length: fin - debut + 1 }, (_, i) => String(debut + i))
  expect(reperesTemps(annees(1957, 2025), 900)).toEqual(['1960', '1970', '1980', '1990', '2000', '2010', '2020'])
  expect(reperesTemps(annees(1957, 2025), 360)).toEqual(['1960', '1980', '2000', '2020'])
  expect(reperesTemps(annees(2023, 2025), 900)).toEqual(['2023', '2024', '2025'])
})
test('un repère se lit en entier, sauf une date réduite à son année', () => {
  expect(['2021-07', '2021-T3', '2021', '06:00', 'Septembre'].map(nommerRepere)).toEqual(['2021', '2021', '2021', '6 h', 'Septembre'])
})
test('les barres d’une série courte gardent des années lisibles', () => {
  const de = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => String(a + i))
  expect(reperesAnnees(de(2014, 2025), 900)).toEqual(['2014', '2016', '2018', '2020', '2022', '2024'])
  expect(reperesAnnees(de(2014, 2025), 330)).toEqual(['2015', '2020', '2025'])
  expect(reperesAnnees(de(1950, 2025), 900)).toEqual(de(1950, 2025).filter((a) => Number(a) % 10 === 0))
  expect(reperesAnnees(de(1950, 2025), 330)).toEqual(['1960', '1980', '2000', '2020'])
})

test('les mois s’abrègent, jusqu’à l’initiale sur téléphone', () => {
  expect(['Septembre', 'Mai', 'Décembre'].map((m) => nommerBarre(m, 700, 12))).toEqual(['Sept.', 'Mai', 'Déc.'])
  expect(nommerBarre('Septembre', 360, 12)).toBe('S')
  expect(nommerBarre('Paris', 700, 4)).toBe('Paris')
})
