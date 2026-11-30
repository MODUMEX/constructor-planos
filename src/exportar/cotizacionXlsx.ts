import type { Moneda, Proyecto, RenglonBOM } from '../types'
import { nombreModelo } from '../catalog'
import { nombreLinea } from './piezas'
import { libroXlsx, type Celda, type HojaXlsx } from './xlsx'
import {
  descuentosDelCliente, descuentosDelDistribuidor, montaPropiaDe, nombreArchivoCotizacion,
  resumenDePiezas, totalesDe, type DatosCotizacion,
} from './cotizacion'

/**
 * La misma cotización del PDF, pero en Excel.
 *
 * No es otra cotización: es la misma hoja, con el mismo encabezado, la misma
 * tabla partida por área, el mismo resumen de plata, el mismo cuadro de piezas
 * y las mismas condiciones. Los números salen de `totalesDe` y de
 * `resumenDePiezas`, que son los que usa el PDF y los que muestra la pantalla:
 * acá no se vuelve a calcular NADA, así que las dos hojas no se pueden separar.
 *
 * Lo que cambia es que la plata va como NÚMERO y no como texto. En el PDF un
 * total es una línea dibujada; acá se puede sumar, filtrar y pegar en otra
 * hoja, que es para lo que lo pidió Dayanna (30-nov-2026).
 */

/** cómo se escribe la plata en Excel, según la moneda */
function formatoPlata(moneda: Moneda): string {
  // El colón va sin decimales, igual que en el PDF. El signo se escribe ₡: acá
  // no hay límite de fuente como en jsPDF, que obliga a poner ¢.
  if (moneda === 'CRC') return '"₡"#,##0'
  if (moneda === 'MXN') return '"MX$"#,##0.00'
  return '"$"#,##0.00'
}

const ANCHOS = [16, 52, 10, 15, 17]
const COLUMNAS = 5

const hoy = () =>
  new Date().toLocaleDateString('es-CR', { day: '2-digit', month: 'long', year: 'numeric' })

function vence(dias: number): string {
  const d = new Date()
  d.setDate(d.getDate() + dias)
  return d.toLocaleDateString('es-CR', { day: '2-digit', month: 'long', year: 'numeric' })
}

