import { expect, test } from 'vitest'
import { controler } from '../collecte/controle.ts'
import { choisirFichier, lignesCsv, lireEcolab } from '../collecte/datagouv.ts'
import type { Question } from '../src/modele.ts'
import { flux } from './outils/planete.ts'

const JEU = { resources: ['region', 'departement', 'epci', 'commune'].map((m) => ({ title: `Taux de boisement  - ${m}`, url: `https://exemple/20260914/taux-${m}.csv` })) }

test('le fichier voulu parmi ceux du jeu', () => {
  expect(choisirFichier(JEU, / - departement$/, 'forêt')).toBe('https://exemple/20260914/taux-departement.csv')
  expect(choisirFichier(JEU, /taux-commune\.csv$/, 'forêt')).toBe('https://exemple/20260914/taux-commune.csv')
  expect(() => choisirFichier(JEU, /canton/, 'forêt')).toThrow('forêt : fichier introuvable')
  expect(() => choisirFichier(JEU, /taux/, 'forêt')).toThrow('forêt : 4 fichiers possibles')
  expect(() => choisirFichier({}, /taux/, 'forêt')).toThrow('introuvable')
})

const ENTETE = 'date_mesure,geocode_departement,libelle_departement,polluant,valeur\n'
test('les lignes d’un indicateur, quelle que soit l’écriture de la date', () => {
  const lignes = lireEcolab(`\uFEFF${ENTETE}2024-01-01,01,Ain,NO2,5.25\n2024-01-01T00:00:00.000,2A,Corse-du-Sud,NO2,\n`, 'departement', ['polluant', 'valeur'], 'air')
  expect(lignes).toEqual([
    { annee: '2024', code: '01', nom: 'Ain', polluant: 'NO2', valeur: '5.25' },
    { annee: '2024', code: '2A', nom: 'Corse-du-Sud', polluant: 'NO2', valeur: '' },
  ])
  expect(() => lireEcolab(`${ENTETE}2024-01-01,01,Ain,NO2,5\n`, 'departement', ['borne'], 'air')).toThrow('air : colonne borne absente')
  expect(() => lireEcolab(`${ENTETE}2024-01-01,01,Ain,NO2,5\n`, 'commune', ['valeur'], 'air')).toThrow('air : colonne geocode_commune absente')
  expect(() => lireEcolab(`${ENTETE}01/01/2024,01,Ain,NO2,5\n`, 'departement', ['valeur'], 'air')).toThrow('air : date illisible')
  expect(() => lireEcolab(ENTETE, 'departement', ['valeur'], 'air')).toThrow('aucune')
})

const lire = async (contenu: string, options: Omit<Parameters<typeof lignesCsv>[1], 'quoi'>, morceau?: number) =>
  Array.fromAsync(lignesCsv(flux(Buffer.from(contenu), morceau), { quoi: 'essai', ...options }))

test('un gros fichier se lit au fil de l’eau', async () => {
  const contenu = '\uFEFFid,nom,note\n1,"Café, bar",x\n2,Forêt,\n'
  // Un octet à la fois : les caractères accentués sont tous coupés en deux.
  expect(await lire(contenu, { colonnes: ['nom', 'id'] }, 1)).toEqual([{ nom: 'Café, bar', id: '1' }, { nom: 'Forêt', id: '2' }])
  await expect(lire(contenu, { colonnes: ['id', 'prix'] })).rejects.toThrow('essai : colonne prix absente')
  await expect(lire('id,nom\n', { colonnes: ['id'] })).rejects.toThrow('essai : fichier vide')
})
test('un fichier sans ligne d’en-tête', async () => {
  const options = { colonnes: ['nom'], separateur: ';' as const, sansEntete: ['id', 'nom'] }
  expect(await lire('1;Aix\n2;Ax\n', options)).toEqual([{ nom: 'Aix' }, { nom: 'Ax' }])
  await expect(lire('1;Aix;3\n', options)).rejects.toThrow('essai : 3 colonnes au lieu de 2')
})
test('un téléchargement coupé échoue au lieu d’attendre', async () => {
  const coupe = (async function* () { yield Buffer.from('id\n1\n'); throw new Error('connexion coupée') })()
  await expect(Array.fromAsync(lignesCsv(coupe, { colonnes: ['id'], quoi: 'essai' }))).rejects.toThrow('connexion coupée')
}, 2000)

const question = (unite: string, y: number, id = 'essai'): Question => ({ id, theme: 'climat', titre: 'Quoi ?', retenir: '', graphique: { type: 'courbe', unite, axeX: 'Année' }, points: [{ x: '2024', y }], source: { nom: '', url: '', licence: '' }, periode: { debut: '2024', fin: '2024' } })
test('les bornes des nouvelles unités', () => {
  const refus = (q: Question) => controler({ questions: [q] }, null).length
  expect(refus(question('µg/m³', 17.2))).toBe(0)
  expect(refus(question('µg/m³', 530))).toBe(1)
  expect(refus(question('kg', 501))).toBe(0)
  expect(refus(question('kg', 5010))).toBe(1)
  expect(refus(question('', 58.7, 'nature-oiseaux'))).toBe(0)
  expect(refus(question('', 600, 'nature-oiseaux'))).toBe(1)
})
