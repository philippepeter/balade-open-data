import type { APIRoute } from 'astro'
import { INDICATEURS } from '../../../donnees.ts'

export const getStaticPaths = () => INDICATEURS.map((i) => ({ params: { id: i.id }, props: { i } }))
export const GET: APIRoute = ({ props }) => new Response(JSON.stringify(props.i), { headers: { 'content-type': 'application/json' } })
