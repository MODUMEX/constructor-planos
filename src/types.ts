export type Linea = 'LEEDER' | 'SUPERIOR' | 'TOUCHLESS'

/** los tres acabados del catálogo; solo Superior 2.0 usa los dos últimos */
export type Acabado =
  | 'Laminado Compacto'
  | 'Esmaltada Antigrafiti'
  | 'Acero Inoxidable'
  // de la lista de México: como el antigrafiti y el inoxidable, el acabado ES
  // el color. El ARTE estaba acá y se eliminó el 2-oct-2026: ya no se fabrica.
  | 'Fórmica'

/**
 * Acabado del juego de herrajes. Va en juego completo: negro es todo negro,
 * no se elige pieza por pieza.
 */
export type HerrajeAcabado = 'INOX' | 'NEGRO'

/** tier del color, que es lo que define su tarifa */
/**
 * El tier del color, que es lo que decide con qué $/m² se cobra.
 *
 * Costa Rica usa `linea` y `especial`; México parte el laminado compacto en
 * Grupo 1 (`linea`) y Grupo 2, y además tiene Fórmica. `aceroInox` y
 * `antigrafiti` son de la línea Superior 2.0 en los dos países.
 */
export type TierColor =
  | 'linea'
  | 'grupo2'
  | 'especial'
  | 'formica'
  | 'antigrafiti'
  | 'aceroInox'

export type Moneda = 'USD' | 'CRC' | 'MXN'

/**
 * País donde se fabrica. Manda sobre la lista de colores: Costa Rica trabaja
 * con los diez del catálogo y México con la lista de materia prima de la
 * planta, que va con código.
 */
export type Pais = 'CR' | 'MX'

export type Montaje = 'PISO_HEADRAIL' | 'PISO' | 'PISO_TECHO'

/**
 * Qué hay en cada cabina. 'vacia' es un hueco de la tira sin sanitario: se
 * fabrica igual —lleva sus paneles y su puerta— pero es la única que no lleva
 * sanitario dibujado. El tipo manda el dibujo: inodoro, regadera u orinal.
 * Reemplaza a 'ambulatoria', que pedía 90 cm de ancho. Un proyecto viejo
 * guardado con ese valor abre y se dibuja, pero pasa a comportarse como una
 * cabina normal: pierde ese mínimo y su rótulo en el plano.
 */
export type TipoCabina = 'normal' | 'accesible' | 'vacia' | 'regadera' | 'orinal'

/**
 * Las regaderas también llevan puerta: la cortina no es una opción del
 * catálogo. Un proyecto viejo guardado con 'cortina' se dibuja como puerta.
 */
export type TipoPuerta = 'puerta' | 'ninguna'

export type Apertura = 'adentro' | 'afuera'

export type Mano = 'izq' | 'der'

export interface Puerta {
  anchoCm: number
  apertura: Apertura
  mano: Mano
  tipo: TipoPuerta
}

export interface Cabina {
  id: string
  anchoCm: number
  tipo: TipoCabina
  puerta: Puerta
  /**
   * El ancho PEDIDO para un espacio libre —un lugar sin puerta—, en cm.
   *
   * Sin este dato el hueco se lleva todo lo que sobre del claro, que es lo
   * razonable cuando nadie lo midió. Pero el hueco casi siempre viene del plano
   * del arquitecto —una columna, un lavamanos, un paso— y entonces la medida la
   * pone el vendedor: acá queda clavada y son las PILASTRAS las que se
   * reacomodan para cerrar el claro, como en cualquier otra tira.
   */
  libreCm?: number
  /** panel divisor a la derecha de esta cabina */
  panel: {
    recorte: 'ninguno' | 'simple' | 'doble'
    refuerzoBarra: boolean
  }
}

export type Orientacion = 'horizontal' | 'vertical'

