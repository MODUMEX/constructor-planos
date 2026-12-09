/**
 * Las tres tipologías "variación panel" de la hoja de LEEDER.
 *
 * Lo que las distingue de todo lo demás:
 *
 *   · la cabina de movilidad reducida es más HONDA que las otras; la diferencia
 *     es el RECESO en el que se mete la tira de baños;
 *   · se entra por el FRENTE: pilastra lateral + frente + puerta (19 + 85 + 100
 *     sobre 204 en la hoja), no por el costado como en el Tipo C;
 *   · su panel cuenta como una PARED para modular, así que en la U se
 *     descuentan 3 cm de herraje y no 2.
 */
import { ANCHOS_PILASTRA, claroAjustado } from '../src/catalog'
import {
  OBRA_TOLERANCIA_CM, anchoAccesibleDe, crearTramos, frenteAccesible, lateralesDelFrente,
  pedidoDeModulacion, profundidadAccesible, recesoDe,
} from '../src/modulacion'
import type { Config, TipologiaId } from '../src/types'

let fallos = 0
function revisar(que: string, bien: boolean, detalle = '') {
  console.log(`  ${bien ? '✓' : '✗'} ${que}${detalle ? ' · ' + detalle : ''}`)
  if (!bien) fallos++
}

function cfg(tipologia: TipologiaId, extra: Partial<Config> = {}): Config {
  return {
    linea: 'LEEDER',
    modelo: 'M1',
    acabado: 'Laminado Compacto',
    color: 'Blanco',
    montaje: 'PISO_HEADRAIL',
    bisagra: '',
    herrajeAcabado: 'INOX',
    alturaCm: 180,
    profundidadCm: 135,
    anchoAccesibleCm: 204,
    profundidadAccesibleCm: 180,
    anchoPilastraCm: 24,
    espesorMm: 12,
    terminacion: 'ZOCLO',
    kap: false,
    orinales: 0,
    mgAlturaCm: 120,
    tipologia,
    ...extra,
  } as Config
}

const MUROS: Record<string, { muroInicio: boolean; muroFin: boolean }> = {
  MR_PANEL_E: { muroInicio: false, muroFin: false },
  MR_PANEL_L: { muroInicio: true, muroFin: false },
  MR_PANEL_U: { muroInicio: true, muroFin: true },
}

console.log('\n1 · el panel cuenta como una pared')
{
  // la regla de Dayanna: "si es en U se quitaría 3cm en lugar de 2cm por
  // herraje a muro, el resto es igual"
  for (const [id, esperado] of [['MR_PANEL_U', 3], ['MR_PANEL_L', 2], ['MR_PANEL_E', 1]] as const) {
    const p = pedidoDeModulacion(MUROS[id], cfg(id), true)
    revisar(`${id} descuenta ${esperado} cm`, p.murosPilastra === esperado, `da ${p.murosPilastra}`)
    revisar(`  y no se come el muro`, p.cuartoComeMuro === false)
  }
  // y las de siempre no cambian
  const u = pedidoDeModulacion({ muroInicio: true, muroFin: true }, cfg('RECTA_ENTRE_MUROS'), false)
  revisar('la U de siempre sigue en 2', u.murosPilastra === 2, `da ${u.murosPilastra}`)
  const pmr = pedidoDeModulacion({ muroInicio: true, muroFin: false }, cfg('PMR'), true)
  revisar('el Tipo C sigue comiéndose su muro', pmr.cuartoComeMuro === true && pmr.murosPilastra === 1)
}

console.log('\n2 · el fondo de la accesible y el receso')
{
  const c = cfg('MR_PANEL_U')
  revisar('la accesible va a 180', profundidadAccesible(c) === 180)
  revisar('las demás a 135', c.profundidadCm === 135)
  revisar('el receso es de 45', recesoDe(c) === 45, `${recesoDe(c)}`)
  // sin fondo propio no hay receso
  const sin = cfg('MR_PANEL_U', { profundidadAccesibleCm: undefined })
  revisar('sin fondo propio no hay receso', recesoDe(sin) === 0)
  // y nunca puede ser menos honda que las demás
  const corto = cfg('MR_PANEL_U', { profundidadAccesibleCm: 100 })
  revisar('nunca queda más corta que las demás', profundidadAccesible(corto) === 135)
}

