import type { Area, Cabina, Config, Pais, RenglonBOM, Tramo } from '../types'
import { alturasDeConfig, altoEntre, alturasDeCabina, anchosPanel, anchosPilastra, anchosPuerta, esSoloOrinales, esVariacionPanel, familiaDelFrente, llevaAccesibleSiempre, mamparaDe, mgMedidas, nombreModelo, tipologia } from '../catalog'
import { arrancaConMingitorio, bom, soportesDe } from '../modulacion'
import { cierraConMingitorio, fronteraDeOrinal } from '../modulacion'
import { cuartoPmr } from '../geometria'
import { terminacionDe } from '../renders'
import { claveDivisor, claveFrente, clavePilastra, clavePuerta, claveSoporte, noSeFabrica } from '../sinFabricar'

/**
 * Piezas del proyecto con el SubTipo que espera el CIP.
 *
 * El CIP no lee medidas de columnas aparte: las saca del SKU largo
 * `LM1LCRF<FAM><ancho><alto><color><sistema>`, donde el alto son siempre los
 * últimos tres dígitos. El SubTipo es lo que usa para el herraje, y su
 * orientación (CENTRAL / LATERAL / MURO) sale del propio SubTipo.
 */

export type Familia = 'PT' | 'PN' | 'PL' | 'MG'

export interface Pieza {
  familia: Familia
  anchoCm: number
  altoCm: number
  subTipo: string
  area: string
  /**
   * La pieza es de un cubículo de REGADERA.
   *
   * No alcanza con mirar la medida: en Reforzado la pilastra que comparte con
   * el inodoro de al lado se queda en 210 y aun así es pieza de regadera. Y
   * Syclick la pide con su propio modelo en el SKU —`RG` en vez de `ST`—,
   * así que hay que saberlo pieza por pieza y no por área.
   */
  regadera?: boolean
}

const COLOR_ABREV: Record<string, string> = {
  'FASHION WHITE': 'FW',
  'ALUMINA 2103': 'A2',
  'GRIS METALIZADO MT 240': 'GM',
  'NEGRO EBANO 2110': 'NE',
  'INOX SATIN': 'IS',
  'SKYLINE WALNUT': 'SW',
  'NEUTRAL OAK 1266T14': 'NO',
}

export function colorAbreviado(nombre: string): string {
  const key = (nombre || '').toUpperCase().trim()
  if (COLOR_ABREV[key]) return COLOR_ABREV[key]
  const letras = (nombre || '')
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase()
  return letras || 'XX'
}

export function nombreLinea(linea: Config['linea']): string {
  if (linea === 'SUPERIOR') return 'Superior 2.0'
  if (linea === 'TOUCHLESS') return 'Touchless'
  return 'LEEDER'
}

export function nombreSistema(config: Config): string {
  return terminacionDe(config) === 'PATAS' ? 'Pata' : 'Zoclo'
}

/** el alto de la pilastra lo pone el modelo, no la altura de la puerta */
export function altoPilastra(config: Config): number {
  return alturasDeConfig(config).pilastra
}

/**
 * El CSV y el cajetín llevan el nombre del modelo, no su código de tarifa.
 *
 * Si el área tiene algún cubículo de REGADERA se dice, porque esas piezas no
 * van a la altura del modelo sino a la de la ficha de regaderas: un área
 * Estándar con una regadera adentro es "Estándar / Regadera".
 */
export function modeloParaCsv(config: Config, tramos?: Tramo[]): string {
  const nombre = nombreModelo(config.linea, config.modelo)
  const hayRegadera = (tramos ?? []).some((t) => t.cabinas.some((c) => c.tipo === 'regadera'))
  if (!hayRegadera) return nombre
  return /regadera/i.test(nombre) ? nombre : `${nombre} / Regadera`
}

export function sku(pieza: Pieza, config: Config): string {
  const color = colorAbreviado(config.color)
  const sistema = terminacionDe(config) === 'PATAS' ? 'P' : 'Z'
  return `LM1LCRF${pieza.familia}${pieza.anchoCm}${pieza.altoCm}${color}${sistema}`
}