export interface Tramo {
  id: string
  nombre: string
  orientacion: Orientacion
  /** largo del muro disponible, en cm */
  claroCm: number
  muroInicio: boolean
  muroFin: boolean
  cabinas: Cabina[]
  /**
   * El tramo está ESPEJADO: se invirtió con el botón ⇄.
   *
   * Las piezas guardadas ya están en el orden que se ve, así que el dibujo y el
   * despiece salen de ellas sin más. Hace falta saberlo para volver a modular:
   * el buscador arma siempre la tira canónica —el cuarto accesible primero, los
   * orinales al final—, así que antes de modular se desespeja y después se
   * vuelve a espejar. Sin esto, mover una pilastra en un área invertida la
   * daba vuelta sola.
   */
  espejo?: boolean
  /**
   * Ancho de cada pilastra, en orden y en cm: son `cabinas.length + 1` piezas,
   * porque la tira es PILASTRA · PUERTA · PILASTRA · PUERTA … PILASTRA.
   * Salen del catálogo (familia PI), no son un ancho libre.
   *
   * Los proyectos guardados antes de esto no la traen: quien la lea debe
   * tolerar que falte y caer en el ancho único de la configuración.
   */
  pilastras?: number[]
  /**
   * Los CENTROS DE CARGA del área: una entrada por cabina, en cm desde el
   * arranque del tramo hasta el eje de la descarga, tal como vienen en el plano
   * del arquitecto. En blanco donde no se sabe.
   *
   * Cuando están, el inodoro se dibuja AHÍ y no en el centro de la cabina, y la
   * tira se puede modular alrededor de ellos: la frontera entre dos cabinas se
   * va al punto medio de sus dos descargas.
   */
  centrosCm?: (number | null)[]
  /**
   * El soporte elegido para cada pilastra de PUNTA, por número de frontera.
   *
   * Solo las puntas lo piden, y solo pasados los 55 cm. Donde no hay nada
   * elegido sale la costilla, que es lo que manda la regla; acá se guarda
   * únicamente lo que el vendedor cambió sobre el plano.
   */
  soportes?: (Soporte | null)[]
  /** relleno contra la pared cuando las piezas quedan cortas por 5 cm o menos */
  canaletaCm?: number
  /**
   * Lo que le falta a la tira para cerrar el claro y se resuelve EN LA OBRA,
   * en cm: hasta 1 cm lo absorbe el herraje. El plano lo tiene que decir, así
   * que se guarda en vez de deducirlo —el total de las piezas no se puede
   * comparar con el claro a secas, porque cada puerta traslapa sobre sus
   * pilastras—.
   */
  ajusteCm?: number
  /**
   * Cómo cerró la tira contra el claro: 'exacto', 'canaleta' (falta relleno),
   * 'sobra' (queda un hueco que la canaleta no tapa) o 'falta' (las piezas se
   * pasan). Lo pone el buscador de modulación para poder avisarlo en pantalla.
   */
  ajuste?: 'exacto' | 'canaleta' | 'sobra' | 'falta'
  /** lo mismo, explicado para el vendedor */
  mensaje?: string
  /** cuando la cabina accesible no llegó al ancho pedido, por qué */
  avisoAccesible?: string
  /**
   * El ancho de cabina accesible con el que se moduló esta tira.
   *
   * No es lo que mide la cabina: es lo que se PIDIÓ. Sirve para saber que el
   * dibujo quedó viejo cuando se cambia esa medida en el paso de medidas, que
   * es distinto de compararlo con el ancho dibujado —el buscador no siempre
   * llega a la medida pedida, y entonces la comparación daba distinto siempre
   * y la tira se remodulaba sola, borrando lo que se movió a mano—.
   */
  anchoAccesiblePedidoCm?: number
  /**
   * Posiciones de pilastra que el CLIENTE ya eligió a mano. Se respetan tal
   * cual en cada nueva modulación: solo se reacomodan las que no tocó. Así
   * puede armar 30 · 40 · 50 y no tres iguales.
   */
  pilastrasFijas?: number[]
}

export type TipologiaId =
  | 'RECTA_ENTRE_MUROS'
  | 'RECTA_MURO_IZQ'
  | 'RECTA_MURO_DER'
  | 'ISLA'
  | 'PMR'
  | 'ORINALES'
  | 'ORINALES_ENTRE_MUROS'
  // Las tres de la hoja de LEEDER que llevan la cabina de movilidad reducida
  // MÁS HONDA que el resto, con su panel haciendo de pared para la tira.
  | 'MR_PANEL_E'
  | 'MR_PANEL_L'
  | 'MR_PANEL_U'

