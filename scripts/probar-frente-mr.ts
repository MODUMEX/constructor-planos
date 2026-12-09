/**
 * El frente de la cabina accesible: lateral, relleno, puerta y cierre.
 *
 * Dos pilastras pegadas una contra otra no se arman, así que lo que sobra del
 * frente no sale como pieza aparte: se corta junto con la lateral. En un
 * cubículo de 150 con puerta de 100 el rincón es UNA pilastra, no una de 19
 * más una de 12. Y esa pieza baja a medida de catálogo —31 no se fabrica, sale
 * de 30— porque el centímetro que falta se cubre en obra. Solo cuando el
 * frente es tan ancho que ya es un PANEL va aparte, apoyado contra la lateral.
 *
 *   npm run probar-frente-mr
 */
import { anchoAccesibleDe, crecerPorRincon, frenteAccesible, rinconEnSandwich, soportesDe } from '../src/modulacion'
import { ANCHOS_PILASTRA, COSTILLA_MINIMA_CM } from '../src/catalog'
import { CIERRE_MR_MINIMO_CM } from '../src/modulacion'
import { medidasQueNoExisten, piezasDeArea } from '../src/exportar/piezas'
import { cuartoPmr } from '../src/geometria'
import type { Area, Cabina, Config, Tramo } from '../src/types'

let mal = 0
const ok = (b: boolean, t: string) => { if (!b) mal++; console.log(`${b ? '✓' : '✕'} ${t}`) }

const cab = (anchoCm: number, puertaCm: number) =>
  ({ id: 'c1', tipo: 'accesible', anchoCm, puerta: { anchoCm: puertaCm, mano: 'izq', abre: 'afuera' } }) as unknown as Cabina

const cfg = (extra: Record<string, unknown> = {}) => ({
  tipologia: 'MR_PANEL_E', modelo: 'ESTANDAR', linea: 'LEEDER',
  claroCm: 510, profundidadCm: 130, profundidadAccesibleCm: 150, cantidad: 5,
  alturaCm: 210, puertaCm: 60, puertaAccesibleCm: 100, anchoPilastraCm: 24,
  anchoAccesibleCm: 150, orinales: 0, montaje: 'PISO_HEADRAIL',
  color: 'ALUMINA 2103', acabado: 'Laminado Compacto', terminacion: 'ZOCLO',
  espesorMm: 12, mgAnchoCm: 45, mgAlturaCm: 120, mamparasMG: [], ...extra,
}) as unknown as Config

const tramo = (c: Cabina) => ({
  id: 't1', claroCm: 510, muroInicio: true, muroFin: true, cabinas: [c], pilastras: [],
}) as unknown as Tramo

console.log('— el rincón va de UNA pieza, y de medida de catálogo')
// Con la de cierre plantada en 24 —el rincón contra el panel no baja de ahí—,
// el resto del frente es ancho menos puerta menos esas 24.
for (const [ancho, puerta, esperada] of [[150, 100, 24], [150, 90, 35], [180, 100, 55]] as const) {
  const c = cab(ancho, puerta)
  const f = frenteAccesible(c, cfg())
  ok(f.juntada && f.frente === 0 && f.pilastra === esperada,
    `${ancho} con puerta de ${puerta} → una sola de ${f.pilastra} (esperada ${esperada}), sin relleno`)
  ok(f.cierre === CIERRE_MR_MINIMO_CM, `  y la de cierre es de ${f.cierre}`)
  ok(ANCHOS_PILASTRA.includes(f.pilastra), `  y ${f.pilastra} es medida de catálogo`)
  ok(f.pilastra + f.frente + f.puerta + f.cierre <= ancho, `  sin pasarse de los ${ancho}`)
  ok(cuartoPmr(tramo(c), cfg())?.aviso == null, '  sin aviso, porque cierra')
}

