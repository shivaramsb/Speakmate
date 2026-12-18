// Shows live LiveKit calls: who is in each room and which audio tracks they publish.
// Reads keys from .env.server. Usage: npm run calls
import { readFileSync } from 'node:fs';
import { RoomServiceClient, TrackType } from 'livekit-server-sdk';

const env = Object.fromEntries(
  readFileSync('.env.server', 'utf8')
    .split(/\r?\n/)
    .map((line) => line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);

const host = env.LIVEKIT_URL.replace(/^wss:/, 'https:');
const client = new RoomServiceClient(host, env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET);

const rooms = await client.listRooms();
if (rooms.length === 0) console.log('No active calls.');

for (const room of rooms) {
  console.log(`\nRoom ${room.name} (${room.numParticipants} people)`);
  // A room can close between the two requests.
  const participants = await client.listParticipants(room.name).catch(() => []);
  if (participants.length === 0) console.log('  (empty, closing)');
  for (const p of participants) {
    const audio = p.tracks.filter((t) => t.type === TrackType.AUDIO);
    const summary = audio.length
      ? audio.map((t) => `mic ${t.muted ? 'MUTED' : 'on'} (${t.source})`).join(', ')
      : 'NO AUDIO TRACK PUBLISHED';
    console.log(`  - ${p.name || p.identity}: ${summary}`);
  }
}
