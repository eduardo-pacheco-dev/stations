import { useCallback, useEffect, useRef, useState } from 'react';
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
import { ErbDetailsPage } from './components/ErbDetailsPage';
import { ErbEmptyState } from './components/ErbEmptyState';
import { ErbFormModal } from './components/ErbFormModal';
import { ErbTable } from './components/ErbTable';
import { ErbTableSkeleton } from './components/ErbTableSkeleton';
import { ErbToolbar } from './components/ErbToolbar';
import { ImportPage } from './components/ImportPage';
import { StatsTiles } from './components/StatsTiles';
import { ToastStack } from './components/ToastStack';
import {
  DEFAULT_SORT,
  EMPTY_FILTERS,
  PAGE_SIZES,
} from './constants';
import { formatDateTime, pluralize } from './lib/erb';
import { sanitizeFiltersWithConfig } from './lib/options';
import { api, isMockMode } from './services/api';
import { getErrorMessage } from './services/errors';
import type {
  ErbConfigWithUsage,
  ErbFilters,
  ErbPagination,
  ErbRecord,
  ErbSortKey,
  ErbSummary,
  SortDirection,
  ToastKind,
  ToastMessage,
} from './types';

const EMPTY_SUMMARY: ErbSummary = {
  total: 0,
  ativas: 0,
  emManutencao: 0,
  inativas: 0,
  planejadas: 0,
  percentualAtivas: 0,
  percentualManutencao: 0,
};

const INITIAL_PAGINATION: ErbPagination = {
  pagina: 1,
  tamanhoPagina: PAGE_SIZES[0],
  totalItens: 0,
  totalPaginas: 1,
};

type FormModalState =
  | { mode: 'create'; record: null }
  | { mode: 'edit'; record: ErbRecord };

interface AppRoute {
  page: AppPage;
  detailsId: string | null;
}

