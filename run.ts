import 'dotenv/config';
import * as fs from 'fs';
import { OrimoraClientNode } from './src/orimora-api';
import { syncFolder } from './src/sync';
import type { SyncOptions } from './src/sync';
import { createNodeSyncEnv } from './src/adapters/node';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function required(key: string): string {
  const val = process.env[key]?.trim();
  if (!val) {
    console.error(`Missing required env var: ${key}`);
    process.exit(1);
  }
  return val;
}

function optional(key: string, fallback = ''): string {
  return process.env[key]?.trim() ?? fallback;
}

const ORIMORA_URL = required('ORIMORA_URL');
const ORIMORA_API_KEY = required('ORIMORA_API_KEY');
const OBSIDIAN_FOLDER = required('OBSIDIAN_FOLDER');
const ORIMORA_COLLECTION_ID = optional('ORIMORA_COLLECTION_ID');
const INDEX_AS_FOLDER = optional('INDEX_AS_FOLDER', 'true').toLowerCase() !== 'false';
const REMOVE_TOC = optional('REMOVE_TOC', 'false').toLowerCase() === 'true';
const FOLDER_CONFLICT_STRATEGY: 'overwrite' | 'duplicate' =
  optional('FOLDER_CONFLICT_STRATEGY', 'overwrite').toLowerCase() === 'duplicate'
    ? 'duplicate'
    : 'overwrite';

async function main(): Promise<void> {
  console.info('obsidian-orimora CLI');
  console.info(`  URL:    ${ORIMORA_URL}`);
  console.info(`  Folder: ${OBSIDIAN_FOLDER}`);
  console.info('');

  const api = new OrimoraClientNode(ORIMORA_URL, ORIMORA_API_KEY);

  const authUser = await api.validateAuth();
  if (!authUser) {
    console.error('Authentication failed. Check ORIMORA_URL and ORIMORA_API_KEY.');
    process.exit(1);
  }
  console.info(`Authenticated as: ${authUser}`);

  const collections = await api.listCollections();
  if (!collections?.length) {
    console.error('No collections found.');
    process.exit(1);
  }

  let collectionId = '';
  if (ORIMORA_COLLECTION_ID) {
    if (UUID_REGEX.test(ORIMORA_COLLECTION_ID)) {
      collectionId = ORIMORA_COLLECTION_ID;
    } else {
      const match = collections.find(
        (c) => c.name?.toLowerCase() === ORIMORA_COLLECTION_ID.toLowerCase()
      );
      if (match?.id) {
        collectionId = match.id;
        console.info(`Resolved "${ORIMORA_COLLECTION_ID}" → ${match.name}`);
      }
    }
  }

  if (!collectionId) {
    console.info('\nAvailable collections:');
    collections.forEach((c, i) =>
      console.info(`  ${i + 1}. ${c.name ?? '—'}  (id: ${c.id ?? '—'})`)
    );
    console.info('\nSet ORIMORA_COLLECTION_ID in .env to a UUID or name from the list above.');
    process.exit(1);
  }

  console.info(`Target collection: ${collectionId}\n`);

  if (!fs.existsSync(OBSIDIAN_FOLDER)) {
    console.error(`\nERROR: Folder not found: "${OBSIDIAN_FOLDER}"`);
    console.error('Check OBSIDIAN_FOLDER in .env — use an absolute path without quotes.');
    process.exit(1);
  }

  const options: SyncOptions = {
    orimoraUrl: ORIMORA_URL,
    apiKey: ORIMORA_API_KEY,
    collectionId,
    removeToc: REMOVE_TOC,
    indexAsFolder: INDEX_AS_FOLDER,
    folderConflictStrategy: FOLDER_CONFLICT_STRATEGY,
  };

  const env = createNodeSyncEnv({
    api,
    rootPath: OBSIDIAN_FOLDER,
    onProgress: (msg) => process.stdout.write(msg + '\n'),
  });

  const result = await syncFolder(options, env, OBSIDIAN_FOLDER);
  console.info(`\nDone: ${result.success} pushed, ${result.failed} failed (${result.total} total)`);
}

main().catch((e) => {
  console.error('Fatal error:', e instanceof Error ? (e.stack ?? e.message) : e);
  process.exit(1);
});
