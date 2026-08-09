import { useEffect, useMemo, useState } from 'react';
import {
  Bike,
  BriefcaseBusiness,
  Building2,
  BusFront,
  Check,
  ChevronDown,
  ChevronUp,
  Clock3,
  Crosshair,
  Download,
  Footprints,
  Gauge,
  Heart,
  House,
  Info,
  Landmark,
  LayoutDashboard,
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  Navigation,
  RotateCcw,
  Scale,
  SlidersHorizontal,
  Sparkles,
  TrainFront,
  X,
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
  compared,
  compareDisabled,
  onSelect,
  onFavorite,
  onCompare,
}: {
  region: ExploredRegion;
  selected: boolean;
  favorite: boolean;
  compared: boolean;
  compareDisabled: boolean;
  onSelect: () => void;
  onFavorite: () => void;
  onCompare: () => void;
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
      <button
        type="button"
        className={`icon-button compare-button${compared ? ' is-active' : ''}`}
        onClick={onCompare}
        disabled={compareDisabled}
        aria-label={compared ? `移出对比${region.name}` : `加入对比${region.name}`}
        title={compared ? '移出对比' : compareDisabled ? '最多对比 3 个区域' : '加入对比'}
      >
        <Scale size={16} />
      </button>
    </article>
  );
}

