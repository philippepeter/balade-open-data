import { mkdtemp, readFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { executer, redemander, telecharger, type Collecteur, type Resultat } from '../collecte/moteur.ts'
import type { Indicateur, Point, Question } from '../src/modele.ts'

const JOUR1 = new Date('2026-01-01T03:00:00Z')
const JOUR2 = new Date('2026-01-02T03:00:00Z')

function question(id: string, points: number | Point[]): Question {
  return {
    id,
    theme: 'energie',
    titre: 'Combien ?',
    retenir: 'Beaucoup.',
    graphique: { type: 'barres', unite: 'MW', axeX: 'Heure' },
    points: typeof points === 'number' ? Array.from({ length: points }, (_, i) => ({ x: String(i), y: i })) : points,
    source: { nom: 'Test', url: 'https://example.org', licence: 'Libre' },
    periode: { debut: '2020', fin: '2025' },
  }
}
const source = (nom: string, r: Resultat | Error): Collecteur => ({
  nom,
  collecter: async () => {
    if (r instanceof Error) throw r
    return r
  },
})

let dossier: string
const lire = (chemin: string) => readFile(join(dossier, chemin), 'utf8')
beforeEach(async () => {
  dossier = await mkdtemp(join(tmpdir(), 'collecte-'))
})

describe('executer', () => {
  test('un résultat vide laisse la dernière version valide et sa date', async () => {
    await executer([source('s', { questions: [question('q', 3)] })], dossier, JOUR1)
    const avant = await lire('questions/q.json')
    const etat = await executer([source('s', { questions: [] })], dossier, JOUR2)
    expect(await lire('questions/q.json')).toBe(avant)
    expect(etat.s).toMatchObject({ statut: 'echec', collecteLe: JOUR1.toISOString() })
    expect(etat.s?.erreur).toBeTruthy()
    expect(JSON.parse(await lire('etat.json'))).toEqual(etat)
  })

  test.each([[79, 'echec'], [80, 'ok']])('%i points au lieu de 100 : %s', async (n, statut) => {
    await executer([source('s', { questions: [question('q', 100)] })], dossier, JOUR1)
    const etat = await executer([source('s', { questions: [question('q', n)] })], dossier, JOUR2)
    expect(etat.s?.statut).toBe(statut)
  })

  test("une source en panne n'empêche pas les autres", async () => {
    const etat = await executer(
      [source('panne', new Error('hors ligne')), source('s', { questions: [question('q', 3)] })],
      dossier,
      JOUR1,
    )
    expect(etat.panne).toMatchObject({ statut: 'echec', erreur: 'hors ligne' })
    expect(await readdir(join(dossier, 'questions'))).toEqual(['q.json'])
  })

  test('une question disparue est refusée', async () => {
    await executer([source('s', { questions: [question('a', 3), question('b', 3)] })], dossier, JOUR1)
    const etat = await executer([source('s', { questions: [question('a', 3)] })], dossier, JOUR2)
    expect(etat.s?.statut).toBe('echec')
  })

  test('collecter une seule source conserve l’état des autres', async () => {
    await executer([source('a', { questions: [question('a', 3)] })], dossier, JOUR1)
    const etat = await executer([source('b', { questions: [question('b', 3)] })], dossier, JOUR2)
    expect(etat.a?.collecteLe).toBe(JOUR1.toISOString())
  })

  test.each([
    ['null accepté', question('q', [{ x: 'a', y: null }, { x: 'b', y: 1 }]), 'ok'],
    ['tout null refusé', question('q', [{ x: 'a', y: null }]), 'echec'],
    ['NaN refusé', question('q', [{ x: 'a', y: NaN }]), 'echec'],
    ['titre non interrogatif refusé', { ...question('q', 3), titre: 'Consommation' }, 'echec'],
    ['fichier trop lourd refusé', question('q', 20_000), 'echec'],
  ])('%s', async (_, q, statut) => {
    expect((await executer([source('s', { questions: [q] })], dossier, JOUR1)).s?.statut).toBe(statut)
  })
})

describe('réponses tronquées', () => {
  const indicateur = (valeurs: Indicateur['valeurs'], unite = '%'): Indicateur => ({
    id: 'i', titre: 'I', domaine: 'D', unite, definition: '', source: { nom: '', url: '', licence: '' }, valeurs,
  })
  const pays = (n: number): Indicateur['valeurs'] => Object.fromEntries(Array.from({ length: n }, (_, k) => [`P${k}`, [[2024, 1]]]))
  const puis = async (avant: Resultat, apres: Resultat, options = {}) => {
    await executer([source('s', avant)], dossier, JOUR1)
    return (await executer([source('s', apres)], dossier, JOUR2, options)).s!
  }

  test('des valeurs devenues vides comptent comme perdues', async () => {
    const points = Array.from({ length: 100 }, (_, i) => ({ x: String(i), y: i }))
    const vides = points.map((p, i) => (i < 50 ? { ...p, y: null } : p))
    expect((await puis({ questions: [question('q', points)] }, { questions: [question('q', vides)] })).statut).toBe('echec')
  })
  test('la période ne recule jamais', async () => {
    const recule = { ...question('q', 3), periode: { debut: '2020', fin: '2024' } }
    expect((await puis({ questions: [question('q', 3)] }, { questions: [recule] })).erreur).toContain('2024')
  })
  test('la France ne disparaît pas d’un indicateur', async () => {
    const avant = { ...pays(99), FRA: [[2024, 1]] as [number, number][] }
    expect((await puis({ indicateurs: [indicateur(avant)] }, { indicateurs: [indicateur(pays(100))] })).erreur).toContain('France')
  })
  test.each([[94, 'echec'], [95, 'ok']])('%i pays au lieu de 100 : %s', async (n, statut) => {
    expect((await puis({ indicateurs: [indicateur(pays(100))] }, { indicateurs: [indicateur(pays(n))] })).statut).toBe(statut)
  })
  test.each([['%', 101], ['%', -1], ['€/m²', 0], ['°C', 60], ['jours', 400], ['ans', 9], ['ans', 312]])('une valeur invraisemblable est refusée : %s %d', async (unite, y) => {
    const q = { ...question('q', [{ x: 'a', y }]), graphique: { type: 'barres' as const, unite, axeX: 'X' } }
    expect((await executer([source('s', { questions: [q] })], dossier, JOUR1)).s?.statut).toBe('echec')
  })
  test.each([
    ['croissance-annees', -7.4, 'ok'], ['croissance-annees', -60, 'echec'], ['croissance-secteurs', -3, 'echec'],
    ['prix-hausses', -23.4, 'ok'], ['prix-hausses', 136, 'ok'], ['argent-public-dette', 119.6, 'ok'], ['argent-public-dette', 1196, 'echec'],
    ['population-departements', -0.9, 'ok'], ['population-departements', -30, 'echec'],
    ['territoires-outre-mer', 147, 'ok'], ['territoires-outre-mer', 500, 'echec'], ['transports-carburants', 2.36, 'ok'], ['transports-carburants', 20, 'echec'],
  ])('%s à %d : %s', async (id, y, statut) => {
    const q = { ...question(id, [{ x: 'a', y }]), graphique: { type: 'barres' as const, unite: '%', axeX: 'X' } }
    expect((await executer([source('s', { questions: [q] })], dossier, JOUR1)).s?.statut).toBe(statut)
  })
  test.each([['€', -1], ['Md€', 608_800]])('une somme invraisemblable est refusée : %s %d', async (unite, y) => {
    const q = { ...question('q', [{ x: 'a', y }]), graphique: { type: 'barres' as const, unite, axeX: 'X' } }
    expect((await executer([source('s', { questions: [q] })], dossier, JOUR1)).s?.statut).toBe('echec')
  })
  test('une vraie baisse peut être acceptée à la main', async () => {
    const [avant, apres] = [{ questions: [question('q', 100)] }, { questions: [question('q', 10)] }]
    expect((await puis(avant, apres, { forcer: 's' })).statut).toBe('ok')
  })
})

describe('source bloquée', () => {
  const bloquee: Collecteur = { nom: 'bloquee', collecter: () => new Promise(() => {}) }
  test('elle échoue au bout du délai et les suivantes sont collectées', async () => {
    const etat = await executer([bloquee, source('s', { questions: [question('q', 3)] })], dossier, JOUR1, { limite: 20 })
    expect(etat.bloquee).toMatchObject({ statut: 'echec' })
    expect(etat.s?.statut).toBe('ok')
  }, 1000)
  test('l’état est écrit après chaque source', async () => {
    void executer([source('s', { questions: [question('q', 3)] }), bloquee], dossier, JOUR1, { limite: 60_000 })
    await vi.waitFor(async () => expect(JSON.parse(await lire('etat.json')).s.collecteLe).toBe(JOUR1.toISOString()))
  })
})

describe('telecharger', () => {
  test('réessaie après une erreur 503', async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('', { status: 503 })).mockResolvedValueOnce(new Response('ok'))
    expect(await (await telecharger('https://example.org', { fetch: f, pause: 0 })).text()).toBe('ok')
  })
  test('s’identifie par le nom du projet', async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(new Response('ok'))
    await telecharger('https://example.org', { fetch: f, pause: 0 })
    expect(new Headers(f.mock.calls[0]![1]?.headers).get('user-agent')).toBe('balade-open-data/1.0')
  })
  test('le motif d’un refus est cité : colonne renommée…', async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(new Response('{"message": "Unknown field: p_tfav"}', { status: 400 }))
    await expect(telecharger('https://example.org', { fetch: f, pause: 0 })).rejects.toThrow('Unknown field: p_tfav')
  })
  test("n'insiste pas après une erreur 404", async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 404 }))
    await expect(telecharger('https://example.org', { fetch: f, pause: 0 })).rejects.toThrow('404')
    expect(f).toHaveBeenCalledTimes(1)
  })
  test.each([['2', 2000], [null, 30_000], ['3600', 60_000]])('après un 429 (Retry-After : %s), attend %i ms', async (delai, attendu) => {
    const f = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 429, headers: delai ? { 'retry-after': delai } : {} }))
      .mockResolvedValueOnce(new Response('ok'))
    const attendre = vi.fn(async (_ms: number) => {})
    await telecharger('https://example.org', { fetch: f, attendre })
    expect(attendre.mock.calls).toEqual([[attendu]])
  })
  const coupee = (entetes = {}) =>
    new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('deb')); c.error(new Error('coupure')) } }), { headers: entetes })
  test('une réponse coupée en route est redemandée', async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValueOnce(coupee()).mockResolvedValueOnce(new Response('entier'))
    expect(await (await telecharger('https://coupe.example', { fetch: f, pause: 0 })).text()).toBe('entier')
  })
  test('un gros fichier est lu au fil de l’eau, un fichier moyen est gardé entier', async () => {
    const gros = coupee({ 'content-length': '900000000' })
    expect(await telecharger('https://gros.example', { fetch: vi.fn<typeof fetch>().mockResolvedValue(gros), delai: 300_000 })).toBe(gros)
    const f = vi.fn<typeof fetch>().mockResolvedValueOnce(coupee({ 'content-length': '99000000' })).mockResolvedValueOnce(new Response('entier'))
    expect(await (await telecharger('https://moyen.example', { fetch: f, pause: 0, delai: 300_000 })).text()).toBe('entier')
  })
  test('un serveur en panne n’a plus droit qu’à un essai, jusqu’à ce qu’il réponde', async () => {
    const f = vi.fn<typeof fetch>().mockRejectedValue(new Error('muet'))
    const essayer = () => telecharger('https://panne.example/a', { fetch: f, pause: 0 })
    await expect(essayer()).rejects.toThrow('muet')
    expect(f).toHaveBeenCalledTimes(3)
    await expect(essayer()).rejects.toThrow('muet')
    expect(f).toHaveBeenCalledTimes(4)
    f.mockResolvedValueOnce(new Response('de retour'))
    await essayer()
    await expect(essayer()).rejects.toThrow('muet')
    expect(f).toHaveBeenCalledTimes(8)
  })
})

