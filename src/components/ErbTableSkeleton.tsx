import {
  SkeletonText,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
} from '@carbon/react';

interface ErbTableSkeletonProps {
  rows?: number;
}

const COLUMNS = [
  { label: 'Site ID', className: 'erb-col-site', width: '80%' },
  { label: 'End ID', className: 'erb-col-end', width: '72%' },
  { label: 'Operadora', className: 'erb-col-operator', width: '70%' },
  { label: 'Detentora', className: 'erb-col-owner', width: '78%' },
  { label: 'Tecnologia', className: 'erb-col-tech', width: '65%' },
  { label: 'Localização', className: 'erb-col-location', width: '80%' },
  { label: 'Status', className: 'erb-col-status', width: '75%' },
  { label: 'Atualizado em', className: 'erb-col-updated', width: '80%' },
];

export function ErbTableSkeleton({ rows = 6 }: ErbTableSkeletonProps) {
  return (
    <TableContainer className="erb-table-container">
      <div className="erb-table-scroll">
        <Table aria-label="Carregando estações" className="erb-table" size="md">
          <TableHead>
            <TableRow>
              {COLUMNS.map((column) => (
                <TableHeader key={column.label} className={column.className}>
                  {column.label}
                </TableHeader>
              ))}
              <TableHeader className="erb-col-actions">
                <span className="cds--visually-hidden">Ações</span>
              </TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {Array.from({ length: rows }).map((_, rowIndex) => (
              <TableRow key={rowIndex}>
                {COLUMNS.map((column) => (
                  <TableCell key={column.label} className={column.className}>
                    <SkeletonText width={column.width} />
                  </TableCell>
                ))}
                <TableCell className="erb-col-actions">
                  <SkeletonText width="24px" />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </TableContainer>
  );
}
