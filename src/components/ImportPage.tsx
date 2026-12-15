import { useEffect, useRef, useState } from 'react';
import type { SyntheticEvent } from 'react';
import {
  Breadcrumb,
  BreadcrumbItem,
  Button,
  FileUploader,
  InlineLoading,
  InlineNotification,
  ProgressBar,
  SkeletonText,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
  Tag,
  Tile,
} from '@carbon/react';
import { ArrowLeft, Download, Reset, Upload } from '@carbon/icons-react';
import {
  IMPORT_BATCH_SIZE,
  IMPORT_COLUMNS,
  ImportFileError,
  MAX_IMPORT_FILE_SIZE,
  buildImportErrorReportCsv,
  createTemplateCsv,
  createTemplateXlsx,
  describeImportError,
  parseImportFile,
  prepareImportRows,
} from '../lib/import';
import type { ParsedImportFile } from '../lib/import';
import { formatDateTime, pluralize } from '../lib/erb';
import { api } from '../services/api';
import { getErrorMessage } from '../services/errors';
import type {
  ErbConfig,
  ErbImportRowError,
  ErbRecord,
} from '../types';

type ImportStatus =
  | 'idle'
  | 'reading'
  | 'ready'
  | 'importing'
  | 'completed'
  | 'completed_with_errors'
  | 'cancelled'
  | 'error';

type TagType = 'gray' | 'blue' | 'purple' | 'green' | 'red' | 'cool-gray';

interface ImportPageProps {
  config: ErbConfig | null;
  loading: boolean;
  loadError: string | null;
  lastSyncedAt: string | null;
  isMockMode: boolean;
  onRetry: () => void;
  onImported: (records: ErbRecord[]) => void;
  onNavigateStations: () => void;
}

const STATUS_META: Record<ImportStatus, { label: string; tagType: TagType }> = {
  idle: { label: 'Aguardando arquivo', tagType: 'gray' },
  reading: { label: 'Lendo arquivo', tagType: 'blue' },
  ready: { label: 'Pronto para importar', tagType: 'purple' },
  importing: { label: 'Importando', tagType: 'blue' },
  completed: { label: 'Concluído', tagType: 'green' },
  completed_with_errors: { label: 'Concluído com erros', tagType: 'red' },
  cancelled: { label: 'Cancelado', tagType: 'cool-gray' },
  error: { label: 'Erro', tagType: 'red' },
};

function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadTemplate(format: 'xlsx' | 'csv'): void {
  if (format === 'xlsx') {
    const bytes = createTemplateXlsx();
    const buffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength
    ) as ArrayBuffer;
    triggerDownload(
      new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
      'modelo-importacao-erbs.xlsx'
    );
    return;
  }
  triggerDownload(
    new Blob([createTemplateCsv()], { type: 'text/csv;charset=utf-8' }),
    'modelo-importacao-erbs.csv'
  );
}

