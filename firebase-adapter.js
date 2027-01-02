/**
 * D' Carela POS - Firebase Adapter
 * Bridge for Firebase Authentication and Cloud Firestore.
 * Supports both standalone Firebase operation and hybrid backend coexistence.
 */
(function() {
  'use strict';

  // La configuración web vive en firebase-config.js. No se duplica aquí para
  // evitar que una copia desactualizada conecte silenciosamente otro proyecto.
  const cfg = window.__DCARELA_FIREBASE_CONFIG || null;

  let app = null;
  let auth = null;
  let db = null;
  let initialized = false;
  const eventArchiveCache = new Map();
  const syncEventQueryCache = new Map();
  const SYNC_EVENT_MAX_BATCH = 5000;
  const SYNC_EVENT_DELTA_BATCH = 250;
  const SYNC_EVENT_QUERY_TTL_MS = 2 * 60 * 1000;
  // Tope duro de documentos por consulta acotada (ventas, turnos). Existe para
  // que ningun modulo pueda volver a pedir la coleccion historica completa.
  const SALES_MAX_BATCH = 500;
  const collectionReadRequests = new Map();
  let firestoreReadRetryAt = 0;
  const FIRESTORE_QUOTA_PAUSE_MS = 15 * 60 * 1000;
  const KNOWN_ARCHIVE_CANCELLATIONS = Object.freeze([
    {
      id: "13f5128b-f8ec-401a-97ed-f76307aa81ac",
      business_id: "dcarela",
      device_id: "pos-d0527aab-0a36-4842-b050-247ac677f71f",
      event_id: "13f5128b-f8ec-401a-97ed-f76307aa81ac",
      event_type: "VentaCancelada",
      entity_type: "ventas",
      entity_id: "93356a4c-3ca8-4678-b05c-4e3ba4ca54f3",
      payload: {
        ventaId: "93356a4c-3ca8-4678-b05c-4e3ba4ca54f3",
        usuarioId: "a1f055ed-129b-4ec2-a532-d8ce0233e793",
        motivo: "Venta de prueba no presente en los respaldos Firebird entregados",
        anuladaEn: "2026-07-13T09:35:42.7966542Z"
      },
      created_at_local: "2026-07-13T09:35:42.7985275Z",
      received_at_cloud: "2026-07-13T09:35:42.7985275Z",
      status: "archived",
      source: "pos_local_verified_archive"
    },
    {
      id: "057f9000-be56-4e56-8c1a-515359551c83",
      business_id: "dcarela",
      device_id: "pos-d0527aab-0a36-4842-b050-247ac677f71f",
      event_id: "057f9000-be56-4e56-8c1a-515359551c83",
      event_type: "VentaCancelada",
      entity_type: "ventas",
      entity_id: "4c35dae1-95d3-4af4-b8e1-33eba84a7b5b",
      payload: {
        ventaId: "4c35dae1-95d3-4af4-b8e1-33eba84a7b5b",
        usuarioId: "a1f055ed-129b-4ec2-a532-d8ce0233e793",
        motivo: "El cliente cambio de producto",
        anuladaEn: "2026-07-17T21:57:47.3144206Z"
      },
      created_at_local: "2026-07-17T21:57:47.3145304Z",
      received_at_cloud: "2026-07-17T21:57:47.3145304Z",
      status: "archived",
      source: "pos_local_verified_archive"
    },
    {
      id: "eaf4bf81-6bf5-41c2-b192-0798a10d3d8b",
      business_id: "dcarela",
      device_id: "pos-d0527aab-0a36-4842-b050-247ac677f71f",
      event_id: "eaf4bf81-6bf5-41c2-b192-0798a10d3d8b",
      event_type: "VentaCancelada",
      entity_type: "ventas",
      entity_id: "c57110b8-8160-4ae9-aedb-f7271fe6b169",
      payload: {
        ventaId: "c57110b8-8160-4ae9-aedb-f7271fe6b169",
        usuarioId: "a1f055ed-129b-4ec2-a532-d8ce0233e793",
        folio: 26703,
        turnoId: "b8230ebe-5d5b-4a60-91f3-0a1ca72301db",
        cajeroNombre: "Administrador",
        totalCobradoCentavos: 124000,
        motivo: "error de registro",
        vendidaEn: "2026-07-25T15:26:36.7649105Z",
        anuladaEn: "2026-07-25T15:27:48.3947088Z"
      },
      created_at_local: "2026-07-25T15:27:48.3948138Z",
      received_at_cloud: "2026-07-25T15:27:48.3948138Z",
      status: "archived",
      source: "pos_local_verified_archive"
    }
  ]);

  function firestoreQuotaError() {
    const error = new Error('Cuota de lecturas Firebase agotada. Las consultas se pausaron temporalmente; no se borraron datos.');
    error.code = 'resource-exhausted';
    error.retryAt = firestoreReadRetryAt;
    return error;
  }

  function observeReadPhase(promise, phase, callback) {
    const startedAt = Date.now();
    const report = state => {
      // Diagnostics must never change a read's result or expose its payload.
      try { callback?.(phase, state, Math.max(0, Date.now() - startedAt)); } catch (_) {}
    };
    report('loading');
    return Promise.resolve(promise).then(value => {
      report('done');
      return value;
    }, error => {
      report('error');
      throw error;
    });
  }

  function financeMovementKey(item) {
    const metadata = item?.metadata || {};
    let key = String(item?.ledger_id || item?.idempotency_key || metadata.idempotency_key || item?.id || "")
      .trim().toLowerCase();
    // Las conciliaciones migradas existen como documento `fin-*` y como
    // evento `sync-ledger-*`. Son dos proyecciones del mismo asiento, no dos
    // gastos. Los UUID normales permanecen intactos.
    while (/^(?:sync-ledger-|ledger-|fin-)/.test(key)) {
      key = key.replace(/^(?:sync-ledger-|ledger-|fin-)/, "");
    }
    return key || String(item?.id || item?.sync_event_id || "");
  }

  function foreignConversion(payload) {
    const code = String(payload?.monedaOriginal || '').toUpperCase();
    const rate = String(payload?.tipoCambio ?? '').trim();
    return /^[A-Z]{3}$/.test(code) && code !== 'DOP' && Number.isSafeInteger(Number(payload?.importeOriginalCentavos))
      && Number(payload.importeOriginalCentavos) > 0 && rate !== '' && rate !== '1';
  }

  function financeMovementFromLedgerEvent(event, businessId) {
    let payload = event.payload || {};
    if (typeof payload === 'string') {
      try { payload = JSON.parse(payload); } catch { throw new Error('Evento contable con JSON invalido.'); }
    }
    const type = String(payload.tipo || 'gasto').trim().toLowerCase();
    const sourceAccount = payload.cuentaOrigenId || payload.cuenta_origen_id
      || (type !== 'ingreso' ? payload.cuentaId || payload.cuenta_id : null);
    const targetAccount = payload.cuentaDestinoId || payload.cuenta_destino_id
      || (type === 'ingreso' ? payload.cuentaId || payload.cuenta_id : null);
    const descRaw = payload.descripcion || event.event_type || 'Movimiento de caja Windows';
    let resolvedCategory = payload.categoria || '';
    if (!payload.categoriaId && !payload.categoria_id && /^alquiler$/i.test(String(resolvedCategory).trim())) {
      if (/\b(nomina|n[oó]mina|salario|sueldo|prestaciones\s+laborales)\b/i.test(descRaw) && !/\b(alquiler|renta|local)\b/i.test(descRaw)) {
        resolvedCategory = 'Nómina';
      } else if (/\b(contab|contador|contabilidad|denni)\b/i.test(descRaw) && !/\b(alquiler|renta|local)\b/i.test(descRaw)) {
        resolvedCategory = 'Contabilidad';
      }
    }
    return {
      id: payload.ledgerId || event.entity_id || event.event_id || event.id,
      ledger_id: payload.ledgerId || event.entity_id || null,
      business_id: event.business_id || businessId,
      tipo: type,
      categoria: resolvedCategory,
      descripcion: descRaw,
      monto_centavos: Number(payload.importeDopCentavos ?? payload.importe_dop_centavos ?? 0),
      importe_dop_centavos: Number(payload.importeDopCentavos ?? payload.importe_dop_centavos ?? 0),
      // Con conversión explícita (importe y tasa originales) el importe del asiento ya está en pesos.
      ...(foreignConversion(payload)
        ? { moneda: 'DOP', moneda_original: String(payload.monedaOriginal).toUpperCase(),
            importe_original_centavos: Number(payload.importeOriginalCentavos), tipo_cambio: String(payload.tipoCambio) }
        : { moneda: payload.monedaOriginal || 'DOP' }),
      estado: String(payload.estado || 'confirmado').trim().toLowerCase(),
      fecha: businessDay(payload.fecha || payload.fechaEfectiva || event.created_at_local || event.received_at_cloud || ''),
      cuenta_id: sourceAccount || targetAccount || null,
      cuenta_origen_id: sourceAccount || null,
      cuenta_destino_id: targetAccount || null,
      categoria_id: payload.categoriaId || payload.categoria_id || null,
      payee: payload.payee || null,
      nota: payload.observaciones || '',
      origen: payload.origen || 'pos',
      venta_id: payload.ventaId || payload.venta_id || null,
      sale_id: payload.saleId || payload.sale_id || null,
      venta_folio: payload.ventaFolio || payload.venta_folio || null,
      gasto_id: payload.gastoId || payload.gasto_id || null,
      caja_movimiento_id: payload.cajaMovimientoId || payload.movimientoCajaId || null,
      abono_id: payload.abonoId || null,
      compromiso_id: payload.compromisoId || null,
      pago_compromiso_id: payload.pagoCompromisoId || null,
      sync_event_id: event.event_id || event.id,
      observaciones: payload.observaciones || '',
      source: 'pos_sync_event',
      updated_at: event.created_at_local || event.received_at_cloud,
      afecta_resultado: payload.afecta_resultado ?? payload.afectaResultado,
      metadata: payload.metadata || {},
      ...(payload.balance_effects ? {balance_effects:payload.balance_effects, balance_effect_version:payload.balance_effect_version || 1} : {}),
      idempotency_key: payload.idempotencyKey || payload.idempotency_key || null,
      comision_centavos: payload.comision_centavos ?? payload.comisionCentavos ?? 0,
      comision_movimiento_id: payload.comision_movimiento_id || payload.fee_movement_id || null,
      transferencia_id: payload.transferencia_id || payload.transfer_id || null,
      source_timestamp: payload.fechaEfectiva || event.created_at_local || event.received_at_cloud || event.created_at || ''
    };
  }

  let freshReads = 0;
  async function readFirestoreQuery(query, key, options = {}) {
    // Deduplicate concurrent consumers only: do not cache balances or mutable
    // collections after completion, nor substitute empty rows for read errors.
    const owner = auth?.currentUser?.uid || 'signed-out';
    const requestKey = `${owner}|${key}|${options.source || 'default'}`;
    if (collectionReadRequests.has(requestKey)) return collectionReadRequests.get(requestKey);
    if (Date.now() < firestoreReadRetryAt) throw firestoreQuotaError();
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(
        new Error('La consulta tardo demasiado. Reintenta cuando la conexion responda.'),
        { code: 'deadline-exceeded' })), 20000);
    });
    const pending = Promise.race([Promise.resolve().then(() => query.get({ source: 'server', ...options })), deadline]).catch(error => {
      if (error?.code === 'resource-exhausted' || error?.code === 'firestore/resource-exhausted'
        || /quota exceeded|RESOURCE_EXHAUSTED/i.test(String(error?.message || ''))) {
        firestoreReadRetryAt = Date.now() + FIRESTORE_QUOTA_PAUSE_MS;
        throw firestoreQuotaError();
      }
      throw error;
    });
    collectionReadRequests.set(requestKey, pending);
    try { return await pending; }
    finally {
      clearTimeout(timer);
      if (collectionReadRequests.get(requestKey) === pending) collectionReadRequests.delete(requestKey);
    }
  }

  function restDocumentValue(value) {
    if ('nullValue' in value) return null;
    for (const key of ['stringValue', 'booleanValue', 'timestampValue', 'referenceValue', 'bytesValue']) {
      if (key in value) return value[key];
    }
    if ('integerValue' in value || 'doubleValue' in value) {
      const n = Number(value.integerValue ?? value.doubleValue);
      if (!Number.isFinite(n) || ('integerValue' in value && !Number.isSafeInteger(n))) throw new Error('Número remoto inválido.');
      return n;
    }
    if (value.arrayValue) return (value.arrayValue.values || []).map(restDocumentValue);
    if (value.mapValue) return Object.fromEntries(Object.entries(value.mapValue.fields || {}).map(([k, v]) => [k, restDocumentValue(v)]));
    if (value.geoPointValue) return value.geoPointValue;
    throw new Error('Tipo de dato remoto no reconocido.');
  }

  // Las lecturas puntuales que validan el acceso no necesitan un canal persistente.
  // Se usa el ID token del usuario (reglas Firestore), nunca credenciales de servidor.
  // Los proyectos demo usan el SDK conectado al emulador. El REST público
  // ignoraría useEmulator() y consultaría un proyecto remoto inexistente.
  const canReadDirect = () => typeof fetch === 'function' && cfg?.projectId
    && !String(cfg.projectId).startsWith('demo-') && auth?.currentUser?.getIdToken;
  async function firestoreDirect(path, body = null, fresh = false) {
    const user = auth.currentUser;
    const key = `rest-read|${user.uid}|${path}|${JSON.stringify(body)}`;
    // `fresh` ni se une a una lectura en vuelo ni se ofrece a las demás.
    if (!fresh && collectionReadRequests.has(key)) return collectionReadRequests.get(key);
    const request = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 60000);
      try {
        const token = await user.getIdToken();
        if (auth.currentUser?.uid !== user.uid) throw Object.assign(new Error('La sesión cambió.'), {code:'unauthenticated'});
        const base = window.DCARELA_NUBE_URL ? String(window.DCARELA_NUBE_URL).replace(/\/$/, '') + '/firestore/v1' : 'https://firestore.googleapis.com/v1';
        const response = await fetch(`${base}/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents${path.startsWith(':') ? '' : '/'}${path}`, {
          headers: {Authorization: `Bearer ${token}`}, signal: controller.signal, cache:'no-store', redirect:'error',
          ...(body ? {method:'POST',body:JSON.stringify(body),headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'}} : {}),
        });
        if (auth.currentUser?.uid !== user.uid) throw Object.assign(new Error('La sesión cambió.'), {code:'unauthenticated'});
        if (response.status === 404) return null;
        if (!response.ok) {
          let error;try { error = await response.json(); } catch (_) {}
          const detail = Array.isArray(error) ? error[0]?.error : error?.error;
          const code = String(detail?.status || '').toLowerCase().replaceAll('_','-')
            || (response.status === 403 ? 'permission-denied' : response.status === 401 ? 'unauthenticated' : 'unavailable');
          if (code === 'resource-exhausted') { firestoreReadRetryAt = Date.now() + FIRESTORE_QUOTA_PAUSE_MS; throw firestoreQuotaError(); }
          throw Object.assign(new Error('No se pudo verificar la lectura remota.'), {code});
        }
        const document = await response.json();
        if (auth.currentUser?.uid !== user.uid) throw Object.assign(new Error('La sesión cambió.'), {code:'unauthenticated'});
        return document;
      } finally { clearTimeout(timer); }
    })();
    if (!fresh) collectionReadRequests.set(key, request);
    try { return await request; }
    finally { if (collectionReadRequests.get(key) === request) collectionReadRequests.delete(key); }
  }
  async function readDocumentDirect(collectionName, docId) {
    const path = [...String(collectionName).split('/'), String(docId)].map(encodeURIComponent).join('/');
    const document = await firestoreDirect(path);
    return document ? {id:String(docId), ...Object.fromEntries(Object.entries(document.fields || {}).map(([k,v])=>[k,restDocumentValue(v)]))} : null;
  }
  function restFilterValue(value) {
    if (value === null) return {nullValue:null};
    if (typeof value === 'boolean') return {booleanValue:value};
    if (typeof value === 'number') return Number.isSafeInteger(value) ? {integerValue:String(value)} : {doubleValue:value};
    if (Array.isArray(value)) return {arrayValue:{values:value.map(restFilterValue)}};
    if (value?.toDate) return {timestampValue:value.toDate().toISOString()};
    if (value instanceof Date) return {timestampValue:value.toISOString()};
    return {stringValue:String(value)};
  }
  async function readCollectionDirect(name, conditions = [], orders = [], maximum = null, after = null, fresh = false) {
    if (Date.now() < firestoreReadRetryAt) throw firestoreQuotaError();
    const parts = String(name).split('/'), collectionId = parts.pop();
    const ops = {'==':'EQUAL','!=':'NOT_EQUAL','>':'GREATER_THAN','>=':'GREATER_THAN_OR_EQUAL','<':'LESS_THAN','<=':'LESS_THAN_OR_EQUAL','in':'IN','not-in':'NOT_IN','array-contains':'ARRAY_CONTAINS','array-contains-any':'ARRAY_CONTAINS_ANY'};
    const filters = conditions.filter(c=>Array.isArray(c) && c.length === 3).map(([field,op,value]) => {
      if (!ops[op]) throw new Error('Filtro remoto no compatible.');
      return {fieldFilter:{field:{fieldPath:field},op:ops[op],value:restFilterValue(value)}};
    });
    const order = [...orders];
    // El SDK agrega estos órdenes implícitos; REST exige declararlos cuando
    // se envía un orderBy. El archivo usa events_to >= inicio.
    const inequality = [...new Set(conditions.filter(c=>Array.isArray(c) && ['>','>=','<','<=','!=','not-in'].includes(c[1]))
      .map(c=>c[0]))].sort();
    for (const field of inequality) if (!order.some(([f])=>f === field)) order.push([field,order.at(-1)?.[1] || 'asc']);
    if (!order.some(([field])=>field === '__name__')) order.push(['__name__',order.at(-1)?.[1] || 'asc']);
    const structuredQuery = {from:[{collectionId}],
      ...(filters.length ? {where:filters.length === 1 ? filters[0] : {compositeFilter:{op:'AND',filters}}} : {}),
      orderBy:order.map(([field,direction])=>({field:{fieldPath:field},direction:direction === 'desc' ? 'DESCENDING' : 'ASCENDING'})),
      ...(maximum ? {limit:maximum} : {}),
      ...(after ? {startAt:{before:false,values:order.map(([field])=> field === '__name__' ? {referenceValue:after.__restDocument.name} : after.__restDocument.fields[field])}} : {}),
    };
    const endpoint = parts.length ? parts.map(encodeURIComponent).join('/') + ':runQuery' : ':runQuery';
    // :runQuery va unido a documents, sin una barra adicional.
    let rows;
    try { rows = await firestoreDirect(endpoint, {structuredQuery}, fresh); }
    catch (error) { console.warn('Lectura Firestore interrumpida:', collectionId, error?.code || 'network'); throw error; }
    const failure = rows.find(row=>row.error);
    if (failure) throw Object.assign(new Error('La consulta remota no se completó.'), {code:String(failure.error.status || 'unavailable').toLowerCase().replaceAll('_','-')});
    return {metadata:{fromCache:false},docs:rows.filter(row=>row.document).map(({document})=>({
      id:document.name.split('/').at(-1),__restDocument:document,
      data:()=>Object.fromEntries(Object.entries(document.fields || {}).map(([k,v])=>[k,restDocumentValue(v)])),
    }))};
  }

  function syncQueryMarkerKey(queryKey) {
    return `dcarela:sync-events-primed:v1:${queryKey}`;
  }

  function hasSyncQueryMarker(queryKey) {
    try { return localStorage.getItem(syncQueryMarkerKey(queryKey)) === '1'; }
    catch (_) { return false; }
  }

  function markSyncQueryPrimed(queryKey) {
    try { localStorage.setItem(syncQueryMarkerKey(queryKey), '1'); }
    catch (_) { /* Firebase mantiene la cache aunque localStorage no este disponible. */ }
  }

  function initFirebase() {
    if (initialized) return { app, auth, db };
    try {
      if (!cfg) return { app, auth, db };
      if (typeof firebase !== 'undefined' && firebase.initializeApp) {
        if (!firebase.apps || !firebase.apps.length) {
          app = firebase.initializeApp(cfg);
        } else {
          app = firebase.app();
        }
        auth = firebase.auth();
        db = firebase.firestore();
        // Enable offline persistence if available
        if (db && db.enablePersistence) {
          db.enablePersistence({ synchronizeTabs: true }).catch(err => {
            if (err.code !== 'failed-precondition' && err.code !== 'unimplemented') {
              console.warn('Firestore persistence warning:', err);
            }
          });
        }
        initialized = true;
      }
    } catch (e) {
      console.warn('Firebase initialization notice:', e.message);
    }
    return { app, auth, db };
  }

  // Auto-init on script load if SDK is present
  initFirebase();

  const nowIso = () => new Date().toISOString();
  const businessDay = value => {
    if (!value) return '';
    if (window.DcarelaFinanceCore?.businessDay) return window.DcarelaFinanceCore.businessDay(value);
    const raw = String(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) return raw.slice(0, 10);
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Santo_Domingo', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(date);
    const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}`;
  };
  const uuid = () => (globalThis.crypto?.randomUUID?.() ||
    'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    }));
  const integer = (value, label = 'valor', minimum = 0) => {
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < minimum) {
      throw new Error(`${label} no es un entero de centavos valido.`);
    }
    return parsed;
  };
  const milli = (value, label = 'cantidad') => {
    const normalized = String(value ?? '').trim().replace(',', '.');
    if (!/^\d+(?:\.\d{1,3})?$/.test(normalized)) throw new Error(`${label} no es valida.`);
    const parsed = Math.round(Number(normalized) * 1000);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) throw new Error(`${label} debe ser mayor que cero.`);
    return parsed;
  };
  const quantityText = value => {
    const whole = Math.trunc(value / 1000);
    const fraction = String(value % 1000).padStart(3, '0').replace(/0+$/, '');
    return fraction ? `${whole}.${fraction}` : String(whole);
  };
  const roundDivide = (numerator, denominator) => Math.round(numerator / denominator);
  const text = (value, max = 500) => String(value ?? '').trim().slice(0, max);

  function roleCanSell(role) {
    return ['owner', 'admin', 'cajero'].includes(String(role || '').toLowerCase());
  }

  function permissionsForRole(role) {
    const admin = ['owner', 'admin'].includes(String(role || '').toLowerCase());
    const seller = roleCanSell(role);
    return {
      canUse: seller,
      canOpenShift: seller,
      canCreateSale: seller,
      canCloseShift: seller,
      canCancelSale: admin,
      canOverridePrice: admin,
      canForceInventory: admin,
      canOpenCommonSale: admin,
      canParkSale: seller,
      canVerifyPrice: seller
    };
  }

  const WEB_SALE_CAPABILITIES = Object.freeze([
    'ventas', 'pagos_mixtos', 'credito', 'pendientes', 'cotizaciones',
    'anulaciones', 'entradas_salidas', 'arqueo', 'impresion', 'clientes',
    'productos', 'inventario', 'reportes', 'finanzas', 'atajos_f1_f12',
    'seguimiento_transferencias'
  ]);

  function webShiftSummary(shift) {
    const opening = Number(shift?.montoAperturaCentavos || 0);
    const cash = Number(shift?.cashSalesCentavos || 0);
    const entries = Number(shift?.entriesCentavos || 0);
    const exits = Number(shift?.exitsCentavos || 0);
    const refunds = Number(shift?.cashRefundsCentavos || 0);
    const customerPayments = Number(shift?.customerCashPaymentsCentavos || 0);
    const previousSalesCash = Number(shift?.previousSalesCashEntriesCentavos || 0);
    const pettyCashEntries = Number(shift?.pettyCashEntriesCentavos || 0);
    const customerDeposits = Number(shift?.customerDepositsCentavos || 0);
    const deliver = cash + customerPayments + entries - exits - refunds;
    return {
      saleCount: Number(shift?.saleCount || 0),
      grossSalesCentavos: Number(shift?.grossSalesCentavos || 0),
      cashSalesCentavos: cash,
      customerCashPaymentsCentavos: customerPayments,
      entriesCentavos: entries,
      previousSalesCashEntriesCentavos: previousSalesCash,
      pettyCashEntriesCentavos: pettyCashEntries,
      customerDepositsCentavos: customerDeposits,
      exitsCentavos: exits,
      cashRefundsCentavos: refunds,
      cashToDeliverCentavos: deliver,
      expectedCashCentavos: opening + deliver,
    };
  }

  async function firebaseContext(businessId, role) {
    const { auth: a, db: d } = initFirebase();
    const user = a?.currentUser;
    if (!d || !user) throw new Error('La sesion Firebase vencio. Inicia sesion nuevamente.');
    if (!roleCanSell(role)) throw new Error('Tu cuenta no tiene permiso para usar la Caja virtual.');
    return { d, user, businessId: text(businessId, 120), role: String(role || '').toLowerCase() };
  }

  async function openWebShift(ctx) {
    const rows = await DcarelaFirebase.getCashShifts(ctx.businessId, 250);
    return rows.find(item => item.status === 'open' && item.opened_by_uid === ctx.user.uid) || null;
  }

  function eventDocument(ctx, eventId, eventType, entityType, entityId, payload, createdAt = nowIso()) {
    return {
      business_id: ctx.businessId,
      device_id: `web-${ctx.user.uid}`,
      event_id: eventId,
      event_type: eventType,
      entity_type: entityType,
      entity_id: entityId,
      payload,
      created_at_local: createdAt,
      received_at_cloud: createdAt,
      status: 'received',
      source: 'caja_web_firebase',
      created_by_uid: ctx.user.uid
    };
  }

  async function optionalBusinessDocument(ctx, collection, id) {
    // An exact __name__ equality can be evaluated as a missing-document read,
    // which resource.data tenant rules deny. A bounded collection query can
    // safely return no rows while preserving the mandatory business filter.
    const result = await ctx.d.collection(collection).where('business_id', '==', ctx.businessId)
      .orderBy(firebase.firestore.FieldPath.documentId()).startAt(id).endAt(id).limit(1).get({ source: 'server' });
    return result.docs[0] || { exists: false, data: () => undefined };
  }

  async function eventTransaction(ctx, eventId, eventType, callback) {
    try {
      const result = await ctx.d.runTransaction(callback);
      syncEventQueryCache.clear();
      return result;
    } catch (error) {
      // Un evento inmutable hace abortar tambien los cambios de saldo de un
      // reintento. Solo el mismo usuario y tipo pueden recuperar el resultado.
      let previous;
      try { previous = await ctx.d.collection('sync_events').doc(eventId).get(); } catch { throw error; }
      const row = previous?.exists ? previous.data() : null;
      if (row?.business_id !== ctx.businessId || row.event_type !== eventType || row.created_by_uid !== ctx.user.uid) throw error;
      return { deduplicated: true, payload: row.payload };
    }
  }

  async function createFirebaseSale(ctx, data, requestId) {
    const d = ctx.d;
    const existing = await optionalBusinessDocument(ctx, 'sync_events', requestId);
    if (existing.exists) {
      const row = existing.data();
      if (row.event_type !== 'VentaCobrada') throw new Error('request_id ya pertenece a otra operacion.');
      return { ok: true, sale: row.payload, event: { id: existing.id, ...row }, deduplicated: true };
    }
    const shift = await openWebShift(ctx);
    if (!shift) throw new Error('Abre la caja web antes de registrar una venta.');
    const shiftRef = d.collection('cash_shifts').doc(shift.id);
    if (!Array.isArray(data?.lineas) || !data.lineas.length || data.lineas.length > 200) {
      throw new Error('La venta necesita entre 1 y 200 lineas.');
    }

    const productIds = [...new Set(data.lineas.filter(line => !line.comun && !text(line.productoId, 160).startsWith('comun-')).map(line => text(line.productoId, 160)))];
    const productDocs = await Promise.all(productIds.map(id => d.collection('products').doc(id).get()));
    const products = new Map(productDocs.filter(doc => doc.exists).map(doc => [doc.id, doc.data()]));
    const lines = [];
    const stockUpdates = [];
    let baseTotal = 0, taxTotal = 0, discountTotal = 0, exactTotal = 0;
    for (let index = 0; index < data.lineas.length; index++) {
      const input = data.lineas[index] || {};
      const common = input.comun === true || text(input.productoId, 160).startsWith('comun-');
      if (common && !['owner', 'admin'].includes(ctx.role)) throw new Error('Tu usuario no puede registrar ventas comunes.');
      const productId = common ? (text(input.productoId, 160) || `comun-${uuid()}`) : text(input.productoId, 160);
      const product = common ? null : products.get(productId);
      if (product && product.business_id !== ctx.businessId) throw new Error('El producto pertenece a otra sucursal.');
      if (!common && (!product || product.activo === false)) throw new Error(`El producto de la linea ${index + 1} ya no esta activo.`);
      const name = common ? text(input.nombre, 180) : text(product.nombre, 180);
      if (!name) throw new Error(`La linea ${index + 1} no tiene descripcion.`);
      const quantity = milli(input.cantidad, `cantidad de ${name}`);
      const wholesale = input.mayoreo === true;
      const normalPrice = common ? integer(input.precioUnitarioCentavos, `precio de ${name}`, 1)
        : integer(product.precioFinalCentavos ?? product.precio_final_centavos, `precio de ${name}`, 1);
      const wholesalePrice = common ? 0 : integer(product.precioMayoreoCentavos ?? product.precio_mayoreo_centavos ?? 0, `mayoreo de ${name}`, 0);
      const authoritative = wholesale && wholesalePrice > 0 ? wholesalePrice : normalPrice;
      const requested = input.precioUnitarioCentavos == null ? authoritative : integer(input.precioUnitarioCentavos, `precio de ${name}`, 1);
      if (requested !== authoritative && !['owner', 'admin'].includes(ctx.role)) throw new Error('Tu usuario no puede cambiar precios.');
      if (requested !== authoritative && !text(data.motivoCambioPrecio, 500)) throw new Error('Indica el motivo del precio especial.');
      const discountBp = Math.round(Number(input.descuentoPct || 0) * 100);
      if (!Number.isSafeInteger(discountBp) || discountBp < 0 || discountBp > 10000) throw new Error(`Descuento invalido en ${name}.`);
      if (discountBp && !['owner', 'admin'].includes(ctx.role)) throw new Error('Tu usuario no puede aplicar descuentos.');
      const gross = roundDivide(requested * quantity, 1000);
      const discount = roundDivide(gross * discountBp, 10000);
      const finalAmount = gross - discount;
      if (finalAmount <= 0) throw new Error(`La linea ${name} debe conservar un importe mayor que cero.`);
      const rate = Number(common ? (input.tasaItbis ?? .18) : (product.tasaItbis ?? product.tasa_itbis ?? .18));
      const rateMillion = Math.round(rate * 1000000);
      const base = rateMillion > 0 ? roundDivide(finalAmount * 1000000, 1000000 + rateMillion) : finalAmount;
      const tax = finalAmount - base;
      const usesInventory = common ? false : product.usaInventario !== false && product.usa_inventario !== false;
      const currentStock = Number(product?.stock ?? 0);
      const required = quantity / 1000;
      if (ctx.businessId !== 'plaza-artesanal' && usesInventory && currentStock < required && !(data.forzarInventario && ['owner', 'admin'].includes(ctx.role) && text(data.motivoInventario, 500))) {
        const error = new Error(`Inventario requiere confirmacion: ${name}, disponible ${currentStock}, requerido ${quantityText(quantity)}.`);
        error.code = 'inventory_confirmation';
        throw error;
      }
      if (ctx.businessId !== 'plaza-artesanal' && usesInventory) stockUpdates.push({ id: productId, stock: currentStock - required });
      lines.push({
        productoId: productId, nombre: name, cantidad: quantityText(quantity),
        precioUnitarioCentavos: requested, importeBrutoCentavos: gross,
        descuentoCentavos: discount, importeFinalCentavos: finalAmount,
        baseSinItbisCentavos: base, itbisCentavos: tax, tasaItbis: String(rate),
        costoUnitarioCentavos: integer(product?.costoCentavos ?? product?.costo_centavos ?? 0, `costo de ${name}`, 0),
        usaInventario: usesInventory, esMayoreo: wholesale,
        precioListaCentavos: normalPrice, ahorroMayoreoCentavos: Math.max(0, normalPrice - requested)
      });
      baseTotal += base; taxTotal += tax; discountTotal += discount; exactTotal += finalAmount;
    }
    let total = exactTotal;
    if (data.redondeo === 'abajo_5' && exactTotal >= 500) total = Math.floor(exactTotal / 500) * 500;
    const payments = (data.pagos || []).map(payment => ({
      metodo: text(payment.metodo, 30).toLowerCase(),
      montoCentavos: integer(payment.montoCentavos, `monto ${payment.metodo}`, 1),
      referencia: text(payment.referencia, 180) || null,
      cuentaFinancieraId: text(payment.cuentaFinancieraId, 160) || null,
      cuentaFinancieraNombre: text(payment.cuentaFinancieraNombre, 180) || null
    }));
    const allowedMethods = new Set(['efectivo', 'tarjeta', 'transferencia', 'cheque', 'credito']);
    if (!payments.length || payments.some(payment => !allowedMethods.has(payment.metodo))) throw new Error('Agrega metodos de pago validos.');
    if (payments.reduce((sum, item) => sum + item.montoCentavos, 0) !== total) throw new Error('La suma de pagos no coincide con el total.');
    const clientId = text(data.clienteId, 160) || null;
    const clientDoc = clientId ? await d.collection('clients').doc(clientId).get() : null;
    const client = clientDoc?.exists ? clientDoc.data() : null;
    if (client && client.business_id !== ctx.businessId) throw new Error('El cliente pertenece a otra sucursal.');
    const credit = payments.filter(item => item.metodo === 'credito').reduce((sum, item) => sum + item.montoCentavos, 0);
    if (credit && (!clientId || !client || client.activo === false)) throw new Error('Una venta a credito necesita un cliente activo.');
    const limit = Number(client?.limiteCreditoCentavos ?? client?.limite_credito_centavos ?? 0);
    const debt = Number(client?.saldoCentavos ?? client?.saldo_centavos ?? 0);
    if (credit && limit > 0 && debt + credit > limit) throw new Error('El credito supera el disponible del cliente.');
    const accountSnapshot = await d.collection('fin_accounts')
      .where('business_id', '==', ctx.businessId).get();
    const financeAccounts = accountSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    const settledPayments = payments.map(payment => {
      const account = accountForSalePayment(payment, financeAccounts);
      if (payment.metodo !== 'credito' && !account) {
        throw new Error(`No hay una cuenta financiera disponible para cobrar por ${payment.metodo}. Configura Efectivo o Banco Popular antes de vender.`);
      }
      return {
        ...payment,
        cuentaFinancieraId: account?.id || null,
        cuentaFinancieraNombre: account?.nombre || null,
      };
    });
    const tip = integer(data.propinaCentavos || 0, 'propinaCentavos', 0);
    const cashOnly = settledPayments.length === 1 && settledPayments[0].metodo === 'efectivo';
    const received = cashOnly ? integer(data.pagoConCentavos, 'efectivo recibido', total + tip) : null;
    const soldAt = nowIso();
    const saleId = uuid();
    const counterRef = d.collection('counters').doc(`${ctx.businessId}_web_sale`);
    const eventRef = d.collection('sync_events').doc(requestId);
    const saleRef = d.collection('sales').doc(saleId);
    const settledAccountIds = [...new Set(settledPayments.map(payment => payment.cuentaFinancieraId).filter(Boolean))];
    const settledAccountRefs = settledAccountIds.map(accountId => d.collection('fin_accounts').doc(accountId));
    const saleMovementRows = settledPayments.map((payment, index) => ({ payment, index }));
    const plazaProducts = ctx.businessId === 'plaza-artesanal' ? await DcarelaFirebase.getProducts(ctx.businessId) : null;
    const plazaRequired = plazaProducts ? window.DcarelaVirtualCash.stockRequirements(lines, plazaProducts) : [];
    if (plazaProducts) window.DcarelaVirtualCash.checkStock(plazaRequired, plazaProducts);
    const counterBefore = await optionalBusinessDocument(ctx, 'counters', `${ctx.businessId}_web_sale`);
    const materializeAccounts = ['owner', 'admin'].includes(ctx.role);
    let salePayload = null;
    const committed = await eventTransaction(ctx, requestId, 'VentaCobrada', async transaction => {
      // Price/catalog validation, stock and credit must share the commit's read
      // set. A previous query is not a lock: two terminals can charge together.
      const currentProducts = await Promise.all(productIds.map(id => transaction.get(d.collection('products').doc(id))));
      const currentClient = clientId ? await transaction.get(d.collection('clients').doc(clientId)) : null;
      const currentDebt = Number(currentClient?.data()?.saldoCentavos ?? currentClient?.data()?.saldo_centavos ?? 0);
      if (currentClient && (!currentClient.exists || currentClient.data().business_id !== ctx.businessId)) throw new Error('El cliente no existe en esta sucursal.');
      if (credit) {
        const row = currentClient.data();
        const currentLimit = Number(row.limiteCreditoCentavos ?? row.limite_credito_centavos ?? 0);
        if (row.activo === false) throw new Error('Una venta a credito necesita un cliente activo.');
        if (currentLimit > 0 && currentDebt + credit > currentLimit) throw new Error('El credito supera el disponible del cliente.');
      }
      const priceFields = ['nombre','precioFinalCentavos','precio_final_centavos','precioMayoreoCentavos','precio_mayoreo_centavos','tasaItbis','tasa_itbis','usaInventario','usa_inventario','costoCentavos','costo_centavos'];
      currentProducts.forEach(doc => {
        const fresh = doc.data(), old = products.get(doc.id);
        if (!doc.exists || fresh.business_id !== ctx.businessId || fresh.activo === false
          || priceFields.some(field => fresh[field] !== old[field])) throw new Error('El producto cambio. Actualiza el catalogo antes de cobrar.');
      });
      if (!plazaProducts) {
        stockUpdates.length = 0;
        currentProducts.forEach(doc => {
          const used = lines.filter(line => line.productoId === doc.id && line.usaInventario)
            .reduce((sum, line) => sum + milli(line.cantidad), 0) / 1000;
          if (!used) return;
          const stock = Number(doc.data().stock || 0);
          if (stock < used && !(data.forzarInventario && ['owner','admin'].includes(ctx.role) && text(data.motivoInventario,500))) {
            throw Object.assign(new Error(`Inventario requiere confirmacion: ${doc.data().nombre}, disponible ${stock}, requerido ${used}.`), {code:'inventory_confirmation'});
          }
          stockUpdates.push({id:doc.id, stock:stock-used});
        });
      }
      const currentPlazaProducts = plazaProducts ? await Promise.all(plazaProducts.filter(p =>
        plazaRequired.dependencyIds.includes(p.id)).map(p => transaction.get(d.collection('products').doc(p.id)))) : [];
      if (plazaProducts) {
        // Inventory is read inside the transaction, so simultaneous sales retry
        // against current stock rather than overselling a previously read value.
        const fresh = currentPlazaProducts.map(p => ({ ...p.data(), id:p.id }));
        for (const p of fresh) {
          const original = plazaProducts.find(old => old.id === p.id);
          if (JSON.stringify(p.componentes || []) !== JSON.stringify(original.componentes || []) || p.inventory_mode !== original.inventory_mode)
            throw new Error('El combo cambio. Actualiza el catalogo antes de cobrar.');
        }
        stockUpdates.splice(0, stockUpdates.length, ...window.DcarelaVirtualCash.checkStock(plazaRequired, fresh));
      }
      const [shiftDoc, counter, ...accountDocs] = await Promise.all([
        transaction.get(shiftRef), counterBefore.exists ? transaction.get(counterRef) : Promise.resolve(counterBefore),
        ...settledAccountRefs.map(ref => transaction.get(ref)),
      ]);
      if (!shiftDoc.exists || shiftDoc.data().status !== 'open') throw new Error('El turno ya esta cerrado.');
      const accountById = new Map(accountDocs.map((doc, index) => [settledAccountIds[index], doc]));
      accountById.forEach((accountDoc, accountId) => {
        if (!accountDoc.exists || accountDoc.data().business_id !== ctx.businessId) {
          throw new Error(`La cuenta financiera ${accountId} no existe en esta sucursal.`);
        }
      });
      const folio = Math.max(1, Number(counter.data()?.next || 900000));
      salePayload = {
        // La transacción web ya descuenta products dentro del mismo commit. El proyector
        // cloud usa esta marca para no volver a restar esas líneas cuando recibe el evento.
        inventory_applied: true,
        inventoryConsumption: plazaProducts ? plazaRequired.map(r => ({ productoId:r.id, cantidad:r.quantity, usaInventario:true }))
          : stockUpdates.map(item => ({productoId:item.id, cantidad:lines.filter(line => line.productoId === item.id && line.usaInventario).reduce((sum,line) => sum + milli(line.cantidad),0) / 1000, usaInventario:true})),
        ventaId: saleId, folio, turnoId: shift.id, cajaNombre: shift.cajaNombre || 'Caja web',
        clienteId: clientId, clienteNombre: client ? text(client.nombre, 180) : null,
        clienteTelefono: client ? text(client.telefono, 80) || null : null,
        subtotalSinItbisCentavos: baseTotal, itbisCentavos: taxTotal,
        descuentoCentavos: discountTotal, totalCalculadoCentavos: exactTotal,
        ajusteRedondeoCentavos: total - exactTotal, totalCobradoCentavos: total,
        metodo: settledPayments.length === 1 ? settledPayments[0].metodo : 'mixto',
        pagoConCentavos: received, cambioCentavos: received == null ? null : received - total - tip,
        propinaCentavos: tip, referencia: settledPayments.length === 1 ? settledPayments[0].referencia : null,
        nota: text(data.nota, 1200) || null, idempotencyKey: requestId, pagos: settledPayments, lineas: lines,
        finance_materialized: materializeAccounts,
        motivoInventario: text(data.motivoInventario, 500) || null,
        vendidaEn: soldAt, turnoInicio: shift.abiertoEn || shift.opened_at,
        usuarioId: ctx.user.uid, usuarioNombre: ctx.user.email || 'Caja web Firebase', origen: 'caja_web'
      };
      transaction.set(counterRef, { business_id: ctx.businessId, next: folio + 1, updated_at: soldAt }, { merge: true });
      transaction.set(eventRef, eventDocument(ctx, requestId, 'VentaCobrada', 'ventas', saleId, salePayload, soldAt));
      transaction.set(saleRef, { ...salePayload, business_id: ctx.businessId, status: 'closed', created_at: soldAt, created_by_uid: ctx.user.uid });
      transaction.update(shiftRef, {
        saleCount: firebase.firestore.FieldValue.increment(1),
        grossSalesCentavos: firebase.firestore.FieldValue.increment(total),
        cashSalesCentavos: firebase.firestore.FieldValue.increment(
          payments.filter(item => item.metodo === 'efectivo').reduce((sum, item) => sum + item.montoCentavos, 0)
        ),
        updated_at: soldAt,
      });
      const accountDeltas = new Map();
      saleMovementRows.filter(({ payment }) => payment.metodo !== 'credito').forEach(({ payment }) => {
        accountDeltas.set(payment.cuentaFinancieraId,
          (accountDeltas.get(payment.cuentaFinancieraId) || 0) + payment.montoCentavos);
      });
      saleMovementRows.filter(({ payment }) => materializeAccounts && payment.metodo !== 'credito').forEach(({ payment, index }) => {
        const accountDoc = accountById.get(payment.cuentaFinancieraId);
        const movementId = `sale-${saleId}-${index}`;
        const ledgerEventId = `ledger-${movementId}`;
        const movement = {
          id: movementId, business_id: ctx.businessId, tipo: 'ingreso', fecha: businessDay(soldAt),
          hora: soldAt.slice(11, 19), monto_centavos: payment.montoCentavos,
          cuenta_id: payment.cuentaFinancieraId, descripcion: `Venta POS #${folio}`,
          nota: salePayload.clienteNombre || 'Venta cobrada en Caja web', referencia: payment.referencia,
          origen: 'caja_web', estado: 'registrado', afecta_resultado: true,
          venta_id: saleId, venta_folio: String(folio), metodo_pago: payment.metodo,
          sync_event_id: ledgerEventId, created_at: soldAt, updated_at: soldAt,
          metadata: { sale_identifiers: [saleId, requestId, String(folio)], payment_index: index },
          created_by_uid: ctx.user.uid, created_by_email: ctx.user.email || '',
        };
        transaction.set(d.collection('fin_movements').doc(movementId), movement);
        transaction.set(d.collection('sync_events').doc(ledgerEventId), eventDocument(
          ctx, ledgerEventId, 'LedgerMovimientoRegistrado', 'fin_movements', movementId,
          financeSaleMovementPayload({ movement, account: accountDoc.data(), sale: salePayload,
            payment, folio, ledgerEventId }), soldAt));
      });
      accountDeltas.forEach((amount, accountId) => {
        if (!materializeAccounts) return;
        const accountDoc = accountById.get(accountId);
        const current = Number(accountDoc.data().saldo_actual_centavos ?? accountDoc.data().saldo_inicial_centavos ?? 0);
        transaction.update(d.collection('fin_accounts').doc(accountId), {
          saldo_actual_centavos: current + amount, updated_at: soldAt,
        });
      });
      stockUpdates.forEach(item => transaction.update(d.collection('products').doc(item.id), { stock: item.stock, updated_at: soldAt }));
      if (credit && clientId) transaction.update(d.collection('clients').doc(clientId), { saldoCentavos: currentDebt + credit, updated_at: soldAt });
    });
    if (committed?.deduplicated) salePayload = committed.payload;
    return { ok: true, sale: salePayload, event: { id: requestId }, warnings: [] };
  }

  const financeSignedAmount = (type, amount) => {
    const positive = new Set(['ingreso', 'venta', 'deposito', 'entrada', 'ajuste_positivo']);
    const negative = new Set(['gasto', 'compra', 'retiro', 'salida', 'ajuste_negativo', 'comision']);
    if (positive.has(type)) return Math.abs(amount);
    if (negative.has(type)) return -Math.abs(amount);
    return amount;
  };

  const SALE_BANK_METHODS = new Set(['transferencia', 'tarjeta', 'cheque', 'deposito']);

  function activeFinanceAccounts(rows) {
    return (rows || []).filter(account => account?.estado !== 'eliminada' && account?.oculta !== true);
  }

  function accountForSalePayment(payment, accounts) {
    const core = window.DcarelaFinanceCore;
    const id = core.salePaymentAccount({ method: payment.metodo,
      account_id: payment.cuentaFinancieraId, account_name: payment.cuentaFinancieraNombre }, accounts);
    const account = accounts.find(account => account.id === id) || null;
    // Solo al cobrar una venta nueva; las ya guardadas se leen como estén.
    const moneda = account ? core.accountCurrency(account) : 'DOP';
    if (moneda !== 'DOP') {
      throw new Error(`La cuenta ${account.nombre} es en ${moneda === 'UNVERIFIED' ? 'una moneda sin verificar' : moneda} y esta venta es en pesos. Elige una cuenta en pesos.`);
    }
    return account;
  }

  function financeSaleMovementPayload({ movement, account, sale, payment, folio, ledgerEventId }) {
    return {
      ...financeLedgerPayload(movement, account),
      origen: 'caja_web',
      ventaId: sale.ventaId,
      venta_id: sale.ventaId,
      ventaFolio: String(folio || ''),
      venta_folio: String(folio || ''),
      metodoPago: payment.metodo,
      metadata: { ...movement.metadata, sale_identifiers: [sale.ventaId, sale.idempotencyKey, String(folio || '')].filter(Boolean) },
      idempotencyKey: ledgerEventId,
    };
  }

  function assertManualDopAccount(account) {
    if (window.DcarelaFinanceCore.accountCurrency(account) !== 'DOP') {
      throw new Error('Esta operación manual usa DOP. La cuenta tiene otra moneda; requiere un flujo con tipo de cambio explícito. No se guardó la operación.');
    }
  }

  function financeLedgerPayload(movement, account = {}, category = {}) {
    const type = text(movement.tipo, 40).toLowerCase();
    const isAdjustment = type === 'ajuste_positivo' || type === 'ajuste_negativo';
    const accountId = movement.cuenta_id || null;
    return {
      ledgerId: movement.id,
      tipo: isAdjustment ? 'AJUSTE' : type.toUpperCase(),
      ...(isAdjustment ? {tipoCrm: type.toUpperCase()} : {}),
      categoriaId: movement.categoria_id || null,
      categoria: text(category.nombre, 120) || '',
      descripcion: text(movement.descripcion, 500),
      importeDopCentavos: Number(movement.monto_centavos || 0),
      // Gasto en otra moneda desde una cuenta DOP: Caja guarda moneda, importe y tasa originales.
      ...(movement.moneda_original && movement.moneda_original !== 'DOP'
        ? { monedaOriginal: movement.moneda_original, importeOriginalCentavos: Number(movement.importe_original_centavos),
            tipoCambio: String(movement.tipo_cambio) }
        : { monedaOriginal: 'DOP' }),
      // El diario web usa "registrado"; SQLite de Caja acepta "confirmado".
      estado: movement.estado === 'registrado' ? 'confirmado' : (movement.estado || 'confirmado'),
      fechaEfectiva: movement.source_timestamp || movement.fecha || movement.created_at,
      fecha: movement.fecha || businessDay(movement.created_at),
      cuentaId: accountId,
      cuentaOrigenId: ['gasto', 'retiro', 'salida', 'comision', 'ajuste_negativo', 'transferencia'].includes(type) ? accountId : null,
      cuentaDestinoId: type === 'transferencia' ? movement.cuenta_destino_id || null
        : ['ingreso', 'deposito', 'entrada', 'ajuste_positivo'].includes(type) ? accountId : null,
      comisionCentavos: Number(movement.comision_centavos || 0),
      cuentaNombre: text(account.nombre, 120) || '',
      payee: text(movement.payee, 180) || null,
      observaciones: text(movement.nota, 1200) || '',
      origen: movement.origen || 'panel',
      requestId: movement.id,
      ...(movement.balance_effects ? {balance_effects:movement.balance_effects, balance_effect_version:movement.balance_effect_version || 1} : {}),
      idempotencyKey: movement.sync_event_id || `ledger-${movement.id}`,
      ventaId: movement.venta_id || null,
      ventaFolio: movement.venta_folio || null,
      cajaMovimientoId: movement.caja_movimiento_id || null,
      gastoId: movement.gasto_id || null,
      abonoId: movement.abono_id || null,
      compromisoId: movement.compromiso_id || null,
      pagoCompromisoId: movement.pago_compromiso_id || null,
      obligacionId: movement.obligacion_id || null,
      recurrenteId: movement.recurrente_id || null,
      afectaResultado: movement.afecta_resultado !== false,
    };
  }

  function reviseFinancialMovement(previous, next, accounts, revisionId, createdAt) {
    const revised = window.DcarelaFinanceCore.reviseMovement(previous, next, {revisionId, createdAt});
    for (const account of accounts) {
      if (account.reconciled_at && window.DcarelaFinanceCore.accountRevisionDelta(account, revised) === null)
        throw new Error('El movimiento no tiene hora comprobada y coincide con el dia del cuadre. Verifica su hora antes de corregirlo.');
    }
    return revised;
  }

  async function setCommitmentPaymentState(ctx, transaction, paymentId, restoring, data, createdAt) {
    const d = ctx.d;
    const paymentRef = d.collection('fin_commitment_payments').doc(paymentId);
    const paymentDoc = await transaction.get(paymentRef);
    if (!paymentDoc.exists || paymentDoc.data().business_id !== ctx.businessId) throw new Error('El pago no existe.');
    const payment = paymentDoc.data();
    if (payment.accounting_version !== 2 || !Array.isArray(payment.ledger_ids) || !payment.contract_effect) {
      throw new Error('Pago historico sin efecto reversible completo. Requiere revision contable; no se anulara parcialmente.');
    }
    const targetState = restoring ? 'registrado' : 'anulado';
    if (payment.estado === targetState) return;
    if (payment.estado !== (restoring ? 'anulado' : 'registrado')) throw new Error('El estado del pago no permite esta operacion.');
    const reason = text(data.motivo, 500);
    if (!reason) throw new Error('Indica el motivo del cambio del pago.');
    const accountRef = d.collection('fin_accounts').doc(payment.cuenta_id);
    const commitmentRef = d.collection('fin_commitments').doc(payment.compromiso_id);
    const ids = [...new Set(payment.ledger_ids)];
    if (!ids.length || ids.length > 2) throw new Error('El pago tiene un enlace contable invalido.');
    const [accountDoc, commitmentDoc, ...ledgerDocs] = await Promise.all([
      transaction.get(accountRef), transaction.get(commitmentRef),
      ...ids.map(id => transaction.get(d.collection('fin_movements').doc(id)))
    ]);
    if (!accountDoc.exists || accountDoc.data().business_id !== ctx.businessId
      || !commitmentDoc.exists || commitmentDoc.data().business_id !== ctx.businessId) throw new Error('La cuenta o el compromiso no pertenece al negocio.');
    const account = accountDoc.data();
    const commitment = commitmentDoc.data();
    const cutoff = Date.parse(account.reconciled_at || '');
    const sourceTime = Date.parse(payment.fecha + 'T23:59:59-04:00');
    if (!Number.isFinite(sourceTime)) throw new Error('El pago no tiene fecha efectiva valida.');
    if (Number.isFinite(cutoff) && (sourceTime <= cutoff || (restoring && Date.parse(payment.updated_at) <= cutoff))) {
      throw new Error('El pago o su anulacion ya esta incluido en un cuadre. Requiere reversa historica; no se alterara la base conciliada.');
    }
    const ledger = ledgerDocs.map(doc => doc.exists ? doc.data() : null);
    if (ledger.some(row => !row || row.business_id !== ctx.businessId || row.pago_compromiso_id !== paymentId
      || row.cuenta_id !== payment.cuenta_id || row.tipo !== 'gasto' || row.estado !== payment.estado)
      || ledger.reduce((sum, row) => sum + Number(row.monto_centavos), 0) !== payment.monto_centavos) {
      throw new Error('Los asientos del pago no coinciden. No se permite una reversa parcial.');
    }
    const effectFields = new Set(['saldo_pendiente_centavos', 'capital_pendiente_centavos',
      'cargos_intereses_pendientes_centavos', 'cuotas_pagadas', 'cuota_actual']);
    const patch = {};
    for (const [field, delta] of Object.entries(payment.contract_effect)) {
      const current = commitment[field];
      if (!effectFields.has(field) || !Number.isSafeInteger(delta)
        || !Number.isSafeInteger(current)) throw new Error('El contrato cambio y requiere revision antes de revertir el pago.');
      const next = current + (restoring ? delta : -delta);
      if (!Number.isSafeInteger(next) || next < 0) throw new Error('La reversa dejaria un saldo contractual invalido.');
      patch[field] = next;
    }
    if (patch.cuotas_pagadas != null && commitment.cuotas_totales != null && patch.cuotas_pagadas > commitment.cuotas_totales) {
      throw new Error('La restauracion supera las cuotas del contrato actual.');
    }
    const balance = Number(account.saldo_actual_centavos ?? account.saldo_inicial_centavos ?? 0);
    const nextBalance = balance + (restoring ? -1 : 1) * payment.monto_centavos;
    if (!Number.isSafeInteger(nextBalance)) throw new Error('Saldo de cuenta invalido.');
    const revision = text(data.requestId, 80) || uuid();
    ledger.forEach((row, index) => {
      const eventId = 'ledger-payment-state-' + paymentId + '-' + revision + '-' + index;
      const updated = { ...row, estado: targetState, motivo_anulacion: restoring ? null : reason, updated_at: createdAt };
      transaction.update(d.collection('fin_movements').doc(ids[index]), { estado: targetState,
        motivo_anulacion: updated.motivo_anulacion, updated_at: createdAt });
      transaction.set(d.collection('sync_events').doc(eventId), eventDocument(ctx, eventId,
        'LedgerMovimientoRegistrado', 'fin_movements', ids[index],
        financeLedgerPayload({ ...updated, sync_event_id: eventId }, account), createdAt));
    });
    transaction.update(accountRef, { saldo_actual_centavos: nextBalance, updated_at: createdAt });
    transaction.update(commitmentRef, { ...patch, schedule_review_required: true, updated_at: createdAt });
    transaction.update(paymentRef, { estado: targetState, motivo_estado: reason, updated_at: createdAt });
  }

  async function firebaseAdminAction(ctx, action, entityId, data) {
    if (!['owner', 'admin'].includes(ctx.role)) throw new Error('Tu cuenta no tiene permiso de administracion.');
    const d = ctx.d;
    const createdAt = nowIso();
    const actor = { created_by_uid: ctx.user.uid, created_by_email: ctx.user.email || '' };
    // Importe en otra moneda + tasa → centavos DOP. Si además llega el importe en pesos, debe coincidir.
    const foreignAmount = (source, dopGiven) => {
      const code = text(source.monedaOriginal, 8).toUpperCase();
      if (!code || code === 'DOP') return null;
      const fx = window.DcarelaFinanceCore.convertToDopCents({
        moneda: code, importeCentavos: source.importeOriginalCentavos, tasa: source.tipoCambio });
      if (dopGiven !== undefined && dopGiven !== null && dopGiven !== '' && Number(dopGiven) !== fx.dopCentavos) {
        throw new Error('El importe en pesos no coincide con la conversión del importe original por la tasa indicada.');
      }
      return fx;
    };
    const saveWithEvent = async (collection, id, values, eventType, entityType, message, operationId = '') => {
      const documentId = text(id, 160) || uuid();
      const eventId = operationId || uuid();
      const payload = { ...values, id: documentId, usuarioId: ctx.user.uid, usuarioNombre: ctx.user.email || 'Panel Firebase' };
      const write = target => {
        target.set(d.collection(collection).doc(documentId), {
          ...values, business_id: ctx.businessId, updated_at: createdAt, ...actor
        }, { merge: true });
        target.set(d.collection('sync_events').doc(eventId),
          eventDocument(ctx, eventId, eventType, entityType, documentId, payload, createdAt));
      };
      if (operationId) {
        // Con identificador, repetir el envío no crea otro evento ni pisa un cambio posterior.
        const prior = await optionalBusinessDocument(ctx, 'sync_events', eventId);
        const repeated = prior.exists || (await eventTransaction(ctx, eventId, eventType, async transaction => { write(transaction); }))?.deduplicated;
        if (repeated) return { ok: true, id: documentId, event: { id: eventId, entity_id: documentId }, message, deduplicated: true };
      } else {
        const batch = d.batch();
        write(batch);
        await batch.commit();
      }
      return { ok: true, id: documentId, event: { id: eventId, entity_id: documentId }, message };
    };

    if (action === 'plaza.catalog.import') {
      if (ctx.businessId !== 'plaza-artesanal' || !['owner','admin'].includes(ctx.role)) throw new Error('Importacion exclusiva de la administracion de Plaza Artesanal.');
      const snapshot = await DcarelaFirebase.getDocument('catalog_snapshots', 'plaza-artesanal-initial-v1');
      const catalog = window.DcarelaVirtualCash.catalogDocuments(snapshot, ctx.businessId);
      const existing = new Set();
      for (const collection of ['categories','products','product_combos']) {
        const rows = await DcarelaFirebase.getCollection(collection, [['business_id','==',ctx.businessId]]);
        rows.forEach(row => existing.add(collection+'/'+row.id));
      }
      const rows = [...catalog.categories.map(value=>({collection:'categories',value})), ...catalog.products.map(value=>({collection:'products',value})),
        ...catalog.products.filter(p=>p.componentes?.length).map(p=>({collection:'product_combos',value:{id:p.id,comboId:p.id,business_id:ctx.businessId,componentes:p.componentes}}))];
      let added = 0;
      for (let start=0;start<rows.length;start+=70) {
        const eventId = `plaza-catalog-${snapshot.version}-${start}`;
        const prior = await optionalBusinessDocument(ctx,'sync_events',eventId);
        if (prior.exists) continue;
        const missing = rows.slice(start,start+70).filter(row=>!existing.has(row.collection+'/'+row.value.id));
        const result = await eventTransaction(ctx,eventId,'CatalogoInicialImportado',async transaction=>{
          missing.forEach(({collection,value})=>transaction.set(d.collection(collection).doc(value.id), {...value,created_at:createdAt,updated_at:createdAt,...actor}));
          transaction.set(d.collection('sync_events').doc(eventId),eventDocument(ctx,eventId,'CatalogoInicialImportado','catalog_snapshots',snapshot.id,
            {version:snapshot.version,stockInicial:0,documentos:missing.map(r=>({coleccion:r.collection,id:r.value.id}))},createdAt));
        });
        if(!result?.deduplicated)added+=missing.length;
      }
      const accounts = await DcarelaFirebase.getFinanceAccounts(ctx.businessId);
      if(!accounts.some(a=>a.tipo==='efectivo')) {
        const eventId='plaza-cash-account-initial-v1';
        const prior=await optionalBusinessDocument(ctx,'sync_events',eventId);
        if(!prior.exists)await eventTransaction(ctx,eventId,'CuentaFinancieraCreada',async transaction=>{
          transaction.set(d.collection('fin_accounts').doc('plaza-artesanal-cash'),{business_id:ctx.businessId,nombre:'Efectivo Plaza Artesanal',tipo:'efectivo',moneda:'DOP',estado:'activa',ligada_ventas:true,incluir_en_total:true,oculta:false,saldo_inicial_centavos:0,saldo_actual_centavos:0,created_at:createdAt,updated_at:createdAt,...actor});
          transaction.set(d.collection('sync_events').doc(eventId),eventDocument(ctx,eventId,'CuentaFinancieraCreada','fin_accounts','plaza-artesanal-cash',{saldoInicialCentavos:0},createdAt));
        });
      }
      return {ok:true,added,products:catalog.products.length,categories:catalog.categories.length,message:'Catalogo importado. Registra las existencias reales antes de vender.'};
    }

    if (action === 'sale.create') return createFirebaseSale(ctx, data, text(data?.requestId, 80) || uuid());

    if (action === 'ui.preference.upsert') {
      const id = text(entityId, 160) || ctx.user.uid;
      await d.collection('ui_preferences').doc(id).set({
        ...data, business_id: ctx.businessId, user_id: ctx.user.uid, updated_at: createdAt
      }, { merge: true });
      return { ok: true, id, message: 'Preferencia guardada.' };
    }

    if (action === 'product.upsert') {
      const id = text(entityId || data.productoId, 160) || uuid();
      return saveWithEvent('products', id, { ...data, productoId: id },
        entityId ? (data.activo === false ? 'ProductoDesactivado' : 'ProductoEditado') : 'ProductoCreado',
        'productos', 'Producto guardado y enviado a las cajas.');
    }

    if (action === 'category.upsert') {
      const id = text(entityId, 160) || uuid();
      return saveWithEvent('categories', id, { ...data, categoriaId: id, activo: data.activo !== false },
        entityId ? 'CategoriaEditada' : 'CategoriaCreada', 'categorias', 'Categoria guardada.');
    }

    if (action === 'client.upsert') {
      const id = text(entityId || data.clienteId, 160) || uuid();
      return saveWithEvent('clients', id, { ...data, clienteId: id, saldoCentavos: Number(data.saldoCentavos || 0) },
        entityId ? 'ClienteEditado' : 'ClienteCreado', 'clientes', 'Cliente guardado y sincronizado.');
    }

    if (action === 'combo.components.set') {
      const id = text(entityId || data.comboId, 160);
      if (!id) throw new Error('Selecciona el combo que deseas actualizar.');
      const result = await saveWithEvent('product_combos', id, { ...data, comboId: id },
        'KitEditado', 'productos', 'Componentes del combo actualizados.');
      await d.collection('products').doc(id).set({ costoCentavos: Number(data.costoCentavos || 0), updated_at: createdAt }, { merge: true });
      return result;
    }

    if (action === 'inventory.set') {
      const id = text(entityId || data.productoId, 160);
      const reason = text(data.motivo, 500);
      if (!id || !reason) throw new Error('El producto y el motivo son obligatorios.');
      const stock = Number(data.cantidadNueva);
      if (!Number.isFinite(stock) || stock < 0) throw new Error('La existencia no es valida.');
      const productRef = d.collection('products').doc(id);
      const eventId = uuid();
      await d.runTransaction(async transaction => {
        const product = await transaction.get(productRef);
        if (!product.exists || product.data().business_id !== ctx.businessId) throw new Error('El producto no existe.');
        const payload = { productoId: id, nombre: data.nombre || product.data().nombre, cantidadAnterior: Number(product.data().stock || 0), cantidadNueva: stock, motivo: reason, usuarioId: ctx.user.uid, usuarioNombre: ctx.user.email || 'Panel Firebase' };
        transaction.update(productRef, { stock, updated_at: createdAt });
        transaction.set(d.collection('sync_events').doc(eventId), eventDocument(ctx, eventId, 'InventarioAjustado', 'productos', id, payload, createdAt));
      });
      return { ok: true, id, message: 'Existencia ajustada con auditoria.' };
    }

    if (action === 'business.update') {
      const payload = { ...data, seccion: 'negocio', logoActivo: data.logoActivo ? '1' : '0' };
      const eventId = uuid();
      const batch = d.batch();
      batch.set(d.collection('businesses').doc(ctx.businessId), {
        ...data, name: data.nombre || data.name || ctx.businessId, active: true, updated_at: createdAt
      }, { merge: true });
      batch.set(d.collection('sync_events').doc(eventId), eventDocument(ctx, eventId,
        'ConfiguracionActualizada', 'configuracion', 'negocio', payload, createdAt));
      await batch.commit();
      return { ok: true, id: ctx.businessId, message: 'Datos del negocio actualizados.' };
    }

    if (action === 'expense_category.upsert') {
      const id = text(entityId, 160) || uuid();
      return saveWithEvent('expense_categories', id, {
        ...data, categoriaId: id, nombre: text(data.nombre, 120), activo: data.activo !== false
      }, 'CategoriaGastoCreada', 'categorias_gasto', 'Categoria de gasto guardada.');
    }

    if (action === 'expense.upsert') {
      const requestId = text(data.requestId, 80) || uuid();
      const id = text(entityId || data.gastoId, 160) || `expense-${requestId}`;
      const amount = integer(data.montoCentavos, 'monto', 1);
      const accountId = text(data.cuentaId, 160);
      if (!accountId) throw new Error('Selecciona la cuenta de donde salio el gasto.');
      const expenseRef = d.collection('expenses').doc(id);
      const movementId = `expense-${id}`;
      const movementRef = d.collection('fin_movements').doc(movementId);
      const ledgerEventId = `ledger-${movementId}-${requestId}`;
      const ledgerEventRef = d.collection('sync_events').doc(ledgerEventId);
      const eventId = `expense-operation-${requestId}`;
      const eventRef = d.collection('sync_events').doc(eventId);
      const [expenseBefore, movementBefore] = await Promise.all([
        optionalBusinessDocument(ctx, 'expenses', id), optionalBusinessDocument(ctx, 'fin_movements', movementId),
      ]);
      await eventTransaction(ctx, ledgerEventId, 'LedgerMovimientoRegistrado', async transaction => {
        const [previousDoc, previousMovementDoc] = await Promise.all([
          expenseBefore.exists ? transaction.get(expenseRef) : Promise.resolve(expenseBefore),
          movementBefore.exists ? transaction.get(movementRef) : Promise.resolve(movementBefore),
        ]);
        const previous = previousDoc.exists ? previousDoc.data() : {};
        const previousMovement = previousMovementDoc.exists ? previousMovementDoc.data() : null;
        const oldAccountId = text(previousMovement?.cuenta_id || previous.cuentaId, 160);
        const accountIds = [...new Set([oldAccountId, accountId].filter(Boolean))];
        const accountDocs = await Promise.all(accountIds.map(value => transaction.get(d.collection('fin_accounts').doc(value))));
        const accountById = new Map(accountDocs.map((doc, index) => [accountIds[index], doc]));
        accountById.forEach((account, value) => {
          if (!account.exists || account.data().business_id !== ctx.businessId) throw new Error(`La cuenta ${value} no existe en esta sucursal.`);
          assertManualDopAccount(account.data());
        });
        const deltaByAccount = new Map();
        if (previousMovement && previousMovement.estado !== 'anulado') {
          deltaByAccount.set(oldAccountId, (deltaByAccount.get(oldAccountId) || 0) + Math.abs(Number(previousMovement.monto_centavos || 0)));
        }
        deltaByAccount.set(accountId, (deltaByAccount.get(accountId) || 0) - amount);
        const saved = {
          ...data, gastoId: id, cuentaId: accountId, montoCentavos: amount, activo: true,
          estado: 'registrado', business_id: ctx.businessId, updated_at: createdAt, ...actor,
        };
        const account = accountById.get(accountId).data();
        let movement = {
          id: movementId, business_id: ctx.businessId, tipo: 'gasto',
          fecha: businessDay(data.fecha || createdAt), hora: createdAt.slice(11, 19), monto_centavos: amount,
          source_timestamp: previousMovement?.source_timestamp || (businessDay(data.fecha || createdAt) === businessDay(createdAt) ? createdAt : businessDay(data.fecha)),
          cuenta_id: accountId, categoria_id: text(data.categoriaId, 160) || null,
          payee: text(data.payee || data.proveedor, 180) || null,
          descripcion: text(data.descripcion, 500) || 'Gasto', nota: text(data.nota, 1200) || null,
          origen: 'panel', estado: 'registrado', afecta_resultado: data.afectaResultado !== false,
          gasto_id: id, sync_event_id: ledgerEventId, created_at: previous.created_at || createdAt,
          updated_at: createdAt, created_by_uid: ctx.user.uid, created_by_email: ctx.user.email || '',
        };
        if (previousMovement) movement = reviseFinancialMovement({...previousMovement,id:movementId}, movement,
          accountDocs.map((doc,index)=>({...doc.data(),id:accountIds[index]})), ledgerEventId, createdAt);
        transaction.set(expenseRef, saved, { merge: true });
        transaction.set(movementRef, movement);
        transaction.set(ledgerEventRef, eventDocument(ctx, ledgerEventId, 'LedgerMovimientoRegistrado',
          'fin_movements', movementId, financeLedgerPayload(movement, account), createdAt));
        transaction.set(eventRef, eventDocument(ctx, eventId,
          previousDoc.exists ? 'GastoEditado' : 'GastoRegistrado', 'gastos', id, saved, createdAt));
        deltaByAccount.forEach((delta, value) => {
          if (!delta) return;
          const current = Number(accountById.get(value).data().saldo_actual_centavos
            ?? accountById.get(value).data().saldo_inicial_centavos ?? 0);
          transaction.update(d.collection('fin_accounts').doc(value), {
            saldo_actual_centavos: current + delta, updated_at: createdAt,
          });
        });
      });
      return { ok: true, id, event: { id: eventId, entity_id: id }, message: 'Gasto guardado y aplicado a la cuenta.' };
    }

    if (action === 'expense.delete') {
      const id = text(entityId || data.gastoId, 160);
      if (!id) throw new Error('Selecciona el gasto que deseas anular.');
      const expenseRef = d.collection('expenses').doc(id);
      const movementRef = d.collection('fin_movements').doc(`expense-${id}`);
      const eventId = uuid();
      const movementBefore = await optionalBusinessDocument(ctx, 'fin_movements', `expense-${id}`);
      await d.runTransaction(async transaction => {
        const [expenseDoc, movementDoc] = await Promise.all([
          transaction.get(expenseRef), movementBefore.exists ? transaction.get(movementRef) : Promise.resolve(movementBefore),
        ]);
        if (!expenseDoc.exists || expenseDoc.data().business_id !== ctx.businessId) throw new Error('El gasto no existe.');
        const movement = movementDoc.exists ? movementDoc.data() : null;
        const accountId = text(movement?.cuenta_id || expenseDoc.data().cuentaId, 160);
        const accountRef = accountId ? d.collection('fin_accounts').doc(accountId) : null;
        const accountDoc = accountRef ? await transaction.get(accountRef) : null;
        if (accountRef && (!accountDoc.exists || accountDoc.data().business_id !== ctx.businessId)) throw new Error('La cuenta del gasto no existe.');
        const payload = { ...data, gastoId: id, activo: false, estado: 'anulado', anuladoEn: createdAt,
          business_id: ctx.businessId, updated_at: createdAt, ...actor };
        transaction.set(expenseRef, payload, { merge: true });
        if (movement && movement.estado !== 'anulado') {
          const ledgerEventId = `ledger-expense-cancel-${eventId}`;
          const revised = reviseFinancialMovement({...movement,id:movement.id || `expense-${id}`},
            {...movement,id:movement.id || `expense-${id}`,estado:'anulado'}, [{...accountDoc.data(),id:accountId}], ledgerEventId, createdAt);
          transaction.update(movementRef, { estado: 'anulado', motivo_anulacion: text(data.motivo, 500), updated_at: createdAt,
            balance_effects:revised.balance_effects, balance_effect_version:1 });
          transaction.set(d.collection('sync_events').doc(ledgerEventId), eventDocument(ctx, ledgerEventId,
            'LedgerMovimientoRegistrado', 'fin_movements', movement.id || `expense-${id}`,
            financeLedgerPayload({ ...revised, sync_event_id: ledgerEventId }, accountDoc.data()), createdAt));
          const current = Number(accountDoc.data().saldo_actual_centavos ?? accountDoc.data().saldo_inicial_centavos ?? 0);
          transaction.update(accountRef, { saldo_actual_centavos: current + Math.abs(Number(movement.monto_centavos || 0)), updated_at: createdAt });
        }
        transaction.set(d.collection('sync_events').doc(eventId), eventDocument(ctx, eventId,
          'GastoAnulado', 'gastos', id, payload, createdAt));
      });
      return { ok: true, id, event: { id: eventId, entity_id: id }, message: 'Gasto anulado y saldo restaurado.' };
    }

    if (action === 'cost.recurring.upsert') {
      const id = text(entityId || data.recurrenteId, 160) || uuid();
      const active = data.activo !== false;
      const fx = foreignAmount(data, data.montoEstimadoCentavos);
      // No se guarda en el plan: el panel reenvía el plan entero y repetiría un identificador ya usado.
      const { operacionId, vistoEn, ...plan } = data;
      const operation = text(operacionId, 120);
      return saveWithEvent('cost_recurrents', id, { ...plan, recurrenteId: id, activo: active,
        ...(fx ? { montoEstimadoCentavos: fx.dopCentavos, monedaOriginal: fx.monedaOriginal,
          importeOriginalCentavos: fx.importeOriginalCentavos, tipoCambio: fx.tipoCambio } : {}) },
        active ? 'CostoRecurrenteGuardado' : 'CostoRecurrenteDesactivado', 'costos_recurrentes',
        active ? 'Costo recurrente guardado.' : 'Costo recurrente desactivado.', operation ? `recurrente-${operation}` : '');
    }

    if (action === 'cost.obligation.upsert') {
      const id = text(entityId || data.obligacionId, 160) || uuid();
      return saveWithEvent('cost_obligations', id, { ...data, obligacionId: id },
        'CostoObligacionGuardada', 'costos_obligaciones', 'Factura o deuda guardada.');
    }

    if (action === 'cost.obligation.cancel') {
      const id = text(entityId || data.obligacionId, 160);
      if (!id) throw new Error('Selecciona la obligacion que deseas anular.');
      return saveWithEvent('cost_obligations', id, {
        ...data, obligacionId: id, saldoCentavos: 0, estado: 'anulada', anuladaEn: createdAt
      }, 'CostoObligacionAnulada', 'costos_obligaciones', 'Obligacion anulada; los pagos se conservaron.');
    }

    if (action === 'cost.payment.create') {
      const obligationId = text(entityId || data.obligacionId, 160);
      const amount = integer(data.montoCentavos, 'monto', 1);
      if (!obligationId) throw new Error('La obligacion es obligatoria.');
      const accountId = text(data.cuentaId, 160);
      if (!accountId) throw new Error('Selecciona la cuenta de donde salio el pago.');
      const paymentId = text(data.requestId, 80) || uuid();
      const eventId = uuid();
      const ledgerMovementId = `cost-payment-${paymentId}`;
      const ledgerEventId = `ledger-${ledgerMovementId}`;
      const obligationRef = d.collection('cost_obligations').doc(obligationId);
      const accountRef = d.collection('fin_accounts').doc(accountId);
      await eventTransaction(ctx, ledgerEventId, 'LedgerMovimientoRegistrado', async transaction => {
        const [obligation, account] = await Promise.all([
          transaction.get(obligationRef), transaction.get(accountRef),
        ]);
        if (!obligation.exists || obligation.data().business_id !== ctx.businessId) throw new Error('La obligacion no existe.');
        if (obligation.data().estado === 'pago_por_verificar') throw new Error('Verifica el pago anterior y su cuenta antes de registrar otro.');
        if (!account.exists || account.data().business_id !== ctx.businessId) throw new Error('La cuenta de pago no existe.');
        const current = Number(obligation.data().saldoCentavos ?? obligation.data().saldo_centavos ?? 0);
        if (amount > current) throw new Error('El pago no puede superar el saldo pendiente.');
        const accountBalance = Number(account.data().saldo_actual_centavos ?? account.data().saldo_inicial_centavos ?? 0);
        const balance = current - amount;
        const payload = { ...data, pagoId: paymentId, obligacionId: obligationId, montoCentavos: amount,
          saldoCentavos: balance, estado: balance === 0 ? 'pagada' : 'parcial', pagadoEn: createdAt };
        const movement = {
          id: ledgerMovementId, business_id: ctx.businessId, tipo: 'gasto', fecha: businessDay(data.fecha || createdAt),
          hora: createdAt.slice(11, 19), monto_centavos: amount, cuenta_id: accountId,
          categoria_id: text(data.categoriaId, 160) || null, payee: text(data.proveedor || data.acreedor, 180) || null,
          descripcion: text(data.concepto, 500) || 'Pago de obligacion', nota: text(data.nota, 1200) || null,
          referencia: text(data.referencia, 180) || null, origen: 'panel', estado: 'registrado',
          afecta_resultado: data.afectaResultado !== false, obligacion_id: obligationId, pago_id: paymentId,
          sync_event_id: ledgerEventId, created_at: createdAt, updated_at: createdAt,
          created_by_uid: ctx.user.uid, created_by_email: ctx.user.email || '',
        };
        transaction.set(d.collection('cost_payments').doc(paymentId), {
          ...payload, business_id: ctx.businessId, created_at: createdAt, ...actor
        });
        transaction.update(obligationRef, { saldoCentavos: balance, estado: payload.estado, updated_at: createdAt });
        transaction.set(d.collection('sync_events').doc(eventId),
          eventDocument(ctx, eventId, 'CostoPagoRegistrado', 'costos_pagos', paymentId, payload, createdAt));
        transaction.set(d.collection('fin_movements').doc(ledgerMovementId), movement);
        transaction.set(d.collection('sync_events').doc(ledgerEventId), eventDocument(
          ctx, ledgerEventId, 'LedgerMovimientoRegistrado', 'fin_movements', ledgerMovementId,
          financeLedgerPayload(movement, account.data()), createdAt));
        transaction.update(accountRef, { saldo_actual_centavos: accountBalance - amount, updated_at: createdAt });
      });
      return { ok: true, id: paymentId, event: { id: eventId, entity_id: paymentId }, message: 'Pago aplicado una sola vez.' };
    }

    if (action === 'receipt.create') {
      const id = text(entityId || data.reciboId, 160) || uuid();
      return saveWithEvent('payment_receipts', id, {
        ...data, reciboId: id, estado: 'emitido', firmado: false, creadoEn: createdAt
      }, 'ReciboPagoEmitido', 'recibos_pago', 'Recibo emitido.');
    }

    if (action === 'receipt.signature') {
      const id = text(entityId || data.reciboId, 160);
      if (!id) throw new Error('Selecciona el recibo.');
      return saveWithEvent('payment_receipts', id, { ...data, reciboId: id, firmado: data.firmado === true },
        'ReciboPagoFirmaActualizada', 'recibos_pago', 'Firma del recibo actualizada.');
    }

    if (action === 'receipt.cancel') {
      const id = text(entityId || data.reciboId, 160);
      if (!id) throw new Error('Selecciona el recibo.');
      return saveWithEvent('payment_receipts', id, { ...data, reciboId: id, estado: 'anulado', anuladoEn: createdAt },
        'ReciboPagoAnulado', 'recibos_pago', 'Recibo anulado sin borrar el historial.');
    }

    if (action === 'fin.account.upsert') {
      const id = text(entityId, 160) || uuid();
      const ref = d.collection('fin_accounts').doc(id);
      if (!text(data.nombre,120)) throw new Error('El nombre de la cuenta es obligatorio.');
      const before = await optionalBusinessDocument(ctx, 'fin_accounts', id);
      const saveAccount = async transaction => {
        const previous = before.exists ? await transaction.get(ref) : before;
        const old = previous.exists ? previous.data() : {};
        if (previous.exists && old.business_id !== ctx.businessId) throw new Error('La cuenta pertenece a otra sucursal.');
        const nextInitial = integer(data.saldoInicialCentavos ?? 0, 'saldo inicial', Number.MIN_SAFE_INTEGER);
        const oldInitial = Number(old.saldo_inicial_centavos || 0);
        if (old.reconciled_at && nextInitial !== oldInitial) throw new Error('Una cuenta conciliada se corrige con Conciliar, no cambiando su saldo inicial.');
        const oldCurrent = Number(old.saldo_actual_centavos ?? oldInitial);
        transaction.set(ref, {
          business_id: ctx.businessId, nombre: text(data.nombre, 120),
          tipo: text(data.tipo, 40) || 'otra', grupo: text(data.grupo, 120) || null,
          moneda: window.DcarelaFinanceCore.accountCurrency(data) === 'DOP' ? 'DOP' : text(data.moneda, 8), saldo_inicial_centavos: nextInitial,
          saldo_actual_centavos: oldCurrent + (nextInitial - oldInitial),
          incluir_en_total: data.incluirEnTotal === true, ligada_ventas: data.ligadaVentas === true,
          oculta: data.oculta === true, estado: 'activa', orden: Number(data.orden || 0),
          visual_tono: text(data.visualTono, 20) || '#18181B',
          visual_tono_secundario: text(data.visualTonoSecundario, 20) || '#71717A',
          visual_icono: text(data.visualIcono, 30) || 'landmark',
          visual_estilo: text(data.visualEstilo, 30) || 'glass',
          visual_mascara: text(data.visualMascara, 4) || null,
          updated_at: createdAt, ...actor,
          ...(previous.exists ? {} : { created_at: createdAt })
        }, { merge: true });
        if (!before.exists) transaction.set(d.collection('sync_events').doc(`account-created-${id}`),eventDocument(ctx,`account-created-${id}`,
          'CuentaFinancieraCreada','fin_accounts',id,{cuentaId:id,nombre:text(data.nombre,120),saldoInicialCentavos:nextInitial},createdAt));
      };
      if (before.exists) await d.runTransaction(saveAccount);
      else await eventTransaction(ctx,`account-created-${id}`,'CuentaFinancieraCreada',saveAccount);
      return { ok: true, id, message: 'Cuenta guardada con historial preservado.' };
    }

    if (action === 'fin.account.reconcile') {
      const accountId = text(data.cuentaId || entityId, 160);
      const reason = text(data.motivo, 500);
      if (!accountId || !reason) throw new Error('La cuenta y el motivo de conciliacion son obligatorios.');
      const target = integer(data.saldoObjetivoCentavos, 'saldo objetivo', Number.MIN_SAFE_INTEGER);
      const explicitCutoff = text(data.corte || data.cutoff, 64);
      if (explicitCutoff && (!/(?:Z|[+-]\d{2}:\d{2})$/.test(explicitCutoff) || !Number.isFinite(Date.parse(explicitCutoff)))) {
        throw new Error('El corte de conciliacion debe tener fecha, hora y zona horaria validas.');
      }
      const cutoff = explicitCutoff || createdAt;
      const accountRef = d.collection('fin_accounts').doc(accountId);
      const movementId = text(data.requestId, 160);
      if (!movementId) throw new Error('La conciliacion requiere un identificador estable para reintentar.');
      const movementRef = d.collection('fin_movements').doc(movementId);
      const eventId = `ledger-${movementId}`;
      const previous = await optionalBusinessDocument(ctx, 'sync_events', eventId);
      if (previous.exists) {
        const row = previous.data();
        if (row.created_by_uid !== ctx.user.uid || row.event_type !== 'LedgerMovimientoRegistrado'
          || row.payload?.metadata?.reconciliation_target !== target || row.payload?.cuentaId !== accountId
          || (explicitCutoff && row.payload?.fechaEfectiva !== cutoff)) {
          throw new Error('El identificador pertenece a otra conciliacion.');
        }
        return { ok: true, id: movementId, deduplicated: true, message: 'Conciliacion ya registrada.' };
      }
      syncEventQueryCache.clear();
      const accounts = await DcarelaFirebase.getFinanceAccounts(ctx.businessId);
      const snapshot = accounts.find(account => account.id === accountId);
      if (!snapshot) throw new Error('La cuenta financiera no existe.');
      assertManualDopAccount(snapshot);
      const journal = await DcarelaFirebase.getFinanceJournal(ctx.businessId, { accounts });
      let difference;
      const result = await eventTransaction(ctx, eventId, 'LedgerMovimientoRegistrado', async transaction => {
        const accountDoc = await transaction.get(accountRef);
        if (!accountDoc.exists || accountDoc.data().business_id !== ctx.businessId) throw new Error('La cuenta financiera no existe.');
        assertManualDopAccount(accountDoc.data());
        if (['saldo_actual_centavos', 'saldo_inicial_centavos', 'reconciled_at', 'reconciled_balance_centavos', 'updated_at']
          .some(key => accountDoc.data()[key] !== snapshot[key])
          || window.DcarelaFinanceCore.accountCurrency(accountDoc.data()) !== window.DcarelaFinanceCore.accountCurrency(snapshot)) throw new Error('La cuenta cambio durante la verificacion. Actualiza y reintenta.');
        const plan = window.DcarelaFinanceCore.planAccountReconciliation({ ...accountDoc.data(), id: accountId }, journal,
          { target, cutoff, createdAt, id: movementId, reason,
            unrecordedExpense: data.gastoNoDocumentado === true,
            categoryId: text(data.categoriaId, 160) || 'efaa1d8d-1ad2-4815-95e1-755b99a8c241',
            categoryName: text(data.categoriaNombre, 120) || 'Otros gastos' });
        difference = plan.difference;
        const movement = { ...plan.movement, ...actor };
        transaction.set(movementRef, movement);
        transaction.set(d.collection('sync_events').doc(eventId), eventDocument(ctx, eventId, 'LedgerMovimientoRegistrado',
          'fin_movements', movementId, { ...financeLedgerPayload(movement, accountDoc.data(), movement.categoria ? { nombre: movement.categoria } : {}),
            metadata: { reconciliation_target: target, reconciliation_before: plan.before, reconciliation_cutoff: cutoff } }, createdAt));
        transaction.update(accountRef, plan.patch);
      });
      if (result?.deduplicated && (result.payload?.metadata?.reconciliation_target !== target || result.payload?.cuentaId !== accountId
        || (explicitCutoff && result.payload?.fechaEfectiva !== cutoff))) {
        throw new Error('El identificador pertenece a otra conciliacion.');
      }
      return { ok: true, id: movementId, difference, message: 'Saldo conciliado mediante asiento auditable.' };
    }

    if (action === 'fin.movement.create') {
      const accountId = text(data.cuentaId, 160);
      const type = text(data.tipo, 40).toLowerCase();
      if (!['ingreso','gasto','compra','retiro','salida','entrada','deposito','venta','comision','ajuste_positivo','ajuste_negativo'].includes(type)) throw new Error('Tipo de movimiento invalido. Las transferencias requieren origen y destino.');
      if (!accountId) throw new Error('Selecciona una cuenta financiera.');
      const fx = foreignAmount(data, data.montoCentavos);
      const amount = fx ? fx.dopCentavos : integer(data.montoCentavos, 'monto', 1);
      const fxLabel = fx ? window.DcarelaFinanceCore.originalAmountLabel(fx) : '';
      const description = (text(data.descripcion, 500 - (fxLabel ? fxLabel.length + 3 : 0)) || type) + (fxLabel ? ` (${fxLabel})` : '');
      const signed = financeSignedAmount(type, amount);
      const accountRef = d.collection('fin_accounts').doc(accountId);
      const movementId = text(entityId || data.requestId, 160) || uuid();
      const movementRef = d.collection('fin_movements').doc(movementId);
      const eventId = `ledger-${movementId}`;
      const eventRef = d.collection('sync_events').doc(eventId);
      const categoryId = text(data.categoriaId, 160) || null;
      const categoryRef = categoryId ? d.collection('fin_categories').doc(categoryId) : null;
      const committed = await eventTransaction(ctx, eventId, 'LedgerMovimientoRegistrado', async transaction => {
        const [accountDoc, categoryDoc] = await Promise.all([
          transaction.get(accountRef),
          categoryRef ? transaction.get(categoryRef) : Promise.resolve(null),
        ]);
        if (!accountDoc.exists || accountDoc.data().business_id !== ctx.businessId) throw new Error('La cuenta financiera no existe.');
        if (categoryRef && (!categoryDoc?.exists || categoryDoc.data().business_id !== ctx.businessId)) throw new Error('La categoria financiera no existe.');
        assertManualDopAccount(accountDoc.data());
        const current = Number(accountDoc.data().saldo_actual_centavos ?? accountDoc.data().saldo_inicial_centavos ?? 0);
        const movement = {
          id: movementId,
          business_id: ctx.businessId, tipo: type, fecha: text(data.fecha, 10) || businessDay(createdAt),
          source_timestamp: businessDay(data.fecha || createdAt) === businessDay(createdAt) ? createdAt : businessDay(data.fecha),
          hora: createdAt.slice(11, 19), monto_centavos: amount, cuenta_id: accountId,
          categoria_id: categoryId, payee: text(data.payee, 180) || null,
          descripcion: description, nota: text(data.nota, 1200) || null,
          ...(fx ? { moneda_original: fx.monedaOriginal, importe_original_centavos: fx.importeOriginalCentavos,
            tipo_cambio: fx.tipoCambio } : {}),
          referencia: text(data.referencia, 180) || null, origen: 'panel', estado: 'registrado',
          // 13/11/2026: «Pagar este compromiso» de la PWA. El servidor (posObligaciones) enlaza el pago y baja el saldo.
          ...(type === 'gasto' && text(data.obligacionId, 160) ? { obligacion_id: text(data.obligacionId, 160) } : {}),
          ...(type === 'gasto' && text(data.compromisoId, 160) ? { compromiso_id: text(data.compromisoId, 160) } : {}),
          ...(type === 'gasto' && text(data.recurrenteId, 160) ? { recurrente_id: text(data.recurrenteId, 160) } : {}),
          conciliado: data.conciliado === true, afecta_resultado: data.afectaResultado !== false,
          saldo_anterior_centavos: current, saldo_resultante_centavos: current + signed,
          sync_event_id: eventId, created_at: createdAt, updated_at: createdAt, ...actor
        };
        transaction.set(movementRef, movement);
        transaction.set(eventRef, eventDocument(ctx, eventId, 'LedgerMovimientoRegistrado',
          'fin_movements', movementId, financeLedgerPayload(movement, accountDoc.data(), categoryDoc?.data()), createdAt));
        transaction.update(accountRef, { saldo_actual_centavos: current + signed, updated_at: createdAt });
      });
      if (committed?.deduplicated) {
        const prior = committed.payload || {};
        if (prior.ledgerId !== movementId || prior.tipo !== type.toUpperCase()
          || prior.cuentaId !== accountId || prior.importeDopCentavos !== amount
          || prior.categoriaId !== categoryId
          || prior.descripcion !== description
          || (prior.monedaOriginal || 'DOP') !== (fx ? fx.monedaOriginal : 'DOP')
          || (fx && (prior.importeOriginalCentavos !== fx.importeOriginalCentavos || String(prior.tipoCambio) !== fx.tipoCambio))
          || (data.fecha && prior.fecha !== text(data.fecha, 10)))
          throw new Error('El identificador pertenece a otro movimiento. No se aplicó el reintento.');
      }
      return { ok: true, id: movementId, event: { id: eventId, entity_id: movementId },
        message: 'Movimiento financiero registrado y enviado a sincronizacion.' };
    }

    if (action === 'fin.movement.publish') {
      const id = text(entityId, 160);
      if (!id) throw new Error('Selecciona el movimiento que deseas sincronizar.');
      const movementRef = d.collection('fin_movements').doc(id);
      const eventId = `ledger-${id}`;
      const eventRef = d.collection('sync_events').doc(eventId);
      let alreadyPublished = false;
      try {
        await d.runTransaction(async transaction => {
          // Las reglas no permiten leer un sync_event inexistente. Se intenta
          // crearlo de forma inmutable y solo se consulta tras un conflicto.
          const movementDoc = await transaction.get(movementRef);
          if (!movementDoc.exists || movementDoc.data().business_id !== ctx.businessId) throw new Error('El movimiento no existe.');
          const movement = { id, ...movementDoc.data() };
          if (movement.estado === 'anulado') throw new Error('No se puede publicar un movimiento anulado.');
          const accountRef = d.collection('fin_accounts').doc(movement.cuenta_id);
          const categoryRef = movement.categoria_id ? d.collection('fin_categories').doc(movement.categoria_id) : null;
          const [accountDoc, categoryDoc] = await Promise.all([
            transaction.get(accountRef),
            categoryRef ? transaction.get(categoryRef) : Promise.resolve(null),
          ]);
          if (!accountDoc.exists || accountDoc.data().business_id !== ctx.businessId) throw new Error('La cuenta financiera no existe.');
          assertManualDopAccount(accountDoc.data());
          transaction.set(eventRef, eventDocument(ctx, eventId, 'LedgerMovimientoRegistrado',
            'fin_movements', id, financeLedgerPayload(movement, accountDoc.data(), categoryDoc?.data()), createdAt));
          transaction.update(movementRef, { sync_event_id: eventId, updated_at: createdAt });
        });
      } catch (error) {
        let existing = null;
        try { existing = await eventRef.get(); } catch { /* conserva el error original */ }
        const row = existing?.exists ? existing.data() : null;
        if (row?.business_id === ctx.businessId && row.event_type === 'LedgerMovimientoRegistrado'
          && String(row.entity_id || row.payload?.ledgerId || '') === id) {
          alreadyPublished = true;
          await movementRef.set({ sync_event_id: eventId, updated_at: createdAt }, { merge: true });
        } else {
          throw error;
        }
      }
      return { ok: true, id, event: { id: eventId, entity_id: id }, deduplicated: alreadyPublished,
        message: alreadyPublished ? 'El movimiento ya estaba sincronizado.' : 'Movimiento enviado al ledger global.' };
    }

    if (action === 'fin.transfer.create') {
      const sourceId = text(data.cuentaOrigenId, 160);
      const targetId = text(data.cuentaDestinoId, 160);
      if (!sourceId || !targetId || sourceId === targetId) throw new Error('Selecciona dos cuentas diferentes.');
      if (data.compromisoId && !(await optionalBusinessDocument(ctx,'fin_commitments',text(data.compromisoId,160))).exists) throw new Error('El compromiso no corresponde a esta tarjeta.');
      const amount = integer(data.montoCentavos, 'monto', 1);
      const fee = integer(data.comisionCentavos || 0, 'comision', 0);
      const sourceRef = d.collection('fin_accounts').doc(sourceId);
      const targetRef = d.collection('fin_accounts').doc(targetId);
      const movementId = text(data.requestId, 80) || uuid();
      const eventId = `ledger-${movementId}`;
      const eventRef = d.collection('sync_events').doc(eventId);
      const committed = await eventTransaction(ctx, eventId, 'LedgerMovimientoRegistrado', async transaction => {
        const [sourceDoc, targetDoc] = await Promise.all([transaction.get(sourceRef), transaction.get(targetRef)]);
        if (!sourceDoc.exists || !targetDoc.exists || sourceDoc.data().business_id !== ctx.businessId || targetDoc.data().business_id !== ctx.businessId) {
          throw new Error('Las cuentas de la transferencia no son validas.');
        }
        assertManualDopAccount(sourceDoc.data());
        assertManualDopAccount(targetDoc.data());
        const cardPayment = targetDoc.data().tipo === 'tarjeta_credito';
        const commitmentId = cardPayment ? text(data.compromisoId, 160) : '';
        if (commitmentId) {
          const snap = await transaction.get(d.collection('fin_commitments').doc(commitmentId));
          const c = snap.data() || {};
          if (!snap.exists || c.business_id !== ctx.businessId || (c.cuenta_tarjeta_id || c.tarjeta_cuenta_id) !== targetId) throw new Error('El compromiso no corresponde a esta tarjeta.');
        }
        const sourceBalance = Number(sourceDoc.data().saldo_actual_centavos ?? sourceDoc.data().saldo_inicial_centavos ?? 0);
        const targetBalance = Number(targetDoc.data().saldo_actual_centavos ?? targetDoc.data().saldo_inicial_centavos ?? 0);
        const movement = {
          id: movementId,
          business_id: ctx.businessId, tipo: 'transferencia', fecha: text(data.fecha, 10) || businessDay(createdAt),
          source_timestamp: businessDay(data.fecha || createdAt) === businessDay(createdAt) ? createdAt : businessDay(data.fecha),
          hora: createdAt.slice(11, 19), monto_centavos: amount, comision_centavos: fee,
          cuenta_id: sourceId, cuenta_destino_id: targetId,
          descripcion: text(data.descripcion, 500) || 'Transferencia entre cuentas', nota: text(data.nota, 1200) || null,
          origen: 'panel', estado: 'registrado', conciliado: true, afecta_resultado: false,
          ...(cardPayment ? {categoria:'Pago de tarjeta',pago_tarjeta:true,compromiso_id:commitmentId || null} : {}),
          sync_event_id: eventId, created_at: createdAt, updated_at: createdAt, ...actor
        };
        transaction.set(d.collection('fin_movements').doc(movementId), movement);
        transaction.set(eventRef, eventDocument(ctx, eventId, 'LedgerMovimientoRegistrado',
          'fin_movements', movementId, {
            ledgerId: movementId, tipo: 'TRANSFERENCIA', categoria: cardPayment ? 'Pago de tarjeta' : 'Transferencia',
            ...(commitmentId ? {compromisoId:commitmentId} : {}),
            descripcion: movement.descripcion, importeDopCentavos: amount,
            importeOriginalCentavos: amount, monedaOriginal: 'DOP', tipoCambio: '1',
            estado: 'confirmado', fechaEfectiva: movement.source_timestamp,
            cuentaOrigenId: sourceId, cuentaDestinoId: targetId,
            cuentaOrigenNombre: text(sourceDoc.data().nombre, 120),
            cuentaDestinoNombre: text(targetDoc.data().nombre, 120),
            actorId: ctx.user.uid, usuarioNombre: ctx.user.email || 'Panel Firebase',
            requestId: movementId, idempotencyKey: eventId,
            observaciones: movement.nota || '', origen: 'panel', comisionCentavos: fee, afectaResultado: false
          }, createdAt));
        transaction.update(sourceRef, { saldo_actual_centavos: sourceBalance - amount - fee, updated_at: createdAt });
        transaction.update(targetRef, { saldo_actual_centavos: targetBalance + amount, updated_at: createdAt });
      });
      if (committed?.deduplicated) {
        const prior = committed.payload || {};
        if (prior.ledgerId !== movementId || prior.tipo !== 'TRANSFERENCIA'
          || prior.cuentaOrigenId !== sourceId || prior.cuentaDestinoId !== targetId
          || prior.importeDopCentavos !== amount || prior.comisionCentavos !== fee
          || (prior.compromisoId || '') !== text(data.compromisoId,160)
          || prior.descripcion !== (text(data.descripcion, 500) || 'Transferencia entre cuentas'))
          throw new Error('El identificador pertenece a otra transferencia. No se aplicó el reintento.');
      }
      return { ok: true, id: movementId, event: { id: eventId, entity_id: movementId },
        message: 'Transferencia registrada y sincronizada sin duplicar patrimonio.' };
    }

    if (action === 'fin.category.upsert') {
      const id = text(entityId, 160) || uuid();
      await d.collection('fin_categories').doc(id).set({
        business_id: ctx.businessId, nombre: text(data.nombre, 120), tipo: text(data.tipo, 30),
        categoria_padre_id: text(data.categoriaPadreId, 160) || null, orden: Number(data.orden || 0),
        origen: 'panel', estado: 'activa', updated_at: createdAt, ...actor
      }, { merge: true });
      return { ok: true, id, message: 'Categoria guardada.' };
    }

    if (action === 'fin.movement.cancel' || action === 'fin.movement.restore') {
      const id = text(entityId, 160);
      const ref = d.collection('fin_movements').doc(id);
      const restoring = action.endsWith('.restore');
      const eventId = `ledger-state-${text(data.requestId, 80) || uuid()}`;
      await d.runTransaction(async transaction => {
        const movement = await transaction.get(ref);
        if (!movement.exists || movement.data().business_id !== ctx.businessId) throw new Error('El movimiento no existe.');
        const row = movement.data();
        if (row.conciliado === true && /^ajuste_/.test(row.tipo || '')) {
          throw new Error('La conciliacion conserva una base auditada. Corrige el saldo con una nueva conciliacion comprobada; no anules solo su asiento.');
        }
        if (row.pago_compromiso_id) {
          await setCommitmentPaymentState(ctx, transaction, row.pago_compromiso_id, restoring, data, createdAt);
          return;
        }
        const alreadyActive = row.estado !== 'anulado';
        if (alreadyActive === restoring) return;
        const amount = Number(row.monto_centavos || 0);
        const accountRef = d.collection('fin_accounts').doc(row.cuenta_id);
        const account = await transaction.get(accountRef);
        if (!account.exists || account.data().business_id !== ctx.businessId) throw new Error('La cuenta del movimiento no existe.');
        const current = Number(account.data().saldo_actual_centavos || 0);
        const nextState = restoring ? 'registrado' : 'anulado';
        const revised = window.DcarelaFinanceCore.reviseMovement({...row,id}, {...row,id,estado:nextState}, {revisionId:eventId,createdAt});
        const validateRevision = (doc, accountId) => {
          if (doc.data().reconciled_at && window.DcarelaFinanceCore.accountRevisionDelta({...doc.data(),id:accountId},revised) === null)
            throw new Error('El movimiento no tiene hora comprobada y coincide con el dia del cuadre. Verifica su hora antes de corregirlo.');
        };
        validateRevision(account,row.cuenta_id);
        if (row.tipo === 'transferencia' && row.cuenta_destino_id) {
          const targetRef = d.collection('fin_accounts').doc(row.cuenta_destino_id);
          const target = await transaction.get(targetRef);
          if (!target.exists || target.data().business_id !== ctx.businessId) throw new Error('La cuenta destino no existe.');
          validateRevision(target,row.cuenta_destino_id);
          const fee = Number(row.comision_centavos || 0);
          const direction = restoring ? -1 : 1;
          transaction.update(accountRef, { saldo_actual_centavos: current + direction * (amount + fee), updated_at: createdAt });
          transaction.update(targetRef, { saldo_actual_centavos: Number(target.data().saldo_actual_centavos || 0) - direction * amount, updated_at: createdAt });
        } else {
          const signed = financeSignedAmount(String(row.tipo || ''), amount);
          const delta = restoring ? signed : -signed;
          transaction.update(accountRef, { saldo_actual_centavos: current + delta, updated_at: createdAt });
        }
        transaction.update(ref, { estado: restoring ? 'registrado' : 'anulado',
          balance_effects:revised.balance_effects, balance_effect_version:1,
          motivo_anulacion: restoring ? null : text(data.motivo, 500), updated_at: createdAt });
        transaction.set(d.collection('sync_events').doc(eventId), eventDocument(ctx, eventId,
          'LedgerMovimientoRegistrado', 'fin_movements', id,
          financeLedgerPayload({ ...revised, sync_event_id: eventId }, account.data()), createdAt));
      });
      return { ok: true, id, message: restoring ? 'Movimiento restaurado.' : 'Movimiento anulado sin borrarlo.' };
    }

    if (action === 'fin.card.upsert') {
      const id = text(entityId || data.cuentaId, 160);
      if (!id) throw new Error('Selecciona la cuenta de tarjeta.');
      const diaCorte=Number(data.diaCorte),diaPago=Number(data.diaPago);
      if (![diaCorte,diaPago].every(n=>Number.isInteger(n)&&n>=1&&n<=31)) throw new Error('Los días de corte y pago deben estar entre 1 y 31.');
      const selected=await optionalBusinessDocument(ctx,'fin_accounts',id);
      if (!selected.exists || selected.data().tipo !== 'tarjeta_credito') throw new Error('La tarjeta no corresponde a esta sucursal.');
      await d.runTransaction(async transaction => {
      const account = await transaction.get(d.collection('fin_accounts').doc(id));
      if (!account.exists || account.data().business_id !== ctx.businessId || account.data().tipo !== 'tarjeta_credito') throw new Error('La tarjeta no corresponde a esta sucursal.');
      transaction.set(d.collection('fin_cards').doc(id),{
        business_id: ctx.businessId, cuenta_id: id,
        ...(data.cuentaPagoId === undefined ? {} : {cuenta_pago_id:text(data.cuentaPagoId,160) || null}),
        dia_corte: diaCorte, dia_pago: diaPago,
        limite_credito_centavos: integer(data.limiteCreditoCentavos || 0, 'limite', 0),
        ...(data.color === undefined ? {} : {color:text(data.color,20) || '#18181B'}),
        ...(data.metodoVisualizacion === undefined ? {} : {metodo_visualizacion:text(data.metodoVisualizacion,30) || 'al_comprar'}),
        updated_at: createdAt, ...actor
      }, { merge: true });
      });
      return { ok: true, id, message: 'Tarjeta configurada.' };
    }

    if (action === 'fin.card.payment') {
      return firebaseAdminAction(ctx, 'fin.transfer.create', null, {
        ...data, descripcion: data.nota || 'Pago de tarjeta', comisionCentavos: Number(data.comisionCentavos || 0)
      });
    }

    if (action === 'fin.budget.upsert') {
      const id = text(entityId, 160) || uuid();
      await d.collection('fin_budgets').doc(id).set({
        business_id: ctx.businessId, categoria_id: text(data.categoriaId, 160), periodo: text(data.periodo, 30),
        periodo_inicio: text(data.periodoInicio, 10), monto_centavos: integer(data.montoCentavos, 'monto', 1),
        alerta_porcentaje: Math.max(1, Math.min(100, Number(data.alertaPorcentaje || 80))), estado: 'activo',
        updated_at: createdAt, ...actor
      }, { merge: true });
      return { ok: true, id, message: 'Presupuesto guardado.' };
    }

    if (action === 'fin.currency.upsert') {
      const code = text(data.codigo, 8).toUpperCase();
      const id = text(entityId, 160) || code;
      if (!code) throw new Error('El codigo de moneda es obligatorio.');
      await d.collection('fin_currencies').doc(id).set({
        business_id: ctx.businessId, codigo: code, nombre: text(data.nombre, 120), simbolo: text(data.simbolo, 12),
        tasa_a_principal: Number(data.tasaAPrincipal || 1), principal: data.principal === true, activa: data.activa !== false,
        updated_at: createdAt, ...actor
      }, { merge: true });
      return { ok: true, id, message: 'Divisa guardada.' };
    }

    // 13/11/2026: libros fiscales 606/607. Solo deja el pedido (y el interruptor diario); el agente de la PC anota el Excel de Drive.
    if (action === 'fin.books.request') {
      const libros = { solicitud_at: createdAt, solicitud_por: 'pwa' };
      if (typeof data.auto === 'boolean') libros.auto = data.auto;
      await d.collection('fin_preferences').doc(ctx.businessId).set({ business_id: ctx.businessId, libros_fiscales: libros, updated_at: createdAt }, { merge: true });
      return { ok: true, id: ctx.businessId, message: typeof data.auto === 'boolean'
        ? (data.auto ? 'Libros automáticos encendidos. La PC los anota en 15 minutos.' : 'Libros automáticos apagados.')
        : 'Pedido enviado: la PC anota los libros en los próximos 15 minutos.' };
    }

    if (action === 'fin.preferences.upsert') {
      const id = ctx.businessId;
      await d.collection('fin_preferences').doc(id).set({
        business_id: ctx.businessId, moneda_principal: text(data.monedaPrincipal, 8) || 'DOP',
        periodo_dashboard: text(data.periodoDashboard, 20) || 'mensual',
        cuenta_gasto_default_id: text(data.cuentaGastoDefaultId, 160) || null,
        cuenta_ingreso_default_id: text(data.cuentaIngresoDefaultId, 160) || null,
        locale: text(data.locale, 20) || 'es-DO', semana_inicia: Number(data.semanaInicia || 1),
        updated_at: createdAt, ...actor
      }, { merge: true });
      return { ok: true, id, message: 'Preferencias financieras guardadas.' };
    }

    if (action === 'fin.pending_transfer.create') {
      const id = text(entityId, 160) || uuid();
      await d.collection('fin_pending_transfers').doc(id).set({
        business_id: ctx.businessId, id, cuenta_id: text(data.cuentaId, 160),
        direccion: data.direccion === 'salida' ? 'salida' : 'entrada',
        monto_centavos: integer(data.montoCentavos, 'monto', 1), fecha_origen: text(data.fechaOrigen, 10),
        fecha_esperada: text(data.fechaEsperada, 10), descripcion: text(data.descripcion, 500),
        referencia: text(data.referencia, 180) || null, estado: 'pendiente',
        created_at: createdAt, updated_at: createdAt, ...actor
      }, { merge: true });
      return { ok: true, id, message: 'Transferencia pendiente registrada.' };
    }

    if (action === 'fin.pending_transfer.confirm' || action === 'fin.pending_transfer.cancel') {
      const id = text(entityId, 160);
      if (!id) throw new Error('Selecciona la transferencia pendiente.');
      const confirming = action.endsWith('.confirm');
      const ref = d.collection('fin_pending_transfers').doc(id);
      await d.runTransaction(async transaction => {
        const pending = await transaction.get(ref);
        if (!pending.exists || pending.data().business_id !== ctx.businessId) throw new Error('El seguimiento no existe.');
        const row = pending.data();
        const targetState = confirming ? 'confirmada' : 'cancelada';
        if (row.estado === targetState) return;
        if (row.estado !== 'pendiente') throw new Error('El seguimiento ya esta cerrado.');
        const note = text(data.nota, 1200);
        if (!note) throw new Error('Indica como verificaste el movimiento.');
        let movementId = null;
        if (confirming) {
          // El seguimiento nunca prueba que sea dinero nuevo. Exige el asiento
          // original: ventas, abonos y traslados pueden estar contabilizados.
          movementId = text(data.movimientoId || row.movimiento_id, 160);
          if (!movementId) throw new Error('Selecciona el movimiento financiero original antes de confirmar.');
          const movement = await transaction.get(d.collection('fin_movements').doc(movementId));
          if (!movement.exists || movement.data().business_id !== ctx.businessId) throw new Error('El movimiento original no existe.');
          const entry = movement.data();
          const core = window.DcarelaFinanceCore;
          const delta = entry.tipo === 'transferencia'
            ? (entry.cuenta_destino_id === row.cuenta_id ? Number(entry.monto_centavos) : entry.cuenta_id === row.cuenta_id ? -Number(entry.monto_centavos) : 0)
            : entry.cuenta_id === row.cuenta_id ? financeSignedAmount(entry.tipo, Number(entry.monto_centavos)) : 0;
          if (!core.isActiveMovement(entry) || delta !== (row.direccion === 'salida' ? -1 : 1) * Number(row.monto_centavos)) {
            throw new Error('El asiento debe estar activo y coincidir con cuenta, direccion e importe.');
          }
        }
        const eventId = 'pending-transfer-' + id + '-' + targetState;
        transaction.update(ref, { estado: targetState, movimiento_id: movementId,
          nota_cierre: note, updated_at: createdAt, ...actor });
        transaction.set(d.collection('sync_events').doc(eventId), eventDocument(ctx, eventId,
          'TransferenciaPendienteResuelta', 'fin_pending_transfers', id,
          { id, estado: targetState, movimientoId: movementId, nota: note }, createdAt));
      });
      syncEventQueryCache.clear();
      return { ok: true, id, message: confirming ? 'Transferencia vinculada al asiento y confirmada.' : 'Transferencia cancelada.' };
    }

    if (action === 'fin.commitment.upsert') {
      const id = text(entityId, 160) || uuid();
      await d.collection('fin_commitments').doc(id).set({
        business_id: ctx.businessId, id, nombre: text(data.nombre, 180), tipo: text(data.tipo, 40),
        frecuencia: text(data.frecuencia, 40), monto_centavos: integer(data.montoCentavos || 0, 'monto', 0),
        proximo_vencimiento: data.proximoVencimiento || null, dia_semana: data.diaSemana ?? null,
        dia_mes_1: data.diaMes1 ?? null, dia_mes_2: data.diaMes2 ?? null, intervalo_dias: data.intervaloDias ?? null,
        fecha_inicio: data.fechaInicio || null, saldo_inicial_registrado_centavos: data.saldoInicialRegistradoCentavos ?? null,
        saldo_pendiente_centavos: data.saldoPendienteCentavos ?? null,
        capital_pendiente_centavos: data.capitalPendienteCentavos ?? null,
        cargos_intereses_pendientes_centavos: data.cargosInteresesPendientesCentavos ?? null,
        cuotas_totales: data.cuotasTotales ?? null, cuota_actual: data.cuotaActual ?? null,
        cuotas_pagadas: Number(data.cuotasPagadas || 0), monto_variable: data.montoVariable === true,
        capital_es_variable: data.capitalEsVariable === true, activo: data.activo !== false,
        ...(data.calendarioRevisado === true ? { schedule_review_required: false } : {}),
        nota: text(data.nota, 1400) || null, metadata: data.metadata || {}, updated_at: createdAt, ...actor
      }, { merge: true });
      return { ok: true, id, message: 'Compromiso guardado.' };
    }

    if (action === 'fin.commitment.payment.cancel' || action === 'fin.commitment.payment.restore') {
      const paymentId = text(entityId, 160);
      if (!paymentId) throw new Error('Selecciona el pago completo.');
      await d.runTransaction(transaction => setCommitmentPaymentState(ctx, transaction, paymentId,
        action.endsWith('.restore'), data, createdAt));
      syncEventQueryCache.clear();
      return { ok: true, id: paymentId, message: 'Estado del pago completo actualizado.' };
    }

    if (action === 'fin.commitment.payment') {
      const commitmentId = text(entityId, 160);
      const amount = integer(data.montoCentavos, 'monto', 1);
      const id = text(data.requestId, 80) || uuid();
      const accountId = text(data.cuentaId, 160);
      if (!accountId) throw new Error('Selecciona la cuenta de donde salio el pago.');
      const commitmentRef = d.collection('fin_commitments').doc(commitmentId);
      const accountRef = d.collection('fin_accounts').doc(accountId);
      const ledgerMovementId = `commitment-payment-${id}`;
      const ledgerEventId = `ledger-${ledgerMovementId}`;
      await eventTransaction(ctx, ledgerEventId, 'LedgerMovimientoRegistrado', async transaction => {
        const [commitment, account] = await Promise.all([
          transaction.get(commitmentRef), transaction.get(accountRef),
        ]);
        if (!commitment.exists || commitment.data().business_id !== ctx.businessId) throw new Error('El compromiso no existe.');
        if (!account.exists || account.data().business_id !== ctx.businessId) throw new Error('La cuenta de pago no existe.');
        const accountBalance = Number(account.data().saldo_actual_centavos ?? account.data().saldo_inicial_centavos ?? 0);
        const paymentPlan = window.DcarelaFinanceCore.planCommitmentPayment(commitment.data(), { ...data, montoCentavos: amount });
        const movement = {
          id: ledgerMovementId, business_id: ctx.businessId, tipo: 'gasto',
          fecha: text(data.fecha, 10) || businessDay(createdAt), hora: createdAt.slice(11, 19),
          source_timestamp: businessDay(data.fecha || createdAt) === businessDay(createdAt) ? createdAt : businessDay(data.fecha),
          monto_centavos: paymentPlan.mainAmount, cuenta_id: accountId, descripcion: `${paymentPlan.loan && paymentPlan.capital > 0 ? "Capital" : "Pago"}: ${text(commitment.data().nombre, 180)}`,
          nota: text(data.nota, 1200) || null, referencia: text(data.referencia, 180) || null,
          origen: 'panel', estado: 'registrado', afecta_resultado: paymentPlan.mainAffectsResult,
          compromiso_id: commitmentId, pago_compromiso_id: id, sync_event_id: ledgerEventId,
          created_at: createdAt, updated_at: createdAt, created_by_uid: ctx.user.uid,
          created_by_email: ctx.user.email || '',
        };
        transaction.set(d.collection('fin_commitment_payments').doc(id), {
          business_id: ctx.businessId, compromiso_id: commitmentId, monto_centavos: amount,
          accounting_version: 2, estado: 'registrado',
          ledger_ids: [ledgerMovementId, ...(paymentPlan.expenseAmount > 0 ? [ledgerMovementId + '-finance-charge'] : [])],
          contract_effect: Object.fromEntries(Object.entries(paymentPlan.patch).map(([field, value]) =>
            [field, value - Number(commitment.data()[field] ?? 0)])),
          capital_centavos: paymentPlan.capital, interes_centavos: paymentPlan.interest,
          cargos_centavos: paymentPlan.charges, cuenta_id: text(data.cuentaId, 160) || null,
          numero_cuota: data.numeroCuota ?? null, cuotas_aplicadas: Number(data.cuotasAplicadas ?? 1),
          proximo_vencimiento: data.proximoVencimiento || null, fecha: text(data.fecha, 10) || createdAt.slice(0, 10),
          referencia: text(data.referencia, 180) || null, nota: text(data.nota, 1200) || null,
          created_at: createdAt, ...actor
        });
        transaction.update(commitmentRef, { ...paymentPlan.patch,
          proximo_vencimiento: data.proximoVencimiento || commitment.data().proximo_vencimiento || null,
          updated_at: createdAt });
        transaction.set(d.collection('fin_movements').doc(ledgerMovementId), movement);
        transaction.set(d.collection('sync_events').doc(ledgerEventId), eventDocument(
          ctx, ledgerEventId, 'LedgerMovimientoRegistrado', 'fin_movements', ledgerMovementId,
          financeLedgerPayload(movement, account.data()), createdAt));
        if (paymentPlan.expenseAmount > 0) {
          const expenseId = ledgerMovementId + '-finance-charge';
          const expenseEventId = 'ledger-' + expenseId;
          const expense = { ...movement, id: expenseId, sync_event_id: expenseEventId,
            monto_centavos: paymentPlan.expenseAmount, afecta_resultado: true,
            descripcion: 'Intereses y cargos: ' + text(commitment.data().nombre, 180) };
          transaction.set(d.collection('fin_movements').doc(expenseId), expense);
          transaction.set(d.collection('sync_events').doc(expenseEventId), eventDocument(
            ctx, expenseEventId, 'LedgerMovimientoRegistrado', 'fin_movements', expenseId,
            financeLedgerPayload(expense, account.data()), createdAt));
        }
        transaction.update(accountRef, { saldo_actual_centavos: accountBalance - amount, updated_at: createdAt });
      });
      return { ok: true, id, message: 'Pago del compromiso registrado.' };
    }

    if (action === 'fin.commitment.deactivate') {
      const id = text(entityId || data.compromisoId, 160);
      if (!id) throw new Error('Selecciona el compromiso que deseas eliminar.');
      await d.collection('fin_commitments').doc(id).set({
        activo: false,
        estado: 'eliminado',
        eliminado_en: createdAt,
        motivo_desactivacion: text(data.motivo, 500) || null,
        updated_at: createdAt,
        ...actor
      }, { merge: true });
      return { ok: true, id, message: 'Compromiso eliminado sin borrar pagos.' };
    }

    if (action === 'device.status') {
      const id = text(entityId, 160);
      if (!id) throw new Error('Selecciona el dispositivo.');
      await d.collection('devices').doc(id).set({ status: data.status === 'bloqueada' ? 'bloqueada' : 'activa', updated_at: createdAt, ...actor }, { merge: true });
      return { ok: true, id, message: data.status === 'bloqueada' ? 'Dispositivo bloqueado.' : 'Dispositivo reactivado.' };
    }

    throw new Error(`La operacion ${action} aun no esta migrada al backend Firebase seguro.`);
  }

  const DcarelaFirebase = {
    get isAvailable() {
      if (!initialized) initFirebase();
      return !!(app && auth && db);
    },
    get config() {
      return cfg;
    },
    get app() {
      if (!initialized) initFirebase();
      return app;
    },
    get auth() {
      if (!initialized) initFirebase();
      return auth;
    },
    get db() {
      if (!initialized) initFirebase();
      return db;
    },

    // Authentication methods
    async signIn(email, password) {
      const { auth: a } = initFirebase();
      if (!a) throw new Error('Firebase Auth no inicializado.');
      return a.signInWithEmailAndPassword(email.trim(), password);
    },

    async signOut() {
      const { auth: a } = initFirebase();
      if (!a) return;
      return a.signOut();
    },

    async updatePassword(password) {
      const { auth: a } = initFirebase();
      const user = a?.currentUser;
      if (!user) throw new Error('La sesion Firebase vencio. Inicia sesion nuevamente.');
      return user.updatePassword(password);
    },

    async getIdToken(forceRefresh = false) {
      const { auth: a } = initFirebase();
      const user = a?.currentUser;
      if (!user) throw new Error('La sesion Firebase vencio. Inicia sesion nuevamente.');
      return user.getIdToken(forceRefresh);
    },

    getCurrentUser() {
      const { auth: a } = initFirebase();
      return a ? a.currentUser : null;
    },

    onAuthStateChanged(callback) {
      const { auth: a } = initFirebase();
      if (!a) return () => {};
      return a.onAuthStateChanged(callback);
    },

    waitForAuthState(timeoutMs = 3000) {
      const { auth: a } = initFirebase();
      if (!a) return Promise.resolve(null);
      return new Promise(resolve => {
        let settled = false;
        let timer = null;
        let unsubscribe = () => {};
        const finish = user => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          unsubscribe();
          resolve(user || null);
        };
        timer = setTimeout(() => finish(a.currentUser), Math.max(250, timeoutMs));
        unsubscribe = a.onAuthStateChanged(finish, () => finish(null));
      });
    },

    // Firestore Generic CRUD
    async getCollection(collectionName, conditions = [], options = {}) {
      const { db: d } = initFirebase();
      if (!d) throw new Error('Firestore no inicializado.');
      if (canReadDirect()) {
        // La compatibilidad REST de la nube local acota runQuery a 1000 documentos por defecto.
        if (window.DCARELA_NUBE_URL && options.complete === true) {
          const uid = auth.currentUser.uid;
          const pageSize = 1000;
          const seen = new Set();
          const rows = [];
          let after = null;
          while (true) {
            const {docs} = await readCollectionDirect(collectionName, conditions, [], pageSize, after);
            if (auth.currentUser?.uid !== uid) {
              throw Object.assign(new Error('La sesión cambió durante la lectura.'), {code:'unauthenticated'});
            }
            for (const doc of docs) {
              if (seen.has(doc.id)) throw new Error('La consulta devolvió un cursor repetido.');
              seen.add(doc.id);
              rows.push({id:doc.id,...doc.data()});
            }
            if (docs.length < pageSize) return rows;
            after = docs.at(-1);
          }
        }
        const snap = await readCollectionDirect(collectionName, conditions, [], null, null, options.fresh === true);
        return snap.docs.map(doc => ({id:doc.id,...doc.data()}));
      }
      let q = d.collection(collectionName);
      for (const cond of conditions) {
        if (Array.isArray(cond) && cond.length === 3) {
          q = q.where(cond[0], cond[1], cond[2]);
        }
      }
      const key = JSON.stringify([collectionName, conditions]) + (options.fresh === true ? `|fresh|${++freshReads}` : '');
      const snap = await readFirestoreQuery(q, key);
      return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    },

    // Bloques del archivo historico, acotados en el servidor cuando se puede.
    //
    // Cada bloque declara el rango de fechas EFECTIVAS de los eventos que trae
    // (events_from / events_to). Esa fecha no es la de creacion: el panel resuelve
    // primero vendidaEn / fechaEfectiva / fecha del payload, porque una venta
    // registrada tarde pero fechada antes tiene que caer en su mes de verdad. El
    // rango se calcula con esa misma resolucion; con cualquier otra, saltar un
    // bloque haria desaparecer dinero de la vista.
    //
    // Se acota SOLO si hay fecha de inicio. Sin ella la consulta es del historial
    // completo y tiene que bajarlo entero: recortar ahi seria perder movimientos.
    // Y si el indice compuesto no esta publicado, Firestore responde
    // failed-precondition y se vuelve a la consulta de siempre: mas lenta, nunca
    // incompleta.
    async getEventArchiveChunks(businessId, from) {
      const { db: d } = initFirebase();
      if (!d) throw new Error('Firestore no inicializado.');
      const base = d.collection('sync_event_archives').where('business_id', '==', businessId);
      const filas = snap => snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      if (from) {
        try {
          const acotado = base.where('events_to', '>=', from);
          return filas(canReadDirect() ? await readCollectionDirect('sync_event_archives', [['business_id','==',businessId],['events_to','>=',from]])
            : await readFirestoreQuery(acotado, JSON.stringify(['sync_event_archives', businessId, from])));
        } catch (error) {
          const code = String(error?.code || '');
          const isFailedPrecondition = code === 'failed-precondition'
            || code === 'firestore/failed-precondition'
            || /requires an index|FAILED_PRECONDITION/i.test(String(error?.message || ''));
          if (!isFailedPrecondition) throw error;
        }
      }
      return filas(canReadDirect() ? await readCollectionDirect('sync_event_archives', [['business_id','==',businessId]])
        : await readFirestoreQuery(base, JSON.stringify(['sync_event_archives', businessId, 'todo'])));
    },

    // Lectura acotada en el servidor: ordena por la fecha indicada y corta en
    // `maximum` ANTES de facturar lecturas. Si el indice compuesto todavia no
    // esta publicado, Firestore responde failed-precondition; en ese caso se
    // reintenta sin ordenar pero CONSERVANDO el tope, para que el panel siga
    // abriendo sin volver a descargar la coleccion entera.
    async getLimitedCollection(collectionName, businessId, orderField, maximum) {
      const { db: d } = initFirebase();
      if (!d) throw new Error('Firestore no inicializado.');
      const base = d.collection(collectionName).where('business_id', '==', businessId);
      const ordered = base.orderBy(orderField, 'desc').limit(maximum);
      const key = JSON.stringify([collectionName, businessId, orderField, maximum]);
      try {
        const snap = canReadDirect() ? await readCollectionDirect(collectionName, [['business_id','==',businessId]], [[orderField,'desc']], maximum)
          : await readFirestoreQuery(ordered, key);
        return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      } catch (error) {
        const code = String(error?.code || '');
        const failedPrecondition = code === 'failed-precondition'
          || code === 'firestore/failed-precondition'
          || /requires an index|FAILED_PRECONDITION/i.test(String(error?.message || ''));
        if (!failedPrecondition) throw error;
        console.warn(`[dcarela] Falta el indice ${collectionName}(business_id, ${orderField}). `
          + 'Se devuelve un lote sin ordenar hasta publicarlo.', error?.message || '');
        const snap = canReadDirect() ? await readCollectionDirect(collectionName, [['business_id','==',businessId]], [], maximum)
          : await readFirestoreQuery(base.limit(maximum), `${key}|sin-orden`);
        return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      }
    },

    async getDocument(collectionName, docId) {
      const { db: d } = initFirebase();
      if (!d) throw new Error('Firestore no inicializado.');
      if (canReadDirect()) {
        return readDocumentDirect(collectionName, docId);
      }
      const doc = await readFirestoreQuery(d.collection(collectionName).doc(docId), JSON.stringify([collectionName, docId]));
      if (!doc.exists) return null;
      return { id: doc.id, ...doc.data() };
    },

    async setDocument(collectionName, docId, data, merge = true) {
      const { db: d } = initFirebase();
      if (!d) throw new Error('Firestore no inicializado.');
      await d.collection(collectionName).doc(docId).set({
        ...data,
        updated_at: new Date().toISOString()
      }, { merge });
      return { id: docId, ...data };
    },

    async addDocument(collectionName, data) {
      const { db: d } = initFirebase();
      if (!d) throw new Error('Firestore no inicializado.');
      const ref = await d.collection(collectionName).add({
        ...data,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });
      return { id: ref.id, ...data };
    },

    async updateDocument(collectionName, docId, data) {
      const { db: d } = initFirebase();
      if (!d) throw new Error('Firestore no inicializado.');
      await d.collection(collectionName).doc(docId).update({
        ...data,
        updated_at: new Date().toISOString()
      });
      return { id: docId, ...data };
    },

    async deleteDocument(collectionName, docId) {
      const { db: d } = initFirebase();
      if (!d) throw new Error('Firestore no inicializado.');
      return d.collection(collectionName).doc(docId).delete();
    },

    listenCollection(collectionName, conditions = [], callback, options = {}) {
      const { db: d } = initFirebase();
      if (!d) return () => {};
      let q = d.collection(collectionName);
      for (const cond of conditions) {
        if (Array.isArray(cond) && cond.length === 3) {
          q = q.where(cond[0], cond[1], cond[2]);
        }
      }
      if (Array.isArray(options.orderBy) && options.orderBy[0]) {
        q = q.orderBy(options.orderBy[0], options.orderBy[1] === 'asc' ? 'asc' : 'desc');
      }
      if (Number(options.limit) > 0) q = q.limit(Math.max(1, Math.min(500, Number(options.limit))));
      let isInitialSnapshot = true;
      const onSnapshot = snap => {
        if (collectionName === 'sync_events' && !snap.metadata?.fromCache) {
          if (!isInitialSnapshot && (typeof snap.docChanges !== 'function' || snap.docChanges().some(c => c.type === 'added' || c.type === 'modified'))) {
            syncEventQueryCache.clear();
          }
        }
        isInitialSnapshot = false;
        const items = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        callback(items, { fromCache: snap.metadata?.fromCache, hasPendingWrites: snap.metadata?.hasPendingWrites });
      };
      const onError = err => {
        console.warn(`Firestore listener error on ${collectionName}:`, err);
        options.onError?.(err);
      };
      return options.includeMetadataChanges
        ? q.onSnapshot({ includeMetadataChanges: true }, onSnapshot, onError)
        : q.onSnapshot(onSnapshot, onError);
    },

    async acknowledgeAlerts(ids, businessId) {
      const ctx = await firebaseContext(businessId, 'admin');
      const unique = [...new Set((ids || []).filter(Boolean).map(id => text(id, 160)))];
      if (!unique.length) return { ok: true, count: 0 };
      const batch = ctx.d.batch();
      const at = nowIso();
      unique.forEach(id => batch.update(ctx.d.collection('system_alerts').doc(id), {
        acknowledged_at: at,
        acknowledged_by: ctx.user.uid,
        updated_at: at
      }));
      await batch.commit();
      return { ok: true, count: unique.length };
    },

    // Domain Specific Helpers
    async getBusinesses() {
      return this.getCollection('businesses', [['active', '==', true]]);
    },

    async getMembershipsForUser(userId) {
      if (!userId) return [];
      const membership = await this.getDocument('business_members', userId);
      if (!membership || membership.active === false) return [];
      return (membership.business_ids || []).filter(Boolean).map(businessId => ({
        id: `${userId}_${businessId}`,
        user_id: userId,
        business_id: businessId,
        role: membership.roles?.[businessId] || membership.role || 'viewer',
        active: true
      }));
    },

    async getBusinessesByIds(ids) {
      const unique = [...new Set((ids || []).filter(Boolean))];
      const rows = await Promise.all(unique.map(id => this.getDocument('businesses', id)));
      return rows.filter(item => item && item.active !== false);
    },

    async getProducts(businessId = 'dcarela') {
      return this.getCollection('products', [['business_id', '==', businessId]]);
    },

    async getFinanceChangeToken(businessId = 'dcarela') {
      const {db:d} = initFirebase();
      if (!d) throw new Error('Firestore no inicializado.');
      const types = ['LedgerMovimientoRegistrado','LedgerMovimientoAnulado','GastoRegistrado','GastoEditado','GastoAnulado','GastoEliminado',
        'CostoPagoRegistrado','CostoPagoAnulado','CostoObligacionGuardada','CostoObligacionGenerada','CostoObligacionAnulada',
        'CostoRecurrenteGuardado','CostoRecurrenteDesactivado','ReciboPagoEmitido','ReciboPagoAnulado','CajaCerrada'];
      const conditions = [['business_id','==',businessId],['event_type','in',types]];
      const snap = canReadDirect() ? await readCollectionDirect('sync_events', conditions, [['received_at_cloud','desc']], 1)
        : await readFirestoreQuery(d.collection('sync_events').where('business_id','==',businessId).where('event_type','in',types)
          .orderBy('received_at_cloud','desc').limit(1), JSON.stringify(['finance-change',businessId]));
      return snap.docs.map(doc=>doc.id + ':' + (doc.data().received_at_cloud || '')).join('|');
    },

    async getCategories(businessId = 'dcarela') {
      return this.getCollection('categories', [['business_id', '==', businessId]]);
    },

    async getProductCombos(businessId = 'dcarela') {
      return this.getCollection('product_combos', [['business_id', '==', businessId]]);
    },

    async getClients(businessId = 'dcarela') {
      return this.getCollection('clients', [['business_id', '==', businessId]]);
    },

    async getSyncEvents(businessId = 'dcarela', options = {}) {
      const { db: d } = initFirebase();
      if (!d) throw new Error('Firestore no inicializado.');
      const maximum = options.complete === true ? SYNC_EVENT_MAX_BATCH : Math.max(1, Math.min(SYNC_EVENT_MAX_BATCH, Number(options.limit || 500)));
      const from = options.from ? String(options.from) : '';
      const to = options.to ? String(options.to) : '';
      const includeArchives = options.includeArchives === true || options.complete === true;
      const complete = options.complete === true;
      const eventTypes = new Set((Array.isArray(options.eventTypes) ? options.eventTypes : [])
        .map(value => String(value || '').trim()).filter(Boolean));
      const eventTypeFilter = [...eventTypes].sort();
      const serverCanFilterTypes = eventTypeFilter.length > 0 && eventTypeFilter.length <= 30;
      // Un reporte contable se filtra por la fecha efectiva del movimiento,
      // no por el momento en que una caja recupero internet. Para esos
      // reportes se carga el inventario actual acotado completo (retencion lo
      // mantiene por debajo del tope) y luego se aplica el rango real abajo.
      const serverFrom = includeArchives ? '' : from;
      const serverTo = includeArchives ? '' : to;
      const makeCurrentQuery = (filterTypes, withLimit = true) => {
        let q = d.collection('sync_events').where('business_id', '==', businessId);
        if (serverFrom) q = q.where('received_at_cloud', '>=', serverFrom);
        if (serverTo) q = q.where('received_at_cloud', '<=', serverTo);
        if (filterTypes && serverCanFilterTypes) {
          q = eventTypeFilter.length === 1
            ? q.where('event_type', '==', eventTypeFilter[0])
            : q.where('event_type', 'in', eventTypeFilter);
        }
        q = q.orderBy('received_at_cloud', 'desc');
        return withLimit ? q.limit(maximum) : q;
      };
      // Los reportes financieros declaran su conjunto de tipos. Filtrarlo en
      // Firestore evita descargar eventos ajenos, pero no usa fecha de recepcion
      // para recortar un diario completo: los eventos tardios siguen incluidos.
      const query = makeCurrentQuery(true);
      const queryKey = `${auth?.currentUser?.uid || 'signed-out'}|${businessId}|${serverFrom}|${serverTo}|${maximum}|${includeArchives ? 'verified' : 'operational'}|${complete}|types:${eventTypeFilter.join(',') || '*'}`;
      let cachedQuery = syncEventQueryCache.get(queryKey);
      if (!cachedQuery || Date.now() - cachedQuery.at > SYNC_EVENT_QUERY_TTL_MS
        || cachedQuery.limit < maximum) {
        cachedQuery = {
          at: Date.now(),
          limit: maximum,
          promise: (async () => {
            let cached = [];
            try {
              if (!includeArchives) {
                const snapshot = await query.get({ source: 'cache' });
                cached = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
              }
            } catch (_) {
              // Primera visita o persistencia no disponible: se completa desde servidor.
            }
            let serverQuery = query;
            // Un informe con archivos es una conciliacion completa. No puede
            // confiar en una cache IndexedDB que pudo quedar recortada por una
            // version anterior: el delta solo agrega eventos nuevos y nunca
            // recuperaria los documentos historicos ausentes. En este camino
            // se relee el inventario actual acotado y luego se une al archivo.
            const primed = !includeArchives && cached.length > 0 && hasSyncQueryMarker(queryKey);
            let directFrom = serverFrom;
            if (primed) {
              const latest = cached.reduce((value, event) => {
                const received = String(event.received_at_cloud || '');
                return received > value ? received : value;
              }, serverFrom);
              directFrom = latest;
              serverQuery = d.collection('sync_events').where('business_id', '==', businessId);
              if (latest) serverQuery = serverQuery.where('received_at_cloud', '>=', latest);
              if (serverTo) serverQuery = serverQuery.where('received_at_cloud', '<=', serverTo);
              if (serverCanFilterTypes) {
                serverQuery = eventTypeFilter.length === 1
                  ? serverQuery.where('event_type', '==', eventTypeFilter[0])
                  : serverQuery.where('event_type', 'in', eventTypeFilter);
              }
              serverQuery = serverQuery.orderBy('received_at_cloud', 'desc')
                .limit(Math.min(SYNC_EVENT_DELTA_BATCH, maximum));
            }
            let fresh;
            const readPage = (q, key, after = null, filterTypes = true) => {
              if (!canReadDirect()) return readFirestoreQuery(after ? q.startAfter(after) : q, key,
                includeArchives ? {source:'server'} : {});
              const lower = filterTypes ? directFrom : serverFrom;
              const conditions = [['business_id','==',businessId]];
              if (lower) conditions.push(['received_at_cloud','>=',lower]);
              if (serverTo) conditions.push(['received_at_cloud','<=',serverTo]);
              if (filterTypes && serverCanFilterTypes) conditions.push(['event_type',eventTypeFilter.length === 1 ? '==' : 'in',eventTypeFilter.length === 1 ? eventTypeFilter[0] : eventTypeFilter]);
              return readCollectionDirect('sync_events', conditions, [['received_at_cloud','desc']],
                primed && filterTypes ? Math.min(SYNC_EVENT_DELTA_BATCH,maximum) : maximum, after);
            };
            try {
              const snapshot = await readPage(serverQuery, `sync-events|${queryKey}|${primed}`);
              fresh = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
              if (complete) {
                let page = snapshot;
                while (page.docs.length === maximum) {
                  const last = page.docs[page.docs.length - 1];
                  page = await readPage(serverQuery, `sync-events|${queryKey}|after:${last.id}`, last);
                  fresh.push(...page.docs.map(doc => ({ id: doc.id, ...doc.data() })));
                }
              }
              markSyncQueryPrimed(queryKey);
            } catch (error) {
              const code = String(error?.code || '');
              const missingIndex = code === 'failed-precondition'
                || code === 'firestore/failed-precondition'
                || /requires an index|FAILED_PRECONDITION/i.test(String(error?.message || ''));
              if (missingIndex && serverCanFilterTypes) {
                // La optimizacion depende de un indice compuesto. Si aun no
                // esta listo, releer la coleccion completa con el indice base
                // y filtrar despues: mas lento, pero nunca incompleto.
                const fallbackQuery = makeCurrentQuery(false);
                const fallback = await readPage(fallbackQuery, `sync-events|${queryKey}|fallback-unfiltered`, null, false);
                fresh = fallback.docs.map(doc => ({ id: doc.id, ...doc.data() }));
                if (complete) {
                  let page = fallback;
                  while (page.docs.length === maximum) {
                    const last = page.docs[page.docs.length - 1];
                    page = await readPage(fallbackQuery, `sync-events|${queryKey}|fallback-after:${last.id}`, last, false);
                    fresh.push(...page.docs.map(doc => ({ id: doc.id, ...doc.data() })));
                  }
                }
              } else if (includeArchives) throw error;
              else if (!cached.length) throw error;
              else {
                console.warn('getSyncEvents(): se usa cache local por fallo de cuota o red.', error?.message || error);
                fresh = [];
              }
            }
            const merged = new Map();
            cached.forEach(event => merged.set(event.event_id || event.id, event));
            fresh.forEach(event => merged.set(event.event_id || event.id, event));
            const result = [...merged.values()].sort((a, b) => String(b.received_at_cloud || b.created_at_local || '')
              .localeCompare(String(a.received_at_cloud || a.created_at_local || '')));
            return complete ? result : result.slice(0, maximum);
          })()
        };
        syncEventQueryCache.set(queryKey, cachedQuery);
      }
      const currentRequest = observeReadPhase(cachedQuery.promise, 'currentEvents', options.onPhase)
        .then(rows => complete ? rows : rows.slice(0, maximum)).catch(error => {
        if (syncEventQueryCache.get(queryKey) === cachedQuery) syncEventQueryCache.delete(queryKey);
        throw error;
      });
      // Actividad reciente pide solo la coleccion actual. Sin rango no debe
      // descargar el archivo entero; complete sigue exigiendo ambas capas.
      if (options.includeArchives === false && !complete) return currentRequest;
      const recentWindow = from && Number.isFinite(Date.parse(from))
        && Date.parse(from) >= Date.now() - 45 * 24 * 60 * 60 * 1000;
      if (recentWindow && !includeArchives) return currentRequest;
      // El archivo historico son 343 bloques y 77 MB. Bajarlo entero en cada consulta es la
      // causa medida de que Finanzas tarde. Cada bloque guarda el rango de fechas EFECTIVAS
      // que contiene, asi que una consulta con fecha de inicio solo pide los bloques que la
      // tocan: 10 de 343 para una ventana de treinta dias.
      //
      // El rango va en la CLAVE de cache. Sin eso, una consulta de un mes dejaria cacheado un
      // archivo podado y la siguiente consulta de historial completo lo reutilizaria creyendo
      // que lo tiene todo -- movimientos desaparecidos sin ningun error visible.
      const isCancellationOnly = eventTypes.size === 1 && eventTypes.has('VentaCancelada');
      const archiveKey = `${auth?.currentUser?.uid || 'signed-out'}|${businessId}|${from || 'todo'}${isCancellationOnly ? '|cancels' : ''}`;
      let archived = eventArchiveCache.get(archiveKey);
      if (!archived || Date.now() - archived.at > 5 * 60 * 1000) {
        archived = {
          at: Date.now(),
          promise: isCancellationOnly && businessId === 'dcarela'
            ? Promise.resolve(KNOWN_ARCHIVE_CANCELLATIONS)
            : this.getEventArchiveChunks(businessId, from)
                .then(chunks => chunks.flatMap(chunk => Array.isArray(chunk.events) ? chunk.events : []))
        };
        eventArchiveCache.set(archiveKey, archived);
      }
      const archiveRequest = observeReadPhase(archived.promise, 'archivedEvents', options.onPhase).catch(error => {
        if (eventArchiveCache.get(archiveKey) === archived) eventArchiveCache.delete(archiveKey);
        throw error;
      });
      // Both sources are independent. Start the archive while current events
      // are still downloading; require both before publishing any result.
      // Promise.all also handles either rejection immediately, so a failed
      // early archive cannot become an unhandled rejection during a slow page.
      const [current, archiveEvents] = await Promise.all([currentRequest, archiveRequest]);
      const merged = new Map();
      const effectiveTimestamp = event => {
        let payload = event?.payload;
        if (typeof payload === 'string') {
          try { payload = JSON.parse(payload); } catch (_) { payload = {}; }
        }
        payload = payload && typeof payload === 'object' ? payload : {};
        return payload.vendidaEn || payload.vendida_en || payload.fechaEfectiva
          || payload.fecha_efectiva || payload.fecha || event.received_at_cloud
          || event.created_at_local || event.created_at || '';
      };
      const inRequestedRange = event => {
        const value = effectiveTimestamp(event);
        const timestamp = Date.parse(value);
        const fromTimestamp = from ? Date.parse(from) : Number.NEGATIVE_INFINITY;
        const toTimestamp = to ? Date.parse(to) : Number.POSITIVE_INFINITY;
        if (Number.isFinite(timestamp)) return timestamp >= fromTimestamp && timestamp <= toTimestamp;
        const comparable = String(value || '');
        return (!from || comparable >= from) && (!to || comparable <= to);
      };
      const matchesRequestedType = event => !eventTypes.size || eventTypes.has(String(event?.event_type || ''));
      archiveEvents
        .filter(inRequestedRange)
        .filter(matchesRequestedType)
        .forEach(event => merged.set(event.event_id || event.id, event));
      current.filter(inRequestedRange)
        .filter(matchesRequestedType)
        .forEach(event => merged.set(event.event_id || event.id, event));
      const result = [...merged.values()].sort((a, b) => String(b.received_at_cloud || b.created_at_local || '')
        .localeCompare(String(a.received_at_cloud || a.created_at_local || '')));
      return complete ? result : result.slice(0, maximum);
    },

    // El tope se aplica EN EL SERVIDOR. La version anterior descargaba la
    // coleccion completa y recortaba en el navegador: cada carga del panel
    // facturaba una lectura por venta historica y agotaba la cuota diaria de
    // Firestore, dejando el panel inaccesible desde el telefono.
    // Requiere el indice compuesto business_id + created_at (firestore.indexes.json).
    async getSales(businessId = 'dcarela', limit = 100) {
      const maximum = Math.max(1, Math.min(SALES_MAX_BATCH, Number(limit) || 100));
      const rows = await this.getLimitedCollection('sales', businessId, 'created_at', maximum);
      return rows.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    },

    // Mismo problema y misma correccion; indice business_id + opened_at.
    async getCashShifts(businessId = 'dcarela', limit = 50) {
      const maximum = Math.max(1, Math.min(SALES_MAX_BATCH, Number(limit) || 50));
      const rows = await this.getLimitedCollection('cash_shifts', businessId, 'opened_at', maximum);
      return rows.sort((a, b) => String(b.opened_at || '').localeCompare(String(a.opened_at || '')));
    },

    async getFinanceAccounts(businessId = 'dcarela') {
      const rows = await this.getCollection('fin_accounts', [['business_id', '==', businessId]]);
      const core = window.DcarelaFinanceCore;
      return rows.map(a => (a.moneda && core?.accountCurrency(a) === 'DOP' ? { ...a, moneda: 'DOP' } : a));
    },

    async getFinanceCategories(businessId = 'dcarela') {
      return this.getCollection('fin_categories', [['business_id', '==', businessId]]);
    },

    async getFinanceCards(businessId = 'dcarela') {
      return this.getCollection('fin_cards', [['business_id', '==', businessId]]);
    },

    async getFinanceBudgets(businessId = 'dcarela') {
      return this.getCollection('fin_budgets', [['business_id', '==', businessId]]);
    },

    async getFinancePreferences(businessId = 'dcarela') {
      return this.getDocument('fin_preferences', businessId);
    },

    async getFinanceCurrencies(businessId = 'dcarela') {
      return this.getCollection('fin_currencies', [['business_id', '==', businessId]]);
    },

    async getFinanceCommitments(businessId = 'dcarela') {
      return this.getCollection('fin_commitments', [['business_id', '==', businessId]]);
    },

    async getFinanceCommitmentPayments(businessId = 'dcarela') {
      return this.getCollection('fin_commitment_payments', [['business_id', '==', businessId]]);
    },

    async getFinancePendingTransfers(businessId = 'dcarela') {
      return this.getCollection('fin_pending_transfers', [['business_id', '==', businessId]]);
    },

    async getFinanceLedgerMovements(businessId = 'dcarela', options = {}) {
      const from = options.from ? String(options.from) : '';
      const to = options.to ? String(options.to) : '';
      const fromTime = from ? Date.parse(from) : -Infinity;
      const toTime = to ? Date.parse(to) : Infinity;
      if (Number.isNaN(fromTime) || Number.isNaN(toTime) || fromTime > toTime) throw new Error('Rango contable invalido.');
      const [events, documents] = await Promise.all([this.getSyncEvents(businessId, {
        from, to, limit: SYNC_EVENT_MAX_BATCH, includeArchives: true,
        eventTypes: ['LedgerMovimientoRegistrado', ...window.DcarelaFinanceCore.OPERATION_EVENT_TYPES]
      }), this.getCollection('fin_movements', [['business_id', '==', businessId]])]);
      const merged = new Map();
      events.filter(event => event.event_type === 'LedgerMovimientoRegistrado')
        .sort((a, b) => String(a.created_at_local || '').localeCompare(String(b.created_at_local || '')))
        .map(event => financeMovementFromLedgerEvent(event, businessId))
        .filter(item => {
          const instant = Date.parse(item.source_timestamp || `${item.fecha}T00:00:00-04:00`);
          return Number.isFinite(instant) && instant >= fromTime && instant <= toTime;
        }).forEach(item => merged.set(financeMovementKey(item), item));
      documents.forEach(item => {
        const key = financeMovementKey(item), event = merged.get(key);
        // A late materialized document must not resurrect an older state over
        // a newer immutable cancellation/edit. Preserve extra document fields.
        const eventTime = Date.parse(event?.updated_at || '');
        const documentTime = Date.parse(item.updated_at || item.created_at || '');
        merged.set(key, event && Number.isFinite(documentTime) && eventTime > documentTime
          ? {...item,...event} : {...event,...item});
      });
      const ledger = [...merged.values()];
      return [...ledger, ...window.DcarelaFinanceCore.projectOperationsAsMovements(
        events, options.accounts || [], ledger, options)];
    },

    async getFinanceAccountState(businessId = 'dcarela', accounts = null) {
      const core = window.DcarelaFinanceCore;
      accounts = accounts || await this.getFinanceAccounts(businessId);
      const movements = await this.getFinanceJournal(businessId, { accounts });
      return { accounts, movements, balances: accounts.map(a => ({id:a.id, balance:core.effectiveAccountBalance(a, movements)})) };
    },

    async getFinanceJournal(businessId = 'dcarela', options = {}) {
      const core = window.DcarelaFinanceCore;
      const from = options.from || '', to = options.to || '';
      const historyFrom = options.historyFrom || '';
      if (historyFrom && !Number.isFinite(Date.parse(historyFrom))) throw new Error('Inicio del historial invalido.');
      if ((from && !Number.isFinite(Date.parse(from))) || (to && !Number.isFinite(Date.parse(to)))
        || (from && to && from > to)) throw new Error('Rango contable invalido.');
      // Las cuentas van primero porque de ellas sale hasta donde hay que mirar atras.
      const accounts = options.accounts || await this.getFinanceAccounts(businessId);
      // Finanzas pedia SIEMPRE el historial completo --los 343 bloques del archivo, 77 MB-- y
      // aplicaba el rango despues, aqui en el navegador. Por eso la pantalla seguia tardando
      // aunque se estuviera mirando un solo mes.
      //
      // Se puede pedir menos sin perder un centavo: todo lo anterior a una conciliacion YA esta
      // dentro de reconciled_balance_centavos, asi que ningun evento previo al corte mas
      // antiguo cambia un saldo. Se pide desde el MENOR de dos: ese corte y el inicio del rango
      // que se esta mirando, para no quedarse corto en ninguno de los dos sentidos.
      //
      // El motor también usa la fecha de creación para cuentas sin conciliación.
      // Una cuenta nueva no necesita eventos anteriores a su existencia. Si falta
      // también esa fecha, se conserva la lectura completa.
      const cortes = accounts.map(item => item?.reconciled_at || item?.reconciledAt || item?.created_at || item?.createdAt || '')
        .map(fecha => Number.isFinite(Date.parse(fecha)) ? fecha : '');
      const desde = cortes.length && cortes.every(Boolean)
        ? [historyFrom, from, ...cortes].filter(Boolean).sort()[0]
        : '';
      const journalEventTypes = [...new Set(['VentaCobrada', 'VentaCancelada', 'CajaCerrada',
        'LedgerMovimientoRegistrado', ...core.OPERATION_EVENT_TYPES])];
      const [preferences, events, documents] = await Promise.all([
        options.preferences || this.getFinancePreferences(businessId),
        this.getSyncEvents(businessId, { complete: true, includeArchives: true, limit: SYNC_EVENT_MAX_BATCH,
          from: desde, eventTypes: journalEventTypes, onPhase: options.onPhase }),
        observeReadPhase(this.getCollection('fin_movements', [['business_id', '==', businessId]]), 'movements', options.onPhase)
      ]);
      const transferAccountId = preferences?.cuenta_ingreso_default_id || null;
      const merged = new Map();
      events.filter(event => event.event_type === 'LedgerMovimientoRegistrado')
        .sort((a,b) => String(a.created_at_local || a.received_at_cloud || '').localeCompare(String(b.created_at_local || b.received_at_cloud || '')))
        .map(event => financeMovementFromLedgerEvent(event, businessId))
        .forEach(item => merged.set(financeMovementKey(item), item));
      documents.forEach(item => merged.set(financeMovementKey(item), item));
      const ledger = [...merged.values()];
      const cancellations = events.filter(event => event.event_type === 'VentaCancelada');
      const isCancelled = core.cancelledSaleMatcher(cancellations);
      const sales = core.deduplicateSales(events.filter(e => e.event_type === 'VentaCobrada' && !isCancelled(e)));
      const rows = core.uniqueFinanceMovements([...ledger,
        ...core.projectOperationsAsMovements(events, accounts, ledger, { businessId, transferAccountId }),
        ...core.projectSalePaymentsAsMovements(sales, accounts, {businessId,transferAccountId})
      ]).filter(row => (!from || core.businessDay(row.fecha) >= core.businessDay(from))
        && (!to || core.businessDay(row.fecha) <= core.businessDay(to)));
      Object.defineProperty(rows, 'sales', { value: sales.filter(event => {
        const day = core.eventDay(event);
        return (!from || day >= core.businessDay(from)) && (!to || day <= core.businessDay(to));
      }), enumerable: false });
      Object.defineProperty(rows, 'saleEvents', { value: events.filter(e => e.event_type === 'VentaCobrada'), enumerable: false });
      Object.defineProperty(rows, 'closingEvents', { value: events.filter(e => e.event_type === 'CajaCerrada'), enumerable: false });
      return rows;
    },

    async getFinanceMovements(businessId = 'dcarela', month = null) {
      const ledgerRequest = month ? (() => {
        const [year, monthNumber] = String(month).split('-').map(Number);
        const from = new Date(year, monthNumber - 1, 1, 0, 0, 0, 0).toISOString();
        const to = new Date(year, monthNumber, 1, 0, 0, 0, 0).toISOString();
        return this.getSyncEvents(businessId, { from, to, limit: SYNC_EVENT_MAX_BATCH,
          includeArchives: true, eventTypes: ['LedgerMovimientoRegistrado'] })
          .then(events => events.filter(event => event.event_type === 'LedgerMovimientoRegistrado'));
      })() : this.getCollection('sync_events', [
        ['business_id', '==', businessId],
        ['event_type', '==', 'LedgerMovimientoRegistrado']
      ]);
      const [financeResult, ledgerResult] = await Promise.allSettled([
        this.getCollection('fin_movements', [['business_id', '==', businessId]]),
        ledgerRequest
      ]);
      const rows = financeResult.status === 'fulfilled' ? financeResult.value : [];
      const ledgerRows = ledgerResult.status === 'fulfilled'
        ? ledgerResult.value.sort((a, b) => String(a.created_at_local || '').localeCompare(String(b.created_at_local || '')))
          .map(event => financeMovementFromLedgerEvent(event, businessId)) : [];
      const merged = new Map();
      // La proyeccion materializada conserva los campos completos del panel;
      // el evento cubre movimientos que solo existen en el POS Windows.
      [...ledgerRows, ...rows].forEach(item => merged.set(financeMovementKey(item), item));
      const filtered = month ? [...merged.values()].filter(item => String(item.fecha || '').startsWith(`${month}-`)) : [...merged.values()];
      if (financeResult.status === 'rejected' && ledgerResult.status === 'rejected') {
        throw financeResult.reason;
      }
      if (financeResult.status === 'rejected' || ledgerResult.status === 'rejected') {
        Object.defineProperty(filtered, 'partial_error', {
          value: financeResult.status === 'rejected'
            ? 'La fuente financiera web no estuvo disponible en Firebase; el resultado es parcial.'
            : 'La fuente del ledger Windows no estuvo disponible en Firebase; el resultado es parcial.',
          enumerable: false
        });
      }
      return filtered.sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')));
    },

    /**
     * Caja web transaccional sobre Firestore. Las reglas remotas vuelven a
     * comprobar membresia y rol; el cliente no obtiene privilegios por ocultar
     * o habilitar botones. Cada operacion genera un sync_event idempotente que
     * la caja Windows puede aplicar sin perder el historial.
     */
    async webSaleAction(action, businessId, role, data = {}, requestId = null) {
      const ctx = await firebaseContext(businessId, role);
      const permissions = permissionsForRole(ctx.role);
      if (action === 'status') {
        const shift = await openWebShift(ctx);
        return {
          ok: true, role: ctx.role, permissions, shift,
          summary: webShiftSummary(shift),
          capabilities: [...WEB_SALE_CAPABILITIES],
          device_id: `web-${ctx.user.uid}`,
        };
      }
      if (!permissions.canUse) throw new Error('Tu cuenta no tiene permiso para usar la Caja virtual.');
      const id = text(requestId, 80) || uuid();
      const eventRef = ctx.d.collection('sync_events').doc(id);
      const replayType = {'shift.open':'CajaAbierta','shift.close':'CajaCerrada','cash.move':data.tipo === 'salida' ? 'SalidaEfectivo' : 'EntradaEfectivo'}[action];
      if (replayType) {
        const prior = await optionalBusinessDocument(ctx, 'sync_events', id);
        if (prior.exists) {
          const row = prior.data();
          if (row.event_type !== replayType || row.created_by_uid !== ctx.user.uid) throw new Error('El identificador pertenece a otra operacion.');
          if (action === 'shift.open') {
            const opened = await optionalBusinessDocument(ctx, 'cash_shifts', row.payload.turnoId);
            if (!opened.exists) throw new Error('El turno registrado requiere revision.');
            return {ok:true, shift:{id:opened.id,...opened.data()}, deduplicated:true};
          }
          return {ok:true, [action === 'shift.close' ? 'summary' : 'movement']:row.payload, deduplicated:true};
        }
      }

      if (action === 'shift.open') {
        const current = await openWebShift(ctx);
        if (current) return { ok: true, shift: current, deduplicated: true };
        const openedAt = nowIso();
        const openingCount = Array.isArray(data.conteoDenominaciones) ? data.conteoDenominaciones : null;
        if (ctx.businessId === 'plaza-artesanal' && !openingCount) throw new Error('Cuenta el fondo inicial por billetes y monedas.');
        if (openingCount && window.DcarelaVirtualCash.countCash(openingCount) !== Number(data.montoAperturaCentavos || 0)) throw new Error('El fondo inicial no coincide con el conteo.');
        const shiftId = uuid();
        const shift = {
          id: shiftId, business_id: ctx.businessId, status: 'open',
          cajaId: `web-${ctx.user.uid}`, cajaNombre: 'Caja web',
          opened_by_uid: ctx.user.uid, opened_by_email: ctx.user.email || '',
          montoAperturaCentavos: integer(data.montoAperturaCentavos || 0, 'monto de apertura', 0),
          conteoDenominaciones: openingCount || [],
          saleCount: 0, grossSalesCentavos: 0, cashSalesCentavos: 0,
          customerCashPaymentsCentavos: 0, entriesCentavos: 0,
          previousSalesCashEntriesCentavos: 0, pettyCashEntriesCentavos: 0, customerDepositsCentavos: 0,
          exitsCentavos: 0, cashRefundsCentavos: 0,
          abiertoEn: openedAt, opened_at: openedAt, updated_at: openedAt
        };
        const payload = {
          turnoId: shiftId, cajaId: shift.cajaId, cajaNombre: shift.cajaNombre,
          montoAperturaCentavos: shift.montoAperturaCentavos, abiertoEn: openedAt,
          conteoDenominaciones: shift.conteoDenominaciones,
          usuarioId: ctx.user.uid, usuarioNombre: ctx.user.email || 'Caja web Firebase'
        };
        await eventTransaction(ctx, id, 'CajaAbierta', async transaction => {
          transaction.set(ctx.d.collection('cash_shifts').doc(shiftId), shift);
          transaction.set(eventRef, eventDocument(ctx, id, 'CajaAbierta', 'turnos', shiftId, payload, openedAt));
        });
        return { ok: true, shift };
      }

      if (action === 'sale.create') return createFirebaseSale(ctx, data, id);

      // Solo los movimientos de efectivo y el cierre pertenecen al turno que
      // esta abierto ahora. Una anulacion administrativa pertenece a la venta
      // original y debe poder ejecutarse aunque ese turno ya haya cerrado o la
      // venta provenga de una caja Windows.
      const requiresOpenShift = action === 'cash.move' || action === 'shift.close';
      let shift = null;
      if (requiresOpenShift) {
        if (data.turnoId) {
          const rows = await DcarelaFirebase.getCashShifts(ctx.businessId, 250);
          shift = rows.find(item => item.id === data.turnoId && item.status === 'open') || null;
        }
        if (!shift) {
          shift = await openWebShift(ctx);
        }
        if (!shift && ['owner', 'admin'].includes(ctx.role)) {
          const rows = await DcarelaFirebase.getCashShifts(ctx.businessId, 250);
          shift = rows.find(item => item.status === 'open') || null;
        }
      }
      if (requiresOpenShift && !shift) throw new Error('No hay un turno web abierto.');

      if (action === 'cash.move') {
        const type = data.tipo === 'salida' ? 'SalidaEfectivo' : 'EntradaEfectivo';
        const amount = integer(data.montoCentavos, 'monto', 1);
        const entryOrigin = type === 'EntradaEfectivo'
          ? text(data.origenEntrada, 80) || 'traslado_ventas_anteriores'
          : null;
        if (entryOrigin && !['traslado_ventas_anteriores', 'caja_chica', 'dinero_cliente'].includes(entryOrigin))
          throw new Error('Selecciona un tipo de entrada valido.');
        const customerId = type === 'EntradaEfectivo' && entryOrigin === 'dinero_cliente'
          ? text(data.clienteId, 160) : null;
        const customerName = customerId ? text(data.clienteNombre, 240) : null;
        if (entryOrigin === 'dinero_cliente' && !customerId)
          throw new Error('Selecciona el cliente que dejo el dinero.');
        const createdAt = nowIso();
        const movementId = uuid();
        const payload = {
          movimientoId: movementId, turnoId: shift.id, montoCentavos: amount,
          motivo: text(data.motivo, 500) || (type === 'SalidaEfectivo' ? 'Salida desde caja web' : 'Entrada desde caja web'),
          origenEntrada: entryOrigin, clienteId: customerId, clienteNombre: customerName,
          fecha: createdAt, usuarioId: ctx.user.uid, usuarioNombre: ctx.user.email || 'Caja web Firebase'
        };
        const accountsSnapshot = await ctx.d.collection('fin_accounts')
          .where('business_id', '==', ctx.businessId).get();
        const cashAccounts = accountsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        // La Caja trabaja en pesos: una cuenta en dólares no recibe sus entradas ni salidas.
        const enPesos = account => account.tipo === 'efectivo' && window.DcarelaFinanceCore.accountCurrency(account) === 'DOP';
        const cashAccount = cashAccounts.find(account => enPesos(account) && account.ligada_ventas)
          || cashAccounts.find(enPesos);
        if (!cashAccount) throw new Error('Configura una cuenta financiera de tipo Efectivo antes de registrar entradas o salidas de caja.');
        payload.cuentaId = cashAccount.id;
        await eventTransaction(ctx, id, type, async transaction => {
          const shiftDoc = await transaction.get(ctx.d.collection('cash_shifts').doc(shift.id));
          if (!shiftDoc.exists || shiftDoc.data().business_id !== ctx.businessId) throw new Error('El turno de caja no existe.');
          if (shiftDoc.data().status !== 'open') throw new Error('El turno ya esta cerrado.');
          // El diario proyecta este evento una sola vez para admin y cajero.
          // Un traslado interno cambia la gaveta, no el efectivo del negocio.
          transaction.set(eventRef, eventDocument(ctx, id, type, 'movimientos_caja', movementId, payload, createdAt));
          transaction.update(ctx.d.collection('cash_shifts').doc(shift.id), {
            [type === 'SalidaEfectivo' ? 'exitsCentavos' : 'entriesCentavos']:
              firebase.firestore.FieldValue.increment(amount),
            ...(type === 'EntradaEfectivo' ? {
              [entryOrigin === 'dinero_cliente'
                ? 'customerDepositsCentavos'
                : entryOrigin === 'caja_chica'
                  ? 'pettyCashEntriesCentavos'
                  : 'previousSalesCashEntriesCentavos']:
                firebase.firestore.FieldValue.increment(amount),
            } : {}),
            updated_at: createdAt,
          });
        });
        return { ok: true, movement: payload };
      }

      if (action === 'shift.close') {
        if (ctx.businessId === 'plaza-artesanal' && !Array.isArray(data.conteoDenominaciones)) throw new Error('Cuenta los billetes y monedas antes de cerrar.');
        if (Array.isArray(data.conteoDenominaciones) && window.DcarelaVirtualCash.countCash(data.conteoDenominaciones) !== Number(data.efectivoContadoCentavos)) throw new Error('El efectivo contado no coincide con las denominaciones.');
        const events = await this.getSyncEvents(ctx.businessId, {
          from: shift.abiertoEn || shift.opened_at,
          to: nowIso(),
          complete: true,
        });
        const shiftEvents = events.filter(item => item.payload?.turnoId === shift.id);
        const sales = shiftEvents.filter(item => item.event_type === 'VentaCobrada');
        const cancelled = new Set(shiftEvents.filter(item => item.event_type === 'VentaCancelada')
          .map(item => item.payload?.ventaId).filter(Boolean));
        const cash = sales.filter(item => !cancelled.has(item.payload?.ventaId)).reduce((sum, item) => {
          return sum + (item.payload?.pagos || []).filter(payment => payment.metodo === 'efectivo')
            .reduce((part, payment) => part + Number(payment.montoCentavos || 0), 0);
        }, 0);
        const tips = sales.filter(item => !cancelled.has(item.payload?.ventaId))
          .reduce((sum, item) => sum + Number(item.payload?.propinaCentavos || 0), 0);
        const entries = shiftEvents.filter(item => item.event_type === 'EntradaEfectivo')
          .reduce((sum, item) => sum + Number(item.payload?.montoCentavos || 0), 0);
        const exits = shiftEvents.filter(item => item.event_type === 'SalidaEfectivo')
          .reduce((sum, item) => sum + Number(item.payload?.montoCentavos || 0), 0);
        const amountOf = item => Number(item.payload?.montoCentavos ?? item.payload?.monto_centavos ?? item.payload?.totalCentavos ?? 0);
        const customerPayments = shiftEvents.filter(item => ['AbonoClienteRegistrado', 'AbonoClienteDevuelto'].includes(item.event_type)
          && String(item.payload?.metodo || item.payload?.metodoPago || item.payload?.metodo_pago || '').toLowerCase() === 'efectivo').reduce((sum,item) => sum + (item.event_type === 'AbonoClienteDevuelto' ? -1 : 1) * amountOf(item),0);
        const refunds = shiftEvents.filter(item => item.event_type === 'DevolucionRegistrada'
          && String(item.payload?.metodoReembolso || item.payload?.metodo || '').toLowerCase() === 'efectivo').reduce((sum,item) => sum+amountOf(item),0);
        const expected = Number(shift.montoAperturaCentavos || 0) + cash + tips + customerPayments + entries - exits - refunds;
        const counted = integer(data.efectivoContadoCentavos, 'efectivo contado', 0);
        if(ctx.businessId==='plaza-artesanal' && counted!==expected && !text(data.nota,1000)) throw new Error('Documenta el motivo de la diferencia antes de cerrar.');
        const closedAt = nowIso();
        const payload = {
          turnoId: shift.id, cajaId: shift.cajaId, cajaNombre: shift.cajaNombre,
          montoAperturaCentavos: Number(shift.montoAperturaCentavos || 0),
          ventasEfectivoCentavos: cash, propinasCentavos: tips,
          abonosEfectivoCentavos: customerPayments, abonosClientesCentavos: customerPayments, devolucionesCentavos: refunds,
          entradasCentavos: entries, salidasCentavos: exits,
          efectivoEsperadoCentavos: expected, efectivoContadoCentavos: counted,
          efectivoAEntregarCentavos: Math.max(0, counted - Number(shift.montoAperturaCentavos || 0)),
          diferenciaCentavos: counted - expected,
          conteoDenominaciones: Array.isArray(data.conteoDenominaciones) ? data.conteoDenominaciones : [],
          nota: text(data.nota, 1000) || null, abiertoEn: shift.abiertoEn || shift.opened_at,
          cerradoEn: closedAt, usuarioId: ctx.user.uid, usuarioNombre: ctx.user.email || 'Caja web Firebase'
        };
        const isOwnerOrAdmin = ['owner', 'admin'].includes(String(ctx.role || '').toLowerCase());
        await eventTransaction(ctx, id, 'CajaCerrada', async transaction => {
          const latest = await transaction.get(ctx.d.collection('cash_shifts').doc(shift.id));
          if(!latest.exists || latest.data().business_id!==ctx.businessId || latest.data().status!=='open') throw new Error('El turno ya esta cerrado o no pertenece al negocio.');
          if(latest.data().opened_by_uid!==ctx.user.uid && !isOwnerOrAdmin) throw new Error('El turno pertenece a otro usuario y solo un administrador puede cerrarlo.');
          // Reject a stale close instead of hiding a sale/movement that arrived
          // while the full journal was being read. Retrying recalculates it.
          const closingFields = ['updated_at','saleCount','cashSalesCentavos','entriesCentavos','exitsCentavos','customerCashPaymentsCentavos','cashRefundsCentavos'];
          if (closingFields.some(field => latest.data()[field] !== shift[field])) throw new Error('La caja recibio movimientos mientras se preparaba el cierre. Actualiza y vuelve a contar antes de cerrar.');
          transaction.update(ctx.d.collection('cash_shifts').doc(shift.id), {
            status: 'closed', cerradoEn: closedAt, closed_at: closedAt,
            efectivoEsperadoCentavos: payload.efectivoEsperadoCentavos, efectivoContadoCentavos: counted,
            diferenciaCentavos: payload.diferenciaCentavos, updated_at: closedAt,
            conteoDenominaciones:payload.conteoDenominaciones
          });
          transaction.set(eventRef, eventDocument(ctx, id, 'CajaCerrada', 'turnos', shift.id, payload, closedAt));
        });
        return { ok: true, summary: payload };
      }

      if (action === 'sale.cancel') {
        if (!permissions.canCancelSale) throw new Error('Tu cuenta no puede anular ventas.');
        const saleId = text(data.ventaId, 160);
        const reason = text(data.motivo, 500);
        if (!saleId || !reason) throw new Error('La venta y el motivo de anulacion son obligatorios.');
        const saleRef = ctx.d.collection('sales').doc(saleId);
        const sourceEventId = text(data.sourceEventId, 160);
        const sourceEventRef = sourceEventId ? ctx.d.collection('sync_events').doc(sourceEventId) : null;
        // Los eventos que nacen en Windows no tienen un documento espejo en
        // sales/. Leer ese documento inexistente hace que Firestore rechace la
        // operacion antes de evaluar la creacion de VentaCancelada. El evento
        // VentaCobrada es inmutable y contiene todo lo necesario para validar
        // y construir la anulacion sin ampliar las reglas de seguridad.
        const sourceEventDoc = sourceEventRef ? await sourceEventRef.get() : null;
        let sourceSale = null;
        let sourceIsWebSale = false;
        if (sourceEventRef) {
          if (!sourceEventDoc?.exists) throw new Error('No se encontro el evento original de la venta. Recarga Ventas e intenta nuevamente.');
          const source = sourceEventDoc.data();
          if (source.business_id !== ctx.businessId || source.event_type !== 'VentaCobrada'
            || String(source.entity_id || source.payload?.ventaId || '') !== saleId) {
            throw new Error('El evento original no corresponde a esta venta.');
          }
          sourceSale = source.payload || {};
          sourceIsWebSale = source.source === 'caja_web_firebase'
            || String(source.device_id || '').startsWith('web-');
        }
        const createdAt = nowIso();
        let deduplicated = false;
        try {
          await ctx.d.runTransaction(async transaction => {
          // Solo las ventas creadas por la Caja web tienen proyeccion sales/.
          // Para ventas Windows omitimos por completo esa lectura inexistente.
          const shouldReadSaleDocument = !sourceEventRef || sourceIsWebSale;
          const saleDoc = shouldReadSaleDocument ? await transaction.get(saleRef) : null;
          let sale = null;
          let materializedWebSale = false;
          if (saleDoc?.exists) {
            if (saleDoc.data().business_id !== ctx.businessId) throw new Error('La venta no existe en esta sucursal.');
            sale = saleDoc.data();
            materializedWebSale = true;
          } else if (sourceIsWebSale) {
            throw new Error('La venta web no tiene su proyeccion materializada. Recarga Ventas e intenta nuevamente.');
          } else if (sourceSale) {
            sale = sourceSale;
          }
          if (!sale) throw new Error('No se encontro la venta sincronizada. Recarga Ventas e intenta nuevamente.');
          if (sale.status === 'cancelled') throw new Error('La venta ya esta anulada.');
          // Solo una venta creada en la Caja web altero directamente estas
          // proyecciones Firestore. Las ventas Windows se revierten en cada
          // terminal al aplicar el evento VentaCancelada, sin inflar stock o
          // reducir credito dos veces en la nube.
          const inventoryLines = (materializedWebSale ? sale.inventoryConsumption || sale.lineas || [] : []).filter(line => line.usaInventario
            && !String(line.productoId || '').startsWith('comun-'));
          const productRefs = inventoryLines.map(line => ctx.d.collection('products').doc(line.productoId));
          const credit = (materializedWebSale ? sale.pagos || [] : []).filter(item => item.metodo === 'credito')
            .reduce((sum, item) => sum + Number(item.montoCentavos || 0), 0);
          const clientRef = credit && sale.clienteId ? ctx.d.collection('clients').doc(sale.clienteId) : null;
          const saleShiftRef = materializedWebSale && sale.turnoId
            ? ctx.d.collection('cash_shifts').doc(sale.turnoId)
            : null;
          const saleSettlementRows = materializedWebSale && sale.finance_materialized === true
            ? (sale.pagos || []).map((payment, index) => ({ payment, index }))
              .filter(({ payment }) => payment.metodo !== 'credito' && payment.cuentaFinancieraId)
            : [];
          const saleMovementRefs = saleSettlementRows.map(({ index }) =>
            ctx.d.collection('fin_movements').doc(`sale-${saleId}-${index}`));
          const saleAccountIds = [...new Set(saleSettlementRows.map(({ payment }) => payment.cuentaFinancieraId))];
          const saleAccountRefs = saleAccountIds.map(accountId => ctx.d.collection('fin_accounts').doc(accountId));
          // Firestore exige completar todas las lecturas antes de la primera
          // escritura dentro de una transaccion. Esto evita anulaciones
          // parciales cuando la venta mezcla inventario y credito.
          const [productDocs, clientDoc, saleShiftDoc, saleMovementDocs, saleAccountDocs] = await Promise.all([
            Promise.all(productRefs.map(ref => transaction.get(ref))),
            clientRef ? transaction.get(clientRef) : Promise.resolve(null),
            saleShiftRef ? transaction.get(saleShiftRef) : Promise.resolve(null),
            Promise.all(saleMovementRefs.map(ref => transaction.get(ref))),
            Promise.all(saleAccountRefs.map(ref => transaction.get(ref))),
          ]);
          // Si ya abonó parte de esta venta, anularla borraría deuda de otras: primero se devuelve el abono.
          if (clientRef && clientDoc?.exists && Number(clientDoc.data().saldoCentavos || 0) < credit) {
            throw new Error('El cliente ya abonó a esta venta. Devuelve primero el abono y vuelve a anular.');
          }
          productDocs.forEach((productDoc, index) => {
            if (!productDoc.exists) return;
            transaction.update(productRefs[index], {
              stock: Number(productDoc.data().stock || 0) + Number(inventoryLines[index].cantidad || 0), updated_at: createdAt
            });
          });
          if (clientRef && clientDoc?.exists) {
            transaction.update(clientRef, {
              saldoCentavos: Math.max(0, Number(clientDoc.data().saldoCentavos || 0) - credit), updated_at: createdAt
            });
          }
          const saleAccountById = new Map(saleAccountDocs.map((doc, index) => [saleAccountIds[index], doc]));
          saleAccountById.forEach((account, accountId) => {
            if (!account.exists || account.data().business_id !== ctx.businessId) throw new Error(`La cuenta ${accountId} no existe en esta sucursal.`);
          });
          const saleReversals = new Map();
          saleSettlementRows.forEach(({ payment, index }) => {
            const movement = saleMovementDocs[saleSettlementRows.findIndex(row => row.index === index)];
            if (!movement?.exists || movement.data().estado === 'anulado') return;
            saleReversals.set(payment.cuentaFinancieraId,
              (saleReversals.get(payment.cuentaFinancieraId) || 0) + Number(payment.montoCentavos || 0));
            transaction.update(saleMovementRefs[saleSettlementRows.findIndex(row => row.index === index)], {
              estado: 'anulado', motivo_anulacion: reason, updated_at: createdAt,
            });
            const ledgerEventId = `ledger-sale-cancel-${id}-${index}`;
            transaction.set(ctx.d.collection('sync_events').doc(ledgerEventId), eventDocument(ctx, ledgerEventId,
              'LedgerMovimientoRegistrado', 'fin_movements', `sale-${saleId}-${index}`,
              financeLedgerPayload({ ...movement.data(), id: `sale-${saleId}-${index}`,
                estado: 'anulado', sync_event_id: ledgerEventId }, saleAccountById.get(payment.cuentaFinancieraId).data()), createdAt));
          });
          saleReversals.forEach((amount, accountId) => {
            const account = saleAccountById.get(accountId).data();
            const current = Number(account.saldo_actual_centavos ?? account.saldo_inicial_centavos ?? 0);
            transaction.update(saleAccountRefs[saleAccountIds.indexOf(accountId)], {
              saldo_actual_centavos: current - amount, updated_at: createdAt,
            });
          });
          const payload = {
            ventaId: saleId, folio: sale.folio, motivo: reason, anuladaEn: createdAt,
            turnoId: sale.turnoId || null, cajeroNombre: sale.cajeroNombre || sale.usuarioNombre || null,
            totalCobradoCentavos: Number(sale.totalCobradoCentavos || 0),
            vendidaEn: sale.vendidaEn || sale.created_at || null,
            sourceEventId: sourceEventId || null,
            usuarioId: ctx.user.uid, usuarioNombre: ctx.user.email || 'Caja web Firebase'
          };
          if (materializedWebSale) {
            transaction.update(saleRef, { status: 'cancelled', cancel_reason: reason, cancelled_at: createdAt, updated_at: createdAt });
          }
          // Un turno cerrado conserva intacto su arqueo historico. Si la venta
          // era del turno web actualmente abierto por este mismo usuario,
          // mantenemos tambien sus acumulados en vivo.
          if (saleShiftRef && saleShiftDoc?.exists
            && saleShiftDoc.data().status === 'open'
            && saleShiftDoc.data().opened_by_uid === ctx.user.uid) {
            transaction.update(saleShiftRef, {
              saleCount: firebase.firestore.FieldValue.increment(-1),
              grossSalesCentavos: firebase.firestore.FieldValue.increment(-Number(sale.totalCobradoCentavos || 0)),
              cashSalesCentavos: firebase.firestore.FieldValue.increment(-Number((sale.pagos || [])
                .filter(item => item.metodo === 'efectivo')
                .reduce((sum, item) => sum + Number(item.montoCentavos || 0), 0))),
              updated_at: createdAt,
            });
          }
          transaction.set(eventRef, eventDocument(ctx, id, 'VentaCancelada', 'ventas', saleId, payload, createdAt));
          });
        } catch (error) {
          // transaction.set preserva la idempotencia sin leer previamente
          // un eventRef inexistente (lectura que las reglas deben denegar). Si
          // el mismo request_id ya fue confirmado, solo ese evento exacto se
          // acepta como reintento exitoso.
          let previous = null;
          try { previous = await eventRef.get(); } catch { /* conserva el error original */ }
          const row = previous?.exists ? previous.data() : null;
          if (row?.business_id === ctx.businessId && row.event_type === 'VentaCancelada'
            && String(row.entity_id || row.payload?.ventaId || '') === saleId
            && row.created_by_uid === ctx.user.uid) {
            deduplicated = true;
          } else {
            throw error;
          }
        }
        return { ok: true, deduplicated, message: 'Venta anulada y enviada a sincronizacion.' };
      }

      throw new Error(`Operacion de Caja virtual no admitida: ${action}.`);
    },

    async adminAction(action, businessId, role, entityId = null, data = {}) {
      const ctx = await firebaseContext(businessId, role);
      const result = await firebaseAdminAction(ctx, action, entityId, data);
      syncEventQueryCache.clear();
      return result;
    },

    invalidateReadCache() {
      syncEventQueryCache.clear();
      eventArchiveCache.clear();
    },

    async assistantRequest(body = {}) {
      const user = auth?.currentUser;
      if (!user) throw new Error('La sesion Firebase vencio. Inicia sesion nuevamente.');
      const response = await fetch(window.DCARELA_NUBE_URL ? String(window.DCARELA_NUBE_URL).replace(/\/$/, '') + '/functions/crmApi' : 'https://crmapi-o2uqjp6fra-uc.a.run.app', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${await user.getIdToken()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });
      const result = await response.json().catch(() => ({}));
      // «¿Es el mismo gasto?» llega como 200 con ok:false y solo a quien avisó que sabe contestarlo.
      const esDuda = response.ok && body.action === 'pwaFinanceRegister' && body.admiteDudas === true && Array.isArray(result.duda?.candidatos) && result.duda.candidatos.length > 0;
      if (!esDuda && (!response.ok || result.ok === false)) {
        // La entrada responde este identificador para lo que aún no acepta: no se muestra tal cual.
        const migrating = result.error === 'migration_in_progress';
        const error = new Error(migrating ? 'Todavía no disponible durante la migración.'
          : result.error || `Google IA no respondio (HTTP ${response.status}).`);
        error.status = response.status;
        error.code = result.code || (migrating ? result.error : '');
        error.detail = result.detail || null;
        throw error;
      }
      if (body.action === 'pwaFinanceInbox') {
        const inboxFromCopy = response.headers.get('X-Dcarela-Source') === 'finance-copy';
        const stamp = inboxFromCopy ? response.headers.get('X-Dcarela-Copy-At') : null;
        return { ...result, inboxFromCopy, inboxCopyAt: stamp && Number.isFinite(Date.parse(stamp)) ? stamp : null };
      }
      return result;
    }
  };

  window.DcarelaFirebase = DcarelaFirebase;
  window.dcInitFirebase = initFirebase;
})();
