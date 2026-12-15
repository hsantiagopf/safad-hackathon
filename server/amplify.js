import { createServer } from 'node:http';
import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime';
import { mapHandler, reviewHandler } from './review.js';

const client = new BedrockRuntimeClient({ region: 'us-east-2', maxAttempts: 1 });
const review = reviewHandler(client, { hosted: true });
const map = mapHandler(client, { hosted: true });
createServer((req, res) => {
  if (req.url === '/api/plan') return review(req, res);
  if (req.url === '/api/review') return map(req, res);
  res.writeHead(404).end();
}).listen(Number(process.env.PORT || 8080), process.env.HOST || '127.0.0.1');
