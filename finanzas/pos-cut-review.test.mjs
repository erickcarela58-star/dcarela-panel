import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const src=await readFile(new URL('./review-queue.js',import.meta.url),'utf8');
const {renderPendingCutsHtml}=await import('data:text/javascript,'+encodeURIComponent(src));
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
