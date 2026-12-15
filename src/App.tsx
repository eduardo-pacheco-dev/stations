import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Breadcrumb,
  BreadcrumbItem,
  Button,
  InlineNotification,
  Pagination,
} from '@carbon/react';
import { Add, Renew } from '@carbon/icons-react';
import { AppHeader } from './components/AppHeader';
import type { AppPage } from './components/AppHeader';
import { ConfigPage } from './components/ConfigPage';
import { ConfirmDeleteModal } from './components/ConfirmDeleteModal';
import { ErbDetailsModal } from './components/ErbDetailsModal';
import { ErbEmptyState } from './components/ErbEmptyState';
import { ErbFormModal } from './components/ErbFormModal';
import { ErbTable } from './components/ErbTable';
import { ErbTableSkeleton } from './components/ErbTableSkeleton';
import { ErbToolbar } from './components/ErbToolbar';
import { StatsTiles } from './components/StatsTiles';
import { ToastStack } from './components/ToastStack';
import {
  DEFAULT_SORT,
  EMPTY_FILTERS,
  PAGE_SIZES,
} from './constants';
import {
  filterErbs,
  formatDateTime,
  pluralize,
  sortErbs,
  summarizeErbs,
} from './lib/erb';
import { sanitizeFiltersWithConfig } from './lib/options';
import { api, isMockMode } from './services/api';
import { getErrorMessage } from './services/errors';
import type {
  ErbConfig,
  ErbFilters,
  ErbRecord,
  ErbSortKey,
  SortDirection,
  ToastKind,
  ToastMessage,
} from './types';

type FormModalState =
  | { mode: 'create'; record: null }
  | { mode: 'edit'; record: ErbRecord };

