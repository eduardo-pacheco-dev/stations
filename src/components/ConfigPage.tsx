import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Breadcrumb,
  BreadcrumbItem,
  Button,
  IconButton,
  InlineNotification,
  SkeletonText,
  Tag,
  TextInput,
  Tile,
} from '@carbon/react';
import {
  Add,
  ArrowLeft,
  Building,
  CheckmarkOutline,
  TrashCan,
  Wifi,
} from '@carbon/icons-react';
import {
  MAX_OPCAO_LENGTH,
  OPCAO_META,
  TIPOS_OPCAO,
} from '../constants';
import { formatDateTime } from '../lib/erb';
import { validateNewOption } from '../lib/options';
import { api } from '../services/api';
import { getErrorMessage, isApiError } from '../services/errors';
import type {
  ErbConfig,
  ErbRecord,
  TipoOpcao,
  ToastKind,
} from '../types';

interface ConfigPageProps {
  config: ErbConfig | null;
  erbs: ErbRecord[];
  loading: boolean;
  loadError: string | null;
  lastSyncedAt: string | null;
  isMockMode: boolean;
  onRetry: () => void;
  onConfigChange: (config: ErbConfig) => void;
  notify: (kind: ToastKind, title: string, subtitle?: string) => void;
  onNavigateStations: () => void;
}

const TIPO_ICON: Record<TipoOpcao, typeof Building> = {
  operadora: Building,
  tecnologia: Wifi,
  status: CheckmarkOutline,
};

interface OptionCardProps {
  tipo: TipoOpcao;
  options: string[];
  usage: Record<string, number>;
  onConfigChange: (config: ErbConfig) => void;
  notify: (kind: ToastKind, title: string, subtitle?: string) => void;
}

