import { Tag } from '@carbon/react';

type TagType = 'green' | 'warm-gray' | 'cool-gray' | 'purple' | 'gray';

const STATUS_TAG_TYPE: Record<string, TagType> = {
  Ativa: 'green',
  'Em manutenção': 'warm-gray',
  Inativa: 'cool-gray',
  Planejada: 'purple',
};

interface StatusTagProps {
  status: string;
  size?: 'sm' | 'md' | 'lg';
}

export function StatusTag({ status, size = 'md' }: StatusTagProps) {
  return (
    <Tag type={STATUS_TAG_TYPE[status] ?? 'gray'} size={size} className="erb-status-tag">
      {status}
    </Tag>
  );
}
