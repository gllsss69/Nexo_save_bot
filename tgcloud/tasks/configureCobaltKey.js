import { kv } from 'sdk';
import { COBALT_API_KEY_STORAGE_KEY } from '../lib/platforms/youtube.js';

export default async function ({ key }) {
  if (typeof key !== 'string' || key.trim().length < 16 || key.trim().length > 256) {
    const error = new Error('A valid Cobalt API key is required');
    error.code = 'INVALID_API_KEY';
    throw error;
  }

  await kv.set(COBALT_API_KEY_STORAGE_KEY, key.trim());
  return { stored: true };
}