/**
 * Con qué se refuerza una pilastra de punta que pasa de 55 cm.
 *
 *   costilla → una pieza de canto, de 19 cm como mínimo, pegada a la pilastra
 *   refuerzo → el refuerzo superior, que ya va en el juego de herrajes
 *   sandwich → una SEGUNDA pilastra, de 24 como mínimo, espalda con espalda
 *
 * La costilla es la que sale por defecto. Las tres se eligen sobre el plano.
 */
export type Soporte = 'costilla' | 'refuerzo' | 'sandwich'

export type Terminacion = 'ZOCLO' | 'PATAS'

export interface Config {
  linea: Linea
  modelo: string
  acabado: Acabado
  color: string
  /** código de materia prima; solo lo llevan los colores de México */
  colorCodigo?: string
  montaje: Montaje
  bisagra: string
  /** acabado del juego completo de herrajes */
  herrajeAcabado: HerrajeAcabado
  alturaCm: number
  /**
   * El alto de PUERTA Y PANEL cuando el modelo deja elegirlo.
   *
   * La ficha de Touchless S3 ofrece 150, 170 y 180; la pilastra sigue siendo
   * la del modelo. Sin este dato manda la altura de la ficha, que es lo que
   * pasa con los proyectos guardados antes de que se pudiera elegir.
   */
  alturaPiezaCm?: number
  profundidadCm: number
  anchoAccesibleCm: number
  /**
   * El FONDO de la cabina de movilidad reducida, en cm.
   *
   * Solo lo usan las tipologías "variación panel": ahí la cabina accesible es
   * más honda que las demás —la hoja de LEEDER las dibuja con 180 contra los
   * 135 del resto— y esa diferencia es el RECESO en el que se mete la tira de
   * baños. Si no viene, se usa el fondo de las cabinas normales y no hay
   * receso.
   */
  profundidadAccesibleCm?: number
  /**
   * La pilastra LATERAL con la que arranca el frente de la cabina accesible en
   * las tipologías "variación panel", en cm.
   *
   * Es la que se elige —se arrastra en el plano, igual que las de la tira— y la
   * pieza del FRENTE se lleva lo que quede. La hoja de LEEDER la dibuja de 19.
   */
  pilastraLateralMrCm?: number
  /**
   * La pilastra de CIERRE del frente de la accesible, en cm: la del lado del
   * panel divisor, contra la que cierra la puerta.
   *
   * No tiene por qué medir lo mismo que la lateral. Si no viene, se usa la
   * medida de la lateral, que es como salían antes de poder elegirlas aparte.
   */
  pilastraCierreMrCm?: number
  /**
   * La medida de puerta que pidió el cliente, en cm. No se captura en un campo
   * aparte: queda pedida cuando se elige una medida en el menú del plano. La
   * modulación gira en torno a ella: si está puesta, las puertas NO se tocan y
   * lo único que el buscador mueve son las pilastras.
   */
  puertaCm?: number
  /**
   * La medida pedida para la puerta de la cabina accesible, aparte de la de las
   * cabinas normales. Se guarda al elegirla en el menú del plano y sale de las
   * que la ficha marca como accesibles: 85, 90 y 100 cm.
   */
  puertaAccesibleCm?: number
  anchoPilastraCm: number
  /**
   * La pilastra con la que el divisor del CUARTO PMR cierra contra el muro del
   * fondo, en cm.
   *
   * Se elige igual que las de la tira —arrastrándola en el plano— y es la que
   * manda: lo que queda del fondo se lo lleva el PANEL del divisor, que por eso
   * es más largo que los de las demás cabinas. Si no viene, se usa la medida
   * que salía antes, para que un plano ya guardado se siga viendo igual.
   */
  pilastraPmrCm?: number
  /** espesor del material de PT, PN y PL, en mm: 3 en Superior, 12 en compacto */
  espesorMm: number
  terminacion: Terminacion
  kap: boolean
  /** si el área lleva cabina accesible. Los proyectos viejos no lo traen: ahí
   *  se deduce de la tipología, que es como se decidía antes. */
  llevaAccesible?: boolean
  orinales: number
  /** ancho de cada orinal, en cm; los proyectos viejos van con 60 */
  anchoOrinalCm?: number
  /**
   * El ancho pedido para CADA orinal, en orden y en cm. No tienen que medir
   * todos lo mismo: el cliente decide la medida de cada uno, igual que con las
   * pilastras. Los que queden vacíos salen del ancho general de arriba.
   *
   * En cuanto uno lleva medida pedida, los orinales dejan de ensancharse para
   * cerrar el claro: eso lo resuelven las pilastras.
   */
  anchosOrinalCm?: (number | null)[]
  mgAlturaCm: number
  /** ancho de la mampara de mingitorio; la ficha da 45 y 60, y los viejos van con 60 */
  mgAnchoCm?: number
  /**
   * La medida de CADA mampara, en orden, como "45x120". Lo que se cotiza y se
   * fabrica de un campo de orinales son las mamparas, no el hueco entre ellas:
   * por eso se eligen una por una y el ancho del orinal se deja en paz.
   *
   * La que quede vacía toma `mgAnchoCm` × `mgAlturaCm`, que siguen siendo la
   * medida general del área. Cuántas hay depende del layout: entre muros son
   * una menos que los orinales, y cerrando con mampara son una por orinal.
   */
  mamparasMG?: (string | null)[]

