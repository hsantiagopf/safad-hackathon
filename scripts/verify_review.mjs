import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mapHandler, reviewHandler } from '../server/review.js';
import { sample } from '../src/domain/neural.js';

const card = [{ label: 'Derivadas', objective: 'Resolver tres derivadas', minutes: 25, after: [], source: null }];
const calls = [];
let output = JSON.stringify(card);
const server = createServer(
  reviewHandler({
    async send(command) {
      calls.push(command.input);
      return { output: { message: { content: [{ text: output }] } } };
    },
  }),
);
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
try {
  const origin = 'http://127.0.0.1:' + server.address().port;
  const post = (topic, source = origin) =>
    fetch(origin, {
      method: 'POST',
      headers: { origin: source, 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic, notes: 'privado' }),
    });
  assert.equal((await post('Tema', 'https://example.org')).status, 403);
  for (const topic of ['', ' ', null, 4, 'a'.repeat(161)]) assert.equal((await post(topic)).status, 400);
  assert.equal((await post('a'.repeat(70000))).status, 413);
  assert.equal(calls.length, 0);
  process.env.SAFAD_MODEL_ID = 'legacy-model';
  assert.deepEqual(await (await post(' Derivadas ')).json(), card);
  assert.equal(calls[0].modelId, 'qwen.qwen3-next-80b-a3b');
  assert.equal(calls[0].inferenceConfig.maxTokens, 2400);
  assert.equal(calls[0].messages[0].content[0].text, '{"topic":"Derivadas","level":"","fragments":[]}');
  assert.ok(!JSON.stringify(calls).includes('privado'));
  output = '{}';
  assert.equal((await post('Tema')).status, 502);
  output = '```json\n' + JSON.stringify(card) + '\n```';
  assert.deepEqual(await (await post('Tema')).json(), card);
  console.log('OK Repaso con Bedrock simulado');
} finally {
  server.close();
}

const hosted = createServer(
  reviewHandler(
    {
      async send(command) {
        calls.push(command.input);
        return { output: { message: { content: [{ text: JSON.stringify(card) }] } } };
      },
    },
    { hosted: true },
  ),
);
await new Promise((resolve) => hosted.listen(0, '127.0.0.1', resolve));
try {
  const site = 'https://preview-i5ux--safad-hackathon.amplify.app';
  const request = (origin=site) =>
    fetch('http://127.0.0.1:' + hosted.address().port + '/api/plan', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify({ topic: 'Cálculo' }),
    });
  const before = calls.length;
  assert.equal((await request('https://example.org')).status, 403);
  assert.equal(calls.length, before);
  assert.deepEqual(await (await request()).json(), card);
  assert.equal(calls.length, before + 1);
  for(let i=1;i<10;i++)assert.equal((await request()).status,200);
  assert.equal((await request()).status,429);
  assert.equal(calls.length,before+10);
  console.log('OK Plan con Qwen sin clave de estudiante y límite de uso');
} finally {
  hosted.close();
}

const mapCalls = [];
const fakeBedrock = {
  async send(command) {
    mapCalls.push(command.input);
    return { output: { message: { content: [{ text: JSON.stringify(sample) }] } } };
  },
};

// Local (loopback): sin clave configurada, como en desarrollo.
delete process.env.SAFAD_ACCESS_KEY;
const localMap = createServer(mapHandler(fakeBedrock));
await new Promise((resolve) => localMap.listen(0, '127.0.0.1', resolve));
try {
  const origin = 'http://127.0.0.1:' + localMap.address().port;
  const postLocal = (body, o = origin) =>
    fetch(origin + '/api/review', {
      method: 'POST',
      headers: { origin: o, 'Content-Type': 'application/json', 'X-Safad-Key': '' },
      body: JSON.stringify(body),
    });
  assert.equal((await postLocal({ topic: 'Derivadas' }, 'https://example.org')).status, 403);
  assert.equal((await postLocal({ topic: '   ' })).status, 400);
  assert.equal((await postLocal({ topic: 'x'.repeat(161) })).status, 400);
  assert.equal(mapCalls.length, 0);
  assert.deepEqual(await (await postLocal({ topic: ' Derivadas ', notas: 'privado' })).json(), sample);
  assert.equal(mapCalls[0].modelId, 'qwen.qwen3-next-80b-a3b');
  assert.equal(mapCalls[0].inferenceConfig.maxTokens, 1800);
  assert.equal(mapCalls[0].messages[0].content[0].text, '{"topic":"Derivadas"}');
  assert.ok(!JSON.stringify(mapCalls).includes('privado'));
  console.log('OK Mapa Neural local con Bedrock simulado');
} finally {
  localMap.close();
}

// Hosting: origen exacto de la demo y clave del entorno obligatoria.
process.env.SAFAD_ACCESS_KEY = 'test-key-123';
const hostedMap = createServer(mapHandler(fakeBedrock, { hosted: true }));
await new Promise((resolve) => hostedMap.listen(0, '127.0.0.1', resolve));
try {
  const site = 'https://preview-i5ux--safad-hackathon.amplify.app';
  const postHosted = (key, o = site) =>
    fetch('http://127.0.0.1:' + hostedMap.address().port + '/api/review', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: o, 'x-safad-key': key },
      body: JSON.stringify({ topic: 'Funciones compuestas' }),
    });
  const before = mapCalls.length;
  assert.equal((await postHosted('test-key-123', 'https://example.org')).status, 403);
  assert.equal((await postHosted('incorrecta')).status, 403);
  assert.equal((await postHosted('')).status, 403);
  assert.equal(mapCalls.length, before);
  assert.deepEqual(await (await postHosted('test-key-123')).json(), sample);
  assert.equal(mapCalls.length, before + 1);
  console.log('OK Mapa Neural en hosting: origen y clave obligatorios');
} finally {
  hostedMap.close();
  delete process.env.SAFAD_ACCESS_KEY;
}
