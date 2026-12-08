/**
 * La cota de arriba de un ORINAL: escribir ahí tiene que mover el mingitorio.
 *
 * Un orinal no es una cabina. No tiene puerta, y lo que se guarda de él es el
 * ESPACIO entre mamparas; la cota de arriba, en cambio, mide el LUGAR entero,
 * que además se lleva lo que le toca de las piezas de al lado. El reparto de
 * las cabinas tomaba ese ancho de lugar como si fuera la puerta, así que por
 * más que se escribiera un número nunca daba (Dayanna, 8-dic-2026: *"al
 * intentar cambiar la medida del espacio de mingitorios no me deja desde
 * arriba"*). Ahora de lo escrito se descuentan las piezas vecinas y lo que
 * queda es el orinal.
 *
 *   npm run probar-cota-orinal
 */
import { ladosDeCabina, lugaresDe, reajustarConPuertas, pedidoDeModulacion, snap } from '../src/modulacion'
import { anchoDeOrinal } from '../src/geometria'
import type { Cabina, Config, Tramo } from '../src/types'

let mal = 0
const ok = (b: boolean, t: string) => { if (!b) mal++; console.log(`${b ? '✓' : '✕'} ${t}`) }

const cfg = (extra: Record<string, unknown> = {}) => ({
  tipologia: 'E', modelo: 'ESTANDAR', linea: 'LEEDER',
  claroCm: 400, profundidadCm: 130, cantidad: 3, alturaCm: 210,
  puertaCm: 60, anchoPilastraCm: 24, orinales: 2, montaje: 'PISO_HEADRAIL',
  color: 'ALUMINA 2103', acabado: 'Laminado Compacto', terminacion: 'ZOCLO',
  espesorMm: 12, mgAnchoCm: 45, mgAlturaCm: 120, mamparasMG: [], ...extra,
}) as unknown as Config

const baño = (id: string, anchoCm: number, puertaCm: number) =>
  ({ id, tipo: 'normal', anchoCm, puerta: { anchoCm: puertaCm, tipo: 'puerta', mano: 'izq', abre: 'afuera' } }) as unknown as Cabina
const orinal = (id: string, anchoCm: number) =>
  ({ id, tipo: 'orinal', anchoCm, puerta: { anchoCm: 0, tipo: 'ninguna', mano: 'izq', abre: 'afuera' } }) as unknown as Cabina

const cabinas = [baño('b1', 90, 60), baño('b2', 90, 60), orinal('o1', 82.5), orinal('o2', 70)]
const pilastras = [24, 24, 24, 1.27, 24]
const tramo = {
  id: 't1', claroCm: 400, muroInicio: true, muroFin: true, cabinas, pilastras,
} as unknown as Tramo

/** lo que la app le descuenta a lo escrito: las piezas vecinas del lugar */
function lados(t: Tramo, i: number, config: Config) {
  return ladosDeCabina(lugaresDe(t.cabinas), (k) => t.pilastras?.[k] ?? config.anchoPilastraCm, i)
}

console.log('— el lugar del orinal mide más que el orinal')
{
  const config = cfg()
  const { izq, der } = lados(tramo, 2, config)
  const libre = anchoDeOrinal(tramo, 2, config.anchoPilastraCm)
  ok(izq + der > 0, `el lugar se lleva ${izq} + ${der} cm de las piezas de al lado`)
  // la medida del orinal se muestra a medios centímetros, como el resto del plano
  ok(Math.abs(cabinas[2].anchoCm - izq - der - libre) <= 0.26,
    `lugar ${cabinas[2].anchoCm} − ${izq} − ${der} = orinal de ${libre}`)
}

console.log('')
console.log('— escribir el mismo número que ya muestra la cota no mueve nada')
{
  const config = cfg()
  const { izq, der } = lados(tramo, 2, config)
  const pedido = snap(cabinas[2].anchoCm - izq - der)
  ok(pedido === anchoDeOrinal(tramo, 2, config.anchoPilastraCm),
    `escribir ${cabinas[2].anchoCm} pide un orinal de ${pedido}, que es el que ya tiene`)
}

console.log('')
console.log('— y pedir un lugar más angosto da un lugar más angosto')
for (const quiero of [70, 65, 60]) {
  const config = cfg()
  const { izq, der } = lados(tramo, 2, config)
  const cuerpo = snap(quiero - izq - der)
  const p = pedidoDeModulacion(tramo, config, false)
  const r = reajustarConPuertas(
    cabinas, tramo.claroCm, p.murosPilastra, p.extremoAbierto, p.cuartoCm,
    undefined, pilastras, [null, null, cuerpo, null], p.cuartoComeMuro,
    { inicio: tramo.muroInicio, fin: tramo.muroFin },
  )
  if (!r) { ok(false, `pidiendo ${quiero} no hubo reparto`); continue }
  const t2 = { ...tramo, cabinas: r.cabinas, pilastras: r.pilastras } as unknown as Tramo
  const libre = anchoDeOrinal(t2, 2, config.anchoPilastraCm)
  ok(Math.abs(libre - cuerpo) < 0.051,
    `pido un lugar de ${quiero} → orinal de ${cuerpo} y queda de ${libre}`)
  ok(Math.abs(r.cabinas[2].anchoCm - quiero) < 1.01,
    `  y el lugar queda de ${r.cabinas[2].anchoCm}, que es lo que se escribió`)
}

console.log(mal === 0 ? '\nTodo cuadra.' : `\n${mal} caso(s) mal.`)
process.exit(mal === 0 ? 0 : 1)
