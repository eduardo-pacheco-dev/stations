import { Tag } from '@carbon/react';

type TagType =
  | 'green'
  | 'warm-gray'
  | 'cool-gray'
  | 'purple'
  | 'gray'
  | 'blue'
  | 'cyan'
  | 'teal'
  | 'magenta'
  | 'red';

const STATUS_TAG_TYPE: Record<string, TagType> = {
  Ativa: 'green',
  'Em manutenção': 'warm-gray',
  Inativa: 'cool-gray',
  Planejada: 'purple',
};

// Cores categóricas do Carbon para status personalizados criados na página de
// configuração. O hash mantém a mesma cor para o mesmo texto entre recargas.
const FALLBACK_TAG_TYPES: TagType[] = ['blue', 'cyan', 'teal', 'magenta', 'red', 'gray'];

function fallbackType(status: string): TagType {
  let hash = 0;
  for (let index = 0; index < status.length; index += 1) {
    hash = (hash * 31 + status.charCodeAt(index)) >>> 0;
  }
  return FALLBACK_TAG_TYPES[hash % FALLBACK_TAG_TYPES.length];
}

interface StatusTagProps {
  status: string;
  size?: 'sm' | 'md' | 'lg';
}

export function StatusTag({ status, size = 'md' }: StatusTagProps) {
  return (
    <Tag type={STATUS_TAG_TYPE[status] ?? fallbackType(status)} size={size} className="erb-status-tag">
      {status}
    </Tag>
  );
}
