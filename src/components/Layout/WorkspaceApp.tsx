import { useEffect, lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { seedDefaultData } from '../../db/database';
import { usePageStore } from '../../stores/pageStore';
import { useTrackerStore } from '../../stores/trackerStore';
import { useUIStore } from '../../stores/uiStore';
import { useSecurityStore, registerLockCleanup } from '../../stores/securityStore';
import { useIntelligenceStore, cancelPendingFlashcardSync } from '../../stores/intelligenceStore';
import { useBacklinkStore, cancelPendingBacklinkIndexers, clearBacklinkTargets } from '../../stores/backlinkStore';
import { useCrossTabSync } from '../../hooks/useCrossTabSync';
import { undo, redo, clearHistory, persistenceWorker } from '../../core/commandBus';
import { startCompaction, stopCompaction } from '../../core/sortKeyCompaction';
import { terminateWorker } from '../../core/transformWorker';
import { clearAllCrdtDocs } from '../../core/crdtManager';
import { IntelligenceService } from '../../utils/intelligenceService';
import { revokeAllBlobUrls } from '../../utils/blobService';
import AppLayout from './AppLayout';
import CommandPalette from '../CommandPalette/CommandPalette';
import ManiacLogo from '../Common/ManiacLogo';
import UnlockScreen from './UnlockScreen';
import RestorePreviewModal from '../Settings/RestorePreviewModal';
import { useSettingsStore } from '../../stores/settingsStore';
import ToastContainer from '../Common/ToastContainer';
import SEO from '../../seo/SEO';
import { SITE_URL } from '../../seo/constants';

// Register all command handlers on module load
import '../../core/commandHandlers';

// Lazy load heavy components
const PageEditor = lazy(() => import('../Editor/PageEditor'));
const Dashboard = lazy(() => import('../Dashboard/Dashboard'));
const NotionImportModal = lazy(() => import('../Settings/NotionImportModal'));
const SettingsModal = lazy(() => import('../Settings/SettingsModal').then(m => ({ default: m.SettingsModal })));

function LoadingFallback() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: '40px 64px', maxWidth: '960px', margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '32px' }}>
        <ManiacLogo size="sm" animate />
        <div className="skeleton" style={{ width: '120px', height: '18px' }} />
      </div>
      <div className="skeleton skeleton-title" style={{ width: '40%', height: '36px', marginBottom: '24px' }} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div className="skeleton skeleton-text" style={{ width: '90%' }} />
        <div className="skeleton skeleton-text" style={{ width: '75%' }} />
        <div className="skeleton skeleton-text" style={{ width: '85%' }} />
        <div className="skeleton skeleton-text" style={{ width: '60%' }} />
      </div>
    </div>
  );
}

