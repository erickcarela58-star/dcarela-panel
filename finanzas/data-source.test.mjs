import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

globalThis.location = {search:'?mode=live',hostname:'localhost'};
globalThis.window = {};
const source = await readFile(new URL('./data-source.js', import.meta.url), 'utf8');
const {authorizedBusinesses, sessionBusinesses, loadFinance, loadFacturadorSales, loadLiveConnectivity, commitAction, canRegister, canReviewPosCuts, canCancelMovement, getTerminalReceipt, getFinanceAvailability, terminalsSupportCancel, refreshCancelAvailability, MIN_CAJA_CANCEL_VERSION} =
  await import(`data:text/javascript,${encodeURIComponent(source)}`);

function mock(overrides={}) {
  const calls=[];
  const api={
    isAvailable:true, waitForAuthState:async()=>({uid:'owner-1'}),
    getCurrentUser:()=>({uid:'owner-1'}),
    getMembershipsForUser:async()=>[{business_id:'central',role:'owner',active:true}],
    getBusinessesByIds:async()=>[{id:'central',nombre:'Central',active:true}],
    getFinanceAccounts:async()=>[{id:'cash',business_id:'central',moneda:'DOP',saldo_inicial_centavos:0}],
    getFinanceCategories:async()=>[], getFinanceBudgets:async()=>[],
    getFinanceCards:async()=>[], getFinanceCommitments:async()=>[], getFinanceCommitmentPayments:async()=>[],
    getCollection:async()=>[],
    getDocument:async()=>null,
    getFinancePreferences:async()=>({id:'central',business_id:'central'}),
    getFinanceJournal:async(id,options)=>{calls.push(['journal',id,options]);return [{id:'m1',business_id:'central',monto_centavos:12500}]},
    getSyncEvents:async(id,options)=>{calls.push(['events',id,options]);return []},
    adminAction:async(...args)=>{calls.push(['write',...args]);return {ok:true}},
    ...overrides
  };
  window.DcarelaFirebase=api;
  window.__DCARELA_FIREBASE_CONFIG={projectId:'erikccarela'};
  delete window.__DCARELA_FINANCE_STAGING_WRITE__;
  return {api,calls};
}

test('solo entrega sucursales activas con membresía; ignora un negocio suelto',()=>{
  assert.deepEqual(authorizedBusinesses(
    [{business_id:'central',active:true,role:'viewer'},{business_id:'plaza',active:false,role:'owner'}],
    [{id:'central',nombre:'Central',active:true},{id:'plaza',nombre:'Plaza',active:true},{id:'ajena',active:true}]
  ),[{id:'central',name:'Central',role:'viewer'}]);
});

test('rechaza sesión ausente y sucursal ajena antes de consultar el libro',async()=>{
  mock({waitForAuthState:async()=>null});
  await assert.rejects(sessionBusinesses(),error=>error.code==='AUTH_REQUIRED'&&/Inicia sesión/.test(error.message));
  const {calls}=mock();
  await assert.rejects(loadFinance('ajena'),/Acceso denegado/);
  assert.equal(calls.length,0);
});

test('usa el diario canónico una vez y conserva centavos y sucursal',async()=>{
  const {calls}=mock();
  const data=await loadFinance('central');
  assert.equal(data.businessId,'central');
  assert.equal(data.movements[0].monto_centavos,12500);
  assert.equal(calls.filter(c=>c[0]==='journal').length,1);
  assert.equal(calls[0][2].accounts[0].id,'cash');
});

test('Facturador lee únicamente e-CF de la sucursal y no los agrega al diario de Caja',async()=>{
  const collections=[];
  const {calls}=mock({getCollection:async(name,filters)=>{
    collections.push([name,filters]);
    return [{id:'central_E320000000001',business_id:'central',encf:'E320000000001',fecha:'2026-11-13',
      total_centavos:11800,itbis_centavos:1800,subtotal_centavos:10000,items_json:'[]'}];
  }});
  const facturador=await loadFacturadorSales('central');
  assert.equal(facturador.sales.length,1);
  assert.equal(facturador.sales[0].total_centavos,11800);
  assert.deepEqual(collections,[['facturador_ventas',[['business_id','==','central']]]]);
  assert.equal(calls.filter(c=>c[0]==='journal').length,0);
});

