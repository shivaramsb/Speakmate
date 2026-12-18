// Generates LiveKit test tokens on your PC (development only).
// Reads LIVEKIT_API_KEY and LIVEKIT_API_SECRET from .env.server, which stays out of Git
// and out of the app. Usage: npm run token -- [identity] [room]
//   e.g. npm run token -- phone1      (writes the token into .env for the app)
//        npm run token -- phone2      (prints a second token for another device)
import { readFileSync, writeFileSync } from 'node:fs';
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
const { LIVEKIT_API_KEY: apiKey, LIVEKIT_API_SECRET: apiSecret } = server;
if (!apiKey || !apiSecret) {
  console.error('Fill in LIVEKIT_API_KEY and LIVEKIT_API_SECRET in .env.server.');
  process.exit(1);
}

const identity = process.argv[2] ?? 'phone1';
const room = process.argv[3] ?? 'test';

const at = new AccessToken(apiKey, apiSecret, { identity, name: identity, ttl: '24h' });
at.addGrant({ room, roomJoin: true, canPublish: true, canSubscribe: true });
const token = await at.toJwt();

if (identity === 'phone1') {
  const envText = readFileSync('.env', 'utf8');
  const key = 'EXPO_PUBLIC_LIVEKIT_TEST_TOKEN';
  const updated = new RegExp(`^${key}=.*$`, 'm').test(envText)
    ? envText.replace(new RegExp(`^${key}=.*$`, 'm'), `${key}=${token}`)
    : `${envText.trimEnd()}\n${key}=${token}\n`;
  writeFileSync('.env', updated);
  console.log(`Wrote a 24-hour token for "${identity}" in room "${room}" to .env`);
} else {
  console.log(`24-hour token for "${identity}" in room "${room}":\n\n${token}\n`);
}
