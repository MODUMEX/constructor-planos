/**
 * Las piezas marcadas como «ya está puesta» no se fabrican.
 *
 * De un mismo pedido a veces hay que hacer solo unas cuantas piezas y el resto
 * ya está instalado (Dayanna, 10-dic-2026). Marcada sobre el plano, la pieza
 * desaparece del despiece —y con él de la cotización, del CSV del CIP, de
 * Syclick y de Odoo—, pero NO cambia la modulación: la tira mide lo mismo y
 * las demás piezas salen iguales.
 *
 *   npm run probar-sin-fabricar
 */
import { crearTramos } from '../src/modulacion'
import { agrupar, bomDeArea, enOrdenDeCuadro, piezasDeArea } from '../src/exportar/piezas'
import { claveDivisor, clavePilastra, clavePuerta, claveSoporte } from '../src/sinFabricar'
import type { Area, Config, Pieza } from '../src/types'

let mal = 0
const ok = (b: boolean, t: string) => { if (!b) mal++; console.log(`${b ? '✓' : '✕'} ${t}`) }

function areaDe(tipologia: string, extra: Record<string, unknown> = {}): Area {
  const config = {
    tipologia, modelo: 'ESTANDAR', linea: 'LEEDER',
    claroCm: 450, profundidadCm: 150, cantidad: 4, alturaCm: 200,
    puertaCm: 60, puertaAccesibleCm: 100, anchoAccesibleCm: 155, anchoPilastraCm: 24,
    orinales: 0, montaje: 'PISO_HEADRAIL', color: 'BLANCO',
    acabado: 'Laminado Compacto', terminacion: 'ZOCLO', espesorMm: 12,
    mgAnchoCm: 60, mgAlturaCm: 120, mamparasMG: [], ...extra,
  } as unknown as Config
  return {
    id: 'a1', nombre: 'Baño', piso: '1', config,
    tramos: crearTramos(tipologia as never, config.claroCm, config.cantidad, config, 'CR'),
  }
}

/** cuántas piezas de esa familia tiene el despiece */
const cuantas = (piezas: Pieza[], familia: string) => piezas.filter((p) => p.familia === familia).length
const firma = (piezas: Pieza[]) =>
  piezas.map((p) => `${p.familia}${p.anchoCm}x${p.altoCm}`).sort().join(' ')

console.log('— una tira recta entre muros')
{
  const area = areaDe('RECTA_ENTRE_MUROS')
  const t = area.tramos[0]
  const todas = piezasDeArea(area)
  ok(todas.length > 0, `el despiece completo trae ${todas.length} piezas`)

  // la puerta de la primera cabina
  const conPuerta = piezasDeArea({ ...area, sinFabricar: [clavePuerta(t.id, 0)] })
  ok(cuantas(conPuerta, 'PT') === cuantas(todas, 'PT') - 1,
    `quitando una puerta quedan ${cuantas(conPuerta, 'PT')} de ${cuantas(todas, 'PT')}`)
  ok(conPuerta.length === todas.length - 1, 'y no se lleva ninguna otra pieza')

  // el panel entre la cabina 1 y la 2
  const conPanel = piezasDeArea({ ...area, sinFabricar: [claveDivisor(t.id, 0)] })
  ok(cuantas(conPanel, 'PN') === cuantas(todas, 'PN') - 1,
    `quitando un panel quedan ${cuantas(conPanel, 'PN')} de ${cuantas(todas, 'PN')}`)

  // una pilastra interna y una de punta
  const n = t.cabinas.length
  for (const k of [0, 1, n]) {
    const sin = piezasDeArea({ ...area, sinFabricar: [clavePilastra(t.id, k)] })
    ok(sin.length === todas.length - 1, `la pilastra de la frontera ${k} sale del despiece`)
  }

  // varias a la vez
  const varias = [clavePuerta(t.id, 0), clavePuerta(t.id, 1), clavePilastra(t.id, 0)]
  const conVarias = piezasDeArea({ ...area, sinFabricar: varias })
  ok(conVarias.length === todas.length - 3, 'y se pueden marcar varias de una vez')

  // lo que NO cambia
  ok(t.cabinas.map((c) => c.anchoCm).join() ===
     areaDe('RECTA_ENTRE_MUROS').tramos[0].cabinas.map((c) => c.anchoCm).join(),
    'la modulación no se toca: las cabinas miden lo mismo')
  const restantes = piezasDeArea({ ...area, sinFabricar: [clavePuerta(t.id, 0)] })
  const esperadas = todas.filter((p, i) => i !== todas.findIndex((x) => x.familia === 'PT'))
  ok(firma(restantes) === firma(esperadas), 'y las demás piezas salen con la misma medida')
}

