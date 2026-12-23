// «Subir factura»: manda una foto o un PDF al buzón de facturas; la PC del estudio lo lleva después a la carpeta del mes.
// Solo mueve el documento: no registra gastos, pagos ni inventario. «Recibida» se dice únicamente cuando el servidor devuelve la ficha.
// El servidor reconoce el mismo archivo por su contenido: reintentar con los mismos bytes no lo duplica.
import { comprimeImagen, decodificaNavegador, codificaNavegador } from './inventario-foto.js?v=36.09';

export const MAX_ARCHIVO = 5 * 1024 * 1024;
const LADO_MAX = 3000;                      // para que se lean la letra pequeña y el código QR
const PESO_BUSCADO = 3.5 * 1024 * 1024;     // margen para subir con datos móviles sin perder calidad
const PESO_TOPE = 4.8 * 1024 * 1024;
const ESPERA_LISTA = 30000, ESPERA_SUBIDA = 120000, ESPERA_SALUD = 8000;
const A_LA_VISTA = 6;
const SUCURSALES = ['dcarela', 'plaza-artesanal'];
const HUELLA = /^[a-f0-9]{64}$/;
const EXTENSION = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' };
const ESTADOS = { en_cola: ['En espera', ''], archivada: ['Archivada', 'ok'], por_revisar: ['Por revisar', 'warn'] };
// Códigos de crm-carpetas/escritorio/facturas-mes. Los que faltan son de la PC, no de la factura: salen como «Necesita revisión».
const MOTIVOS = {
  sin_ncf: 'No se le encontró el número de comprobante (NCF).', varios_ncf: 'Tiene varios números de comprobante.',
  qr_y_texto_no_coinciden: 'El código QR y el texto no coinciden.',
  sin_comprador: 'No dice a nombre de quién está.', comprador_dudoso: 'No queda claro a nombre de quién está.', comprador_ajeno: 'No está a nombre del negocio.',
  emitida_por_el_negocio: 'La emitió el propio negocio.', sin_emisor: 'No se pudo leer el RNC de quien la emitió.', emisor_dudoso: 'No queda claro quién la emitió.',
  sin_fecha: 'No se pudo leer la fecha.', fecha_dudosa: 'La fecha no queda clara.', fecha_no_valida: 'La fecha no es válida.', fecha_fuera_de_rango: 'La fecha es muy vieja o está adelantada.',
  posible_repetida: 'Puede que ya esté en la carpeta.', nombre_ocupado: 'Ya hay un archivo con ese nombre en la carpeta.',
  archivo_danado: 'El archivo no se pudo leer.', tipo_no_admitido: 'El archivo no se pudo leer.', lectura_lenta: 'La lectura tardó demasiado; se vuelve a intentar.',
};

export const RECIBIDA = 'Recibida, irá a la carpeta del mes.';
const NO_DISPONIBLE = 'Todavía no está disponible.';
const SIN_CONEXION = 'Sin conexión. Vuelva a intentar cuando tenga internet.';
const DUDA = 'No se pudo confirmar si llegó. Toque «Enviar» otra vez: no se duplica.';
const NO_SE_LEE = 'Ese archivo no se puede leer. Elija una foto JPEG o PNG, o un PDF.';

const fallo = (clase, mensaje) => Object.assign(new Error(mensaje), { clase });
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Un texto del servidor se enseña solo si es una frase; un código interno, nunca.
const frase = v => (typeof v === 'string' && v.length < 200 && /\s/.test(v.trim()) ? v.trim() : '');

// ============================================================ red

const esFicha = f => HUELLA.test(f?.id || '') && typeof f.name === 'string' && Object.hasOwn(ESTADOS, f.status);
const navegador = () => ({ base: window.DCARELA_NUBE_URL, usuario: () => window.DcarelaFirebase?.getCurrentUser?.(),
  fetchFn: (...a) => fetch(...a), enLinea: () => navigator.onLine !== false });

