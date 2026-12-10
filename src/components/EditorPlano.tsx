import { useEffect, useMemo, useRef, useState } from 'react'
import type { Cabina, Config, Pais, Soporte, Tramo } from '../types'
import { alturasDeConfig, anchosPanelFabrica, anchosPilastra, anchosPuerta, COSTILLA_MINIMA_CM, COSTILLA_TOLERANCIA_CM, esVariacionPanel, familiaDelFrente, ICONO_MR, medidasDeFrente, PIEZA_PIDE_COSTILLA_CM, puertasPosibles, tipologia } from '../catalog'
import { anchoAccesibleDe, anchoTotal, anchoTrasArrastre, arrancaElCuartoPmr, CIERRE_MR_MINIMO_CM, esEspacioLibre, frenteAccesible, minimoDe, nuevaCabina, piezasParaAncho, type PlanDeAncho, profundidadAccesible, puertaSugerida, snap, cierraConMingitorio, ladosDeCabina, lugaresDe, mamparaEn } from '../modulacion'
import { anchosPilastraEn, medidaCercana, PILASTRA_MINIMA_CM, pilastrasDePunta, PUERTA_ACCESIBLE_MIN } from '../modulador'
import { Grupo, Item, Menu, Raya } from './Menu'
import {
  anchoDeOrinal, cajaDelPlano, centroPilastra, cuartoPmr, ESPESOR_MURO, esMingitorio, marcosDe, profundidadDeDivisor,
  profundidadDeTramo,
  profundidadDelLugar, pt, SOBRA_MURO_CM,
  type Marco,
} from '../geometria'
import { ALTO_ORINAL_CM, ALTO_REGADERA_CM, ALTO_WC_CM, ORINAL, REGADERA, WC } from '../assets/sanitarios'
import { descargasDe, escalaDeTramo, hayCentros } from '../descargas'
import { anchoDeSoporte, cabeLaPilastra, haySandwich, soporteDe, soportesDe } from '../modulacion'
import { claveDivisor, claveFrente, clavePilastra, clavePuerta, claveSoporte, noSeFabrica } from '../sinFabricar'

/**
 * La zona invisible para agarrar una pilastra, EN PÍXELES DE PANTALLA.
 *
 * Antes se medía en centímetros de plano, y eso es justo lo que no funciona:
 * en un baño chico sobraba y en uno de doce metros la misma medida quedaba en
 * ocho píxeles, imposible de acertar. Pedida en píxeles, la zona resulta igual
 * de cómoda en cualquier plano.
 *
 * 30 × 44 es lo que recomienda cualquier guía de interfaz para algo que se
 * arrastra con el dedo o con el mouse.
 */
/** el gris de una pieza que no se fabrica, y el de su contorno */
const APAGADO = '#c9d3dd'
const APAGADO_LINEA = '#d8e0e8'

const AGARRE_ANCHO_PX = 30
const AGARRE_ALTO_PX = 44
/**
 * Lo más ancha que puede ser la zona, en proporción a lo que hay hasta la
 * pilastra vecina. Sin esto, en una tira de cabinas angostas las zonas se
 * pisan entre ellas y se termina agarrando la que no es.
 */
const AGARRE_MAX_VECINA = 0.9

/**
 * Lo más delgada que se dibuja una pieza, en píxeles. El grueso de verdad son
 * 1,27 cm, que a la escala del plano no llega ni a un píxel; antes el piso era
 * de 3 y las piezas se veían mucho más gordas de lo que son.
 */
/** a 45° abierta, la punta de la hoja cae a este factor del ancho en cada eje */
const ABIERTA_45 = Math.SQRT1_2
const MIN_PIEZA_PX = 1.5

export function formatear(cm: number, unidad: 'cm' | 'in'): string {
  if (unidad === 'cm') return `${Number.isInteger(cm) ? cm : cm.toFixed(1)}`
  const pulg = cm / 2.54
  const entero = Math.floor(pulg)
  const frac = Math.round((pulg - entero) * 16)
  if (frac === 0) return `${entero}″`
  if (frac === 16) return `${entero + 1}″`
  const g = (a: number, b: number): number => (b === 0 ? a : g(b, a % b))
  const d = g(frac, 16)
  return `${entero} ${frac / d}/${16 / d}″`
}

interface Props {
  tramos: Tramo[]
  config: Config
  /** dónde se fabrica: define qué medidas de puerta existen */
  pais: Pais
  unidad: 'cm' | 'in'
  verInodoros: boolean
  verCotas: boolean
  seleccion: string | null
  onSeleccion: (id: string | null) => void
  onCabinas: (tramoId: string, cabinas: Cabina[]) => void
  /** al arrastrar una pilastra: se elige su medida y el resto se reacomoda */
  onPilastra: (tramoId: string, indice: number, anchoCm: number) => void
  /**
   * varias pilastras a la vez.
   *
   * Hace falta para que escribir el ancho de una cabina dé EXACTAMENTE ese
   * número: la cabina es la puerta más lo que le toca de las pilastras de los
   * dos lados, así que a veces no hay una sola medida que cuadre y sí hay una
   * pareja. Mandarlas de a una no sirve: cada una vuelve a modular y deshace
   * la anterior.
   */
  /**
   * al arrastrar un MINGITORIO: cambia el ancho del orinal que tiene a la
   * izquierda, que es la única medida libre de esa parte de la tira
   */
  onOrinal: (tramoId: string, indice: number, cuerpoCm: number) => void
  /** al elegir una medida de puerta: manda la puerta y las pilastras se adaptan */
  onPuerta: (tramoId: string, indice: number, anchoPuertaCm: number) => void
  /**
   * Se quitó o se puso la PUERTA de un lugar. No es un cambio de dibujo: sin
   * puerta el lugar deja de ser cabina y pasa a ser espacio libre, así que la
   * tira se vuelve a modular.
   */
  onTipoPuerta: (tramoId: string, indice: number, tipo: 'puerta' | 'ninguna') => void
  /** se le escribió la medida a un ESPACIO LIBRE: queda clavada y modulan las pilastras */
  onAnchoLibre: (tramoId: string, indice: number, anchoCm: number) => void
  /**
   * Se le escribió el ancho a una CABINA. Llega resuelto en piezas: qué
   * pilastras mover y, si hace falta, con qué puerta, más si se pudo dar la
   * medida exacta.
   */
  onAnchoCabina: (tramoId: string, indice: number, plan: PlanDeAncho) => void
  /**
   * al arrastrar la pilastra del divisor del CUARTO PMR, la que cierra contra
   * el muro del fondo: se elige su medida y el PANEL del divisor se estira con
   * lo que quede
   */
  onPilastraPmr: (anchoCm: number) => void
  /**
   * Cambiar una de las dos pilastras del frente de la cabina accesible. Con
   * `null` vuelven a salir de la modulación.
   */
  onLateralMr: (cual: 'lateral' | 'cierre', anchoCm: number | null) => void
  /** cambiar con qué se refuerza una pilastra de punta grande */
  onSoporte: (tramoId: string, frontera: number, tipo: Soporte) => void
  /**
   * Las piezas que NO se fabrican: ya están puestas en la obra. Se dibujan
   * más claras y sin su medida. Las claves las arma `src/sinFabricar.ts`.
   */
  sinFabricar: string[]
  /** marcar o desmarcar una pieza como «no se fabrica» */
  onSinFabricar: (clave: string) => void

}

type MenuEstado =
  | { tipo: 'cabina'; tramoId: string; indice: number; x: number; y: number }
  | { tipo: 'panel'; tramoId: string; indice: number; x: number; y: number }
  // el índice de una pilastra es el de su FRONTERA: de 0 a la cantidad de cabinas
  | { tipo: 'pilastra'; tramoId: string; indice: number; x: number; y: number }
  // las dos pilastras del frente de la cabina accesible, que no son de la tira
  | { tipo: 'lateralMr'; cual: 'lateral' | 'cierre'; x: number; y: number }
  // el refuerzo de una pilastra de punta grande: costilla, refuerzo o sándwich
  | { tipo: 'soporte'; tramoId: string; indice: number; x: number; y: number }
  | null

