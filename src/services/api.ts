import type {
  ErbComment,
  ErbConfigWithUsage,
  ErbImportBatchItem,
  ErbImportResult,
  ErbInput,
  ErbQuery,
  ErbQueryResult,
  ErbRecord,
  TipoOpcao,
} from '../types';
import { ApiError } from './errors';
import { mockApi } from './mockApi';

export interface ErbApi {
  listarErbs(): Promise<ErbRecord[]>;
  consultarErbs(consulta: ErbQuery): Promise<ErbQueryResult>;
  obterErb(id: string): Promise<ErbRecord>;
  listarComentarios(erbId: string): Promise<ErbComment[]>;
  adicionarComentario(erbId: string, texto: string): Promise<ErbComment>;
  criarErb(input: ErbInput): Promise<ErbRecord>;
  atualizarErb(id: string, input: ErbInput): Promise<ErbRecord>;
  excluirErb(id: string): Promise<{ id: string }>;
  importarErbs(itens: ErbImportBatchItem[]): Promise<ErbImportResult>;
  obterConfiguracoes(): Promise<ErbConfigWithUsage>;
  adicionarOpcao(tipo: TipoOpcao, valor: string): Promise<ErbConfigWithUsage>;
  removerOpcao(tipo: TipoOpcao, valor: string): Promise<ErbConfigWithUsage>;
}

interface GoogleScriptRunner {
  withSuccessHandler(handler: (value: unknown) => void): GoogleScriptRunner;
  withFailureHandler(handler: (error: unknown) => void): GoogleScriptRunner;
  [functionName: string]: unknown;
}

interface ServerEnvelope<T = unknown> {
  ok: boolean;
  data?: T;
  error?: {
    code?: string;
    message?: string;
    fields?: Record<string, string> | null;
  };
}

function getScriptRunner(): GoogleScriptRunner | null {
  const google = (window as unknown as {
    google?: { script?: { run?: unknown } };
  }).google;
  const runner = google?.script?.run;
  if (
    runner &&
    typeof runner === 'object' &&
    typeof (runner as GoogleScriptRunner).withSuccessHandler === 'function'
  ) {
    return runner as GoogleScriptRunner;
  }
  return null;
}

function isEnvelope(value: unknown): value is ServerEnvelope {
  return typeof value === 'object' && value !== null && 'ok' in value;
}

function callServer<T>(functionName: string, ...args: unknown[]): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const runner = getScriptRunner();
    if (!runner) {
      reject(
        new ApiError(
          'UNAVAILABLE',
          'Não foi possível conectar ao Google Apps Script. Recarregue a página e tente novamente.'
        )
      );
      return;
    }

    const invoke = runner[functionName] as ((...callArgs: unknown[]) => void) | undefined;
    if (typeof invoke !== 'function') {
      reject(
        new ApiError(
          'UNAVAILABLE',
          'O servidor não disponibilizou a operação solicitada. Verifique se o web app foi publicado corretamente.'
        )
      );
      return;
    }

    try {
      const configured = runner
        .withSuccessHandler((response: unknown) => {
          if (isEnvelope(response) && response.ok === true) {
            resolve(response.data as T);
            return;
          }
          if (isEnvelope(response)) {
            const error = response.error ?? {};
            reject(
              new ApiError(
                error.code ?? 'UNKNOWN_ERROR',
                error.message ?? 'Não foi possível concluir a operação.',
                error.fields ?? null
              )
            );
            return;
          }
          reject(
            new ApiError(
              'INVALID_RESPONSE',
              'O servidor retornou uma resposta inesperada. Tente novamente.'
            )
          );
        })
        .withFailureHandler((error: unknown) => {
          const rawMessage =
            error && typeof error === 'object' && 'message' in error
              ? String((error as { message?: unknown }).message ?? '')
              : '';
          reject(
            new ApiError(
              'COMMUNICATION_ERROR',
              rawMessage
                ? `Falha de comunicação com o servidor: ${rawMessage}`
                : 'Falha de comunicação com o servidor. Verifique sua conexão e tente novamente.'
            )
          );
        });

      // google.script.run expõe cada função pública do Apps Script como método
      // do objeto retornado por withSuccessHandler/withFailureHandler.
      const remoteCall = configured[functionName] as (...callArgs: unknown[]) => void;
      remoteCall(...args);
    } catch (error) {
      reject(
        new ApiError(
          'COMMUNICATION_ERROR',
          error instanceof Error
            ? `Falha ao iniciar a chamada ao servidor: ${error.message}`
            : 'Falha ao iniciar a chamada ao servidor.'
        )
      );
    }
  });
}

const gasApi: ErbApi = {
  listarErbs() {
    return callServer<ErbRecord[]>('listarErbs');
  },
  consultarErbs(consulta) {
    return callServer<ErbQueryResult>('consultarErbs', consulta);
  },
  obterErb(id) {
    return callServer<ErbRecord>('obterErb', id);
  },
  listarComentarios(erbId) {
    return callServer<ErbComment[]>('listarComentarios', erbId);
  },
  adicionarComentario(erbId, texto) {
    return callServer<ErbComment>('adicionarComentario', erbId, texto);
  },
  criarErb(input) {
    return callServer<ErbRecord>('criarErb', input);
  },
  atualizarErb(id, input) {
    return callServer<ErbRecord>('atualizarErb', id, input);
  },
  excluirErb(id) {
    return callServer<{ id: string }>('excluirErb', id);
  },
  importarErbs(itens) {
    return callServer<ErbImportResult>('importarErbs', itens);
  },
  obterConfiguracoes() {
    return callServer<ErbConfigWithUsage>('obterConfiguracoes');
  },
  adicionarOpcao(tipo, valor) {
    return callServer<ErbConfigWithUsage>('adicionarOpcao', tipo, valor);
  },
  removerOpcao(tipo, valor) {
    return callServer<ErbConfigWithUsage>('removerOpcao', tipo, valor);
  },
};

const hasAppsScriptHost = getScriptRunner() !== null;
const mockRequested =
  import.meta.env.VITE_DATA_SOURCE === 'mock' ||
  (import.meta.env.DEV && !hasAppsScriptHost);

/** True quando os dados vêm do backend de demonstração no navegador. */
export const isMockMode = mockRequested;

export const api: ErbApi = mockRequested ? mockApi : gasApi;
