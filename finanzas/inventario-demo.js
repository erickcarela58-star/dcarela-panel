// «Servidor» FICTICIO del inventario para el modo demostración (?mode=demo) y para las pruebas. Habla el mismo contrato que el
// servidor real (acción `pwaInventario`, ver servidor-nube/PAQUETE-AGENTICO-ETAPA1/INVENTARIO-PWA.md): mismas operaciones, mismos
// estados y mismas formas, pero todo en memoria. Los productos son inventados; no hay clientes, precios reales ni claves.
// La «Caja» de esta maqueta lee la foto y registra con retardo, así se ve el recorrido completo: recibido → leyendo → propuesta
// → confirmado → aplicando → aplicado. El avance se calcula con el reloj en cada consulta (sin temporizadores).
// Contrato 2: también hay sesiones de conteo (con una en revisión con diferencias y otra contando), un reporte FICTICIO de «ventas sin descontar»
// y contexto por producto con una «IA» determinista (no es IA: devuelve siempre la misma propuesta para poder ver y probar el recorrido).
// Nada de esto toca existencias: igual que en el servidor real, restablecer es cosa de la Caja.
import { esDecimal, cmp, suma, aEscala, normaDecimal, valorEnCentavos, esIdPeticion, coincide, ordena } from './inventario-core.js?v=36.12';

const PAGINA = 50;
const CATALOGO = [
  // nombre, categoría, stock, mínimo, costo (centavos), código de barras
  ['Papel fotográfico 10x15 brillante', 'Papel', '18', '10', 1250, '7800000000011'],
  ['Papel fotográfico A4 mate', 'Papel', '4', '10', 2800, '7800000000028'],
  ['Papel bond carta (resma)', 'Papel', '36', '12', 29500, '7800000000035'],
  ['Papel térmico 80 mm (rollo)', 'Papel', '0', '6', 6500, '7800000000042'],
  ['Tinta negra 100 ml', 'Tintas', '9', '4', 18000, '7800000000059'],
  ['Tinta cian 100 ml', 'Tintas', '3', '4', 18000, '7800000000066'],
  ['Tinta magenta 100 ml', 'Tintas', '5', '4', 18000, '7800000000073'],
  ['Tinta amarilla 100 ml', 'Tintas', '0', '4', 18000, '7800000000080'],
  ['Marco de madera 8x10', 'Marcos', '12', '5', 21000, '7800000000097'],
  ['Marco de madera 5x7', 'Marcos', '2', '6', 14500, '7800000000103'],
  ['Marco metálico 11x14', 'Marcos', '7', '3', 33000, '7800000000110'],
  ['Álbum 20 hojas', 'Álbumes', '15', '5', 24000, '7800000000127'],
  ['Memoria USB 32 GB', 'Tecnología', '22', '8', 38000, '7800000000134'],
  ['Tarjeta SD 64 GB', 'Tecnología', '1', '5', 52000, '7800000000141'],
  ['Cable USB-C 1 m', 'Tecnología', '14', '6', 9000, '7800000000158'],
  ['Pilas AA (par)', 'Tecnología', '40', '15', 3500, '7800000000165'],
  ['Cuaderno rayado 100 hojas', 'Escolar', '60', '20', 7500, '7800000000172'],
  ['Lápiz HB', 'Escolar', '120', '48', 800, '7800000000189'],
  ['Bolígrafo azul', 'Escolar', '85', '48', 650, '7800000000196'],
  ['Carpeta tamaño carta', 'Escolar', '5', '10', 1800, '7800000000202'],
  ['Sobre manila carta', 'Escolar', '70', '30', 450, '7800000000219'],
  ['Cinta adhesiva transparente', 'Escolar', '18', '8', 1200, '7800000000226'],
  ['Tijeras escolares', 'Escolar', '9', '4', 3200, '7800000000233'],
  ['Pegamento en barra', 'Escolar', '26', '10', 1500, '7800000000240'],
  ['Láminas para plastificar A4', 'Servicios', '48', '25', 1900, '7800000000257'],
  ['Etiquetas adhesivas (hoja)', 'Servicios', '33', '15', 700, '7800000000264'],
  ['Porta retrato digital 7"', 'Tecnología', '2', '2', 185000, '7800000000271'],
  ['Álbum de bodas (tapa dura)', 'Álbumes', '6', '2', 95000, '7800000000288'],
];
const MS = { leer1: 1200, leer2: 3600, ap1: 1200, ap2: 3000 };
const MS_RAPIDO = { ap1: 300, ap2: 900 }; // conteos, reporte y contexto: la Caja los toma enseguida
const FORMA_EXTRA = ['action', 'operacion', 'sucursal_de_trabajo'];
const MAX_DEC = '100000';
const neg = v => (String(v).startsWith('-') ? String(v).slice(1) : '-' + v);
// La IA nunca toca precio, costo ni existencia: se revisan los NOMBRES de los campos, no el texto que escribió el dueño.
const clavesProhibidas = o => (o && typeof o === 'object' ? Object.entries(o).some(([k, v]) => /^(precio|costo|stock|existencia)/i.test(k) && k !== 'stock_minimo' || clavesProhibidas(v)) : false);
const esFecha = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(v) && !Number.isNaN(Date.parse(v));

const falla = (status, message) => Object.assign(new Error(message), { status });
const exacta = (o, claves, opc = []) => { const k = Object.keys(o); return k.every(x => claves.includes(x)) && claves.every(x => opc.includes(x) || k.includes(x)); };

