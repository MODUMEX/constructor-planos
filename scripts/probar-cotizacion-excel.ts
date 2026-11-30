/**
 * La cotización en Excel: mismo formato y MISMOS números que el PDF.
 *
 * Pedido de Dayanna el 30-nov-2026: *"la app saca un pdf de la cotización
 * tanto para Distribuidor como para Cliente, podemos sacar también un EXCEL,
 * que use el mismo formato que el pdf"*.
 *
 * Lo que se prueba acá no es el dibujo sino que las dos salidas no se puedan
 * separar: la plata del Excel sale de `totalesDe`, que es la que usa el PDF, y
 * la hoja del cliente sigue sin llevar el descuento del distribuidor.
 *
 * El archivo se vuelve a leer con OTRA implementación —la librería `xlsx`, que
 * es de desarrollo y no entra en la app— para que no se esté revisando el
 * escritor con el escritor. Deja `ejemplo-cotizacion.xlsx` al lado del
 * proyecto para abrirlo en Excel de verdad.
 *
 *   npm run probar-cotizacion-excel
 */
import { writeFileSync } from 'node:fs'
import * as XLSX from 'xlsx'
import { generarCotizacionXlsx, nombreArchivoCotizacionXlsx } from '../src/exportar/cotizacionXlsx'
import {
  descuentosDelCliente, descuentosDelDistribuidor, resumenDePiezas, totalesDe,
  type DatosCotizacion,
} from '../src/exportar/cotizacion'
import type { Descuento, Proyecto, RenglonBOM } from '../src/types'

let mal = 0
const ok = (b: boolean, t: string) => { if (!b) mal++; console.log(`  ${b ? '✓' : '✕'} ${t}`) }

const renglones: RenglonBOM[] = [
  { sku: 'LM1LCSTPT60150A2Z', descripcion: 'Puerta 60 x 150', tipo: 'Puerta', cantidad: 6, precioUnit: 5114.88, m2Unit: 0.9 },
  { sku: 'LM1LCSTPN135150A2Z', descripcion: 'Panel 135 x 150', tipo: 'Panel', cantidad: 5, precioUnit: 9700.56, m2Unit: 2.03 },
  { sku: 'LM1LCSTPL24180A2Z', descripcion: 'Pilastra 24 x 180', tipo: 'Pilastra', cantidad: 5, precioUnit: 2835.89, m2Unit: 0.43 },
  { sku: 'KCLE170', descripcion: 'Kit de canaleta LEEDER 1.70', tipo: 'Herraje', cantidad: 3, precioUnit: 458.77, m2Unit: 0, descuentoPropioPct: 10 },
] as unknown as RenglonBOM[]

const descuentos: Descuento[] = [
  { etiqueta: 'Descuento de distribuidor', pct: 22, origen: 'distribuidor' },
  { etiqueta: 'Descuento de obra', pct: 5, quienLoPone: 'Modumex' },
] as unknown as Descuento[]

const proyecto = {
  numero: '9100', paisFabricacion: 'MX', obra: 'Torre Pitic', cliente: 'Constructora X',
  ubicacion: 'Hermosillo', distribuidor: 'ALUMAS', creadoPor: 'Dayanna',
  areas: [{
    id: 'a1', nombre: 'Mujeres', piso: '1', tramos: [],
    config: { linea: 'LEEDER', modelo: 'ESTANDAR', color: 'ALUMINA', acabado: 'Laminado Compacto' },
  }],
} as unknown as Proyecto

function datos(para: 'distribuidor' | 'cliente'): DatosCotizacion {
  return {
    renglones,
    porArea: [{ nombre: 'Mujeres', renglones: renglones.slice(0, 2) },
      { nombre: 'Hombres', renglones: renglones.slice(2) }],
    moneda: 'MXN',
    descuentos,
    para,
    ivaPct: 16,
    vendedor: 'Dayanna Lizano',
    validezDias: 30,
  }
}

/** todas las celdas de la hoja, como vienen */
function leer(bytes: Uint8Array) {
  const wb = XLSX.read(bytes, { type: 'buffer', cellStyles: true })
  const hoja = wb.Sheets[wb.SheetNames[0]]
  return { wb, hoja, nombre: wb.SheetNames[0] }
}
/** el valor de la celda que está a la derecha de una etiqueta */
function alLadoDe(hoja: XLSX.WorkSheet, etiqueta: string, desdeElFinal = false): number | string | undefined {
  const ref = XLSX.utils.decode_range(hoja['!ref'] as string)
  const filas = []
  for (let f = ref.s.r; f <= ref.e.r; f++) filas.push(f)
  if (desdeElFinal) filas.reverse()
  for (const f of filas) {
    for (let c = ref.s.c; c <= ref.e.c; c++) {
      const celda = hoja[XLSX.utils.encode_cell({ r: f, c })]
      if (celda && String(celda.v).trim() === etiqueta) {
        // el primer valor a la derecha: entre medio puede haber celdas vacías
        for (let j = c + 1; j <= ref.e.c; j++) {
          const dcha = hoja[XLSX.utils.encode_cell({ r: f, c: j })]
          if (dcha && dcha.v !== null && dcha.v !== undefined && String(dcha.v) !== '') return dcha.v
        }
        return undefined
      }
    }
  }
  return undefined
}

