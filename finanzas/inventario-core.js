// Inventario en la PWA: piezas puras (sin DOM, sin red). Aquí viven la aritmética decimal, las formas EXACTAS de las peticiones al
// servidor (acción `pwaInventario`, contrato en servidor-nube/PAQUETE-AGENTICO-ETAPA1/INVENTARIO-PWA.md), la validación de líneas
// y los textos en palabras del dueño. Regla del dueño: nada se registra por inferencia; leer una foto solo PROPONE y él confirma.
// Cantidades = texto decimal («2.5», hasta 6 decimales); dinero = centavos enteros. Cero claves, cero datos reales.

import { leeCentavos } from './montos.js?v=36.19';
export const BRANCH = 'dcarela';
export const MAX_CANTIDAD = '100000';
export const MAX_COSTO = 100_000_000;
export const MAX_LINEAS_MANUAL = 40;
export const MAX_LINEAS_PROPUESTA = 60;
export const VENCE_SEG = 600; // el servidor llama «vencida» a una copia de más de 10 minutos

// ---------- decimales exactos (BigInt a 6 decimales: igual que el servidor y la Caja) ----------
const ESC = 1_000_000n;
const DEC = /^-?\d{1,9}(?:\.\d{1,6})?$/;
export const esDecimal = v => typeof v === 'string' && DEC.test(v);
export function aEscala(v) {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(v));
  if (!m) throw new Error('Cantidad inválida.');
  const n = BigInt(m[2]) * ESC + BigInt(((m[3] || '') + '000000').slice(0, 6));
  return m[1] ? -n : n;
}
export function deEscala(n) {
  const neg = n < 0n; if (neg) n = -n;
  const ent = n / ESC, dec = (n % ESC).toString().padStart(6, '0').replace(/0+$/, '');
  return (neg ? '-' : '') + ent.toString() + (dec ? '.' + dec : '');
}
export const cmp = (a, b) => { const x = aEscala(a), y = aEscala(b); return x < y ? -1 : x > y ? 1 : 0; };
export const suma = (a, b) => deEscala(aEscala(a) + aEscala(b));
export const resta = (a, b) => deEscala(aEscala(a) - aEscala(b));
export const normaDecimal = v => deEscala(aEscala(v));
// cantidad (texto) × centavos (entero) → centavos enteros, al más cercano.
export function valorEnCentavos(cantidad, centavos) {
  const x = aEscala(cantidad) * BigInt(centavos);
  const neg = x < 0n, ab = neg ? -x : x;
  const r = (ab + ESC / 2n) / ESC;
  return Number(neg ? -r : r);
}
// Lo que escribe el dueño («2,5», « 12 », «1,250.5») → texto decimal válido, o null. La coma sola es decimal; si hay punto y coma, la coma es de miles.
export function leeCantidad(texto) {
  let t = String(texto ?? '').trim().replace(/\s/g, '');
  if (!t) return null;
  if (t.includes('.') && t.includes(',')) {
    if (t.lastIndexOf(',') < t.lastIndexOf('.')) t = t.replace(/,/g, '');
    else if (/^-?[1-9]\d{0,2}(\.\d{3})+,\d+$/.test(t)) t = t.replace(/\./g, '').replace(',', '.'); // «1.500,75»
    else return null;
  } else if (t.includes(',')) t = /^-?[1-9]\d{0,2}(,\d{3})+$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
  if (!esDecimal(t)) return null;
  return normaDecimal(t);
}
// Para mostrar: «1250.5» → «1,250.5».
export function verCantidad(v) {
  if (!esDecimal(String(v ?? ''))) return '—';
  const neg = String(v).startsWith('-'), [e, d] = String(v).replace('-', '').split('.');
  return (neg ? '-' : '') + e.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d ? '.' + d : '');
}

// ---------- dinero ----------
export function pesos(centavos) {
  if (!Number.isSafeInteger(centavos)) return '—';
  const signo = centavos < 0 ? '-' : '', n = Math.abs(centavos);
  return `${signo}RD$ ${String(Math.floor(n / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${String(n % 100).padStart(2, '0')}`;
}
// «1,250.50» → 125050. Vacío o inválido → null. Hasta 2 decimales.
export function aCentavos(texto) {
  const c = leeCentavos(texto);
  return c === null || c < 0 || c > 99_999_999_999 ? null : c;
}
export const centavosATexto = c => (Number.isSafeInteger(c) && c >= 0 ? `${Math.floor(c / 100)}.${String(c % 100).padStart(2, '0')}` : '');

