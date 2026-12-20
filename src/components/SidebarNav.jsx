const NAV_ITEMS = [
  {
    id: 'lobby',
    label: 'Lobby',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 10.5L12 3l9 7.5" />
        <path d="M5 9.5V20h14V9.5" />
      </svg>
    ),
  },
  {
    id: 'creator',
    label: 'Crear',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v8M8 12h8" />
      </svg>
    ),
  },
  {
    id: 'songs',
    label: 'Canciones',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 18V5l12-2v13" />
        <circle cx="6" cy="18" r="3" />
        <circle cx="18" cy="16" r="3" />
      </svg>
    ),
  },
  {
    id: 'setlists',
    label: 'Listas',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M8 6h13M8 12h13M8 18h13" />
        <path d="M3 6h.01M3 12h.01M3 18h.01" />
      </svg>
    ),
  },
  {
    id: 'sync',
    label: 'Nube',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M17.5 19H7a4 4 0 0 1-.4-7.98A5.5 5.5 0 0 1 17.3 9a4 4 0 0 1 .2 10Z" />
      </svg>
    ),
  },
];

export function SidebarNav({
  activeView,
  songCount,
  setlistCount,
  pendingOfflineCount = 0,
  themeMode,
  onToggleTheme,
  onNavigate,
  onNewSetlist,
}) {
  return (
    <>
      <header className="mobile-topbar">
        <button type="button" className="mobile-brand" onClick={() => onNavigate('lobby')}>
          <span className="brand-dot" />
          <strong>PulseTrack</strong>
        </button>

        <div className="mobile-topbar-actions">
          <button type="button" className="btn-outline sm" onClick={onNewSetlist}>
            + Lista
          </button>
          <button
            type="button"
            className="btn-ghost sm icon-btn"
            onClick={onToggleTheme}
            aria-label={themeMode === 'night' ? 'Cambiar a modo escritorio' : 'Cambiar a modo noche'}
            title={themeMode === 'night' ? 'Modo Escritorio' : 'Modo Noche'}
          >
            {themeMode === 'night' ? '▤' : '☾'}
          </button>
        </div>
      </header>

      <aside className="sidebar-nav" aria-label="Navegación principal">
        <div className="brand-box" onClick={() => onNavigate('lobby')}>
          <span className="brand-dot" />
          <div>
            <strong>PulseTrack</strong>
            <small>Studio</small>
          </div>
        </div>

        <nav className="nav-list">
          {NAV_ITEMS.map((item) => {
            const isActive =
              activeView === item.id || (activeView === 'player' && item.id === 'songs');
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-btn ${isActive ? 'active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onNavigate(item.id)}
              >
                <span className="nav-icon">{item.icon}</span>
                <span className="nav-label">{item.label}</span>
                {item.id === 'songs' && songCount > 0 && (
                  <span className="nav-count">{songCount}</span>
                )}
                {item.id === 'setlists' && setlistCount > 0 && (
                  <span className="nav-count">{setlistCount}</span>
                )}
                {item.id === 'sync' && pendingOfflineCount > 0 && (
                  <span className="nav-count warn">{pendingOfflineCount}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <button type="button" className="btn-outline full" onClick={onNewSetlist}>
            + Armar lista
          </button>
          <button type="button" className="theme-toggle full" onClick={onToggleTheme}>
            {themeMode === 'night' ? '☾ Modo Noche' : '▤ Modo Escritorio'}
          </button>
        </div>
      </aside>
    </>
  );
}
