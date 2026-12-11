import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// Registro de gastos, ingresos y transferencias directo en SERVICIOS, antes del corte completo.
globalThis.location = {search:'?mode=live',hostname:'panel.dcarelacompufoto.com',protocol:'https:'};
globalThis.window = {DCARELA_NUBE_URL:'https://fixture.invalid',__DCARELA_FIREBASE_CONFIG:{projectId:'erikccarela'}};
const read = name => readFile(new URL(name, import.meta.url), 'utf8');
const source = await read('./data-source.js');
const {commitAction,canRegister,canRegisterOnServer,getFinanceAvailability,financeHealthKey} =
  await import(`data:text/javascript,${encodeURIComponent(source)}`);

const LISTO = {productionCutover:false,primaryConnected:true,financeFiscalRead:true,
  financeLedgerReadAt:'2026-11-21T10:14:22.806Z',financeRegister:true};
const gasto = {cuentaId:'efectivo',tipo:'gasto',montoCentavos:12550,categoriaId:'cat',descripcion:'Papel',fecha:'2026-12-10',
  requestId:'3f0c6d0e-0000-4000-8000-000000000001'};
const transferencia = {cuentaOrigenId:'efectivo',cuentaDestinoId:'banco',montoCentavos:500,comisionCentavos:0,
  descripcion:'Depósito',fecha:'2026-12-10',requestId:'3f0c6d0e-0000-4000-8000-000000000002'};

function mock(overrides={}) {
  const calls=[];
  window.DcarelaFirebase={
    isAvailable:true,waitForAuthState:async()=>({uid:'owner-1'}),getCurrentUser:()=>({uid:'owner-1'}),
    getMembershipsForUser:async()=>[{business_id:'dcarela',role:'owner',active:true}],
    getBusinessesByIds:async()=>[{id:'dcarela',nombre:'Central',active:true}],getFinanceJournal:async()=>[],
    adminAction:async(...args)=>{calls.push(['adaptador',...args]);return {ok:true}},
    assistantRequest:async body=>{calls.push(['servidor',body]);return {ok:true,id:body.requestId}},
    invalidateReadCache:()=>calls.push(['cache']),
    ...overrides
  };
  return calls;
}
const enviar = (data=gasto, action='fin.movement.create', business='dcarela') => commitAction(action,business,data.requestId,data);

test('sin el anuncio del servidor la PWA sigue igual: solo lectura',async()=>{
  for(const health of [{...LISTO,financeRegister:undefined},{...LISTO,financeRegister:'true'},{...LISTO,productionCutover:undefined},
    {...LISTO,financeFiscalRead:false},{...LISTO,financeLedgerReadAt:undefined},{...LISTO,primaryConnected:false}]){
    const calls=mock();
    await getFinanceAvailability(health);
    assert.equal(canRegisterOnServer(),false,JSON.stringify(health));
    assert.equal(canRegister(),false);
    await assert.rejects(enviar(),/PWA oficial/);
    assert.deepEqual(calls,[]);
  }
  assert.notEqual(financeHealthKey(LISTO),financeHealthKey({...LISTO,financeRegister:false}));
});

test('con el anuncio, gasto y transferencia van a SERVICIOS con la forma exacta y nada más se abre',async()=>{
  const calls=mock();
  await getFinanceAvailability(LISTO);
  assert.equal(canRegisterOnServer(),true);
  assert.equal(canRegister(),false);
  assert.deepEqual(await enviar(),{ok:true,id:gasto.requestId,savedOnServer:true});
  assert.deepEqual(calls,[['servidor',{action:'pwaFinanceRegister',sucursal_de_trabajo:'dcarela',requestId:gasto.requestId,tipo:'gasto',
    cuentaId:'efectivo',montoCentavos:12550,descripcion:'Papel',fecha:'2026-12-10',categoriaId:'cat'}],['cache']]);
  await enviar(transferencia,'fin.transfer.create');
  assert.deepEqual(calls.at(-2),['servidor',{action:'pwaFinanceRegister',sucursal_de_trabajo:'dcarela',requestId:transferencia.requestId,
    tipo:'transferencia',cuentaId:'efectivo',montoCentavos:500,descripcion:'Depósito',fecha:'2026-12-10',cuentaDestinoId:'banco'}]);
  await enviar({...gasto,categoriaId:''});
  assert.equal(calls.at(-2)[1].categoriaId,null);
  for(const action of ['fin.card.upsert','cost.recurring.upsert','cost.obligation.upsert','fin.books.request']){
    await assert.rejects(enviar(gasto,action),/PWA oficial/,action);
  }
  assert.equal(calls.some(c=>c[0]==='adaptador'),false);
});

