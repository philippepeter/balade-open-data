const BASE = import.meta.env.BASE_URL.replace(/\/$/, '')

/** Le site peut être servi sous un sous-dossier : tout lien interne passe par ici. */
export const lien = (chemin: string) => `${BASE}/${chemin}`
