import type {
  CommuteEstimate,
  DerivedRegion,
  Destination,
  ExploredRegion,
  RoomType,
  SearchFilters,
  SortMode,
} from '../types';

const assumedCommunityArea: Record<RoomType, number> = {
  studio: 30,
  oneBedroom: 45,
  twoBedroom: 70,
};

function radians(value: number) {
  return (value * Math.PI) / 180;
}

export function distanceKm(
  from: Pick<Destination, 'lng' | 'lat'>,
  to: Pick<Destination, 'lng' | 'lat'>,
) {
  const earthRadiusKm = 6371;
  const latitudeDelta = radians(to.lat - from.lat);
  const longitudeDelta = radians(to.lng - from.lng);
  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(from.lat)) *
      Math.cos(radians(to.lat)) *
      Math.sin(longitudeDelta / 2) ** 2;
  return 2 * earthRadiusKm * Math.asin(Math.sqrt(a));
}

function stableNumber(value: string) {
  let result = 0;
  for (let index = 0; index < value.length; index += 1) {
    result = (result * 31 + value.charCodeAt(index)) >>> 0;
  }
  return result;
}

function roundToTen(value: number) {
  return Math.round(value / 10) * 10;
}

export function getMonthlyRent(region: DerivedRegion, roomType: RoomType) {
  if (region.kind === 'community') {
    const unit = region.rent.unit ?? 0;
    return roundToTen(unit * assumedCommunityArea[roomType]);
  }
  return roundToTen(region.rent[roomType] ?? 0);
}

export function getRentUnitLabel(region: DerivedRegion, roomType: RoomType) {
  if (region.kind === 'community') {
    return `${Math.round(region.rent.unit ?? 0)}元/㎡ · 按${assumedCommunityArea[roomType]}㎡估算`;
  }
  return '官方标准户型参考总价';
}

export function estimateCommute(
  region: DerivedRegion,
  destination: Destination,
  arrivalTime = '09:00',
  accessMode: SearchFilters['accessMode'] = 'walk',
): CommuteEstimate {
  const distance = distanceKm(region, destination);
  const seed = stableNumber(`${region.id}:${destination.id}`);
  const baseAccessWalkMinutes = 5 + (seed % 8);
  const accessMinutes =
    accessMode === 'bike' ? Math.max(3, Math.round(baseAccessWalkMinutes * 0.42)) : baseAccessWalkMinutes;
  const startWalkMinutes = accessMode === 'walk' ? accessMinutes : 0;
  const bikeMinutes = accessMode === 'bike' ? accessMinutes : 0;
  const endWalkMinutes = 4 + ((seed >>> 4) % 6);
  const corridorBonus = distance > 13 && seed % 4 === 0 ? 8 : 0;
  const transfers = distance < 5 ? 0 : distance < 16 ? 1 : seed % 3 === 0 ? 1 : 2;
  const [hours = 9, minutes = 0] = arrivalTime.split(':').map(Number);
  const arrivalMinutes = hours * 60 + minutes;
  const peakDelay = arrivalMinutes >= 450 && arrivalMinutes <= 570 ? Math.round(distance * 0.28) : 0;
  const transitMinutes = Math.max(
    7,
    Math.round(
      7 + distance * 2.05 + transfers * 6 - corridorBonus + ((seed >>> 8) % 5) + peakDelay,
    ),
  );
  return {
    totalMinutes: accessMinutes + transitMinutes + endWalkMinutes,
    accessMode,
    accessMinutes,
    startWalkMinutes,
    bikeMinutes,
    transitMinutes,
    endWalkMinutes,
    walkingMinutes: startWalkMinutes + endWalkMinutes,
    transfers,
    distanceKm: Number(distance.toFixed(1)),
  };
}

function markPareto(regions: ExploredRegion[]) {
  regions.forEach((candidate) => {
    candidate.isPareto = !regions.some(
      (other) =>
        other.id !== candidate.id &&
        other.monthlyRent <= candidate.monthlyRent &&
        other.commute.totalMinutes <= candidate.commute.totalMinutes &&
        (other.monthlyRent < candidate.monthlyRent ||
          other.commute.totalMinutes < candidate.commute.totalMinutes),
    );
  });
}

export function exploreRegions(
  regions: DerivedRegion[],
  destination: Destination,
  filters: SearchFilters,
) {
  const explored: ExploredRegion[] = regions
    .filter(
      (region) =>
        filters.kinds.includes(region.kind) &&
        (filters.district === 'all' || region.district === filters.district),
    )
    .map((region) => {
      const monthlyRent = getMonthlyRent(region, filters.roomType);
      const commute = estimateCommute(region, destination, filters.arrivalTime, filters.accessMode);
      const isEligible =
        monthlyRent > 0 &&
        monthlyRent <= filters.budget &&
        commute.totalMinutes <= filters.maxCommute &&
        commute.walkingMinutes <= filters.maxWalk;
      const rentRatio = monthlyRent / Math.max(filters.budget, 1);
      const commuteRatio = commute.totalMinutes / Math.max(filters.maxCommute, 1);
      const walkRatio =
        commute.walkingMinutes / Math.max(filters.maxWalk, 1);
      return {
        ...region,
        monthlyRent,
        rentUnit: getRentUnitLabel(region, filters.roomType),
        commute,
        isEligible,
        isPareto: false,
        fitScore: Math.round((1 - (rentRatio * 0.45 + commuteRatio * 0.45 + walkRatio * 0.1)) * 100),
      };
    });
  markPareto(explored.filter((region) => region.isEligible));
  return explored;
}

export function sortRegions(regions: ExploredRegion[], mode: SortMode) {
  return [...regions].sort((left, right) => {
    if (mode === 'rent') return left.monthlyRent - right.monthlyRent;
    if (mode === 'commute') return left.commute.totalMinutes - right.commute.totalMinutes;
    if (left.isPareto !== right.isPareto) return left.isPareto ? -1 : 1;
    return right.fitScore - left.fitScore;
  });
}