function OptionCard({ tipo, options, usage, onConfigChange, notify }: OptionCardProps) {
  const meta = OPCAO_META[tipo];
  const Icon = TIPO_ICON[tipo];
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy !== null) {
      return;
    }
    const validationError = validateNewOption(input, options);
    if (validationError) {
      setError(validationError);
      return;
    }

    setError(null);
    setBusy('add');
    try {
      const updated = await api.adicionarOpcao(tipo, input);
      onConfigChange(updated);
      setInput('');
      notify('success', meta.addedTitle, `"${input.replace(/\s+/g, ' ').trim()}" agora está disponível para as ERBs.`);
    } catch (caught) {
      if (isApiError(caught) && caught.fields?.valor) {
        setError(caught.fields.valor);
      } else {
        notify('error', 'Não foi possível adicionar a opção', getErrorMessage(caught));
      }
    } finally {
      setBusy(null);
    }
  };

  const handleRemove = async (option: string) => {
    if (busy !== null) {
      return;
    }
    if (options.length <= 1) {
      notify(
        'warning',
        'Última opção da lista',
        `Mantenha pelo menos uma opção cadastrada em ${meta.titulo}.`
      );
      return;
    }
    const count = usage[option] ?? 0;
    if (count > 0) {
      notify(
        'warning',
        'Opção em uso',
        `Não é possível remover "${option}": ${count} ${count === 1 ? 'ERB utiliza' : 'ERBs utilizam'} esta opção.`
      );
      return;
    }

    setBusy(`remove:${option}`);
    try {
      const updated = await api.removerOpcao(tipo, option);
      onConfigChange(updated);
      notify('success', meta.removedTitle, `"${option}" não está mais disponível.`);
    } catch (caught) {
      notify('error', 'Não foi possível remover a opção', getErrorMessage(caught));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Tile className="erb-config-card">
      <div className="erb-config-card__head">
        <span className="erb-config-card__icon" aria-hidden="true">
          <Icon size={20} />
        </span>
        <div className="erb-config-card__heading">
          <h2 className="erb-config-card__title">{meta.titulo}</h2>
          <p className="erb-config-card__desc">{meta.descricao}</p>
        </div>
        <Tag type="gray" size="sm" className="erb-config-card__count">
          {options.length} {options.length === 1 ? 'opção' : 'opções'}
        </Tag>
      </div>

      <form className="erb-config-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
        <TextInput
          id={`config-input-${tipo}`}
          labelText={meta.inputLabel}
          hideLabel
          placeholder={meta.placeholder}
          value={input}
          onChange={(event) => {
            setInput(event.target.value);
            if (error) {
              setError(null);
            }
          }}
          invalid={Boolean(error)}
          invalidText={error ?? undefined}
          maxLength={MAX_OPCAO_LENGTH}
          autoComplete="off"
          disabled={busy !== null}
        />
        <Button
          type="submit"
          kind="primary"
          size="md"
          renderIcon={Add}
          disabled={busy !== null}
        >
          {busy === 'add' ? 'Adicionando...' : 'Adicionar'}
        </Button>
      </form>

      {options.length === 0 ? (
        <p className="erb-config-list__empty">{meta.emptyMessage}</p>
      ) : (
        <ul className="erb-config-list" aria-label={`${meta.titulo} cadastradas`}>
          {options.map((option) => {
            const count = usage[option] ?? 0;
            const removing = busy === `remove:${option}`;
            return (
              <li key={option} className="erb-config-item">
                <div className="erb-config-item__main">
                  <span className="erb-config-item__value">{option}</span>
                  {count > 0 && (
                    <Tag type="cool-gray" size="sm" className="erb-config-item__usage">
                      {count} {count === 1 ? 'ERB' : 'ERBs'}
                    </Tag>
                  )}
                </div>
                <IconButton
                  kind="ghost"
                  size="sm"
                  label={`Remover ${option}`}
                  onClick={() => void handleRemove(option)}
                  disabled={busy !== null}
                  className="erb-config-item__remove"
                >
                  <TrashCan size={16} />
                </IconButton>
                {removing && (
                  <span className="cds--visually-hidden" role="status">
                    Removendo {option}...
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <p className="erb-config-card__hint">
        Opções utilizadas por alguma ERB não podem ser removidas.
      </p>
    </Tile>
  );
}

export function ConfigPage({
  config,
  erbs,
  loading,
  loadError,
  lastSyncedAt,
  isMockMode,
  onRetry,
  onConfigChange,
  notify,
  onNavigateStations,
}: ConfigPageProps) {
  const usage = useMemo(() => {
    const counts: Record<TipoOpcao, Record<string, number>> = {
      operadora: {},
      tecnologia: {},
      status: {},
    };
    for (const erb of erbs) {
      counts.operadora[erb.operadora] = (counts.operadora[erb.operadora] ?? 0) + 1;
      counts.tecnologia[erb.tecnologia] = (counts.tecnologia[erb.tecnologia] ?? 0) + 1;
      counts.status[erb.status] = (counts.status[erb.status] ?? 0) + 1;
    }
    return counts;
  }, [erbs]);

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
          <BreadcrumbItem isCurrentPage>Configurações</BreadcrumbItem>
        </Breadcrumb>

        <div className="erb-page__heading-row">
          <div className="erb-page__heading">
            <h1 className="erb-page__title">Configurações</h1>
            <p className="erb-page__subtitle">
              Gerencie as operadoras, tecnologias e status disponíveis nos cadastros e filtros
              de ERBs.
            </p>
          </div>
          <div className="erb-page__actions">
            <Button
              kind="tertiary"
              size="lg"
              renderIcon={ArrowLeft}
              onClick={onNavigateStations}
            >
              Voltar para estações
            </Button>
          </div>
        </div>
      </header>

      {!config ? (
        <section className="erb-list-card" aria-busy={loading}>
          {loadError && !loading ? (
            <div className="erb-load-error" role="alert">
              <InlineNotification
                kind="error"
                lowContrast
                hideCloseButton
                title="Não foi possível carregar as configurações"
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
          {loadError && (
            <div className="erb-config-alert">
              <InlineNotification
                kind="error"
                lowContrast
                hideCloseButton
                title="Não foi possível atualizar as configurações"
                subtitle={`${loadError} As listas exibidas podem estar desatualizadas.`}
              />
            </div>
          )}

          <div className="erb-config-grid">
            {TIPOS_OPCAO.map((tipo) => (
              <OptionCard
                key={tipo}
                tipo={tipo}
                options={config[tipo]}
                usage={usage[tipo]}
                onConfigChange={onConfigChange}
                notify={notify}
              />
            ))}
          </div>

          <footer className="erb-footer">
            <span className="erb-footer__item">
              {isMockMode
                ? 'Modo demonstração local — as listas ficam apenas neste navegador.'
                : 'Listas persistidas na aba Configuracoes da planilha do Google Sheets.'}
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
