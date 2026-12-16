import type {
  AdapterHealthStatus,
  EstablishmentInfo,
  ServingProfileKey,
  StoreBundleQuote,
  StoreProductQuote,
  UserLocation,
} from '../../shared/index.ts';

export interface AdapterSearchParams {
  query?: string;
  servingProfile?: ServingProfileKey;
  location: UserLocation;
}

export interface AdapterSearchResult {
  establishmentId: string;
  establishmentName: string;
  status: AdapterHealthStatus;
  message: string;
  quotes: StoreProductQuote[];
  bundles: StoreBundleQuote[];
  retrievedAt: string;
}

export interface StoreAdapter {
  readonly info: EstablishmentInfo;
  getStatus(): { status: AdapterHealthStatus; message: string };
  search(params: AdapterSearchParams): Promise<AdapterSearchResult>;
}
