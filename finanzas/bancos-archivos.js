// Estados de cuenta del banco (CSV u OFX) -> filas {f: AAAA-MM-DD, m: centavos con signo, d: descripción, r: referencia|null}.
// Todo se lee aquí, en el teléfono: al servidor solo viajan las filas normalizadas. XLSX y PDF no están soportados.
export const MAX_FILAS = 600;
export const TAMANO_LOTE = 80;
export const MAX_BYTES = 1_500_000;

const plano = t => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const limpia = (t, n) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// «1,250.50», «1.250,50», «(500.00)», «-RD$ 75», «500.00-» -> centavos con signo; null si no es un importe.
export function montoACentavos(texto) {
  let t = String(texto ?? '').trim();
  if (!t) return null;
  let negativo = /^\(.*\)$/.test(t) || /^-/.test(t) || /-$/.test(t) || /\bDB\b/i.test(t);
  t = t.replace(/RD\$|US\$|DOP|USD|\$|[A-Za-z()\s+-]/g, '');
  if (!/^\d[\d.,]*$/.test(t)) return null;
  const punto = t.lastIndexOf('.'), coma = t.lastIndexOf(',');
  const decimal = Math.max(punto, coma);
  let enteros = t, dec = '00';
  if (decimal >= 0 && t.length - decimal - 1 <= 2 && t.length - decimal - 1 >= 1) {
    enteros = t.slice(0, decimal); dec = t.slice(decimal + 1).padEnd(2, '0');
  }
  enteros = enteros.replace(/[.,]/g, '');
  if (!/^\d{1,11}$/.test(enteros) || !/^\d{2}$/.test(dec)) return null;
  const centavos = Number(enteros) * 100 + Number(dec);
  return centavos === 0 ? 0 : negativo ? -centavos : centavos;
}

