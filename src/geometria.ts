import type { Cabina, Config, Tramo } from './types'
import { alturasDeConfig, anchosPanelFabrica, anchosPilastra, COSTILLA_MINIMA_CM, GRUESO_PILASTRA, PIEZA_PIDE_COSTILLA_CM } from './catalog'
import {
  anchoTotal, divisorDelCuarto, frenteAccesible, ladoDePilastra, ladosDeCabina, lugaresDe,
  OBRA_TOLERANCIA_CM, profundidadAccesible, profundidadDelLugar,
} from './modulacion'
import { esVariacionPanel } from './catalog'
// se mudó a modulación —que es de quien depende este archivo— pero se sigue
// pudiendo importar desde acá, que es donde la busca el resto de la app
export { profundidadDelLugar }

/** espesor con el que se dibuja la pared, en cm */
export const ESPESOR_MURO = 12

/**
 * Cuánto sobresale la pared de las piezas, en cm. Vale para los tres lados: el
 * muro de fondo se pasa de la primera y la última pieza, y los muros laterales
 * se corren esa misma medida hacia el frente, para que la pared no termine al
 * ras de la cabina.
 */
export const SOBRA_MURO_CM = 8

/** fondo de una mampara de orinal: no llega hasta el frente de una cabina */
export const PROF_ORINAL_CM = 60

/** un tramo de puros orinales se dibuja con el fondo de la mampara, no con el de la cabina */
export function profundidadDeTramo(tramo: Tramo, profundidadCm: number): number {
  const soloOrinales = tramo.cabinas.length > 0 && tramo.cabinas.every((c) => c.tipo === 'orinal')
  return soloOrinales ? PROF_ORINAL_CM : profundidadCm
}

/**
 * El fondo con el que se dibuja el divisor que va a la DERECHA de la cabina i.
 *
 * Entre dos orinales no va un panel de cabina sino una mampara, que es mucho
 * menos honda: la ficha la da como "fondo × alto" (45 × 120, 60 × 120…).
 * Dibujarla con los 150 del panel la hacía parecer una cabina cerrada.
 */
/**
 * Si la frontera k de la tira es un MINGITORIO y no una pilastra. Las fronteras
 * van de 0 (antes de la primera cabina) a n (después de la última): entre dos
 * orinales va mingitorio, y también contra un extremo sin muro.
 */
/**
 * El ancho LIBRE del orinal, sin lo que le toca de las piezas vecinas.
 *
 * La cabina mide más que eso —se lleva media pilastra de cada lado, como
 * cualquier baño—, así que la cota de la cabina no es la medida que se pidió.
 * Esta es la que hay que mostrar sobre el orinal para que se entienda.
 */
export function anchoDeOrinal(tramo: Tramo, i: number, anchoPilastraCm: number): number {
  const cab = tramo.cabinas[i]
  if (!cab) return 0
  const pil = (k: number) => tramo.pilastras?.[k] ?? anchoPilastraCm
  const { izq, der } = ladosDeCabina(lugaresDe(tramo.cabinas), pil, i)
  // a medios centímetros, como el resto de las medidas del plano: la cabina ya
  // viene redondeada así y sin esto un orinal pedido de 60 se leía 59.9
  return Math.round((cab.anchoCm - izq - der) * 2) / 2
}

/**
 * Si la frontera k de la tira cae en el CAMPO DE ORINALES, donde no hay pilastra
 * que dibujar: entre dos orinales va el mingitorio, entre el último baño y el
 * primer orinal va la pilastra lateral de la tira, y en la punta del campo va
 * el mingitorio de cierre o nada, según haya muro. Las fronteras van de 0 a n.
 */
export function esMingitorio(tramo: Tramo, k: number): boolean {
  const n = tramo.cabinas.length
  if (k <= 0) return tramo.cabinas[0]?.tipo === 'orinal'
  if (k >= n) return tramo.cabinas[n - 1]?.tipo === 'orinal'
  return tramo.cabinas[k - 1]?.tipo === 'orinal' && tramo.cabinas[k]?.tipo === 'orinal'
}

