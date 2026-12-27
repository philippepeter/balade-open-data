for (const bouton of document.querySelectorAll<HTMLButtonElement>('[data-copier]')) {
  const nom = bouton.textContent
  bouton.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(location.href)
      bouton.textContent = 'Lien copié'
    } catch {
      bouton.textContent = "Copie refusée : utilisez la barre d'adresse"
    }
    setTimeout(() => (bouton.textContent = nom), 2500)
  })
}
