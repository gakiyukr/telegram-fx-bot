/**
 * 前端換算頁的幣別清單 API。
 *
 * GET /api/currencies
 * 回傳支援的幣別（代碼與中文名稱）與零小數幣別清單，避免前端重複維護對照表。
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { CURRENCY_NAMES, ZERO_DECIMAL_CURRENCIES } from '../src/rates/currencies.ts';

export default function handler(request: VercelRequest, response: VercelResponse): void {
  if (request.method !== 'GET') {
    response.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  const currencies = Object.keys(CURRENCY_NAMES)
    .sort()
    .map((code) => ({ code, name: CURRENCY_NAMES[code] }));

  response.setHeader('Cache-Control', 'public, max-age=86400');
  response.status(200).json({
    ok: true,
    currencies,
    zeroDecimal: Object.keys(ZERO_DECIMAL_CURRENCIES),
  });
}