// ---------- tiempo ----------
export function haceCuanto(seg) {
  if (!Number.isFinite(seg) || seg < 0) return '';
  if (seg < 60) return 'hace un momento';
  const m = Math.floor(seg / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `hace ${h} ${h === 1 ? 'hora' : 'horas'}`;
  const d = Math.floor(h / 24);
  return `hace ${d} ${d === 1 ? 'día' : 'días'}`;
}
// Edad de lo que se ve: la que dijo el servidor al responder + el tiempo que lleva en pantalla.
export function edadDatos({ instantanea, recibidoAt = 0, ahora = Date.now() } = {}) {
  if (!instantanea || !Number.isFinite(instantanea.edad_seg)) return null;
  return instantanea.edad_seg + Math.max(0, Math.round((ahora - recibidoAt) / 1000));
}
// Estado de «qué tan frescos son los datos», para el aviso de arriba. nivel: ok | viejo | sin | caja_fuera
export function estadoDatos({ instantanea, puente, recibidoAt = 0, ahora = Date.now(), sinConexion = false } = {}) {
  if (!instantanea) return { nivel: 'sin', texto: 'La Caja todavía no ha enviado sus existencias.', edad: null };
  const edad = edadDatos({ instantanea, recibidoAt, ahora });
  const hace = haceCuanto(edad);
  if (sinConexion) return { nivel: 'viejo', texto: `Sin conexión. Datos de ${hace}.`, edad };
  if (edad > VENCE_SEG) return { nivel: 'viejo', texto: `Datos de ${hace}. La Caja no los ha actualizado: las cantidades pueden haber cambiado.`, edad };
  if (puente && puente.en_linea === false) return { nivel: 'caja_fuera', texto: `Actualizado ${hace}. La Caja no está en línea ahora.`, edad };
  return { nivel: 'ok', texto: `Actualizado ${hace}.`, edad };
}

// ---------- ids ----------
export const esIdPeticion = v => typeof v === 'string' && /^[A-Za-z0-9-]{16,80}$/.test(v);
export function nuevoId() {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  const b = new Uint8Array(16); c.getRandomValues(b);
  return [...b].map(x => x.toString(16).padStart(2, '0')).join('');
}

// ---------- textos en palabras del dueño ----------
export const ESTADO_TRABAJO = Object.freeze({
  recibido: { texto: 'Esperando a la Caja', tono: 'warn', vivo: true },
  leyendo: { texto: 'Leyendo la foto…', tono: 'warn', vivo: true },
  propuesta: { texto: 'Propuesta lista para revisar', tono: 'accion', vivo: false },
  confirmado: { texto: 'Enviado a la Caja', tono: 'warn', vivo: true },
  aplicando: { texto: 'La Caja lo está registrando…', tono: 'warn', vivo: true },
  aplicado: { texto: 'Registrado en la Caja', tono: 'ok', vivo: false },
  rechazado: { texto: 'Rechazado por usted', tono: 'neutro', vivo: false },
  cancelado: { texto: 'Cancelado', tono: 'neutro', vivo: false },
  sin_cupo: { texto: 'Sin cupo para leer fotos', tono: 'neg', vivo: false },
  ilegible: { texto: 'La foto no se pudo leer', tono: 'neg', vivo: false },
  fallo_lectura: { texto: 'No se pudo leer la foto', tono: 'neg', vivo: false },
  fallo_aplicacion: { texto: 'La Caja no pudo registrarlo', tono: 'neg', vivo: false },
  vencido: { texto: 'La Caja no respondió', tono: 'neg', vivo: true },
});
// Algunos tipos de trabajo (contrato 2) hablan distinto: «leyendo» de la IA no es leer una foto.
export const TEXTOS_POR_TIPO = Object.freeze({
  contexto_ia: { recibido: 'Esperando a la Caja', leyendo: 'La IA está entendiendo el contexto…', propuesta: 'Propuesta de la IA lista para revisar', aplicado: 'Aplicado en la Caja', ilegible: 'La IA no encontró nada que proponer', fallo_lectura: 'La IA no pudo preparar una propuesta', sin_cupo: 'Sin cupo para usar la IA' },
  conteo: { recibido: 'Esperando a la Caja', aplicando: 'La Caja lo está aplicando…', aplicado: 'Listo en la Caja', fallo_aplicacion: 'La Caja no pudo aplicarlo' },
  reporte: { aplicando: 'La Caja está calculando…', aplicado: 'Reporte listo', fallo_aplicacion: 'La Caja no pudo calcular el reporte' },
  contexto: { aplicando: 'La Caja está guardando el contexto…', aplicado: 'Contexto guardado en la Caja', fallo_aplicacion: 'La Caja no pudo guardar el contexto' },
});
export function estadoTrabajo(e, tipo = null) {
  const base = ESTADO_TRABAJO[e] || { texto: 'En proceso', tono: 'neutro', vivo: false };
  const t = TEXTOS_POR_TIPO[tipo]?.[e];
  return t ? { ...base, texto: t } : base;
}
export const ESTADOS_VIVOS = Object.freeze(Object.entries(ESTADO_TRABAJO).filter(([, v]) => v.vivo).map(([k]) => k));

export const MOTIVOS = Object.freeze({
  sin_producto: 'No se encontró en su catálogo: elija el producto o créelo',
  cantidad_ilegible: 'No se leyó la cantidad',
  cantidad_ambigua: 'La cantidad se puede leer de dos formas',
  cantidad_inusual: 'Cantidad muy grande: confirme que está bien',
  costo_ilegible: 'No se leyó el costo',
  costo_derivado_del_total: 'Costo calculado del total de la línea',
  costo_en_usd: 'Viene en dólares: escriba el costo en pesos',
  no_cuadra: 'Cantidad por costo no cuadra con el total de la línea',
  producto_sin_inventario: 'Es un servicio o combo: no lleva existencias',
  'costo_distinto_>30%_del_promedio': 'El costo difiere mucho del promedio actual',
  confianza_baja: 'Lectura poco segura',
  codigo_o_nombre_repetido: 'Hay productos parecidos: elija el correcto',
  sugerido_por_parecido: 'Sugerido porque se parece: confirme que es el mismo',
  unidad_sin_factor: 'Dice caja o paquete y no sé cuántas unidades trae',
  conversion_por_aceptar: 'Viene por caja o paquete: diga si la pasa a unidades',
  factor_distinto: 'La factura y lo guardado no dicen lo mismo: confirme cuántas unidades trae',
  memoria_por_revisar: 'Lo confirmó antes, pero este renglón no viene igual: revise que sea el mismo',
});
// Por qué se sugiere un producto (campo opcional `porque` del servidor). Un código que no está aquí no se muestra.
const PORQUES = Object.freeze({
  memoria: 'Ya lo confirmó antes con este proveedor', memoria_otro_proveedor: 'Lo confirmó antes con otro proveedor', codigo: 'Mismo código', codigo_sin_ceros: 'Mismo código', codigo_proveedor: 'Mismo código del proveedor',
  sinonimo: 'Otro nombre guardado', nombre: 'Mismo nombre', abreviatura: 'Nombre parecido', medida_distinta: 'Ojo: la medida no es la misma',
});
export const porquesTexto = lista => [...new Set((lista || []).filter(k => Object.hasOwn(PORQUES, k)).map(k => PORQUES[k]))];
export const motivoTexto = m => MOTIVOS[m] || 'Revise esta línea';
export const TIPOS_FOTO = Object.freeze([['factura_proveedor', 'Factura'], ['producto', 'Producto'], ['etiqueta', 'Etiqueta']]);
// La clave `conteo` sigue igual (contrato y pruebas); solo cambia el nombre que ve el dueño: el conteo de verdad (sesiones) vive en la pestaña «Conteo».
export const MODOS = Object.freeze([['entrada', 'Entrada'], ['salida', 'Salida'], ['conteo', 'Ajustar']]);

// Estados de una propuesta que no se pueden confirmar (el servidor también los frena).
export const propuestaBloqueada = p => ['duplicado', 'ilegible'].includes(p?.estado);

// ---------- cuerpos de las peticiones: la forma exacta que acepta el servidor ----------
const base = (operacion, campos) => ({ action: 'pwaInventario', operacion, sucursal_de_trabajo: BRANCH, ...campos });
export const cuerpo = {
  existencias: ({ q = '', soloBajos = false, orden = 'nombre', pagina = 0 } = {}) => base('existencias', { q: String(q).slice(0, 60), solo_bajos: soloBajos === true, orden, pagina }),
  movimientos: (productoId, limite = 20) => base('movimientos', { producto_id: productoId, limite }),
  trabajoManual: ({ requestId, tipo, referencia = '', nota = '', lineas, corrigeId = null }) => base('trabajo_manual', {
    requestId, tipo, proveedor_id: null, referencia: String(referencia).trim(), nota: String(nota).trim(), lineas, ...(corrigeId ? { corrige_id: corrigeId } : {}),
  }),
  trabajoFoto: ({ requestId, tipoFoto, fotos, nota = '', proveedorId = null }) => base('trabajo_foto', { requestId, tipo_foto: tipoFoto, fotos, nota: String(nota).trim(), proveedor_id: proveedorId }),
  trabajos: ({ limite = 30, estado = null } = {}) => base('trabajos', { limite, ...(estado ? { estado } : {}) }),
  trabajo: id => base('trabajo', { id }),
  confirma: ({ id, version, lineas, proveedorId = null, referencia = '', nota = '' }) => base('confirma', {
    id, version_propuesta: version, lineas, proveedor_id: proveedorId, referencia: String(referencia).trim(), nota: String(nota).trim(),
  }),
  rechaza: (id, motivo) => base('rechaza', { id, motivo: String(motivo).trim() }),
  cancela: id => base('cancela', { id }),
  reintenta: id => base('reintenta', { id }),
  // ---- contrato 2: conteo, ventas sin descontar y contexto por producto (forma exacta; ver INVENTARIO-PWA.md del servidor) ----
  conteos: ({ limite = 20, estado = null } = {}) => base('conteos', { limite, ...(estado ? { estado } : {}) }),
  conteo: (id, pagina = 0) => base('conteo', { id, pagina }),
  conteoCrea: ({ requestId, nombre, alcance, categorias = [], productoIds = [], ciego = false }) => base('conteo_crea', {
    requestId, nombre: String(nombre).trim(), alcance, categorias, producto_ids: productoIds, ciego: ciego === true,
  }),
  conteoCaptura: ({ requestId, conteoId, capturas }) => base('conteo_captura', { requestId, conteo_id: conteoId, capturas }),
  conteoCierra: ({ requestId, conteoId, accion, productoIds = [] }) => base('conteo_cierra', { requestId, conteo_id: conteoId, accion, producto_ids: productoIds }),
  reporteSinDescontar: () => base('reporte_sin_descontar', {}),
  reportePide: ({ requestId, dias = 30 }) => base('reporte_pide', { requestId, dias }),
  contexto: productoId => base('contexto', { producto_id: productoId }),
  contextoGuarda: ({ requestId, productoId, texto, sinonimos = [], unidadPresentacion = '', comoDescuenta = '', equivalencias = [] }) => base('contexto_guarda', {
    requestId, producto_id: productoId, texto: String(texto).trim(), sinonimos, unidad_presentacion: String(unidadPresentacion).trim(), como_descuenta: String(comoDescuenta).trim(), equivalencias,
  }),
  trabajoContexto: ({ requestId, texto, fotos = [], productoIds = [], proveedorId = null }) => base('trabajo_contexto', {
    requestId, texto: String(texto).trim(), fotos, producto_ids: productoIds, proveedor_id: proveedorId,
  }),
  confirmaContexto: ({ id, version, lineas }) => base('confirma_contexto', { id, version_propuesta: version, lineas }),
};

// ---------- búsqueda y orden locales (la respuesta inmediata mientras el servidor contesta) ----------
export const sinTildes = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function coincide(p, q) {
  const t = sinTildes(q).trim();
  if (!t) return true;
  return t.split(/\s+/).every(w => sinTildes(p.nombre).includes(w) || sinTildes(p.codigo_barras || '').includes(w) || sinTildes(p.categoria || '').includes(w));
}
export const faltante = p => (esDecimal(p.minimo) && esDecimal(p.stock) && cmp(p.minimo, p.stock) > 0 ? aEscala(p.minimo) - aEscala(p.stock) : -1n);
export function ordena(filas, orden = 'nombre') {
  const nombre = (a, b) => sinTildes(a.nombre).localeCompare(sinTildes(b.nombre));
  const f = {
    nombre,
    faltante: (a, b) => { const x = faltante(a), y = faltante(b); return x === y ? nombre(a, b) : x < y ? 1 : -1; },
    valor: (a, b) => (b.valor_centavos || 0) - (a.valor_centavos || 0),
  }[orden] || nombre;
  return [...filas].sort(f);
}
// filtro: todo | bajo (ni agotado) | agotado. El servidor solo distingue «todo» de «bajo o agotado»; el resto se afina aquí.
export const pasaFiltro = (p, filtro) => filtro === 'bajo' ? p.estado === 'bajo' : filtro === 'agotado' ? p.estado === 'agotado' : true;
export const filtraLocal = (filas, { q = '', filtro = 'todo', orden = 'nombre' } = {}) => ordena(filas.filter(p => coincide(p, q) && pasaFiltro(p, filtro)), orden);

// ---------- líneas del registro manual ----------
// modo: entrada | salida | conteo. `ln` = lo que el dueño escribió. Devuelve { ok, tipo, lineas, resumen } o { ok:false, error }.
export function armaManual({ modo, lineas, motivo = '' }) {
  if (!['entrada', 'salida', 'conteo'].includes(modo)) return { ok: false, error: 'Elija si es entrada, salida o conteo.' };
  if (!Array.isArray(lineas) || !lineas.length) return { ok: false, error: 'Agregue al menos un producto.' };
  if (lineas.length > MAX_LINEAS_MANUAL) return { ok: false, error: `Máximo ${MAX_LINEAS_MANUAL} productos por registro.` };
  const vistos = new Set(), out = [], vista = [];
  const motivoFinal = String(motivo || '').trim() || (modo === 'conteo' ? 'Conteo físico' : '');
  if (modo !== 'entrada' && (motivoFinal.length < 3 || motivoFinal.length > 120)) return { ok: false, error: modo === 'salida' ? 'Escriba el motivo de la salida (por ejemplo: merma, regalo, consumo propio).' : 'El motivo debe tener entre 3 y 120 letras.' };
  for (const ln of lineas) {
    if (vistos.has(ln.producto_id)) return { ok: false, error: `«${ln.nombre}» aparece dos veces. Deje una sola línea.` };
    vistos.add(ln.producto_id);
    if (modo === 'entrada') {
      const cant = leeCantidad(ln.cantidad);
      if (!cant || cmp(cant, '0') <= 0 || cmp(cant, MAX_CANTIDAD) > 0) return { ok: false, error: `Revise la cantidad de «${ln.nombre}»: un número mayor que cero.` };
      let costo;
      if (String(ln.costo ?? '').trim() === '') costo = Number.isSafeInteger(ln.costo_actual) ? ln.costo_actual : null; else costo = aCentavos(ln.costo);
      if (costo === null || costo < 0 || costo > MAX_COSTO) return { ok: false, error: `Revise el costo de «${ln.nombre}» (en pesos, por unidad).` };
      out.push({ producto_id: ln.producto_id, cantidad: cant, costo_unitario_centavos: costo });
      vista.push({ nombre: ln.nombre, antes: ln.stock_visto, despues: suma(ln.stock_visto, cant), delta: cant, costo });
    } else {
      let delta;
      if (modo === 'salida') {
        const cant = leeCantidad(ln.cantidad);
        if (!cant || cmp(cant, '0') <= 0 || cmp(cant, MAX_CANTIDAD) > 0) return { ok: false, error: `Revise la cantidad de «${ln.nombre}»: un número mayor que cero.` };
        if (cmp(cant, ln.stock_visto) > 0) return { ok: false, error: `De «${ln.nombre}» quedan ${verCantidad(ln.stock_visto)}: no puede sacar ${verCantidad(cant)}.` };
        delta = normaDecimal('-' + cant);
      } else {
        const contado = leeCantidad(ln.contado);
        if (contado === null || cmp(contado, '0') < 0) return { ok: false, error: `Escriba lo que contó de «${ln.nombre}» (cero si no hay).` };
        delta = resta(contado, ln.stock_visto);
        if (cmp(delta, '0') === 0) continue; // sin diferencia: no hay nada que ajustar
        if (cmp(delta, MAX_CANTIDAD) > 0 || cmp(delta, '-' + MAX_CANTIDAD) < 0) return { ok: false, error: `La diferencia de «${ln.nombre}» es demasiado grande.` };
      }
      out.push({ producto_id: ln.producto_id, delta, stock_visto: normaDecimal(ln.stock_visto), motivo: motivoFinal });
      vista.push({ nombre: ln.nombre, antes: ln.stock_visto, despues: suma(ln.stock_visto, delta), delta });
    }
  }
  if (!out.length) return { ok: false, error: 'Lo contado coincide con las existencias: no hay nada que registrar.' };
  return { ok: true, tipo: modo === 'entrada' ? 'entrada' : 'ajuste', lineas: out, resumen: vista };
}

// ---------- unidad leída y cajas que se pasan a unidades ----------
export const MAX_FACTOR = '10000';
const PRESENTACIONES = Object.freeze({
  caja: ['caja', 'cajas', 'la', 'cj', 'cja', 'cjs', 'caja', 'cajas', 'box'],
  paquete: ['paquete', 'paquetes', 'el', 'paq', 'paqs', 'pqt', 'pqte', 'pkt', 'pack', 'paquete', 'paquetes'],
  docena: ['docena', 'docenas', 'la', 'doc', 'docs', 'dz', 'docena', 'docenas'],
  resma: ['resma', 'resmas', 'la', 'rsm', 'resma', 'resmas'],
  rollo: ['rollo', 'rollos', 'el', 'rll', 'rollo', 'rollos'],
  fardo: ['fardo', 'fardos', 'el', 'fdo', 'fardo', 'fardos'],
  empaque: ['empaque', 'empaques', 'el'],
});
const SUELTA = ['', 'u', 'un', 'ud', 'uds', 'und', 'unds', 'unid', 'unidad', 'unidades', 'uni', 'pza', 'pzas', 'pz', 'pieza', 'piezas'];
// «CJ», «Cajas», «CAJA/12» → 'caja'; unidad suelta → 'unidad'; lo que no se reconoce queda como vino (en minúsculas).
export function tipoUnidad(leida) {
  const u = (/^[a-zñ]+/.exec(sinTildes(leida).trim()) || [''])[0];
  if (SUELTA.includes(u)) return 'unidad';
  return Object.keys(PRESENTACIONES).find(k => PRESENTACIONES[k].slice(3).includes(u)) || u;
}
export const nombrePresentacion = (tipo, cantidad = '1') => { const p = PRESENTACIONES[tipo] || PRESENTACIONES.empaque; return cantidad === '1' ? p[0] : p[1]; };
export const articuloPresentacion = tipo => (PRESENTACIONES[tipo] || PRESENTACIONES.empaque)[2];
const leeFactor = v => { const f = leeCantidad(typeof v === 'number' ? String(v) : v); return f && cmp(f, '1') > 0 && cmp(f, MAX_FACTOR) <= 0 ? f : null; };
// centavos ÷ decimal → centavos, al más cercano (sin coma flotante).
const entreDecimal = (centavosEsc, div) => Number((2n * centavosEsc + div) / (2n * div));
// Cuenta de la conversión con lo que hay escrito. No cambia la línea: solo la calcula (o dice qué falta).
export function conversionDe(l) {
  const base = l.antes || l;
  const c = leeCantidad(base.cantidad), k = aCentavos(base.costo), f = leeFactor(l.factor);
  if (!f) return { error: String(l.factor ?? '').trim() ? 'Escriba un número mayor que 1 (hasta 10,000).' : '' };
  if (!c || cmp(c, '0') <= 0 || k === null) return { error: 'Falta la cantidad o el costo para hacer la cuenta.' };
  const n = aEscala(c) * aEscala(f);
  if (n % ESC !== 0n) return { error: 'La cuenta no da una cantidad exacta: revise los números.' };
  const cantidad = deEscala(n / ESC), costo = entreDecimal(BigInt(k) * ESC, aEscala(f));
  if (cmp(cantidad, MAX_CANTIDAD) > 0) return { error: 'La cantidad en unidades es demasiado grande.' };
  if (k > 0 && costo === 0) return { error: 'El costo por unidad queda en cero: revise los números.' };
  return { cantidad, costo, factor: f, antes: { cantidad: c, costo: k }, diferencia: valorEnCentavos(cantidad, costo) - valorEnCentavos(c, k) };
}
export function usaPorUnidad(l) {
  const v = conversionDe(l);
  if (!l.paquete || l.decision || v.error !== undefined) return false;
  l.antes = { cantidad: l.cantidad, costo: l.costo };
  l.cantidad = v.cantidad; l.costo = centavosATexto(v.costo); l.factor = v.factor; l.decision = 'unidad';
  return true;
}
// La cuenta de una línea ya pasada a unidades, con lo que hay escrito AHORA. `a_mano` = ya no es lo que dio la conversión (se editó o se juntó).
export function cuentaEnUnidades(l) {
  const v = conversionDe(l), cantidad = leeCantidad(l.cantidad), costo = aCentavos(l.costo);
  if (v.error !== undefined) return v;
  if (!cantidad || cmp(cantidad, '0') <= 0 || costo === null) return { error: 'Falta la cantidad o el costo para hacer la cuenta.' };
  return { ...v, ahora: { cantidad, costo, total: valorEnCentavos(cantidad, costo) }, a_mano: cantidad !== v.cantidad || costo !== v.costo };
}
export function dejaComoEsta(l) { if (!l.paquete || l.decision) return false; l.decision = 'igual'; return true; }
export function deshaceDecision(l) {
  if (!l.decision || l.juntas?.length || Number.isInteger(l.junta_en)) return false;
  if (l.antes) { l.cantidad = l.antes.cantidad; l.costo = l.antes.costo; l.antes = null; }
  l.decision = null;
  return true;
}
// Costo de hoy contra el de la factura. null = no se sabe el costo actual, o todavía no se decidió si es caja o unidad.
export function comparaCosto(l) {
  const a = l.costo_actual, n = aCentavos(l.costo);
  if (!l.producto_id || l.crear || !Number.isSafeInteger(a) || a < 0 || n === null || (l.paquete && !l.decision)) return null;
  if (a === 0) return { antes: 0, nuevo: n, pct: null, sube: false, baja: false };
  const d = n - a, pct = Math.sign(d) * Math.floor((Math.abs(d) * 200 + a) / (2 * a));
  return { antes: a, nuevo: n, pct, sube: d * 100 > 10 * a, baja: -d * 100 > 30 * a };
}
// Costo de hoy del producto elegido: el que mandó el servidor al abrir la propuesta (línea o candidato) y, si no vino, el de la lista del teléfono.
export function costoDeHoy(l, catalogo) {
  if (!l.producto_id) return null;
  const del = l.producto_id === l.leido_id ? l.costo_servidor : l.candidatos.find(c => c.id === l.producto_id)?.costo_actual_centavos;
  return [del, catalogo?.get(l.producto_id)?.costo_centavos].find(k => Number.isSafeInteger(k)) ?? null;
}
const faltaVerCosto = l => comparaCosto(l)?.baja === true && l.costo_visto !== aCentavos(l.costo);

// ---------- propuesta por foto: de lo que leyó la Caja a lo que el dueño edita ----------
const codigos = v => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []);
// ¿El servidor demuestra que admite `factor` y `recordar`? Solo si él mismo manda los campos nuevos o lo declara en `capacidades`.
function admiteMemoria(trabajo) {
  const p = trabajo.propuesta, trae = o => !!o && (Object.hasOwn(o, 'porque') || Object.hasOwn(o, 'factor'));
  return [trabajo.capacidades, p.capacidades].some(c => Array.isArray(c) && c.includes('factor') && c.includes('recordar'))
    || (p.lineas || []).some(l => trae(l) || trae(l.producto) || (l.producto?.candidatos || []).some(trae));
}
const DE_CAJA = ['unidad_sin_factor', 'conversion_por_aceptar'];
export function editableDePropuesta(trabajo) {
  const p = trabajo?.propuesta;
  if (!p) return null;
  const lineas = (p.lineas || []).map(l => ({
    linea_id: l.linea_id, texto: l.texto_leido || '', producto_id: l.producto?.id ?? null, nombre: l.producto?.nombre || l.texto_leido || '',
    candidatos: (l.producto?.candidatos || []).slice(0, 3), coincidencia: l.producto?.coincidencia || 'ninguna',
    cantidad: l.cantidad ?? '', costo: Number.isSafeInteger(l.costo_unitario_centavos) ? centavosATexto(l.costo_unitario_centavos) : '',
    total_linea: Number.isSafeInteger(l.total_linea_centavos) ? l.total_linea_centavos : null,
    motivos: Array.isArray(l.motivos) ? l.motivos : [], dudosa: l.dudosa === true, incluida: true, revisada: l.dudosa !== true, crear: null,
    unidad: l.unidad_leida || null, tipo_unidad: tipoUnidad(l.unidad_leida), factor: leeFactor(l.factor) || '', porque: [...codigos(l.porque), ...codigos(l.producto?.porque)],
    paquete: false, decision: null, antes: null, elegida: false, recordar: true, leido_id: l.producto?.id ?? null, costo_servidor: l.costo_actual_centavos ?? null, costo_actual: l.costo_actual_centavos ?? null, costo_visto: null, aceptada: false, juntas: [], junta_en: null,
  }));
  lineas.forEach((l, i) => {
    const s = p.lineas[i];
    // La unidad pudo venir pegada a la cantidad («2 CAJAS»): entonces solo el servidor la sabe.
    if (!String(l.unidad ?? '').trim() && s.unidad_normalizada) l.tipo_unidad = tipoUnidad(s.unidad_normalizada);
    // Lo que el emparejador solo SUGIERE nunca entra en «Aceptar los listos», aunque el servidor no lo marque como dudoso.
    if (l.motivos.includes('sugerido_por_parecido') || l.porque.includes('medida_distinta')) { l.dudosa = true; l.revisada = false; }
    if (!Object.hasOwn(PRESENTACIONES, l.tipo_unidad) && (l.factor || l.motivos.includes('unidad_sin_factor'))) l.tipo_unidad = 'empaque';
    // «Trae 1»: la caja misma es la unidad de venta; no hay nada que pasar.
    const trae = leeCantidad(typeof s.factor === 'number' ? String(s.factor) : s.factor);
    l.paquete = Object.hasOwn(PRESENTACIONES, l.tipo_unidad) && !(trae && cmp(trae, '1') === 0);
    if (l.paquete && !l.factor && !l.motivos.includes('unidad_sin_factor')) l.motivos = [...l.motivos, 'unidad_sin_factor'];
    // Sin saber cuántas trae, el servidor comparó el costo de la caja con el de una unidad: ese aviso no vale. Al pasarla a unidades, `comparaCosto` lo mira bien.
    if (l.motivos.includes('unidad_sin_factor')) l.motivos = l.motivos.filter(m => m !== 'costo_distinto_>30%_del_promedio');
    // El servidor marca dudosa toda caja. Si esa es la única duda, se resuelve al tocar «Usar por unidad» o «Dejar como está»; no se pide otro toque.
    if (l.paquete && l.dudosa && l.motivos.length && l.motivos.every(m => DE_CAJA.includes(m))) { l.dudosa = false; l.revisada = true; }
  });
  return {
    id: trabajo.id, version: trabajo.version_propuesta, estado: p.estado, resumen: p.resumen || '', documento: p.documento || null,
    proveedor_id: p.documento?.proveedor?.proveedor_id ?? null, proveedor_texto: p.documento?.proveedor?.texto_leido || '',
    referencia: p.documento?.numero || trabajo.referencia || '', nota: trabajo.nota || '', avisos: p.plausibilidad?.avisos || [], fallos: p.plausibilidad?.fallos || [],
    duplicado: p.duplicado || null, lineas, gasto_sugerido: p.gasto_sugerido || null,
    admite: admiteMemoria(trabajo), solo: null,
  };
}
// Lo que ya no hace falta decir: elegida la salida de la caja, su motivo desaparece de la línea.
export const motivosVivos = l => l.motivos.filter(m => ![...DE_CAJA, 'factor_distinto'].includes(m) || (l.paquete && !l.decision));
// Lo que falta en UNA línea incluida (vacía = lista).
export function pendientesDeLinea(l) {
  const out = [], nom = l.nombre || l.texto || l.linea_id;
  if (l.crear) {
    if (String(l.crear.nombre || '').trim().length < 1 || String(l.crear.nombre).length > 120) out.push(`Falta el nombre del producto nuevo «${nom}».`);
    if (String(l.crear.codigo_barras || '').trim() && !/^\d{6,20}$/.test(String(l.crear.codigo_barras).trim())) out.push(`El código de barras de «${nom}» debe tener entre 6 y 20 números.`);
    const pv = aCentavos(l.crear.precio);
    if (pv === null || pv <= 0 || pv > 1_000_000_000) out.push(`Falta el precio de venta de «${nom}».`);
  } else if (!l.producto_id) out.push(`Elija el producto de «${nom}» o créelo.`);
  if (l.motivos.includes('producto_sin_inventario')) out.push(`«${nom}» es un servicio o combo: quítelo o elija otro producto.`);
  const cant = leeCantidad(l.cantidad);
  if (!cant || cmp(cant, '0') <= 0 || cmp(cant, MAX_CANTIDAD) > 0) out.push(`Revise la cantidad de «${nom}».`);
  const costo = aCentavos(l.costo);
  if (costo === null || costo > MAX_COSTO) out.push(`Falta el costo de «${nom}» (en pesos, por unidad).`);
  if (l.paquete && !l.decision) out.push(`«${nom}» viene por ${nombrePresentacion(l.tipo_unidad)}: pásela a unidades o déjela como está.`);
  if (faltaVerCosto(l)) out.push(`El costo de «${nom}» bajó mucho: revíselo.`);
  if (l.dudosa && !l.revisada) out.push(`Revise «${nom}» y márquela como revisada.`);
  return out;
}
// ¿Qué falta para poder confirmar? Devuelve lista de pendientes (vacía = se puede).
export function pendientesDePropuesta(prop) {
  const out = [];
  if (!prop) return ['No hay propuesta.'];
  if (propuestaBloqueada(prop)) return [prop.estado === 'duplicado' ? 'Parece una factura ya registrada: rechácela o registre a mano.' : 'La foto no se leyó: rechácela o registre a mano.'];
  const incl = prop.lineas.filter(l => l.incluida);
  if (!incl.length) out.push('Deje al menos una línea.');
  for (const l of incl) out.push(...pendientesDeLinea(l));
  const ids = incl.filter(l => l.producto_id && !l.crear).map(l => l.producto_id);
  if (new Set(ids).size !== ids.length) out.push('Un producto aparece en dos líneas: junte las cantidades.');
  const nombresNuevos = incl.filter(l => l.crear).map(l => sinTildes(l.crear.nombre).trim());
  if (new Set(nombresNuevos).size !== nombresNuevos.length) out.push('Dos productos nuevos tienen el mismo nombre.');
  return [...new Set(out)];
}
// ---------- facturas largas: qué está listo, aceptar lo listo y juntar repetidos ----------
export const repetidaCon = (prop, i) => { const l = prop.lineas[i]; return l?.incluida && l.producto_id && !l.crear ? prop.lineas.findIndex((x, j) => j !== i && x.incluida && !x.crear && x.producto_id === l.producto_id) : -1; };
export const lineaLista = (prop, i) => prop.lineas[i].incluida && !pendientesDeLinea(prop.lineas[i]).length && repetidaCon(prop, i) < 0;
export function cuentaLineas(prop) {
  const n = { total: prop.lineas.length, listas: 0, faltan: 0, fuera: 0, por_aceptar: 0 };
  prop.lineas.forEach((l, i) => {
    if (!l.incluida) n.fuera += 1;
    else if (lineaLista(prop, i)) { n.listas += 1; if (!l.dudosa && !l.aceptada) n.por_aceptar += 1; } else n.faltan += 1;
  });
  return n;
}
// Recoge las que ya están listas y NUNCA fueron dudosas. No registra nada: eso solo lo hace «Confirmar».
export function aceptaListas(prop) {
  let n = 0;
  prop.lineas.forEach((l, i) => { if (!l.dudosa && !l.aceptada && lineaLista(prop, i)) { l.aceptada = true; n += 1; } });
  return n;
}
const unidadFinal = l => (!l.paquete || l.decision === 'unidad' ? (l.paquete ? 'unidad' : l.tipo_unidad) : l.decision === 'igual' ? l.tipo_unidad : null);
// Juntar la línea j con la i (la primera se queda): cantidades sumadas y costo promedio ponderado. Solo calcula.
export function juntaDe(prop, i, j) {
  const [a, b] = [Math.min(i, j), Math.max(i, j)].map(x => prop.lineas[x]);
  if (!a || !b || a === b || !a.incluida || !b.incluida || a.crear || b.crear || !a.producto_id || a.producto_id !== b.producto_id) return { error: 'Estas líneas no son del mismo producto.' };
  if ([a, b].some(l => pendientesDeLinea(l).length)) return { error: 'Revise primero las dos líneas para poder juntarlas.' };
  if (unidadFinal(a) !== unidadFinal(b)) return { error: 'Una viene por caja o paquete y la otra no: páselas a la misma unidad para juntarlas.' };
  const qa = aEscala(leeCantidad(a.cantidad)), qb = aEscala(leeCantidad(b.cantidad)), ka = aCentavos(a.costo), kb = aCentavos(b.costo);
  const cantidad = deEscala(qa + qb), costo = entreDecimal(qa * BigInt(ka) + qb * BigInt(kb), qa + qb);
  if (cmp(cantidad, MAX_CANTIDAD) > 0) return { error: 'La cantidad junta es demasiado grande.' };
  return { cantidad, costo, partes: [deEscala(qa), deEscala(qb)], diferencia: valorEnCentavos(cantidad, costo) - valorEnCentavos(deEscala(qa), ka) - valorEnCentavos(deEscala(qb), kb) };
}
export function juntaLineas(prop, i, j) {
  const v = juntaDe(prop, i, j);
  if (v.error !== undefined) return false;
  const ia = Math.min(i, j), ib = Math.max(i, j), a = prop.lineas[ia], b = prop.lineas[ib];
  a.juntas.push({ j: ib, cantidad: a.cantidad, costo: a.costo });
  a.cantidad = v.cantidad; a.costo = centavosATexto(v.costo); a.aceptada = false;
  b.incluida = false; b.junta_en = ia;
  return true;
}
// Deshace la junta de la línea j (y las que se hicieron después sobre la misma línea).
export function separaLinea(prop, j) {
  const b = prop.lineas[j], a = prop.lineas[b?.junta_en];
  if (!a || !a.juntas.some(x => x.j === j)) return false;
  for (let fin = false; !fin;) {
    const x = a.juntas.pop(), o = prop.lineas[x.j];
    a.cantidad = x.cantidad; a.costo = x.costo; o.incluida = true; o.junta_en = null; o.aceptada = false; fin = x.j === j;
  }
  a.aceptada = false;
  return true;
}
// La suma puede diferir del total de la factura por redondeo: 1 centavo por línea y medio centavo por cada unidad convertida o promediada.
export function sumaDifiere(prop) {
  const total = prop.documento?.total_centavos;
  if (!Number.isSafeInteger(total)) return false;
  const incl = prop.lineas.filter(l => l.incluida);
  let medios = 0n;
  for (const l of incl) if (l.decision === 'unidad' || l.juntas.length) { const c = leeCantidad(l.cantidad); if (c) medios += aEscala(c); }
  return BigInt(Math.abs(total - totalLineas(prop)) - incl.length) * 2n * ESC > medios;
}

