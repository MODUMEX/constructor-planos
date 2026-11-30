/**
 * Escritor de .xlsx, lo mínimo para armar un libro de varias hojas.
 *
 * No se agregó una librería a propósito: un xlsx es un zip con XML adentro y
 * acá solo hacen falta celdas de texto y de número, sin estilos ni fórmulas.
 * Las que hay —ExcelJS, SheetJS— pesan casi un mega y la app se descarga
 * entera en cada actualización, así que no vale la pena.
 *
 * El zip se escribe SIN comprimir (método 0, "store"). Es más grande, pero no
 * hace falta meter un deflate en el navegador y Excel lo abre igual.
 */

/**
 * Una celda. Lo normal es escribir el valor pelado; con estilo se escribe
 * `{ v, s }`, donde `s` es uno de los nombres de ESTILOS.
 */
export type Celda = string | number | null | { v: string | number | null; s?: EstiloXlsx }

export interface HojaXlsx {
  /** el nombre de la pestaña; Excel no admite : \ / ? * [ ] ni más de 31 letras */
  nombre: string
  /** las celdas, por filas. `null` deja la celda vacía */
  filas: Celda[][]
  /** ancho de cada columna, en caracteres; sin esto Excel las deja todas iguales */
  anchos?: number[]
  /** celdas unidas, como 'A1:E1' */
  merges?: string[]
  /** alto de una fila, en puntos, por número de fila (1 es la primera) */
  altos?: Record<number, number>
}

/**
 * Los estilos que usa la cotización. Son pocos a propósito: cada uno es una
 * entrada fija del styles.xml y acá se nombran para no andar con números.
 */
export type EstiloXlsx =
  | 'normal' | 'gris' | 'grisDer' | 'negrita' | 'negritaDer'
  | 'titulo' | 'banda' | 'etiqueta' | 'dato'
  | 'cabecera' | 'cabeceraDer'
  | 'area' | 'areaPlata'
  | 'sku' | 'plata' | 'plataGris' | 'plataFuerte'
  | 'entero' | 'm2'
  | 'totalEtiqueta' | 'totalPlata'
  | 'cond'

/** el orden manda: el índice de cada nombre es su xf en el styles.xml */
const ESTILOS: EstiloXlsx[] = [
  'normal', 'gris', 'grisDer', 'negrita', 'negritaDer',
  'titulo', 'banda', 'etiqueta', 'dato',
  'cabecera', 'cabeceraDer',
  'area', 'areaPlata',
  'sku', 'plata', 'plataGris', 'plataFuerte',
  'entero', 'm2',
  'totalEtiqueta', 'totalPlata',
  'cond',
]

const indiceDeEstilo = (e: EstiloXlsx | undefined) => (e ? Math.max(0, ESTILOS.indexOf(e)) : 0)

function valorDe(c: Celda): string | number | null {
  return c !== null && typeof c === 'object' ? c.v : c
}
function estiloDe(c: Celda): EstiloXlsx | undefined {
  return c !== null && typeof c === 'object' ? c.s : undefined
}

const codificar = (s: string) => new TextEncoder().encode(s)

function escapar(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // Excel no abre el archivo si va un carácter de control suelto
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
}

