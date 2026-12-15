import {
  Header,
  HeaderGlobalAction,
  HeaderGlobalBar,
  HeaderMenuItem,
  HeaderName,
  HeaderNavigation,
  SkipToContent,
  Theme,
} from '@carbon/react';
import { Renew, Settings, Upload } from '@carbon/icons-react';

export type AppPage = 'estacoes' | 'importar' | 'configuracoes';

interface AppHeaderProps {
  currentPage: AppPage;
  loading: boolean;
  onNavigate: (page: AppPage) => void;
  onRefresh: () => void;
}

export function AppHeader({ currentPage, loading, onNavigate, onRefresh }: AppHeaderProps) {
  return (
    <Theme theme="g100" className="erb-header-theme">
      <Header aria-label="Gestão de ERBs" className="erb-header">
        <SkipToContent href="#main-content">Pular para o conteúdo principal</SkipToContent>
        <HeaderName
          href="#estacoes"
          prefix="Rede"
          className="erb-header__name"
          onClick={(event) => {
            event.preventDefault();
            onNavigate('estacoes');
          }}
        >
          ERBs
        </HeaderName>
        <HeaderNavigation aria-label="Navegação principal">
          <HeaderMenuItem
            href="#estacoes"
            isCurrentPage={currentPage === 'estacoes'}
            onClick={(event) => {
              event.preventDefault();
              onNavigate('estacoes');
            }}
          >
            Estações
          </HeaderMenuItem>
          <HeaderMenuItem
            href="#importar"
            isCurrentPage={currentPage === 'importar'}
            onClick={(event) => {
              event.preventDefault();
              onNavigate('importar');
            }}
          >
            Importar
          </HeaderMenuItem>
          <HeaderMenuItem
            href="#configuracoes"
            isCurrentPage={currentPage === 'configuracoes'}
            onClick={(event) => {
              event.preventDefault();
              onNavigate('configuracoes');
            }}
          >
            Configurações
          </HeaderMenuItem>
        </HeaderNavigation>
        <HeaderGlobalBar>
          <HeaderGlobalAction
            aria-label={loading ? 'Atualizando dados' : 'Atualizar dados'}
            tooltipAlignment="end"
            onClick={() => {
              if (!loading) {
                onRefresh();
              }
            }}
          >
            <Renew size={20} className={loading ? 'erb-header__spin' : undefined} />
          </HeaderGlobalAction>
          <HeaderGlobalAction
            aria-label="Importar dados"
            tooltipAlignment="end"
            isActive={currentPage === 'importar'}
            onClick={() => onNavigate('importar')}
          >
            <Upload size={20} />
          </HeaderGlobalAction>
          <HeaderGlobalAction
            aria-label="Configurações"
            tooltipAlignment="end"
            isActive={currentPage === 'configuracoes'}
            onClick={() => onNavigate('configuracoes')}
          >
            <Settings size={20} />
          </HeaderGlobalAction>
        </HeaderGlobalBar>
      </Header>
    </Theme>
  );
}
