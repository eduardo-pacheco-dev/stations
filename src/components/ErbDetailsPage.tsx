import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  Breadcrumb,
  BreadcrumbItem,
  Button,
  InlineNotification,
  SkeletonText,
  StructuredListBody,
  StructuredListCell,
  StructuredListRow,
  StructuredListWrapper,
  TextArea,
} from '@carbon/react';
import {
  Add,
  ArrowLeft,
  Building,
  CheckmarkOutline,
  Copy,
  Edit,
  Launch,
  Link,
  Renew,
  TrashCan,
} from '@carbon/icons-react';
import { formatCoordinateDms } from '../lib/coordinates';
import {
  formatAddress,
  formatCep,
  formatCoordinate,
  formatDateOnly,
  formatDateTime,
  formatHeight,
} from '../lib/erb';
import { api } from '../services/api';
import { getErrorMessage } from '../services/errors';
import type { ErbComment, ErbRecord } from '../types';
import { StatusTag } from './StatusTag';

function buildMapLinks(record: ErbRecord): {
  embedUrl: string;
  externalUrl: string;
  coordinatesText: string;
  googleMapsUrl: string;
} {
  const lat = Number(record.latitude);
  const lng = Number(record.longitude);
  const span = 0.005;
  const bbox = [lng - span, lat - span, lng + span, lat + span]
    .map((value) => value.toFixed(6))
    .join(',');
  const marker = `${lat.toFixed(6)},${lng.toFixed(6)}`;
  return {
    embedUrl: `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${marker}`,
    externalUrl: `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lng.toFixed(6)}#map=16/${lat.toFixed(6)}/${lng.toFixed(6)}`,
    coordinatesText: `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
    googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${marker}`,
  };
}

async function copyTextToClipboard(text: string): Promise<void> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Usa o fallback abaixo quando a API de clipboard é bloqueada.
    }
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.left = '-9999px';
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand('copy');
  document.body.removeChild(textarea);
  if (!copied) {
    throw new Error('Não foi possível copiar para a área de transferência.');
  }
}

interface ErbDetailsPageProps {
  erbId: string;
  refreshToken: number;
  onBack: () => void;
  onEdit: (record: ErbRecord) => void;
  onDelete: (record: ErbRecord) => void;
}

function DetailRow({
  label,
  children,
  muted = false,
}: {
  label: string;
  children: ReactNode;
  muted?: boolean;
}) {
  return (
    <StructuredListRow className="erb-details__row">
      <StructuredListCell className="erb-details__label">{label}</StructuredListCell>
      <StructuredListCell
        className={`erb-details__value${muted ? ' erb-details__value--muted' : ''}`}
      >
        {children}
      </StructuredListCell>
    </StructuredListRow>
  );
}

function DetailsHeader({
  title,
  subtitle,
  erbCode,
}: {
  title: string;
  subtitle?: string;
  erbCode?: string;
}) {
  return (
    <header className="erb-page__header">
      <Breadcrumb aria-label="Trilha de navegação" noTrailingSlash>
        <BreadcrumbItem href="#topo" onClick={(event) => event.preventDefault()}>
          Operações
        </BreadcrumbItem>
        <BreadcrumbItem isCurrentPage>{title}</BreadcrumbItem>
      </Breadcrumb>
      <div className="erb-page__heading-row">
        <div className="erb-page__heading">
          <h1 className="erb-page__title">{title}</h1>
          {subtitle && <p className="erb-page__subtitle">{subtitle}</p>}
        </div>
        {erbCode && <span className="erb-code erb-details-page__code">{erbCode}</span>}
      </div>
    </header>
  );
}

