import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const src=await readFile(new URL('./review-queue.js',import.meta.url),'utf8');
const {renderPendingCutsHtml,financeTotalsHtml}=await import('data:text/javascript,'+encodeURIComponent(src));
const cut={id:'dcarela:turno1',kind:'pos_cut',status:'pending_review',systemCentavos:100,
  reportedCentavos:120,differenceCentavos:20,amountsComplete:true,updatedAt:'2026-12-01T00:00:00Z'};
const deps={esc:String,money:String};

test('solo el modo en línea muestra la revisión de cortes de turno y distingue diferencias',()=>{
  assert.doesNotMatch(renderPendingCutsHtml({cuts:[cut]},deps),/data-pos-cut-review/);
  const live={...deps,allowPosReview:true};
  assert.match(renderPendingCutsHtml({cuts:[cut]},live),/Validar con diferencia/);
  assert.match(renderPendingCutsHtml({cuts:[{...cut,reportedCentavos:100,differenceCentavos:0}]},live),/Validar corte/);
  assert.doesNotMatch(renderPendingCutsHtml({cuts:[{...cut,kind:'cash_cut'}]},live),/data-pos-cut-review/);
  assert.doesNotMatch(renderPendingCutsHtml({cuts:[{...cut,amountsComplete:false}]},live),/data-pos-cut-review/);
  assert.doesNotMatch(renderPendingCutsHtml({cuts:[{...cut,status:'validated_with_difference'}]},live),/data-pos-cut-review/);
});

test('una copia anterior muestra el cierre recibido después de la última ficha sin habilitar acciones',()=>{
  const at='2026-12-02T23:03:00Z';
  const recent={status:'closed_in_caja',closed_at:at,received_at_cloud:'2026-12-02T23:04:00Z',
    expected_centavos:496000,counted_centavos:524000,difference_centavos:28000};
  const data={cuts:[],reviewedCuts:[{closed_at:'2026-12-02T17:13:00Z'}],
    recentCuts:[recent,{...recent,closed_at:'2026-12-02T16:00:00Z'}]};
  const html=renderPendingCutsHtml(data,{...deps,fromCopy:true,allowPosReview:true,showCutFiles:true});
  assert.match(html,/Cierres posteriores al listado de revisión \(1\)/);
  assert.match(html,/28000/);
  assert.doesNotMatch(html,/no contiene cortes por revisar|data-pos-cut-review|data-cut-files/);
  assert.doesNotMatch(renderPendingCutsHtml({...data,cutProjectionChecked:true},{...deps,fromCopy:true}),/28000/);
});

test('un cierre sin ficha confirmado por el servidor ofrece la revisión al quedar proyectado',()=>{
  const received={closed_at:'2026-12-02T23:03:00Z',report_code:'ABCD1234',review_state:'awaiting_projection',
    expected_centavos:100,counted_centavos:120,difference_centavos:20};
  const options={...deps,allowPosReview:true,showCutFiles:true};
  const waiting=renderPendingCutsHtml({cuts:[],recentCuts:[received],cutProjectionChecked:true},options);
  assert.match(waiting,/Recibidos de Caja · esperando revisión \(1\)/);
  assert.match(waiting,/ABCD1234/);
  assert.doesNotMatch(waiting,/data-pos-cut-review|data-cut-files/);
  const projected=renderPendingCutsHtml({cuts:[cut],recentCuts:[],cutProjectionChecked:true},options);
  assert.match(projected,/Validar con diferencia/);
  assert.match(projected,/data-cut-files/);
  assert.doesNotMatch(projected,/esperando revisión/);
});

test('los acumulados distinguen fuente, cobertura y sucursal',()=>{
  const totals={source:'pos',businessId:'dcarela',asOf:'2026-12-03T22:00:00Z',
    sales:{amount:500,verified:1,records:2},cuts:{counted:0,expected:300,verified:1,records:3}};
  const html=financeTotalsHtml(totals,'dcarela',deps);
  for(const text of ['Caja Central','Ventas vigentes con importe (1)','-300','1 de 3','Ventas sin importe verificable']) assert.ok(html.includes(text));
  assert.equal(financeTotalsHtml(totals,'plaza-artesanal',deps),'');
  assert.equal(financeTotalsHtml({...totals,source:'sync'},'dcarela',deps),'');
  assert.equal(financeTotalsHtml({...totals,sales:{...totals.sales,amount:null}},'dcarela',deps),'');
});