/** PTAIZQ / PTADER, con -AM cuando abre hacia adentro en una cabina contra muro */
function subTipoPuerta(cab: Cabina, contraMuro: boolean): string {
  const adentro = cab.puerta.apertura === 'adentro'
  // el CIP nombra la mano ya volteada cuando la puerta abre hacia adentro
  const mano = adentro ? (cab.puerta.mano === 'der' ? 'izq' : 'der') : cab.puerta.mano
  const base = mano === 'der' ? 'PTADER' : 'PTAIZQ'
  return adentro && contraMuro ? `${base}-AM` : base
}

export function orientacionDeSubTipo(subTipo: string): string {
  if (subTipo === 'PLCEN') return 'CENTRAL'
  if (subTipo === 'PLLAT' || subTipo === 'PLCOS') return 'LATERAL'
  if (subTipo === 'PLLATMUR' || subTipo === 'PLCOSMUR') return 'MURO'
  return ''
}

function piezasDeTramo(
  tramo: Tramo,
  config: Config,
  area: string,
  omitirPilastraInicial = false,
  /** las posiciones que no se fabrican porque ya están puestas en la obra */
  sinFabricar?: string[],
): Pieza[] {
  const piezas: Pieza[] = []
  const n = tramo.cabinas.length
  /** esa posición no se fabrica: la pieza no sale del despiece */
  const fuera = (clave: string) => noSeFabrica(sinFabricar, clave)
  /**
   * La altura ya no es una sola por área: un cubículo de REGADERA va más alto
   * que el resto aunque el área sea Estándar. Las piezas que separan dos
   * cabinas —pilastra y panel— son una sola pieza, así que llevan la más alta
   * de las dos que cargan.
   */
  const tipoDe = (i: number) => tramo.cabinas[i]?.tipo
  /** la pieza es de un cubículo de regadera si toca uno, de cualquiera de sus dos lados */
  const esRegadera = (...is: number[]) => is.some((i) => tipoDe(i) === 'regadera')
  const altoPuertaDe = (i: number) => alturasDeCabina(config, tipoDe(i)).puerta
  const altoPanelEntre = (i: number) => altoEntre(config, 'panel', tipoDe(i), tipoDe(i + 1))
  const altoPilEntre = (i: number) => altoEntre(config, 'pilastra', tipoDe(i - 1), tipoDe(i))
  /**
   * Qué número de mampara va saliendo. Se cuenta aparte del índice de cabina
   * porque en un baño mixto los orinales arrancan después de las cabinas, y la
   * lista de medidas que llena el vendedor va numerada desde la primera
   * mampara, no desde la primera cabina.
   */
  let nMg = 0

  tramo.cabinas.forEach((cab, i) => {
    const contraMuro = (i === 0 && tramo.muroInicio) || (i === n - 1 && tramo.muroFin)

    if (cab.puerta.tipo === 'puerta' && cab.tipo !== 'orinal' && !fuera(clavePuerta(tramo.id, i))) {
      piezas.push({
        familia: 'PT',
        anchoCm: cab.puerta.anchoCm,
        altoCm: altoPuertaDe(i),
        subTipo: subTipoPuerta(cab, contraMuro),
        area,
        regadera: esRegadera(i),
      })
    }

    // divisor a la derecha de esta cabina; contra el muro no lleva nada.
    // Entre orinales el divisor es una mampara MG, no un panel de cabina.
    const esUltima = i === n - 1
    // Entre dos orinales va mingitorio. Y si la tira TERMINA en orinal contra un
    // extremo sin muro, ese lado cierra con otro mingitorio y no con panel de
    // cierre: N orinales contra un extremo abierto llevan N mingitorios.
    const cierraMG = cierraConMingitorio(tramo)
    // El campo de orinales puede quedar al PRINCIPIO —área invertida—, y ahí la
    // mampara de cierre va del otro lado: es la del primer orinal.
    const arrancaMG = arrancaConMingitorio(tramo)
    // Lo que separa el campo de orinales de la tira de baños es el PANEL de la
    // cabina de baño, esté el campo donde esté. Como cada cabina emite el
    // divisor que tiene A SU DERECHA, con el campo al final lo pone el último
    // baño, y con el campo al principio —el área invertida— lo tiene que poner
    // el último orinal. Sin esto, al invertir se perdía ese panel.
    const cierraElCampo =
      cab.tipo === 'orinal' &&
      tramo.cabinas[i + 1] != null &&
      tramo.cabinas[i + 1].tipo !== 'orinal'
    const llevaDivisor =
      cab.tipo === 'orinal'
        ? tramo.cabinas[i + 1]?.tipo === 'orinal' || (esUltima && cierraMG) || (i === 0 && arrancaMG)
          || cierraElCampo
        : !esUltima || !tramo.muroFin
    if (llevaDivisor && !fuera(claveDivisor(tramo.id, i))) {
      if (cab.tipo === 'orinal' && !cierraElCampo) {
        const mg = mamparaDe(config, nMg++)
        piezas.push({
          familia: 'MG',
          anchoCm: mg.anchoCm,
          altoCm: mg.altoCm,
          subTipo: mg.altoCm >= 150 ? 'MG150' : 'MG120',
          area,
        })
      } else {
        // El panel del divisor del cuarto PMR tampoco divide dos cabinas: es la
        // pared del cuarto, así que va LATERAL, igual que la pilastra que lo
        // acompaña.
        // Vale igual para las "variación panel": el panel que separa la cabina
        // accesible de la tira es su pared, y es más hondo que los demás.
        //
        // Cada cabina emite el divisor que tiene A SU DERECHA, así que el de la
        // accesible lo emite ella cuando arranca la tira y la cabina ANTERIOR
        // cuando la cierra —el área invertida—. Mirando solo la propia, al
        // invertir el panel hondo se perdía y salía uno normal en su lugar.
        const esDelCuarto =
          llevaAccesibleSiempre(config.tipologia) &&
          (cab.tipo === 'accesible' || tramo.cabinas[i + 1]?.tipo === 'accesible')
        // El del cuarto es más largo que los demás: el cuarto es más hondo y su
        // panel se estira hasta cerrar el divisor.
        const delCuarto = esDelCuarto ? cuartoPmr(tramo, config) : null
        piezas.push({
          familia: 'PN',
          anchoCm: delCuarto && delCuarto.panelCm > 0 ? delCuarto.panelCm : config.profundidadCm,
          altoCm: altoPanelEntre(i),
          subTipo: esUltima || esDelCuarto ? 'PNLAT' : 'PNCEN',
          area,
          regadera: esRegadera(i, i + 1),
        })
      }
    }
  })

  // La mampara que CIERRA el campo de orinales cuando el campo arranca la tira
  // —área invertida— no la puede emitir el recorrido: cada cabina emite el
  // divisor que tiene A SU DERECHA, y esta va a la izquierda de la primera.
  if (arrancaConMingitorio(tramo) && !fuera(claveDivisor(tramo.id, -1))) {
    const mg = mamparaDe(config, nMg++)
    piezas.push({
      familia: 'MG',
      anchoCm: mg.anchoCm,
      altoCm: mg.altoCm,
      subTipo: mg.altoCm >= 150 ? 'MG150' : 'MG120',
      area,
    })
  }

  // Panel de cierre al inicio cuando el tramo no arranca contra pared.
  //
  // Si quien arranca es la cabina accesible de una "variación panel", el suyo
  // NO mide esto: es más honda, y ese panel lo pone `piezasDelFrente` con su
  // propia medida. Sin esta salvedad salían los dos.
  const arrancaLaAccesible =
    llevaAccesibleSiempre(config.tipologia) && tramo.cabinas[0]?.tipo === 'accesible'
  // Y si quien arranca es el campo de orinales, ese extremo tampoco cierra con
  // panel: lo cierra su propio mingitorio. Es el mismo caso del final de la
  // tira visto al revés, y pasa al invertir el área.
  const arrancaElCampo = tramo.cabinas[0]?.tipo === 'orinal'
  if (n > 0 && !tramo.muroInicio && !arrancaLaAccesible && !arrancaElCampo
      && !fuera(claveDivisor(tramo.id, -1))) {
    piezas.push({
      familia: 'PN', anchoCm: config.profundidadCm, altoCm: altoPanelEntre(-1),
      subTipo: 'PNLAT', area, regadera: esRegadera(0),
    })
  }

  // pilastras: una en cada extremo y una por divisor interno.
  // En esquina, nicho y U la pilastra del arranque es la misma que ya puso el
  // tramo anterior, así que ahí se omite para no contarla dos veces.
  if (n > 0) {
    // Cada pilastra lleva SU ancho de catálogo, que la modulación eligió por
    // posición. Los tramos guardados antes de eso no traen la lista: ahí se cae
    // en el ancho único de la configuración, como se hacía antes.
    const anchoDe = (i: number) => tramo.pilastras?.[i] ?? config.anchoPilastraCm
    /**
     * La pieza del frente no siempre es pilastra: pasado el tope del catálogo
     * —120 cm— es un PANEL, porque no hay pilastra tan ancha. Cambia la familia
     * y con ella el subtipo, que es lo que el CIP lee para saber qué está
     * cortando.
     */
    const familiaDe = (i: number) => familiaDelFrente(anchoDe(i), config.modelo)
    const subTipoDe = (i: number, lateral: boolean) =>
      familiaDe(i) === 'PN' ? (lateral ? 'PNLAT' : 'PNCEN') : lateral ? 'PLLAT' : 'PLCEN'
    // En el campo de orinales no hay pilastras: solo los espacios y los
    // mingitorios que los separan. La pilastra de arranque solo va si esa
    // frontera no es del campo.
    // El cuarto PMR arranca contra el muro y lo cierra ese muro, no una
    // pilastra: la que lleva es la del divisor, contra el muro del fondo.
    // Vale igual para las "variación panel": la accesible se planta y su
    // frontera 0 no tiene pilastra de tira, sale del frente.
    const arrancaElCuarto = llevaAccesibleSiempre(config.tipologia) && tramo.cabinas[0]?.tipo === 'accesible'
    // Al invertir el área el cuarto se va a la otra punta: ahí la pilastra que
    // no va es la del FINAL. Sin esto salía una pilastra de 0 cm en el despiece.
    const cierraElCuarto = llevaAccesibleSiempre(config.tipologia) && n > 1 && tramo.cabinas[n - 1]?.tipo === 'accesible'
    if (!omitirPilastraInicial && !fronteraDeOrinal(tramo, 0) && !arrancaElCuarto
        && !fuera(clavePilastra(tramo.id, 0))) {
      piezas.push({
        familia: familiaDe(0),
        anchoCm: anchoDe(0),
        altoCm: altoPilEntre(0),
        regadera: esRegadera(0),
        // contra el muro la pilastra tiene su propio subtipo; un panel no
        subTipo: familiaDe(0) === 'PN' ? 'PNLAT' : tramo.muroInicio ? 'PLLATMUR' : 'PLLAT',
        area,
      })
    }
    for (let i = 0; i < n - 1; i++) {
      // entre dos orinales va el mingitorio, no pilastra
      if (fronteraDeOrinal(tramo, i + 1)) continue
      if (fuera(clavePilastra(tramo.id, i + 1))) continue
      // Donde la tira de baños toca el campo de orinales, la pilastra es
      // LATERAL: cierra la tira, no divide dos cabinas. Vale en los dos
      // sentidos, porque al invertir el área el campo pasa a arrancarla.
      const cierraLaTira =
        (tramo.cabinas[i].tipo === 'orinal') !== (tramo.cabinas[i + 1].tipo === 'orinal')
      // La que sale del cuarto PMR tampoco divide dos cabinas: cierra el cuarto
      // y arranca la tira, así que es LATERAL.
      const salaDelCuarto =
        llevaAccesibleSiempre(config.tipologia) &&
        (tramo.cabinas[i].tipo === 'accesible' || tramo.cabinas[i + 1].tipo === 'accesible')
      piezas.push({
        familia: familiaDe(i + 1),
        anchoCm: anchoDe(i + 1),
        altoCm: altoPilEntre(i + 1),
        regadera: esRegadera(i, i + 1),
        subTipo: subTipoDe(i + 1, cierraLaTira || salaDelCuarto),
        area,
      })
    }
    // el campo de orinales no lleva pilastra de punta: es el mingitorio de cierre,
    // o nada si el último orinal da contra la pared
    if (!fronteraDeOrinal(tramo, n) && !cierraElCuarto && !fuera(clavePilastra(tramo.id, n))) {
      piezas.push({
        familia: familiaDe(n),
        anchoCm: anchoDe(n),
        altoCm: altoPilEntre(n),
        regadera: esRegadera(n - 1),
        subTipo: familiaDe(n) === 'PN' ? 'PNLAT' : tramo.muroFin ? 'PLLATMUR' : 'PLLAT',
        area,
      })
    }
  }

  return piezas
}

