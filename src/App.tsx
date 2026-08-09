import { useEffect, useMemo, useState } from 'react';
import {
  Bike,
  BriefcaseBusiness,
  Building2,
  BusFront,
  Check,
  Clock3,
  Crosshair,
  Download,
  Footprints,
  Heart,
  House,
  Info,
  Landmark,
  LayoutDashboard,
  MapPin,
  Navigation,
  SlidersHorizontal,
  TrainFront,
} from 'lucide-react';
import artifactJson from './data/shenzhen-derived-regions.json';
import { destinations } from './data/destinations';
import { exploreRegions, sortRegions } from './lib/commute';
import { ShenzhenMap } from './components/ShenzhenMap';
import type {
  AccessMode,
  Destination,
  ExploredRegion,
  RegionDataArtifact,
  RegionKind,
  RoomType,
  SearchFilters,
  SortMode,
} from './types';

const artifact = artifactJson as RegionDataArtifact;

const roomLabels: Record<RoomType, string> = {
  studio: '单间',
  oneBedroom: '一居',
  twoBedroom: '两居',
};

const sortLabels: Array<{ value: SortMode; label: string }> = [
  { value: 'recommended', label: '综合推荐' },
  { value: 'rent', label: '租金最低' },
  { value: 'commute', label: '通勤最短' },
];

const initialFilters: SearchFilters = {
  roomType: 'oneBedroom',
  budget: 4500,
  maxCommute: 75,
  maxWalk: 22,
  kinds: ['community', 'village'],
  district: 'all',
  arrivalTime: '09:00',
  accessMode: 'walk',
};

function readFavorites() {
  try {
    return new Set<string>(JSON.parse(localStorage.getItem('commute-rental:favorites') ?? '[]'));
  } catch {
    return new Set<string>();
  }
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat('zh-CN').format(value);
}

function median(values: number[]) {
  if (values.length === 0) return 0;
  const ordered = [...values].sort((left, right) => left - right);
  const middle = Math.floor(ordered.length / 2);
  return ordered.length % 2 === 0
    ? Math.round((ordered[middle - 1] + ordered[middle]) / 2)
    : ordered[middle];
}

function kindLabel(kind: RegionKind) {
  return kind === 'community' ? '小区' : '城中村';
}

function ResultCard({
  region,
  selected,
  favorite,
  onSelect,
  onFavorite,
}: {
  region: ExploredRegion;
  selected: boolean;
  favorite: boolean;
  onSelect: () => void;
  onFavorite: () => void;
}) {
  return (
    <article className={`result-card${selected ? ' is-selected' : ''}`}>
      <button className="result-main" type="button" onClick={onSelect} aria-label={`在地图查看${region.name}`}>
        <div className="result-title-row">
          <div>
            <div className="result-tags">
              <span className={`kind-label ${region.kind}`}>{kindLabel(region.kind)}</span>
              {region.isPareto && <span className="pareto-label">租金·通勤前沿</span>}
            </div>
            <h3>{region.name}</h3>
            <p>{region.district} · {region.street} · {region.sampleCount} 个样本</p>
          </div>
        </div>

        <div className="result-metrics">
          <div>
            <strong>¥{formatCurrency(region.monthlyRent)}</strong>
            <span>/月参考</span>
          </div>
          <div>
            <strong>{region.commute.totalMinutes}</strong>
            <span>分钟估算</span>
          </div>
          <div>
            <strong>{region.fitScore}</strong>
            <span>匹配分</span>
          </div>
        </div>

        <div className="route-breakdown">
          <span>
            {region.commute.accessMode === 'bike' ? <Bike size={14} /> : <Footprints size={14} />}
            接驳 {region.commute.accessMinutes} 分
          </span>
          <span><TrainFront size={14} />公交/地铁 {region.commute.transitMinutes} 分</span>
          <span><Footprints size={14} />步行 {region.commute.endWalkMinutes} 分</span>
        </div>
      </button>
      <button
        type="button"
        className={`icon-button favorite-button${favorite ? ' is-active' : ''}`}
        onClick={onFavorite}
        aria-label={favorite ? `取消收藏${region.name}` : `收藏${region.name}`}
        title={favorite ? '取消收藏' : '收藏区域'}
      >
        <Heart size={18} fill={favorite ? 'currentColor' : 'none'} />
      </button>
    </article>
  );
}