// «15/12/2026» (día primero, como se usa aquí), «2026-12-15», «20261215120000[-4:AST]». Con mesPrimero se lee «12/15/2026».
export function fechaIso(texto, { mesPrimero = false } = {}) {
  const t = String(texto ?? '').trim();
  let a, m, d;
  let r = /^(\d{4})[-/.](\d{2})[-/.](\d{2})(?!\d)/.exec(t) || /^(\d{4})(\d{2})(\d{2})(?:\d{6}|(?!\d))/.exec(t);
  if (r) [, a, m, d] = r;
  else if ((r = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?!\d)/.exec(t))) {
    const [, x, y, z] = r;
    [d, m] = mesPrimero ? [y, x] : [x, y];
    a = z.length === 2 ? '20' + z : z;
  } else return null;
  const iso = `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const f = new Date(iso + 'T00:00:00Z');
  return Number.isFinite(f.getTime()) && f.toISOString().slice(0, 10) === iso && Number(a) >= 2000 && Number(a) <= 2099 ? iso : null;
}

function partesCsv(texto, sep) {
  const filas = []; let fila = [], campo = '', comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') comillas = false;
      else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === sep) { fila.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      fila.push(campo); campo = '';
      if (fila.some(x => x.trim())) filas.push(fila);
      fila = [];
    } else campo += c;
  }
  fila.push(campo);
  if (fila.some(x => x.trim())) filas.push(fila);
  return filas;
}

const COLUMNAS = {
  fecha: /^(fecha|date|fecha (de )?(posteo|transaccion|operacion|valor)|posted)/,
  descripcion: /^(descripcion|detalle|concepto|description|memo|narrativa|referencia de la transaccion|transaccion)/,
  monto: /^(monto|importe|amount|valor)$/,
  debito: /^(debito|debitos|debit|retiro|retiros|cargo|cargos|salida)/,
  credito: /^(credito|creditos|credit|deposito|depositos|abono|abonos|entrada)/,
  referencia: /^(referencia|reference|ref\b|ref\.|documento|no\. ?(de )?(documento|referencia|transaccion)|numero de (documento|referencia)|fitid)/,
};

export function parseCsv(texto, { mesPrimero = false } = {}) {
  const limpio = String(texto ?? '').replace(/^\uFEFF/, '');
  const primera = limpio.split(/\r?\n/, 1)[0] || '';
  const sep = [';', '\t', ','].map(s => [s, primera.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const todas = partesCsv(limpio, sep);
  const encabezado = todas.findIndex(f => f.some(c => COLUMNAS.fecha.test(plano(c))) && f.some(c => COLUMNAS.monto.test(plano(c)) || COLUMNAS.debito.test(plano(c)) || COLUMNAS.credito.test(plano(c))));
  if (encabezado < 0) return { filas: [], omitidas: 0, error: 'No se encontró la fila de títulos (Fecha, Descripción, Monto o Débito/Crédito).' };
  const cols = todas[encabezado].map(c => plano(c));
  const col = k => cols.findIndex(c => COLUMNAS[k].test(c));
  const [iF, iD, iM, iDb, iCr, iR] = ['fecha', 'descripcion', 'monto', 'debito', 'credito', 'referencia'].map(col);
  const filas = []; let omitidas = 0;
  for (const celdas of todas.slice(encabezado + 1)) {
    const f = fechaIso(celdas[iF], { mesPrimero });
    let m = null;
    if (iM >= 0) m = montoACentavos(celdas[iM]);
    if ((m === null || m === 0) && (iDb >= 0 || iCr >= 0)) {
      const db = iDb >= 0 ? montoACentavos(celdas[iDb]) : null, cr = iCr >= 0 ? montoACentavos(celdas[iCr]) : null;
      if (db) m = -Math.abs(db); else if (cr) m = Math.abs(cr);
    }
    if (!f || !m) { omitidas++; continue; }
    filas.push({ f, m, d: limpia(celdas[iD], 120), r: iR >= 0 && limpia(celdas[iR], 40) ? limpia(celdas[iR], 40).toUpperCase() : null });
  }
  return { filas, omitidas, error: null };
}

export function parseOfx(texto) {
  const filas = []; let omitidas = 0;
  const bloques = String(texto ?? '').split(/<STMTTRN>/i).slice(1);
  const campo = (b, etiqueta) => new RegExp(`<${etiqueta}>\\s*([^<\\r\\n]*)`, 'i').exec(b)?.[1]?.trim() || '';
  for (const b of bloques) {
    const f = fechaIso(campo(b, 'DTPOSTED')), m = montoACentavos(campo(b, 'TRNAMT').replace(/^\+/, ''));
    if (!f || !m) { omitidas++; continue; }
    const nombre = campo(b, 'NAME'), memo = campo(b, 'MEMO'), id = campo(b, 'FITID');
    filas.push({ f, m, d: limpia([nombre, memo].filter(Boolean).join(' · '), 120), r: id ? limpia(id, 40).toUpperCase() : null });
  }
  return { filas, omitidas, error: bloques.length ? null : 'El archivo no tiene movimientos OFX.' };
}

// Decide por el contenido, no por la extensión.
export function leeEstadoDeCuenta(texto, opciones = {}) {
  const t = String(texto ?? '');
  if (t.length > MAX_BYTES) return { filas: [], omitidas: 0, error: 'El archivo es demasiado grande (máximo 1,5 MB).' };
  if (/^%PDF|^PK\u0003\u0004/.test(t)) return { filas: [], omitidas: 0, error: 'Solo se admiten archivos CSV u OFX. Descargue el estado de cuenta en uno de esos formatos.' };
  const r = /<OFX>|<STMTTRN>/i.test(t) ? parseOfx(t) : parseCsv(t, opciones);
  if (r.error) return r;
  if (!r.filas.length) return { ...r, error: 'No se encontró ningún movimiento en el archivo.' };
  if (r.filas.length > MAX_FILAS) return { filas: [], omitidas: r.omitidas, error: `El archivo trae ${r.filas.length} movimientos; importe de a ${MAX_FILAS} como máximo (por fechas).` };
  return r;
}

export function lotes(filas, tamano = TAMANO_LOTE) {
  const out = [];
  for (let i = 0; i < filas.length; i += tamano) out.push(filas.slice(i, i + tamano));
  return out;
}
