import { useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  Button,
  Dropdown,
  InlineNotification,
  Modal,
  TextArea,
  TextInput,
} from '@carbon/react';
import {
  ERB_OPERADORAS,
  ERB_STATUS,
  ERB_TECNOLOGIAS,
  ERB_TIPOS_ESTRUTURA,
  ERB_UFS,
} from '../constants';
import {
  createEmptyFormValues,
  formatCepInput,
  recordToFormValues,
  validateErbForm,
} from '../lib/validation';
import { api } from '../services/api';
import { getErrorMessage, isApiError } from '../services/errors';
import type {
  ErbField,
  ErbFormErrors,
  ErbFormValues,
  ErbRecord,
} from '../types';

interface ErbFormModalProps {
  mode: 'create' | 'edit';
  record: ErbRecord | null;
  onClose: () => void;
  onSaved: (record: ErbRecord, mode: 'create' | 'edit') => void;
}

const OPERADORA_ITEMS: string[] = [...ERB_OPERADORAS];
const TECNOLOGIA_ITEMS: string[] = [...ERB_TECNOLOGIAS];
const STATUS_ITEMS: string[] = [...ERB_STATUS];
const TIPO_ESTRUTURA_ITEMS: string[] = [...ERB_TIPOS_ESTRUTURA];
const UF_ITEMS: string[] = [...ERB_UFS];

const FIELD_ORDER: ErbField[] = [
  'nome',
  'operadora',
  'tecnologia',
  'status',
  'logradouro',
  'numero',
  'cep',
  'cidade',
  'uf',
  'dataAtivacao',
  'latitude',
  'longitude',
  'tipoEstrutura',
  'altura',
  'bandas',
  'observacoes',
];

function FieldLabel({ text, required = false }: { text: string; required?: boolean }): ReactNode {
  return (
    <>
      {text}
      {required && (
        <>
          <span className="erb-required" aria-hidden="true"> *</span>
          <span className="cds--visually-hidden"> (obrigatório)</span>
        </>
      )}
    </>
  );
}

