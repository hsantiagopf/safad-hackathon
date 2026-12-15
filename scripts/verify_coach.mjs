import assert from 'node:assert/strict';
import {compareStudy} from '../src/domain/coach.js';
import {plusDays} from '../src/domain/agenda.js';
const now=new Date(2026,11,14,17);
// Una fila parcial suma minutos pero NO bloque completo.
const row=(offset,minutes,extra={})=>({timestamp:plusDays(now,offset).toISOString(),minutes,objective:{subjectId:'s'},intention:'private',completed:true,...extra});
const stats=compareStudy([row(-14,60),row(-13,10),row(-7,20),row(-6,25),row(0,25),row(0,18,{completed:false,partial:true}),row(0,10),row(1,10)],now);
// Anteriores (-13..-7): 10+20=30 min, 2 bloques. Actual (-6..0): 25+25+18+10=78 min, 3 bloques completos (la parcial no cuenta).
assert.deepEqual(stats.periods,[{minutos:30,bloques:2,dias:2},{minutos:78,bloques:3,dias:2}]);
assert.deepEqual(stats.subjects,[['s',[30,78]]]);
// Estudio libre sin objetivo: clave null, minutos propios.
const free=compareStudy([{timestamp:now.toISOString(),minutes:15,completed:true}],now);
assert.deepEqual(free.subjects,[[undefined,[0,15]]]);
console.log('OK periodos con parciales, bloques solo completos y estudio libre');
