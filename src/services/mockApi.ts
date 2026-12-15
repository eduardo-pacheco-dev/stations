import { DEFAULT_ERB_CONFIG } from '../constants';
import { filterErbs, sortErbs, summarizeErbs } from '../lib/erb';
import {
  normalizeOptionValue,
  optionKey,
  validateNewOption,
} from '../lib/options';
import type {
  ErbComment,
  ErbConfig,
  ErbConfigUsage,
  ErbConfigWithUsage,
  ErbImportBatchItem,
  ErbImportResult,
  ErbInput,
  ErbQuery,
  ErbQueryResult,
  ErbRecord,
  TipoOpcao,
} from '../types';
import type { ErbApi } from './api';
import { ApiError } from './errors';

/**
 * Backend de demonstração usado apenas em desenvolvimento local
 * (`npm run dev`, sem google.script.run) ou com VITE_DATA_SOURCE=mock.
 * Os dados ficam no localStorage do navegador e nunca são usados no build
 * publicado no Google Apps Script.
 */

const STORAGE_KEY = 'gestao-erbs:demo-db:v5';

interface MockDatabase {
  records: ErbRecord[];
  lastId: number;
  comments: ErbComment[];
  lastCommentId: number;
  config: ErbConfig;
}

const SEED_RECORDS: ErbRecord[] = [
  {
    id: 'ERB-0001',
    siteId: 'SPO-0001',
    endId: 'END-0001',
    operadora: 'Vivo',
    tecnologia: '5G NR',
    status: 'Ativa',
    detentora: 'IHS Towers',
    idDetentora: 'IHS-0001',
    logradouro: 'Avenida Paulista',
    numero: '1578',
    cidade: 'São Paulo',
    uf: 'SP',
    cep: '01310-200',
    latitude: -23.561684,
    longitude: -46.655981,
    tipoEstrutura: 'Rooftop',
    altura: 42,
    bandas: '700 MHz, 2,1 GHz, 3,5 GHz',
    dataAtivacao: '2021-06-18',
    observacoes: 'Cobertura prioritária da Avenida Paulista. Energia redundante com gerador.',
    criadoEm: '2021-06-10T12:00:00.000Z',
    atualizadoEm: '2026-12-10T12:00:00.000Z',
  },
  {
    id: 'ERB-0002',
    siteId: 'SPO-0002',
    endId: 'END-0002',
    operadora: 'Claro',
    tecnologia: '4G LTE',
    status: 'Ativa',
    detentora: 'American Tower',
    idDetentora: 'ATC-0002',
    logradouro: 'Praça da Sé',
    numero: '120',
    cidade: 'São Paulo',
    uf: 'SP',
    cep: '01001-000',
    latitude: -23.55052,
    longitude: -46.633308,
    tipoEstrutura: 'Torre',
    altura: 48,
    bandas: '700 MHz, 1,8 GHz, 2,6 GHz',
    dataAtivacao: '2019-11-05',
    observacoes: 'Sítio compartilhado com enlace de micro-ondas.',
    criadoEm: '2019-10-28T09:30:00.000Z',
    atualizadoEm: '2026-11-28T15:10:00.000Z',
  },
  {
    id: 'ERB-0003',
    siteId: 'CPS-0003',
    endId: 'END-0003',
    operadora: 'TIM',
    tecnologia: '5G NR',
    status: 'Em manutenção',
    detentora: 'SBA Communications',
    idDetentora: 'SBA-0003',
    logradouro: 'Avenida Andrade Neves',
    numero: '1500',
    cidade: 'Campinas',
    uf: 'SP',
    cep: '13013-161',
    latitude: -22.900914,
    longitude: -47.060526,
    tipoEstrutura: 'Rooftop',
    altura: 36,
    bandas: '2,1 GHz, 3,5 GHz',
    dataAtivacao: '2022-08-22',
    observacoes: 'Substituição do módulo de energia prevista para 18/12/2026.',
    criadoEm: '2022-08-12T14:20:00.000Z',
    atualizadoEm: '2026-12-14T18:40:00.000Z',
  },
  {
    id: 'ERB-0004',
    siteId: 'RJO-0004',
    endId: 'END-0004',
    operadora: 'Vivo',
    tecnologia: '4G LTE',
    status: 'Ativa',
    detentora: 'IHS Towers',
    idDetentora: 'IHS-0004',
    logradouro: 'Avenida Salvador Allende',
    numero: '6555',
    cidade: 'Rio de Janeiro',
    uf: 'RJ',
    cep: '22783-127',
    latitude: -22.977214,
    longitude: -43.391769,
    tipoEstrutura: 'Torre',
    altura: 52,
    bandas: '700 MHz, 1,8 GHz, 2,6 GHz',
    dataAtivacao: '2016-05-09',
    observacoes: 'Atende o complexo esportivo e o entorno do Parque Olímpico.',
    criadoEm: '2016-04-25T11:45:00.000Z',
    atualizadoEm: '2026-11-19T17:05:00.000Z',
  },
  {
    id: 'ERB-0005',
    siteId: 'RJO-0005',
    endId: 'END-0005',
    operadora: 'Claro',
    tecnologia: '5G NR',
    status: 'Ativa',
    detentora: 'American Tower',
    idDetentora: 'ATC-0005',
    logradouro: 'Avenida Atlântica',
    numero: '2280',
    cidade: 'Rio de Janeiro',
    uf: 'RJ',
    cep: '22041-001',
    latitude: -22.966512,
    longitude: -43.180128,
    tipoEstrutura: 'Rooftop',
    altura: 38,
    bandas: '700 MHz, 2,1 GHz, 3,5 GHz',
    dataAtivacao: '2022-01-14',
    observacoes: 'Alta densidade de tráfego no verão. Monitoramento reforçado em eventos.',
    criadoEm: '2022-01-05T10:15:00.000Z',
    atualizadoEm: '2026-12-02T11:25:00.000Z',
  },
  {
    id: 'ERB-0006',
    siteId: 'BHZ-0006',
    endId: 'END-0006',
    operadora: 'TIM',
    tecnologia: '4G LTE',
    status: 'Ativa',
    detentora: 'SBA Communications',
    idDetentora: 'SBA-0006',
    logradouro: 'Avenida Getúlio Vargas',
    numero: '1200',
    cidade: 'Belo Horizonte',
    uf: 'MG',
    cep: '30112-021',
    latitude: -19.93896,
    longitude: -43.93472,
    tipoEstrutura: 'Monopolo',
    altura: 30,
    bandas: '700 MHz, 1,8 GHz, 2,6 GHz',
    dataAtivacao: '2018-09-27',
    observacoes: '',
    criadoEm: '2018-09-12T16:00:00.000Z',
    atualizadoEm: '2026-10-30T13:40:00.000Z',
  },
  {
    id: 'ERB-0007',
    siteId: 'BHZ-0007',
    endId: 'END-0007',
    operadora: 'Oi',
    tecnologia: '3G UMTS',
    status: 'Inativa',
    detentora: 'IHS Towers',
    idDetentora: 'IHS-0007',
    logradouro: 'Avenida Otacílio Negrão de Lima',
    numero: '855',
    cidade: 'Belo Horizonte',
    uf: 'MG',
    cep: '31365-450',
    latitude: -19.85176,
    longitude: -43.97142,
    tipoEstrutura: 'Torre',
    altura: 40,
    bandas: '850 MHz, 2,1 GHz',
    dataAtivacao: '2012-04-03',
    observacoes: 'Estação desativada após consolidação da rede. Equipamentos aguardando remoção.',
    criadoEm: '2012-03-20T08:30:00.000Z',
    atualizadoEm: '2026-09-16T14:55:00.000Z',
  },
  {
    id: 'ERB-0008',
    siteId: 'CWB-0008',
    endId: 'END-0008',
    operadora: 'Vivo',
    tecnologia: '5G NR',
    status: 'Ativa',
    detentora: 'American Tower',
    idDetentora: 'ATC-0008',
    logradouro: 'Avenida do Batel',
    numero: '1750',
    cidade: 'Curitiba',
    uf: 'PR',
    cep: '80420-090',
    latitude: -25.43853,
    longitude: -49.28912,
    tipoEstrutura: 'Rooftop',
    altura: 33,
    bandas: '2,1 GHz, 3,5 GHz',
    dataAtivacao: '2023-03-10',
    observacoes: 'Primeira ERB 5G do lote sul do contrato.',
    criadoEm: '2023-02-27T12:10:00.000Z',
    atualizadoEm: '2026-11-11T10:05:00.000Z',
  },
  {
    id: 'ERB-0009',
    siteId: 'CWB-0009',
    endId: 'END-0009',
    operadora: 'Claro',
    tecnologia: '4G LTE',
    status: 'Planejada',
    detentora: 'SBA Communications',
    idDetentora: 'SBA-0009',
    logradouro: 'Rua Cyro Correia Pereira',
    numero: '500',
    cidade: 'Curitiba',
    uf: 'PR',
    cep: '81460-000',
    latitude: -25.48943,
    longitude: -49.32984,
    tipoEstrutura: 'Torre',
    altura: 45,
    bandas: '700 MHz, 3,5 GHz',
    dataAtivacao: '2027-02-15',
    observacoes: 'Implantação prevista para o primeiro trimestre de 2027. Licenciamento municipal em análise.',
    criadoEm: '2026-11-24T16:45:00.000Z',
    atualizadoEm: '2026-12-13T16:30:00.000Z',
  },
  {
    id: 'ERB-0010',
    siteId: 'POA-0010',
    endId: 'END-0010',
    operadora: 'TIM',
    tecnologia: '5G NR',
    status: 'Em manutenção',
    detentora: 'IHS Towers',
    idDetentora: 'IHS-0010',
    logradouro: 'Rua Ramiro Barcelos',
    numero: '910',
    cidade: 'Porto Alegre',
    uf: 'RS',
    cep: '90035-001',
    latitude: -30.02748,
    longitude: -51.19532,
    tipoEstrutura: 'Rooftop',
    altura: 31,
    bandas: '2,1 GHz, 3,5 GHz',
    dataAtivacao: '2022-11-19',
    observacoes: 'Ajuste de azimute da antena setorial 2 em andamento.',
    criadoEm: '2022-11-04T13:25:00.000Z',
    atualizadoEm: '2026-12-12T20:10:00.000Z',
  },
  {
    id: 'ERB-0011',
    siteId: 'POA-0011',
    endId: 'END-0011',
    operadora: 'Vivo',
    tecnologia: '4G LTE',
    status: 'Ativa',
    detentora: 'American Tower',
    idDetentora: 'ATC-0011',
    logradouro: 'Largo Jorn. Félix da Cunha',
    numero: '50',
    cidade: 'Porto Alegre',
    uf: 'RS',
    cep: '90020-090',
    latitude: -30.02706,
    longitude: -51.22891,
    tipoEstrutura: 'Small Cell',
    altura: 9,
    bandas: '1,8 GHz, 2,6 GHz',
    dataAtivacao: '2024-07-01',
    observacoes: 'Small cell instalada em poste de iluminação pública.',
    criadoEm: '2024-06-18T09:40:00.000Z',
    atualizadoEm: '2026-10-08T12:30:00.000Z',
  },
  {
    id: 'ERB-0012',
    siteId: 'SSA-0012',
    endId: 'END-0012',
    operadora: 'Claro',
    tecnologia: '4G LTE',
    status: 'Ativa',
    detentora: 'SBA Communications',
    idDetentora: 'SBA-0012',
    logradouro: 'Largo do Pelourinho',
    numero: '12',
    cidade: 'Salvador',
    uf: 'BA',
    cep: '40026-280',
    latitude: -12.9718,
    longitude: -38.50812,
    tipoEstrutura: 'Rooftop',
    altura: 28,
    bandas: '700 MHz, 1,8 GHz, 2,6 GHz',
    dataAtivacao: '2017-12-08',
    observacoes: 'Sítio histórico: acesso de equipamentos restrito a janelas noturnas.',
    criadoEm: '2017-11-22T18:00:00.000Z',
    atualizadoEm: '2026-09-29T19:15:00.000Z',
  },
  {
    id: 'ERB-0013',
    siteId: 'REC-0013',
    endId: 'END-0013',
    operadora: 'TIM',
    tecnologia: '5G NR',
    status: 'Ativa',
    detentora: 'IHS Towers',
    idDetentora: 'IHS-0013',
    logradouro: 'Avenida Boa Viagem',
    numero: '4200',
    cidade: 'Recife',
    uf: 'PE',
    cep: '51021-000',
    latitude: -8.12045,
    longitude: -34.89972,
    tipoEstrutura: 'Torre',
    altura: 47,
    bandas: '700 MHz, 2,1 GHz, 3,5 GHz',
    dataAtivacao: '2023-09-15',
    observacoes: '',
    criadoEm: '2023-09-01T11:20:00.000Z',
    atualizadoEm: '2026-11-06T14:00:00.000Z',
  },
  {
    id: 'ERB-0014',
    siteId: 'BSB-0014',
    endId: 'END-0014',
    operadora: 'Vivo',
    tecnologia: '4G LTE',
    status: 'Ativa',
    detentora: 'American Tower',
    idDetentora: 'ATC-0014',
    logradouro: 'SQS 308 Bloco K',
    numero: 's/n',
    cidade: 'Brasília',
    uf: 'DF',
    cep: '70355-110',
    latitude: -15.80182,
    longitude: -47.88972,
    tipoEstrutura: 'Torre',
    altura: 39,
    bandas: '700 MHz, 1,8 GHz, 2,6 GHz',
    dataAtivacao: '2015-08-21',
    observacoes: 'Sítio em área residencial; operação noturna com potência reduzida.',
    criadoEm: '2015-08-05T10:00:00.000Z',
    atualizadoEm: '2026-08-19T16:35:00.000Z',
  },
  {
    id: 'ERB-0015',
    siteId: 'CWB-0015',
    endId: 'END-0015',
    operadora: 'Claro',
    tecnologia: 'NB-IoT',
    status: 'Ativa',
    detentora: 'SBA Communications',
    idDetentora: 'SBA-0015',
    logradouro: 'Avenida República Argentina',
    numero: '1250',
    cidade: 'Curitiba',
    uf: 'PR',
    cep: '80620-010',
    latitude: -25.4523,
    longitude: -49.2874,
    tipoEstrutura: 'Poste',
    altura: 12,
    bandas: '700 MHz',
    dataAtivacao: '2024-10-03',
    observacoes: 'Solução de baixo consumo para medidores inteligentes e telemetria.',
    criadoEm: '2024-09-20T12:45:00.000Z',
    atualizadoEm: '2026-10-21T09:50:00.000Z',
  },
  {
    id: 'ERB-0016',
    siteId: 'FOR-0016',
    endId: 'END-0016',
    operadora: 'Oi',
    tecnologia: '4G LTE',
    status: 'Inativa',
    detentora: 'IHS Towers',
    idDetentora: 'IHS-0016',
    logradouro: 'Avenida Beira Mar',
    numero: '3100',
    cidade: 'Fortaleza',
    uf: 'CE',
    cep: '60165-120',
    latitude: -3.72752,
    longitude: -38.49821,
    tipoEstrutura: 'Rooftop',
    altura: 35,
    bandas: '700 MHz, 1,8 GHz, 2,6 GHz',
    dataAtivacao: '2014-06-11',
    observacoes: 'Contrato de locação encerrado. Processo de desmobilização em aberto.',
    criadoEm: '2014-05-26T14:10:00.000Z',
    atualizadoEm: '2026-07-30T17:20:00.000Z',
  },
  {
    id: 'ERB-0017',
    siteId: 'FLN-0017',
    endId: 'END-0017',
    operadora: 'TIM',
    tecnologia: '4G LTE',
    status: 'Planejada',
    detentora: 'American Tower',
    idDetentora: 'ATC-0017',
    logradouro: 'Rodovia João Gualberto Soares',
    numero: '2500',
    cidade: 'Florianópolis',
    uf: 'SC',
    cep: '88062-000',
    latitude: -27.6034,
    longitude: -48.4678,
    tipoEstrutura: 'Torre',
    altura: 44,
    bandas: '700 MHz, 1,8 GHz, 2,6 GHz',
    dataAtivacao: '2027-01-20',
    observacoes: 'Aguardando aprovação do projeto junto ao órgão ambiental municipal.',
    criadoEm: '2026-10-15T13:30:00.000Z',
    atualizadoEm: '2026-12-12T13:10:00.000Z',
  },
  {
    id: 'ERB-0018',
    siteId: 'GYN-0018',
    endId: 'END-0018',
    operadora: 'Algar Telecom',
    tecnologia: '4G LTE',
    status: 'Ativa',
    detentora: 'SBA Communications',
    idDetentora: 'SBA-0018',
    logradouro: 'Avenida T-63',
    numero: '1450',
    cidade: 'Goiânia',
    uf: 'GO',
    cep: '74210-100',
    latitude: -16.70842,
    longitude: -49.28136,
    tipoEstrutura: 'Monopolo',
    altura: 32,
    bandas: '700 MHz, 2,1 GHz',
    dataAtivacao: '2021-02-26',
    observacoes: '',
    criadoEm: '2021-02-10T11:00:00.000Z',
    atualizadoEm: '2026-09-03T15:45:00.000Z',
  },
  {
    id: 'ERB-0019',
    siteId: 'FOR-0019',
    endId: 'END-0019',
    operadora: 'Vivo',
    tecnologia: '5G NR',
    status: 'Planejada',
    detentora: 'IHS Towers',
    idDetentora: 'IHS-0019',
    logradouro: 'Avenida Beira Mar',
    numero: '980',
    cidade: 'Fortaleza',
    uf: 'CE',
    cep: '60060-120',
    latitude: -3.72019,
    longitude: -38.51082,
    tipoEstrutura: 'Torre',
    altura: 46,
    bandas: '700 MHz, 2,1 GHz, 3,5 GHz',
    dataAtivacao: '2027-03-05',
    observacoes: 'Nova cobertura para o corredor turístico. Obra prevista para março de 2027.',
    criadoEm: '2026-11-28T10:20:00.000Z',
    atualizadoEm: '2026-12-14T14:15:00.000Z',
  },
  {
    id: 'ERB-0020',
    siteId: 'RJO-0020',
    endId: 'END-0020',
    operadora: 'Claro',
    tecnologia: '5G NR',
    status: 'Em manutenção',
    detentora: 'American Tower',
    idDetentora: 'ATC-0020',
    logradouro: 'Avenida das Américas',
    numero: '4666',
    cidade: 'Rio de Janeiro',
    uf: 'RJ',
    cep: '22640-102',
    latitude: -23.00028,
    longitude: -43.36582,
    tipoEstrutura: 'Rooftop',
    altura: 41,
    bandas: '2,1 GHz, 3,5 GHz',
    dataAtivacao: '2022-05-30',
    observacoes: 'Atualização de firmware do rádio 5G em janela de manutenção.',
    criadoEm: '2022-05-16T12:30:00.000Z',
    atualizadoEm: '2026-12-15T09:05:00.000Z',
  },
  {
    id: 'ERB-0021',
    siteId: 'SPO-0021',
    endId: 'END-0021',
    operadora: 'TIM',
    tecnologia: '4G LTE',
    status: 'Ativa',
    detentora: 'SBA Communications',
    idDetentora: 'SBA-0021',
    logradouro: 'Rodovia Anhanguera',
    numero: 'km 24',
    cidade: 'São Paulo',
    uf: 'SP',
    cep: '05203-000',
    latitude: -23.4289,
    longitude: -46.7805,
    tipoEstrutura: 'Torre',
    altura: 50,
    bandas: '700 MHz, 1,8 GHz, 2,6 GHz',
    dataAtivacao: '2019-03-14',
    observacoes: 'Cobertura de trecho rodoviário e distrito industrial.',
    criadoEm: '2019-02-27T09:15:00.000Z',
    atualizadoEm: '2026-12-11T19:25:00.000Z',
  },
  {
    id: 'ERB-0022',
    siteId: 'UDI-0022',
    endId: 'END-0022',
    operadora: 'Algar Telecom',
    tecnologia: '5G NR',
    status: 'Ativa',
    detentora: 'IHS Towers',
    idDetentora: 'IHS-0022',
    logradouro: 'Avenida Rondon Pacheco',
    numero: '4600',
    cidade: 'Uberlândia',
    uf: 'MG',
    cep: '38405-142',
    latitude: -18.9186,
    longitude: -48.2772,
    tipoEstrutura: 'Rooftop',
    altura: 34,
    bandas: '700 MHz, 2,1 GHz, 3,5 GHz',
    dataAtivacao: '2023-06-02',
    observacoes: 'Sítio com contrato de compartilhamento vigente até 2029.',
    criadoEm: '2023-05-19T15:10:00.000Z',
    atualizadoEm: '2026-12-15T11:20:00.000Z',
  },
];