export function ErbFormModal({ mode, record, onClose, onSaved }: ErbFormModalProps) {
  const isEdit = mode === 'edit' && record !== null;
  const [values, setValues] = useState<ErbFormValues>(() =>
    isEdit && record ? recordToFormValues(record) : createEmptyFormValues()
  );
  const [errors, setErrors] = useState<ErbFormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const fieldErrorCount = Object.keys(errors).filter((key) => key !== '_form' && key !== 'id').length;

  const setField = (field: ErbField, value: string) => {
    const nextValue = field === 'cep' ? formatCepInput(value) : value;
    setValues((previous) => ({ ...previous, [field]: nextValue }));
    setErrors((previous) => {
      if (!previous[field] && !previous._form) {
        return previous;
      }
      const next = { ...previous };
      delete next[field];
      delete next._form;
      return next;
    });
    if (submitError) {
      setSubmitError(null);
    }
  };

  const focusFirstInvalid = (nextErrors: ErbFormErrors) => {
    const firstField = FIELD_ORDER.find((field) => Boolean(nextErrors[field]));
    if (!firstField) {
      return;
    }
    window.requestAnimationFrame(() => {
      const element = document.getElementById(`erb-${firstField}`);
      if (element) {
        element.focus();
      }
    });
  };

  const handleSubmit = async () => {
    if (submittingRef.current) {
      return;
    }

    const { errors: validationErrors, data } = validateErbForm(values);
    if (!data) {
      setErrors(validationErrors);
      setSubmitError(null);
      focusFirstInvalid(validationErrors);
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setErrors({});
    setSubmitError(null);

    try {
      const saved =
        isEdit && record
          ? await api.atualizarErb(record.id, data)
          : await api.criarErb(data);
      onSaved(saved, mode);
    } catch (error) {
      if (isApiError(error) && error.fields) {
        const serverErrors = error.fields as ErbFormErrors;
        setErrors(serverErrors);
        setSubmitError(error.message);
        focusFirstInvalid(serverErrors);
      } else {
        setSubmitError(getErrorMessage(error));
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void handleSubmit();
  };

  const handleClose = () => {
    if (!submittingRef.current) {
      onClose();
    }
  };

  const showSummary = submitError !== null;
  const showFieldSummary = submitError === null && fieldErrorCount > 0;

  return (
    <Modal
      id="erb-form-modal"
      open
      size="lg"
      modalLabel={isEdit ? 'Edição de estação' : 'Nova estação'}
      modalHeading={isEdit && record ? `Editar ${record.id}` : 'Cadastrar nova ERB'}
      primaryButtonText={submitting ? 'Salvando...' : isEdit ? 'Salvar alterações' : 'Cadastrar ERB'}
      secondaryButtonText="Cancelar"
      primaryButtonDisabled={submitting}
      onRequestSubmit={() => {
        void handleSubmit();
      }}
      onRequestClose={handleClose}
      preventCloseOnClickOutside
      hasScrollingContent
      selectorPrimaryFocus="#erb-nome"
      closeButtonLabel={submitting ? 'Fechamento bloqueado durante o salvamento' : 'Fechar'}
      className="erb-form-modal"
    >
      <form id="erb-form" className="erb-form" onSubmit={handleFormSubmit} noValidate aria-busy={submitting}>
        <p className="erb-form__hint">
          Campos com <span className="erb-required">*</span> são obrigatórios.
        </p>

        {showSummary && (
          <InlineNotification
            kind="error"
            lowContrast
            hideCloseButton
            title="Não foi possível salvar a ERB"
            subtitle={submitError ?? undefined}
            className="erb-form__notification"
          />
        )}
        {showFieldSummary && (
          <InlineNotification
            kind="error"
            lowContrast
            hideCloseButton
            title="Verifique os campos destacados"
            subtitle={`${fieldErrorCount} ${fieldErrorCount === 1 ? 'campo precisa' : 'campos precisam'} de atenção antes de salvar.`}
            className="erb-form__notification"
          />
        )}

        <section className="erb-form__section" aria-labelledby="erb-form-section-identificacao">
          <h3 id="erb-form-section-identificacao" className="erb-form__section-title">
            Identificação
          </h3>
          <div className="erb-form-grid">
            <div className="erb-span-12">
              <TextInput
                id="erb-nome"
                labelText={<FieldLabel text="Nome da estação" required />}
                placeholder="Ex.: ERB Paulista — Rooftop"
                value={values.nome}
                onChange={(event) => setField('nome', event.target.value)}
                invalid={Boolean(errors.nome)}
                invalidText={errors.nome}
                maxLength={100}
                autoComplete="off"
                disabled={submitting}
                required
              />
            </div>

            <div className="erb-span-4">
              <Dropdown
                id="erb-operadora"
                titleText={<FieldLabel text="Operadora" required />}
                label="Selecione a operadora"
                items={OPERADORA_ITEMS}
                selectedItem={values.operadora || null}
                onChange={({ selectedItem }) => setField('operadora', selectedItem ?? '')}
                invalid={Boolean(errors.operadora)}
                invalidText={errors.operadora}
                disabled={submitting}
              />
            </div>

            <div className="erb-span-4">
              <Dropdown
                id="erb-tecnologia"
                titleText={<FieldLabel text="Tecnologia" required />}
                label="Selecione a tecnologia"
                items={TECNOLOGIA_ITEMS}
                selectedItem={values.tecnologia || null}
                onChange={({ selectedItem }) => setField('tecnologia', selectedItem ?? '')}
                invalid={Boolean(errors.tecnologia)}
                invalidText={errors.tecnologia}
                disabled={submitting}
              />
            </div>

            <div className="erb-span-4">
              <Dropdown
                id="erb-status"
                titleText={<FieldLabel text="Status" required />}
                label="Selecione o status"
                items={STATUS_ITEMS}
                selectedItem={values.status || null}
                onChange={({ selectedItem }) => setField('status', selectedItem ?? '')}
                invalid={Boolean(errors.status)}
                invalidText={errors.status}
                disabled={submitting}
              />
            </div>
          </div>
        </section>

        <section className="erb-form__section" aria-labelledby="erb-form-section-localizacao">
          <h3 id="erb-form-section-localizacao" className="erb-form__section-title">
            Localização
          </h3>
          <div className="erb-form-grid">
            <div className="erb-span-7">
              <TextInput
                id="erb-logradouro"
                labelText={<FieldLabel text="Logradouro" required />}
                placeholder="Ex.: Avenida Paulista"
                value={values.logradouro}
                onChange={(event) => setField('logradouro', event.target.value)}
                invalid={Boolean(errors.logradouro)}
                invalidText={errors.logradouro}
                maxLength={150}
                autoComplete="off"
                disabled={submitting}
                required
              />
            </div>

            <div className="erb-span-2">
              <TextInput
                id="erb-numero"
                labelText="Número"
                placeholder="s/n"
                value={values.numero}
                onChange={(event) => setField('numero', event.target.value)}
                invalid={Boolean(errors.numero)}
                invalidText={errors.numero}
                maxLength={20}
                autoComplete="off"
                disabled={submitting}
              />
            </div>

            <div className="erb-span-3">
              <TextInput
                id="erb-cep"
                labelText="CEP"
                placeholder="00000-000"
                value={values.cep}
                onChange={(event) => setField('cep', event.target.value)}
                invalid={Boolean(errors.cep)}
                invalidText={errors.cep}
                inputMode="numeric"
                maxLength={9}
                autoComplete="off"
                disabled={submitting}
              />
            </div>

            <div className="erb-span-5">
              <TextInput
                id="erb-cidade"
                labelText={<FieldLabel text="Cidade" required />}
                placeholder="Ex.: São Paulo"
                value={values.cidade}
                onChange={(event) => setField('cidade', event.target.value)}
                invalid={Boolean(errors.cidade)}
                invalidText={errors.cidade}
                maxLength={80}
                autoComplete="off"
                disabled={submitting}
                required
              />
            </div>

            <div className="erb-span-2">
              <Dropdown
                id="erb-uf"
                titleText={<FieldLabel text="UF" required />}
                label="UF"
                items={UF_ITEMS}
                selectedItem={values.uf || null}
                onChange={({ selectedItem }) => setField('uf', selectedItem ?? '')}
                invalid={Boolean(errors.uf)}
                invalidText={errors.uf}
                disabled={submitting}
              />
            </div>

            <div className="erb-span-5">
              <TextInput
                id="erb-dataAtivacao"
                type="date"
                labelText="Data de ativação"
                value={values.dataAtivacao}
                onChange={(event) => setField('dataAtivacao', event.target.value)}
                invalid={Boolean(errors.dataAtivacao)}
                invalidText={errors.dataAtivacao}
                helperText="Opcional. Pode ser uma data futura para estações planejadas."
                disabled={submitting}
              />
            </div>
          </div>
        </section>

        <section className="erb-form__section" aria-labelledby="erb-form-section-tecnica">
          <h3 id="erb-form-section-tecnica" className="erb-form__section-title">
            Dados técnicos
          </h3>
          <div className="erb-form-grid">
            <div className="erb-span-3">
              <TextInput
                id="erb-latitude"
                labelText={<FieldLabel text="Latitude" required />}
                placeholder="-23,550500"
                value={values.latitude}
                onChange={(event) => setField('latitude', event.target.value)}
                invalid={Boolean(errors.latitude)}
                invalidText={errors.latitude}
                inputMode="decimal"
                autoComplete="off"
                helperText="Entre -90 e 90."
                disabled={submitting}
                required
              />
            </div>

            <div className="erb-span-3">
              <TextInput
                id="erb-longitude"
                labelText={<FieldLabel text="Longitude" required />}
                placeholder="-46,633300"
                value={values.longitude}
                onChange={(event) => setField('longitude', event.target.value)}
                invalid={Boolean(errors.longitude)}
                invalidText={errors.longitude}
                inputMode="decimal"
                autoComplete="off"
                helperText="Entre -180 e 180."
                disabled={submitting}
                required
              />
            </div>

            <div className="erb-span-3">
              <Dropdown
                id="erb-tipoEstrutura"
                titleText={<FieldLabel text="Tipo de estrutura" required />}
                label="Selecione o tipo"
                items={TIPO_ESTRUTURA_ITEMS}
                selectedItem={values.tipoEstrutura || null}
                onChange={({ selectedItem }) => setField('tipoEstrutura', selectedItem ?? '')}
                invalid={Boolean(errors.tipoEstrutura)}
                invalidText={errors.tipoEstrutura}
                disabled={submitting}
              />
            </div>

            <div className="erb-span-3">
              <TextInput
                id="erb-altura"
                labelText="Altura da estrutura (m)"
                placeholder="Ex.: 42"
                value={values.altura}
                onChange={(event) => setField('altura', event.target.value)}
                invalid={Boolean(errors.altura)}
                invalidText={errors.altura}
                inputMode="decimal"
                autoComplete="off"
                helperText="Opcional. Até 300 m."
                disabled={submitting}
              />
            </div>

            <div className="erb-span-12">
              <TextInput
                id="erb-bandas"
                labelText="Bandas de frequência"
                placeholder="Ex.: 700 MHz, 2,1 GHz, 3,5 GHz"
                value={values.bandas}
                onChange={(event) => setField('bandas', event.target.value)}
                invalid={Boolean(errors.bandas)}
                invalidText={errors.bandas}
                maxLength={120}
                autoComplete="off"
                helperText="Opcional. Separe as bandas por vírgula."
                disabled={submitting}
              />
            </div>

            <div className="erb-span-12">
              <TextArea
                id="erb-observacoes"
                labelText="Observações"
                placeholder="Informações operacionais, pendências, janelas de manutenção..."
                value={values.observacoes}
                onChange={(event) => setField('observacoes', event.target.value)}
                invalid={Boolean(errors.observacoes)}
                invalidText={errors.observacoes}
                rows={4}
                maxCount={1000}
                maxLength={1000}
                enableCounter
                disabled={submitting}
              />
            </div>
          </div>
        </section>

        {submitting && (
          <p className="erb-form__saving" role="status" aria-live="polite">
            Salvando dados na planilha do Google Sheets...
          </p>
        )}

        {/* Botão oculto permite enviar o formulário com Enter nos campos de texto. */}
        <Button
          type="submit"
          tabIndex={-1}
          aria-hidden="true"
          style={{ display: 'none' }}
        >
          Salvar
        </Button>
      </form>
    </Modal>
  );
}
