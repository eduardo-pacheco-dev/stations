import { SkeletonText, Tile } from '@carbon/react';
import { CellTower, Power, SignalStrength, Tools } from '@carbon/icons-react';
import type { ErbSummary } from '../types';

interface StatsTilesProps {
  summary: ErbSummary;
  loading: boolean;
}

interface StatItem {
  key: string;
  label: string;
  value: number;
  helper: string;
  tone: 'blue' | 'green' | 'amber' | 'gray';
  Icon: typeof CellTower;
}

export function StatsTiles({ summary, loading }: StatsTilesProps) {
  const items: StatItem[] = [
    {
      key: 'total',
      label: 'Total de ERBs',
      value: summary.total,
      helper:
        summary.total === 0
          ? 'Nenhuma estação cadastrada'
          : `${summary.planejadas} ${summary.planejadas === 1 ? 'planejada' : 'planejadas'} em implantação`,
      tone: 'blue',
      Icon: CellTower,
    },
    {
      key: 'ativas',
      label: 'Ativas',
      value: summary.ativas,
      helper:
        summary.total === 0
          ? 'Sem estações em operação'
          : `${summary.percentualAtivas}% da rede em operação`,
      tone: 'green',
      Icon: SignalStrength,
    },
    {
      key: 'manutencao',
      label: 'Em manutenção',
      value: summary.emManutencao,
      helper:
        summary.emManutencao === 0
          ? 'Nenhuma pendência técnica'
          : `${summary.percentualManutencao}% da rede requer atenção`,
      tone: 'amber',
      Icon: Tools,
    },
    {
      key: 'inativas',
      label: 'Inativas',
      value: summary.inativas,
      helper:
        summary.inativas === 0
          ? 'Nenhuma estação desativada'
          : `${summary.inativas} ${summary.inativas === 1 ? 'estação fora de operação' : 'estações fora de operação'}`,
      tone: 'gray',
      Icon: Power,
    },
  ];

  return (
    <section className="erb-stats" aria-label="Resumo das estações" aria-busy={loading}>
      {items.map(({ key, label, value, helper, tone, Icon }) => (
        <Tile key={key} className={`erb-stat erb-stat--${tone}`}>
          <div className="erb-stat__top">
            <span className="erb-stat__label">{label}</span>
            <span className="erb-stat__icon" aria-hidden="true">
              <Icon size={20} />
            </span>
          </div>
          {loading ? (
            <div className="erb-stat__skeleton">
              <SkeletonText heading width="35%" />
              <SkeletonText width="70%" />
            </div>
          ) : (
            <>
              <p className="erb-stat__value">{value.toLocaleString('pt-BR')}</p>
              <p className="erb-stat__helper">{helper}</p>
            </>
          )}
        </Tile>
      ))}
    </section>
  );
}