console.log('')
console.log('— pero no se juntan si al bajar la suma a catálogo se pierde medio rincón')
{
  // 204 con puerta de 100 deja 80 para lateral + frente, y el catálogo salta
  // de 70 a 85: juntarlas dejaría un hueco de 10 cm. Van en dos piezas.
  const c = cab(204, 100)
  const f = frenteAccesible(c, cfg())
  ok(!f.juntada && f.frente > 0, `204 → PL ${f.pilastra} + ${f.frente}, en dos piezas`)
  ok(ANCHOS_PILASTRA.includes(f.pilastra) && ANCHOS_PILASTRA.includes(f.frente),
    `  y las dos son de catálogo: ${f.pilastra} y ${f.frente}`)
  ok(204 - f.pilastra - f.frente - f.puerta - f.cierre <= 3,
    `  cerrando el ancho: ${f.cierre} + ${f.puerta} + ${f.frente} + ${f.pilastra}`)
  ok(rinconEnSandwich(tramo(c), cfg(), 0), "  y el rincón pide su costilla")
}

console.log('')
console.log('— la lateral a mano manda, mientras no deje dos pilastras que son UNA')
{
  // El caso que trajo Dayanna (7-dic-2026): elegía una lateral de 30 y el plano
  // le seguía mostrando otra medida. Lo que se elige se respeta, pero por el
  // lado que no rompe la regla de siempre: la cabina se ensancha hasta 5 cm
  // para que esa pilastra cierre el rincón ella sola.
  //
  // Un cubículo de 170 con puerta de 100 y cierre de 24 deja un rincón de 46.
  // La de 50 lo cierra ensanchando la cabina a 174.
  const config = cfg({
    anchoAccesibleCm: 170, puertaAccesibleCm: 100,
    pilastraLateralMrCm: 50, pilastraCierreMrCm: 24,
  })
  ok(crecerPorRincon(config) === 4, `pedida 50 → la cabina crece ${crecerPorRincon(config)} cm`)
  const f = frenteAccesible(cab(anchoAccesibleDe(config), 100), config)
  ok(f.pilastra === 50 && f.frente === 0, `  y el rincón es ella sola: ${f.pilastra} + ${f.frente}`)
  // La de 45 cierra sin mover nada: deja 1 cm, que se cubre en obra.
  const c45 = cfg({
    anchoAccesibleCm: 170, puertaAccesibleCm: 100,
    pilastraLateralMrCm: 45, pilastraCierreMrCm: 24,
  })
  const f45 = frenteAccesible(cab(170, 100), c45)
  ok(f45.pilastra === 45 && f45.frente === 0, `pedida 45 → ${f45.pilastra}, sin mover la cabina`)
  // Y las que dejarían un relleno que se corta junto con ellas NO salen: dos
  // pilastras canto con canto no se arman cuando entre las dos son una sola
  // pieza de catálogo (Dayanna, 8-dic-2026).
  for (const pedida of [30, 24, 19, 15, 10]) {
    const cp = cfg({
      anchoAccesibleCm: 170, puertaAccesibleCm: 100,
      pilastraLateralMrCm: pedida, pilastraCierreMrCm: 24,
    })
    const fp = frenteAccesible(cab(170, 100), cp)
    ok(fp.frente === 0 && fp.pilastra === 45,
      `pedida ${pedida} → el rincón sale de UNA de ${fp.pilastra}`)
  }
  // Donde el rincón NO puede ser una sola pieza, la medida elegida vale: un
  // cubículo de 204 con puerta de 100 deja 80 y el catálogo salta de 70 a 85.
  const c204 = cfg({
    anchoAccesibleCm: 204, puertaAccesibleCm: 100,
    pilastraLateralMrCm: 30, pilastraCierreMrCm: 24,
  })
  const f204 = frenteAccesible(cab(204, 100), c204)
  ok(f204.pilastra === 30 && f204.frente === 50, `204 con la de 30 → ${f204.pilastra} + ${f204.frente}`)
  const area = { id: 'a4', nombre: 'D', piso: '', config: c204, tramos: [tramo(cab(204, 100))] } as unknown as Area
  ok(medidasQueNoExisten(area).length === 0, '  y el despiece no lleva medidas inventadas')
}
console.log('')
console.log('— el rincón que no es de catálogo ensancha la cabina, en vez de partirse')
{
  // Dayanna, 8-dic-2026: 152 con puerta de 100 dejaba un rincón de 28 —que no
  // se fabrica— y el plano sacaba una de 17 más una de 10 con su costilla.
  // *"Se puede poner una de 30 y correr el panel, robarle espacio a los
  // mingitorios"*: la cabina manda sobre el resto de la tira.
  const config = cfg({ anchoAccesibleCm: 152, puertaAccesibleCm: 100 })
  ok(crecerPorRincon(config) === 2, `152 con puerta de 100 crece ${crecerPorRincon(config)} cm`)
  ok(anchoAccesibleDe(config) === 154, `  y la cabina se planta en ${anchoAccesibleDe(config)}`)
  const f = frenteAccesible(cab(154, 100), config)
  ok(f.pilastra === 30 && f.frente === 0 && f.cierre === 24,
    `  con el rincón de UNA pieza: ${f.pilastra} + ${f.puerta} + ${f.cierre}`)
  // El tope son 5 cm (Dayanna, 8-dic-2026), así que la de 204 también se mueve:
  // su rincón daría 80 y sale de una sola de 85, como la dibuja la hoja de LEEDER.
  const c204 = cfg({ anchoAccesibleCm: 204, puertaAccesibleCm: 100 })
  ok(crecerPorRincon(c204) === 5, `204 con puerta de 100 crece ${crecerPorRincon(c204)} cm`)
  ok(frenteAccesible(cab(209, 100), c204).pilastra === 85,
    '  y el rincón sale de una sola de 85')
  // Tampoco se mueve cuando BAJAR a catálogo sale más barato: con puerta de 92
  // el rincón da 36, la de 35 pierde 1 cm y la de 40 pediría 4. Es el caso que
  // ella cerró el 7-dic-2026: 24 + 92 + 35.
  const c92 = cfg({ anchoAccesibleCm: 152, puertaAccesibleCm: 92 })
  ok(crecerPorRincon(c92) === 0, 'si bajar cuesta menos que subir, la cabina no se mueve')
  ok(frenteAccesible(cab(152, 92), c92).pilastra === 35, '  y el rincón sigue siendo la de 35')
  // y no se estira más de la cuenta: un rincón de 62 pediría 8 cm hasta la de 70
  const c186 = cfg({ anchoAccesibleCm: 186, puertaAccesibleCm: 100 })
  ok(crecerPorRincon(c186) === 0, 'un rincón que pediría más de 5 cm no mueve la cabina')
  // Con la lateral elegida a mano que NO cierra el rincón, la cabina se
  // ensancha igual: esa medida no alcanza para cerrarlo y dejarla mandar era
  // lo que volvía a partirlo en dos —una de 17 pegada a una de 10— (Dayanna,
  // 9-dic-2026: *"¿por qué me sigue mandando 2 pilastras?"*).
  const aMano = cfg({ anchoAccesibleCm: 152, puertaAccesibleCm: 100, pilastraLateralMrCm: 10 })
  ok(crecerPorRincon(aMano) === 2, `la lateral a mano que no cierra no frena el ensanche: ${crecerPorRincon(aMano)}`)
  const fMano = frenteAccesible(cab(anchoAccesibleDe(aMano), 100), aMano)
  ok(fMano.frente === 0 && fMano.pilastra === 30,
    `  y el rincón sale de UNA de ${fMano.pilastra}, no de ${fMano.pilastra} + ${fMano.frente}`)
}

