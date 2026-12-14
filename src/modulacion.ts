import { alturasDeConfig,
  GRUESO_PILASTRA, MIN_ACCESIBLE_CM, MIN_CABINA_CM, SNAP_CM, anchosPuerta, MARGEN_PUERTA_CM,
  COSTILLA_MINIMA_CM, LARGO_SECUNDARIO_CM, PIEZA_PIDE_COSTILLA_CM,
  puertaPreferida, puertaAccesiblePreferida,
} from './catalog'
import type { Cabina, Config, Moneda, Pais, Soporte, Tramo, TipologiaId, RenglonBOM } from './types'
import {
  altoEntre, alturasDeCabina, ANCHOS_PILASTRA, anchosPilastra, esSoloOrinales, esVariacionPanel,
  familiaDelFrente,
  llevaAccesibleSiempre, mamparaDe, tipologia, tierDeColor, type MedidaMG,
} from './catalog'
import {
  ajustarPilastras, anchosPilastraEn, estadoDelClaro, GRUESO_MG_PIEZA, medidaCercana, modularTira, PILASTRA_MINIMA_CM,
} from './modulador'
import { m2DePieza, precioPieza, type TablaTarifas } from './tarifas'

let seq = 0
export function nuevoId(prefijo: string): string {
  seq += 1
  return `${prefijo}-${seq}`
}

/** grueso de la mampara que separa dos orinales, en cm */
const GRUESO_MG_CM = 1.27

export function snap(valor: number): number {
  return Math.round(valor / SNAP_CM) * SNAP_CM
}

export function minimoDe(cabina: Cabina): number {
  if (cabina.tipo === 'accesible') return MIN_ACCESIBLE_CM
  if (cabina.tipo === 'vacia') return MIN_CABINA_CM
  return MIN_CABINA_CM
}

/** ancho de puerta más grande que entra en una cabina de este ancho */
export function puertaSugerida(anchoCm: number, pais: Pais = 'CR'): number {
  const lista = anchosPuerta(pais)
  const max = anchoCm - MARGEN_PUERTA_CM
  const posibles = lista.filter((a) => a <= max)
  return posibles.length ? posibles[posibles.length - 1] : lista[0]
}

/**
 * A partir de qué medida de PANEL la puerta puede abrir hacia adentro.
 *
 * Es una regla de fabricación: con un panel más corto, la hoja abierta no cabe
 * dentro de la cabina. De 135 para arriba sí cabe, y ahí abrir hacia adentro es
 * lo que se pide casi siempre, porque la puerta no invade el pasillo.
 */
export const PANEL_MIN_ADENTRO_CM = 135

/**
 * Hacia dónde abre la puerta de una cabina recién armada.
 *
 * Lo decide el PANEL —el divisor, o sea el fondo de la cabina—, no el ancho de
 * la cabina. Antes se comparaba el ancho contra 135 y, como una cabina normal
 * mide 70 u 80, TODAS salían abriendo hacia afuera aunque el fondo fuera de 150.
 */
export function aperturaPorDefecto(panelCm: number | undefined): Cabina['puerta']['apertura'] {
  return (panelCm ?? 0) >= PANEL_MIN_ADENTRO_CM ? 'adentro' : 'afuera'
}

export function nuevaCabina(
  anchoCm: number,
  tipo: Cabina['tipo'] = 'normal',
  /** el panel de la cabina, que es lo que decide si la puerta puede abrir adentro */
  panelCm?: number,
): Cabina {
  return {
    id: nuevoId('cab'),
    anchoCm: snap(anchoCm),
    tipo,
    puerta: {
      anchoCm: puertaSugerida(anchoCm),
      apertura: aperturaPorDefecto(panelCm),
      mano: 'der',
      tipo: 'puerta',
    },
    panel: { recorte: 'ninguno', refuerzoBarra: false },
  }
}

export function anchoTotal(cabinas: Cabina[]): number {
  return cabinas.reduce((s, c) => s + c.anchoCm, 0)
}

/**
 * Modula un tramo con PIEZAS DE CATÁLOGO: elige el ancho de puerta y el de cada
 * pilastra de las medidas que existen, en vez de estirar las cabinas para que
 * cuadren. Devuelve además la canaleta de relleno si las piezas quedan cortas.
 *
 * El ancho de cada cabina se reparte a partir de las piezas: cada cabina se
 * queda con su puerta más media pilastra de cada lado (las de los extremos van
 * enteras a la primera y a la última). Así la suma de las cabinas sigue dando
 * el largo del tramo y los límites entre cabinas caen justo en el centro de
 * cada pilastra, que es donde se dibujan.
 */
export function modularConCatalogo(
  claroCm: number,
  cantidad: number,
  murosPilastra: number,
  extremoAbierto: boolean,
  fijar?: {
    pilInterna?: number
    pilExtremo?: number
    puerta?: number
    puertaAccesible?: number
    /** cuál pilastra movió el vendedor: solo esa queda clavada */
    pilastraIndice?: number
    /** las que el cliente ya eligió, por posición de frontera (null = libre) */
    pilastras?: (number | null | undefined)[]
  },
  extra?: {
    /**
     * CUÁL punta topa contra pared, no cuántas.
     *
     * De acá sale el grupo de cada pilastra de punta: contra muro puede ser
     * chica, de esquina no baja de 24. Sin esto, con un solo muro se asumía
     * que estaba a la izquierda y un Tipo L invertido sacaba la esquina de 19.
     */
    muroInicio?: boolean
    muroFin?: boolean
    accesible?: boolean
    anchoAccesibleMinCm?: number
    mingitorios?: number
    anchoOrinalCm?: number
    /** el ancho pedido para cada orinal, en orden; no tienen que ser iguales */
    anchosOrinalCm?: (number | null | undefined)[]
    /** la tira termina en orinal y de ese lado no hay muro: cierra con mingitorio */
    cierreMingitorio?: boolean
    /** el cuarto PMR arranca la tira y cierra contra el muro, sin pilastra */
    sinPilastraInicio?: boolean
    /**
     * El ancho del CUARTO PMR. Si viene, el cuarto se planta en esa medida y
     * solo se modula el resto del claro.
     */
    cuartoPmrCm?: number
    /**
     * Si lo que se planta SE COME una pilastra a muro.
     *
     * El cuarto del Tipo C arranca pegado al muro sin pilastra, así que de ese
     * lado no hay centímetro de herraje que descontar y el resto de la tira
     * recibe uno menos. En las tipologías "variación panel" no es así: la
     * cabina accesible lleva su propia pilastra lateral contra el muro, y
     * además su panel hace de pared para la tira. Ahí el descuento entero —el
     * muro, el panel y el otro muro si lo hay— se lo lleva el resto.
     */
    cuartoComeMuro?: boolean
    /** la tira arranca en orinal sin muro de ese lado: también cierra con mingitorio */
    cierreMingitorioInicio?: boolean
    pais?: Pais
    /** el modelo, para que las piezas especiales que tenga entren en la tira */
    modelo?: string
    /** el panel de las cabinas: decide hacia dónde abre la puerta por defecto */
    profundidadCm?: number
  },
): {
  cabinas: Cabina[]
  pilastras: number[]
  canaletaCm: number
  /** lo que queda para resolver con el herraje en la instalación, en cm */
  ajusteCm: number
  ajuste: Tramo['ajuste']
  mensaje: string
  avisoAccesible?: string
} | null {
  // ------------------------------------------------------------------
  // El cuarto PMR no negocia su ancho.
  //
  // Va acá adentro y no en quien llama, porque la tira se vuelve a modular por
  // varios caminos —crear el área, cambiar una puerta, arrastrar una pilastra,
  // tocar un orinal— y la regla tiene que valer en todos. Cuando vivía solo en
  // crearTramos, bastaba con cambiar cualquier medida para que el cuarto
  // perdiera la suya y le reapareciera la pilastra contra el muro.
  // ------------------------------------------------------------------
  const cuartoCm = extra?.cuartoPmrCm ?? 0
  if (cuartoCm > 0) {
    const cuarto = nuevaCabina(cuartoCm, 'accesible', extra?.profundidadCm)
    if (fijar?.puertaAccesible) {
      cuarto.puerta = { ...cuarto.puerta, anchoCm: fijar.puertaAccesible }
    }
    const nResto = cantidad - 1
    if (nResto <= 0) {
      return { cabinas: [cuarto], pilastras: [0, 0], canaletaCm: 0, ajusteCm: 0, ajuste: 'exacto', mensaje: 'Solo el cuarto' }
    }
    // Las fronteras del resto están corridas una posición: la 0 de la tira
    // entera es el muro del cuarto, y ahí no va pilastra.
    const corrida = (l?: (number | null | undefined)[]) => (l ? l.slice(1) : undefined)
    const delResto = modularConCatalogo(
      claroCm - cuartoCm,
      nResto,
      // del lado del cuarto no hay muro sino la pilastra que lo cierra
      extra?.cuartoComeMuro === false ? murosPilastra : Math.max(0, murosPilastra - 1),
      extremoAbierto,
      {
        ...fijar,
        puertaAccesible: undefined,
        pilastraIndice: fijar?.pilastraIndice != null ? fijar.pilastraIndice - 1 : undefined,
        pilastras: corrida(fijar?.pilastras),
      },
      {
        ...extra,
        // el cuarto se plantó al arranque: del lado del cuarto la tira ya no
        // topa contra la pared sino contra su divisor
        muroInicio: false,
        accesible: false,
        anchoAccesibleMinCm: undefined,
        cuartoPmrCm: 0,
        // "sin pilastra al inicio" es del MURO del cuarto, no del arranque del
        // resto: ahí va justo la pilastra que cierra el cuarto. Sin esto quedaba
        // en cero y la tira arrancaba pegada al cuarto.
        sinPilastraInicio: false,
      },
    )
    if (!delResto) return null
    return {
      cabinas: [cuarto, ...delResto.cabinas],
      pilastras: [0, ...delResto.pilastras],
      canaletaCm: delResto.canaletaCm,
      ajusteCm: delResto.ajusteCm,
      ajuste: delResto.ajuste,
      mensaje: delResto.mensaje,
      avisoAccesible: claroCm - cuartoCm < 0
        ? `El cuarto de ${cuartoCm} cm no cabe en un claro de ${claroCm}.`
        : undefined,
    }
  }

  const conAcc = extra?.accesible === true
  const nMing = extra?.mingitorios ?? 0
  const anchoOrinal = extra?.anchoOrinalCm && extra.anchoOrinalCm > 0 ? extra.anchoOrinalCm : 60
  // la accesible va primera y los orinales al final, como en el Constructor actual
  const normales = cantidad - (conAcc ? 1 : 0) - nMing
  if (normales < 0) return null

  // Hasta que frontera hay pilastra de verdad. Con orinales al final, la
  // ultima es la que separa la tira de banos del campo; de ahi en adelante
  // son mamparas de mingitorio, que no salen del catalogo de pilastras.
  const frontCampo = nMing > 0 ? cantidad - nMing : cantidad
  const fijable = fijar?.pilastraIndice == null || fijar.pilastraIndice <= frontCampo
  // Quien llama mira la tira ENTERA para decidir si la pilastra es de punta,
  // pero el buscador solo ve hasta frontCampo: con orinales al final, o con el
  // cuarto PMR adelante, la de punta para el no es la misma. Se decide aca, que
  // es donde se sabe. Sin esto el pedido llegaba como interna, el buscador lo
  // ignoraba y la pilastra no se movia.
  const pedidoPil = fijar?.pilInterna ?? fijar?.pilExtremo
  const dePunta = fijar?.pilastraIndice === 0 || fijar?.pilastraIndice === frontCampo

  const m = modularTira({
    claroCm,
    puertas: normales,
    accesible: conAcc,
    mingitorios: nMing,
    anchoOrinal: extra?.anchoOrinalCm,
    anchosOrinal: extra?.anchosOrinalCm,
    cierreMingitorio: extra?.cierreMingitorio,
    cierreMingitorioInicio: extra?.cierreMingitorioInicio,
    sinPilastraInicio: extra?.sinPilastraInicio,
    catalogoPuertas: anchosPuerta(extra?.pais ?? 'CR', extra?.modelo),
    puertaPreferida: puertaPreferida(extra?.pais ?? 'CR'),
    puertaAccesiblePreferida: puertaAccesiblePreferida(extra?.pais ?? 'CR'),
    muroInicio: extra?.muroInicio,
    muroFin: extra?.muroFin,
    anchoAccesibleCm: extra?.anchoAccesibleMinCm,
    murosPilastra,
    extremoAbierto,
    puertaFija: fijar?.puerta,
    puertaAccesibleFija: fijar?.puertaAccesible,
    pilInternaFija: !fijable ? undefined
      : fijar?.pilastraIndice == null ? fijar?.pilInterna
      : dePunta ? undefined : pedidoPil,
    pilExtremoFija: !fijable ? undefined
      : fijar?.pilastraIndice == null ? fijar?.pilExtremo
      : dePunta ? pedidoPil : undefined,
    pilastraFijaIndice: fijable ? fijar?.pilastraIndice : undefined,
    // La lista del tramo trae una entrada por frontera, incluidas las de
    // mampara entre orinales, que no consumen pilastra: hay que comprimirla a
    // las posiciones que el buscador conoce.
    pilastrasFijas: fijar?.pilastras
      ? (() => {
          const salida: (number | null | undefined)[] = [fijar.pilastras[0]]
          // La ULTIMA que conoce es la frontera donde arranca el campo de
          // orinales -la pilastra lateral de la tira de banos-, NO la punta
          // de la tira: ahi hay mampara o nada. Pasarle la punta hacia que
          // elegir a mano la del campo no hiciera nada, y que elegir la de
          // la punta moviera aquella.
          for (let i = 1; i < frontCampo; i++) {
            salida.push(fijar.pilastras[i])
          }
          salida.push(fijar.pilastras[frontCampo])
          return salida
        })()
      : undefined,
  })
  if (!m) return null

  // Entre dos orinales no hay pilastra sino mampara, así que en esas fronteras
  // la lista lleva el grueso de la mampara. El dibujo y las cotas leen esta
  // lista por posición, por eso tiene que traer una entrada por cada frontera.
  // Cada frontera se lleva SU pilastra, no la primera repetida: el buscador las
  // devuelve de medidas distintas y aplanarlas acá era lo que las emparejaba y
  // hacía que la tira se pasara del claro.
  const pilastras: number[] = [m.pilastras[0]]
  let k = 1
  for (let i = 1; i <= cantidad - 1; i++) {
    // La frontera i separa la cabina i−1 de la cabina i.
    //
    // Entre dos orinales va el mingitorio, que no consume pilastra. Pero donde
    // termina la tira de baños y empieza el campo va la pilastra LATERAL de esa
    // tira: de ahí cuelga la puerta de la última cabina y ahí se amarra su panel.
    // Esa es la última que devuelve el buscador.
    const izqOrinal = i > cantidad - nMing
    const derOrinal = i >= cantidad - nMing
    if (izqOrinal && derOrinal) pilastras.push(GRUESO_MG_CM)
    else if (derOrinal) pilastras.push(m.pilastras[m.pilastras.length - 1])
    else pilastras.push(m.pilastras[k++] ?? m.anchoPilInterna)
  }
  // La punta: si ahí termina el campo de orinales es el mingitorio de cierre, o
  // nada contra la pared; si termina la tira de baños, su pilastra lateral.
  pilastras.push(
    nMing > 0 ? (extra?.cierreMingitorio ? GRUESO_MG_CM : 0) : m.pilastras[m.pilastras.length - 1],
  )

  const cabinas: Cabina[] = []
  for (let i = 0; i < cantidad; i++) {
    const { izq, der } = ladosDeCabina(
      Array.from({ length: cantidad }, (_, k) => ({ orinal: k >= cantidad - nMing, libre: false })),
      (k) => pilastras[k],
      i,
    )
    const esAcc = conAcc && i === 0
    const esOrinal = i >= cantidad - nMing
    const puerta = esAcc ? (m.anchoPuertaAccesible ?? m.anchoPuerta) : m.anchoPuerta
    // cada orinal con SU ancho: el buscador los devuelve en orden
    const cuerpo = esOrinal
      ? (m.anchosOrinal?.[i - (cantidad - nMing)] ?? m.anchoOrinal ?? anchoOrinal)
      : puerta
    const c = nuevaCabina(izq + cuerpo + der, esAcc ? 'accesible' : esOrinal ? 'orinal' : 'normal', extra?.profundidadCm)
    if (esOrinal) c.puerta = { ...c.puerta, tipo: 'ninguna' }
    else c.puerta.anchoCm = puerta
    cabinas.push(c)
  }

  // La cabina accesible se pide de un ancho concreto (150 cm por norma). El
  // buscador lo persigue eligiendo pilastras más anchas a su lado, pero no
  // siempre lo alcanza con las piezas que existen. ANTES eso devolvía null y
  // la app se caía en la modulación vieja, que reparte anchos libres: el área
  // entera terminaba SIN piezas de catálogo —cabinas de 86,5 cm y pilastras
  // inventadas— y nadie se enteraba. Ahora se entrega la tira de catálogo y se
  // avisa cuánto le faltó a la accesible.
  const minAcc = extra?.anchoAccesibleMinCm ?? MIN_ACCESIBLE_CM
  const anchoAcc = conAcc && cabinas[0] ? cabinas[0].anchoCm : 0
  const avisoAccesible =
    conAcc && anchoAcc < minAcc - 0.5
      ? `El cubículo de movilidad limitada queda de ${anchoAcc.toFixed(1)} cm y se pidió de ${minAcc}: faltan ${(minAcc - anchoAcc).toFixed(1)} cm. Con las piezas del catálogo no da; ampliá el claro o bajá una cabina.`
      : undefined

  return {
    cabinas,
    pilastras,
    canaletaCm: m.canaleta?.anchoCm ?? 0,
    // solo cuenta como ajuste de obra cuando la tira CIERRA: si falta o sobra
    // de más, lo que hay que hacer es volver a modular, no forzar el herraje
    ajusteCm: m.ajuste === 'exacto' && m.diferencia > 0.05 ? Math.round(m.diferencia * 10) / 10 : 0,
    ajuste: m.ajuste,
    mensaje: m.mensaje,
    avisoAccesible,
  }
}

