import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import Login from './components/Login'
import PreviewTipologia from './components/PreviewTipologia'
import EditorPlano, { formatear } from './components/EditorPlano'
import { generarCSV, nombreArchivoCSV } from './exportar/csv'
import { generarSyclick, nombreArchivoSyclick } from './exportar/syclick'
import { medidasQueNoExisten } from './exportar/piezas'
import { alternar } from './sinFabricar'
import { generarPDF, nombreArchivoPDF } from './exportar/pdf'
import { renderDePortada } from './exportar/renderPortada'
import { generarCotizacionXlsx, nombreArchivoCotizacionXlsx } from './exportar/cotizacionXlsx'
import {
  descuentosDelDistribuidor, generarCotizacionPDF, m2Texto, nombreArchivoCotizacion, resumenDePiezas, totalesDe,
} from './exportar/cotizacion'
import { csvABytes, FILTRO_CSV, FILTRO_PDF, FILTRO_XLSX, guardarArchivo, TIPO_XLSX } from './exportar/guardar'
import { abrirProyecto, armarNumero, numeroTomado, partirNumero, siguienteNumeroPlano } from './proyectos'
import {
  autorizar as autorizarEnOdoo, cuadran, guardarCotizacion, lineasParaOdoo, opcionesDeExtras,
  rechazar as rechazarCotizacion,
} from './odoo/enviar'
import { destinoOdoo } from './odoo/region'
import { esAdmin, faltaParaVencer, IVA_CR, puedeCatalogos, puedeColoresReservados, puedeDistribuidores, puedePiezas, puedeUsuarios, renovarSesion, type Usuario } from './auth'
import type { Area, Cabina, Config, Soporte, Moneda, Pais, Proyecto, TipoCabina, TipologiaId, Tramo } from './types'
import { alturasElegibles, alturasDeConfig,
  acabadoEsElColor, acabadosPara, alturasDe, anchosPanel, claroAjustado, coloresPara, espesorPorLinea, herrajesDe, LINEAS, llevaKap, mgMedidas, MODELOS,
  type PiezaEspecial,
  PAISES, etiquetaTier, nombreHerraje, nombreModelo, tierDeColor, TIPOLOGIAS, tipologia, tipologiaEspejo,
  ANCHOS_PILASTRA, COLOR_DE_LINEA, CUBICULO_MR, esDeLinea, esEspecial, esSoloOrinales, esVariacionPanel, ICONO_MR, PIEZA_PIDE_COSTILLA_CM,
} from './catalog'
import { anchosPilastraEn, medidaCercana, PILASTRA_MINIMA_CM } from './modulador'
import VistaRender from './components/VistaRender'
import ColoresMexico from './components/ColoresMexico'
import CampoNumero from './components/CampoNumero'
import Usuarios from './components/Usuarios'
import Solicitudes from './components/Solicitudes'
import { contarSolicitudes } from './solicitudes'
import { coloresMxAgrupados, eligeColorMx, slugRenderMx } from './coloresMx'
import { fotoDe, fotosHerraje, faltanFotosHerraje, SIN_FOTO_PROPIA, terminacionesDe, urlDeFoto } from './renders'
import {
  anchoAccesibleDe, anchosConPilastras, anchoTotal, bom, centralesAngostas, claroDeOrinales, compensarPilastra, crearTramos, crecerPorRincon, esEspacioLibre,
  frenteAccesible, invertirTramo, modularConCatalogo, nuevoId, pedidoDeModulacion,
  PANEL_MIN_ADENTRO_CM, piezasQuePidenCostilla, type PlanDeAncho, profundidadAccesible, reajustarConPuertas, recesoDe, remodularTira,
} from './modulacion'
import { anchoDeOrinal } from './geometria'
import { avisosDeDescargas, centrosDe, corridaDeCentros, tramoDesdeCentros } from './descargas'
import { cargarTarifas, type ResultadoTarifas } from './tarifas'
import { buscarActualizacion, type FaseActualizacion } from './actualizar'
import { versionActual, VERSION_COMPILADA } from './version'
import { TARIFAS_RESPALDO } from './tarifas'
import EditorTarifas from './components/EditorTarifas'
import EditorAlturas from './components/EditorAlturas'
import EditorPiezas from './components/EditorPiezas'
import Distribuidores from './components/Distribuidores'
import DuplicarArea from './components/DuplicarArea'
import { descuentoDeDistribuidor, ivaDeDistribuidor, listarDistribuidores, type Distribuidor } from './distribuidores'
import { alturasDeFabrica, cargarAlturas, usarAlturas, type TablaAlturas } from './alturas'
import { cargarPiezas, usarPiezas } from './piezas'
import {
  articuloDe, catalogoDe, esPorM2, FAMILIAS_EXTRA, pideVariante, renglonesDeExtras, VARIANTES_EXTRA,
  type TipoExtra,
} from './extras'
import Proyectos from './components/Proyectos'
import type { Descuento, Extra } from './types'
import {
  codigoDe, guardarProyecto, huellaDe, listarProyectos, revisionAGuardar, type Revision,
} from './proyectos'

const TC = 512

/** cuántas cabinas se pueden pedir de una vez: se elige de la lista, no se escribe */
const CANTIDADES = Array.from({ length: 15 }, (_, i) => i + 1)

/** el paso donde se escoge el layout; ahí arranca cada área nueva */
const PASO_TIPOLOGIA = 5

const PASOS = [
  { n: 1, titulo: 'Proyecto', nota: 'Obra, cliente y área' },
  { n: 2, titulo: 'Línea', nota: 'Producto y modelo' },
  { n: 3, titulo: 'Acabado', nota: 'Material y color' },
  { n: 4, titulo: 'Herrajes', nota: 'Acabado del juego' },
  { n: 5, titulo: 'Tipología', nota: 'Cómo queda el baño' },
  { n: 6, titulo: 'Medidas', nota: 'Claro y cabinas' },
  { n: 7, titulo: 'Plano', nota: 'Ajustar sobre el dibujo' },
  { n: 8, titulo: 'Cotización', nota: 'Precio y pedido' },
]

/**
 * Líneas que hoy NO se fabrican en Costa Rica. Se OCULTAN, no se borran: el día
 * que se fabriquen, basta con vaciar esta lista y vuelven a aparecer solas.
 */
const LINEAS_OCULTAS_CR = ['SUPERIOR', 'TOUCHLESS']

function lineasDe(pais: Pais) {
  return pais === 'CR' ? LINEAS.filter((l) => !LINEAS_OCULTAS_CR.includes(l.id)) : LINEAS
}

function configInicial(): Config {
  return {
    linea: 'LEEDER',
    modelo: 'ESTANDAR',
    acabado: 'Laminado Compacto',
    color: 'BLANCO',
    // el montaje ya no se elige en el wizard: queda fijo en el estándar
    // (pilastra a piso y riel de amarre arriba). Sigue viajando al CSV, al
    // pedido y a la modulación, que es la que decide el SKU de pilastra y
    // el renglón del riel.
    montaje: 'PISO_HEADRAIL',
    bisagra: 'GRAV',
    herrajeAcabado: 'INOX',
    alturaCm: 150,
    profundidadCm: 150,
    anchoAccesibleCm: 150,
    anchoPmrCuartoCm: 162,
    // Medida de arranque, como el claro de 420: el cuarto necesita más fondo
    // que una cabina y con la profundidad de cabina el divisor no cerraría.
    profundidadLugarCm: 250,
    anchoPanelDivisorPmrCm: 100,
    cierrePmr: 'muros',
    anchoPilastraCm: 15,   // 16 no existe en catalogo; 15 si (familia PI)
    espesorMm: 12,
    terminacion: 'ZOCLO',
    kap: false,
    orinales: 0,
    llevaAccesible: false,
    anchoOrinalCm: 60,
    mgAnchoCm: 60,
    mgAlturaCm: 120,
    tipologia: 'RECTA_MURO_IZQ',
  }
}

/** el producto que manda en el área, para elegir la foto: orinales, regaderas o cabinas */
function tipoDeArea(area: Area): TipoCabina | undefined {
  const cabinas = area.tramos.flatMap((t) => t.cabinas)
  if (cabinas.length === 0) return undefined
  if (cabinas.every((c) => c.tipo === 'orinal')) return 'orinal'
  if (cabinas.every((c) => c.tipo === 'regadera')) return 'regadera'
  return undefined
}

function areaInicial(nombre = '', conTramos = false, tipo?: TipologiaId): Area {
  const config = configInicial()
  if (tipo) config.tipologia = tipo
  return {
    id: nuevoId('area'),
    nombre,
    piso: demo ? 'Planta baja' : '',
    config,
    tramos: conTramos ? crearTramos(config.tipologia, 420, 4, config) : [],
  }
}

/** cómo se llama cada moneda en pantalla */
function nombreMoneda(m: Moneda): string {
  return m === 'CRC' ? 'Colones' : m === 'MXN' ? 'Pesos' : 'Dólares'
}

/** atajo de desarrollo: ?demo=1&paso=7&tipo=RECTA_MURO_IZQ entra sin login para revisar una pantalla */
const params = new URLSearchParams(typeof location === 'undefined' ? '' : location.search)
const demo = import.meta.env.DEV && params.has('demo')
const pasoDemo = Number(params.get('paso') ?? 1)
const tipoDemo = (params.get('tipo') as TipologiaId | null) ?? undefined

