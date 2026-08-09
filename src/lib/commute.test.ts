import { describe, expect, it } from 'vitest';
import { distanceKm, exploreRegions, getMonthlyRent, sortRegions } from './commute';
import type { DerivedRegion, Destination, SearchFilters } from '../types';

const destination: Destination = {
  id: 'work',
  name: '工作地点',
  address: '深圳',
  lng: 114.05,
  lat: 22.54,
};

const village: DerivedRegion = {
  id: 'village',
  name: '城中村样本',
  district: '福田区',
  street: '测试街道',
  kind: 'village',
  lng: 114.06,
  lat: 22.55,
  sampleCount: 3,
  rent: { unit: null, studio: 1200, oneBedroom: 1800, twoBedroom: 2600 },
};

const community: DerivedRegion = {
  ...village,
  id: 'community',
  kind: 'community',
  rent: { unit: 80, studio: null, oneBedroom: null, twoBedroom: null },
};

const filters: SearchFilters = {
  roomType: 'oneBedroom',
  budget: 4000,
  maxCommute: 80,
  maxWalk: 30,
  kinds: ['community', 'village'],
  district: 'all',
  arrivalTime: '09:00',
  accessMode: 'walk',
};

describe('commute exploration', () => {
  it('calculates useful geographic distance', () => {
    expect(distanceKm(destination, destination)).toBe(0);
    expect(distanceKm(destination, village)).toBeGreaterThan(1);
  });

  it('keeps total-price and unit-price rent semantics separate', () => {
    expect(getMonthlyRent(village, 'oneBedroom')).toBe(1800);
    expect(getMonthlyRent(community, 'oneBedroom')).toBe(3600);
  });

  it('marks eligible non-dominated regions for recommendation', () => {
    const explored = exploreRegions([village, community], destination, filters);
    expect(explored.every((region) => region.isEligible)).toBe(true);
    expect(explored.some((region) => region.isPareto)).toBe(true);
    expect(sortRegions(explored, 'rent')[0].id).toBe('village');
  });

  it('excludes regions beyond the selected budget', () => {
    const explored = exploreRegions([community], destination, {
      ...filters,
      budget: 3000,
    });
    expect(explored[0].isEligible).toBe(false);
  });

  it('can scope exploration to one administrative district', () => {
    const explored = exploreRegions([village, community], destination, {
      ...filters,
      district: '福田区',
    });
    expect(explored).toHaveLength(2);
    expect(exploreRegions([village, community], destination, {
      ...filters,
      district: '南山区',
    })).toHaveLength(0);
  });
});