test('Facturador falla cerrado ante otra sucursal, cifra inconsistente o sesión cambiada',async()=>{
  mock();
  await assert.rejects(loadFacturadorSales('ajena'),/Acceso denegado/);
  mock({getCollection:async()=>[{business_id:'ajena',total_centavos:11800,itbis_centavos:1800,subtotal_centavos:10000}]});
  await assert.rejects(loadFacturadorSales('central'),/fuera de la sucursal/);
  mock({getCollection:async()=>[{business_id:'central',total_centavos:11800,itbis_centavos:1800,subtotal_centavos:9999}]});
  await assert.rejects(loadFacturadorSales('central'),/no verificables/);
  mock({getCollection:async()=>[{business_id:'central',total_centavos:11800,itbis_centavos:null,subtotal_centavos:11800}]});
  await assert.rejects(loadFacturadorSales('central'),/no verificables/);
  let n=0;
  mock({getCurrentUser:()=>({uid:++n===1?'owner-1':'intruso'}),getCollection:async()=>[]});
  await assert.rejects(loadFacturadorSales('central'),/sesión cambió/);
});

test('lee pagos y obligaciones de Caja por sucursal sin agregarlos al diario',async()=>{
  const collections=[];
  const {calls}=mock({getCollection:async(name,filters)=>{
    collections.push([name,filters]);
    return name==='cost_payments'?[{id:'p1',business_id:'central',montoCentavos:3000}]:
      name==='cost_obligations'?[{id:'o1',business_id:'central',saldoCentavos:7000}]:[];
  }});
  const data=await loadFinance('central');
  assert.equal(data.costPayments[0].montoCentavos,3000);
  assert.equal(data.costObligations[0].saldoCentavos,7000);
  assert.equal(data.movements.length,1);
  assert.equal(calls.filter(c=>c[0]==='journal').length,1);
  assert.deepEqual(collections.map(c=>c[0]).sort(),['cost_obligations','cost_payments','cost_recurrents','pos_obligaciones','suppliers']);
  assert.ok(collections.every(([,filter])=>filter[0][2]==='central'));
});

test('integra obligaciones de pos_obligaciones y saldos positivos de suplidores (Fotoquimsa) sin duplicar cost_obligations',async()=>{
  mock({getCollection:async(name)=>
    name==='cost_obligations'?[{id:'ob-claro',business_id:'central',concepto:'Claro',saldoCentavos:120000,estado:'pendiente'}]:
    name==='pos_obligaciones'?[
      {id:'ob-claro',business_id:'central',concepto:'Claro',saldo_centavos:120000,estado:'pendiente'},
      {id:'pos-pion',business_id:'central',concepto:'Factura PION',saldo_centavos:850000,estado:'pendiente',vence_en:'2026-11-22'},
      {id:'pos-paid',business_id:'central',concepto:'Edesur',saldo_centavos:0,estado:'pagada'}
    ]:
    name==='suppliers'?[
      {id:'sup-foto',business_id:'central',nombre:'Fotoquimsa',saldoPendienteCentavos:2650000,proximo_vencimiento:'2026-11-25'},
      {id:'sup-zero',business_id:'central',nombre:'Suplidor Saldado',saldoPendienteCentavos:0}
    ]:[]
  });
  const data=await loadFinance('central');
  assert.deepEqual(data.costObligations.map(o=>[o.id,o.saldoCentavos]),[
    ['ob-claro',120000],
    ['pos-pion',850000],
    ['supplier:sup-foto',2650000]
  ]);
});

