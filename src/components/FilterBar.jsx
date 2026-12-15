import React, { useState } from 'react';
import { Search, SlidersHorizontal, LayoutGrid, List, ChevronDown, Archive, ArchiveRestore, X } from 'lucide-react';

const PRIMARY_FILTERS = [
  { id: 'all', label: 'Todos', countKey: 'all' },
  { id: 'week', label: 'Esta semana', countKey: 'week' },
  { id: 'completed', label: 'Completados', countKey: 'completed' },
];

const SECONDARY_FILTERS = [
  { id: 'pending', label: 'Pendientes', countKey: 'pending', aria: 'Filtrar por exámenes pendientes' },
  { id: 'critical', label: 'Urgentes <24h', countKey: 'critical', aria: 'Filtrar por exámenes urgentes' },
  { id: 'finalized', label: 'Finalizados', countKey: 'finalized', aria: 'Filtrar por exámenes finalizados' },
  { id: 'archived', label: 'Archivados', countKey: 'archived', aria: 'Filtrar por exámenes archivados' },
];

const SORT_OPTIONS = [
  { value: 'nearest', label: 'Más próximo' },
  { value: 'furthest', label: 'Más lejano' },
  { value: 'subject', label: 'Materia (A-Z)' },
  { value: 'studyProgress', label: '% estudiado' },
];

/**
 * FilterBar v3: 3 filtros visibles + "Más filtros" que despliega el resto
 * (búsqueda, materia, orden, vista, filtros secundarios y acciones en lote).
 */
