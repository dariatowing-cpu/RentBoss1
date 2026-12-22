import test from 'node:test';
import assert from 'node:assert/strict';
import {db} from '../config.js';
test('staging client refuses missing or production configuration before loading network code',async()=>{
  delete globalThis.RENTBOSS_STAGING_CONFIG;
  await assert.rejects(db(),/configuration required/);
  globalThis.RENTBOSS_STAGING_CONFIG={url:'https://vuhavhknmgyiyqfakfyj.supabase.co',publishableKey:'sb_publishable_test'};
  await assert.rejects(db(),/unverified database/);
  globalThis.RENTBOSS_STAGING_CONFIG={url:'http://localhost:54321',publishableKey:'sb_secret_test'};
  await assert.rejects(db(),/publishable key/);
  delete globalThis.RENTBOSS_STAGING_CONFIG;
});