// Cuerpo de `confirma`: solo las líneas incluidas, con las claves exactas y aceptada:true. `factor` y `recordar` viajan únicamente si el
// servidor demostró que los admite; con uno viejo el cuerpo es el de siempre, clave por clave.
export function lineasConfirma(prop) {
  return prop.lineas.filter(l => l.incluida).map(l => ({
    linea_id: l.linea_id,
    producto_id: l.crear ? null : l.producto_id,
    crear_producto: l.crear ? { nombre: String(l.crear.nombre).trim(), codigo_barras: String(l.crear.codigo_barras || '').trim() || null, precio_final_centavos: aCentavos(l.crear.precio) } : null,
    cantidad: leeCantidad(l.cantidad),
    costo_unitario_centavos: aCentavos(l.costo),
    aceptada: true,
    ...(prop.admite && l.decision === 'unidad' ? { factor: l.factor } : {}),
    ...(prop.admite && l.elegida && !l.crear ? { recordar: l.recordar === true } : {}),
  }));
}
export function totalLineas(prop) {
  let t = 0;
  for (const l of prop.lineas.filter(x => x.incluida)) {
    const c = leeCantidad(l.cantidad), k = aCentavos(l.costo);
    if (c && k !== null) t += valorEnCentavos(c, k);
  }
  return t;
}