/**
 * Reparte el claro del tramo entre N cabinas, dejando el ancho de la accesible fijo.
 * Se usa todavía en el caso PMR, que tiene su propia modulación sin portar.
 */
/**
 * Qué ancho se le pide a la cabina accesible sobre el claro.
 *
 * En el PMR no es la cabina accesible normal: es el CUARTO, que tiene su propia
 * medida (el Constructor viejo arranca en 162). En las demás tipologías la
 * accesible es una cabina con puerta ancha y vale el ancho de siempre.
 */
export function anchoAccesibleDe(config: Config): number {
  if (config.tipologia === 'PMR') return config.anchoPmrCuartoCm ?? 162
  return Math.round((config.anchoAccesibleCm + crecerPorRincon(config)) * 10) / 10
}

export function modular(
  claroCm: number,
  cantidad: number,
  anchoAccesibleCm = 0,
  /** el panel de las cabinas: decide hacia dónde abre la puerta por defecto */
  profundidadCm?: number,
): Cabina[] {
  if (cantidad <= 0) return []
  const conAccesible = anchoAccesibleCm > 0
  const resto = conAccesible ? claroCm - anchoAccesibleCm : claroCm
  const normales = conAccesible ? cantidad - 1 : cantidad
  const cabinas: Cabina[] = []
  if (conAccesible) cabinas.push(nuevaCabina(anchoAccesibleCm, 'accesible', profundidadCm))
  if (normales > 0) {
    const base = snap(resto / normales)
    for (let i = 0; i < normales; i++) cabinas.push(nuevaCabina(base, 'normal', profundidadCm))
    // la última absorbe el redondeo para que el total cierre exacto
    const sobra = snap(claroCm - anchoTotal(cabinas))
    const ultima = cabinas[cabinas.length - 1]
    ultima.anchoCm = snap(ultima.anchoCm + sobra)
    ultima.puerta.anchoCm = puertaSugerida(ultima.anchoCm)
  }
  return cabinas
}

/**
 * Vuelve a repartir la tira cuando las PUERTAS ya están decididas: se quedan
 * como están y se buscan las pilastras que hagan cerrar el claro. Es lo que
 * corre al elegir una medida de puerta en el menú o al arrastrar un panel.
 *
 * Devuelve las cabinas con su ancho recalculado —puerta más lo que le toca de
 * cada pilastra— y el aviso de cómo cerró, para poder mostrarlo en el plano.
 */
export function reajustarConPuertas(
  cabinas: Cabina[],
  claroCm: number,
  murosPilastra: number,
  extremoAbierto: boolean,
  /** el cuarto PMR, que se planta y deja modular solo el resto */
  cuartoPmrCm = 0,
  /**
   * Pilastras que el vendedor ya clavó a mano, por posición de frontera.
   *
   * Solo se respetan cuando la tira tiene un ESPACIO LIBRE: ahí el hueco
   * absorbe lo que sobre, así que cualquier juego de pilastras cierra y se
   * puede dejar la que él eligió. Sin hueco, las pilastras son justamente lo
   * único que puede cuadrar el claro y las decide el buscador.
   */
  fijas?: (number | null | undefined)[],
  /**
   * Las pilastras que la tira tiene AHORA MISMO.
   *
   * Hacen falta para sacarle a un orinal su medida limpia. El ancho guardado de
   * un orinal es el de su LUGAR: el orinal más lo que le toca de las piezas de
   * al lado. Si se vuelve a repartir tomando ese ancho como si fuera el orinal
   * pelado, en cada pasada se le suman otra vez esas piezas y el orinal crece
   * solo: 90 → 91,3 → 92,6… y el de la punta, que se lleva una pilastra entera,
   * ~10 cm por vez. Con eso la tira terminaba pasándose del claro por metros.
   */
  pilastrasActuales?: number[],
  /**
   * El ancho PEDIDO para cada orinal, por posición de cabina.
   *
   * El espacio entre orinales es una medida FIJA: la pone el vendedor y no se
   * negocia. Lo único que se mueve para cerrar el claro son las cabinas. Sin
   * esto, el orinal se quedaba con lo que tuviera de antes y cualquier sobrante
   * terminaba engordándolo.
   */
  orinalesPedidos?: (number | null | undefined)[],
  /**
   * Si lo que se planta se come una pilastra a muro. Ver `modularConCatalogo`:
   * el cuarto del Tipo C sí, la cabina accesible de las "variación panel" no.
   */
  cuartoComeMuro = true,
  /** cuál punta topa contra pared; decide el grupo de cada pilastra de punta */
  muros: { inicio?: boolean; fin?: boolean } = {},
  /**
   * Respetar las pilastras clavadas aunque la tira NO tenga espacio libre.
   *
   * Sin hueco que absorba la diferencia, clavar una pilastra a la fuerza
   * DESPUÉS de buscar dejaba la tira descuadrada, y por eso se ignoraban. Con
   * esto las clavadas entran al buscador: el claro se cierra CON ellas
   * puestas, moviendo las demás. Es lo que hace falta cuando se escribe el
   * ancho de una cabina y hay que respetarlo pieza por pieza.
   */
  respetarFijas = false,
): { cabinas: Cabina[]; pilastras: number[]; canaletaCm: number; ajusteCm: number; ajuste: Tramo['ajuste']; mensaje: string } | null {
  const n = cabinas.length
  if (n === 0) return null
  /** lo que le queda al resto de la tira después de plantar el cuarto */
  const murosDelResto = cuartoComeMuro ? Math.max(0, murosPilastra - 1) : murosPilastra

  // El cuarto PMR no entra en el reparto: se planta con su medida y se ajusta
  // el resto. Es la misma regla que en modularConCatalogo, y tiene que valer
  // también al cambiar una puerta.
  if (cuartoPmrCm > 0 && cabinas[0]?.tipo === 'accesible') {
    if (n === 1) {
      return { cabinas: [{ ...cabinas[0], anchoCm: cuartoPmrCm }], pilastras: [0, 0], canaletaCm: 0, ajusteCm: 0, ajuste: 'exacto', mensaje: 'Solo el cuarto' }
    }
    const resto = reajustarConPuertas(
      cabinas.slice(1), claroCm - cuartoPmrCm, murosDelResto, extremoAbierto,
      0, fijas ? fijas.slice(1) : undefined,
      pilastrasActuales ? pilastrasActuales.slice(1) : undefined,
      orinalesPedidos ? orinalesPedidos.slice(1) : undefined,
      // el cuarto arranca la tira: de ese lado ya no hay pared, hay divisor
      cuartoComeMuro, { inicio: false, fin: muros.fin }, respetarFijas,
    )
    if (!resto) return null
    return {
      cabinas: [{ ...cabinas[0], anchoCm: cuartoPmrCm }, ...resto.cabinas],
      pilastras: [0, ...resto.pilastras],
      canaletaCm: resto.canaletaCm,
      ajusteCm: resto.ajusteCm,
      ajuste: resto.ajuste,
      mensaje: resto.mensaje,
    }
  }

  // El ESPACIO LIBRE no es una cabina: no aporta cuerpo a la tira ni pide
  // puerta. Lo que mide sale al final, de lo que sobre del claro.
  const lugares = lugaresDe(cabinas)
  // Un hueco con medida pedida NO negocia: entra a la tira como un cuerpo más y
  // el claro lo cierran las pilastras. Los que se llevan el sobrante son solo
  // los que nadie midió.
  const absorbe = (c: Cabina) => esEspacioLibre(c) && !(c.libreCm && c.libreCm > 0)
  const libres = cabinas.filter(absorbe).length
  /**
   * El ORINAL guardado trae el ancho de su lugar, no el del orinal: hay que
   * descontarle lo que se lleva de las piezas de al lado con las pilastras que
   * la tira tiene ahora. Sin las pilastras a mano no se puede descontar nada y
   * se usa el ancho tal cual, que es como se hacía antes.
   */
  const cuerpoOrinal = (c: Cabina, i: number) => {
    // lo que pidió el vendedor manda: es una medida fija
    const pedido = orinalesPedidos?.[i]
    if (pedido != null && pedido > 0) return pedido
    if (!pilastrasActuales) return c.anchoCm
    const { izq, der } = ladosDeCabina(lugares, (k) => pilastrasActuales[k] ?? 0, i)
    return Math.max(0, Math.round((c.anchoCm - izq - der) * 10) / 10)
  }
  const cuerpoDe = (c: Cabina, i: number) =>
    esEspacioLibre(c) ? (c.libreCm ?? 0) : c.tipo === 'orinal' ? cuerpoOrinal(c, i) : c.puerta.anchoCm
  // El mismo trato cuando el cuarto CIERRA la tira, que es como queda al
  // invertir el área: se planta con su medida y se modula lo que va antes.
  if (cuartoPmrCm > 0 && cabinas[n - 1]?.tipo === 'accesible') {
    const resto = reajustarConPuertas(
      cabinas.slice(0, n - 1), claroCm - cuartoPmrCm, murosDelResto, extremoAbierto,
      0, fijas ? fijas.slice(0, n) : undefined,
      pilastrasActuales ? pilastrasActuales.slice(0, n) : undefined,
      orinalesPedidos ? orinalesPedidos.slice(0, n - 1) : undefined,
      // el cuarto cierra la tira: de ese lado el divisor hace de pared
      cuartoComeMuro, { inicio: muros.inicio, fin: false }, respetarFijas,
    )
    if (!resto) return null
    return {
      cabinas: [...resto.cabinas, { ...cabinas[n - 1], anchoCm: cuartoPmrCm }],
      pilastras: [...resto.pilastras, 0],
      canaletaCm: resto.canaletaCm,
      ajusteCm: resto.ajusteCm,
      ajuste: resto.ajuste,
      mensaje: resto.mensaje,
    }
  }

  const cuerpos = cabinas.map(cuerpoDe)
  const conPuerta = cabinas.filter((c) => c.tipo !== 'orinal' && !esEspacioLibre(c)).length
  // entre dos orinales va mampara, no pilastra
  let internas = 0
  let grosorMG = 0
  for (let i = 0; i < n - 1; i++) {
    if (cabinas[i].tipo === 'orinal' && cabinas[i + 1].tipo === 'orinal') grosorMG += GRUESO_MG_PIEZA
    else internas += 1
  }

  const r = ajustarPilastras({
    muroInicio: muros.inicio,
    muroFin: muros.fin,
    claroCm,
    cuerpos: [...cuerpos, grosorMG],
    conPuerta,
    internas,
    murosPilastra,
    extremoAbierto,
    huecoLibre: libres > 0,
    fijas: respetarFijas ? fijas : undefined,
  })
  if (!r) return null

  // La lista lleva una entrada por frontera: donde va mampara, su grueso.
  //
  // Las PUNTAS del campo de orinales no llevan pilastra: llevan la mampara de
  // cierre, o nada si ese lado topa contra la pared. Poniéndoles la pilastra
  // que devuelve el buscador —que no sabe del campo— el último orinal se comía
  // esa pilastra entera y su cota saltaba de 90 a 110 y pico. Lo que había en
  // esa frontera es lo que vale, así que se conserva.
  const puntaDeOrinales = (i: number) => cabinas[i]?.tipo === 'orinal'
  const pilastras: number[] = [
    puntaDeOrinales(0) ? (pilastrasActuales?.[0] ?? GRUESO_MG_PIEZA) : r.pilastras[0],
  ]
  let k = 1
  for (let i = 0; i < n - 1; i++) {
    const entreOrinales = cabinas[i].tipo === 'orinal' && cabinas[i + 1].tipo === 'orinal'
    pilastras.push(entreOrinales ? GRUESO_MG_PIEZA : r.pilastras[k++])
  }
  pilastras.push(
    puntaDeOrinales(n - 1)
      ? (pilastrasActuales?.[n] ?? GRUESO_MG_PIEZA)
      : r.pilastras[r.pilastras.length - 1],
  )

  // Con un hueco en la tira, la pilastra que el vendedor clavó a mano se
  // respeta tal cual: lo que cambie de largo se lo come el espacio libre.
  if ((libres > 0 || respetarFijas) && fijas) {
    for (let k = 0; k < pilastras.length; k++) {
      const f = fijas[k]
      // una frontera del campo de orinales no es una pilastra que se pueda
      // clavar: ahí va mampara, o la de cierre en las puntas
      const delCampo = entreDosOrinales(lugares, k) || (k === 0 && puntaDeOrinales(0)) || (k === n && puntaDeOrinales(n - 1))
      if (f != null && f > 0 && !delCampo) pilastras[k] = f
    }
  }

  const nuevas = cabinas.map((c, i) => {
    const { izq, der } = ladosDeCabina(lugares, (k) => pilastras[k], i)
    return { ...c, anchoCm: izq + cuerpos[i] + der }
  })

  // Lo que sobró del claro es, justamente, el ESPACIO LIBRE: se lo reparten los
  // huecos que haya. Con esto la tira cierra sola y las cabinas conservan su
  // medida natural —puerta más lo que les toca de pilastra— en vez de estirarse
  // para tapar el claro.
  if (libres > 0) {
    const piezas = cuerpos.reduce((s, x) => s + x, 0) + pilastras.reduce((s, x) => s + x, 0)
    const sobra = Math.max(0, snap((r.claroAjustado - piezas) / libres))
    for (let i = 0; i < nuevas.length; i++) {
      if (absorbe(cabinas[i])) nuevas[i] = { ...nuevas[i], anchoCm: snap(nuevas[i].anchoCm + sobra) }
    }
  }

  // Con las pilastras clavadas el total es el de las piezas que quedaron, no
  // el que eligió el buscador: hay que volver a mirar cómo cierra la tira. Sin
  // esto el plano podía decir "calza exacto" con piezas que se pasan.
  if (respetarFijas) {
    const total =
      cuerpos.reduce((s, x) => s + x, 0) + pilastras.reduce((s, x) => s + x, 0)
    const estado = estadoDelClaro(r.claroAjustado - total, extremoAbierto, murosPilastra)
    return {
      cabinas: nuevas,
      pilastras,
      canaletaCm: estado.canaletaCm,
      ajusteCm: estado.ajusteCm,
      ajuste: estado.ajuste,
      mensaje: estado.mensaje,
    }
  }

  return {
    cabinas: nuevas,
    pilastras,
    canaletaCm: r.canaleta?.anchoCm ?? 0,
    ajusteCm: r.ajuste === 'exacto' && r.diferencia > 0.05 ? Math.round(r.diferencia * 10) / 10 : 0,
    ajuste: r.ajuste,
    mensaje: r.mensaje,
  }
}

