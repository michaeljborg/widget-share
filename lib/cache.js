import { getCache } from "@vercel/functions";

// Widgets check for news every 15-60 minutes, but missions change only a few
// times a day. Vercel's Runtime Cache answers those checks, so the database
// (which sleeps when idle and has a monthly compute allowance) only wakes up
// when someone sends a mission or an entry is missing.
//
// Off Vercel (npm run dev, tests) getCache() falls back to an in-memory cache.
// Cache errors and timeouts count as misses, so the database is the fallback.
//
// After editing the database by hand (renaming someone, resetting a token),
// run `vercel cache purge --type data`, or wait for TTL.
const TTL = 24 * 60 * 60; // seconds

let shared;
export function defaultCache() {
  // On Hobby one cache is shared by all of an account's projects.
  shared ??= getCache({ namespace: "widget-share" });
  return shared;
}

const userKey = (tokenHash) => `user:${tokenHash}`;
const latestKey = (groupId) => `latest:${groupId}`;

async function safely(op) {
  try {
    return await op();
  } catch (err) {
    console.error("Runtime Cache:", err);
    return null;
  }
}

// The user a token belongs to: { id, name, avatar (base64), group_id, tokenHash }
export function getCachedUser(cache, tokenHash) {
  return safely(() => cache.get(userKey(tokenHash)));
}

export function cacheUser(cache, user) {
  return safely(() => cache.set(userKey(user.tokenHash), user, { ttl: TTL }));
}

// The group's latest mission as { mission } (mission is null before the
// first one), or null if it isn't cached.
export function getCachedLatest(cache, groupId) {
  return safely(() => cache.get(latestKey(groupId)));
}

// Stores the group's latest mission unless a newer one is already cached.
// That covers a slow read finishing after a send: missions are never
// deleted and ids only grow, so the higher id is the newer mission.
export async function cacheLatest(cache, groupId, mission) {
  const current = await getCachedLatest(cache, groupId);
  const currentId = current?.mission?.id ?? 0;
  if (currentId > (mission?.id ?? 0)) return;
  await safely(() => cache.set(latestKey(groupId), { mission }, { ttl: TTL }));
}
