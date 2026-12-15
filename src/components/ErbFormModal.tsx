import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  Button,
  Dropdown,
  InlineLoading,
  InlineNotification,
  Modal,
  TextArea,
  TextInput,
} from '@carbon/react';
import { CheckmarkFilled, WarningFilled } from '@carbon/icons-react';
import { ERB_TIPOS_ESTRUTURA, ERB_UFS } from '../constants';
import {
  coordinateHelperText,
  parseCoordinateInput,
} from '../lib/coordinates';
import {
  createEmptyFormValues,
  formatCepInput,
  recordToFormValues,
  validateErbForm,
} from '../lib/validation';
import { api } from '../services/api';
import { getErrorMessage, isApiError } from '../services/errors';
import {
  AddressLookupError,
  buscarEnderecoPorCep,
  buscarEnderecoPorCoordenadas,
} from '../services/geocoding';
import type {
  ErbConfig,
  ErbField,
  ErbFormErrors,
  ErbFormValues,
  ErbRecord,
} from '../types';

interface ErbFormModalProps {
  mode: 'create' | 'edit';
  record: ErbRecord | null;
  config: ErbConfig;
  onClose: () => void;
  onSaved: (record: ErbRecord, mode: 'create' | 'edit') => void;
}

const TIPO_ESTRUTURA_ITEMS: string[] = [...ERB_TIPOS_ESTRUTURA];
const UF_ITEMS: string[] = [...ERB_UFS];