/**
 * Cómo se reparte el FONDO en el divisor del cuarto accesible: panel, puerta y
 * la pilastra que cierra contra el muro.
 *
 * Quién se estira: la PILASTRA se elige —se arrastra igual que las de la tira—
 * y el PANEL se lleva lo que quede. Antes era al revés, con el panel clavado al
 * fondo de las demás cabinas y la pilastra redondeada a una medida de catálogo:
 * cuando no daba justo, el divisor no cerraba y solo quedaba un aviso. Así
 * cierra siempre, y el panel del cuarto queda más largo que los de los baños
 * normales, que es como se fabrica.
 *
 * Vive acá y no en el dibujo porque lo necesitan el plano, el despiece y la
 * cotización, y tienen que dar los tres el mismo número.
 */
export function divisorDelCuarto(
  cabina: Cabina,
  config: Config,
  profundidadLugarCm: number,
): { puerta: number; pilastra: number; panel: number } {
  const puerta = Math.max(0, cabina.puerta.anchoCm || config.puertaAccesibleCm || 90)
  const sobra = Math.round((profundidadLugarCm - config.profundidadCm - puerta) * 10) / 10
  /** la que salía antes: es el punto de partida de los planos ya guardados */
  const deAntes = sobra > 0 ? medidaCercana(ANCHOS_PILASTRA, sobra) : 0
  const pedida = config.pilastraPmrCm
  const pilastra = pedida != null && pedida > 0 ? pedida : deAntes
  return { puerta, pilastra, panel: Math.round((profundidadLugarCm - puerta - pilastra) * 10) / 10 }
}

/** la pilastra lateral con la que arranca el frente de la cabina accesible */
export const PILASTRA_LATERAL_MR_CM = 19

/**
 * Las medidas con las que puede salir una lateral del frente, de la que más se
 * usa a la que menos: la hoja de LEEDER las dibuja de 19, y de ahí para abajo
 * están las que permiten cerrar un frente angosto.
 */
const LATERALES_MR = [19, 24, 17, 15, 12, 10]

/** lo menos que puede quedarle a la pieza del FRENTE para que valga la pena */
const FRENTE_MR_MIN_CM = 10

/**
 * Cuántos centímetros de más se pueden cubrir en obra al bajar una pieza a
 * medida de catálogo: con canaleta, repartidos en las juntas o contra el muro.
 * Más que esto ya no es un ajuste, es una pieza que falta.
 */
export const OBRA_TOLERANCIA_CM = 3

/**
 * Lo menos que puede medir la pilastra de CIERRE del frente.
 *
 * Es la del rincón contra el panel que separa del resto de la tira, y ahí no
 * entra una de 19: tiene que ser de 24 para arriba. La LATERAL, la que va
 * contra el muro, sí puede bajar cuando el ancho lo pide.
 */
export const CIERRE_MR_MINIMO_CM = 24

/**
 * Cuánto puede ensancharse la cabina accesible para que el rincón del frente
 * salga de UNA sola pilastra de catálogo. Lo eligió Dayanna el 8-dic-2026:
 * *"publica con el tope en 5cm"*.
 *
 * Cinco alcanza para cualquier rincón hasta 60 —el catálogo va de 5 en 5— y
 * también para el salto de 80 a 85, que es el de la cabina de 204. Lo que se
 * gana de ancho sale del resto de la tira: los mingitorios o las cabinas
 * vecinas, que es justo lo que ella pidió que cediera.
 */
export const CRECER_RINCON_MAX_CM = 5

/**
 * Qué medida le toca a la pilastra LATERAL del frente de la accesible.
 *
 * NO se pregunta: la elige la modulación, igual que las de la tira. Se arranca
 * con la de 19 de la hoja de LEEDER y solo se baja cuando con ésa la pieza del
 * frente quedaría demasiado angosta o no entraría. Si después no calza, se
 * cambia sobre el plano con clic derecho.
 *
 * Se mide contra la de CIERRE, que es una medida aparte y no baja de
 * CIERRE_MR_MINIMO_CM.
 */
export function lateralesDelFrente(
  anchoCm: number, puertaCm: number, cierreCm = CIERRE_MR_MINIMO_CM,
): number {
  const resto = anchoCm - puertaCm - cierreCm
  for (const minimo of [FRENTE_MR_MIN_CM, 0]) {
    for (const p of LATERALES_MR) {
      if (resto - p >= minimo) return p
    }
  }
  return Math.min(...LATERALES_MR)
}

/**
 * Lo que la cabina accesible tiene que ENSANCHARSE para que el rincón del
 * frente salga de una sola pilastra.
 *
 * Dayanna, 8-dic-2026: con 152 de ancho y puerta de 100 el rincón daba 28 cm,
 * que no es medida de catálogo, y el plano lo partía en una de 17 y una de 10
 * con su costilla. *"Se puede poner una de 30 y correr el panel, robarle
 * espacio a los mingitorios"*: la cabina manda sobre el resto de la tira, así
 * que en vez de encoger el rincón y perder centímetros contra el muro, el
 * panel divisor se corre y esos centímetros salen de los mingitorios o de las
 * cabinas vecinas.
 *
 * Se crece hasta CRECER_RINCON_MAX_CM y ni un milímetro más: pasado eso sería
 * robarle demasiado al resto de la tira, y el rincón se resuelve como siempre
 * —baja a la medida que le sigue por debajo, o va en dos piezas—.
 *
 * Y se crece solo cuando BAJAR no alcanza o sale más caro. Con 152 y puerta
 * de 92 el rincón da 36: la de 35 pierde 1 cm y la de 40 pediría 4, así que
 * ahí la cabina no se mueve —es el caso que ella misma cerró el 7-dic-2026,
 * 24 + 92 + 35—. Con puerta de 100 el rincón da 28: bajar cuesta 4 cm, más de
 * lo que se cubre en obra, y subir cuesta 2, así que se ensancha.
 *
 * Con la lateral elegida a mano la cabina también se corre, y ahí manda la
 * medida pedida: se ensancha lo justo para que esa pilastra cierre el rincón
 * ella sola. Sin esto, elegir una medida a mano apagaba el ensanche y el
 * rincón volvía a partirse en dos.
 */
export function crecerPorRincon(config: Config): number {
  if (!esVariacionPanel(config.tipologia)) return 0
  const puerta = Math.max(0, config.puertaAccesibleCm || 100)
  const pedidoCierre = config.pilastraCierreMrCm
  const cierre = Math.max(
    pedidoCierre != null && pedidoCierre > 0 ? pedidoCierre : 0,
    CIERRE_MR_MINIMO_CM,
  )
  const necesita = Math.round((config.anchoAccesibleCm - puerta - cierre) * 10) / 10
  if (necesita <= 0) return 0
  // La elegida a mano manda: la cabina se corre lo justo para que esa pilastra
  // cierre el rincón ella sola.
  //
  // Y si no alcanza —la medida elegida es más angosta que el rincón, o le
  // falta más de lo que la cabina puede crecer—, esa medida no cierra nada: el
  // rincón se resuelve como si no se hubiera elegido ninguna. Devolver 0 acá
  // era lo que lo volvía a partir en dos: con una cabina de 152 y puerta de
  // 100, cualquier lateral puesta a mano apagaba el ensanche y el plano sacaba
  // una de 17 pegada a una de 10 (Dayanna, 9-dic-2026).
  const pedida = config.pilastraLateralMrCm
  if (pedida != null && pedida > 0) {
    const falta = Math.round((pedida - necesita) * 10) / 10
    if (falta > 0 && falta <= CRECER_RINCON_MAX_CM) return falta
  }
  const delModelo = anchosPilastra(config.modelo)
  if (delModelo.includes(necesita)) return 0
  const arriba = delModelo.filter((a) => a > necesita)
  if (!arriba.length) return 0
  const sube = Math.round((Math.min(...arriba) - necesita) * 10) / 10
  if (sube > CRECER_RINCON_MAX_CM) return 0
  const abajo = delModelo.filter((a) => a < necesita)
  const baja = abajo.length
    ? Math.round((necesita - Math.max(...abajo)) * 10) / 10
    : Number.POSITIVE_INFINITY
  if (baja <= OBRA_TOLERANCIA_CM && baja <= sube) return 0
  return sube
}

/**
 * Cómo se reparte el FRENTE de la cabina de movilidad reducida en las
 * tipologías "variación panel": pilastra lateral, frente y puerta.
 *
 * Es el mismo reparto que el divisor del Tipo C, pero sobre el ANCHO en vez de
 * sobre el fondo, porque acá se entra por el frente. Quién se estira es el
 * FRENTE: la pilastra lateral y la puerta son medidas que se eligen, y lo que
 * quede es la pieza del frente —pilastra si entra en el catálogo del modelo, y
 * panel si se pasa—.
 *
 * La hoja de LEEDER lo dibuja como 19 + 85 + 100 sobre 204 de ancho.
 *
 * Vive acá y no en el dibujo porque lo necesitan el plano, el despiece y la
 * cotización, y los tres tienen que dar el mismo número.
 */
