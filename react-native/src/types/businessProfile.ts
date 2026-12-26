export interface BusinessProfile {
  id: number;
  business_name: string;
  owner_name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  currency_code: string;
  tax_enabled: number;
  tax_rate: number;
  created_at: string;
  updated_at: string;
}

export interface SaveBusinessProfileInput {
  business_name: string;
  phone?: string | null;
  address?: string | null;
  tax_enabled?: boolean;
  tax_rate?: number;
}