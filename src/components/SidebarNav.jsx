const NAV_ITEMS = [
  { id: 'lobby', label: 'Lobby', icon: '⌂' },
  { id: 'creator', label: 'Crear', icon: '+' },
  { id: 'songs', label: 'Canciones', icon: '♪' },
  { id: 'setlists', label: 'Listas', icon: '≡' },
  { id: 'sync', label: 'Nube', icon: '☁' },
  { id: 'gestures', label: 'Gestos', icon: '◎' },
];

export function SidebarNav({
  activeView,
  songCount,
  setlistCount,
  pendingOfflineCount = 0,
  hasActiveSong,
  themeMode,
  onToggleTheme,
  onNavigate,
  onNewSetlist,
}) {
  return (
    <aside className="sidebar-nav">
      <div className="brand-box" onClick={() => onNavigate('lobby')}>
        <span className="brand-dot" />
        <div>
          <strong>PulseTrack</strong>
          <small>Studio</small>
        </div>
      </div>

      <nav className="nav-list">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            className={`nav-btn ${activeView === item.id ? 'active' : ''}`}
            onClick={() => onNavigate(item.id)}
          >
            <span className="nav-icon">{item.icon}</span>
            <span className="nav-label">{item.label}</span>
            {item.id === 'songs' && songCount > 0 && <span className="nav-count">{songCount}</span>}
            {item.id === 'setlists' && setlistCount > 0 && <span className="nav-count">{setlistCount}</span>}
            {item.id === 'sync' && pendingOfflineCount > 0 && (
              <span className="nav-count warn">{pendingOfflineCount}</span>
            )}
          </button>
        ))}

        {hasActiveSong && (
          <button
            className={`nav-btn nav-player-btn ${activeView === 'player' ? 'active' : ''}`}
            onClick={() => onNavigate('player')}
          >
            <span className="nav-icon">▶</span>
            <span className="nav-label">Reproductor</span>
          </button>
        )}
      </nav>

      <div className="sidebar-footer">
        <button className="btn-outline full" onClick={onNewSetlist}>
          + Armar lista
        </button>
        <button className="theme-toggle full" onClick={onToggleTheme}>
          {themeMode === 'night' ? '☾ Modo Noche' : '▤ Modo Escritorio'}
        </button>
      </div>
    </aside>
  );
}