console.log('\n1 · el archivo abre y es un libro de verdad')
const bytesD = generarCotizacionXlsx(proyecto, datos('distribuidor'))
{
  ok(bytesD.length > 2000, `pesa algo · ${bytesD.length} bytes`)
  const { wb, hoja, nombre } = leer(bytesD)
  ok(wb.SheetNames.length === 1, 'una sola pestaña')
  ok(nombre === 'Cotización distribuidor', `con su nombre · ${nombre}`)
  ok(!!hoja['!ref'], 'y con celdas')
  ok((hoja['!cols']?.length ?? 0) === 5, 'las cinco columnas traen ancho')
  ok((hoja['!merges']?.length ?? 0) > 0, `y hay celdas unidas · ${hoja['!merges']?.length}`)
}

console.log('\n2 · la plata es NÚMERO, no texto, y es la misma del PDF')
{
  const { hoja } = leer(bytesD)
  const t = totalesDe(renglones, descuentosDelDistribuidor(descuentos), 16)
  const total = alLadoDe(hoja, 'TOTAL', true)
  ok(typeof total === 'number', `el TOTAL es número · ${typeof total}`)
  ok(Math.abs((total as number) - t.total) < 0.005, `y vale lo mismo que en el PDF · ${total} vs ${t.total.toFixed(2)}`)
  const sub = alLadoDe(hoja, 'Subtotal')
  ok(Math.abs((sub as number) - t.neto) < 0.005, `el primer subtotal es el neto · ${sub}`)
  const iva = alLadoDe(hoja, 'IVA 16%')
  ok(Math.abs((iva as number) - t.iva) < 0.005, `y el IVA el de la cuenta · ${iva}`)
}

console.log('\n3 · la hoja del CLIENTE no lleva el descuento del distribuidor')
{
  const bytesC = generarCotizacionXlsx(proyecto, datos('cliente'))
  const { hoja } = leer(bytesC)
  const tC = totalesDe(renglones, descuentosDelCliente(descuentos), 16)
  const tD = totalesDe(renglones, descuentosDelDistribuidor(descuentos), 16)
  const total = alLadoDe(hoja, 'TOTAL', true) as number
  ok(Math.abs(total - tC.total) < 0.005, `el total del cliente es el suyo · ${total.toFixed(2)}`)
  ok(total > tD.total, `y es MAYOR que el del distribuidor · ${total.toFixed(2)} vs ${tD.total.toFixed(2)}`)
  const xml = new TextDecoder().decode(bytesC)
  ok(!xml.includes('Descuento de distribuidor'), 'el descuento de distribuidor no aparece por ningún lado')
}

console.log('\n4 · están las mismas secciones que el PDF')
{
  const { hoja } = leer(bytesD)
  const texto = XLSX.utils.sheet_to_csv(hoja)
  for (const trozo of [
    'COTIZACIÓN · DISTRIBUIDOR', 'OBRA', 'Torre Pitic', 'DISTRIBUIDOR', 'ALUMAS',
    'CÓDIGO', 'DESCRIPCIÓN', 'UNITARIO', 'MUJERES', 'HOMBRES',
    'PIEZAS DEL PEDIDO', 'Total de piezas', 'CONDICIONES',
  ]) {
    ok(texto.includes(trozo), `aparece «${trozo}»`)
  }
}

console.log('\n5 · el cuadro de piezas cuadra con el del PDF')
{
  const { hoja } = leer(bytesD)
  const piezas = resumenDePiezas(renglones)
  const cuantas = piezas.reduce((s, p) => s + p.cantidad, 0)
  ok(alLadoDe(hoja, 'Total de piezas') === cuantas, `el total de piezas es ${cuantas}`)
  const texto = XLSX.utils.sheet_to_csv(hoja)
  for (const p of piezas) ok(texto.includes(p.tipo), `está la familia ${p.tipo}`)
}

console.log('\n6 · el nombre del archivo')
{
  const n = nombreArchivoCotizacionXlsx(proyecto, undefined, 'cliente')
  ok(n.endsWith('.xlsx'), `termina en .xlsx · ${n}`)
  ok(n.includes('Cliente'), 'y dice para quién es')
}

writeFileSync('ejemplo-cotizacion.xlsx', bytesD)
console.log('\n→ ejemplo-cotizacion.xlsx, para abrirlo en Excel')

console.log(mal === 0 ? '\nTodo cuadra.\n' : `\n${mal} caso(s) mal.\n`)
process.exit(mal === 0 ? 0 : 1)
