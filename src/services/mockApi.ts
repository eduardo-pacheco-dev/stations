import type { ErbInput, ErbRecord } from '../types';
import type { ErbApi } from './api';
import { ApiError } from './errors';

/**
 * Backend de demonstração usado apenas em desenvolvimento local
 * (`npm run dev`, sem google.script.run) ou com VITE_DATA_SOURCE=mock.
 * Os dados ficam no localStorage do navegador e nunca são usados no build
 * publicado no Google Apps Script.
 */

const STORAGE_KEY = 'gestao-erbs:demo-db:v1';

interface MockDatabase {
  records: ErbRecord[];
  lastId: number;
}

const SEED_RECORDS: ErbRecord[] = [
  {
    id: 'ERB-0001',
    nome: 'ERB Paulista',
    operadora: 'Vivo',
    tecnologia: '5G NR',
    status: 'Ativa',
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
    nome: 'ERB Centro Histórico',
    operadora: 'Claro',
    tecnologia: '4G LTE',
    status: 'Ativa',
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
    nome: 'ERB Campinas Shopping',
    operadora: 'TIM',
    tecnologia: '5G NR',
    status: 'Em manutenção',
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
    nome: 'ERB Rio Centro',
    operadora: 'Vivo',
    tecnologia: '4G LTE',
    status: 'Ativa',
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
    nome: 'ERB Copacabana',
    operadora: 'Claro',
    tecnologia: '5G NR',
    status: 'Ativa',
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
    nome: 'ERB Savassi',
    operadora: 'TIM',
    tecnologia: '4G LTE',
    status: 'Ativa',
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
    nome: 'ERB Pampulha',
    operadora: 'Oi',
    tecnologia: '3G UMTS',
    status: 'Inativa',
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
    nome: 'ERB Batel',
    operadora: 'Vivo',
    tecnologia: '5G NR',
    status: 'Ativa',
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
    nome: 'ERB CIC',
    operadora: 'Claro',
    tecnologia: '4G LTE',
    status: 'Planejada',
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
    nome: 'ERB Moinhos',
    operadora: 'TIM',
    tecnologia: '5G NR',
    status: 'Em manutenção',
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
    nome: 'ERB Mercado Público',
    operadora: 'Vivo',
    tecnologia: '4G LTE',
    status: 'Ativa',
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
    nome: 'ERB Pelourinho',
    operadora: 'Claro',
    tecnologia: '4G LTE',
    status: 'Ativa',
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
    nome: 'ERB Boa Viagem',
    operadora: 'TIM',
    tecnologia: '5G NR',
    status: 'Ativa',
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
    nome: 'ERB Asa Sul',
    operadora: 'Vivo',
    tecnologia: '4G LTE',
    status: 'Ativa',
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
    nome: 'ERB Água Verde',
    operadora: 'Claro',
    tecnologia: 'NB-IoT',
    status: 'Ativa',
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
    nome: 'ERB Meireles',
    operadora: 'Oi',
    tecnologia: '4G LTE',
    status: 'Inativa',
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
    nome: 'ERB Lagoa da Conceição',
    operadora: 'TIM',
    tecnologia: '4G LTE',
    status: 'Planejada',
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
    nome: 'ERB Setor Bueno',
    operadora: 'Algar Telecom',
    tecnologia: '4G LTE',
    status: 'Ativa',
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
    nome: 'ERB Iracema',
    operadora: 'Vivo',
    tecnologia: '5G NR',
    status: 'Planejada',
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
    nome: 'ERB Barra da Tijuca',
    operadora: 'Claro',
    tecnologia: '5G NR',
    status: 'Em manutenção',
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
    nome: 'ERB Industrial Anhanguera',
    operadora: 'TIM',
    tecnologia: '4G LTE',
    status: 'Ativa',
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
    nome: 'ERB Triângulo',
    operadora: 'Algar Telecom',
    tecnologia: '5G NR',
    status: 'Ativa',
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

let memoryDatabase: MockDatabase | null = null;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function createSeedDatabase(): MockDatabase {
  return {
    records: clone(SEED_RECORDS),
    lastId: SEED_RECORDS.length,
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
      if (Array.isArray(parsed.records) && typeof parsed.lastId === 'number') {
        memoryDatabase = { records: parsed.records, lastId: parsed.lastId };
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

export const mockApi: ErbApi = {
  async listarErbs(): Promise<ErbRecord[]> {
    await delay();
    const database = readDatabase();
    return clone(
      [...database.records].sort((a, b) => a.id.localeCompare(b.id, 'pt-BR', { numeric: true }))
    );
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
};

/** Usado apenas em testes automatizados para reiniciar a base de demonstração. */
export function resetMockDatabase(): void {
  memoryDatabase = createSeedDatabase();
  persistDatabase(memoryDatabase);
}
