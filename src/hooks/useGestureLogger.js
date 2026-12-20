import { useCallback, useEffect, useRef, useState } from 'react';
import { STORAGE_KEYS } from '../constants/studioConstants';
import { downloadTextFile, makeId } from '../utils/textUtils';
import { loadJSON, saveJSON } from '../utils/storage';

const MAX_LOGS = 200;

export function useGestureLogger({ activeView, onPhysicalBack }) {
  const [logs, setLogs] = useState(() => loadJSON(STORAGE_KEYS.GESTURES, []));
  const viewRef = useRef(activeView);
  const backRef = useRef(onPhysicalBack);

  useEffect(() => {
    viewRef.current = activeView;
  }, [activeView]);

  useEffect(() => {
    backRef.current = onPhysicalBack;
  }, [onPhysicalBack]);

  useEffect(() => {
    saveJSON(STORAGE_KEYS.GESTURES, logs);
  }, [logs]);

  const logGesture = useCallback((origin, type, detail = '') => {
    const entry = {
      id: makeId('gst'),
      ts: new Date().toISOString(),
      origin, // 'fisico' | 'virtual'
      type,
      detail,
      view: viewRef.current,
    };
    setLogs((prev) => [entry, ...prev].slice(0, MAX_LOGS));
  }, []);

  useEffect(() => {
    const onPopState = () => {
      logGesture('fisico', 'Botón / gesto Atrás', 'Navegación del sistema (popstate)');
      backRef.current?.();
    };

    const onVisibility = () => {
      logGesture(
        'fisico',
        document.hidden ? 'Salida de la app' : 'Regreso a la app',
        document.hidden ? 'App en segundo plano' : 'Sesión restaurada'
      );
    };

    const onPageHide = () => {
      logGesture('fisico', 'Suspensión / cierre', 'Evento pagehide del navegador');
    };

    const onOnline = () => logGesture('fisico', 'Red conectada', 'Conexión recuperada');
    const onOffline = () => logGesture('fisico', 'Modo offline', 'Sin conexión a internet');

    let edgeStart = null;
    const onTouchStart = (e) => {
      const t = e.touches?.[0];
      if (!t) return;
      if (t.clientX <= 28) edgeStart = { x: t.clientX, y: t.clientY, side: 'izquierdo' };
      else if (t.clientX >= window.innerWidth - 28) edgeStart = { x: t.clientX, y: t.clientY, side: 'derecho' };
      else edgeStart = null;
    };
    const onTouchEnd = (e) => {
      if (!edgeStart) return;
      const t = e.changedTouches?.[0];
      if (!t) return;
      const dx = t.clientX - edgeStart.x;
      const dy = Math.abs(t.clientY - edgeStart.y);
      if (Math.abs(dx) > 48 && dy < 70) {
        logGesture('fisico', `Deslizamiento borde ${edgeStart.side}`, `Δx ${Math.round(dx)}px`);
      }
      edgeStart = null;
    };

    window.addEventListener('popstate', onPopState);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });

    return () => {
      window.removeEventListener('popstate', onPopState);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [logGesture]);

  const clearLogs = useCallback(() => setLogs([]), []);

  const exportLogs = useCallback((format = 'json') => {
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'csv') {
      const header = 'fecha,origen,tipo,vista,detalle';
      const rows = logs.map((l) =>
        [l.ts, l.origin, l.type, l.view, l.detail]
          .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
          .join(',')
      );
      downloadTextFile(`pulsetrack-gestos-${stamp}.csv`, [header, ...rows].join('\n'), 'text/csv;charset=utf-8');
      return;
    }
    downloadTextFile(`pulsetrack-gestos-${stamp}.json`, JSON.stringify(logs, null, 2), 'application/json');
  }, [logs]);

  const createPadHandlers = useCallback((label = 'Pad táctil') => {
    let start = null;
    let lastTap = 0;
    let holdTimer = null;
    let longFired = false;

    const clearHold = () => {
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }
    };

    return {
      onPointerDown: (e) => {
        start = { x: e.clientX, y: e.clientY, time: Date.now() };
        longFired = false;
        clearHold();
        holdTimer = setTimeout(() => {
          longFired = true;
          logGesture('virtual', 'Toque prolongado', label);
        }, 520);
      },
      onPointerMove: (e) => {
        if (!start) return;
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 12) clearHold();
      },
      onPointerUp: (e) => {
        clearHold();
        if (!start) return;
        const dx = e.clientX - start.x;
        const dy = e.clientY - start.y;
        const dist = Math.hypot(dx, dy);

        if (!longFired && dist > 45) {
          const dir = Math.abs(dx) > Math.abs(dy)
            ? (dx > 0 ? 'Swipe derecha' : 'Swipe izquierda')
            : (dy > 0 ? 'Swipe abajo' : 'Swipe arriba');
          logGesture('virtual', dir, `${label} (${Math.round(dist)}px)`);
        } else if (!longFired && dist <= 12) {
          const now = Date.now();
          if (now - lastTap < 310) {
            logGesture('virtual', 'Doble toque', label);
            lastTap = 0;
          } else {
            lastTap = now;
          }
        }
        start = null;
      },
      onPointerCancel: () => {
        clearHold();
        start = null;
      },
    };
  }, [logGesture]);

  return { logs, logGesture, clearLogs, exportLogs, createPadHandlers };
}