function routeFromHash(): AppRoute {
  const hash = window.location.hash.replace(/^#\/?/, '');
  const [section, ...rest] = hash.split('/');
  if (section === 'configuracoes') {
    return { page: 'configuracoes', detailsId: null };
  }
  if (section === 'importar') {
    return { page: 'importar', detailsId: null };
  }
  if (section === 'estacoes' && rest.length > 0) {
    const rawId = rest.join('/');
    try {
      const detailsId = decodeURIComponent(rawId);
      if (detailsId) {
        return { page: 'estacoes', detailsId };
      }
    } catch {
      // Hash malformado: volta para a listagem.
    }
  }
  return { page: 'estacoes', detailsId: null };
}

export default function App() {
  const [activePage, setActivePage] = useState<AppPage>(() => routeFromHash().page);
  const [detailsId, setDetailsId] = useState<string | null>(() => routeFromHash().detailsId);
  const [erbs, setErbs] = useState<ErbRecord[]>([]);
  const [summary, setSummary] = useState<ErbSummary>(EMPTY_SUMMARY);
  const [pagination, setPagination] = useState<ErbPagination>(INITIAL_PAGINATION);
  const [config, setConfig] = useState<ErbConfigWithUsage | null>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [configError, setConfigError] = useState<string | null>(null);
  const [listLoading, setListLoading] = useState(false);
  const [querying, setQuerying] = useState(false);
  const [listLoaded, setListLoaded] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const [filters, setFilters] = useState<ErbFilters>({ ...EMPTY_FILTERS });
  const [sort, setSort] = useState<{ key: ErbSortKey; direction: SortDirection }>({
    ...DEFAULT_SORT,
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);

  const [formModal, setFormModal] = useState<FormModalState | null>(null);
  const [detailsReloadToken, setDetailsReloadToken] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState<ErbRecord | null>(null);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastIdRef = useRef(0);
  const configRequestRef = useRef(0);
  const listRequestRef = useRef(0);
  const listLoadedRef = useRef(false);
  const staleListRef = useRef(false);

  const loadConfig = useCallback(async (showLoading: boolean) => {
    const requestId = ++configRequestRef.current;
    if (showLoading) {
      setConfigLoading(true);
    }
    try {
      const loaded = await api.obterConfiguracoes();
      if (requestId !== configRequestRef.current) {
        return;
      }
      setConfig(loaded);
      setConfigError(null);
      setFilters((previous) => sanitizeFiltersWithConfig(previous, loaded));
      setLastSyncedAt(new Date().toISOString());
    } catch (error) {
      if (requestId !== configRequestRef.current) {
        return;
      }
      setConfigError(getErrorMessage(error));
    } finally {
      if (requestId === configRequestRef.current) {
        setConfigLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadConfig(true);
  }, [loadConfig]);

  // A listagem busca no servidor apenas a página atual, já filtrada e ordenada.
  useEffect(() => {
    if (activePage !== 'estacoes' || detailsId !== null) {
      return;
    }
    const requestId = ++listRequestRef.current;
    const firstLoad = !listLoadedRef.current;
    if (firstLoad) {
      setListLoading(true);
    } else {
      setQuerying(true);
    }
    setListError(null);

    const timer = window.setTimeout(() => {
      api
        .consultarErbs({
          busca: filters.busca,
          status: filters.status,
          operadora: filters.operadora,
          uf: filters.uf,
          ordenarPor: sort.key,
          direcao: sort.direction,
          pagina: page,
          tamanhoPagina: pageSize,
        })
        .then((result) => {
          if (requestId !== listRequestRef.current) {
            return;
          }
          setErbs(result.registros);
          setPagination(result.paginacao);
          setSummary(result.resumo);
          setListError(null);
          listLoadedRef.current = true;
          setListLoaded(true);
          setLastSyncedAt(new Date().toISOString());
          if (result.paginacao.pagina !== page) {
            setPage(result.paginacao.pagina);
          }
        })
        .catch((error) => {
          if (requestId !== listRequestRef.current) {
            return;
          }
          setListError(getErrorMessage(error));
        })
        .finally(() => {
          if (requestId !== listRequestRef.current) {
            return;
          }
          setListLoading(false);
          setQuerying(false);
        });
    }, firstLoad ? 0 : 200);

    return () => window.clearTimeout(timer);
  }, [
    activePage,
    detailsId,
    filters.busca,
    filters.status,
    filters.operadora,
    filters.uf,
    sort.key,
    sort.direction,
    page,
    pageSize,
    reloadToken,
  ]);

  useEffect(() => {
    const handleHashChange = () => {
      const nextRoute = routeFromHash();
      setActivePage(nextRoute.page);
      setDetailsId(nextRoute.detailsId);
      if (nextRoute.page === 'configuracoes') {
        void loadConfig(false);
      }
      if (
        nextRoute.page === 'estacoes' &&
        nextRoute.detailsId === null &&
        staleListRef.current
      ) {
        staleListRef.current = false;
        setReloadToken((token) => token + 1);
      }
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [loadConfig]);

  const navigate = useCallback(
    (nextPage: AppPage) => {
      const nextHash = `#${nextPage}`;
      if (window.location.hash !== nextHash) {
        window.location.hash = nextHash;
      }
      setActivePage(nextPage);
      setDetailsId(null);
      if (nextPage === 'configuracoes') {
        void loadConfig(false);
      }
      if (nextPage === 'estacoes' && staleListRef.current) {
        staleListRef.current = false;
        setReloadToken((token) => token + 1);
      }
      window.scrollTo({ top: 0 });
    },
    [loadConfig]
  );

  const openDetails = useCallback((id: string) => {
    const nextHash = `#estacoes/${encodeURIComponent(id)}`;
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
    setActivePage('estacoes');
    setDetailsId(id);
    window.scrollTo({ top: 0 });
  }, []);

  const handleRefresh = useCallback(() => {
    void loadConfig(false);
    setReloadToken((token) => token + 1);
    setDetailsReloadToken((token) => token + 1);
  }, [loadConfig]);

  const handleConfigChange = useCallback((updated: ErbConfigWithUsage) => {
    setConfig(updated);
    setFilters((previous) => sanitizeFiltersWithConfig(previous, updated));
    setPage(1);
    setLastSyncedAt(new Date().toISOString());
  }, []);

  const handleImported = useCallback((records: ErbRecord[]) => {
    if (records.length === 0) {
      return;
    }
    // Os lotes importados serão buscados do servidor ao voltar para a listagem.
    staleListRef.current = true;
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

  const loading = configLoading || listLoading || querying;
  const loadError = listError ?? configError;
  const pageRecords = erbs;
  const currentPage = pagination.pagina;

  const showInitialSkeleton =
    activePage === 'estacoes' && !listLoaded && listError === null;
  const showInitialError =
    activePage === 'estacoes' && !listLoaded && listError !== null;
  const showEmptyDatabase =
    activePage === 'estacoes' && listLoaded && !listError && summary.total === 0;
  const showNoResults =
    activePage === 'estacoes' &&
    listLoaded &&
    !listError &&
    summary.total > 0 &&
    pageRecords.length === 0;

  const handleOpenCreate = () => {
    setFormModal({ mode: 'create', record: null });
  };

  const handleOpenEdit = (record: ErbRecord) => {
    setFormModal({ mode: 'edit', record });
  };

  const handleSaved = (saved: ErbRecord, mode: 'create' | 'edit') => {
    if (mode === 'create') {
      setFilters({ ...EMPTY_FILTERS });
      setSort({ ...DEFAULT_SORT });
      setPage(1);
      addToast(
        'success',
        'ERB cadastrada',
        `Site ID ${saved.siteId} · End ID ${saved.endId} — adicionada com sucesso.`
      );
    } else {
      addToast(
        'success',
        'ERB atualizada',
        `Site ID ${saved.siteId} · End ID ${saved.endId} — atualizada com sucesso.`
      );
    }
    setFormModal(null);
    if (mode === 'edit' && detailsId !== null) {
      setDetailsReloadToken((token) => token + 1);
    }
    setReloadToken((token) => token + 1);
    setLastSyncedAt(new Date().toISOString());
  };

  const handleDeleted = (record: ErbRecord) => {
    const wasShowingDetails = detailsId === record.id;
    setDeleteTarget(null);
    addToast(
      'success',
      'ERB excluída',
      `Site ID ${record.siteId} · End ID ${record.endId} — removida da base.`
    );
    setLastSyncedAt(new Date().toISOString());
    if (wasShowingDetails) {
      navigate('estacoes');
    } else {
      setReloadToken((token) => token + 1);
    }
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
        onRefresh={handleRefresh}
      />

      <main id="main-content" className="erb-main" tabIndex={-1}>
        <div className="erb-page">
          {activePage === 'configuracoes' ? (
            <ConfigPage
              config={config}
              loading={configLoading}
              loadError={configError}
              lastSyncedAt={lastSyncedAt}
              isMockMode={isMockMode}
              onRetry={() => void loadConfig(true)}
              onConfigChange={handleConfigChange}
              notify={addToast}
              onNavigateStations={() => navigate('estacoes')}
            />
          ) : activePage === 'importar' ? (
            <ImportPage
              config={config}
              loading={configLoading}
              loadError={configError}
              lastSyncedAt={lastSyncedAt}
              isMockMode={isMockMode}
              onRetry={() => void loadConfig(true)}
              onImported={handleImported}
              onNavigateStations={() => navigate('estacoes')}
            />
          ) : detailsId ? (
            <ErbDetailsPage
              erbId={detailsId}
              refreshToken={detailsReloadToken}
              onBack={() => navigate('estacoes')}
              onEdit={handleOpenEdit}
              onDelete={(record) => setDeleteTarget(record)}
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
                  onClick={handleRefresh}
                  disabled={loading}
                >
                  Atualizar
                </Button>
                <Button
                  kind="primary"
                  size="lg"
                  renderIcon={Add}
                  onClick={handleOpenCreate}
                  disabled={!config || configLoading || listLoading}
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

            {config && !showInitialSkeleton && !showInitialError && summary.total > 0 && (
              <ErbToolbar
                filters={filters}
                config={config}
                onChange={handleFiltersChange}
                onClear={handleClearFilters}
                resultCount={pagination.totalItens}
                totalCount={summary.total}
                disabled={configLoading || listLoading}
              />
            )}

            {loadError && listLoaded && pageRecords.length > 0 && (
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
                  onClick={handleRefresh}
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
                    onView={(record) => openDetails(record.id)}
                    onEdit={handleOpenEdit}
                    onDelete={(record) => setDeleteTarget(record)}
                  />
                  <div className="erb-pagination">
                    <Pagination
                      id="erb-pagination"
                      page={currentPage}
                      pageSize={pageSize}
                      pageSizes={PAGE_SIZES}
                      totalItems={pagination.totalItens}
                      onChange={handlePageChange}
                      size="md"
                      disabled={listLoading || querying}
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
