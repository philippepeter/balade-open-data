import { AmbientLight, Color, DirectionalLight, MeshPhongMaterial, PerspectiveCamera, Raycaster, Scene, Vector2, WebGLRenderer, type Object3D } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import ThreeGlobe from 'three-globe'

type Forme = GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon, { name: string }> & { pays?: string }

export interface Aspect {
  /** 0 : non disponible, puis 1 à 5. */
  classe: number
  choisi: boolean
  titre: string
  detail: string
}

export interface Globe {
  element: HTMLElement
  afficher(aspect: (f: Forme) => Aspect): void
  detruire(): void
}

const couleur = (nom: string) => getComputedStyle(document.documentElement).getPropertyValue(nom).trim()

export function creerGlobe(element: HTMLElement, formes: Forme[], auClic: (pays: string) => void): Globe {
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches
  const rendu = new WebGLRenderer({ antialias: true, alpha: true })
  rendu.setPixelRatio(Math.min(devicePixelRatio, 2))
  element.append(rendu.domElement)
  rendu.domElement.setAttribute('role', 'img')
  rendu.domElement.setAttribute('aria-label', 'Globe terrestre en relief. Les mêmes valeurs sont dans le classement.')
  const bulle = document.createElement('div')
  bulle.className = 'infobulle'
  bulle.hidden = true
  element.append(bulle)

  let aspect: (f: Forme) => Aspect = () => ({ classe: 0, choisi: false, titre: '', detail: '' })
  const matiere = new MeshPhongMaterial({ shininess: 6 })
  const globe = new ThreeGlobe({ animateIn: false })
    .globeMaterial(matiere)
    .showAtmosphere(true)
    .atmosphereAltitude(0.13)
    .polygonsTransitionDuration(calme ? 0 : 900)
    .polygonCapCurvatureResolution(4)

  const scene = new Scene()
  scene.add(globe, new AmbientLight(0xffffff, 2.4))
  const camera = new PerspectiveCamera(42, 1, 1, 2000)
  const soleil = new DirectionalLight(0xffffff, 1.4)
  soleil.position.set(-120, 160, 200)
  camera.add(soleil)
  scene.add(camera)
  const { x, y, z } = globe.getCoords(38, 8, 2.1)
  camera.position.set(x, y, z)

  const commandes = new OrbitControls(camera, rendu.domElement)
  commandes.enablePan = false
  // Un glissement vertical au doigt fait défiler la page, un glissement horizontal tourne le globe.
  rendu.domElement.style.touchAction = 'pan-y'
  commandes.enableDamping = !calme
  commandes.minDistance = 160
  commandes.maxDistance = 420
  commandes.enableZoom = false
  commandes.autoRotate = !calme
  commandes.autoRotateSpeed = 0.5
  commandes.addEventListener('start', () => (commandes.autoRotate = false))

  const taille = new ResizeObserver(() => {
    const { clientWidth: l, clientHeight: h } = element
    if (!l || !h) return
    rendu.setSize(l, h)
    camera.aspect = l / h
    camera.updateProjectionMatrix()
  })
  taille.observe(element)

  const rayon = new Raycaster()
  function viser(e: PointerEvent): Forme | undefined {
    const cadre = rendu.domElement.getBoundingClientRect()
    rayon.setFromCamera(new Vector2((2 * (e.clientX - cadre.left)) / cadre.width - 1, 1 - (2 * (e.clientY - cadre.top)) / cadre.height), camera)
    const touche = rayon.intersectObject(globe, true).find((t) => (t.object as { isMesh?: boolean }).isMesh)
    let o: Object3D | null | undefined = touche?.object
    while (o) {
      const { __globeObjType: type, __data: donnee } = o as Object3D & { __globeObjType?: string; __data?: { data?: Forme } }
      if (type === 'polygon') return donnee?.data
      o = o.parent
    }
    return undefined
  }

  let appui: { x: number; y: number } | null = null
  const montrer = (e: PointerEvent) => {
    const f = viser(e)
    bulle.hidden = !f
    if (!f) return
    const a = aspect(f)
    const titre = document.createElement('strong')
    titre.textContent = a.detail
    bulle.replaceChildren(titre, a.titre)
    const cadre = element.getBoundingClientRect()
    bulle.style.left = `${Math.max(90, Math.min(cadre.width - 90, e.clientX - cadre.left))}px`
    bulle.style.top = `${e.clientY - cadre.top}px`
  }
  rendu.domElement.addEventListener('pointermove', (e) => { if (!appui) montrer(e) })
  rendu.domElement.addEventListener('pointerleave', () => (bulle.hidden = true))
  rendu.domElement.addEventListener('pointerdown', (e) => (appui = { x: e.clientX, y: e.clientY }))
  rendu.domElement.addEventListener('pointercancel', () => (appui = null))
  rendu.domElement.addEventListener('pointerup', (e) => {
    // Un glissement fait tourner le globe, ce n'est pas un clic.
    const clic = appui && Math.hypot(e.clientX - appui.x, e.clientY - appui.y) < 6
    appui = null
    if (!clic) return
    montrer(e)
    const f = viser(e)
    if (f?.pays) auClic(f.pays)
  })

  function habiller() {
    matiere.color = new Color(couleur('--mer'))
    globe.atmosphereColor(couleur('--foret-trait'))
    const teintes = ['--sans-donnee', '--seq-1', '--seq-2', '--seq-3', '--seq-4', '--seq-5'].map(couleur)
    const [rouge, bord] = [couleur('--rouge'), couleur('--surface')]
    globe
      .polygonCapColor((f) => teintes[aspect(f as Forme).classe]!)
      .polygonSideColor((f) => (aspect(f as Forme).choisi ? rouge : teintes[aspect(f as Forme).classe]!))
      .polygonStrokeColor((f) => (aspect(f as Forme).choisi ? rouge : bord))
      .polygonAltitude((f) => 0.006 + 0.016 * aspect(f as Forme).classe)
  }
  const sombre = matchMedia('(prefers-color-scheme: dark)')
  sombre.addEventListener('change', habiller)

  rendu.setAnimationLoop(() => {
    commandes.update()
    rendu.render(scene, camera)
  })

  return {
    element,
    afficher(nouvel) {
      aspect = nouvel
      habiller()
      if (!globe.polygonsData().length) globe.polygonGeoJsonGeometry((f) => (f as Forme).geometry as never).polygonsData(formes)
    },
    detruire() {
      rendu.setAnimationLoop(null)
      sombre.removeEventListener('change', habiller)
      taille.disconnect()
      commandes.dispose()
      globe._destructor?.()
      rendu.dispose()
      rendu.forceContextLoss()
      element.remove()
    },
  }
}
