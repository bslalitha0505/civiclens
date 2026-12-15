import { getStore } from '@netlify/blobs';
import sev from '../../severity.cjs';
import notify from '../../notify.cjs';

export const config = { path: '/api/*' };

const CATS = ['Pothole', 'Garbage', 'Streetlight', 'Footpath', 'Water leak', 'Road hazard'];
const B = { minLat: 12.80, maxLat: 13.18, minLng: 77.42, maxLng: 77.80 }; // Bengaluru only
const J = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });
const clip = (s, n) => String(s == null ? '' : s).trim().slice(0, n);

function seed() {
  const day = 864e5, now = Date.now();
  const mk = (id, t, c, sev, votes, reports, st, lat, lng, d, daysAgo, vols) => ({
    id, t, c, sev, lat, lng, d, img: null, st, reports,
    voters: Array.from({ length: votes }, (_, k) => 'seed' + id + '_' + k),
    vols: vols || [], note: '', confirmers: [], createdAt: now - daysAgo * day
  });
  return {
    nextId: 8,
    issues: [
      mk(1, 'Open manhole near Silk Board Junction', 'Road hazard', 5, 3, 2, 'Pending', 12.9177, 77.6238, 'Cover missing beside the service road. Hard to see after dark.', 1),
      mk(2, 'Large pothole on Outer Ring Road, Bellandur', 'Pothole', 2, 48, 4, 'Pending', 12.9304, 77.6784, 'Vehicles slow and swerve around it every morning.', 21),
      mk(3, 'Streetlights out on Cubbon Park walkway', 'Streetlight', 4, 31, 5, 'In Progress', 12.9763, 77.5929, 'Three lamps dark on the evening jogging path.', 12, ['Anita R.', 'Karthik S.']),
      mk(4, 'Overflowing bins near KR Market', 'Garbage', 3, 37, 3, 'Pending', 12.9650, 77.5775, 'Not collected for four days.', 5),
      mk(5, 'Water leak, Jayanagar 4th Block', 'Water leak', 4, 19, 2, 'Pending', 12.9250, 77.5938, 'Steady flow across the road from a joint in the main pipe.', 2),
      mk(6, 'Broken footpath on 100 Feet Road, Indiranagar', 'Footpath', 2, 11, 1, 'Pending', 12.9719, 77.6412, 'Uneven slabs. Hard for wheelchairs and prams.', 7),
      mk(7, 'Faded zebra crossing, Malleshwaram', 'Road hazard', 3, 22, 1, 'Resolved', 13.0035, 77.5646, 'Repainted and confirmed by neighbours.', 30, ['Malleshwaram Residents’ Group'])
    ]
  };
}

const pub = (i, voter) => ({
  id: i.id, t: i.t, c: i.c, sev: i.sev, lat: i.lat, lng: i.lng, d: i.d, img: i.img,
  st: i.st, reports: i.reports, votes: i.voters.length, voted: i.voters.includes(voter),
  vols: i.vols, note: i.note, conf: i.confirmers.length, createdAt: i.createdAt
});

