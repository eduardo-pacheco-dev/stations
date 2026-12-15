import type { ReactNode } from 'react';
import {
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
} from '@carbon/react';
import { Edit, TrashCan, View } from '@carbon/icons-react';
import { formatDateTime } from '../lib/erb';
import type { ErbRecord, ErbSortKey, SortDirection } from '../types';
import { StatusTag } from './StatusTag';

interface ErbTableProps {
  records: ErbRecord[];
  sortKey: ErbSortKey;
  sortDirection: SortDirection;
  onSort: (key: ErbSortKey) => void;
  onView: (record: ErbRecord) => void;
  onEdit: (record: ErbRecord) => void;
  onDelete: (record: ErbRecord) => void;
}

interface SortableHeader {
  key: ErbSortKey;
  label: string;
  className?: string;
}

const SORTABLE_HEADERS: SortableHeader[] = [
  { key: 'siteId', label: 'Site ID', className: 'erb-col-site' },
  { key: 'endId', label: 'End ID', className: 'erb-col-end' },
  { key: 'operadora', label: 'Operadora', className: 'erb-col-operator' },
];

const DETENTORA_HEADER: SortableHeader = {
  key: 'detentora',
  label: 'Detentora',
  className: 'erb-col-owner',
};

const EXTRA_HEADERS: Array<{ label: string; className?: string }> = [
  { label: 'Tecnologia', className: 'erb-col-tech' },
  { label: 'Localização', className: 'erb-col-location' },
];

const END_SORTABLE_HEADERS: SortableHeader[] = [
  { key: 'status', label: 'Status', className: 'erb-col-status' },
  { key: 'atualizadoEm', label: 'Atualizado em', className: 'erb-col-updated' },
];

/** Descrição em português para leitores de tela nos cabeçalhos ordenáveis. */
function translateSort(
  _messageId: string,
  args?: {
    header?: ReactNode;
    isSortHeader?: boolean;
    sortDirection?: string;
  }
): string {
  const label = typeof args?.header === 'string' ? args.header : 'coluna';
  if (args?.isSortHeader && args.sortDirection === 'ASC') {
    return `Ordenar por ${label} em ordem decrescente`;
  }
  if (args?.isSortHeader && args.sortDirection === 'DESC') {
    return `Ordenar por ${label} em ordem crescente`;
  }
  return `Ordenar por ${label} em ordem crescente`;
}

function SortableHeaderCell({
  header,
  sortKey,
  sortDirection,
  onSort,
}: {
  header: SortableHeader;
  sortKey: ErbSortKey;
  sortDirection: SortDirection;
  onSort: (key: ErbSortKey) => void;
}) {
  const isActive = sortKey === header.key;
  return (
    <TableHeader
      className={header.className}
      isSortable
      isSortHeader={isActive}
      sortDirection={isActive ? sortDirection : 'NONE'}
      onClick={() => onSort(header.key)}
      translateWithId={translateSort}
    >
      {header.label}
    </TableHeader>
  );
}

export function ErbTable({
  records,
  sortKey,
  sortDirection,
  onSort,
  onView,
  onEdit,
  onDelete,
}: ErbTableProps) {
  return (
    <TableContainer className="erb-table-container">
      <div className="erb-table-scroll">
        <Table
          aria-label="Estações Rádio Base cadastradas"
          className="erb-table"
          size="md"
          isSortable
        >
          <TableHead>
            <TableRow>
              {SORTABLE_HEADERS.map((header) => (
                <SortableHeaderCell
                  key={header.key}
                  header={header}
                  sortKey={sortKey}
                  sortDirection={sortDirection}
                  onSort={onSort}
                />
              ))}
              <SortableHeaderCell
                header={DETENTORA_HEADER}
                sortKey={sortKey}
                sortDirection={sortDirection}
                onSort={onSort}
              />
              {EXTRA_HEADERS.map((header) => (
                <TableHeader key={header.label} className={header.className}>
                  {header.label}
                </TableHeader>
              ))}
              {END_SORTABLE_HEADERS.map((header) => (
                <SortableHeaderCell
                  key={header.key}
                  header={header}
                  sortKey={sortKey}
                  sortDirection={sortDirection}
                  onSort={onSort}
                />
              ))}
              <TableHeader className="erb-col-actions">
                <span className="cds--visually-hidden">Ações</span>
              </TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {records.map((record) => (
              <TableRow key={record.id}>
                <TableCell className="erb-col-site">
                  <button
                    type="button"
                    className="erb-name-link"
                    onClick={() => onView(record)}
                    title={`Visualizar ${record.siteId || record.id}`}
                  >
                    {record.siteId || '—'}
                  </button>
                  <span className="erb-cell-secondary erb-code">{record.id}</span>
                </TableCell>
                <TableCell className="erb-col-end">
                  <span className="erb-end-id">{record.endId || '—'}</span>
                </TableCell>
                <TableCell className="erb-col-operator">{record.operadora}</TableCell>
                <TableCell className="erb-col-owner">
                  <span className="erb-cell-primary">{record.detentora || '—'}</span>
                  {record.idDetentora && (
                    <span className="erb-cell-secondary erb-cell-truncate erb-owner-id">
                      ID: {record.idDetentora}
                    </span>
                  )}
                </TableCell>
                <TableCell className="erb-col-tech">
                  <span className="erb-tech">{record.tecnologia}</span>
                </TableCell>
                <TableCell className="erb-col-location">
                  <span className="erb-cell-primary">
                    {record.cidade}/{record.uf}
                  </span>
                  <span
                    className="erb-cell-secondary erb-cell-truncate"
                    title={`${record.logradouro}${record.numero ? `, ${record.numero}` : ''}`}
                  >
                    {record.logradouro}
                    {record.numero ? `, ${record.numero}` : ''}
                  </span>
                </TableCell>
                <TableCell className="erb-col-status">
                  <StatusTag status={record.status} size="sm" />
                </TableCell>
                <TableCell className="erb-col-updated">
                  <span className="erb-date">{formatDateTime(record.atualizadoEm)}</span>
                </TableCell>
                <TableCell className="erb-col-actions">
                  <div className="erb-row-actions">
                    <IconButton
                      kind="ghost"
                      size="sm"
                      label={`Visualizar ${record.siteId || record.id}`}
                      onClick={() => onView(record)}
                      className="erb-row-action"
                    >
                      <View size={16} />
                    </IconButton>
                    <IconButton
                      kind="ghost"
                      size="sm"
                      label={`Editar ${record.siteId || record.id}`}
                      onClick={() => onEdit(record)}
                      className="erb-row-action"
                    >
                      <Edit size={16} />
                    </IconButton>
                    <IconButton
                      kind="ghost"
                      size="sm"
                      label={`Excluir ${record.siteId || record.id}`}
                      onClick={() => onDelete(record)}
                      className="erb-row-action erb-row-action--danger"
                    >
                      <TrashCan size={16} />
                    </IconButton>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </TableContainer>
  );
}