function ComparisonDialog({
  regions,
  onClose,
  onRemove,
}: {
  regions: ExploredRegion[];
  onClose: () => void;
  onRemove: (id: string) => void;
}) {
  const rows: Array<{ label: string; value: (region: ExploredRegion) => string }> = [
    { label: '住房类型', value: (region) => kindLabel(region.kind) },
    { label: '行政区', value: (region) => region.district },
    { label: '月租参考', value: (region) => `¥${formatCurrency(region.monthlyRent)} / 月` },
    { label: '总通勤', value: (region) => `${region.commute.totalMinutes} 分钟` },
    { label: '步行', value: (region) => `${region.commute.walkingMinutes} 分钟` },
    { label: '公交 / 地铁', value: (region) => `${region.commute.transitMinutes} 分钟` },
    { label: '换乘', value: (region) => `${region.commute.transfers} 次` },
    { label: '区域样本', value: (region) => `${region.sampleCount} 个` },
  ];

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="compare-modal" role="dialog" aria-modal="true" aria-labelledby="compare-title" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <div>
            <span className="modal-eyebrow"><Scale size={14} />区域横向对比</span>
            <h2 id="compare-title">把候选放到同一把尺子上</h2>
            <p>所有指标均基于当前工作地点、户型和通勤约束。</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="关闭对比窗口" title="关闭">
            <X size={18} />
          </button>
        </div>
        <div className="compare-table-wrap">
          <div className="compare-table">
            <div className="compare-row compare-row-head">
              <div className="compare-label-cell">指标</div>
              {regions.map((region) => (
                <div className="compare-region-head" key={region.id}>
                  <button type="button" className="remove-compare" onClick={() => onRemove(region.id)} aria-label={`移出对比${region.name}`} title="移出对比">
                    <X size={13} />
                  </button>
                  <span className={`kind-label ${region.kind}`}>{kindLabel(region.kind)}</span>
                  <strong>{region.name}</strong>
                </div>
              ))}
            </div>
            {rows.map((row) => (
              <div className="compare-row" key={row.label}>
                <div className="compare-label-cell">{row.label}</div>
                {regions.map((region) => <div className="compare-value-cell" key={region.id}>{row.value(region)}</div>)}
              </div>
            ))}
          </div>
        </div>
        <div className="modal-footer"><Info size={14} />“参考”与“估算”标签保留原始口径，不能替代房源核验或门到门精算。</div>
      </section>
    </div>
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
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [comparisonOpen, setComparisonOpen] = useState(false);

  const explored = useMemo(
    () => exploreRegions(artifact.regions, destination, filters),
    [destination, filters],
  );
  const eligible = useMemo(() => explored.filter((region) => region.isEligible), [explored]);
  const results = useMemo(
    () => sortRegions(savedOnly ? eligible.filter((region) => favorites.has(region.id)) : eligible, sortMode),
    [eligible, favorites, savedOnly, sortMode],
  );
  const bestRegion = results[0] ?? null;
  const insightRegions = results.slice(0, 4);
  const selectedRegion = eligible.find((region) => region.id === selectedId) ?? null;
  const compareRegions = compareIds
    .map((id) => explored.find((region) => region.id === id))
    .filter((region): region is ExploredRegion => Boolean(region));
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

  useEffect(() => {
    setCompareIds((current) => current.filter((id) => explored.some((region) => region.id === id)));
  }, [explored]);

  function updateFilter<K extends keyof SearchFilters>(key: K, value: SearchFilters[K]) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  function resetFilters() {
    setFilters(initialFilters);
    setSelectedId(null);
    setSavedOnly(false);
    setSortMode('recommended');
    setCompareIds([]);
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

  function toggleCompare(id: string) {
    setCompareIds((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      if (current.length >= 3) return current;
      return [...current, id];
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
          <span className="brand-mark"><Navigation size={22} /></span>
          <div>
            <strong>通勤住</strong>
            <span>深圳职住决策平台</span>
          </div>
          <span className="environment-badge">演示环境</span>
        </div>
        <div className="topbar-scenario">
          <span className="scenario-live-dot" />
          <div>
            <span>当前分析任务</span>
            <strong>{destination.name}</strong>
          </div>
          <i />
          <b>{eligible.length} 个可行区域</b>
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
        <nav className="utility-rail" aria-label="工作台工具">
          <div className="rail-group">
            <button
              type="button"
              className={filtersOpen ? 'is-active' : ''}
              onClick={() => setFiltersOpen((open) => !open)}
              aria-label={filtersOpen ? '收起方案约束' : '展开方案约束'}
              aria-pressed={filtersOpen}
              title={filtersOpen ? '收起方案约束' : '展开方案约束'}
              data-tooltip={filtersOpen ? '收起约束' : '展开约束'}
            >
              {filtersOpen ? <PanelLeftClose size={19} /> : <PanelLeftOpen size={19} />}
            </button>
            <button
              type="button"
              className={savedOnly ? 'is-active' : ''}
              onClick={() => setSavedOnly((value) => !value)}
              aria-label={savedOnly ? '查看全部候选' : '查看收藏区域'}
              aria-pressed={savedOnly}
              title={savedOnly ? '查看全部候选' : '查看收藏区域'}
              data-tooltip={savedOnly ? '全部候选' : '收藏区域'}
            >
              <Heart size={19} fill={savedOnly ? 'currentColor' : 'none'} />
              {favorites.size > 0 && <span className="rail-badge">{favorites.size}</span>}
            </button>
            <button
              type="button"
              className={comparisonOpen ? 'is-active' : ''}
              onClick={() => setComparisonOpen(true)}
              disabled={compareRegions.length === 0}
              aria-label="打开区域对比"
              title={compareRegions.length === 0 ? '请先将候选加入对比' : '打开区域对比'}
              data-tooltip={compareRegions.length === 0 ? '先加入对比' : '区域对比'}
            >
              <Scale size={19} />
              {compareRegions.length > 0 && <span className="rail-badge">{compareRegions.length}</span>}
            </button>
          </div>
          <div className="rail-group rail-group-bottom">
            <button
              type="button"
              onClick={exportDecisionSummary}
              aria-label="下载研判 CSV"
              title="下载研判 CSV"
              data-tooltip="下载 CSV"
            >
              <Download size={19} />
            </button>
            <button
              type="button"
              className={executiveView ? 'is-active' : ''}
              onClick={() => setExecutiveView((view) => !view)}
              aria-label={executiveView ? '切换到用户视图' : '切换到决策视图'}
              aria-pressed={executiveView}
              title={executiveView ? '切换到用户视图' : '切换到决策视图'}
              data-tooltip={executiveView ? '决策视图' : '用户视图'}
            >
              {executiveView ? <Landmark size={19} /> : <LayoutDashboard size={19} />}
            </button>
          </div>
        </nav>

        <aside className={`sidebar${filtersOpen ? ' filters-expanded' : ''}`}>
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
            <div className="filter-headline">
              <div>
                <span>方案约束</span>
                <small>方案 01 · 实时联动地图</small>
              </div>
              <div className="filter-actions">
                <button type="button" className="reset-button" onClick={resetFilters} title="恢复默认筛选条件">
                  <RotateCcw size={14} />重置
                </button>
                <button
                  type="button"
                  className="collapse-button desktop-only"
                  onClick={() => setFiltersOpen((open) => !open)}
                  aria-label={filtersOpen ? '收起方案约束' : '展开方案约束'}
                  title={filtersOpen ? '收起方案约束' : '展开方案约束'}
                >
                  {filtersOpen ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
                </button>
              </div>
            </div>
            <div className="constraint-status">
              <div className="constraint-status-icon"><Gauge size={15} /></div>
              <div>
                <strong>{eligible.length} 个可行区域</strong>
                <span>预算 ¥{formatCurrency(filters.budget)} · 最长通勤 {filters.maxCommute} 分钟</span>
              </div>
              <span className="constraint-status-dot" title="筛选结果已更新" />
            </div>
            <div className={`filter-content${filtersOpen ? '' : ' is-collapsed'}`}>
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
            </div>
          </section>

          <section className={`results-panel${compareRegions.length > 0 ? ' is-comparing' : ''}`} aria-label="推荐区域">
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
                    <Download size={15} />导出研判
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
            {compareRegions.length > 0 && (
              <div className="compare-strip">
                <div><Scale size={14} /><span>对比清单 <strong>{compareRegions.length}/3</strong></span></div>
                <div className="compare-strip-actions">
                  <button type="button" onClick={() => setComparisonOpen(true)}>打开对比</button>
                  <button type="button" className="strip-clear" onClick={() => setCompareIds([])}>清空</button>
                </div>
              </div>
            )}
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
                  compared={compareIds.includes(region.id)}
                  compareDisabled={compareIds.length >= 3 && !compareIds.includes(region.id)}
                  onSelect={() => setSelectedId(region.id)}
                  onFavorite={() => toggleFavorite(region.id)}
                  onCompare={() => toggleCompare(region.id)}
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

          <div className={`map-insight-panel${selectedRegion ? ' is-secondary' : ''}`} aria-label="综合最优方案">
            <div className="map-insight-header">
              <span><Sparkles size={13} />综合最优方案</span>
              <b>实时筛选</b>
            </div>
            {bestRegion ? (
              <>
                <strong className="map-insight-title">{bestRegion.name}</strong>
                <p>{bestRegion.district} · {bestRegion.rentUnit} · 距工作地 {bestRegion.commute.distanceKm} 公里</p>
                <div className="map-insight-metrics">
                  <div><strong>{bestRegion.fitScore}</strong><span>匹配度</span></div>
                  <div><strong>¥{formatCurrency(Math.max(0, filters.budget - bestRegion.monthlyRent))}</strong><span>预算余量 / 月</span></div>
                  <div><strong>{bestRegion.commute.totalMinutes} 分</strong><span>通勤估算</span></div>
                </div>
                <div className="map-insight-score">
                  <span>约束匹配</span>
                  <i><em style={{ width: `${Math.min(100, bestRegion.fitScore)}%` }} /></i>
                  <b>{bestRegion.fitScore}%</b>
                </div>
              </>
            ) : (
              <p className="map-insight-empty">当前条件暂无候选，请放宽预算或通勤约束。</p>
            )}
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

        <aside className="insight-sidebar" aria-label="区域洞察">
          <div className="insight-sidebar-header">
            <div>
              <span>方案洞察</span>
              <h2>职住平衡</h2>
            </div>
            <span className="insight-live-badge"><i />已更新</span>
          </div>

          <section className="insight-hero">
            <div className="insight-section-kicker"><Sparkles size={13} />首选区域</div>
            {bestRegion ? (
              <>
                <div className="insight-hero-title-row">
                  <div>
                    <strong>{bestRegion.name}</strong>
                    <span>{bestRegion.district} · {bestRegion.street}</span>
                  </div>
                  <div className="insight-score-badge"><b>{bestRegion.fitScore}</b><span>匹配分</span></div>
                </div>
                <div className="insight-hero-meta">
                  <span>¥{formatCurrency(bestRegion.monthlyRent)}<small>/月参考</small></span>
                  <span>{bestRegion.commute.totalMinutes}<small>分钟通勤</small></span>
                  <span>{bestRegion.commute.transfers}<small>次换乘</small></span>
                </div>
                <button type="button" className="insight-primary-action" onClick={() => setSelectedId(bestRegion.id)}>
                  <MapPin size={14} />在地图中定位
                </button>
              </>
            ) : (
              <div className="insight-empty">当前没有满足约束的区域。可以适当放宽预算或通勤时间。</div>
            )}
          </section>

          <section className="insight-section">
            <div className="insight-section-heading">
              <div><span>方案覆盖</span><small>{analysisSummary.districts} 个行政区纳入分析</small></div>
              <Gauge size={15} />
            </div>
            <div className="insight-stat-grid">
              <div><strong>{analysisSummary.eligible}</strong><span>候选区域</span></div>
              <div><strong>¥{analysisSummary.medianRent ? formatCurrency(analysisSummary.medianRent) : '—'}</strong><span>租金中位 / 月</span></div>
              <div><strong>{analysisSummary.medianCommute || '—'}<small>{analysisSummary.medianCommute ? ' 分钟' : ''}</small></strong><span>通勤中位</span></div>
              <div><strong>{filters.maxWalk}<small> 分钟</small></strong><span>步行上限</span></div>
            </div>
          </section>

          <section className="insight-section insight-ranking-section">
            <div className="insight-section-heading">
              <div><span>候选排名</span><small>按综合匹配度排序</small></div>
              <span className="insight-count">{results.length}</span>
            </div>
            <div className="insight-ranking-list">
              {insightRegions.map((region, index) => (
                <button type="button" className={`insight-ranking-row${selectedId === region.id ? ' is-active' : ''}`} key={region.id} onClick={() => setSelectedId(region.id)}>
                  <b>{String(index + 1).padStart(2, '0')}</b>
                  <span className="insight-ranking-name"><strong>{region.name}</strong><small>{region.district} · ¥{formatCurrency(region.monthlyRent)}/月</small></span>
                  <span className="insight-ranking-score">{region.fitScore}</span>
                </button>
              ))}
            </div>
          </section>

          <div className="insight-footer-note">
            <Info size={14} />
            <span>租金采用 {artifact.meta.referenceYear} 年官方参考价，通勤时间为区域级原型估算。</span>
          </div>
        </aside>
      </div>
      {comparisonOpen && (
        <ComparisonDialog
          regions={compareRegions}
          onClose={() => setComparisonOpen(false)}
          onRemove={(id) => toggleCompare(id)}
        />
      )}
    </main>
  );
}