export function profundidadDeDivisor(
  tramo: Tramo,
  i: number,
  profundidadCm: number,
  mgAnchoCm?: number,
): number {
  const izq = tramo.cabinas[i]
  const der = tramo.cabinas[i + 1]
  // el último orinal contra un extremo sin muro cierra con otro mingitorio
  const esCierre = izq?.tipo === 'orinal' && der === undefined && !tramo.muroFin
  if ((izq?.tipo === 'orinal' && der?.tipo === 'orinal') || esCierre) {
    return mgAnchoCm && mgAnchoCm > 0 ? mgAnchoCm : 60
  }
  return profundidadCm
}

/**
 * Cada tramo se dibuja en su propio marco: un origen más dos direcciones,
 * `a` a lo largo del muro y `p` hacia el frente de las cabinas. La pantalla
 * y el PDF usan el mismo marco, así que dibujan exactamente el mismo plano.
 *
 * Hoy todas las tipologías son tiras rectas, así que todos los marcos son el
 * mismo. El marco existe igual porque es lo que permitiría volver a dibujar
 * tramos en ángulo sin tocar los dos dibujantes.
 */
export interface Marco {
  ox: number
  oy: number
  ax: number
  ay: number
  px: number
  py: number
}

/**
 * `muroAbajo` da vuelta el eje de la profundidad: la pared de fondo queda
 * ABAJO y las cabinas miran hacia arriba. Como todo el dibujo —pantalla y
 * PDF— pasa por `pt()`, con eso solo se voltea el plano entero sin tocar una
 * medida. Los rótulos no se dan vuelta: los textos se posicionan con `pt` pero
 * se escriben derechos.
 */
export function marcosDe(tramos: Tramo[], muroAbajo = false): Marco[] {
  return tramos.map(() => ({ ox: 0, oy: 0, ax: 1, ay: 0, px: 0, py: muroAbajo ? -1 : 1 }))
}

export function pt(m: Marco, u: number, v: number): { x: number; y: number } {
  return { x: m.ox + m.ax * u + m.px * v, y: m.oy + m.ay * u + m.py * v }
}

/** posición de arranque de cada cabina a lo largo del muro */
export function acumulado(cabinas: Cabina[]): number[] {
  const acum: number[] = []
  let u = 0
  for (const c of cabinas) {
    acum.push(u)
    u += c.anchoCm
  }
  return acum
}

export interface Caja {
  x: number
  y: number
  w: number
  h: number
}

/**
 * La caja que hay que encuadrar. `profExtraCm` es para el cuarto PMR, que llega
 * más hondo que las cabinas: sin eso el cuarto se dibuja fuera del recorte.
 */
export function cajaDelPlano(tramos: Tramo[], marcos: Marco[], prof: number, pad = 62, profExtraCm = 0): Caja {
  let minX = 0
  let minY = 0
  let maxX = 0
  let maxY = 0
  tramos.forEach((t, i) => {
    const m = marcos[i]
    if (!m) return
    const largo = Math.max(anchoTotal(t.cabinas), t.claroCm)
    const profT = Math.max(profundidadDeTramo(t, prof), profExtraCm)
    for (const [u, v] of [
      [0, -ESPESOR_MURO],
      [largo, -ESPESOR_MURO],
      [0, profT],
      [largo, profT],
    ]) {
      const p = pt(m, u, v)
      minX = Math.min(minX, p.x)
      maxX = Math.max(maxX, p.x)
      minY = Math.min(minY, p.y)
      maxY = Math.max(maxY, p.y)
    }
  })
  return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 }
}

export const GRUESO = GRUESO_PILASTRA

// ---------------------------------------------------------------------------
// Cuarto PMR
// ---------------------------------------------------------------------------

/**
 * Una pieza del divisor del cuarto, medida SOBRE LA PROFUNDIDAD del lugar.
 *
 * El cuarto accesible no es una cabina más ancha: es un cuarto que llega hasta
 * el fondo del lugar, y lo que lo separa de las cabinas es una tira modulada a
 * lo largo de esa profundidad. Por eso el PMR se modula en las dos direcciones:
 * a lo ancho sobre el claro, como cualquier cabina, y a lo hondo acá.
 *
 * La puerta del cuarto va en esa tira, no en el frente: se entra por el
 * costado. Es lo que hace que el inodoro quede girado.
 */
