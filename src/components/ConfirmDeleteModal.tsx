import { useRef, useState } from 'react';
import { InlineNotification, Modal } from '@carbon/react';
import { api } from '../services/api';
import { getErrorMessage } from '../services/errors';
import type { ErbRecord } from '../types';

interface ConfirmDeleteModalProps {
  record: ErbRecord;
  onClose: () => void;
  onDeleted: (record: ErbRecord) => void;
}

export function ConfirmDeleteModal({ record, onClose, onDeleted }: ConfirmDeleteModalProps) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const deletingRef = useRef(false);

  const handleConfirm = async () => {
    if (deletingRef.current) {
      return;
    }
    deletingRef.current = true;
    setDeleting(true);
    setError(null);
    try {
      await api.excluirErb(record.id);
      onDeleted(record);
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  const handleClose = () => {
    if (!deletingRef.current) {
      onClose();
    }
  };

  return (
    <Modal
      id="erb-delete-modal"
      open
      danger
      size="sm"
      modalLabel="Ação irreversível"
      modalHeading="Excluir ERB?"
      primaryButtonText={deleting ? 'Excluindo...' : 'Excluir'}
      secondaryButtonText="Cancelar"
      primaryButtonDisabled={deleting}
      dangerDescription="Excluir permanentemente a estação"
      onRequestSubmit={() => {
        void handleConfirm();
      }}
      onRequestClose={handleClose}
      preventCloseOnClickOutside
      closeButtonLabel={deleting ? 'Fechamento bloqueado durante a exclusão' : 'Fechar'}
      className="erb-delete-modal"
    >
      {error && (
        <InlineNotification
          kind="error"
          lowContrast
          hideCloseButton
          title="Não foi possível excluir a ERB"
          subtitle={error}
          className="erb-delete__notification"
        />
      )}

      <p className="erb-delete__text">
        Você está prestes a excluir permanentemente a estação com{' '}
        <strong>Site ID {record.siteId || 'não informado'}</strong> e{' '}
        <strong>End ID {record.endId || 'não informado'}</strong> (código interno{' '}
        <strong>{record.id}</strong>).
      </p>
      <p className="erb-delete__text erb-delete__text--secondary">
        O registro será removido da planilha do Google Sheets e não poderá ser recuperado.
        {deleting ? ' Aguarde a conclusão da exclusão.' : ''}
      </p>
    </Modal>
  );
}