export function ErbDetailsPage({
  erbId,
  refreshToken,
  onBack,
  onEdit,
  onDelete,
}: ErbDetailsPageProps) {
  const [record, setRecord] = useState<ErbRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [copyFeedback, setCopyFeedback] = useState<{
    target: 'coordinates' | 'googleMaps';
    ok: boolean;
  } | null>(null);
  const [comments, setComments] = useState<ErbComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(true);
  const [commentsError, setCommentsError] = useState<string | null>(null);
  const [commentsReloadToken, setCommentsReloadToken] = useState(0);
  const [commentText, setCommentText] = useState('');
  const [commentError, setCommentError] = useState<string | null>(null);
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const requestRef = useRef(0);
  const commentsRequestRef = useRef(0);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const requestId = ++commentsRequestRef.current;
    setCommentsLoading(true);
    setCommentsError(null);
    setCommentError(null);
    setCommentText('');
    setComments([]);

    api
      .listarComentarios(erbId)
      .then((loaded) => {
        if (requestId !== commentsRequestRef.current) {
          return;
        }
        setComments(loaded);
      })
      .catch((caught) => {
        if (requestId !== commentsRequestRef.current) {
          return;
        }
        setComments([]);
        setCommentsError(getErrorMessage(caught));
      })
      .finally(() => {
        if (requestId !== commentsRequestRef.current) {
          return;
        }
        setCommentsLoading(false);
      });
  }, [erbId, refreshToken, reloadToken, commentsReloadToken]);

  const handleAddComment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (commentSubmitting) {
      return;
    }
    const content = commentText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
    if (content === '') {
      setCommentError('Informe um comentário.');
      return;
    }
    if (content.length > 1000) {
      setCommentError('Use no máximo 1000 caracteres.');
      return;
    }
    setCommentError(null);
    setCommentSubmitting(true);
    try {
      const created = await api.adicionarComentario(erbId, content);
      setComments((previous) => [created, ...previous]);
      setCommentText('');
    } catch (caught) {
      setCommentError(getErrorMessage(caught));
    } finally {
      setCommentSubmitting(false);
    }
  };

  const handleCopy = async (target: 'coordinates' | 'googleMaps', text: string) => {
    let ok = true;
    try {
      await copyTextToClipboard(text);
    } catch {
      ok = false;
    }
    setCopyFeedback({ target, ok });
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopyFeedback(null);
      copyTimerRef.current = null;
    }, 2500);
  };

  useEffect(() => {
    const requestId = ++requestRef.current;
    setLoading(true);
    setError(null);
    setRecord(null);

    api
      .obterErb(erbId)
      .then((loaded) => {
        if (requestId !== requestRef.current) {
          return;
        }
        setRecord(loaded);
        setError(null);
      })
      .catch((caught) => {
        if (requestId !== requestRef.current) {
          return;
        }
        setRecord(null);
        setError(getErrorMessage(caught));
      })
      .finally(() => {
        if (requestId !== requestRef.current) {
          return;
        }
        setLoading(false);
      });
  }, [erbId, refreshToken, reloadToken]);

  if (loading || (!record && !error)) {
    return (
      <div className="erb-details-page" id="erb-details-page" aria-busy="true">
        <DetailsHeader title="Detalhes da ERB" subtitle="Carregando informações da estação..." />
        <section className="erb-list-card">
          <div className="erb-details-loading">
            <SkeletonText heading width="32%" />
            <SkeletonText paragraph lineCount={2} />
            <SkeletonText heading width="24%" />
            <SkeletonText paragraph lineCount={4} />
          </div>
        </section>
      </div>
    );
  }

  if (!record) {
    return (
      <div className="erb-details-page" id="erb-details-page">
        <DetailsHeader
          title="Detalhes da ERB"
          subtitle={`Não foi possível carregar a ERB ${erbId}.`}
        />
        <section className="erb-list-card">
          <div className="erb-load-error" role="alert">
            <InlineNotification
              kind="error"
              lowContrast
              hideCloseButton
              title="ERB não encontrada"
              subtitle={error ?? 'O registro pode ter sido excluído.'}
            />
            <div className="erb-details-page__error-actions">
              <Button kind="tertiary" renderIcon={ArrowLeft} onClick={onBack}>
                Voltar para estações
              </Button>
              <Button
                kind="tertiary"
                renderIcon={Renew}
                onClick={() => setReloadToken((token) => token + 1)}
              >
                Tentar novamente
              </Button>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const mapUrls = buildMapLinks(record);
  const coordinatesCopied = copyFeedback?.target === 'coordinates' && copyFeedback.ok;
  const googleMapsCopied = copyFeedback?.target === 'googleMaps' && copyFeedback.ok;
  const coordinatesFailed = copyFeedback?.target === 'coordinates' && !copyFeedback.ok;
  const googleMapsFailed = copyFeedback?.target === 'googleMaps' && !copyFeedback.ok;

  return (
    <div className="erb-details-page" id="erb-details-page">
      <header className="erb-page__header">
        <Breadcrumb aria-label="Trilha de navegação" noTrailingSlash>
          <BreadcrumbItem href="#topo" onClick={(event) => event.preventDefault()}>
            Operações
          </BreadcrumbItem>
          <BreadcrumbItem
            href="#estacoes"
            onClick={(event) => {
              event.preventDefault();
              onBack();
            }}
          >
            Estações ERB
          </BreadcrumbItem>
          <BreadcrumbItem isCurrentPage>{record.siteId || record.id}</BreadcrumbItem>
        </Breadcrumb>

        <div className="erb-page__heading-row">
          <div className="erb-page__heading">
            <h1 className="erb-page__title">{record.siteId || 'Site ID não informado'}</h1>
            <p className="erb-page__subtitle erb-details__subtitle">
              End ID {record.endId || 'não informado'} · {record.operadora} · {record.tecnologia}
            </p>
          </div>
          <div className="erb-page__actions">
            <Button kind="tertiary" size="lg" renderIcon={ArrowLeft} onClick={onBack}>
              Voltar para estações
            </Button>
            <Button
              kind="danger--tertiary"
              size="lg"
              renderIcon={TrashCan}
              onClick={() => onDelete(record)}
            >
              Excluir ERB
            </Button>
            <Button kind="primary" size="lg" renderIcon={Edit} onClick={() => onEdit(record)}>
              Editar ERB
            </Button>
          </div>
        </div>
      </header>

      <div className="erb-details-layout">
        <div className="erb-details-main">
          <section className="erb-details-page__hero" aria-label="Resumo da ERB">
            <div className="erb-details-page__hero-main">
              <span className="erb-details-page__hero-icon" aria-hidden="true">
                <Building size={24} />
              </span>
              <div className="erb-details-page__hero-content">
                <p className="erb-details-page__eyebrow">Estação Rádio Base</p>
                <h2 className="erb-details__title">
                  {record.siteId || 'Site ID não informado'}
                </h2>
                <p className="erb-details-page__hero-meta">
                  End ID {record.endId || 'não informado'} · Código interno{' '}
                  <span className="erb-code">{record.id}</span>
                </p>
              </div>
            </div>
            <StatusTag status={record.status} />
          </section>

          <section className="erb-details-card" aria-labelledby="erb-details-identificacao">
          <div className="erb-details-card__header">
            <h2 id="erb-details-identificacao" className="erb-details-card__title">
              Identificação
            </h2>
            <p className="erb-details-card__desc">
              Códigos da estação, operadora e empresa detentora.
            </p>
          </div>
          <StructuredListWrapper
            isFlush
            aria-label={`Identificação de ${record.siteId || record.id}`}
            className="erb-details-list"
          >
            <StructuredListBody>
              <DetailRow label="Site ID">
                {record.siteId || (
                  <span className="erb-details__value--muted">Não informado</span>
                )}
              </DetailRow>
              <DetailRow label="End ID">
                {record.endId || (
                  <span className="erb-details__value--muted">Não informado</span>
                )}
              </DetailRow>
              <DetailRow label="Código interno">
                <span className="erb-code">{record.id}</span>
              </DetailRow>
              <DetailRow label="Operadora">{record.operadora}</DetailRow>
              <DetailRow label="Detentora">
                {record.detentora || (
                  <span className="erb-details__value--muted">Não informada</span>
                )}
              </DetailRow>
              <DetailRow label="ID Detentora">
                {record.idDetentora || (
                  <span className="erb-details__value--muted">Não informado</span>
                )}
              </DetailRow>
            </StructuredListBody>
          </StructuredListWrapper>
        </section>

        <section className="erb-details-card" aria-labelledby="erb-details-localizacao">
          <div className="erb-details-card__header">
            <h2 id="erb-details-localizacao" className="erb-details-card__title">
              Localização
            </h2>
            <p className="erb-details-card__desc">
              Endereço, CEP e coordenadas em graus decimais e DMS.
            </p>
          </div>
          <StructuredListWrapper
            isFlush
            aria-label={`Localização de ${record.siteId || record.id}`}
            className="erb-details-list"
          >
            <StructuredListBody>
              <DetailRow label="Endereço">{formatAddress(record)}</DetailRow>
              <DetailRow label="CEP">{formatCep(record.cep)}</DetailRow>
              <DetailRow label="Latitude">
                <span className="erb-coordinate-values">
                  <span className="erb-mono" title="Graus decimais">
                    {formatCoordinate(record.latitude)}
                  </span>
                  <span className="erb-coordinate-values__separator" aria-hidden="true">
                    ·
                  </span>
                  <span className="erb-mono" title="Graus, minutos e segundos">
                    {formatCoordinateDms(record.latitude, 'lat')}
                  </span>
                </span>
              </DetailRow>
              <DetailRow label="Longitude">
                <span className="erb-coordinate-values">
                  <span className="erb-mono" title="Graus decimais">
                    {formatCoordinate(record.longitude)}
                  </span>
                  <span className="erb-coordinate-values__separator" aria-hidden="true">
                    ·
                  </span>
                  <span className="erb-mono" title="Graus, minutos e segundos">
                    {formatCoordinateDms(record.longitude, 'lng')}
                  </span>
                </span>
              </DetailRow>
            </StructuredListBody>
          </StructuredListWrapper>
        </section>

        <section className="erb-details-card" aria-labelledby="erb-details-mapa">
          <div className="erb-details-card__header">
            <h2 id="erb-details-mapa" className="erb-details-card__title">
              Mapa
            </h2>
            <p className="erb-details-card__desc">
              Localização aproximada da estação no OpenStreetMap.
            </p>
          </div>
          <div className="erb-details-map">
            <iframe
              className="erb-details-map__frame"
              title={`Mapa de localização de ${record.siteId || record.id}`}
              src={mapUrls.embedUrl}
              referrerPolicy="no-referrer-when-downgrade"
            />
            <div className="erb-details-map__footer">
              <span className="erb-details-map__coords">
                {formatCoordinate(record.latitude)} · {formatCoordinate(record.longitude)}
              </span>
              <a
                className="erb-details-map__link"
                href={mapUrls.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Abrir no OpenStreetMap
                <Launch size={14} aria-hidden="true" />
              </a>
            </div>
            <div className="erb-details-map__actions">
              <Button
                kind="tertiary"
                size="sm"
                renderIcon={coordinatesCopied ? CheckmarkOutline : Copy}
                onClick={() =>
                  void handleCopy('coordinates', mapUrls.coordinatesText)
                }
              >
                {coordinatesCopied
                  ? 'Coordenadas copiadas'
                  : coordinatesFailed
                    ? 'Falha ao copiar coordenadas'
                    : 'Copiar coordenadas'}
              </Button>
              <Button
                kind="tertiary"
                size="sm"
                renderIcon={googleMapsCopied ? CheckmarkOutline : Link}
                onClick={() => void handleCopy('googleMaps', mapUrls.googleMapsUrl)}
              >
                {googleMapsCopied
                  ? 'Link copiado'
                  : googleMapsFailed
                    ? 'Falha ao copiar link'
                    : 'Copiar link do Google Maps'}
              </Button>
              <span className="cds--visually-hidden" role="status" aria-live="polite">
                {copyFeedback
                  ? copyFeedback.ok
                    ? copyFeedback.target === 'coordinates'
                      ? 'Coordenadas copiadas.'
                      : 'Link do Google Maps copiado.'
                    : 'Não foi possível copiar para a área de transferência.'
                  : ''}
              </span>
            </div>
          </div>
        </section>

        <section className="erb-details-card" aria-labelledby="erb-details-tecnicos">
          <div className="erb-details-card__header">
            <h2 id="erb-details-tecnicos" className="erb-details-card__title">
              Dados técnicos
            </h2>
            <p className="erb-details-card__desc">
              Tecnologia, estrutura, bandas e data de ativação.
            </p>
          </div>
          <StructuredListWrapper
            isFlush
            aria-label={`Dados técnicos de ${record.siteId || record.id}`}
            className="erb-details-list"
          >
            <StructuredListBody>
              <DetailRow label="Tecnologia">{record.tecnologia}</DetailRow>
              <DetailRow label="Estrutura">
                {record.tipoEstrutura} · {formatHeight(record.altura)}
              </DetailRow>
              <DetailRow label="Bandas">
                {record.bandas || (
                  <span className="erb-details__value--muted">Não informadas</span>
                )}
              </DetailRow>
              <DetailRow label="Data de ativação">
                {record.dataAtivacao ? (
                  formatDateOnly(record.dataAtivacao)
                ) : (
                  <span className="erb-details__value--muted">Não informada</span>
                )}
              </DetailRow>
            </StructuredListBody>
          </StructuredListWrapper>
        </section>

        <section className="erb-details-card" aria-labelledby="erb-details-comentarios">
          <div className="erb-details-card__header erb-details-card__header--split">
            <div>
              <h2 id="erb-details-comentarios" className="erb-details-card__title">
                Comentários
              </h2>
              <p className="erb-details-card__desc">
                Histórico de anotações e ocorrências desta estação.
              </p>
            </div>
            <span className="erb-details-comments__count">
              {comments.length} {comments.length === 1 ? 'comentário' : 'comentários'}
            </span>
          </div>
          <div className="erb-details-comments">
            <form className="erb-details-comment-form" onSubmit={(event) => void handleAddComment(event)} noValidate>
              <TextArea
                id="erb-comment-input"
                labelText="Novo comentário"
                placeholder="Escreva um comentário sobre a estação..."
                value={commentText}
                onChange={(event) => {
                  setCommentText(event.target.value);
                  if (commentError) {
                    setCommentError(null);
                  }
                }}
                invalid={Boolean(commentError)}
                invalidText={commentError ?? undefined}
                rows={3}
                maxCount={1000}
                maxLength={1000}
                enableCounter
                disabled={commentSubmitting}
              />
              <div className="erb-details-comment-form__actions">
                <Button
                  type="submit"
                  kind="primary"
                  size="md"
                  renderIcon={Add}
                  disabled={commentSubmitting || commentText.trim() === ''}
                >
                  {commentSubmitting ? 'Adicionando...' : 'Adicionar comentário'}
                </Button>
              </div>
            </form>

            {commentsError && !commentsLoading && (
              <div className="erb-details-comments__error">
                <InlineNotification
                  kind="error"
                  lowContrast
                  hideCloseButton
                  title="Não foi possível carregar os comentários"
                  subtitle={commentsError}
                />
                <Button
                  kind="tertiary"
                  size="sm"
                  renderIcon={Renew}
                  onClick={() => setCommentsReloadToken((token) => token + 1)}
                >
                  Tentar novamente
                </Button>
              </div>
            )}

            {commentsLoading && comments.length === 0 ? (
              <div className="erb-details-comments__loading" aria-busy="true">
                <SkeletonText paragraph lineCount={2} />
              </div>
            ) : comments.length === 0 && !commentsError ? (
              <p className="erb-details-comments__empty">Nenhum comentário registrado ainda.</p>
            ) : comments.length > 0 ? (
              <ul className="erb-comment-list" aria-label="Comentários">
                {comments.map((comment) => (
                  <li key={comment.id} className="erb-comment">
                    <div className="erb-comment__header">
                      <span className="erb-comment__author">
                        {comment.autor || 'Usuário'}
                      </span>
                      <span className="erb-comment__date">
                        {formatDateTime(comment.criadoEm)}
                      </span>
                    </div>
                    <p className="erb-comment__text">{comment.texto}</p>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </section>

        </div>

        <aside className="erb-details-aside" aria-label="Informações complementares">
          <section className="erb-details-card" aria-labelledby="erb-details-observacoes">
            <div className="erb-details-card__header">
              <h2 id="erb-details-observacoes" className="erb-details-card__title">
                Observações
              </h2>
              <p className="erb-details-card__desc">Notas e informações adicionais da estação.</p>
            </div>
            <StructuredListWrapper
              isFlush
              aria-label={`Observações de ${record.siteId || record.id}`}
              className="erb-details-list"
            >
              <StructuredListBody>
                <DetailRow label="Observações" muted={!record.observacoes}>
                  {record.observacoes ? (
                    <span className="erb-details__notes">{record.observacoes}</span>
                  ) : (
                    'Nenhuma observação registrada.'
                  )}
                </DetailRow>
              </StructuredListBody>
            </StructuredListWrapper>
          </section>

          <section className="erb-details-card" aria-labelledby="erb-details-registro">
            <div className="erb-details-card__header">
              <h2 id="erb-details-registro" className="erb-details-card__title">
                Registro
              </h2>
              <p className="erb-details-card__desc">Datas de criação e última atualização.</p>
            </div>
            <StructuredListWrapper
              isFlush
              aria-label={`Registro de ${record.siteId || record.id}`}
              className="erb-details-list"
            >
              <StructuredListBody>
                <DetailRow label="Criado em">{formatDateTime(record.criadoEm)}</DetailRow>
                <DetailRow label="Atualizado em">{formatDateTime(record.atualizadoEm)}</DetailRow>
              </StructuredListBody>
            </StructuredListWrapper>
          </section>
        </aside>
      </div>
    </div>
  );
}