export function frenteAccesible(
  cabina: Cabina,
  config: Config,
): { pilastra: number; frente: number; puerta: number; cierre: number; juntada: boolean; aMano: boolean } {
  const puerta = Math.max(0, cabina.puerta.anchoCm || config.puertaAccesibleCm || 100)
  // Una puerta NUNCA cierra contra un panel: cierra contra una pilastra. Así
  // que del lado del panel divisor va otra lateral, la de CIERRE, y la puerta
  // queda entre las dos. Sin ella, la hoja topaba contra el canto del panel.
  //
  // Ésa es la del rincón, y nunca baja de 24: se elige aparte y es lo primero
  // que se planta, porque la lateral se mide contra ella.
  const pedidaCierre = config.pilastraCierreMrCm
  const cierre = Math.max(
    pedidaCierre != null && pedidaCierre > 0 ? pedidaCierre : 0,
    CIERRE_MR_MINIMO_CM,
  )
  // La medida que salga de la modulación, salvo que el vendedor la haya
  // cambiado a mano sobre el plano.
  const automatica = lateralesDelFrente(cabina.anchoCm, puerta, cierre)
  const pedida = config.pilastraLateralMrCm
  const aMano = pedida != null && pedida > 0
  let pilastra = aMano ? pedida : automatica
  const sobra = (p: number, c: number) => Math.round((cabina.anchoCm - puerta - p - c) * 10) / 10
  const minima = Math.min(...ANCHOS_PILASTRA)
  /**
   * Si un par de laterales CIERRA el frente. Hay dos formas:
   *
   *  - dejando una pieza de frente que se pueda fabricar, o sea de la pilastra
   *    más angosta del catálogo para arriba;
   *  - cerrando justo contra la puerta: ahí el rincón es una sola pieza —la
   *    lateral— y el par de centímetros que falte se cubre en obra, igual que
   *    en el resto del plano.
   *
   * Lo que no cierra es quedarse en el medio: un frente de 5 cm no es pieza.
   * Con 24 y 24 sobre un cubículo de 150 con puerta de 100 quedaban 2 cm, que
   * se iban así al plano, al despiece y a la cotización.
   */
  const entra = (p: number, c: number) => {
    const s = sobra(p, c)
    return s >= minima || (s >= 0 && s <= OBRA_TOLERANCIA_CM)
  }
  // Una lateral que no cierra no se usa. La de CIERRE no se toca —es la del
  // rincón y no baja de 24—, así que lo único que se puede mover es la
  // LATERAL: se busca la que cierre justo contra ella, la más cercana a la
  // que se quería. Si ninguna cierra se deja la de la modulación y la
  // pantalla lo dice, en vez de inventar una medida.
  let forzada = aMano
  if (!entra(pilastra, cierre)) {
    const cierran = anchosPilastra(config.modelo).filter((p) => {
      const s = sobra(p, cierre)
      return s >= 0 && s <= OBRA_TOLERANCIA_CM
    })
    const queria = aMano ? (pedida as number) : automatica
    if (cierran.length) {
      pilastra = cierran.reduce((m, p) => (Math.abs(p - queria) < Math.abs(m - queria) ? p : m))
    } else {
      pilastra = automatica
      forzada = false
    }
  }

  // DOS PILASTRAS PEGADAS NO EXISTEN. Lo que sobra del frente es relleno, no
  // una pieza: si entrara en la familia de las pilastras, saldrían la lateral y
  // el relleno una contra otra —19 y 12 en un cubículo de 150 con puerta de
  // 100—, y eso en planta no se arma. El rincón se corta de una sola pieza con
  // la suma de las dos, mientras no se pase de la pilastra más ancha del
  // modelo. Pasado ese ancho el frente ya es un PANEL, que sí va aparte y
  // apoyado contra la lateral, como en la hoja de LEEDER.
  //
  // La suma se baja a una medida DE CATÁLOGO: no se fabrican otras. 19 y 12
  // suman 31 y lo que sale es una de 30; el centímetro que queda se cubre en
  // obra, con canaleta o repartido en las otras juntas.
  let frente = sobra(pilastra, cierre)
  let juntada = false
  const delModelo = anchosPilastra(config.modelo)
  const topePilastra = Math.max(...delModelo)
  // La lateral elegida a mano cierra JUSTO contra la puerta: no hay pieza de
  // frente que cortar, el rincón es ella sola y lo poco que falte va a obra.
  // Sin esto el despiece sacaba una pilastra de 1 cm.
  if (forzada && frente > 0 && frente < minima) frente = 0
  // Se juntan SIEMPRE que la suma dé una pieza de catálogo, la lateral la haya
  // elegido la modulación o el vendedor. Antes la elegida a mano se dejaba
  // aparte, y así es como volvían a salir las dos pilastras canto con canto:
  // una lateral de 24 sobre un cubículo de 152 con puerta de 92 dejaba un
  // relleno de 12, y en el plano se veían las dos (Dayanna, 8-dic-2026:
  // *"salen 2 pl cuando debe haber solo 1"*). Lo que se elige a mano se
  // respeta por el otro lado: la cabina se ensancha para que esa medida cierre
  // el rincón ella sola (ver `crecerPorRincon`), y si no alcanza, el menú del
  // plano apaga la medida y dice cuál va a salir.
  //
  // Y solo se juntan si al bajar la suma a catálogo no se pierde más de lo que
  // se cubre en obra. Con la de cierre en 24, un cubículo de 204 con puerta de
  // 100 da una suma de 80 y el catálogo salta de 70 a 85: juntarlas dejaría un
  // hueco de 10 cm. Ahí el rincón va en dos piezas, con su costilla.
  const sumaRincon = Math.round((pilastra + frente) * 10) / 10
  const juntas = delModelo.filter((a) => a <= sumaRincon)
  if (frente > 0 && familiaDelFrente(frente, config.modelo) === 'PL'
      && pilastra + frente <= topePilastra
      && juntas.length > 0 && sumaRincon - Math.max(...juntas) <= OBRA_TOLERANCIA_CM) {
    const suma = sumaRincon
    pilastra = Math.max(...delModelo.filter((a) => a <= suma))
    frente = 0
    juntada = true
  }
  // Lo que sobra TAMPOCO puede ser una medida inventada. Con la lateral
  // elegida a mano el rincón queda en dos piezas y el relleno salía con el
  // número crudo de la resta: en una cabina de 152 con puerta de 92, lateral
  // de 10 y cierre de 24 daba una pilastra de 26, que no se fabrica. Baja a la
  // medida de catálogo que tenga abajo y lo que falte se cubre en obra, igual
  // que cuando el rincón sale de una sola pieza.
  //
  // Solo mientras las dos juntas quepan en la pilastra más ancha del modelo:
  // pasado ese ancho el problema es otro —el aviso dice por dónde salir— y
  // bajar la pieza ahí cambiaría la salida que ya se propone.
  //
  // Y solo si lo que se pierde se puede cubrir en obra. Arriba del catálogo
  // los escalones son de 15 y 20 cm: regalar eso no es un ajuste, así que la
  // medida se deja como está y la pantalla avisa de que esa pieza no se
  // fabrica, para cambiarla o darla de alta como especial.
  if (frente > 0 && familiaDelFrente(frente, config.modelo) === 'PL'
      && pilastra + frente <= topePilastra && !delModelo.includes(frente)) {
    const menores = delModelo.filter((a) => a < frente)
    const abajo = menores.length ? Math.max(...menores) : 0
    if (abajo > 0 && frente - abajo <= OBRA_TOLERANCIA_CM) frente = abajo
  }
  return { pilastra, puerta, cierre, frente, juntada, aMano: forzada }
}

/**
 * El FONDO de la cabina de movilidad reducida. Nunca es menor que el de las
 * cabinas normales: el receso sería negativo.
 */
export function profundidadAccesible(config: Config): number {
  return Math.max(config.profundidadAccesibleCm ?? config.profundidadCm, config.profundidadCm)
}

/** el RECESO: cuánto más honda es la cabina accesible que las demás */
export function recesoDe(config: Config): number {
  return Math.round((profundidadAccesible(config) - config.profundidadCm) * 10) / 10
}

/**
 * Los números con los que se le pide una modulación a un tramo: cuántas
 * pilastras se apoyan en algo fijo, qué se planta sin negociar, y si eso que se
 * planta se come un muro.
 *
 * Vive en un solo lugar porque lo piden cuatro caminos distintos —crear el
 * área, cambiar una puerta, arrastrar una pilastra, tocar un orinal— y cuando
 * la cuenta estaba copiada en cada uno se desincronizaban.
 */
export function pedidoDeModulacion(
  tramo: { muroInicio: boolean; muroFin: boolean },
  config: Config,
  llevaAccesible: boolean,
): { murosPilastra: number; cuartoCm: number; cuartoComeMuro: boolean; extremoAbierto: boolean } {
  const muros = (tramo.muroInicio ? 1 : 0) + (tramo.muroFin ? 1 : 0)
  // Un extremo ABIERTO —sin muro— perdona que las piezas queden algo cortas:
  // ahí no hay nada contra lo que tengan que topar. Se mira la pared de verdad,
  // no el descuento: en una "variación panel" el descuento sube porque el panel
  // cuenta como pared, pero la punta de la tira sigue estando abierta o no
  // según haya muro.
  const extremoAbierto = muros < 2
  if (esVariacionPanel(config.tipologia)) {
    // El panel de la cabina accesible cuenta como una pared más: la tira le
    // apoya encima su pilastra lateral y se come el mismo centímetro de
    // herraje. Por eso en la U se descuentan 3 y no 2.
    // la accesible se planta en una punta, así que la que puede quedar abierta
    // es la otra: la del final de la tira
    return {
      murosPilastra: muros + 1,
      cuartoCm: anchoAccesibleDe(config),
      cuartoComeMuro: false,
      extremoAbierto: !tramo.muroFin,
    }
  }
  if (config.tipologia === 'PMR' && llevaAccesible) {
    return { murosPilastra: muros, cuartoCm: anchoAccesibleDe(config), cuartoComeMuro: true, extremoAbierto }
  }
  return { murosPilastra: muros, cuartoCm: 0, cuartoComeMuro: true, extremoAbierto }
}

/**
 * Mover UNA pilastra sin que se mueva toda la tira.
 *
 * Arrastrar una pilastra volvía a repartir TODAS: se tocaba una y se
 * reacomodaban las otras cuatro, así que el plano se desarmaba debajo de la
 * mano y había que rehacer lo ya ajustado. Acá se prueba primero lo que
 * cualquiera espera: que la diferencia la absorba UNA vecina y el resto quede
 * intacto.
 *
 * Se busca de adentro hacia afuera —primero la de al lado— y solo sirve una
 * medida que exista en el catálogo para esa posición. Devuelve null si ninguna
 * puede absorberla: ahí sí hay que volver a buscar toda la tira.
 *
 * Se queda afuera lo que no es una tira de puros baños —orinales o espacios
 * libres—, porque ahí el ancho de un lugar no sale de las pilastras y el
 * reparto es otro.
 */
export function compensarPilastra(
  tramo: Tramo,
  config: Config,
  indice: number,
  anchoCm: number,
  /** las que el vendedor ya clavó: esas no se tocan */
  fijas: number[] = [],
): { pilastras: number[]; cabinas: Cabina[] } | null {
  const actual = tramo.pilastras
  const n = tramo.cabinas.length
  if (!actual || actual.length !== n + 1) return null
  if (tramo.cabinas.some((c) => c.tipo === 'orinal' || esEspacioLibre(c))) return null
  if (indice < 0 || indice > n) return null

  const delta = Math.round((anchoCm - (actual[indice] ?? 0)) * 10) / 10
  if (delta === 0) return null

  /** las medidas de catálogo que se pueden poner en esa frontera */
  const posibles = (k: number): number[] =>
    anchosPilastraEn(k === 0 || k === n, config.modelo, actual[k])

  // de adentro hacia afuera: la de al lado primero
  const orden: number[] = []
  for (let d = 1; d <= n; d++) {
    if (indice - d >= 0) orden.push(indice - d)
    if (indice + d <= n) orden.push(indice + d)
  }

  for (const j of orden) {
    if (j === indice || fijas.includes(j)) continue
    // la frontera de la cabina accesible plantada no lleva pilastra de tira
    if ((actual[j] ?? 0) <= 0) continue
    const quiere = Math.round(((actual[j] ?? 0) - delta) * 10) / 10
    if (quiere <= 0 || !posibles(j).includes(quiere)) continue

    const pilastras = [...actual]
    pilastras[indice] = anchoCm
    pilastras[j] = quiere
    return { pilastras, cabinas: anchosConPilastras(tramo, pilastras) }
  }
  return null
}

/**
 * El ancho de cada cabina con un juego de pilastras dado. No busca nada: las
 * medidas son las que se le pasan.
 *
 * La cabina accesible PLANTADA no se recalcula: su ancho no sale de las
 * pilastras de la tira —su frontera vale 0— sino de la medida que se le pidió.
 */
export function anchosConPilastras(tramo: Tramo, pilastras: number[]): Cabina[] {
  const lugares = lugaresDe(tramo.cabinas)
  const arranca = tramo.cabinas[0]?.tipo === 'accesible' && (tramo.pilastras?.[0] ?? 0) === 0
  const pil = (k: number) => pilastras[k] ?? 0
  return tramo.cabinas.map((c, i) => {
    if (c.tipo === 'accesible' && (arranca || i === tramo.cabinas.length - 1)) return c
    const { izq, der } = ladosDeCabina(lugares, pil, i, arranca)
    return { ...c, anchoCm: snap(izq + c.puerta.anchoCm + der) }
  })
}

/**
 * Si el rincón de la cabina accesible de esa punta hay que armarlo en
 * SÁNDWICH: dos pilastras canto con canto con una costilla por detrás de la
 * junta, que es la que las amarra.
 *
 * Pasa cuando el relleno ya no se puede juntar con la lateral —las dos sumadas
 * se pasan de la pilastra más ancha del modelo— pero todavía entra en la
 * familia de las pilastras. Pasado ese tope el relleno ya es un PANEL, que sí
 * apoya contra la lateral y no necesita nada.
 *
 * Vale para cualquier ancho de lateral: acá el soporte no lo pide el tamaño de
 * la pieza sino la junta, así que no se mira el mínimo de los 50 cm.
 */
export function rinconEnSandwich(tramo: Tramo, config: Config, k: number): boolean {
  if (!esVariacionPanel(config.tipologia)) return false
  const n = tramo.cabinas.length
  const i = tramo.cabinas.findIndex((c) => c.tipo === 'accesible')
  if (i < 0) return false
  // de qué punta es el rincón: la misma que elige `lado` en el dibujo. Con
  // una sola cabina las dos puntas son la suya, y el rincón es el de arranque
  if (k !== (i === 0 ? 0 : n)) return false
  const f = frenteAccesible(tramo.cabinas[i], config)
  if (f.juntada || f.frente <= 0) return false
  // Dos piezas canto con canto, venga de donde venga: porque juntas se pasan
  // de la pilastra más ancha del modelo, o porque la lateral se eligió a mano
  // y no se junta. Pasado ese tope el relleno ya es un PANEL y no pide nada.
  if (familiaDelFrente(f.frente, config.modelo) !== 'PL') return false
  // Pero el soporte lo sigue mandando el TAMAÑO (Dayanna, 8-dic-2026: *"me
  // agrega la costilla que solo va en pl mayores de 40cm"*). Un rincón de dos
  // piezas chicas —una de 17 y una de 10— no lleva nada: la costilla arranca
  // donde arranca para cualquier otra pieza del frente.
  return f.pilastra >= PIEZA_PIDE_COSTILLA_CM || f.frente >= PIEZA_PIDE_COSTILLA_CM
}

/**
 * Qué soporte lleva la pilastra de la frontera `k`, o null si no pide ninguno.
 *
 * Solo las PUNTAS —la de esquina y la que apoya contra muro— y solo pasadas
 * los 55 cm: una central trabaja agarrada de los paneles de sus dos cabinas.
 * Sin nada elegido sale la COSTILLA, que es lo que manda la regla.
 */
export function soporteDe(tramo: Tramo, config: Config, k: number): Soporte | null {
  const n = tramo.cabinas.length
  if (k !== 0 && k !== n) return null
  const { anchoCm } = pilastraDePunta(tramo, config, k)
  // El rincón en sándwich pide costilla aunque la lateral sea chica: lo que
  // hay que amarrar es la junta entre las dos piezas, no la pieza.
  if (!anchoCm) return null
  if (anchoCm < PIEZA_PIDE_COSTILLA_CM && !rinconEnSandwich(tramo, config, k)) return null
  const elegido = tramo.soportes?.[k] ?? 'costilla'
  // El sándwich es panel + pilastra, así que solo existe en el Tipo C. Si un
  // plano viejo lo trae en otra tipología, cae en la costilla.
  if (elegido === 'sandwich' && !haySandwich(config)) return 'costilla'
  return elegido
}