export function FilterBar({
  searchQuery,
  setSearchQuery,
  activeFilter,
  setActiveFilter,
  selectedSubject,
  setSelectedSubject,
  sortBy,
  setSortBy,
  viewMode,
  setViewMode,
  availableSubjects,
  counts,
  hideFinalized = false,
  setHideFinalized,
  onArchiveAllFinalized,
  onRestoreAllArchived,
}) {
  const hiddenActiveCount =
    (SECONDARY_FILTERS.some((f) => f.id === activeFilter) || activeFilter === 'subject' ? 1 : 0) +
    (searchQuery ? 1 : 0) +
    (hideFinalized ? 1 : 0);

  const [moreOpen, setMoreOpen] = useState(() => hiddenActiveCount > 0);

  const selectFilter = (id) => {
    setActiveFilter(id);
    setSelectedSubject('all');
  };

  const chipBase =
    'inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-sm font-medium border whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70';
  const chipOn = 'bg-accent-soft border-indigo-500/40 text-text-primary cursor-pointer';
  const chipOff = 'border-subtle text-text-secondary hover:text-text-primary hover:border-border-strong cursor-pointer';
  const chipDisabled = 'border-subtle text-text-muted opacity-50 cursor-not-allowed';

  const controlClass =
    'h-9 rounded-lg bg-surface-base border border-subtle text-sm text-text-primary transition-colors duration-150 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70';

  return (
    <div className="flex flex-col gap-3">
      {/* Fila principal */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-1 px-1 py-0.5">
        {PRIMARY_FILTERS.map((f) => {
          const active = activeFilter === f.id && (f.id !== 'all' || selectedSubject === 'all');
          const count = counts[f.countKey] ?? 0;
          const disabled = f.id !== 'all' && count === 0;
          return (
            <button
              key={f.id}
              type="button"
              disabled={disabled}
              onClick={() => selectFilter(f.id)}
              aria-pressed={active}
              className={`focus-visible:outline-none ${chipBase} ${disabled ? chipDisabled : active ? chipOn : chipOff}`}
            >
              {f.label}
              <span className={`tabular ${active ? 'text-text-secondary' : 'text-text-muted'}`}>({count})</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          aria-expanded={moreOpen}
          aria-controls="more-filters-panel"
          className={`focus-visible:outline-none ${chipBase} border-dashed ${
            hiddenActiveCount > 0 ? chipOn : moreOpen ? 'border-border-strong text-text-primary cursor-pointer' : chipOff
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Más filtros
          {hiddenActiveCount > 0 && <span className="tabular">· {hiddenActiveCount}</span>}
          <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${moreOpen ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {/* Panel desplegable */}
      <div
        id="more-filters-panel"
        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
          moreOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
        inert={!moreOpen}
      >
        <div className="overflow-hidden">
          <div className="rounded-2xl bg-surface-card border border-subtle p-4 flex flex-col gap-4">
            {/* Búsqueda + materia + orden + vista */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1 min-w-0">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted pointer-events-none" />
                <input
                  type="text"
                  id="exam-search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar materia, examen o tema…"
                  aria-label="Buscar exámenes por materia, título o tema"
                  className={`${controlClass} w-full pl-9 pr-9 placeholder:text-text-muted`}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-text-muted hover:text-text-primary transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex gap-2.5">
                {availableSubjects.length > 0 && (
                  <div className="relative flex-1 sm:flex-initial">
                    <select
                      value={selectedSubject}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedSubject(val);
                        if (val === 'all') {
                          if (activeFilter === 'subject') setActiveFilter('all');
                        } else {
                          setActiveFilter('subject');
                        }
                      }}
                      aria-label="Filtrar por materia académica"
                      className={`${controlClass} w-full sm:w-44 pl-3 pr-8 appearance-none cursor-pointer`}
                    >
                      <option value="all">Todas las materias</option>
                      {availableSubjects.map((sub) => (
                        <option key={sub} value={sub}>
                          {sub}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-muted pointer-events-none" />
                  </div>
                )}

                <div className="relative flex-1 sm:flex-initial">
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    aria-label="Criterio de ordenación de exámenes"
                    className={`${controlClass} w-full sm:w-40 pl-3 pr-8 appearance-none cursor-pointer`}
                  >
                    {SORT_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-muted pointer-events-none" />
                </div>

                <div className="flex items-center p-0.5 rounded-lg border border-subtle shrink-0 h-9" role="group" aria-label="Disposición">
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    aria-label="Vista de cuadrícula"
                    aria-pressed={viewMode === 'grid'}
                    className={`p-1.5 rounded-md transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 ${
                      viewMode === 'grid' ? 'bg-surface-elevated text-text-primary' : 'text-text-muted hover:text-text-primary'
                    }`}
                  >
                    <LayoutGrid className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    aria-label="Vista de lista"
                    aria-pressed={viewMode === 'list'}
                    className={`p-1.5 rounded-md transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 ${
                      viewMode === 'list' ? 'bg-surface-elevated text-text-primary' : 'text-text-muted hover:text-text-primary'
                    }`}
                  >
                    <List className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Filtros secundarios */}
            <div className="flex flex-wrap items-center gap-2">
              {SECONDARY_FILTERS.map((f) => {
                const active = activeFilter === f.id;
                const count = counts[f.countKey] ?? 0;
                const disabled = count === 0;
                return (
                  <button
                    key={f.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => selectFilter(f.id)}
                    aria-pressed={active}
                    aria-label={f.aria}
                    className={`focus-visible:outline-none ${chipBase} ${disabled ? chipDisabled : active ? chipOn : chipOff}`}
                  >
                    {f.label} <span className="tabular text-text-muted">({count})</span>
                  </button>
                );
              })}

              {setHideFinalized && (
                <button
                  type="button"
                  onClick={() => setHideFinalized((prev) => !prev)}
                  aria-pressed={hideFinalized}
                  aria-label={hideFinalized ? 'Ocultando exámenes finalizados' : 'Ocultar exámenes finalizados'}
                  className={`focus-visible:outline-none ${chipBase} ${hideFinalized ? chipOn : chipOff}`}
                >
                  {hideFinalized ? 'Ocultando finalizados' : 'Ocultar finalizados'}
                </button>
              )}
            </div>

            {/* Acciones en lote */}
            {((counts.finalized > 0 && activeFilter !== 'archived' && onArchiveAllFinalized) ||
              (activeFilter === 'archived' && counts.archived > 0 && onRestoreAllArchived)) && (
              <div className="flex flex-wrap gap-2 pt-3 border-t border-subtle">
                {counts.finalized > 0 && activeFilter !== 'archived' && onArchiveAllFinalized && (
                  <button
                    type="button"
                    onClick={onArchiveAllFinalized}
                    aria-label={`Archivar todos los ${counts.finalized} exámenes concluidos`}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium text-text-secondary hover:text-text-primary hover:bg-surface-subtle transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
                  >
                    <Archive className="w-4 h-4" />
                    Archivar concluidos ({counts.finalized})
                  </button>
                )}
                {activeFilter === 'archived' && counts.archived > 0 && onRestoreAllArchived && (
                  <button
                    type="button"
                    onClick={onRestoreAllArchived}
                    aria-label="Restaurar todos los exámenes archivados a la lista activa"
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium text-text-secondary hover:text-text-primary hover:bg-surface-subtle transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
                  >
                    <ArchiveRestore className="w-4 h-4" />
                    Desarchivar todos ({counts.archived})
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