test('conserva el detalle de venta y los pagos vinculados sin sumar otro movimiento',async()=>{
  const event={id:'sale-event',business_id:'central',event_type:'VentaCobrada',payload:{ventaId:'sale-1',folio:28,lineas:[{nombre:'Retrato',cantidad:1}],pagos:[{metodo:'efectivo',montoCentavos:12500}]}};
  mock({getFinanceJournal:async()=>Object.assign([{id:'pos-sale:sale-event:0',business_id:'central',tipo:'ingreso',monto_centavos:12500}],{sales:[event]}),
    getFinanceCommitmentPayments:async()=>[{id:'cp1',business_id:'central',compromiso_id:'c1',monto_centavos:5000}],
    getCollection:async name=>name==='cost_recurrents'?[{id:'r1',business_id:'central',montoEstimadoCentavos:7000}]:[]});
  const data=await loadFinance('central');
  assert.equal(data.movements.length,1);
  assert.equal(data.sales[0].payload.lineas[0].nombre,'Retrato');
  assert.equal(data.commitmentPayments[0].compromiso_id,'c1');
  assert.equal(data.costRecurrents[0].montoEstimadoCentavos,7000);
});

test('falla cerrado ante lectura parcial, documento ajeno o sesión cambiada',async()=>{
  mock({getFinanceCards:async()=>null});
  await assert.rejects(loadFinance('central'),/tarjetas.*incompleta/);
  mock({getFinanceAccounts:async()=>[{id:'x',business_id:'ajena'}]});
  await assert.rejects(loadFinance('central'),/fuera de la sucursal/);
  mock({getFinanceAccounts:async()=>[{id:'x',business_id:'central'}]});
  await assert.rejects(loadFinance('central'),/saldo base verificable/);
  mock({getFinanceJournal:async()=>Object.assign([], {partial_error:'quota'})});
  await assert.rejects(loadFinance('central'),/diario.*incompleta/);
  mock({getCollection:async name=>name==='cost_payments'?
    [{id:'p1',business_id:'ajena'}]:[]});
  await assert.rejects(loadFinance('central'),/pagos de Caja.*fuera de la sucursal/);
  let n=0;
  mock({getCurrentUser:()=>({uid:++n===1?'owner-1':'intruso'})});
  await assert.rejects(loadFinance('central'),/sesión cambió/);
});

test('un origen no oficial y usuarios sin rol admin no pueden escribir',async()=>{
  const {calls}=mock();
  await assert.rejects(commitAction('fin.movement.create','central','op-1',{requestId:'op-1'}),/PWA oficial/);
  assert.equal(calls.filter(c=>c[0]==='write').length,0);
  window.__DCARELA_FIREBASE_CONFIG.projectId='demo-finanzas';
  window.__DCARELA_FINANCE_STAGING_WRITE__=true;
  mock({getMembershipsForUser:async()=>[{business_id:'central',role:'viewer',active:true}]});
  window.__DCARELA_FIREBASE_CONFIG.projectId='demo-finanzas';
  window.__DCARELA_FINANCE_STAGING_WRITE__=true;
  await assert.rejects(commitAction('fin.movement.create','central','op-1',{requestId:'op-1'}),/permiso/);
});

test('la anulación conserva su prueba aislada sin abrir escrituras en producción',async()=>{
  const {calls}=mock();
  window.__DCARELA_FIREBASE_CONFIG.projectId='demo-finanzas';
  window.__DCARELA_FINANCE_STAGING_WRITE__=true;
  assert.equal(canCancelMovement(),true);
  await commitAction('fin.movement.cancel','central','mov-demo',{requestId:'void-demo'});
  assert.equal(calls.filter(c=>c[0]==='write').length,1);
});