export function creaServidorDemo({ ahora = () => Date.now(), retardo = 0 } = {}) {
  const t0 = ahora();
  let sec = 1;
  const productos = CATALOGO.map(([nombre, categoria, stock, minimo, costo, codigo], i) => ({
    id: 'demo-p' + String(i + 1).padStart(2, '0'), nombre, codigo_barras: codigo, categoria, stock, minimo, costo_centavos: costo, proveedor_id: null,
  }));
  const movimientos = [];
  const trabajos = new Map();
  const fotos = new Map(); // requestId → Map(sha → {size,mime})
  const iso = ms => new Date(ms).toISOString();

  const estadoDe = p => cmp(p.stock, '0') <= 0 ? 'agotado' : cmp(p.minimo, '0') > 0 && cmp(p.stock, p.minimo) <= 0 ? 'bajo' : 'ok';
  const publico = p => ({ ...p, valor_centavos: Math.max(0, valorEnCentavos(cmp(p.stock, '0') > 0 ? p.stock : '0', p.costo_centavos)), estado: estadoDe(p) });
  const evento = (t, a, por, detalle) => { t.historial.push({ de: t.estado ?? null, a, por, en: iso(ahora()), detalle }); t.estado = a; t.actualizado_en = iso(ahora()); };

  const propuestaDemo = t => {
    const p = n => productos.find(x => x.id === n);
    const hoy = iso(ahora()).slice(0, 10);
    const lineas = [
      { linea_id: 'l1', texto_leido: 'PAPEL FOTO 10X15 BRILLANTE', producto: { id: p('demo-p01').id, nombre: p('demo-p01').nombre, coincidencia: 'exacta', candidatos: [] }, cantidad: '20', unidad_leida: 'und', costo_unitario_centavos: 1250, total_linea_centavos: 25000, confianza: 0.96, dudosa: false, motivos: [] },
      { linea_id: 'l2', texto_leido: 'TINTA NEGRA 100ML', producto: { id: p('demo-p05').id, nombre: p('demo-p05').nombre, coincidencia: 'exacta', candidatos: [] }, cantidad: '6', unidad_leida: 'und', costo_unitario_centavos: 27500, total_linea_centavos: 165000, confianza: 0.9, dudosa: true, motivos: ['costo_distinto_>30%_del_promedio'] },
      { linea_id: 'l3', texto_leido: 'MARCO MADERA 8X10 NOGAL', producto: { id: null, nombre: 'MARCO MADERA 8X10 NOGAL', coincidencia: 'parcial', candidatos: [{ id: 'demo-p09', nombre: p('demo-p09').nombre, puntaje: 0.67 }, { id: 'demo-p10', nombre: p('demo-p10').nombre, puntaje: 0.4 }] }, cantidad: '4', unidad_leida: 'und', costo_unitario_centavos: 21000, total_linea_centavos: 84000, confianza: 0.82, dudosa: true, motivos: ['sin_producto'] },
      { linea_id: 'l4', texto_leido: 'ALBUM BODAS PIEL 2?', producto: { id: null, nombre: 'ALBUM BODAS PIEL 2?', coincidencia: 'ninguna', candidatos: [] }, cantidad: '2', unidad_leida: 'und', costo_unitario_centavos: 41000, total_linea_centavos: 82000, confianza: 0.58, dudosa: true, motivos: ['sin_producto', 'cantidad_ambigua', 'confianza_baja'] },
      // Campos opcionales del emparejador (`porque`, `factor`): caja con factor, caja sin factor, docena que no divide exacto y una medida distinta.
      { linea_id: 'l5', texto_leido: 'BOLIG AZUL CJ', producto: { id: 'demo-p19', nombre: p('demo-p19').nombre, coincidencia: 'parcial', candidatos: [] }, cantidad: '2', unidad_leida: 'CJ', factor: '50', porque: ['abreviatura'], costo_unitario_centavos: 36000, total_linea_centavos: 72000, confianza: 0.9, dudosa: true, motivos: ['conversion_por_aceptar', 'sugerido_por_parecido'] },
      { linea_id: 'l6', texto_leido: 'CINTA ADH TRANSP', producto: { id: 'demo-p22', nombre: p('demo-p22').nombre, coincidencia: 'parcial', candidatos: [] }, cantidad: '3', unidad_leida: 'CAJA', porque: ['memoria'], costo_unitario_centavos: 13800, total_linea_centavos: 41400, confianza: 0.92, dudosa: true, motivos: ['unidad_sin_factor'] },
      { linea_id: 'l7', texto_leido: 'LAPIZ HB #2', producto: { id: 'demo-p18', nombre: p('demo-p18').nombre, coincidencia: 'exacta', candidatos: [] }, cantidad: '5', unidad_leida: 'DOC', factor: '12', porque: ['sinonimo'], costo_unitario_centavos: 10000, total_linea_centavos: 50000, confianza: 0.95, dudosa: true, motivos: ['conversion_por_aceptar'] },
      { linea_id: 'l8', texto_leido: 'SOBRE MANILA 10X15', producto: { id: null, nombre: 'SOBRE MANILA 10X15', coincidencia: 'parcial', candidatos: [{ id: 'demo-p21', nombre: p('demo-p21').nombre, puntaje: 0.55, porque: ['abreviatura', 'medida_distinta'] }] }, cantidad: '100', unidad_leida: 'und', costo_unitario_centavos: 500, total_linea_centavos: 50000, confianza: 0.88, dudosa: true, motivos: ['sin_producto'] },
      { linea_id: 'l9', texto_leido: 'CUAD RAYADO 100H', producto: { id: 'demo-p17', nombre: p('demo-p17').nombre, coincidencia: 'exacta', candidatos: [] }, cantidad: '24', unidad_leida: 'und', porque: ['codigo'], costo_unitario_centavos: 7800, total_linea_centavos: 187200, confianza: 0.97, dudosa: false, motivos: [] },
      { linea_id: 'l10', texto_leido: 'PAPEL FOTO 10X15 BRILLANTE', producto: { id: 'demo-p01', nombre: p('demo-p01').nombre, coincidencia: 'exacta', candidatos: [] }, cantidad: '10', unidad_leida: 'und', porque: ['codigo'], costo_unitario_centavos: 1300, total_linea_centavos: 13000, confianza: 0.96, dudosa: false, motivos: [] },
    ];
    const total = lineas.reduce((s, l) => s + l.total_linea_centavos, 0);
    return {
      version: 'inventario-propuesta-v1', tipo: 'inventario_propuesta', acredita: false, escribe_inventario: false, requiere_confirmacion: true, solo_sombra: true,
      estado: 'dudoso', confianza: 0.81, clave: 'demo-' + t.id.slice(0, 8),
      documento: { tipo_foto: t.tipo_foto, proveedor: { texto_leido: 'Distribuidora Ejemplo SRL', proveedor_id: null, coincidencia: 'ninguna' }, numero: 'A-000123', fecha: hoy, moneda: 'DOP', subtotal_centavos: total, itbis_centavos: null, total_centavos: total, cuadra: true },
      lineas, lineas_dudosas: lineas.filter(l => l.dudosa).map(l => l.linea_id), plausibilidad: { ok: true, fallos: [], avisos: [] }, duplicado: { es: false, de: null },
      gasto_sugerido: { monto_centavos: total, proveedor: 'Distribuidora Ejemplo SRL', fecha: hoy },
      creada_en: iso(ahora()),
      resumen: `Propuesta: confirme antes de registrar. Factura de Distribuidora Ejemplo SRL No. A-000123 por RD$ ${(total / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })}. ${lineas.length} líneas, ${lineas.filter(l => l.dudosa).length} para revisar. No se registró nada hasta que usted confirme cada línea.`,
    };
  };

  const aplica = t => {
    const lineas = [];
    for (const l of t.lineas_finales) {
      let prod = l.producto_id ? productos.find(x => x.id === l.producto_id) : null;
      if (!prod && l.crear_producto) {
        prod = { id: 'demo-p' + String(productos.length + 1).padStart(2, '0'), nombre: l.crear_producto.nombre, codigo_barras: l.crear_producto.codigo_barras, categoria: null, stock: '0', minimo: '0', costo_centavos: l.costo_unitario_centavos ?? 0, proveedor_id: null };
        productos.push(prod);
      }
      if (!prod) continue;
      const delta = l.delta ?? l.cantidad;
      const nuevo = suma(prod.stock, delta);
      if (l.cantidad !== undefined) {
        const a = aEscala(prod.stock), c = aEscala(l.cantidad);
        prod.costo_centavos = a <= 0n ? l.costo_unitario_centavos : Math.round((Number(a) * prod.costo_centavos + Number(c) * l.costo_unitario_centavos) / Number(a + c));
      }
      prod.stock = nuevo;
      movimientos.push({ id: `${t.id}-${movimientos.length + 1}`, producto_id: prod.id, tipo: l.cantidad !== undefined ? 'entrada' : 'ajuste', cantidad_delta: normaDecimal(delta), stock_resultante: nuevo, motivo: l.motivo || t.nota || '', fecha: iso(ahora()), referencia: t.referencia || '' });
      lineas.push({ producto_id: prod.id, stock_resultante: nuevo, costo_promedio_centavos: prod.costo_centavos });
    }
    t.resultado = { entrada_id: 'demo-e-' + (sec++), folio: 'D-' + String(1000 + sec), lineas };
  };

  // Avanza el trabajo según el reloj: es la «Caja» de la maqueta.
  const avanza = t => {
    const dt = ahora() - t.creado_ms;
    if (t.tipo === 'foto') {
      if (t.estado === 'recibido' && dt >= MS.leer1) evento(t, 'leyendo', 'demo-caja', 'La Caja tomó la foto para leerla');
      if (t.estado === 'leyendo' && dt >= MS.leer2) { t.propuesta = propuestaDemo(t); t.version_propuesta = 1; evento(t, 'propuesta', 'demo-caja', 'La Caja devolvió la lectura (dudoso, propuesta v1)'); }
    }
    if (t.tipo === 'contexto_ia' && t.estado === 'recibido' && dt >= MS.leer1 / 2) evento(t, 'leyendo', 'demo-caja', 'La Caja tomó el texto para proponer contexto');
    if (t.tipo === 'contexto_ia' && t.estado === 'leyendo' && dt >= MS.leer1) { t.propuesta = propuestaContextoDemo(t); t.version_propuesta = 1; evento(t, 'propuesta', 'demo-caja', `La Caja devolvió la lectura (${t.propuesta.estado}, propuesta v1)`); }
    const m = ['manual', 'foto'].includes(t.tipo) ? MS : MS_RAPIDO;
    if (t.estado === 'confirmado' && ahora() - t.confirmado_ms >= m.ap1) evento(t, 'aplicando', 'demo-caja', 'La Caja tomó el trabajo para aplicarlo');
    if (t.estado === 'aplicando' && ahora() - t.confirmado_ms >= m.ap2) {
      if (['manual', 'foto'].includes(t.tipo)) { aplica(t); evento(t, 'aplicado', 'demo-caja', 'La Caja registró el movimiento (folio ' + t.resultado?.folio + ')'); }
      else { aplicaOtro(t); evento(t, 'aplicado', 'demo-caja', 'La Caja lo aplicó'); }
    }
  };
  const resumenDe = t => t.propuesta?.resumen || (t.tipo === 'conteo' ? 'Conteo: ' + (t.subtipo === 'conteo_capturas' ? (t.capturas || []).length + ' cantidades contadas' : t.subtipo === 'conteo_crear' ? t.nombre : 'cambio de estado') + '.' : t.tipo === 'reporte' ? 'Reporte de ventas sin descontar.' : t.tipo === 'contexto' ? 'Contexto de un producto.' : '') || (t.tipo === 'manual' ? (t.subtipo === 'entrada' ? 'Entrada manual' : 'Ajuste manual') + ' de ' + (t.lineas_finales?.length || 0) + ((t.lineas_finales?.length || 0) === 1 ? ' producto' : ' productos') + '.' : 'Foto enviada para leer.');
  const fila = t => ({ id: t.id, tipo: t.tipo, subtipo: t.subtipo, estado: t.estado, creado_en: t.creado_en, actualizado_en: t.actualizado_en, resumen: resumenDe(t),
    n_lineas: (t.lineas_finales || t.propuesta?.lineas || t.propuesta?.acciones || t.capturas || []).length, requiere_accion: t.estado === 'propuesta', error: t.error_mensaje || null, corrige_id: t.corrige_id || null });
  const instantanea = () => ({ generada_en: iso(ahora() - 75_000), edad_seg: 75, vencida: false, origen: 'caja' });
  const puente = () => ({ en_linea: true, visto_en: iso(ahora() - 20_000), foto_disponible: true, topes: { usados_hoy: 2, limite_hoy: 20 } });


  // ============================================================ contrato 2 (conteo, reporte, contexto)
  const forma = (b, claves, opc = []) => {
    const o = { ...b }; for (const k of FORMA_EXTRA) delete o[k];
    if (!exacta(o, claves, opc)) throw falla(400, 'Datos de inventario inválidos.');
  };
  const prod = id => productos.find(x => x.id === id);
  const sesiones = new Map();
  let folioConteo = 6;
  const nuevaSesion = ({ id, nombre, alcance, ciego, ids, estado = 'contando', ms = ahora() }) => {
    const s = { id, folio: ++folioConteo, nombre, estado, alcance, ciego, base_ms: ms, actualizado_ms: ms, revertida: false, lineas: new Map() };
    for (const pid of ids) s.lineas.set(pid, { estado: 'pendiente', contado: null, esperado: prod(pid).stock });
    sesiones.set(id, s);
    return s;
  };
  const difDe = l => (l.contado === null ? null : normaDecimal(suma(l.contado, neg(l.esperado))));
  const valorDe = (l, id) => {
    const d = difDe(l); if (d === null) return null;
    const sg = d.startsWith('-') ? -1 : 1, ab = d.startsWith('-') ? d.slice(1) : d;
    return cmp(ab, '0') === 0 ? 0 : sg * valorEnCentavos(ab, prod(id)?.costo_centavos ?? 0);
  };
  const oculta = s => s.ciego && s.estado === 'contando';
  const publicaSesion = s => {
    const ls = [...s.lineas.entries()];
    const contados = ls.filter(([, l]) => l.estado === 'contado').length;
    const conDif = oculta(s) ? 0 : ls.filter(([, l]) => l.estado === 'contado' && cmp(difDe(l), '0') !== 0).length;
    const valor = oculta(s) ? 0 : ls.reduce((a, [id, l]) => a + (l.estado === 'contado' ? valorDe(l, id) : 0), 0);
    return { id: s.id, folio: s.folio, nombre: s.nombre, estado: s.estado, alcance: s.alcance, ciego: s.ciego, base_en: iso(s.base_ms), progreso: { contados, total: ls.length }, con_diferencia: conDif, valor_diferencia_centavos: valor, revertida: s.revertida, actualizado_en: iso(s.actualizado_ms) };
  };
  // Sesión de ejemplo 1: ya terminada de contar, en revisión, con diferencias (algunas sobran y otras faltan).
  {
    const ids = ['demo-p01', 'demo-p02', 'demo-p05', 'demo-p06', 'demo-p10', 'demo-p14', 'demo-p16', 'demo-p20'];
    const s = nuevaSesion({ id: 'demo-conteo-diciembre', nombre: 'Conteo de diciembre (ficticio)', alcance: 'lista', ciego: false, ids, estado: 'revision', ms: t0 - 7_200_000 });
    const contados = { 'demo-p01': '15', 'demo-p02': '4', 'demo-p05': '10', 'demo-p06': '1', 'demo-p10': '2', 'demo-p14': '1', 'demo-p16': '34', 'demo-p20': '5' };
    for (const [pid, c] of Object.entries(contados)) Object.assign(s.lineas.get(pid), { estado: 'contado', contado: c });
    s.actualizado_ms = t0 - 3_600_000;
  }
  // Sesión de ejemplo 2: a ciegas, empezando (para probar el conteo en el teléfono).
  {
    const ids = productos.filter(p => p.categoria === 'Tintas').map(p => p.id);
    const s = nuevaSesion({ id: 'demo-conteo-tintas-1', nombre: 'Tintas del mostrador (ficticio)', alcance: 'categoria', ciego: true, ids, ms: t0 - 1_800_000 });
    Object.assign(s.lineas.get(ids[0]), { estado: 'contado', contado: '9' });
    s.actualizado_ms = t0 - 600_000;
  }
  const contextos = new Map([
    ['demo-p01', { texto: 'Papel fotográfico brillante de 10x15 cm para impresión de fotos. Se compra por paquete de 100 hojas.', sinonimos: ['papel foto', 'papel 4x6'], unidad_presentacion: 'paquete', como_descuenta: '', equivalencias: [{ nombre_alterno: 'paquete', factor: '100', unidad_alterna: 'hojas' }], version: 1, actualizado_ms: t0 - 86_400_000 }],
    ['demo-p16', { texto: 'Pilas AA que se venden en pares.', sinonimos: ['pilas'], unidad_presentacion: 'par', como_descuenta: '', equivalencias: [{ nombre_alterno: 'caja', factor: '12', unidad_alterna: 'par' }], version: 1, actualizado_ms: t0 - 86_400_000 }],
  ]);
  const publicoContexto = (id, c) => ({ producto_id: id, texto: c.texto, sinonimos: c.sinonimos, unidad_presentacion: c.unidad_presentacion, como_descuenta: c.como_descuenta, equivalencias: c.equivalencias, version: c.version, actualizado_en: iso(c.actualizado_ms) });
  const reporteDe = (dias, generadoMs) => ({
    generada_en: iso(generadoMs), desde: iso(generadoMs - dias * 86_400_000).slice(0, 10), hasta: iso(generadoMs).slice(0, 10),
    resumen: { ventas_revisadas: 120, ventas_afectadas: 9, productos_afectados: 2, unidades_no_descontadas: '14.5', valor_costo_centavos: 635000, ventas_inciertas: 3,
      causas: [{ causa: 'control_apagado', ventas: 6, unidades: '10' }, { causa: 'combo_sin_componentes', ventas: 3, unidades: '4.5' }] },
    top: [
      { producto_id: 'demo-p01', nombre: prod('demo-p01').nombre, unidades_no_descontadas: '10', ventas: 6, causa_principal: 'control_apagado', incierta: false },
      { producto_id: 'demo-p27', nombre: prod('demo-p27').nombre, unidades_no_descontadas: '4.5', ventas: 3, causa_principal: 'combo_sin_componentes', incierta: true },
    ],
  });
  let reporte = reporteDe(30, t0 - 3_600_000);

  // La «IA» de la maqueta: determinista. Siempre propone cosas parecidas, nunca precio, costo ni existencia.
  function propuestaContextoDemo(t) {
    const texto = String(t.texto || '').trim();
    const norm = x => String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const objetivo = (t.producto_ids || []).map(prod).find(Boolean) || productos.find(p => norm(texto).includes(norm(p.nombre).split(' ').slice(0, 2).join(' '))) || null;
    const base = { formato: 'inventario-contexto-propuesta-v1', version_prompt: 'inventario-contexto-demo', tipo: 'inventario_contexto_propuesta', acredita: false, escribe_inventario: false, requiere_confirmacion: true, creada_at: iso(ahora()) };
    if (texto.length < 15) return { ...base, estado: 'vacio', resumen: 'La IA no encontró nada que proponer con ese texto.', acciones: [] };
    const nom = objetivo ? { id: objetivo.id, nombre: objetivo.nombre, candidatos: [] } : { id: null, nombre: 'Producto sin identificar', candidatos: productos.slice(0, 2).map(p => ({ id: p.id, nombre: p.nombre })) };
    const acciones = [
      { linea_id: 'l1', accion: 'modificar_contexto', producto: nom, datos: { texto: texto.slice(0, 300), sinonimos: ['papel foto', 'papel brillante'], unidad_presentacion: 'paquete', como_descuenta: '' }, motivos: objetivo ? [] : ['producto_ambiguo'], confianza: objetivo ? 'alta' : 'baja' },
      { linea_id: 'l2', accion: 'agregar_equivalencia', producto: nom, datos: { nombre_alterno: 'paquete', factor: '100', unidad_alterna: 'hojas' }, motivos: objetivo ? [] : ['producto_ambiguo'], confianza: 'media' },
    ];
    if (objetivo && /papel|hoja|suelta/i.test(texto + objetivo.nombre)) {
      acciones.push(
        { linea_id: 'l3', accion: 'crear_producto', producto: { id: null, nombre: 'Hoja de papel fotográfico suelta', candidatos: [{ id: objetivo.id, nombre: objetivo.nombre }] }, datos: { nombre: 'Hoja de papel fotográfico suelta', codigo_barras: null, categoria: 'Papel', tipo: 'producto', unidad_medida: 'hoja', venta_granel: false, usa_inventario: true, stock_minimo: '50' }, motivos: ['nombre_parecido_existente'], confianza: 'media' },
        { linea_id: 'l4', accion: 'modificar_producto', producto: nom, datos: { cambios: { categoria: 'Papel', stock_minimo: '3' } }, motivos: ['campo_ignorado_precio'], confianza: 'media' },
        { linea_id: 'l5', accion: 'definir_receta', producto: nom, datos: { componentes: [{ nuevo_ref: 'l3', cantidad: '100' }] }, motivos: ['receta_reemplaza_existente'], confianza: 'baja' },
      );
    }
    const dudoso = acciones.some(a => a.confianza !== 'alta' || a.motivos.length);
    return { ...base, estado: dudoso ? 'dudoso' : 'ok', resumen: `Contexto de ${objetivo ? objetivo.nombre : 'un producto por identificar'}${acciones.length > 2 ? ', una hoja suelta nueva y la receta del paquete' : ''}.`, acciones };
  }

  // Lo que la «Caja» hace cuando termina de aplicar un trabajo de conteo, reporte o contexto. Nunca toca existencias.
  const rechazaCapturas = new Set();   // productos cuya captura la «Caja» rechaza (prueba: lote aplicado con líneas rechazadas)
  function aplicaOtro(t) {
    const ms = ahora();
    if (t.tipo === 'conteo' && t.subtipo === 'conteo_crear') {
      const ids = t.alcance === 'lista' ? t.producto_ids : t.alcance === 'categoria' ? productos.filter(p => t.categorias.includes(p.categoria)).map(p => p.id) : productos.map(p => p.id);
      if (!sesiones.has(t.id)) nuevaSesion({ id: t.id, nombre: t.nombre, alcance: t.alcance, ciego: t.ciego, ids, ms });
    } else if (t.tipo === 'conteo' && t.subtipo === 'conteo_capturas') {
      const s = sesiones.get(t.conteo_id);
      let aceptadas = 0;
      if (s && s.estado === 'contando') {
        for (const c of [...t.capturas].sort((a, b) => Date.parse(a.contado_en) - Date.parse(b.contado_en))) {
          const l = s.lineas.get(c.producto_id); if (!l) continue;
          // Como la Caja real: una captura que no se puede ubicar con certeza (captura_vieja / reloj_desfasado) se rechaza SOLA y el trabajo igual se cierra «aplicado».
          if (rechazaCapturas.has(c.producto_id)) continue;
          const previo = l.estado === 'contado' && l.contado !== null ? l.contado : '0';
          const nuevo = c.modo === 'suma' ? normaDecimal(suma(previo, c.cantidad)) : normaDecimal(c.cantidad);
          Object.assign(l, { estado: 'contado', contado: cmp(nuevo, MAX_DEC) > 0 ? MAX_DEC : nuevo });
          aceptadas++;
        }
        s.actualizado_ms = ms;
        // Mismo objeto cerrado que el contrato (conteo_id, aceptadas, contados, total): no dice CUÁLES se rechazaron.
        const lin = [...s.lineas.values()];
        t.resultado = { entrada_id: null, folio: null, lineas: [], detalle: { conteo_id: t.conteo_id, aceptadas, contados: lin.filter(l => l.estado === 'contado').length, total: lin.length } };
      }
    } else if (t.tipo === 'conteo' && t.subtipo === 'conteo_estado') {
      const s = sesiones.get(t.conteo_id);
      if (s) {
        if (t.accion === 'revision') s.estado = 'revision';
        else if (t.accion === 'reabrir') s.estado = 'contando';
        else if (t.accion === 'cancelar') s.estado = 'cancelado';
        else if (t.accion === 'recontar') { s.estado = 'contando'; for (const id of t.producto_ids) { const l = s.lineas.get(id); if (l) l.estado = 'recontar'; } }
        s.actualizado_ms = ms;
      }
    } else if (t.tipo === 'reporte') reporte = reporteDe(t.dias, ms);
    else if (t.tipo === 'contexto') {
      const previo = contextos.get(t.producto_id);
      contextos.set(t.producto_id, { texto: t.texto, sinonimos: t.sinonimos, unidad_presentacion: t.unidad_presentacion, como_descuenta: t.como_descuenta, equivalencias: t.equivalencias, version: (previo?.version || 0) + 1, actualizado_ms: ms });
    } else if (t.tipo === 'contexto_ia') {
      const ctx = [];
      for (const l of t.lineas_finales) {
        const d = l.datos;
        if (l.linea_id && l.producto_id && d.texto !== undefined) {
          const previo = contextos.get(l.producto_id);
          contextos.set(l.producto_id, { texto: d.texto, sinonimos: d.sinonimos, unidad_presentacion: d.unidad_presentacion, como_descuenta: d.como_descuenta, equivalencias: previo?.equivalencias || [], version: (previo?.version || 0) + 1, actualizado_ms: ms });
        } else if (l.producto_id && d.nombre_alterno !== undefined) {
          const previo = contextos.get(l.producto_id) || { texto: '', sinonimos: [], unidad_presentacion: '', como_descuenta: '', equivalencias: [], version: 0 };
          contextos.set(l.producto_id, { ...previo, equivalencias: [...previo.equivalencias.filter(e => e.nombre_alterno !== d.nombre_alterno), { nombre_alterno: d.nombre_alterno, factor: d.factor, unidad_alterna: d.unidad_alterna }], version: previo.version + 1, actualizado_ms: ms });
        } else if (!l.producto_id && d.nombre !== undefined) {
          productos.push({ id: 'demo-p' + String(productos.length + 1).padStart(2, '0'), nombre: d.nombre, codigo_barras: d.codigo_barras, categoria: d.categoria, stock: '0', minimo: d.stock_minimo || '0', costo_centavos: 0, proveedor_id: null });
        }
        ctx.push(l.linea_id);
      }
      t.resultado = { lineas: ctx.map(linea_id => ({ linea_id })) };
    }
  }
  // Un trabajo nuevo de estas clases nace «confirmado» (menos contexto_ia, que nace «recibido»). El mismo requestId con otro contenido es un 409.
  function creaTrabajo(b, base, firmaDe) {
    if (!esIdPeticion(b.requestId)) throw falla(400, 'Datos de inventario inválidos.');
    const firma = JSON.stringify(firmaDe);
    const previo = trabajos.get(b.requestId);
    if (previo) { if (previo.firma !== firma) throw falla(409, 'Ese identificador ya se usó con otro contenido. No se aplicó el reintento.'); return { ok: true, id: previo.id, estado: previo.estado, deduplicated: true }; }
    const ms = ahora();
    const t = { id: b.requestId, estado: null, historial: [], creado_ms: ms, creado_en: iso(ms), confirmado_ms: ms, referencia: '', nota: '', firma, ...base };
    if (t.tipo === 'contexto_ia') evento(t, 'recibido', 'demo-dueno', `Texto enviado para proponer contexto (${(t.fotos || []).length} foto(s))`);
    else evento(t, 'confirmado', 'demo-dueno', 'Pedido guardado por el dueño');
    trabajos.set(t.id, t);
    return { ok: true, id: t.id, estado: t.estado };
  }
  const sesionDe = id => { const s = sesiones.get(id); if (!s) throw falla(404, 'conteo_no_existe'); return s; };
  const entero = (v, a, z) => Number.isInteger(v) && v >= a && v <= z;
  const textoOk = (v, max, min = 0) => typeof v === 'string' && v.trim().length >= min && v.length <= max;

  const opsNuevas = {
    conteos(b) {
      forma(b, ['limite'], ['estado']);
      if (!entero(b.limite, 1, 20) || (b.estado !== undefined && !['contando', 'revision', 'aplicado', 'cancelado'].includes(b.estado))) throw falla(400, 'Datos de inventario inválidos.');
      for (const t of trabajos.values()) avanza(t);
      const lst = [...sesiones.values()].filter(s => !b.estado || s.estado === b.estado).sort((a, c) => c.actualizado_ms - a.actualizado_ms).slice(0, b.limite);
      return { ok: true, conteos: lst.map(publicaSesion), copia: { generada_en: iso(ahora()), vencida: false } };
    },
    conteo(b) {
      forma(b, ['id', 'pagina']);
      if (typeof b.id !== 'string' || !entero(b.pagina, 0, 60)) throw falla(400, 'Datos de inventario inválidos.');
      for (const t of trabajos.values()) avanza(t);
      const s = sesionDe(b.id), todas = [...s.lineas.entries()], ini = b.pagina * 100, o = oculta(s);
      const lineas = todas.slice(ini, ini + 100).map(([id, l]) => ({ producto_id: id, estado: l.estado, contado: l.estado === 'contado' || l.estado === 'recontar' ? l.contado : null,
        esperado: o ? null : l.esperado, diferencia: o || l.estado !== 'contado' ? null : difDe(l), valor_centavos: o || l.estado !== 'contado' ? null : valorDe(l, id) }));
      return { ok: true, conteo: publicaSesion(s), lineas, pagina: b.pagina, total_lineas: todas.length, hay_mas: ini + 100 < todas.length };
    },
    conteo_crea(b) {
      forma(b, ['requestId', 'nombre', 'alcance', 'categorias', 'producto_ids', 'ciego']);
      if (!textoOk(b.nombre, 60, 1) || !['todo', 'categoria', 'lista'].includes(b.alcance) || !Array.isArray(b.categorias) || !Array.isArray(b.producto_ids) || typeof b.ciego !== 'boolean') throw falla(400, 'Datos de inventario inválidos.');
      if (b.alcance === 'todo' && (b.categorias.length || b.producto_ids.length)) throw falla(400, 'Datos de inventario inválidos.');
      if (b.alcance === 'categoria' && (!entero(b.categorias.length, 1, 20) || b.producto_ids.length || !b.categorias.every(c => textoOk(c, 60, 1)))) throw falla(400, 'Datos de inventario inválidos.');
      if (b.alcance === 'lista' && (!entero(b.producto_ids.length, 1, 500) || b.categorias.length)) throw falla(400, 'Datos de inventario inválidos.');
      if (b.alcance === 'lista' && (new Set(b.producto_ids).size !== b.producto_ids.length || !b.producto_ids.every(id => prod(id)))) throw falla(409, 'conteo_alcance_invalido');
      if (b.alcance === 'categoria' && !productos.some(p => b.categorias.includes(p.categoria))) throw falla(409, 'conteo_alcance_invalido');
      return creaTrabajo(b, { tipo: 'conteo', subtipo: 'conteo_crear', nombre: b.nombre.trim(), alcance: b.alcance, categorias: b.categorias, producto_ids: b.producto_ids, ciego: b.ciego }, [b.nombre, b.alcance, b.categorias, b.producto_ids, b.ciego]);
    },
    conteo_captura(b) {
      forma(b, ['requestId', 'conteo_id', 'capturas']);
      if (typeof b.conteo_id !== 'string' || !Array.isArray(b.capturas) || !entero(b.capturas.length, 1, 60)) throw falla(400, 'Datos de inventario inválidos.');
      const vistos = new Set();
      for (const c of b.capturas) {
        if (!c || typeof c !== 'object' || !exacta(c, ['producto_id', 'cantidad', 'modo', 'contado_en']) || !esDecimal(c.cantidad) || String(c.cantidad).startsWith('-') || cmp(c.cantidad, MAX_DEC) > 0
          || !['fija', 'suma'].includes(c.modo) || !esFecha(c.contado_en)) throw falla(400, 'cantidad_invalida');
        if (vistos.has(c.producto_id)) throw falla(400, 'Un producto aparece dos veces en el mismo envío. Junte las cantidades.'); vistos.add(c.producto_id);
      }
      if (trabajos.has(b.requestId)) return creaTrabajo(b, {}, [b.conteo_id, b.capturas]);
      const s = sesionDe(b.conteo_id);
      if (s.estado !== 'contando') throw falla(409, 'conteo_cerrado');
      for (const c of b.capturas) if (!s.lineas.has(c.producto_id)) throw falla(400, 'producto_fuera_de_alcance');
      return creaTrabajo(b, { tipo: 'conteo', subtipo: 'conteo_capturas', conteo_id: b.conteo_id, capturas: b.capturas, lineas_finales: b.capturas.map(c => ({ conteo_id: b.conteo_id, ...c })) }, [b.conteo_id, b.capturas]);
    },
    conteo_cierra(b) {
      forma(b, ['requestId', 'conteo_id', 'accion', 'producto_ids']);
      if (typeof b.conteo_id !== 'string' || !['revision', 'reabrir', 'cancelar', 'recontar'].includes(b.accion) || !Array.isArray(b.producto_ids) || b.producto_ids.length > 60) throw falla(400, 'Datos de inventario inválidos.');
      if ((b.accion === 'recontar') !== (b.producto_ids.length > 0)) throw falla(400, 'Datos de inventario inválidos.');
      if (trabajos.has(b.requestId)) return creaTrabajo(b, {}, [b.conteo_id, b.accion, b.producto_ids]);
      const s = sesionDe(b.conteo_id);
      const ok = { revision: ['contando'], reabrir: ['revision'], cancelar: ['contando', 'revision'], recontar: ['revision'] }[b.accion];
      if (!ok.includes(s.estado)) throw falla(409, 'conteo_cerrado');
      if (b.producto_ids.some(id => !s.lineas.has(id))) throw falla(400, 'producto_fuera_de_alcance');
      return creaTrabajo(b, { tipo: 'conteo', subtipo: 'conteo_estado', conteo_id: b.conteo_id, accion: b.accion, producto_ids: b.producto_ids }, [b.conteo_id, b.accion, b.producto_ids]);
    },
    reporte_sin_descontar(b) {
      forma(b, []);
      for (const t of trabajos.values()) avanza(t);
      const edad = Math.max(0, Math.round((ahora() - Date.parse(reporte.generada_en)) / 1000));
      return { ok: true, reporte, edad_s: edad, vencido: edad > 86_400 };
    },
    reporte_pide(b) {
      forma(b, ['requestId', 'dias']);
      if (!entero(b.dias, 1, 366)) throw falla(400, 'reporte_rango_invalido');
      return creaTrabajo(b, { tipo: 'reporte', subtipo: 'reporte_pide', dias: b.dias }, [b.dias]);
    },
    contexto(b) {
      forma(b, ['producto_id']);
      if (!prod(b.producto_id)) throw falla(404, 'El producto no existe.');
      const c = contextos.get(b.producto_id);
      return { ok: true, contexto: c ? publicoContexto(b.producto_id, c) : null, version: c?.version || 0 };
    },
    contexto_guarda(b) {
      forma(b, ['requestId', 'producto_id', 'texto', 'sinonimos', 'unidad_presentacion', 'como_descuenta', 'equivalencias']);
      if (!prod(b.producto_id)) throw falla(404, 'El producto no existe.');
      if (!textoOk(b.texto, 1000, 1)) throw falla(400, b.texto && b.texto.length > 1000 ? 'contexto_muy_largo' : 'contexto_invalido');
      if (!Array.isArray(b.sinonimos) || b.sinonimos.length > 8 || !b.sinonimos.every(x => textoOk(x, 40, 1)) || !textoOk(b.unidad_presentacion, 40) || !textoOk(b.como_descuenta, 200)) throw falla(400, 'contexto_invalido');
      if (!Array.isArray(b.equivalencias) || b.equivalencias.length > 6) throw falla(400, 'equivalencia_invalida');
      for (const e of b.equivalencias) if (!e || !exacta(e, ['nombre_alterno', 'factor', 'unidad_alterna']) || !textoOk(e.nombre_alterno, 40, 1) || !textoOk(e.unidad_alterna, 20, 1) || !esDecimal(e.factor) || cmp(e.factor, '0') <= 0) throw falla(400, 'equivalencia_invalida');
      if (new Set(b.equivalencias.map(e => e.nombre_alterno.trim().toLowerCase())).size !== b.equivalencias.length) throw falla(400, 'equivalencia_invalida');
      return creaTrabajo(b, { tipo: 'contexto', subtipo: 'contexto_guarda', producto_id: b.producto_id, texto: b.texto, sinonimos: b.sinonimos, unidad_presentacion: b.unidad_presentacion, como_descuenta: b.como_descuenta, equivalencias: b.equivalencias },
        [b.producto_id, b.texto, b.sinonimos, b.unidad_presentacion, b.como_descuenta, b.equivalencias]);
    },
    trabajo_contexto(b) {
      forma(b, ['requestId', 'texto', 'fotos', 'producto_ids', 'proveedor_id']);
      if (!textoOk(b.texto, 2000, 1)) throw falla(400, 'texto_vacio');
      if (!Array.isArray(b.fotos) || b.fotos.length > 3 || !Array.isArray(b.producto_ids) || b.producto_ids.length > 10 || (b.proveedor_id !== null && typeof b.proveedor_id !== 'string')) throw falla(400, 'Datos de inventario inválidos.');
      if (!trabajos.has(b.requestId)) { const subidas = fotos.get(b.requestId); for (const sha of b.fotos) if (!subidas?.has(sha)) throw falla(404, 'Una foto no se encontró. Súbala otra vez.'); }
      const subidas = fotos.get(b.requestId);
      return creaTrabajo(b, { tipo: 'contexto_ia', subtipo: 'contexto', texto: b.texto, producto_ids: b.producto_ids, fotos: b.fotos.map(sha => ({ sha256: sha, ...(subidas?.get(sha) || {}) })) }, [b.texto, [...b.fotos].sort(), b.producto_ids]);
    },
    confirma_contexto(b) {
      forma(b, ['id', 'version_propuesta', 'lineas']);
      const t = trabajos.get(b.id);
      if (!t || t.tipo !== 'contexto_ia') throw falla(404, 'El trabajo no existe.');
      avanza(t);
      const firma = JSON.stringify([b.lineas]);
      if (t.estado !== 'propuesta') { if (t.firmaConfirma === firma) return { ok: true, id: t.id, estado: t.estado, deduplicated: true }; throw falla(409, `El trabajo no está esperando confirmación (estado «${t.estado}»).`); }
      if (t.version_propuesta !== b.version_propuesta) throw falla(409, 'La propuesta cambió mientras la revisaba. Ábrala otra vez.');
      if (!Array.isArray(b.lineas) || !entero(b.lineas.length, 1, 40)) throw falla(400, 'Confirme entre 1 y 40 líneas.');
      const delas = new Map(t.propuesta.acciones.map(a => [a.linea_id, a]));
      const nuevas = new Set();
      for (const l of b.lineas) {
        if (!l || !exacta(l, ['linea_id', 'aceptada', 'producto_id', 'datos']) || l.aceptada !== true || !delas.has(l.linea_id) || typeof l.datos !== 'object' || l.datos === null) throw falla(400, 'Cada línea debe estar aceptada y ser de esta propuesta.');
        if (nuevas.has(l.linea_id)) throw falla(400, 'Una línea se repite.'); nuevas.add(l.linea_id);
        const a = delas.get(l.linea_id);
        if ((a.accion === 'crear_producto') !== (l.producto_id === null)) throw falla(400, 'Cada línea lleva un producto existente o los datos de uno nuevo, no ambos ni ninguno.');
        if (l.producto_id !== null && !prod(l.producto_id)) throw falla(409, 'Un producto ya no está en las existencias de la Caja. Actualice y vuelva a intentar.');
        if (clavesProhibidas(l.datos)) throw falla(400, 'campo_no_permitido');
      }
      t.lineas_finales = b.lineas; t.confirmado_ms = ahora(); t.firmaConfirma = firma;
      evento(t, 'confirmado', 'demo-dueno', `El dueño confirmó ${b.lineas.length} línea(s) de la propuesta v${t.version_propuesta}`);
      return { ok: true, id: t.id, estado: 'confirmado' };
    },
    reintenta(b) {
      forma(b, ['id']);
      const t = trabajos.get(b.id);
      if (!t) throw falla(404, 'El trabajo no existe.');
      return { ok: true, id: t.id, estado: t.estado };
    },
  };

  const ops = {
    existencias(b) {
      const todos = productos.map(publico);
      const resumen = { productos: todos.length, unidades: todos.reduce((s, p) => (cmp(p.stock, '0') > 0 ? suma(s, p.stock) : s), '0'), valor_costo_centavos: todos.reduce((s, p) => s + p.valor_centavos, 0), bajos: todos.filter(p => p.estado === 'bajo').length, agotados: todos.filter(p => p.estado === 'agotado').length };
      const lst = ordena(todos.filter(p => coincide(p, b.q) && (!b.solo_bajos || p.estado !== 'ok')), b.orden);
      const ini = b.pagina * PAGINA;
      return { ok: true, instantanea: instantanea(), resumen, productos: lst.slice(ini, ini + PAGINA), total: lst.length, pagina: b.pagina, hay_mas: ini + PAGINA < lst.length, puente: puente() };
    },
    movimientos(b) {
      return { ok: true, instantanea: instantanea(), producto_id: b.producto_id, movimientos: movimientos.filter(m => m.producto_id === b.producto_id).slice(-b.limite).reverse(), puente: puente() };
    },
    trabajo_manual(b) {
      if (!esIdPeticion(b.requestId)) throw falla(400, 'Datos de inventario inválidos.');
      if (!Array.isArray(b.lineas) || !b.lineas.length || b.lineas.length > 40) throw falla(400, 'Agregue entre 1 y 40 líneas.');
      const previo = trabajos.get(b.requestId);
      const firma = JSON.stringify([b.tipo, b.referencia, b.nota, b.lineas, b.corrige_id ?? null]);
      if (previo) { if (previo.firma !== firma) throw falla(409, 'Ese identificador ya se usó con otro contenido. No se aplicó el reintento.'); return { ok: true, id: previo.id, estado: previo.estado, deduplicated: true }; }
      const vistos = new Set();
      for (const l of b.lineas) {
        if (vistos.has(l.producto_id)) throw falla(400, 'Un producto aparece dos veces. Junte las cantidades en una sola línea.'); vistos.add(l.producto_id);
        const p = productos.find(x => x.id === l.producto_id);
        if (!p) throw falla(409, 'Un producto ya no está en las existencias de la Caja. Actualice y vuelva a intentar.');
        if (b.tipo === 'ajuste' && cmp(suma(p.stock, l.delta), '0') < 0) throw falla(409, `El ajuste dejaría «${p.nombre}» en negativo. No se registró nada.`);
      }
      const ms = ahora();
      const t = { id: b.requestId, tipo: 'manual', subtipo: b.tipo, estado: null, historial: [], creado_ms: ms, creado_en: iso(ms), confirmado_ms: ms, lineas_finales: b.lineas, referencia: b.referencia, nota: b.nota, corrige_id: b.corrige_id ?? null, firma };
      evento(t, 'confirmado', 'demo-dueno', 'Registro manual guardado por el dueño');
      trabajos.set(t.id, t);
      return { ok: true, id: t.id, estado: 'confirmado' };
    },
    trabajo_foto(b) {
      const previo = trabajos.get(b.requestId);
      const firma = JSON.stringify([b.tipo_foto, [...b.fotos].sort(), b.nota]);
      if (previo) { if (previo.firma !== firma) throw falla(409, 'Ese identificador ya se usó con otro contenido. No se aplicó el reintento.'); return { ok: true, id: previo.id, estado: previo.estado, deduplicated: true }; }
      const subidas = fotos.get(b.requestId);
      for (const sha of b.fotos) if (!subidas?.has(sha)) throw falla(404, 'Una foto no se encontró. Súbala otra vez.');
      const ms = ahora();
      const t = { id: b.requestId, tipo: 'foto', subtipo: b.tipo_foto, tipo_foto: b.tipo_foto, estado: null, historial: [], creado_ms: ms, creado_en: iso(ms), fotos: b.fotos.map(s => ({ sha256: s, ...subidas.get(s) })), nota: b.nota, referencia: '', firma };
      evento(t, 'recibido', 'demo-dueno', 'Foto enviada para leer (' + b.tipo_foto + ')');
      trabajos.set(t.id, t);
      return { ok: true, id: t.id, estado: 'recibido' };
    },
    trabajos(b) {
      const lst = [...trabajos.values()].map(t => { avanza(t); return t; }).filter(t => !(t.subtipo === 'conteo_capturas' && t.estado === 'aplicado')).filter(t => !b.estado || t.estado === b.estado).sort((a, c) => c.creado_ms - a.creado_ms);
      return { ok: true, trabajos: lst.slice(0, b.limite).map(fila), hay_mas: lst.length > b.limite };
    },
    trabajo(b) {
      const t = trabajos.get(b.id);
      if (!t) throw falla(404, 'El trabajo no existe.');
      avanza(t);
      return { ok: true, trabajo: { ...fila(t), version_propuesta: t.version_propuesta || 0, propuesta: t.propuesta || null, lineas_finales: t.lineas_finales || null, proveedor_id: null, referencia: t.referencia || '', nota: t.nota || '', tipo_foto: t.tipo_foto || null,
        resultado: t.resultado || null, error_codigo: null, creado_por: 'demo', confirmado_en: t.confirmado_ms ? iso(t.confirmado_ms) : null, fotos: (t.fotos || []).map(f => ({ sha256: f.sha256, size: f.size, mime: f.mime, ruta: '' })) },
      historial: t.historial.map(e => ({ ...e })) };
    },
    confirma(b) {
      const t = trabajos.get(b.id);
      if (!t || t.tipo !== 'foto') throw falla(404, 'El trabajo no existe.');
      avanza(t);
      if (t.estado === 'confirmado' && t.firmaConfirma === JSON.stringify([b.lineas, b.referencia, b.nota])) return { ok: true, id: t.id, estado: 'confirmado', deduplicated: true };
      if (t.estado !== 'propuesta') throw falla(409, `El trabajo no está esperando confirmación (estado «${t.estado}»).`);
      if (t.version_propuesta !== b.version_propuesta) throw falla(409, 'La propuesta cambió mientras la revisaba. Ábrala otra vez.');
      if (!Array.isArray(b.lineas) || !b.lineas.length) throw falla(400, 'Confirme entre 1 y 60 líneas.');
      const delaPropuesta = new Set(t.propuesta.lineas.map(l => l.linea_id));
      for (const l of b.lineas) {
        if (!exacta(l, ['linea_id', 'producto_id', 'crear_producto', 'cantidad', 'costo_unitario_centavos', 'aceptada', 'factor', 'recordar'], ['factor', 'recordar']) || l.aceptada !== true || !esDecimal(l.cantidad) || cmp(l.cantidad, '0') <= 0
          || !Number.isSafeInteger(l.costo_unitario_centavos) || l.costo_unitario_centavos < 0) throw falla(400, 'Cada línea debe estar aceptada, con cantidad y costo válidos.');
        if ((l.factor !== undefined && l.factor !== null && (!esDecimal(l.factor) || cmp(l.factor, '0') <= 0 || cmp(l.factor, '10000') > 0)) || (l.recordar !== undefined && typeof l.recordar !== 'boolean')) throw falla(400, 'Datos de la línea inválidos.');
        if (!delaPropuesta.has(l.linea_id)) throw falla(400, 'Una línea no pertenece a esta propuesta.');
        if ((l.producto_id === null) === (l.crear_producto === null)) throw falla(400, 'Cada línea lleva un producto existente o los datos de uno nuevo, no ambos ni ninguno.');
        if (l.crear_producto && !exacta(l.crear_producto, ['nombre', 'codigo_barras', 'precio_final_centavos'])) throw falla(400, 'Datos del producto nuevo inválidos.');
      }
      t.lineas_finales = b.lineas; t.referencia = b.referencia; t.nota = b.nota; t.confirmado_ms = ahora(); t.firmaConfirma = JSON.stringify([b.lineas, b.referencia, b.nota]);
      evento(t, 'confirmado', 'demo-dueno', `El dueño confirmó ${b.lineas.length} línea(s) de la propuesta v${t.version_propuesta}`);
      return { ok: true, id: t.id, estado: 'confirmado' };
    },
    rechaza(b) {
      const t = trabajos.get(b.id);
      if (!t) throw falla(404, 'El trabajo no existe.');
      avanza(t);
      if (t.estado === 'rechazado') return { ok: true, id: t.id, estado: 'rechazado', deduplicated: true };
      if (t.estado !== 'propuesta') throw falla(409, `El trabajo no puede pasar de «${t.estado}» a «rechazado».`);
      evento(t, 'rechazado', 'demo-dueno', 'Rechazado: ' + b.motivo);
      return { ok: true, id: t.id, estado: 'rechazado' };
    },
    cancela(b) {
      const t = trabajos.get(b.id);
      if (!t) throw falla(404, 'El trabajo no existe.');
      avanza(t);
      if (t.estado === 'cancelado') return { ok: true, id: t.id, estado: 'cancelado', deduplicated: true };
      if (!['recibido', 'leyendo'].includes(t.estado)) throw falla(409, `Solo se puede cancelar un trabajo que aún no tiene lectura (estado «${t.estado}»).`);
      evento(t, 'cancelado', 'demo-dueno', 'Cancelado por el dueño antes de leerse');
      return { ok: true, id: t.id, estado: 'cancelado' };
    },
  };

  Object.assign(ops, opsNuevas);

  return {
    async pedir(body) {
      if (retardo) await new Promise(r => setTimeout(r, retardo));
      if (!body || body.action !== 'pwaInventario' || body.sucursal_de_trabajo !== 'dcarela' || !Object.hasOwn(ops, body.operacion)) throw falla(400, 'Datos de inventario inválidos.');
      return ops[body.operacion](body);
    },
    async subeFoto({ requestId, sha, blob }) {
      if (retardo) await new Promise(r => setTimeout(r, retardo));
      const m = fotos.get(requestId) || new Map();
      if (!m.has(sha) && m.size >= 3) throw falla(409, 'Este trabajo ya tiene 3 fotos.');
      m.set(sha, { size: blob?.size || 0, mime: 'image/jpeg' }); fotos.set(requestId, m);
      return { ok: true, id: sha, size: blob?.size || 0, mime: 'image/jpeg' };
    },
    _rechazaCapturas: rechazaCapturas, _productos: productos, _trabajos: trabajos, _movimientos: movimientos, _sesiones: sesiones, _contextos: contextos, t0,
  };
}
