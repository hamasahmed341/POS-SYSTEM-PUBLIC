import database from '../connection/database';
import type { DatabaseRow } from '../types';

import type {
  BusinessProfile,
  SaveBusinessProfileInput,
} from '../../types/businessProfile';

const getProfile = async (): Promise<BusinessProfile | null> => {
  const result = await database.executeAsync<DatabaseRow>(
    `SELECT *
     FROM business_profile
     WHERE id = 1
     LIMIT 1`,
  );

  return (
    (result.rows._array[0] as unknown as BusinessProfile) ?? null
  );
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

  await database.executeAsync(
    `INSERT INTO business_profile (
       id,
       business_name,
       phone,
       address,
       currency_code
     )
     VALUES (1, ?, ?, ?, 'PKR')
     ON CONFLICT(id) DO UPDATE SET
       business_name = excluded.business_name,
       phone = excluded.phone,
       address = excluded.address,
       updated_at = CURRENT_TIMESTAMP`,
    [businessName, phone, address],
  );
};

const businessProfileRepository = {
  getProfile,
  saveProfile,
};

export default businessProfileRepository;