function falloHttp(status, cuerpo, subiendo) {
  if (status === 404 || status === 405 || cuerpo?.error === 'migration_in_progress') return fallo('no_disponible', NO_DISPONIBLE);
  if (status === 401) return fallo('rechazo', 'Su sesión venció. Entre otra vez.');
  if (status === 403) return fallo('rechazo', 'Su cuenta no puede subir facturas de esta sucursal.');
  if (status === 413) return fallo('rechazo', 'El archivo pesa más de 5 MB.');
  if (status === 415) return fallo('rechazo', 'Solo se aceptan fotos JPEG o PNG y archivos PDF.');
  if (status >= 400 && status < 500 && status !== 408) return fallo('rechazo', frase(cuerpo?.error) || 'No se aceptó el archivo. Pruebe con otro.');
  return subiendo ? fallo('duda', DUDA) : fallo('lectura', 'No se pudo consultar ahora. Vuelva a intentar.');
}

// El servidor anterior contesta esta ruta de un modo que el navegador presenta igual que un corte de internet: se pregunta por su salud.
async function falloDeRed(subiendo, { base, fetchFn, enLinea }) {
  if (subiendo) return fallo('duda', DUDA);
  if (!enLinea()) return fallo('sin_conexion', SIN_CONEXION);
  try { await fetchFn(new URL('/healthz', base), { cache: 'no-store', signal: AbortSignal.timeout(ESPERA_SALUD) }); } catch { return fallo('sin_conexion', SIN_CONEXION); }
  return fallo('no_disponible', NO_DISPONIBLE);
}

async function pide(branch, envio, deps) {
  if (!SUCURSALES.includes(branch)) throw fallo('rechazo', 'Abra una sucursal para subir facturas.');
  if (!deps.base) throw fallo('no_disponible', NO_DISPONIBLE);
  const usuario = deps.usuario();
  if (!usuario?.getIdToken) throw fallo('rechazo', 'Inicie sesión para subir facturas.');
  let token;
  try { token = await usuario.getIdToken(); } catch { throw fallo('sin_conexion', SIN_CONEXION); }
  const headers = { Authorization: `Bearer ${token}`, ...(envio && { 'Content-Type': envio.mime, 'X-Dcarela-Filename': encodeURIComponent(envio.nombre) }) };
  let r;
  try {
    r = await deps.fetchFn(new URL('/v1/finance/facturas/' + branch, deps.base), { method: envio ? 'POST' : 'GET', headers, ...(envio && { body: envio.blob }),
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(envio ? ESPERA_SUBIDA : ESPERA_LISTA) });
  } catch { throw await falloDeRed(Boolean(envio), deps); }
  const cuerpo = await r.json().catch(() => null);
  if (!r.ok) throw falloHttp(r.status, cuerpo, Boolean(envio));
  return cuerpo;
}

export async function lista(branch, deps = navegador()) {
  const r = await pide(branch, null, deps);
  if (r?.ok !== true || !Array.isArray(r.files)) throw fallo('lectura', 'No se pudo leer la lista.');
  return r.files.filter(esFicha);
}

export async function sube(branch, envio, deps = navegador()) {
  const r = await pide(branch, envio, deps);
  if (r?.ok !== true || !esFicha(r.file)) throw fallo('duda', DUDA);
  return { file: r.file, duplicate: r.duplicate === true };
}

// ============================================================ archivo