export interface PiezaDivisorPmr {
  tipo: 'panel' | 'puerta' | 'pilastra'
  desdeCm: number
  hastaCm: number
}

/** una pieza del FRENTE de la cabina accesible, medida sobre el ancho */
export interface PiezaFrenteMr {
  /**
   * 'pilastra' es la lateral, la que topa contra el muro o contra el panel de
   * cierre; 'cierre' es la otra lateral, la del lado del panel divisor, que es
   * contra la que CIERRA la puerta. Una puerta nunca cierra contra un panel.
   */
  tipo: 'pilastra' | 'frente' | 'puerta' | 'cierre'
  desdeCm: number
  hastaCm: number
}

export interface CuartoPmr {
  /**
   * Por dónde se entra a la cabina accesible.
   *
   *   'costado' → Tipo C: la puerta va en el DIVISOR, a lo hondo, y el frente
   *               del cuarto es la pared del lugar. Por eso el inodoro gira.
   *   'frente'  → las tres "variación panel": la puerta va en el FRENTE, y lo
   *               que separa de la tira es un panel corrido sin vano.
   */
  entrada: 'costado' | 'frente'
  /** las piezas del frente, solo cuando se entra por ahí */
  frente: PiezaFrenteMr[]
  /** la cabina que es el cuarto; la modulación la pone siempre primera */
  indice: number
  /** lo que ocupa sobre el claro. Sale de la modulación, no del dato pedido */
  desdeCm: number
  hastaCm: number
  anchoCm: number
  /** hasta acá llega el cuarto: la profundidad del LUGAR */
  profCm: number
  /** hasta acá llegan las cabinas normales, que es menos */
  profCabinasCm: number
  /** de qué punta de la tira arranca el cuarto */
  lado: 'inicio' | 'fin'
  /** con muro (P+) o con panel (PP) del lado de afuera */
  cierre: 'muros' | 'panel'
  divisor: PiezaDivisorPmr[]
  /** la pilastra con la que el divisor cierra contra el muro del fondo */
  pilastraCm: number
  /**
   * El panel del divisor, que NO es el de las demás cabinas.
   *
   * El cuarto es más hondo que un baño normal, así que su panel es más largo:
   * mide lo que queda del fondo después de la puerta y de la pilastra. Es la
   * pieza que se estira cuando se cambia cualquiera de las otras dos.
   */
  panelCm: number
  /** qué avisar cuando el divisor no cierra justo contra el fondo */
  aviso: string | null
}


/**
 * Dónde queda el CENTRO de la pilastra del corte `k`, en unidades de dibujo.
 *
 * Una CENTRAL va a caballo del corte; una LATERAL entra entera para el lado de
 * la cabina que se la lleva. Quién es cuál NO se decide acá: sale de
 * `ladoDePilastra`, la misma regla con la que se reparte el ancho de las
 * cabinas. Así la pieza se dibuja donde de verdad está y su cota coincide.
 *
 * Vive ACÁ y no en el dibujo porque la planta de la pantalla, la del PDF y sus
 * dos cadenas de cotas tienen que poner cada pieza en el mismo sitio. Cuando
 * la cuenta estaba copiada en cada uno, se desincronizaron.
 */
export function centroPilastra(
  tramo: Tramo,
  cortes: number[],
  k: number,
  ancho: number,
  cuarto: CuartoPmr | null,
): number {
  const u = cortes[k]
  const lado = ladoDePilastra(lugaresDe(tramo.cabinas), k, cuarto ? cuarto.indice : -1)
  if (lado === 'der') return u + ancho / 2
  if (lado === 'izq') return u - ancho / 2
  return u
}



/**
 * El cuarto PMR de este tramo, o null si el área no lo lleva.
 *
 * El ancho se toma de la cabina que la modulación armó, no del ancho pedido:
 * si el claro no dio para los 162 cm, el plano tiene que mostrar lo que de
 * verdad se va a fabricar.
 */