test('PWA oficial registra movimientos y obligaciones, pero detiene anulaciones hasta verificar Caja',async()=>{
  const previous={hostname:location.hostname,protocol:location.protocol};
  location.hostname='panel.dcarelacompufoto.com';location.protocol='https:';
  try{
    const {calls}=mock();
    assert.equal(canRegister(),true);
    assert.equal(canCancelMovement(),false);
    const supported=[
      'fin.movement.create',
      'fin.transfer.create',
      'fin.account.reconcile',
      'cost.recurring.upsert',
      'cost.obligation.upsert',
    ];
    for(const action of supported){
      const requestId=`stable-${action}`;
      await commitAction(action,'central',requestId,{requestId,montoCentavos:12500});
      assert.deepEqual(calls.at(-1),['write',action,'central','owner',requestId,{requestId,montoCentavos:12500}]);
    }
    location.hostname='crm.dcarelacompufoto.com';
    await commitAction('fin.account.reconcile','central','rec-crm-1',{requestId:'rec-crm-1',montoCentavos:5000});
    location.hostname='erikccarela.web.app';
    await assert.rejects(commitAction('fin.movement.cancel','central','m-web-1',{requestId:'m-web-1'}),/anulación desde la PWA está pausada/i);
    assert.equal(calls.filter(c=>c[0]==='write').length,6);
    mock({getMembershipsForUser:async()=>[{business_id:'central',role:'viewer',active:true}]});
    await assert.rejects(commitAction('fin.movement.create','central','viewer-1',{requestId:'viewer-1'}),/permiso/);
    assert.equal(canRegister(),true);
    location.protocol='http:';
    assert.equal(canRegister(),false);
    await assert.rejects(commitAction('fin.movement.create','central','http-1',{requestId:'http-1'}),/PWA oficial/);
  }finally{location.hostname=previous.hostname;location.protocol=previous.protocol}
});

test('el libro cotejado conserva Facturador y bloquea escrituras hasta confirmar el corte local',async()=>{
  const before = {location:{...location},fetch:globalThis.fetch};
  try {
    mock();
    location.hostname='panel.dcarelacompufoto.com';
    location.protocol='https:';
    window.DCARELA_NUBE_URL='https://fixture.invalid';
    const ledgerReadAt='2026-11-21T10:14:22.806Z';
    let health={productionCutover:false,primaryConnected:true,financeFiscalRead:true};
    globalThis.fetch=async()=>Response.json(health);
    assert.deepEqual(await getFinanceAvailability(),{fiscalOnly:true,ledgerReadAt:null});
    health.financeLedgerReadAt=ledgerReadAt;
    health.financePosCutReview=true;
    assert.deepEqual(await getFinanceAvailability(),{fiscalOnly:false,ledgerReadAt});
    assert.equal(canRegister(),false);
    assert.equal(canReviewPosCuts(),true);
    await assert.rejects(commitAction('fin.movement.create','central','pending-cutover',{requestId:'pending-cutover'}),/PWA oficial/);
    health.productionCutover=true;
    assert.deepEqual(await getFinanceAvailability(),{fiscalOnly:false,ledgerReadAt:null});
    assert.equal(canRegister(),true);
    health.primaryConnected=false;
    await getFinanceAvailability();
    assert.equal(canRegister(),false);
    assert.equal(canReviewPosCuts(),false);
  } finally {
    Object.assign(location,before.location);
    delete location.protocol;
    delete window.DCARELA_NUBE_URL;
    globalThis.fetch=before.fetch;
  }
});

test('los permisos de cortes vuelven después de renovar la sesión de la copia', async () => {
  const oldLocation={...location},oldUrl=window.DCARELA_NUBE_URL;
  try {
    mock();
    location.hostname='panel.dcarelacompufoto.com';
    location.protocol='https:';
    window.DCARELA_NUBE_URL='https://fixture.invalid';
    const tokenCopy=btoa(JSON.stringify({typ:'dcarela-offline'}))+'.fixture';
    const active={primaryConnected:true,productionCutover:false,financeFiscalRead:true,financePosCutReview:true,
      financeCutFiles:true,financeLedgerReadAt:'2026-11-21T10:14:22.806Z'};
    let token=tokenCopy,confirmed=false;
    window.DcarelaFirebase.waitForAuthState=async()=>({uid:'fixture',getIdToken:async force=>{
      if(force&&confirmed) token='primary.fixture';
      return token;
    }});
    assert.match((await getFinanceAvailability(active)).sessionError,/origen de Finanzas/);
    assert.equal(canReviewPosCuts(),false);
    confirmed=true;
    assert.deepEqual(await getFinanceAvailability(active),{fiscalOnly:false,ledgerReadAt:active.financeLedgerReadAt,cutFiles:true});
    assert.equal(canRegister(),false);
    assert.equal(canReviewPosCuts(),true);
    await getFinanceAvailability(null);
    assert.equal(canReviewPosCuts(),false);
  } finally {
    Object.assign(location,oldLocation);
    if(!('protocol' in oldLocation))delete location.protocol;
    if(oldUrl===undefined)delete window.DCARELA_NUBE_URL;
    else window.DCARELA_NUBE_URL=oldUrl;
    mock();
  }
});

