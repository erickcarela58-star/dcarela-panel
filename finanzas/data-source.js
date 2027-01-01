// Mismo adaptador y libro del panel; fixtures solo con ?mode=demo.
export const isLive = new URLSearchParams(location.search).get('mode') !== 'demo';
const isIsolatedEmulator = () => ['localhost','127.0.0.1'].includes(location.hostname)
  && String(window.__DCARELA_FIREBASE_CONFIG?.projectId||'').startsWith('demo-')
  && window.__DCARELA_FINANCE_STAGING_WRITE__ === true;
const OFFICIAL_FINANCE_HOSTS = new Set([
  'panel.dcarelacompufoto.com',
  'crm.dcarelacompufoto.com',
  'erikccarela.web.app',
  'erikccarela.firebaseapp.com',
]);
export const isOfficialFinance = () => OFFICIAL_FINANCE_HOSTS.has(location.hostname)
  && location.protocol === 'https:'
  && window.__DCARELA_FIREBASE_CONFIG?.projectId === 'erikccarela';
let localWritesEnabled = false;
let localPosCutReviewEnabled = false;
let localRegisterEnabled = false;
let localRecurringEnabled = false;
let localQueueEnabled = false;
let availabilitySerial = 0;
let localPendientesEnabled = false;
// Pagar una cuota y mover un vencimiento: la entrada anuncia que deja pasar `pwaFinancePendientes`. Si guarda o solo ensaya lo dice `estado`.
export const canUsePendientes = () => isLive && isOfficialFinance() && Boolean(window.DCARELA_NUBE_URL) && localPendientesEnabled;
// Sin conexión completa, la entrada guarda el registro y lo confirma después (`financeQueue` en /healthz).
export const canQueue = () => isLive && isOfficialFinance() && Boolean(window.DCARELA_NUBE_URL) && localQueueEnabled;
export const canReviewPosCuts = () => isLive && isOfficialFinance() && (localPosCutReviewEnabled || localQueueEnabled);
export const canRegister = () => isLive && (isIsolatedEmulator() ||
  isOfficialFinance() && (!window.DCARELA_NUBE_URL || localWritesEnabled));
// Antes del corte completo SERVICIOS puede anunciar que acepta solo gastos, ingresos y transferencias de Central.
// No cambia canRegister(): lo demás sigue en solo lectura.
export const canRegisterOnServer = () => isLive && isOfficialFinance() && Boolean(window.DCARELA_NUBE_URL) && (localRegisterEnabled || localQueueEnabled);
// Pagos recurrentes: SERVICIOS lo anuncia aparte (`financeRecurring`). Sin ese anuncio el cambio espera en el teléfono.
const canSaveRecurringOnServer = () => isLive && isOfficialFinance() && Boolean(window.DCARELA_NUBE_URL) && localRecurringEnabled;
export const canSaveRecurring = () => canRegister() || canSaveRecurringOnServer();
// Caja 1.0.77 no aplica revisiones de estado del mismo ledgerId: una anulación dejaría
// la nube y el libro físico en estados distintos. Caja lo soporta desde 1.0.78.
// La anulación oficial queda APAGADA por defecto. Se activa solo si se cumplen las dos:
//   1. interruptor explícito window.DCARELA_FINANCE_CANCEL_ENABLED === true (configuración
//      publicada; se enciende después de probar una anulación en la Caja física), y
//   2. todas las Cajas activas de la sucursal reportan una versión compatible
//      (refreshCancelAvailability lo comprueba con los dispositivos registrados).
// El permiso sigue siendo el de escritura que ya existe (owner/admin en commitAction).
export const MIN_CAJA_CANCEL_VERSION = '1.0.78';
const TERMINAL_ACTIVE_WINDOW_MS = 30 * 24 * 3600 * 1000;
let cancelVerifiedBusiness = null;

const versionParts = (value) => {
  const text = String(value ?? '').trim();
  return /^\d+(\.\d+){1,3}$/.test(text) ? text.split('.').map(Number) : null;
};
const versionAtLeast = (value, minimum) => {
  const a = versionParts(value), b = versionParts(minimum);
  if (!a || !b) return false;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || 0, y = b[i] || 0;
    if (x !== y) return x > y;
  }
  return true;
};

// Pura: decide con la lista de dispositivos de la sucursal. No consulta nada.
export function terminalsSupportCancel(devices, now = Date.now()) {
  const cajas = (Array.isArray(devices) ? devices : []).filter(d => {
    if (!d || !/^pos-/.test(String(d.id || d.device_id || ''))) return false;
    const status = String(d.status || d.estado || '').toLowerCase();
    if (['blocked', 'bloqueado', 'bloqueada', 'revoked', 'revocado', 'revocada', 'inactive', 'inactiva'].includes(status)) return false;
    const seen = Date.parse(String(d.last_seen_at || d.lastSeenAt || ''));
    return Number.isFinite(seen) && now - seen <= TERMINAL_ACTIVE_WINDOW_MS;
  });
  if (!cajas.length) return {ok:false, reason:'No se encontró ninguna Caja activa para verificar su versión.', terminals:[]};
  const terminals = cajas.map(d => ({id:String(d.id || d.device_id), version:String(d.installed_version || d.app_version || d.version || '').trim()}));
  const sinVersion = terminals.find(t => !t.version);
  if (sinVersion) return {ok:false, reason:`La Caja ${sinVersion.id} está sin versión reportada.`, terminals};
  const vieja = terminals.find(t => !versionAtLeast(t.version, MIN_CAJA_CANCEL_VERSION));
  if (vieja) return {ok:false, reason:`La Caja ${vieja.id} reporta ${vieja.version}; hace falta ${MIN_CAJA_CANCEL_VERSION} o superior.`, terminals};
  return {ok:true, reason:'', terminals};
}