/**
 * Las piezas del FRENTE de la cabina accesible en las "variación panel": la
 * pilastra lateral y la pieza del frente.
 *
 * No salen de la tira: la cabina accesible se planta y su frente se reparte
 * aparte, igual que el divisor del Tipo C se reparte sobre el fondo. La puerta
 * no va acá —sale de la cabina, como todas—.
 */
function piezasDelFrente(area: Area): Pieza[] {
  if (!esVariacionPanel(area.config.tipologia)) return []
  const salida: Pieza[] = []
  for (const tramo of area.tramos) {
    const cuarto = cuartoPmr(tramo, area.config)
    if (!cuarto || cuarto.entrada !== 'frente') continue
    for (const pieza of cuarto.frente) {
      if (pieza.tipo === 'puerta') continue
      if (noSeFabrica(area.sinFabricar, claveFrente(tramo.id, pieza.tipo))) continue
      const ancho = Math.round((pieza.hastaCm - pieza.desdeCm) * 10) / 10
      if (ancho <= 0) continue
      // La pieza del FRENTE puede ser tan ancha que ya no exista pilastra: ahí
      // es panel. Las dos laterales son siempre pilastra.
      const familia = pieza.tipo === 'frente' ? familiaDelFrente(ancho, area.config.modelo) : 'PL'
      salida.push({
        familia,
        anchoCm: ancho,
        altoCm: altoPilastra(area.config),
        // La lateral topa contra el muro o contra el panel de cierre; la de
        // CIERRE va contra el panel divisor y es contra la que cierra la
        // puerta. El muro que le toca a la lateral es el de SU punta: al
        // invertir el área la cabina se va al otro extremo.
        subTipo: familia === 'PN'
          ? 'PNLAT'
          : pieza.tipo === 'pilastra' && (cuarto.lado === 'inicio' ? tramo.muroInicio : tramo.muroFin)
            ? 'PLLATMUR'
            : 'PLLAT',
        area: area.nombre,
      })
    }
    // Sin muro de ese lado —el Tipo E— la cabina accesible cierra con un panel
    // suyo, y es más hondo que los de las demás cabinas porque ella lo es.
    //
    // Solo hace falta cuando la accesible ARRANCA la tira: ese panel le queda a
    // la izquierda y el recorrido de cabinas, que emite el de la derecha, no lo
    // puede sacar. Cuando cierra la tira —área invertida— ella misma lo emite.
    const sinMuro = cuarto.lado === 'inicio' && !tramo.muroInicio
    if (sinMuro && !noSeFabrica(area.sinFabricar, claveFrente(tramo.id, 'panel'))) {
      salida.push({
        familia: 'PN',
        anchoCm: cuarto.profCm,
        altoCm: alturasDeConfig(area.config).panel,
        subTipo: 'PNLAT',
        area: area.nombre,
      })
    }
  }
  return salida
}