console.log('')
console.log('— dos piezas canto con canto: la costilla la manda el TAMAÑO')
{
  // Rincón chico, de 10 + 18: son dos piezas, pero ninguna llega a los 50 que
  // piden soporte, así que no lleva costilla (Dayanna, 8-dic-2026).
  const c = cab(152, 100)
  const config = cfg({ anchoAccesibleCm: 152, pilastraLateralMrCm: 10, pilastraCierreMrCm: 24 })
  const t = tramo(c)
  ok(!rinconEnSandwich(t, config, 0), 'un rincón de dos piezas chicas NO pide costilla')
  ok(soportesDe(t, config)[0] == null, '  y en el plano no sale ningún soporte')
  const aviso = cuartoPmr(t, config)?.aviso
  ok(aviso != null && aviso.includes('DOS piezas') && !aviso.includes('costilla'),
    '  pero la pantalla sí avisa que el rincón sale en dos')

  // Rincón grande, de 19 + 60 sobre 204: el relleno pasa de los 50 y la junta
  // se amarra con la costilla, como siempre.
  const c2 = cab(204, 100)
  const config2 = cfg({ anchoAccesibleCm: 204, puertaAccesibleCm: 100 })
  const t2 = tramo(c2)
  ok(rinconEnSandwich(t2, config2, 0), 'con una pieza de 50 o más sí va en sándwich')
  const sop = soportesDe(t2, config2)
  ok(sop[0]?.tipo === 'costilla' && sop[0]?.anchoCm === COSTILLA_MINIMA_CM,
    `  y sale la costilla de ${sop[0]?.anchoCm} cm`)
}