describe('fichiers associés à un thème', () => {
  const prenoms = (n: number) => ({ debut: 1900, noms: Object.fromEntries(Array.from({ length: n }, (_, i) => [`Nom${i}`, i])) })
  const avec = (contenu: unknown): Resultat => ({ questions: [question('q', 3)], documents: { prenoms: contenu } })

  test('il est écrit et suivi', async () => {
    const etat = await executer([source('s', avec(prenoms(10)))], dossier, JOUR1)
    expect(etat.s?.statut).toBe('ok')
    expect(JSON.parse(await readFile(join(dossier, 'documents/prenoms.json'), 'utf8'))).toEqual(prenoms(10))
  })
  test('un fichier qui fond ou disparaît est refusé', async () => {
    await executer([source('s', avec(prenoms(100)))], dossier, JOUR1)
    expect((await executer([source('s', avec(prenoms(20)))], dossier, JOUR2)).s?.erreur).toContain('prenoms')
    expect((await executer([source('s', { questions: [question('q', 3)] })], dossier, JOUR2)).s?.erreur).toContain('prenoms : a disparu')
    expect(JSON.parse(await readFile(join(dossier, 'documents/prenoms.json'), 'utf8'))).toEqual(prenoms(100))
  })
  test('trop lourd : refusé', async () => {
    expect((await executer([source('s', avec(prenoms(20_000)))], dossier, JOUR1)).s?.erreur).toContain('trop lourd')
  })
})

describe('redemander', () => {
  const lire = (n: number) => {
    if (n < 3) throw new Error(`réponse ${n} incohérente`)
    return `réponse ${n}`
  }
  const compteur = () => {
    let n = 0
    return async () => ++n
  }
  test('une réponse incohérente est redemandée après une pause', async () => {
    const pauses: number[] = []
    const attendre = async (ms: number) => pauses.push(ms)
    expect(await redemander(compteur(), lire, { pause: 7, attendre })).toBe('réponse 3')
    expect(pauses).toEqual([7, 7])
  })
  test('elle finit par être refusée', async () => {
    const attendre = async () => {}
    await expect(redemander(compteur(), () => lire(1), { attendre })).rejects.toThrow('réponse 1 incohérente')
  })
  test('un serveur en panne a déjà eu ses essais', async () => {
    let appels = 0
    const demander = async () => { appels++; throw new Error('503') }
    await expect(redemander(demander, lire, { attendre: async () => {} })).rejects.toThrow('503')
    expect(appels).toBe(1)
  })
})