const cancelSwitchOn = () => window.DCARELA_FINANCE_CANCEL_ENABLED === true;
let cancelBusinessInFlight = null;
export const canCancelMovement = (businessId = cancelVerifiedBusiness) => !isLive || isIsolatedEmulator()
  || (canRegister() && cancelSwitchOn() && cancelVerifiedBusiness !== null && businessId === cancelVerifiedBusiness);

// Vuelve a leer las terminales de la sucursal y deja la anulación activa o apagada.
export async function refreshCancelAvailability(businessId) {
  if (!isLive || isIsolatedEmulator()) return {ok:true, reason:'', terminals:[]};
  cancelVerifiedBusiness = null;
  if (!cancelSwitchOn()) return {ok:false, reason:'La anulación desde la PWA está apagada hasta verificar la Caja física.', terminals:[]};
  if (!canRegister()) return {ok:false, reason:'El registro no está disponible desde este origen.', terminals:[]};
  cancelBusinessInFlight = businessId;
  try {
    const api = adapter();
    const rows = await api.getCollection('devices', [['business_id', '==', businessId]]);
    const own = (Array.isArray(rows) ? rows : []).filter(d => d && d.business_id === businessId);
    const result = terminalsSupportCancel(own);
    if (result.ok && cancelBusinessInFlight === businessId) cancelVerifiedBusiness = businessId;
    return result;
  } catch {
    return {ok:false, reason:'No se pudieron leer las terminales de la sucursal.', terminals:[]};
  }
}

export function isCopyToken(token) {
  try {
    return JSON.parse(atob(String(token).split('.')[0].replaceAll('-', '+').replaceAll('_', '/'))).typ === 'dcarela-offline';
  } catch { return false; }
}

// La sesión del servidor principal no sirve para leer la copia, y el permiso de la
// copia no sirve en el principal: se renueva cuando cambia quién responde.
async function matchSessionSource(copy) {
  const api = window.DcarelaFirebase;
  if (!api?.waitForAuthState) return '';
  try {
    const user = await api.waitForAuthState(8000);
    if (!user?.getIdToken) return '';
    if (isCopyToken(await user.getIdToken()) !== copy) {
      if (isCopyToken(await user.getIdToken(true)) !== copy) return 'La sesión todavía no coincide con el origen de Finanzas.';
    }
    return '';
  } catch (error) {
    return error?.message || 'No se pudo comprobar la sesión.';
  }
}

export async function readFinanceHealth() {
  if (!isLive || !window.DCARELA_NUBE_URL) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const url = new URL('/healthz', window.DCARELA_NUBE_URL);
    const response = await fetch(url, { cache:'no-store', redirect:'error', signal:controller.signal });
    return response.ok ? await response.json() : null;
  } catch { return null; }
  finally { clearTimeout(timer); }
}

export function financeHealthKey(status) {
  if (!status || typeof status.primaryConnected !== 'boolean') return '';
  return JSON.stringify([status.primaryConnected, status.productionCutover === true, status.financeFiscalRead === true,
    status.financePosCutReview === true, status.financeCutFiles === true, status.financeLedgerReadAt || null,
    status.financeCopy?.generatedAt || null, status.financeRegister === true, status.financeRecurring === true, ...(status.financeQueue === true ? [true] : []), ...(status.financeVentas === true ? ['ventas'] : []), ...(status.financePendientes === true ? ['pendientes'] : [])]);
}

export async function getFinanceAvailability(status) {
  const unavailable = {fiscalOnly:false, ledgerReadAt:null};
  if (!isLive || !window.DCARELA_NUBE_URL) return unavailable;
  const serial = ++availabilitySerial;
  localWritesEnabled = false;
  localPosCutReviewEnabled = false;
  localRegisterEnabled = false;
  localRecurringEnabled = false;
  localQueueEnabled = false;
  localPendientesEnabled = false;
  try {
    if (status === undefined) status = await readFinanceHealth();
    if (!financeHealthKey(status)) return unavailable;
    const cutFiles = status.financeCutFiles === true;
    const queue = {...(status.financeQueue === true ? {queue:true} : {}), ...(status.financeVentas === true ? {ventas:true} : {})};
    const connected = status.primaryConnected === true;
    const ledgerReadAt = typeof status.financeLedgerReadAt === 'string' && Number.isFinite(Date.parse(status.financeLedgerReadAt))
      ? status.financeLedgerReadAt : null;
    if (!connected) {
      const copyAt = status.financeCopy?.generatedAt;
      if (status.financeFiscalRead !== true || !ledgerReadAt || typeof copyAt !== 'string' || !Number.isFinite(Date.parse(copyAt))) {
        return {fiscalOnly:false, ledgerReadAt:null, serverOffline:true, ...queue};
      }
      const sessionError = await matchSessionSource(true);
      if (serial === availabilitySerial) localQueueEnabled = status.financeQueue === true && !sessionError;
      return {fiscalOnly:false, ledgerReadAt, copyAt, ...queue, ...(cutFiles ? {cutFiles} : {}), ...(sessionError ? {sessionError} : {})};
    }
    const sessionError = await matchSessionSource(false);
    if (sessionError) return {...unavailable,sessionError};
    if (serial === availabilitySerial) {
      localWritesEnabled = status.productionCutover === true;
      localPosCutReviewEnabled = status.financePosCutReview === true;
      const beforeCutover = status.productionCutover === false && status.financeFiscalRead === true && Boolean(ledgerReadAt);
      localRegisterEnabled = status.financeRegister === true && beforeCutover;
      localRecurringEnabled = status.financeRecurring === true && beforeCutover;
      localPendientesEnabled = status.financePendientes === true && beforeCutover;
    }
    if (status.productionCutover !== false || status.financeFiscalRead !== true) return unavailable;
    return {fiscalOnly:!ledgerReadAt, ledgerReadAt, ...queue, ...(cutFiles ? {cutFiles} : {})};
  } catch { return unavailable; }
}