console.log('')
console.log('— pero una lateral que no deja frente fabricable no se respeta')
{
  // 24 + 100 + 24 sobre 150 deja 2 cm: no es pieza, pero cierra, así que la
  // elegida se respeta y esos 2 cm van a obra.
  const c = cab(150, 100)
  const config = cfg({ pilastraLateralMrCm: 24 })
  const f = frenteAccesible(c, config)
  ok(f.pilastra === 24 && f.frente === 0 && f.pilastra + f.puerta + f.cierre <= 150,
    `150 con lateral de 24 → ${f.pilastra} · ${f.puerta} · ${f.cierre}, sin el relleno de 2 cm`)

  // la que de verdad no cierra deja un hueco en el medio: 19 sobre esos 150
  // dejaría 7 cm, que no es ni pieza ni ajuste de obra
  const f2 = frenteAccesible(c, cfg({ pilastraLateralMrCm: 19 }))
  ok(f2.pilastra !== 19, `  y la de 19, que dejaba 7 cm, se cambia por la de ${f2.pilastra}`)
}

console.log('')
console.log('— cuando el frente es un PANEL de verdad, sí va aparte')
{
  const f = frenteAccesible(cab(300, 100), cfg())
  ok(!f.juntada && f.frente > 0,
    `300 → PL ${f.pilastra} + panel de ${f.frente} + PT ${f.puerta} + PL ${f.cierre}`)
}

console.log('')
console.log('— cuando ni la pieza más chica alcanza, no se inventa nada: se avisa')
{
  const c = cab(115, 100)
  const f = frenteAccesible(c, cfg())
  ok(cuartoPmr(tramo(c), cfg())?.aviso != null, `115 con puerta de 100 → frente ${f.frente} · avisa`)
}

console.log('')
console.log('— la banda donde quedarían dos pilastras pegadas: se avisa y se dice por dónde salir')
{
  // Con puerta de 90, cierre de 24 y lateral de 19, el relleno pasa de 101 a
  // partir de los 235 de cabina y recién es PANEL pasados los 253: en esos 18
  // cm el despiece sacaba dos pilastras canto con canto.
  const conf = cfg({ puertaAccesibleCm: 90, anchoAccesibleCm: 240, pilastraLateralMrCm: 19 })
  const tope = Math.max(...ANCHOS_PILASTRA)
  for (const ancho of [236, 240, 248]) {
    const c = cab(ancho, 90)
    const f = frenteAccesible(c, conf)
    const aviso = cuartoPmr(tramo(c), conf)?.aviso
    ok(!f.juntada && f.frente <= tope && f.pilastra + f.frente > tope,
      `${ancho} → PL ${f.pilastra} + PL ${f.frente}: las dos juntas pasan de ${tope}`)
    ok(aviso != null && aviso.includes('una contra otra') && aviso.includes('costilla de 19'),
      '  y la pantalla avisa con ESE aviso, el de las dos salidas y el sándwich con costilla')
  }
  // justo afuera de la banda no tiene que avisar de esto
  for (const ancho of [230, 256]) {
    const c = cab(ancho, 90)
    const aviso = cuartoPmr(tramo(c), conf)?.aviso
    ok(aviso == null || !aviso.includes('una contra otra'), `${ancho} → fuera de la banda, sin ese aviso`)
  }
}