test('loadLiveConnectivity consulta dispositivos y turnos filtrados estrictamente por sucursal',async()=>{
  mock({
    getCollection:async(name,filters)=>{
      assert.equal(name,'devices');
      assert.deepEqual(filters,[['business_id','==','central']]);
      return [
        {id:'pos-central-1',business_id:'central',nombre:'Caja 1'},
        {id:'pos-plaza-1',business_id:'plaza-artesanal',nombre:'Plaza Leak'},
      ];
    },
    getCashShifts:async(biz)=>{
      assert.equal(biz,'central');
      return [
        {id:'shift-1',business_id:'central',estado:'open',caja_nombre:'Caja Principal'},
        {id:'shift-foreign',business_id:'plaza-artesanal',estado:'open'},
      ];
    },
  });
  const live=await loadLiveConnectivity('central');
  assert.equal(live.connected,true);
  assert.equal(live.devices.length,1);
  assert.equal(live.devices[0].id,'pos-central-1');
  assert.equal(live.openShifts.length,1);
  assert.equal(live.openShifts[0].id,'shift-1');
});

test('compuerta de emulador reenvía requestId estable al adaptador',async()=>{
  const {calls}=mock();
  window.__DCARELA_FIREBASE_CONFIG.projectId='demo-finanzas';
  window.__DCARELA_FINANCE_STAGING_WRITE__=true;
  const payload={requestId:'stable-1',montoCentavos:12500};
  await commitAction('fin.movement.create','central','stable-1',payload);
  assert.deepEqual(calls.find(c=>c[0]==='write').slice(1),
    ['fin.movement.create','central','owner','stable-1',payload]);
});

test('el acuse de Caja exige evento, movimiento, sucursal y dispositivo coincidentes',async()=>{
  const movement={id:'m1',business_id:'central',sync_event_id:'ledger-m1',created_at:'2026-11-11T12:00:00.000Z'};
  const matching={business_id:'central',event_type:'EventoNubeAplicado',source:'pos_local_firebase',device_id:'pos-central-1',payload:{
    sourceEventId:'ledger-m1',sourceEventType:'LedgerMovimientoRegistrado',
    sourceEntityId:'m1',appliedByDeviceId:'pos-central-1',appliedAt:'2026-11-11T12:01:00Z'
  }};
  const {calls}=mock({getSyncEvents:async(id,options)=>{
    calls.push(['events',id,options]);return [
      {...matching,business_id:'plaza'},
      {...matching,payload:{...matching.payload,sourceEventId:'ledger-otro'}},
      {...matching,source:'otro'},
      matching
    ];
  }});
  assert.deepEqual(await getTerminalReceipt('central',movement),{
    status:'applied',deviceId:'pos-central-1',appliedAt:'2026-11-11T12:01:00Z'
  });
  assert.deepEqual(calls[0],['events','central',{
    from:movement.created_at,eventTypes:['EventoNubeAplicado'],includeArchives:false,limit:500
  }]);
  await assert.rejects(getTerminalReceipt('plaza',movement),/fuera de la sucursal/);
});