export function generarCotizacionXlsx(proyecto: Proyecto, d: DatosCotizacion): Uint8Array {
  // la hoja del cliente no lleva el descuento del distribuidor: es la misma
  // regla del PDF y sale de la misma función, para que no se puedan separar
  const descuentos =
    d.para === 'cliente' ? descuentosDelCliente(d.descuentos) : descuentosDelDistribuidor(d.descuentos)
  const t = totalesDe(d.renglones, descuentos, d.ivaPct)

  const filas: Celda[][] = []
  const merges: string[] = []
  const altos: Record<number, number> = {}
  /** agrega una fila y devuelve su número, que es el que piden los merges */
  const poner = (celdas: Celda[]) => {
    filas.push(celdas)
    return filas.length
  }
  /** una banda de color de punta a punta: la celda con texto y el resto pintado */
  const banda = (texto: string, estilo: 'titulo' | 'banda', alto: number) => {
    const fila = poner([{ v: texto, s: estilo }, ...Array(COLUMNAS - 1).fill({ v: null, s: estilo })])
    merges.push(`A${fila}:E${fila}`)
    altos[fila] = alto
  }

  // ---------- encabezado ----------
  banda(d.para === 'distribuidor' ? 'COTIZACIÓN · DISTRIBUIDOR' : 'COTIZACIÓN', 'titulo', 26)

  const cabecera = [
    d.numero ? `N° ${d.numero}` : null,
    `Plano ${proyecto.numero || '—'}`,
    hoy(),
  ].filter(Boolean).join('  ·  ')
  // El texto va en la PRIMERA celda de la unión: Excel se queda con la de
  // arriba a la izquierda y tira el resto, así que puesto en la E no se ve.
  const fCab = poner([null, null, { v: cabecera, s: 'grisDer' }])
  merges.push(`C${fCab}:E${fCab}`)

  const config = proyecto.areas[0]?.config
  if (config) {
    banda(
      `${nombreLinea(config.linea)} · ${nombreModelo(config.linea, config.modelo)} · ${config.color}`,
      'banda', 20,
    )
  }
  poner([])

  // los datos del proyecto, en las dos columnas del PDF
  const datos: [string, string, string, string][] = [
    ['OBRA', proyecto.obra || '—', 'DISTRIBUIDOR', proyecto.distribuidor || '—'],
    ['CLIENTE', proyecto.cliente || '—', 'ATENDIDO POR', d.vendedor || proyecto.creadoPor || '—'],
    ['UBICACIÓN', proyecto.ubicacion || '—',
      'VALIDEZ', `${d.validezDias ?? 30} días · hasta el ${vence(d.validezDias ?? 30)}`],
  ]
  for (const [e1, v1, e2, v2] of datos) {
    poner([{ v: e1, s: 'etiqueta' }, { v: v1, s: 'dato' }, null, { v: e2, s: 'etiqueta' }, { v: v2, s: 'dato' }])
  }
  poner([])

  // ---------- la tabla de renglones ----------
  poner([
    { v: 'CÓDIGO', s: 'cabecera' }, { v: 'DESCRIPCIÓN', s: 'cabecera' },
    { v: 'CANT.', s: 'cabeceraDer' }, { v: 'UNITARIO', s: 'cabeceraDer' }, { v: 'TOTAL', s: 'cabeceraDer' },
  ])

  const renglon = (r: RenglonBOM) =>
    poner([
      { v: r.sku, s: 'sku' },
      r.descripcion,
      { v: r.cantidad, s: 'entero' },
      { v: r.precioUnit, s: 'plata' },
      { v: r.cantidad * r.precioUnit, s: 'plata' },
    ])

  // Con más de un área se separa por área con su subtotal, igual que el PDF:
  // es lo que se mira para saber qué le toca a cada baño.
  const areas = (d.porArea ?? []).filter((a) => a.renglones.length > 0)
  if (areas.length > 1) {
    for (const a of areas) {
      poner([
        { v: (a.nombre || 'Área').toUpperCase(), s: 'area' },
        { v: null, s: 'area' }, { v: null, s: 'area' }, { v: null, s: 'area' },
        { v: a.renglones.reduce((s, r) => s + r.cantidad * r.precioUnit, 0), s: 'areaPlata' },
      ])
      a.renglones.forEach(renglon)
    }
  } else {
    d.renglones.forEach(renglon)
  }
  poner([])

  // ---------- el resumen de plata ----------
  // La etiqueta se pega a la plata pero ocupa de la B a la D: hay nombres
  // largos —"Piezas extra con descuento propio"— que en una sola columna se
  // cortan, porque la de al lado tiene el monto y no los deja desbordar.
  const plata = (etiqueta: string, valor: number, fuerte = false) => {
    const f = poner([null, { v: etiqueta, s: fuerte ? 'negritaDer' : 'grisDer' }, null, null,
      { v: valor, s: fuerte ? 'plataFuerte' : 'plataGris' }])
    merges.push(`B${f}:D${f}`)
  }

  plata('Subtotal', t.neto)
  if (t.aparte > 0) plata('Piezas extra con descuento propio', -t.aparte)
  // cada descuento con lo que se lleva y con lo que deja: van en cascada, así
  // que el desglose es el que deja seguir la cuenta a mano
  for (const p of t.pasos) {
    plata(`${p.etiqueta} ${p.pct}%`, -p.monta)
    plata('Subtotal', p.subtotal)
  }
  for (const p of t.propios) {
    if (p.pct > 0) plata(`Descuento en piezas extra ${p.pct}%`, -p.monta)
  }
  if (t.aparte > 0) {
    plata('Piezas extra, ya con su descuento', t.aparte - montaPropiaDe(t))
    plata('Subtotal', t.gravable)
  }
  plata(`IVA ${d.ivaPct}%`, t.iva)
  const fTotal = poner([null, null, null, { v: 'TOTAL', s: 'totalEtiqueta' }, { v: t.total, s: 'totalPlata' }])
  altos[fTotal] = 22
  poner([])

  // ---------- cuántas piezas lleva el pedido ----------
  const piezas = resumenDePiezas(d.renglones)
  if (piezas.length > 0) {
    poner([
      { v: 'PIEZAS DEL PEDIDO', s: 'cabecera' }, { v: null, s: 'cabecera' },
      { v: 'CANT.', s: 'cabeceraDer' }, { v: 'M²', s: 'cabeceraDer' },
    ])
    for (const p of piezas) {
      poner([p.tipo, null, { v: p.cantidad, s: 'entero' }, { v: p.m2 > 0 ? p.m2 : null, s: 'm2' }])
    }
    const total2 = piezas.reduce((s, p) => s + p.m2, 0)
    poner([
      { v: 'Total de piezas', s: 'negrita' }, null,
      { v: piezas.reduce((s, p) => s + p.cantidad, 0), s: 'entero' },
      { v: total2 > 0 ? total2 : null, s: 'm2' },
    ])
    poner([])
  }

  // ---------- condiciones ----------
  poner([{ v: 'CONDICIONES', s: 'etiqueta' }])
  const moneda =
    d.moneda === 'CRC' ? 'colones costarricenses'
      : d.moneda === 'MXN' ? 'pesos mexicanos'
        : 'dólares estadounidenses'
  const condiciones = [
    `Precios en ${moneda}, IVA incluido en el total.`,
    `Esta cotización vale ${d.validezDias ?? 30} días a partir de la fecha.`,
    'Los precios incluyen el herraje y el riel de amarre de las piezas cotizadas.',
    'No incluye instalación, obra civil, fletes ni permisos, salvo que se indique aparte.',
    'La fabricación arranca con la orden de compra y el plano aprobado y firmado.',
  ]
  for (const linea of condiciones) {
    const f = poner([{ v: `·  ${linea}`, s: 'cond' }])
    merges.push(`A${f}:E${f}`)
  }

  const hoja: HojaXlsx = {
    nombre: d.para === 'distribuidor' ? 'Cotización distribuidor' : 'Cotización cliente',
    filas,
    anchos: ANCHOS,
    merges,
    altos,
  }
  return libroXlsx([hoja], { formatoPlata: formatoPlata(d.moneda) })
}

export function nombreArchivoCotizacionXlsx(
  proyecto: Proyecto,
  numero?: string,
  para?: 'distribuidor' | 'cliente',
): string {
  return nombreArchivoCotizacion(proyecto, numero, para).replace(/\.pdf$/i, '.xlsx')
}
