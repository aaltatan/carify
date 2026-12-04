import { currencyDecimals } from '../domain/money';
import { type Db, nowIso } from './db';

const MONEY_FIELDS = ['cost_minor', 'total_price_minor', 'price_per_unit_minor', 'amount_minor'] as const;

/**
 * Amounts are stored in minor units without their exponent, so a switch to a currency with
 * other decimals (USD 2 → KWD 3 or JPY 0) rescales every amount, all in one transaction with
 * the setting itself.
 */
export async function changeCurrency(db: Db, from: string, to: string): Promise<void> {
  const shift = currencyDecimals(to) - currencyDecimals(from);

  const scale = (minor: number) => Math.round(Number(`${minor}e${shift}`));

  const now = nowIso();

  await db.withTransactionAsync(async (tx) => {
    if (shift !== 0) {
      const rows = await tx.getAllAsync<{ id: string; data_json: string; amount_minor: number | null }>(
        'SELECT id, data_json, amount_minor FROM records',
        [],
      );

      for (const row of rows) {
        const data = JSON.parse(row.data_json);

        for (const field of MONEY_FIELDS) {
          if (typeof data[field] === 'number') {
            data[field] = scale(data[field]);
          }
        }

        await tx.runAsync('UPDATE records SET data_json = ?, amount_minor = ?, updated_at = ? WHERE id = ?', [
          JSON.stringify(data),
          row.amount_minor === null ? null : scale(row.amount_minor),
          now,
          row.id,
        ]);
      }

      const cars = await tx.getAllAsync<{ id: string; profile_json: string }>('SELECT id, profile_json FROM cars', []);

      for (const car of cars) {
        const profile = JSON.parse(car.profile_json);

        if (typeof profile.purchase_info?.price_minor === 'number') {
          profile.purchase_info.price_minor = scale(profile.purchase_info.price_minor);

          await tx.runAsync('UPDATE cars SET profile_json = ?, updated_at = ? WHERE id = ?', [JSON.stringify(profile), now, car.id]);
        }
      }
    }

    await tx.runAsync(
      'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      ['currency', to, now],
    );
  });
}