/**
 * La pilastra con la que el divisor del cuarto PMR cierra contra el muro del
 * fondo. No sale de la tira sino de la profundidad: el divisor es panel +
 * puerta + esta pilastra, y sin ella el despiece no cierra el cuarto.
 */
function pilastraDelDivisor(area: Area): Pieza[] {
  if (area.config.tipologia !== 'PMR') return []
  const salida: Pieza[] = []
  for (const tramo of area.tramos) {
    const cuarto = cuartoPmr(tramo, area.config)
    if (!cuarto || cuarto.pilastraCm <= 0) continue
    salida.push({
      familia: 'PL',
      anchoCm: cuarto.pilastraCm,
      altoCm: altoPilastra(area.config),
      subTipo: 'PLLATMUR',
      area: area.nombre,
    })
  }
  return salida
}

export function piezasDeArea(area: Area): Pieza[] {
  const tipo = tipologia(area.config.tipologia)
  const piezas = area.tramos.flatMap((t, i) =>
    piezasDeTramo(
      t, area.config, area.nombre,
      tipo.esquinaCompartida && i !== tipo.principal,
      area.sinFabricar,
    ),
  )
  piezas.push(...pilastraDelDivisor(area))
  piezas.push(...piezasDelFrente(area))
  piezas.push(...piezasDeSoporte(area))

  // orinales sueltos de un baño mixto: N orinales llevan N−1 divisores.
  // En un área de solo orinales los divisores ya salieron de las propias cabinas.
  const soloOrinales = esSoloOrinales(area.config.tipologia)
  // Desde que los orinales entran en la tira, sus mamparas ya salieron con ellos.
  // Esta suma queda SOLO para los proyectos guardados antes de eso, que traen la
  // cantidad en la configuración pero no los orinales dibujados.
  const enLaTira = area.tramos.reduce(
    (t, tr) => t + tr.cabinas.filter((c) => c.tipo === 'orinal').length,
    0,
  )
  const divisores = soloOrinales || enLaTira > 0 ? 0 : Math.max(0, area.config.orinales - 1)
  for (let i = 0; i < divisores; i++) {
    const mg = mamparaDe(area.config, i)
    piezas.push({
      familia: 'MG',
      anchoCm: mg.anchoCm,
      altoCm: mg.altoCm,
      subTipo: mg.altoCm >= 150 ? 'MG150' : 'MG120',
      area: area.nombre,
    })
  }
  return piezas
}