/** A, B, … Z, AA, AB … */
export function columna(i: number): string {
  let n = i + 1
  let s = ''
  while (n > 0) {
    const r = (n - 1) % 26
    s = String.fromCharCode(65 + r) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

function hojaXml(hoja: HojaXlsx): string {
  const filas = hoja.filas
    .map((celdas, f) => {
      const cs = celdas
        .map((celda, c) => {
          const v = valorDe(celda)
          const s = indiceDeEstilo(estiloDe(celda))
          // una celda vacía con estilo igual se escribe: es la que pinta el
          // resto de la banda de color
          if (v === null || v === undefined || v === '') {
            return s ? `<c r="${columna(c)}${f + 1}" s="${s}"/>` : ''
          }
          const ref = `${columna(c)}${f + 1}`
          const est = s ? ` s="${s}"` : ''
          if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${est}><v>${v}</v></c>`
          // inline: así no hace falta la tabla de textos compartidos
          return `<c r="${ref}"${est} t="inlineStr"><is><t xml:space="preserve">${escapar(String(v))}</t></is></c>`
        })
        .join('')
      const alto = hoja.altos?.[f + 1]
      const atr = alto ? ` ht="${alto}" customHeight="1"` : ''
      return cs ? `<row r="${f + 1}"${atr}>${cs}</row>` : ''
    })
    .join('')
  const cols = hoja.anchos?.length
    ? '<cols>' +
      hoja.anchos
        .map((a, i) => `<col min="${i + 1}" max="${i + 1}" width="${a}" customWidth="1"/>`)
        .join('') +
      '</cols>'
    : ''
  const merges = hoja.merges?.length
    ? `<mergeCells count="${hoja.merges.length}">` +
      hoja.merges.map((m) => `<mergeCell ref="${escapar(m)}"/>`).join('') +
      '</mergeCells>'
    : ''
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    cols +
    `<sheetData>${filas}</sheetData>${merges}</worksheet>`
  )
}

/**
 * El styles.xml, que es lo que hace que el Excel se lea como el PDF: la banda
 * azul de la marca, la amarilla de la línea y el modelo, y la plata con su
 * signo.
 *
 * El formato de la plata entra por fuera porque cambia con la moneda: no es lo
 * mismo un colón sin decimales que un dólar con dos.
 */
function estilosXml(formatoPlata: string): string {
  const fuentes = [
    '<font><sz val="10"/><color rgb="FF191919"/><name val="Calibri"/></font>',
    '<font><sz val="8"/><color rgb="FF828282"/><name val="Calibri"/></font>',
    '<font><b/><sz val="10"/><color rgb="FF191919"/><name val="Calibri"/></font>',
    '<font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>',
    '<font><b/><sz val="10"/><color rgb="FF191919"/><name val="Calibri"/></font>',
    '<font><b/><sz val="8"/><color rgb="FF828282"/><name val="Calibri"/></font>',
    '<font><b/><sz val="8"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>',
    '<font><b/><sz val="8"/><color rgb="FF1A2A4A"/><name val="Calibri"/></font>',
    '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>',
  ]
  const rellenos = [
    '<fill><patternFill patternType="none"/></fill>',
    '<fill><patternFill patternType="gray125"/></fill>',
    '<fill><patternFill patternType="solid"><fgColor rgb="FF1A2A4A"/><bgColor indexed="64"/></patternFill></fill>',
    '<fill><patternFill patternType="solid"><fgColor rgb="FFF7C846"/><bgColor indexed="64"/></patternFill></fill>',
    '<fill><patternFill patternType="solid"><fgColor rgb="FFECEFF4"/><bgColor indexed="64"/></patternFill></fill>',
  ]
  // N (fuente, relleno, alineación, formato) de cada estilo, en el orden de ESTILOS
  const xf = (f: number, r: number, al = '', fmt = 0) =>
    `<xf numFmtId="${fmt}" fontId="${f}" fillId="${r}" borderId="0" applyFont="1"${r ? ' applyFill="1"' : ''}` +
    `${fmt ? ' applyNumberFormat="1"' : ''}${al ? ` applyAlignment="1"><alignment ${al}/></xf>` : '/>'}`
  const D = 'horizontal="right"'
  const xfs = [
    xf(0, 0),                              // normal
    xf(1, 0),                              // gris
    xf(1, 0, D),                           // grisDer
    xf(2, 0),                              // negrita
    xf(2, 0, D),                           // negritaDer
    xf(3, 2, 'vertical="center"'),         // titulo
    xf(4, 3, 'vertical="center"'),         // banda
    xf(5, 0),                              // etiqueta
    xf(2, 0),                              // dato
    xf(6, 2),                              // cabecera
    xf(6, 2, D),                           // cabeceraDer
    xf(7, 4),                              // area
    xf(7, 4, D, 164),                      // areaPlata
    xf(1, 0),                              // sku
    xf(0, 0, D, 164),                      // plata
    xf(1, 0, D, 164),                      // plataGris
    xf(2, 0, D, 164),                      // plataFuerte
    xf(0, 0, D, 1),                        // entero
    xf(0, 0, D, 165),                      // m2
    xf(8, 2),                              // totalEtiqueta
    xf(8, 2, D, 164),                      // totalPlata
    xf(1, 0, 'wrapText="1" vertical="top"'), // cond
  ]
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<numFmts count="2"><numFmt numFmtId="164" formatCode="${escapar(formatoPlata)}"/>` +
    '<numFmt numFmtId="165" formatCode="#,##0.00"/></numFmts>' +
    `<fonts count="${fuentes.length}">${fuentes.join('')}</fonts>` +
    `<fills count="${rellenos.length}">${rellenos.join('')}</fills>` +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    `<cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs>` +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
    '</styleSheet>'
  )
}

/** el nombre de pestaña que Excel acepta */
function nombreDeHoja(n: string): string {
  return (n.replace(/[:\\/?*[\]]/g, ' ').trim() || 'Hoja').slice(0, 31)
}

// ---------------------------------------------------------------- el zip

const TABLA_CRC = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(datos: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < datos.length; i++) c = TABLA_CRC[(c ^ datos[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

interface Entrada {
  nombre: string
  datos: Uint8Array
}

/** un zip sin comprimir, que es todo lo que necesita un xlsx */
function armarZip(entradas: Entrada[]): Uint8Array {
  const locales: Uint8Array[] = []
  const central: Uint8Array[] = []
  let desplazamiento = 0

  for (const e of entradas) {
    const nombre = codificar(e.nombre)
    const crc = crc32(e.datos)
    const n = e.datos.length

    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 20, true)
    local.setUint16(6, 0, true)
    local.setUint16(8, 0, true) // sin comprimir
    local.setUint16(10, 0, true)
    local.setUint16(12, 0, true)
    local.setUint32(14, crc, true)
    local.setUint32(18, n, true)
    local.setUint32(22, n, true)
    local.setUint16(26, nombre.length, true)
    local.setUint16(28, 0, true)
    locales.push(new Uint8Array(local.buffer), nombre, e.datos)

    const dir = new DataView(new ArrayBuffer(46))
    dir.setUint32(0, 0x02014b50, true)
    dir.setUint16(4, 20, true)
    dir.setUint16(6, 20, true)
    dir.setUint16(10, 0, true)
    dir.setUint32(16, crc, true)
    dir.setUint32(20, n, true)
    dir.setUint32(24, n, true)
    dir.setUint16(28, nombre.length, true)
    dir.setUint32(42, desplazamiento, true)
    central.push(new Uint8Array(dir.buffer), nombre)

    desplazamiento += 30 + nombre.length + n
  }

  const largoCentral = central.reduce((s, b) => s + b.length, 0)
  const fin = new DataView(new ArrayBuffer(22))
  fin.setUint32(0, 0x06054b50, true)
  fin.setUint16(8, entradas.length, true)
  fin.setUint16(10, entradas.length, true)
  fin.setUint32(12, largoCentral, true)
  fin.setUint32(16, desplazamiento, true)

  const partes = [...locales, ...central, new Uint8Array(fin.buffer)]
  const total = partes.reduce((s, b) => s + b.length, 0)
  const salida = new Uint8Array(total)
  let p = 0
  for (const b of partes) {
    salida.set(b, p)
    p += b.length
  }
  return salida
}

/** arma el .xlsx con esas hojas, en ese orden */
export function libroXlsx(
  hojas: HojaXlsx[],
  opciones: { formatoPlata?: string } = {},
): Uint8Array {
  const nombres = hojas.map((h) => nombreDeHoja(h.nombre))

  const tipos =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    hojas
      .map(
        (_h, i) =>
          `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
      )
      .join('') +
    '</Types>'

  const rels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>'

  const libro =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"' +
    ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
    nombres
      .map((n, i) => `<sheet name="${escapar(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('') +
    '</sheets></workbook>'

  const relsLibro =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    hojas
      .map(
        (_h, i) =>
          `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
      )
      .join('') +
    `<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    '</Relationships>'

  return armarZip([
    { nombre: '[Content_Types].xml', datos: codificar(tipos) },
    { nombre: '_rels/.rels', datos: codificar(rels) },
    { nombre: 'xl/workbook.xml', datos: codificar(libro) },
    { nombre: 'xl/_rels/workbook.xml.rels', datos: codificar(relsLibro) },
    { nombre: 'xl/styles.xml', datos: codificar(estilosXml(opciones.formatoPlata ?? '"$"#,##0.00')) },
    ...hojas.map((h, i) => ({
      nombre: `xl/worksheets/sheet${i + 1}.xml`,
      datos: codificar(hojaXml(h)),
    })),
  ])
}