const SEED_COMMENTS: ErbComment[] = [
  {
    id: 'COM-0001',
    erbId: 'ERB-0001',
    autor: 'eduardo@aflengenharia.com',
    texto: 'Vistoria preventiva concluída sem pendências.',
    criadoEm: '2026-11-18T14:30:00.000Z',
  },
  {
    id: 'COM-0002',
    erbId: 'ERB-0003',
    autor: 'equipe.campo@aflengenharia.com',
    texto: 'Substituição do módulo de energia agendada para 18/12/2026.',
    criadoEm: '2026-12-14T18:45:00.000Z',
  },
  {
    id: 'COM-0003',
    erbId: 'ERB-0002',
    autor: 'eduardo@aflengenharia.com',
    texto: 'Solicitar à detentora a renovação do contrato em janeiro.',
    criadoEm: '2026-12-10T09:15:00.000Z',
  },
];

let memoryDatabase: MockDatabase | null = null;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function createSeedDatabase(): MockDatabase {
  return {
    records: clone(SEED_RECORDS),
    lastId: SEED_RECORDS.length,
    comments: clone(SEED_COMMENTS),
    lastCommentId: SEED_COMMENTS.length,
    config: clone(DEFAULT_ERB_CONFIG),
  };
}

function readDatabase(): MockDatabase {
  if (memoryDatabase) {
    return memoryDatabase;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MockDatabase>;
      if (
        Array.isArray(parsed.records) &&
        typeof parsed.lastId === 'number' &&
        Array.isArray(parsed.comments) &&
        typeof parsed.lastCommentId === 'number' &&
        parsed.config &&
        Array.isArray(parsed.config.operadora) &&
        Array.isArray(parsed.config.tecnologia) &&
        Array.isArray(parsed.config.status)
      ) {
        memoryDatabase = {
          records: parsed.records,
          lastId: parsed.lastId,
          comments: parsed.comments,
          lastCommentId: parsed.lastCommentId,
          config: parsed.config,
        };
        return memoryDatabase;
      }
    }
  } catch {
    // localStorage indisponível ou conteúdo inválido: recria a base de demonstração.
  }
  memoryDatabase = createSeedDatabase();
  persistDatabase(memoryDatabase);
  return memoryDatabase;
}