console.log('')
console.log('— una clave que ya no existe no hace nada')
{
  const area = areaDe('RECTA_ENTRE_MUROS')
  const todas = piezasDeArea(area)
  const inventada = piezasDeArea({ ...area, sinFabricar: ['tramo-que-no-existe:PL:99'] })
  ok(inventada.length === todas.length, 'el despiece queda igual')
}

console.log('')
console.log('— con orinales: la mampara y la costilla también se pueden quitar')
{
  const area = areaDe('RECTA_ENTRE_MUROS', { cantidad: 2, orinales: 2, anchoOrinalCm: 90, claroCm: 420 })
  const t = area.tramos[0]
  const todas = piezasDeArea(area)
  const iOrinal = t.cabinas.findIndex((c, i) => c.tipo === 'orinal' && t.cabinas[i + 1]?.tipo === 'orinal')
  if (iOrinal >= 0) {
    const sin = piezasDeArea({ ...area, sinFabricar: [claveDivisor(t.id, iOrinal)] })
    ok(cuantas(sin, 'MG') === cuantas(todas, 'MG') - 1,
      `la mampara entre orinales sale: ${cuantas(sin, 'MG')} de ${cuantas(todas, 'MG')}`)
  } else {
    ok(false, 'no se armó la tira con dos orinales seguidos')
  }
  // la costilla de una pilastra grande, si la hay
  const conSoporte = (t.soportes ?? []).findIndex((s) => s != null)
  if (conSoporte >= 0) {
    const sin = piezasDeArea({ ...area, sinFabricar: [claveSoporte(t.id, conSoporte)] })
    ok(sin.length === todas.length - 1, 'la pieza del refuerzo también sale')
  }
}

console.log('')
console.log('— la cotización cuenta lo mismo que el despiece')
{
  const area = areaDe('RECTA_ENTRE_MUROS')
  const t = area.tramos[0]
  const precios = { moneda: 'USD' as const, tipoCambio: 1 }
  const piezasDe = (rs: { cantidad: number }[]) => rs.reduce((s, r) => s + r.cantidad, 0)

  const completa = bomDeArea(area, precios)
  ok(piezasDe(completa) === piezasDeArea(area).length,
    `sin marcar nada: ${piezasDe(completa)} piezas en la cotización y en el despiece`)

  const marcada = { ...area, sinFabricar: [clavePuerta(t.id, 1), clavePilastra(t.id, 1)] }
  const cotiza = bomDeArea(marcada, precios)
  ok(piezasDe(cotiza) === piezasDe(completa) - 2,
    `marcando dos piezas la cotización baja a ${piezasDe(cotiza)} de ${piezasDe(completa)}`)
  ok(piezasDe(cotiza) === piezasDeArea(marcada).length,
    'la cotización y el despiece siguen cuadrando, que es lo que la app revisa antes de mandar a Odoo')

  const plata = (rs: { cantidad: number; precioUnit: number }[]) =>
    rs.reduce((s, r) => s + r.cantidad * r.precioUnit, 0)
  ok(plata(cotiza) < plata(completa), 'y el total baja: la pieza marcada no se cobra')
}

console.log('')
console.log('— el acomodo es puerta, panel, pilastra y mingitorio')
{
  const area = areaDe('RECTA_ENTRE_MUROS', { cantidad: 3, orinales: 2, anchoOrinalCm: 90, claroCm: 520 })
  const ORDEN = ['Puerta', 'Panel', 'Pilastra', 'Mingitorio']
  const tipos = bomDeArea(area, { moneda: 'USD', tipoCambio: 1 }).map((r) => r.tipo)
  const puestos = tipos.map((t) => ORDEN.indexOf(t))
  ok(puestos.every((p, i) => i === 0 || p >= puestos[i - 1]),
    `la cotización del área sale ${[...new Set(tipos)].join(' · ')}`)

  const familias = enOrdenDeCuadro(agrupar(piezasDeArea(area), area.config)).map((r) => r.familia)
  const pesos = familias.map((f) => ['PT', 'PN', 'PL', 'MG'].indexOf(f))
  ok(pesos.every((p, i) => i === 0 || p >= pesos[i - 1]),
    `el cuadro del plano sale ${[...new Set(familias)].join(' · ')}`)
}

console.log(mal === 0 ? '\nTodo cuadra.' : `\n${mal} caso(s) mal.`)
process.exit(mal === 0 ? 0 : 1)