/** si esta tipología admite sándwich: solo el Tipo C, que es el que lleva panel */
export function haySandwich(config: Config): boolean {
  return config.tipologia === 'PMR'
}

/**
 * La pilastra que de verdad va en esa punta, y si vive en el frente del cuarto
 * accesible.
 *
 * En las "variación panel" la punta donde está plantado el cuarto NO tiene
 * pilastra de tira —vale 0, porque ahí la tira todavía no empezó—: la que topa
 * contra el muro es la pilastra LATERAL del frente del cuarto, que se guarda
 * aparte. Sin esto, una lateral de 50 o de 70 nunca pedía soporte, que es lo
 * que reportó Dayanna el 5-oct-2026.
 */
export function pilastraDePunta(
  tramo: Tramo,
  config: Config,
  k: number,
): { anchoCm: number; enFrenteMr: boolean } {
  const n = tramo.cabinas.length
  const i = tramo.cabinas.findIndex((c) => c.tipo === 'accesible')
  const plantadoAcá = i >= 0 && ((k === 0 && i === 0) || (k === n && i === n - 1))
  if (esVariacionPanel(config.tipologia) && plantadoAcá) {
    return { anchoCm: frenteAccesible(tramo.cabinas[i], config).pilastra, enFrenteMr: true }
  }
  return { anchoCm: tramo.pilastras?.[k] ?? config.anchoPilastraCm, enFrenteMr: false }
}

/** de cuánto es la pieza de ese soporte; el refuerzo no lleva pieza */
export function anchoDeSoporte(tipo: Soporte): number {
  if (tipo === 'costilla') return COSTILLA_MINIMA_CM
  if (tipo === 'sandwich') return PILASTRA_MINIMA_CM
  return 0
}

export interface SoporteDePunta {
  /** la frontera de la pilastra que lo lleva */
  frontera: number
  tipo: Soporte
  /** lo que mide la pieza, en cm; 0 en el refuerzo, que es herraje */
  anchoCm: number
  /** la pilastra a la que da soporte */
  pilastraCm: number
  /** si esa pilastra es la lateral del frente del cuarto accesible */
  enFrenteMr: boolean
}

/** todos los soportes de un tramo, para dibujarlos y para el despiece */
export function soportesDe(tramo: Tramo, config: Config): SoporteDePunta[] {
  const salida: SoporteDePunta[] = []
  for (const k of [0, tramo.cabinas.length]) {
    const tipo = soporteDe(tramo, config, k)
    if (!tipo) continue
    const { anchoCm, enFrenteMr } = pilastraDePunta(tramo, config, k)
    salida.push({
      frontera: k,
      tipo,
      anchoCm: anchoDeSoporte(tipo),
      pilastraCm: anchoCm,
      enFrenteMr,
    })
  }
  return salida
}

/**
 * Volver a modular la tira entera con una o varias pilastras puestas a mano.
 *
 * Es el plan B de `compensarPilastra`: cuando la vecina no puede absorber la
 * diferencia, el buscador reparte de nuevo respetando lo que el cliente ya
 * eligió. Vive acá y no en la pantalla porque lo necesitan DOS: el que aplica
 * el cambio y el menú de medidas, que tiene que saber de antemano si una
 * medida va a entrar para no ofrecerla en falso.
 *
 * El tramo y la frontera llegan COMO SE VEN. El buscador, en cambio, arma
 * siempre la tira al derecho —la accesible primero y los orinales al final—,
 * así que en un área invertida hay que dar vuelta las dos cosas antes de
 * pedirle nada. Sin esto, en un área invertida con orinales la frontera que
 * se tocaba caía dentro del campo de orinales, donde no hay pilastras: el
 * buscador la ignoraba y el plano no cambiaba ni avisaba (Dayanna,
 * 9-dic-2026: *"acá no me deja cambiar la pl de 10 a 30 y la de 45 a 24"*).
 *
 * Lo que devuelve queda al derecho, que es como lo espera quien llama.
 */
export function remodularTira(
  tramo: Tramo,
  config: Config,
  llevaAccesible: boolean,
  indice: number,
  anchoCm: number,
  /** el ancho de cada frontera, o null donde el buscador puede decidir */
  clavadas: (number | null)[],
  pais: Pais,
) {
  const alDerecho = tramo.espejo ? invertirTramo(tramo) : tramo
  const n = alDerecho.cabinas.length
  const k = tramo.espejo ? n - indice : indice
  const fijas = tramo.espejo ? [...clavadas].reverse() : clavadas
  const extremo = k === 0 || k === n
  const pedido = pedidoDeModulacion(alDerecho, config, llevaAccesible)
  const muros = pedido.murosPilastra
  return modularConCatalogo(
    alDerecho.claroCm,
    n,
    muros,
    muros < 2,
    {
      pilInterna: extremo ? undefined : anchoCm,
      pilExtremo: extremo ? anchoCm : undefined,
      pilastraIndice: k,
      pilastras: fijas,
      // las puertas ya elegidas NO se tocan: mover una pilastra mueve pilastras
      puerta: config.puertaCm ?? alDerecho.cabinas.find((c) => c.tipo === 'normal')?.puerta.anchoCm,
      puertaAccesible:
        config.puertaAccesibleCm ?? alDerecho.cabinas.find((c) => c.tipo === 'accesible')?.puerta.anchoCm,
    },
    {
      muroInicio: alDerecho.muroInicio,
      muroFin: alDerecho.muroFin,
      accesible: llevaAccesible,
      profundidadCm: config.profundidadCm,
      anchoAccesibleMinCm: anchoAccesibleDe(config),
      // el cuarto PMR, o la cabina accesible de una "variación panel", no
      // negocian su ancho tampoco al volver a modular
      cuartoPmrCm: pedido.cuartoCm,
      cuartoComeMuro: pedido.cuartoComeMuro,
      // los orinales de la tira: sin esto el buscador los trata como baños con puerta
      mingitorios: alDerecho.cabinas.filter((c) => c.tipo === 'orinal').length,
      anchoOrinalCm: config.anchoOrinalCm,
      anchosOrinalCm: config.anchosOrinalCm,
      cierreMingitorio: !alDerecho.muroFin && alDerecho.cabinas[n - 1]?.tipo === 'orinal',
      pais,
    },
  )
}

/**
 * Si esa medida se puede poner en esa frontera.
 *
 * Pregunta lo MISMO que va a pasar al elegirla: primero si la vecina absorbe
 * la diferencia y, si no, si el buscador logra repartir la tira de nuevo. El
 * menú apagaba medidas que sí entraban porque solo miraba lo primero.
 */
export function cabeLaPilastra(
  tramo: Tramo,
  config: Config,
  indice: number,
  anchoCm: number,
  pais: Pais,
): boolean {
  // la misma cuenta que hace App: si no, el menu diria una cosa y la pantalla otra
  const llevaAccesible = config.tipologia === 'PMR' || config.llevaAccesible === true
  const actual = tramo.pilastras?.[indice]
  if (actual === anchoCm) return true
  // una central no baja de 24, entre y todo: primero se mira si está PERMITIDA
  if (!anchosPilastraEn(indice === 0 || indice === tramo.cabinas.length, config.modelo, actual).includes(anchoCm)) return false
  const fijas = (tramo.pilastrasFijas ?? []).filter((k) => k !== indice)
  if (compensarPilastra(tramo, config, indice, anchoCm, fijas)) return true

  const n = tramo.cabinas.length
  const elegidas = [...new Set([...fijas, indice])]
  const clavadas = Array.from({ length: n + 1 }, (_, i) =>
    i === indice ? anchoCm : elegidas.includes(i) ? (tramo.pilastras?.[i] ?? null) : null,
  )
  const r = remodularTira(tramo, config, llevaAccesible, indice, anchoCm, clavadas, pais)
  if (!r) return false
  // Una tira que ya venía corta se puede seguir tocando para arreglarla; la que
  // cerraba bien no se deja romper. Es la misma regla que aplica App al guardar.
  return r.ajuste !== 'falta' || tramo.ajuste === 'falta'
}

/**
 * Las piezas de FRENTE de un tramo que pasan de la medida en la que hay que
 * darles soporte.
 *
 * Devuelve una descripción por pieza para poder avisarlo mientras se modula.
 * No cambia nada del plano: qué soporte se usa —costilla, refuerzo o sándwich—
 * y de qué medida lo decide el cliente en la cotización.
 */
export function piezasQuePidenCostilla(tramo: Tramo, config: Config): string[] {
  const avisos: string[] = []
  const n = tramo.cabinas.length

  // Las pilastras de PUNTA: son las de esquina y las que apoyan contra muro, y
  // son las que la regla manda reforzar desde los 50 cm. Las centrales no:
  // esas trabajan agarradas de los paneles de las dos cabinas.
  ;(tramo.pilastras ?? []).forEach((_a, k) => {
    if (k !== 0 && k !== n) return
    const { anchoCm: ancho, enFrenteMr } = pilastraDePunta(tramo, config, k)
    const enSandwich = rinconEnSandwich(tramo, config, k)
    if (!ancho || (ancho < PIEZA_PIDE_COSTILLA_CM && !enSandwich)) return
    const familia = familiaDelFrente(ancho, config.modelo)
    const contraMuro = k === 0 ? tramo.muroInicio : tramo.muroFin
    const donde = enFrenteMr
      ? 'lateral del frente de la accesible'
      : `${k === 0 ? 'de arranque' : 'de cierre'}${contraMuro ? ' (a muro)' : ' (de esquina)'}`
    avisos.push(enSandwich
      ? `El rincón ${donde}, de ${ancho} + ${frenteAccesible(tramo.cabinas[k === 0 ? 0 : n - 1], config).frente} cm en sándwich`
      : `${familia === 'PN' ? 'El panel' : 'La pilastra'} ${donde}, de ${ancho} cm`)
  })

  // y la pieza del frente de la cabina accesible, en las "variación panel".
  // Si ese rincón ya salió arriba como SÁNDWICH no se repite: aquel aviso
  // nombra las dos piezas —la lateral y el relleno— y es el mismo rincón.
  if (esVariacionPanel(config.tipologia)) {
    const i = tramo.cabinas.findIndex((c) => c.tipo === 'accesible')
    const acc = i >= 0 ? tramo.cabinas[i] : undefined
    if (acc && !rinconEnSandwich(tramo, config, i === 0 ? 0 : n)) {
      const f = frenteAccesible(acc, config)
      if (f.frente >= PIEZA_PIDE_COSTILLA_CM) {
        const familia = familiaDelFrente(f.frente, config.modelo)
        avisos.push(`${familia === 'PN' ? 'El panel' : 'La pilastra'} del frente de la accesible, de ${f.frente} cm`)
      }
    }
  }
  return avisos
}

/**
 * Las pilastras CENTRALES que quedaron por debajo del mínimo de la regla.
 *
 * El buscador solo baja de 24 cuando con 24 no hay forma de cerrar el claro, y
 * a mano se puede forzar desde el menú de medidas. En los dos casos el plano
 * tiene que decirlo: una central angosta carga los paneles de las dos cabinas
 * que tiene a los lados y producción quiere verla señalada, no descubrirla.
 *
 * Las de punta no entran acá: esas tienen su propia regla —esquina de 24, a
 * muro sin mínimo— y su propio aviso, el de la costilla.
 */
export function centralesAngostas(tramo: Tramo, config: Config): string[] {
  const n = tramo.cabinas.length
  const lugares = lugaresDe(tramo.cabinas)
  const cuarto = ladoDelCuarto(tramo, config)
  const indiceCuarto = cuarto === 'inicio' ? 0 : cuarto === 'fin' ? n - 1 : -1
  const avisos: string[] = []
  ;(tramo.pilastras ?? []).forEach((ancho, k) => {
    if (k <= 0 || k >= n || !ancho || ancho >= PILASTRA_MINIMA_CM) return
    // donde va mampara de mingitorio no hay pilastra que juzgar, y la que
    // cierra la tira contra el campo —o contra el cuarto— es LATERAL, no central
    if (esMingitorioEn(tramo, k)) return
    if (ladoDePilastra(lugares, k, indiceCuarto) !== 'mitades') return
    avisos.push(`entre la cabina ${k} y la ${k + 1}, de ${ancho} cm`)
  })
  return avisos
}

/**
 * La medida que toma una pieza al arrastrarla, desde donde estaba cuando se
 * la agarró.
 *
 * El `delta` es el recorrido ENTERO del puntero desde que se apretó el botón,
 * no lo que se movió desde el evento anterior: el navegador manda decenas de
 * eventos por segundo y todos traen la posición absoluta. Por eso el ancla es
 * `ancho0`, la medida de arranque, y no la de ahora. Sumarle el recorrido a la
 * medida actual lo cuenta una vez por evento: la pieza se dispara hasta el tope
 * del catálogo y ahí parece que se trabó, porque ya no hay medida más grande.
 *
 * `factor` es cuánto crece la pieza por centímetro de puntero: 2 en una
 * pilastra —crece por los dos lados— y 1 en el ancho libre de un orinal.
 *
 * Vive acá, y no en el componente, para poder fijarlo en una prueba: el bug
 * era de la cuenta, no del dibujo.
 */
export function anchoTrasArrastre(
  ancho0: number,
  deltaCm: number,
  factor: number,
  opciones?: number[],
): number {
  const deseado = ancho0 + deltaCm * factor
  return opciones && opciones.length ? medidaCercana(opciones, deseado) : deseado
}

/** la frontera k lleva mampara de mingitorio en vez de pilastra */
function esMingitorioEn(tramo: Tramo, k: number): boolean {
  return tramo.cabinas[k - 1]?.tipo === 'orinal' && tramo.cabinas[k]?.tipo === 'orinal'
}

/** la profundidad del lugar, que nunca puede ser menor que la de la cabina */
export function profundidadDelLugar(config: Config): number {
  return Math.max(config.profundidadLugarCm ?? config.profundidadCm, config.profundidadCm)
}

/** cuántas pilastras lleva un tramo: una por divisor interno y una en cada extremo */
/**
 * Un lugar de la tira, visto desde las piezas que lo rodean.
 */
export interface Lugar {
  /** es un orinal: entre dos de ellos va mampara, no pilastra */
  orinal: boolean
  /** es un ESPACIO LIBRE: un hueco sin puerta, que no llega a ser cabina */
  libre: boolean
}

/**
 * Un lugar SIN PUERTA que no es orinal ni el cuarto accesible no es una cabina:
 * es un ESPACIO LIBRE. Se deja abierto a propósito —un paso, un lavamanos, una
 * columna que se respeta— y por eso no se modula como cabina: no pide puerta y
 * se lleva lo que sobre del claro.
 */
export function esEspacioLibre(c: Cabina): boolean {
  return c.tipo !== 'orinal' && c.tipo !== 'accesible' && c.puerta.tipo === 'ninguna'
}

