/**
 * La foto del modelo en la portada del plano.
 *
 * Pedido de Dayanna el 2-dic-2026: quitar el "Mamparas Sanitarias Finas" de la
 * portada y poner ahí el render del modelo elegido, *en el color elegido*.
 *
 * Lo que se prueba es la REGLA, no el dibujo: que la foto sea la del color que
 * se eligió y que, cuando ese color todavía no tiene render, no se ponga
 * NINGUNA. La portada es la hoja que el cliente firma; una foto de otro color
 * ahí es peor que ninguna.
 *
 *   npm run probar-portada-render
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { generarPDF } from '../src/exportar/pdf'
import { fotoDePortada } from '../src/exportar/renderPortada'
import { crearTramos, nuevoId } from '../src/modulacion'
import { espesorPorLinea } from '../src/catalog'
import type { Area, Config, Proyecto } from '../src/types'

let mal = 0
const ok = (b: boolean, t: string) => { if (!b) mal++; console.log(`  ${b ? '✓' : '✕'} ${t}`) }

function config(color: string, extra: Partial<Config> = {}): Config {
  return {
    linea: 'LEEDER', modelo: 'ESTANDAR', acabado: 'Laminado Compacto', color,
    montaje: 'PISO_HEADRAIL', bisagra: 'GRAV', herrajeAcabado: 'INOX',
    alturaCm: 150, profundidadCm: 150, anchoAccesibleCm: 150,
    anchoPmrCuartoCm: 162, profundidadLugarCm: 250, anchoPanelDivisorPmrCm: 100,
    cierrePmr: 'muros', puertaAccesibleCm: 90, anchoPilastraCm: 15,
    espesorMm: espesorPorLinea('LEEDER'), terminacion: 'ZOCLO', kap: false,
    orinales: 0, mgAlturaCm: 120, tipologia: 'RECTA_ENTRE_MUROS',
    ...extra,
  } as Config
}

function proyectoCon(color: string, pais: 'CR' | 'MX' = 'CR', extra: Partial<Config> = {}): Proyecto {
  const cfg = config(color, extra)
  const area: Area = {
    id: nuevoId('area'), nombre: 'Baño de hombres', piso: 'Planta baja',
    config: cfg, tramos: crearTramos('RECTA_ENTRE_MUROS', 420, 3, cfg),
  }
  return {
    numero: '280', paisFabricacion: pais, obra: 'TEST 1 OBRA', cliente: 'TEST',
    ubicacion: 'TEST 1 UBICACION', distribuidor: 'SANIAC', creadoPor: 'Administrador',
    areas: [area],
  } as unknown as Proyecto
}

console.log('\n1 · la foto es la del modelo Y del color elegido')
{
  const f = fotoDePortada(proyectoCon('GRIS'))
  ok(!!f, 'hay foto para LEEDER Estándar en gris')
  ok(!!f && f.archivo.includes('leeder-estandar'), `y es la del modelo · ${f?.archivo}`)
  ok(!!f && f.archivo.includes('-gris'), 'y la del color')
  ok(!!f && !f.referencia, 'sin nota: es la foto exacta')

  const n = fotoDePortada(proyectoCon('NEGRO'))
  ok(!!n && n.archivo.includes('-negro'), `cambiando el color cambia la foto · ${n?.archivo}`)
}

console.log('\n2 · si el color NO tiene render, no va ninguna foto')
{
  ok(fotoDePortada(proyectoCon('UN COLOR QUE NO EXISTE')) === null, 'un color inventado no trae foto')
  ok(fotoDePortada(proyectoCon('BLANCO', 'MX')) !== null, 'pero un color de México que sí tiene render, sí')
}

console.log('\n3 · el modelo manda, no solo la línea')
{
  const col = fotoDePortada(proyectoCon('GRIS', 'CR', { modelo: 'COLGANTE' }))
  ok(!!col && col.archivo.includes('leeder-colgante'), `Colgante trae la suya · ${col?.archivo}`)
}

console.log('\n4 · la portada ya no dice "Mamparas Sanitarias Finas"')
{
  const sinFoto = generarPDF(proyectoCon('GRIS'), '02/12/2026')
  const texto = sinFoto.output()
  ok(!texto.includes('Mamparas Sanitarias Finas'), 'el texto se fue de la portada')
  ok(texto.includes('PLANO DE FABRICACI'), 'y el título sigue')
}

console.log('\n5 · la foto entra de verdad en el PDF')
{
  const foto = fotoDePortada(proyectoCon('GRIS'))!
  // en el navegador la baja `renderDePortada`; acá se lee del disco, que es la
  // misma carpeta que sirve la página
  const datos = `data:image/webp;base64,${readFileSync(`public/${foto.archivo}`).toString('base64')}`
  const con = generarPDF(proyectoCon('GRIS'), '02/12/2026', { datos })
  const sin = generarPDF(proyectoCon('GRIS'), '02/12/2026')
  const bytesCon = new Uint8Array(con.output('arraybuffer') as ArrayBuffer)
  const bytesSin = new Uint8Array(sin.output('arraybuffer') as ArrayBuffer)
  ok(bytesCon.length > bytesSin.length + 20000, `el PDF con foto pesa más · ${bytesCon.length} vs ${bytesSin.length}`)
  const crudo = con.output()
  ok(crudo.includes('/Subtype /Image'), 'y adentro hay una imagen')
  ok(crudo.includes('/Width 1100'), 'con el ancho del render')
  writeFileSync('ejemplo-portada.pdf', Buffer.from(bytesCon))
  console.log('  → ejemplo-portada.pdf')
}

console.log(mal === 0 ? '\nTodo cuadra.\n' : `\n${mal} caso(s) mal.\n`)
process.exit(mal === 0 ? 0 : 1)