const empieza = (b, firma) => firma.every((x, i) => b[i] === x);
function tipoReal(b) {
  if (empieza(b, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'application/pdf';
  if (empieza(b, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (empieza(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  return /^ftyp(hei|hev|mif|msf|avi)/.test(String.fromCharCode(...b.slice(4, 11))) ? 'image/heic' : '';
}
const conExtension = (nombre, mime) => `${String(nombre || 'factura').replace(/\.[a-z0-9]{1,6}$/i, '').slice(0, 100) || 'factura'}.${EXTENSION[mime]}`;

// Lo que ya cabe viaja sin tocarlo (así conserva toda la calidad); lo demás se convierte en una JPEG que se pueda leer.
export async function prepara(archivo, { decodifica = decodificaNavegador, codifica = codificaNavegador } = {}) {
  if (!archivo?.size) throw new Error('El archivo está vacío.');
  let bytes;
  // Se copia a memoria: el teléfono puede retirar el permiso del archivo antes de un reintento.
  try { bytes = new Uint8Array(await archivo.arrayBuffer()); } catch { throw new Error('No se pudo abrir el archivo. Elíjalo otra vez.'); }
  const mime = tipoReal(bytes), cabe = bytes.length <= MAX_ARCHIVO;
  if (mime === 'application/pdf' && !cabe) throw new Error('Ese PDF pesa más de 5 MB. Envíe solo la factura o tómele una foto.');
  const jpegCompleta = bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9;   // el servidor exige que la foto termine donde debe
  if (cabe && (mime === 'application/pdf' || mime === 'image/png' || (mime === 'image/jpeg' && jpegCompleta))) {
    return { blob: new Blob([bytes], { type: mime }), mime, nombre: conExtension(archivo.name, mime), reducida: false };
  }
  let abrio = false;
  const abre = async f => { const img = await decodifica(f); abrio = true; return img; };
  try {
    const { blob } = await comprimeImagen(new Blob([bytes], { type: mime }), { decodifica: abre, codifica, ladoMax: LADO_MAX, objetivo: PESO_BUSCADO, maxSalida: PESO_TOPE });
    return { blob, mime: 'image/jpeg', nombre: conExtension(archivo.name, 'image/jpeg'), reducida: true };
  } catch (e) {
    if (abrio || /25 MB/.test(e.message)) throw e;
    throw new Error(mime === 'image/heic' ? 'Esa foto está en formato HEIC y aquí no se puede abrir. Use «Tomar foto» o guárdela como JPEG.' : NO_SE_LEE);
  }
}

// ============================================================ pantalla

export function estadoDe(f) {
  const [texto, tono] = ESTADOS[f.status] || ESTADOS.por_revisar;
  return { texto, tono, motivo: f.status !== 'por_revisar' ? '' : Object.hasOwn(MOTIVOS, f.reason) ? MOTIVOS[f.reason] : 'Necesita revisión.' };
}
const cuando = v => { const t = Date.parse(v || ''); return Number.isFinite(t) ? new Intl.DateTimeFormat('es-DO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/Santo_Domingo' }).format(new Date(t)) : ''; };
const peso = n => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const EJEMPLOS = [
  { id: '1'.repeat(64), name: 'papel de foto.jpg', status: 'en_cola', reason: null, created_at: '2026-12-22T14:20:00.000Z' },
  { id: '2'.repeat(64), name: 'suplidor de ejemplo.pdf', status: 'archivada', reason: null, created_at: '2026-12-21T19:05:00.000Z' },
  { id: '3'.repeat(64), name: 'recibo borroso.jpg', status: 'por_revisar', reason: 'sin_ncf', created_at: '2026-12-20T15:40:00.000Z' },
];

export const nuevoEstado = ({ branch, uid, demo }) => ({ branch, uid, demo: demo === true, fase: 'elegir', archivo: null, aviso: null,
  pregunta: null, fichas: demo ? EJEMPLOS : [], listaEstado: demo ? 'lista' : 'cargando', listaError: '' });

function htmlFicha(f) {
  const e = estadoDe(f);
  return `<li><div><b>${esc(f.name)}</b><small>${esc([cuando(f.created_at), e.motivo].filter(Boolean).join(' · '))}</small></div><span class="v3526-tag ${e.tono}">${e.texto}</span></li>`;
}
function htmlLista(s) {
  if (s.listaEstado === 'cargando') return '<p class="soft-note" role="status">Consultando…</p>';
  if (s.fichas.length) return `<ul class="sf-lista">${s.fichas.slice(0, A_LA_VISTA).map(htmlFicha).join('')}</ul>`;
  if (s.listaEstado === 'error') return `<p class="soft-note">${esc(s.listaError)} <button type="button" class="text-link" data-sf="recarga">Reintentar</button></p>`;
  return '<p class="soft-note">Todavía no ha subido facturas.</p>';
}
export function html(s) {
  const ocupado = s.fase !== 'elegir', off = ocupado ? ' disabled' : '';
  const aviso = s.aviso ? `<div class="notice${s.aviso.tono === 'bad' ? ' warning' : ''}" data-tono="${s.aviso.tono}" role="${s.aviso.tono === 'bad' ? 'alert' : 'status'}">${esc(s.aviso.texto)}</div>` : '';
  const elegido = s.archivo ? `<div class="sf-elegido"><div><b>${esc(s.archivo.nombre)}</b><small>${peso(s.archivo.blob.size)}${s.archivo.reducida ? ' · foto reducida para enviarla' : ''}</small></div>
    <button type="button" class="text-link" data-sf="quita"${off}>Quitar</button></div>
    <button type="button" class="primary-btn full" data-sf="envia"${off}>${s.fase === 'enviando' ? 'Enviando…' : 'Enviar'}</button>` : '';
  // Se pregunta después de recibirla: así el gasto y el documento no dependen uno del otro.
  const pregunta = s.pregunta && !ocupado ? `<div class="sf-pregunta" role="group" aria-label="Registrar como gasto"><b>¿La registra como gasto?</b>
    <div class="sf-botones"><button type="button" class="primary-btn" data-sf="gasto">Sí, registrar gasto</button>
    <button type="button" class="secondary-btn" data-sf="soloGuardar">No, solo guardarla</button></div></div>` : '';
  const icono = id => `<svg class="ico sm" aria-hidden="true"><use href="#ic-${id}"/></svg>`;
  return `<p class="soft-note">Guarda el documento. Después usted decide si también se registra como gasto.</p>
    ${aviso}${pregunta}${s.fase === 'preparando' ? '<p class="soft-note" role="status">Preparando el archivo…</p>' : ''}${elegido}
    <div class="sf-botones"><button type="button" class="${s.archivo ? 'secondary-btn' : 'primary-btn'}" data-sf="camara"${off}>${icono('camera')} Tomar foto</button>
    <button type="button" class="secondary-btn" data-sf="archivo"${off}>Elegir foto o PDF</button></div>
    <h3 class="sf-titulo">Últimas facturas</h3>${htmlLista(s)}`;
}

// ============================================================ acciones

const YA = { archivada: 'Esa factura ya estaba archivada.', en_cola: 'Esa factura ya se había recibido y está en espera.', por_revisar: 'Esa factura ya se había recibido y está por revisar.' };

// `deps.vigente()`: la hoja sigue abierta, con la misma sucursal y la misma persona. Si no, el resultado se avisa aparte.
export function crea(s, deps) {
  const pinta = () => { if (deps.vigente()) deps.pinta(); };
  const avisa = (tono, texto) => { s.aviso = { tono, texto }; if (!deps.vigente()) deps.avisa(texto, tono === 'bad'); };
  async function carga() {
    if (s.demo) return true;
    try { s.fichas = await lista(s.branch, deps); s.listaEstado = 'lista'; s.listaError = ''; return true; }
    catch (e) { s.listaEstado = 'error'; s.listaError = e.message; return false; }
    finally { pinta(); }
  }
  async function elige(archivo) {
    if (!archivo || s.fase !== 'elegir') return;
    s.fase = 'preparando'; s.aviso = null; s.pregunta = null; pinta();
    try { s.archivo = await (deps.prepara || prepara)(archivo); } catch (e) { s.archivo = null; s.aviso = { tono: 'bad', texto: e.message }; }
    s.fase = 'elegir'; pinta();
  }
  async function envia() {
    if (!s.archivo || s.fase !== 'elegir') return;
    if (s.demo) { s.pregunta = s.archivo.nombre; s.archivo = null; avisa('ok', 'Demostración: no se envió nada.'); pinta(); return; }
    if (!deps.enLinea()) { avisa('bad', `${SIN_CONEXION} No se envió.`); pinta(); return; }
    s.fase = 'enviando'; s.aviso = null; pinta();
    try {
      // Sin haber leído la lista no se sabe si el servicio existe: se comprueba antes de mandar el archivo.
      if (s.listaEstado !== 'lista' && !await carga()) { avisa('bad', `${s.listaError} No se envió.`); return; }
      const { file, duplicate } = await sube(s.branch, s.archivo, deps);
      s.archivo = null;
      // Una repetida pudo registrarse la primera vez: no se vuelve a ofrecer.
      s.pregunta = duplicate ? null : file.name;
      s.fichas = [file, ...s.fichas.filter(f => f.id !== file.id)];
      avisa('ok', duplicate ? YA[file.status] : RECIBIDA);
    } catch (e) { avisa('bad', e.message); } finally { s.fase = 'elegir'; pinta(); }
  }
  const quita = () => { if (s.fase === 'elegir') { s.archivo = null; s.aviso = null; pinta(); } };
  const recarga = () => { s.listaEstado = 'cargando'; pinta(); return carga(); };
  const soloGuardar = () => { s.pregunta = null; pinta(); };
  const gasto = () => {
    if (!s.pregunta) return;
    const nota = 'Factura ' + s.pregunta.replace(/\.[a-z0-9]{1,6}$/i, '');
    s.pregunta = null;
    deps.registraGasto?.(nota);
  };
  return { deps, carga, elige, envia, quita, recarga, gasto, soloGuardar };
}

// El selector vive fuera de la hoja: si la app repinta mientras la cámara está abierta, la foto no se pierde.
function pideArchivo(camara, alElegir) {
  document.getElementById('sfArchivo')?.remove();
  const i = Object.assign(document.createElement('input'), { type: 'file', id: 'sfArchivo', className: 'sr-only', tabIndex: -1,
    accept: camara ? 'image/*' : 'image/jpeg,image/png,application/pdf,.pdf' });
  i.setAttribute('aria-hidden', 'true');
  if (camara) i.setAttribute('capture', 'environment');
  i.onchange = () => { const f = i.files?.[0]; i.remove(); alElegir(f); };
  document.body.appendChild(i);
  i.click();
}

// Se llama cada vez que la app vuelve a poner la hoja: el estado y el envío en curso son los mismos, solo cambia dónde se pintan.
export function monta(host, s, { vigente, avisa, registraGasto }) {
  s.host = host;
  if (!s.ctrl) {
    const pinta = () => {
      const foco = s.host.contains(document.activeElement) ? document.activeElement.dataset.sf : '';
      s.host.innerHTML = html(s);
      if (foco) (s.host.querySelector(`[data-sf="${foco}"]:not(:disabled)`) || s.host.querySelector('[data-sf]:not(:disabled)'))?.focus({ preventScroll: true });
    };
    s.ctrl = crea(s, { ...navegador(), vigente, avisa, pinta, registraGasto });
    void s.ctrl.carga();
  }
  host.innerHTML = html(s);
  host.onclick = ev => {
    const b = ev.target.closest('[data-sf]');
    if (!b || b.disabled) return;
    if (b.dataset.sf === 'camara' || b.dataset.sf === 'archivo') pideArchivo(b.dataset.sf === 'camara', f => { void s.ctrl.elige(f); });
    else void s.ctrl[b.dataset.sf]();
  };
}