export default function WorkspaceApp() {
  const loadPages = usePageStore((s) => s.loadPages);
  const loadTrackers = useTrackerStore((s) => s.loadTrackers);
  const commandPaletteOpen = useUIStore((s) => s.commandPaletteOpen);
  const closeCommandPalette = useUIStore((s) => s.closeCommandPalette);
  const activeModal = useUIStore((s) => s.modal);
  const closeModal = useUIStore((s) => s.closeModal);

  const isLocked = useSecurityStore(s => s.isLocked);

  // Settings
  const theme = useSettingsStore(s => s.theme);
  const fontFamily = useSettingsStore(s => s.fontFamily);
  const fontSize = useSettingsStore(s => s.fontSize);
  const autoLockEnabled = useSettingsStore(s => s.autoLockEnabled);
  const autoLockTimeout = useSettingsStore(s => s.autoLockTimeout);
  const lockOnClose = useSettingsStore(s => s.lockOnClose);

  useEffect(() => {
    const applyTheme = (t) => {
      let activeTheme = t;
      if (t === 'system') {
        activeTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      }
      document.documentElement.setAttribute('data-theme', activeTheme);
      document.documentElement.style.colorScheme = activeTheme;
    };

    applyTheme(theme);

    if (theme === 'system') {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      const listener = (e) => {
        const active = e.matches ? 'dark' : 'light';
        document.documentElement.setAttribute('data-theme', active);
        document.documentElement.style.colorScheme = active;
      };
      media.addEventListener('change', listener);
      return () => media.removeEventListener('change', listener);
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.style.setProperty('--font-sans',
      fontFamily === 'JetBrains Mono' ? "var(--font-mono)" :
      fontFamily === 'System' ? "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" :
      "'Geist', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    );
  }, [fontFamily]);

  useEffect(() => {
    const sizes = { compact: '14px', default: '16px', comfortable: '18px' };
    document.documentElement.style.fontSize = sizes[fontSize] || '16px';
  }, [fontSize]);

  // Cross-tab sync
  useCrossTabSync();

  // Register synchronous lock cleanups so zero decrypted state survives in memory
  useEffect(() => {
    return registerLockCleanup(() => {
      stopCompaction();
      persistenceWorker.postMessage({ type: 'FORCE_FLUSH' });
      clearHistory();
      clearAllCrdtDocs();
      cancelPendingFlashcardSync();
      cancelPendingBacklinkIndexers();
      clearBacklinkTargets();
      IntelligenceService.invalidateCache();
      revokeAllBlobUrls();
      usePageStore.setState(s => ({ pages: [], archivedPages: [], currentPageId: null, lastLoadId: (s.lastLoadId || 0) + 1 }));
      useTrackerStore.setState({ trackers: [], entries: [], currentTrackerId: null });
      useIntelligenceStore.setState({
        nextActions: [],
        forgetting: { stalePages: [], abandonedTodos: [] },
        weeklyFocus: null,
        flashcards: [],
      });
      useBacklinkStore.setState({ forwardLinks: {}, backwardLinks: {}, backlinkDetails: {} });
    });
  }, []);

  // Initialize workspace ONLY after unlock
  useEffect(() => {
    if (isLocked) return;
    let cancelled = false;
    const init = async () => {
      await seedDefaultData();
      if (cancelled) return;
      await loadPages();
      await loadTrackers();
      await useBacklinkStore.getState().rebuildIndex();
      await useIntelligenceStore.getState().analyze();
      if (!cancelled) startCompaction();
    };
    init();

    return () => {
      cancelled = true;
      stopCompaction();
    };
  }, [isLocked, loadPages, loadTrackers]);

  // Teardown background workers strictly on WorkspaceApp unmount
  useEffect(() => {
    return () => {
      stopCompaction();
      persistenceWorker.postMessage({ type: 'FORCE_FLUSH' });
      terminateWorker();
    };
  }, []);

  // Auto-lock after configured inactivity period
  useEffect(() => {
    if (isLocked || !autoLockEnabled) return;
    const timeoutMs = Math.max(1, Number(autoLockTimeout) || 5) * 60 * 1000;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const resetTimer = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        useSecurityStore.getState().lock();
      }, timeoutMs);
    };

    const events = ['mousemove', 'keydown', 'pointerdown', 'touchstart', 'scroll'];
    events.forEach(ev => window.addEventListener(ev, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      if (timer) clearTimeout(timer);
      events.forEach(ev => window.removeEventListener(ev, resetTimer));
    };
  }, [isLocked, autoLockEnabled, autoLockTimeout]);

  // Flush & lock on tab/window close when lockOnClose is enabled
  useEffect(() => {
    if (isLocked || !lockOnClose) return;
    const handleBeforeUnload = () => {
      persistenceWorker.postMessage({ type: 'FORCE_FLUSH' });
      useSecurityStore.getState().lock();
    };
    window.addEventListener('pagehide', handleBeforeUnload);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('pagehide', handleBeforeUnload);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isLocked, lockOnClose]);

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        useUIStore.getState().toggleCommandPalette();
      }
      // Command bus undo/redo (Ctrl+Z / Ctrl+Shift+Z)
      const isEditableTarget = (el: Element | null) => {
        if (!el) return false;
        const tag = el.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
        if ((el as HTMLElement).isContentEditable) return true;
        return Boolean(el.closest?.('.tiptap-editor'));
      };
      if ((e.metaKey || e.ctrlKey) && e.key === 'z' && !e.shiftKey) {
        if (!isEditableTarget(document.activeElement)) {
          e.preventDefault();
          undo();
        }
      }
      if ((e.metaKey || e.ctrlKey) && ((e.key === 'z' && e.shiftKey) || e.key === 'y')) {
        if (!isEditableTarget(document.activeElement)) {
          e.preventDefault();
          redo();
        }
      }
      if (e.key === 'Escape') {
        useUIStore.getState().closeCommandPalette();
        useUIStore.getState().closeContextMenu();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  if (isLocked) {
    return (
      <>
        <SEO
          title="MANIAC Workspace — Unlock"
          description="Enter master key to unlock MANIAC local-first workspace."
          robots="noindex, nofollow"
          canonical={`${SITE_URL}/app`}
        />
        <UnlockScreen />
      </>
    );
  }

  return (
    <>
      <SEO
        title="MANIAC Workspace"
        description="Local-first knowledge, notes, and productivity workspace."
        robots="noindex, nofollow"
        canonical={`${SITE_URL}/app`}
      />
      <AppLayout>
        <Suspense fallback={<LoadingFallback />}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/page/:pageId" element={<PageEditor />} />
            <Route path="*" element={<Navigate to="/app" replace />} />
          </Routes>
        </Suspense>
      </AppLayout>
      {commandPaletteOpen && <CommandPalette onClose={closeCommandPalette} />}
      {activeModal?.type === 'settings' && (
        <Suspense fallback={null}>
          <SettingsModal onClose={closeModal} initialTab={(activeModal as any)?.initialTab || 'Appearance'} />
        </Suspense>
      )}
      <RestorePreviewModal />
      <Suspense fallback={null}>
        <NotionImportModal />
      </Suspense>
      <ToastContainer />
    </>
  );
}
