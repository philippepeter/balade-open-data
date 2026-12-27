import { AmbientLight, BoxGeometry, Color, DirectionalLight, InstancedMesh, MeshLambertMaterial, Object3D, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from 'three'
import { camera as placer, RELIEF, VUE } from '../profondeur.ts'
import type { Donnees } from './profondeur.ts'

export interface Relief {
  /** Faux si le visiteur a réduit les animations. */
  animable: boolean
  choisir(rangee: number, annee: number): void
  /** Arrête ou reprend le balancement ; rend vrai s'il est en marche. */
  basculer(): boolean
  detruire(): void
}

const ENTREE = 2200
/** Au-delà, les noms des pays passeraient derrière les barres. */
const [ANGLE_MIN, ANGLE_MAX] = [-1.15, 0.3]
const BALANCEMENT = 0.18
const couleur = (nom: string) => new Color(getComputedStyle(document.documentElement).getPropertyValue(nom).trim())

export function creerRelief(zone: HTMLElement, toile: HTMLCanvasElement, contexte: WebGL2RenderingContext, { annees, rangees, reperes }: Donnees, auChoix: (rangee: number, annee: number) => void): Relief {
  const animable = !matchMedia('(prefers-reduced-motion: reduce)').matches
  const { largeur, profondeur, hauteur, serre, fin } = RELIEF
  const [colonnes, lignes] = [annees.length, rangees.length]
  const [pasX, pasZ] = [largeur / colonnes, profondeur / lignes]
  const x = (c: number) => (c + 0.5) * pasX - largeur / 2
  const z = (l: number) => (l + 0.5) * pasZ - profondeur / 2
  const max = Math.max(...rangees.flatMap((r) => r.valeurs))
  const france = rangees.findIndex((r) => r.code === 'FRA')

  const rendu = new WebGLRenderer({ canvas: toile, context: contexte, antialias: true, alpha: true })
  rendu.setPixelRatio(Math.min(devicePixelRatio, 2))
  zone.append(toile)
  const scene = new Scene()
  const soleil = new DirectionalLight(0xffffff, 2.1)
  soleil.position.set(-3, 6, 5)
  const camera = new PerspectiveCamera(VUE.focale, 1, 0.1, 100)
  const boite = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
  const matiere = new MeshLambertMaterial()
  const barres = new InstancedMesh(boite, matiere, lignes * colonnes)
  scene.add(new AmbientLight(0xffffff, 1.7), soleil, barres)

  const place = new Object3D()
  /** Les barres sortent du sol, les plus anciennes d'abord. */
  function pousser(t: number) {
    rangees.forEach(({ valeurs }, l) => valeurs.forEach((v, c) => {
      const part = Math.min(1, Math.max(0, t * 1.9 - 0.9 * ((0.7 * c) / colonnes + (0.3 * l) / lignes)))
      place.position.set(x(c), 0, z(l))
      place.scale.set(pasX * serre, Math.max(0.004, ((hauteur * v) / max) * (1 - (1 - part) ** 3)), pasZ * fin)
      place.updateMatrix()
      barres.setMatrixAt(l * colonnes + c, place.matrix)
    }))
    barres.instanceMatrix.needsUpdate = true
    barres.computeBoundingSphere()
  }

  let choisi: [number, number] = [france, colonnes - 1]
  function peindre() {
    const [plan, vert, rouge, bleu, encre] = ['--plan', '--foret-trait', '--rouge', '--eau', '--encre'].map(couleur) as [Color, Color, Color, Color, Color]
    for (let l = 0; l < lignes; l++) for (let c = 0; c < colonnes; c++) {
      const teinte = l === choisi[0] && c === choisi[1] ? encre : l === france ? rouge : l === choisi[0] ? bleu : plan.clone().lerp(vert, 0.45 + (0.45 * c) / colonnes)
      barres.setColorAt(l * colonnes + c, teinte)
    }
    barres.instanceColor!.needsUpdate = true
    demander()
  }

  const noms: { element: HTMLElement; point: Vector3; cale: string }[] = []
  function nommer(texte: string, point: Vector3, cale: string, classe = '') {
    const element = document.createElement('span')
    element.className = `nom ${classe}`
    element.textContent = texte
    zone.append(element)
    noms.push({ element, point, cale })
  }
  rangees.forEach((r, l) => nommer(r.nom, new Vector3(-largeur / 2 - 0.12, 0, z(l)), '-100%', l === france ? 'france' : reperes.includes(r.code) ? '' : 'large'))
  annees.forEach((a, c) => { if (a % 10 === 0) nommer(String(a), new Vector3(x(c), 0, profondeur / 2 + 0.3), '-50%') })

  let [cadreL, cadreH] = [1, 1]
  let [angle, vise] = [VUE.angle, VUE.angle]
  let mouvement = animable
  let survol = false
  let tire: { x: number; y: number; vise: number; loin: boolean } | null = null
  let visible = true
  let image = 0
  let [avant, temps, debut] = [0, 0, 0]
  let sorti = false

  /** Une image de plus, sauf s'il n'y a rien à voir. */
  function demander() {
    if (!image && visible) image = requestAnimationFrame(dessiner)
  }
  function dessiner(t: number) {
    image = 0
    const dt = Math.min(50, t - avant) / 1000
    avant = t
    debut ||= t
    if (!sorti) {
      const avance = animable ? Math.min(1, (t - debut) / ENTREE) : 1
      pousser(avance)
      sorti = avance === 1
    }
    const bouge = mouvement && !survol && !tire
    if (bouge) temps += dt
    angle += (vise - angle) * (animable ? 1 - Math.exp(-8 * dt) : 1)
    if (Math.abs(vise - angle) < 0.0005) angle = vise
    const distance = Math.max(VUE.distance, 22.5 / camera.aspect)
    camera.position.set(...placer({ ...VUE, angle: angle + BALANCEMENT * Math.sin(temps * 0.35), distance }))
    camera.lookAt(0, VUE.vise, 0)
    rendu.render(scene, camera)
    const point = new Vector3()
    for (const n of noms) {
      point.copy(n.point).project(camera)
      n.element.style.transform = `translate(${(((point.x + 1) * cadreL) / 2).toFixed(1)}px, ${(((1 - point.y) * cadreH) / 2).toFixed(1)}px) translate(${n.cale}, -50%)`
    }
    if (bouge || !sorti || angle !== vise) demander()
  }

  const taille = new ResizeObserver(() => {
    cadreL = zone.clientWidth
    cadreH = zone.clientHeight
    if (!cadreL || !cadreH) return
    rendu.setSize(cadreL, cadreH)
    camera.aspect = cadreL / cadreH
    camera.updateProjectionMatrix()
    // Redessiner tout de suite : changer la taille efface la toile.
    cancelAnimationFrame(image)
    dessiner(performance.now())
  })
  taille.observe(zone)
  const vue = new IntersectionObserver(([e]) => {
    visible = e!.isIntersecting
    demander()
  })
  vue.observe(zone)

  const rayon = new Raycaster()
  function toucher(e: PointerEvent) {
    const cadre = toile.getBoundingClientRect()
    rayon.setFromCamera(new Vector2((2 * (e.clientX - cadre.left)) / cadre.width - 1, 1 - (2 * (e.clientY - cadre.top)) / cadre.height), camera)
    const n = rayon.intersectObject(barres)[0]?.instanceId
    if (n !== undefined) auChoix(Math.floor(n / colonnes), n % colonnes)
  }
  toile.addEventListener('pointerdown', (e) => {
    toile.setPointerCapture(e.pointerId)
    tire = { x: e.clientX, y: e.clientY, vise, loin: false }
  })
  toile.addEventListener('pointermove', (e) => {
    if (tire) {
      tire.loin ||= Math.hypot(e.clientX - tire.x, e.clientY - tire.y) >= 6
      if (tire.loin) vise = Math.max(ANGLE_MIN, Math.min(ANGLE_MAX, tire.vise - (e.clientX - tire.x) * 0.008))
      demander()
    } else if (e.pointerType === 'mouse') {
      survol = true
      toucher(e)
    }
  })
  toile.addEventListener('pointerup', (e) => {
    // Un glissement fait tourner le relief, ce n'est pas un choix.
    if (tire && !tire.loin) toucher(e)
    tire = null
    demander()
  })
  toile.addEventListener('pointercancel', () => { tire = null; demander() })
  toile.addEventListener('pointerleave', () => { survol = false; demander() })

  const sombre = matchMedia('(prefers-color-scheme: dark)')
  sombre.addEventListener('change', peindre)
  pousser(animable ? 0 : 1)
  peindre()

  return {
    animable,
    choisir(l, c) {
      choisi = [l, c]
      peindre()
    },
    basculer() {
      mouvement = !mouvement
      demander()
      return mouvement
    },
    detruire() {
      visible = false
      cancelAnimationFrame(image)
      taille.disconnect()
      vue.disconnect()
      sombre.removeEventListener('change', peindre)
      for (const n of noms) n.element.remove()
      boite.dispose()
      matiere.dispose()
      barres.dispose()
      rendu.dispose()
      toile.remove()
    },
  }
}