/** la frontera k cae entre dos orinales: ahí va mampara, no pilastra */
function entreDosOrinales(lugares: Lugar[], k: number): boolean {
  return k > 0 && k < lugares.length && lugares[k - 1].orinal && lugares[k].orinal
}

export function lugaresDe(cabinas: Cabina[]): Lugar[] {
  return cabinas.map((c) => ({ orinal: c.tipo === 'orinal', libre: esEspacioLibre(c) }))
}

/**
 * De quién es la pilastra de la frontera `k`: entera de la cabina de la
 * IZQUIERDA, entera de la de la DERECHA, o media para cada una.
 *
 * Casi todas se parten por la mitad: son las CENTRALES, que el dibujo pone a
 * caballo del corte. Van enteras para un solo lado —son LATERALES— cuando del
 * otro lado no hay una cabina que las comparta:
 *
 *   · las dos de punta, que apoyan contra el muro;
 *   · la que separa la tira de baños del campo de orinales, de cualquiera de
 *     los dos lados: el campo empieza DESPUÉS de ella o termina ANTES, pero
 *     nunca se la reparte con un orinal;
 *   · la que sale del CUARTO ACCESIBLE, que cierra con su propio divisor;
 *   · la que toca un ESPACIO LIBRE: ahí no hay cabina que se lleve la mitad,
 *     así que apoya entera del lado de la cabina que sí tiene puerta.
 *
 * Esta es la ÚNICA cuenta de laterales que hay: de acá salen tanto el ancho de
 * cada cabina como el centro con el que se dibuja la pilastra. Cuando estaba
 * copiada en el dibujo, en el PDF y en las cotas, se desincronizaron.
 */
export function ladoDePilastra(
  lugares: Lugar[],
  k: number,
  /** en qué lugar está el cuarto accesible, o -1 si el área no lo lleva */
  indiceCuarto = -1,
): 'izq' | 'der' | 'mitades' {
  const n = lugares.length
  if (k <= 0) return 'der'
  if (k >= n) return 'izq'
  if (!lugares[k - 1].orinal && lugares[k].orinal) return 'izq'
  // Y lo mismo con el campo del otro lado, que es como queda un área
  // invertida: ahí el campo TERMINA antes de la pilastra, así que la pieza
  // apoya entera del lado de los baños, que ahora es la derecha. Sin esta
  // línea la pilastra que cierra el campo salía central: media se la comía el
  // último orinal y la primera cabina de baños quedaba media pilastra corta.
  if (lugares[k - 1].orinal && !lugares[k].orinal) return 'der'
  // La que separa el cuarto de la tira es LATERAL, y apoya del lado de la
  // TIRA: si el cuarto arranca, hacia la derecha; si el cuarto cierra —área
  // invertida—, hacia la izquierda.
  if (indiceCuarto >= 0 && k === indiceCuarto + 1) return 'der'
  if (indiceCuarto >= 0 && k === indiceCuarto && indiceCuarto === n - 1) return 'izq'
  if (lugares[k - 1].libre && !lugares[k].libre) return 'der'
  if (lugares[k].libre && !lugares[k - 1].libre) return 'izq'
  return 'mitades'
}

/**
 * Lo que cada cabina se lleva de las piezas que tiene a los lados.
 *
 * Una pilastra central la comparten las dos cabinas vecinas, media para cada
 * una; una lateral va entera de un solo lado. Quién es cuál lo decide
 * `ladoDePilastra`.
 */
export function ladosDeCabina(
  lugares: Lugar[],
  pilastra: (k: number) => number,
  i: number,
  /**
   * La primera cabina es el CUARTO PMR. Su pilastra no se parte entre los dos
   * lados: cierra el cuarto y arranca la tira, así que va entera del lado de la
   * cabina. Partida, el dibujo se come media pilastra del cuarto y el cuarto
   * deja de medir lo que dice su cota.
   */
  arrancaElCuarto = false,
): { izq: number; der: number } {
  const cuarto = arrancaElCuarto ? 0 : -1
  const lado = (k: number) => ladoDePilastra(lugares, k, cuarto)
  // la frontera izquierda de la cabina es la i; si la pilastra es de la cabina
  // de la derecha, esa cabina es justamente esta
  const dIzq = lado(i)
  const izq = dIzq === 'der' ? pilastra(i) : dIzq === 'izq' ? 0 : pilastra(i) / 2
  const dDer = lado(i + 1)
  const der = dDer === 'izq' ? pilastra(i + 1) : dDer === 'der' ? 0 : pilastra(i + 1) / 2
  return { izq, der }
}

/** si la tira arranca con el cuarto PMR, que no comparte su pilastra */
export function arrancaElCuartoPmr(tramo: Tramo, config: Config): boolean {
  return llevaAccesibleSiempre(config.tipologia) && tramo.cabinas[0]?.tipo === 'accesible'
}

/**
 * El cuarto accesible cierra la tira en vez de arrancarla.
 *
 * Pasa al INVERTIR el área: el cuarto se va al otro extremo. Todo lo que vale
 * para el cuarto —que contra ese muro no va pilastra, que la que lo separa de
 * la tira es lateral, que su panel es el del divisor— sigue valiendo, pero
 * mirando hacia el otro lado.
 */
export function cierraElCuartoPmr(tramo: Tramo, config: Config): boolean {
  const n = tramo.cabinas.length
  return llevaAccesibleSiempre(config.tipologia) && n > 1 && tramo.cabinas[n - 1]?.tipo === 'accesible'
}

/** en qué punta está el cuarto accesible, o null si el área no lo lleva */
export function ladoDelCuarto(tramo: Tramo, config: Config): 'inicio' | 'fin' | null {
  if (arrancaElCuartoPmr(tramo, config)) return 'inicio'
  if (cierraElCuartoPmr(tramo, config)) return 'fin'
  return null
}

/**
 * Voltea un tramo como en un espejo: la última cabina pasa a ser la primera,
 * las puertas cambian de mano y los muros se intercambian.
 *
 * NO re-modula: son las mismas piezas en otro orden, así que el despiece tiene
 * que salir idéntico. El PANEL sí se corre una posición, porque cada cabina
 * guarda el divisor que tiene A SU DERECHA y al espejar ese divisor pasa a
 * quedarle a la izquierda, o sea que es el de la cabina anterior.
 */
export function invertirTramo(tramo: Tramo): Tramo {
  const alReves = [...tramo.cabinas].reverse()
  const paneles = alReves.map((_, i) => alReves[i + 1]?.panel ?? tramo.cabinas[0].panel)
  return {
    ...tramo,
    muroInicio: tramo.muroFin,
    muroFin: tramo.muroInicio,
    pilastras: tramo.pilastras ? [...tramo.pilastras].reverse() : undefined,
    cabinas: alReves.map((c, i) => ({
      ...c,
      puerta: { ...c.puerta, mano: c.puerta.mano === 'der' ? 'izq' : 'der' },
      panel: paneles[i],
    })),
  }
}

/** entre dos orinales va un mingitorio, no una pilastra ni un panel de cabina */
function entreOrinales(tramo: Tramo, i: number): boolean {
  return tramo.cabinas[i]?.tipo === 'orinal' && tramo.cabinas[i + 1]?.tipo === 'orinal'
}

/**
 * Si la frontera k cae DENTRO del campo de orinales, donde no hay pilastras: las
 * de entre dos orinales y las puntas del propio campo.
 *
 * La frontera entre el último baño y el primer orinal NO es del campo: ahí va la
 * pilastra lateral con la que cierra la tira de baños.
 */
export function fronteraDeOrinal(tramo: Tramo, k: number): boolean {
  const n = tramo.cabinas.length
  if (k <= 0) return tramo.cabinas[0]?.tipo === 'orinal'
  if (k >= n) return tramo.cabinas[n - 1]?.tipo === 'orinal'
  return tramo.cabinas[k - 1]?.tipo === 'orinal' && tramo.cabinas[k]?.tipo === 'orinal'
}

/**
 * Una tira que termina en orinal y no tiene muro de ese lado cierra con un
 * MINGITORIO, no con pilastra terminal más panel de cierre: es como lo arma el
 * Constructor viejo. Se reconoce por la pieza que quedó en esa frontera.
 */
export function cierraConMingitorio(tramo: Tramo): boolean {
  const n = tramo.cabinas.length
  if (n === 0 || tramo.muroFin) return false
  if (tramo.cabinas[n - 1].tipo !== 'orinal') return false
  const ultima = tramo.pilastras?.[n]
  return ultima === undefined || ultima <= GRUESO_MG_CM + 0.01
}

/**
 * Lo mismo que `cierraConMingitorio` pero del otro lado: el campo de orinales
 * ARRANCA la tira y ese extremo no topa contra pared, así que lleva mampara de
 * cierre. Pasa al invertir el área.
 */
export function arrancaConMingitorio(tramo: Tramo): boolean {
  const n = tramo.cabinas.length
  if (n === 0 || tramo.muroInicio) return false
  if (tramo.cabinas[0].tipo !== 'orinal') return false
  const primera = tramo.pilastras?.[0]
  return primera === undefined || primera <= GRUESO_MG_CM + 0.01
}

/**
 * El claro que ocupa un campo de solo orinales. Acá el claro NO se pide: lo
 * define la cantidad de orinales y su ancho, porque la tira no lleva pilastras
 * que puedan absorber una diferencia. Son los espacios, las mamparas que los
 * separan, la de cierre si ese lado no topa contra pared, y el herraje de los
 * muros que sí toca.
 */
export function claroDeOrinales(
  cantidad: number,
  anchoOrinalCm: number,
  muroInicio: boolean,
  muroFin: boolean,
): number {
  const muros = (muroInicio ? 1 : 0) + (muroFin ? 1 : 0)
  return (
    cantidad * anchoOrinalCm +
    Math.max(0, cantidad - 1) * GRUESO_MG_CM +
    (muroFin ? 0 : GRUESO_MG_CM) +
    (muroInicio ? 0 : GRUESO_MG_CM) +
    muros
  )
}

/**
 * La mampara que va a la DERECHA de la cabina `i`, o null si ahí no va ninguna.
 *
 * Va contando cuántas la preceden en la tira para poder pedir la medida que el
 * vendedor eligió para esa posición. La regla de cuándo lleva mampara es la
 * misma del despiece y de la cotización: entre dos orinales, y una más si la
 * tira termina en orinal contra un extremo sin muro. Se resuelve en un solo
 * lugar para que el plano, el PDF y el CSV no puedan discrepar.
 */
export function mamparaEn(tramo: Tramo, config: Config, i: number): MedidaMG | null {
  let n = 0
  for (let k = 0; k < tramo.cabinas.length; k++) {
    if (tramo.cabinas[k].tipo !== 'orinal') continue
    const esUltima = k === tramo.cabinas.length - 1
    const lleva =
      tramo.cabinas[k + 1]?.tipo === 'orinal' || (esUltima && cierraConMingitorio(tramo))
    if (!lleva) continue
    if (k === i) return mamparaDe(config, n)
    n++
  }
  return null
}

export function pilastrasDe(tramo: Tramo): number {
  const n = tramo.cabinas.length
  if (n === 0) return 0
  // una por frontera, menos las que caen en el campo de orinales
  let cuantas = 0
  for (let k = 0; k <= n; k++) if (!fronteraDeOrinal(tramo, k)) cuantas += 1
  return cuantas
}

/**
 * El alto de la pilastra que está en la frontera `k`.
 *
 * Separa la cabina k−1 de la k, y es una sola pieza: lleva la más alta de las
 * dos. Con una regadera en un área Estándar eso da 180 de los dos lados.
 */
export function altoPilEntre(tramo: Tramo, k: number, config: Config): number {
  return altoEntre(config, 'pilastra', tramo.cabinas[k - 1]?.tipo, tramo.cabinas[k]?.tipo)
}

/**
 * El alto de CADA panel divisor del tramo, en el mismo orden en que los cuenta
 * `panelesDe`. Antes alcanzaba con el número —todos medían igual—, pero una
 * regadera sube el suyo a 180 y los demás se quedan donde estaban.
 */
export function altosDePaneles(tramo: Tramo, config: Config): number[] {
  const n = tramo.cabinas.length
  if (n === 0) return []
  const alto = (i: number, j: number) =>
    altoEntre(config, 'panel', tramo.cabinas[i]?.tipo, tramo.cabinas[j]?.tipo)
  const altos: number[] = []
  for (let i = 0; i < n - 1; i++) if (!entreOrinales(tramo, i)) altos.push(alto(i, i + 1))
  // Un orinal contra el extremo abierto no lleva panel de cierre, ni al final
  // ni al PRINCIPIO: ese lado lo cierra su propia mampara. La punta de arranque
  // no lo miraba, y al invertir un área —el campo de orinales queda adelante—
  // la cotización cobraba un panel de más y ninguna mampara.
  if (!tramo.muroInicio && tramo.cabinas[0]?.tipo !== 'orinal') altos.push(alto(0, 0))
  if (!tramo.muroFin && tramo.cabinas[n - 1]?.tipo !== 'orinal') altos.push(alto(n - 1, n - 1))
  return altos
}

export function panelesDe(tramo: Tramo): number {
  const n = tramo.cabinas.length
  if (n === 0) return 0
  let paneles = 0
  for (let i = 0; i < n - 1; i++) if (!entreOrinales(tramo, i)) paneles += 1
  // un orinal contra el extremo abierto no lleva panel de cierre: da a la nada,
  // y da igual que esté al final de la tira o al principio
  if (!tramo.muroInicio && tramo.cabinas[0]?.tipo !== 'orinal') paneles += 1
  if (!tramo.muroFin && tramo.cabinas[n - 1]?.tipo !== 'orinal') paneles += 1
  return paneles
}

/** área de solo orinales: cada "cabina" es un orinal de 60 cm, sin puerta */
function orinales(cantidad: number): Cabina[] {
  return Array.from({ length: Math.max(1, cantidad) }, () => {
    const c = nuevaCabina(60, 'orinal')
    c.puerta = { ...c.puerta, tipo: 'ninguna' }
    return c
  })
}

