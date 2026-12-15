import type { ReactNode } from 'react';
import {
  Button,
  Modal,
  StructuredListBody,
  StructuredListCell,
  StructuredListRow,
  StructuredListWrapper,
} from '@carbon/react';
import { Edit } from '@carbon/icons-react';
import {
  formatAddress,
  formatCep,
  formatCoordinate,
  formatDateOnly,
  formatDateTime,
  formatHeight,
} from '../lib/erb';
import type { ErbRecord } from '../types';
import { StatusTag } from './StatusTag';

interface ErbDetailsModalProps {
  record: ErbRecord;
  onClose: () => void;
  onEdit: (record: ErbRecord) => void;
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

export function ErbDetailsModal({ record, onClose, onEdit }: ErbDetailsModalProps) {
  return (
    <Modal
      id="erb-details-modal"
      open
      passiveModal
      size="md"
      modalLabel="Estação Rádio Base"
      modalHeading={`Detalhes · ${record.id}`}
      onRequestClose={onClose}
      preventCloseOnClickOutside
      hasScrollingContent
      closeButtonLabel="Fechar detalhes"
      className="erb-details-modal"
    >
      <div className="erb-details__hero">
        <div className="erb-details__identity">
          <h3 className="erb-details__title">{record.nome}</h3>
          <p className="erb-details__subtitle">
            {record.operadora} · {record.tecnologia}
          </p>
        </div>
        <StatusTag status={record.status} />
      </div>

      <StructuredListWrapper
        isFlush
        aria-label={`Informações de ${record.nome}`}
        className="erb-details-list"
      >
        <StructuredListBody>
          <DetailRow label="Operadora">{record.operadora}</DetailRow>
          <DetailRow label="Tecnologia">{record.tecnologia}</DetailRow>
          <DetailRow label="Endereço">{formatAddress(record)}</DetailRow>
          <DetailRow label="CEP">{formatCep(record.cep)}</DetailRow>
          <DetailRow label="Coordenadas">
            <span className="erb-mono">
              {formatCoordinate(record.latitude)}, {formatCoordinate(record.longitude)}
            </span>
          </DetailRow>
          <DetailRow label="Estrutura">
            {record.tipoEstrutura} · {formatHeight(record.altura)}
          </DetailRow>
          <DetailRow label="Bandas">
            {record.bandas || <span className="erb-details__value--muted">Não informadas</span>}
          </DetailRow>
          <DetailRow label="Data de ativação">
            {record.dataAtivacao ? (
              formatDateOnly(record.dataAtivacao)
            ) : (
              <span className="erb-details__value--muted">Não informada</span>
            )}
          </DetailRow>
          <DetailRow
            label="Observações"
            muted={!record.observacoes}
          >
            {record.observacoes ? (
              <span className="erb-details__notes">{record.observacoes}</span>
            ) : (
              'Nenhuma observação registrada.'
            )}
          </DetailRow>
        </StructuredListBody>
      </StructuredListWrapper>

      <div className="erb-details__footer">
        <div className="erb-details__timestamps">
          <span>Criado em {formatDateTime(record.criadoEm)}</span>
          <span>Atualizado em {formatDateTime(record.atualizadoEm)}</span>
        </div>
        <Button kind="tertiary" size="md" renderIcon={Edit} onClick={() => onEdit(record)}>
          Editar ERB
        </Button>
      </div>
    </Modal>
  );
}
