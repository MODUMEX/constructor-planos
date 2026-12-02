import { alturasDeConfig } from '../catalog'
import { slugRenderMx } from '../coloresMx'
import { fotoDe, urlDeFoto, SIN_FOTO_PROPIA, type Foto } from '../renders'
import type { Proyecto } from '../types'

/**
 * La foto del modelo que va en la portada del plano.
 *
 * Es el mismo render que el vendedor vio en pantalla al elegir —misma línea,
 * mismo modelo y mismo COLOR—, así que el cliente firma viendo lo que va a
 * recibir y no solo leyéndolo.
 *
 * jsPDF trae su propio decodificador de WEBP, así que el archivo entra tal
 * como está en la carpeta: no hay que pasarlo por un canvas ni volverlo JPEG,
 * que es lo que le quitaría calidad.
 */

export interface RenderPortada {
  /** el archivo en base64, listo para `addImage` */
  datos: string
  /** por qué la foto no es exactamente esa combinación, si no lo es */
  nota?: string
}

/** el área de la que sale la portada: la misma que elige `generarPDF` */
export function areaDePortada(proyecto: Proyecto) {
  const conPiezas = proyecto.areas.filter((a) => a.tramos.length > 0)
  return (conPiezas.length ? conPiezas : proyecto.areas)[0]
}

function aBase64(bytes: Uint8Array): string {
  // de a pedazos: con un arreglo de un millón de bytes, pasarlo entero como
  // argumentos revienta la pila
  let s = ''
  const paso = 0x8000
  for (let i = 0; i < bytes.length; i += paso) {
    s += String.fromCharCode(...bytes.subarray(i, i + paso))
  }
  return btoa(s)
}

/**
 * Qué foto le toca a la portada, sin bajarla todavía.
 *
 * Va aparte para poder probar la REGLA sin un navegador: sin render del color
 * elegido NO va foto. La portada es la hoja que el cliente firma, y enseñarle
 * ahí una mampara de otro color es peor que no enseñarle ninguna, porque lo
 * que firma es el color.
 */
export function fotoDePortada(proyecto: Proyecto): Foto | null {
  const area = areaDePortada(proyecto)
  if (!area) return null
  const c = area.config

  // En México el color se elige también en la esmaltada: si ese color todavía
  // no tiene render, se pide uno que no existe para que la búsqueda no caiga
  // en la foto genérica del acabado creyendo que es la suya.
  const slugColor = proyecto.paisFabricacion === 'MX'
    ? (slugRenderMx(c.color, c.acabado) ?? SIN_FOTO_PROPIA)
    : undefined

  const foto = fotoDe({ ...c, slugColor, altoPiezaCm: alturasDeConfig(c).puerta })
  return !foto || foto.sinColor ? null : foto
}

export async function renderDePortada(proyecto: Proyecto): Promise<RenderPortada | null> {
  const foto = fotoDePortada(proyecto)
  if (!foto) return null

  try {
    const r = await fetch(urlDeFoto(foto.archivo))
    if (!r.ok) return null
    const bytes = new Uint8Array(await r.arrayBuffer())
    if (bytes.length === 0) return null
    return {
      datos: `data:image/webp;base64,${aBase64(bytes)}`,
      nota: foto.referencia ? foto.nota : undefined,
    }
  } catch {
    // sin foto el plano sale igual: no se cae la descarga por esto
    return null
  }
}
