import { json, apiMeta } from '../../lib/api.js';
import { statusShops } from '../../lib/status.js';
import { FIELDS, pack } from '../../lib/status-shops.js';

/** Every shop with its state, for the list of /status/ (docs/data-formats.md): rows of `fields`, 0 when empty. */
export const GET = () => json({ builtAt: apiMeta().builtAt, fields: FIELDS, shops: statusShops().map(pack) });