export function cuartoPmr(tramo: Tramo, config: Config): CuartoPmr | null {
  const variacion = esVariacionPanel(config.tipologia)
  if (config.tipologia !== 'PMR' && !variacion) return null
  const i = tramo.cabinas.findIndex((c) => c.tipo === 'accesible')
  if (i < 0) return null

  const cab = tramo.cabinas[i]
  const desde = acumulado(tramo.cabinas)[i]

  // ------------------------------------------------------------------
  // Variación panel: se entra por el FRENTE.
  //
  // La cabina accesible es más honda que las demás y lo que la separa de la
  // tira es un PANEL corrido de todo ese fondo, sin vano. La puerta va en el
  // frente, que se reparte en pilastra lateral + frente + puerta.
  // ------------------------------------------------------------------
  if (variacion) {
    const profA = profundidadAccesible(config)
    const f = frenteAccesible(cab, config)
    const alFin = i !== 0
    /**
     * El orden de las piezas del frente.
     *
     * La PUERTA va siempre pegada al panel que separa de la tira, y la pilastra
     * lateral en la otra punta, contra el muro o contra el panel de cierre. Al
     * invertir el área la cabina se va al otro extremo y ese panel le queda del
     * lado contrario, así que las tres piezas se dan vuelta con ella. Sin esto,
     * el área invertida dibujaba la puerta contra el muro.
     */
    const orden = alFin
      ? ([['cierre', f.cierre], ['puerta', f.puerta], ['frente', f.frente], ['pilastra', f.pilastra]] as const)
      : ([['pilastra', f.pilastra], ['frente', f.frente], ['puerta', f.puerta], ['cierre', f.cierre]] as const)
    const frente: PiezaFrenteMr[] = []
    /**
     * Lo que las piezas no llegan a cubrir se deja contra el MURO.
     *
     * Son hasta 3 cm, los que se pierden al bajar el relleno a una medida
     * de catálogo, y es el perfil de la pared el que los toma. Contra el
     * panel no puede quedar luz: es ahí donde cierra la puerta.
     */
    const sobrante = Math.max(
      0,
      Math.round((cab.anchoCm - f.pilastra - f.frente - f.puerta - f.cierre) * 10) / 10,
    )
    let u = alFin ? desde : desde + sobrante
    for (const [tipo, largo] of orden) {
      if (largo <= 0) continue
      frente.push({ tipo, desdeCm: u, hastaCm: u + largo })
      u += largo
    }
    return {
      entrada: 'frente',
      frente,
      indice: i,
      desdeCm: desde,
      hastaCm: desde + cab.anchoCm,
      anchoCm: cab.anchoCm,
      profCm: profA,
      profCabinasCm: config.profundidadCm,
      lado: i === 0 ? 'inicio' : 'fin',
      cierre: config.cierrePmr ?? 'muros',
      // el divisor es un panel corrido de todo el fondo: no lleva puerta
      divisor: [{ tipo: 'panel', desdeCm: 0, hastaCm: profA }],
      pilastraCm: f.pilastra,
      panelCm: profA,
      aviso: avisoDelFrente(
      f.frente, cab.anchoCm, f.puerta, f.pilastra, config.modelo, f.juntada,
      alturasDeConfig(config).panel, f.aMano, sobrante,
    ),
    }
  }

  const prof = profundidadDelLugar(config)

  // Cómo se reparte el fondo entre las tres piezas lo decide modulación, que
  // es de donde salen también el despiece y la cotización: la PILASTRA se
  // elige y el PANEL se estira con lo que quede. La puerta la manda la CABINA,
  // no la configuración, así el menú del plano sirve de verdad.
  const { puerta, pilastra, panel } = divisorDelCuarto(cab, config, prof)

  const divisor: PiezaDivisorPmr[] = []
  let v = 0
  for (const [tipo, largo] of [['panel', panel], ['puerta', puerta], ['pilastra', pilastra]] as const) {
    if (largo <= 0) continue
    divisor.push({ tipo, desdeCm: v, hastaCm: v + largo })
    v += largo
  }

  return {
    entrada: 'costado',
    frente: [],
    indice: i,
    desdeCm: desde,
    hastaCm: desde + cab.anchoCm,
    anchoCm: cab.anchoCm,
    profCm: prof,
    profCabinasCm: config.profundidadCm,
    // de qué punta de la tira es el cuarto: al invertir el área se va a la otra,
    // y el muro del fondo y la cota tienen que irse con él
    lado: i === 0 ? 'inicio' : 'fin',
    cierre: config.cierrePmr ?? 'muros',
    divisor,
    pilastraCm: pilastra,
    panelCm: panel,
    aviso: avisoDelDivisor(prof, panel, puerta, pilastra, config.modelo, alturasDeConfig(config).panel),
  }
}

