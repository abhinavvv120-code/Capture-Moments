'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const config = require('./config');

const SCHEMA_VERSION = 1;
let writeQueue = Promise.resolve();

function emptyDatabase() {
  return { schemaVersion: SCHEMA_VERSION, users: [], photographers: [], bookings: [], reviews: [],
    blockedDates: [], notifications: [], revokedTokens: [] };
}

function enqueue(operation) {
  const next = writeQueue.then(operation, operation);
  writeQueue = next.catch(() => {});
  return next;
}

async function atomicWrite(data) {
  await fs.mkdir(path.dirname(config.dbFile), { recursive: true });
  const temporary = `${config.dbFile}.${process.pid}.${Date.now()}.tmp`;
  const payload = `${JSON.stringify(data, null, 2)}\n`;
  await fs.writeFile(temporary, payload, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  try { await fs.rename(temporary, config.dbFile); }
  catch (error) { await fs.rm(temporary, { force: true }); throw error; }
}

async function readUnlocked() {
  try {
    const parsed = JSON.parse(await fs.readFile(config.dbFile, 'utf8'));
    if (!parsed || parsed.schemaVersion !== SCHEMA_VERSION || !Array.isArray(parsed.users) || !Array.isArray(parsed.bookings)) {
      throw new Error('Unsupported or invalid database schema');
    }
    for (const key of Object.keys(emptyDatabase())) if (!Array.isArray(parsed[key]) && key !== 'schemaVersion') parsed[key] = [];
    return parsed;
  } catch (error) {
    if (error.code === 'ENOENT') return emptyDatabase();
    throw new Error(`Database cannot be read safely: ${error.message}`);
  }
}

async function read() {
  await writeQueue;
  return readUnlocked();
}

async function mutate(mutator) {
  return enqueue(async () => {
    const database = await readUnlocked();
    const result = await mutator(database);
    await atomicWrite(database);
    return result;
  });
}

async function initialize(seedFactory) {
  return enqueue(async () => {
    await fs.mkdir(config.dataDir, { recursive: true });
    let database;
    try { database = await readUnlocked(); }
    catch (error) { throw error; }
    if (database.users.length === 0 && database.photographers.length === 0) {
      const seed = typeof seedFactory === 'function' ? await seedFactory() : emptyDatabase();
      database = { ...emptyDatabase(), ...seed, schemaVersion: SCHEMA_VERSION };
      await atomicWrite(database);
    } else if (typeof seedFactory === 'function') {
      // V7 migration: refresh seed-managed photographer data (service cities,
      // portfolio) in an existing database without touching users, bookings,
      // reviews or notifications, so copying an old database.json keeps logins.
      const seed = await seedFactory();
      const byId = new Map(database.photographers.map((item) => [item.id, item]));
      database.photographers = seed.photographers.map((item) => ({ ...(byId.get(item.id) || {}), ...item }));
      for (const item of byId.values()) if (!database.photographers.some((entry) => entry.id === item.id)) database.photographers.push(item);
      if (!database.reviews.length && seed.reviews?.length) database.reviews = seed.reviews;
      await atomicWrite(database);
    } else if (!await fileExists(config.dbFile)) {
      await atomicWrite(database);
    }
    return database;
  });
}

async function fileExists(filename) {
  try { await fs.access(filename); return true; } catch { return false; }
}

async function waitForWrites() { await writeQueue; }

module.exports = { SCHEMA_VERSION, emptyDatabase, read, mutate, initialize, waitForWrites };