// ---------- el servidor habla en 4xx claros; todo lo demás no dice si se guardó ----------
export const SIN_CERTEZA = 'No se pudo confirmar si llegó. No se duplica: puede volver a intentarlo.';
// La nube aún no tiene el inventario: rechaza la petición antes de pasarla, así que no se guardó nada. Un 5xx normal no lo prueba.
export const sinServicio = e => e?.code === 'migration_in_progress';
// ¿El fallo prueba que el servidor NO guardó nada? (rechazo explícito con explicación). Los fallos de red o 5xx no lo prueban.
export function rechazoDefinitivo(error) {
  if (sinServicio(error)) return true;
  const s = Number(error?.status);
  const msg = String(error?.message || '');
  return s >= 400 && s < 500 && ![401, 403, 408, 429].includes(s) && msg.length > 0 && (!/^[a-z_]+$/.test(msg) || Object.hasOwn(MENSAJES_CODIGO, msg));
}
export const mensajeDe = (e, porDefecto = 'No se pudo completar. No se registró nada.') => {
  if (sinServicio(e)) return MENSAJES_CODIGO.migration_in_progress;
  const m = String(e?.message || '').trim();
  return (m && m.length < 300 && !/^[a-z_]+$/.test(m) ? m : porDefecto).slice(0, 300);
};

