import { describe, expect, test } from 'vitest'
import { classer, direMontant, ecrireAdresse, lireAdresse, phrase, phraseMontants, tirer } from '../src/comparaison.ts'
import type { Indicateur } from '../src/modele.ts'

const INDICATEURS = new Set(['esperance-vie', 'inflation'])
const PAYS = new Set(['FRA', 'DEU', 'ESP', 'ITA', 'USA', 'JPN', 'BRA'])
const lire = (a: string) => lireAdresse(a, INDICATEURS, PAYS)
const DEFAUT = ['FRA', 'DEU', 'ESP', 'ITA']

describe('lireAdresse', () => {
  test('adresse vide : choix par défaut', () => {
    expect(lire('')).toEqual({ indicateur: 'esperance-vie', pays: DEFAUT })
  })
  test('ignore un indicateur et un pays inconnus', () => {
    expect(lire('?i=xxx&p=FRA,ZZZ')).toEqual({ indicateur: 'esperance-vie', pays: ['FRA'] })
  })
  test('aucun pays connu : pays par défaut', () => {
    expect(lire('?p=ZZZ').pays).toEqual(DEFAUT)
  })
  test('garde les six premiers pays, sans doublon', () => {
    expect(lire('?p=FRA,FRA,DEU,ESP,ITA,USA,JPN,BRA').pays).toEqual(['FRA', 'DEU', 'ESP', 'ITA', 'USA', 'JPN'])
  })
  test('accepte les minuscules', () => {
    expect(lire('?p=fra').pays).toEqual(['FRA'])
  })
  test('relit ce que ecrireAdresse a écrit', () => {
    const choix = { indicateur: 'inflation', pays: ['USA', 'FRA'] }
    expect(ecrireAdresse(choix)).toBe('?i=inflation&p=USA,FRA')
    expect(lire(ecrireAdresse(choix))).toEqual(choix)
  })
})

const indicateur = (valeurs: Indicateur['valeurs'], unite = '%'): Indicateur => ({
  id: 'x', titre: 'Inflation', domaine: 'Économie', unite, definition: '', source: { nom: '', url: '', licence: '' }, valeurs,
})

describe('classer', () => {
  test('prend la dernière valeur et range du plus grand au plus petit', () => {
    expect(classer(indicateur({ FRA: [[2023, 9], [2024, 1]], DEU: [[2024, 2]] }))).toEqual([
      { pays: 'DEU', annee: 2024, valeur: 2, rang: 1 },
      { pays: 'FRA', annee: 2024, valeur: 1, rang: 2 },
    ])
  })
  test('écarte les valeurs en retard de plus de cinq ans sur la plus récente', () => {
    expect(classer(indicateur({ FRA: [[2018, 1]], DEU: [[2019, 2]], USA: [[2024, 3]] })).map((l) => l.pays)).toEqual(['USA', 'DEU'])
  })
  test('un indicateur publié tard reste comparable, quelle que soit la date de visite', () => {
    expect(classer(indicateur({ FRA: [[2015, 1]], DEU: [[2016, 2]] }))).toHaveLength(2)
  })
  test('deux valeurs égales partagent le même rang', () => {
    expect(classer(indicateur({ A: [[2024, 2]], B: [[2024, 2]], C: [[2024, 1]] })).map((l) => l.rang)).toEqual([1, 1, 3])
  })
})

describe('phrase', () => {
  const nom = (c: string) => ({ FRA: 'France', DEU: 'Allemagne', ESP: 'Espagne' })[c] ?? c
  const i = indicateur({ FRA: [[2024, 1]], DEU: [[2023, 2.5]], USA: [[2024, 5]] })
  const net = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ')
  test('donne les extrêmes avec leur année', () => {
    expect(net(phrase(i, ['FRA', 'DEU'], nom))).toBe(
      'Valeur la plus haute parmi les pays choisis : Allemagne, 2,50 % (2023). La plus basse : France, 1,00 % (2024). La France est 3e sur 3 pays et territoires mesurés.',
    )
  })
  test('le dit quand aucun pays choisi n’a de donnée', () => {
    expect(phrase(i, ['ESP'], nom)).toBe('Aucune donnée disponible pour les pays choisis.')
  })
  test('distingue une valeur trop ancienne d’une absence de donnée', () => {
    expect(phrase(indicateur({ FRA: [[2010, 1]], USA: [[2024, 5]] }), ['FRA'], nom)).toBe('Pas de valeur assez récente pour les pays choisis.')
  })
  test('le premier rang s’écrit 1re', () => {
    expect(phrase(indicateur({ FRA: [[2024, 1]] }), ['FRA'], nom)).toContain('La France est 1re sur 1')
  })
})

describe('tirer', () => {
  test('ne redonne jamais la question affichée', () => {
    for (let n = 0; n < 50; n++) expect(tirer(['a', 'b'], 'a')).toBe('b')
  })
  test('redonne la seule question possible', () => {
    expect(tirer(['a'], 'a')).toBe('a')
  })
})

test('un montant garde la bonne échelle', () => {
  const lisible = (v: number) => direMontant(v).replace(/[\u00a0\u202f]/g, ' ')
  expect([38390, 3907, 45.2, 1.84, 0.35, 0.00196].map(lisible)).toEqual(['38 390 milliards', '3 907 milliards', '45 milliards', '1,8 milliard', '350 millions', '2 millions'])
})
test('les montants des pays choisis, du plus grand au plus petit, la même année que leur part', () => {
  const i = { valeurs: { FRA: [[2025, 115.5]], DEU: [[2025, 62.7]], USA: [[2025, 124.4]], CUB: [[2025, 50]] }, montants: { FRA: [[2024, 3600], [2025, 3907]], DEU: [[2025, 3207]], USA: [[2025, 38390]] } } as unknown as Indicateur
  expect(phraseMontants(i, ['DEU', 'FRA', 'CUB'], (c) => c)?.replace(/[\u00a0\u202f]/g, ' ')).toBe('En dollars (2025) : FRA, 3 907 milliards ; DEU, 3 207 milliards.')
  const decale = { ...i, valeurs: { ...i.valeurs, DEU: [[2024, 62]] }, montants: { ...i.montants, DEU: [[2024, 3100]] } } as unknown as Indicateur
  expect(phraseMontants(decale, ['DEU', 'FRA'], (c) => c)?.replace(/[\u00a0\u202f]/g, ' ')).toBe('En dollars : FRA, 3 907 milliards (2025) ; DEU, 3 100 milliards (2024).')
  expect(phraseMontants(i, ['CUB'], (c) => c)).toBeNull()
  expect(phraseMontants({ ...i, montants: undefined } as unknown as Indicateur, ['FRA'], (c) => c)).toBeNull()
})
