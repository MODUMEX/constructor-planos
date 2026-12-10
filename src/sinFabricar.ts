/**
 * Las piezas que NO se fabrican.
 *
 * De un mismo pedido a veces hay que hacer solo unas cuantas piezas: el resto
 * ya está puesto y se reutiliza (Dayanna, 10-dic-2026: *"a veces de los mismos
 * pedidos debemos fabricar solo 1 o 5 o 10 piezas que se ven afectadas en la
 * instalación"*). Esas piezas se marcan sobre el plano, salen **más claras y
 * sin su medida**, y desaparecen de la cotización, del CSV del CIP, de Syclick
 * y de Odoo: si no se fabrica, no se cobra ni llega a planta.
 *
 * Se marcan en el PLANO y no en la lista de la cotización porque esa lista
 * viene agrupada por medida —«4 × PL 24»— y ahí no hay manera de decir CUÁL de
 * las cuatro es la que ya está puesta.
 *
 * La geometría no cambia: la pieza sigue ocupando su lugar y el área mide lo
 * mismo. Lo único que cambia es que no se hace.
 *
 * La clave es la POSICIÓN de la pieza, no la pieza: `tramo:familia:índice`,
 * con los mismos índices que usa el dibujo. Así el plano y el despiece hablan
 * de lo mismo sin tener que guardar un identificador por pieza. Si el área se
 * vuelve a modular con otra cantidad de cabinas, las claves que ya no existen
 * simplemente no calzan con nada.
 */

/** la puerta de la cabina `i` */
export const clavePuerta = (tramoId: string, i: number) => `${tramoId}:PT:${i}`

/**
 * El divisor que la cabina `i` tiene A SU DERECHA: panel de cabina o mampara
 * de mingitorio, lo que toque. El `-1` es el cierre del extremo izquierdo.
 */
export const claveDivisor = (tramoId: string, i: number) => `${tramoId}:DIV:${i}`

/** la pilastra de la frontera `k`, de 0 a la cantidad de cabinas */
export const clavePilastra = (tramoId: string, k: number) => `${tramoId}:PL:${k}`

/** la costilla o el refuerzo de la frontera `k` */
export const claveSoporte = (tramoId: string, k: number) => `${tramoId}:SOP:${k}`

/** las piezas del frente de la cabina accesible en las "variación panel" */
export const claveFrente = (tramoId: string, cual: string) => `${tramoId}:MR:${cual}`

export const noSeFabrica = (sinFabricar: Iterable<string> | undefined, clave: string): boolean => {
  if (!sinFabricar) return false
  for (const c of sinFabricar) if (c === clave) return true
  return false
}

/** marca o desmarca una pieza, para el menú del plano */
export function alternar(sinFabricar: string[] | undefined, clave: string): string[] {
  const lista = sinFabricar ?? []
  return lista.includes(clave) ? lista.filter((c) => c !== clave) : [...lista, clave]
}