// =====================================================================================================================
// Contrato 2: conteo, restablecimiento (se aplica SOLO en la Caja), «ventas sin descontar» y contexto por producto con IA.
// Aquí solo hay piezas puras. La PWA cuenta y propone; la Caja aplica, con vista previa y confirmación del dueño.
// =====================================================================================================================
export const MAX_CAPTURAS_LOTE = 60;
export const MAX_CONTEXTO = 1000, MAX_SINONIMOS = 8, MAX_EQUIVALENCIAS = 6, MAX_TEXTO_IA = 2000, MAX_FOTOS_IA = 3, MAX_ACCIONES_IA = 40;
export const DIAS_REPORTE = Object.freeze([[7, '7 días'], [30, '30 días'], [90, '90 días']]);
export const ALCANCES = Object.freeze([['todo', 'Todo el inventario'], ['categoria', 'Por categoría'], ['lista', 'Productos que elija']]);
export const ESTADOS_CONTEO = Object.freeze({
  contando: { texto: 'Contando', tono: 'warn' },
  revision: { texto: 'En revisión', tono: 'accion' },
  aplicado: { texto: 'Aplicado en la Caja', tono: 'ok' },
  cancelado: { texto: 'Cancelado', tono: 'neutro' },
});
export const estadoConteo = e => ESTADOS_CONTEO[e] || { texto: 'En proceso', tono: 'neutro' };

// ---------- multiplicación decimal exacta (equivalencias: «3 cajas» × 12) ----------
export function mulDecimal(a, b) {
  const x = aEscala(a) * aEscala(b), neg = x < 0n, ab = neg ? -x : x;
  const r = (ab + ESC / 2n) / ESC;
  return deEscala(neg ? -r : r);
}
export const absDecimal = v => (String(v).startsWith('-') ? String(v).slice(1) : String(v));