function adapter() {
  const api = window.DcarelaFirebase;
  if (!api?.isAvailable || !api.waitForAuthState || !api.getMembershipsForUser ||
      !api.getBusinessesByIds || !api.getFinanceJournal) {
    throw new Error('No se pudo conectar con el CRM.');
  }
  return api;
}

export function authorizedBusinesses(memberships, businesses) {
  if (!Array.isArray(memberships) || !Array.isArray(businesses)) {
    throw new Error('No se pudo verificar la pertenencia a las sucursales.');
  }
  const byId = new Map(businesses.filter(b => b && b.active !== false).map(b => [b.id, b]));
  return memberships.filter(m => m && m.active === true && byId.has(m.business_id))
    .map(m => ({id:m.business_id, name:byId.get(m.business_id).nombre ||
      byId.get(m.business_id).name || m.business_id, role:m.role || 'viewer'}));
}

export async function sessionBusinesses(api = adapter()) {
  const user = await api.waitForAuthState(8000);
  if (!user?.uid || api.getCurrentUser()?.uid !== user.uid) {
    throw Object.assign(new Error('Inicia sesión para consultar Finanzas.'), {code:'AUTH_REQUIRED'});
  }
  const memberships = await api.getMembershipsForUser(user.uid);
  const ids = [...new Set((memberships || []).filter(m => m?.active === true).map(m => m.business_id))];
  const businesses = ids.length ? await api.getBusinessesByIds(ids) : [];
  const allowed = authorizedBusinesses(memberships, businesses);
  if (!allowed.length) throw new Error('Tu usuario no tiene una sucursal financiera autorizada.');
  return {user, allowed};
}

function scopedRows(rows, businessId, label) {
  if (!Array.isArray(rows) || rows.partial_error) {
    throw new Error(`La lectura de ${label} está incompleta; no se mostrarán saldos.`);
  }
  for (const row of rows) {
    if (!row || row.business_id !== businessId) {
      throw new Error(`La lectura de ${label} contiene un registro fuera de la sucursal.`);
    }
  }
  return rows;
}