const FIELD_ORDER: ErbField[] = [
  'siteId',
  'endId',
  'operadora',
  'tecnologia',
  'status',
  'detentora',
  'idDetentora',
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

type LookupState = {
  status: 'loading' | 'success' | 'error';
  message: string;
};

function LookupFeedback({ state, hint }: { state: LookupState | null; hint: string }) {
  if (!state) {
    return <p className="erb-lookup erb-lookup--hint">{hint}</p>;
  }
  if (state.status === 'loading') {
    return (
      <div className="erb-lookup erb-lookup--loading" role="status" aria-live="polite">
        <InlineLoading status="active" description={state.message} iconDescription="Buscando endereço" />
      </div>
    );
  }
  const Icon = state.status === 'success' ? CheckmarkFilled : WarningFilled;
  return (
    <p className={`erb-lookup erb-lookup--${state.status}`} role="status" aria-live="polite">
      <Icon size={16} className="erb-lookup__icon" aria-hidden="true" />
      <span>{state.message}</span>
    </p>
  );
}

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

export function ErbFormModal({ mode, record, config, onClose, onSaved }: ErbFormModalProps) {
  const isEdit = mode === 'edit' && record !== null;
  const [values, setValues] = useState<ErbFormValues>(() =>
    isEdit && record ? recordToFormValues(record) : createEmptyFormValues()
  );
  const [errors, setErrors] = useState<ErbFormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const [cepLookup, setCepLookup] = useState<LookupState | null>(null);
  const [coordinateLookup, setCoordinateLookup] = useState<LookupState | null>(null);
  const valuesRef = useRef(values);
  valuesRef.current = values;
  const cepTimerRef = useRef<number | null>(null);
  const cepAbortRef = useRef<AbortController | null>(null);
  const coordinateTimerRef = useRef<number | null>(null);
  const coordinateAbortRef = useRef<AbortController | null>(null);

  const fieldErrorCount = Object.keys(errors).filter((key) => key !== '_form' && key !== 'id').length;

  const clearCepPending = () => {
    if (cepTimerRef.current !== null) {
      window.clearTimeout(cepTimerRef.current);
      cepTimerRef.current = null;
    }
    if (cepAbortRef.current) {
      cepAbortRef.current.abort();
      cepAbortRef.current = null;
    }
  };

  const cancelCepLookup = () => {
    clearCepPending();
    setCepLookup(null);
  };

  const clearCoordinatePending = () => {
    if (coordinateTimerRef.current !== null) {
      window.clearTimeout(coordinateTimerRef.current);
      coordinateTimerRef.current = null;
    }
    if (coordinateAbortRef.current) {
      coordinateAbortRef.current.abort();
      coordinateAbortRef.current = null;
    }
  };

  const cancelCoordinateLookup = () => {
    clearCoordinatePending();
    setCoordinateLookup(null);
  };

  useEffect(
    () => () => {
      if (cepTimerRef.current !== null) {
        window.clearTimeout(cepTimerRef.current);
      }
      cepAbortRef.current?.abort();
      if (coordinateTimerRef.current !== null) {
        window.clearTimeout(coordinateTimerRef.current);
      }
      coordinateAbortRef.current?.abort();
    },
    []
  );

  const applyAddressFields = (updates: Partial<ErbFormValues>) => {
    const fields = Object.keys(updates) as ErbField[];
    setValues((previous) => ({ ...previous, ...updates }));
    setErrors((previous) => {
      if (!fields.some((field) => Boolean(previous[field])) && !previous._form) {
        return previous;
      }
      const next = { ...previous };
      for (const field of fields) {
        delete next[field];
      }
      delete next._form;
      return next;
    });
    if (submitError) {
      setSubmitError(null);
    }
  };

  const runCepLookup = async (cepValue: string) => {
    if (cepAbortRef.current) {
      cepAbortRef.current.abort();
    }
    const controller = new AbortController();
    cepAbortRef.current = controller;
    setCepLookup({ status: 'loading', message: 'Buscando endereço pelo CEP...' });

    try {
      const result = await buscarEnderecoPorCep(cepValue, controller.signal);
      if (controller.signal.aborted) {
        return;
      }

      const updates: Partial<ErbFormValues> = {};
      if (result.logradouro) updates.logradouro = result.logradouro.slice(0, 150);
      if (result.cidade) updates.cidade = result.cidade.slice(0, 80);
      if (result.uf) updates.uf = result.uf;

      if (Object.keys(updates).length === 0) {
        setCepLookup({
          status: 'error',
          message: 'Nenhum endereço encontrado para o CEP informado. Preencha o endereço manualmente.',
        });
        return;
      }

      applyAddressFields(updates);
      setCepLookup({
        status: 'success',
        message: result.logradouro
          ? 'Endereço preenchido pelo CEP.'
          : 'Cidade e UF preenchidas pelo CEP. Informe o logradouro.',
      });
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }
      setCepLookup({
        status: 'error',
        message:
          error instanceof AddressLookupError
            ? error.message
            : 'Não foi possível buscar o endereço pelo CEP. Preencha o endereço manualmente.',
      });
    } finally {
      if (cepAbortRef.current === controller) {
        cepAbortRef.current = null;
      }
    }
  };

  const scheduleCepLookup = (cepValue: string) => {
    clearCepPending();
    setCepLookup(null);
    if (cepValue.replace(/\D/g, '').length !== 8) {
      return;
    }
    cepTimerRef.current = window.setTimeout(() => {
      cepTimerRef.current = null;
      void runCepLookup(cepValue);
    }, 400);
  };

  const runCoordinateLookup = async (latitude: number, longitude: number) => {
    if (coordinateAbortRef.current) {
      coordinateAbortRef.current.abort();
    }
    const controller = new AbortController();
    coordinateAbortRef.current = controller;
    setCoordinateLookup({ status: 'loading', message: 'Buscando endereço pelas coordenadas...' });

    try {
      const result = await buscarEnderecoPorCoordenadas(latitude, longitude, controller.signal);
      if (controller.signal.aborted) {
        return;
      }

      const updates: Partial<ErbFormValues> = {};
      if (result.logradouro) updates.logradouro = result.logradouro.slice(0, 150);
      if (result.cidade) updates.cidade = result.cidade.slice(0, 80);
      if (result.uf) updates.uf = result.uf;
      if (result.cep) updates.cep = result.cep;
      if (result.numero && !valuesRef.current.numero.trim()) {
        updates.numero = result.numero.slice(0, 20);
      }

      if (Object.keys(updates).length === 0) {
        setCoordinateLookup({
          status: 'error',
          message:
            'Nenhum endereço encontrado para essas coordenadas. Confira os valores ou preencha o endereço manualmente.',
        });
        return;
      }

      applyAddressFields(updates);
      setCoordinateLookup({
        status: 'success',
        message: result.logradouro
          ? 'Endereço preenchido pelas coordenadas.'
          : 'Localização preenchida pelas coordenadas. Confira o logradouro.',
      });
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }
      setCoordinateLookup({
        status: 'error',
        message:
          error instanceof AddressLookupError
            ? error.message
            : 'Não foi possível buscar o endereço pelas coordenadas. Preencha o endereço manualmente.',
      });
    } finally {
      if (coordinateAbortRef.current === controller) {
        coordinateAbortRef.current = null;
      }
    }
  };

  const scheduleCoordinateLookup = () => {
    clearCoordinatePending();
    setCoordinateLookup(null);
    const latitude = parseCoordinateInput(valuesRef.current.latitude, 'lat');
    const longitude = parseCoordinateInput(valuesRef.current.longitude, 'lng');
    if (latitude === null || longitude === null) {
      return;
    }
    coordinateTimerRef.current = window.setTimeout(() => {
      coordinateTimerRef.current = null;
      void runCoordinateLookup(latitude, longitude);
    }, 350);
  };

  const handleCoordinateFocus = () => {
    if (coordinateTimerRef.current !== null) {
      window.clearTimeout(coordinateTimerRef.current);
      coordinateTimerRef.current = null;
    }
    if (coordinateAbortRef.current) {
      coordinateAbortRef.current.abort();
      coordinateAbortRef.current = null;
      setCoordinateLookup((previous) => (previous?.status === 'loading' ? null : previous));
    }
  };

  const setField = (field: ErbField, value: string) => {
    if (field === 'latitude' || field === 'longitude') {
      cancelCoordinateLookup();
    } else if (field === 'logradouro' || field === 'numero' || field === 'cidade' || field === 'uf') {
      cancelCepLookup();
      cancelCoordinateLookup();
    }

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

    if (field === 'cep') {
      scheduleCepLookup(nextValue);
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

    const { errors: validationErrors, data } = validateErbForm(values, config);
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
      selectorPrimaryFocus="#erb-siteId"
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
            <div className="erb-span-6">
              <TextInput
                id="erb-siteId"
                labelText={<FieldLabel text="Site ID" required />}
                placeholder="Ex.: SPO-0135"
                value={values.siteId}
                onChange={(event) => setField('siteId', event.target.value)}
                invalid={Boolean(errors.siteId)}
                invalidText={errors.siteId}
                maxLength={100}
                autoComplete="off"
                helperText="Código de identificação da estação."
                disabled={submitting}
                required
              />
            </div>

            <div className="erb-span-6">
              <TextInput
                id="erb-endId"
                labelText={<FieldLabel text="End ID" required />}
                placeholder="Ex.: END-0135"
                value={values.endId}
                onChange={(event) => setField('endId', event.target.value)}
                invalid={Boolean(errors.endId)}
                invalidText={errors.endId}
                maxLength={100}
                autoComplete="off"
                helperText="Código alternativo de identificação da estação."
                disabled={submitting}
                required
              />
            </div>

            <div className="erb-span-4">
              <Dropdown
                id="erb-operadora"
                titleText={<FieldLabel text="Operadora" required />}
                label="Selecione a operadora"
                items={config.operadora}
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
                items={config.tecnologia}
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
                items={config.status}
                selectedItem={values.status || null}
                onChange={({ selectedItem }) => setField('status', selectedItem ?? '')}
                invalid={Boolean(errors.status)}
                invalidText={errors.status}
                disabled={submitting}
              />
            </div>

            <div className="erb-span-6">
              <TextInput
                id="erb-detentora"
                labelText="Detentora"
                placeholder="Ex.: Detentora S.A."
                value={values.detentora}
                onChange={(event) => setField('detentora', event.target.value)}
                invalid={Boolean(errors.detentora)}
                invalidText={errors.detentora}
                maxLength={100}
                autoComplete="off"
                disabled={submitting}
              />
            </div>

            <div className="erb-span-6">
              <TextInput
                id="erb-idDetentora"
                labelText="ID Detentora"
                placeholder="Ex.: DET-001"
                value={values.idDetentora}
                onChange={(event) => setField('idDetentora', event.target.value)}
                invalid={Boolean(errors.idDetentora)}
                invalidText={errors.idDetentora}
                maxLength={60}
                autoComplete="off"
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
          <LookupFeedback
            state={cepLookup}
            hint="Digite um CEP válido para preencher o endereço automaticamente (ViaCEP)."
          />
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
                helperText={coordinateHelperText(values.latitude, 'lat')}
                onBlur={scheduleCoordinateLookup}
                onFocus={handleCoordinateFocus}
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
                helperText={coordinateHelperText(values.longitude, 'lng')}
                onBlur={scheduleCoordinateLookup}
                onFocus={handleCoordinateFocus}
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
          <LookupFeedback
            state={coordinateLookup}
            hint="Ao sair de latitude ou longitude com ambas preenchidas, o endereço é buscado automaticamente (OpenStreetMap)."
          />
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
