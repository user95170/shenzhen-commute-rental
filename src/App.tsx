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
  studio: '??',
  oneBedroom: '??',
  twoBedroom: '??',
};

const sortLabels: Array<{ value: SortMode; label: string }> = [
  { value: 'recommended', label: '????' },
  { value: 'rent', label: '????' },
  { value: 'commute', label: '????' },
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
  return kind === 'community' ? '??' : '???';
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
      <button className="result-main" type="button" onClick={onSelect} aria-label={`?????${region.name}`}>
        <div className="result-title-row">
          <div>
            <div className="result-tags">
              <span className={`kind-label ${region.kind}`}>{kindLabel(region.kind)}</span>
              {region.isPareto && <span className="pareto-label">???????</span>}
            </div>
            <h3>{region.name}</h3>
            <p>{region.district} ? {region.street} ? {region.sampleCount} ???</p>
          </div>
        </div>

        <div className="result-metrics">
          <div>
            <strong>?{formatCurrency(region.monthlyRent)}</strong>
            <span>/???</span>
          </div>
          <div>
            <strong>{region.commute.totalMinutes}</strong>
            <span>????</span>
          </div>
          <div>
            <strong>{region.fitScore}</strong>
            <span>???</span>
          </div>
        </div>

        <div className="route-breakdown">
          <span>
            {region.commute.accessMode === 'bike' ? <Bike size={14} /> : <Footprints size={14} />}
            ?? {region.commute.accessMinutes} ?
          </span>
          <span><TrainFront size={14} />??/?? {region.commute.transitMinutes} ?</span>
          <span><Footprints size={14} />?? {region.commute.endWalkMinutes} ?</span>
        </div>
      </button>
      <button
        type="button"
        className={`icon-button favorite-button${favorite ? ' is-active' : ''}`}
        onClick={onFavorite}
        aria-label={favorite ? `????${region.name}` : `??${region.name}`}
        title={favorite ? '????' : '????'}
      >
        <Heart size={18} fill={favorite ? 'currentColor' : 'none'} />
      </button>
      <button
        type="button"
        className={`icon-button compare-button${compared ? ' is-active' : ''}`}
        onClick={onCompare}
        disabled={compareDisabled}
        aria-label={compared ? `????${region.name}` : `????${region.name}`}
        title={compared ? '????' : compareDisabled ? '???? 3 ???' : '????'}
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
    { label: '????', value: (region) => kindLabel(region.kind) },
    { label: '???', value: (region) => region.district },
    { label: '????', value: (region) => `?${formatCurrency(region.monthlyRent)} / ?` },
    { label: '???', value: (region) => `${region.commute.totalMinutes} ??` },
    { label: '??', value: (region) => `${region.commute.walkingMinutes} ??` },
    { label: '?? / ??', value: (region) => `${region.commute.transitMinutes} ??` },
    { label: '??', value: (region) => `${region.commute.transfers} ?` },
    { label: '????', value: (region) => `${region.sampleCount} ?` },
  ];

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="compare-modal" role="dialog" aria-modal="true" aria-labelledby="compare-title" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <div>
            <span className="modal-eyebrow"><Scale size={14} />??????</span>
            <h2 id="compare-title">???????????</h2>
            <p>??????????????????????</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="??????" title="??">
            <X size={18} />
          </button>
        </div>
        <div className="compare-table-wrap">
          <div className="compare-table">
            <div className="compare-row compare-row-head">
              <div className="compare-label-cell">??</div>
              {regions.map((region) => (
                <div className="compare-region-head" key={region.id}>
                  <button type="button" className="remove-compare" onClick={() => onRemove(region.id)} aria-label={`????${region.name}`} title="????">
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
        <div className="modal-footer"><Info size={14} />?????????????????????????????????</div>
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
      name: '????',
      address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      lng,
      lat,
    });
    setSelectedId(null);
    setWorkPointMode(false);
  }

  function exportDecisionSummary() {
    const columns = ['??', '???', '????', '???????', '????????', '??????', '????????', '????', '???'];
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
    link.download = `??????-${destination.name}.csv`;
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
            <strong>???</strong>
            <span>????????</span>
          </div>
          <span className="environment-badge">????</span>
        </div>
        <div className="topbar-scenario">
          <span className="scenario-live-dot" />
          <div>
            <span>??????</span>
            <strong>{destination.name}</strong>
          </div>
          <i />
          <b>{eligible.length} ?????</b>
        </div>
        <div className="topbar-status">
          <span className="city-chip"><MapPin size={14} />??</span>
          <span className="data-chip">2022 ??????</span>
          <button
            type="button"
            className={`view-toggle${executiveView ? ' is-active' : ''}`}
            onClick={() => setExecutiveView((view) => !view)}
            aria-pressed={executiveView}
            title="?????????????"
          >
            {executiveView ? <Landmark size={14} /> : <LayoutDashboard size={14} />}
            {executiveView ? '????' : '????'}
          </button>
        </div>
      </header>

      <div className="workspace">
        <nav className="utility-rail" aria-label="?????">
          <div className="rail-group">
            <button
              type="button"
              className={filtersOpen ? 'is-active' : ''}
              onClick={() => setFiltersOpen((open) => !open)}
              aria-label={filtersOpen ? '??????' : '??????'}
              aria-pressed={filtersOpen}
              title={filtersOpen ? '??????' : '??????'}
              data-tooltip={filtersOpen ? '????' : '????'}
            >
              {filtersOpen ? <PanelLeftClose size={19} /> : <PanelLeftOpen size={19} />}
            </button>
            <button
              type="button"
              className={savedOnly ? 'is-active' : ''}
              onClick={() => setSavedOnly((value) => !value)}
              aria-label={savedOnly ? '??????' : '??????'}
              aria-pressed={savedOnly}
              title={savedOnly ? '??????' : '??????'}
              data-tooltip={savedOnly ? '????' : '????'}
            >
              <Heart size={19} fill={savedOnly ? 'currentColor' : 'none'} />
              {favorites.size > 0 && <span className="rail-badge">{favorites.size}</span>}
            </button>
            <button
              type="button"
              className={comparisonOpen ? 'is-active' : ''}
              onClick={() => setComparisonOpen(true)}
              disabled={compareRegions.length === 0}
              aria-label="??????"
              title={compareRegions.length === 0 ? '?????????' : '??????'}
              data-tooltip={compareRegions.length === 0 ? '?????' : '????'}
            >
              <Scale size={19} />
              {compareRegions.length > 0 && <span className="rail-badge">{compareRegions.length}</span>}
            </button>
          </div>
          <div className="rail-group rail-group-bottom">
            <button
              type="button"
              onClick={exportDecisionSummary}
              aria-label="???? CSV"
              title="???? CSV"
              data-tooltip="?? CSV"
            >
              <Download size={19} />
            </button>
            <button
              type="button"
              className={executiveView ? 'is-active' : ''}
              onClick={() => setExecutiveView((view) => !view)}
              aria-label={executiveView ? '???????' : '???????'}
              aria-pressed={executiveView}
              title={executiveView ? '???????' : '???????'}
              data-tooltip={executiveView ? '????' : '????'}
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
            ????
            <span>{filtersOpen ? '??' : '??'}</span>
          </button>

          <section className={`filter-panel${filtersOpen ? '' : ' is-collapsed'}`} aria-label="????????">
            <div className="filter-headline">
              <div>
                <span>????</span>
                <small>?? 01 ? ??????</small>
              </div>
              <div className="filter-actions">
                <button type="button" className="reset-button" onClick={resetFilters} title="????????">
                  <RotateCcw size={14} />??
                </button>
                <button
                  type="button"
                  className="collapse-button desktop-only"
                  onClick={() => setFiltersOpen((open) => !open)}
                  aria-label={filtersOpen ? '??????' : '??????'}
                  title={filtersOpen ? '??????' : '??????'}
                >
                  {filtersOpen ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
                </button>
              </div>
            </div>
            <div className="constraint-status">
              <div className="constraint-status-icon"><Gauge size={15} /></div>
              <div>
                <strong>{eligible.length} ?????</strong>
                <span>?? ?{formatCurrency(filters.budget)} ? ???? {filters.maxCommute} ??</span>
              </div>
              <span className="constraint-status-dot" title="???????" />
            </div>
            <div className={`filter-content${filtersOpen ? '' : ' is-collapsed'}`}>
              <div className="work-section">
              <div className="section-heading">
                <span><BriefcaseBusiness size={17} />????</span>
                <label className="arrival-control">
                  ??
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
                  {customDestination && <option value={destination.id}>????</option>}
                </select>
                <button
                  type="button"
                  className={`icon-button pick-button${workPointMode ? ' is-active' : ''}`}
                  onClick={() => setWorkPointMode((active) => !active)}
                  title="??????????"
                  aria-label="??????????"
                >
                  <Crosshair size={18} />
                </button>
              </div>
              <p className="destination-address">{destination.address}</p>
              </div>

              <div className="filter-grid">
              <div className="filter-group room-group">
                <label>??</label>
                <div className="segmented" aria-label="??">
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
                <label>????</label>
                <div className="segmented icon-segmented" aria-label="??????">
                  {([
                    ['walk', '??', Footprints],
                    ['bike', '??', Bike],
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
                <label htmlFor="district-select">?????</label>
                <select
                  id="district-select"
                  value={filters.district}
                  onChange={(event) => updateFilter('district', event.target.value)}
                >
                  <option value="all">?????9 ????</option>
                  {districtOptions.map((district) => <option key={district} value={district}>{district}</option>)}
                </select>
              </div>

              <div className="filter-group full-row">
                <div className="filter-label-row">
                  <label htmlFor="budget-range">????</label>
                  <div className="number-affix">
                    <span>?</span>
                    <input
                      aria-label="??????"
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
                <label>????</label>
                <div className="segmented commute-segmented" aria-label="??????">
                  {[45, 60, 75, 90].map((minutes) => (
                    <button
                      type="button"
                      key={minutes}
                      className={filters.maxCommute === minutes ? 'is-active' : ''}
                      onClick={() => updateFilter('maxCommute', minutes)}
                    >
                      {minutes} ?
                    </button>
                  ))}
                </div>
              </div>

              <div className="filter-group full-row compact-group">
                <div className="filter-label-row">
                  <label htmlFor="walk-range">????</label>
                  <strong>{filters.maxWalk} ??</strong>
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
                <label>????</label>
                <div>
                  {([
                    ['community', '??', Building2],
                    ['village', '???', House],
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

          <section className={`results-panel${compareRegions.length > 0 ? ' is-comparing' : ''}`} aria-label="????">
            {executiveView && (
              <div className="analysis-strip">
                <div className="analysis-strip-heading">
                  <div>
                    <span><Landmark size={14} />????????</span>
                    <strong>{destination.name} ? {filters.arrivalTime} ??</strong>
                  </div>
                  <button
                    type="button"
                    className="export-button"
                    onClick={exportDecisionSummary}
                    title="????????"
                  >
                    <Download size={15} />????
                  </button>
                </div>
                <div className="analysis-metrics">
                  <div><strong>{analysisSummary.districts}</strong><span>?????</span></div>
                  <div><strong>{analysisSummary.eligible}</strong><span>??????</span></div>
                  <div><strong>{analysisSummary.medianRent ? `?${formatCurrency(analysisSummary.medianRent)}` : '?'}</strong><span>???? / ?</span></div>
                  <div><strong>{analysisSummary.medianCommute ? `${analysisSummary.medianCommute} ?` : '?'}</strong><span>????</span></div>
                </div>
                <p className="analysis-source"><Info size={13} />?? {artifact.meta.referenceYear} ??????????????????????</p>
              </div>
            )}
            <div className="results-header">
              <div>
                <h2>{savedOnly ? '?????' : '????'}</h2>
                <span>{results.length} ???????</span>
              </div>
              <button
                type="button"
                className={`saved-toggle${savedOnly ? ' is-active' : ''}`}
                onClick={() => setSavedOnly((value) => !value)}
              >
                <Heart size={15} fill={savedOnly ? 'currentColor' : 'none'} />
                ?? {favorites.size}
              </button>
            </div>
            {compareRegions.length > 0 && (
              <div className="compare-strip">
                <div><Scale size={14} /><span>???? <strong>{compareRegions.length}/3</strong></span></div>
                <div className="compare-strip-actions">
                  <button type="button" onClick={() => setComparisonOpen(true)}>????</button>
                  <button type="button" className="strip-clear" onClick={() => setCompareIds([])}>??</button>
                </div>
              </div>
            )}
            <div className="sort-tabs" role="tablist" aria-label="????">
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
                  <strong>{savedOnly ? '????????????' : '???????????'}</strong>
                  <p>{savedOnly ? '??????????????????????' : '????????????????????'}</p>
                  {savedOnly && <button type="button" onClick={() => setSavedOnly(false)}>??????</button>}
                </div>
              )}
            </div>
          </section>
        </aside>

        <section className="map-pane" aria-label="????">
          <ShenzhenMap
            regions={eligible}
            destination={destination}
            selectedId={selectedId}
            workPointMode={workPointMode}
            onSelect={setSelectedId}
            onWorkPoint={setCustomWorkPoint}
          />

          <div className="map-legend" aria-label="????">
            <span><i className="legend-dot community" />??</span>
            <span><i className="legend-dot village" />???</span>
            <span><i className="legend-dot work" />????</span>
          </div>

          <div className={`map-insight-panel${selectedRegion ? ' is-secondary' : ''}`} aria-label="??????">
            <div className="map-insight-header">
              <span><Sparkles size={13} />??????</span>
              <b>????</b>
            </div>
            {bestRegion ? (
              <>
                <strong className="map-insight-title">{bestRegion.name}</strong>
                <p>{bestRegion.district} ? {bestRegion.rentUnit} ? ???? {bestRegion.commute.distanceKm} ??</p>
                <div className="map-insight-metrics">
                  <div><strong>{bestRegion.fitScore}</strong><span>???</span></div>
                  <div><strong>?{formatCurrency(Math.max(0, filters.budget - bestRegion.monthlyRent))}</strong><span>???? / ?</span></div>
                  <div><strong>{bestRegion.commute.totalMinutes} ?</strong><span>????</span></div>
                </div>
                <div className="map-insight-score">
                  <span>????</span>
                  <i><em style={{ width: `${Math.min(100, bestRegion.fitScore)}%` }} /></i>
                  <b>{bestRegion.fitScore}%</b>
                </div>
              </>
            ) : (
              <p className="map-insight-empty">????????????????????</p>
            )}
          </div>

          {selectedRegion && (
            <div className="selected-summary">
              <div className="selected-summary-heading">
                <div>
                  <span>{kindLabel(selectedRegion.kind)} ? {selectedRegion.district}</span>
                  <strong>{selectedRegion.name}</strong>
                </div>
                <button
                  type="button"
                  className={`icon-button${favorites.has(selectedRegion.id) ? ' is-active' : ''}`}
                  onClick={() => toggleFavorite(selectedRegion.id)}
                  title="????"
                  aria-label="??????"
                >
                  <Heart size={17} fill={favorites.has(selectedRegion.id) ? 'currentColor' : 'none'} />
                </button>
              </div>
              <div className="selected-figures">
                <span><b>?{formatCurrency(selectedRegion.monthlyRent)}</b>/?</span>
                <span><b>{selectedRegion.commute.totalMinutes} ?</b>????</span>
                <span><b>{selectedRegion.commute.transfers} ?</b>??</span>
              </div>
              <p><BusFront size={14} /> {selectedRegion.commute.distanceKm} ?? ? {selectedRegion.rentUnit}</p>
            </div>
          )}

          <div className="prototype-note">
            <Clock3 size={14} />
            ???????????????????
          </div>
        </section>

        <aside className="insight-sidebar" aria-label="????">
          <div className="insight-sidebar-header">
            <div>
              <span>????</span>
              <h2>????</h2>
            </div>
            <span className="insight-live-badge"><i />???</span>
          </div>

          <section className="insight-hero">
            <div className="insight-section-kicker"><Sparkles size={13} />????</div>
            {bestRegion ? (
              <>
                <div className="insight-hero-title-row">
                  <div>
                    <strong>{bestRegion.name}</strong>
                    <span>{bestRegion.district} ? {bestRegion.street}</span>
                  </div>
                  <div className="insight-score-badge"><b>{bestRegion.fitScore}</b><span>???</span></div>
                </div>
                <div className="insight-hero-meta">
                  <span>?{formatCurrency(bestRegion.monthlyRent)}<small>/???</small></span>
                  <span>{bestRegion.commute.totalMinutes}<small>????</small></span>
                  <span>{bestRegion.commute.transfers}<small>???</small></span>
                </div>
                <button type="button" className="insight-primary-action" onClick={() => setSelectedId(bestRegion.id)}>
                  <MapPin size={14} />??????
                </button>
              </>
            ) : (
              <div className="insight-empty">??????????????????????????</div>
            )}
          </section>

          <section className="insight-section">
            <div className="insight-section-heading">
              <div><span>????</span><small>{analysisSummary.districts} ????????</small></div>
              <Gauge size={15} />
            </div>
            <div className="insight-stat-grid">
              <div><strong>{analysisSummary.eligible}</strong><span>????</span></div>
              <div><strong>?{analysisSummary.medianRent ? formatCurrency(analysisSummary.medianRent) : '?'}</strong><span>???? / ?</span></div>
              <div><strong>{analysisSummary.medianCommute || '?'}<small>{analysisSummary.medianCommute ? ' ??' : ''}</small></strong><span>????</span></div>
              <div><strong>{filters.maxWalk}<small> ??</small></strong><span>????</span></div>
            </div>
          </section>

          <section className="insight-section insight-ranking-section">
            <div className="insight-section-heading">
              <div><span>????</span><small>????????</small></div>
              <span className="insight-count">{results.length}</span>
            </div>
            <div className="insight-ranking-list">
              {insightRegions.map((region, index) => (
                <button type="button" className={`insight-ranking-row${selectedId === region.id ? ' is-active' : ''}`} key={region.id} onClick={() => setSelectedId(region.id)}>
                  <b>{String(index + 1).padStart(2, '0')}</b>
                  <span className="insight-ranking-name"><strong>{region.name}</strong><small>{region.district} ? ?{formatCurrency(region.monthlyRent)}/?</small></span>
                  <span className="insight-ranking-score">{region.fitScore}</span>
                </button>
              ))}
            </div>
          </section>

          <div className="insight-footer-note">
            <Info size={14} />
            <span>???? {artifact.meta.referenceYear} ????????????????????</span>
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
