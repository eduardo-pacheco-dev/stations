import { ToastNotification } from '@carbon/react';
import type { ToastKind, ToastMessage } from '../types';

interface ToastStackProps {
  toasts: ToastMessage[];
  onDismiss: (id: number) => void;
}

const ICON_DESCRIPTION: Record<ToastKind, string> = {
  success: 'Sucesso',
  error: 'Erro',
  info: 'Informação',
  warning: 'Atenção',
};

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) {
    return null;
  }

  return (
    <div className="erb-toasts" aria-label="Notificações">
      {toasts.map((toast) => (
        <ToastNotification
          key={toast.id}
          kind={toast.kind}
          lowContrast
          title={toast.title}
          subtitle={toast.subtitle}
          timeout={toast.kind === 'error' ? 8000 : 5000}
          role={toast.kind === 'error' ? 'alert' : 'status'}
          statusIconDescription={ICON_DESCRIPTION[toast.kind]}
          aria-label="Fechar notificação"
          onClose={() => onDismiss(toast.id)}
          onCloseButtonClick={() => onDismiss(toast.id)}
          className="erb-toast"
        />
      ))}
    </div>
  );
}