export function crearTramos(tipologiaId: TipologiaId, claroCm: number, cantidad: number, config: Config, pais: Pais = 'CR'): Tramo[] {
  const tipo = tipologia(tipologiaId)
  // Antes la accesible salía de la tipología. Ahora es una pregunta aparte: el
  // vendedor dice si el área la lleva. Los proyectos viejos no traen el dato,
  // así que ahí se sigue deduciendo de la tipología.
  // En el PMR el cuarto accesible ES la tipología: no es una pregunta aparte,
  // va siempre. En las demás lo decide el vendedor.
  const conAccesible = llevaAccesibleSiempre(tipologiaId) || config.llevaAccesible === true
  const soloOrinales = esSoloOrinales(tipologiaId)
  /**
   * Los orinales se suman APARTE de las cabinas y van a un costado, como en el
   * Constructor viejo: la cantidad que pidió el vendedor son baños cerrados, y
   * los orinales se agregan al final de la tira. Entre dos orinales va una
   * mampara, no una pilastra.
   */
  const nOrinales = soloOrinales ? 0 : Math.max(0, config.orinales ?? 0)
  return tipo.tramos.map((t, i) => {
    // el claro y la cantidad que dio el vendedor van al tramo principal;
    // los secundarios arrancan con una medida de partida que después se arrastra
    const esPrincipal = i === tipo.principal
    const cant = esPrincipal ? cantidad : 2
    // los orinales solo van en el tramo principal, al costado de los baños
    const ming = esPrincipal ? nOrinales : 0
    const total = cant + ming
    // En un área de solo orinales el vendedor da la cantidad, no el claro: la
    // tira mide los orinales, las mamparas que los separan y las dos pilastras
    // de los extremos, que también son piezas de catálogo.
    const murosT = (t.muroInicio ? 1 : 0) + (t.muroFin ? 1 : 0)
    const anchoOrinal = config.anchoOrinalCm && config.anchoOrinalCm > 0 ? config.anchoOrinalCm : 60
    // Un área de solo orinales no lleva pilastras: son los espacios y los
    // mingitorios que los separan, más el de cierre si ese lado no tiene muro.
    const claroOrinales = claroDeOrinales(cant, anchoOrinal, t.muroInicio, t.muroFin)
    const claroTramo = soloOrinales ? claroOrinales : esPrincipal ? claroCm : LARGO_SECUNDARIO_CM
    const base = {
      id: nuevoId('tramo'),
      nombre: t.nombre,
      orientacion: t.orientacion,
      claroCm: claroTramo,
      muroInicio: t.muroInicio,
      muroFin: t.muroFin,
    }
    // El cuarto PMR arranca contra el muro SIN pilastra: ese muro no se come el
    // medio centímetro de herraje, así que tampoco cuenta para el claro ajustado.
    // En una "variación panel" es al revés: el panel suma uno.
    const pedido = pedidoDeModulacion(t, config, conAccesible && esPrincipal)
    const planta = esPrincipal && pedido.cuartoCm > 0
    const sinPilastraInicio = planta && pedido.cuartoComeMuro
    // Cuando lo que se planta NO se come un muro —las "variación panel"— el
    // descuento entero se lo lleva el resto de la tira, panel incluido.
    const murosConPilastra = pedido.cuartoComeMuro
      ? Math.max(0, murosT - (sinPilastraInicio ? 1 : 0))
      : pedido.murosPilastra

    // La cabina accesible ya no tiene camino aparte: es una cabina con puerta
    // ancha, así que sale del mismo buscador que las demás.
    // Si el cliente pidió una medida de puerta, esa manda: el buscador solo
    // puede mover las pilastras. Es la regla del negocio, no una preferencia.
    const conCatalogo = modularConCatalogo(claroTramo, soloOrinales ? cant : total, murosConPilastra, pedido.extremoAbierto, { puerta: config.puertaCm, puertaAccesible: config.puertaAccesibleCm }, {
      muroInicio: t.muroInicio,
      muroFin: t.muroFin,
      modelo: config.modelo,
      profundidadCm: config.profundidadCm,
      accesible: conAccesible && esPrincipal,
      sinPilastraInicio,
      anchoAccesibleMinCm: anchoAccesibleDe(config),
      mingitorios: soloOrinales ? cant : ming,
      anchoOrinalCm: config.anchoOrinalCm,
      anchosOrinalCm: config.anchosOrinalCm,
      // si la tira termina en orinal y de ese lado no hay muro, cierra con mingitorio
      cierreMingitorio: !t.muroFin && (soloOrinales ? cant : ming) > 0,
      cierreMingitorioInicio: soloOrinales && !t.muroInicio,
      // el cuarto PMR, o la cabina accesible de una "variación panel", se
      // planta y solo se modula el resto
      cuartoPmrCm: planta ? pedido.cuartoCm : 0,
      cuartoComeMuro: pedido.cuartoComeMuro,
      pais,
    })
    // Con qué ancho de accesible se moduló esta tira: así la pantalla sabe
    // que el dibujo quedó viejo si esa medida cambia.
    const pedidoAcc = conAccesible && esPrincipal ? { anchoAccesiblePedidoCm: anchoAccesibleDe(config) } : {}
    if (!conCatalogo) {
      return {
        ...base,
        ...pedidoAcc,
        cabinas: soloOrinales
          ? orinales(cant)
          : modular(claroTramo, cant, conAccesible && esPrincipal ? anchoAccesibleDe(config) : 0, config.profundidadCm),
      }
    }
    return {
      ...base,
      ...pedidoAcc,
      cabinas: conCatalogo.cabinas,
      pilastras: conCatalogo.pilastras,
      canaletaCm: conCatalogo.canaletaCm,
      ajusteCm: conCatalogo.ajusteCm,
      ajuste: conCatalogo.ajuste,
      mensaje: conCatalogo.mensaje,
      avisoAccesible: conCatalogo.avisoAccesible,
    }
  })
}

export function bom(
  tramos: Tramo[],
  config: Config,
  precios: {
    moneda: Moneda
    tipoCambio: number
    tarifas?: TablaTarifas
    pais?: Pais
    /** cabinas de TODO el proyecto; México cambia de precio a partir de 10 */
    modulos?: number
  } = {
    moneda: 'USD',
    tipoCambio: 1,
  },
): RenglonBOM[] {
  const renglones: RenglonBOM[] = []
  const opciones = {
    modeloCodigo: config.modelo,
    // el país importa, y la línea también: en México un mismo color puede ser
    // Grupo 1 en Superior y Grupo 2 en LEEDER
    tier: tierDeColor(config.color, precios.pais, config.linea, config.acabado),
    moneda: precios.moneda,
    tipoCambio: precios.tipoCambio,
    tarifas: precios.tarifas,
    modulos: precios.modulos,
  }
  /**
   * Las piezas se agrupan por ANCHO Y ALTO, no solo por ancho: un cubículo de
   * regadera metido en un área Estándar lleva su puerta y su panel a 180
   * mientras el resto sigue en 150, y agrupando solo por ancho los dos se
   * cobrarían a la misma altura.
   */
  const clavePieza = (ancho: number, alto: number) => `${ancho}|${alto}`
  const leerClave = (clave: string) => clave.split('|').map(Number) as [number, number]
  const meter = (m: Map<string, number>, ancho: number, alto: number, cuantas = 1) => {
    const k = clavePieza(ancho, alto)
    m.set(k, (m.get(k) ?? 0) + cuantas)
  }
  // las alturas del ÁREA; cada pieza puede llevar otra si es de una regadera
  const alturas = alturasDeConfig(config)
  const puertas = new Map<string, number>()
  // Las pilastras ya no son todas del mismo ancho: la modulación elige la
  // medida de catálogo que le toca a cada posición, así que se cuentan por
  // ancho para que la cotización cobre los m² de verdad.
  const pilastrasPorAncho = new Map<string, number>()
  /**
   * Lo que va al frente pero NO es pilastra: pasado el tope del catálogo —120
   * cm de pilastra— la pieza que cierra es un PANEL. Se cuentan aparte porque
   * se cobran con la tarifa de panel y salen con su propio código.
   */
  const panelesDeFrentePorAncho = new Map<string, number>()
  /** los paneles divisores, por altura: una regadera los sube a 180 */
  const panelesPorAlto = new Map<number, number>()
  /** los paneles de cuarto PMR, que miden distinto que los de las cabinas normales */
  const panelesDelCuarto = new Map<string, number>()
  /**
   * Suma los paneles divisores del tramo, cada uno con SU altura. Con
   * `quitarUno` se descuenta el que reemplaza el panel del cuarto PMR: es el
   * que da contra la cabina accesible.
   */
  const sumarPaneles = (tramo: Tramo, quitarUno: boolean) => {
    const altos = altosDePaneles(tramo, config)
    if (quitarUno && altos.length) {
      const i = tramo.cabinas.findIndex((c) => c.tipo === 'accesible')
      altos.splice(i >= 0 && i < altos.length ? i : 0, 1)
    }
    for (const a of altos) panelesPorAlto.set(a, (panelesPorAlto.get(a) ?? 0) + 1)
  }
  /**
   * Las mamparas se cuentan DESDE LA TIRA, igual que las pilastras y las
   * puertas, y agrupadas por medida porque ya no tienen por qué ser todas
   * iguales. Antes salían de `config.orinales - 1`, un contador que en un área
   * de solo orinales vale 0 —los orinales son las cabinas, no un extra al
   * costado—, así que esas áreas se cotizaban VACÍAS: cero renglones.
   */
  const mamparasPorMedida = new Map<string, number>()

  for (const tramo of tramos) {
    const nCabinas = tramo.cabinas.length
    /**
     * En "variación panel" la cabina accesible se entra por el frente, y ese
     * frente tiene sus propias piezas —lateral, frente y cierre—. La pilastra
     * que la tira pone en esa punta NO se fabrica: la reemplazan esas tres. El
     * despiece ya lo hacía así; la cotización la seguía cobrando.
     */
    const iAcc = esVariacionPanel(config.tipologia)
      ? tramo.cabinas.findIndex((c) => c.tipo === 'accesible')
      : -1
    const saltar = iAcc === 0 ? 0 : iAcc >= 0 && iAcc === nCabinas - 1 ? nCabinas : -1

    /**
     * Se recorren las FRONTERAS, no un contador de pilastras.
     *
     * `tramo.pilastras` está indexado por frontera: una posición por cada
     * junta de la tira, de la 0 a la n. En las del campo de orinales no hay
     * pilastra, y lo que la tira guarda ahí es el GRUESO de la mampara —1.27
     * cm, el espesor de la hoja—, que no es ninguna pieza.
     *
     * Antes se contaba cuántas pilastras había y se leían las primeras tantas
     * posiciones. Con el campo de orinales al final daba igual, pero al
     * INVERTIR el área el campo queda al principio: se leían sus dos huecos
     * —uno vacío y el del grueso— y se perdían las últimas pilastras de
     * verdad. En la cotización salía una «Pilastra 1.27 × 210 cm» y faltaban
     * las buenas; el despiece, que camina la tira cabina por cabina, las
     * sacaba bien, así que los dos lados tampoco cuadraban.
     */
    for (let k = 0; k <= nCabinas; k++) {
      if (k === saltar) continue
      if (fronteraDeOrinal(tramo, k)) continue
      const ancho = tramo.pilastras?.[k] ?? config.anchoPilastraCm
      // Una pieza de ancho cero no existe. El despiece ya la saltaba; acá no, y
      // en el cuarto PMR se colaba una "pilastra de 0 cm" que además se cobraba
      // al precio de la más angosta.
      if (ancho <= 0) continue
      const donde = familiaDelFrente(ancho, config.modelo) === 'PN' ? panelesDeFrentePorAncho : pilastrasPorAncho
      meter(donde, ancho, altoPilEntre(tramo, k, config))
    }

    /**
     * El FRENTE de la cabina accesible en las tipologías "variación panel".
     *
     * Sus piezas no son fronteras de la tira, así que el recorrido de arriba no
     * las ve y la cotización las perdía: se cobraban las pilastras de la tira y
     * no las del cuarto. Salen de `frenteAccesible`, la misma función que usan
     * el plano y el despiece, que para eso vive acá.
     */
    if (esVariacionPanel(config.tipologia)) {
      const acc = tramo.cabinas.find((c) => c.tipo === 'accesible')
      if (acc) {
        const f = frenteAccesible(acc, config)
        for (const ancho of [f.pilastra, f.cierre]) {
          if (ancho > 0) meter(pilastrasPorAncho, ancho, altoPilEntre(tramo, 0, config))
        }
        // la pieza del frente es pilastra si entra en el catálogo, y panel si se pasa
        if (f.frente > 0) {
          const donde = familiaDelFrente(f.frente, config.modelo) === 'PN'
            ? panelesDeFrentePorAncho
            : pilastrasPorAncho
          meter(donde, f.frente, altoPilEntre(tramo, 0, config))
        }
      }
    }

    // La costilla y el sándwich son piezas de verdad: se cortan, se empacan y
    // se instalan, así que se cobran. Iban en el despiece y en lo que se manda
    // a Odoo, pero no en la cotización, y por eso los dos no cuadraban.
    for (const s of soportesDe(tramo, config)) {
      if (s.anchoCm <= 0) continue
      meter(pilastrasPorAncho, s.anchoCm, altoPilEntre(tramo, s.frontera, config))
    }
    // El panel del cuarto PMR es más largo que los otros, así que se cuenta
    // aparte: cobrarlo con el fondo de las demás cabinas sería cobrar de menos.
    const acc = config.tipologia === 'PMR' ? tramo.cabinas.find((c) => c.tipo === 'accesible') : undefined
    const delCuarto = acc ? divisorDelCuarto(acc, config, profundidadDelLugar(config)) : null
    if (delCuarto && delCuarto.panel > 0 && delCuarto.panel !== config.profundidadCm) {
      meter(panelesDelCuarto, delCuarto.panel, alturas.panel)
      sumarPaneles(tramo, true)
    } else {
      sumarPaneles(tramo, false)
    }
    // El divisor del cuarto es panel + puerta + ESTA pilastra, la que cierra
    // contra el muro del fondo. El despiece la emite y la cotización no la
    // cobraba: por eso en los proyectos con cuarto PMR faltaba justo una
    // pilastra. Sale 0 cuando el fondo no deja lugar para ella, y ahí no va.
    if (delCuarto && delCuarto.pilastra > 0) {
      meter(pilastrasPorAncho, delCuarto.pilastra, alturas.pilastra)
    }
    let nMg = 0
    const sumarMampara = () => {
      const mg = mamparaDe(config, nMg++)
      const clave = `${mg.anchoCm}x${mg.altoCm}`
      mamparasPorMedida.set(clave, (mamparasPorMedida.get(clave) ?? 0) + 1)
    }
    const arrancaMG = arrancaConMingitorio(tramo)
    tramo.cabinas.forEach((cab, i) => {
      if (cab.puerta.tipo === 'puerta' && cab.tipo !== 'orinal') {
        meter(puertas, cab.puerta.anchoCm, alturasDeCabina(config, cab.tipo).puerta)
      }
      if (cab.tipo !== 'orinal') return
      // Misma regla que el despiece: mampara entre dos orinales, y una más si la
      // tira termina —o arranca— en orinal contra un extremo sin muro.
      //
      // Lo que separa el campo de orinales de las cabinas de baño no es mampara
      // sino PANEL, así que ese orinal no suma ninguna.
      const esUltima = i === tramo.cabinas.length - 1
      const cierraElCampo =
        tramo.cabinas[i + 1] != null && tramo.cabinas[i + 1].tipo !== 'orinal'
      const lleva =
        tramo.cabinas[i + 1]?.tipo === 'orinal' ||
        (esUltima && cierraConMingitorio(tramo)) ||
        (i === 0 && arrancaMG)
      if (!lleva || cierraElCampo) return
      sumarMampara()
    })
    // La mampara que CIERRA el campo de orinales cuando el campo ARRANCA la
    // tira —el área invertida—. El recorrido no la puede sacar: cada cabina
    // cuenta el divisor que tiene a su derecha, y ésta va a la izquierda de la
    // primera. El despiece la emitía y la cotización no.
    if (arrancaMG) sumarMampara()
  }

  // Los orinales de los proyectos viejos no entraban en la tira: venían como un
  // contador aparte. Ahí se siguen contando así, pero solo si la tira no trae
  // ninguno, para no cobrarlos dos veces.
  if (mamparasPorMedida.size === 0 && config.orinales > 1) {
    const mg = mamparaDe(config, 0)
    mamparasPorMedida.set(`${mg.anchoCm}x${mg.altoCm}`, config.orinales - 1)
  }

  /**
   * Un proyecto de la planta de MEXICO vendido en otra moneda no tiene tarifa
   * exacta: sus colores salen del catalogo mexicano, con Grupo 1, Grupo 2,
   * Formica, y la lista en dolares o colones solo tiene linea y
   * especiales. El precio sale igual —los cuatro caen en especiales— pero se
   * marca como estimado para que se vea en la cotizacion en vez de pasar
   * callado.
   */
  const tarifaExacta = !(precios.pais === 'MX' && precios.moneda !== 'MXN')
  const codigoLinea = config.linea === 'SUPERIOR' ? 'SUP' : config.linea === 'TOUCHLESS' ? 'TL' : 'LDR'


  for (const [clave, cantidad] of [...puertas.entries()].sort()) {
    const [ancho, altoPt] = leerClave(clave)
    const piezaPt = { familia: 'PT' as const, anchoCm: ancho, altoCm: altoPt }
    renglones.push({
      sku: `${codigoLinea}-PT${ancho}`,
      clave: `PT${ancho}x${altoPt}`,
      descripcion: `Puerta ${ancho} × ${altoPt} cm`,
      tipo: 'Puerta',
      cantidad,
      precioUnit: precioPieza(piezaPt, opciones),
      m2Unit: m2DePieza(piezaPt, opciones),
      tarifaReal: tarifaExacta,
    })
  }
  // Un renglón por altura: los de las cabinas normales y, aparte, los de los
  // cubículos de regadera, que van más altos.
  for (const [altoPn, cantidad] of [...panelesPorAlto.entries()].sort((a, b) => a[0] - b[0])) {
    if (cantidad <= 0) continue
    const piezaDiv = { familia: 'PN' as const, anchoCm: config.profundidadCm, altoCm: altoPn }
    renglones.push({
      sku: `${codigoLinea}-PN${config.profundidadCm}`,
      clave: `PN${config.profundidadCm}x${altoPn}`,
      descripcion: `Panel divisor ${config.profundidadCm} × ${altoPn} cm`,
      tipo: 'Panel',
      cantidad,
      precioUnit: precioPieza(piezaDiv, opciones),
      m2Unit: m2DePieza(piezaDiv, opciones),
      tarifaReal: tarifaExacta,
    })
  }
  // Un panel de frente se cobra con la tarifa de PANEL, no de pilastra: es otra
  // pieza y otro precio por m².
  for (const [clave, cantidad] of [...panelesDeFrentePorAncho.entries()].sort()) {
    const [ancho, altoPn] = leerClave(clave)
    const piezaPN = { familia: 'PN' as const, anchoCm: ancho, altoCm: altoPn }
    renglones.push({
      sku: `${codigoLinea}-PN${ancho}`,
      clave: `PN${ancho}x${altoPn}`,
      descripcion: `Panel de frente ${ancho} × ${altoPn} cm`,
      tipo: 'Panel',
      cantidad,
      precioUnit: precioPieza(piezaPN, opciones),
      m2Unit: m2DePieza(piezaPN, opciones),
      tarifaReal: tarifaExacta,
    })
  }
  for (const [clave, cantidad] of [...panelesDelCuarto.entries()].sort()) {
    const [ancho, altoPn] = leerClave(clave)
    const piezaPN = { familia: 'PN' as const, anchoCm: ancho, altoCm: altoPn }
    renglones.push({
      sku: `${codigoLinea}-PN${ancho}`,
      clave: `PN${ancho}x${altoPn}`,
      descripcion: `Panel del cuarto accesible ${ancho} × ${altoPn} cm`,
      tipo: 'Panel',
      cantidad,
      precioUnit: precioPieza(piezaPN, opciones),
      m2Unit: m2DePieza(piezaPN, opciones),
      tarifaReal: tarifaExacta,
    })
  }
  const sufijoPil = config.montaje === 'PISO_TECHO' ? 'PT' : 'STD'
  for (const [clave, cantidad] of [...pilastrasPorAncho.entries()].sort()) {
    const [ancho, altoPl] = leerClave(clave)
    const piezaPL = { familia: 'PL' as const, anchoCm: ancho, altoCm: altoPl }
    renglones.push({
      sku: `${codigoLinea}-PI${sufijoPil}${ancho}`,
      clave: `PL${ancho}x${altoPl}`,
      descripcion: `Pilastra ${ancho} × ${altoPl} cm`,
      tipo: 'Pilastra',
      cantidad,
      precioUnit: precioPieza(piezaPL, opciones),
      m2Unit: m2DePieza(piezaPL, opciones),
      tarifaReal: tarifaExacta,
    })
  }
  // El riel de amarre tampoco se cotiza aparte: va dentro de la tarifa por m²,
  // igual que el herraje. Antes se sumaba un "Riel superior de aluminio" a
  // $14.50 el metro, un precio inventado que no existe en la lista.
  // El herraje NO se cotiza aparte: ya viene dentro de la tarifa por m² de las
  // piezas. Antes se agregaba un "Kit de herraje por cabina" de $26 (o $38) que
  // no existe en la lista de precios y que cobraba dos veces lo mismo.
  // Si hay que cobrar herraje EXTRA, va como renglón aparte con su código real
  // (KBDL, KCL, KTL…), no automático por cabina. Las piezas que de verdad lleva
  // el pedido las calcula el CIP, ya con el plano y la cotización hechos.
  for (const [clave, cantidad] of [...mamparasPorMedida.entries()].sort()) {
    const [ancho, alto] = clave.split('x').map(Number)
    const piezaMg = { familia: 'MG' as const, anchoCm: ancho, altoCm: alto }
    renglones.push({
      sku: `${codigoLinea}-MG${ancho}${alto}`,
      clave: `MG${ancho}x${alto}`,
      descripcion: `Mingitorio ${ancho} × ${alto} cm`,
      tipo: 'Mingitorio',
      cantidad,
      precioUnit: precioPieza(piezaMg, opciones),
      m2Unit: m2DePieza(piezaMg, opciones),
      tarifaReal: tarifaExacta,
    })
  }
  return renglones
}

