// Prints a LiveKit test token (development only), e.g. to join a room from https://meet.livekit.io.
// Reads LIVEKIT_API_KEY and LIVEKIT_API_SECRET from .env.server (git-ignored).
// Usage: npm run token -- [identity] [room]     e.g. npm run token -- tester test
import { readFileSync } from 'node:fs';
import { AccessToken } from 'livekit-server-sdk';

function readEnvFile(path) {
  const values = {};
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (match) values[match[1]] = match[2].replace(/^["']|["']$/g, '');
  }
  return values;
}

let server;
try {
  server = readEnvFile('.env.server');
} catch {
  console.error('Missing .env.server. Copy .env.server.example to .env.server and fill it in.');
  process.exit(1);
}
const { LIVEKIT_API_KEY: apiKey, LIVEKIT_API_SECRET: apiSecret, LIVEKIT_URL: url } = server;
if (!apiKey || !apiSecret) {
  console.error('Fill in LIVEKIT_API_KEY and LIVEKIT_API_SECRET in .env.server.');
  process.exit(1);
}

const identity = process.argv[2] ?? 'tester';
const room = process.argv[3] ?? 'test';

const at = new AccessToken(apiKey, apiSecret, { identity, name: identity, ttl: '24h' });
at.addGrant({ room, roomJoin: true, canPublish: true, canSubscribe: true });

console.log(`LiveKit URL: ${url ?? '(set LIVEKIT_URL in .env.server)'}`);
console.log(`24-hour token for "${identity}" in room "${room}":\n\n${await at.toJwt()}\n`);
