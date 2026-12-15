import { Button, Dropdown, Search } from '@carbon/react';
import { FilterRemove } from '@carbon/icons-react';
import {
  ERB_OPERADORAS,
  ERB_STATUS,
  ERB_UFS,
  FILTRO_TODAS_OPERADORAS,
  FILTRO_TODAS_UFS,
  FILTRO_TODOS_STATUS,
} from '../constants';
import { hasActiveFilters, pluralize } from '../lib/erb';
import type { ErbFilters } from '../types';

interface ErbToolbarProps {
  filters: ErbFilters;
  onChange: (filters: ErbFilters) => void;
  onClear: () => void;
  resultCount: number;
  totalCount: number;
  disabled?: boolean;
}

const STATUS_ITEMS: string[] = [FILTRO_TODOS_STATUS, ...ERB_STATUS];
const OPERADORA_ITEMS: string[] = [FILTRO_TODAS_OPERADORAS, ...ERB_OPERADORAS];
const UF_ITEMS: string[] = [FILTRO_TODAS_UFS, ...ERB_UFS];

export function ErbToolbar({
  filters,
  onChange,
  onClear,
  resultCount,
  totalCount,
  disabled = false,
}: ErbToolbarProps) {
  const active = hasActiveFilters(filters);
  const countLabel =
    resultCount === totalCount
      ? `${totalCount} ${pluralize(totalCount, 'estação cadastrada', 'estações cadastradas')}`
      : `${resultCount} de ${totalCount} ${pluralize(totalCount, 'estação', 'estações')}`;

  return (
    <div className="erb-toolbar">
      <div className="erb-toolbar__controls">
        <Search
          id="filtro-busca"
          className="erb-toolbar__search"
          labelText="Buscar estações"
          placeholder="Buscar por nome, código, cidade, operadora..."
          value={filters.busca}
          onChange={(event) => onChange({ ...filters, busca: event.target.value })}
          onClear={() => onChange({ ...filters, busca: '' })}
          size="md"
          disabled={disabled}
          closeButtonLabelText="Limpar busca"
        />

        <Dropdown
          id="filtro-status"
          className="erb-toolbar__dropdown"
          titleText="Filtrar por status"
          hideLabel
          label={FILTRO_TODOS_STATUS}
          items={STATUS_ITEMS}
          selectedItem={filters.status || FILTRO_TODOS_STATUS}
          onChange={({ selectedItem }) =>
            onChange({
              ...filters,
              status: selectedItem && selectedItem !== FILTRO_TODOS_STATUS ? selectedItem : '',
            })
          }
          size="md"
          disabled={disabled}
        />

        <Dropdown
          id="filtro-operadora"
          className="erb-toolbar__dropdown erb-toolbar__dropdown--operadora"
          titleText="Filtrar por operadora"
          hideLabel
          label={FILTRO_TODAS_OPERADORAS}
          items={OPERADORA_ITEMS}
          selectedItem={filters.operadora || FILTRO_TODAS_OPERADORAS}
          onChange={({ selectedItem }) =>
            onChange({
              ...filters,
              operadora:
                selectedItem && selectedItem !== FILTRO_TODAS_OPERADORAS ? selectedItem : '',
            })
          }
          size="md"
          disabled={disabled}
        />

        <Dropdown
          id="filtro-uf"
          className="erb-toolbar__dropdown erb-toolbar__dropdown--uf"
          titleText="Filtrar por UF"
          hideLabel
          label={FILTRO_TODAS_UFS}
          items={UF_ITEMS}
          selectedItem={filters.uf || FILTRO_TODAS_UFS}
          onChange={({ selectedItem }) =>
            onChange({
              ...filters,
              uf: selectedItem && selectedItem !== FILTRO_TODAS_UFS ? selectedItem : '',
            })
          }
          size="md"
          disabled={disabled}
        />

        {active && (
          <Button
            kind="ghost"
            size="md"
            renderIcon={FilterRemove}
            onClick={onClear}
            className="erb-toolbar__clear"
          >
            Limpar filtros
          </Button>
        )}
      </div>

      <p className="erb-toolbar__count" role="status" aria-live="polite">
        {disabled ? 'Carregando estações...' : countLabel}
      </p>
    </div>
  );
}