console.log('\n3 · el frente: pilastra lateral + frente + puerta + pilastra de cierre')
{
  const c = cfg('MR_PANEL_U', { puertaAccesibleCm: 100 })
  const tramos = crearTramos('MR_PANEL_U', 500, 3, c)
  const acc = tramos[0].cabinas[0]
  revisar('la accesible arranca la tira', acc?.tipo === 'accesible')
  // Se pidieron 204, pero con la puerta de 100 y la de cierre en 24 el rincón
  // daría 80 cm, que no se fabrica. La cabina se ensancha hasta 5 cm para que
  // salga de catálogo, y esos centímetros se los come el resto de la tira.
  revisar('se ensancha a 209 para que el rincón sea de catálogo',
    acc?.anchoCm === 209, `${acc?.anchoCm}`)
  const f = frenteAccesible(acc, c)
  // Y así el rincón es UNA sola pilastra de 85, que es como lo dibuja la hoja
  // de LEEDER: 85 + 100 + 24.
  revisar('el rincón es una sola pilastra de 85',
    f.pilastra === 85 && f.frente === 0 && f.juntada, `${f.pilastra}`)
  revisar('la puerta es de 100', f.puerta === 100, `${f.puerta}`)
  // La del rincón nunca baja de 24 (Dayanna, 8-dic-2026): es contra ella que
  // cierra la puerta y una más angosta no sostiene la cerradura.
  revisar('la de cierre no baja de 24', f.cierre === 24, `${f.cierre}`)
  const suma3 = f.pilastra + f.frente + f.puerta + f.cierre
  revisar('las tres cubren el ancho de la cabina',
    suma3 <= acc!.anchoCm && acc!.anchoCm - suma3 <= OBRA_TOLERANCIA_CM,
    `${suma3} de ${acc!.anchoCm}`)
  // Una puerta NUNCA cierra contra un panel: de los dos lados tiene pilastra.
  revisar('la puerta tiene pilastra de los dos lados', f.pilastra > 0 && f.cierre > 0)
}

console.log('\n3b · la lateral y la de cierre pueden medir distinto')
{
  const c = cfg('MR_PANEL_U', {
    puertaAccesibleCm: 100, pilastraLateralMrCm: 24, pilastraCierreMrCm: 30,
  })
  const t = crearTramos('MR_PANEL_U', 500, 4, c, 'CR')[0]
  const acc = t.cabinas[0]
  const f = frenteAccesible(acc, c)
  // La lateral pedida MANDA y no se junta con el relleno (7-dic-2026): antes
  // 24 + 70 se sumaban y salía una de 90, o sea que la medida elegida no se
  // veía nunca. Ahora el sobrante es la pieza del frente.
  revisar('la lateral elegida sale como se pidió', f.pilastra === 24, String(f.pilastra))
  revisar('y el relleno es la pieza del frente', f.frente === 50, String(f.frente))
  revisar('la de cierre toma la suya', f.cierre === 30, String(f.cierre))
  revisar('las dos en medida de catálogo', ANCHOS_PILASTRA.includes(f.pilastra) && ANCHOS_PILASTRA.includes(f.frente),
    `${f.pilastra} y ${f.frente}`)
  revisar('y cierran el ancho exacto', f.pilastra + f.frente + f.puerta + f.cierre === acc.anchoCm,
    `${f.pilastra} + ${f.frente} + ${f.puerta} + ${f.cierre}`)

  // y si no se elige la de cierre, sale de 24
  const soloLateral = cfg('MR_PANEL_U', { puertaAccesibleCm: 100, pilastraLateralMrCm: 30 })
  const t2 = crearTramos('MR_PANEL_U', 500, 4, soloLateral, 'CR')[0]
  const f2 = frenteAccesible(t2.cabinas[0], soloLateral)
  revisar('sin elegirla, la de cierre sale de 24', f2.cierre === 24, String(f2.cierre))
  // La de 30 dejaría 50 cm de relleno, o sea el rincón en DOS piezas. Como la
  // cabina puede ensancharse 5 cm y así sale de una sola, manda el ensanche:
  // la medida pedida no puede dejar el rincón partido (Dayanna, 9-dic-2026).
  revisar('la lateral pedida que no cierra el rincón no lo parte en dos',
    f2.frente === 0 && f2.pilastra === 85, `${f2.pilastra} + ${f2.frente}`)
}