test('conciliar va a SERVICIOS con el saldo contado y con lo que la pantalla mostraba',async()=>{
  const calls=mock();
  await getFinanceAvailability(LISTO);
  const cuadre={cuentaId:'efectivo',saldoObjetivoCentavos:5000,saldoAntesCentavos:4000,cuadreVisto:'2026-01-15T09:00:00.000Z',
    saldoVisto:7000,motivo:'Conteo de prueba',gastoNoDocumentado:false,requestId:'3f0c6d0e-0000-4000-8000-000000000003'};
  assert.deepEqual(await enviar(cuadre,'fin.account.reconcile'),{ok:true,id:cuadre.requestId,savedOnServer:true});
  assert.deepEqual(calls[0],['servidor',{action:'pwaFinanceRegister',sucursal_de_trabajo:'dcarela',tipo:'conciliacion',...cuadre}]);
  const app=await read('./app.js');
  assert.match(app,/saldoAntesCentavos:accountBalance\(current\),cuadreVisto:seen\?/);
});

test('rechaza compromisos, otra moneda, Plaza y usuarios sin permiso antes de enviar',async()=>{
  const calls=mock();
  await getFinanceAvailability(LISTO);
  for(const extra of [{obligacionId:'o1'},{compromisoId:'c1'},{recurrenteId:'r1'}])await assert.rejects(enviar({...gasto,...extra}),/compromiso/);
  await assert.rejects(enviar({...gasto,monedaOriginal:'USD'}),/pesos/);
  mock({getMembershipsForUser:async()=>[{business_id:'dcarela',role:'viewer',active:true}]});
  await assert.rejects(enviar(),/permiso/);
  const plaza=mock({getMembershipsForUser:async()=>[{business_id:'plaza-artesanal',role:'owner',active:true}],
    getBusinessesByIds:async()=>[{id:'plaza-artesanal',nombre:'Plaza',active:true}]});
  await assert.rejects(enviar(gasto,'fin.movement.create','plaza-artesanal'),/solo está disponible para Central/);
  assert.deepEqual(calls,[]);
  assert.deepEqual(plaza,[]);
});

test('un rechazo explícito se muestra tal cual y un fallo sin confirmación pide reintentar sin duplicar',async()=>{
  await getFinanceAvailability(LISTO);
  const falla=(message,status)=>mock({assistantRequest:async()=>{throw Object.assign(new Error(message),{status})}});
  falla('«Cerrada» no está activa.',409);
  await assert.rejects(enviar(),/no está activa/);
  for(const [message,status] of [['service_unavailable',500],['local_server_timeout',504],['migration_in_progress',503],['Failed to fetch',undefined]]){
    falla(message,status);
    await assert.rejects(enviar(),/No se pudo confirmar si se guardó/,message);
  }
  mock({assistantRequest:async()=>({})});
  await assert.rejects(enviar(),/No se pudo confirmar/);
});

test('la pantalla abre solo el formulario de movimientos y avisa con la verdad al guardar',async()=>{
  const app=await read('./app.js');
  assert.match(app,/const canWriteOnServer=\(\)=>isLive&&!state\.copyAt&&!state\.financeChecking&&state\.business==='dcarela'&&canRegisterOnServer\(\)/);
  assert.match(app,/\['entry-save','account-transfer','reconcile','reconcile-save'\]\.includes\(button\.dataset\.do\)&&canWriteOnServer\(\)/);
  assert.match(app,/if\(canRegisterOnServer\(\)\|\|!state\.data/);
  // SERVICIOS solo acepta categorías que existen: no se ofrece la «Comida» que la app inventa.
  assert.match(app,/const entryCats=\(\)=>canRegisterOnServer\(\)\?cats\(\)\.filter/);
  assert.match(app,/name="entry-category">\$\{entryCats\(\)/);
  assert.match(app,/isTransfer\|\|onServer\?'':entryFxFieldsHtml\(\)/);
  assert.match(app,/res\.savedOnServer\)\{state\.pendingRequestId=null;closeModal\(\);await load\(/);
  assert.match(app,/no lo registres otra vez/);
});
