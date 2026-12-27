import { tirer } from '../comparaison.ts'

for (const bouton of document.querySelectorAll<HTMLElement>('[data-surprise]')) {
  bouton.addEventListener('click', () => {
    const { surprise, actuel, base } = bouton.dataset
    location.href = `${base}${tirer(JSON.parse(surprise!) as string[], actuel)}/`
  })
}