console.log('')
console.log('— y el sándwich sale solo: la costilla va al plano y al despiece')
{
  const conf = cfg({ puertaAccesibleCm: 90, anchoAccesibleCm: 240, pilastraLateralMrCm: 19 })
  const c = cab(240, 90)
  const t = tramo(c)
  ok(rinconEnSandwich(t, conf, 0), 'el rincón de 240 se arma en sándwich')
  const sop = soportesDe(t, conf)
  ok(sop.length === 1, `${sop.length} soporte(s) en la tira`)
  ok(sop[0]?.tipo === 'costilla' && sop[0]?.anchoCm === COSTILLA_MINIMA_CM,
    `  y es una costilla de ${sop[0]?.anchoCm} cm`)
  const area = { id: 'a1', nombre: 'A', piso: '', config: conf, tramos: [t] } as unknown as Area
  // la lateral también mide 19, así que lo que se cuenta es que haya UNA más
  // que sin sándwich
  const plDe19 = (a: Area) => piezasDeArea(a).filter((x) => x.familia === 'PL' && x.anchoCm === COSTILLA_MINIMA_CM).length
  ok(plDe19(area) === 2, `  y el despiece la saca: ${plDe19(area)} PL de ${COSTILLA_MINIMA_CM} (lateral y costilla)`)

  // fuera de la banda el rincón cierra solo y no se cobra ninguna costilla
  const sinBanda = cfg({ puertaAccesibleCm: 90, anchoAccesibleCm: 300, pilastraLateralMrCm: 19 })
  const t2 = tramo(cab(300, 90))
  ok(!rinconEnSandwich(t2, sinBanda, 0), 'a los 300 el relleno ya es panel: sin sándwich')
  const area2 = { id: 'a2', nombre: 'B', piso: '', config: sinBanda, tramos: [t2] } as unknown as Area
  ok(plDe19(area2) === 1, `  y el despiece no suma costilla: ${plDe19(area2)} PL de ${COSTILLA_MINIMA_CM}`)
}

console.log('')
console.log('— el rincón de la cabina de 152 sale de UNA pieza, se elija lo que se elija')
{
  // La captura que mandó Dayanna el 8-dic-2026: con la lateral puesta a mano
  // en 24, el plano sacaba PL 24 + PL 12 pegadas. *"Seguimos con el tema que
  // salen 2 pl cuando debe haber solo 1"*. Las dos suman 36 y se cortan de una
  // de 35, con 1 cm para cubrir en obra: 24 + 92 + 35 = 151, su propia cuenta.
  for (const lat of [10, 12, 15, 17, 19, 24, 30, 35]) {
    const config = cfg({
      anchoAccesibleCm: 152, puertaAccesibleCm: 92,
      pilastraLateralMrCm: lat, pilastraCierreMrCm: 24,
    })
    const c = cab(anchoAccesibleDe(config), 92)
    const f = frenteAccesible(c, config)
    ok(f.frente === 0 && f.pilastra === 35, `lateral ${lat} → rincón de UNA de ${f.pilastra}`)
    const area = { id: 'a3', nombre: 'C', piso: '', config, tramos: [tramo(c)] } as unknown as Area
    const inventadas = medidasQueNoExisten(area)
    ok(inventadas.length === 0, `  y el despiece no lleva medidas inventadas: ${JSON.stringify(inventadas)}`)
  }
  // La de 40 sí sale, ensanchando la cabina a 156: es la otra forma de cerrar
  // ese rincón de una sola pieza.
  const c40 = cfg({
    anchoAccesibleCm: 152, puertaAccesibleCm: 92,
    pilastraLateralMrCm: 40, pilastraCierreMrCm: 24,
  })
  ok(anchoAccesibleDe(c40) === 156, `pedida 40 → la cabina pasa a ${anchoAccesibleDe(c40)}`)
  const f40 = frenteAccesible(cab(156, 92), c40)
  ok(f40.pilastra === 40 && f40.frente === 0, `  y el rincón es ella sola: ${f40.pilastra}`)
}
console.log('')
console.log('— la lateral elegida a mano que CIERRA JUSTO sale como se pidió')
{
  // Dayanna, 8-dic-2026: *"escojo la de 35 o 30 y se pone la de 40"*, y
  // *"en la esquina no puede ir la de 19, tiene que ir la de 24"*. Con la de
  // cierre en 24, la de 35 cierra contra la puerta dejando 1 cm —que se cubre
  // en obra, como el resto del plano— y es justo la cuenta que ella hace:
  // 24 + 92 + 35 = 151. El plano la descartaba por "frente demasiado
  // angosto" y volvía a la que elige la modulación.
  const c = cab(152, 92)
  const config = cfg({
    anchoAccesibleCm: 152, puertaAccesibleCm: 92,
    pilastraLateralMrCm: 35, pilastraCierreMrCm: 24,
  })
  const f = frenteAccesible(c, config)
  ok(f.pilastra === 35, `pedida 35 → lateral ${f.pilastra}`)
  ok(f.cierre === 24, `  con la de cierre en ${f.cierre}`)
  ok(f.frente === 0, `  y el rincón es ella sola, sin pieza de frente: ${f.frente}`)
  ok(152 - f.pilastra - f.puerta - f.cierre <= 3, '  con 1 cm para cubrir en obra, no más de 3')
  ok(cuartoPmr(tramo(c), config)?.aviso == null, '  y sin aviso: no es un problema, cierra')
}