export function totalBOM(renglones: RenglonBOM[]): number {
  return renglones.reduce((s, r) => s + r.cantidad * r.precioUnit, 0)
}

export const GRUESO = GRUESO_PILASTRA


/**
 * Qué pilastras hay que poner para que una cabina mida EXACTAMENTE lo pedido.
 *
 * La cabina no es una pieza: es la puerta más lo que le toca de la pilastra de
 * cada lado —media si es central, entera si es lateral—. Con una sola pilastra
 * muchas medidas no se pueden armar: para una cabina de 92 con puerta de 60
 * hacen falta 32 cm repartidos y no existe la pilastra de 32. Con la PAREJA sí:
 * 17 y 15. Por eso se buscan las dos a la vez.
 *
 * Las de punta no se tocan: esas cierran contra el muro. Entre dos soluciones
 * igual de buenas gana la que mueva menos piezas.
 *
 * Vive acá y no en el plano porque es la cuenta que decide la medida de la
 * cabina, y la tienen que dar igual la pantalla y cualquier prueba.
 */
/**
 * Lo que hay que mover para que una cabina mida EXACTAMENTE lo que se escribió.
 *
 * El ancho de una cabina no es una pieza: es el cuerpo —la puerta— más lo que
 * le toca de la pilastra de cada lado. Antes esto solo probaba las pilastras
 * INTERNAS, con la puerta y las puntas intocables, y por eso había medidas que
 * no se podían pedir: en un claro de 630 con siete cabinas, pedir 92 para la
 * primera daba 97,5, porque con la puerta clavada en 64 y la pilastra a muro
 * clavada en 24 la única que podía moverse aportaba de a media pilastra y
 * ninguna medida de catálogo caía en el número pedido (Dayanna, 23-nov-2026:
 * *"no me respeta el tamaño que escribo arriba, pongo 92 y me lo cambia a 97.5,
 * en lugar de adaptar el resto del claro o piezas para que calce"*).
 *
 * Ahora entran al reparto las tres piezas de la cabina: la pilastra de cada
 * lado —la de punta incluida, que contra pared no tiene mínimo— y la PUERTA.
 * Siguen siendo todas de catálogo, así que lo que sale se puede fabricar.
 *
 * El orden en que elige, cuando hay varias combinaciones:
 *
 *   1. la que da el número pedido EXACTO;
 *   2. entre ésas, la que menos mueve la puerta —sigue mandando ella—;
 *   3. la que toca menos piezas;
 *   4. la que menos se aleja de las pilastras que ya había.
 *
 * Si ninguna combinación llega al número pedido devuelve la más cercana con
 * `exacto: false`, para que la pantalla lo diga en vez de cambiar el número
 * por lo bajo.
 */
export type PlanDeAncho = {
  /** las pilastras que hay que mover, por número de frontera */
  pilastras: { indice: number; anchoCm: number }[]
  /** la puerta nueva de ESA cabina, o null si no hace falta tocarla */
  puertaCm: number | null
  /** lo que se pidió y lo que se consigue con piezas de catálogo */
  pedidoCm: number
  logradoCm: number
  exacto: boolean
}

export function piezasParaAncho(
  tramo: Tramo,
  indice: number,
  pedidoCm: number,
  opciones: {
    /** qué medidas admite la frontera k; vacío = esa no se mueve */
    pilastra: (k: number) => number[]
    /** el catálogo de puertas; vacío = la puerta no se toca */
    puertas: number[]
  },
  anchoPilastra: (k: number) => number,
  arrancaElCuarto = false,
): PlanDeAncho | null {
  const cab = tramo.cabinas[indice]
  if (!cab) return null
  const lugares = lugaresDe(tramo.cabinas)
  const cuarto = arrancaElCuarto ? 0 : -1
  /** cuánto de la pilastra de la frontera k entra en ESTA cabina */
  const parte = (k: number, cabinaALaDerecha: boolean) => {
    const lado = ladoDePilastra(lugares, k, cuarto)
    if (lado === 'mitades') return 0.5
    return (lado === 'der') === cabinaALaDerecha ? 1 : 0
  }
  const fIzq = parte(indice, true)
  const fDer = parte(indice + 1, false)
  const aIzq = anchoPilastra(indice)
  const aDer = anchoPilastra(indice + 1)
  const cuerpo0 = cab.tipo === 'orinal' ? cab.anchoCm : cab.puerta.anchoCm

  /** la medida que la pieza ya tiene siempre es una opción válida */
  const conActual = (lista: number[], actual: number) =>
    lista.includes(actual) ? lista : [...lista, actual]
  const opIzq = fIzq > 0 ? conActual(opciones.pilastra(indice), aIzq) : [aIzq]
  const opDer = fDer > 0 ? conActual(opciones.pilastra(indice + 1), aDer) : [aDer]
  const opCuerpo = opciones.puertas.length ? conActual(opciones.puertas, cuerpo0) : [cuerpo0]

  type Candidato = { izq: number; der: number; cuerpo: number; dif: number }
  /** los cuatro criterios, en orden; gana el que es menor en el primero que difiere */
  const notas = (c: Candidato) => [
    Math.round(c.dif * 100) / 100,
    Math.abs(c.cuerpo - cuerpo0),
    (c.izq !== aIzq ? 1 : 0) + (c.der !== aDer ? 1 : 0) + (c.cuerpo !== cuerpo0 ? 1 : 0),
    Math.abs(c.izq - aIzq) + Math.abs(c.der - aDer),
  ]
  const gana = (a: Candidato, b: Candidato) => {
    const na = notas(a)
    const nb = notas(b)
    for (let i = 0; i < na.length; i++) {
      if (na[i] < nb[i] - 0.001) return true
      if (na[i] > nb[i] + 0.001) return false
    }
    return false
  }

  let mejor: Candidato | null = null
  for (const cuerpo of opCuerpo) {
    for (const izq of opIzq) {
      for (const der of opDer) {
        const logrado = fIzq * izq + cuerpo + fDer * der
        const cand = { izq, der, cuerpo, dif: Math.abs(logrado - pedidoCm) }
        if (!mejor || gana(cand, mejor)) mejor = cand
      }
    }
  }
  if (!mejor) return null

  const pilastras: { indice: number; anchoCm: number }[] = []
  if (fIzq > 0 && mejor.izq !== aIzq) pilastras.push({ indice, anchoCm: mejor.izq })
  if (fDer > 0 && mejor.der !== aDer) pilastras.push({ indice: indice + 1, anchoCm: mejor.der })
  return {
    pilastras,
    puertaCm: mejor.cuerpo === cuerpo0 ? null : mejor.cuerpo,
    pedidoCm,
    logradoCm: Math.round((fIzq * mejor.izq + mejor.cuerpo + fDer * mejor.der) * 100) / 100,
    exacto: mejor.dif <= 0.001,
  }
}

/** el camino de siempre: solo las pilastras internas, con la puerta intocable */
export function pilastrasParaAncho(
  tramo: Tramo,
  indice: number,
  pedidoCm: number,
  medidas: number[],
  anchoPilastra: (k: number) => number,
  arrancaElCuarto = false,
): { indice: number; anchoCm: number }[] {
  const n = tramo.cabinas.length
  if (n < 2) return []
  const plan = piezasParaAncho(
    tramo,
    indice,
    pedidoCm,
    { pilastra: (k) => (k > 0 && k < n ? medidas : []), puertas: [] },
    anchoPilastra,
    arrancaElCuarto,
  )
  return plan ? plan.pilastras : []
}