/** cómo se nombra cada familia en un aviso, para que se lea como habla planta */
const NOMBRE_FAMILIA: Record<Familia, string> = {
  PT: 'puerta',
  PN: 'panel',
  PL: 'pilastra',
  MG: 'mampara de mingitorio',
}

/**
 * Las piezas del área cuya medida NO existe.
 *
 * Una pieza se fabrica si su ancho está en la ficha del modelo o si alguien la
 * dio de alta como ESPECIAL. Cualquier otro número es una medida inventada:
 * el plano se dibuja igual, el CSV sale igual y la cotización le pone precio,
 * pero en planta no hay con qué cortarla.
 *
 * Aparecen por dos caminos. Uno, proyectos viejos: se guardaron con una lista
 * de medidas que después cambió —el panel de 165 y el de 180 dejaron de venir
 * a 180 de alto, por ejemplo— y al abrirlos la pieza sigue ahí. Dos, las
 * especiales: se dan de alta para un modelo y si el área cambia de modelo, o
 * si la lista se rehace, dejan de existir sin que nadie lo note.
 *
 * Por eso esto se corre SIEMPRE y no solo al modular (Dayanna, 18-nov-2026:
 * *"revisar siempre las medidas, porque hay cotizaciones con medidas
 * especiales o que no existen"*). Devuelve una línea por medida distinta, no
 * por pieza: en un baño de ocho cabinas el mismo panel raro saldría ocho veces.
 */
