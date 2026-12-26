import database from '../connection/database';
import type { SQLiteValue } from 'react-native-nitro-sqlite';

import type {
  BusinessProfile,
  SaveBusinessProfileInput,
} from '../../types/businessProfile';

type DatabaseRow<T> = T & Record<string, SQLiteValue>;

const getProfile = async (): Promise<BusinessProfile | null> => {
  const result = await database.executeAsync<
    DatabaseRow<BusinessProfile>
  >(
    `SELECT *
     FROM business_profile
     WHERE id = 1
     LIMIT 1`,
  );

  return result.rows._array[0] ?? null;
};

const saveProfile = async (
  input: SaveBusinessProfileInput,
): Promise<void> => {
  const businessName = input.business_name.trim();

  if (!businessName) {
    throw new Error('Business name is required.');
  }

  const phone = input.phone?.trim() || null;
  const address = input.address?.trim() || null;
  const taxEnabled = input.tax_enabled ? 1 : 0;
  const taxRate = input.tax_enabled ? input.tax_rate ?? 0 : 0;

  if (
    !Number.isFinite(taxRate) ||
    taxRate < 0 ||
    taxRate > 100
  ) {
    throw new Error('Tax rate must be between 0 and 100.');
  }

  await database.executeAsync(
    `INSERT INTO business_profile (
       id,
       business_name,
       phone,
       address,
       currency_code,
       tax_enabled,
       tax_rate
     )
     VALUES (1, ?, ?, ?, 'PKR', ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       business_name = excluded.business_name,
       phone = excluded.phone,
       address = excluded.address,
       tax_enabled = excluded.tax_enabled,
       tax_rate = excluded.tax_rate,
       updated_at = CURRENT_TIMESTAMP`,
    [
      businessName,
      phone,
      address,
      taxEnabled,
      taxRate,
    ],
  );
};

const businessProfileRepository = {
  getProfile,
  saveProfile,
};

export default businessProfileRepository;