  // ---------- cuarto PMR ----------
  // El cuarto accesible no es una cabina más ancha: es un CUARTO, y se modula
  // en las dos direcciones. A lo ancho ocupa su propia medida sobre el claro;
  // a lo hondo llega hasta el fondo del lugar, no hasta el fondo de la cabina.
  // El divisor que lo separa de las cabinas es una tira modulada a lo largo de
  // esa profundidad: panel, la puerta del cuarto y el frente.

  /**
   * La profundidad del LUGAR, no la de la cabina. Es la pared contra la que
   * corre el divisor del cuarto. Los proyectos viejos no la traen: ahí se
   * arranca con la profundidad de cabina y el vendedor la corrige.
   */
  profundidadLugarCm?: number
  /** ancho del cuarto PMR; el Constructor viejo arranca en 162, entre 150 y 300 */
  anchoPmrCuartoCm?: number
  /** ancho del panel del divisor del cuarto; el resto de la profundidad es puerta y frente */
  anchoPanelDivisorPmrCm?: number
  /** cómo cierra el cuarto del lado opuesto al muro: con muro (P+) o con panel (PP) */
  cierrePmr?: 'muros' | 'panel'
  // ---------- lo que se pidió en el paso de medidas ----------
  // Van en la configuración porque son POR ÁREA: un proyecto tiene varias y
  // casi nunca miden lo mismo. Antes vivían en un estado suelto del paso 6, así
  // que al cambiar de área seguían los números de la anterior.

  /**
   * El área se modula CON LOS CENTROS DE CARGA: la plomería ya está en el piso
   * y es ella la que manda.
   *
   * Es una opción del área, no una vista: mientras esté apagada el plano no
   * pregunta ni dibuja descargas y todo se reparte como siempre. Encendida, los
   * centros son un dato FIJO del lugar —no se mueven nunca— y lo que se acomoda
   * alrededor son las piezas.
   */
  usaCentrosCarga?: boolean

  /**
   * El plano se dibuja con la PARED ABAJO y las cabinas mirando hacia arriba.
   *
   * No cambia una sola medida ni una sola pieza: es la misma tira vista desde
   * el otro lado, como cuando el baño cae del lado de abajo en el plano del
   * arquitecto y hay que entregarlo en esa orientación para poder calcarlo.
   * Invertir el área es otra cosa: eso sí mueve las cabinas de punta a punta.
   *
   * Lo leen los dos dibujantes —la pantalla y el PDF— a través del marco de
   * `marcosDe`, así que basta con dar vuelta el eje de la profundidad.
   */
  muroAbajo?: boolean
  /** el claro que dio el vendedor para esta área, en cm */
  claroPedidoCm?: number
  /** cuántas cabinas pidió para esta área */
  cabinasPedidas?: number
  tipologia: TipologiaId
}

export interface Area {
  id: string
  nombre: string
  piso: string
  config: Config
  tramos: Tramo[]
  /**
   * Las piezas que NO se fabrican porque ya están puestas en la obra. Se
   * marcan sobre el plano, salen más claras y sin medida, y no llegan ni a
   * la cotización ni a planta. Ver `src/sinFabricar.ts`.
   */
  sinFabricar?: string[]
}