export function medidasQueNoExisten(area: Area, pais: Pais = 'CR'): string[] {
  const { config } = area
  const altoPanel = alturasDeConfig(config).panel
  const existe = (p: Pieza): boolean => {
    if (p.familia === 'PT') return anchosPuerta(pais, config.modelo).includes(p.anchoCm)
    if (p.familia === 'PL') return anchosPilastra(config.modelo).includes(p.anchoCm)
    if (p.familia === 'PN') return anchosPanel(config.modelo, altoPanel, pais).includes(p.anchoCm)
    return mgMedidas(config.linea, config.modelo).some(
      (m) => m.anchoCm === p.anchoCm && m.altoCm === p.altoCm,
    )
  }
  const vistas = new Map<string, { pieza: Pieza; cuantas: number }>()
  for (const p of piezasDeArea(area)) {
    // la canaleta y las piezas de 0 no son material de catálogo
    if (!p.anchoCm || p.anchoCm <= 0) continue
    if (existe(p)) continue
    const clave = `${p.familia}:${p.anchoCm}:${p.familia === 'MG' ? p.altoCm : ''}`
    const previo = vistas.get(clave)
    if (previo) previo.cuantas += 1
    else vistas.set(clave, { pieza: p, cuantas: 1 })
  }
  return [...vistas.values()].map(({ pieza, cuantas }) => {
    const medida = pieza.familia === 'MG' ? `${pieza.anchoCm} × ${pieza.altoCm}` : `${pieza.anchoCm} cm`
    const veces = cuantas > 1 ? ` (×${cuantas})` : ''
    return `${NOMBRE_FAMILIA[pieza.familia]} de ${medida}${veces}`
  })
}