export async function loadFinance(requestedBusinessId, options = {}) {
  if (!isLive) {
    const {fixture} = await import('./demo-data.js?v=36.18');
    const businessId = requestedBusinessId || 'sucursal-a';
    return {...fixture(businessId), authorizedBusinesses:[
      {id:'sucursal-a',name:'Sucursal A · Demo'}, {id:'sucursal-b',name:'Sucursal B · Demo'}
    ], businessId, fullHistoryLoaded: true};
  }
  const api = adapter();
  const {user, allowed} = await sessionBusinesses(api);
  const chosen = requestedBusinessId || allowed[0].id;
  if (!allowed.some(b => b.id === chosen)) {
    throw new Error('Acceso denegado: esta sucursal no pertenece a tu sesión.');
  }
  const optionalCollection = (name) => typeof api.getCollection === 'function'
    ? Promise.resolve(api.getCollection(name, [['business_id', '==', chosen]]))
        .then(rows => Array.isArray(rows) ? rows.filter(r => !r?.business_id || r.business_id === chosen) : [])
        .catch(() => [])
    : Promise.resolve([]);
  // Sin las obligaciones de la Caja el total por pagar queda corto: se marca para decirlo, sin tumbar lo demás.
  let cajaSinLeer = false;
  const leeCaja = typeof api.getCollection === 'function'
    ? Promise.resolve(api.getCollection('pos_obligaciones', [['business_id', '==', chosen]]))
        .then(rows => { if (!Array.isArray(rows) || rows.partial_error) cajaSinLeer = true; return Array.isArray(rows) ? rows.filter(r => !r?.business_id || r.business_id === chosen) : []; })
        .catch(() => { cajaSinLeer = true; return []; })
    : Promise.resolve([]);
  const [accounts, categories, budgets, cards, commitments, commitmentPayments, preferences,
    costObligations, costPayments, costRecurrents, posObligaciones, suppliers] = await Promise.all([
    api.getFinanceAccounts(chosen), api.getFinanceCategories(chosen), api.getFinanceBudgets(chosen),
    api.getFinanceCards(chosen), api.getFinanceCommitments(chosen), api.getFinanceCommitmentPayments(chosen), api.getFinancePreferences(chosen),
    api.getCollection('cost_obligations', [['business_id', '==', chosen]]),
    api.getCollection('cost_payments', [['business_id', '==', chosen]]),
    api.getCollection('cost_recurrents', [['business_id', '==', chosen]]),
    leeCaja,
    optionalCollection('suppliers'),
  ]);
  scopedRows(accounts, chosen, 'cuentas');
  if (!accounts.length) throw new Error('Esta sucursal no tiene cuentas verificadas; no se mostrará un saldo cero.');
  for (const account of accounts) {
    const base = account.reconciled_balance_centavos ?? account.saldo_actual_centavos ?? account.saldo_inicial_centavos;
    if (!Number.isSafeInteger(base)) {
      throw new Error('Una cuenta carece de saldo base verificable; no se mostrarán cifras.');
    }
  }
  scopedRows(categories, chosen, 'categorías');
  scopedRows(budgets, chosen, 'presupuestos');
  scopedRows(cards, chosen, 'tarjetas');
  scopedRows(commitments, chosen, 'compromisos');
  scopedRows(commitmentPayments, chosen, 'pagos de compromisos');
  scopedRows(costObligations, chosen, 'obligaciones de Caja');
  scopedRows(costPayments, chosen, 'pagos de Caja');
  scopedRows(costRecurrents, chosen, 'costos recurrentes');
  const normText = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const seenObligationIds = new Set(costObligations.map(o => String(o?.id || o?.obligacionId || '').trim()).filter(Boolean));
  const mergedObligations = costObligations.slice();
  for (const ob of posObligaciones) {
    if (!ob || (ob.business_id && ob.business_id !== chosen)) continue;
    const oid = String(ob.id || ob.obligacionId || '').trim();
    if (oid && seenObligationIds.has(oid)) continue;
    const st = normText(ob.estado);
    const bal = Number(ob.saldoCentavos ?? ob.saldo_centavos ?? ob.saldoPendienteCentavos ?? ob.saldo_pendiente_centavos ?? ob.montoCentavos ?? ob.monto_centavos);
    if (['pagada', 'pagado', 'anulada', 'anulado', 'cancelada', 'cancelado', 'eliminada', 'eliminado'].includes(st) || !(Number.isSafeInteger(bal) && bal > 0)) continue;
    if (oid) seenObligationIds.add(oid);
    mergedObligations.push({
      ...ob,
      id: oid || `pos-ob-${mergedObligations.length}`,
      business_id: ob.business_id || chosen,
      concepto: ob.concepto || ob.descripcion || ob.proveedor || 'Obligación',
      saldoCentavos: bal,
      montoCentavos: Number(ob.montoCentavos ?? ob.monto_centavos) || bal,
      venceEn: ob.venceEn || ob.vence_en || ob.fechaVencimiento || '',
    });
  }
  // Un proveedor ya está cubierto solo por su id o por su nombre exacto en acreedor/proveedor; nunca por el concepto.
  const openSupplierNames = mergedObligations
    .filter(o => Number(o?.saldoCentavos ?? o?.saldo_centavos ?? o?.montoCentavos ?? o?.monto_centavos) > 0 && !['pagada', 'pagado', 'anulada', 'anulado', 'cancelada', 'cancelado', 'eliminada', 'eliminado'].includes(normText(o?.estado)))
    .map(o => ({
      supplierId: String(o?.supplierId || o?.proveedorId || o?.proveedor_id || '').trim(),
      names: [o?.acreedor, o?.proveedor].map(normText).filter(Boolean),
    }));
  for (const sup of suppliers) {
    if (!sup || (sup.business_id && sup.business_id !== chosen)) continue;
    if (sup.activo === false || sup.active === false) continue;
    const rawBal = sup.saldoPendienteCentavos ?? sup.saldo_pendiente_centavos ?? sup.saldoCentavos ?? sup.saldo_centavos ?? sup.deudaCentavos ?? sup.deuda_centavos;
    const bal = Number(rawBal);
    if (!(Number.isSafeInteger(bal) && bal > 0)) continue;
    const supName = String(sup.nombre || sup.name || sup.razonSocial || sup.razon_social || sup.empresa || sup.id || '').trim();
    const normSup = normText(supName);
    const sid = String(sup.id || '').trim();
    const alreadyOpen = openSupplierNames.some(o => (sid && o.supplierId === sid) || (normSup && o.names.includes(normSup)));
    if (alreadyOpen || !supName) continue;
    mergedObligations.push({
      id: `supplier:${sid || normSup}`,
      obligacionId: `supplier:${sid || normSup}`,
      supplierId: sid || undefined,
      business_id: chosen,
      concepto: supName,
      descripcion: supName,
      proveedor: supName,
      tipo: 'proveedor',
      estado: 'pendiente',
      saldoCentavos: bal,
      montoCentavos: bal,
      venceEn: sup.proximo_vencimiento || sup.proximoVencimiento || sup.venceEn || sup.vence_en || sup.fechaVencimiento || '',
      fechaVencimiento: sup.proximo_vencimiento || sup.proximoVencimiento || sup.venceEn || sup.vence_en || sup.fechaVencimiento || '',
      emitidaEn: sup.updated_at || sup.ultima_compra_at || '',
      source: 'supplier_balance',
    });
  }
  if (preferences && preferences.business_id !== chosen) {
    throw new Error('Las preferencias pertenecen a otra sucursal.');
  }
  const journalOpts = { accounts, preferences };
  const historyFrom = options.fullHistory ? (options.historyFrom || '2018-01-01T00:00:00.000Z') : options.historyFrom;
  if (historyFrom) journalOpts.historyFrom = historyFrom;
  // El diario canónico une archivo, sync_events, ventas y movimientos.
  const movements = scopedRows(await api.getFinanceJournal(chosen, journalOpts), chosen, 'diario');
  if (api.getCurrentUser()?.uid !== user.uid) {
    throw new Error('La sesión cambió durante la lectura. Vuelve a intentarlo.');
  }
  // CostoPagoRegistrado acredita una deuda, pero no demuestra por sí solo una
  // salida de cuenta. El diario ya registra la salida contable una sola vez.
  const sales = scopedRows(movements.sales || [], chosen, 'detalle de ventas');
  return {accounts, categories, movements, sales, budgets, cards, commitments, commitmentPayments,
    costObligations: mergedObligations, costPayments, costRecurrents,
    preferences, authorizedBusinesses:allowed, businessId:chosen, demo:false, fullHistoryLoaded: Boolean(historyFrom),
    ...(cajaSinLeer ? {obligacionesCajaSinLeer: true} : {})};
}

