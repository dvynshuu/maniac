import { lazy, Suspense } from 'react';
import { Routes, Route, useParams, Navigate } from 'react-router-dom';
import ManiacLogo from './components/Common/ManiacLogo';

// Code-split routes with explicit dynamic boundaries
const LandingPage = lazy(() => import('./pages/LandingPage'));
const NotionAlternative = lazy(() => import('./pages/NotionAlternative'));
const ObsidianAlternative = lazy(() => import('./pages/ObsidianAlternative'));
const ActiveRecallNotes = lazy(() => import('./pages/ActiveRecallNotes'));
const TemplateGallery = lazy(() => import('./pages/TemplateGallery'));
const TemplateDetailPage = lazy(() => import('./pages/TemplateDetailPage'));
const SharedPagePreview = lazy(() => import('./pages/SharedPagePreview'));
const WorkspaceApp = lazy(() => import('./components/Layout/WorkspaceApp'));
const NotFound = lazy(() => import('./pages/NotFound'));

// Deferred non-blocking analytics
const Analytics = lazy(() => 
  import('@vercel/analytics/react').then(m => ({ default: m.Analytics }))
);
const SpeedInsights = lazy(() => 
  import('@vercel/speed-insights/react').then(m => ({ default: m.SpeedInsights }))
);

// Route prefetch triggers for rapid page transitions
export const preloadWorkspace = () => import('./components/Layout/WorkspaceApp');
export const preloadTemplates = () => import('./pages/TemplateGallery');

function RouteLoadingFallback() {
  return (
    <div 
      className="route-loading-fallback"
      role="status"
      aria-label="Loading page"
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'var(--color-bg, #000000)',
        color: 'var(--color-fg, #FAFAFA)',
        gap: '16px'
      }}
    >
      <ManiacLogo size="md" animate />
      <div style={{
        fontFamily: 'var(--font-mono)',
        fontSize: '11px',
        color: 'var(--color-fg-tertiary)',
        letterSpacing: '0.08em',
        textTransform: 'uppercase'
      }}>
        Initializing MANIAC...
      </div>
    </div>
  );
}

function LegacyPageRedirect() {
  const { pageId } = useParams();
  return <Navigate to={`/app/page/${pageId}`} replace />;
}

export default function App() {
  return (
    <>
      <Suspense fallback={<RouteLoadingFallback />}>
        <Routes>
          {/* Public SEO Landing Page */}
          <Route path="/" element={<LandingPage />} />

          {/* Dedicated Programmatic SEO Pages */}
          <Route path="/notion-alternative" element={<NotionAlternative />} />
          <Route path="/obsidian-alternative" element={<ObsidianAlternative />} />
          <Route path="/active-recall-notes" element={<ActiveRecallNotes />} />
          <Route path="/templates" element={<TemplateGallery />} />
          <Route path="/templates/:slug" element={<TemplateDetailPage />} />

          {/* Viral Snapshot / Share Preview */}
          <Route path="/share" element={<SharedPagePreview />} />

          {/* Private Workspace Application */}
          <Route path="/app/*" element={<WorkspaceApp />} />

          {/* Backwards-compatibility for legacy /page/:pageId URLs */}
          <Route path="/page/:pageId" element={<LegacyPageRedirect />} />

          {/* 404 Catch-All */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
      <Suspense fallback={null}>
        <Analytics />
        <SpeedInsights />
      </Suspense>
    </>
  );
}