/**
 * Qué avisar de la pieza del FRENTE de la cabina accesible.
 *
 * Es la que se estira: si la puerta y la pilastra lateral ya se comieron el
 * ancho, no queda frente que fabricar; y si queda tan ancha que no sale de una
 * hoja, tampoco.
 */
function avisoDelFrente(
  frente: number, ancho: number, puerta: number, pilastra: number, modelo?: string, juntada?: boolean,
  altoPanelCm?: number, aMano?: boolean,
  /** los centímetros que las cuatro piezas NO alcanzan a llenar de la cabina */
  sobranteCm = 0,
): string | null {
  // frente 0 con la pieza juntada no es un problema: el rincón se cortó de una
  // sola pieza y el frente cierra igual
  // Lo primero: que las cuatro piezas llenen la cabina. Un par de centímetros
  // se cubren en obra, pero más que eso es una pieza que falta y no se puede
  // mandar así.
  if (sobranteCm > OBRA_TOLERANCIA_CM) {
    const suman = Math.round((ancho - sobranteCm) * 10) / 10
    return `Las piezas del frente suman ${suman} cm y la cabina accesible mide ${ancho}: quedan`
      + ` ${sobranteCm} cm sin pieza. Con esta puerta no hay medidas de catálogo que cierren ese`
      + ` ancho: cambiale el ancho a la cabina, la puerta, o las pilastras del frente.`
  }
  if (juntada) return null
  if (frente <= 0) {
    // La lateral elegida a mano puede cerrar justo contra la puerta: ahí no
    // falta frente, sobran a lo sumo un par de centímetros que se cubren en
    // obra, igual que cuando el rincón sale de una sola pieza.
    if (aMano && sobranteCm >= 0 && sobranteCm <= OBRA_TOLERANCIA_CM) return null
    return `La puerta de ${puerta} y la pilastra lateral de ${pilastra} ya suman los ${ancho} cm de la`
      + ` cabina accesible: no queda frente. Agrandá la cabina o achicá la puerta.`
  }
  // Tampoco puede quedar más angosto que la pilastra más chica del modelo: ahí
  // no hay pieza que cortar y el despiece salía con una PL de 2 cm.
  const minima = Math.min(...anchosPilastra(modelo ?? ''))
  if (frente < minima) {
    return `El frente de la cabina accesible quedaría de ${frente} cm y la pieza más angosta de`
      + ` este modelo es de ${minima}: no se puede fabricar. Bajá la pilastra lateral de ${pilastra},`
      + ` o cambiale el ancho a la cabina o a la puerta.`
  }
  // DOS PILASTRAS PEGADAS NO SE ARMAN. Cuando el relleno del rincón todavía
  // entra en la familia de las pilastras pero no se pudo juntar con la
  // lateral —porque las dos sumadas se pasan de la más ancha del modelo—, el
  // despiece sacaba dos piezas canto con canto, que en planta no existen. Se
  // sale por abajo, juntándolas, o por arriba: pasado el tope el relleno ya
  // es un PANEL, y un panel sí apoya contra la lateral.
  const tope = Math.max(...anchosPilastra(modelo ?? ''))

  // La lateral elegida a mano manda, así que el rincón queda en dos piezas a
  // propósito: es lo que impidió juntarlas. No es un error, así que se dice lo
  // que va a salir y cómo volver atrás, en vez de cambiar la medida por
  // detrás. Solo cuando juntas SÍ cabrían: si se pasan del tope, el que manda
  // es el aviso de abajo, porque ahí no hay vuelta atrás que valga.
  if (aMano && frente <= tope && pilastra + frente <= tope) {
    // Si la resta no caía en una medida de catálogo, la pieza del frente bajó
    // a la de abajo: eso deja un hueco y hay que decir cuánto, porque es lo
    // que se cubre en obra.
    const enObra = sobranteCm > 0.05
      ? ` La resta no daba una medida de catálogo, así que la pieza del frente bajó a ${frente} y quedan`
        + ` ${sobranteCm} cm para cubrir en obra.`
      : ''
    // La costilla la manda el TAMAÑO de la pieza, no la junta: un rincón de
    // dos piezas chicas no lleva nada (Dayanna, 8-dic-2026).
    const amarre = pilastra >= PIEZA_PIDE_COSTILLA_CM || frente >= PIEZA_PIDE_COSTILLA_CM
      ? `, con una costilla de ${COSTILLA_MINIMA_CM} cm por detrás de la junta`
      : ''
    return `La lateral de ${pilastra} cm la elegiste vos, así que el rincón de la cabina accesible`
      + ` sale en DOS piezas: ${pilastra} + ${frente}${amarre}.${enObra} Para que salga de una sola,`
      + ` poné «que la elija la modulación».`
  }

  if (frente <= tope && pilastra + frente > tope) {
    const hasta = Math.round((ancho - frente + tope - pilastra) * 10) / 10
    const desde = Math.round((ancho + tope - frente) * 10) / 10
    return `El rincón de la cabina accesible daría una pilastra de ${frente} cm pegada a la lateral`
      + ` de ${pilastra}, y dos pilastras no se arman una contra otra: juntas se pasan de ${tope},`
      + ` que es la más ancha del modelo. Bajá la cabina a ${hasta} cm, o pasala de ${desde} y el`
      + ` rincón sale de un panel. Si la medida tiene que quedar así, el rincón va en sándwich:`
      + ` las dos pilastras con una costilla de ${COSTILLA_MINIMA_CM} cm por detrás de la junta,`
      + ` que ya sale en el plano, en el despiece y en la cotización.`
  }

  const deFicha = anchosPanelFabrica(modelo ?? '', altoPanelCm)
  const mayor = Math.max(...deFicha)
  if (frente > mayor) {
    return `El frente de la cabina accesible tendría que medir ${frente} cm y la hoja más grande de`
      + ` este modelo es de ${mayor}. Agrandá la pilastra lateral o achicá la cabina.`
  }
  return null
}

