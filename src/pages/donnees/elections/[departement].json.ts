import type { APIRoute } from 'astro'
import { DEPARTEMENTS_ELECTIONS } from '../../../donnees.ts'

export const getStaticPaths = () => DEPARTEMENTS_ELECTIONS.map(({ code, communes }) => ({ params: { departement: code }, props: { communes } }))
export const GET: APIRoute = ({ props }) => new Response(JSON.stringify(props.communes), { headers: { 'content-type': 'application/json' } })