export default function App() {
  const [usuario, setUsuario] = useState<Usuario | null>(
    demo
      ? {
          id: 'demo',
          email: 'dlizano@modumex.com',
          nombre: 'Dayanna Lizano',
          rol: 'Super Admin',
          descuento: 0,
          ivaPorcentaje: IVA_CR,
          distribuidorId: null,
          deLaNube: false,
        }
      : null,
  )
  /**
   * Claro u oscuro.
   *
   * Arranca en oscuro, que es como se diseñó, pero se cambia con el botón de
   * la barra de arriba y queda recordado para la próxima vez. El `?tema=claro`
   * de la dirección sigue sirviendo y gana sobre lo recordado, que es lo que se
   * usa para sacar una captura en claro sin tocar la preferencia de nadie.
   */
  const [tema, setTema] = useState<'oscuro' | 'claro'>(() => {
    if (params.get('tema') === 'claro') return 'claro'
    if (params.get('tema') === 'oscuro') return 'oscuro'
    try {
      return localStorage.getItem('cdp-tema') === 'claro' ? 'claro' : 'oscuro'
    } catch {
      // en modo privado o con el almacenamiento bloqueado no se recuerda nada
      return 'oscuro'
    }
  })
  const [paso, setPaso] = useState(demo ? pasoDemo : 1)

  // Un proyecto nuevo arranca en blanco. Los datos de ejemplo solo se cargan con
  // el atajo ?demo=1 de desarrollo, para no tener que teclearlos en cada prueba.
  const [proyecto, setProyecto] = useState<Proyecto>({
    numero: demo ? '1042' : '',
    paisFabricacion: 'CR',
    obra: demo ? 'Torre Escazú' : '',
    cliente: demo ? 'Constructora Volio' : '',
    ubicacion: demo ? 'San José, Escazú' : '',
    distribuidor: demo ? 'Modumex Costa Rica' : '',
    creadoPor: '',
    areas: [areaInicial(demo ? 'Baño de hombres' : 'Área 1', demo && pasoDemo >= 7, tipoDemo)],
  })
  const [activa, setActiva] = useState(0)


  const [unidad, setUnidad] = useState<'cm' | 'in'>('cm')
  const [verInodoros, setVerInodoros] = useState(true)
  const [verCotas, setVerCotas] = useState(true)
  // lo que se está escribiendo en un centro de carga, para que el campo deje
  // borrar y volver a escribir sin que el número salte solo
  const [centroEnCurso, setCentroEnCurso] = useState<{ clave: string; texto: string } | null>(null)
  const [seleccion, setSeleccion] = useState<string | null>(null)
  /** qué área está a un clic de borrarse; se pregunta antes de sacarla */
  const [borrarArea, setBorrarArea] = useState<number | null>(null)
  const [moneda, setMoneda] = useState<Moneda>('CRC')

  const [guardado, setGuardado] = useState<string | null>(null)
  const [tarifas, setTarifas] = useState<ResultadoTarifas | null>(null)
  const [verTarifas, setVerTarifas] = useState(demo && params.has('tarifas'))
  const [alturasTabla, setAlturasTabla] = useState<TablaAlturas>(alturasDeFabrica)
  const [alturasNube, setAlturasNube] = useState(false)
  const [verAlturas, setVerAlturas] = useState(false)
  const [piezasLista, setPiezasLista] = useState<PiezaEspecial[]>([])
  const [piezasNube, setPiezasNube] = useState(false)
  const [verPiezas, setVerPiezas] = useState(false)
  const [distribuidores, setDistribuidores] = useState<Distribuidor[]>([])
  const [verDistribuidores, setVerDistribuidores] = useState(false)
  const [verUsuarios, setVerUsuarios] = useState(false)
  const [verSolicitudes, setVerSolicitudes] = useState(false)
  // cuántas cuentas están esperando aprobación, para el contador del botón
  const [nSolicitudes, setNSolicitudes] = useState(0)

  // el aviso del cambio rechazado es de UN área: al pasar a otra no aplica
  useEffect(() => {
    setBloqueo(null)
    setAnchoSinSalida(null)
  }, [activa])
  useEffect(() => {
    if (!esAdmin(usuario)) { setNSolicitudes(0); return }
    let vivo = true
    void contarSolicitudes(usuario).then((n) => { if (vivo) setNSolicitudes(n) })
    return () => { vivo = false }
  }, [usuario])
  const [verDuplicar, setVerDuplicar] = useState(false)
  // por qué se rechazó el último cambio de pilastra, para poder decírselo
  const [bloqueo, setBloqueo] = useState<string | null>(null)
  /**
   * El ancho que se escribió para una cabina y que NO se pudo dar con piezas
   * de catálogo. Antes la app ponía la medida más cercana y se quedaba callada:
   * se escribía 92, salía 97,5 y no había forma de saber por qué.
   */
  const [anchoSinSalida, setAnchoSinSalida] =
    useState<{ cabina: number; plan: PlanDeAncho } | null>(null)
  /** si ya se le avisó que faltan datos del proyecto; se enciende al querer avanzar */
  const [avisoDatos, setAvisoDatos] = useState(false)
  const [verProyectos, setVerProyectos] = useState(false)
  /**
   * La revisión con la que está guardado lo que hay en pantalla, y la huella
   * del contenido en ese momento. Con las dos cosas se sabe si el proyecto
   * cambió desde el último guardado, que es lo que hace nacer la letra
   * siguiente. En null mientras el proyecto no se haya guardado nunca.
   */
  /**
   * La revisión con la que este proyecto está guardado en la nube, y el NÚMERO
   * con el que quedó. El número hace falta para saber si el que está escrito
   * ahora es "el de este plano" —y entonces guardar sube de letra— o uno que
   * se acaba de escribir y que puede chocar con otro proyecto.
   */
  const [revisionGuardada, setRevisionGuardada] = useState<{ revision: Revision; huella: string; numero: string } | null>(null)
  /** qué se sabe del número escrito: si está libre, si lo tiene otro, o nada todavía */
  const [numeroLibre, setNumeroLibre] = useState<{ estado: 'libre' | 'tomado' | 'ajeno'; mensaje: string } | null>(null)
  const [revisandoNumero, setRevisandoNumero] = useState(false)
  const [guardandoProyecto, setGuardandoProyecto] = useState(false)
  const [avisoProyecto, setAvisoProyecto] = useState<{ ok: boolean; mensaje: string } | null>(null)
  const [version, setVersion] = useState(VERSION_COMPILADA)
  const [actualizando, setActualizando] = useState<FaseActualizacion | null>(null)
  const [buscandoActualizacion, setBuscandoActualizacion] = useState(false)
  const [avisoActualizacion, setAvisoActualizacion] = useState<string | null>(null)

  // al abrir: se muestra la versión en uso y se busca si hay una nueva publicada
  useEffect(() => {
    versionActual().then(setVersion)
    buscarActualizacion(setActualizando)
  }, [])

  // el botón del encabezado: igual que la consulta de arranque, pero diciendo
  // en qué acabó. Sin esto, un fallo de red se traga el aviso sin dejar rastro.
  async function buscarActualizacionAhora() {
    setBuscandoActualizacion(true)
    setAvisoActualizacion(null)
    const r = await buscarActualizacion(setActualizando)
    setBuscandoActualizacion(false)
    if (r.tipo === 'al-dia') setAvisoActualizacion(`Ya tienes la última versión (${version}).`)
    else if (r.tipo === 'rechazada') setAvisoActualizacion(`La versión ${r.version} quedó sin instalar.`)
    else if (r.tipo === 'solo-escritorio') setAvisoActualizacion('En el navegador no hay nada que instalar.')
    else if (r.tipo === 'error') setAvisoActualizacion(`No se pudo consultar: ${r.mensaje}`)
  }

  // al entrar, las tarifas por m² se traen de la tabla tarifa_m2
  useEffect(() => {
    if (!usuario?.token) return
    let vigente = true
    cargarTarifas(usuario.token).then((r) => {
      if (vigente) setTarifas(r)
    })
    return () => {
      vigente = false
    }
  }, [usuario?.token])

  // las alturas por modelo viven en app_config: si un administrador corrigió
  // alguna, se aplica encima de la tabla de fábrica para todo el mundo
  useEffect(() => {
    if (!usuario?.token) return
    let vigente = true
    cargarAlturas(usuario.token).then((r) => {
      if (!vigente) return
      setAlturasTabla(r.tabla)
      setAlturasNube(r.deLaNube)
    })
    cargarPiezas(usuario.token).then((r) => {
      if (!vigente) return
      setPiezasLista(r.lista)
      setPiezasNube(r.deLaNube)
    })
    return () => {
      vigente = false
    }
  }, [usuario?.token])

  /**
   * Mantiene viva la sesión de Supabase.
   *
   * El token dura una hora. La aplicación se queda abierta todo el día —y la
   * computadora se suspende—, así que se renueva sola unos minutos antes de
   * vencer y también al volver a la ventana. Sin esto, pasada la hora fallaba
   * TODO lo de la nube con un 401: guardar, listar proyectos, las tarifas; y
   * como "+ Proyecto nuevo" guarda antes de limpiar, ese botón también moría.
   */
  useEffect(() => {
    if (!usuario?.deLaNube || !usuario.refresh) return
    let vigente = true
    let reloj: ReturnType<typeof setTimeout> | undefined

    /** renueva si falta poco, y deja programada la próxima */
    async function mantener() {
      if (!vigente) return
      const falta = faltaParaVencer(usuario)
      if (falta == null) return
      // cinco minutos de margen: alcanza para que una llamada larga no se caiga
      const margen = 5 * 60 * 1000
      if (falta <= margen) {
        const nuevo = await renovarSesion(usuario)
        if (!vigente) return
        if (nuevo) setUsuario(nuevo)
        else return // el refresh ya no sirve: se va a pedir entrar de nuevo
      }
      const siguiente = Math.max(30_000, (faltaParaVencer(usuario) ?? margen) - margen)
      reloj = setTimeout(() => void mantener(), siguiente)
    }

    void mantener()
    const alVolver = () => {
      if (document.visibilityState === 'visible') void mantener()
    }
    document.addEventListener('visibilitychange', alVolver)
    window.addEventListener('focus', alVolver)
    return () => {
      vigente = false
      if (reloj) clearTimeout(reloj)
      document.removeEventListener('visibilitychange', alVolver)
      window.removeEventListener('focus', alVolver)
    }
  }, [usuario])

  /**
   * Los planos de un distribuidor salen a nombre de SU empresa, así que el
   * cajetín se llena solo.
   *
   * Con DOS empresas en el mismo correo sigue llenándose solo —con la primera,
   * para que el campo no arranque en blanco— pero deja cambiarlo: solo se
   * pisa lo que haya si no es ninguna de las suyas, que es lo que pasa al
   * abrir un plano de otro o al empezar uno nuevo.
   */
  const misDistribuidores = useMemo(
    () =>
      usuario?.distribuidores?.length
        ? usuario.distribuidores
        : usuario?.distribuidorNombre
          ? [{
              id: usuario.distribuidorId ?? '',
              nombre: usuario.distribuidorNombre,
              descuento: usuario.descuento,
              iva: usuario.ivaPorcentaje,
            }]
          : [],
    [
      usuario?.distribuidores, usuario?.distribuidorNombre, usuario?.distribuidorId,
      usuario?.descuento, usuario?.ivaPorcentaje,
    ],
  )
  useEffect(() => {
    if (usuario?.rol !== 'Distribuidor' || !misDistribuidores.length) return
    setProyecto((p) =>
      misDistribuidores.some((d) => d.nombre === p.distribuidor)
        ? p
        : { ...p, distribuidor: misDistribuidores[0].nombre },
    )
  }, [usuario?.rol, misDistribuidores])

  /**
   * Trae la lista de distribuidores de la nube. Se llama al entrar y cada vez
   * que se abre o se cierra su pantalla: antes se traía UNA sola vez, así que
   * si alguien daba de alta o borraba uno desde la base, la app seguía
   * mostrando la lista vieja hasta volver a entrar.
   */
  const recargarDistribuidores = useCallback(async () => {
    if (!usuario?.token) return
    const r = await listarDistribuidores(usuario)
    if (r.ok && r.dato) setDistribuidores(r.dato)
  }, [usuario])

  useEffect(() => {
    void recargarDistribuidores()
  }, [recargarDistribuidores])

  // el plano, el CSV y la cotización leen las alturas del catálogo, así que
  // la tabla activa se deja puesta ahí en vez de pasarla por cada llamada
  useEffect(() => {
    usarAlturas(alturasTabla)
  }, [alturasTabla])

  // las especiales viajan por el mismo camino que las alturas: se dejan puestas
  // en el catálogo para que los selectores, el plano y la cotización las vean
  useEffect(() => {
    usarPiezas(piezasLista)
  }, [piezasLista])

  function recargarTarifas() {
    if (!usuario?.token) {
      setTarifas({ tabla: TARIFAS_RESPALDO, filas: 0, deLaNube: false })
      return
    }
    cargarTarifas(usuario.token).then(setTarifas)
  }

  // los tokens de color viven en :root, así que el tema se marca en el documento
  useEffect(() => {
    if (tema === 'claro') document.documentElement.setAttribute('data-tema', 'claro')
    else document.documentElement.removeAttribute('data-tema')
    try {
      localStorage.setItem('cdp-tema', tema)
    } catch {
      /* si no se puede guardar, el tema vale igual para esta sesión */
    }
  }, [tema])

  /**
   * La región del distribuidor del proyecto. El proyecto guarda su NOMBRE, así
   * que la región se busca en la lista; un Distribuidor solo tiene la suya.
   */
  const regionDistribuidor =
    distribuidores.find((d) => d.nombre === proyecto.distribuidor)?.region ?? null

  /**
   * La moneda NO se elige.
   *
   * Lo primero que manda es DÓNDE SE FABRICA: un proyecto de la planta de
   * México sale de la lista de precios de México, que está en pesos y con sus
   * propios grupos de color, así que cotizarlo en otra moneda mezclaría los
   * tiers de una lista con las tarifas de la otra.
   *
   * La manda la REGIÓN DEL DISTRIBUIDOR, que es quien factura: Costa Rica en
   * colones, México en pesos y el resto de LATAM en dólares.
   *
   * Mientras no haya distribuidor elegido todavía no hay región, y ahí decide
   * dónde se fabrica: la planta de México cotiza de su lista, que está en
   * pesos. Con Costa Rica se deja elegir, como siempre.
   */
  const monedaFija: Moneda | null =
    regionDistribuidor === 'Costa Rica' ? 'CRC'
      : regionDistribuidor === 'México' ? 'MXN'
        : regionDistribuidor === 'LATAM' ? 'USD'
          : proyecto.paisFabricacion === 'MX' ? 'MXN'
            : null

  // OJO: este efecto va ACÁ y no más abajo. Abajo hay un return temprano
  // para la pantalla de entrada, y un hook después de un return cambia la
  // cantidad de hooks entre "sin sesión" y "con sesión": React aborta el
  // dibujo y la ventana queda en negro al iniciar sesión.
  useEffect(() => {
    if (monedaFija && moneda !== monedaFija) setMoneda(monedaFija)
  }, [monedaFija, moneda])

  /**
   * Los datos del proyecto que NO pueden faltar: sin ellos el plano sale con el
   * cajetín a medias y la orden no se puede rastrear. Se piden antes de dejar
   * el primer paso.
   */
  const faltanDatos = (
    [
      ['N° de plano', proyecto.numero],
      ['Obra', proyecto.obra],
      ['Ubicación', proyecto.ubicacion],
      ['Distribuidor', proyecto.distribuidor || usuario?.distribuidorNombre || ''],
    ] as const
  )
    .filter(([, valor]) => !String(valor ?? '').trim())
    .map(([etiqueta]) => etiqueta)

  const area = proyecto.areas[activa]
  const config = area.config
  /**
   * El claro y la cantidad de cabinas son POR ÁREA. Un proyecto no tiene una
   * sola modulación: tiene varias y distintas. Al cambiar de área estos dos
   * números cambian con ella, así que cada una se modula por su cuenta.
   */
  // Los proyectos guardados antes de esto no traen los dos números: ahí se leen
  // del tramo que ya está modulado. Si no, al pasar por Medidas se verían 420 y 4
  // y se le volvería a modular encima el plano que ya tenía.
  const tramoPrincipal = area.tramos[tipologia(config.tipologia).principal]
  const claroCm = config.claroPedidoCm ?? tramoPrincipal?.claroCm ?? 420
  /**
   * Cuántos BAÑOS tiene la tira. Los orinales no cuentan: se piden aparte y la
   * modulación se los agrega al final. Si acá se contaran las cabinas enteras,
   * cada vez que se vuelve a modular se les sumarían los orinales otra vez y la
   * tira crecería sola en cada pasada.
   */
  const banosDe = (t?: Tramo) =>
    esSoloOrinales(config.tipologia)
      ? (t?.cabinas.length ?? 0)
      : (t?.cabinas.filter((c) => c.tipo !== 'orinal').length ?? 0)
  const cantidad = config.cabinasPedidas ?? (tramoPrincipal ? banosDe(tramoPrincipal) : 4)
  const setClaroCm = (n: number) => setConfig({ claroPedidoCm: n })
  const setCantidad = (n: number) => setConfig({ cabinasPedidas: n })
  // la altura de cada pieza la manda el modelo, no el vendedor
  const alturas = alturasDeConfig(config)
  // los proyectos viejos no traen la pregunta: ahí manda la tipología, como antes
  const llevaAccesible = config.tipologia === 'PMR' || config.llevaAccesible === true
  /** el área es un CUARTO accesible, no una cabina accesible en la tira */
  const esPmrCuarto = config.tipologia === 'PMR'
  /** las tres de la hoja de LEEDER con la accesible más honda y su panel de pared */
  const esVariacion = esVariacionPanel(config.tipologia)
  /** cómo queda repartido el frente de la accesible, para mostrarlo al pedir medidas */
  const cabinaMr = area.tramos[0]?.cabinas.find((c) => c.tipo === 'accesible')
    ?? { puerta: { anchoCm: config.puertaAccesibleCm ?? 100 }, anchoCm: config.anchoAccesibleCm } as Cabina
  const frenteMr = frenteAccesible(cabinaMr, config)
  /**
   * Lo que el cubículo se ensanchó para que el rincón saliera de una pieza.
   * Hay que decirlo: el ancho que se ve en el plano no es el que se escribió.
   */
  const crecioMr = esVariacion ? crecerPorRincon(config) : 0
  /**
   * La pieza del frente no puede salir más angosta que la pilastra más chica
   * del catálogo: no hay nada tan finito que cortar. Pasa cuando la lateral se
   * cambió a mano y entre las dos y la puerta no dejan lugar —con 24, 100 y 24
   * sobre 150 el frente quedaba de 2 cm y así se iba al despiece—.
   */
  const minimaPl = Math.min(...ANCHOS_PILASTRA)
  const frenteAngosto = esVariacion && frenteMr.frente > 0 && frenteMr.frente < minimaPl
  /**
   * La lateral que alguien eligió a mano y la modulación NO pudo respetar
   * porque dejaba una pieza de frente que no se puede fabricar. Se avisa: un
   * cambio silencioso sobre una medida puesta a propósito confunde más que el
   * error.
   */
  const lateralPedida = config.pilastraLateralMrCm
  // Se pidió una lateral y el plano NO la está usando. Antes esto pedía además
  // que el rincón no estuviera juntado, y justo así es como sale cuando la
  // medida elegida se descarta: el plano volvía a la que elige la modulación
  // —se pedía la de 35 y salía la de 40— sin decir una palabra.
  const lateralCorregida = esVariacion && lateralPedida != null && lateralPedida > 0
    && frenteMr.pilastra !== lateralPedida
  // la de cierre también se puede haber perdido: es la del rincón contra el panel
  const cierrePedido = config.pilastraCierreMrCm
  const cierreCorregido = esVariacion && cierrePedido != null && cierrePedido > 0
    && frenteMr.cierre !== cierrePedido
  const frenteQueDaba = lateralCorregida
    ? Math.round((cabinaMr.anchoCm - frenteMr.puerta - lateralPedida
      - (config.pilastraCierreMrCm ?? lateralPedida)) * 10) / 10
    : 0
  /**
   * Cuántos orinales tiene el área. En las tipologías con cabinas los orinales
   * van aparte y los cuenta `config.orinales`; en las de solo orinales, la
   * cantidad que da el vendedor SON los orinales, así que sale de `cantidad`.
   */
  const nOrinales = esSoloOrinales(config.tipologia) ? cantidad : config.orinales
  /**
   * Cuántas mamparas lleva el área. Es lo que de verdad se fabrica y se cotiza
   * de un campo de orinales: el hueco entre ellas no es una pieza.
   *
   * Sale de la misma regla que usa la modulación: una entre cada par, y una más
   * si la tira termina en orinal contra un extremo sin muro.
   */
  const nMamparas = (() => {
    if (nOrinales <= 0) return 0
    const t = tipologia(config.tipologia)
    return t.tramos[t.principal].muroFin ? nOrinales - 1 : nOrinales
  })()
  /** el claro que ocupa un campo de solo orinales: la misma cuenta que la modulación */
  const claroOrinalesCm = (() => {
    const t = tipologia(config.tipologia)
    const tr = t.tramos[t.principal]
    return claroDeOrinales(nOrinales, config.anchoOrinalCm ?? 60, tr.muroInicio, tr.muroFin)
  })()
  /**
   * La profundidad del lugar: la pared contra la que corre el divisor del
   * cuarto. Si no se puso, se arranca con la de la cabina para no dibujar algo
   * imposible, y el vendedor la corrige.
   */
  const profLugar = Math.max(config.profundidadLugarCm ?? config.profundidadCm, config.profundidadCm)
  /**
   * El divisor del cuarto, modulado a lo LARGO de la profundidad del lugar:
   * el panel, la puerta del cuarto y el frente que queda. Es la parte vertical
   * de la modulación, la que no existe en las demás tipologías.
   */
  const divisorPmr = (() => {
    const panel = config.profundidadCm
    const puerta = config.puertaAccesibleCm ?? 90
    const sobra = Math.round((profLugar - panel - puerta) * 10) / 10
    const pilastra = sobra > 0 ? medidaCercana(ANCHOS_PILASTRA, sobra) : 0
    return { panel, puerta, sobra, pilastra }
  })()
  // los paneles grandes no existen en todos los modelos ni a todo alto
  const panelesDelModelo = anchosPanel(config.modelo, alturasDeConfig(config).panel, proyecto.paisFabricacion)
  /**
   * Los fondos que puede tomar la cabina de movilidad reducida.
   *
   * Son paneles del catálogo del modelo, pero solo los que pasan del fondo de
   * las demás cabinas: ahí está el RECESO. Con 135 de cabina la lista arranca
   * en 140; con 150, en la siguiente que exista. Los que no llegan no son una
   * opción: harían el receso negativo.
   */
  const fondosDeLaAccesible = (() => {
    const mas = panelesDelModelo.filter((a) => a > config.profundidadCm)
    const guardado = config.profundidadAccesibleCm
    if (guardado != null && guardado > config.profundidadCm && !mas.includes(guardado)) mas.push(guardado)
    return mas.sort((a, b) => a - b)
  })()
  // las mamparas de orinal también cambian por línea
  const mgDeLaLinea = mgMedidas(config.linea, config.modelo)
  /**
   * Las mamparas que se pueden pedir como PIEZA EXTRA.
   *
   * Salen del ÁREA 1 y no del área en la que se esté parada, igual que el
   * precio y el código de Odoo del extra: un extra no vive en ningún área.
   *
   * Existe porque el 45 solo se fabrica de 120 de alto y el extra dejaba
   * escribir 45 × 150: la cotización salía con un precio creíble y se caía
   * recién al autorizar, diciendo que el producto no está en Odoo.
   */
  const mgParaExtras = (() => {
    const c = proyecto.areas[0]?.config
    return c ? mgMedidas(c.linea, c.modelo) : mgDeLaLinea
  })()

  /**
   * Tramos que no cerraron contra su claro. El buscador siempre devuelve la
   * mejor tira que encontró, así que sin este aviso un claro imposible —doce
   * cabinas en siete metros— se dibuja igual y nadie se entera hasta fabricar.
   */
  const tramosConProblema = area.tramos.filter((t) => t.ajuste && t.ajuste !== 'exacto')

  /**
   * Cuánto tienen que sumar TODAS las pilastras de un tramo. Es el dato que
   * hace falta para poder elegirlas a mano y acertar: si las internas piden
   * 141 cm, 30 · 40 · 50 no llega y hay que verlo antes, no después.
   */
  function sumaPilastras(t: Area['tramos'][number]): number {
    const muros = pedidoDeModulacion(t, config, llevaAccesible).murosPilastra
    const conPuerta = t.cabinas.filter((c) => c.tipo !== 'orinal').length
    const cuerpos = t.cabinas.reduce(
      (s, c) => s + (c.tipo === 'orinal' ? c.anchoCm : c.puerta.anchoCm), 0,
    )
    return claroAjustado(t.claroCm, muros, conPuerta) - cuerpos
  }
  const avisosAccesible = area.tramos.filter((t) => t.avisoAccesible)
  /**
   * El dibujo se armó con OTRO ancho de cubículo accesible que el que se pide
   * ahora.
   *
   * Pasa con los planos de antes, que no guardaban con qué medida se
   * modularon: se cambia el ancho en el paso de medidas y el plano sigue
   * mostrando el reparto viejo sin decir nada (Dayanna, 9-dic-2026). Los que
   * se modulan desde esta versión se rearman solos al pasar al plano; para los
   * de antes queda el botón «Volver a modular», que es el que no borra nada
   * sin que se lo pidan.
   *
   * Cuando la medida pedida SÍ es con la que se moduló y la cabina igual salió
   * de otro ancho, no es un plano viejo: es que el claro no daba, y de eso
   * habla `avisoAccesible`.
   */
  const tramoDelCubiculo = area.tramos[tipologia(config.tipologia).principal]
  const anchoCubiculoDibujado = tramoDelCubiculo?.cabinas.find((c) => c.tipo === 'accesible')?.anchoCm ?? 0
  const anchoCubiculoPedido = anchoAccesibleDe(config)
  const planoConOtroCubiculo =
    anchoCubiculoDibujado > 0
    && (tramoDelCubiculo?.anchoAccesiblePedidoCm ?? 0) !== anchoCubiculoPedido
    && Math.abs(anchoCubiculoDibujado - anchoCubiculoPedido) > 0.05
  /**
   * Las piezas de frente que pasan del metro y piden soporte.
   *
   * La app NO lo agrega sola: qué soporte se usa —costilla, refuerzo o
   * sándwich— y de qué medida lo decide el cliente, así que esto es un aviso
   * para que el vendedor lo cargue en la cotización si corresponde.
   */
  const piezasSinSoporte = area.tramos.flatMap((t) => piezasQuePidenCostilla(t, config))
  /**
   * Las centrales que quedaron por debajo de 24, que es el mínimo de la regla.
   * Salen cuando el claro no cierra de otra forma, o cuando se eligió a mano.
   */
  const centralesChicas = area.tramos.flatMap((t) => centralesAngostas(t, config))
  /**
   * Medidas que el plano usa pero que no se fabrican. Se revisa siempre, no
   * solo al modular: las especiales se dan de alta para un modelo y un plano
   * viejo puede traer una medida que ya no está en la lista.
   */
  const medidasInventadas = medidasQueNoExisten(area, proyecto.paisFabricacion)
  const avisosDeCentros = config.usaCentrosCarga === true
    ? area.tramos.flatMap((t) => avisosDeDescargas(t, config))
    : []

  /**
   * ¿Cambió algo desde el último guardado? Un proyecto que nunca se guardó
   * cuenta como cambiado, para que la primera vez tome una letra.
   */
  const hayCambiosSinGuardar = revisionGuardada ? huellaDe(proyecto) !== revisionGuardada.huella : true

  /**
   * El número escrito es el de ESTE plano: o sea, con el que ya está guardado
   * en la nube. Solo en ese caso repetirlo está bien —es una revisión más—; en
   * cualquier otro, si el número existe es que lo tiene otro proyecto.
   */
  const numeroEsDeEstePlano =
    !!revisionGuardada && revisionGuardada.numero.trim() === proyecto.numero.trim()

  /**
   * Revisa contra la base si el número escrito ya está usado.
   *
   * Va a la base y no a la lista de pantalla porque la RLS le esconde a cada
   * distribuidor los proyectos de los demás: el choque que más duele es
   * justamente con uno que no se ve.
   */
  async function revisarNumero(numero: string) {
    const n = numero.trim()
    setNumeroLibre(null)
    if (!n || !usuario) return
    if (revisionGuardada && revisionGuardada.numero.trim() === n) return
    setRevisandoNumero(true)
    const r = await numeroTomado(usuario, n)
    setRevisandoNumero(false)
    if (!r.ok) { setNumeroLibre({ estado: 'libre', mensaje: r.mensaje }); return }
    if (!r.dato!.existe) {
      setNumeroLibre({ estado: 'libre', mensaje: r.mensaje || `El ${n} está libre.` })
      return
    }
    setNumeroLibre({
      estado: r.dato!.esMio ? 'tomado' : 'ajeno',
      mensaje: r.dato!.esMio
        ? `El plano ${n} ya existe. Si es este mismo plano, abrilo desde Mis proyectos para que la revisión suba sola; si es otro, tomá el siguiente libre.`
        : `El plano ${n} ya lo tiene otro distribuidor. Guardar con ese número va a fallar: tomá el siguiente libre.`,
    })
  }

  /** trae el primer número libre, respetando el prefijo y los ceros que ya haya escritos */
  async function tomarSiguienteNumero() {
    if (!usuario) return
    const { prefijo, ancho } = partirNumero(proyecto.numero)
    setRevisandoNumero(true)
    const r = await siguienteNumeroPlano(usuario, prefijo)
    setRevisandoNumero(false)
    if (!r.ok) { setNumeroLibre({ estado: 'ajeno', mensaje: r.mensaje }); return }
    const nuevo = armarNumero(prefijo, r.dato!, ancho)
    setProyecto({ ...proyecto, numero: nuevo })
    setNumeroLibre({ estado: 'libre', mensaje: r.mensaje || `${nuevo} está libre.` })
  }

  /**
   * Guarda el proyecto en la nube. La letra NO se elige: la calcula
   * `revisionAGuardar` con lo que ya hay en la nube y con si se tocó algo.
   * Guardar dos veces seguidas sin editar no inventa una revisión nueva.
   */
  async function guardarAhora(): Promise<{ ok: boolean; mensaje: string }> {
    if (!usuario) return { ok: false, mensaje: 'Hay que entrar con la cuenta para guardar.' }
    const numero = proyecto.numero.trim()
    if (!numero) return { ok: false, mensaje: 'Falta el número de plano.' }
    setGuardandoProyecto(true)
    // Un número que ya está usado por OTRO proyecto no se puede guardar: el
    // upsert va por código y terminaría pisando ese plano, o rebotando contra
    // la RLS si es de otro distribuidor.
    if (!numeroEsDeEstePlano) {
      const tomado = await numeroTomado(usuario, numero)
      if (tomado.ok && tomado.dato!.existe) {
        setGuardandoProyecto(false)
        const r = {
          ok: false,
          mensaje: tomado.dato!.esMio
            ? `El plano ${numero} ya existe. Para seguir ese plano abrilo desde Mis proyectos; si este es otro, dale a "Siguiente libre".`
            : `El plano ${numero} ya lo tiene otro distribuidor. Dale a "Siguiente libre" para tomar uno.`,
        }
        setAvisoProyecto(r)
        return r
      }
    }
    setAvisoProyecto(null)
    const fallar = (mensaje: string) => {
      setGuardandoProyecto(false)
      const r = { ok: false, mensaje }
      setAvisoProyecto(r)
      return r
    }
    // hay que mirar qué revisiones existen ya: la letra sale de ahí
    const lista = await listarProyectos(usuario)
    if (!lista.ok) return fallar(lista.mensaje)
    const ocupadas = (lista.dato ?? []).filter((p) => p.numeroPlano === numero).map((p) => p.revision)
    const huella = huellaDe(proyecto)
    const elegida = revisionAGuardar(revisionGuardada?.revision ?? null, ocupadas, hayCambiosSinGuardar)
    // El proyecto queda a nombre del distribuidor de la cotización, no del
    // usuario que guarda: es el mismo criterio del IVA y del descuento.
    const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
    const dueno = distribuidores.find((d) => igual(d.nombre, proyecto.distribuidor))
    // Un distribuidor con dos empresas puede no tener la segunda en esa lista:
    // la trae la RLS, y si su política todavía deja ver una sola, el dueño
    // saldría nulo y el plano se guardaría bajo la empresa equivocada. El
    // correo sí sabe cuáles son suyas, así que de ahí se saca el número.
    const mio = misDistribuidores.find((d) => igual(d.nombre, proyecto.distribuidor))
    const duenoId = dueno?.distribuidorId ?? (mio?.id ? Number(mio.id) || null : null)
    const g = await guardarProyecto(usuario, proyecto, elegida.revision, duenoId)
    if (!g.ok) return fallar(g.mensaje)
    setGuardandoProyecto(false)
    setRevisionGuardada({ revision: elegida.revision, huella, numero })
    const codigo = codigoDe(numero, elegida.revision)
    const r = {
      ok: true,
      mensaje: elegida.sinLetras
        ? `Guardado como ${codigo}. Este plano ya usó las cinco letras, así que se reemplazó la ${elegida.revision} en vez de subir.`
        : elegida.nueva
          ? `Guardado como ${codigo}.`
          : `Guardado como ${codigo}. No había nada nuevo, así que no nació otra revisión.`,
    }
    setAvisoProyecto(r)
    return r
  }

  /**
   * Cerrar este proyecto y arrancar otro en blanco, desde el paso 1.
   *
   * Si quedó algo sin guardar se guarda primero, y si ese guardado falla NO se
   * limpia nada: perder el trabajo por un error de red sería lo peor que puede
   * hacer este botón.
   */
  async function empezarProyectoNuevo() {
    if (hayCambiosSinGuardar && proyecto.numero.trim()) {
      const r = await guardarAhora()
      if (!r.ok) return
    }
    setProyecto({
      numero: '',
      paisFabricacion: proyecto.paisFabricacion,
      obra: '',
      cliente: '',
      ubicacion: '',
      // el distribuidor se mantiene: es el mismo quien sigue cotizando
      distribuidor: proyecto.distribuidor,
      creadoPor: proyecto.creadoPor,
      areas: [areaInicial('Área 1', false)],
    })
    setActiva(0)
    setSeleccion(null)
    setRevisionGuardada(null)
    setNumeroLibre(null)
    setAvisoProyecto(null)
    setGuardado(null)
    setPaso(1)
  }

  /** los colores de México no están en el catálogo, así que el render se busca por nombre */
  function conFoto(cfg: Config, cabina?: TipoCabina) {
    // En México el color se elige también en la esmaltada, así que cuando ese
    // color todavía no tiene render hay que decirlo en vez de enseñar la foto
    // genérica del acabado como si fuera la suya.
    const slugColor = proyecto.paisFabricacion === 'MX'
      ? (slugRenderMx(cfg.color, cfg.acabado) ?? SIN_FOTO_PROPIA)
      : undefined
    // Touchless S3 tiene un render por cada alto, así que la foto cambia
    // cuando se cambia el alto de pieza
    return { ...cfg, cabina, slugColor, altoPiezaCm: alturasDeConfig(cfg).puerta }
  }

  function setConfig(cambio: Partial<Config>) {
    setProyecto((p) => ({
      ...p,
      areas: p.areas.map((a, i) => (i === activa ? { ...a, config: { ...a.config, ...cambio } } : a)),
    }))
  }

  function setArea(cambio: Partial<Area>) {
    // El aviso de "no se aplicó" habla del cambio que se rechazó, no del plano.
    // Si sobrevive a un cambio posterior queda contradiciendo al aviso del
    // tramo, que sí describe lo que hay. Por eso se borra acá, que es por donde
    // pasan TODOS los cambios del área.
    setBloqueo(null)
    setProyecto((p) => ({ ...p, areas: p.areas.map((a, i) => (i === activa ? { ...a, ...cambio } : a)) }))
  }

  /**
   * Marcar —o desmarcar— una pieza como «ya está puesta, no se fabrica».
   *
   * No toca la modulación: la pieza sigue ocupando su lugar y el área mide lo
   * mismo. Lo único que cambia es que sale más clara y sin cota en el plano, y
   * que no llega a la cotización ni a planta (Dayanna, 10-dic-2026).
   */
  function onSinFabricar(clave: string) {
    setArea({ sinFabricar: alternar(area.sinFabricar, clave) })
  }

  /**
   * Cambiar el país cambia la lista de colores, así que a cada área hay que
   * dejarle un color que exista en la lista nueva.
   */
  function cambiarPais(paisFabricacion: Pais) {
    setProyecto((p) => ({
      ...p,
      paisFabricacion,
      areas: p.areas.map((a) => {
        // en Costa Rica hoy solo se fabrica LEEDER: si venía en otra línea, se cambia
        if (paisFabricacion === 'CR' && !lineasDe('CR').some((l) => l.id === a.config.linea)) {
          a = { ...a, config: { ...a.config, linea: 'LEEDER', espesorMm: espesorPorLinea('LEEDER') } }
        }
        // en México el KAP solo existe en Touchless: lo que venía puesto en
        // otra línea se cae al pasar el proyecto a México
        if (a.config.kap && !llevaKap(a.config.linea, paisFabricacion)) {
          a = { ...a, config: { ...a.config, kap: false } }
        }
        // Cada país tiene su lista de precios y las dos no traen las mismas
        // medidas: el panel de 95 de Imperial es solo de México y los altos de
        // 90, 130 y 140 del S3 son solo de la internacional. Lo que deja de
        // existir se baja a lo que sí se fabrica allá.
        {
          const altos = alturasElegibles(a.config.modelo, paisFabricacion)
          const alturaPiezaCm = a.config.alturaPiezaCm != null && !altos.includes(a.config.alturaPiezaCm)
            ? undefined
            : a.config.alturaPiezaCm
          const paneles = anchosPanel(a.config.modelo, alturasDeConfig({ ...a.config, alturaPiezaCm }).panel, paisFabricacion)
          const profundidadCm = paneles.includes(a.config.profundidadCm)
            ? a.config.profundidadCm
            : paneles[paneles.length - 1]
          if (alturaPiezaCm !== a.config.alturaPiezaCm || profundidadCm !== a.config.profundidadCm) {
            a = { ...a, config: { ...a.config, alturaPiezaCm, profundidadCm } }
          }
        }
        if (paisFabricacion === 'MX') {
          const disponibles = coloresMxAgrupados(
            a.config.linea, puedeColoresReservados(usuario), a.config.acabado,
          )
          const sigue = disponibles.find((c) => c.nombre === a.config.color)
          const elegido = sigue ?? disponibles[0]
          if (!elegido) return a
          return { ...a, config: { ...a.config, color: elegido.nombre, colorCodigo: elegido.codigoBase } }
        }
        const delCatalogo = coloresPara(a.config.linea, a.config.acabado)
        const sigue = delCatalogo.find((c) => c.nombre === a.config.color)
        return {
          ...a,
          config: { ...a.config, color: (sigue ?? delCatalogo[0]).nombre, colorCodigo: undefined },
        }
      }),
    }))
  }

  function cambiarLinea(linea: Config['linea']) {
    const modelo = MODELOS[linea][0].codigo
    const acabado = acabadosPara(linea, modelo, proyecto.paisFabricacion)[0]
    const paneles = anchosPanel(modelo, alturasDeConfig({ modelo, alturaPiezaCm: config.alturaPiezaCm }).panel, proyecto.paisFabricacion)
    const mg = mgMedidas(linea, modelo)
    const mgSigue = mg.some((m) => m.anchoCm === (config.mgAnchoCm ?? 60) && m.altoCm === config.mgAlturaCm)
    const juegos = herrajesDe(linea)
    const herrajeAcabado = juegos.some((h) => h.id === config.herrajeAcabado)
      ? config.herrajeAcabado
      : juegos[0].id
    const terminaciones = terminacionesDe(herrajeAcabado, linea)
    setConfig({
      linea,
      modelo,
      // Superior 2.0 va solo en inoxidable y nunca con pata: si venían
      // elegidos, se bajan a lo que esa línea sí tiene
      herrajeAcabado,
      ...(terminaciones.includes(config.terminacion) ? {} : { terminacion: terminaciones[0] }),
      ...(mgSigue ? {} : { mgAnchoCm: mg[0].anchoCm, mgAlturaCm: mg[0].altoCm }),
      acabado,
      ...colorInicial(linea, acabado),
      // en México el KAP solo lo lleva Touchless: al salirse de esa línea deja
      // de existir, y no puede quedar puesto de arrastre
      ...(llevaKap(linea, proyecto.paisFabricacion) ? {} : { kap: false }),
      alturaCm: alturasDe(modelo).puerta,
      profundidadCm: paneles.includes(config.profundidadCm)
        ? config.profundidadCm
        : paneles[paneles.length - 1],
      // Superior 2.0 va en cara de 3 mm; el resto en compacto de 12
      espesorMm: espesorPorLinea(linea),
    })
  }

  /**
   * El modelo define la altura de las piezas y también qué paneles existen, así
   * que si la profundidad elegida no se fabrica en el modelo nuevo se baja al
   * panel más grande que sí: mejor eso que dejar pedida una pieza inexistente.
   */
  function elegirModelo(modelo: string) {
    const paneles = anchosPanel(modelo, alturasDeConfig({ modelo, alturaPiezaCm: config.alturaPiezaCm }).panel, proyecto.paisFabricacion)
    const profundidadCm = paneles.includes(config.profundidadCm)
      ? config.profundidadCm
      : paneles[paneles.length - 1]
    setConfig({ modelo, alturaCm: alturasDe(modelo).puerta, profundidadCm })
  }

  /**
   * Subir el alto de la pieza achica el panel más grande que existe: a 150 se
   * fabrica hasta 180 de ancho, pero de 170 para arriba no pasa de 150. Si el
   * fondo pedido se queda sin panel, baja al más grande que sí se fabrica.
   */
  function elegirAlturaPieza(alturaPiezaCm: number) {
    const paneles = anchosPanel(config.modelo, alturaPiezaCm, proyecto.paisFabricacion)
    const profundidadCm = paneles.includes(config.profundidadCm)
      ? config.profundidadCm
      : paneles[paneles.length - 1]
    setConfig({ alturaPiezaCm, alturaCm: alturaPiezaCm, profundidadCm })
  }

  /**
   * El juego negro no tiene zoclo: va siempre con pata. Al elegirlo se corrige
   * la terminación, para que la foto y el pedido digan lo mismo.
   */
  function elegirHerraje(herrajeAcabado: Config['herrajeAcabado']) {
    const posibles = terminacionesDe(herrajeAcabado, config.linea)
    const terminacion = posibles.includes(config.terminacion) ? config.terminacion : posibles[0]
    setConfig({ herrajeAcabado, terminacion })
  }

  function cambiarAcabado(acabado: Config['acabado']) {
    // en esmaltada y acero el color queda fijado por el propio acabado
    setConfig({ acabado, ...colorInicial(config.linea, acabado) })
  }

  /**
   * El primer color válido de la línea. En México la lista depende de la línea
   * porque los de 3 mm son solo de Superior y los de 12 mm de LEEDER.
   */
  function colorInicial(linea: Config['linea'], acabado: Config['acabado']) {
    // En México la esmaltada y la fórmica SÍ tienen lista de colores, aunque el
    // precio lo siga mandando el acabado. El acero no.
    if (proyecto.paisFabricacion === 'MX' && eligeColorMx(acabado)) {
      const primero = coloresMxAgrupados(linea, puedeColoresReservados(usuario), acabado)[0]
      if (primero) return { color: primero.nombre, colorCodigo: primero.codigoBase }
    }
    // el esmaltado y el acero son su propio color: no hay lista que elegir
    if (acabadoEsElColor(acabado)) {
      return { color: coloresPara(linea, acabado)[0].nombre, colorCodigo: undefined }
    }
    return { color: coloresPara(linea, acabado)[0].nombre, colorCodigo: undefined }
  }

  function remodular(nuevoClaro = claroCm, nuevaCantidad = cantidad) {
    const tramos = crearTramos(config.tipologia, nuevoClaro, nuevaCantidad, config, proyecto.paisFabricacion)
    setArea({ tramos })
  }

  /**
   * Del paso de medidas al plano. Si el claro o la cantidad ya no son los que
   * está dibujado, se vuelve a modular: mostrarle el dibujo viejo después de
   * cambiar una medida es mentirle. Si no cambió nada se respeta lo que hay,
   * incluidas las piezas que movió a mano.
   */
  /**
   * El reparto que se muestra antes de dibujar. Sale del MISMO buscador que la
   * modulación de verdad, con los orinales incluidos: antes usaba un reparto
   * parejo que ignoraba los orinales, así que prometía medidas que no eran.
   */
  const vistaPrevia = useMemo(() => {
    const previos = crearTramos(config.tipologia, claroCm, cantidad, config, proyecto.paisFabricacion)
    const principal = previos[tipologia(config.tipologia).principal]
    return {
      cabinas: principal?.cabinas ?? [],
      // el mismo aviso que dará el plano, pero antes de dibujarlo: con orinales
      // es fácil pedir más piezas de las que entran en el claro
      cabe: principal?.ajuste !== 'falta' && principal?.ajuste !== 'sobra',
      mensaje: principal?.mensaje ?? '',
      // y el del cubículo accesible, que es el que explica por qué pedir 155
      // devuelve otra medida: antes solo salía en el plano, con el dibujo ya
      // hecho, y acá arriba el número cambiaba sin decir nada
      avisoAccesible: principal?.avisoAccesible ?? '',
    }
  }, [config, claroCm, cantidad, proyecto.paisFabricacion])

  function irAlPlano() {
    const t = area.tramos[tipologia(config.tipologia).principal]
    // en un área de solo orinales el claro lo calcula la app, así que ahí lo
    // que se compara es la cantidad
    const soloOrinales = esSoloOrinales(config.tipologia)
    // se comparan los BAÑOS, no las cabinas: los orinales van aparte y si se
    // contaran acá el plano se daría por viejo siempre y se remodularía solo,
    // borrando lo que ella hubiera movido a mano
    const cambio =
      !t ||
      banosDe(t) !== cantidad ||
      (!soloOrinales && t.claroCm !== claroCm) ||
      // el ancho del cubículo accesible también manda: se cambiaba en el paso
      // de medidas y el plano seguía mostrando el reparto viejo
      (t.anchoAccesiblePedidoCm != null && t.anchoAccesiblePedidoCm !== anchoAccesibleDe(config)) ||
      t.cabinas.filter((c) => c.tipo === 'orinal').length !== (soloOrinales ? 0 : config.orinales)
    if (cambio) remodular()
    setPaso(7)
  }

  /**
   * Se cambió la puerta de una cabina —del menú o arrastrando su panel—. Las
   * puertas mandan y las pilastras se reacomodan para que la tira siga cerrando
   * contra el claro. Si no hay pilastras que cuadren, se deja lo que había.
   */
  function onPuerta(tramoId: string, indice: number, anchoPuertaCm: number) {
    const t = area.tramos.find((x) => x.id === tramoId)
    if (!t) return
    // La medida que se elige acá queda PEDIDA para el área: si después se vuelve
    // a modular, esa es la puerta y lo que se mueve son las pilastras. La de la
    // cabina accesible se guarda aparte, porque es su propia medida.
    const tipo = t.cabinas[indice]?.tipo
    if (tipo === 'normal') setConfig({ puertaCm: anchoPuertaCm })
    else if (tipo === 'accesible') setConfig({ puertaAccesibleCm: anchoPuertaCm })
    const cabinas = t.cabinas.map((c, i) =>
      i === indice ? { ...c, puerta: { ...c.puerta, anchoCm: anchoPuertaCm } } : c,
    )
    const p = pedidoDeModulacion(t, config, llevaAccesible)
    const r = reajustarConPuertas(
      cabinas, t.claroCm, p.murosPilastra, p.extremoAbierto,
      p.cuartoCm, undefined, t.pilastras, orinalesPedidosDe(t), p.cuartoComeMuro, { inicio: t.muroInicio, fin: t.muroFin },
    )
    setArea({
      tramos: area.tramos.map((x) =>
        x.id !== tramoId
          ? x
          : r
            ? { ...x, cabinas: r.cabinas, pilastras: r.pilastras, canaletaCm: r.canaletaCm, ajusteCm: r.ajusteCm, ajuste: r.ajuste, mensaje: r.mensaje, pilastrasFijas: undefined }
            : { ...x, cabinas, pilastrasFijas: undefined },
      ),
    })
  }

  /**
   * Modula un tramo SIN el espejo y devuelve el resultado ya espejado.
   *
   * El buscador arma siempre la tira canónica: el cuarto accesible primero y
   * los orinales al final. Si el área está invertida y se le pasa tal cual,
   * vuelve a armarla al derecho y el área se da vuelta sola al mover cualquier
   * pieza. Así que se desespeja, se modula y se vuelve a espejar.
   */
  function sinEspejo(t: Tramo): Tramo {
    return t.espejo ? invertirTramo(t) : t
  }
  function conEspejo(t: Tramo, nuevo: Partial<Tramo>): Tramo {
    const armado = { ...sinEspejo(t), ...nuevo }
    return t.espejo ? { ...invertirTramo(armado), espejo: true } : armado
  }

  /**
   * El ancho PEDIDO de cada orinal, por posición de cabina.
   *
   * El espacio entre orinales no se negocia: lo escribe el vendedor y se
   * respeta. Lo que se mueve para cerrar el claro son las cabinas.
   */
  function orinalesPedidosDe(t: Tramo): (number | null)[] {
    let n = 0
    return t.cabinas.map((c) => {
      if (c.tipo !== 'orinal') return null
      const pedido = config.anchosOrinalCm?.[n] ?? config.anchoOrinalCm ?? null
      n += 1
      return pedido && pedido > 0 ? pedido : null
    })
  }

  /**
   * Vuelve a repartir una tira que tiene un ESPACIO LIBRE.
   *
   * Estas tiras NO se pueden volver a modular de cero: el buscador arma cabinas
   * con puerta, así que el hueco se convertiría en una cabina más y se perdería
   * sin avisar. Se reacomoda sobre lo que ya hay —las puertas mandan, el hueco
   * se lleva lo que sobre— y la pilastra que el vendedor movió se respeta.
   */
  function repartirConLibre(
    t: Tramo,
    cabinas: Cabina[],
    /** solo lo que se acaba de cambiar; el resto de la tira se queda como está */
    cambios?: (number | null | undefined)[],
    /** las posiciones que quedan clavadas para la próxima vez */
    clavadas?: number[],
  ) {
    const p = pedidoDeModulacion(t, config, llevaAccesible)
    // Con un ESPACIO LIBRE en la tira, el hueco absorbe lo que haga falta, así
    // que NO hay por qué recalcular las demás pilastras: se dejan las que ya
    // tiene y solo se aplica lo que se tocó. Antes se volvían a buscar todas y
    // el buscador, sin nada que lo obligue, las elegía lo más chicas posible:
    // mover un panel encogía toda la tira y las cabinas se corrían enteras.
    const fijas = Array.from({ length: cabinas.length + 1 }, (_, k) =>
      cambios?.[k] ?? t.pilastras?.[k] ?? null,
    )
    const r = reajustarConPuertas(
      cabinas, t.claroCm, p.murosPilastra, p.extremoAbierto,
      p.cuartoCm, fijas, t.pilastras, orinalesPedidosDe(t), p.cuartoComeMuro, { inicio: t.muroInicio, fin: t.muroFin },
    )
    if (!r) return false
    setArea({
      tramos: area.tramos.map((x) =>
        x.id !== t.id
          ? x
          : { ...x, cabinas: r.cabinas, pilastras: r.pilastras, canaletaCm: r.canaletaCm, ajusteCm: r.ajusteCm, ajuste: r.ajuste, mensaje: r.mensaje, pilastrasFijas: clavadas ?? x.pilastrasFijas },
      ),
    })
    return true
  }

  /**
   * Se quitó o se puso la PUERTA de un lugar de la tira.
   *
   * No es un detalle del dibujo: un lugar sin puerta que no es orinal deja de
   * ser cabina y pasa a ser ESPACIO LIBRE —un paso, un lavamanos, una columna
   * que se respeta—. Por eso hay que volver a modular: el hueco no pide puerta,
   * las pilastras que lo tocan apoyan enteras del lado de la cabina vecina y
   * todo lo que sobra del claro se lo lleva el hueco, en vez de repartirse
   * entre las cabinas.
   */
  function onTipoPuerta(tramoId: string, indice: number, tipo: 'puerta' | 'ninguna') {
    const t = area.tramos.find((x) => x.id === tramoId)
    if (!t) return
    // al volver a ser cabina, la medida que tenía como hueco ya no aplica
    const cabinas = t.cabinas.map((c, i) =>
      i === indice ? { ...c, puerta: { ...c.puerta, tipo }, libreCm: tipo === 'ninguna' ? c.libreCm : undefined } : c,
    )
    const p = pedidoDeModulacion(t, config, llevaAccesible)
    // Sacar o poner la puerta no es motivo para mover el resto: si queda un
    // espacio libre, es el hueco el que absorbe la diferencia. Por eso se
    // conservan las pilastras que la tira ya tenía.
    const hayHueco = cabinas.some(esEspacioLibre)
    const r = reajustarConPuertas(
      cabinas, t.claroCm, p.murosPilastra, p.extremoAbierto, p.cuartoCm,
      hayHueco
        ? Array.from({ length: cabinas.length + 1 }, (_, k) => t.pilastras?.[k] ?? null)
        : undefined,
      t.pilastras, orinalesPedidosDe(t), p.cuartoComeMuro, { inicio: t.muroInicio, fin: t.muroFin },
    )
    setArea({
      tramos: area.tramos.map((x) =>
        x.id !== tramoId
          ? x
          : r
            ? { ...x, cabinas: r.cabinas, pilastras: r.pilastras, canaletaCm: r.canaletaCm, ajusteCm: r.ajusteCm, ajuste: r.ajuste, mensaje: r.mensaje, pilastrasFijas: undefined }
            : { ...x, cabinas },
      ),
    })
  }

  /**
   * Se le escribió la medida a un ESPACIO LIBRE. A partir de ahí el hueco vale
   * eso —viene del plano del arquitecto— y lo que se reacomoda para cerrar el
   * claro son las pilastras, igual que en cualquier otra tira.
   */
  function onAnchoLibre(tramoId: string, indice: number, anchoCm: number) {
    const t = area.tramos.find((x) => x.id === tramoId)
    if (!t) return
    repartirConLibre(
      t,
      t.cabinas.map((c, i) => (i === indice ? { ...c, libreCm: anchoCm } : c)),
      Array.from({ length: t.cabinas.length + 1 }, (_, i) =>
        (t.pilastrasFijas ?? []).includes(i) ? (t.pilastras?.[i] ?? null) : null,
      ),
    )
  }

  /**
   * Se escribió el ancho de una CABINA en la cota de arriba, y ese número manda.
   *
   * Llega resuelto en piezas desde el editor —qué pilastra de cada lado y qué
   * puerta dan justo esa medida—; acá se aplican y se CLAVAN las dos fronteras
   * de esa cabina, para que al cerrar el claro no se las vuelvan a mover. El
   * resto de la tira sí se reacomoda: es lo que tiene que adaptarse, no la
   * medida que se pidió (Dayanna, 23-nov-2026).
   *
   * Las puertas de las demás cabinas no se tocan: por eso va por
   * `reajustarConPuertas` y no por el modulador, que pone una sola medida de
   * puerta en toda la tira.
   */
  function onAnchoCabina(tramoId: string, indice: number, plan: PlanDeAncho) {
    const t = area.tramos.find((x) => x.id === tramoId)
    if (!t) return
    const cabinas =
      plan.puertaCm == null
        ? t.cabinas
        : t.cabinas.map((c, i) =>
            i === indice ? { ...c, puerta: { ...c.puerta, anchoCm: plan.puertaCm as number } } : c,
          )
    const movidas = new Map(plan.pilastras.map((p) => [p.indice, p.anchoCm]))
    // las dos fronteras de ESTA cabina quedan clavadas aunque no hayan cambiado
    const elegidas = [...new Set([...(t.pilastrasFijas ?? []), ...movidas.keys(), indice, indice + 1])]
      .filter((k) => k >= 0 && k <= cabinas.length)
      .sort((a, b) => a - b)
    const fijas = Array.from({ length: cabinas.length + 1 }, (_, k) =>
      movidas.has(k)
        ? (movidas.get(k) as number)
        : elegidas.includes(k)
          ? (t.pilastras?.[k] ?? null)
          : null,
    )
    const p = pedidoDeModulacion(t, config, llevaAccesible)
    const r = reajustarConPuertas(
      cabinas, t.claroCm, p.murosPilastra, p.extremoAbierto, p.cuartoCm, fijas,
      t.pilastras, orinalesPedidosDe(t), p.cuartoComeMuro,
      { inicio: t.muroInicio, fin: t.muroFin }, true,
    )
    setBloqueo(null)
    setAnchoSinSalida(plan.exacto ? null : { cabina: indice + 1, plan })
    setArea({
      tramos: area.tramos.map((x) => {
        if (x.id !== tramoId) return x
        if (r) {
          return {
            ...x,
            cabinas: r.cabinas, pilastras: r.pilastras, canaletaCm: r.canaletaCm,
            ajusteCm: r.ajusteCm, ajuste: r.ajuste, mensaje: r.mensaje, pilastrasFijas: elegidas,
          }
        }
        // sin reparto posible se aplica igual lo que se pidió: la medida escrita
        // vale más que dejar el plano como estaba
        const pilastras = fijas.map((f, k) => f ?? x.pilastras?.[k] ?? 0)
        return {
          ...x,
          cabinas: anchosConPilastras({ ...x, cabinas }, pilastras),
          pilastras,
          pilastrasFijas: elegidas,
        }
      }),
    })
  }

  function onCabinas(tramoId: string, cabinas: Cabina[]) {
    setArea({ tramos: area.tramos.map((t) => (t.id === tramoId ? { ...t, cabinas } : t)) })
  }

  /**
   * El mismo cambio de puerta en TODAS las cabinas del área.
   *
   * En un baño las puertas casi siempre abren todas para el mismo lado, y
   * ponerlas una por una desde el menú de cada cabina es el trabajo que nadie
   * quiere hacer. Esto no reemplaza al menú: ahí se sigue cambiando la que
   * tenga que ser distinta, después de emparejar todas acá.
   *
   * Va directo sobre el tramo tal como se ve —no pasa por `conEspejo`—, porque
   * "a la izquierda" es a la izquierda de lo que está en pantalla. Y no vuelve
   * a modular: la mano y la apertura no cambian ninguna medida.
   */
  function todasLasPuertas(cambio: Partial<Cabina['puerta']>) {
    setArea({
      tramos: area.tramos.map((t) => ({
        ...t,
        cabinas: t.cabinas.map((c) =>
          c.tipo === 'orinal' || c.puerta.tipo !== 'puerta' ? c : { ...c, puerta: { ...c.puerta, ...cambio } },
        ),
      })),
    })
  }

  /** cuántas puertas de verdad hay en el área, para no ofrecer el cambio si no hay ninguna */
  const puertasDelArea = area.tramos.reduce(
    (n, t) => n + t.cabinas.filter((c) => c.tipo !== 'orinal' && c.puerta.tipo === 'puerta').length,
    0,
  )

  /**
   * Se arrastró una pilastra: se fija SU medida y el buscador reacomoda el
   * resto de la tira con piezas de catálogo, para que siga cuadrando el claro.
   * Arrastrar una interna cambia todas las internas, que es como se modula.
   */
  /**
   * Se arrastró un MINGITORIO. A diferencia del panel de una cabina, que va
   * centrado en su pilastra y arrastrarlo cambia esa pilastra, el mingitorio
   * cambia el ancho del ORINAL que tiene a la izquierda: es la única medida
   * libre de esa parte de la tira.
   *
   * La medida queda pedida en la configuración del área, así que no se pierde
   * al volver a modular: es igual que escribirla en el paso de medidas.
   */
  function onOrinal(tramoId: string, indice: number, cuerpoCm: number) {
    const espejado = area.tramos.find((x) => x.id === tramoId)
    if (!espejado || espejado.cabinas[indice]?.tipo !== 'orinal') return
    // en un área invertida la cabina i de lo que se ve es la n−1−i de la canónica
    const t = sinEspejo(espejado)
    if (espejado.espejo) indice = espejado.cabinas.length - 1 - indice
    if (!Number.isFinite(cuerpoCm)) return
    const ancho = Math.max(30, Math.round(cuerpoCm * 2) / 2)

    // qué número de orinal es dentro de la tira
    const orden = t.cabinas.slice(0, indice + 1).filter((c) => c.tipo === 'orinal').length - 1
    const cuantos = t.cabinas.filter((c) => c.tipo === 'orinal').length
    const anchos = Array.from({ length: cuantos }, (_, k) => config.anchosOrinalCm?.[k] ?? null)
    if (anchos[orden] === ancho) return
    anchos[orden] = ancho

    if (t.cabinas.some(esEspacioLibre)) {
      setConfig({ anchosOrinalCm: anchos })
      repartirConLibre(
        t,
        t.cabinas.map((c, i) => (i === indice ? { ...c, anchoCm: ancho } : c)),
        Array.from({ length: t.cabinas.length + 1 }, (_, i) =>
          (t.pilastrasFijas ?? []).includes(i) ? (t.pilastras?.[i] ?? null) : null,
        ),
      )
      return
    }

    const p = pedidoDeModulacion(t, config, llevaAccesible)
    const r = modularConCatalogo(
      t.claroCm,
      t.cabinas.length,
      p.murosPilastra,
      p.extremoAbierto,
      {
        // las pilastras que ella ya eligió y las puertas no se tocan
        pilastras: Array.from({ length: t.cabinas.length + 1 }, (_, i) =>
          (t.pilastrasFijas ?? []).includes(i) ? (t.pilastras?.[i] ?? null) : null,
        ),
        puerta: config.puertaCm ?? t.cabinas.find((c) => c.tipo === 'normal')?.puerta.anchoCm,
        puertaAccesible:
          config.puertaAccesibleCm ?? t.cabinas.find((c) => c.tipo === 'accesible')?.puerta.anchoCm,
      },
      {
        muroInicio: t.muroInicio,
        muroFin: t.muroFin,
        accesible: llevaAccesible,
        profundidadCm: config.profundidadCm,
        anchoAccesibleMinCm: anchoAccesibleDe(config),
        // el cuarto PMR, o la cabina accesible de una "variación panel", no
        // negocian su ancho tampoco al volver a modular
        cuartoPmrCm: pedidoDeModulacion(t, config, llevaAccesible).cuartoCm,
        cuartoComeMuro: pedidoDeModulacion(t, config, llevaAccesible).cuartoComeMuro,
        mingitorios: cuantos,
        anchoOrinalCm: config.anchoOrinalCm,
        anchosOrinalCm: anchos,
        cierreMingitorio: !t.muroFin && cuantos > 0,
        pais: proyecto.paisFabricacion,
      },
    )
    if (!r) return
    // la medida escrita manda, igual que la del cubículo: si la tira se pasa,
    // se aplica y el plano lo avisa en rojo
    setBloqueo(null)
    setConfig({ anchosOrinalCm: anchos })
    setArea({
      tramos: area.tramos.map((x) =>
        x.id === tramoId
          ? conEspejo(x, { cabinas: r.cabinas, pilastras: r.pilastras, canaletaCm: r.canaletaCm, ajusteCm: r.ajusteCm, ajuste: r.ajuste, mensaje: r.mensaje, avisoAccesible: r.avisoAccesible })
          : x,
      ),
    })
  }

  /**
   * Escribir el centro de carga de una cabina.
   *
   * Se guarda en el tramo, no en la configuración: es una medida del PISO de
   * esta área y cada tramo tiene el suyo. En blanco vuelve a no saberse dónde
   * está la descarga y el inodoro se dibuja centrado, como siempre.
   */
  function onCentro(tramoId: string, indice: number, texto: string) {
    const t = area.tramos.find((x) => x.id === tramoId)
    if (!t) return
    const limpio = texto.trim().replace(',', '.')
    const n = Number(limpio)
    const valor = limpio === '' || !Number.isFinite(n) || n <= 0 ? null : n
    const centros = t.cabinas.map((_, i) => (i === indice ? valor : (t.centrosCm?.[i] ?? null)))
    setArea({
      tramos: area.tramos.map((x) => (x.id === tramoId ? { ...x, centrosCm: centros } : x)),
    })
  }

  /**
   * Acomodar las piezas alrededor de las descargas.
   *
   * Va DIRECTO al tramo, sin pasar por el espejo: la modulación por centros
   * trabaja frontera por frontera sobre la tira tal como se ve, así que no hay
   * forma canónica que armar. Las pilastras que eligió quedan clavadas para que
   * un reparto posterior no las vuelva a emparejar.
   *
   * Acá el claro NO manda, al revés que en el resto de la app. La descarga es
   * un agujero que ya está hecho en el piso: si persiguiéndola las piezas se
   * pasan del claro, lo que hay que ver es cuánto y dónde, no quedarse con el
   * plano viejo. Así que se aplica igual y la tira queda marcada en rojo con
   * los centímetros que se pasa, que es con lo que se decide si se mueve una
   * descarga, se corrige el claro o se achica una puerta.
   */
  function modularDesdeCentros(tramoId: string) {
    const t = area.tramos.find((x) => x.id === tramoId)
    if (!t) return
    const r = tramoDesdeCentros(t, config, proyecto.paisFabricacion)
    if (!r) return
    setBloqueo(null)
    // El ancho de cada orinal no es una pieza de la tira sino un dato del área:
    // se guarda acá para que una modulación posterior no se los vuelva a repartir.
    if (r.anchosOrinal) setConfig({ anchosOrinalCm: r.anchosOrinal })
    const fijas = Array.from(new Set([...(t.pilastrasFijas ?? []), ...r.fijas]))
    setArea({
      tramos: area.tramos.map((x) =>
        x.id === tramoId
          ? {
              ...x,
              cabinas: r.cabinas,
              pilastras: r.pilastras,
              pilastrasFijas: fijas,
              canaletaCm: r.ajuste === 'canaleta' ? Math.max(0, r.diferencia) : 0,
              ajuste: r.ajuste,
              mensaje: r.mensaje,
            }
          : x,
      ),
    })
  }

  /**
   * Con qué se refuerza una pilastra de punta grande.
   *
   * Solo se guarda lo que el vendedor ELIGE: sin nada guardado sale la
   * costilla, que es lo que manda la regla. Va directo al tramo, sin volver a
   * modular: el refuerzo no cambia el reparto del claro.
   */
  function onSoporte(tramoId: string, frontera: number, tipo: Soporte) {
    const t = area.tramos.find((x) => x.id === tramoId)
    if (!t) return
    const soportes = Array.from(
      { length: t.cabinas.length + 1 },
      (_, k) => (k === frontera ? tipo : (t.soportes?.[k] ?? null)),
    )
    setArea({ tramos: area.tramos.map((x) => (x.id === tramoId ? { ...x, soportes } : x)) })
  }

  function onPilastra(tramoId: string, indice: number, anchoCm: number) {
    onPilastras(tramoId, [{ indice, anchoCm }])
  }

  /**
   * Mover VARIAS pilastras de una sola vez.
   *
   * De a una no sirve cuando hay que cambiar dos: cada llamada vuelve a modular
   * la tira y la segunda deshace lo que hizo la primera. Escribir el ancho de
   * una cabina necesita justamente eso, porque la cabina se arma con las
   * pilastras de los dos lados.
   */
  function onPilastras(tramoId: string, cambios: { indice: number; anchoCm: number }[]) {
    const t = area.tramos.find((x) => x.id === tramoId)
    if (!t || t.cabinas.length === 0 || cambios.length === 0) return
    const ultimo = cambios[cambios.length - 1]
    const indice = ultimo.indice
    const anchoCm = ultimo.anchoCm
    const nuevo = new Map(cambios.map((c) => [c.indice, c.anchoCm]))
    // El portón de la regla: una pilastra CENTRAL no baja de 24 cm. Los menús y
    // los arrastres ya solo ofrecen lo permitido, pero el filtro vive acá para
    // que ningún camino nuevo se la salte sin darse cuenta.
    for (const c of cambios) {
      const permitidas = anchosPilastraEn(
        c.indice === 0 || c.indice === t.cabinas.length,
        config.modelo,
        t.pilastras?.[c.indice],
      )
      if (!permitidas.includes(c.anchoCm)) return
    }

    // Las medidas las decide el cliente, así que lo que ya eligió se queda:
    // estas pilastras se suman a la lista y solo se reacomodan las que no tocó.
    // Sin esto, elegir la segunda deshacía la primera y salían emparejadas.
    const elegidas = [...new Set([...(t.pilastrasFijas ?? []), ...nuevo.keys()])].sort((a, b) => a - b)
    const clavadas = Array.from({ length: t.cabinas.length + 1 }, (_, i) =>
      nuevo.has(i) ? nuevo.get(i)! : elegidas.includes(i) ? (t.pilastras?.[i] ?? null) : null,
    )

    // Con un espacio libre en la tira no se vuelve a modular de cero: se
    // reacomoda respetando la pilastra que se movió, y el hueco absorbe la
    // diferencia de largo.
    if (t.cabinas.some(esEspacioLibre)) {
      repartirConLibre(t, t.cabinas, clavadas, elegidas)
      return
    }

    // Antes de volver a repartir la tira entera se prueba lo que espera
    // cualquiera al arrastrar: que la diferencia la absorba UNA vecina y el
    // resto quede donde estaba. Solo si ninguna puede, se vuelve a buscar.
    if (cambios.length === 1) {
      const local = compensarPilastra(t, config, indice, anchoCm, elegidas.filter((k) => k !== indice))
      if (local) {
        // Va directo, sin pasar por el espejo: `compensarPilastra` trabajó
        // sobre el tramo TAL COMO SE VE y devuelve las piezas en ese mismo
        // orden. Son las mismas de antes con dos medidas cambiadas, así que no
        // hay nada que dar vuelta.
        setArea({
          tramos: area.tramos.map((x) =>
            x.id !== tramoId
              ? x
              : { ...x, cabinas: local.cabinas, pilastras: local.pilastras, pilastrasFijas: elegidas },
          ),
        })
        return
      }
    }
    const r = remodularTira(t, config, llevaAccesible, indice, anchoCm, clavadas, proyecto.paisFabricacion)
    if (!r) return

    // La medida escrita MANDA, aunque la tira termine pasándose del claro.
    //
    // Antes acá se bloqueaba: el plano no cambiaba y el aviso decía que el
    // claro mandaba. Pero el claro es un número que se escribe de memoria al
    // arrancar el área, y la medida del cubículo sale del plano del arquitecto
    // o de lo que pidió el cliente — esa es la que vale (Dayanna, 18-nov-2026:
    // *"si escribo 190 de claro y quiero 2 cubículos que pueda modificar la
    // anchura de los cubículos desde arriba y sí use esa medida aunque al final
    // se pase de los 190"*). Se aplica y la tira queda marcada en rojo con
    // cuántos centímetros se pasó, que es el dato con el que se corrige el
    // claro o se achica una pieza.
    setBloqueo(null)
    setArea({
      tramos: area.tramos.map((x) =>
        x.id === tramoId
          ? conEspejo(x, { cabinas: r.cabinas, pilastras: r.pilastras, canaletaCm: r.canaletaCm, ajusteCm: r.ajusteCm, ajuste: r.ajuste, mensaje: r.mensaje, avisoAccesible: r.avisoAccesible, pilastrasFijas: elegidas })
          : x,
      ),
    })
  }

  /** cuántas pilastras eligió el cliente a mano, para poder soltarlas */
  const pilastrasElegidas = area.tramos.reduce((n, t) => n + (t.pilastrasFijas?.length ?? 0), 0)

  /** Suelta las pilastras elegidas a mano para que el buscador vuelva a mandar. */
  function soltarPilastras() {
    setBloqueo(null)
    setArea({ tramos: area.tramos.map((x) => ({ ...x, pilastrasFijas: undefined })) })
  }

  /**
   * Voltea el área como en un espejo: la última cabina pasa a ser la primera,
   * las puertas cambian de mano y los muros se intercambian. Es lo que hace
   * falta cuando el mismo baño va a la izquierda en un piso y a la derecha en
   * otro, o cuando la cabina accesible tiene que quedar del otro lado.
   *
   * No re-modula: las piezas son las mismas, solo cambian de orden. Así no se
   * pierde ningún ajuste hecho a mano sobre el plano.
   */
  function invertirArea() {
    setArea({
      tramos: area.tramos.map((t) => ({ ...invertirTramo(t), espejo: !t.espejo })),
    })
    const espejo = tipologiaEspejo(config.tipologia)
    if (espejo !== config.tipologia) setConfig({ tipologia: espejo })
  }

  /**
   * Se pasa a otra área. Cada área tiene SU configuración y SU modulación, así
   * que al cambiarla cambian el dibujo y todos los pasos: un proyecto no tiene
   * una sola modulación, tiene varias y distintas.
   *
   * Si el área ya está modulada se abre directo en el plano; si está en blanco,
   * en las medidas, que es lo que le falta.
   */
  function irAlArea(i: number) {
    if (i < 0 || i >= proyecto.areas.length || i === activa) return
    setActiva(i)
    setSeleccion(null)
    setBorrarArea(null)
    const destino = proyecto.areas[i]
    if (destino.tramos.length > 0) setPaso(7)
    else if (paso >= 7) setPaso(PASO_TIPOLOGIA)
  }

  /**
   * Un área más, para modularla distinta. Hereda el producto de la que está
   * abierta —línea, modelo, color, herrajes, alturas— porque en un proyecto es
   * el mismo, y arranca SIN modulación.
   *
   * Cae en TIPOLOGÍA, no en Medidas: lo primero que cambia de un baño a otro es
   * el layout, y de ahí sigue sola al claro y a las cabinas.
   */
  function areaNueva() {
    const i = proyecto.areas.length
    const nueva: Area = {
      id: nuevoId('area'),
      nombre: `Área ${i + 1}`,
      piso: area.piso,
      config: { ...config },
      tramos: [],
    }
    setProyecto((p) => ({ ...p, areas: [...p.areas, nueva] }))
    setActiva(i)
    setSeleccion(null)
    setBorrarArea(null)
    setPaso(PASO_TIPOLOGIA)
  }

  /** Saca un área del proyecto. La última que queda no se puede sacar. */
  function quitarArea(i: number) {
    if (proyecto.areas.length <= 1) return
    setProyecto((p) => ({ ...p, areas: p.areas.filter((_, k) => k !== i) }))
    setActiva((n) => (n > i ? n - 1 : Math.min(n, proyecto.areas.length - 2)))
    setSeleccion(null)
    setBorrarArea(null)
  }

  /**
   * Repite el plano de un área en otras. Se copian las piezas tal como quedaron
   * —incluidas las ediciones hechas a mano— y cada copia estrena identificadores
   * para que después se puedan editar por separado sin arrastrarse entre sí.
   */
  function duplicarArea(filas: { nombre: string; piso: string }[]) {
    const copiasNuevas: Area[] = filas.map((fila) => ({
      id: nuevoId('area'),
      nombre: fila.nombre.trim(),
      piso: fila.piso.trim(),
      config: { ...area.config },
      tramos: area.tramos.map((t) => ({
        ...t,
        id: nuevoId('tramo'),
        pilastras: t.pilastras ? [...t.pilastras] : undefined,
        cabinas: t.cabinas.map((c) => ({
          ...c,
          id: nuevoId('cab'),
          puerta: { ...c.puerta },
          panel: { ...c.panel },
        })),
      })),
    }))
    setProyecto((p) => ({ ...p, areas: [...p.areas, ...copiasNuevas] }))
    setVerDuplicar(false)
  }


  // ---------- cotización ----------
  // los precios salen ya en la moneda elegida: la tabla de tarifas tiene
  // columnas en dólares y en colones, y los modelos usdOnly convierten con el TC
  // se arma POR ÁREA y después se aplana: la cotización muestra qué le toca a
  // cada baño, y el total es el mismo porque son los mismos renglones
  /**
   * Los módulos del pedido: las cabinas de TODAS las áreas. En México los
   * Especiales y la Fórmica cambian de precio a partir de 10, y el corte se
   * mira sobre el proyecto entero, no área por área.
   */
  const modulosDelProyecto = useMemo(
    () => proyecto.areas.reduce((n, a) => n + a.tramos.reduce((m, t) => m + t.cabinas.length, 0), 0),
    [proyecto.areas],
  )

  const renglonesPorArea = useMemo(
    () =>
      proyecto.areas.map((a) => ({
        nombre: a.nombre,
        renglones: bom(a.tramos, a.config, {
          moneda, tipoCambio: TC, tarifas: tarifas?.tabla, pais: proyecto.paisFabricacion,
          modulos: modulosDelProyecto,
        }),
      })),
    [proyecto.areas, proyecto.paisFabricacion, moneda, tarifas, modulosDelProyecto],
  )
  /**
   * Las piezas extra se cobran con la misma tarifa, tier y moneda que el resto
   * del proyecto. El tier sale del área uno: es el color del proyecto.
   */
  const opcionesExtra = useMemo(() => {
    const cfg = proyecto.areas[0]?.config
    return {
      modeloCodigo: cfg?.modelo ?? 'ESTANDAR',
      tier: tierDeColor(cfg?.color ?? '', proyecto.paisFabricacion, cfg?.linea, cfg?.acabado),
      moneda,
      tipoCambio: TC,
      tarifas: tarifas?.tabla,
      modulos: modulosDelProyecto,
    }
  }, [proyecto.areas, proyecto.paisFabricacion, moneda, tarifas, modulosDelProyecto])

  const renglonesExtra = useMemo(
    () => renglonesDeExtras(proyecto.extras ?? [], opcionesExtra),
    [proyecto.extras, opcionesExtra],
  )

  /**
   * Los extras viajan como un "área" más, la última. Así entran solos en el
   * total, en el cuadro de piezas y en el PDF, sin repetir la cuenta en cada
   * lugar.
   */
  const bloquesCotizacion = useMemo(
    () => (renglonesExtra.length > 0
      ? [...renglonesPorArea, { nombre: 'Piezas extra', renglones: renglonesExtra }]
      : renglonesPorArea),
    [renglonesPorArea, renglonesExtra],
  )

  const renglones = useMemo(() => bloquesCotizacion.flatMap((a) => a.renglones), [bloquesCotizacion])

  function agregarExtra() {
    setProyecto({
      ...proyecto,
      extras: [...(proyecto.extras ?? []), { tipo: 'puerta', cantidad: 1, anchoCm: 60, altoCm: 150 }],
    })
  }

  function cambiarExtra(i: number, cambio: Partial<Extra>) {
    const lista = [...(proyecto.extras ?? [])]
    if (!lista[i]) return
    const nuevo = { ...lista[i], ...cambio }
    // al cambiar de tipo se limpia lo que ya no aplica, para no arrastrar un
    // código de herraje en una puerta ni medidas en un grabado
    if (cambio.tipo && cambio.tipo !== lista[i].tipo) {
      const porM2 = esPorM2(cambio.tipo)
      nuevo.codigo = porM2 ? undefined : ''
      nuevo.descripcion = undefined
      nuevo.anchoCm = porM2 ? 60 : undefined
      nuevo.altoCm = porM2 ? 150 : undefined
      nuevo.precioUnit = undefined
    }
    // al elegir un artículo del catálogo se trae su descripción
    if (cambio.codigo !== undefined) {
      const art = articuloDe(nuevo.tipo, cambio.codigo)
      if (art) nuevo.descripcion = art.descripcion
    }
    lista[i] = nuevo
    setProyecto({ ...proyecto, extras: lista })
  }

  function quitarExtra(i: number) {
    setProyecto({ ...proyecto, extras: (proyecto.extras ?? []).filter((_, k) => k !== i) })
  }

  /**
   * El IVA es del distribuidor de la COTIZACION, no de quien la escribe.
   *
   * Un vendedor o un admin cotizan para varios distribuidores y cada uno
   * factura con el suyo: tomandolo del usuario, una cotizacion para LATAM
   * salia con el 13 % de Costa Rica de quien la estaba escribiendo.
   *
   * En blanco manda el de su region (LATAM factura sin IVA). Si el proyecto
   * todavia no tiene distribuidor elegido, va el de la cuenta.
   */
  // De la lista de fichas si está, y si no de la sesión: un distribuidor con
  // dos empresas puede no ver la ficha de la segunda, y entonces el respaldo
  // no puede ser el descuento de la primera.
  const mioPorNombre = (nombre?: string | null) =>
    misDistribuidores.find((d) => d.nombre === nombre)
  const descuentoDelDistribuidor = (nombre?: string | null) =>
    descuentoDeDistribuidor(
      distribuidores.find((x) => x.nombre === nombre),
      mioPorNombre(nombre)?.descuento ?? usuario?.descuento ?? 0,
    )
  const ivaDelDistribuidor = (nombre?: string | null) =>
    ivaDeDistribuidor(
      distribuidores.find((x) => x.nombre === nombre),
      mioPorNombre(nombre)?.iva ?? usuario?.ivaPorcentaje ?? IVA_CR,
    )
  const ivaPorcentaje = ivaDelDistribuidor(proyecto.distribuidor)

  /**
   * Los descuentos en cascada. El primero es el de la ficha del distribuidor
   * —no se edita acá, sale de su cuenta— y detrás van los que se agreguen a
   * mano, en orden. Ver `totalesDe`.
   */
  const descuentos = useMemo<Descuento[]>(() => {
    const dist = descuentoDelDistribuidor(proyecto.distribuidor)
    const propios = proyecto.descuentos ?? []
    return dist > 0
      ? [{ origen: 'distribuidor' as const, etiqueta: 'Descuento distribuidor', pct: dist }, ...propios]
      : propios
  }, [usuario?.descuento, proyecto.descuentos, proyecto.distribuidor, distribuidores])

  // La pantalla muestra lo que paga el DISTRIBUIDOR, que es su hoja: su
  // descuento de ficha y los extras que pone Modumex. Los que pone él salen de
  // su margen y solo bajan el precio del cliente.
  const totales = useMemo(
    () => totalesDe(renglones, descuentosDelDistribuidor(descuentos), ivaPorcentaje),
    [renglones, descuentos, ivaPorcentaje],
  )
  const neto = totales.neto
  const descuento = totales.descuento
  const gravable = totales.gravable
  void gravable
  const iva = totales.iva
  const total = totales.total
  const piezasDelPedido = useMemo(() => resumenDePiezas(renglones), [renglones])

  function agregarDescuento() {
    const propios = proyecto.descuentos ?? []
    setProyecto({
      ...proyecto,
      descuentos: [
        ...propios,
        { origen: 'manual', etiqueta: `Descuento ${propios.length + 1}`, pct: 5, quienLoPone: 'Modumex' },
      ],
    })
  }

  function cambiarDescuento(i: number, cambio: Partial<Descuento>) {
    const propios = [...(proyecto.descuentos ?? [])]
    if (!propios[i]) return
    propios[i] = { ...propios[i], ...cambio }
    setProyecto({ ...proyecto, descuentos: propios })
  }

  function quitarDescuento(i: number) {
    const propios = (proyecto.descuentos ?? []).filter((_, k) => k !== i)
    setProyecto({ ...proyecto, descuentos: propios })
  }
  // el peso mexicano y el dólar comparten el signo, así que el de México se
  // escribe MX$ para que nadie confunda una cotización con la otra
  const simbolo = moneda === 'CRC' ? '₡' : moneda === 'MXN' ? 'MX$' : '$'

  const money = (v: number) =>
    `${simbolo}${v.toLocaleString('es-CR', { maximumFractionDigits: moneda === 'CRC' ? 0 : 2 })}`


  const proyectoConAutor = { ...proyecto, creadoPor: usuario?.nombre ?? '' }

  /**
   * Baja el plano. Si algo falla al armarlo o al escribirlo hay que DECIRLO: sin
   * esto el error se perdía y quedaba un archivo a medias que no abría.
   */
  async function bajarPDF() {
    try {
      // la foto del modelo para la portada; si no hay render de ese color el
      // plano sale igual, sin foto
      const render = await renderDePortada(proyectoConAutor)
      const doc = generarPDF(proyectoConAutor, undefined, render)
      const bytes = new Uint8Array(doc.output('arraybuffer'))
      if (bytes.length < 1000) throw new Error(`el PDF salió vacío (${bytes.length} bytes)`)
      const ruta = await guardarArchivo(nombreArchivoPDF(proyecto), bytes, 'application/pdf', FILTRO_PDF)
      setGuardado(ruta ? `Plano guardado en ${ruta}` : null)
    } catch (e) {
      setGuardado(null)
      setBloqueo(`No se pudo guardar el plano: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  /**
   * Autoriza la cotización de un proyecto guardado y la manda a Odoo.
   *
   * Congela lo que se autoriza: abre el proyecto, arma las piezas con su precio,
   * las guarda como cotización y recién entonces las manda. Si la plata de las
   * piezas no coincide con la de la cotización de pantalla, frena.
   */
  async function autorizarProyecto(p: { proyectoId: number; codigo: string; distribuidorId?: number | null }) {
    const abierto = await abrirProyecto(usuario, p.proyectoId)
    if (!abierto.ok || !abierto.dato) return { ok: false, mensaje: abierto.mensaje }
    const suyo = abierto.dato

    /**
     * De qué distribuidor es, para saber su región.
     *
     * Manda el ID de la fila, no el nombre guardado en el proyecto. El nombre
     * es texto libre que quedó congelado el día que se guardó, y la ficha pudo
     * cambiar desde entonces: "DICOMA" se abrió en "DICOMA CR" y "DICOMA
     * LATAM", y entonces buscar por nombre no encontraba nada y hasta los
     * proyectos de Costa Rica quedaban fuera. El nombre queda de respaldo para
     * los proyectos viejos que se guardaron sin dueño.
     */
    const ficha = distribuidores.find((d) => Number(d.distribuidorId) === Number(p.distribuidorId))
      ?? distribuidores.find((d) => d.nombre === suyo.distribuidor)

    const destino = destinoOdoo(ficha, suyo.distribuidor)
    if (!destino.ok) return { ok: false, mensaje: destino.mensaje }
    const moneda: Moneda = destino.moneda
    const precios = { moneda, tipoCambio: TC, tarifas: tarifas?.tabla, pais: suyo.paisFabricacion }

    const { lineas, faltan } = lineasParaOdoo(suyo, precios)
    if (faltan.length) return { ok: false, mensaje: `No se puede mandar: ${faltan.join(' · ')}` }
    if (!lineas.length) return { ok: false, mensaje: 'El proyecto no tiene piezas que cotizar.' }

    // El mismo cálculo que ve el vendedor en la pantalla de cotización, con
    // los extras incluidos: desde que los extras también van a Odoo, los dos
    // lados tienen que contarlos o ninguno.
    const dePantalla = [
      ...suyo.areas.flatMap((a) => bom(a.tramos, a.config, precios)),
      ...renglonesDeExtras(suyo.extras ?? [], opcionesDeExtras(suyo, precios)),
    ]
    const cuadra = cuadran(lineas, dePantalla)
    if (!cuadra.ok) return { ok: false, mensaje: cuadra.mensaje }

    const config = suyo.areas[0]?.config
    const guardada = await guardarCotizacion(usuario, {
      proyectoId: p.proyectoId,
      numero: suyo.numero,
      distribuidorId: Number(ficha?.distribuidorId) || null,
      moneda,
      tipoCambio: TC,
      // por la ficha, no por el nombre: el descuento y el IVA salen de ella, y
      // si el nombre no calza se cobraba el del usuario en vez del del cliente
      descuentoPct: descuentoDeDistribuidor(ficha, usuario?.descuento ?? 0),
      ivaPct: ivaDeDistribuidor(ficha, usuario?.ivaPorcentaje ?? IVA_CR),
      pais: suyo.paisFabricacion,
      modelo: config?.modelo ?? '',
      tier: tierDeColor(config?.color ?? '', suyo.paisFabricacion, config?.linea, config?.acabado),
    }, lineas)
    if (!guardada.ok || !guardada.dato) return { ok: false, mensaje: guardada.mensaje }

    const enviada = await autorizarEnOdoo(usuario, guardada.dato.cotizacionId, lineas)
    return { ok: enviada.ok, mensaje: enviada.mensaje }
  }

  async function rechazarProyecto(cotizacionId: number, motivo: string) {
    const r = await rechazarCotizacion(usuario, cotizacionId, motivo)
    return { ok: r.ok, mensaje: r.mensaje }
  }

  async function bajarCSV() {
    const bytes = csvABytes(generarCSV(proyectoConAutor))
    const ruta = await guardarArchivo(nombreArchivoCSV(proyecto), bytes, 'text/csv;charset=utf-8', FILTRO_CSV)
    setGuardado(ruta ? `Orden de compra guardada en ${ruta}` : null)
  }

  async function bajarSyclick() {
    const bytes = generarSyclick(proyectoConAutor, proyecto.paisFabricacion)
    const ruta = await guardarArchivo(nombreArchivoSyclick(proyecto), bytes, TIPO_XLSX, FILTRO_XLSX)
    setGuardado(ruta ? `Excel de Syclick guardado en ${ruta}` : null)
  }

  /**
   * La cotización en PDF. Son dos hojas distintas:
   *
   *   · distribuidor → con TODOS los descuentos, incluido el de su ficha. Es lo
   *     que él paga.
   *   · cliente      → sin el de la ficha. Es lo que él vende, y el descuento
   *     con el que compra no tiene por qué verlo su cliente.
   */
  /** los mismos datos para las dos salidas: el PDF y el Excel no se separan */
  function datosDeCotizacion(para: 'distribuidor' | 'cliente') {
    return {
      renglones,
      porArea: bloquesCotizacion,
      moneda,
      descuentos,
      para,
      ivaPct: ivaPorcentaje,
      vendedor: usuario?.nombre ?? '',
      // el logo sale de la ficha del distribuidor del proyecto
      logoDistribuidor: distribuidores.find((x) => x.nombre === proyectoConAutor.distribuidor)?.logo ?? null,
    }
  }

  /**
   * La misma cotización, en Excel. Mismo formato que el PDF y los mismos
   * números —salen de las mismas funciones—, pero la plata va como número y se
   * puede seguir trabajando sobre ella.
   */
  async function bajarCotizacionExcel(para: 'distribuidor' | 'cliente') {
    try {
      const bytes = generarCotizacionXlsx(proyectoConAutor, datosDeCotizacion(para))
      const ruta = await guardarArchivo(
        nombreArchivoCotizacionXlsx(proyecto, undefined, para), bytes, TIPO_XLSX, FILTRO_XLSX,
      )
      setGuardado(ruta ? `Excel de la cotización del ${para} guardado en ${ruta}` : null)
    } catch (e) {
      setGuardado(null)
      setBloqueo(`No se pudo guardar el Excel de la cotización: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  async function bajarCotizacion(para: 'distribuidor' | 'cliente') {
    try {
      const doc = generarCotizacionPDF(proyectoConAutor, datosDeCotizacion(para))
      const bytes = new Uint8Array(doc.output('arraybuffer'))
      if (bytes.length < 1000) throw new Error(`el PDF salió vacío (${bytes.length} bytes)`)
      const ruta = await guardarArchivo(
        nombreArchivoCotizacion(proyecto, undefined, para), bytes, 'application/pdf', FILTRO_PDF,
      )
      setGuardado(ruta ? `Cotización del ${para} guardada en ${ruta}` : null)
    } catch (e) {
      setGuardado(null)
      setBloqueo(`No se pudo guardar la cotización: ${e instanceof Error ? e.message : String(e)}`)
    }
  }


  // Tapa toda la aplicación mientras se instala una versión nueva. Va antes del
  // login para que también bloquee esa pantalla.
  const capaActualizacion = actualizando ? (
    <div className="capa-actualizacion" role="alertdialog" aria-modal="true" aria-labelledby="actualizando-titulo">
      <div className="tarjeta">
        <h2 id="actualizando-titulo">
          {actualizando.fase === 'descargando' ? 'Descargando la actualización' : 'Instalando la actualización'}
        </h2>
        <p className="version">Versión {actualizando.version}</p>
        {actualizando.fase === 'descargando' ? (
          <>
            <div className={`barra${actualizando.porcentaje === null ? ' indefinida' : ''}`}>
              <i style={actualizando.porcentaje === null ? undefined : { width: `${actualizando.porcentaje}%` }} />
            </div>
            <p className="avance">
              {actualizando.porcentaje === null ? 'Preparando…' : `${actualizando.porcentaje}%`}
            </p>
          </>
        ) : (
          <div className="barra indefinida">
            <i />
          </div>
        )}
        <p className="nota">
          No cierres la aplicación. Se va a reiniciar sola cuando termine.
        </p>
      </div>
    </div>
  ) : null

  if (!usuario)
    return (
      <>
        {capaActualizacion}
        <Login onEntrar={setUsuario} />
      </>
    )

  const cabinasTotal = area.tramos.reduce((s, t) => s + t.cabinas.length, 0)


  const pasosVisibles = PASOS
  /**
   * La cotización es el último paso SIEMPRE. Antes México se quedaba en el 7:
   * no tenía lista de precios y se llevaba plano y orden de compra sin precio.
   * Desde que llegó la lista de la planta de México las dos plantas cotizan.
   */
  const ultimoPaso = 8
  const puedePasar = (n: number) => n <= 6 || area.tramos.length > 0

  return (
    <div className="app" data-tema={tema === 'claro' ? 'claro' : undefined}>
      {capaActualizacion}
      {/*
        Dos filas fijas y no un salto de línea cuando no cabe: arriba quién sos y
        en qué estás, abajo a dónde podés ir. Con ocho botones en una sola fila,
        la barra se veía apretada y el orden no se leía.
      */}
      <header className="topbar">
        <div className="brand">
          <b>Constructor de Planos</b>
          <span title="Versión que estás usando">Modumex · v{version}</span>
        </div>
        <span className="chip">Plano N° {proyecto.numero}</span>
        <span className="chip" title="El área en la que estás trabajando">
          {area.nombre || `Área ${activa + 1}`}
          {proyecto.areas.length > 1 ? ` · ${activa + 1} de ${proyecto.areas.length}` : ''}
        </span>
        <span className="chip">{usuario.nombre} · {usuario.rol}</span>
        {avisoActualizacion && <span className="chip" title={avisoActualizacion}>{avisoActualizacion}</span>}
        <div className="sep" />
        <button
          className="btn plano chico"
          onClick={buscarActualizacionAhora}
          disabled={buscandoActualizacion}
          title="Comprobar si hay una versión más nueva publicada"
        >
          {buscandoActualizacion ? 'Buscando…' : 'Actualizar app'}
        </button>
        <button
          className="btn plano chico"
          onClick={() => setTema((t) => (t === 'claro' ? 'oscuro' : 'claro'))}
          title={tema === 'claro' ? 'Pasar a tema oscuro' : 'Pasar a tema claro'}
          aria-label={tema === 'claro' ? 'Pasar a tema oscuro' : 'Pasar a tema claro'}
        >
          {tema === 'claro' ? '🌙' : '☀'}
        </button>
        <button className="btn plano chico" onClick={() => setUsuario(null)}>Salir</button>
      </header>

      <nav className="barra-nav">
        <button className="btn plano chico" onClick={() => setVerProyectos(true)}>Proyectos</button>
        {puedeDistribuidores(usuario) && (
          <button className="btn plano chico" onClick={() => { void recargarDistribuidores(); setVerDistribuidores(true) }}>Distribuidores</button>
        )}
        {puedeCatalogos(usuario) && (
          <>
            <button className="btn plano chico" onClick={() => setVerAlturas(true)}>Alturas</button>
            <button className="btn plano chico" onClick={() => setVerTarifas(true)}>Precios</button>
          </>
        )}
        {puedePiezas(usuario) && (
          <button className="btn plano chico" onClick={() => setVerPiezas(true)}>Piezas</button>
        )}
        {puedeUsuarios(usuario) && (
          <button className="btn plano chico" onClick={() => setVerUsuarios(true)}>Usuarios</button>
        )}
        {esAdmin(usuario) && (
          <button className="btn plano chico" onClick={() => setVerSolicitudes(true)}>
            Solicitudes{nSolicitudes > 0 ? ` (${nSolicitudes})` : ''}
          </button>
        )}
      </nav>

      {/*
        Las áreas del proyecto. Están acá, fuera del paso, porque un proyecto no
        tiene una sola modulación: tiene varias y distintas, y hay que poder
        pasar de una a otra en cualquier momento para ver o cambiar su dibujo.
      */}
      <nav className="barra-areas">
        <span className="rotulo">Áreas</span>
        {proyecto.areas.map((a, i) => {
          const modulada = a.tramos.reduce((n, t) => n + t.cabinas.length, 0)
          return (
            <span key={a.id} className={`tab-area${i === activa ? ' on' : ''}`}>
              <button
                type="button"
                onClick={() => irAlArea(i)}
                title={modulada > 0 ? `${modulada} cabinas moduladas` : 'Todavía sin modular'}
              >
                {a.nombre || `Área ${i + 1}`}
                <b>{modulada > 0 ? modulada : '—'}</b>
              </button>
              {proyecto.areas.length > 1 && (
                borrarArea === i ? (
                  <>
                    <button type="button" className="si" onClick={() => quitarArea(i)} title="Sí, sacarla del proyecto">Borrar</button>
                    <button type="button" onClick={() => setBorrarArea(null)} title="Dejarla">✕</button>
                  </>
                ) : (
                  <button type="button" onClick={() => setBorrarArea(i)} title="Sacar esta área del proyecto">✕</button>
                )
              )}
            </span>
          )
        })}
        <button className="btn plano chico" onClick={areaNueva} title="Otra área, con el mismo producto y su propia modulación">
          + Área nueva
        </button>
        <div className="sep" />
      </nav>


      {verProyectos && (
        <Proyectos
          usuario={usuario}
          proyecto={proyecto}
          revisionActual={revisionGuardada?.revision ?? null}
          hayCambios={hayCambiosSinGuardar}
          onGuardar={guardarAhora}
          onAbrir={(p, revision) => {
            setProyecto(p)
            // lo que se abre YA está guardado con esa letra: desde acá, la
            // siguiente nace solo si se edita algo
            setRevisionGuardada({ revision, huella: huellaDe(p), numero: p.numero })
            setAvisoProyecto(null)
            // el proyecto que llega trae sus propias áreas y su plano ya armado:
            // se vuelve al área uno y al paso del plano, no al principio
            setActiva(0)
            setSeleccion(null)
            setPaso(7)
          }}
          onCambiarNumero={(numero) => setProyecto({ ...proyecto, numero })}
          onAutorizar={autorizarProyecto}
          onRechazar={rechazarProyecto}
          onCerrar={() => setVerProyectos(false)}
        />
      )}

      {verDuplicar && (
        <DuplicarArea base={area} onCrear={duplicarArea} onCerrar={() => setVerDuplicar(false)} />
      )}

      {verDistribuidores && puedeDistribuidores(usuario) && (
        <Distribuidores
          usuario={usuario}
          lista={distribuidores}
          onLista={setDistribuidores}
          onCerrar={() => { setVerDistribuidores(false); void recargarDistribuidores() }}
        />
      )}

      {verAlturas && puedeCatalogos(usuario) && (
        <EditorAlturas
          usuario={usuario}
          tabla={alturasTabla}
          deLaNube={alturasNube}
          onCambio={setAlturasTabla}
          onCerrar={() => setVerAlturas(false)}
        />
      )}

      {verPiezas && puedePiezas(usuario) && (
        <EditorPiezas
          usuario={usuario}
          lista={piezasLista}
          deLaNube={piezasNube}
          onCambio={setPiezasLista}
          onCerrar={() => setVerPiezas(false)}
        />
      )}

      {verUsuarios && puedeUsuarios(usuario) && (
        <Usuarios usuario={usuario} onCerrar={() => setVerUsuarios(false)} />
      )}

      {verSolicitudes && esAdmin(usuario) && (
        <Solicitudes
          usuario={usuario}
          distribuidores={distribuidores}
          onResuelta={() => void contarSolicitudes(usuario).then(setNSolicitudes)}
          onCerrar={() => setVerSolicitudes(false)}
        />
      )}

      {verTarifas && puedeCatalogos(usuario) && (
        <EditorTarifas
          usuario={usuario}
          tabla={tarifas?.tabla ?? TARIFAS_RESPALDO}
          onCambio={(t) =>
            setTarifas({ tabla: t, filas: tarifas?.filas ?? 0, deLaNube: tarifas?.deLaNube ?? false })
          }
          onRecargar={recargarTarifas}
          onCerrar={() => setVerTarifas(false)}
        />
      )}

      <div className="main">
        <nav className="pasos">
          <h4>Configuración</h4>
          {pasosVisibles.map((p) => (
            <button
              key={p.n}
              className={`paso ${paso === p.n ? 'activo' : ''} ${paso > p.n ? 'listo' : ''}`}
              onClick={() => {
                // lo mismo que el botón Siguiente: primero los datos del proyecto
                if (p.n > 1 && faltanDatos.length > 0) {
                  setAvisoDatos(true)
                  setPaso(1)
                  return
                }
                setPaso(p.n)
              }}
              disabled={!puedePasar(p.n)}
              type="button"
            >
              <span className="bolita">{paso > p.n ? '✓' : p.n}</span>
              <span className="txt">
                <b>{p.titulo}</b>
                <small>{p.nota}</small>
              </span>
            </button>
          ))}
        </nav>

        <div className="centro">
          {paso === 7 ? (
            <>
              <div className="herramientas">
                <button className="btn chico" onClick={() => remodular()}>Volver a modular</button>
                <button className="btn chico" onClick={invertirArea} title="Voltea el área como en un espejo">⇄ Invertir</button>
                {puertasDelArea > 1 && (
                  <>
                    <div className="div" />
                    <span className="chip">Todas las puertas</span>
                    <button
                      className="btn chico"
                      onClick={() => todasLasPuertas({ mano: 'izq' })}
                      title={`Pone la bisagra a la izquierda en las ${puertasDelArea} puertas del área`}
                    >
                      Bisagra ←
                    </button>
                    <button
                      className="btn chico"
                      onClick={() => todasLasPuertas({ mano: 'der' })}
                      title={`Pone la bisagra a la derecha en las ${puertasDelArea} puertas del área`}
                    >
                      Bisagra →
                    </button>
                    <button
                      className="btn chico"
                      onClick={() => todasLasPuertas({ apertura: 'adentro' })}
                      title={`Todas abren hacia adentro. Ojo: la hoja solo cabe dentro de la cabina con panel de ${PANEL_MIN_ADENTRO_CM} cm o más`}
                    >
                      Abren adentro
                    </button>
                    <button
                      className="btn chico"
                      onClick={() => todasLasPuertas({ apertura: 'afuera' })}
                      title="Todas abren hacia el pasillo"
                    >
                      Abren afuera
                    </button>
                  </>
                )}
                <div className="div" />
                <label className="toggle">
                  <input type="checkbox" checked={unidad === 'in'} onChange={(e) => setUnidad(e.target.checked ? 'in' : 'cm')} />
                  Pulgadas
                </label>
                <label className="toggle">
                  <input type="checkbox" checked={verCotas} onChange={(e) => setVerCotas(e.target.checked)} />
                  Cotas
                </label>
                <label className="toggle">
                  <input type="checkbox" checked={verInodoros} onChange={(e) => setVerInodoros(e.target.checked)} />
                  Sanitarios
                </label>
                <label className="toggle" title="La plomería ya está en el piso: las descargas mandan y las piezas se acomodan alrededor">
                  <input
                    type="checkbox"
                    checked={config.usaCentrosCarga === true}
                    onChange={(e) => setConfig({ usaCentrosCarga: e.target.checked })}
                  />
                  Modular con centro de descarga
                </label>
                <div className="div" />
                <button className="btn chico" onClick={() => setVerDuplicar(true)}>Repetir en otras áreas</button>
                <div className="div" />
                <button className="btn chico" onClick={bajarPDF}>Plano en PDF</button>
                <button className="btn chico" onClick={bajarCSV}>CSV para el CIP</button>
                <button className="btn chico" onClick={bajarSyclick}>Excel para Syclick</button>
                <div className="div" />
                <span className="chip on">Tocá cualquier pieza para elegir su medida · o arrastrala</span>
                {pilastrasElegidas > 0 && (
                  <>
                    <div className="div" />
                    <button className="btn chico" onClick={soltarPilastras} title="Vuelve a dejar que el buscador elija las pilastras">
                      ↺ Soltar {pilastrasElegidas} pilastra{pilastrasElegidas === 1 ? '' : 's'}
                    </button>
                  </>
                )}
                <div className="sep" style={{ flex: 1 }} />
              </div>

              <div className="avisos-zona">
                {bloqueo && (
                  <details className="aviso-caja">
                    <summary><b>El claro manda: ese cambio no se aplicó</b></summary>
                    <span>{bloqueo}</span>
                  </details>
                )}

                {tramosConProblema.length > 0 && (
                  <details className={`aviso-caja ${tramosConProblema.some((t) => t.ajuste === 'canaleta') && !tramosConProblema.some((t) => t.ajuste !== 'canaleta') ? 'ok' : ''}`}>
                    <summary>
                      <b>
                        {tramosConProblema.some((t) => t.ajuste === 'falta')
                          ? 'El claro escrito es menor que el que usa esta modulación'
                          : tramosConProblema.some((t) => t.ajuste === 'sobra')
                            ? 'Queda un hueco que la canaleta no rellena'
                            : 'Cierra con canaleta'}
                      </b>
                    </summary>
                    {tramosConProblema.map((t) => (
                      <span key={t.id}>
                        {t.nombre}: {t.mensaje}
                        {/* los dos números, que es lo que se compara: lo que se
                            escribió al abrir el área y lo que miden las piezas */}
                        {t.ajuste === 'falta' &&
                          ` · Claro escrito ${formatear(t.claroCm, unidad)}, armado ${formatear(anchoTotal(t.cabinas), unidad)}`}
                        {(t.pilastrasFijas?.length ?? 0) > 0 &&
                          ` · Entre las ${(t.pilastras?.length ?? 0)} pilastras hay que repartir ${sumaPilastras(t).toFixed(1)} cm`}
                      </span>
                    ))}
                    {tramosConProblema.some((t) => t.ajuste === 'falta') && (
                      <span>
                        Las medidas que escribís mandan sobre el claro: el plano queda armado con
                        ellas y marcado en rojo. Si el claro de verdad es el escrito, achicá una
                        pieza; si no, corregí el claro en el paso del área.
                      </span>
                    )}
                  </details>
                )}

                {planoConOtroCubiculo && (
                  <details className="aviso-caja">
                    <summary><b>{ICONO_MR} El dibujo tiene otro ancho de {CUBICULO_MR.toLowerCase()}</b></summary>
                    <span>
                      El plano está armado con un cubículo de {formatear(anchoCubiculoDibujado, unidad)} y
                      ahora se pide de {formatear(anchoCubiculoPedido, unidad)}. Tocá «Volver a modular»
                      para que el reparto use la medida nueva; el dibujo se rearma y se pierde lo que
                      hayas movido a mano.
                    </span>
                  </details>
                )}

                {avisosAccesible.length > 0 && !planoConOtroCubiculo && (
                  <details className="aviso-caja">
                    <summary><b>{ICONO_MR} El {CUBICULO_MR.toLowerCase()} no llega a su ancho</b></summary>
                    {avisosAccesible.map((t) => (
                      <span key={t.id}>
                        {t.avisoAccesible}
                        {/* Con pilastras clavadas a mano el buscador no las puede achicar para
                            darle ancho al cubículo, así que la salida no es solo el claro. */}
                        {pilastrasElegidas > 0 &&
                          ` O soltá las ${pilastrasElegidas} pilastra${pilastrasElegidas === 1 ? '' : 's'} que elegiste a mano: mientras estén clavadas no se pueden achicar para darle ese ancho.`}
                      </span>
                    ))}
                  </details>
                )}

                {crecioMr > 0 && (
                  <details className="aviso-caja ok">
                    <summary>
                      <b>
                        {ICONO_MR} El {CUBICULO_MR.toLowerCase()} se ensanchó a {formatear(cabinaMr.anchoCm, unidad)}
                      </b>
                    </summary>
                    <span>
                      El rincón del frente necesitaba{' '}
                      <b>{formatear(cabinaMr.anchoCm - frenteMr.puerta - frenteMr.cierre - crecioMr, unidad)}</b>, que no es
                      medida de catálogo, y la pilastra que le sigue es la de{' '}
                      <b>{formatear(frenteMr.pilastra, unidad)}</b>. En vez de partir el rincón en dos piezas se
                      corrió el panel: el cubículo pasó de {formatear(config.anchoAccesibleCm, unidad)} a{' '}
                      {formatear(cabinaMr.anchoCm, unidad)} y esos {formatear(crecioMr, unidad)} salen del resto de la
                      tira —los mingitorios o las cabinas vecinas—.
                    </span>
                    <span>
                      Si preferís que el cubículo no se mueva, elegí la pilastra lateral a mano tocándola
                      en el plano: con una medida pedida el ancho se respeta tal cual.
                    </span>
                  </details>
                )}

                {(lateralCorregida || cierreCorregido) && (
                  <details className="aviso-caja">
                    <summary>
                      <b>
                        {ICONO_MR} {lateralCorregida
                          ? `La pilastra lateral del ${CUBICULO_MR.toLowerCase()} se cambió sola`
                          : `La pilastra de cierre del ${CUBICULO_MR.toLowerCase()} se cambió sola`}
                      </b>
                    </summary>
                    {cierreCorregido && (
                      <span>
                        La de cierre —la del rincón contra el panel— se pidió de {cierrePedido} y el
                        plano va con la de <b>{frenteMr.cierre}</b>: con la de {cierrePedido} no había
                        lateral que cerrara el frente.
                      </span>
                    )}
                    {lateralCorregida && (
                    <span>
                      {frenteQueDaba < 0 ? (
                        <>
                          Con la de {lateralPedida} se pasa del ancho: la puerta de {frenteMr.puerta} y la
                          de cierre ya se llevan los {cabinaMr.anchoCm} cm del cubículo.
                        </>
                      ) : (
                        <>
                          Con la de {lateralPedida} el frente quedaba de <b>{frenteQueDaba}</b> cm y no hay
                          pieza tan angosta: la más chica es de {minimaPl}.
                        </>
                      )}{' '}
                      El plano va con la de <b>{frenteMr.pilastra}</b>
                      {frenteMr.frente > 0 ? <> y un frente de <b>{frenteMr.frente}</b> cm</> : null}. Si
                      necesitás la de {lateralPedida}, cambiale la medida a la pilastra de cierre —el
                      menú de cada una te dice con cuál entra—, agrandá el cubículo o achicá la puerta.
                    </span>
                    )}
                  </details>
                )}

                {frenteAngosto && (
                  <details className="aviso-caja">
                    <summary><b>{ICONO_MR} El frente del {CUBICULO_MR.toLowerCase()} queda de {frenteMr.frente} cm</b></summary>
                    <span>
                      No hay pieza tan angosta: la más chica es de {minimaPl}, y ni con las laterales más
                      chicas alcanza. La puerta de {frenteMr.puerta} casi se come sola los{' '}
                      {cabinaMr.anchoCm} cm del cubículo: agrandalo o achicá la puerta.
                    </span>
                  </details>
                )}

                {(area.sinFabricar ?? []).length > 0 && (
                  <details className="aviso-caja">
                    <summary>
                      <b>
                        {(area.sinFabricar ?? []).length === 1
                          ? 'Hay 1 pieza que no se fabrica'
                          : `Hay ${(area.sinFabricar ?? []).length} piezas que no se fabrican`}
                      </b>
                    </summary>
                    <span>
                      Van dibujadas en gris claro y sin medida: ya están puestas en la obra y se
                      reutilizan. No salen en la cotización, ni en el CSV del CIP, ni en Syclick,
                      ni en Odoo. Para devolver una, tocala con el botón derecho y destildá
                      <b> ya está puesta</b>.
                    </span>
                    <span>
                      <button type="button" className="btn chico" onClick={() => setArea({ sinFabricar: [] })}>
                        Volver a fabricarlas todas
                      </button>
                    </span>
                  </details>
                )}

                {avisosDeCentros.length > 0 && (
                  <details className="aviso-caja">
                    <summary><b>Revisá los centros de carga</b></summary>
                    {avisosDeCentros.map((a, i) => (
                      <span key={i}>{a}</span>
                    ))}
                    <span>
                      El inodoro se instala en la descarga, así que si queda montado sobre un panel o
                      una pilastra hay que correr la pieza. Con <b>Modular desde los centros</b> la app
                      acomoda las piezas sola.
                    </span>
                  </details>
                )}

                {esDeLinea(config.color) && (
                  <details className="aviso-caja">
                    <summary><b>El color todavía no está definido</b></summary>
                    <span>
                      El área va con <b>{COLOR_DE_LINEA}</b>, que cotiza con la tarifa de línea.
                      Sirve para mandar la cotización, pero <b>no para fabricar</b>: antes de que el
                      plano se vaya a producción hay que volver al paso de color y elegir cuál es.
                    </span>
                  </details>
                )}

                {anchoSinSalida && (
                  <details className="aviso-caja">
                    <summary><b>Esa medida no se puede armar con piezas de catálogo</b></summary>
                    <span>
                      Se pidió <b>{formatear(anchoSinSalida.plan.pedidoCm, unidad)}</b> para la
                      cabina {anchoSinSalida.cabina} y lo más cerca que llega es{' '}
                      <b>{formatear(anchoSinSalida.plan.logradoCm, unidad)}</b>.
                    </span>
                    <span>
                      El ancho de una cabina es la puerta más lo que le toca de la pilastra de cada
                      lado, y las tres salen de la ficha de <b>{config.modelo}</b>: no hay
                      combinación que caiga justo en ese número. O se pide una medida que sí se pueda
                      armar, o se da de alta la pieza que falta desde <b>Piezas especiales</b> y se
                      vuelve a escribir.
                    </span>
                  </details>
                )}

                {medidasInventadas.length > 0 && (
                  <details className="aviso-caja">
                    <summary><b>Hay medidas que no se fabrican</b></summary>
                    <span>{medidasInventadas.join(' · ')}.</span>
                    <span>
                      Esas medidas no están en la ficha de <b>{config.modelo}</b> ni dadas de alta
                      como pieza especial, así que el plano y la cotización salen con un número que
                      planta no puede cortar. O se cambia la pieza por una de catálogo, o se da de
                      alta la especial desde <b>Piezas especiales</b> antes de mandar la cotización.
                    </span>
                  </details>
                )}

                {centralesChicas.length > 0 && (
                  <details className="aviso-caja">
                    <summary><b>Hay pilastras centrales de menos de {PILASTRA_MINIMA_CM} cm</b></summary>
                    <span>
                      {centralesChicas.join(' · ')}.
                    </span>
                    <span>
                      La regla pide <b>{PILASTRA_MINIMA_CM} cm como mínimo</b> en una central, porque
                      carga los paneles de las dos cabinas que tiene a los lados. La app nunca la
                      propone de arranque: si salió así es porque el claro no cierra de otra forma, o
                      porque se eligió a mano. Antes de mandar el plano, revisá si caben menos cabinas
                      o una puerta más angosta.
                    </span>
                  </details>
                )}

                {piezasSinSoporte.length > 0 && (
                  <details className="aviso-caja">
                    <summary><b>Hay pilastras reforzadas</b></summary>
                    <span>
                      {piezasSinSoporte.join(' · ')}. De {PIEZA_PIDE_COSTILLA_CM} cm para arriba una
                      pilastra de punta no trabaja sola, así que la app le pone una <b>costilla de 19</b>
                      —del lado de la puerta, a unos centímetros del canto— y ya entra en el despiece.
                      Si en obra va de otra forma, tocá la pieza en el plano y cambiala por
                      <b> refuerzo</b>, que es la diagonal del muro a la pieza del frente y va en el
                      juego de herrajes.
                    </span>
                  </details>
                )}
              </div>

              <div className="editor">
                <div className="lienzo-wrap">
                  <EditorPlano
                    tramos={area.tramos}
                    config={config}
                    pais={proyecto.paisFabricacion}
                    unidad={unidad}
                    verInodoros={verInodoros}
                    verCotas={verCotas}
                    seleccion={seleccion}
                    onSeleccion={setSeleccion}
                    sinFabricar={area.sinFabricar ?? []}
                    onSinFabricar={onSinFabricar}
                    onCabinas={onCabinas}
                    onPilastra={onPilastra}
                    onAnchoCabina={onAnchoCabina}
                    onOrinal={onOrinal}
                    onPuerta={onPuerta}
                    onTipoPuerta={onTipoPuerta}
                    onAnchoLibre={onAnchoLibre}
                    onPilastraPmr={(anchoCm) => setConfig({ pilastraPmrCm: anchoCm })}
                    onSoporte={onSoporte}
                    onLateralMr={(cual, anchoCm) =>
                      setConfig(cual === 'lateral'
                        ? { pilastraLateralMrCm: anchoCm ?? undefined }
                        : { pilastraCierreMrCm: anchoCm ?? undefined })
                    }
                  />
                </div>

                <aside className="props">
                  {/* si el área es de puros orinales o de regaderas, la foto que va es la de ese producto */}
                  <VistaRender consulta={conFoto(config, tipoDeArea(area))} alto={130} />
                  <h4>Área</h4>
                  <div className="bloque">
                    <div className="fila">
                      <span>Nombre</span>
                      <input
                        className="editable"
                        value={area.nombre}
                        placeholder="Baño de hombres 101"
                        onChange={(e) => setArea({ nombre: e.target.value })}
                      />
                    </div>
                    <div className="fila">
                      <span>Piso</span>
                      <input
                        className="editable"
                        value={area.piso}
                        placeholder="Planta baja"
                        onChange={(e) => setArea({ piso: e.target.value })}
                      />
                    </div>
                    <div className="fila"><span>Tipología</span><b>{tipologia(config.tipologia).nombre}</b></div>
                    <div className="fila"><span>Cabinas</span><b>{cabinasTotal}</b></div>
                    <div className="fila"><span>Línea · modelo</span><b>{config.linea === 'SUPERIOR' ? 'Superior 2.0' : config.linea} · {config.modelo}</b></div>
                    <div className="fila"><span>Color</span><b>{config.color}</b></div>
                    <div className="fila"><span>Herrajes</span><b>{nombreHerraje(config.herrajeAcabado)}</b></div>
                    <div className="fila"><span>Espesor PT/PN/PL</span><b>{config.espesorMm} mm</b></div>
                    <div className="fila"><span>Altura</span><b>{formatear(config.alturaCm, unidad)}</b></div>
                    <div className="fila"><span>Profundidad</span><b>{formatear(config.profundidadCm, unidad)}</b></div>
                  </div>

                  {area.tramos.map((t) => (
                    <div className="bloque" key={t.id}>
                      <h4>{t.nombre}</h4>
                      <div className="fila"><span>Claro armado</span><b>{formatear(anchoTotal(t.cabinas), unidad)}</b></div>
                      {t.cabinas.map((c, i) => (
                        <div className="fila" key={c.id}>
                          <span style={{ color: seleccion === c.id ? 'var(--accent)' : undefined }}>
                            Cabina {i + 1}{c.tipo !== 'normal' ? ` · ${c.tipo}` : ''}
                          </span>
                          <b>
                            {formatear(c.anchoCm, unidad)}
                            {c.puerta.tipo === 'puerta' && c.tipo !== 'orinal' ? ` / PT${c.puerta.anchoCm}` : ''}
                            {/* la cabina se lleva media pilastra de cada lado: el orinal mide menos */}
                            {c.tipo === 'orinal' ? ` / orinal ${anchoDeOrinal(t, i, config.anchoPilastraCm)}` : ''}
                          </b>
                        </div>
                      ))}
                    </div>
                  ))}

                  {config.usaCentrosCarga === true && area.tramos.map((t) => {
                    const corrida = corridaDeCentros(t, config)
                    const problema = 'problema' in corrida ? corrida.problema : null
                    const valores = centrosDe(t)
                    return (
                      <div className="bloque" key={`centros-${t.id}`}>
                        <h4>Centros de carga · {t.nombre}</h4>
                        <p className="vacio">
                          A cuántos centímetros del arranque del área está el eje de cada descarga,
                          como viene en el plano. Las descargas NO se mueven: el sanitario se dibuja
                          ahí y son las piezas las que se acomodan, con el panel —o la mampara del
                          orinal— justo en el medio de cada par.
                        </p>
                        <p className="vacio">
                          Acá el claro no frena el cambio: si persiguiendo las descargas las piezas
                          se pasan, la modulación se aplica igual y el plano queda marcado en rojo
                          con cuántos centímetros se pasa, para decidir si se mueve una descarga,
                          se corrige el claro o se achica una puerta.
                        </p>
                        {t.cabinas.map((c, i) => {
                          if (esEspacioLibre(c)) return null
                          const clave = `${t.id}:${i}`
                          return (
                            <div className="fila" key={c.id}>
                              <span>
                                {c.tipo === 'orinal' ? 'Orinal' : 'Cabina'} {i + 1}
                                {c.tipo === 'accesible' ? ` · ${ICONO_MR} movilidad limitada` : ''}
                              </span>
                              <input
                                className="editable"
                                inputMode="decimal"
                                placeholder="—"
                                style={{ maxWidth: 88 }}
                                value={
                                  centroEnCurso?.clave === clave
                                    ? centroEnCurso.texto
                                    : valores[i] != null
                                      ? String(valores[i])
                                      : ''
                                }
                                onChange={(e) => {
                                  setCentroEnCurso({ clave, texto: e.target.value })
                                  onCentro(t.id, i, e.target.value)
                                }}
                                onBlur={() => setCentroEnCurso(null)}
                              />
                            </div>
                          )
                        })}
                        <button
                          className="btn chico"
                          style={{ marginTop: 8 }}
                          disabled={problema != null}
                          onClick={() => modularDesdeCentros(t.id)}
                        >
                          Modular desde los centros
                        </button>
                        {problema && <p className="vacio">{problema}</p>}
                      </div>
                    )
                  })}

                  <div className="bloque">
                    <h4>Cómo se edita</h4>
                    <p className="vacio">
                      Arrastrá un panel divisor y las dos cabinas vecinas se reparten el ancho: el claro total no se
                      mueve. Clic derecho sobre una cabina cambia puerta, apertura, bisagra y tipo; clic derecho sobre
                      un panel, sus recortes.
                    </p>
                  </div>
                </aside>
              </div>
            </>
          ) : (
            <div className="centro-scroll">
              {paso === 1 && (
                <>
                  <h2>Datos del proyecto</h2>
                  <p className="sub">Lo que va en el cajetín del plano y en la cotización.</p>

                  <h4 style={{ margin: '0 0 10px', color: 'var(--text-2)' }}>País de fabricación</h4>
                  <div className="grid-cards" style={{ marginBottom: 24, maxWidth: 620 }}>
                    {PAISES.map((p) => (
                      <button
                        key={p.id}
                        className={`card ${proyecto.paisFabricacion === p.id ? 'sel' : ''}`}
                        onClick={() => cambiarPais(p.id)}
                        type="button"
                      >
                        <b>{p.nombre}</b>
                      </button>
                    ))}
                  </div>

                  {avisoDatos && faltanDatos.length > 0 && (
                    <div className="aviso-caja" style={{ maxWidth: 720, marginBottom: 16 }}>
                      <b>Falta llenar {faltanDatos.length === 1 ? 'un dato' : 'estos datos'}</b>
                      <span>
                        {faltanDatos.join(', ')}. Sin esto el plano sale con el cajetín a medias y la orden no
                        se puede rastrear.
                      </span>
                    </div>
                  )}

                  <div className="campos">
                    <div className={`campo${avisoDatos && !proyecto.numero.trim() ? ' falta' : ''}${numeroLibre && numeroLibre.estado !== 'libre' ? ' tomado' : ''}`}>
                      <label>N° de plano</label>
                      <div className="con-boton">
                        <input
                          value={proyecto.numero}
                          onChange={(e) => { setProyecto({ ...proyecto, numero: e.target.value }); setNumeroLibre(null) }}
                          onBlur={(e) => revisarNumero(e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn contorno chico"
                          onClick={tomarSiguienteNumero}
                          disabled={revisandoNumero || !usuario}
                          title="Trae el primer número que no esté usado. Si el que hay escrito lleva prefijo —S000, CR-120— lo respeta."
                        >
                          {revisandoNumero ? '…' : 'Siguiente libre'}
                        </button>
                      </div>
                      {numeroLibre && (
                        <span className={`ayuda ${numeroLibre.estado === 'libre' ? 'bien' : 'mal'}`}>
                          {numeroLibre.mensaje}
                        </span>
                      )}
                    </div>
                    <div className={`campo${avisoDatos && !proyecto.obra.trim() ? ' falta' : ''}`}>
                      <label>Obra</label>
                      <input value={proyecto.obra} onChange={(e) => setProyecto({ ...proyecto, obra: e.target.value })} />
                    </div>
                    <div className="campo">
                      <label>Cliente</label>
                      <input value={proyecto.cliente} onChange={(e) => setProyecto({ ...proyecto, cliente: e.target.value })} />
                    </div>
                    <div className={`campo${avisoDatos && !proyecto.ubicacion.trim() ? ' falta' : ''}`}>
                      <label>Ubicación</label>
                      <input value={proyecto.ubicacion} onChange={(e) => setProyecto({ ...proyecto, ubicacion: e.target.value })} />
                    </div>
                    <div className={`campo${avisoDatos && !(proyecto.distribuidor || usuario.distribuidorNombre || '').trim() ? ' falta' : ''}`}>
                      <label>Distribuidor</label>
                      {usuario.rol === 'Distribuidor' && misDistribuidores.length < 2 ? (
                        // con una sola empresa no hay nada que elegir: sale a su nombre
                        <div className="fijo">{proyecto.distribuidor || usuario.distribuidorNombre || '—'}</div>
                      ) : usuario.rol === 'Distribuidor' ? (
                        // con dos, elige con cuál de las suyas cotiza este plano; el
                        // descuento y el IVA ya salen de la que quede elegida
                        <select
                          value={proyecto.distribuidor}
                          onChange={(e) => setProyecto({ ...proyecto, distribuidor: e.target.value })}
                        >
                          {misDistribuidores.map((d) => (
                            <option key={d.id} value={d.nombre}>{d.nombre}</option>
                          ))}
                        </select>
                      ) : (
                      <select value={proyecto.distribuidor} onChange={(e) => setProyecto({ ...proyecto, distribuidor: e.target.value })}>
                        <option value="">—</option>
                        {/* uno que ya no esté activo sigue apareciendo si el proyecto es suyo,
                            para no borrarle el cajetín a un plano viejo */}
                        {distribuidores
                          .filter((x) => x.activo || x.nombre === proyecto.distribuidor)
                          .map((x) => (
                            <option key={x.distribuidorId} value={x.nombre}>{x.nombre}</option>
                          ))}
                        {proyecto.distribuidor !== '' &&
                          !distribuidores.some((x) => x.nombre === proyecto.distribuidor) && (
                            <option value={proyecto.distribuidor}>{proyecto.distribuidor} (ya no está en la lista)</option>
                          )}
                      </select>
                      )}
                      {usuario.rol !== 'Distribuidor' && distribuidores.length === 0 && (
                        <span className="ayuda">
                          {puedeDistribuidores(usuario)
                            ? 'Todavía no hay ninguno: dalos de alta con el botón Distribuidores de arriba.'
                            : 'Todavía no hay ninguno dado de alta.'}
                        </span>
                      )}
                      {regionDistribuidor && (
                        <span className="ayuda">
                          {regionDistribuidor === 'México'
                            ? 'Cotiza en pesos mexicanos.'
                            : regionDistribuidor === 'Costa Rica'
                              ? 'Cotiza en colones.'
                              : 'Cotiza en dólares.'}
                        </span>
                      )}
                    </div>
                  </div>
                </>
              )}

              {paso === 2 && (
                <>
                  <h2>Línea y modelo</h2>
                  <p className="sub">La línea define el acabado, las alturas y los herrajes disponibles.</p>
                  <div className="grid-cards">
                    {lineasDe(proyecto.paisFabricacion).map((l) => (
                      <button key={l.id} className={`card ${config.linea === l.id ? 'sel' : ''}`} onClick={() => cambiarLinea(l.id)} type="button">
                        <b>{l.nombre}</b>
                        <small>{l.nota}</small>
                      </button>
                    ))}
                  </div>
                  <h4 style={{ margin: '28px 0 10px', color: 'var(--text-2)' }}>
                    Modelo · las fotos son con el color {config.color}
                  </h4>
                  <div className="modelos">
                    {MODELOS[config.linea].map((m) => {
                      const foto = fotoDe(conFoto({ ...config, modelo: m.codigo }))
                      return (
                        <button
                          key={m.codigo}
                          className={`modelo-card ${config.modelo === m.codigo ? 'sel' : ''}`}
                          onClick={() => elegirModelo(m.codigo)}
                          type="button"
                        >
                          <span className={`foto ${foto ? '' : 'sin'}`}>
                            {foto ? <img src={urlDeFoto(foto.archivo)} alt={m.nombre} /> : 'sin render'}
                          </span>
                          <span className="pie">
                            <b>{m.nombre}</b>
                            <small>{m.codigo}{foto?.referencia ? ' · foto de referencia' : ''}</small>
                          </span>
                        </button>
                      )
                    })}
                  </div>

                  {alturasElegibles(config.modelo).length > 0 && (
                    <div style={{ marginTop: 26 }}>
                      <h4 style={{ margin: '0 0 6px', color: 'var(--text-2)' }}>Alto de puerta y panel</h4>
                      <p className="sub" style={{ margin: '0 0 10px' }}>
                        {nombreModelo(config.linea, config.modelo)} se fabrica en varias alturas.
                        Hoy la puerta y el panel de esta área van de{' '}
                        <b>{alturasDeConfig(config).puerta} cm</b>.
                        La pilastra no cambia: va de {alturasDeConfig(config).pilastra} cm.
                        {/* Si el alto que manda no es ninguno de los que se ofrecen, ningún
                            chip queda encendido y parece que el botón no responde. Pasa
                            cuando la pantalla Alturas le guardó otra medida al modelo. */}
                        {!alturasElegibles(config.modelo, proyecto.paisFabricacion).includes(alturasDeConfig(config).puerta) && (
                          <> Ese alto no es ninguno de los de abajo: se lo puso la pantalla Alturas.</>
                        )}
                      </p>
                      <div className="chips">
                        {alturasElegibles(config.modelo, proyecto.paisFabricacion).map((h) => (
                          <button
                            key={h}
                            type="button"
                            className={`chip ${alturasDeConfig(config).puerta === h ? 'sel' : ''}`}
                            onClick={() => elegirAlturaPieza(h)}
                          >
                            {h} cm
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div style={{ marginTop: 20, maxWidth: 720 }}>
                    <VistaRender
                      consulta={conFoto(config)}
                      alto={300}
                      titulo={`${nombreModelo(config.linea, config.modelo)} · ${config.color}`}
                    />
                  </div>
                </>
              )}

              {paso === 3 && (
                <>
                  <h2>Acabado y color</h2>
                  <p className="sub">
                    {proyecto.paisFabricacion === 'MX'
                      ? 'La lista es la materia prima de la planta de México, con su código y las medidas de lámina en las que llega.'
                      : 'Los colores son los del catálogo de Costa Rica. Si el cliente pide uno que no está en la lista, se escribe abajo y la cotización lo toma como especial.'}
                  </p>
                  <div className="grid-cards">
                    {acabadosPara(config.linea, config.modelo, proyecto.paisFabricacion).map((a) => (
                      <button key={a} className={`card ${config.acabado === a ? 'sel' : ''}`} onClick={() => cambiarAcabado(a)} type="button">
                        <b>{a}</b>
                        <small>
                          {a === 'Acero Inoxidable'
                            ? 'Solo Superior 2.0: el acabado es su propio color'
                            : a === 'Esmaltada Antigrafiti'
                              ? 'Solo Superior 2.0, pintada: Blanco, Gris Claro o Beige'
                              : a === 'Fórmica'
                                ? 'Solo Superior 2.0: White o Folkstone'
                                : proyecto.paisFabricacion === 'MX'
                                    ? `Los colores de carta de la planta, en ${espesorPorLinea(config.linea)} mm`
                                    : 'Los ocho colores de línea, en stock'}
                        </small>
                      </button>
                    ))}
                  </div>

                  {/* El esmaltado y el acero no llevan color: el acabado ES el color,
                      así que no hay lista que elegir. */}
                  {acabadoEsElColor(config.acabado)
                    && !(proyecto.paisFabricacion === 'MX' && eligeColorMx(config.acabado)) ? (
                    <div className="aviso-caja" style={{ maxWidth: 720, marginTop: 24 }}>
                      <b>Este acabado es su propio color</b>
                      <span>
                        {config.acabado} no lleva color de lámina: el área queda en{' '}
                        {coloresPara(config.linea, config.acabado)[0]?.nombre ?? config.color}.
                      </span>
                    </div>
                  ) : proyecto.paisFabricacion === 'MX' ? (
                    <ColoresMexico
                      linea={config.linea}
                      acabado={config.acabado}
                      color={config.color}
                      verReservados={puedeColoresReservados(usuario)}
                      onElegir={(c) =>
                        setConfig({ color: c.nombre, colorCodigo: c.codigoBase })
                      }
                    />
                  ) : (
                    <>
                      <h4 style={{ margin: '28px 0 10px', color: 'var(--text-2)' }}>
                        Color · {etiquetaTier(tierDeColor(config.color, proyecto.paisFabricacion, config.linea, config.acabado))}
                      </h4>
                      <div className="pildoras">
                        {coloresPara(config.linea, config.acabado).map((c) => (
                          <button
                            key={c.nombre}
                            className={`pildora ${config.color === c.nombre ? 'on' : ''}`}
                            onClick={() => setConfig({ color: c.nombre, colorCodigo: undefined })}
                            title={c.alias?.length ? `También llega como: ${c.alias.join(', ')}` : undefined}
                            type="button"
                          >
                            <span className="muestra" style={{ background: c.hex }} />
                            {c.nombre}
                            {c.nombreViejo && <span className="viejo">{c.nombreViejo}</span>}
                          </button>
                        ))}
                      </div>
                    </>
                  )}

                  <div style={{ marginTop: 18, maxWidth: 760 }}>
                    <VistaRender
                      consulta={conFoto(config)}
                      alto={330}
                      titulo={`${nombreModelo(config.linea, config.modelo)} · ${config.acabado} · ${config.color}`}
                    />
                  </div>

                  <div className="campos" style={{ marginTop: 22, maxWidth: 420 }}>
                    <div className="campo">
                      <label>Color especial</label>
                      <input
                        value={tierDeColor(config.color, proyecto.paisFabricacion, config.linea, config.acabado) === 'especial' ? config.color : ''}
                        placeholder="Escribí el color que pidió el cliente"
                        onChange={(e) => setConfig({ color: e.target.value })}
                      />
                      <span className="ayuda">Un color fuera de catálogo se cotiza con la tarifa de especial</span>
                    </div>
                  </div>
                </>
              )}

              {paso === 4 && (
                <>
                  <h2>Herrajes</h2>
                  <p className="sub">
                    Va en juego completo: si el cliente pide negro, todas las piezas son negras. No se elige una por una.
                  </p>
                  <div className="grid-cards">
                    {herrajesDe(config.linea).map((h) => (
                      <button
                        key={h.id}
                        className={`card ${config.herrajeAcabado === h.id ? 'sel' : ''}`}
                        onClick={() => elegirHerraje(h.id)}
                        type="button"
                      >
                        <b>{h.nombre}</b>
                        <small>{h.nota}</small>
                      </button>
                    ))}
                  </div>

                  {faltanFotosHerraje(config.linea, config.herrajeAcabado) ? (
                    <div className="aviso-caja" style={{ marginTop: 14, maxWidth: 720 }}>
                      <b>
                        Faltan las fotos del juego en {nombreHerraje(config.herrajeAcabado).toLowerCase()} de{' '}
                        {LINEAS.find((l) => l.id === config.linea)?.nombre}
                      </b>
                      <span>
                        La elección ya queda guardada y sale en el plano, en el CSV y en el pedido. Cuando lleguen las
                        fotos se corre de nuevo <code>npm run herrajes</code> y aparecen acá, sin tocar más nada.
                      </span>
                    </div>
                  ) : (
                    <div className="herrajes-tira" style={{ marginTop: 14 }}>
                      {fotosHerraje(config.linea, config.herrajeAcabado, config.terminacion).map((f) => (
                        <figure className="herraje-pieza" key={f.archivo}>
                          <img src={urlDeFoto(f.archivo)} alt={f.pieza} />
                          <span>{f.pieza}{f.nota ? ` · ${f.nota}` : ''}</span>
                        </figure>
                      ))}
                    </div>
                  )}

                  <div className="campos" style={{ marginTop: 24 }}>
                    <div className="campo">
                      <label>Altura de pieza (cm)</label>
                      <div className="fijo">{alturas.puerta}</div>
                      <span className="ayuda">
                        La pone el modelo {nombreModelo(config.linea, config.modelo)}: puerta y panel{' '}
                        {alturas.puerta === alturas.panel ? alturas.puerta : `${alturas.puerta} y ${alturas.panel}`},{' '}
                        pilastra {alturas.pilastra}
                      </span>
                    </div>
                    <div className="campo">
                      <label>Espesor de PT, PN y PL (mm)</label>
                      <div className="fijo">{config.espesorMm} · {config.espesorMm === 3 ? 'cara Superior 2.0' : 'laminado compacto'}</div>
                      <span className="ayuda">Fijo en {config.linea === 'SUPERIOR' ? 'Superior 2.0' : config.linea === 'TOUCHLESS' ? 'Touchless S3' : 'LEEDER'}</span>
                    </div>
                    <div className="campo">
                      <label>Terminación</label>
                      <select value={config.terminacion} onChange={(e) => setConfig({ terminacion: e.target.value as 'ZOCLO' | 'PATAS' })}>
                        {terminacionesDe(config.herrajeAcabado, config.linea).map((t) => (
                          <option key={t} value={t}>{t === 'ZOCLO' ? 'Zoclo' : 'Pata'}</option>
                        ))}
                      </select>
                      {terminacionesDe(config.herrajeAcabado, config.linea).length === 1 && (
                        <span className="ayuda">
                          {config.linea === 'SUPERIOR'
                            ? 'Superior 2.0 no lleva pata: la pilastra solo existe con zoclo'
                            : 'El juego negro va siempre con pata'}
                        </span>
                      )}
                    </div>
                    {llevaKap(config.linea, proyecto.paisFabricacion) && (
                      <div className="campo">
                        <label>KAP · Kit de abrepuertas de pie</label>
                        <select value={config.kap ? 'SI' : 'NO'} onChange={(e) => setConfig({ kap: e.target.value === 'SI' })}>
                          <option value="NO">No</option>
                          <option value="SI">Sí</option>
                        </select>
                        <span className="ayuda">
                          Pedal al pie de la puerta para abrirla sin tocarla con las manos. Va uno por
                          puerta y sale en el cajetín del plano y en el CSV del CIP.
                        </span>
                      </div>
                    )}
                  </div>
                </>
              )}

              {paso === 5 && (
                <>
                  <h2>Tipología del área</h2>
                  <p className="sub">
                    Elegí el arreglo y mirá cómo queda antes de tomar medidas. Las de esquina, nicho y U son las que
                    el Constructor viejo no podía armar.
                  </p>
                  {/* De qué lado queda la pared de fondo manda sobre TODAS las
                      tarjetas, así que va ARRIBA de la cuadrícula y no al final:
                      puesto abajo casi no se veía, y es lo primero que hay que
                      decidir, porque los dibujos de las tarjetas se voltean con él. */}
                  <div className="volteo">
                    <div className="volteo-txt">
                      <b>¿De qué lado está la pared de fondo?</b>
                      <small>
                        Cambia solo cómo se dibuja, en la pantalla y en el PDF: no mueve ninguna
                        medida ni ninguna pieza. Para correr las cabinas de punta a punta está{' '}
                        <b>⇄ Invertir</b>, en el plano.
                      </small>
                    </div>
                    <div className="volteo-op" role="group" aria-label="De qué lado está la pared de fondo">
                      {[false, true].map((abajo) => (
                        <button
                          key={abajo ? 'abajo' : 'arriba'}
                          type="button"
                          className={`volteo-btn${(config.muroAbajo === true) === abajo ? ' sel' : ''}`}
                          aria-pressed={(config.muroAbajo === true) === abajo}
                          onClick={() => setConfig({ muroAbajo: abajo })}
                        >
                          <svg viewBox="0 0 40 24" aria-hidden="true">
                            <g transform={abajo ? 'translate(0 24) scale(1 -1)' : undefined}>
                              <rect className="pared" x="2" y="2" width="36" height="3" rx="1.5" />
                              <rect className="cab" x="4.5" y="8" width="9" height="12" rx="1" />
                              <rect className="cab" x="15.5" y="8" width="9" height="12" rx="1" />
                              <rect className="cab" x="26.5" y="8" width="9" height="12" rx="1" />
                            </g>
                          </svg>
                          {abajo ? 'Pared abajo' : 'Pared arriba'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="tipos">
                    {TIPOLOGIAS.map((t) => (
                      <button
                        key={t.id}
                        className={`tipo ${config.tipologia === t.id ? 'sel' : ''}`}
                        onClick={() => {
                          // el cuarto accesible ES la tipología PMR: elegirla ya responde
                          // que sí lleva accesible, sin tener que preguntarlo dos veces
                          const tipologiaId = t.id as TipologiaId
                          setConfig(tipologiaId === 'PMR' ? { tipologia: tipologiaId, llevaAccesible: true } : { tipologia: tipologiaId })
                          setArea({ tramos: [] })
                        }}
                        type="button"
                      >
                        <span className="lienzo"><PreviewTipologia id={t.id} voltear={config.muroAbajo === true} /></span>
                        <span className="pie">
                          <b>{t.nombre}</b>
                          <small>{t.descripcion}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}

              {paso === 6 && (
                <>
                  <h2>Medidas del lugar</h2>
                  <p className="sub">
                    Dando el claro y la cantidad, el reparto lo hace la app. Después se ajusta arrastrando sobre el plano.
                  </p>
                  <div className="campos">
                    {/* En un campo de solo orinales el claro NO se pide: lo define la
                        cantidad y su ancho, porque la tira no lleva pilastras que
                        puedan absorber una diferencia. Pedirlo era engañoso: lo que
                        se escribía ahí se descartaba. */}
                    {esSoloOrinales(config.tipologia) ? (
                      <div className="campo">
                        <label>Claro que ocupa</label>
                        <div className="reparto">{claroOrinalesCm.toFixed(2)} cm</div>
                        <span className="ayuda">Lo calcula la app: {nOrinales} × {config.anchoOrinalCm ?? 60} + mamparas + muros</span>
                      </div>
                    ) : (
                    <div className="campo">
                      <label>Claro disponible (cm)</label>
                      <CampoNumero value={claroCm} onChange={setClaroCm} min={30} max={3000} />
                      <span className="ayuda">Medida de pared a pared del tramo principal</span>
                    </div>
                    )}
                    <div className="campo">
                      {/* en un área de solo orinales lo que se cuenta son mingitorios:
                          no hay cabinas, y llamarlas así fue lo que confundió */}
                      <label>{esSoloOrinales(config.tipologia) ? 'Cantidad de orinales' : 'Cantidad de cabinas'}</label>
                      <select value={cantidad} onChange={(e) => setCantidad(Number(e.target.value))}>
                        {CANTIDADES.map((n) => (
                          <option key={n} value={n}>{n}</option>
                        ))}
                      </select>
                      {esSoloOrinales(config.tipologia) && (
                        <span className="ayuda">
                          {config.tipologia === 'ORINALES'
                            ? `Lleva ${cantidad} mamparas: una entre cada par y otra que cierra la punta`
                            : `Lleva ${Math.max(0, cantidad - 1)} mamparas, solo entre orinal y orinal`}
                        </span>
                      )}
                    </div>
                    {/* la profundidad de cabina no aplica sin cabinas: el fondo de la
                        tira lo da la mampara, que se elige más abajo */}
                    {!esSoloOrinales(config.tipologia) && (
                    <div className="campo">
                      <label>Profundidad de cabina (cm)</label>
                      <select value={config.profundidadCm} onChange={(e) => setConfig({ profundidadCm: Number(e.target.value) })}>
                        {panelesDelModelo.map((a) => (
                          <option key={a} value={a}>{a}{esEspecial('PN', a, config.modelo) ? ' · especial' : ''}</option>
                        ))}
                      </select>
                      <span className="ayuda">Es el ancho del panel divisor. Las marcadas como especiales no son de ficha: se cobran como la medida de arriba</span>
                    </div>
                    )}
                    {/*
                      En un cuarto PMR la accesible no se pregunta: el cuarto ES la
                      accesible. Y no lleva "ancho de la accesible" sino el ancho del
                      cuarto más la profundidad del lugar, porque se modula a lo ancho
                      y a lo hondo.
                      En un área de solo orinales tampoco: no hay cabinas que hacer
                      accesibles.
                    */}
                    {/* ----------------------------------------------------------
                        Variación panel: la cabina accesible tiene su PROPIO fondo.

                        La diferencia con el de las demás es el RECESO, que es donde
                        se mete la tira de baños. Se pide el fondo y el receso se
                        muestra calculado, que es como lo dan en obra.
                        ---------------------------------------------------------- */}
                    {esVariacion && (
                      <>
                        <div className="campo">
                          <label>{ICONO_MR} Ancho del cubículo (cm)</label>
                          <CampoNumero
                            value={config.anchoAccesibleCm}
                            onChange={(n) => setConfig({ anchoAccesibleCm: n })}
                            min={150} max={400}
                          />
                          <span className="ayuda">{CUBICULO_MR}. Se planta: no se mueve al modular</span>
                        </div>
                        <div className="campo">
                          <label>{ICONO_MR} Fondo del cubículo (cm)</label>
                          <select
                            value={recesoDe(config) > 0 ? profundidadAccesible(config) : config.profundidadCm}
                            onChange={(e) => {
                              const n = Number(e.target.value)
                              setConfig({ profundidadAccesibleCm: n > config.profundidadCm ? n : undefined })
                            }}
                          >
                            <option value={config.profundidadCm}>
                              {config.profundidadCm} · igual que las demás
                            </option>
                            {fondosDeLaAccesible.map((a) => (
                              <option key={a} value={a}>
                                {a}{esEspecial('PN', a, config.modelo) ? ' · especial' : ''}
                              </option>
                            ))}
                          </select>
                          <span className="ayuda">
                            {recesoDe(config) > 0
                              ? `Receso de ${recesoDe(config)} cm: es lo que la tira de baños queda metida hacia adentro`
                              : 'Igual que las demás: no hay receso'}
                          </span>
                        </div>
                        <div className="campo">
                          <label>{ICONO_MR} Frente del cubículo</label>
                          <div className="reparto">
                            pilastra {frenteMr.pilastra} + frente {frenteMr.frente} + puerta {frenteMr.puerta}
                            {' + cierre '}{frenteMr.cierre}
                            {' = '}{frenteMr.pilastra + frenteMr.frente + frenteMr.puerta + frenteMr.cierre} cm
                          </div>
                          <span className="ayuda">
                            Se entra por el frente. La puerta va entre dos pilastras —una puerta nunca cierra
                            contra un panel—, y la pieza del frente se lleva lo que quede. Las dos pilastras las
                            elige la modulación; si no calzan se cambian con clic derecho sobre el plano.
                          </span>
                        </div>
                      </>
                    )}
                    {!esPmrCuarto && !esVariacion && !esSoloOrinales(config.tipologia) && (
                      <>
                        <div className="campo">
                          <label>¿Lleva {CUBICULO_MR.toLowerCase()}? {ICONO_MR}</label>
                          <select value={llevaAccesible ? 'si' : 'no'} onChange={(e) => setConfig({ llevaAccesible: e.target.value === 'si' })}>
                            <option value="no">No</option>
                            <option value="si">Sí</option>
                          </select>
                        </div>
                        {llevaAccesible && (
                          <div className="campo">
                            <label>{ICONO_MR} Ancho del cubículo (cm)</label>
                            <CampoNumero
                              value={config.anchoAccesibleCm}
                              onChange={(n) => setConfig({ anchoAccesibleCm: n })}
                              min={100} max={300}
                            />
                            <span className="ayuda">Se respeta al modular</span>
                          </div>
                        )}
                      </>
                    )}
                    {esPmrCuarto && (
                      <>
                        <div className="campo">
                          <label>Ancho del cuarto PMR (cm)</label>
                          <CampoNumero
                            value={config.anchoPmrCuartoCm ?? 162}
                            onChange={(n) => setConfig({ anchoPmrCuartoCm: n })}
                            min={100} max={400}
                          />
                          <span className="ayuda">Lo que el cuarto ocupa del claro</span>
                        </div>
                        <div className="campo">
                          <label>Profundidad del lugar (cm)</label>
                          <CampoNumero
                            value={config.profundidadLugarCm ?? config.profundidadCm}
                            onChange={(n) => setConfig({ profundidadLugarCm: n })}
                            min={config.profundidadCm} max={600}
                          />
                          <span className="ayuda">Hasta el fondo del baño, no de la cabina: el divisor llega hasta ahí</span>
                        </div>
                        <div className="campo">
                          <label>Divisor del cuarto</label>
                          <div className="reparto">
                            panel {divisorPmr.panel} + puerta {divisorPmr.puerta}
                            {divisorPmr.pilastra > 0 && ` + pilastra ${divisorPmr.pilastra}`}
                            {' = '}{divisorPmr.panel + divisorPmr.puerta + divisorPmr.pilastra} cm
                          </div>
                          <span className="ayuda">
                            El panel es el mismo de las demás cabinas. Lo que sobra del fondo lo cubren la puerta y una
                            pilastra contra el muro.
                          </span>
                        </div>
                        {divisorPmr.sobra < 0 && (
                          <div className="campo">
                            <span className="aviso-inline">
                              El panel de {divisorPmr.panel} y la puerta de {divisorPmr.puerta} se pasan{' '}
                              {Math.abs(divisorPmr.sobra)} cm del fondo: subí la profundidad del lugar o achicá la puerta.
                            </span>
                          </div>
                        )}
                        {divisorPmr.sobra === 0 && (
                          <div className="campo">
                            <span className="aviso-inline">
                              El panel de {divisorPmr.panel} y la puerta de {divisorPmr.puerta} cierran justo los{' '}
                              {profLugar} cm y no queda pilastra. La puerta del cuarto cuelga de la pilastra, nunca de
                              un panel: achicá la puerta o subí la profundidad del lugar.
                            </span>
                          </div>
                        )}
                        {divisorPmr.sobra > 0 && divisorPmr.pilastra !== divisorPmr.sobra && (
                          <div className="campo">
                            <span className="aviso-inline">
                              {divisorPmr.pilastra === 0
                                ? `Sobran ${divisorPmr.sobra} cm y la pilastra más chica del catálogo es de ${ANCHOS_PILASTRA[0]}.`
                                : `La pilastra más cercana es de ${divisorPmr.pilastra} cm y el hueco es de ${divisorPmr.sobra}.`}
                            </span>
                          </div>
                        )}
                        <div className="campo">
                          <label>Cómo cierra el cuarto</label>
                          <select
                            value={config.cierrePmr ?? 'muros'}
                            onChange={(e) => setConfig({ cierrePmr: e.target.value as 'muros' | 'panel' })}
                          >
                            <option value="muros">Con muro (P+)</option>
                            <option value="panel">Con panel (PP)</option>
                          </select>
                          <span className="ayuda">Del lado opuesto al muro del cuarto</span>
                        </div>
                      </>
                    )}
                    {/* La pregunta es para las tipologías con cabinas, donde los
                        orinales van APARTE, a un costado. En un área de solo
                        orinales no tiene sentido —todo son orinales— y dejarla
                        visible fue lo que escondió las medidas de la mampara. */}
                    {!esSoloOrinales(config.tipologia) && (
                    <div className="campo">
                      <label>¿Lleva orinales?</label>
                      <select
                        value={config.orinales > 0 ? 'si' : 'no'}
                        onChange={(e) => setConfig({ orinales: e.target.value === 'si' ? Math.max(1, config.orinales) : 0 })}
                      >
                        <option value="no">No</option>
                        <option value="si">Sí</option>
                      </select>
                    </div>
                    )}
                    {(config.orinales > 0 || esSoloOrinales(config.tipologia)) && (
                      <>
                        {!esSoloOrinales(config.tipologia) && (
                        <div className="campo">
                          <label>Cantidad de orinales</label>
                          <select value={config.orinales} onChange={(e) => setConfig({ orinales: Number(e.target.value) })}>
                            {CANTIDADES.map((n) => (
                              <option key={n} value={n}>{n}</option>
                            ))}
                          </select>
                          <span className="ayuda">{config.orinales > 1 ? `Lleva ${config.orinales - 1} divisores` : 'Sin divisores'}</span>
                        </div>
                        )}
                        <div className="campo">
                          <label>Ancho de cada orinal (cm)</label>
                          <CampoNumero
                            value={config.anchoOrinalCm ?? 60}
                            onChange={(n) => setConfig({ anchoOrinalCm: n, anchosOrinalCm: undefined })}
                            min={30} max={120}
                          />
                          <span className="ayuda">Lo normal son 60; vale para todos</span>
                        </div>
                        {/*
                          Lo que se elige una por una son las MAMPARAS, que es lo que
                          se fabrica: el hueco que queda entre ellas no es una pieza.
                          La que quede en "la general" toma la medida del selector de
                          abajo. Antes acá iban los anchos de cada orinal, que no le
                          interesan a nadie y además dejaban meter números negativos.
                        */}
                        {nMamparas > 0 && (
                        <div className="campo" style={{ gridColumn: '1 / -1' }}>
                          <label>Mampara entre cada orinal</label>
                          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                            {Array.from({ length: nMamparas }, (_, i) => (
                              <label key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                                <span className="ayuda">
                                  {i === nMamparas - 1 && config.tipologia === 'ORINALES'
                                    ? 'Cierre'
                                    : `Mampara ${i + 1}`}
                                </span>
                                <select
                                  style={{ width: 118 }}
                                  value={config.mamparasMG?.[i] ?? ''}
                                  onChange={(e) => {
                                    const lista = Array.from(
                                      { length: nMamparas },
                                      (_, k) => config.mamparasMG?.[k] ?? null,
                                    )
                                    lista[i] = e.target.value === '' ? null : e.target.value
                                    setConfig({ mamparasMG: lista.some((x) => x != null) ? lista : undefined })
                                  }}
                                >
                                  <option value="">La general</option>
                                  {mgDeLaLinea.map((m) => (
                                    <option key={`${m.anchoCm}x${m.altoCm}`} value={`${m.anchoCm}x${m.altoCm}`}>
                                      {m.anchoCm} × {m.altoCm}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            ))}
                          </div>
                          <span className="ayuda">
                            {config.mamparasMG?.some((x) => x != null)
                              ? 'Cada una va con la medida que le pediste; el resto usa la general'
                              : 'Todas van con la medida general; cambiá solo las que lleven otra'}
                          </span>
                        </div>
                        )}
                        <div className="campo">
                          <label>Mampara general (para todas)</label>
                          <select
                            value={`${config.mgAnchoCm ?? 60}x${config.mgAlturaCm}`}
                            onChange={(e) => {
                              const [ancho, alto] = e.target.value.split('x').map(Number)
                              setConfig({ mgAnchoCm: ancho, mgAlturaCm: alto })
                            }}
                          >
                            {mgDeLaLinea.map((m) => (
                              <option key={`${m.anchoCm}x${m.altoCm}`} value={`${m.anchoCm}x${m.altoCm}`}>
                                {m.anchoCm} × {m.altoCm}
                              </option>
                            ))}
                          </select>
                          <span className="ayuda">Fondo × alto; solo las que fabrica {config.linea === 'SUPERIOR' ? 'Superior 2.0' : config.linea === 'TOUCHLESS' ? 'Touchless S3' : 'LEEDER'}</span>
                        </div>
                      </>
                    )}
                  </div>

                  <div className="aviso-caja" style={{ marginTop: 22, maxWidth: 620 }}>
                    <b>Vista previa del reparto</b>
                    <span className="num">
                      {vistaPrevia.cabinas.map((c) => `${c.anchoCm}${c.tipo === 'orinal' ? " orinal" : ""}`).join('  ·  ')} cm
                    </span>
                    {!vistaPrevia.cabe && (
                      <span className="aviso-inline">
                        {vistaPrevia.mensaje} — subí el claro o bajá una pieza antes de dibujar.
                      </span>
                    )}
                    {vistaPrevia.avisoAccesible && (
                      <span className="aviso-inline">{vistaPrevia.avisoAccesible}</span>
                    )}
                  </div>
                </>
              )}

              {paso === 8 && (
                <>
                  <h2>Cotización y pedido</h2>
                  <p className="sub">
                    Precio armado desde las piezas del plano.
                  </p>

                  <div className={`aviso-caja ${tarifas?.deLaNube ? 'ok' : ''}`} style={{ maxWidth: 720, marginBottom: 16 }}>
                    <b>
                      {tarifas?.deLaNube
                        ? `Tarifas de la tabla tarifa_m2 · ${tarifas.filas} filas`
                        : 'Tarifas de respaldo'}
                    </b>
                    <span>
                      {tarifas?.deLaNube
                        ? `Precio por m² de ${nombreModelo(config.linea, config.modelo)} (${config.modelo}), color de tier ${etiquetaTier(tierDeColor(config.color, proyecto.paisFabricacion, config.linea, config.acabado))}, en ${nombreMoneda(moneda).toLowerCase()}${moneda === 'MXN' ? ` · ${modulosDelProyecto} módulo(s) en el proyecto` : ''}.`
                        : `Todavía no llegaron las tarifas de Supabase${tarifas?.error ? `: ${tarifas.error}` : ''}. Se están usando las de la lista que trae el Constructor.`}
                    </span>
                  </div>

                  <div className="tabla-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>SKU</th>
                          <th>Descripción</th>
                          <th>Tipo</th>
                          <th className="der">Cant.</th>
                          <th className="der">Unitario</th>
                          <th className="der">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {bloquesCotizacion.map((a, ia) => (
                          <Fragment key={`area-${ia}`}>
                            {/* con una sola área el rótulo no aporta nada */}
                            {bloquesCotizacion.length > 1 && a.renglones.length > 0 && (
                              <tr>
                                <td colSpan={5} style={{ fontWeight: 700, paddingTop: 14 }}>{a.nombre}</td>
                                <td className="der" style={{ fontWeight: 700, paddingTop: 14 }}>
                                  {money(a.renglones.reduce((t, r) => t + r.cantidad * r.precioUnit, 0))}
                                </td>
                              </tr>
                            )}
                            {a.renglones.map((r, i) => (
                              <tr key={`${r.sku}-${i}`}>
                                <td className="num">{r.sku}</td>
                                <td>
                                  {r.descripcion}
                                  {!r.tarifaReal && (
                                    <span
                                      className="estimado"
                                      title={
                                        proyecto.paisFabricacion === 'MX' && moneda !== 'MXN'
                                          ? 'Se fabrica en México pero se cotiza en otra moneda: los grupos de color de México solo tienen tarifa en pesos, así que este precio sale de la lista en ' +
                                            (moneda === 'CRC' ? 'colones' : 'dólares') +
                                            ', donde Grupo 2, Especiales y Fórmica cuestan lo mismo.'
                                          : 'Este precio no sale de tarifa_m2: es estimado'
                                      }
                                    >
                                      estimado
                                    </span>
                                  )}
                                </td>
                                <td>{r.tipo}</td>
                                <td className="der">{r.cantidad}</td>
                                <td className="der">{money(r.precioUnit)}</td>
                                <td className="der">{money(r.cantidad * r.precioUnit)}</td>
                              </tr>
                            ))}
                          </Fragment>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr><td colSpan={5}>Neto</td><td className="der">{money(neto)}</td></tr>
                        {totales.aparte > 0 && (
                          <tr>
                            <td colSpan={5}>Piezas extra con descuento propio</td>
                            <td className="der">−{money(totales.aparte)}</td>
                          </tr>
                        )}
                        {/* la cascada: cada descuento muerde lo que dejó el anterior */}
                        {totales.pasos.map((p, i) => (
                          <Fragment key={`paso-${i}`}>
                            <tr><td colSpan={5}>{p.etiqueta} {p.pct}%</td><td className="der">−{money(p.monta)}</td></tr>
                            <tr><td colSpan={5} style={{ color: 'var(--text-2)' }}>Subtotal</td><td className="der">{money(p.subtotal)}</td></tr>
                          </Fragment>
                        ))}
                        {/* los que llevan su propio descuento no pasan por la cascada */}
                        {totales.propios.filter((p) => p.pct > 0).map((p) => (
                          <tr key={`propio-${p.pct}`}>
                            <td colSpan={5}>Descuento en piezas extra {p.pct}%</td>
                            <td className="der">−{money(p.monta)}</td>
                          </tr>
                        ))}
                        {totales.aparte > 0 && (
                          <>
                            <tr>
                              <td colSpan={5}>Piezas extra, ya con su descuento</td>
                              <td className="der">{money(totales.aparte - totales.propios.reduce((s, p) => s + p.monta, 0))}</td>
                            </tr>
                            <tr>
                              <td colSpan={5} style={{ color: 'var(--text-2)' }}>Subtotal</td>
                              <td className="der">{money(totales.gravable)}</td>
                            </tr>
                          </>
                        )}
                        <tr><td colSpan={5}>IVA {ivaPorcentaje}%</td><td className="der">{money(iva)}</td></tr>
                        <tr><td colSpan={5}>Total</td><td className="der">{money(total)}</td></tr>
                      </tfoot>
                    </table>
                  </div>

                  {/* ---------- piezas extra ---------- */}
                  <div style={{ margin: '22px 0 0', maxWidth: 940 }}>
                    <h4 style={{ margin: '0 0 4px' }}>
                      Piezas extra <span className="num">· lo que se agrega a mano, fuera de la modulación</span>
                    </h4>
                    <p className="sub" style={{ margin: '0 0 8px' }}>
                      Puertas, paneles, pilastras y mamparas se cobran por m² con la tarifa del proyecto.
                      Los herrajes y los grabados van por pieza, de la lista de LATAM en dólares o la de
                      México en pesos; en colones se pasa con el tipo de cambio.
                    </p>
                    {(proyecto.extras ?? []).map((x, i) => {
                      const porM2 = esPorM2(x.tipo)
                      const catalogo = catalogoDe(x.tipo)
                      const renglon = renglonesExtra[i]
                      const sinPrecio = renglon && !renglon.tarifaReal
                      return (
                        <div key={`extra-${i}`} className="campos" style={{ alignItems: 'flex-end', marginBottom: 6 }}>
                          <label className="campo" style={{ width: 150 }}>
                            <span>Qué es</span>
                            <select
                              value={x.tipo}
                              onChange={(e) => cambiarExtra(i, { tipo: e.target.value as TipoExtra })}
                            >
                              {FAMILIAS_EXTRA.map((f) => (
                                <option key={f.tipo} value={f.tipo}>{f.etiqueta}</option>
                              ))}
                            </select>
                          </label>

                          {porM2 ? (
                            <>
                              {/*
                                La mampara se elige de la lista y no se escribe:
                                de 45 solo se fabrica la de 120 de alto, y a
                                mano se podía pedir una 45 × 150 que no existe.
                                El precio salía igual y recién al autorizar se
                                caía con "ese producto no está en Odoo".
                              */}
                              {x.tipo === 'mingitorio' ? (
                                <label className="campo" style={{ width: 212 }}>
                                  <span>Medida (fondo × alto)</span>
                                  <select
                                    value={x.anchoCm && x.altoCm ? `${x.anchoCm}x${x.altoCm}` : ''}
                                    onChange={(e) => {
                                      const [a, h] = e.target.value.split('x').map(Number)
                                      cambiarExtra(i, { anchoCm: a || 0, altoCm: h || 0 })
                                    }}
                                  >
                                    <option value="">— elegir —</option>
                                    {mgParaExtras.map((m) => (
                                      <option key={`${m.anchoCm}x${m.altoCm}`} value={`${m.anchoCm}x${m.altoCm}`}>
                                        {m.anchoCm} × {m.altoCm} cm
                                      </option>
                                    ))}
                                  </select>
                                </label>
                              ) : (
                              <>
                              <label className="campo" style={{ width: 104 }}>
                                <span>Ancho (cm)</span>
                                <input
                                  className="celda-precio num" type="number" min={1} step="1"
                                  value={x.anchoCm ?? ''}
                                  onChange={(e) => cambiarExtra(i, { anchoCm: Number(e.target.value) || 0 })}
                                />
                              </label>
                              <label className="campo" style={{ width: 104 }}>
                                <span>Alto (cm)</span>
                                <input
                                  className="celda-precio num" type="number" min={1} step="1"
                                  value={x.altoCm ?? ''}
                                  onChange={(e) => cambiarExtra(i, { altoCm: Number(e.target.value) || 0 })}
                                />
                              </label>
                              </>
                              )}
                              {/*
                                Odoo no sabe fabricar "una puerta de 60 x 150" sin saber
                                de qué mano es, así que acá se elige. El mingitorio y la
                                costilla no preguntan nada: el primero no tiene variantes
                                y la segunda es siempre una pilastra de costilla.
                              */}
                              {pideVariante(x.tipo) && (
                                <label className="campo" style={{ width: 210 }}>
                                  <span>Variante</span>
                                  <select
                                    value={x.subTipo ?? ''}
                                    title="Hace falta para el código de artículo con el que se manda a fabricar"
                                    onChange={(e) => cambiarExtra(i, { subTipo: e.target.value || undefined })}
                                  >
                                    <option value="">— elegir —</option>
                                    {(VARIANTES_EXTRA[x.tipo] ?? []).map((v) => (
                                      <option key={v.valor} value={v.valor}>{v.etiqueta}</option>
                                    ))}
                                  </select>
                                </label>
                              )}
                            </>
                          ) : (
                            <label className="campo" style={{ flex: '1 1 320px' }}>
                              <span>Artículo</span>
                              <select
                                value={x.codigo ?? ''}
                                onChange={(e) => cambiarExtra(i, { codigo: e.target.value })}
                              >
                                <option value="">— elegir de la lista —</option>
                                {catalogo.map((a) => (
                                  <option key={a.codigo} value={a.codigo}>
                                    {a.codigo} · {a.descripcion}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}

                          <label className="campo" style={{ width: 90 }}>
                            <span>Cant.</span>
                            <input
                              className="celda-precio num" type="number" min={1} step="1"
                              value={x.cantidad}
                              onChange={(e) => cambiarExtra(i, { cantidad: Number(e.target.value) || 0 })}
                            />
                          </label>
                          <label className="campo" style={{ width: 130 }}>
                            <span>Precio unitario</span>
                            <input
                              className="celda-precio num" type="number" min={0} step="0.01"
                              placeholder={renglon ? String(Math.round(renglon.precioUnit * 100) / 100) : ''}
                              value={x.precioUnit ?? ''}
                              onChange={(e) => cambiarExtra(i, {
                                precioUnit: e.target.value === '' ? undefined : Number(e.target.value),
                              })}
                            />
                          </label>
                          <label className="campo" style={{ width: 110 }}>
                            <span>Descuento %</span>
                            <input
                              className="celda-precio num" type="number" min={0} max={100} step="0.5"
                              placeholder="general"
                              title="Los herrajes y los grabados casi nunca llevan el mismo descuento que las mamparas. Si lo escribís, manda para esta pieza; en blanco va con el descuento general."
                              value={x.descuentoPct ?? ''}
                              onChange={(e) => cambiarExtra(i, {
                                descuentoPct: e.target.value === '' ? undefined : Number(e.target.value),
                              })}
                            />
                          </label>
                          <button className="btn" style={{ flex: '0 0 auto' }} onClick={() => quitarExtra(i)}>Quitar</button>
                          {renglon && (
                            <span className="num" style={{ color: sinPrecio ? 'var(--amber)' : undefined }}>
                              {sinPrecio
                                ? 'sin precio de lista: escribilo a mano'
                                : money(renglon.cantidad * renglon.precioUnit)}
                            </span>
                          )}
                        </div>
                      )
                    })}
                    <button className="btn contorno chico" onClick={agregarExtra}>+ Agregar pieza extra</button>
                  </div>

                  {/* ---------- descuentos en cascada ---------- */}
                  <div style={{ margin: '22px 0 0', maxWidth: 720 }}>
                    <h4 style={{ margin: '0 0 4px' }}>
                      Descuentos <span className="num">· se aplican en cascada, uno sobre lo que dejó el anterior</span>
                    </h4>
                    {descuentoDelDistribuidor(proyecto.distribuidor) > 0 && (
                      <p className="sub" style={{ margin: '0 0 8px' }}>
                        El de la ficha del distribuidor ({descuentoDelDistribuidor(proyecto.distribuidor)}%) va
                        siempre primero y no se edita acá. Ese NO sale en la cotización del cliente.
                        De los extras, los que pone <b>Modumex</b> salen en las dos hojas; los que pone
                        el <b>Distribuidor</b> solo en la del cliente, porque los da él de su margen.
                      </p>
                    )}
                    {(proyecto.descuentos ?? []).map((d, i) => (
                      <div key={`desc-${i}`} className="campos" style={{ alignItems: 'flex-end', marginBottom: 6 }}>
                        <label className="campo" style={{ flex: '1 1 240px' }}>
                          <span>Concepto</span>
                          <input
                            value={d.etiqueta}
                            onChange={(e) => cambiarDescuento(i, { etiqueta: e.target.value })}
                          />
                        </label>
                        <label className="campo" style={{ width: 110 }}>
                          <span>%</span>
                          <input
                            className="celda-precio num" type="number" min={0} max={100} step="0.5"
                            value={d.pct}
                            onChange={(e) => cambiarDescuento(i, { pct: Number(e.target.value) || 0 })}
                          />
                        </label>
                        {/* Quién lo pone decide en qué hoja sale: el de Modumex le baja
                            el costo al distribuidor y va en las dos; el que pone él sale
                            de su margen y solo va en la del cliente. */}
                        <label className="campo" style={{ width: 150 }}>
                          <span>Lo pone</span>
                          <select
                            value={d.quienLoPone ?? 'Modumex'}
                            onChange={(e) => cambiarDescuento(i, { quienLoPone: e.target.value as 'Modumex' | 'Distribuidor' })}
                          >
                            <option value="Modumex">Modumex</option>
                            <option value="Distribuidor">Distribuidor</option>
                          </select>
                        </label>
                        <button className="btn" style={{ flex: "0 0 auto" }} onClick={() => quitarDescuento(i)}>Quitar</button>
                      </div>
                    ))}
                    <button className="btn contorno chico" onClick={agregarDescuento}>+ Agregar descuento</button>
                    {descuentos.length > 0 && (
                      <p className="sub" style={{ marginTop: 8 }}>
                        En total se descuenta {money(descuento)} sobre {money(neto)}
                        {totales.pasos.length > 1 && ' — en cascada, no es la suma de los porcentajes'}.
                      </p>
                    )}
                  </div>

                  {/* ---------- cuántas piezas lleva el pedido ---------- */}
                  {piezasDelPedido.length > 0 && (
                    <div className="tabla-wrap" style={{ marginTop: 18, maxWidth: 440 }}>
                      <table>
                        <thead>
                          <tr>
                            <th>Piezas del pedido</th>
                            <th className="der">Cant.</th>
                            <th className="der">m²</th>
                          </tr>
                        </thead>
                        <tbody>
                          {piezasDelPedido.map((p) => (
                            <tr key={p.tipo}>
                              <td>{p.tipo}</td>
                              <td className="der num">{p.cantidad}</td>
                              <td className="der num">{m2Texto(p.m2)}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr>
                            <td style={{ fontWeight: 700 }}>Total de piezas</td>
                            <td className="der num" style={{ fontWeight: 700 }}>
                              {piezasDelPedido.reduce((t, p) => t + p.cantidad, 0)}
                            </td>
                            <td className="der num" style={{ fontWeight: 700 }}>
                              {m2Texto(piezasDelPedido.reduce((t, p) => t + p.m2, 0))}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: 22, alignItems: 'flex-end', margin: '24px 0 20px', flexWrap: 'wrap' }}>
                    <div className="total-grande">
                      <span>Total</span>
                      <b>{money(total)}</b>
                    </div>
                    {monedaFija ? (
                      <div>
                        <span className="chip on">{nombreMoneda(monedaFija)}</span>
                        <div className="ayuda" style={{ marginTop: 6 }}>
                          La moneda la manda la región del distribuidor:{' '}
                          {regionDistribuidor === 'Costa Rica'
                            ? 'Costa Rica factura en colones.'
                            : 'fuera de Costa Rica se factura en dólares.'}
                        </div>
                      </div>
                    ) : (
                      <div>
                        <div className="pildoras">
                          <button className={`pildora ${moneda === 'CRC' ? 'on' : ''}`} onClick={() => setMoneda('CRC')} type="button">Colones</button>
                          <button className={`pildora ${moneda === 'USD' ? 'on' : ''}`} onClick={() => setMoneda('USD')} type="button">Dólares</button>
                        </div>
                        <div className="ayuda" style={{ marginTop: 6 }}>
                          Elegí el distribuidor en el paso 1 y la moneda queda fija por su región.
                        </div>
                      </div>
                    )}
                  </div>


                  <div style={{ display: 'flex', gap: 10, marginTop: 18, flexWrap: 'wrap' }}>
                    <button className="btn primario" onClick={() => void guardarAhora()} disabled={guardandoProyecto}>
                      {guardandoProyecto ? 'Guardando…' : 'Guardar proyecto'}
                    </button>
                    <button className="btn" onClick={() => void bajarCotizacion('distribuidor')}>
                      Cotización distribuidor
                    </button>
                    <button className="btn" onClick={() => void bajarCotizacionExcel('distribuidor')}>
                      … en Excel
                    </button>
                    <button className="btn" onClick={() => void bajarCotizacion('cliente')}>
                      Cotización cliente
                    </button>
                    <button className="btn" onClick={() => void bajarCotizacionExcel('cliente')}>
                      … en Excel
                    </button>
                    <button className="btn" onClick={bajarPDF}>Plano en PDF</button>
                    <button className="btn" onClick={bajarCSV}>CSV para el CIP</button>
                    <button className="btn" onClick={() => void bajarSyclick()}>Excel para Syclick</button>
                  </div>

                  {avisoProyecto && (
                    <div className={`aviso-caja ${avisoProyecto.ok ? 'ok' : ''}`} style={{ marginTop: 16, maxWidth: 720 }}>
                      <b>{avisoProyecto.ok ? 'Proyecto guardado' : 'No se guardó'}</b>
                      <span>{avisoProyecto.mensaje}</span>
                    </div>
                  )}

                  <div className="aviso-caja" style={{ marginTop: 16, maxWidth: 720 }}>
                    <b>Qué lleva cada archivo</b>
                    <span>
                      La <b>cotización</b> es la que se le pasa al cliente: los renglones con su precio, el total y las
                      condiciones. El <b>plano</b> trae una hoja por área a escala, con las cotas, el cuadro de piezas y
                      el cajetín. El <b>CSV</b> es el que se arrastra a la pestaña Capturar del CIP: mismas columnas y
                      mismo SKU largo que emite el Constructor de hoy.
                    </span>
                  </div>

                  {guardado && (
                    <div className="aviso-caja ok" style={{ marginTop: 16, maxWidth: 720 }}>
                      <b>Archivo guardado</b>
                      <span className="num" style={{ fontSize: 12.5 }}>{guardado}</span>
                    </div>
                  )}


                </>
              )}
            </div>
          )}

          <div className="barra-pie">
            <button className="btn" onClick={() => setPaso(Math.max(1, paso - 1))} disabled={paso === 1}>← Atrás</button>
            <span className="cuenta">Paso {paso} de {ultimoPaso}</span>
            <div className="sep" />
            {/* Acá vivía "Aplicar reparto", que llamaba a remodular() sin preguntar
                nada y por lo tanto BORRABA los ajustes hechos a mano sobre el plano,
                aunque no hubiera cambiado ninguna medida. No hacía falta: la vista
                previa del reparto ya se recalcula sola con cada cambio, y "Dibujar el
                plano" vuelve a modular solo cuando el claro o la cantidad dejaron de
                coincidir con lo dibujado. */}
            {paso < ultimoPaso ? (
              <button
                className="btn primario"
                onClick={() => {
                  // del paso 1 no se sale con datos del proyecto en blanco
                  if (paso === 1 && faltanDatos.length > 0) {
                    setAvisoDatos(true)
                    return
                  }
                  if (paso === 6) irAlPlano()
                  else setPaso(paso + 1)
                }}
              >
                {paso === 6 ? 'Dibujar el plano →' : 'Siguiente →'}
              </button>
            ) : paso === 8 ? (
              <>
                {/* Empezar otro proyecto es lo último que se hace en la pantalla,
                    así que vive acá abajo y no arriba entre los de exportar. */}
                <button
                  className="btn"
                  onClick={() => void empezarProyectoNuevo()}
                  disabled={guardandoProyecto}
                  title="Guarda lo que falte y arranca un proyecto en blanco"
                >
                  {guardandoProyecto ? 'Guardando…' : '+ Proyecto nuevo'}
                </button>
                <button className="btn primario" onClick={() => setPaso(7)}>Volver al plano</button>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}
