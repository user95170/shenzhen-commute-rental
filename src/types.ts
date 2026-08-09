export type RegionKind = 'community' | 'village';
export type RoomType = 'studio' | 'oneBedroom' | 'twoBedroom';
export type SortMode = 'recommended' | 'rent' | 'commute';
export type AccessMode = 'walk' | 'bike';

export interface Destination {
  id: string;
  name: string;
  address: string;
  lng: number;
  lat: number;
}

export interface DerivedRegion {
  id: string;
  name: string;
  district: string;
  street: string;
  kind: RegionKind;
  lng: number;
  lat: number;
  sampleCount: number;
  rent: {
    unit: number | null;
    studio: number | null;
    oneBedroom: number | null;
    twoBedroom: number | null;
  };
}

export interface RegionDataArtifact {
  meta: {
    city: string;
    referenceYear: number;
    generatedAt: string;
    coordinateSystem: string;
    derivation: string;
    sourceAttribution: string;
    sources: Array<{ id: string; title: string; page: string }>;
  };
  regions: DerivedRegion[];
}

export interface SearchFilters {
  roomType: RoomType;
  budget: number;
  maxCommute: number;
  maxWalk: number;
  kinds: RegionKind[];
  district: string;
  arrivalTime: string;
  accessMode: AccessMode;
}

export interface CommuteEstimate {
  totalMinutes: number;
  accessMode: AccessMode;
  accessMinutes: number;
  startWalkMinutes: number;
  bikeMinutes: number;
  transitMinutes: number;
  endWalkMinutes: number;
  walkingMinutes: number;
  transfers: number;
  distanceKm: number;
}

export interface ExploredRegion extends DerivedRegion {
  monthlyRent: number;
  rentUnit: string;
  commute: CommuteEstimate;
  fitScore: number;
  isPareto: boolean;
  isEligible: boolean;
}