export async function loadFullFinanceHistory(requestedBusinessId, { accounts = [], preferences = null, historyFrom = '2018-01-01T00:00:00.000Z' } = {}) {
  if (!isLive) {
    const {fixture} = await import('./demo-data.js?v=36.18');
    const res = fixture(requestedBusinessId || 'sucursal-a');
    return { movements: res.movements || [], sales: res.sales || [], fullHistoryLoaded: true };
  }
  const api = adapter();
  const { user, allowed } = await sessionBusinesses(api);
  const chosen = requestedBusinessId || allowed[0].id;
  if (!allowed.some(b => b.id === chosen)) {
    throw new Error('Acceso denegado: esta sucursal no pertenece a tu sesión.');
  }
  const movements = scopedRows(await api.getFinanceJournal(chosen, { accounts, preferences, historyFrom }), chosen, 'diario histórico');
  if (api.getCurrentUser()?.uid !== user.uid) {
    throw new Error('La sesión cambió durante la lectura. Vuelve a intentarlo.');
  }
  const sales = scopedRows(movements.sales || [], chosen, 'detalle de ventas');
  return { movements, sales, fullHistoryLoaded: true };
}

// El perfil Facturador conserva un libro separado. Esta lectura no incorpora
// sus e-CF al diario de Caja ni a los saldos financieros de la PWA.
export async function loadFacturadorSales(requestedBusinessId, api = adapter()) {
  if (!isLive) return { businessId: requestedBusinessId || '', sales: [], demo: true };
  const { user, allowed } = await sessionBusinesses(api);
  const chosen = requestedBusinessId || allowed[0].id;
  if (!allowed.some(b => b.id === chosen)) {
    throw new Error('Acceso denegado: esta sucursal no pertenece a tu sesión.');
  }
  const rows = scopedRows(await api.getCollection('facturador_ventas', [['business_id', '==', chosen]], { complete: true }), chosen, 'ventas del Facturador');
  if (api.getCurrentUser()?.uid !== user.uid) {
    throw new Error('La sesión cambió durante la lectura. Vuelve a intentarlo.');
  }
  const sales = rows.map(row => {
    if (['total_centavos','itbis_centavos','subtotal_centavos'].some(k=>row[k]===null||row[k]===undefined||row[k]===''||typeof row[k]==='boolean')) {
      throw new Error('Un e-CF tiene importes no verificables; no se mostrarán cifras.');
    }
    const total = Number(row.total_centavos);
    const itbis = Number(row.itbis_centavos);
    const subtotal = Number(row.subtotal_centavos);
    if (![total, itbis, subtotal].every(Number.isSafeInteger) || total < 0 || itbis < 0 || subtotal < 0 || subtotal + itbis !== total) {
      throw new Error('Un e-CF tiene importes no verificables; no se mostrarán cifras.');
    }
    return { ...row, total_centavos: total, itbis_centavos: itbis, subtotal_centavos: subtotal };
  }).sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')) || String(b.encf || '').localeCompare(String(a.encf || '')));
  return { businessId: chosen, sales, demo: false };
}

// Descarga el archivo fiscal original desde un snapshot privado de Firebase.
// La accion del servidor vuelve a validar sesion, rol y business_id.
export async function loadFiscalBookDownload(businessId, book, api = adapter()) {
  if (!isLive) throw new Error('La descarga del libro requiere una sesión real.');
  if (!['active', 'template'].includes(book)) throw new Error('Archivo fiscal no admitido.');
  if (typeof api.assistantRequest !== 'function') throw new Error('La descarga fiscal no está disponible.');
  const { user, allowed } = await sessionBusinesses(api);
  const member = allowed.find(branch => branch.id === businessId);
  if (!member || !['owner', 'admin'].includes(member.role)) {
    throw new Error('Tu cuenta no puede descargar los libros de esta sucursal.');
  }
  const result = await api.assistantRequest({ action: 'pwaFiscalBookDownload', book, sucursal_de_trabajo: businessId });
  if (api.getCurrentUser()?.uid !== user.uid) throw new Error('La sesión cambió durante la descarga. Vuelve a iniciar sesión.');
  if (!result || result.ok !== true) throw new Error('No se pudo descargar el libro fiscal.');
  return result;
}

// Un fallo del servidor o de la red no dice si se guardó. Reintentar desde la misma pantalla repite el requestId.
const UNCONFIRMED = 'No se pudo confirmar si se guardó. No cierres ni cambies nada: pulsa Guardar otra vez; así no se duplica.';
const SERVER_ACTIONS = new Set(['fin.movement.create', 'fin.transfer.create', 'fin.account.reconcile']);

