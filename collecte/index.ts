import { parseArgs } from 'node:util'
import { executer, type Collecteur } from './moteur.ts'
import { COLLECTEURS_PAYS } from './sources/pays.ts'
import { argentPublic } from './sources/argent-public.ts'
import { climat } from './sources/climat.ts'
import { commerce } from './sources/commerce.ts'
import { croissance } from './sources/croissance.ts'
import { emploi } from './sources/emploi.ts'
import { energie } from './sources/energie.ts'
import { entreprises } from './sources/entreprises.ts'
import { epargne } from './sources/epargne.ts'
import { immobilier } from './sources/immobilier.ts'
import { prix } from './sources/prix.ts'
import { population } from './sources/population.ts'
import { sante } from './sources/sante.ts'
import { solidarite } from './sources/solidarite.ts'
import { education } from './sources/education.ts'
import { superieur } from './sources/superieur.ts'
import { eau } from './sources/eau.ts'
import { nature } from './sources/nature.ts'
import { risques } from './sources/risques.ts'
import { agriculture } from './sources/agriculture.ts'
import { transports } from './sources/transports.ts'
import { numerique } from './sources/numerique.ts'
import { territoires } from './sources/territoires.ts'
import { elections } from './sources/elections.ts'
import { justice } from './sources/justice.ts'
import { securite } from './sources/securite.ts'
import { culture } from './sources/culture.ts'
import { monde } from './sources/monde.ts'
import { sport } from './sources/sport.ts'
import { tourisme } from './sources/tourisme.ts'

const SOURCES: Collecteur[] = [energie, immobilier, climat, croissance, prix, emploi, entreprises, epargne, argentPublic, commerce, population, sante, solidarite, education, superieur, eau, nature, risques, agriculture, transports, numerique, territoires, elections, justice, securite, culture, sport, tourisme, monde, ...COLLECTEURS_PAYS]

const { values, positionals: demandes } = parseArgs({ allowPositionals: true, options: { forcer: { type: 'string' } } })
const forcer = values.forcer || undefined
const inconnues = [...demandes, ...(forcer ? [forcer] : [])].filter((d) => !SOURCES.some((s) => s.nom === d))
if (inconnues.length) {
  console.error(`Source inconnue : ${inconnues.join(', ')}`)
  process.exit(2)
}

const choisies = demandes.length ? SOURCES.filter((s) => demandes.includes(s.nom)) : SOURCES
const etat = await executer(choisies, 'data', new Date(), { forcer })
for (const { nom } of choisies) {
  const e = etat[nom]!
  console.log(e.statut === 'ok' ? `✓ ${nom}` : `✗ ${nom} : ${e.erreur}`)
}
if (choisies.some((s) => etat[s.nom]!.statut === 'echec')) process.exit(1)
// Une source abandonnée peut garder une connexion ouverte.
process.exit(0)
