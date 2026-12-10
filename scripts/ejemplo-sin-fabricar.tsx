/**
 * El mismo baño con todas las piezas y con tres marcadas como «ya están
 * puestas»: esas van en gris claro y sin su medida.
 *
 *   npm run ejemplo-sin-fabricar
 *
 * No es una prueba: lo que hay que MIRAR es el dibujo. La cuenta de piezas la
 * revisa `npm run probar-sin-fabricar`.
 *
 * Deja `ejemplo-sin-fabricar.pdf` y `ejemplo-sin-fabricar.html` al lado del
 * proyecto.
 */
import { writeFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EditorPlano from '../src/components/EditorPlano'
import { generarPDF } from '../src/exportar/pdf'
import { crearTramos, nuevoId } from '../src/modulacion'
import { espesorPorLinea } from '../src/catalog'
import { piezasDeArea } from '../src/exportar/piezas'
import { claveDivisor, clavePilastra, clavePuerta } from '../src/sinFabricar'
import type { Area, Config, Proyecto } from '../src/types'

const CLARO = 420
const CABINAS = 4

const config = {
  linea: 'LEEDER', modelo: 'ESTANDAR', acabado: 'Laminado Compacto', color: 'BLANCO',
  montaje: 'PISO_HEADRAIL', bisagra: 'GRAV', herrajeAcabado: 'NEGRO',
  alturaCm: 200, profundidadCm: 150, anchoAccesibleCm: 150, anchoPilastraCm: 15,
  espesorMm: espesorPorLinea('LEEDER'), terminacion: 'ZOCLO', kap: false,
  puertaCm: 60, orinales: 0, mgAlturaCm: 120, tipologia: 'RECTA_ENTRE_MUROS',
} as unknown as Config

const tramos = crearTramos('RECTA_ENTRE_MUROS', CLARO, CABINAS, config, 'CR')
const t0 = tramos[0]

/** la puerta de la cabina 2, el panel que la cierra y la pilastra de su derecha */
const marcadas = [clavePuerta(t0.id, 1), claveDivisor(t0.id, 1), clavePilastra(t0.id, 2)]

const areas: Area[] = [[], marcadas].map((sinFabricar, i) => ({
  id: nuevoId('area'),
  nombre: i === 0 ? 'Todo se fabrica' : 'Con tres piezas ya puestas',
  piso: '1',
  config,
  tramos: crearTramos('RECTA_ENTRE_MUROS', CLARO, CABINAS, config, 'CR'),
  sinFabricar,
}))
// las dos áreas tienen que hablar del MISMO tramo, o las claves no calzan
areas[1].tramos = areas[1].tramos.map((t, k) => (k === 0 ? { ...t, id: t0.id } : t))

const proyecto: Proyecto = {
  numero: '9005', paisFabricacion: 'CR', obra: 'Piezas que no se fabrican', cliente: 'Interno',
  ubicacion: 'San José', distribuidor: 'Modumex', creadoPor: 'ejemplo', areas,
} as unknown as Proyecto

const doc = generarPDF(proyecto, '10/12/2026')
writeFileSync('ejemplo-sin-fabricar.pdf', Buffer.from(doc.output('arraybuffer')))

const bloques = areas.map((a) => {
  const svg = renderToStaticMarkup(
    createElement(EditorPlano, {
      tramos: a.tramos, config: a.config, pais: 'CR', unidad: 'cm',
      verInodoros: true, verCotas: true, seleccion: null,
      sinFabricar: a.sinFabricar ?? [], onSinFabricar: () => {},
      onSeleccion: () => {}, onCabinas: () => {}, onPilastra: () => {}, onPilastras: () => {},
      onPuerta: () => {}, onTipoPuerta: () => {}, onAnchoLibre: () => {}, onAnchoCabina: () => {},
      onPilastraPmr: () => {}, onOrinal: () => {}, onLateralMr: () => {}, onSoporte: () => {},
    } as never),
  )
  const piezas = piezasDeArea(a)
  return `<section><h2>${a.nombre} — ${piezas.length} piezas</h2><div class="plano">${svg}</div></section>`
})

writeFileSync(
  'ejemplo-sin-fabricar.html',
  `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Piezas que no se fabrican</title>
<style>
  body { background:#f4f6f9; color:#1b2430; font-family:system-ui,sans-serif; margin:24px; }
  h2 { font-size:15px; margin:0 0 6px; }
  section { margin-bottom:28px; }
  .plano { background:#fff; border:1px solid #d6dde6; border-radius:10px; padding:10px; }
  .plano svg { width:100%; height:auto; display:block; }
</style></head><body>
<h1 style="font-size:20px">El mismo baño, con y sin piezas marcadas</h1>
${bloques.join('\n')}
</body></html>`,
  'utf8',
)

console.log('listo: ejemplo-sin-fabricar.pdf y ejemplo-sin-fabricar.html')