console.log('')
console.log('— pero la que deja un frente que no es pieza se descarta Y SE AVISA')
{
  // La de 30 sobre esa misma cabina deja 6 cm de frente: no hay pilastra tan
  // angosta y 6 cm no se cubren en obra, así que el plano busca la que sí
  // cierra contra la de 24. Lo que no puede es hacerlo callado.
  const c = cab(152, 92)
  const config = cfg({
    anchoAccesibleCm: 152, puertaAccesibleCm: 92,
    pilastraLateralMrCm: 30, pilastraCierreMrCm: 24,
  })
  const f = frenteAccesible(c, config)
  ok(f.pilastra !== 30, `pedida 30 → el plano va con la de ${f.pilastra}`)
  // es la misma cuenta con la que la pantalla decide mostrar el aviso
  ok(f.pilastra !== (config.pilastraLateralMrCm as number),
    '  y la pantalla lo nota, esté el rincón juntado o no')
  ok(f.cierre === 24, `  sin tocar la de cierre, que sigue en ${f.cierre}`)
  ok(152 - 92 - 30 - 24 < Math.min(...ANCHOS_PILASTRA), '  porque el frente quedaba de 6 cm')
}

console.log('')
console.log('— la pilastra de CIERRE elegida a mano no se pierde nunca')
{
  // Dayanna, 8-dic-2026: *"en la esquina no puede ir la de 19, tiene que ir
  // la de 24"*. El rincón contra el panel se pone a mano en 24, y si la
  // lateral que se eligió no cierra con ella, lo que se cambia es la LATERAL:
  // antes se volvía a las dos que elige la modulación —que arranca con la de
  // 19— y la de 24 se perdía callada.
  for (const lat of [10, 15, 19, 24, 30, 35, 40, 45]) {
    const c = cab(152, 92)
    const config = cfg({
      anchoAccesibleCm: 152, puertaAccesibleCm: 92,
      pilastraLateralMrCm: lat, pilastraCierreMrCm: 24,
    })
    const f = frenteAccesible(c, config)
    ok(f.cierre === 24, `lateral ${lat} → el cierre sigue siendo ${f.cierre}`)
    ok(f.pilastra + f.frente + f.puerta + f.cierre <= 152, '  sin pasarse de la cabina')
  }
  // y con el cierre en 24 la modulación sola da la suma que ella hace a mano
  const config = cfg({ anchoAccesibleCm: 152, puertaAccesibleCm: 92, pilastraCierreMrCm: 24 })
  const f = frenteAccesible(cab(152, 92), config)
  ok(f.cierre === 24 && f.puerta === 92 && f.pilastra === 35 && f.frente === 0,
    `sin elegir lateral: ${f.cierre} + ${f.puerta} + ${f.pilastra} = ${f.cierre + f.puerta + f.pilastra}`)
}

console.log(mal === 0 ? '\nTodo cuadra.' : `\n${mal} caso(s) mal.`)
process.exit(mal === 0 ? 0 : 1)