/**
 * Las piezas que refuerzan una pilastra de punta grande.
 *
 * La COSTILLA y el SÁNDWICH son material y se fabrican: la primera es una
 * pieza de canto de 19 y el segundo una segunda pilastra de 24, espalda con
 * espalda. El REFUERZO no: va en el juego de herrajes, así que no suma pieza.
 */
function piezasDeSoporte(area: Area): Pieza[] {
  const salida: Pieza[] = []
  for (const tramo of area.tramos) {
    for (const s of soportesDe(tramo, area.config)) {
      if (s.anchoCm <= 0) continue
      if (noSeFabrica(area.sinFabricar, claveSoporte(tramo.id, s.frontera))) continue
      const contraMuro = s.frontera === 0 ? tramo.muroInicio : tramo.muroFin
      salida.push({
        familia: 'PL',
        anchoCm: s.anchoCm,
        altoCm: altoPilastra(area.config),
        subTipo: contraMuro ? 'PLLATMUR' : 'PLLAT',
        area: area.nombre,
      })
    }
  }
  return salida
}

export interface RenglonAgrupado {
  sku: string
  subTipo: string
  orientacion: string
  area: string
  cantidad: number
  familia: Familia
  anchoCm: number
  altoCm: number
  /** la pieza es de un cubículo de regadera; Syclick la pide con otro SKU */
  regadera?: boolean
}

/** el orden en que se leen las piezas: puerta, panel, pilastra y mingitorio */
const ORDEN_FAMILIA: Record<Familia, number> = { PT: 0, PN: 1, PL: 2, MG: 3 }

/** lo mismo, pero para el `tipo` con el que la cotización nombra cada renglón */
const ORDEN_TIPO: Record<string, number> = { Puerta: 0, Panel: 1, Pilastra: 2, Mingitorio: 3 }

/**
 * Pone los renglones en el orden en que se leen: puerta, panel, pilastra y
 * mingitorio.
 *
 * Es el orden que pidió Dayanna el 10-dic-2026: *"el acomodo de las piezas
 * para la cotización puede ser puerta, panel, pilastra y mingitorio, esto en
 * cada área y en el cuadro de cantidades de piezas"*. Lo que no es ninguna de
 * las cuatro —un herraje, un grabado— se va al final, en el orden en que vino.
 */
export function enOrdenDeLectura(renglones: RenglonBOM[]): RenglonBOM[] {
  const peso = (t: string) => ORDEN_TIPO[t] ?? Object.keys(ORDEN_TIPO).length
  return renglones
    .map((r, i) => ({ r, i }))
    .sort((a, b) => peso(a.r.tipo) - peso(b.r.tipo) || a.i - b.i)
    .map((x) => x.r)
}