/** Qué decirle al vendedor cuando el divisor no cierra contra el fondo. */
/**
 * Qué avisar del divisor del cuarto.
 *
 * Ya no hay que avisar que "no cierra": el panel se estira hasta cerrar. Lo
 * que sí hay que decir es cuándo ese panel no se puede fabricar —porque se
 * pasa de la hoja más grande del modelo— o cuándo no es una medida de ficha y
 * entonces se corta de la de arriba.
 */
function avisoDelDivisor(
  prof: number, panel: number, puerta: number, pilastra: number, modelo?: string, altoPanelCm?: number,
): string | null {
  if (panel <= 0) {
    return `La puerta de ${puerta} y la pilastra de ${pilastra} ya suman los ${prof} cm del fondo:`
      + ` no queda panel. Achicá la puerta o la pilastra.`
  }
  const deFicha = anchosPanelFabrica(modelo ?? '', altoPanelCm)
  const mayor = Math.max(...deFicha)
  if (panel > mayor) {
    return `El panel del divisor tendría que medir ${panel} cm y el más grande de este modelo es de`
      + ` ${mayor}. Agrandá la pilastra contra el muro o achicá el fondo del cuarto.`
  }
  if (!deFicha.includes(panel)) {
    const arriba = deFicha.filter((a) => a > panel).sort((a, b) => a - b)[0]
    return `El panel del divisor mide ${panel} cm, que no es medida de ficha: se corta de uno de ${arriba}.`
  }
  return null
}
