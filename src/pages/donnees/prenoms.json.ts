import type { APIRoute } from 'astro'
import prenoms from '../../../data/documents/prenoms.json'

export const GET: APIRoute = () => new Response(JSON.stringify(prenoms), { headers: { 'content-type': 'application/json' } })
