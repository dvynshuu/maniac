import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Shield,
  Brain,
  Database,
  Share2,
  HardDrive,
  Lock,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Layers,
  Flame,
  FolderTree,
  Upload,
  Calendar,
  FileText,
  Check,
  Minus,
  Table,
  Kanban,
  ArrowUpRight,
  Copy,
  Target,
  Zap
} from 'lucide-react';
import ManiacLogo from '../components/Common/ManiacLogo';
import SEO from '../seo/SEO';
import { getStructuredData } from '../seo/structuredData';
import './LandingPage.css';

export default function LandingPage() {
  const structuredData = getStructuredData();
  const navigate = useNavigate();

  // Interactive Demo States
  const [heroMode, setHeroMode] = useState<'doc' | 'database' | 'srs' | 'graph'>('doc');
  const [demoToggleOpen, setDemoToggleOpen] = useState(true);
  const [demoSrsRevealed, setDemoSrsRevealed] = useState(false);
  const [demoSrsStreak, setDemoSrsStreak] = useState(12);
  const [demoSrsInterval, setDemoSrsInterval] = useState('7 days');
  const [dbViewTab, setDbViewTab] = useState<'table' | 'board' | 'calendar'>('table');
  const [activeFaq, setActiveFaq] = useState<number | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const toggleFaq = (index: number) => {
    setActiveFaq(activeFaq === index ? null : index);
  };

  const handleSrsRate = (interval: string) => {
    setDemoSrsInterval(interval);
    setDemoSrsStreak(prev => prev + 1);
    setDemoSrsRevealed(false);
  };

  const handleCopyCode = () => {
    navigator.clipboard?.writeText("const doc = new Y.Doc();\nconst persistence = new IndexeddbPersistence('maniac_vault', doc);");
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const scrollToSection = (id: string) => {
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const faqs = [
    {
      index: '01',
      question: 'What is MANIAC?',
      answer: 'MANIAC is a sovereign, local-first workspace for notes, knowledge management, tasks, databases, and cognitive learning. Its core mission is to turn chaos into a system by unifying modular block editing, relational databases, habit tracking, bidirectional backlinks, and cognitive active recall in a distraction-free client-side environment.'
    },
    {
      index: '02',
      question: 'Where is my data stored?',
      answer: "All your data is stored locally on your device inside your browser's IndexedDB storage using Dexie.js. Your notes, databases, and trackers are never uploaded to our servers or stored in an external cloud database."
    },
    {
      index: '03',
      question: 'Does MANIAC work completely offline?',
      answer: 'Yes. Because all storage and logic execute entirely on the client side, MANIAC functions with zero internet connection once loaded. You can write notes, organize databases, and practice active recall in offline environments without latency or synchronization errors.'
    },
    {
      index: '04',
      question: 'Can I import my workspace from Notion?',
      answer: 'Yes. MANIAC includes a native client-side Notion ZIP parser. You can export your Notion workspace as an HTML/Markdown ZIP package and upload it directly into MANIAC. Our engine preserves nested sub-page trees, toggle blocks, list indentations, and text formatting.'
    },
    {
      index: '05',
      question: 'How does the Active Recall system work?',
      answer: 'Any page can be toggled into an Active Recall practice node. MANIAC calculates spaced repetition review intervals based on the forgetting curve. When you review a note in the Workspace Review queue, you grade your recall difficulty, which automatically schedules the optimal future review date.'
    }
  ];

  return (
    <div className="landing-page">
      <SEO structuredData={structuredData} />

      <div className="landing-grid-bg" aria-hidden="true" />

      {/* ====================================================================
          Navigation Header
          ==================================================================== */}
      <header className="landing-header">
        <div className="landing-container">
          <nav className="landing-nav" aria-label="Main Navigation">
            <Link to="/" className="landing-brand" aria-label="MANIAC Homepage">
              <ManiacLogo size="sm" />
              <span className="landing-brand-title">MANIAC</span>
              <span className="landing-brand-tag">Local</span>
            </Link>

            <div className="landing-nav-links">
              <Link to="/notion-alternative" className="landing-nav-link-btn">
                Notion Alternative
              </Link>
              <Link to="/obsidian-alternative" className="landing-nav-link-btn">
                Obsidian Alternative
              </Link>
              <Link to="/active-recall-notes" className="landing-nav-link-btn">
                Active Recall
              </Link>
              <Link to="/templates" className="landing-nav-link-btn">
                Templates
              </Link>
              <button type="button" onClick={() => scrollToSection('features')} className="landing-nav-link-btn">
                Features
              </button>
              <button type="button" onClick={() => scrollToSection('local-first')} className="landing-nav-link-btn">
                Architecture
              </button>
              <button type="button" onClick={() => scrollToSection('faq')} className="landing-nav-link-btn">
                FAQ
              </button>
            </div>

            <div className="landing-nav-actions">
              <Link to="/app" className="btn-nav-primary" id="nav-open-app">
                Open Workspace <ArrowRight size={13} />
              </Link>
            </div>
          </nav>
        </div>
      </header>

      <main id="main-content" className="rail-shell">
        {/* ====================================================================
            Hero Section
            ==================================================================== */}
        <section className="landing-hero" aria-labelledby="hero-title">
          <div className="landing-container">
            <div className="hero-eyebrow">
              <span className="hero-eyebrow-dot" aria-hidden="true" />
              <span>Local-First</span>
              <span className="hero-eyebrow-sep" aria-hidden="true">/</span>
              <span>AES-256-GCM</span>
              <span className="hero-eyebrow-sep" aria-hidden="true">/</span>
              <span>Zero Cloud</span>
            </div>

            <h1 id="hero-title" className="hero-title">
              Turn chaos into a system.
              <br />
              <span className="hero-title-muted">Built to stay local.</span>
            </h1>

            <p className="hero-subtitle">
              Consolidate fragmented notes, relational databases, active recall flashcards, and knowledge graphs into one local-first environment—stored on your device with AES-256 encryption and zero latency.
            </p>

            <div className="hero-cta-group">
              <Link to="/app" className="btn-hero-primary" id="hero-open-app">
                Open MANIAC <ArrowRight size={15} />
              </Link>
              <button type="button" onClick={() => scrollToSection('features')} className="btn-hero-secondary">
                Explore Architecture
              </button>
            </div>
          </div>

          {/* 4-Column Ruled Specification Strip */}
          <div className="hero-spec-strip" aria-label="Architecture specifications">
            <span className="crosshair tl" aria-hidden="true" />
            <span className="crosshair tr" aria-hidden="true" />
            <div className="hero-spec-cell">
              <span className="hero-spec-value">0ms</span>
              <span className="hero-spec-label">IndexedDB Read Latency</span>
            </div>
            <div className="hero-spec-cell">
              <span className="hero-spec-value">AES-256</span>
              <span className="hero-spec-label">Client-Side GCM Vault</span>
            </div>
            <div className="hero-spec-cell">
              <span className="hero-spec-value">100%</span>
              <span className="hero-spec-label">Offline Native Execution</span>
            </div>
            <div className="hero-spec-cell">
              <span className="hero-spec-value">JSON</span>
              <span className="hero-spec-label">Notion ZIP &amp; Open Export</span>
            </div>
          </div>

          {/* Interactive Workspace Preview Stage */}
          <div className="hero-mockup-stage">
            <span className="crosshair tl" aria-hidden="true" />
            <span className="crosshair tr" aria-hidden="true" />
            <span className="crosshair bl" aria-hidden="true" />
            <span className="crosshair br" aria-hidden="true" />

            <div className="hero-mockup-frame" aria-label="Interactive Workspace Preview">
              <div className="hero-mockup-topbar">
                <div className="mockup-vault-path">
                  <ManiacLogo size="xs" />
                  <span>maniac.local / <strong>vault</strong></span>
                </div>

                {/* Interactive Mode Tabs */}
                <div className="mockup-mode-tabs" role="tablist">
                  <button
                    type="button"
                    className={`mockup-mode-btn ${heroMode === 'doc' ? 'active' : ''}`}
                    onClick={() => setHeroMode('doc')}
                    role="tab"
                    aria-selected={heroMode === 'doc'}
                  >
                    <FileText size={13} /> Document
                  </button>
                  <button
                    type="button"
                    className={`mockup-mode-btn ${heroMode === 'database' ? 'active' : ''}`}
                    onClick={() => setHeroMode('database')}
                    role="tab"
                    aria-selected={heroMode === 'database'}
                  >
                    <Table size={13} /> Database
                  </button>
                  <button
                    type="button"
                    className={`mockup-mode-btn ${heroMode === 'srs' ? 'active' : ''}`}
                    onClick={() => setHeroMode('srs')}
                    role="tab"
                    aria-selected={heroMode === 'srs'}
                  >
                    <Brain size={13} /> Recall
                  </button>
                  <button
                    type="button"
                    className={`mockup-mode-btn ${heroMode === 'graph' ? 'active' : ''}`}
                    onClick={() => setHeroMode('graph')}
                    role="tab"
                    aria-selected={heroMode === 'graph'}
                  >
                    <Share2 size={13} /> Graph
                  </button>
                </div>

                <div className="mockup-system-status">
                  <span className="mockup-status-dot" aria-hidden="true" />
                  <span>Vault Ready</span>
                </div>
              </div>

              <div className="hero-mockup-body">
                {/* Mockup Sidebar — Monochrome Stroke Icons */}
                <aside className="mockup-sidebar">
                  <div className="mockup-sidebar-label">Knowledge Vault</div>
                  <div
                    className={`mockup-tree-item ${heroMode === 'doc' ? 'active' : ''}`}
                    onClick={() => setHeroMode('doc')}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && setHeroMode('doc')}
                  >
                    <FileText size={14} className="mockup-tree-icon" />
                    <span>Cognitive Architecture</span>
                  </div>
                  <div
                    className={`mockup-tree-item ${heroMode === 'database' ? 'active' : ''}`}
                    onClick={() => setHeroMode('database')}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && setHeroMode('database')}
                  >
                    <Table size={14} className="mockup-tree-icon" />
                    <span>Engineering Roadmap</span>
                  </div>
                  <div
                    className={`mockup-tree-item ${heroMode === 'srs' ? 'active' : ''}`}
                    onClick={() => setHeroMode('srs')}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && setHeroMode('srs')}
                  >
                    <Brain size={14} className="mockup-tree-icon" />
                    <span>Spaced Repetition</span>
                  </div>
                  <div
                    className={`mockup-tree-item ${heroMode === 'graph' ? 'active' : ''}`}
                    onClick={() => setHeroMode('graph')}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && setHeroMode('graph')}
                  >
                    <Share2 size={14} className="mockup-tree-icon" />
                    <span>Knowledge Graph</span>
                  </div>

                  <div className="mockup-sidebar-label" style={{ marginTop: '20px' }}>Databases</div>
                  <div className="mockup-tree-item" onClick={() => navigate('/app')} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && navigate('/app')}>
                    <Database size={14} className="mockup-tree-icon" />
                    <span>Research Tracker</span>
                  </div>
                  <div className="mockup-tree-item" onClick={() => navigate('/app')} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && navigate('/app')}>
                    <Target size={14} className="mockup-tree-icon" />
                    <span>Habit Tracker</span>
                  </div>
                </aside>

                {/* Mockup Canvas */}
                <div className="mockup-content">
                  {/* Mode 1: Document View */}
                  {heroMode === 'doc' && (
                    <div className="demo-panel-doc">
                      <div className="demo-doc-header">
                        <div className="demo-doc-kicker">Vault / Architecture / Note 01</div>
                        <div className="demo-doc-title">Cognitive Architecture &amp; Knowledge Synthesis</div>
                        <div className="demo-doc-meta">
                          <span>Updated 1m ago</span>
                          <span>·</span>
                          <span>IndexedDB Active</span>
                          <span>·</span>
                          <span className="demo-doc-meta-highlight">Active Recall Scheduled</span>
                        </div>
                      </div>

                      <div className="modular-callout-demo">
                        <Zap size={15} style={{ color: 'var(--color-fg)', flexShrink: 0, marginTop: '3px' }} />
                        <div>
                          <strong>Turn chaos into a system:</strong> Every concept, task, and tracker in Maniac is an atomic block interconnected via bidirectional backlinks.
                        </div>
                      </div>

                      <div className="modular-toggle-demo">
                        <button
                          type="button"
                          className="modular-toggle-trigger"
                          onClick={() => setDemoToggleOpen(!demoToggleOpen)}
                        >
                          <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <ChevronRight size={14} style={{ transform: demoToggleOpen ? 'rotate(90deg)' : 'none', transition: 'transform var(--duration-fast)' }} />
                            <span>System Principles &amp; Mental Models</span>
                          </span>
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--color-fg-tertiary)' }}>{demoToggleOpen ? 'COLLAPSE' : 'EXPAND'}</span>
                        </button>
                        {demoToggleOpen && (
                          <div className="modular-toggle-body-content">
                            1. <strong>Local Sovereignty:</strong> Primary storage lives in your browser&apos;s IndexedDB.<br />
                            2. <strong>Bidirectional Discovery:</strong> Mentions automatically form two-way linked references.<br />
                            3. <strong>Active Recall:</strong> Review schedules adapt to memory strength automatically.
                          </div>
                        )}
                      </div>

                      <div className="modular-code-demo">
                        <button type="button" onClick={handleCopyCode} className="modular-code-copy">
                          {copiedCode ? <Check size={11} /> : <Copy size={11} />}
                          <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                        </button>
                        <span style={{ color: 'var(--color-fg-tertiary)' }}>// Client-Side CRDT Synchronization</span><br />
                        const doc = new Y.Doc();<br />
                        const persistence = new IndexeddbPersistence(&apos;maniac_vault&apos;, doc);
                      </div>
                    </div>
                  )}

                  {/* Mode 2: Relational Database View */}
                  {heroMode === 'database' && (
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px', gap: '12px', flexWrap: 'wrap' }}>
                        <div>
                          <div className="demo-doc-kicker">Vault / Databases / Table View</div>
                          <div className="demo-doc-title" style={{ marginBottom: 0 }}>Engineering Roadmap &amp; Deliverables</div>
                        </div>
                        <span className="demo-count-badge">4 RECORDS</span>
                      </div>

                      <div className="demo-table-wrapper">
                        <table className="demo-table">
                          <thead>
                            <tr>
                              <th>Feature Node</th>
                              <th>Status</th>
                              <th>Priority</th>
                              <th>Storage Target</th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr>
                              <td>Client-Side Notion ZIP Parser</td>
                              <td><span className="demo-status-pill done">Verified</span></td>
                              <td><span className="demo-tag">High</span></td>
                              <td>Local IndexedDB</td>
                            </tr>
                            <tr>
                              <td>Active Recall Spaced Repetition</td>
                              <td><span className="demo-status-pill done">Active</span></td>
                              <td><span className="demo-tag">Medium</span></td>
                              <td>Dexie v4</td>
                            </tr>
                            <tr>
                              <td>AES-256-GCM Vault Encryption</td>
                              <td><span className="demo-status-pill done">Secured</span></td>
                              <td><span className="demo-tag">Critical</span></td>
                              <td>WebCrypto API</td>
                            </tr>
                            <tr>
                              <td>2D Force Knowledge Graph</td>
                              <td><span className="demo-status-pill progress">Synchronized</span></td>
                              <td><span className="demo-tag">Normal</span></td>
                              <td>Canvas Render</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Mode 3: Active Recall Demo */}
                  {heroMode === 'srs' && (
                    <div style={{ maxWidth: '560px', margin: '0 auto' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 500, fontSize: '13.5px', color: 'var(--color-fg)' }}>
                          <Brain size={16} />
                          <span>Spaced Repetition Practice</span>
                        </div>
                        <div className="demo-streak-badge">
                          <Flame size={12} />
                          <span>STREAK {demoSrsStreak}D</span>
                        </div>
                      </div>

                      <div style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)', padding: '24px', textAlign: 'left', marginBottom: '18px' }}>
                        <div className="demo-doc-kicker">Recall Prompt · Due Today</div>
                        <div style={{ fontSize: '16px', fontWeight: 500, color: 'var(--color-fg)', marginBottom: '18px', lineHeight: 1.5, letterSpacing: '-0.01em' }}>
                          How does MANIAC guarantee zero-latency execution compared to cloud software?
                        </div>

                        {demoSrsRevealed ? (
                          <div style={{ padding: '12px 14px', background: 'var(--color-bg)', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', borderLeft: '2px solid var(--color-fg)', fontSize: '13.5px', lineHeight: 1.6, color: 'var(--color-fg-secondary)' }}>
                            <strong style={{ color: 'var(--color-fg)' }}>Answer:</strong> All database reads and writes execute against local IndexedDB (Dexie.js) on the device. No network requests are required to view, create, or search data.
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setDemoSrsRevealed(true)}
                            style={{ width: '100%', height: '38px', borderRadius: 'var(--radius-md)', background: 'var(--color-primary-bg)', border: '1px solid var(--color-primary-bg)', color: 'var(--color-primary-fg)', fontSize: '13px', fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit' }}
                          >
                            Reveal Answer
                          </button>
                        )}
                      </div>

                      {demoSrsRevealed && (
                        <div>
                          <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--color-fg-tertiary)', marginBottom: '10px', textAlign: 'center' }}>
                            RATE RECALL STRENGTH · CURRENT INTERVAL: {demoSrsInterval.toUpperCase()}
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                            <button type="button" onClick={() => handleSrsRate('1 day')} style={{ height: '34px', borderRadius: 'var(--radius-md)', background: 'transparent', border: '1px solid var(--color-border)', color: 'var(--color-fg-secondary)', fontSize: '12px', fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit' }}>Again (1d)</button>
                            <button type="button" onClick={() => handleSrsRate('3 days')} style={{ height: '34px', borderRadius: 'var(--radius-md)', background: 'var(--color-surface-2)', border: '1px solid var(--color-border)', color: 'var(--color-fg)', fontSize: '12px', fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit' }}>Hard (3d)</button>
                            <button type="button" onClick={() => handleSrsRate('7 days')} style={{ height: '34px', borderRadius: 'var(--radius-md)', background: 'var(--color-surface-3)', border: '1px solid var(--color-border-strong)', color: 'var(--color-fg)', fontSize: '12px', fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit' }}>Good (7d)</button>
                            <button type="button" onClick={() => handleSrsRate('14 days')} style={{ height: '34px', borderRadius: 'var(--radius-md)', background: 'var(--color-primary-bg)', border: '1px solid var(--color-primary-bg)', color: 'var(--color-primary-fg)', fontSize: '12px', fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit' }}>Easy (14d)</button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Mode 4: 2D Graph Preview */}
                  {heroMode === 'graph' && (
                    <div style={{ position: 'relative', height: '340px', background: 'var(--color-surface-2)', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-subtle)', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <svg width="100%" height="100%" viewBox="0 0 500 300" style={{ position: 'absolute', inset: 0 }}>
                        <g stroke="var(--color-border-strong)" strokeWidth="1">
                          <line x1="250" y1="150" x2="150" y2="90" />
                          <line x1="250" y1="150" x2="350" y2="80" />
                          <line x1="250" y1="150" x2="170" y2="220" />
                          <line x1="250" y1="150" x2="340" y2="210" />
                          <line x1="150" y1="90" x2="80" y2="120" />
                          <line x1="350" y1="80" x2="420" y2="110" />
                          <line x1="170" y1="220" x2="100" y2="240" />
                          <line x1="340" y1="210" x2="410" y2="220" />
                          <line x1="150" y1="90" x2="350" y2="80" strokeDasharray="3 4" opacity="0.45" />
                          <line x1="170" y1="220" x2="340" y2="210" strokeDasharray="3 4" opacity="0.45" />
                        </g>
                        {/* Central Hub */}
                        <circle cx="250" cy="150" r="18" fill="none" stroke="var(--color-border-strong)" strokeWidth="1" />
                        <circle cx="250" cy="150" r="10" fill="var(--color-fg)" />
                        <text x="250" y="184" fill="var(--color-fg)" fontSize="10.5" fontWeight="500" fontFamily="Geist Mono, monospace" textAnchor="middle">MANIAC VAULT</text>

                        {/* Connected Nodes */}
                        <circle cx="150" cy="90" r="7" fill="var(--color-fg-secondary)" />
                        <text x="150" y="74" fill="var(--color-fg-secondary)" fontSize="10" fontFamily="Geist Mono, monospace" textAnchor="middle">Local Storage</text>

                        <circle cx="350" cy="80" r="7" fill="var(--color-fg-secondary)" />
                        <text x="350" y="64" fill="var(--color-fg-secondary)" fontSize="10" fontFamily="Geist Mono, monospace" textAnchor="middle">Block Canvas</text>

                        <circle cx="170" cy="220" r="6" fill="var(--color-fg-tertiary)" />
                        <text x="170" y="242" fill="var(--color-fg-secondary)" fontSize="10" fontFamily="Geist Mono, monospace" textAnchor="middle">Active Recall</text>

                        <circle cx="340" cy="210" r="6" fill="var(--color-fg-tertiary)" />
                        <text x="340" y="232" fill="var(--color-fg-secondary)" fontSize="10" fontFamily="Geist Mono, monospace" textAnchor="middle">Databases</text>

                        <circle cx="80" cy="120" r="4" fill="var(--color-fg-muted)" />
                        <circle cx="420" cy="110" r="4" fill="var(--color-fg-muted)" />
                        <circle cx="100" cy="240" r="4" fill="var(--color-fg-muted)" />
                        <circle cx="410" cy="220" r="4" fill="var(--color-fg-muted)" />
                      </svg>
                      <div style={{ position: 'absolute', bottom: '12px', right: '12px', background: 'var(--color-bg)', border: '1px solid var(--color-border)', padding: '3px 8px', borderRadius: 'var(--radius-xs)', fontFamily: 'var(--font-mono)', fontSize: '10.5px', color: 'var(--color-fg-tertiary)' }}>
                        2D FORCE TOPOLOGY · 9 NODES
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ====================================================================
            Section 1: Unified Architecture (Ruled 3×2 Hairline Matrix)
            ==================================================================== */}
        <section id="features" className="landing-section" aria-labelledby="heading-everything">
          <div className="landing-container">
            <div className="section-header-block">
              <div className="section-tag">01 / Unified Architecture</div>
              <h2 id="heading-everything" className="section-heading">
                Everything you need in one sovereign workspace.
              </h2>
              <p className="section-lead">
                Eliminate fragmented apps and consolidate writing, structured databases, habit trackers, and memory reinforcement into a single local-first environment.
              </p>
            </div>
          </div>

          <div className="features-grid-3">
            <article className="feature-card">
              <div className="feature-card-top">
                <div className="feature-icon-wrapper"><Layers size={17} /></div>
                <span className="feature-index">01</span>
              </div>
              <h3 className="feature-title">Modular Block Canvas</h3>
              <p className="feature-desc">
                Rich text paragraphs, headers, checklists, callouts, and code blocks. Reorder with fluid drag handles or type <kbd className="landing-kbd">/</kbd> to command the page.
              </p>
            </article>

            <article className="feature-card">
              <div className="feature-card-top">
                <div className="feature-icon-wrapper"><Database size={17} /></div>
                <span className="feature-index">02</span>
              </div>
              <h3 className="feature-title">Multi-View Relational Data</h3>
              <p className="feature-desc">
                Build structured databases directly inside documents. Switch seamlessly between Table grids, Kanban workflow boards, and Calendar agendas with custom tags.
              </p>
            </article>

            <article className="feature-card">
              <div className="feature-card-top">
                <div className="feature-icon-wrapper"><Brain size={17} /></div>
                <span className="feature-index">03</span>
              </div>
              <h3 className="feature-title">Active Recall &amp; SRS</h3>
              <p className="feature-desc">
                Turn passive notes into active knowledge. Automated spaced repetition intervals prevent memory decay and reinforce long-term mastery based on cognitive science.
              </p>
            </article>

            <article className="feature-card">
              <div className="feature-card-top">
                <div className="feature-icon-wrapper"><Share2 size={17} /></div>
                <span className="feature-index">04</span>
              </div>
              <h3 className="feature-title">Bidirectional Knowledge Graph</h3>
              <p className="feature-desc">
                Explore connections between thoughts in real-time with dynamic 2D force-directed graph visualization and automated bidirectional backlinks.
              </p>
            </article>

            <article className="feature-card">
              <div className="feature-card-top">
                <div className="feature-icon-wrapper"><HardDrive size={17} /></div>
                <span className="feature-index">05</span>
              </div>
              <h3 className="feature-title">Local-First Storage</h3>
              <p className="feature-desc">
                Your data lives strictly in your browser&apos;s IndexedDB via Dexie.js. No mandatory account creation, zero cloud lock-in, and instant millisecond response times.
              </p>
            </article>

            <article className="feature-card">
              <div className="feature-card-top">
                <div className="feature-icon-wrapper"><Lock size={17} /></div>
                <span className="feature-index">06</span>
              </div>
              <h3 className="feature-title">AES-256-GCM Vault Security</h3>
              <p className="feature-desc">
                Lock private pages with a master password derived via WebCrypto. Sensitive content is encrypted client-side before touching disk storage.
              </p>
            </article>
          </div>
        </section>

        {/* ====================================================================
            Section 2: Multi-View Databases & Trackers
            ==================================================================== */}
        <section id="databases" className="landing-section landing-section-border" aria-labelledby="heading-databases">
          <span className="crosshair tl" aria-hidden="true" />
          <span className="crosshair tr" aria-hidden="true" />
          <div className="landing-container">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '36px', flexWrap: 'wrap', gap: '20px' }}>
              <div>
                <div className="section-tag">02 / Structured Data</div>
                <h2 id="heading-databases" className="section-heading" style={{ marginBottom: '10px' }}>
                  Track what matters.
                </h2>
                <p className="section-lead">
                  Embed relational databases and habit trackers seamlessly alongside your writing.
                </p>
              </div>

              {/* View Switcher Controls */}
              <div className="db-switcher-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={dbViewTab === 'table'}
                  onClick={() => setDbViewTab('table')}
                  className={`db-switcher-btn ${dbViewTab === 'table' ? 'active' : ''}`}
                >
                  <Table size={13} /> Table
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={dbViewTab === 'board'}
                  onClick={() => setDbViewTab('board')}
                  className={`db-switcher-btn ${dbViewTab === 'board' ? 'active' : ''}`}
                >
                  <Kanban size={13} /> Board
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={dbViewTab === 'calendar'}
                  onClick={() => setDbViewTab('calendar')}
                  className={`db-switcher-btn ${dbViewTab === 'calendar' ? 'active' : ''}`}
                >
                  <Calendar size={13} /> Calendar
                </button>
              </div>
            </div>

            {dbViewTab === 'table' && (
              <div className="demo-table-wrapper">
                <table className="demo-table">
                  <thead>
                    <tr>
                      <th>Project / Goal</th>
                      <th>Category</th>
                      <th>Status</th>
                      <th>Weekly Completion</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Sovereign Knowledge Vault</td>
                      <td><span className="demo-tag">Architecture</span></td>
                      <td><span className="demo-status-pill done">Complete</span></td>
                      <td>100% (7/7 days)</td>
                    </tr>
                    <tr>
                      <td>Daily Spaced Repetition Review</td>
                      <td><span className="demo-tag">Cognition</span></td>
                      <td><span className="demo-status-pill done">Streak: 12d</span></td>
                      <td>85% (6/7 days)</td>
                    </tr>
                    <tr>
                      <td>Weekly System Review</td>
                      <td><span className="demo-tag">Productivity</span></td>
                      <td><span className="demo-status-pill progress">In Progress</span></td>
                      <td>50% (3/7 days)</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}

            {dbViewTab === 'board' && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1px', background: 'var(--color-border-subtle)', border: '1px solid var(--color-border-subtle)' }}>
                <div style={{ background: 'var(--color-bg)', padding: '20px' }}>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', fontWeight: 500, color: 'var(--color-fg-tertiary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '14px', display: 'flex', justifyContent: 'space-between' }}>
                    <span>To-Do</span>
                    <span>01</span>
                  </div>
                  <div style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)', padding: '14px' }}>
                    <div style={{ fontWeight: 500, fontSize: '13.5px', color: 'var(--color-fg)', marginBottom: '4px' }}>Export Vault Backup</div>
                    <div style={{ fontSize: '12px', color: 'var(--color-fg-tertiary)' }}>Download full JSON snapshot</div>
                  </div>
                </div>

                <div style={{ background: 'var(--color-bg)', padding: '20px' }}>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', fontWeight: 500, color: 'var(--color-fg-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '14px', display: 'flex', justifyContent: 'space-between' }}>
                    <span>In Progress</span>
                    <span>01</span>
                  </div>
                  <div style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border-strong)', borderRadius: 'var(--radius-md)', padding: '14px' }}>
                    <div style={{ fontWeight: 500, fontSize: '13.5px', color: 'var(--color-fg)', marginBottom: '4px' }}>Active Recall Review</div>
                    <div style={{ fontSize: '12px', color: 'var(--color-fg-secondary)' }}>4 notes due for practice</div>
                  </div>
                </div>

                <div style={{ background: 'var(--color-bg)', padding: '20px' }}>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', fontWeight: 500, color: 'var(--color-fg)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '14px', display: 'flex', justifyContent: 'space-between' }}>
                    <span>Completed</span>
                    <span>02</span>
                  </div>
                  <div style={{ background: 'var(--color-surface-3)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)', padding: '14px' }}>
                    <div style={{ fontWeight: 500, fontSize: '13.5px', color: 'var(--color-fg)', marginBottom: '4px' }}>Notion Workspace Import</div>
                    <div style={{ fontSize: '12px', color: 'var(--color-fg-secondary)' }}>All sub-pages preserved</div>
                  </div>
                </div>
              </div>
            )}

            {dbViewTab === 'calendar' && (
              <div style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)', padding: '24px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
                  <div style={{ fontWeight: 600, fontSize: '15px', color: 'var(--color-fg)', letterSpacing: '-0.01em' }}>Activity Timeline</div>
                  <span className="demo-count-badge">ACTIVE MOMENTUM</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '1px', background: 'var(--color-border-subtle)', border: '1px solid var(--color-border-subtle)', textAlign: 'center', fontFamily: 'var(--font-mono)', fontSize: '11px' }}>
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                    <div key={day} style={{ padding: '8px', background: 'var(--color-surface-2)', color: 'var(--color-fg-tertiary)', fontWeight: 500, textTransform: 'uppercase' }}>{day}</div>
                  ))}
                  {Array.from({ length: 31 }).map((_, i) => {
                    const active = i >= 20;
                    return (
                      <div key={i} style={{ height: '48px', background: active ? 'var(--color-surface-4)' : 'var(--color-bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
                        <span style={{ color: active ? 'var(--color-fg)' : 'var(--color-fg-muted)', fontWeight: active ? 600 : 400 }}>{i + 1}</span>
                        {active && <span style={{ width: '4px', height: '4px', borderRadius: '50%', background: 'var(--color-fg)' }} />}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* ====================================================================
            Section 3: Local-First Architecture
            ==================================================================== */}
        <section id="local-first" className="landing-section landing-section-border" aria-labelledby="heading-local-first">
          <span className="crosshair tl" aria-hidden="true" />
          <span className="crosshair tr" aria-hidden="true" />
          <div className="landing-container">
            <div className="feature-split">
              <div>
                <div className="section-tag">03 / Data Sovereignty</div>
                <h2 id="heading-local-first" className="section-heading">
                  A local-first workspace built around your data.
                </h2>
                <p className="section-lead" style={{ marginBottom: '24px' }}>
                  Traditional productivity tools store your thoughts on third-party servers, exposing your personal information to network outages, subscription paywalls, and privacy risks. MANIAC reverses this paradigm.
                </p>

                <ul className="check-list-mono">
                  <li>
                    <CheckCircle2 size={16} className="check-list-mono-icon" />
                    <span><strong>100% Offline Capable:</strong> Create, edit, query, and organize without requiring an internet connection.</span>
                  </li>
                  <li>
                    <CheckCircle2 size={16} className="check-list-mono-icon" />
                    <span><strong>Zero-Latency Interaction:</strong> Reads and writes resolve instantly against IndexedDB without waiting for round-trip server APIs.</span>
                  </li>
                  <li>
                    <CheckCircle2 size={16} className="check-list-mono-icon" />
                    <span><strong>Full JSON Data Export:</strong> Export your entire database, pages, and trackers with a single click at any time.</span>
                  </li>
                </ul>

                <Link to="/app" className="btn-hero-secondary">
                  Launch Local Workspace <ArrowRight size={14} />
                </Link>
              </div>

              <div className="feature-split-visual">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '18px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Shield size={16} style={{ color: 'var(--color-fg)' }} />
                    <span style={{ fontWeight: 500, fontSize: '13.5px', color: 'var(--color-fg)' }}>Client-Side Security Pipeline</span>
                  </div>
                  <span className="demo-count-badge">LOCAL ONLY</span>
                </div>

                <div className="spec-pipeline-list">
                  <div className="spec-pipeline-row">
                    <span className="spec-pipeline-key">STORAGE_ENGINE</span>
                    <span className="spec-pipeline-val">IndexedDB (Dexie.js v4)</span>
                  </div>
                  <div className="spec-pipeline-row">
                    <span className="spec-pipeline-key">CIPHER</span>
                    <span className="spec-pipeline-val">WebCrypto AES-256-GCM</span>
                  </div>
                  <div className="spec-pipeline-row">
                    <span className="spec-pipeline-key">KEY_DERIVATION</span>
                    <span className="spec-pipeline-val">PBKDF2 / SHA-256</span>
                  </div>
                  <div className="spec-pipeline-row">
                    <span className="spec-pipeline-key">WORKER_THREAD</span>
                    <span className="spec-pipeline-val">Dedicated WebWorker</span>
                  </div>
                  <div className="spec-pipeline-row">
                    <span className="spec-pipeline-key">CROSS_TAB_SYNC</span>
                    <span className="spec-pipeline-val">BroadcastChannel + Yjs CRDT</span>
                  </div>
                  <div className="spec-pipeline-row" style={{ background: 'var(--color-surface-3)' }}>
                    <span className="spec-pipeline-key">EXECUTION_STATUS</span>
                    <span className="spec-pipeline-val">● Client-Side Verified</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ====================================================================
            Section 3.5: The Sovereign Mind Stack
            ==================================================================== */}
        <section id="cognitive-stack" className="landing-section landing-section-border" aria-labelledby="heading-cognitive-stack">
          <span className="crosshair tl" aria-hidden="true" />
          <span className="crosshair tr" aria-hidden="true" />
          <div className="landing-container">
            <div className="section-header-block centered">
              <div className="section-tag">04 / Cognitive Architecture &amp; Focus</div>
              <h2 id="heading-cognitive-stack" className="section-heading">
                The Sovereign Mind Stack.
              </h2>
              <p className="section-lead" style={{ margin: '0 auto' }}>
                Building an external second brain is only half the equation. Peak cognitive performance requires structured knowledge execution on your device, and calm mental clarity in your daily routine.
              </p>
            </div>
          </div>

          <div className="sovereign-stack-grid">
            {/* Pillar 1: MANIAC Workspace */}
            <article className="sovereign-pillar-card">
              <div className="sovereign-pillar-header">
                <div className="sovereign-pillar-badge">
                  <Database size={12} />
                  <span>External Knowledge Architecture</span>
                </div>
                <h3 className="sovereign-pillar-title">MANIAC Workspace</h3>
                <p className="sovereign-pillar-desc">
                  A sovereign canvas to turn chaos into structured, interconnected systems—stored locally on your device with zero cloud latency.
                </p>
              </div>

              <div className="sovereign-pillar-features">
                <div className="sovereign-pillar-feature-item">
                  <CheckCircle2 size={15} className="pillar-feature-icon" />
                  <span><strong>Relational Databases:</strong> Interactive Table, Kanban Board, and Calendar views for tasks, habits, and projects.</span>
                </div>
                <div className="sovereign-pillar-feature-item">
                  <CheckCircle2 size={15} className="pillar-feature-icon" />
                  <span><strong>Active Recall &amp; SRS:</strong> Automated Leitner spaced repetition to convert notes into permanent memory.</span>
                </div>
                <div className="sovereign-pillar-feature-item">
                  <CheckCircle2 size={15} className="pillar-feature-icon" />
                  <span><strong>Local Data Sovereignty:</strong> High-performance IndexedDB engine with client-side AES-256-GCM encryption.</span>
                </div>
              </div>

              <div className="sovereign-pillar-footer">
                <Link to="/app" className="sovereign-stack-btn primary">
                  <span>Launch Local Workspace</span>
                  <ArrowRight size={14} />
                </Link>
              </div>
            </article>

            {/* Pillar 2: ReAlign Companion */}
            <article className="sovereign-pillar-card">
              <div className="sovereign-pillar-header">
                <div className="sovereign-pillar-badge">
                  <Brain size={12} />
                  <span>Recommended Cognitive Companion</span>
                </div>
                <h3 className="sovereign-pillar-title">
                  <a
                    href="https://getrealign.in/"
                    target="_blank"
                    rel="noopener"
                    className="sovereign-title-link"
                  >
                    ReAlign
                    <ArrowUpRight size={18} className="sovereign-title-icon" />
                  </a>
                </h3>
                <p className="sovereign-pillar-desc">
                  An evidence-informed, privacy-first emotional wellness and mindful reflection platform to untangle racing thoughts and cultivate inner clarity.
                </p>
              </div>

              <div className="sovereign-pillar-features">
                <div className="sovereign-pillar-feature-item">
                  <CheckCircle2 size={15} className="pillar-feature-icon" />
                  <span><strong>Evidence-Informed AI Journaling:</strong> Guided reflection sessions to reframe cognitive distortions and stop overthinking.</span>
                </div>
                <div className="sovereign-pillar-feature-item">
                  <CheckCircle2 size={15} className="pillar-feature-icon" />
                  <span><strong>Emotional Granularity &amp; Mood Tracking:</strong> 11-layer psychological analysis mapping affective trends and triggers.</span>
                </div>
                <div className="sovereign-pillar-feature-item">
                  <CheckCircle2 size={15} className="pillar-feature-icon" />
                  <span><strong>Zero-Knowledge Security:</strong> Bank-grade AES-256 encryption ensuring reflections remain confidential with zero ads or tracking.</span>
                </div>
              </div>

              <div className="sovereign-pillar-footer">
                <a
                  href="https://getrealign.in/"
                  target="_blank"
                  rel="noopener"
                  className="sovereign-stack-btn secondary"
                  id="sovereign-realign-link"
                >
                  <span>Visit ReAlign (getrealign.in)</span>
                  <ArrowUpRight size={14} />
                </a>
              </div>
            </article>
          </div>

          <div className="landing-container">
            <div className="sovereign-editorial-callout">
              <div className="sovereign-callout-icon">
                <Brain size={18} />
              </div>
              <div>
                <h4 className="sovereign-callout-heading">Why Decoupling External Systems from Internal Reflection Matters</h4>
                <p className="sovereign-callout-text">
                  High-performing thinkers and knowledge workers often suffer from mental fragmentation when they mix raw, emotional rumination directly into structured project roadmaps. By decoupling structured task execution in MANIAC from mindful decompression in <a href="https://getrealign.in/" target="_blank" rel="noopener" className="sovereign-inline-link">ReAlign</a>, you protect your focus, identify emotional blind spots, and cultivate enduring mental stamina—all while preserving strict zero-knowledge privacy.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ====================================================================
            Section 4: Comparison Matrix
            ==================================================================== */}
        <section id="comparison" className="landing-section landing-section-border" aria-labelledby="heading-comparison">
          <span className="crosshair tl" aria-hidden="true" />
          <span className="crosshair tr" aria-hidden="true" />
          <div className="landing-container">
            <div className="section-header-block centered">
              <div className="section-tag">05 / Architectural Comparison</div>
              <h2 id="heading-comparison" className="section-heading">
                Why local-first changes everything.
              </h2>
              <p className="section-lead" style={{ margin: '0 auto' }}>
                Compare sovereign local computing with conventional cloud-based workspace platforms.
              </p>
            </div>
          </div>

          <div className="comparison-matrix-wrapper">
            <table className="comparison-matrix">
              <thead>
                <tr>
                  <th>Capability</th>
                  <th className="highlight">MANIAC Workspace</th>
                  <th>Legacy Cloud Tools</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Data Storage</td>
                  <td className="highlight"><span className="comparison-check"><Check size={14} /> Local Device (IndexedDB)</span></td>
                  <td><span className="comparison-cross"><Minus size={14} /> Remote Third-Party Servers</span></td>
                </tr>
                <tr>
                  <td>Offline Reliability</td>
                  <td className="highlight"><span className="comparison-check"><Check size={14} /> 100% Native Zero-Latency</span></td>
                  <td><span className="comparison-cross"><Minus size={14} /> Degraded or Blocked</span></td>
                </tr>
                <tr>
                  <td>Hardware Encryption</td>
                  <td className="highlight"><span className="comparison-check"><Check size={14} /> Client-Side AES-256-GCM</span></td>
                  <td><span className="comparison-cross"><Minus size={14} /> Plaintext on Cloud DBs</span></td>
                </tr>
                <tr>
                  <td>Cognitive Active Recall</td>
                  <td className="highlight"><span className="comparison-check"><Check size={14} /> Integrated Spaced Repetition</span></td>
                  <td><span className="comparison-cross"><Minus size={14} /> Requires Extra Plugin / App</span></td>
                </tr>
                <tr>
                  <td>Account Requirement</td>
                  <td className="highlight"><span className="comparison-check"><Check size={14} /> Zero Registration Required</span></td>
                  <td><span className="comparison-cross"><Minus size={14} /> Mandatory Email Login</span></td>
                </tr>
                <tr>
                  <td>Notion Migration</td>
                  <td className="highlight"><span className="comparison-check"><Check size={14} /> In-Browser ZIP Extraction</span></td>
                  <td><span className="comparison-cross"><Minus size={14} /> Cloud Upload Processing</span></td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* ====================================================================
            Section 5: Migration & Notion Import
            ==================================================================== */}
        <section id="migration" className="landing-section landing-section-border" aria-labelledby="heading-migration">
          <span className="crosshair tl" aria-hidden="true" />
          <span className="crosshair tr" aria-hidden="true" />
          <div className="landing-container">
            <div className="feature-split">
              <div>
                <div className="section-tag">06 / Frictionless Migration</div>
                <h2 id="heading-migration" className="section-heading">
                  Bring your existing knowledge with you.
                </h2>
                <p className="section-lead" style={{ marginBottom: '24px' }}>
                  MANIAC provides a private, local-first alternative to cloud-centered workspace tools, with pages, databases, trackers, rich blocks, and interconnected knowledge.
                </p>

                <ul className="check-list-mono">
                  <li>
                    <Upload size={15} className="check-list-mono-icon" />
                    <span>Upload standard Notion HTML / Markdown / CSV export ZIP</span>
                  </li>
                  <li>
                    <FolderTree size={15} className="check-list-mono-icon" />
                    <span>Recursive DOM traversal recreates nested sub-page hierarchies</span>
                  </li>
                  <li>
                    <Shield size={15} className="check-list-mono-icon" />
                    <span>100% In-Browser JSZip extraction and Dexie database conversion</span>
                  </li>
                </ul>

                <Link to="/app" className="btn-hero-secondary">
                  Import Notion Workspace <ArrowRight size={14} />
                </Link>
              </div>

              <div className="feature-split-visual" style={{ borderStyle: 'dashed', textAlign: 'center', padding: '48px 28px' }}>
                <div style={{ width: '48px', height: '48px', borderRadius: 'var(--radius-md)', background: 'var(--color-bg)', border: '1px solid var(--color-border)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 18px', color: 'var(--color-fg)' }}>
                  <Upload size={20} />
                </div>
                <div style={{ fontWeight: 600, fontSize: '16px', color: 'var(--color-fg)', marginBottom: '8px', letterSpacing: '-0.02em' }}>
                  Client-Side Notion ZIP Parser
                </div>
                <p style={{ fontSize: '13.5px', color: 'var(--color-fg-secondary)', maxWidth: '320px', margin: '0 auto 24px', lineHeight: 1.6 }}>
                  Drag and drop your exported ZIP file directly in the settings panel to migrate instantly.
                </p>
                <Link to="/app" className="btn-hero-primary" style={{ height: '38px', fontSize: '13px', padding: '0 18px' }}>
                  Launch Workspace &amp; Import
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* ====================================================================
            Section 6: Frequently Asked Questions (FAQ)
            ==================================================================== */}
        <section id="faq" className="landing-section landing-section-border" aria-labelledby="heading-faq">
          <span className="crosshair tl" aria-hidden="true" />
          <span className="crosshair tr" aria-hidden="true" />
          <div className="landing-container">
            <div className="section-header-block centered">
              <div className="section-tag">07 / Clarifications</div>
              <h2 id="heading-faq" className="section-heading">
                Frequently asked questions.
              </h2>
              <p className="section-lead" style={{ margin: '0 auto' }}>
                Factual answers regarding architecture, local data storage, capabilities, and data security.
              </p>
            </div>

            <div className="faq-grid">
              {faqs.map((faq, idx) => (
                <details key={faq.index} className="faq-item" open={activeFaq === idx}>
                  <summary className="faq-summary" onClick={(e) => { e.preventDefault(); toggleFaq(idx); }}>
                    <span className="faq-summary-left">
                      <span className="faq-index">{faq.index}</span>
                      <span>{faq.question}</span>
                    </span>
                    <ChevronDown size={16} style={{ color: 'var(--color-fg-tertiary)', flexShrink: 0, transform: activeFaq === idx ? 'rotate(180deg)' : 'none', transition: 'transform var(--duration-fast)' }} />
                  </summary>
                  <div className="faq-content">{faq.answer}</div>
                </details>
              ))}

              <details className="faq-item" open={activeFaq === 5}>
                <summary className="faq-summary" onClick={(e) => { e.preventDefault(); toggleFaq(5); }}>
                  <span className="faq-summary-left">
                    <span className="faq-index">06</span>
                    <span>How does MANIAC integrate into a mindful productivity workflow?</span>
                  </span>
                  <ChevronDown size={16} style={{ color: 'var(--color-fg-tertiary)', flexShrink: 0, transform: activeFaq === 5 ? 'rotate(180deg)' : 'none', transition: 'transform var(--duration-fast)' }} />
                </summary>
                <div className="faq-content">
                  Sustainable deep work requires balancing structured execution with internal mental clarity. While MANIAC serves as your local-first engine for relational databases, markdown documentation, and active recall, we recommend separating daily work tracking from emotional reflection. Many knowledge workers pair MANIAC with <a href="https://getrealign.in/" target="_blank" rel="noopener noreferrer" className="faq-inline-link">ReAlign</a> (an evidence-informed, zero-knowledge emotional wellness and journaling platform) to untangle racing thoughts and build cognitive resilience without compromising on privacy.
                </div>
              </details>
            </div>
          </div>
        </section>

        {/* ====================================================================
            Ecosystem Network Strip
            ==================================================================== */}
        <section aria-label="Ecosystem Partners">
          <div className="ecosystem-strip-card">
            <div className="ecosystem-strip-left">
              <Layers size={18} className="ecosystem-sparkle" />
              <div>
                <div className="ecosystem-title">Part of a Sovereign Productivity Ecosystem</div>
                <div className="ecosystem-desc">Explore complementary tools designed for high-performance cognitive workflows.</div>
              </div>
            </div>
            <div className="ecosystem-links">
              <a
                href="https://getrealign.in/"
                target="_blank"
                rel="noopener"
                className="ecosystem-link-btn"
                title="ReAlign — Zero-Knowledge Emotional Wellness & Journaling"
              >
                <span className="ecosystem-badge-pill">Wellness</span>
                <span>ReAlign</span>
                <ArrowUpRight size={13} />
              </a>
              <a
                href="https://convercell.netlify.app/"
                target="_blank"
                rel="noopener"
                className="ecosystem-link-btn"
                title="Convercell — Smart Data Conversion Utility"
              >
                <span className="ecosystem-badge-pill">Utility</span>
                <span>Convercell</span>
                <ArrowUpRight size={13} />
              </a>
            </div>
          </div>
        </section>

        {/* ====================================================================
            Section 7: Final Call to Action
            ==================================================================== */}
        <section className="landing-cta-card" aria-labelledby="heading-start">
          <span className="crosshair tl" aria-hidden="true" />
          <span className="crosshair tr" aria-hidden="true" />
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '20px' }}>
            <ManiacLogo size="lg" />
          </div>
          <div className="section-tag" style={{ justifyContent: 'center' }}>
            Zero Cloud · Zero Account · Instant Boot
          </div>
          <h2 id="heading-start" className="landing-cta-heading">
            Start building your sovereign workspace.
          </h2>
          <p className="landing-cta-sub">
            Instant browser boot. No registration forms, no cloud lock-in, and full local data sovereignty.
          </p>
          <Link to="/app" className="btn-hero-primary">
            Open MANIAC <ArrowRight size={15} />
          </Link>
        </section>
      </main>

      {/* ====================================================================
          Semantic Footer
          ==================================================================== */}
      <footer className="landing-footer">
        <div className="landing-container">
          <div className="landing-footer-grid">
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                <ManiacLogo size="xs" />
                <span style={{ fontWeight: 700, color: 'var(--color-fg)', fontSize: '15px', letterSpacing: '-0.025em' }}>MANIAC</span>
              </div>
              <p style={{ fontSize: '13px', lineHeight: 1.6, color: 'var(--color-fg-tertiary)', maxWidth: '280px', margin: '0 0 14px' }}>
                Turn chaos into a system. The sovereign, local-first workspace for knowledge, structured data, and productivity.
              </p>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--color-fg-secondary)' }}>
                ● LOCAL INDEXEDDB STORAGE
              </div>
            </div>

            <div>
              <div className="footer-col-title">Capabilities</div>
              <ul className="footer-links-list">
                <li><button type="button" onClick={() => scrollToSection('features')} className="footer-link-btn">Block Editor</button></li>
                <li><button type="button" onClick={() => scrollToSection('databases')} className="footer-link-btn">Relational Databases</button></li>
                <li><button type="button" onClick={() => scrollToSection('features')} className="footer-link-btn">Active Recall SRS</button></li>
                <li><button type="button" onClick={() => scrollToSection('features')} className="footer-link-btn">Knowledge Graph</button></li>
                <li><button type="button" onClick={() => scrollToSection('migration')} className="footer-link-btn">Notion Migration</button></li>
              </ul>
            </div>

            <div>
              <div className="footer-col-title">Architecture &amp; Compare</div>
              <ul className="footer-links-list">
                <li><Link to="/notion-alternative" className="footer-link">Notion Alternative</Link></li>
                <li><Link to="/obsidian-alternative" className="footer-link">Obsidian Alternative</Link></li>
                <li><Link to="/active-recall-notes" className="footer-link">Active Recall Notes</Link></li>
                <li><Link to="/templates" className="footer-link">Template Gallery</Link></li>
                <li><button type="button" onClick={() => scrollToSection('local-first')} className="footer-link-btn">Local-First Storage</button></li>
                <li><button type="button" onClick={() => scrollToSection('comparison')} className="footer-link-btn">Comparison Matrix</button></li>
                <li><button type="button" onClick={() => scrollToSection('faq')} className="footer-link-btn">Frequently Asked Questions</button></li>
              </ul>
            </div>

            <div>
              <div className="footer-col-title">Ecosystem</div>
              <ul className="footer-links-list">
                <li>
                  <a href="https://getrealign.in/" target="_blank" rel="noopener" className="footer-link" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <span>ReAlign</span>
                    <ArrowUpRight size={12} style={{ opacity: 0.7 }} />
                  </a>
                </li>
                <li>
                  <a href="https://convercell.netlify.app/" target="_blank" rel="noopener" className="footer-link" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <span>Convercell</span>
                    <ArrowUpRight size={12} style={{ opacity: 0.7 }} />
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <div className="footer-col-title">Workspace</div>
              <ul className="footer-links-list">
                <li><Link to="/app" className="footer-link">Launch Workspace</Link></li>
                <li><Link to="/app" className="footer-link">Command Palette</Link></li>
                <li><Link to="/app" className="footer-link">Workspace Review</Link></li>
                <li><Link to="/app" className="footer-link">Local Backups</Link></li>
              </ul>
            </div>
          </div>

          <div className="footer-bottom">
            <div>© {new Date().getFullYear()} MANIAC. All data stored strictly on your device.</div>
            <div style={{ display: 'flex', gap: '20px' }}>
              <Link to="/app" className="footer-link">Open App</Link>
              <button type="button" onClick={scrollToTop} className="footer-link-btn">Back to Top ↑</button>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
