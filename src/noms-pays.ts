import isoPays from 'i18n-iso-countries'
import francais from 'i18n-iso-countries/langs/fr.json' with { type: 'json' }

isoPays.registerLocale(francais)
/** Noms absents de la liste ISO, ou plus courants en français. */
const NOMS: Record<string, string> = {
  XKX: 'Kosovo', CHI: 'Îles Anglo-Normandes', USA: 'États-Unis', GBR: 'Royaume-Uni', RUS: 'Russie',
  KOR: 'Corée du Sud', PRK: 'Corée du Nord', IRN: 'Iran', SYR: 'Syrie', LAO: 'Laos', VNM: 'Viêt Nam', CZE: 'Tchéquie',
  TWN: 'Taïwan', PSE: 'Palestine', TZA: 'Tanzanie', MDA: 'Moldavie', MKD: 'Macédoine du Nord', FSM: 'Micronésie',
  BOL: 'Bolivie', VEN: 'Venezuela', BRN: 'Brunei',
}

/** Nom français d'un pays, par son code ISO à deux ou trois lettres. */
export function nomPays(code: string): string | undefined {
  const alpha3 = code.length === 2 ? isoPays.alpha2ToAlpha3(code) : code
  return alpha3 && (NOMS[alpha3] ?? isoPays.getName(alpha3, 'fr'))
}
