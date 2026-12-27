import { defineConfig } from 'astro/config'

export default defineConfig({
  site: process.env.SITE || undefined,
  base: process.env.BASE || '/',
  trailingSlash: 'always',
  devToolbar: { enabled: false },
})