async function queueCall(payload, ruta = 'cola') {
  const user = window.DcarelaFirebase?.getCurrentUser?.();
  if (!user?.getIdToken) throw new Error('La sesión venció. Entre otra vez.');
  const envia = async token => fetch(new URL('/v1/finance/' + ruta, window.DCARELA_NUBE_URL), {method:'POST', cache:'no-store', redirect:'error',
    headers:{Authorization:'Bearer ' + token, 'Content-Type':'application/json'}, body:JSON.stringify(payload)});
  let response = await envia(await user.getIdToken());
  if (response.status === 401) response = await envia(await user.getIdToken(true));
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.ok !== true) {
    throw Object.assign(new Error(result.error || 'No se pudo comprobar lo pendiente.'), {status:response.status, code:result.code || ''});
  }
  return result;
}
// Historial de la Caja por mes: se lee siempre de la nube, con las PC encendidas o apagadas.
export const readSales = (sucursal, mes) => queueCall(mes ? {op:'mes', sucursal, mes} : {op:'indice', sucursal}, 'ventas');
export const readQueue = async () => (await queueCall({op:'lista'})).elementos;
export const dismissQueued = id => queueCall({op:'leido', id});

// Reintentar la misma acción repite su identificador: la cola la reconoce y no la guarda dos veces.
const queueIds = new Map();
export async function queueAction(body, copyAt = null) {
  if (!canQueue()) throw new Error('Esta acción necesita conexión completa. No se guardó nada.');
  const key = JSON.stringify(body), id = body.requestId || queueIds.get(key) || crypto.randomUUID();
  queueIds.set(key, id);
  let result;
  try { result = await queueCall({op:'anota', id, body, visto:copyAt}); }
  catch (error) {
    if (error?.status >= 400 && error.status < 500) { queueIds.delete(key); throw error; }
    throw new Error('No se pudo confirmar si se guardó. No cierre ni cambie nada: guarde otra vez; así no se duplica.');
  }
  queueIds.delete(key);
  if (result.elemento?.estado === 'rechazado') throw Object.assign(new Error(result.elemento.motivo || 'No se aceptó.'), {status:409});
  return {ok:true, id, queued:true, item:result.elemento};
}

async function registerOnServer(api, action, businessId, data) {
  const transfer = action === 'fin.transfer.create';
  if (businessId !== 'dcarela') throw noSalio('El registro desde el teléfono solo está disponible para Central.');
  if (data.obligacionId || data.compromisoId || data.recurrenteId) {
    throw noSalio('Desde el teléfono todavía no se puede marcar un compromiso como pagado. No se guardó.');
  }
  if (data.monedaOriginal) throw noSalio('Desde el teléfono el registro es solo en pesos. No se guardó.');
  const common = {action: 'pwaFinanceRegister', sucursal_de_trabajo: businessId, requestId: data.requestId};
  // Al conciliar viaja también lo que la pantalla mostraba: si la cuenta cambió desde entonces, el servidor no guarda.
  const body = action === 'fin.account.reconcile' ? {...common, tipo: 'conciliacion', cuentaId: data.cuentaId,
    ...(data.modoTarjeta ? {modoTarjeta: data.modoTarjeta, cifraCentavos: data.saldoObjetivoCentavos} : {saldoObjetivoCentavos: data.saldoObjetivoCentavos}), saldoAntesCentavos: data.saldoAntesCentavos,
    cuadreVisto: data.cuadreVisto, saldoVisto: data.saldoVisto, motivo: String(data.motivo || ''),
    gastoNoDocumentado: data.gastoNoDocumentado === true}
    : {...common, tipo: transfer ? 'transferencia' : data.tipo, cuentaId: transfer ? data.cuentaOrigenId : data.cuentaId,
      montoCentavos: data.montoCentavos, descripcion: String(data.descripcion || ''), fecha: data.fecha,
      ...(transfer ? {cuentaDestinoId: data.cuentaDestinoId} : {categoriaId: data.categoriaId || null}),
      // Solo viaja si la pantalla vio anunciado el impuesto: un servidor o una entrada anterior rechazaría el registro por este campo.
      ...(!transfer && data.medio ? {medio: data.medio} : {}),
      // Solo si la pantalla vio anunciado que el servidor pregunta, y nunca en la cola: sin esto el envío es el de la 36.14.
      ...(data.admiteDudas && !localQueueEnabled ? {admiteDudas: true, ...(data.duda ? {duda: data.duda} : {})} : {})};
  // La respuesta a una duda no se puede encolar: sin ella sería un gasto normal, quizá el mismo que ya descontó el banco.
  if (data.duda && localQueueEnabled) throw Object.assign(new Error('Para contestar esa pregunta hace falta conexión con Servicios. No se envió: la pregunta sigue aquí.'), {code:'pide_conexion'});
  if (localQueueEnabled) {
    if (body.tipo === 'conciliacion') throw Object.assign(new Error('Para conciliar una cuenta hace falta conexión completa: el saldo podría haber cambiado. No se guardó nada.'), {status:409});
    return queueAction(body);
  }
  return postToServer(api, body);
}

// La definición completa de un pago recurrente. `operacionId` es el requestId: repetirlo no crea otro evento.
// `vistoEn` es la versión que mostraba el teléfono: si el plan cambió después, el servidor lo rechaza.
function saveRecurringOnServer(api, businessId, entityId, {requestId, operacionId, vistoEn, pago, ...datos}) {
  return postToServer(api, {action: 'pwaRecurringSave', sucursal_de_trabajo: businessId, requestId: operacionId, recurrenteId: entityId, ...(vistoEn === undefined ? {} : {vistoEn}), ...(pago ? {pago} : {}), datos});
}

