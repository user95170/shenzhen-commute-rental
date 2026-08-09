import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import proj4 from 'proj4';
import wkx from 'wkx';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outputPath = resolve(__dirname, '../src/data/shenzhen-derived-regions.json');
const previewUrl = 'https://opendata.sz.gov.cn/data/dataSet/getPreviewData';

proj4.defs(
  'EPSG:4547',
  // The published WKB declares SRID 4547, while coordinates omit the 38M zone prefix.
  '+proj=tmerc +lat_0=0 +lon_0=114 +k=1 +x_0=500000 +y_0=0 +ellps=GRS80 +units=m +no_defs',
);

const datasets = [
  {
    kind: 'community',
    id: '29200/01903546',
    table: 'zjj_xqzlckjg',
    title: '深圳市住房和建设局-小区租赁参考价格',
    page: 'https://opendata.sz.gov.cn/data/dataSet/toDataDetails/29200_01903546',
  },
  {
    kind: 'village',
    id: '29200/01903545',
    table: 'zjj_czczlckjg',
    title: '深圳市住房和建设局-城中村租赁参考价格',
    page: 'https://opendata.sz.gov.cn/data/dataSet/toDataDetails/29200_01903545',
  },
];

function flattenCoordinates(value, points = []) {
  if (!Array.isArray(value)) return points;
  if (
    value.length >= 2 &&
    Number.isFinite(Number(value[0])) &&
    Number.isFinite(Number(value[1]))
  ) {
    points.push([Number(value[0]), Number(value[1])]);
    return points;
  }
  value.forEach((item) => flattenCoordinates(item, points));
  return points;
}

function polygonCenter(hex) {
  const geometry = wkx.Geometry.parse(Buffer.from(hex, 'hex')).toGeoJSON();
  const points = flattenCoordinates(geometry.coordinates);
  if (!points.length) return null;
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const center = [
    (Math.min(...xs) + Math.max(...xs)) / 2,
    (Math.min(...ys) + Math.max(...ys)) / 2,
  ];
  const [lng, lat] = proj4('EPSG:4547', 'EPSG:4326', center);
  if (lng < 113.7 || lng > 114.7 || lat < 22.35 || lat > 23) return null;
  return { lng, lat };
}

function positiveNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

async function fetchPreview(dataset) {
  const params = new URLSearchParams({
    tableName: dataset.table,
    resId: dataset.id,
    limit: '50',
    offset: '0',
    search: '',
    sort: 'id',
    order: 'desc',
  });
  const response = await fetch(`${previewUrl}?${params}`, {
    headers: {
      Accept: 'application/json, text/javascript, */*; q=0.01',
      Referer: dataset.page,
      'User-Agent': 'Mozilla/5.0',
      'X-Requested-With': 'XMLHttpRequest',
    },
  });
  if (!response.ok) {
    throw new Error(`${dataset.title} preview failed: ${response.status}`);
  }
  const body = await response.json();
  const rows = Array.isArray(body)
    ? body
    : Array.isArray(body.value)
      ? body.value
      : [];
  if (!rows.length) throw new Error(`${dataset.title} returned no rows`);
  return rows;
}

function aggregate(rows, dataset) {
  const groups = new Map();
  rows.forEach((row) => {
    const center = polygonCenter(row.GEOM);
    const district = String(row.QU_NAME || '').trim();
    const street = String(row.STREET || '').trim();
    if (!center || !district || !street) return;
    const key = `${dataset.kind}:${district}:${street}`;
    if (!groups.has(key)) {
      groups.set(key, {
        kind: dataset.kind,
        district,
        street,
        points: [],
        rents: {
          unit: [],
          studio: [],
          oneBedroom: [],
          twoBedroom: [],
        },
      });
    }
    const group = groups.get(key);
    group.points.push(center);
    if (dataset.kind === 'community') {
      const unit =
        positiveNumber(row.GC_PRICE) ??
        positiveNumber(row.DC_PRICE) ??
        positiveNumber(row.DMD_PRICE);
      if (unit) group.rents.unit.push(unit);
    } else {
      const mappings = [
        ['studio', row.DJ_PRICE],
        ['oneBedroom', row.ONE_PRICE],
        ['twoBedroom', row.TWO_PRICE],
      ];
      mappings.forEach(([field, value]) => {
        const rent = positiveNumber(value);
        if (rent) group.rents[field].push(rent);
      });
    }
  });

  return [...groups.values()].map((group) => {
    const lng = group.points.reduce((sum, point) => sum + point.lng, 0) / group.points.length;
    const lat = group.points.reduce((sum, point) => sum + point.lat, 0) / group.points.length;
    const label = group.kind === 'community' ? '小区样本' : '城中村样本';
    const id = createHash('sha1')
      .update(`${group.kind}:${group.district}:${group.street}`)
      .digest('hex')
      .slice(0, 12);
    return {
      id,
      name: `${group.street} · ${label}`,
      district: group.district,
      street: group.street,
      kind: group.kind,
      lng: Number(lng.toFixed(6)),
      lat: Number(lat.toFixed(6)),
      sampleCount: group.points.length,
      rent: {
        unit: median(group.rents.unit),
        studio: median(group.rents.studio),
        oneBedroom: median(group.rents.oneBedroom),
        twoBedroom: median(group.rents.twoBedroom),
      },
    };
  });
}

const fetched = await Promise.all(
  datasets.map(async (dataset) => ({ dataset, rows: await fetchPreview(dataset) })),
);
const regions = fetched
  .flatMap(({ dataset, rows }) => aggregate(rows, dataset))
  .sort((a, b) => a.district.localeCompare(b.district, 'zh-CN') || a.street.localeCompare(b.street, 'zh-CN'));

if (regions.length < 12) {
  throw new Error(`Derived sample is too small: ${regions.length} regions`);
}

const artifact = {
  meta: {
    city: '深圳',
    referenceYear: 2022,
    generatedAt: new Date().toISOString(),
    coordinateSystem:
      'WGS84 (derived from SRID 4547 polygons whose eastings omit the 38M zone prefix)',
    derivation: 'Official preview rows aggregated by district, street and housing type',
    sourceAttribution: '深圳市政府数据开放平台',
    sources: datasets.map(({ id, title, page }) => ({ id, title, page })),
  },
  regions,
};

await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(artifact, null, 2)}\n`, 'utf8');
console.log(`Wrote ${regions.length} derived Shenzhen regions to ${outputPath}`);