function pageFromHash(): AppPage {
  return window.location.hash.replace(/^#\/?/, '') === 'configuracoes'
    ? 'configuracoes'
    : 'estacoes';
}

export default function App() {
  const [activePage, setActivePage] = useState<AppPage>(() => pageFromHash());
  const [erbs, setErbs] = useState<ErbRecord[]>([]);
  const [config, setConfig] = useState<ErbConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const [filters, setFilters] = useState<ErbFilters>({ ...EMPTY_FILTERS });
  const [sort, setSort] = useState<{ key: ErbSortKey; direction: SortDirection }>({
    ...DEFAULT_SORT,
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);

  const [formModal, setFormModal] = useState<FormModalState | null>(null);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ErbRecord | null>(null);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastIdRef = useRef(0);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [records, loadedConfig] = await Promise.all([
        api.listarErbs(),
        api.obterConfiguracoes(),
      ]);
      setErbs(records);
      setConfig(loadedConfig);
      setFilters((previous) => sanitizeFiltersWithConfig(previous, loadedConfig));
      setLastSyncedAt(new Date().toISOString());
    } catch (error) {
      setLoadError(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const handleHashChange = () => {
      setActivePage(pageFromHash());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const navigate = useCallback((nextPage: AppPage) => {
    const nextHash = `#${nextPage}`;
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
    setActivePage(nextPage);
    window.scrollTo({ top: 0 });
  }, []);

  const handleConfigChange = useCallback((updated: ErbConfig) => {
    setConfig(updated);
    setFilters((previous) => sanitizeFiltersWithConfig(previous, updated));
    setPage(1);
    setLastSyncedAt(new Date().toISOString());
  }, []);

  const addToast = useCallback((kind: ToastKind, title: string, subtitle?: string) => {
    toastIdRef.current += 1;
    const toast: ToastMessage = { id: toastIdRef.current, kind, title, subtitle };
    setToasts((previous) => [...previous, toast].slice(-4));
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((previous) => previous.filter((toast) => toast.id !== id));
  }, []);

  const summary = useMemo(() => summarizeErbs(erbs), [erbs]);

  const filteredErbs = useMemo(() => filterErbs(erbs, filters), [erbs, filters]);

  const sortedErbs = useMemo(
    () => sortErbs(filteredErbs, sort.key, sort.direction),
    [filteredErbs, sort]
  );

  const totalPages = Math.max(1, Math.ceil(sortedErbs.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRecords = sortedErbs.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const detailsRecord = detailsId
    ? erbs.find((record) => record.id === detailsId) ?? null
    : null;

  const showInitialSkeleton = loading && erbs.length === 0;
  const showInitialError = !loading && loadError !== null && erbs.length === 0;
  const showEmptyDatabase = !loading && loadError === null && erbs.length === 0;
  const showNoResults = erbs.length > 0 && sortedErbs.length === 0;

  const handleOpenCreate = () => {
    setFormModal({ mode: 'create', record: null });
  };

  const handleOpenEdit = (record: ErbRecord) => {
    setDetailsId(null);
    setFormModal({ mode: 'edit', record });
  };

  const handleSaved = (saved: ErbRecord, mode: 'create' | 'edit') => {
    if (mode === 'create') {
      setErbs((previous) => [...previous, saved]);
      setFilters({ ...EMPTY_FILTERS });
      setSort({ ...DEFAULT_SORT });
      setPage(1);
      addToast(
        'success',
        'ERB cadastrada',
        `Site ID ${saved.siteId} · End ID ${saved.endId} — adicionada com sucesso.`
      );
    } else {
      setErbs((previous) =>
        previous.map((record) => (record.id === saved.id ? saved : record))
      );
      addToast(
        'success',
        'ERB atualizada',
        `Site ID ${saved.siteId} · End ID ${saved.endId} — atualizada com sucesso.`
      );
    }
    setFormModal(null);
    setLastSyncedAt(new Date().toISOString());
  };

  const handleDeleted = (record: ErbRecord) => {
    setErbs((previous) => previous.filter((item) => item.id !== record.id));
    setDeleteTarget(null);
    addToast(
      'success',
      'ERB excluída',
      `Site ID ${record.siteId} · End ID ${record.endId} — removida da base.`
    );
    setLastSyncedAt(new Date().toISOString());
  };

  const handleFiltersChange = (nextFilters: ErbFilters) => {
    setFilters(nextFilters);
    setPage(1);
  };

  const handleClearFilters = () => {
    setFilters({ ...EMPTY_FILTERS });
    setPage(1);
  };

  const handleSort = (key: ErbSortKey) => {
    setSort((previous) => {
      if (previous.key === key) {
        return { key, direction: previous.direction === 'ASC' ? 'DESC' : 'ASC' };
      }
      // Datas começam da mais recente; textos e códigos em ordem crescente.
      return { key, direction: key === 'atualizadoEm' ? 'DESC' : 'ASC' };
    });
    setPage(1);
  };

  const handlePageChange = ({ page: nextPage, pageSize: nextPageSize }: {
    page: number;
    pageSize: number;
  }) => {
    if (nextPageSize !== pageSize) {
      setPageSize(nextPageSize);
      setPage(1);
      return;
    }
    setPage(nextPage);
  };

  return (
    <div className="erb-app" id="topo">
      <AppHeader
        currentPage={activePage}
        loading={loading}
        onNavigate={navigate}
        onRefresh={() => void loadData()}
      />

      <main id="main-content" className="erb-main" tabIndex={-1}>
        <div className="erb-page">
          {activePage === 'configuracoes' ? (
            <ConfigPage
              config={config}
              erbs={erbs}
              loading={loading}
              loadError={loadError}
              lastSyncedAt={lastSyncedAt}
              isMockMode={isMockMode}
              onRetry={() => void loadData()}
              onConfigChange={handleConfigChange}
              notify={addToast}
              onNavigateStations={() => navigate('estacoes')}
            />
          ) : (
            <>
          <header className="erb-page__header">
            <Breadcrumb aria-label="Trilha de navegação" noTrailingSlash>
              <BreadcrumbItem href="#topo" onClick={(event) => event.preventDefault()}>
                Operações
              </BreadcrumbItem>
              <BreadcrumbItem isCurrentPage>Estações ERB</BreadcrumbItem>
            </Breadcrumb>

            <div className="erb-page__heading-row">
              <div className="erb-page__heading">
                <h1 className="erb-page__title">Estações Rádio Base</h1>
                <p className="erb-page__subtitle">
                  Cadastre, acompanhe e gerencie as ERBs da sua rede em um só lugar.
                </p>
              </div>
              <div className="erb-page__actions">
                <Button
                  kind="tertiary"
                  size="lg"
                  renderIcon={Renew}
                  onClick={() => void loadData()}
                  disabled={loading}
                >
                  Atualizar
                </Button>
                <Button
                  kind="primary"
                  size="lg"
                  renderIcon={Add}
                  onClick={handleOpenCreate}
                  disabled={!config || loading}
                >
                  Nova ERB
                </Button>
              </div>
            </div>
          </header>

          <StatsTiles summary={summary} loading={loading} />

          <section id="estacoes" className="erb-list-card" aria-labelledby="erb-list-title">
            <div className="erb-list-card__header">
              <div>
                <h2 id="erb-list-title" className="erb-list-card__title">
                  Estações cadastradas
                </h2>
                <p className="erb-list-card__subtitle">
                  Consulte, filtre e gerencie os registros sincronizados com o Google Sheets.
                </p>
              </div>
            </div>

            {config && !showInitialSkeleton && !showInitialError && erbs.length > 0 && (
              <ErbToolbar
                filters={filters}
                config={config}
                onChange={handleFiltersChange}
                onClear={handleClearFilters}
                resultCount={sortedErbs.length}
                totalCount={erbs.length}
                disabled={loading}
              />
            )}

            {loadError && erbs.length > 0 && (
              <div className="erb-list-card__alert">
                <InlineNotification
                  kind="error"
                  lowContrast
                  hideCloseButton
                  title="Não foi possível atualizar os dados"
                  subtitle={`${loadError} Os registros exibidos podem estar desatualizados.`}
                />
              </div>
            )}

            {showInitialSkeleton && <ErbTableSkeleton rows={6} />}

            {showInitialError && (
              <div className="erb-load-error" role="alert">
                <InlineNotification
                  kind="error"
                  lowContrast
                  hideCloseButton
                  title="Não foi possível carregar as estações"
                  subtitle={loadError ?? undefined}
                />
                <Button
                  kind="tertiary"
                  renderIcon={Renew}
                  onClick={() => void loadData()}
                >
                  Tentar novamente
                </Button>
              </div>
            )}

            {showEmptyDatabase && (
              <ErbEmptyState
                variant="empty-database"
                onClearFilters={handleClearFilters}
                onCreate={handleOpenCreate}
              />
            )}

            {showNoResults && (
              <ErbEmptyState
                variant="no-results"
                onClearFilters={handleClearFilters}
                onCreate={handleOpenCreate}
              />
            )}

            {!showInitialSkeleton &&
              !showInitialError &&
              !showEmptyDatabase &&
              !showNoResults &&
              pageRecords.length > 0 && (
                <>
                  <p className="erb-table-hint">
                    Deslize ou role a tabela para o lado para ver todas as colunas.
                  </p>
                  <ErbTable
                    records={pageRecords}
                    sortKey={sort.key}
                    sortDirection={sort.direction}
                    onSort={handleSort}
                    onView={(record) => setDetailsId(record.id)}
                    onEdit={handleOpenEdit}
                    onDelete={(record) => setDeleteTarget(record)}
                  />
                  <div className="erb-pagination">
                    <Pagination
                      id="erb-pagination"
                      page={currentPage}
                      pageSize={pageSize}
                      pageSizes={PAGE_SIZES}
                      totalItems={sortedErbs.length}
                      onChange={handlePageChange}
                      size="md"
                      disabled={loading}
                      backwardText="Página anterior"
                      forwardText="Próxima página"
                      itemsPerPageText="Itens por página:"
                      itemRangeText={(min, max, total) =>
                        `${min}–${max} de ${total} ${pluralize(total, 'item', 'itens')}`
                      }
                      pageRangeText={(_current, total) =>
                        `de ${total} ${pluralize(total, 'página', 'páginas')}`
                      }
                      pageNumberText="Número da página"
                      pageSelectLabelText={(total) => `Selecionar página de ${total}`}
                    />
                  </div>
                </>
              )}
          </section>

          <footer className="erb-footer">
            <span className="erb-footer__item">
              {isMockMode
                ? 'Modo demonstração local — os dados ficam apenas neste navegador.'
                : 'Dados persistidos em planilha do Google Sheets.'}
            </span>
            <span className="erb-footer__item">
              {lastSyncedAt
                ? `Última sincronização: ${formatDateTime(lastSyncedAt)}`
                : 'Aguardando sincronização.'}
            </span>
          </footer>
            </>
          )}
        </div>
      </main>

      {formModal && config && (
        <ErbFormModal
          key={formModal.mode === 'edit' ? formModal.record.id : 'nova-erb'}
          mode={formModal.mode}
          record={formModal.record}
          config={config}
          onClose={() => setFormModal(null)}
          onSaved={handleSaved}
        />
      )}

      {detailsRecord && (
        <ErbDetailsModal
          key={detailsRecord.id}
          record={detailsRecord}
          onClose={() => setDetailsId(null)}
          onEdit={handleOpenEdit}
        />
      )}

      {deleteTarget && (
        <ConfirmDeleteModal
          key={deleteTarget.id}
          record={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onDeleted={handleDeleted}
        />
      )}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