export default function App() {
  const [destination, setDestination] = useState<Destination>(destinations[0]);
  const [filters, setFilters] = useState<SearchFilters>(initialFilters);
  const [sortMode, setSortMode] = useState<SortMode>('recommended');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<Set<string>>(readFavorites);
  const [savedOnly, setSavedOnly] = useState(false);
  const [workPointMode, setWorkPointMode] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [executiveView, setExecutiveView] = useState(true);

  const explored = useMemo(
    () => exploreRegions(artifact.regions, destination, filters),
    [destination, filters],
  );
  const eligible = useMemo(() => explored.filter((region) => region.isEligible), [explored]);
  const results = useMemo(
    () => sortRegions(savedOnly ? eligible.filter((region) => favorites.has(region.id)) : eligible, sortMode),
    [eligible, favorites, savedOnly, sortMode],
  );
  const selectedRegion = eligible.find((region) => region.id === selectedId) ?? null;
  const districtOptions = useMemo(
    () => [...new Set(artifact.regions.map((region) => region.district))].sort((left, right) => left.localeCompare(right, 'zh-CN')),
    [],
  );
  const analysisSummary = useMemo(() => {
    const scoped = explored.length > 0 ? explored : artifact.regions;
    return {
      districts: new Set(scoped.map((region) => region.district)).size,
      eligible: eligible.length,
      medianRent: median(eligible.map((region) => region.monthlyRent)),
      medianCommute: median(eligible.map((region) => region.commute.totalMinutes)),
    };
  }, [eligible, explored]);

  useEffect(() => {
    localStorage.setItem('commute-rental:favorites', JSON.stringify([...favorites]));
  }, [favorites]);

  useEffect(() => {
    if (selectedId && !eligible.some((region) => region.id === selectedId)) setSelectedId(null);
  }, [eligible, selectedId]);

  function updateFilter<K extends keyof SearchFilters>(key: K, value: SearchFilters[K]) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  function toggleKind(kind: RegionKind) {
    setFilters((current) => {
      const includes = current.kinds.includes(kind);
      if (includes && current.kinds.length === 1) return current;
      return {
        ...current,
        kinds: includes ? current.kinds.filter((item) => item !== kind) : [...current.kinds, kind],
      };
    });
  }

  function toggleFavorite(id: string) {
    setFavorites((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function chooseDestination(id: string) {
    const preset = destinations.find((item) => item.id === id);
    if (preset) {
      setDestination(preset);
      setSelectedId(null);
      setWorkPointMode(false);
    }
  }

  function setCustomWorkPoint(lng: number, lat: number) {
    setDestination({
      id: `custom-${lng.toFixed(5)}-${lat.toFixed(5)}`,
      name: '地图选点',
      address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      lng,
      lat,
    });
    setSelectedId(null);
    setWorkPointMode(false);
  }

  function exportDecisionSummary() {
    const columns = ['区域', '行政区', '住房类型', '月租参考（元）', '通勤估算（分钟）', '步行（分钟）', '公交地铁（分钟）', '换乘次数', '样本数'];
    const rows = results.map((region) => [
      region.name,
      region.district,
      kindLabel(region.kind),
      region.monthlyRent,
      region.commute.totalMinutes,
      region.commute.walkingMinutes,
      region.commute.transitMinutes,
      region.commute.transfers,
      region.sampleCount,
    ]);
    const csv = [columns, ...rows]
      .map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `深圳职住研判-${destination.name}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const customDestination = !destinations.some((item) => item.id === destination.id);

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-block">
          <span className="brand-mark"><Navigation size={20} /></span>
          <div>
            <strong>通勤住</strong>
            <span>深圳区域探索原型</span>
          </div>
        </div>
        <div className="topbar-status">
          <span className="city-chip"><MapPin size={14} />深圳</span>
          <span className="data-chip">2022 官方租金参考</span>
          <button
            type="button"
            className={`view-toggle${executiveView ? ' is-active' : ''}`}
            onClick={() => setExecutiveView((view) => !view)}
            aria-pressed={executiveView}
            title="切换政府演示和个人探索视图"
          >
            {executiveView ? <Landmark size={14} /> : <LayoutDashboard size={14} />}
            {executiveView ? '决策视图' : '用户视图'}
          </button>
        </div>
      </header>

      <div className="workspace">
        <aside className="sidebar">
          <button
            type="button"
            className="mobile-filter-toggle mobile-only"
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <SlidersHorizontal size={17} />
            居住约束
            <span>{filtersOpen ? '收起' : '展开'}</span>
          </button>

          <section className={`filter-panel${filtersOpen ? '' : ' is-collapsed'}`} aria-label="居住区域筛选条件">
            <div className="work-section">
              <div className="section-heading">
                <span><BriefcaseBusiness size={17} />工作地点</span>
                <label className="arrival-control">
                  到岗
                  <input
                    type="time"
                    value={filters.arrivalTime}
                    onChange={(event) => updateFilter('arrivalTime', event.target.value)}
                  />
                </label>
              </div>
              <div className="destination-row">
                <select value={destination.id} onChange={(event) => chooseDestination(event.target.value)}>
                  {destinations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  {customDestination && <option value={destination.id}>地图选点</option>}
                </select>
                <button
                  type="button"
                  className={`icon-button pick-button${workPointMode ? ' is-active' : ''}`}
                  onClick={() => setWorkPointMode((active) => !active)}
                  title="在地图上选择工作地点"
                  aria-label="在地图上选择工作地点"
                >
                  <Crosshair size={18} />
                </button>
              </div>
              <p className="destination-address">{destination.address}</p>
            </div>

            <div className="filter-grid">
              <div className="filter-group room-group">
                <label>户型</label>
                <div className="segmented" aria-label="户型">
                  {(Object.keys(roomLabels) as RoomType[]).map((roomType) => (
                    <button
                      type="button"
                      key={roomType}
                      className={filters.roomType === roomType ? 'is-active' : ''}
                      onClick={() => updateFilter('roomType', roomType)}
                    >
                      {roomLabels[roomType]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="filter-group access-group">
                <label>首段接驳</label>
                <div className="segmented icon-segmented" aria-label="首段接驳方式">
                  {([
                    ['walk', '步行', Footprints],
                    ['bike', '骑行', Bike],
                  ] as const).map(([mode, label, Icon]) => (
                    <button
                      type="button"
                      key={mode}
                      className={filters.accessMode === mode ? 'is-active' : ''}
                      onClick={() => updateFilter('accessMode', mode as AccessMode)}
                    >
                      <Icon size={14} />{label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="filter-group district-group full-row">
                <label htmlFor="district-select">行政区范围</label>
                <select
                  id="district-select"
                  value={filters.district}
                  onChange={(event) => updateFilter('district', event.target.value)}
                >
                  <option value="all">深圳全市（9 区样本）</option>
                  {districtOptions.map((district) => <option key={district} value={district}>{district}</option>)}
                </select>
              </div>

              <div className="filter-group full-row">
                <div className="filter-label-row">
                  <label htmlFor="budget-range">月租预算</label>
                  <div className="number-affix">
                    <span>¥</span>
                    <input
                      aria-label="月租预算金额"
                      type="number"
                      min="1000"
                      max="15000"
                      step="100"
                      value={filters.budget}
                      onChange={(event) => updateFilter('budget', Number(event.target.value))}
                    />
                  </div>
                </div>
                <input
                  id="budget-range"
                  className="range-control"
                  type="range"
                  min="1000"
                  max="10000"
                  step="100"
                  value={Math.min(filters.budget, 10000)}
                  onChange={(event) => updateFilter('budget', Number(event.target.value))}
                />
              </div>

              <div className="filter-group full-row compact-group">
                <label>最长通勤</label>
                <div className="segmented commute-segmented" aria-label="最长通勤时间">
                  {[45, 60, 75, 90].map((minutes) => (
                    <button
                      type="button"
                      key={minutes}
                      className={filters.maxCommute === minutes ? 'is-active' : ''}
                      onClick={() => updateFilter('maxCommute', minutes)}
                    >
                      {minutes} 分
                    </button>
                  ))}
                </div>
              </div>

              <div className="filter-group full-row compact-group">
                <div className="filter-label-row">
                  <label htmlFor="walk-range">最多步行</label>
                  <strong>{filters.maxWalk} 分钟</strong>
                </div>
                <input
                  id="walk-range"
                  className="range-control"
                  type="range"
                  min="8"
                  max="35"
                  step="1"
                  value={filters.maxWalk}
                  onChange={(event) => updateFilter('maxWalk', Number(event.target.value))}
                />
              </div>

              <div className="filter-group full-row housing-kinds">
                <label>住房类型</label>
                <div>
                  {([
                    ['community', '小区', Building2],
                    ['village', '城中村', House],
                  ] as const).map(([kind, label, Icon]) => {
                    const checked = filters.kinds.includes(kind);
                    return (
                      <button
                        type="button"
                        key={kind}
                        className={checked ? 'is-active' : ''}
                        onClick={() => toggleKind(kind)}
                        aria-pressed={checked}
                      >
                        <span className="check-box">{checked && <Check size={12} />}</span>
                        <Icon size={15} />{label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          <section className="results-panel" aria-label="推荐区域">
            {executiveView && (
              <div className="analysis-strip">
                <div className="analysis-strip-heading">
                  <div>
                    <span><Landmark size={14} />职住平衡研判摘要</span>
                    <strong>{destination.name} · {filters.arrivalTime} 到岗</strong>
                  </div>
                  <button
                    type="button"
                    className="export-button"
                    onClick={exportDecisionSummary}
                    title="下载当前研判结果"
                  >
                    <Download size={14} />导出
                  </button>
                </div>
                <div className="analysis-metrics">
                  <div><strong>{analysisSummary.districts}</strong><span>覆盖行政区</span></div>
                  <div><strong>{analysisSummary.eligible}</strong><span>符合约束区域</span></div>
                  <div><strong>{analysisSummary.medianRent ? `¥${formatCurrency(analysisSummary.medianRent)}` : '—'}</strong><span>租金中位 / 月</span></div>
                  <div><strong>{analysisSummary.medianCommute ? `${analysisSummary.medianCommute} 分` : '—'}</strong><span>通勤中位</span></div>
                </div>
                <p className="analysis-source"><Info size={13} />基于 {artifact.meta.referenceYear} 年官方参考价与派生区域样本，通勤为原型估算。</p>
              </div>
            )}
            <div className="results-header">
              <div>
                <h2>{savedOnly ? '已收藏区域' : '候选区域'}</h2>
                <span>{results.length} 个符合当前约束</span>
              </div>
              <button
                type="button"
                className={`saved-toggle${savedOnly ? ' is-active' : ''}`}
                onClick={() => setSavedOnly((value) => !value)}
              >
                <Heart size={15} fill={savedOnly ? 'currentColor' : 'none'} />
                收藏 {favorites.size}
              </button>
            </div>
            <div className="sort-tabs" role="tablist" aria-label="区域排序">
              {sortLabels.map((item) => (
                <button
                  type="button"
                  role="tab"
                  aria-selected={sortMode === item.value}
                  key={item.value}
                  className={sortMode === item.value ? 'is-active' : ''}
                  onClick={() => setSortMode(item.value)}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="results-list">
              {results.map((region) => (
                <ResultCard
                  key={region.id}
                  region={region}
                  selected={selectedId === region.id}
                  favorite={favorites.has(region.id)}
                  onSelect={() => setSelectedId(region.id)}
                  onFavorite={() => toggleFavorite(region.id)}
                />
              ))}
              {results.length === 0 && (
                <div className="empty-state">
                  <Info size={20} />
                  <strong>{savedOnly ? '还没有收藏符合条件的区域' : '当前条件下没有候选区域'}</strong>
                  <p>{savedOnly ? '先返回全部候选，收藏几个想进一步核验的区域。' : '可提高预算、放宽通勤时间或切换骑行接驳。'}</p>
                  {savedOnly && <button type="button" onClick={() => setSavedOnly(false)}>查看全部候选</button>}
                </div>
              )}
            </div>
          </section>
        </aside>

        <section className="map-pane" aria-label="区域地图">
          <ShenzhenMap
            regions={eligible}
            destination={destination}
            selectedId={selectedId}
            workPointMode={workPointMode}
            onSelect={setSelectedId}
            onWorkPoint={setCustomWorkPoint}
          />

          <div className="map-legend" aria-label="地图图例">
            <span><i className="legend-dot community" />小区</span>
            <span><i className="legend-dot village" />城中村</span>
            <span><i className="legend-dot work" />工作地点</span>
          </div>

          {selectedRegion && (
            <div className="selected-summary">
              <div className="selected-summary-heading">
                <div>
                  <span>{kindLabel(selectedRegion.kind)} · {selectedRegion.district}</span>
                  <strong>{selectedRegion.name}</strong>
                </div>
                <button
                  type="button"
                  className={`icon-button${favorites.has(selectedRegion.id) ? ' is-active' : ''}`}
                  onClick={() => toggleFavorite(selectedRegion.id)}
                  title="收藏区域"
                  aria-label="收藏当前区域"
                >
                  <Heart size={17} fill={favorites.has(selectedRegion.id) ? 'currentColor' : 'none'} />
                </button>
              </div>
              <div className="selected-figures">
                <span><b>¥{formatCurrency(selectedRegion.monthlyRent)}</b>/月</span>
                <span><b>{selectedRegion.commute.totalMinutes} 分</b>原型估算</span>
                <span><b>{selectedRegion.commute.transfers} 次</b>换乘</span>
              </div>
              <p><BusFront size={14} /> {selectedRegion.commute.distanceKm} 公里 · {selectedRegion.rentUnit}</p>
            </div>
          )}

          <div className="prototype-note">
            <Clock3 size={14} />
            通勤为区域级原型估算，待高德门到门精算
          </div>
        </section>
      </div>
    </main>
  );
}