// ---------- teclado numérico grande ----------
// Teclas: '0'..'9', '.', ',', 'borrar', 'limpiar'. Sin negativos. La coma o el punto solo se aceptan en productos a granel.
export const MAX_ENTEROS_TECLADO = 6;   // 100000 es el máximo del contrato
export const MAX_DECIMALES_TECLADO = 3;
export function teclaNumerica(actual, tecla, { granel = false } = {}) {
  const t = String(actual ?? '');
  if (tecla === 'borrar') return t.slice(0, -1);
  if (tecla === 'limpiar') return '';
  if (tecla === '.' || tecla === ',') return !granel || t.includes('.') ? t : (t === '' ? '0' : t) + '.';
  if (!/^\d$/.test(String(tecla))) return t;
  const [ent, dec] = t.split('.');
  if (dec !== undefined) { if (dec.length >= MAX_DECIMALES_TECLADO) return t; } else if (ent.length >= MAX_ENTEROS_TECLADO && ent !== '0') return t;
  return t === '0' ? String(tecla) : t + tecla;
}
// Lo que el dueño dejó escrito → cantidad válida para contar, o el motivo en sus palabras.
export function leeConteo(texto, { granel = false } = {}) {
  const t = String(texto ?? '').trim().replace(/[.,]$/, '');
  if (!t) return { ok: false, error: 'Escriba la cantidad contada (cero si no hay).' };
  if (t.includes('-')) return { ok: false, error: 'La cantidad contada no puede ser negativa.' };
  const v = leeCantidad(t);
  if (v === null) return { ok: false, error: 'Escriba un número válido, por ejemplo 12 o 2,5.' };
  if (!granel && v.includes('.')) return { ok: false, error: 'Este producto se cuenta en piezas enteras. Si se cuenta con decimales, active «Con decimales».' };
  if (cmp(v, MAX_CANTIDAD) > 0) return { ok: false, error: 'Esa cantidad es demasiado grande. Revise el número.' };
  return { ok: true, cantidad: v };
}
// «3 caja» con la equivalencia {factor:'12'} → 36 de la unidad del producto.
export function convierteEquivalencia(cantidad, equivalencia) {
  if (!equivalencia) return { ok: true, cantidad: normaDecimal(cantidad) };
  if (!esDecimal(String(equivalencia.factor)) || cmp(equivalencia.factor, '0') <= 0) return { ok: false, error: 'La equivalencia no tiene una cantidad válida.' };
  const v = mulDecimal(cantidad, equivalencia.factor);
  if (cmp(v, MAX_CANTIDAD) > 0) return { ok: false, error: 'Esa cantidad es demasiado grande. Revise el número.' };
  return { ok: true, cantidad: v };
}
// «fija»: lo escrito es el total. «suma»: se agrega a lo ya contado.
export const aplicaModo = (actual, entrada, modo) => (modo === 'suma' ? suma(actual ?? '0', entrada) : normaDecimal(entrada));
// Un producto se cuenta con decimales si lo que ya se sabe de él los tiene (existencia, mínimo, esperado).
export const esGranel = (...valores) => valores.some(v => /^-?\d+\.\d*[1-9]\d*$/.test(String(v ?? '')));

// Una captura = lo que viaja al servidor. `contado_en` en UTC con Z.
export function armaCaptura({ productoId, cantidad, modo, contadoEn }) {
  if (!['fija', 'suma'].includes(modo)) throw new Error('Modo de captura inválido.');
  return { producto_id: productoId, cantidad: normaDecimal(cantidad), modo, contado_en: contadoEn };
}
// Dos capturas del MISMO producto dentro de un lote que aún no se envió se funden en una (el servidor rechaza el producto repetido en un lote).
export function fusionaCaptura(prev, nueva) {
  if (!prev) return { ok: true, captura: nueva };
  let cap;
  if (nueva.modo === 'fija') cap = { ...nueva };
  else cap = { ...nueva, modo: prev.modo, cantidad: suma(prev.cantidad, nueva.cantidad) };
  if (cmp(cap.cantidad, MAX_CANTIDAD) > 0) return { ok: false, error: 'La suma de lo contado de este producto es demasiado grande. Revise las cantidades.' };
  return { ok: true, captura: cap };
}

// ---------- diferencias ----------
export const diferenciaConteo = (contado, esperado) => (esDecimal(String(contado ?? '')) && esDecimal(String(esperado ?? '')) ? resta(contado, esperado) : null);
export function signoDiferencia(dif) {
  if (!esDecimal(String(dif ?? ''))) return 'sin';
  const c = cmp(dif, '0');
  return c === 0 ? 'igual' : c > 0 ? 'sobra' : 'falta';
}
export const textoDiferencia = dif => ({ sin: '', igual: 'Cuadra', sobra: 'Sobra', falta: 'Falta' })[signoDiferencia(dif)];
// Valor de una diferencia al costo: el del servidor si lo trae; si no, con el costo conocido.
export function valorDiferencia(linea, costoCentavos) {
  if (Number.isSafeInteger(linea?.valor_centavos)) return linea.valor_centavos;
  if (esDecimal(String(linea?.diferencia ?? '')) && Number.isSafeInteger(costoCentavos)) return valorEnCentavos(linea.diferencia, costoCentavos);
  return null;
}
// Las diferencias que cuestan más, primero; luego las de más unidades; luego por nombre.
export function ordenaDiferencias(filas) {
  const ab = f => Math.abs(f.valor ?? 0);
  const un = f => (esDecimal(String(f.diferencia ?? '')) ? aEscala(absDecimal(f.diferencia)) : 0n);
  return [...filas].sort((a, b) => ab(b) - ab(a) || (un(b) > un(a) ? 1 : un(b) < un(a) ? -1 : 0) || sinTildes(a.nombre).localeCompare(sinTildes(b.nombre)));
}
export function resumenDiferencias(filas) {
  const r = { con_diferencia: 0, sobran: 0, faltan: 0, valor_sobrante: 0, valor_faltante: 0, valor_neto: 0 };
  for (const f of filas) {
    const s = signoDiferencia(f.diferencia);
    if (s !== 'sobra' && s !== 'falta') continue;
    r.con_diferencia++;
    const v = Number.isSafeInteger(f.valor) ? f.valor : 0;
    if (s === 'sobra') { r.sobran++; r.valor_sobrante += v; } else { r.faltan++; r.valor_faltante += v; }
    r.valor_neto += v;
  }
  return r;
}
export function progresoDe(conteo) {
  const total = Number(conteo?.progreso?.total) || 0, contados = Math.min(total, Number(conteo?.progreso?.contados) || 0);
  return { contados, total, pct: total ? Math.round((contados / total) * 100) : 0 };
}
export const conteoOculto = c => c?.ciego === true && c?.estado === 'contando';

// ---------- ventas sin descontar ----------
export const CAUSAS_VENTA = Object.freeze({
  control_apagado: 'El producto no tenía el control de inventario encendido',
  fuera_de_catalogo: 'La venta es de un producto que ya no está en el catálogo',
  combo_sin_componentes: 'Es un combo sin materiales definidos',
  componente_sin_control: 'Un material del combo no controla inventario',
  componente_inactivo: 'Un material del combo estaba inactivo',
  venta_migrada: 'Es una venta vieja, de antes del libro de movimientos',
  descuento_parcial: 'Se descontó solo una parte',
  combo_sin_armar: 'Es un combo que todavía no se ha armado',
  receta_circular_o_profunda: 'La receta del combo se repite a sí misma o tiene demasiados niveles',
  sin_causa_aparente: 'No se encontró la causa',
});
export const causaTexto = c => CAUSAS_VENTA[c] || 'Otra causa';

// ---------- contexto por producto ----------
export const ACCIONES_CONTEXTO = Object.freeze({
  modificar_contexto: 'Contexto del producto',
  agregar_equivalencia: 'Equivalencia',
  crear_producto: 'Producto nuevo',
  modificar_producto: 'Cambio de datos del producto',
  definir_receta: 'Receta del combo',
});
export const MOTIVOS_CONTEXTO = Object.freeze({
  producto_ambiguo: 'Hay más de un producto parecido: elija el correcto',
  nombre_parecido_existente: 'Ya existe un producto con un nombre parecido: confirme que no es el mismo',
  codigo_barras_repetido: 'Ese código de barras ya lo usa otro producto',
  receta_reemplaza_existente: 'Esta receta reemplaza la que el combo ya tiene',
  receta_circular: 'La receta se contiene a sí misma',
  campo_ignorado_precio: 'La IA mencionó un precio: no se usa. El precio se pone en la Caja',
  campo_ignorado_stock: 'La IA mencionó una existencia: no se usa. Las existencias solo cambian con un conteo o un ajuste',
  confianza_baja: 'La IA no está segura de esto',
  sin_producto: 'No se encontró el producto en su catálogo: elíjalo o créelo',
  unidad_dudosa: 'La unidad no quedó clara: revísela',
});
export const motivoContextoTexto = m => MOTIVOS_CONTEXTO[m] || 'Revise esta línea';
export const CONFIANZAS = Object.freeze({ alta: 'Segura', media: 'Revisar', baja: 'Poco segura' });
export const TIPOS_PRODUCTO_IA = Object.freeze([['producto', 'Producto'], ['combo', 'Combo']]);
export const CAMPOS_PRODUCTO = Object.freeze([
  ['nombre', 'Nombre', 'texto'], ['codigo_barras', 'Código de barras', 'texto'], ['categoria', 'Categoría', 'texto'], ['unidad_medida', 'Unidad', 'texto'],
  ['stock_minimo', 'Mínimo para avisar', 'decimal'], ['venta_granel', 'Se vende a granel', 'bool'], ['usa_inventario', 'Lleva control de inventario', 'bool'],
]);