export function ImportPage({
  config,
  loading,
  loadError,
  lastSyncedAt,
  isMockMode,
  onRetry,
  onImported,
  onNavigateStations,
}: ImportPageProps) {
  const [status, setStatus] = useState<ImportStatus>('idle');
  const [uploaderKey, setUploaderKey] = useState(0);
  const [parsedFile, setParsedFile] = useState<ParsedImportFile | null>(null);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [importErrors, setImportErrors] = useState<ErbImportRowError[]>([]);
  const [totalRows, setTotalRows] = useState(0);
  const [importedCount, setImportedCount] = useState(0);
  const [batchNumber, setBatchNumber] = useState(0);
  const [totalBatches, setTotalBatches] = useState(0);
  const [cancelRequested, setCancelRequested] = useState(false);

  const mountedRef = useRef(true);
  const parseRequestRef = useRef(0);
  const importRequestRef = useRef(0);
  const cancelRequestedRef = useRef(false);
  const importingRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      parseRequestRef.current += 1;
    };
  }, []);

  const processedCount = Math.min(totalRows, importedCount + importErrors.length);
  const pendingCount = Math.max(0, totalRows - processedCount);
  const percent = totalRows > 0 ? Math.min(100, Math.floor((processedCount / totalRows) * 100)) : 0;
  const isImporting = status === 'importing';

  const resetState = (clearUploader: boolean) => {
    parseRequestRef.current += 1;
    cancelRequestedRef.current = false;
    setParsedFile(null);
    setFatalError(null);
    setImportErrors([]);
    setTotalRows(0);
    setImportedCount(0);
    setBatchNumber(0);
    setTotalBatches(0);
    setCancelRequested(false);
    setStatus('idle');
    if (clearUploader) {
      setUploaderKey((previous) => previous + 1);
    }
  };

  const handleFile = async (file: File) => {
    if (importingRef.current) {
      return;
    }
    parseRequestRef.current += 1;
    const requestId = parseRequestRef.current;
    cancelRequestedRef.current = false;
    setParsedFile(null);
    setFatalError(null);
    setImportErrors([]);
    setTotalRows(0);
    setImportedCount(0);
    setBatchNumber(0);
    setTotalBatches(0);
    setCancelRequested(false);
    setStatus('reading');

    try {
      const parsed = await parseImportFile(file);
      if (!mountedRef.current || parseRequestRef.current !== requestId) {
        return;
      }
      setParsedFile(parsed);
      setTotalRows(parsed.totalRows);
      setStatus('ready');
    } catch (error) {
      if (!mountedRef.current || parseRequestRef.current !== requestId) {
        return;
      }
      setFatalError(
        error instanceof ImportFileError
          ? error.message
          : 'Não foi possível ler o arquivo. Verifique se ele é um CSV ou Excel válido.'
      );
      setStatus('error');
    }
  };

  const handleAddFiles = (
    _event: SyntheticEvent<HTMLElement>,
    content: { addedFiles: Array<File & { invalidFileType?: boolean }> }
  ) => {
    const file = content.addedFiles[0];
    if (file) {
      void handleFile(file);
    }
  };

  const handleDeleteFile = () => {
    if (importingRef.current) {
      return;
    }
    resetState(true);
  };

  const handleReset = () => {
    if (importingRef.current) {
      return;
    }
    resetState(true);
  };

  const handleStartImport = async () => {
    if (!parsedFile || !config || importingRef.current) {
      return;
    }
    importingRef.current = true;
    importRequestRef.current += 1;
    const requestId = importRequestRef.current;
    cancelRequestedRef.current = false;
    setCancelRequested(false);

    const prepared = prepareImportRows(parsedFile.rows, config);
    const total = parsedFile.totalRows;
    const batches = Math.ceil(prepared.valid.length / IMPORT_BATCH_SIZE);
    setTotalRows(total);
    setImportErrors(prepared.errors);
    setImportedCount(0);
    setBatchNumber(0);
    setTotalBatches(batches);
    setFatalError(null);
    setStatus('importing');

    if (prepared.valid.length === 0) {
      importingRef.current = false;
      if (mountedRef.current && importRequestRef.current === requestId) {
        setStatus('completed_with_errors');
      }
      return;
    }

    let imported = 0;
    let completedBatches = 0;
    const collectedErrors: ErbImportRowError[] = [...prepared.errors];

    try {
      for (let offset = 0; offset < prepared.valid.length; offset += IMPORT_BATCH_SIZE) {
        if (cancelRequestedRef.current || !mountedRef.current) {
          break;
        }
        const batch = prepared.valid.slice(offset, offset + IMPORT_BATCH_SIZE);
        completedBatches += 1;
        if (mountedRef.current && importRequestRef.current === requestId) {
          setBatchNumber(completedBatches);
        }

        const result = await api.importarErbs(
          batch.map((item) => ({ linha: item.linha, dados: item.input }))
        );

        imported += result.registros.length;
        collectedErrors.push(...result.erros);
        if (result.registros.length > 0) {
          onImported(result.registros);
        }

        if (mountedRef.current && importRequestRef.current === requestId) {
          setImportedCount(imported);
          setImportErrors([...collectedErrors]);
        }
      }

      importingRef.current = false;
      if (!mountedRef.current || importRequestRef.current !== requestId) {
        return;
      }
      const processed = imported + collectedErrors.length;
      if (cancelRequestedRef.current && processed < total) {
        setStatus('cancelled');
      } else {
        setStatus(collectedErrors.length > 0 ? 'completed_with_errors' : 'completed');
      }
    } catch (error) {
      importingRef.current = false;
      if (!mountedRef.current || importRequestRef.current !== requestId) {
        return;
      }
      setFatalError(getErrorMessage(error));
      setStatus('error');
    }
  };

  const handleCancelImport = () => {
    if (!importingRef.current) {
      return;
    }
    cancelRequestedRef.current = true;
    setCancelRequested(true);
  };

  const handleDownloadErrorReport = () => {
    triggerDownload(
      new Blob([buildImportErrorReportCsv(importErrors)], { type: 'text/csv;charset=utf-8' }),
      'relatorio-erros-importacao.csv'
    );
  };

  const meta = STATUS_META[status];
  const statusLabel =
    status === 'importing' && cancelRequested ? 'Cancelando...' : meta.label;

  const statusMessage = (() => {
    switch (status) {
      case 'idle':
        return 'Nenhum arquivo enviado. Selecione uma planilha .xlsx, .xls ou .csv para começar.';
      case 'reading':
        return 'Lendo e validando a estrutura do arquivo...';
      case 'ready':
        return `Arquivo lido: ${totalRows} ${pluralize(totalRows, 'linha pronta', 'linhas prontas')} para importar. Revise a pré-visualização e clique em "Importar ${totalRows} ${pluralize(totalRows, 'linha', 'linhas')}".`;
      case 'importing':
        if (cancelRequested) {
          return 'Cancelando após concluir o lote atual...';
        }
        return batchNumber === 0
          ? 'Validando as linhas e preparando os lotes...'
          : `Processando lote ${batchNumber} de ${totalBatches}...`;
      case 'completed':
        return `${importedCount} ${pluralize(importedCount, 'ERB importada', 'ERBs importadas')} com sucesso.`;
      case 'completed_with_errors':
        return `${importedCount} ${pluralize(importedCount, 'ERB importada', 'ERBs importadas')}; ${importErrors.length} ${pluralize(importErrors.length, 'linha não foi importada', 'linhas não foram importadas')} por conterem erros. Veja os detalhes abaixo.`;
      case 'cancelled':
        return `Importação cancelada. ${importedCount} ${pluralize(importedCount, 'ERB importada', 'ERBs importadas')} até o momento; ${pendingCount} ${pluralize(pendingCount, 'linha ficou pendente', 'linhas ficaram pendentes')}.`;
      case 'error':
        return fatalError ?? 'Não foi possível concluir a importação.';
      default:
        return '';
    }
  })();

  const showProgress =
    totalRows > 0 &&
    ['importing', 'completed', 'completed_with_errors', 'cancelled', 'error'].includes(status);
  const progressStatus =
    status === 'completed'
      ? 'finished'
      : status === 'completed_with_errors' || status === 'error'
        ? 'error'
        : 'active';
  const uploaderFilenameStatus: 'edit' | 'uploading' | 'complete' =
    status === 'importing'
      ? 'uploading'
      : status === 'completed' || status === 'completed_with_errors'
        ? 'complete'
        : 'edit';

  const previewRows = parsedFile ? parsedFile.rows.slice(0, 5) : [];
  const ignoredPreview = parsedFile?.ignoredHeaders.slice(0, 5).join(', ') ?? '';
  const ignoredExtra = parsedFile ? parsedFile.ignoredHeaders.length - 5 : 0;

  return (
    <>
      <header className="erb-page__header">
        <Breadcrumb aria-label="Trilha de navegação" noTrailingSlash>
          <BreadcrumbItem
            href="#estacoes"
            onClick={(event) => {
              event.preventDefault();
              onNavigateStations();
            }}
          >
            Operações
          </BreadcrumbItem>
          <BreadcrumbItem isCurrentPage>Importar dados</BreadcrumbItem>
        </Breadcrumb>

        <div className="erb-page__heading-row">
          <div className="erb-page__heading">
            <h1 className="erb-page__title">Importar dados em massa</h1>
            <p className="erb-page__subtitle">
              Envie uma planilha CSV ou Excel para cadastrar várias ERBs de uma vez e acompanhe
              o status de cada etapa.
            </p>
          </div>
          <div className="erb-page__actions">
            <Button
              kind="tertiary"
              size="lg"
              renderIcon={ArrowLeft}
              onClick={onNavigateStations}
              disabled={isImporting}
            >
              Voltar para estações
            </Button>
          </div>
        </div>
      </header>

      {loadError && config && (
        <div className="erb-config-alert">
          <InlineNotification
            kind="error"
            lowContrast
            hideCloseButton
            title="Não foi possível atualizar os dados"
            subtitle={`${loadError} As listas configuradas podem estar desatualizadas.`}
          />
        </div>
      )}

      {!config ? (
        <section className="erb-list-card" aria-busy={loading}>
          {loadError && !loading ? (
            <div className="erb-load-error" role="alert">
              <InlineNotification
                kind="error"
                lowContrast
                hideCloseButton
                title="Não foi possível carregar a página de importação"
                subtitle={loadError}
              />
              <Button kind="tertiary" onClick={onRetry}>
                Tentar novamente
              </Button>
            </div>
          ) : (
            <div className="erb-config-loading">
              <SkeletonText heading width="30%" />
              <SkeletonText paragraph lineCount={4} />
            </div>
          )}
        </section>
      ) : (
        <>
          <div className="erb-import-grid">
            <div className="erb-import-main">
              <section
                className="erb-list-card erb-import-upload"
                aria-labelledby="erb-import-upload-title"
              >
                <div className="erb-list-card__header">
                  <h2 id="erb-import-upload-title" className="erb-list-card__title">
                    Enviar planilha
                  </h2>
                  <p className="erb-list-card__subtitle">
                    O arquivo é lido no seu navegador; apenas as linhas válidas são gravadas na
                    planilha do Google Sheets.
                  </p>
                </div>

                <div className="erb-import-upload__body">
                  <div className="erb-import-template">
                    <div>
                      <h3 className="erb-import-template__title">Modelo de importação</h3>
                      <p className="erb-import-template__desc">
                        Use o modelo para garantir os nomes das colunas e consulte a aba de
                        instruções.
                      </p>
                    </div>
                    <div className="erb-import-template__actions">
                      <Button
                        kind="tertiary"
                        size="md"
                        renderIcon={Download}
                        onClick={() => downloadTemplate('xlsx')}
                      >
                        Baixar modelo (.xlsx)
                      </Button>
                      <Button
                        kind="ghost"
                        size="md"
                        renderIcon={Download}
                        onClick={() => downloadTemplate('csv')}
                      >
                        Baixar modelo (.csv)
                      </Button>
                    </div>
                  </div>

                  <FileUploader
                    key={uploaderKey}
                    accept={['.xlsx', '.xls', '.csv']}
                    buttonLabel="Selecionar arquivo"
                    labelTitle="Enviar planilha de ERBs"
                    labelDescription="Formatos aceitos: .xlsx, .xls ou .csv — até 5 MB e 1.000 linhas."
                    filenameStatus={uploaderFilenameStatus}
                    multiple={false}
                    maxFileSize={MAX_IMPORT_FILE_SIZE}
                    size="md"
                    onAddFiles={handleAddFiles}
                    onDelete={handleDeleteFile}
                    disabled={isImporting || status === 'reading'}
                    className="erb-import-uploader"
                  />

                  {status === 'reading' && (
                    <div className="erb-import-reading">
                      <InlineLoading status="active" description="Lendo arquivo..." />
                    </div>
                  )}

                  {status === 'error' && fatalError && (
                    <InlineNotification
                      kind="error"
                      lowContrast
                      hideCloseButton
                      title="Não foi possível concluir a operação"
                      subtitle={fatalError}
                      className="erb-import-fatal"
                    />
                  )}

                  {status === 'ready' && parsedFile && (
                    <>
                      <div className="erb-import-preview">
                        <div className="erb-import-summary">
                          <Tag type="cool-gray" size="sm">
                            {parsedFile.totalRows}{' '}
                            {pluralize(parsedFile.totalRows, 'linha de dados', 'linhas de dados')}
                          </Tag>
                          <Tag type="cool-gray" size="sm">
                            {parsedFile.columnsFound.length} de {IMPORT_COLUMNS.length} colunas
                            reconhecidas
                          </Tag>
                          <Tag type="cool-gray" size="sm">
                            Cabeçalho na linha {parsedFile.headerRowNumber}
                          </Tag>
                          {parsedFile.ignoredHeaders.length > 0 && (
                            <span className="erb-import-summary__ignored">
                              Colunas ignoradas: {ignoredPreview}
                              {ignoredExtra > 0 ? ` e mais ${ignoredExtra}` : ''}
                            </span>
                          )}
                        </div>

                        <h3 className="erb-import-preview__title">Pré-visualização</h3>
                        <p className="erb-import-preview__desc">
                          Primeiras {previewRows.length}{' '}
                          {pluralize(previewRows.length, 'linha', 'linhas')} do arquivo. A
                          validação completa ocorre ao iniciar a importação.
                        </p>
                        <div className="erb-import-preview-scroll">
                          <TableContainer>
                            <Table
                              className="erb-import-preview-table"
                              size="sm"
                              aria-label="Pré-visualização das linhas da importação"
                            >
                              <TableHead>
                                <TableRow>
                                  <TableHeader>Linha</TableHeader>
                                  <TableHeader>Site ID</TableHeader>
                                  <TableHeader>End ID</TableHeader>
                                  <TableHeader>Operadora</TableHeader>
                                  <TableHeader>Tecnologia</TableHeader>
                                  <TableHeader>Status</TableHeader>
                                  <TableHeader>Cidade/UF</TableHeader>
                                </TableRow>
                              </TableHead>
                              <TableBody>
                                {previewRows.map((row) => (
                                  <TableRow key={row.linha}>
                                    <TableCell className="erb-import-line">
                                      {row.linha}
                                    </TableCell>
                                    <TableCell>{row.dados.siteId || '—'}</TableCell>
                                    <TableCell>{row.dados.endId || '—'}</TableCell>
                                    <TableCell>{row.dados.operadora || '—'}</TableCell>
                                    <TableCell>{row.dados.tecnologia || '—'}</TableCell>
                                    <TableCell>{row.dados.status || '—'}</TableCell>
                                    <TableCell>
                                      {row.dados.cidade || row.dados.uf
                                        ? `${row.dados.cidade}${row.dados.uf ? `/${row.dados.uf}` : ''}`
                                        : '—'}
                                    </TableCell>
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          </TableContainer>
                        </div>
                      </div>

                      <div className="erb-import-actions">
                        <Button
                          kind="primary"
                          size="lg"
                          renderIcon={Upload}
                          onClick={() => void handleStartImport()}
                        >
                          Importar {parsedFile.totalRows}{' '}
                          {pluralize(parsedFile.totalRows, 'linha', 'linhas')}
                        </Button>
                        <Button kind="tertiary" size="lg" onClick={handleReset}>
                          Cancelar
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              </section>

              <Tile className="erb-import-help">
                <h2 className="erb-import-help__title">Antes de importar</h2>
                <ul className="erb-import-steps">
                  <li>
                    Baixe o modelo (.xlsx) e preencha uma ERB por linha na aba <strong>ERBs</strong>;
                    não altere os nomes dos cabeçalhos.
                  </li>
                  <li>
                    Operadora, Tecnologia, Status e Tipo de estrutura precisam usar valores
                    existentes nas listas do sistema — ajuste em <strong>Configurações</strong> se
                    necessário. Maiúsculas/minúsculas e acentos não são considerados.
                  </li>
                  <li>
                    Latitude e longitude aceitam graus decimais ou graus/minutos/segundos. A data
                    de ativação aceita <code>aaaa-mm-dd</code> ou <code>dd/mm/aaaa</code>.
                  </li>
                  <li>
                    Linhas válidas são cadastradas; linhas com erro não são importadas e aparecem
                    no relatório para correção. Linhas vazias são ignoradas.
                  </li>
                  <li>
                    Limite de 1.000 linhas e 5 MB por arquivo. O envio é feito em lotes de 25
                    linhas, com progresso em tempo real, status de cada etapa e opção de cancelar.
                  </li>
                </ul>
              </Tile>
            </div>

            <aside className="erb-import-side" aria-label="Status do upload">
              <Tile className="erb-import-status">
                <div className="erb-import-status__head">
                  <div className="erb-import-status__heading">
                    <span className="erb-import-status__icon" aria-hidden="true">
                      <Upload size={20} />
                    </span>
                    <h2 className="erb-import-status__title">Status do upload</h2>
                  </div>
                  <Tag type={meta.tagType} size="md" className="erb-import-status__tag">
                    {statusLabel}
                  </Tag>
                </div>

                <p className="erb-import-status__message" role="status" aria-live="polite">
                  {statusMessage}
                </p>

                {showProgress && (
                  <ProgressBar
                    className="erb-import-status__progress"
                    label="Progresso da importação"
                    helperText={`${processedCount} de ${totalRows} ${pluralize(totalRows, 'linha processada', 'linhas processadas')} (${percent}%)`}
                    value={percent}
                    max={100}
                    status={progressStatus}
                  />
                )}

                <div className="erb-import-counters" aria-label="Contadores da importação">
                  <div className="erb-import-counter">
                    <span className="erb-import-counter__label">Total de linhas</span>
                    <span className="erb-import-counter__value">{totalRows}</span>
                  </div>
                  <div className="erb-import-counter erb-import-counter--success">
                    <span className="erb-import-counter__label">Importadas</span>
                    <span className="erb-import-counter__value">{importedCount}</span>
                  </div>
                  <div className="erb-import-counter erb-import-counter--error">
                    <span className="erb-import-counter__label">Com erro</span>
                    <span className="erb-import-counter__value">{importErrors.length}</span>
                  </div>
                  <div className="erb-import-counter">
                    <span className="erb-import-counter__label">Pendentes</span>
                    <span className="erb-import-counter__value">{pendingCount}</span>
                  </div>
                </div>

                <div className="erb-import-status__actions">
                  {isImporting && (
                    <Button
                      kind="secondary"
                      size="md"
                      onClick={handleCancelImport}
                      disabled={cancelRequested}
                    >
                      {cancelRequested ? 'Cancelando...' : 'Cancelar importação'}
                    </Button>
                  )}
                  {(status === 'completed' ||
                    status === 'completed_with_errors' ||
                    status === 'cancelled' ||
                    status === 'error') && (
                    <Button kind="tertiary" size="md" renderIcon={Reset} onClick={handleReset}>
                      Nova importação
                    </Button>
                  )}
                </div>
              </Tile>
            </aside>
          </div>

          {importErrors.length > 0 && (
            <section
              className="erb-list-card erb-import-errors"
              aria-labelledby="erb-import-errors-title"
            >
              <div className="erb-import-results-head">
                <div>
                  <h2 id="erb-import-errors-title" className="erb-list-card__title">
                    Linhas com erro
                  </h2>
                  <p className="erb-list-card__subtitle">
                    {importErrors.length}{' '}
                    {pluralize(importErrors.length, 'linha não foi importada', 'linhas não foram importadas')}.
                    Corrija o arquivo e importe novamente apenas as linhas pendentes.
                  </p>
                </div>
                <Button
                  kind="tertiary"
                  size="md"
                  renderIcon={Download}
                  onClick={handleDownloadErrorReport}
                  disabled={isImporting}
                >
                  Baixar relatório (CSV)
                </Button>
              </div>
              <div className="erb-import-errors-scroll">
                <TableContainer>
                  <Table
                    className="erb-import-errors-table"
                    size="sm"
                    aria-label="Erros encontrados nas linhas da importação"
                  >
                    <TableHead>
                      <TableRow>
                        <TableHeader>Linha</TableHeader>
                        <TableHeader>Site ID</TableHeader>
                        <TableHeader>End ID</TableHeader>
                        <TableHeader>Erro</TableHeader>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {importErrors.map((error, index) => (
                        <TableRow key={`${error.linha}-${index}`}>
                          <TableCell className="erb-import-line">{error.linha}</TableCell>
                          <TableCell>{error.siteId || '—'}</TableCell>
                          <TableCell>{error.endId || '—'}</TableCell>
                          <TableCell>
                            <span className="erb-import-error-message">
                              {describeImportError(error)}
                            </span>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              </div>
            </section>
          )}

          <footer className="erb-footer">
            <span className="erb-footer__item">
              {isMockMode
                ? 'Modo demonstração local — os dados importados ficam apenas neste navegador.'
                : 'Importação gravada em lotes na planilha do Google Sheets.'}
            </span>
            <span className="erb-footer__item">
              {lastSyncedAt
                ? `Última sincronização: ${formatDateTime(lastSyncedAt)}`
                : 'Aguardando sincronização.'}
            </span>
          </footer>
        </>
      )}
    </>
  );
}