// Rechazo de este teléfono antes de enviar nada: no cuenta como envío sin respuesta.
function noSalio(message) { return Object.assign(new Error(message), {definitivo: true}); }

async function postToServer(api, body) {
  let result;
  try {
    result = await api.assistantRequest(body);
  } catch (error) {
    // Una entrada en la nube anterior no conoce el campo: se envía como antes. Una respuesta a una duda no se rebaja.
    if (error?.code === 'migration_in_progress' && body.admiteDudas && !body.duda) { const {admiteDudas, ...sin} = body; return postToServer(api, sin); }
    // Solo un rechazo explícito del servidor (4xx con explicación) asegura que no se guardó.
    const message = String(error?.message || '');
    if (error?.status >= 400 && error.status < 500 && !/^[a-z_]+$/.test(message)) throw error;
    throw new Error(UNCONFIRMED);
  }
  if (result?.ok === false && body.admiteDudas && result.duda) return {ok: false, duda: result.duda};
  if (result?.ok !== true || !result.id) throw new Error(UNCONFIRMED);
  api.invalidateReadCache?.();
  return {ok: true, id: result.id, savedOnServer: true, ...(result.enlazado === true ? {enlazado: true} : {}), ...(Array.isArray(result.cargos) ? {cargos: result.cargos} : {}), ...(Array.isArray(result.cargosEnsayo) ? {cargosEnsayo: result.cargosEnsayo} : {}), ...(typeof result.updated_at === 'string' ? {updated_at: result.updated_at} : {})};
}

// `pwaFinancePendientes`: cuerpo exacto (ni un campo de más) y una sola lectura de la respuesta. Quien llama decide por `code` y por estas marcas:
// - definitivo: no quedó nada guardado (4xx con explicación, la Caja ocupada o la entrada no lo dejó pasar).
// - cualquier otro fallo, o una respuesta sin la forma del contrato: no se sabe. Se repite con el MISMO requestId y el MISMO cuerpo.
export async function pendientesServidor(operacion, campos = {}, businessId = 'dcarela') {
  if (!canUsePendientes() || businessId !== 'dcarela') throw Object.assign(new Error('Esto todavía no está disponible desde el teléfono.'), {definitivo:true, code:'apagado'});
  const api = adapter(), escribe = operacion !== 'estado';
  const sinConfirmar = () => new Error(escribe ? UNCONFIRMED : 'No se pudo consultar. Intente de nuevo.');
  let r;
  try {
    r = await api.assistantRequest({action:'pwaFinancePendientes', operacion, sucursal_de_trabajo:businessId, ...campos});
  } catch (error) {
    if (error?.status >= 400 && error.status < 500 && ![408, 425, 429].includes(error.status)) throw Object.assign(error, {definitivo:true});
    if (error?.status === 503 && ['ocupado', 'migration_in_progress'].includes(error.code)) throw Object.assign(error, {definitivo:true});
    throw sinConfirmar();
  }
  if (r?.ok !== true || r.operacion !== operacion) throw sinConfirmar();
  if (!escribe) return r;
  if (r.id !== campos.requestId || typeof r.guardado !== 'boolean' || (r.modo !== undefined && r.modo !== (r.guardado ? 'guardado' : 'ensayo')) || !r.resultado) throw sinConfirmar();
  if (r.guardado) api.invalidateReadCache?.();
  return r;
}

// `pwaFinanzasAuto` (auto.js): un 4xx asegura que no se guardó; cualquier otro fallo en una escritura no se sabe.
export async function autoServidor(body) {
  const api = adapter(), escribe = !['estado', 'preguntas', 'reglas', 'llaves', 'descuadre'].includes(body.operacion);
  const sinConfirmar = () => new Error(escribe ? UNCONFIRMED : 'No se pudo consultar. Intente de nuevo.');
  // Una escritura dudosa pudo guardarse: la próxima lectura no puede salir de la caché.
  const dudosa = () => { if (escribe) api.invalidateReadCache?.(); return sinConfirmar(); };
  let r;
  try { r = await api.assistantRequest(body); } catch (error) {
    if (error?.status >= 400 && error.status < 500 && ![408, 425, 429].includes(error.status)) throw error;
    throw dudosa();
  }
  if (r?.ok !== true) throw dudosa();
  if (escribe) api.invalidateReadCache?.();
  return r;
}

export async function commitAction(action, businessId, entityId, data) {
  if (!isLive) return {preview:true};
  if (action === 'fin.movement.cancel' && !canCancelMovement(businessId)) {
    throw new Error('La anulación desde la PWA está pausada hasta verificar la actualización de Caja. No se modificó el movimiento.');
  }
  if (!['fin.movement.create','fin.transfer.create','fin.movement.cancel','fin.account.reconcile','fin.commitment.deactivate','cost.obligation.cancel','fin.books.request','cost.recurring.upsert','cost.obligation.upsert','fin.card.upsert'].includes(action) ||
      !data?.requestId || typeof data.requestId !== 'string') {
    throw new Error('Operación financiera no admitida o sin identificador estable.');
  }
  const onServer = SERVER_ACTIONS.has(action) && !canRegister() && canRegisterOnServer();
  const recurringOnServer = action === 'cost.recurring.upsert' && Boolean(data.operacionId) && !canRegister() && canSaveRecurringOnServer();
  if (!onServer && !recurringOnServer && !canRegister()) throw noSalio('Registra desde la PWA oficial con una cuenta autorizada.');
  const api = adapter();
  const {allowed} = await sessionBusinesses(api);
  const member = allowed.find(b => b.id === businessId);
  if (!member || !['owner','admin'].includes(member.role)) throw noSalio('No tienes permiso de escritura en esta sucursal.');
  if (onServer) return registerOnServer(api, action, businessId, data);
  if (recurringOnServer) return saveRecurringOnServer(api, businessId, entityId, data);
  return api.adminAction(action, businessId, member.role, entityId, data);
}

