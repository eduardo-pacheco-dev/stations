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
import { Renew } from '@carbon/icons-react';

interface AppHeaderProps {
  loading: boolean;
  onRefresh: () => void;
}

export function AppHeader({ loading, onRefresh }: AppHeaderProps) {
  return (
    <Theme theme="g100" className="erb-header-theme">
      <Header aria-label="Gestão de ERBs" className="erb-header">
        <SkipToContent href="#main-content">Pular para o conteúdo principal</SkipToContent>
        <HeaderName
          href="#topo"
          prefix="Rede"
          className="erb-header__name"
          onClick={(event) => event.preventDefault()}
        >
          ERBs
        </HeaderName>
        <HeaderNavigation aria-label="Navegação principal">
          <HeaderMenuItem
            href="#estacoes"
            isCurrentPage
            onClick={(event) => event.preventDefault()}
          >
            Estações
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
        </HeaderGlobalBar>
      </Header>
    </Theme>
  );
}
