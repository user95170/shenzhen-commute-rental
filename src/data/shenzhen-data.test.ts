import { describe, expect, it } from 'vitest';
import artifact from './shenzhen-derived-regions.json';

describe('Shenzhen derived region artifact', () => {
  it('contains broad Shenzhen sample coverage in WGS84', () => {
    expect(artifact.regions.length).toBeGreaterThanOrEqual(50);
    expect(new Set(artifact.regions.map((region) => region.district)).size).toBeGreaterThanOrEqual(9);
    artifact.regions.forEach((region) => {
      expect(region.lng).toBeGreaterThan(113.7);
      expect(region.lng).toBeLessThan(114.6);
      expect(region.lat).toBeGreaterThan(22.4);
      expect(region.lat).toBeLessThan(22.9);
    });
  });

  it('retains attribution and only publishes derived region fields', () => {
    expect(artifact.meta.sourceAttribution).toBe('深圳市政府数据开放平台');
    expect(artifact.meta.referenceYear).toBe(2022);
    expect(Object.keys(artifact.regions[0]).sort()).toEqual(
      ['district', 'id', 'kind', 'lat', 'lng', 'name', 'rent', 'sampleCount', 'street'].sort(),
    );
  });
});