console.log('\n3c · las dos pilastras las elige la modulación, no se preguntan')
{
  // con el ancho de la hoja sobran centímetros y salen las 19 de LEEDER
  revisar('con 204 y puerta 100 salen de 19', lateralesDelFrente(204, 100) === 19, String(lateralesDelFrente(204, 100)))
  // el caso del plano de FEDEX: accesible de 164 con puerta de 90
  revisar('con 164 y puerta 90 también', lateralesDelFrente(164, 90) === 19, String(lateralesDelFrente(164, 90)))
  // y cuando no da para las 19 se achican solas, en vez de dejar el frente en nada
  revisar('con 140 y puerta 100 bajan a 15', lateralesDelFrente(140, 100) === 15, String(lateralesDelFrente(140, 100)))
  revisar('y el frente nunca queda negativo', 120 - 100 - 2 * lateralesDelFrente(120, 100) >= 0, String(120 - 100 - 2 * lateralesDelFrente(120, 100)))

  // sin nada pedido, el frente toma la automática
  const c = cfg('MR_PANEL_U', { puertaAccesibleCm: 90, anchoAccesibleCm: 164 })
  const t = crearTramos('MR_PANEL_U', 449, 4, c)[0]
  const f = frenteAccesible(t.cabinas[0], c)
  revisar('sin pedir nada, la de cierre sale de 24', f.cierre === 24, String(f.cierre))
  revisar('y la lateral se junta con el relleno: 50', f.pilastra === 50 && f.juntada, String(f.pilastra))
  revisar('las tres cierran los 164', f.pilastra + f.frente + f.puerta + f.cierre === 164,
    [f.pilastra, f.frente, f.puerta, f.cierre].join(' + '))
}

console.log('\n4 · la tira del receso cierra el claro con el descuento nuevo')
{
  for (const id of ['MR_PANEL_E', 'MR_PANEL_L', 'MR_PANEL_U'] as const) {
    const c = cfg(id, { puertaAccesibleCm: 100 })
    const claro = 500
    const t = crearTramos(id, claro, 3, c)[0]
    const acc = t.cabinas[0]
    const resto = t.cabinas.slice(1)
    const pil = (t.pilastras ?? []).slice(1)
    const piezas = pil.reduce((s, a) => s + a, 0) + resto.reduce((s, cb) => s + cb.puerta.anchoCm, 0)
    const descuento = pedidoDeModulacion(MUROS[id], c, true).murosPilastra
    const objetivo = claroAjustado(claro - acc!.anchoCm, descuento, resto.length)
    const dif = Math.round((objetivo - piezas) * 10) / 10
    revisar(
      `${id}: las piezas del resto cuadran con el claro menos ${descuento} cm`,
      Math.abs(dif) <= 5,
      `objetivo ${objetivo.toFixed(1)} · piezas ${piezas.toFixed(1)} · dif ${dif}`,
    )
    revisar(`  ${id}: la accesible no se movió`, acc?.anchoCm === anchoAccesibleDe(c))
    revisar(`  ${id}: quedaron 3 lugares`, t.cabinas.length === 3, `${t.cabinas.length}`)
  }
}

console.log(fallos ? `\n${fallos} revisiones mal.\n` : '\nTodo cuadra.\n')
process.exit(fallos ? 1 : 0)
