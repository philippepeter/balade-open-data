const AGES = ['1 à 4 ans', '5 à 9 ans', '10 à 14 ans', '15 à 19 ans', '20 à 24 ans', '25 à 29 ans', '30 à 34 ans', '35 à 39 ans', '40 à 44 ans', '45 à 49 ans', '50 à 54 ans', '55 à 59 ans', '60 à 64 ans', '65 à 69 ans', '70 à 74 ans', '75 à 79 ans', '80 à 99 ans', 'NR']
const CASES = ['F', 'H'].flatMap((sexe) => AGES.map((age) => ({ sexe, age, colonne: `${sexe} - ${age}` })))
export const COLONNES_LICENCES = ['Code', 'Fédération', ...CASES.map((c) => c.colonne), 'Total']

export interface Federation {
  code: string
  femmes: number
  total: number
}
export interface Licences {
  total: number
  femmes: number
  /** Par nom de sport. */
  federations: Map<string, Federation>
  /** Par tranche de cinq ans ; « NR » : âge inconnu. */
  ages: Map<string, number>
}

/** Sport à l'école et à l'université : l'inscription y est souvent automatique ou va avec les cours. */
const SCOLAIRES = /^60[1-5]$/
/** Les fédérations d'un seul sport ; au-delà, elles en réunissent plusieurs. */
export const estUnSport = ({ code }: Federation) => Number(code) < 400

const NOMS: Record<string, string> = {
  'FF de Judo, Jujitsu, Kendo et DA': 'Judo et disciplines associées',
  'FF de Karaté et DA': 'Karaté et disciplines associées',
  'FF de Basketball': 'Basket',
  'FF de Pétanque et Jeu Provençal': 'Pétanque',
  "FF d'Études et de Sports Sous-Marins": 'Plongée et sports sous-marins',
}
export function nommerFederation(nom: string): string {
  if (NOMS[nom]) return NOMS[nom]
  const sport = nom.replace(/^FF? (?:de la |de l['’]|des |du |de |d['’])?/, '').split(' ').map((mot) => (/^[XVI]+$/.test(mot) ? mot : mot.toLowerCase())).join(' ')
  return sport.charAt(0).toUpperCase() + sport.slice(1)
}

export async function compterLicences(lignes: AsyncIterable<Record<string, string>>): Promise<Licences> {
  const { federations, ages, ...sommes }: Licences = { total: 0, femmes: 0, federations: new Map(), ages: new Map(AGES.map((a) => [a, 0])) }
  const noms = new Map<string, string>()
  const lire = (l: Record<string, string>, colonne: string) => {
    const n = Number(l[colonne])
    if (l[colonne] === '' || !Number.isInteger(n)) throw new Error(`licences : ${colonne} illisible « ${l[colonne]} »`)
    return n
  }
  for await (const l of lignes) {
    const code = l.Code!
    if (SCOLAIRES.test(code)) continue
    const brut = l['Fédération']!
    const nom = noms.get(brut) ?? nommerFederation(brut)
    noms.set(brut, nom)
    const f = federations.get(nom) ?? { code, femmes: 0, total: 0 }
    const [total, avant] = [lire(l, 'Total'), f.total]
    for (const { sexe, age, colonne } of CASES) {
      if (l[colonne] === '0') continue
      const n = lire(l, colonne)
      f.total += n
      if (sexe === 'F') f.femmes += n
      ages.set(age, ages.get(age)! + n)
    }
    if (f.total - avant !== total) throw new Error(`licences : la somme des âges fait ${f.total - avant}, pas ${total} (${brut})`)
    federations.set(nom, f)
  }
  for (const f of federations.values()) {
    sommes.total += f.total
    sommes.femmes += f.femmes
  }
  if (!sommes.total) throw new Error('licences : aucune')
  return { ...sommes, federations, ages }
}