test('sin acuse no inventa aplicación; consulta saturada queda inconclusa',async()=>{
  const movement={id:'m1',business_id:'central',sync_event_id:'ledger-m1',created_at:'2026-11-11T12:00:00.000Z'};
  mock({getSyncEvents:async()=>[]});
  assert.deepEqual(await getTerminalReceipt('central',movement),{status:'not_observed'});
  mock({getSyncEvents:async()=>Array.from({length:500},(_,i)=>({
    business_id:'central',event_type:'EventoNubeAplicado',payload:{sourceEventId:`otro-${i}`}
  }))});
  assert.deepEqual(await getTerminalReceipt('central',movement),{status:'inconclusive'});
  assert.deepEqual(await getTerminalReceipt('central',{...movement,created_at:''}),{status:'unavailable'});
});

test('los seis asientos históricos solo muestran el acuse de su reparación verificada',async()=>{
  const movement={id:'owner-repair-20261105-cash-comida',business_id:'central',tipo:'gasto',
    cuenta_id:'cash',monto_centavos:45000,created_at:'2026-11-05T12:00:00Z',
    sync_event_id:'ledger-owner-repair-20261105-cash-comida'};
  const repairId=`projection-repair-20261111-${movement.id}`;
  const repair={id:repairId,event_id:repairId,business_id:'central',
    event_type:'LedgerMovimientoRegistrado',entity_id:movement.id,
    projection_repair_only:true,received_at_cloud:'2026-11-11T20:40:00Z',
    payload:{ledgerId:movement.id,importeDopCentavos:45000,cuentaOrigenId:'cash'}};
  const receipt={business_id:'central',event_type:'EventoNubeAplicado',source:'pos_local_firebase',
    device_id:'pos-central-1',payload:{sourceEventId:repairId,
      sourceEventType:'LedgerMovimientoRegistrado',sourceEntityId:movement.id,
      appliedByDeviceId:'pos-central-1',appliedAt:'2026-11-11T20:45:00Z'}};
  const {calls}=mock({getDocument:async(collection,id)=>{calls.push(['document',collection,id]);return repair},
    getSyncEvents:async(id,options)=>{calls.push(['events',id,options]);return [receipt]}});
  assert.deepEqual(await getTerminalReceipt('central',movement),{
    status:'applied',deviceId:'pos-central-1',appliedAt:'2026-11-11T20:45:00Z',historicalRepair:true
  });
  assert.deepEqual(calls[0],['document','sync_events',repairId]);
  assert.deepEqual(calls[1],['events','central',{
    from:repair.received_at_cloud,eventTypes:['EventoNubeAplicado'],includeArchives:false,limit:500
  }]);
  calls.length=0;
  mock({getDocument:async()=>({...repair,payload:{...repair.payload,importeDopCentavos:97500}}),
    getSyncEvents:async()=>{throw Error('No debe consultar acuses de una reparación que no coincide')}});
  assert.deepEqual(await getTerminalReceipt('central',movement),{status:'unavailable'});
  await assert.rejects(getTerminalReceipt('plaza',movement),/fuera de la sucursal/);
});

// 23/11/2026: anulación desde la PWA oficial. Caja aplica revisiones del mismo asiento desde 1.0.78.
// Queda apagada por defecto: hace falta el interruptor explícito Y que todas las Cajas activas lo soporten.
test('las terminales soportan anulación solo si todas las Cajas activas reportan 1.0.78 o superior',()=>{
  const now=Date.parse('2026-11-23T12:00:00Z');
  const caja=(id,version,extra={})=>({id,business_id:'central',installed_version:version,last_seen_at:'2026-11-23T10:00:00Z',...extra});
  assert.equal(MIN_CAJA_CANCEL_VERSION,'1.0.78');
  assert.equal(terminalsSupportCancel([caja('pos-a','1.0.80')],now).ok,true);
  assert.equal(terminalsSupportCancel([caja('pos-a','1.0.80'),caja('pos-b','1.0.78.0')],now).ok,true);
  assert.match(terminalsSupportCancel([caja('pos-a','1.0.80'),caja('pos-b','1.0.77')],now).reason,/pos-b.*1\.0\.77/);
  assert.match(terminalsSupportCancel([caja('pos-a','1.0.9')],now).reason,/1\.0\.9/); // 9 < 78: no es comparación de texto
  assert.match(terminalsSupportCancel([caja('pos-a','')],now).reason,/sin versión/i);
  assert.match(terminalsSupportCancel([],now).reason,/ninguna Caja/i);
  assert.match(terminalsSupportCancel(null,now).reason,/ninguna Caja/i);
  // El panel web y el enlace de catálogo no son Cajas; una terminal bloqueada o muda hace más de 30 días no cuenta.
  assert.equal(terminalsSupportCancel([caja('pos-a','1.0.80'),{id:'web-panel-dcarela',business_id:'central'},
    caja('pos-vieja','1.0.52',{last_seen_at:'2026-08-01T00:00:00Z'}),caja('pos-bloq','1.0.60',{status:'blocked'})],now).ok,true);
  assert.equal(terminalsSupportCancel([caja('pos-a','1.0.80',{app_version:undefined,version:'1.0.80'})],now).ok,true);
});

