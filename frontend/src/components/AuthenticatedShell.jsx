import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import microgateLogo from '../assets/logo-site.webp';

const mobileQuery = '(max-width: 768px)';

export default function AuthenticatedShell({
  children,
  items,
  accountName,
  activeTab,
  viewKey,
  onNavigate,
  onLogout
}) {
  const [isMobile, setIsMobile] = useState(() => window.matchMedia(mobileQuery).matches);
  const [menuOpen, setMenuOpen] = useState(false);
  const toggleRef = useRef(null);
  const sidebarRef = useRef(null);
  const mainRef = useRef(null);
  const focusAfterClose = useRef(null);
  const drawerOpen = isMobile && menuOpen;

  useEffect(() => {
    const media = window.matchMedia(mobileQuery);
    const update = () => {
      setIsMobile(media.matches);
      if (!media.matches) setMenuOpen(false);
    };
    media.addEventListener('change', update);
    update();
    return () => media.removeEventListener('change', update);
  }, []);

  useLayoutEffect(() => {
    mainRef.current.scrollTop = 0;
  }, [viewKey]);

  useLayoutEffect(() => {
    if (drawerOpen) {
      const activeLink = sidebarRef.current.querySelector('[aria-current="page"]');
      (activeLink || sidebarRef.current.querySelector('button')).focus();
    } else if (focusAfterClose.current) {
      focusAfterClose.current.current?.focus({ preventScroll: true });
      focusAfterClose.current = null;
    }
  }, [drawerOpen]);

  function closeMenu(focusTarget = toggleRef) {
    focusAfterClose.current = focusTarget;
    setMenuOpen(false);
  }

  function navigate(id) {
    if (onNavigate(id) && drawerOpen) closeMenu(mainRef);
  }

  function renderLink({ id, label }) {
    return (
      <button
        key={id}
        type="button"
        className="sidebar-link"
        aria-current={activeTab === id ? 'page' : undefined}
        onClick={() => navigate(id)}
      >
        {label}
      </button>
    );
  }

  return (
    <div className="authenticated-shell">
      <aside
        ref={sidebarRef}
        id="compras-sidebar"
        className={drawerOpen ? 'sidebar sidebar--open' : 'sidebar'}
        aria-label="Menu do Sistema de Compras"
        inert={isMobile && !drawerOpen ? '' : undefined}
        onKeyDown={(event) => {
          if (drawerOpen && event.key === 'Escape') {
            event.preventDefault();
            closeMenu();
          }
        }}
      >
        <div className="sidebar-brand">
          <img src={microgateLogo} alt="Microgate IT Solutions" />
          <strong>Sistema de Compras</strong>
          <button
            type="button"
            className="menu-toggle sidebar-close"
            aria-label="Fechar menu"
            onClick={() => closeMenu()}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
          </button>
        </div>

        {items.length > 0 && (
          <nav className="sidebar-nav" aria-label="Navegação principal">
            {items.map(renderLink)}
          </nav>
        )}

        <div className="sidebar-account">
          <p className="sidebar-account__name">{accountName}</p>
          {renderLink({ id: 'password', label: 'Alterar senha' })}
          <button type="button" className="sidebar-link sidebar-link--danger" onClick={onLogout}>
            Sair
          </button>
        </div>
      </aside>

      {drawerOpen && <div className="sidebar-scrim" aria-hidden="true" onClick={() => closeMenu()} />}

      <div className="shell-main" inert={drawerOpen ? '' : undefined}>
        <header className="mobile-bar">
          <button
            ref={toggleRef}
            type="button"
            className="menu-toggle"
            aria-label="Abrir menu"
            aria-expanded={drawerOpen}
            aria-controls="compras-sidebar"
            onClick={() => setMenuOpen(true)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          </button>
          <strong>Sistema de Compras</strong>
        </header>
        <main ref={mainRef} className="shell-content" tabIndex={-1}>
          <div className="page">{children}</div>
        </main>
      </div>
    </div>
  );
}