export default function EditorPlano({
  tramos,
  config,
  pais,
  unidad,
  verInodoros,
  verCotas,
  seleccion,
  onSeleccion,
  onCabinas,
  onPilastra,
  onPuerta,
  onTipoPuerta,
  onAnchoLibre,
  onAnchoCabina,
  onPilastraPmr,
  onLateralMr,
  onSoporte,
  sinFabricar,
  onSinFabricar,
  onOrinal,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  /**
   * Cuántos píxeles de pantalla mide el plano. Hace falta para que la zona de
   * agarre de las pilastras sea siempre del mismo tamaño para la mano, sin
   * importar si el claro son tres metros o doce.
   */
  const [anchoPx, setAnchoPx] = useState(0)
  /**
   * Qué pieza tiene el puntero encima.
   *
   * Las zonas de agarre son invisibles y más grandes que la pieza, así que sin
   * esto no hay forma de saber si se le está apuntando a la pilastra correcta
   * hasta que ya se movió. Iluminarla antes de tocarla es la diferencia entre
   * apuntar y adivinar.
   */
  const [sobre, setSobre] = useState<string | null>(null)
  const [menu, setMenu] = useState<MenuEstado>(null)

  /**
   * Esa posición no se fabrica. La pieza se dibuja en gris claro y se queda
   * sin cota: es la manera en que Modumex marca en el plano lo que ya está
   * puesto y solo se reutiliza (Dayanna, 10-dic-2026).
   */
  const apagada = (clave: string) => noSeFabrica(sinFabricar, clave)
  const [arrastrando, setArrastrando] = useState<string | null>(null)
  // lo que se está escribiendo en una cota: se aplica al salir del campo o con
  // Enter, no en cada tecla, para no remodular a media medida
  const [cotaEnCurso, setCotaEnCurso] = useState<{ clave: string; texto: string } | null>(null)
  const arrastre = useRef<{
    tramoId: string
    indice: number
    x0: number
    y0: number
    ax: number
    ay: number
    cabinas: Cabina[]
    escala: number
    /**
     * Cuánto medían la pilastra y el orinal CUANDO SE AGARRÓ la pieza.
     *
     * Son el ancla de todo el arrastre y por eso se guardan acá. Leerlos del
     * tramo en cada movimiento —que es como estaba— hace que el recorrido del
     * puntero se sume sobre un valor que ya cambió: con mover un pelo la
     * pilastra salta de 24 a 30, en el siguiente evento el mismo recorrido se
     * suma sobre 30 y se va a 35, y así hasta el tope del catálogo, donde se
     * queda clavada porque ya no hay medida más grande. Es exactamente lo que
     * se siente: *"o se desplaza demasiado o nada, como si se quedara pegado"*
     * (Dayanna, 18-nov-2026). La pilastra nunca tuvo el problema porque su
     * arrastre sí guarda `ancho0`.
     */
    pilastra0: number
    orinal0: number
  } | null>(null)
  const arrastrePil = useRef<{
    tramoId: string
    indice: number
    x0: number
    y0: number
    ax: number
    ay: number
    escala: number
    ancho0: number
    extremo: boolean
  } | null>(null)

  const prof = config.profundidadCm
  const marcos = useMemo(() => marcosDe(tramos, config.muroAbajo === true), [tramos, config.muroAbajo])
  /** en esquina, nicho y U los muros de fondo de cada tramo ya forman el ángulo:
   *  dibujar además los laterales metería una pared en medio del baño */
  const conEsquina = tipologia(config.tipologia).esquinaCompartida
  /** grueso con el que se dibujan panel y pilastra: sale del espesor del material */
  const grueso = Math.max(config.espesorMm / 10, 0.3)

  /**
   * La cabina accesible llega más hondo que las demás: hay que encuadrarla.
   *
   * En las "variación panel" además hay que dejar lugar para el barrido de su
   * puerta, que abre hacia el pasillo y se pasa del frente: sin esto la hoja
   * quedaba cortada por el borde del recorte.
   */
  const profPmr = config.tipologia === 'PMR'
    ? profundidadDelLugar(config)
    : esVariacionPanel(config.tipologia)
      ? profundidadAccesible(config) + (config.puertaAccesibleCm ?? 100) * Math.SQRT1_2
      : 0
  /**
   * El margen tiene que dar para la cota grande del claro, que se escribe 64 cm
   * por encima del muro de fondo. Con 62 quedaba justo afuera del recorte y el
   * número salía cortado por arriba.
   */
  // El plano se estira con la ventana, así que hay que volver a medirlo: la
  // zona de agarre se calcula con esta medida.
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const medir = () => setAnchoPx(svg.getBoundingClientRect().width)
    medir()
    if (typeof ResizeObserver === 'undefined') return
    const obs = new ResizeObserver(medir)
    obs.observe(svg)
    return () => obs.disconnect()
  }, [])

  // La cadena de los centros de carga va por FUERA de la del claro, así que
  // cuando está el margen tiene que dar para las dos.
  const conDescargas = config.usaCentrosCarga === true && tramos.some(hayCentros)
  const caja = useMemo(
    () => cajaDelPlano(tramos, marcos, prof, conDescargas ? 122 : 92, profPmr),
    [tramos, marcos, prof, profPmr, conDescargas],
  )

  function empezarArrastre(e: React.PointerEvent, tramo: Tramo, indice: number, m: Marco) {
    e.stopPropagation()
    const svg = svgRef.current
    if (!svg) return
    const r = svg.getBoundingClientRect()
    const escala = r.width / caja.w // px por cm
    // el ancho LIBRE del orinal que tiene a la izquierda, por si lo que se
    // agarró es un mingitorio: es la misma cuenta que hace el movimiento
    const nCab = tramo.cabinas.length
    const pil = (k: number) => tramo.pilastras?.[k] ?? config.anchoPilastraCm
    const cab = tramo.cabinas[indice]
    const ladoIzq = indice === 0 ? pil(0) : pil(indice) / 2
    const ladoDer = indice === nCab - 1 ? pil(nCab) : pil(indice + 1) / 2
    arrastre.current = {
      tramoId: tramo.id,
      indice,
      x0: e.clientX,
      y0: e.clientY,
      ax: m.ax,
      ay: m.ay,
      cabinas: tramo.cabinas,
      escala,
      pilastra0: tramo.pilastras?.[indice + 1] ?? config.anchoPilastraCm,
      orinal0: cab ? cab.anchoCm - ladoIzq - ladoDer : 0,
    }
    arrastroPanel.current = false
    setArrastrando(`${tramo.id}:${indice}`)
    try {
      (e.target as Element).setPointerCapture(e.pointerId)
    } catch {
      /* sin captura el arrastre sigue funcionando mientras el puntero esté sobre el plano */
    }
  }

  /**
   * Si el último apretón sobre una pilastra la movió de verdad.
   *
   * Con clic izquierdo se arrastra, pero un clic SIN mover tiene que abrir el
   * menú de medidas, igual que en las pilastras del frente de la accesible. Sin
   * esta bandera el menú se abría también al soltar un arrastre.
   */
  const arrastroPil = useRef(false)

  /**
   * Lo mismo para el PANEL divisor y el mingitorio.
   *
   * El panel solo se podía tocar con clic derecho: con el izquierdo o lo
   * arrastrabas o no pasaba nada. Era la mitad del "arrastrar es complicado",
   * porque la pieza mide un centímetro de espesor y acertarle moviendo es
   * justo lo difícil. Ahora un clic SIN mover abre el menú de medidas, igual
   * que en la pilastra.
   */
  const arrastroPanel = useRef(false)

  /**
   * Arrastre de la pilastra del divisor del cuarto PMR.
   *
   * Va a lo HONDO, no a lo largo de la tira, así que el desplazamiento se mide
   * contra el eje de profundidad del marco. Tirando hacia el frente se agranda;
   * lo que cambie se lo lleva el panel del divisor, que es la pieza que se
   * estira.
   */
  const arrastrePmr = useRef<{
    x0: number
    y0: number
    px: number
    py: number
    escala: number
    ancho0: number
    /** el fondo del lugar y la puerta del cuarto: con ellos se sabe qué panel queda */
    fondo: number
    puerta: number
  } | null>(null)

  function empezarArrastrePmr(e: React.PointerEvent, m: Marco, ancho0: number, fondo: number, puerta: number) {
    e.stopPropagation()
    const svg = svgRef.current
    if (!svg) return
    const r = svg.getBoundingClientRect()
    arrastrePmr.current = {
      x0: e.clientX, y0: e.clientY, px: m.px, py: m.py, escala: r.width / caja.w, ancho0, fondo, puerta,
    }
    setArrastrando('pmr')
    try {
      (e.target as Element).setPointerCapture(e.pointerId)
    } catch {
      /* sin captura el arrastre sigue mientras el puntero esté sobre el plano */
    }
  }

  /** arrastre de una pilastra: cambia SU medida y el resto se reacomoda solo */
  function empezarArrastrePilastra(
    e: React.PointerEvent,
    tramo: Tramo,
    indice: number,
    m: Marco,
    ancho0: number,
    extremo: boolean,
  ) {
    e.stopPropagation()
    const svg = svgRef.current
    if (!svg) return
    const r = svg.getBoundingClientRect()
    arrastrePil.current = {
      tramoId: tramo.id,
      indice,
      x0: e.clientX,
      y0: e.clientY,
      ax: m.ax,
      ay: m.ay,
      escala: r.width / caja.w,
      ancho0,
      extremo,
    }
    arrastroPil.current = false
    setArrastrando(`pil:${tramo.id}:${indice}`)
    try {
      (e.target as Element).setPointerCapture(e.pointerId)
    } catch {
      /* sin captura el arrastre sigue mientras el puntero esté sobre el plano */
    }
  }

  function moviendo(e: React.PointerEvent) {
    // Si se soltó el botón fuera del plano, el arrastre puede quedar colgado y
    // tragarse todo lo que se intente mover después. Sin botón no hay arrastre.
    if (e.buttons === 0 && (arrastre.current || arrastrePil.current || arrastrePmr.current)) {
      arrastre.current = null
      arrastrePil.current = null
      arrastrePmr.current = null
      setArrastrando(null)
      return
    }
    const q = arrastrePmr.current
    if (q) {
      if (!Number.isFinite(q.escala) || q.escala <= 0) return
      const dx = (e.clientX - q.x0) / q.escala
      const dy = (e.clientY - q.y0) / q.escala
      // la pilastra está contra el muro del fondo: tirando hacia el frente crece
      const deseado = q.ancho0 - (dx * q.px + dy * q.py)
      // El panel del divisor es lo que queda del fondo, y tiene que ser una
      // medida que se fabrique: con el fondo en 255 y la puerta en 90, una
      // pilastra de 12 pediría un panel de 153 y no existe, solo el de 150. Así
      // que las medidas que se ofrecen son SOLO las que dejan un panel de ficha.
      const deFicha = anchosPanelFabrica(config.modelo, alturasDeConfig(config).panel, pais)
      const calzan = anchosPilastra(config.modelo).filter((p) =>
        deFicha.includes(Math.round((q.fondo - q.puerta - p) * 10) / 10),
      )
      const elegida = medidaCercana(calzan.length ? calzan : anchosPilastra(config.modelo), Math.max(0, deseado))
      if (elegida !== (config.pilastraPmrCm ?? q.ancho0)) onPilastraPmr(elegida)
      return
    }
    const p = arrastrePil.current
    if (p) {
      if (!Number.isFinite(p.escala) || p.escala <= 0) return
      const dx = (e.clientX - p.x0) / p.escala
      const dy = (e.clientY - p.y0) / p.escala
      // arrastrar hacia afuera engorda la pilastra por los dos lados
      const recorrido = dx * p.ax + dy * p.ay
      // A mano se puede llegar a CUALQUIER pilastra del catálogo en los extremos.
      // El buscador automático sigue prefiriendo las delgadas —que es lo normal
      // contra un muro—, pero hay planos que cierran con una ancha de relleno,
      // como los 55 del extremo derecho de algunos baños ya fabricados.
      // las especiales del modelo se pueden poner en cualquier posición: se
      // dieron de alta a mano justo para casos que el catálogo no resuelve
      // Pasado el tope de pilastra —120 cm— no hay pieza que ponga, así que
      // entran los PANELES: son el relleno de frente cuando el claro se pasa.
      // Como abajo de 120 las pilastras están mucho más juntas, arrastrar de a
      // poco sigue cayendo en pilastra; solo estirando de verdad llega a panel.
      if (Math.abs(recorrido * 2) > 0.5) arrastroPil.current = true
      const opciones = [
        ...anchosPilastraEn(p.extremo, config.modelo, p.ancho0),
        ...medidasDeFrente(config.modelo, alturasDeConfig(config).panel, pais).filter((m) => m.familia === 'PN').map((m) => m.anchoCm),
      ]
      onPilastra(p.tramoId, p.indice, anchoTrasArrastre(p.ancho0, recorrido, 2, opciones))
      return
    }
    const a = arrastre.current
    if (!a) return
    // sin ancho en pantalla la escala sale 0 y el desplazamiento quedaría en NaN
    if (!Number.isFinite(a.escala) || a.escala <= 0) return
    const dx = (e.clientX - a.x0) / a.escala
    const dy = (e.clientY - a.y0) / a.escala
    const deltaCm = dx * a.ax + dy * a.ay
    if (!Number.isFinite(deltaCm)) return
    if (Math.abs(deltaCm) > 0.5) arrastroPanel.current = true
    // El panel va siempre centrado en su pilastra, así que arrastrarlo es
    // cambiar la MEDIDA de esa pilastra: se elige la de catálogo más cercana y
    // el buscador reacomoda el resto sin tocar las puertas.
    const t = tramoPorId(a.tramoId)
    if (!t) return

    // Un MINGITORIO no es una pilastra: no tiene medidas de catálogo que elegir.
    // Arrastrarlo cambia el ancho del orinal que tiene a la izquierda, que es la
    // única medida libre de esa parte de la tira.
    const izq = t.cabinas[a.indice]
    const der = t.cabinas[a.indice + 1]
    const arrastraMingitorio =
      izq?.tipo === 'orinal' && (der?.tipo === 'orinal' || (der === undefined && !t.muroFin))
    // Siempre contra la medida de ARRANQUE, nunca contra la de ahora: el
    // recorrido del puntero ya lleva adentro todo lo que se movió desde que se
    // agarró la pieza. Sumarlo sobre el valor actual lo cuenta dos veces y la
    // pieza se dispara hasta el tope del catálogo.
    if (arrastraMingitorio) {
      onOrinal(a.tramoId, a.indice, anchoTrasArrastre(a.orinal0, deltaCm, 1))
      return
    }

    const actual = t.pilastras?.[a.indice + 1] ?? config.anchoPilastraCm
    // el panel mueve la pilastra CENTRAL que tiene a la derecha: mismo mínimo
    const elegida = anchoTrasArrastre(a.pilastra0, deltaCm, 2, anchosPilastraEn(false, config.modelo, a.pilastra0))
    if (elegida !== actual) onPilastra(a.tramoId, a.indice + 1, elegida)
  }

  function terminarArrastre(e: React.PointerEvent) {
    if (arrastre.current) {
      try { (e.target as Element).releasePointerCapture(e.pointerId) } catch { /* ya liberado */ }
    }
    arrastre.current = null
    arrastrePil.current = null
    arrastrePmr.current = null
    setArrastrando(null)
  }

  const tramoPorId = (id: string) => tramos.find((t) => t.id === id)

  function cambiarCabina(tramoId: string, indice: number, cambio: Partial<Cabina>) {
    const t = tramoPorId(tramoId)
    if (!t) return
    onCabinas(tramoId, t.cabinas.map((c, i) => (i === indice ? { ...c, ...cambio } : c)))
  }

  function cambiarPuerta(tramoId: string, indice: number, cambio: Partial<Cabina['puerta']>) {
    const t = tramoPorId(tramoId)
    if (!t) return
    onCabinas(tramoId, t.cabinas.map((c, i) => (i === indice ? { ...c, puerta: { ...c.puerta, ...cambio } } : c)))
  }

  /**
   * El vendedor escribió el ancho que quiere para una cabina. El ancho no es
   * una pieza: es la puerta más lo que le toca de las pilastras de cada lado,
   * así que para darle ESE número hay que mover piezas.
   *
   * Se mueven las tres que forman la cabina —la pilastra de cada lado, punta
   * incluida, y la puerta—, siempre con medidas de catálogo y tocando lo menos
   * posible. El resto de la tira se reacomoda después para cerrar el claro.
   */
  function pedirAncho(tramoId: string, indice: number, texto: string) {
    const t = tramoPorId(tramoId)
    const cab = t?.cabinas[indice]
    if (!t || !cab) return
    const pedido = Number(String(texto).replace(',', '.'))
    if (!Number.isFinite(pedido) || pedido <= 0) return

    // En un ESPACIO LIBRE lo que se escribe es el hueco mismo, no una cabina:
    // queda clavado y son las pilastras las que se mueven para cerrar el claro.
    if (esEspacioLibre(cab)) {
      onAnchoLibre(tramoId, indice, snap(pedido))
      return
    }

    // Un ORINAL tampoco es una cabina: no tiene puerta que mover, y lo que se
    // guarda de él es el ESPACIO entre mamparas, no el ancho del lugar. La
    // cota de arriba sí mide el lugar entero, así que de lo escrito se
    // descuenta lo que se lleva de las piezas de al lado y el resto es el
    // orinal. Sin esto la cota no hacía nada: el reparto de las cabinas tomaba
    // el ancho del lugar como si fuera la puerta, y por más que se escribiera
    // nunca daba el número pedido.
    if (cab.tipo === 'orinal') {
      const { izq, der } = ladosDeCabina(
        lugaresDe(t.cabinas),
        (k) => t.pilastras?.[k] ?? config.anchoPilastraCm,
        indice,
        arrancaElCuartoPmr(t, config),
      )
      onOrinal(tramoId, indice, snap(pedido - izq - der))
      return
    }

    const n = t.cabinas.length
    const anchoPil = (j: number) => t.pilastras?.[j] ?? config.anchoPilastraCm
    // La cuenta vive en modulación: es la que decide la medida de la cabina y
    // tiene que dar igual acá que en las pruebas.
    const internas = anchosPilastraEn(false, config.modelo)
    const plan = piezasParaAncho(
      t,
      indice,
      pedido,
      {
        // la pilastra de punta sale de su grupo: contra pared no tiene mínimo,
        // una esquina al aire sí
        pilastra: (k) =>
          k === 0 ? pilastrasDePunta(t.muroInicio)
            : k === n ? pilastrasDePunta(t.muroFin)
              : internas,
        // la puerta se mueve de último y solo si no hay otra forma de dar la
        // medida; en un orinal o en un lugar sin puerta no hay nada que mover
        puertas:
          cab.tipo === 'normal' && cab.puerta.tipo === 'puerta'
            ? anchosPuerta(pais, config.modelo)
            : [],
      },
      anchoPil,
      arrancaElCuartoPmr(t, config),
    )
    if (plan) onAnchoCabina(tramoId, indice, plan)
  }
  function centrarPanel(tramoId: string, indice: number) {
    const t = tramoPorId(tramoId)
    if (!t) return
    const izq = t.cabinas[indice]
    const der = t.cabinas[indice + 1]
    if (!izq || !der) return
    // el panel siempre va centrado en su pilastra: centrar es repartir el claro
    // parejo entre las dos cabinas, dándole a la pilastra la medida que cuadre
    const media = medidaCercana(anchosPilastraEn(false, config.modelo), (izq.anchoCm + der.anchoCm) / 2 - izq.puerta.anchoCm)
    onPilastra(tramoId, indice + 1, media)
  }

  function agregarCabina(tramoId: string, indice: number) {
    const t = tramoPorId(tramoId)
    if (!t) return
    const vecina = t.cabinas[indice]
    const nuevoAncho = snap(vecina.anchoCm / 2)
    if (nuevoAncho < minimoDe(vecina)) return
    const copia = [...t.cabinas]
    copia[indice] = { ...vecina, anchoCm: nuevoAncho, puerta: { ...vecina.puerta, anchoCm: puertaSugerida(nuevoAncho) } }
    copia.splice(indice + 1, 0, nuevaCabina(snap(vecina.anchoCm - nuevoAncho), 'normal', config.profundidadCm))
    onCabinas(tramoId, copia)
  }

  function quitarCabina(tramoId: string, indice: number) {
    const t = tramoPorId(tramoId)
    if (!t || t.cabinas.length <= 1) return
    const fuera = t.cabinas[indice]
    const copia = t.cabinas.filter((_, i) => i !== indice)
    const destino = Math.min(indice, copia.length - 1)
    copia[destino] = { ...copia[destino], anchoCm: snap(copia[destino].anchoCm + fuera.anchoCm) }
    copia[destino].puerta = { ...copia[destino].puerta, anchoCm: puertaSugerida(copia[destino].anchoCm) }
    onCabinas(tramoId, copia)
  }

  /**
   * Cuántos centímetros de plano mide un píxel de pantalla. Con esto las zonas
   * de agarre se piden en píxeles y quedan igual de cómodas en cualquier plano.
   */
  // Hasta que el observador mide, se supone un plano de mil píxeles: sin esto
  // las zonas de agarre quedarían en cero en el primer dibujo y por un instante
  // no se podría agarrar nada.
  const cmPorPx = caja.w / (anchoPx > 0 ? anchoPx : 1000)
  /** ancho de la zona para agarrar un PANEL, en cm de plano */
  const anchoAgarre = Math.max(14, AGARRE_ANCHO_PX * cmPorPx)

  const unidadTxt = unidad === 'cm' ? ' cm' : ''

  return (
    <>
      <svg
        ref={svgRef}
        viewBox={`${caja.x} ${caja.y} ${caja.w} ${caja.h}`}
        style={{ width: '100%', maxWidth: 1180, height: 'auto', touchAction: 'none' }}
        onPointerMove={moviendo}
        onPointerUp={terminarArrastre}
        onPointerCancel={terminarArrastre}
        onClick={() => onSeleccion(null)}
        onContextMenu={(e) => e.preventDefault()}
      >
        <defs>
          <pattern id="hatch" width={7} height={7} patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
            <line x1={0} y1={0} x2={0} y2={7} stroke="#8b98a8" strokeWidth={1.6} />
          </pattern>
        </defs>

        {tramos.map((tramo, ti) => {
          const m = marcos[ti]
          if (!m) return null
          const largo = anchoTotal(tramo.cabinas)
          // La cota grande es el CLARO del proyecto, un dato que no se mueve. No se
          // saca de la suma de las piezas: una tira que calza exacto mide un poco más
          // que el claro crudo, porque cada puerta traslapa sobre sus pilastras.
          const claro = tramo.claroCm && tramo.claroCm > 0 ? tramo.claroCm : largo
          // un tramo de puros orinales se dibuja con el fondo de la mampara, no con el de la cabina
          const prof = profundidadDeTramo(tramo, config.profundidadCm)
          // el cuarto accesible: se dibuja hasta el fondo del LUGAR, no de la cabina
          const cuarto = cuartoPmr(tramo, config)
          const profIni = cuarto && cuarto.indice === 0 ? cuarto.profCm : prof
          const horizontal = Math.abs(m.ax) === 1
          const acum: number[] = []
          let u = 0
          for (const c of tramo.cabinas) { acum.push(u); u += c.anchoCm }

          // El muro de fondo sobresale un poco de las piezas por los dos lados,
          // para que no termine al ras del último panel o pilastra.
          const muroA = pt(m, -SOBRA_MURO_CM, -ESPESOR_MURO)
          const muroB = pt(m, largo + SOBRA_MURO_CM, 0)

          // Los centros de carga: dónde cae de verdad cada inodoro. Con ellos el
          // sanitario se dibuja EN la descarga y no en el centro de su cabina,
          // que es lo que deja ver si va a quedar montado sobre una pieza.
          // Con el área modulada por centros de carga el inodoro se dibuja EN su
          // descarga —que es donde va a quedar— y el plano lleva el eje de cada una
          // más la cadena de cotas que las ubica contra los muros. Sin la opción no
          // se pregunta ni se dibuja nada de esto.
          const descargas = config.usaCentrosCarga === true ? descargasDe(tramo, config) : []
          const ejeDeCabina = new Map(descargas.map((d) => [d.indice, d.uCm]))
          const anotarDescargas = descargas

          return (
            <g key={tramo.id}>
              {/* muro de fondo */}
              <rect
                x={Math.min(muroA.x, muroB.x)}
                y={Math.min(muroA.y, muroB.y)}
                width={horizontal ? Math.abs(muroB.x - muroA.x) : ESPESOR_MURO}
                height={horizontal ? ESPESOR_MURO : Math.abs(muroB.y - muroA.y)}
                fill="url(#hatch)"
                stroke="#5c6a7a"
                strokeWidth={1.2}
              />

              {/* muros laterales del tramo */}
              {tramo.muroInicio && !conEsquina && (() => {
                const a = pt(m, -ESPESOR_MURO, -ESPESOR_MURO)
                const b = pt(m, 0, profIni + SOBRA_MURO_CM)
                return (
                  <rect
                    x={Math.min(a.x, b.x)} y={Math.min(a.y, b.y)}
                    width={horizontal ? ESPESOR_MURO : profIni + ESPESOR_MURO + SOBRA_MURO_CM}
                    height={horizontal ? profIni + ESPESOR_MURO + SOBRA_MURO_CM : ESPESOR_MURO}
                    fill="url(#hatch)" stroke="#5c6a7a" strokeWidth={1.2}
                  />
                )
              })()}
              {tramo.muroFin && !conEsquina && (() => {
                const a = pt(m, largo, -ESPESOR_MURO)
                const b = pt(m, largo + ESPESOR_MURO, prof + SOBRA_MURO_CM)
                return (
                  <rect
                    x={Math.min(a.x, b.x)} y={Math.min(a.y, b.y)}
                    width={horizontal ? ESPESOR_MURO : prof + ESPESOR_MURO + SOBRA_MURO_CM}
                    height={horizontal ? prof + ESPESOR_MURO + SOBRA_MURO_CM : ESPESOR_MURO}
                    fill="url(#hatch)" stroke="#5c6a7a" strokeWidth={1.2}
                  />
                )
              })()}

              {tramo.cabinas.map((cab, i) => {
                const u0 = acum[i]
                const u1 = u0 + cab.anchoCm
                const esq = pt(m, u0, 0)
                const esq2 = pt(m, u1, prof)
                const selecta = seleccion === cab.id

                // piso de la cabina: sirve de zona de clic
                const pisoX = Math.min(esq.x, esq2.x)
                const pisoY = Math.min(esq.y, esq2.y)
                const pisoW = Math.abs(esq2.x - esq.x)
                const pisoH = Math.abs(esq2.y - esq.y)

                // La puerta cuelga de la PILASTRA, no del límite de la cabina: el
                // límite cae en el centro de la pilastra, así que hay que correrse
                // hasta su cara. Las de los extremos van enteras dentro de su cabina.
                const anchoPil = (j: number) => tramo.pilastras?.[j] ?? config.anchoPilastraCm
                // la puerta cuelga de la CARA de la pilastra: con la lateral que cierra
                // la tira hay que tomarla entera, o el pivote cae dentro de la pieza
                const { izq: caraIzq, der: caraDer } = ladosDeCabina(lugaresDe(tramo.cabinas), anchoPil, i, arrancaElCuartoPmr(tramo, config))

                // pivote de la puerta y hoja
                const pivU = cab.puerta.mano === 'der' ? u1 - caraDer : u0 + caraIzq
                const dir = cab.puerta.mano === 'der' ? -1 : 1
                const hoja = cab.puerta.anchoCm
                const pivote = pt(m, pivU, prof)
                const abre = cab.puerta.apertura === 'afuera' ? prof + hoja * ABIERTA_45 : prof - hoja * ABIERTA_45
                const extremo = pt(m, pivU + dir * hoja * ABIERTA_45, abre)
                const centro = pt(m, (u0 + u1) / 2, prof * 0.42)
                // la cota de la puerta va en horizontal, centrada en el vano
                const cotaPuerta = pt(m, (u0 + caraIzq + (u1 - caraDer)) / 2, prof)

                return (
                  <g key={cab.id}>
                    <rect
                      x={pisoX} y={pisoY} width={pisoW} height={pisoH}
                      fill={selecta ? 'rgba(46,111,217,.12)' : 'transparent'}
                      stroke={selecta ? '#2e6fd9' : 'transparent'}
                      strokeWidth={1.6}
                      style={{ cursor: 'pointer' }}
                      onClick={(e) => { e.stopPropagation(); onSeleccion(cab.id) }}
                      onContextMenu={(e) => {
                        e.preventDefault(); e.stopPropagation()
                        onSeleccion(cab.id)
                        setMenu({ tipo: 'cabina', tramoId: tramo.id, indice: i, x: e.clientX, y: e.clientY })
                      }}
                    />

                    {/* cota de la puerta: horizontal, centrada en el vano entre pilastras */}
                    {verCotas && (cab.puerta.tipo !== 'ninguna' || esEspacioLibre(cab)) && cuarto?.indice !== i && (
                      <text
                        x={cotaPuerta.x} y={cotaPuerta.y + (horizontal ? 26 : 0)}
                        textAnchor="middle" fontSize={14} fill="#8fa2bb" pointerEvents="none"
                      >
                        {formatear(
                          esEspacioLibre(cab)
                            ? Math.round((cab.anchoCm - caraIzq - caraDer) * 10) / 10
                            : cab.puerta.anchoCm,
                          unidad,
                        )}
                      </text>
                    )}

                    {/* La medida del ORINAL, que no es la de su cabina: la cabina se lleva
                        además media pilastra de cada lado. Sin esto parecía que la app no
                        respetaba el ancho pedido. */}
                    {verCotas && cab.tipo === 'orinal' && (
                      <text
                        x={cotaPuerta.x} y={cotaPuerta.y + (horizontal ? 26 : 0)}
                        textAnchor="middle" fontSize={14} fill="#8fa2bb" pointerEvents="none"
                      >
                        {formatear(anchoDeOrinal(tramo, i, config.anchoPilastraCm), unidad)}
                      </text>
                    )}

                    {/* sanitario: el dibujo real del catálogo, con el fluxómetro contra el muro */}
                    {verInodoros && cab.tipo !== 'vacia' && !esEspacioLibre(cab) && (() => {
                      const dibujo = cab.tipo === 'orinal' ? ORINAL : cab.tipo === 'regadera' ? REGADERA : WC
                      const alto = cab.tipo === 'orinal' ? ALTO_ORINAL_CM : cab.tipo === 'regadera' ? ALTO_REGADERA_CM : ALTO_WC_CM
                      const ancho = (alto * dibujo.ancho) / dibujo.alto
                      // el sanitario se apoya contra el muro, centrado en su cabina.
                      // En el cuarto del Tipo C se entra por el COSTADO, así que el
                      // inodoro gira: se apoya contra el muro de afuera y mira hacia la
                      // puerta del divisor. En las "variación panel" se entra por el
                      // FRENTE, como en cualquier cabina, y entonces NO gira.
                      const enCuarto = cuarto?.indice === i && cuarto.entrada === 'costado'
                      // en la descarga si se sabe dónde está; si no, centrado
                      const uSan = ejeDeCabina.get(i) ?? (u0 + u1) / 2
                      const esquina = enCuarto
                        ? pt(m, u0 + 6, cuarto.profCm / 2)
                        : pt(m, uSan, 6)
                      const giro = (Math.atan2(m.py, m.px) * 180) / Math.PI - 90 + (enCuarto ? -90 : 0)
                      return (
                        <image
                          href={dibujo.src}
                          x={esquina.x - ancho / 2}
                          y={esquina.y}
                          width={ancho}
                          height={alto}
                          pointerEvents="none"
                          transform={`rotate(${giro} ${esquina.x} ${esquina.y})`}
                        />
                      )
                    })()}
                    {cab.tipo === 'accesible' && (() => {
                      // en el cuarto el símbolo va abajo, para no caer sobre el inodoro girado
                      const enCuartoDeCostado = cuarto?.indice === i && cuarto.entrada === 'costado'
                      const s = enCuartoDeCostado ? pt(m, (u0 + u1) / 2, cuarto!.profCm * 0.86) : centro
                      return (
                      <text
                        x={s.x} y={enCuartoDeCostado ? s.y : s.y + prof * 0.26} textAnchor="middle"
                        fontSize={26} fill="#8b98a8" pointerEvents="none"
                      >♿</text>
                      )
                    })()}


                    {/* puerta: hoja abierta a 45° más el arco de barrido */}
                    {cab.puerta.tipo !== 'ninguna' && cuarto?.indice !== i && (() => {
                      const cerrada = pt(m, pivU + dir * hoja, prof)
                      const sinHacer = apagada(clavePuerta(tramo.id, i))
                      return (
                        <g
                          style={{ cursor: 'context-menu' }}
                          onContextMenu={(e) => {
                            e.preventDefault(); e.stopPropagation()
                            onSeleccion(cab.id)
                            setMenu({ tipo: 'cabina', tramoId: tramo.id, indice: i, x: e.clientX, y: e.clientY })
                          }}
                        >
                          <path
                            // el barrido del arco se da vuelta con el plano: con la pared abajo el
                            // eje vertical está espejado y con la bandera fija el arco salía al revés
                            d={`M ${cerrada.x} ${cerrada.y} A ${hoja} ${hoja} 0 0 ${config.muroAbajo === true ? 0 : 1} ${extremo.x} ${extremo.y}`}
                            fill="none"
                            stroke={sinHacer ? APAGADO_LINEA : '#8fa3c4'}
                            strokeWidth={1.4}
                            strokeDasharray="7 5"
                          />
                          <line
                            x1={pivote.x} y1={pivote.y} x2={extremo.x} y2={extremo.y}
                            stroke={sinHacer ? APAGADO : '#2a4c8f'}
                            strokeWidth={2.6}
                            strokeLinecap="round"
                          />
                          <circle cx={pivote.x} cy={pivote.y} r={2.6} fill={sinHacer ? APAGADO : '#2a4c8f'} />
                        </g>
                      )
                    })()}

                    {/* panel divisor a la derecha: esto es lo que se arrastra.
                        En el cuarto accesible ese panel ES el divisor, que va aparte y
                        en piezas: acá se deja solo la zona de agarre, sin la pieza, para
                        no tapar el hueco de la puerta del cuarto. */}
                    {i < tramo.cabinas.length - 1 && (() => {
                      // entre dos orinales el divisor es una mampara, con su propio fondo
                      const profDiv = profundidadDeDivisor(tramo, i, prof, mamparaEn(tramo, config, i)?.anchoCm)
                      const a = pt(m, u1 - grueso / 2, 0)
                      const b = pt(m, u1 + grueso / 2, profDiv)
                      const clavePanel = `${tramo.id}:${i}`
                      const activo = arrastrando === clavePanel || sobre === clavePanel
                      const sinHacer = apagada(claveDivisor(tramo.id, i))
                      return (
                        <g>
                          {cuarto?.indice !== i && (
                            <rect
                              x={Math.min(a.x, b.x)} y={Math.min(a.y, b.y)}
                              width={Math.max(Math.abs(b.x - a.x), MIN_PIEZA_PX)} height={Math.max(Math.abs(b.y - a.y), MIN_PIEZA_PX)}
                              fill={activo ? '#2e6fd9' : sinHacer ? APAGADO : '#22303f'}
                            />
                          )}
                          {/* La zona de agarre, más ancha que la pieza. Se pide en
                              PÍXELES: el panel se dibuja con el espesor del material
                              —poco más de un centímetro— y en un plano grande eso no
                              llega ni a dos píxeles. */}
                          <rect
                            x={horizontal ? Math.min(a.x, b.x) - anchoAgarre / 2 : Math.min(a.x, b.x)}
                            y={horizontal ? Math.min(a.y, b.y) : Math.min(a.y, b.y) - anchoAgarre / 2}
                            width={horizontal ? anchoAgarre : Math.abs(b.x - a.x)}
                            height={horizontal ? Math.abs(b.y - a.y) : anchoAgarre}
                            fill="transparent"
                            style={{ cursor: horizontal ? 'col-resize' : 'row-resize' }}
                            onPointerDown={(e) => empezarArrastre(e, tramo, i, m)}
                            onClick={(e) => {
                              if (arrastroPanel.current) return
                              e.preventDefault(); e.stopPropagation()
                              setMenu({ tipo: 'panel', tramoId: tramo.id, indice: i, x: e.clientX, y: e.clientY })
                            }}
                            onPointerEnter={() => setSobre(clavePanel)}
                            onPointerLeave={() => setSobre((x) => (x === clavePanel ? null : x))}
                            onContextMenu={(e) => {
                              e.preventDefault(); e.stopPropagation()
                              setMenu({ tipo: 'panel', tramoId: tramo.id, indice: i, x: e.clientX, y: e.clientY })
                            }}
                          >
                            <title>Panel divisor — tocalo para elegir la medida, o arrastralo</title>
                          </rect>
                          {activo && (() => {
                            // Mientras se arrastra, la medida que se está
                            // eligiendo, escrita al lado de la pieza. Las
                            // medidas son de catálogo y hay que cruzar media
                            // pieza para saltar a la siguiente: sin el número
                            // a la vista, ese tramo en el que todavía no saltó
                            // se siente como que el plano no responde.
                            const c = pt(m, u1, profDiv * 0.5)
                            const esMg = esMingitorio(tramo, i + 1)
                            const medida = esMg
                              ? anchoDeOrinal(tramo, i, config.anchoPilastraCm)
                              : (tramo.pilastras?.[i + 1] ?? config.anchoPilastraCm)
                            return (
                              <g pointerEvents="none">
                                <circle cx={(a.x + b.x) / 2} cy={(a.y + b.y) / 2} r={9} fill="#2e6fd9" opacity={0.28} />
                                <text
                                  x={c.x} y={c.y - 16} textAnchor="middle" fontSize={15}
                                  fontWeight={700} fill="#2e6fd9" stroke="#0e1319" strokeWidth={4}
                                  paintOrder="stroke"
                                >
                                  {esMg ? 'orinal ' : ''}{formatear(medida, unidad)}{unidadTxt}
                                </text>
                              </g>
                            )
                          })()}
                          {/* cota del panel: va en vertical, a lo largo de la pieza */}
                          {verCotas && !sinHacer && cuarto?.indice !== i && (() => {
                            const c = pt(m, u1, profDiv * 0.5)
                            return (
                              <text
                                x={c.x} y={c.y} textAnchor="middle" fontSize={14} fill="#7f8fa3"
                                pointerEvents="none"
                                transform={`rotate(${horizontal ? -90 : 0} ${c.x} ${c.y})`}
                              >
                                {formatear(profDiv, unidad)}
                              </text>
                            )
                          })()}
                        </g>
                      )
                    })()}

                    {/* extremos: panel de cierre cuando no hay muro, pilastra siempre */}
                    {i === 0 && !tramo.muroInicio && (() => {
                      const a = pt(m, -grueso / 2, 0)
                      const b = pt(m, grueso / 2, profIni)
                      const c = pt(m, 0, profIni * 0.5)
                      const sinHacer = apagada(claveDivisor(tramo.id, -1))
                      return (
                        <g pointerEvents="none">
                          <rect
                            x={Math.min(a.x, b.x)} y={Math.min(a.y, b.y)}
                            width={Math.max(Math.abs(b.x - a.x), MIN_PIEZA_PX)} height={Math.max(Math.abs(b.y - a.y), MIN_PIEZA_PX)}
                            fill={sinHacer ? APAGADO : '#22303f'}
                          />
                          {/* El panel que cierra el arranque también lleva su fondo.
                              Se dibujaba mudo: la cota la tenían solo los divisores
                              internos, y este puede medir distinto que ellos. */}
                          {verCotas && !sinHacer && (
                            <text
                              x={c.x} y={c.y} textAnchor="middle" fontSize={14} fill="#7f8fa3"
                              transform={`rotate(${horizontal ? -90 : 0} ${c.x} ${c.y})`}
                            >
                              {formatear(profIni, unidad)}
                            </text>
                          )}
                        </g>
                      )
                    })()}
                    {i === tramo.cabinas.length - 1 && !tramo.muroFin && (() => {
                      // si la tira termina en orinal, la pieza de cierre es un mingitorio
                      const profCierre = profundidadDeDivisor(tramo, i, prof, mamparaEn(tramo, config, i)?.anchoCm)
                      const a = pt(m, largo - grueso / 2, 0)
                      const b = pt(m, largo + grueso / 2, profCierre)
                      const cierraMingitorio = cierraConMingitorio(tramo)
                      const sinHacer = apagada(claveDivisor(tramo.id, i))
                      return (
                        <g>
                          <rect
                            x={Math.min(a.x, b.x)} y={Math.min(a.y, b.y)}
                            width={Math.max(Math.abs(b.x - a.x), MIN_PIEZA_PX)} height={Math.max(Math.abs(b.y - a.y), MIN_PIEZA_PX)}
                            fill={sinHacer ? APAGADO : '#22303f'} pointerEvents="none"
                          />
                          {cierraMingitorio && (
                            <rect
                              x={horizontal ? Math.min(a.x, b.x) - 6 : Math.min(a.x, b.x)}
                              y={horizontal ? Math.min(a.y, b.y) : Math.min(a.y, b.y) - 6}
                              width={horizontal ? 14 : Math.abs(b.x - a.x)}
                              height={horizontal ? Math.abs(b.y - a.y) : 14}
                              fill="transparent"
                              style={{ cursor: horizontal ? 'col-resize' : 'row-resize' }}
                              onPointerDown={(e) => empezarArrastre(e, tramo, i, m)}
                            >
                              <title>Mingitorio de cierre — arrastra para cambiar el ancho del orinal</title>
                            </rect>
                          )}
                          {/* La pieza de cierre también lleva su fondo, sea mampara de
                              mingitorio o panel. Se dibujaba muda: la cota la tenían
                              solo los divisores internos, y esta puede medir distinto
                              que ellos. */}
                          {verCotas && !sinHacer && (() => {
                            const c = pt(m, largo, profCierre * 0.5)
                            return (
                              <text
                                x={c.x} y={c.y} textAnchor="middle" fontSize={14} fill="#7f8fa3"
                                pointerEvents="none"
                                transform={`rotate(${horizontal ? -90 : 0} ${c.x} ${c.y})`}
                              >
                                {formatear(profCierre, unidad)}
                              </text>
                            )
                          })()}
                        </g>
                      )
                    })()}

                    {/* cota de la cabina */}
                    {verCotas && (() => {
                      const c = pt(m, (u0 + u1) / 2, -ESPESOR_MURO - 22)
                      const ini = pt(m, u0, -ESPESOR_MURO - 14)
                      const fin = pt(m, u1, -ESPESOR_MURO - 14)
                      const rot = horizontal ? 0 : m.ay > 0 ? 90 : -90
                      return (
                        <g pointerEvents="none">
                          <line x1={ini.x} y1={ini.y} x2={fin.x} y2={fin.y} stroke="#4a5a72" strokeWidth={1} />
                          <line x1={ini.x} y1={ini.y - 4} x2={ini.x} y2={ini.y + 4} stroke="#4a5a72" strokeWidth={1} transform={horizontal ? undefined : `rotate(90 ${ini.x} ${ini.y})`} />
                          <line x1={fin.x} y1={fin.y - 4} x2={fin.x} y2={fin.y + 4} stroke="#4a5a72" strokeWidth={1} transform={horizontal ? undefined : `rotate(90 ${fin.x} ${fin.y})`} />
                          {/* la cota se escribe: al cambiarla se busca la pilastra que deje
                              la cabina de esa medida, sin tocar la puerta */}
                          <foreignObject x={c.x - 46} y={c.y - 20} width={92} height={26}
                            transform={rot ? `rotate(${rot} ${c.x} ${c.y})` : undefined}
                            pointerEvents="auto"
                          >
                            <input
                              className="cota-editable"
                              value={
                                cotaEnCurso?.clave === `${tramo.id}:${i}`
                                  ? cotaEnCurso.texto
                                  : formatear(cab.anchoCm, unidad)
                              }
                              style={{ fontWeight: selecta ? 700 : 400 }}
                              title="Ancho de la cabina: escribí la medida y dale Enter"
                              onFocus={() => onSeleccion(cab.id)}
                              onChange={(ev) => setCotaEnCurso({ clave: `${tramo.id}:${i}`, texto: ev.target.value })}
                              onBlur={() => {
                                if (cotaEnCurso?.clave === `${tramo.id}:${i}`) pedirAncho(tramo.id, i, cotaEnCurso.texto)
                                setCotaEnCurso(null)
                              }}
                              onKeyDown={(ev) => {
                                if (ev.key === 'Enter') ev.currentTarget.blur()
                                if (ev.key === 'Escape') { setCotaEnCurso(null); ev.currentTarget.blur() }
                              }}
                            />
                          </foreignObject>
                        </g>
                      )
                    })()}
                  </g>
                )
              })}

              {/* línea de frente y pilastras vistas en planta */}
              {tramo.cabinas.length > 0 && (() => {
                // la línea arranca DESPUÉS del cuarto accesible: adentro del cuarto
                // no hay frente de cabina
                const f0 = pt(m, cuarto ? cuarto.hastaCm : 0, prof)
                const f1 = pt(m, largo, prof)
                const cortes = [0, ...acum.slice(1), largo]
                return (
                  <g>
                    <line
                      x1={f0.x} y1={f0.y} x2={f1.x} y2={f1.y}
                      stroke="#9aa8b8" strokeWidth={1.2} strokeDasharray="10 7" pointerEvents="none"
                    />
                    {cortes.map((_u2, k) => {
                      // en las fronteras de mingitorio no hay pilastra que dibujar
                      if (esMingitorio(tramo, k)) return null
                      // La frontera de la cabina accesible PLANTADA vale 0: ahí no
                      // va pilastra de tira. Sin esto se dibujaba una del espesor
                      // del material y salía acotada como "0.3".
                      if ((tramo.pilastras?.[k] ?? -1) === 0) return null
                      // La pilastra se dibuja con SU ancho (el de la pieza, 10–85 cm según
                      // catálogo), no con el espesor del material: son cosas distintas y
                      // dibujarla de 1.27 cm la volvía invisible en planta.
                      const ancho = Math.max(tramo.pilastras?.[k] ?? config.anchoPilastraCm, grueso)
                      const centro = centroPilastra(tramo, cortes, k, ancho, cuartoPmr(tramo, config))
                      const a = pt(m, centro - ancho / 2, prof - grueso)
                      const b = pt(m, centro + ancho / 2, prof)
                      const extremo = k === 0 || k === cortes.length - 1
                      const clave = `pil:${tramo.id}:${k}`
                      const activa = arrastrando === clave || sobre === clave
                      // En planta la pilastra es una tira del grueso del material: en
                      // pantalla quedan 3 o 4 píxeles, imposibles de agarrar. Por eso
                      // encima va una zona de agarre invisible, mucho más alta.
                      // De píxeles a centímetros de plano, para que la zona mida lo
                      // mismo en la mano en cualquier escala. Y nunca más de lo que
                      // hay hasta la vecina, o se pisarían entre ellas.
                      const hastaVecina = Math.min(
                        k > 0 ? cortes[k] - cortes[k - 1] : Infinity,
                        k < cortes.length - 1 ? cortes[k + 1] - cortes[k] : Infinity,
                      )
                      const tope = Number.isFinite(hastaVecina) ? hastaVecina * AGARRE_MAX_VECINA : Infinity
                      const agarre = Math.min(Math.max(ancho, AGARRE_ANCHO_PX * cmPorPx), tope)
                      const altoAgarre = AGARRE_ALTO_PX * cmPorPx
                      const g0 = pt(m, centro - agarre / 2, prof - altoAgarre / 2)
                      const g1 = pt(m, centro + agarre / 2, prof + altoAgarre / 2)
                      const cursor = horizontal ? 'ew-resize' : 'ns-resize'
                      const sinHacer = apagada(clavePilastra(tramo.id, k))
                      return (
                        <g key={k}>
                          <rect
                            x={Math.min(a.x, b.x)} y={Math.min(a.y, b.y)}
                            width={Math.max(Math.abs(b.x - a.x), MIN_PIEZA_PX)} height={Math.max(Math.abs(b.y - a.y), MIN_PIEZA_PX)}
                            fill={activa ? '#2e6fd9' : sinHacer ? APAGADO : '#3c4e63'}
                            stroke={sinHacer ? APAGADO_LINEA : '#5f7590'} strokeWidth={0.5}
                            pointerEvents="none"
                          />
                          {/* la medida que se está eligiendo, a la vista mientras
                              se arrastra: el tooltip no se ve con el botón apretado */}
                          {arrastrando === clave && (() => {
                            const c = pt(m, centro, prof)
                            return (
                              <text
                                x={c.x} y={c.y + 26} textAnchor="middle" fontSize={15}
                                fontWeight={700} fill="#2e6fd9" stroke="#0e1319" strokeWidth={4}
                                paintOrder="stroke" pointerEvents="none"
                              >
                                {formatear(tramo.pilastras?.[k] ?? ancho, unidad)}{unidadTxt}
                              </text>
                            )
                          })()}
                          <rect
                            x={Math.min(g0.x, g1.x)} y={Math.min(g0.y, g1.y)}
                            width={Math.max(Math.abs(g1.x - g0.x), 8)} height={Math.max(Math.abs(g1.y - g0.y), 8)}
                            fill="transparent" pointerEvents="auto" style={{ cursor }}
                            onPointerDown={(e) => empezarArrastrePilastra(e, tramo, k, m, ancho, extremo)}
                            onClick={(e) => {
                              if (arrastroPil.current) return
                              e.preventDefault(); e.stopPropagation()
                              setMenu({ tipo: 'pilastra', tramoId: tramo.id, indice: k, x: e.clientX, y: e.clientY })
                            }}
                            onPointerEnter={() => setSobre(clave)}
                            onPointerLeave={() => setSobre((x) => (x === clave ? null : x))}
                            onContextMenu={(e) => {
                              e.preventDefault(); e.stopPropagation()
                              setMenu({ tipo: 'pilastra', tramoId: tramo.id, indice: k, x: e.clientX, y: e.clientY })
                            }}
                          >
                            <title>{`Pilastra ${ancho} cm — arrastrala, o tocala para elegir la medida`}</title>
                          </rect>
                          {verCotas && !sinHacer && (
                            <text
                              x={(a.x + b.x) / 2}
                              y={(a.y + b.y) / 2 + (horizontal ? 26 : 0)}
                              textAnchor="middle" fontSize={14} fill="#7f8fa3" pointerEvents="none"
                            >
                              {formatear(ancho, unidad)}
                            </text>
                          )}
                        </g>
                      )
                    })}
                  </g>
                )
              })()}

              {/* ------------------------------------------------------------
                  El refuerzo de las pilastras de punta grandes. Cada uno se ve
                  distinto, como en los planos de Modumex:

                    · COSTILLA → una pieza de canto de 19, perpendicular
                    · REFUERZO → una diagonal que va de la pilastra a la pared
                    · SÁNDWICH → una segunda pilastra de 24 con su herraje en T

                  Se toca y se cambia por cualquiera de los tres.
                  ------------------------------------------------------------ */}
              {soportesDe(tramo, config).map((s) => {
                const k = s.frontera
                const alFinal = k > 0
                const cortes = [0, ...acum.slice(1), largo]
                // La lateral del frente del cuarto accesible no está en la línea
                // de frente de la tira sino en la del cuarto, que es más honda, y
                // su cara libre es el borde de la pieza contra el muro.
                const piezaMr = s.enFrenteMr ? cuarto?.frente.find((x) => x.tipo === 'pilastra') : undefined
                const profS = piezaMr && cuarto ? cuarto.profCm : prof
                const centro = piezaMr
                  ? (piezaMr.desdeCm + piezaMr.hastaCm) / 2
                  : centroPilastra(tramo, cortes, k, s.pilastraCm, cuarto)
                // Las dos caras de la pilastra. El REFUERZO cruza la esquina
                // contra el muro; la COSTILLA va del lado de la PUERTA, unos
                // centímetros adentro del canto para dejarle sitio al herraje.
                const dentro = alFinal ? -1 : 1
                const caraMuro = centro - dentro * (s.pilastraCm / 2)
                const caraPuerta = centro + dentro * (s.pilastraCm / 2)
                const cara = caraPuerta - dentro * COSTILLA_TOLERANCIA_CM
                const largoPieza = anchoDeSoporte(s.tipo)
                const clave = `sop:${k}`
                const activo = sobre === clave
                const abrir = (e: React.MouseEvent) => {
                  e.preventDefault(); e.stopPropagation()
                  setMenu({ tipo: 'soporte', tramoId: tramo.id, indice: k, x: e.clientX, y: e.clientY })
                }

                // el refuerzo no es una pieza sino una diagonal de la pilastra al muro
                if (s.tipo === 'refuerzo') {
                  // Arranca EN el muro y baja hasta la pieza del frente, así que
                  // la diagonal queda dentro de la cabina. Antes apuntaba al
                  // revés y se dibujaba encima del muro, fuera del baño.
                  const a = pt(m, caraMuro, profS - 24)
                  const b = pt(m, caraMuro + dentro * 22, profS - grueso)
                  const medio = pt(m, caraMuro + dentro * 13, profS - 16)
                  return (
                    <g key={clave} style={{ cursor: 'pointer' }} onClick={abrir} onContextMenu={abrir}
                      onPointerEnter={() => setSobre(clave)}
                      onPointerLeave={() => setSobre((x) => (x === clave ? null : x))}
                    >
                      <title>{`Refuerzo de la pilastra de ${s.pilastraCm} cm — tocalo para cambiarlo`}</title>
                      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                        stroke={activo ? '#2e6fd9' : '#6f7f95'} strokeWidth={2.4} strokeLinecap="round" />
                      {verCotas && (
                        <text x={medio.x} y={medio.y} fontSize={12} fill="#7f8fa3" textAnchor="middle">REF</text>
                      )}
                    </g>
                  )
                }

                // la costilla y el sándwich SÍ son pieza: van de canto, metidas
                // hacia adentro de la cabina desde la cara de la pilastra
                const a = pt(m, cara, profS - largoPieza)
                const b = pt(m, cara - dentro * grueso, profS)
                const rotulo = pt(m, cara - dentro * 9, profS - largoPieza - 5)
                return (
                  <g key={clave} style={{ cursor: 'pointer' }} onClick={abrir} onContextMenu={abrir}
                    onPointerEnter={() => setSobre(clave)}
                    onPointerLeave={() => setSobre((x) => (x === clave ? null : x))}
                  >
                    <title>
                      {(s.tipo === 'costilla' ? 'Costilla' : 'Sándwich') + ' de ' + largoPieza +
                        ' cm en la pilastra de ' + s.pilastraCm + ' — tocalo para cambiarlo'}
                    </title>
                    <rect
                      x={Math.min(a.x, b.x)} y={Math.min(a.y, b.y)}
                      width={Math.max(Math.abs(b.x - a.x), MIN_PIEZA_PX)}
                      height={Math.max(Math.abs(b.y - a.y), MIN_PIEZA_PX)}
                      fill={activo ? '#2e6fd9' : '#3c4e63'} stroke="#5f7590" strokeWidth={0.5}
                    />
                    {/* el sándwich se amarra con herraje en T */}
                    {s.tipo === 'sandwich' && (() => {
                      const t1 = pt(m, cara - grueso, prof - largoPieza)
                      const t2 = pt(m, cara + grueso, prof - largoPieza)
                      return <line x1={t1.x} y1={t1.y} x2={t2.x} y2={t2.y} stroke="#2a4c8f" strokeWidth={2.6} />
                    })()}
                    {verCotas && (
                      <text x={rotulo.x} y={rotulo.y} fontSize={12} fill="#7f8fa3" textAnchor="middle">
                        {s.tipo === 'costilla' ? `CO ${largoPieza}` : `SW ${largoPieza}`}
                      </text>
                    )}
                  </g>
                )
              })}

              {/* ------------------------------------------------------------
                  Centros de carga: el eje de cada descarga y la cadena de cotas
                  que la ubica contra los muros, como viene en el plano del
                  arquitecto. Es lo que deja comparar la plomería con la tira.
                  ------------------------------------------------------------ */}
              {anotarDescargas.length > 0 && (() => {
                const esc = escalaDeTramo(tramo)
                const paradas = [0, ...anotarDescargas.map((d) => d.uCm), largo]
                const nivel = -ESPESOR_MURO - 74
                return (
                  <g pointerEvents="none">
                    {anotarDescargas.map((d) => {
                      const a = pt(m, d.uCm, -ESPESOR_MURO)
                      const b = pt(m, d.uCm, prof + 10)
                      return (
                        <line
                          key={`eje-${d.indice}`}
                          x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                          stroke={d.aviso ? '#c2452d' : '#8fa3c4'}
                          strokeWidth={1.2}
                          strokeDasharray="14 5 3 5"
                        />
                      )
                    })}
                    {paradas.slice(0, -1).map((u, k) => {
                      const v = paradas[k + 1]
                      if (v - u < 1) return null
                      const a = pt(m, u, nivel)
                      const b = pt(m, v, nivel)
                      const c = pt(m, (u + v) / 2, nivel - 8)
                      const rot = horizontal ? 0 : m.ay > 0 ? 90 : -90
                      return (
                        <g key={`cad-${k}`}>
                          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#6b7c94" strokeWidth={1} />
                          <line
                            x1={a.x} y1={a.y - 4} x2={a.x} y2={a.y + 4} stroke="#6b7c94" strokeWidth={1}
                            transform={horizontal ? undefined : `rotate(90 ${a.x} ${a.y})`}
                          />
                          <line
                            x1={b.x} y1={b.y - 4} x2={b.x} y2={b.y + 4} stroke="#6b7c94" strokeWidth={1}
                            transform={horizontal ? undefined : `rotate(90 ${b.x} ${b.y})`}
                          />
                          <text
                            x={c.x} y={c.y} textAnchor="middle" fontSize={13} fill="#6b7c94"
                            transform={rot ? `rotate(${rot} ${c.x} ${c.y})` : undefined}
                          >
                            {formatear(Math.round(((v - u) / esc) * 10) / 10, unidad)}
                          </text>
                        </g>
                      )
                    })}
                  </g>
                )
              })()}

              {/* ------------------------------------------------------------
                  El cuarto accesible. No es una cabina más ancha: llega hasta
                  el fondo del LUGAR y lo cierra un divisor modulado a lo largo
                  de esa profundidad, con la puerta del cuarto adentro. Por eso
                  el PMR se modula en las dos direcciones.
                  ------------------------------------------------------------ */}
              {cuarto && (() => {
                const alFin = cuarto.lado === 'fin'
                // El divisor separa el cuarto de la TIRA DE BANOS: va en su borde de
                // ADENTRO. Al invertir el area el cuarto se va a la otra punta y ese
                // borde es el otro; puesto siempre en hastaCm, el divisor y la puerta
                // quedaban dibujados encima del muro de la punta, fuera del recinto.
                const u = alFin ? cuarto.desdeCm : cuarto.hastaCm
                // la puerta del cuarto abre hacia el pasillo, donde esta la tira
                const haciaElPasillo = alFin ? -1 : 1
                const profC = cuarto.profCm
                // la pared opuesta del lugar: contra ella cierra el cuarto por el frente
                // El muro del fondo va desde el cuarto hasta la otra punta de la
                // tira. Con el área invertida el cuarto queda del otro lado, así
                // que el muro también: si no, quedaba dibujado solo debajo del
                // cuarto y el resto de la tira sin pared.
                const pa = pt(
                  m,
                  alFin ? -SOBRA_MURO_CM : cuarto.desdeCm - (tramo.muroInicio ? ESPESOR_MURO : 0),
                  profC,
                )
                const pb = pt(
                  m,
                  alFin ? cuarto.hastaCm + (tramo.muroFin ? ESPESOR_MURO : 0) : largo + SOBRA_MURO_CM,
                  profC + ESPESOR_MURO,
                )
                // la cota de la profundidad va por fuera del muro de arranque
                // la cota del fondo va por fuera del cuarto, del lado del muro
                const uCota = alFin
                  ? cuarto.hastaCm + ESPESOR_MURO + 24
                  : cuarto.desdeCm - ESPESOR_MURO - 24
                const c0 = pt(m, uCota, 0)
                const c1 = pt(m, uCota, profC)
                return (
                  // El grupo no atrapa el puntero: el divisor del cuarto cae justo
                  // encima de la primera pilastra de la tira y, si lo atrapa, esa
                  // pilastra deja de poder arrastrarse. Solo la pieza que SÍ se
                  // arrastra vuelve a prenderlo.
                  <g pointerEvents="none">
                    {/* El Tipo C cierra contra la pared del lugar. En las
                        "variación panel" el frente da al pasillo: ahí no va pared,
                        va la puerta. */}
                    {cuarto.entrada === 'costado' && (
                      <rect
                        x={Math.min(pa.x, pb.x)} y={Math.min(pa.y, pb.y)}
                        width={horizontal ? Math.abs(pb.x - pa.x) : ESPESOR_MURO}
                        height={horizontal ? ESPESOR_MURO : Math.abs(pb.y - pa.y)}
                        fill="url(#hatch)" stroke="#5c6a7a" strokeWidth={1.2}
                      />
                    )}

                    {/* ----------------------------------------------------------
                        El FRENTE de la cabina accesible, en las "variación panel".

                        Acá no se entra por el costado sino por el frente, así que
                        el frente no es pared: es pilastra lateral + frente +
                        puerta. La puerta cuelga del borde de la pieza del frente y
                        abre hacia afuera, como las de la hoja de LEEDER.
                        ---------------------------------------------------------- */}
                    {cuarto.entrada === 'frente' && cuarto.frente.map((pieza) => {
                      const largoPieza = pieza.hastaCm - pieza.desdeCm
                      const medio = pt(m, (pieza.desdeCm + pieza.hastaCm) / 2, profC)

                      if (pieza.tipo === 'puerta') {
                        // El gozne va del lado de la pieza del frente. Al invertir
                        // el área el panel le queda del otro lado, así que la hoja
                        // también se da vuelta.
                        //
                        // Abre a 45 grados DESDE SU PROPIO VANO, igual que las de
                        // las cabinas: antes se dibujaba el barrido desde el lado
                        // opuesto y quedaba abierta 135, mucho más de lo que abre.
                        const haciaIzq = cuarto.lado === 'inicio'
                        const pivU = haciaIzq ? pieza.desdeCm : pieza.hastaCm
                        /** del gozne hacia el otro extremo del vano: ahí está cerrada */
                        const dir = haciaIzq ? 1 : -1
                        const pivote = pt(m, pivU, profC)
                        const cerrada = pt(m, pivU + dir * largoPieza, profC)
                        const extremo = pt(
                          m,
                          pivU + dir * largoPieza * ABIERTA_45,
                          profC + largoPieza * ABIERTA_45,
                        )
                        return (
                          <g key="puerta-mr">
                            <path
                              d={`M ${cerrada.x} ${cerrada.y} A ${largoPieza} ${largoPieza} 0 0 ${dir < 0 ? 1 : 0} ${extremo.x} ${extremo.y}`}
                              fill="none" stroke="#8fa3c4" strokeWidth={1.4} strokeDasharray="7 5"
                            />
                            <line
                              x1={pivote.x} y1={pivote.y} x2={extremo.x} y2={extremo.y}
                              stroke="#2a4c8f" strokeWidth={2.6} strokeLinecap="round"
                            />
                            <circle cx={pivote.x} cy={pivote.y} r={2.6} fill="#2a4c8f" />
                            {verCotas && (
                              <text x={medio.x} y={medio.y - 10} textAnchor="middle" fontSize={14} fill="#8fa3c4">
                                {`PT ${formatear(largoPieza, unidad)}`}
                              </text>
                            )}
                          </g>
                        )
                      }

                      const a = pt(m, pieza.desdeCm, profC - grueso / 2)
                      const b = pt(m, pieza.hastaCm, profC + grueso / 2)
                      // Las dos pilastras del frente las elige la modulación, pero si
                      // no calzan se cambian acá mismo con clic derecho.
                      const cual = pieza.tipo === 'pilastra' ? 'lateral' : pieza.tipo === 'cierre' ? 'cierre' : null
                      // En planta estas piezas son una tira del grueso del material:
                      // en pantalla quedan tres o cuatro píxeles y no hay forma de
                      // pegarles. Encima va una zona invisible mucho más alta, igual
                      // que la de las pilastras de la tira.
                      const altoAgarreMr = AGARRE_ALTO_PX * cmPorPx
                      const anchoAgarreMr = Math.max(largoPieza, AGARRE_ANCHO_PX * cmPorPx)
                      const centroPieza = (pieza.desdeCm + pieza.hastaCm) / 2
                      const ga = pt(m, centroPieza - anchoAgarreMr / 2, profC - altoAgarreMr / 2)
                      const gb = pt(m, centroPieza + anchoAgarreMr / 2, profC + altoAgarreMr / 2)
                      return (
                        <g key={pieza.tipo}>
                          <rect
                            x={Math.min(a.x, b.x)} y={Math.min(a.y, b.y)}
                            width={Math.max(Math.abs(b.x - a.x), MIN_PIEZA_PX)}
                            height={Math.max(Math.abs(b.y - a.y), MIN_PIEZA_PX)}
                            fill={sobre === 'mr:' + pieza.tipo ? '#2e6fd9' : '#22303f'}
                            pointerEvents="none"
                          />
                          {cual && (
                            <rect
                              x={Math.min(ga.x, gb.x)} y={Math.min(ga.y, gb.y)}
                              width={Math.max(Math.abs(gb.x - ga.x), 8)}
                              height={Math.max(Math.abs(gb.y - ga.y), 8)}
                              fill="transparent" pointerEvents="auto"
                              style={{ cursor: 'context-menu' }}
                              onPointerEnter={() => setSobre('mr:' + pieza.tipo)}
                              onPointerLeave={() => setSobre((x) => (x === 'mr:' + pieza.tipo ? null : x))}
                              onContextMenu={(ev) => {
                                ev.preventDefault(); ev.stopPropagation()
                                setMenu({ tipo: 'lateralMr', cual, x: ev.clientX, y: ev.clientY })
                              }}
                              onClick={(ev) => {
                                ev.preventDefault(); ev.stopPropagation()
                                setMenu({ tipo: 'lateralMr', cual, x: ev.clientX, y: ev.clientY })
                              }}
                            >
                              <title>
                                {(cual === 'lateral' ? 'Pilastra lateral' : 'Pilastra de cierre') +
                                  ' de ' + largoPieza + ' cm — tocala para elegir la medida'}
                              </title>
                            </rect>
                          )}
                          {verCotas && (
                            // El frente es PL mientras entre en el catálogo de pilastras y PN de
                            // ahí para arriba: rotularlo siempre PN mentía en las accesibles
                            // angostas. Y las tres piezas van escalonadas, porque cuando son
                            // chicas los rótulos se montaban uno sobre otro.
                            <text
                              x={medio.x}
                              y={medio.y + (pieza.tipo === 'frente' ? 38 : 20)}
                              textAnchor="middle" fontSize={14} fill="#8fa3c4"
                            >
                              {`${pieza.tipo === 'frente' ? familiaDelFrente(largoPieza, config.modelo) : 'PL'} ${formatear(largoPieza, unidad)}`}
                            </text>
                          )}
                        </g>
                      )
                    })}

                    {cuarto.divisor.map((pieza) => {
                      const largoPieza = pieza.hastaCm - pieza.desdeCm
                      const a = pt(m, u - grueso / 2, pieza.desdeCm)
                      const b = pt(m, u + grueso / 2, pieza.hastaCm)
                      const medio = pt(m, u, (pieza.desdeCm + pieza.hastaCm) / 2)

                      if (pieza.tipo === 'puerta') {
                        // La puerta del cuarto abre hacia el pasillo, y cuelga de la
                        // PILASTRA del divisor, que va después de ella. Una puerta no se
                        // cuelga nunca de un panel: por eso el pivote es el extremo de
                        // la pilastra, no el del panel.
                        const pivote = pt(m, u, pieza.hastaCm)
                        const cerrada = pt(m, u, pieza.desdeCm)
                        const extremo = pt(m, u + haciaElPasillo * largoPieza * ABIERTA_45, pieza.hastaCm - largoPieza * ABIERTA_45)
                        return (
                          <g key={pieza.tipo}>
                            <path
                              d={`M ${cerrada.x} ${cerrada.y} A ${largoPieza} ${largoPieza} 0 0 0 ${extremo.x} ${extremo.y}`}
                              fill="none" stroke="#8fa3c4" strokeWidth={1.4} strokeDasharray="7 5"
                            />
                            <line
                              x1={pivote.x} y1={pivote.y} x2={extremo.x} y2={extremo.y}
                              stroke="#2a4c8f" strokeWidth={2.6} strokeLinecap="round"
                            />
                            <circle cx={pivote.x} cy={pivote.y} r={2.6} fill="#2a4c8f" />
                            {verCotas && (
                              <text
                                x={medio.x} y={medio.y} textAnchor="middle" fontSize={14} fill="#8fa3c4"
                                transform={`rotate(${horizontal ? -90 : 0} ${medio.x} ${medio.y})`}
                              >
                                {`PT ${formatear(largoPieza, unidad)}`}
                              </text>
                            )}
                          </g>
                        )
                      }

                      // La PILASTRA del divisor se agarra y se arrastra, igual
                      // que las de la tira: es la que se elige, y el panel de al
                      // lado se estira con lo que quede.
                      const seArrastra = pieza.tipo === 'pilastra'
                      return (
                        <g key={pieza.tipo} pointerEvents={seArrastra ? 'auto' : 'none'}>
                          <rect
                            x={Math.min(a.x, b.x)} y={Math.min(a.y, b.y)}
                            width={Math.max(Math.abs(b.x - a.x), MIN_PIEZA_PX)}
                            height={Math.max(Math.abs(b.y - a.y), MIN_PIEZA_PX)}
                            fill="#22303f"
                            style={seArrastra ? { cursor: horizontal ? 'ns-resize' : 'ew-resize' } : undefined}
                            onPointerDown={seArrastra
                              ? (ev) => empezarArrastrePmr(
                                  ev, m, largoPieza, cuarto.profCm,
                                  cuarto.divisor.find((x) => x.tipo === 'puerta')?.hastaCm != null
                                    ? (cuarto.divisor.find((x) => x.tipo === 'puerta')!.hastaCm
                                       - cuarto.divisor.find((x) => x.tipo === 'puerta')!.desdeCm)
                                    : 0,
                                )
                              : undefined}
                          >
                            {seArrastra && <title>Pilastra contra el muro: arrastrala para cambiarla. El panel del divisor se estira solo.</title>}
                          </rect>
                          {verCotas && (
                            <text
                              x={medio.x} y={medio.y} textAnchor="middle" fontSize={14} fill="#7f8fa3"
                              transform={`rotate(${horizontal ? -90 : 0} ${medio.x} ${medio.y})`}
                            >
                              {formatear(largoPieza, unidad)}
                            </text>
                          )}
                        </g>
                      )
                    })}

                    {verCotas && (
                      <>
                        <line x1={c0.x} y1={c0.y} x2={c1.x} y2={c1.y} stroke="#4a5a72" strokeWidth={1} />
                        <text
                          x={(c0.x + c1.x) / 2} y={(c0.y + c1.y) / 2 - 6} textAnchor="middle"
                          fontSize={14} fill="#8fa2bb"
                          transform={`rotate(${horizontal ? -90 : 0} ${(c0.x + c1.x) / 2} ${(c0.y + c1.y) / 2})`}
                        >
                          {`${cuarto.entrada === 'frente' ? 'Fondo del cubículo' : 'Fondo del lugar'} ${formatear(profC, unidad)}`}
                        </text>
                      </>
                    )}
                  </g>
                )
              })()}

              {/* cota total del tramo */}
              {verCotas && tramo.cabinas.length > 0 && (() => {
                const c = pt(m, claro / 2, -ESPESOR_MURO - 52)
                const ini = pt(m, 0, -ESPESOR_MURO - 44)
                const fin = pt(m, claro, -ESPESOR_MURO - 44)
                const rot = horizontal ? 0 : m.ay > 0 ? 90 : -90
                return (
                  <g pointerEvents="none">
                    <line x1={ini.x} y1={ini.y} x2={fin.x} y2={fin.y} stroke="#2c3d52" strokeWidth={1.2} />
                    <text
                      x={c.x} y={c.y} textAnchor="middle" fontSize={19}
                      fontFamily="ui-monospace, Consolas, monospace" fill="#1b2430" fontWeight={600}
                      transform={rot ? `rotate(${rot} ${c.x} ${c.y})` : undefined}
                    >
                      {formatear(claro, unidad)}{unidadTxt}
                    </text>
                  </g>
                )
              })()}

              {/* La tira no cabe en el claro: se marca en rojo sobre el dibujo.
                  Solo con ajuste 'falta', que es el único caso en que las piezas
                  SE PASAN. Quedarse corto no se marca: sale 'canaleta' cuando lo
                  rellena una canaleta, y un extremo abierto ya trae sus 5 cm de
                  juego metidos en `cabe()`, así que ahí tampoco se pinta nada.
                  No se rotula el ancho de la franja porque el dibujo usa anchos
                  a ejes y la cifra real de cuánto se pasa está en el mensaje. */}
              {tramo.ajuste === 'falta' && tramo.cabinas.length > 0 && (() => {
                const a = pt(m, 0, -ESPESOR_MURO)
                const b = pt(m, largo, prof)
                const aviso = pt(m, largo / 2, prof + 34)
                const rot = horizontal ? 0 : m.ay > 0 ? 90 : -90
                return (
                  <g pointerEvents="none">
                    <rect
                      x={Math.min(a.x, b.x)} y={Math.min(a.y, b.y)}
                      width={Math.abs(b.x - a.x)} height={Math.abs(b.y - a.y)}
                      fill="#cc2f2f" fillOpacity={0.07}
                      stroke="#cc2f2f" strokeWidth={2} strokeDasharray="8 5"
                    />
                    <text
                      x={aviso.x} y={aviso.y} textAnchor="middle" fontSize={15}
                      fill="#cc2f2f" fontWeight={600}
                      transform={rot ? `rotate(${rot} ${aviso.x} ${aviso.y})` : undefined}
                    >
                      {tramo.mensaje || 'Las piezas no caben en el claro'}
                    </text>
                  </g>
                )
              })()}
            </g>
          )
        })}
      </svg>

      {menu && menu.tipo === 'cabina' && (() => {
        const t = tramoPorId(menu.tramoId)
        const cab = t?.cabinas[menu.indice]
        if (!t || !cab) return null
        const cerrar = () => setMenu(null)
        // El orinal apaga la puerta porque no lleva. Al volver a un tipo que sí
        // la lleva hay que devolvérsela: si no, la cabina queda sin puerta y no
        // hay forma de darse cuenta salvo mirando el dibujo.
        const dejandoElOrinal = (tipo: Cabina['tipo']): Partial<Cabina> =>
          cab.tipo === 'orinal'
            ? { tipo, puerta: { ...cab.puerta, tipo: 'puerta' } }
            : { tipo }
        return (
          <Menu
            pos={{ x: menu.x, y: menu.y }}
            titulo={`Cabina ${menu.indice + 1}`}
            detalle={`${formatear(cab.anchoCm, unidad)}${unidadTxt}`}
            onCerrar={cerrar}
          >
            <Grupo>Ancho de puerta</Grupo>
            <div className="anchos">
              {puertasPosibles(cab.anchoCm, pais, config.modelo)
                .filter(({ ancho }) => (cab.tipo === 'accesible' ? ancho >= PUERTA_ACCESIBLE_MIN : true))
                .map(({ ancho, cabe }) => (
                <button
                  key={ancho}
                  className={cab.puerta.anchoCm === ancho ? 'on' : ''}
                  disabled={!cabe}
                  title={cabe ? `Puerta de ${ancho} cm` : `No cabe en ${cab.anchoCm} cm`}
                  onClick={() => { onPuerta(menu.tramoId, menu.indice, ancho); cerrar() }}
                  type="button"
                >
                  {ancho}
                </button>
              ))}
            </div>
            <Raya />
            <Grupo>Apertura</Grupo>
            <Item activo={cab.puerta.apertura === 'adentro'} onClick={() => { cambiarPuerta(menu.tramoId, menu.indice, { apertura: 'adentro' }); cerrar() }}>
              Abre hacia adentro
            </Item>
            <Item activo={cab.puerta.apertura === 'afuera'} onClick={() => { cambiarPuerta(menu.tramoId, menu.indice, { apertura: 'afuera' }); cerrar() }}>
              Abre hacia afuera
            </Item>
            <Raya />
            <Grupo>Bisagra</Grupo>
            <Item activo={cab.puerta.mano === 'izq'} onClick={() => { cambiarPuerta(menu.tramoId, menu.indice, { mano: 'izq' }); cerrar() }}>
              A la izquierda
            </Item>
            <Item activo={cab.puerta.mano === 'der'} onClick={() => { cambiarPuerta(menu.tramoId, menu.indice, { mano: 'der' }); cerrar() }}>
              A la derecha
            </Item>
            <Raya />
            <Grupo>Tipo de cabina</Grupo>
            <Item activo={cab.tipo === 'normal'} onClick={() => { cambiarCabina(menu.tramoId, menu.indice, dejandoElOrinal('normal')); cerrar() }}>Inodoro</Item>
            <Item
              activo={cab.tipo === 'accesible'}
              disabled={cab.anchoCm < 150 && cab.tipo !== 'accesible'}
              onClick={() => { cambiarCabina(menu.tramoId, menu.indice, dejandoElOrinal('accesible')); cerrar() }}
            >
              {ICONO_MR} Movilidad limitada {cab.anchoCm < 150 && cab.tipo !== 'accesible' ? '(necesita 150 cm)' : ''}
            </Item>
            <Item activo={cab.tipo === 'vacia'} onClick={() => { cambiarCabina(menu.tramoId, menu.indice, { tipo: 'vacia' }); cerrar() }}>Vacía</Item>
            <Item activo={cab.tipo === 'regadera'} onClick={() => { cambiarCabina(menu.tramoId, menu.indice, dejandoElOrinal('regadera')); cerrar() }}>Regadera</Item>
            <Item activo={cab.tipo === 'orinal'} onClick={() => { cambiarCabina(menu.tramoId, menu.indice, { tipo: 'orinal', puerta: { ...cab.puerta, tipo: 'ninguna' } }); cerrar() }}>Orinal</Item>
            <Raya />
            <Grupo>Puerta</Grupo>
            <Item activo={cab.puerta.tipo === 'puerta'} onClick={() => { onTipoPuerta(menu.tramoId, menu.indice, 'puerta'); cerrar() }}>Con puerta</Item>
            <Item activo={cab.puerta.tipo === 'ninguna'} onClick={() => { onTipoPuerta(menu.tramoId, menu.indice, 'ninguna'); cerrar() }}>Sin puerta</Item>
            <Raya />
            <Item onClick={() => { agregarCabina(menu.tramoId, menu.indice); cerrar() }}>Partir en dos cabinas</Item>
            <Item disabled={t.cabinas.length <= 1} onClick={() => { quitarCabina(menu.tramoId, menu.indice); cerrar() }}>
              Quitar esta cabina
            </Item>
            {cab.puerta.tipo === 'puerta' && cab.tipo !== 'orinal' && (
              <>
              <Raya />
              <Item activo={apagada(clavePuerta(menu.tramoId, menu.indice))} onClick={() => { onSinFabricar(clavePuerta(menu.tramoId, menu.indice)); cerrar() }}>
                La puerta ya está puesta (no se fabrica)
              </Item>
              </>
            )}
          </Menu>
        )
      })()}

      {menu && menu.tipo === 'panel' && (() => {
        const t = tramoPorId(menu.tramoId)
        const cab = t?.cabinas[menu.indice]
        if (!t || !cab) return null
        const cerrar = () => setMenu(null)
        const der = t.cabinas[menu.indice + 1]
        return (
          <Menu
            pos={{ x: menu.x, y: menu.y }}
            titulo={`Panel entre ${menu.indice + 1} y ${menu.indice + 2}`}
            detalle={`${formatear(cab.anchoCm, unidad)} / ${formatear(der.anchoCm, unidad)}`}
            onCerrar={cerrar}
          >
            <Item onClick={() => { centrarPanel(menu.tramoId, menu.indice); cerrar() }} atajo="=">
              Centrar entre las dos cabinas
            </Item>
            <Raya />
            {(() => {
              // La pieza que va al FRENTE en esta frontera. Casi siempre es una
              // pilastra, pero arriba del tope del catálogo no existe pilastra y
              // la que cierra es un panel: por eso las dos listas van juntas acá,
              // con el corte marcado.
              const k = menu.indice + 1
              const actual = t.pilastras?.[k] ?? config.anchoPilastraCm
              const medidas = medidasDeFrente(config.modelo, alturasDeConfig(config).panel, pais)
              const permitidas = anchosPilastraEn(false, config.modelo, actual)
              const pilastras = medidas.filter((m) => m.familia === 'PL' && permitidas.includes(m.anchoCm))
              const paneles = medidas.filter((m) => m.familia === 'PN')
              const boton = (m: { anchoCm: number; familia: 'PL' | 'PN' }) => (
                <button
                  key={m.familia + m.anchoCm}
                  className={actual === m.anchoCm ? 'on' : ''}
                  title={m.familia === 'PN' ? `Panel de relleno de ${m.anchoCm} cm` : `Pilastra de ${m.anchoCm} cm`}
                  onClick={() => { onPilastra(menu.tramoId, k, m.anchoCm); cerrar() }}
                  type="button"
                >
                  {m.anchoCm}
                </button>
              )
              return (
                <>
                  <Grupo>Pieza del frente · pilastra</Grupo>
                  <div className="anchos">{pilastras.map(boton)}</div>
                  <Grupo>…y de {Math.max(...medidas.filter((m) => m.familia === 'PL').map((m) => m.anchoCm))} para arriba, panel</Grupo>
                  <div className="anchos">{paneles.map(boton)}</div>
                  <div className="nota-menu">
                    {familiaDelFrente(actual, config.modelo) === 'PN'
                      ? `Hoy hay un PANEL de ${actual} cm: no existe pilastra tan ancha.`
                      : `Hoy hay una pilastra de ${actual} cm.`}
                  </div>
                </>
              )
            })()}
            <Raya />
            <Grupo>Recorte del panel</Grupo>
            <Item activo={cab.panel.recorte === 'ninguno'} onClick={() => { cambiarCabina(menu.tramoId, menu.indice, { panel: { ...cab.panel, recorte: 'ninguno' } }); cerrar() }}>Sin recorte</Item>
            <Item activo={cab.panel.recorte === 'simple'} onClick={() => { cambiarCabina(menu.tramoId, menu.indice, { panel: { ...cab.panel, recorte: 'simple' } }); cerrar() }}>Recorte simple</Item>
            <Item activo={cab.panel.recorte === 'doble'} onClick={() => { cambiarCabina(menu.tramoId, menu.indice, { panel: { ...cab.panel, recorte: 'doble' } }); cerrar() }}>Recorte doble</Item>
            <Raya />
            <Item
              activo={cab.panel.refuerzoBarra}
              onClick={() => { cambiarCabina(menu.tramoId, menu.indice, { panel: { ...cab.panel, refuerzoBarra: !cab.panel.refuerzoBarra } }); cerrar() }}
            >
              Reforzado para barra de apoyo
            </Item>
            <Raya />
            <Item activo={apagada(claveDivisor(menu.tramoId, menu.indice))} onClick={() => { onSinFabricar(claveDivisor(menu.tramoId, menu.indice)); cerrar() }}>
              El panel ya está puesta (no se fabrica)
            </Item>
          </Menu>
        )
      })()}

      {/* ------------------------------------------------------------------
          Menú de una PILASTRA.

          Arrastrar está bien para tantear, pero cuando la pilastra mide 10 o
          17 cm no hay forma de acertarle, y las de las puntas ni siquiera
          tenían menú: el del panel solo existe entre dos cabinas. Acá se
          elige la medida de una lista y listo.
          ------------------------------------------------------------------ */}
      {menu && menu.tipo === 'soporte' && (() => {
        const t = tramoPorId(menu.tramoId)
        const cerrar = () => setMenu(null)
        if (!t) return null
        const k = menu.indice
        const actual = soporteDe(t, config, k)
        const pilastra = t.pilastras?.[k] ?? config.anchoPilastraCm
        const opciones: { id: Soporte; nombre: string; nota: string }[] = [
          { id: 'costilla', nombre: `Costilla de ${COSTILLA_MINIMA_CM} cm`, nota: 'Del lado de la puerta, a unos centímetros del canto' },
          { id: 'refuerzo', nombre: 'Refuerzo', nota: 'Diagonal del muro a la pieza del frente; va en el juego de herrajes' },
          // El sándwich es panel + pilastra: solo el Tipo C lo lleva.
          ...(haySandwich(config)
            ? [{ id: 'sandwich' as Soporte, nombre: 'Sándwich', nota: `Segunda pilastra de ${PILASTRA_MINIMA_CM} cm con herraje en T` }]
            : []),
        ]
        return (
          <Menu
            pos={{ x: menu.x, y: menu.y }}
            titulo={`Refuerzo de la pilastra de ${pilastra} cm`}
            detalle={`Toda pilastra de punta desde ${PIEZA_PIDE_COSTILLA_CM} cm lleva uno`}
            onCerrar={cerrar}
          >
            {opciones.map((o) => (
              <Item key={o.id} activo={actual === o.id} onClick={() => { onSoporte(menu.tramoId, k, o.id); cerrar() }}>
                {o.nombre}
              </Item>
            ))}
            <div className="nota-menu">
              {opciones.find((o) => o.id === actual)?.nota}
            </div>
            <Raya />
            <Item activo={apagada(claveSoporte(menu.tramoId, k))} onClick={() => { onSinFabricar(claveSoporte(menu.tramoId, k)); cerrar() }}>
              La pieza del refuerzo ya está puesta (no se fabrica)
            </Item>
          </Menu>
        )
      })()}

      {menu && menu.tipo === 'lateralMr' && (() => {
        const cerrar = () => setMenu(null)
        const pedida = menu.cual === 'lateral' ? config.pilastraLateralMrCm : config.pilastraCierreMrCm
        // la cabina accesible vive en el tramo principal, pero se busca por su
        // frente para no depender de cuál sea
        const cuarto = tramos.map((t) => cuartoPmr(t, config)).find((c) => c?.entrada === 'frente')
        /** de qué tira es ese frente, para poder marcar la pieza como «no se fabrica» */
        const tramoDelFrente = tramos.find((t) => cuartoPmr(t, config)?.entrada === 'frente')?.id ?? null
        const pieza = cuarto?.frente.find((p) => p.tipo === (menu.cual === 'lateral' ? 'pilastra' : 'cierre'))
        const actual = pieza ? Math.round((pieza.hastaCm - pieza.desdeCm) * 10) / 10 : (pedida ?? 0)
        /**
         * Lo máximo que puede medir esta pilastra.
         *
         * El frente de la cabina es pilastra + puerta + cierre y lo que sobra
         * es la pieza del frente, así que el tope es lo que queda después de
         * la puerta y de la otra pilastra. Las dos son medidas aparte: la de
         * cierre tiene su propio mínimo y no se mueve con la lateral.
         */
        const anchoDe = (tipo: 'pilastra' | 'cierre' | 'puerta') => {
          const p = cuarto?.frente.find((x) => x.tipo === tipo)
          return p ? p.hastaCm - p.desdeCm : 0
        }
        const libre = (cuarto?.anchoCm ?? 0) - anchoDe('puerta')
        const otra = anchoDe(menu.cual === 'lateral' ? 'cierre' : 'pilastra')
        const tope = Math.round((libre - otra) * 10) / 10
        // La de CIERRE es la del rincón contra el panel y no baja de 24: esas
        // medidas ni se ofrecen, ni se proponen para la otra pilastra.
        const delModelo = anchosPilastra(config.modelo).filter((a) => a <= 60)
        const medidas = menu.cual === 'cierre'
          ? delModelo.filter((a) => a >= CIERRE_MR_MINIMO_CM)
          : delModelo
        const medidasOtra = menu.cual === 'lateral'
          ? delModelo.filter((a) => a >= CIERRE_MR_MINIMO_CM)
          : delModelo
        /** lo que le quedaría a la pieza del FRENTE eligiendo esta medida */
        const sobraCon = (a: number) => Math.round((libre - otra - a) * 10) / 10
        /** la cabina accesible, para preguntarle a la modulación qué sale */
        const acc = tramos.flatMap((tr) => tr.cabinas).find((c) => c.tipo === 'accesible')
        const conMedida = (a: number, laOtra?: number): Config => {
          const c = { ...config }
          if (menu.cual === 'lateral') {
            c.pilastraLateralMrCm = a
            if (laOtra != null) c.pilastraCierreMrCm = laOtra
          } else {
            c.pilastraCierreMrCm = a
            if (laOtra != null) c.pilastraLateralMrCm = laOtra
          }
          return c
        }
        /**
         * Qué sale DE VERDAD al elegir esta medida.
         *
         * Acá no se repiten las reglas del frente: se le pregunta a la misma
         * función que lo arma, sobre la cabina como quedaría —elegir una
         * medida puede ensancharla, ver `crecerPorRincon`—. Así el menú no
         * puede ofrecer una medida que la modulación después cambia: se
         * elegía la de 24 en un cubículo de 152 con puerta de 92 y el rincón
         * salía de 24 + 12, dos pilastras canto con canto que se cortan de
         * una sola (Dayanna, 8-dic-2026).
         */
        const saleCon = (a: number, laOtra?: number) => {
          if (!acc) return null
          const c = conMedida(a, laOtra)
          const crece = Math.round((anchoAccesibleDe(c) - anchoAccesibleDe(config)) * 10) / 10
          const anchoCm = Math.round(((cuarto?.anchoCm ?? acc.anchoCm) + crece) * 10) / 10
          return { ...frenteAccesible({ ...acc, anchoCm }, c), anchoCm, crece }
        }
        /** la medida que de verdad sale al elegir ésta */
        const laQueSale = (a: number) => {
          const f = saleCon(a)
          return f ? (menu.cual === 'lateral' ? f.pilastra : f.cierre) : a
        }
        /**
         * Con esta medida el frente CIERRA: la pieza que sale ES la elegida.
         * Si la modulación la cambia, elegirla no hace nada —y eso es lo que
         * pasaba: el plano volvía a la suya sin decir por qué—.
         */
        const cierra = (a: number) => laQueSale(a) === a
        /** con qué medida de la OTRA pilastra sí entraría ésta */
        const conQueOtra = (a: number) => {
          const sirven = medidasOtra.filter((c) => {
            const f = saleCon(a, c)
            return !!f && (menu.cual === 'lateral' ? f.pilastra : f.cierre) === a
          })
          if (!sirven.length) return null
          // la que menos mueve la que ya está puesta
          return sirven.reduce((m, c) => (Math.abs(c - otra) < Math.abs(m - otra) ? c : m))
        }
        return (
          <Menu
            pos={{ x: menu.x, y: menu.y }}
            titulo={menu.cual === 'lateral' ? 'Pilastra lateral del frente' : 'Pilastra de cierre del frente'}
            detalle={formatear(actual, unidad) + unidadTxt + (pedida ? '' : ' · la eligió la modulación')}
            onCerrar={cerrar}
          >
            <Grupo>Medida de la pilastra</Grupo>
            <div className="anchos">
              {medidas.map((a) => (
                <button
                  key={a}
                  className={pedida === a ? 'on' : ''}
                  disabled={!cierra(a) && a !== actual}
                  title={(() => {
                    if (cierra(a) || a === actual) {
                      const f = saleCon(a)
                      const mas = !f || f.crece === 0 ? ''
                        : f.crece > 0
                          ? `: la cabina pasa a ${f.anchoCm} cm y esos ${f.crece} salen del resto de la tira`
                          : `: la cabina vuelve a ${f.anchoCm} cm`
                      return `Pilastra de ${a} cm` + mas
                    }
                    const sobra = sobraCon(a)
                    const otraQueSirve = conQueOtra(a)
                    const laOtra = menu.cual === 'lateral' ? 'la de cierre' : 'la lateral'
                    const salida = sobra < 0
                      ? `${a} cm no entra: en el frente caben ${tope} cm`
                      : `Con la de ${a} el rincón sale de ${laQueSale(a)}: las dos piezas que`
                        + ` quedarían se cortan de una sola, que dos pilastras no se arman canto`
                        + ` con canto`
                    return salida + (otraQueSirve ? `. Poné ${laOtra} en ${otraQueSirve} y sí sale la de ${a}.` : '.')
                  })()}
                  onClick={() => { onLateralMr(menu.cual, a); cerrar() }}
                  type="button"
                >
                  {a}
                </button>
              ))}
            </div>
            {pedida != null && (
              <div className="anchos">
                <button onClick={() => { onLateralMr(menu.cual, null); cerrar() }} type="button">
                  ↺ Que la elija la modulación
                </button>
              </div>
            )}
            {tramoDelFrente != null && (
              <>
              <Raya />
              <Item activo={apagada(claveFrente(tramoDelFrente, menu.cual))} onClick={() => { onSinFabricar(claveFrente(tramoDelFrente, menu.cual)); cerrar() }}>
                Esta pieza ya está puesta (no se fabrica)
              </Item>
              </>
            )}
            <div className="nota-menu">
              La diferencia se la lleva la pieza del FRENTE, y si falta poco la cabina se ensancha
              hasta 5 cm a costa del resto de la tira. Las medidas apagadas no salen así: el rincón
              se cortaría de una sola pieza. Pasá el mouse por encima y te dice cuál sale.{menu.cual === 'cierre'
                ? ` La de cierre es la del rincón contra el panel: no baja de ${CIERRE_MR_MINIMO_CM} cm.`
                : ''}
            </div>
          </Menu>
        )
      })()}

      {menu && menu.tipo === 'pilastra' && (() => {
        const t = tramoPorId(menu.tramoId)
        if (!t) return null
        const k = menu.indice
        const n = t.cabinas.length
        const cerrar = () => setMenu(null)
        const actual = t.pilastras?.[k] ?? config.anchoPilastraCm
        const extremo = k === 0 || k === n
        const medidas = medidasDeFrente(config.modelo, alturasDeConfig(config).panel, pais)
        // En las puntas entra CUALQUIER pilastra del catálogo: hay planos que
        // cierran con una ancha de relleno. Adentro, las de siempre.
        const permitidas = anchosPilastraEn(extremo, config.modelo, actual)
        const pilastras = medidas.filter((m) => m.familia === 'PL' && permitidas.includes(m.anchoCm))
        const paneles = medidas.filter((m) => m.familia === 'PN')
        /**
         * Qué medidas entran en el claro.
         *
         * Pregunta lo mismo que va a pasar al elegirlas: si la vecina puede
         * absorber la diferencia o, si no, si el buscador logra repartir la
         * tira de nuevo. La primera versión de esto solo miraba a la vecina y
         * apagaba medidas que sí entraban: en un claro de 449 no dejaba subir
         * una central de 24 a 30 aunque la tira se pudiera rearmar.
         *
         * En las tiras con orinal o espacio libre la diferencia se la lleva el
         * hueco, así que ahí no se filtra nada.
         */
        const seFiltra = !t.cabinas.some((c) => c.tipo === 'orinal' || esEspacioLibre(c))
        const cabe = (ancho: number) =>
          !seFiltra || cabeLaPilastra(t, config, k, ancho, pais)
        const donde = k === 0 ? 'de arranque' : k === n ? 'de cierre' : `entre ${k} y ${k + 1}`
        const boton = (m: { anchoCm: number; familia: 'PL' | 'PN' }) => (
          <button
            key={m.familia + m.anchoCm}
            className={[actual === m.anchoCm ? 'on' : '', cabe(m.anchoCm) ? '' : 'pasa'].filter(Boolean).join(' ')}
            title={!cabe(m.anchoCm)
              ? `${m.anchoCm} cm se pasa del claro. Se puede elegir igual: el plano queda armado con esa medida y marcado en rojo`
              : m.familia === 'PN' ? `Panel de relleno de ${m.anchoCm} cm` : `Pilastra de ${m.anchoCm} cm`}
            onClick={() => { onPilastra(menu.tramoId, k, m.anchoCm); cerrar() }}
            type="button"
          >
            {m.anchoCm}
          </button>
        )
        return (
          <Menu
            pos={{ x: menu.x, y: menu.y }}
            titulo={`Pilastra ${donde}`}
            detalle={formatear(actual, unidad) + unidadTxt}
            onCerrar={cerrar}
          >
            <Grupo>Medida de la pilastra</Grupo>
            <div className="anchos">{pilastras.map(boton)}</div>
            <Grupo>…y de {Math.max(...medidas.filter((m) => m.familia === 'PL').map((m) => m.anchoCm))} para arriba, panel</Grupo>
            <div className="anchos">{paneles.map(boton)}</div>
            <div className="nota-menu">
              La diferencia la absorbe la pilastra de al lado; el resto de la tira no se mueve.
            </div>
            <Raya />
            <Item activo={apagada(clavePilastra(menu.tramoId, k))} onClick={() => { onSinFabricar(clavePilastra(menu.tramoId, k)); cerrar() }}>
              La pilastra ya está puesta (no se fabrica)
            </Item>
          </Menu>
        )
      })()}
    </>
  )
}
