/**
 * 前端換算頁的匯率查詢 API。
 *
 * GET /api/rates?network=visa|mc&from=USD&to=SGD,EUR,CNY
 * 一次請求多個目標幣別，各幣別獨立查詢（單一失敗不影響其他）。
 * 匯率一律為純匯率（不含銀行手續費），與 Telegram 命令的預設行為一致。
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { normalizeCurrency } from '../src/rates/currencies.ts';
import { resolveDateKey } from '../src/rates/dates.ts';
import { fetchVisaRate } from '../src/rates/visa.ts';
import { fetchMastercardRate } from '../src/rates/mastercard.ts';

type Network = 'visa' | 'mastercard';

const MAX_TARGETS = 20;

function parseNetwork(raw: unknown): Network | null {
  const value = typeof raw === 'string' ? raw.toLowerCase() : '';
  if (value === 'visa') return 'visa';
  if (value === 'mc' || value === 'mastercard') return 'mastercard';
  return null;
}

function firstString(raw: unknown): string {
  if (Array.isArray(raw)) return raw[0] ?? '';
  return typeof raw === 'string' ? raw : '';
}

export default async function handler(
  request: VercelRequest,
  response: VercelResponse
): Promise<void> {
  if (request.method !== 'GET') {
    response.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  const network = parseNetwork(request.query.network);
  if (!network) {
    response.status(400).json({ ok: false, error: 'network 需為 visa 或 mc' });
    return;
  }

  const from = normalizeCurrency(firstString(request.query.from));
  if (!from) {
    response.status(400).json({ ok: false, error: '缺少或無法識別來源幣別' });
    return;
  }

  const rawTargets = firstString(request.query.to)
    .split(',')
    .map((token) => token.trim())
    .filter(Boolean);
  if (rawTargets.length === 0) {
    response.status(400).json({ ok: false, error: '缺少目標幣別' });
    return;
  }

  const targets: string[] = [];
  for (const token of rawTargets) {
    const code = normalizeCurrency(token);
    if (!code) {
      response.status(400).json({ ok: false, error: `無法識別幣別「${token}」` });
      return;
    }
    if (!targets.includes(code)) targets.push(code);
  }
  if (targets.length > MAX_TARGETS) {
    response.status(400).json({ ok: false, error: `目標幣別最多 ${MAX_TARGETS} 個` });
    return;
  }

  const dateResult = resolveDateKey(firstString(request.query.date) || undefined, network === 'visa' ? 'Visa' : 'Mastercard');
  if ('error' in dateResult) {
    response.status(400).json({ ok: false, error: dateResult.error });
    return;
  }
  const { dateKey } = dateResult;

  const rates = await Promise.all(
    targets.map(async (to) => {
      try {
        const quote =
          network === 'visa'
            ? await fetchVisaRate({ from, to, dateKey })
            : await fetchMastercardRate({ from, to, dateKey, fee: 0 });
        return { to, rate: quote.rate, fxDate: quote.fxDate };
      } catch (error) {
        return { to, error: error instanceof Error ? error.message : String(error) };
      }
    })
  );

  response.setHeader('Cache-Control', 'no-store');
  response.status(200).json({ ok: true, network, from, dateKey, rates });
}