export default async (req) => {
  const store = getStore('civiclens');   // issues database (one JSON document)
  const photos = getStore('photos');     // uploaded photos
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
  const voter = clip(req.headers.get('x-voter'), 64);

  /* photos are served straight from storage */
  if (req.method === 'GET' && parts[0] === 'photo' && parts[1]) {
    const r = await photos.getWithMetadata(parts[1], { type: 'arrayBuffer' });
    if (!r) return J({ error: 'Not found.' }, 404);
    return new Response(r.data, { headers: { 'content-type': (r.metadata && r.metadata.type) || 'image/jpeg', 'cache-control': 'public, max-age=31536000' } });
  }
  if (parts[0] === 'predict' && req.method === 'POST') {
    if (sev.limited(req.headers.get('x-nf-client-connection-ip') || voter || 'anon')) return J({ error: 'Too many AI requests. Please try again later.' }, 429);
    let pb = {}; try { pb = await req.json(); } catch (e) {}
    const pt = clip(pb.t, 70);
    if (!pt) return J({ error: 'Add a short title first.' }, 400);
    return J(await sev.predict({ t: pt, d: clip(pb.d, 500), c: CATS.includes(pb.c) ? pb.c : 'Road hazard', photo: pb.photo }));
  }
  if (parts[0] !== 'issues') return J({ error: 'Not found.' }, 404);

  let db = await store.get('db', { type: 'json' });
  if (!db) { db = seed(); await store.setJSON('db', db); }
  const save = () => store.setJSON('db', db);

  if (req.method === 'GET' && parts.length === 1) return J(db.issues.map(i => pub(i, voter)));
  if (req.method !== 'POST') return J({ error: 'Method not allowed.' }, 405);
  if (!voter) return J({ error: 'Missing voter id.' }, 400);
  let b = {}; try { b = await req.json(); } catch (e) {}

  /* create a new issue */
  if (parts.length === 1) {
    const t = clip(b.t, 70), c = String(b.c), sev = Number(b.sev), lat = Number(b.lat), lng = Number(b.lng);
    if (!t) return J({ error: 'A short title is required.' }, 400);
    if (!CATS.includes(c)) return J({ error: 'Unknown category.' }, 400);
    if (!(sev >= 1 && sev <= 5)) return J({ error: 'Severity must be 1 to 5.' }, 400);
    if (!(lat >= B.minLat && lat <= B.maxLat && lng >= B.minLng && lng <= B.maxLng)) return J({ error: 'CivicLens covers Bengaluru only.' }, 400);
    const email = clip(b.email, 120).toLowerCase();
    if (email && !notify.validEmail(email)) return J({ error: 'That email address doesn’t look right.' }, 400);
    const id = db.nextId++;
    let img = null;
    if (b.photo) {
      const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.photo));
      if (!m) return J({ error: 'Photo must be a PNG, JPEG or WebP image.' }, 400);
      const buf = Buffer.from(m[2], 'base64');
      await photos.set(String(id), buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), { metadata: { type: 'image/' + m[1] } });
      img = '/api/photo/' + id;
    }
    const issue = { id, t, c, sev, lat, lng, d: clip(b.d, 500), img, st: 'Pending', reports: 1, voters: [voter], vols: [], note: '', confirmers: [], email: email || null, createdAt: Date.now() };
    db.issues.push(issue); await save();
    return J(pub(issue, voter), 201);
  }

  /* actions on an existing issue */
  const i = db.issues.find(z => z.id === Number(parts[1]));
  if (!i) return J({ error: 'Issue not found.' }, 404);
  const act = parts[2];
  let ev = null; // set when the status changes, so the reporter can be emailed

  if (act === 'vote') {
    const has = i.voters.includes(voter);
    if (b.on && !has) i.voters.push(voter);
    if (!b.on && has) i.voters = i.voters.filter(v => v !== voter);
  } else if (act === 'support') {
    if (!i.voters.includes(voter)) i.voters.push(voter);
    i.reports += 1;
  } else if (act === 'volunteer') {
    const name = clip(b.name, 40);
    if (!name) return J({ error: 'Enter your name to volunteer.' }, 400);
    if (!['Pending', 'In Progress'].includes(i.st)) return J({ error: 'This issue is no longer taking volunteers.' }, 409);
    if (i.st === 'Pending') { i.st = 'In Progress'; ev = 'volunteer'; }
    i.vols.push(name);
  } else if (act === 'fix') {
    if (i.st !== 'In Progress' || !i.vols.length) return J({ error: 'A volunteer must pick this up first.' }, 409);
    i.st = 'Fix reported'; i.note = clip(b.note, 300); i.confirmers = []; ev = 'fix';
  } else if (act === 'confirm') {
    if (i.st !== 'Fix reported') return J({ error: 'There is no fix waiting to be checked.' }, 409);
    if (b.ok === false) { i.st = 'In Progress'; i.confirmers = []; ev = 'reopened'; }
    else {
      if (i.confirmers.includes(voter)) return J({ error: 'You have already confirmed this fix.' }, 409);
      i.confirmers.push(voter);
      if (i.confirmers.length >= 2) { i.st = 'Resolved'; ev = 'resolved'; }
    }
  } else return J({ error: 'Not found.' }, 404);

  await save();
  if (ev) await notify.statusChange(i, ev, new URL(req.url).origin);
  return J(pub(i, voter));
};