test('la anulación oficial exige interruptor explícito y Cajas verificadas; por defecto sigue apagada',async()=>{
  const previous={hostname:location.hostname,protocol:location.protocol};
  location.hostname='panel.dcarelacompufoto.com';location.protocol='https:';
  const reciente=new Date(Date.now()-3600_000).toISOString();
  try{
    let devices=[{id:'pos-a',business_id:'central',installed_version:'1.0.80',last_seen_at:reciente}];
    const {calls}=mock({getCollection:async(name)=>name==='devices'?devices:[]});
    assert.equal(canRegister(),true);
    // Sin interruptor: apagada aunque las Cajas sean compatibles.
    assert.equal((await refreshCancelAvailability('central')).ok,false);
    assert.equal(canCancelMovement(),false);
    await assert.rejects(commitAction('fin.movement.cancel','central','m-1',{requestId:'void-1'}),/pausada/);
    // Con interruptor y Cajas compatibles: activa, por el mismo permiso de escritura (owner/admin).
    window.DCARELA_FINANCE_CANCEL_ENABLED=true;
    assert.equal(canCancelMovement(),false); // todavía no se han verificado las terminales
    assert.equal((await refreshCancelAvailability('central')).ok,true);
    assert.equal(canCancelMovement(),true);
    await commitAction('fin.movement.cancel','central','m-1',{requestId:'void-1',motivo:'Error'});
    assert.deepEqual(calls.at(-1),['write','fin.movement.cancel','central','owner','m-1',{requestId:'void-1',motivo:'Error'}]);
    // La verificación es por sucursal: otra sucursal no hereda el permiso.
    await assert.rejects(commitAction('fin.movement.cancel','plaza-artesanal','m-2',{requestId:'void-2'}),/pausada/);
    // Una Caja vieja la vuelve a apagar.
    devices=[...devices,{id:'pos-b',business_id:'central',installed_version:'1.0.77',last_seen_at:reciente}];
    const estado=await refreshCancelAvailability('central');
    assert.equal(estado.ok,false);assert.match(estado.reason,/pos-b/);
    assert.equal(canCancelMovement(),false);
    // Si no se pueden leer las terminales, apagada.
    devices=[{id:'pos-a',business_id:'central',installed_version:'1.0.80',last_seen_at:reciente}];
    await refreshCancelAvailability('central');assert.equal(canCancelMovement(),true);
    mock({getCollection:async()=>{throw new Error('sin red')}});
    assert.equal((await refreshCancelAvailability('central')).ok,false);
    assert.equal(canCancelMovement(),false);
    // Un lector (viewer) no puede anular aunque todo lo demás esté listo.
    mock({getCollection:async(name)=>name==='devices'?devices:[],getMembershipsForUser:async()=>[{business_id:'central',role:'viewer',active:true}]});
    await refreshCancelAvailability('central');
    await assert.rejects(commitAction('fin.movement.cancel','central','m-3',{requestId:'void-3'}),/permiso/);
  }finally{
    delete window.DCARELA_FINANCE_CANCEL_ENABLED;
    location.hostname=previous.hostname;location.protocol=previous.protocol;
  }
});