// Defensa en la pantalla: nada que parezca una clave de proveedor sale del teléfono ni se escribe aquí (las claves solo viven en la Caja).
const PATRONES_CLAVE = [/AIza[0-9A-Za-z_-]{20,}/, /\bsk-[A-Za-z0-9_-]{16,}/, /\bghp_[A-Za-z0-9]{20,}/, /\bxox[abprs]-[A-Za-z0-9-]{10,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\bBearer\s+[A-Za-z0-9._~+/-]{12,}/i,
  /["']?(?:api[_-]?key|x-goog-api-key|authorization)["']?\s*[:=]\s*["']?[A-Za-z0-9._~+/-]{12,}/i];
export const pareceClave = texto => PATRONES_CLAVE.some(p => p.test(String(texto ?? '')));
export const AVISO_CLAVE = 'Eso parece una clave. Las claves solo viven en la Caja: no se escriben ni se guardan aquí. Quítela del texto.';

const norm = t => sinTildes(t).replace(/[^a-z0-9]+/g, ' ').trim();
const lista = (v, sep = /[,\n;]/) => [...new Set(String(v ?? '').split(sep).map(x => x.trim()).filter(Boolean))];
export const sinonimosDeTexto = lista;

// Contexto escrito a mano → datos validados (mismos límites que el servidor).
export function validaContextoManual({ texto, sinonimos, unidad_presentacion = '', como_descuenta = '', equivalencias = [] }) {
  const t = String(texto ?? '').trim();
  if (!t) return { ok: false, error: 'Escriba qué es este producto y cómo se maneja (por ejemplo: «Papel brillante 4x6, se vende por paquete de 100»).' };
  if (t.length > MAX_CONTEXTO) return { ok: false, error: `El texto es muy largo (máximo ${MAX_CONTEXTO} letras).` };
  const sin = Array.isArray(sinonimos) ? sinonimos.map(x => String(x).trim()).filter(Boolean) : lista(sinonimos);
  if (sin.length > MAX_SINONIMOS) return { ok: false, error: `Máximo ${MAX_SINONIMOS} nombres alternos.` };
  if (sin.some(x => x.length > 40)) return { ok: false, error: 'Cada nombre alterno debe tener menos de 40 letras.' };
  if (new Set(sin.map(norm)).size !== sin.length) return { ok: false, error: 'Hay un nombre alterno repetido.' };
  const unidad = String(unidad_presentacion ?? '').trim(), desc = String(como_descuenta ?? '').trim();
  if (unidad.length > 40) return { ok: false, error: 'La presentación debe tener menos de 40 letras.' };
  if (desc.length > 200) return { ok: false, error: '«Cómo descuenta» debe tener menos de 200 letras.' };
  if (pareceClave([t, ...sin, unidad, desc].join(' '))) return { ok: false, error: AVISO_CLAVE };
  const eqs = [];
  for (const e of equivalencias || []) {
    const nombre = String(e.nombre_alterno ?? '').trim(), und = String(e.unidad_alterna ?? '').trim(), factor = leeCantidad(e.factor);
    if (!nombre && !und && !String(e.factor ?? '').trim()) continue; // fila vacía
    if (!nombre || nombre.length > 40) return { ok: false, error: 'Cada equivalencia necesita un nombre (por ejemplo «caja»).' };
    if (!und || und.length > 20) return { ok: false, error: `Escriba la unidad de la equivalencia «${nombre}» (por ejemplo «hojas»).` };
    if (!factor || cmp(factor, '0') <= 0 || cmp(factor, MAX_CANTIDAD) > 0) return { ok: false, error: `Escriba cuántas unidades trae «${nombre}» (un número mayor que cero).` };
    eqs.push({ nombre_alterno: nombre, factor, unidad_alterna: und });
  }
  if (eqs.length > MAX_EQUIVALENCIAS) return { ok: false, error: `Máximo ${MAX_EQUIVALENCIAS} equivalencias.` };
  if (new Set(eqs.map(e => norm(e.nombre_alterno))).size !== eqs.length) return { ok: false, error: 'Una equivalencia aparece dos veces.' };
  return { ok: true, datos: { texto: t, sinonimos: sin, unidad_presentacion: unidad, como_descuenta: desc, equivalencias: eqs } };
}

// ---------- propuesta de contexto de la IA: de lo que devolvió la Caja a lo que el dueño edita ----------
const aTextoBool = v => v === true;
function editableDatos(accion, d) {
  switch (accion) {
    case 'modificar_contexto': return { texto: d.texto ?? '', sinonimos: (d.sinonimos || []).join(', '), unidad_presentacion: d.unidad_presentacion ?? '', como_descuenta: d.como_descuenta ?? '' };
    case 'agregar_equivalencia': return { nombre_alterno: d.nombre_alterno ?? '', factor: d.factor ?? '', unidad_alterna: d.unidad_alterna ?? '' };
    case 'crear_producto': return { nombre: d.nombre ?? '', codigo_barras: d.codigo_barras ?? '', categoria: d.categoria ?? '', tipo: d.tipo ?? 'producto', unidad_medida: d.unidad_medida ?? '',
      venta_granel: aTextoBool(d.venta_granel), usa_inventario: d.usa_inventario !== false, stock_minimo: d.stock_minimo ?? '0' };
    case 'modificar_producto': {
      const c = {};
      for (const [k, v] of Object.entries(d.cambios || {})) c[k] = typeof v === 'boolean' ? v : v === null ? '' : String(v);
      return { cambios: c };
    }
    case 'definir_receta': return { componentes: (d.componentes || []).map(x => ({ producto_id: x.producto_id ?? null, nuevo_ref: x.nuevo_ref ?? null, cantidad: x.cantidad ?? '', quitado: false })) };
    default: return {};
  }
}
export function editableDeContexto(trabajo) {
  const p = trabajo?.propuesta;
  if (!p || p.formato !== 'inventario-contexto-propuesta-v1') return null;
  return {
    id: trabajo.id, version: trabajo.version_propuesta, estado: p.estado, resumen: p.resumen || '',
    lineas: (p.acciones || []).map(a => ({
      linea_id: a.linea_id, accion: a.accion, producto_id: a.producto?.id ?? null, nombre: a.producto?.nombre || '', candidatos: (a.producto?.candidatos || []).slice(0, 5),
      datos: editableDatos(a.accion, a.datos || {}), motivos: Array.isArray(a.motivos) ? a.motivos : [], confianza: a.confianza || 'baja', incluida: true,
      revisada: a.confianza === 'alta' && !(a.motivos || []).length,
    })),
  };
}
export const propuestaVacia = prop => !prop || !prop.lineas.length;

const decOk = v => { const x = leeCantidad(v); return x !== null && cmp(x, '0') >= 0 && cmp(x, MAX_CANTIDAD) <= 0; };
// ¿Qué falta para confirmar? Lista de pendientes en palabras del dueño (vacía = se puede).
export function pendientesDeContexto(prop) {
  if (!prop) return ['No hay propuesta.'];
  const out = [], incl = prop.lineas.filter(l => l.incluida);
  if (!incl.length) return ['Deje al menos una línea, o rechace la propuesta.'];
  const nuevas = new Map(incl.filter(l => l.accion === 'crear_producto').map(l => [l.linea_id, l]));
  const etiqueta = l => `${ACCIONES_CONTEXTO[l.accion]}${l.nombre ? ` de «${l.nombre}»` : ''}`;
  for (const l of incl) {
    const d = l.datos, et = etiqueta(l);
    if (l.accion !== 'crear_producto' && !l.producto_id) out.push(`Elija el producto de la línea «${ACCIONES_CONTEXTO[l.accion]}»${l.nombre ? ` (${l.nombre})` : ''}.`);
    if (l.accion === 'modificar_contexto') {
      const t = String(d.texto).trim(), sin = lista(d.sinonimos);
      if (!t || t.length > MAX_CONTEXTO) out.push(`${et}: el texto debe tener entre 1 y ${MAX_CONTEXTO} letras.`);
      if (sin.length > MAX_SINONIMOS || sin.some(x => x.length > 40) || new Set(sin.map(norm)).size !== sin.length) out.push(`${et}: máximo ${MAX_SINONIMOS} nombres alternos, sin repetir y cortos.`);
      if (String(d.unidad_presentacion).trim().length > 40 || String(d.como_descuenta).trim().length > 200) out.push(`${et}: la presentación o «cómo descuenta» es muy larga.`);
    } else if (l.accion === 'agregar_equivalencia') {
      const f = leeCantidad(d.factor);
      if (!String(d.nombre_alterno).trim() || String(d.nombre_alterno).trim().length > 40) out.push(`${et}: falta el nombre de la equivalencia.`);
      if (!String(d.unidad_alterna).trim() || String(d.unidad_alterna).trim().length > 20) out.push(`${et}: falta la unidad.`);
      if (!f || cmp(f, '0') <= 0 || cmp(f, MAX_CANTIDAD) > 0) out.push(`${et}: la cantidad que trae debe ser mayor que cero.`);
    } else if (l.accion === 'crear_producto') {
      const nom = String(d.nombre).trim();
      if (!nom || nom.length > 120) out.push(`Producto nuevo: falta el nombre (hasta 120 letras).`);
      if (String(d.codigo_barras).trim().length > 40 || String(d.categoria).trim().length > 60) out.push(`Producto nuevo «${nom}»: el código o la categoría es muy largo.`);
      if (!String(d.unidad_medida).trim() || String(d.unidad_medida).trim().length > 20) out.push(`Producto nuevo «${nom}»: falta la unidad (por ejemplo «hoja» o «unidad»).`);
      if (!decOk(d.stock_minimo)) out.push(`Producto nuevo «${nom}»: el mínimo debe ser un número (cero si no quiere aviso).`);
    } else if (l.accion === 'modificar_producto') {
      const ks = Object.keys(d.cambios);
      if (!ks.length) out.push(`${et}: no queda ningún cambio. Quite la línea.`);
      for (const k of ks) {
        const v = d.cambios[k];
        if (k === 'nombre' && (!String(v).trim() || String(v).length > 120)) out.push(`${et}: el nombre debe tener entre 1 y 120 letras.`);
        if (k === 'unidad_medida' && (!String(v).trim() || String(v).length > 20)) out.push(`${et}: falta la unidad.`);
        if (k === 'stock_minimo' && !decOk(v)) out.push(`${et}: el mínimo debe ser un número.`);
        if (k === 'codigo_barras' && String(v).trim().length > 40) out.push(`${et}: el código es muy largo.`);
        if (k === 'categoria' && String(v).trim().length > 60) out.push(`${et}: la categoría es muy larga.`);
      }
    } else if (l.accion === 'definir_receta') {
      const comps = d.componentes.filter(c => !c.quitado);
      if (!comps.length) out.push(`${et}: la receta no puede quedar vacía.`);
      for (const c of comps) {
        const x = leeCantidad(c.cantidad);
        if (!x || cmp(x, '0') <= 0 || cmp(x, MAX_CANTIDAD) > 0) out.push(`${et}: cada material necesita una cantidad mayor que cero.`);
        if (c.nuevo_ref && !nuevas.has(c.nuevo_ref)) out.push(`${et}: usa un producto nuevo que quitó. Incluya esa línea o quite el material.`);
      }
      const claves = comps.map(c => c.producto_id ?? 'ref:' + c.nuevo_ref);
      if (new Set(claves).size !== claves.length) out.push(`${et}: un material aparece dos veces.`);
    }
    if (pareceClave(JSON.stringify(d))) out.push(AVISO_CLAVE);
    if (l.motivos.includes('producto_ambiguo') && !l.revisada) out.push(`Confirme el producto de «${ACCIONES_CONTEXTO[l.accion]}»${l.nombre ? ` (${l.nombre})` : ''}.`);
    else if (l.confianza !== 'alta' && !l.revisada) out.push(`Revise «${etiqueta(l)}» y márquela como revisada.`);
  }
  const unicos = incl.filter(l => ['modificar_contexto', 'modificar_producto', 'definir_receta'].includes(l.accion) && l.producto_id).map(l => l.accion + ':' + l.producto_id);
  if (new Set(unicos).size !== unicos.length) out.push('Hay dos líneas que cambian lo mismo en un producto. Deje una.');
  const eq = incl.filter(l => l.accion === 'agregar_equivalencia' && l.producto_id).map(l => l.producto_id + ':' + norm(l.datos.nombre_alterno));
  if (new Set(eq).size !== eq.length) out.push('Una equivalencia aparece dos veces para el mismo producto.');
  const nombres = incl.filter(l => l.accion === 'crear_producto').map(l => norm(l.datos.nombre));
  if (new Set(nombres).size !== nombres.length) out.push('Dos productos nuevos tienen el mismo nombre.');
  return [...new Set(out.filter(Boolean))];
}
// Cuerpo de `confirma_contexto`: solo las líneas incluidas; la acción NO viaja (la fija el servidor); los datos con la forma cerrada del contrato.
export function datosConfirmados(l) {
  const d = l.datos;
  switch (l.accion) {
    case 'modificar_contexto': return { texto: String(d.texto).trim(), sinonimos: lista(d.sinonimos), unidad_presentacion: String(d.unidad_presentacion).trim(), como_descuenta: String(d.como_descuenta).trim() };
    case 'agregar_equivalencia': return { nombre_alterno: String(d.nombre_alterno).trim(), factor: leeCantidad(d.factor), unidad_alterna: String(d.unidad_alterna).trim() };
    case 'crear_producto': return { nombre: String(d.nombre).trim(), codigo_barras: String(d.codigo_barras ?? '').trim() || null, categoria: String(d.categoria ?? '').trim() || null, tipo: d.tipo === 'combo' ? 'combo' : 'producto',
      unidad_medida: String(d.unidad_medida).trim(), venta_granel: d.venta_granel === true, usa_inventario: d.usa_inventario === true, stock_minimo: leeCantidad(d.stock_minimo) };
    case 'modificar_producto': {
      const c = {};
      for (const [k, v] of Object.entries(d.cambios)) {
        if (['venta_granel', 'usa_inventario'].includes(k)) c[k] = v === true;
        else if (k === 'stock_minimo') c[k] = leeCantidad(v);
        else if (['codigo_barras', 'categoria'].includes(k)) c[k] = String(v).trim() || null;
        else c[k] = String(v).trim();
      }
      return { cambios: c };
    }
    case 'definir_receta': return { componentes: d.componentes.filter(c => !c.quitado).map(c => (c.producto_id ? { producto_id: c.producto_id, cantidad: leeCantidad(c.cantidad) } : { nuevo_ref: c.nuevo_ref, cantidad: leeCantidad(c.cantidad) })) };
    default: return {};
  }
}
export const lineasConfirmaContexto = prop => prop.lineas.filter(l => l.incluida).map(l => ({
  linea_id: l.linea_id, aceptada: true, producto_id: l.accion === 'crear_producto' ? null : l.producto_id, datos: datosConfirmados(l),
}));

// ---------- el servidor a veces responde con un código corto: se traduce a palabras del dueño ----------
export const MENSAJES_CODIGO = Object.freeze({
  migration_in_progress: 'El inventario desde el teléfono todavía no está disponible. No se registró nada.',
  conteo_no_existe: 'La sesión de conteo ya no existe en la Caja. No se registró nada.',
  conteo_cerrado: 'Esa sesión ya no admite cambios (está en revisión, aplicada o cancelada). No se registró nada.',
  conteo_alcance_invalido: 'El alcance del conteo no es válido (categorías o productos que no existen). No se registró nada.',
  producto_fuera_de_alcance: 'Un producto no pertenece a esa sesión de conteo. No se registró nada.',
  producto_en_otra_sesion: 'Un producto ya se está contando en otra sesión. Termine o cancele esa primero.',
  cantidad_invalida: 'Una cantidad contada no es válida. No se registró nada.',
  reporte_rango_invalido: 'El rango de fechas del reporte no es válido. No se generó nada.',
  contexto_invalido: 'El contexto del producto no es válido. No se registró nada.',
  contexto_muy_largo: 'El contexto del producto es demasiado largo. No se registró nada.',
  campo_no_permitido: 'La propuesta intenta cambiar algo que la IA no puede tocar (precio, costo o existencia). No se registró nada.',
  codigo_barras_repetido: 'Ya existe otro producto con ese código de barras. No se registró nada.',
  nombre_repetido: 'Ya existe otro producto con ese nombre. No se registró nada.',
  receta_invalida: 'La receta del combo no es válida. No se registró nada.',
  receta_circular: 'La receta se contiene a sí misma o es demasiado profunda. No se registró nada.',
  equivalencia_invalida: 'Una equivalencia no es válida (nombre repetido o cantidad en cero). No se registró nada.',
  sin_cambios: 'La propuesta no cambia nada en la Caja. No se registró nada.',
  sin_proveedor_contexto: 'La Caja no tiene un proveedor de IA activo para entender el contexto. Escríbalo a mano.',
  texto_vacio: 'No hay texto que leer. Escriba qué quiere registrar.',
  propuesta_invalida: 'La IA no devolvió una propuesta que se pueda usar. No se cambió nada.',
  sin_clave: 'La Caja no tiene una clave guardada para la IA. Escriba el contexto a mano.',
  sin_internet: 'La Caja no tuvo internet para consultar la IA.',
});
// Como `mensajeDe`, pero un código corto («conteo_cerrado») se traduce en vez de caer en el texto genérico.
export function mensajeRechazo(e, porDefecto) {
  const m = String(e?.message || '').trim();
  return MENSAJES_CODIGO[m] || MENSAJES_CODIGO[String(e?.code || '')] || mensajeDe(e, porDefecto);
}
export const tituloTrabajo = t => {
  if (t.tipo === 'foto') return 'Foto de ' + ({ factura_proveedor: 'factura', producto: 'producto', etiqueta: 'etiqueta' }[t.subtipo] || 'documento');
  if (t.tipo === 'manual') return t.subtipo === 'entrada' ? 'Entrada a mano' : 'Ajuste a mano';
  if (t.tipo === 'conteo') return ({ conteo_crear: 'Conteo nuevo', conteo_capturas: 'Cantidades contadas', conteo_estado: 'Cambio del conteo' })[t.subtipo] || 'Conteo';
  if (t.tipo === 'reporte') return 'Reporte de ventas sin descontar';
  if (t.tipo === 'contexto_ia') return 'Contexto con IA';
  if (t.tipo === 'contexto') return 'Contexto de producto';
  return 'Registro de inventario';
};