function persistDatabase(database: MockDatabase): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(database));
  } catch {
    // Sem localStorage, mantém apenas em memória durante a sessão.
  }
}

function delay(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 380);
  });
}

function nextId(database: MockDatabase): string {
  database.lastId += 1;
  return `ERB-${String(database.lastId).padStart(4, '0')}`;
}

function findRecord(database: MockDatabase, id: string): ErbRecord {
  const record = database.records.find((item) => item.id === id);
  if (!record) {
    throw new ApiError(
      'NOT_FOUND',
      'ERB não encontrada. Ela pode ter sido excluída por outro usuário.'
    );
  }
  return record;
}

function buildConfigUsage(records: ErbRecord[]): ErbConfigUsage {
  const usage: ErbConfigUsage = { operadora: {}, tecnologia: {}, status: {} };
  for (const record of records) {
    usage.operadora[record.operadora] = (usage.operadora[record.operadora] ?? 0) + 1;
    usage.tecnologia[record.tecnologia] = (usage.tecnologia[record.tecnologia] ?? 0) + 1;
    usage.status[record.status] = (usage.status[record.status] ?? 0) + 1;
  }
  return usage;
}

function buildConfigResponse(database: MockDatabase): ErbConfigWithUsage {
  return {
    operadora: [...database.config.operadora],
    tecnologia: [...database.config.tecnologia],
    status: [...database.config.status],
    uso: buildConfigUsage(database.records),
  };
}

