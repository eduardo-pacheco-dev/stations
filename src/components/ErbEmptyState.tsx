import { Button } from '@carbon/react';
import { Add, CellTower, FilterRemove } from '@carbon/icons-react';

interface ErbEmptyStateProps {
  variant: 'empty-database' | 'no-results';
  onClearFilters: () => void;
  onCreate: () => void;
}

export function ErbEmptyState({ variant, onClearFilters, onCreate }: ErbEmptyStateProps) {
  if (variant === 'empty-database') {
    return (
      <div className="erb-empty">
        <span className="erb-empty__icon" aria-hidden="true">
          <CellTower size={24} />
        </span>
        <h3 className="erb-empty__title">Nenhuma ERB cadastrada ainda</h3>
        <p className="erb-empty__text">
          Cadastre a primeira Estação Rádio Base para começar a acompanhar a sua rede. Os
          registros ficam salvos automaticamente na planilha do Google Sheets.
        </p>
        <Button kind="primary" renderIcon={Add} onClick={onCreate}>
          Cadastrar primeira ERB
        </Button>
      </div>
    );
  }

  return (
    <div className="erb-empty">
      <span className="erb-empty__icon" aria-hidden="true">
        <FilterRemove size={24} />
      </span>
      <h3 className="erb-empty__title">Nenhuma ERB encontrada</h3>
      <p className="erb-empty__text">
        Não encontramos estações que correspondam à busca e aos filtros selecionados. Ajuste os
        critérios ou limpe os filtros para ver todas as ERBs.
      </p>
      <Button kind="tertiary" renderIcon={FilterRemove} onClick={onClearFilters}>
        Limpar filtros
      </Button>
    </div>
  );
}