/** familia y medida: la llave con la que el despiece y la cotización se comparan */
const claveDeMedida = (familia: Familia, anchoCm: number, altoCm: number) =>
  `${familia}${anchoCm}x${altoCm}`

/**
 * La cotización de un área, ya sin las piezas que ya están puestas en la obra.
 *
 * `bom` cuenta la tira —cabina por cabina, frontera por frontera— y no sabe
 * nada de las piezas marcadas: esas viven en el despiece. Por eso el descuento
 * se hace acá, restando: se saca el despiece con todo y el despiece de verdad,
 * y cada pieza que falta le baja uno a su renglón. Así la cotización cuenta lo
 * mismo que el CSV del CIP, Syclick y Odoo, que es justo lo que la app revisa
 * antes de mandar el pedido.
 */
export function bomDeArea(area: Area, precios: Parameters<typeof bom>[2]): RenglonBOM[] {
  const renglones = enOrdenDeLectura(bom(area.tramos, area.config, precios))
  if ((area.sinFabricar ?? []).length === 0) return renglones

  const contar = (piezas: Pieza[]) => {
    const m = new Map<string, number>()
    for (const p of piezas) {
      const k = claveDeMedida(p.familia, p.anchoCm, p.altoCm)
      m.set(k, (m.get(k) ?? 0) + 1)
    }
    return m
  }
  const conTodo = contar(piezasDeArea({ ...area, sinFabricar: [] }))
  const quedan = contar(piezasDeArea(area))

  const salida = renglones.map((r) => ({ ...r }))
  for (const [clave, cuantas] of conTodo) {
    let sobran = cuantas - (quedan.get(clave) ?? 0)
    if (sobran <= 0) continue
    for (const r of salida) {
      if (sobran <= 0) break
      if (r.clave !== clave || r.cantidad <= 0) continue
      const baja = Math.min(r.cantidad, sobran)
      r.cantidad -= baja
      sobran -= baja
    }
  }
  return salida.filter((r) => r.cantidad > 0)
}

/** junta piezas iguales, igual que hace la OC del Constructor actual */
export function agrupar(piezas: Pieza[], config: Config): RenglonAgrupado[] {
  const mapa = new Map<string, RenglonAgrupado>()
  for (const p of piezas) {
    const codigo = sku(p, config)
    // la de regadera no se junta con la normal aunque midan igual: Syclick las
    // pide con SKU distinto
    const clave = `${codigo}|${p.subTipo}|${p.area}|${p.regadera ? 'RG' : ''}`
    const previo = mapa.get(clave)
    if (previo) previo.cantidad += 1
    else
      mapa.set(clave, {
        sku: codigo,
        subTipo: p.subTipo,
        orientacion: orientacionDeSubTipo(p.subTipo),
        area: p.area,
        cantidad: 1,
        familia: p.familia,
        anchoCm: p.anchoCm,
        altoCm: p.altoCm,
        regadera: p.regadera,
      })
  }
  return [...mapa.values()]
}

/**
 * Los renglones del cuadro de piezas del plano, en el orden en que se leen:
 * puerta, panel, pilastra y mingitorio, y dentro de cada familia de la medida
 * más angosta a la más ancha.
 *
 * Antes se ordenaban por el SubTipo, que es texto —MG, PL, PN, PT—, así que el
 * cuadro arrancaba por los mingitorios y terminaba por las puertas: justo al
 * revés de como se lee la cotización.
 */
export function enOrdenDeCuadro(renglones: RenglonAgrupado[]): RenglonAgrupado[] {
  return [...renglones].sort(
    (a, b) =>
      ORDEN_FAMILIA[a.familia] - ORDEN_FAMILIA[b.familia] ||
      a.anchoCm - b.anchoCm ||
      a.altoCm - b.altoCm ||
      a.subTipo.localeCompare(b.subTipo),
  )
}