export const mockApi: ErbApi = {
  async listarErbs(): Promise<ErbRecord[]> {
    await delay();
    const database = readDatabase();
    return clone(
      [...database.records].sort((a, b) => a.id.localeCompare(b.id, 'pt-BR', { numeric: true }))
    );
  },

  async consultarErbs(consulta: ErbQuery): Promise<ErbQueryResult> {
    await delay();
    const database = readDatabase();
    const pageSize = [10, 20, 50].includes(consulta.tamanhoPagina)
      ? consulta.tamanhoPagina
      : 10;
    const resumo = summarizeErbs(database.records);
    const filtered = filterErbs(database.records, {
      busca: consulta.busca ?? '',
      status: consulta.status ?? '',
      operadora: consulta.operadora ?? '',
      uf: consulta.uf ?? '',
    });
    const sorted = sortErbs(
      filtered,
      consulta.ordenarPor ?? 'atualizadoEm',
      consulta.direcao === 'ASC' ? 'ASC' : 'DESC'
    );
    const totalItens = sorted.length;
    const totalPaginas = Math.max(1, Math.ceil(totalItens / pageSize));
    const requestedPage = Number.isFinite(consulta.pagina) ? Math.floor(consulta.pagina) : 1;
    const pagina = Math.min(Math.max(1, requestedPage), totalPaginas);
    const start = (pagina - 1) * pageSize;

    return clone({
      registros: sorted.slice(start, start + pageSize),
      paginacao: {
        pagina,
        tamanhoPagina: pageSize,
        totalItens,
        totalPaginas,
      },
      resumo,
    });
  },

  async obterErb(id: string): Promise<ErbRecord> {
    await delay();
    return clone(findRecord(readDatabase(), id));
  },

  async listarComentarios(erbId: string): Promise<ErbComment[]> {
    await delay();
    const database = readDatabase();
    findRecord(database, erbId);
    return clone(
      database.comments
        .filter((comment) => comment.erbId === erbId)
        .sort((a, b) => {
          const byDate = b.criadoEm.localeCompare(a.criadoEm);
          if (byDate !== 0) {
            return byDate;
          }
          return b.id.localeCompare(a.id, 'pt-BR', { numeric: true });
        })
    );
  },

  async adicionarComentario(erbId: string, texto: string): Promise<ErbComment> {
    await delay();
    const database = readDatabase();
    findRecord(database, erbId);
    const content = String(texto ?? '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .trim();
    if (content === '') {
      throw new ApiError('VALIDATION_ERROR', 'Escreva um comentário antes de enviar.', {
        texto: 'Informe um comentário.',
      });
    }
    if (content.length > 1000) {
      throw new ApiError(
        'VALIDATION_ERROR',
        'O comentário deve ter no máximo 1000 caracteres.',
        { texto: 'Use no máximo 1000 caracteres.' }
      );
    }
    database.lastCommentId += 1;
    const comment: ErbComment = {
      id: `COM-${String(database.lastCommentId).padStart(4, '0')}`,
      erbId,
      autor: 'usuario@aflengenharia.com',
      texto: content,
      criadoEm: new Date().toISOString(),
    };
    database.comments.push(comment);
    persistDatabase(database);
    return clone(comment);
  },

  async criarErb(input: ErbInput): Promise<ErbRecord> {
    await delay();
    const database = readDatabase();
    const now = new Date().toISOString();
    const record: ErbRecord = {
      id: nextId(database),
      ...clone(input),
      criadoEm: now,
      atualizadoEm: now,
    };
    database.records.push(record);
    persistDatabase(database);
    return clone(record);
  },

  async atualizarErb(id: string, input: ErbInput): Promise<ErbRecord> {
    await delay();
    const database = readDatabase();
    const existing = findRecord(database, id);
    const updated: ErbRecord = {
      id: existing.id,
      ...clone(input),
      criadoEm: existing.criadoEm,
      atualizadoEm: new Date().toISOString(),
    };
    database.records = database.records.map((item) => (item.id === id ? updated : item));
    persistDatabase(database);
    return clone(updated);
  },

  async excluirErb(id: string): Promise<{ id: string }> {
    await delay();
    const database = readDatabase();
    findRecord(database, id);
    database.records = database.records.filter((item) => item.id !== id);
    persistDatabase(database);
    return { id };
  },

  async importarErbs(itens: ErbImportBatchItem[]): Promise<ErbImportResult> {
    await delay();
    const database = readDatabase();
    const now = new Date().toISOString();
    const registros: ErbRecord[] = itens.map((item) => ({
      id: nextId(database),
      ...clone(item.dados),
      criadoEm: now,
      atualizadoEm: now,
    }));
    database.records.push(...registros);
    persistDatabase(database);
    return { registros: clone(registros), erros: [] };
  },

  async obterConfiguracoes(): Promise<ErbConfigWithUsage> {
    await delay();
    return clone(buildConfigResponse(readDatabase()));
  },

  async adicionarOpcao(tipo: TipoOpcao, valor: string): Promise<ErbConfigWithUsage> {
    await delay();
    const database = readDatabase();
    const validationError = validateNewOption(valor, database.config[tipo]);
    if (validationError) {
      throw new ApiError('VALIDATION_ERROR', 'Verifique o valor informado e tente novamente.', {
        valor: validationError,
      });
    }
    database.config[tipo].push(normalizeOptionValue(valor));
    persistDatabase(database);
    return clone(buildConfigResponse(database));
  },

  async removerOpcao(tipo: TipoOpcao, valor: string): Promise<ErbConfigWithUsage> {
    await delay();
    const database = readDatabase();
    const options = database.config[tipo];
    if (options.length <= 1) {
      throw new ApiError(
        'LAST_OPTION',
        `Mantenha pelo menos uma opção cadastrada em ${tipo === 'status' ? 'Status' : tipo === 'operadora' ? 'Operadora' : 'Tecnologia'}.`
      );
    }
    const key = optionKey(valor);
    const index = options.findIndex((option) => optionKey(option) === key);
    if (index === -1) {
      throw new ApiError('NOT_FOUND', `A opção "${valor}" não foi encontrada.`);
    }
    const storedValue = options[index];
    const usageCount = database.records.filter((record) => record[tipo] === storedValue).length;
    if (usageCount > 0) {
      throw new ApiError(
        'OPTION_IN_USE',
        `Não é possível remover "${storedValue}": ${usageCount} ${usageCount === 1 ? 'ERB utiliza' : 'ERBs utilizam'} esta opção.`,
        { valor: `Em uso por ${usageCount} ${usageCount === 1 ? 'ERB.' : 'ERBs.'}` }
      );
    }
    options.splice(index, 1);
    persistDatabase(database);
    return clone(buildConfigResponse(database));
  },
};

/** Usado apenas em testes automatizados para reiniciar a base de demonstração. */
export function resetMockDatabase(): void {
  memoryDatabase = createSeedDatabase();
  persistDatabase(memoryDatabase);
}