export async function loadLiveConnectivity(businessId) {
  if (!isLive) return { connected: false, mode: 'demo', businessId, devices: [], shifts: [] };
  const api = adapter();
  const user = api.getCurrentUser?.();
  if (!user) return { connected: false, reason: 'AUTH_REQUIRED', businessId, devices: [], shifts: [] };
  const [devices, shifts] = await Promise.all([
    typeof api.getCollection === 'function'
      ? api.getCollection('devices', [['business_id', '==', businessId]]).catch(() => [])
      : Promise.resolve([]),
    typeof api.getCashShifts === 'function'
      ? api.getCashShifts(businessId, 10).catch(() => [])
      : Promise.resolve([]),
  ]);
  const cleanDevices = Array.isArray(devices) ? devices.filter((d) => !d.business_id || d.business_id === businessId) : [];
  const cleanShifts = Array.isArray(shifts) ? shifts.filter((s) => !s.business_id || s.business_id === businessId) : [];
  return {
    connected: true,
    projectId: window.__DCARELA_FIREBASE_CONFIG?.projectId || 'erikccarela',
    businessId,
    userEmail: user.email || '',
    devices: cleanDevices,
    shifts: cleanShifts,
    openShifts: cleanShifts.filter((s) => ['open', 'abierta', 'activo'].includes(String(s.status || s.estado || '').toLowerCase())),
  };
}

// Consulta bajo demanda: el asiento en Firebase y su aplicación en una Caja
// son hechos distintos. Un resultado vacío no confirma que la terminal falló.
export async function getTerminalReceipt(businessId, movement) {
  if (!isLive) return {status:'demo'};
  const eventId = String(movement?.sync_event_id || '');
  const movementId = String(movement?.id || '');
  const createdAt = String(movement?.created_at || '');
  const historicalCashRepair = /^owner-repair-20261105-cash-(entrada|comida|regalos|desayuno|viajante|intermediarios)$/.test(movementId);
  if ((!eventId && !historicalCashRepair) || !movementId || !Number.isFinite(Date.parse(createdAt))) {
    return {status:'unavailable'};
  }
  const api = adapter();
  if (typeof api.getSyncEvents !== 'function') throw new Error('No se puede saber si llegó a la Caja.');
  const {user, allowed} = await sessionBusinesses(api);
  if (!allowed.some(branch => branch.id === businessId) || movement.business_id !== businessId) {
    throw new Error('Movimiento fuera de la sucursal autorizada.');
  }
  let sourceEventId = eventId;
  let from = createdAt;
  if (historicalCashRepair) {
    if (typeof api.getDocument !== 'function') throw new Error('No se puede verificar el evento de reparación.');
    const repairId = `projection-repair-20261111-${movementId}`;
    const repair = await api.getDocument('sync_events', repairId);
    const repairAt = String(repair?.received_at_cloud || '');
    const accountId = String(movement.cuenta_id || '');
    const amount = Number(movement.monto_centavos);
    const payload = repair?.payload || {};
    const accountMatches = movement.tipo === 'ingreso'
      ? payload.cuentaDestinoId === accountId
      : payload.cuentaOrigenId === accountId;
    if (repair?.id !== repairId || repair.business_id !== businessId
      || repair.event_type !== 'LedgerMovimientoRegistrado'
      || repair.projection_repair_only !== true || repair.entity_id !== movementId
      || payload.ledgerId !== movementId || !Number.isSafeInteger(amount)
      || payload.importeDopCentavos !== amount || !accountId || !accountMatches
      || !Number.isFinite(Date.parse(repairAt))) return {status:'unavailable'};
    sourceEventId = repairId;
    from = repairAt;
  }
  const limit = 500;
  const events = await api.getSyncEvents(businessId, {
    from, eventTypes:['EventoNubeAplicado'], includeArchives:false, limit
  });
  if (!Array.isArray(events) || api.getCurrentUser()?.uid !== user.uid) {
    throw new Error('No se pudo comprobar en la Caja con su sesión.');
  }
  const receipt = events.find(event => event?.business_id === businessId
    && event.event_type === 'EventoNubeAplicado'
    && event.source === 'pos_local_firebase'
    && event.payload?.sourceEventId === sourceEventId
    && event.payload?.sourceEventType === 'LedgerMovimientoRegistrado'
    && event.payload?.sourceEntityId === movementId
    && event.device_id === event.payload?.appliedByDeviceId
    && typeof event.payload?.appliedByDeviceId === 'string'
    && event.payload.appliedByDeviceId.trim());
  if (receipt) return {status:'applied', deviceId:receipt.payload.appliedByDeviceId,
    appliedAt:receipt.payload.appliedAt || receipt.received_at_cloud || '',
    ...(historicalCashRepair ? {historicalRepair:true} : {})};
  return {status:events.length >= limit ? 'inconclusive' : 'not_observed'};
}