/**
 * Un descuento de la cotización. Se aplican EN CASCADA y en orden: cada uno
 * muerde lo que dejó el anterior, nunca el precio de lista. Dos del 5 % seguidos
 * no son un 10 %.
 *
 * El del distribuidor sale de su ficha y es el único que NO va en el PDF del
 * cliente: es lo que el distribuidor compra, no lo que vende.
 */
export interface Descuento {
  /** 'distribuidor' es el de la ficha; 'manual' los que se agregan a mano */
  origen: 'distribuidor' | 'manual'
  etiqueta: string
  pct: number
  /**
   * Quién PONE un descuento extra, que es lo que decide en qué hoja sale:
   *
   *   Modumex      → le baja el costo al distribuidor, así que va en SU hoja
   *                  y también en la del cliente.
   *   Distribuidor → lo da él de su margen: NO va en su hoja, solo en la del
   *                  cliente, que es a quien se lo está dando.
   *
   * Sin valor se toma como de Modumex, que es como se comportaban los que ya
   * estaban guardados.
   */
  quienLoPone?: 'Modumex' | 'Distribuidor'
}

/**
 * Una pieza EXTRA de la cotización: lo que se agrega a mano y no sale de la
 * modulación. Las de familia se cobran por m² con las medidas que se le den;
 * el herraje y el grabado se cobran por unidad, de la lista de México.
 *
 * `precioUnit` es la salida para lo que no está en ninguna lista: si viene,
 * manda sobre el precio calculado.
 */
export interface Extra {
  tipo: 'puerta' | 'panel' | 'pilastra' | 'mingitorio' | 'costilla' | 'herraje' | 'grabado'
  /** código del herraje o del grabado */
  codigo?: string
  /**
   * La variante de la pieza, con los mismos nombres que usa la modulación:
   * PTAIZQ, PNCEN, PLLATMUR y compañía.
   *
   * El SKU de Odoo no se arma solo con la familia y la medida: una puerta
   * lleva la mano y si abre contra el muro, un panel si es central o lateral,
   * una pilastra su posición. En la modulación eso lo sabe el plano; un extra
   * se pide suelto, así que hay que preguntarlo. El mingitorio no tiene
   * variantes en Odoo y la costilla es siempre una pilastra de costilla: esos
   * dos salen solos y este campo queda en blanco.
   */
  subTipo?: string
  descripcion?: string
  cantidad: number
  anchoCm?: number
  altoCm?: number
  precioUnit?: number
  /**
   * El descuento de ESTA pieza, en por ciento.
   *
   * Los herrajes y los grabados casi nunca llevan el mismo descuento que las
   * mamparas. Si se escribe, manda para este renglón y reemplaza al general;
   * si se deja en blanco, va con el general como cualquier otra pieza.
   */
  descuentoPct?: number
}

export interface Proyecto {
  numero: string
  /** piezas sueltas que se agregan a la cotización, fuera de la modulación */
  extras?: Extra[]
  /** los descuentos que se le agregaron a mano, en el orden en que se aplican */
  descuentos?: Descuento[]
  /** dónde se fabrica; define qué lista de colores se ofrece */
  paisFabricacion: Pais
  obra: string
  cliente: string
  ubicacion: string
  distribuidor: string
  creadoPor: string
  areas: Area[]
}

export interface RenglonBOM {
  sku: string
  /**
   * Familia y medida, para poder comparar este renglón contra el mismo
   * renglón del despiece. El SKU no sirve de llave: cada camino arma el suyo.
   */
  clave?: string
  descripcion: string
  tipo: string
  cantidad: number
  precioUnit: number
  /**
   * Los m² de UNA pieza, los mismos con los que se le saca el precio. Sirven
   * para sumar el área del pedido en la cotización.
   *
   * Las piezas que se cobran por unidad —un herraje, un grabado— no llevan
   * ninguno, y por eso no suman.
   */
  m2Unit?: number
  /** true si el precio salió de la tabla de tarifas por m² */
  tarifaReal?: boolean
  /**
   * El descuento propio de este renglón, en por ciento. Si viene, el renglón
   * NO entra en la cascada general: se descuenta solo con este número.
   */
  descuentoPropioPct?: number
}
