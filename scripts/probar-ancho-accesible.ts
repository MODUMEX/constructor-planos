/**
 * El ancho que se pide para el cubículo de movilidad limitada se respeta.
 *
 * Dayanna, 9-dic-2026: pedía una cabina de 153, 154 o 155 y el plano le
 * devolvía siempre una de 148. La cuenta era 24 + puerta de 100 + 24: las
 * pilastras de PUNTA salían de una lista que se corta en 24, así que entre dos
 * muros la accesible no llegaba ni a los 150 de norma. Contra muro no hay
 * mínimo, pero tampoco máximo, así que ahora la punta que toca la accesible
 * prueba también las medidas anchas.
 *
 * Y no puede pasarse: la medida se pidió, no es un mínimo con el que rellenar
 * el claro. Con las anchas a su alcance, el buscador cerraba un claro de 450
 * con una accesible de 200.
 *
 *   npm run probar-ancho-accesible
 */
import { crearTramos } from '../src/modulacion'
import { tipologia } from '../src/catalog'
import type { Config } from '../src/types'

let mal = 0
const ok = (b: boolean, t: string) => { if (!b) mal++; console.log(`${b ? '✓' : '✕'} ${t}`) }

const cfg = (extra: Record<string, unknown> = {}) => ({
  tipologia: 'RECTA_ENTRE_MUROS', llevaAccesible: true, modelo: 'ESTANDAR', linea: 'LEEDER',
  claroCm: 355, profundidadCm: 150, profundidadAccesibleCm: 150, cantidad: 1,
  alturaCm: 210, puertaCm: 60, puertaAccesibleCm: 100, anchoPilastraCm: 24,
  anchoAccesibleCm: 155, orinales: 2, anchoOrinalCm: 100, montaje: 'PISO_HEADRAIL',
  color: 'ALUMINA 2103', acabado: 'Laminado Compacto', terminacion: 'ZOCLO',
  espesorMm: 12, mgAnchoCm: 60, mgAlturaCm: 120, mamparasMG: [], ...extra,
}) as unknown as Config

const tira = (extra: Record<string, unknown>, claroCm: number, cantidad = 1) => {
  const config = cfg({ cantidad, ...extra })
  const t = crearTramos(config.tipologia, claroCm, cantidad, config, 'CR')[tipologia(config.tipologia).principal]
  return { tramo: t, acc: t.cabinas.find((c) => c.tipo === 'accesible')?.anchoCm ?? 0 }
}

console.log('— la medida pedida sale tal cual cuando el claro da')
for (const ancho of [150, 152, 155, 160, 170]) {
  const { acc } = tira({ anchoAccesibleCm: ancho, anchoOrinalCm: 60 }, 355)
  ok(acc === ancho, `pedida ${ancho} → cabina de ${acc}`)
}

console.log('')
console.log('— una accesible sola entre dos muros llega a los 150 de norma')
{
  // Era el caso roto: con una sola cabina de baño, las dos puntas tocan muro y
  // las dos salían de la lista corta. 24 + 100 + 24 = 148, y de ahí no pasaba.
  for (const claro of [250, 300, 355]) {
    const { acc } = tira({ anchoAccesibleCm: 150, orinales: 0 }, claro)
    ok(acc === 150, `claro ${claro}, una sola cabina → ${acc}`)
  }
  const { acc } = tira({ anchoAccesibleCm: 150, orinales: 0, cantidad: 2 }, 355, 2)
  ok(acc === 150, `y con una cabina normal al lado → ${acc}`)
}

console.log('')
console.log('— pero no engorda para tapar el claro')
for (const claro of [400, 450, 500]) {
  const { acc } = tira({ anchoAccesibleCm: 150 }, claro)
  ok(acc === 150, `claro ${claro} de sobra → la accesible sigue en ${acc}`)
}

console.log('')
console.log('— si el claro no da, se acerca lo que puede Y LO DICE')
{
  // El caso de la captura: claro de 355, dos orinales de 100 y una accesible
  // pedida de 155. Los orinales se llevan 201, así que para la cabina quedan
  // 152 y no hay forma de llegar a 155.
  const { tramo, acc } = tira({ anchoAccesibleCm: 155 }, 355)
  ok(acc === 152, `pedida 155 con dos orinales de 100 → ${acc}`)
  ok((tramo.avisoAccesible ?? '').includes('155'), `  y el aviso lo dice: "${tramo.avisoAccesible ?? 'ninguno'}"`)
  ok(tramo.ajuste !== 'falta', `  sin pasarse del claro: ${tramo.ajuste}`)
  // y cuando sí llega, no hay nada que avisar
  const justa = tira({ anchoAccesibleCm: 152 }, 355)
  ok(justa.tramo.avisoAccesible == null, '  pidiendo 152 no hay aviso')
}

console.log('')
console.log('— la tira guarda con qué ancho se moduló')
{
  // Es lo que deja ver que el dibujo quedó viejo al cambiar esa medida: antes
  // se cambiaba el ancho en el paso de medidas y el plano seguía igual.
  const { tramo } = tira({ anchoAccesibleCm: 155 }, 355)
  ok(tramo.anchoAccesiblePedidoCm === 155, `anchoAccesiblePedidoCm = ${tramo.anchoAccesiblePedidoCm}`)
  const sinAcc = tira({ llevaAccesible: false, orinales: 0 }, 355)
  ok(sinAcc.tramo.anchoAccesiblePedidoCm == null, 'y sin cubículo accesible no se guarda nada')
}

console.log('')
console.log(mal === 0 ? 'todo bien' : `${mal} caso(s) mal`)
