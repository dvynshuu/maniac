import { useState, useEffect, useRef } from 'react';
import { 
  Calendar, Clock, Target, Plus, Minus, Settings, 
  Sliders, Pause, Play, RotateCcw, MoreHorizontal, Check, 
  Trash2, Copy, X, Trophy, Flame, Star, Book, Coffee, 
  Heart, Smile, CheckCircle, HelpCircle 
} from 'lucide-react';
import { useEditorEngine } from '../../../hooks/useEditorEngine';
import { useBlockStore } from '../../../stores/blockStore';
import { dispatch } from '../../../core/commandBus';
import '../../../styles/embedBlock.css';

export default function WidgetBlock({ block }) {
  const widgetSettings = block.properties?.widgetSettings || {
    theme: 'card',
    bgColor: 'var(--color-surface-2)',
    textColor: 'var(--color-fg)',
    title: '',
    targetDate: '',
    workTime: 25,
    breakTime: 5,
    current: 0,
    target: 10
  };

  const engine = useEditorEngine(block.pageId);
  const focusBlockId = useBlockStore((s) => s.focusBlockId);

  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [commentOpen, setCommentOpen] = useState(false);
  const [commentInput, setCommentInput] = useState(block.properties?.caption || '');

  const effectiveType = block.type;
  const isWidgetSelector = block.type === 'widget';
  const isWidgetBlock = ['countdown', 'pomodoro', 'progress_bar'].includes(block.type);

  if (block._isDecrypting) {
    return (
      <div className="block-embed-wrapper loading">
        <div className="block-embed-loading">
          <div className="spinner-small" />
          <span>Decrypting widget...</span>
        </div>
      </div>
    );
  }

  const handleSelectWidgetType = async (widgetType) => {
    let extraProps = {};
    if (widgetType === 'countdown') {
      const now = new Date();
      const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
      extraProps = {
        widgetSettings: {
          ...widgetSettings,
          title: 'Left in This Month',
          targetDate: endOfMonth.toISOString().slice(0, 16)
        }
      };
    } else if (widgetType === 'pomodoro') {
      extraProps = {
        widgetSettings: {
          ...widgetSettings,
          title: 'Focus Timer'
        }
      };
    } else if (widgetType === 'progress_bar') {
      extraProps = {
        widgetSettings: {
          ...widgetSettings,
          title: 'Goal Tracker'
        }
      };
    }

    const tx = engine.startTransaction();
    tx.convertType(block.id, widgetType, extraProps);
    await tx.commit();
  };

  const updateWidgetSetting = async (key, val) => {
    await engine.updateBlock(block.id, {
      properties: {
        ...block.properties,
        widgetSettings: {
          ...widgetSettings,
          [key]: val
        }
      }
    });
  };

  const handleReset = async () => {
    await engine.convertType(block.id, 'widget');
    setDropdownOpen(false);
    setCustomizerOpen(false);
    setCommentOpen(false);
  };

  const handleDuplicate = async () => {
    await dispatch({
      type: 'block/create',
      payload: {
        pageId: block.pageId,
        type: block.type,
        parentId: block.parentId,
        afterBlockId: block.id,
        content: block.content,
        properties: { ...block.properties }
      }
    });
    setDropdownOpen(false);
  };

  const handleSaveComment = async () => {
    await engine.updateBlock(block.id, {
      properties: {
        ...block.properties,
        caption: commentInput
      }
    });
    setCommentOpen(false);
  };

  // Render Widget Selector block choice UI
  if (isWidgetSelector) {
    return (
      <div className="block-embed-wrapper" tabIndex={0}>
        <div className="block-embed-input-container">
          <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>
            Select an Interactive Widget
          </div>
          <div className="embed-widgets-grid">
            <div className="embed-widget-card" onClick={() => handleSelectWidgetType('countdown')}>
              <Calendar size={20} />
              <div className="embed-widget-title">Countdown</div>
              <div className="embed-widget-desc">Days & hours left in month or date</div>
            </div>
            <div className="embed-widget-card" onClick={() => handleSelectWidgetType('pomodoro')}>
              <Clock size={20} />
              <div className="embed-widget-title">Pomodoro</div>
              <div className="embed-widget-desc">Clean focus Pomodoro timer</div>
            </div>
            <div className="embed-widget-card" onClick={() => handleSelectWidgetType('progress_bar')}>
              <Target size={20} />
              <div className="embed-widget-title">Progress Tracker</div>
              <div className="embed-widget-desc">Goal counter and bar tracker</div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const themeClass = `widget-theme-${widgetSettings.theme || 'card'}`;
  const bgColor = widgetSettings.bgColor || 'var(--color-surface-2)';
  const textColor = widgetSettings.textColor || 'var(--color-fg)';

  return (
    <div 
      className={`block-embed-wrapper block-widget-wrapper ${isWidgetBlock ? 'has-widget' : ''}`}
      style={{ width: block.properties?.width || '100%' }}
      tabIndex={0}
    >
      {/* Floating Action Menu Bar */}
      <div className="block-embed-actions" contentEditable={false}>
        <button 
          className="block-embed-action-btn" 
          onClick={() => setCustomizerOpen(!customizerOpen)}
          title="Customize Theme & Settings"
        >
          <Sliders size={14} />
          <span>Customize</span>
        </button>

        <div style={{ position: 'relative' }}>
          <button 
            className="block-embed-action-btn icon-only" 
            onClick={() => setDropdownOpen(!dropdownOpen)}
            title="Widget Options"
          >
            <MoreHorizontal size={14} />
          </button>

          {dropdownOpen && (
            <div className="block-embed-dropdown">
              <div className="block-embed-dropdown-item" onClick={handleReset}>
                <RotateCcw size={14} />
                <span>Change Widget Type</span>
              </div>
              <div className="block-embed-dropdown-item" onClick={handleDuplicate}>
                <Copy size={14} />
                <span>Duplicate Widget</span>
              </div>
              <div className="block-embed-dropdown-item danger" onClick={() => engine.deleteBlock(block.id)}>
                <Trash2 size={14} />
                <span>Delete</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Settings Customizer Drawer */}
      {customizerOpen && (
        <div className="embed-customizer-drawer" contentEditable={false}>
          <div className="customizer-header">
            <span>Widget Styling & Controls</span>
            <button className="customizer-close" onClick={() => setCustomizerOpen(false)}>
              <X size={14} />
            </button>
          </div>

          <div className="customizer-row">
            <label className="customizer-label">Widget Theme</label>
            <div className="customizer-theme-pills">
              {['minimal', 'card', 'elevated'].map((t) => (
                <button
                  key={t}
                  className={`theme-pill ${widgetSettings.theme === t ? 'active' : ''}`}
                  onClick={() => updateWidgetSetting('theme', t)}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {effectiveType === 'countdown' && (
            <div className="customizer-row">
              <label className="customizer-label">Target Date</label>
              <input 
                type="datetime-local" 
                className="customizer-input" 
                value={widgetSettings.targetDate || ''}
                onChange={(e) => updateWidgetSetting('targetDate', e.target.value)}
              />
            </div>
          )}

          {effectiveType === 'pomodoro' && (
            <div className="customizer-flex-row">
              <div className="customizer-row">
                <label className="customizer-label">Focus (mins)</label>
                <input 
                  type="number" 
                  className="customizer-input" 
                  min={1} 
                  max={120}
                  value={widgetSettings.workTime}
                  onChange={(e) => updateWidgetSetting('workTime', parseInt(e.target.value) || 25)}
                />
              </div>
              <div className="customizer-row">
                <label className="customizer-label">Break (mins)</label>
                <input 
                  type="number" 
                  className="customizer-input" 
                  min={1} 
                  max={60}
                  value={widgetSettings.breakTime}
                  onChange={(e) => updateWidgetSetting('breakTime', parseInt(e.target.value) || 5)}
                />
              </div>
            </div>
          )}

          {effectiveType === 'progress_bar' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div className="customizer-flex-row">
                <div className="customizer-row">
                  <label className="customizer-label">Current</label>
                  <input 
                    type="number" 
                    className="customizer-input" 
                    value={widgetSettings.current ?? 0}
                    onChange={(e) => updateWidgetSetting('current', Math.max(0, parseInt(e.target.value) || 0))}
                  />
                </div>
                <div className="customizer-row">
                  <label className="customizer-label">Goal Target</label>
                  <input 
                    type="number" 
                    className="customizer-input" 
                    min={1}
                    value={widgetSettings.target ?? 10}
                    onChange={(e) => updateWidgetSetting('target', Math.max(1, parseInt(e.target.value) || 10))}
                  />
                </div>
              </div>
              
              <div className="customizer-flex-row">
                <div className="customizer-row">
                  <label className="customizer-label">Unit Label</label>
                  <input 
                    type="text" 
                    className="customizer-input" 
                    placeholder="e.g. books"
                    value={widgetSettings.unit || ''}
                    onChange={(e) => updateWidgetSetting('unit', e.target.value)}
                  />
                </div>
                <div className="customizer-row">
                  <label className="customizer-label">Increment Step</label>
                  <input 
                    type="number" 
                    className="customizer-input" 
                    min={1}
                    value={widgetSettings.step ?? 1}
                    onChange={(e) => updateWidgetSetting('step', Math.max(1, parseInt(e.target.value) || 1))}
                  />
                </div>
              </div>

              <div className="customizer-flex-row">
                <div className="customizer-row">
                  <label className="customizer-label">Theme</label>
                  <select 
                    className="customizer-select"
                    value={widgetSettings.gradient || 'lavender'}
                    onChange={(e) => updateWidgetSetting('gradient', e.target.value)}
                  >
                    <option value="lavender">Default Monochrome</option>
                    <option value="sunset">Sunset Fire</option>
                    <option value="ocean">Ocean Breeze</option>
                    <option value="forest">Forest Glow</option>
                    <option value="midnight">Midnight</option>
                    <option value="gold">Electric Gold</option>
                  </select>
                </div>
                <div className="customizer-row">
                  <label className="customizer-label">Icon</label>
                  <select 
                    className="customizer-select"
                    value={widgetSettings.icon || 'target'}
                    onChange={(e) => updateWidgetSetting('icon', e.target.value)}
                  >
                    <option value="target">Target</option>
                    <option value="trophy">Trophy</option>
                    <option value="flame">Flame</option>
                    <option value="star">Star</option>
                    <option value="book">Book</option>
                    <option value="coffee">Coffee</option>
                    <option value="heart">Heart</option>
                    <option value="smile">Smile</option>
                    <option value="check">Check</option>
                    <option value="none">Question Mark</option>
                  </select>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Widget Content Container */}
      <div className="block-embed-container">
        {effectiveType === 'countdown' && (
          <CountdownWidget 
            settings={widgetSettings} 
            themeClass={themeClass} 
            textColor={textColor} 
            bgColor={bgColor} 
          />
        )}
        {effectiveType === 'pomodoro' && (
          <PomodoroWidget 
            settings={widgetSettings} 
            themeClass={themeClass} 
            textColor={textColor} 
            bgColor={bgColor} 
            blockId={block.id} 
            engine={engine} 
          />
        )}
        {effectiveType === 'progress_bar' && (
          <ProgressWidget 
            block={block} 
            themeClass={themeClass} 
            textColor={textColor} 
            bgColor={bgColor} 
            engine={engine} 
          />
        )}
      </div>

      {commentOpen && (
        <div className="block-embed-comment-box" contentEditable={false}>
          <input 
            type="text" 
            className="block-embed-comment-input" 
            placeholder="Add annotation, caption or notes..."
            value={commentInput}
            onChange={(e) => setCommentInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSaveComment()}
          />
          <button className="block-embed-comment-btn" onClick={handleSaveComment}>
            <Check size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Child Widget Components ─────────────────────────────────────

function CountdownWidget({ settings, themeClass, textColor, bgColor }) {
  const [timeLeft, setTimeLeft] = useState({ days: 0, hours: 0, minutes: 0, seconds: 0 });

  useEffect(() => {
    const calculateTime = () => {
      let target;
      if (settings.targetDate) {
        target = new Date(settings.targetDate);
      } else {
        const now = new Date();
        target = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
      }

      const diff = target.getTime() - Date.now();
      if (diff <= 0) {
        setTimeLeft({ days: 0, hours: 0, minutes: 0, seconds: 0 });
        return;
      }

      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);

      setTimeLeft({ days, hours, minutes, seconds });
    };

    calculateTime();
    const interval = setInterval(calculateTime, 1000);
    return () => clearInterval(interval);
  }, [settings.targetDate]);

  return (
    <div 
      className={`widget-countdown-container ${themeClass}`}
      style={{ backgroundColor: bgColor, color: textColor }}
    >
      <div className="widget-countdown-cards">
        <div className="widget-countdown-card">
          <span className="widget-countdown-value">{timeLeft.days}</span>
          <span className="widget-countdown-unit">days</span>
        </div>
        <div className="widget-countdown-card">
          <span className="widget-countdown-value">{timeLeft.hours}</span>
          <span className="widget-countdown-unit">hours</span>
        </div>
        <div className="widget-countdown-card">
          <span className="widget-countdown-value">{timeLeft.minutes}</span>
          <span className="widget-countdown-unit">mins</span>
        </div>
        <div className="widget-countdown-card">
          <span className="widget-countdown-value">{timeLeft.seconds}</span>
          <span className="widget-countdown-unit">secs</span>
        </div>
      </div>
      <div className="widget-countdown-label">
        {settings.title || 'Left in This Month'}
      </div>
    </div>
  );
}

function PomodoroWidget({ settings, themeClass, textColor, bgColor, blockId, engine }) {
  const [mode, setMode] = useState('focus');
  const [timeLeft, setTimeLeft] = useState(settings.workTime * 60);
  const [isRunning, setIsRunning] = useState(false);
  const intervalRef = useRef(null);

  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    if (!isRunning) {
      if (mode === 'focus') setTimeLeft(settings.workTime * 60);
      else if (mode === 'short_break') setTimeLeft(settings.breakTime * 60);
      else if (mode === 'long_break') setTimeLeft(15 * 60);
    }
  }, [settings.workTime, settings.breakTime]);

  useEffect(() => {
    if (isRunning) {
      intervalRef.current = setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isRunning]);

  useEffect(() => {
    if (isRunning && timeLeft === 0) {
      setIsRunning(false);
      playBeep();
    }
  }, [isRunning, timeLeft]);

  const handleModeChange = (newMode) => {
    setMode(newMode);
    setIsRunning(false);
    if (newMode === 'focus') setTimeLeft(settings.workTime * 60);
    else if (newMode === 'short_break') setTimeLeft(settings.breakTime * 60);
    else if (newMode === 'long_break') setTimeLeft(15 * 60);
  };

  const playBeep = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const audioCtx = audioCtxRef.current;
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      const oscillator = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();
      oscillator.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(880, audioCtx.currentTime);
      gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
      gainNode.gain.linearRampToValueAtTime(0.3, audioCtx.currentTime + 0.1);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.8);
      oscillator.start();
      oscillator.stop(audioCtx.currentTime + 0.8);
    } catch (e) {
      console.error(e);
    }
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div 
      className={`widget-pomodoro-container ${themeClass}`}
      style={{ backgroundColor: bgColor, color: textColor }}
    >
      <div className="widget-pomodoro-modes">
        <button 
          className={`widget-pomodoro-mode-btn ${mode === 'focus' ? 'active' : ''}`}
          onClick={() => handleModeChange('focus')}
        >
          Focus
        </button>
        <button 
          className={`widget-pomodoro-mode-btn ${mode === 'short_break' ? 'active' : ''}`}
          onClick={() => handleModeChange('short_break')}
        >
          Break
        </button>
        <button 
          className={`widget-pomodoro-mode-btn ${mode === 'long_break' ? 'active' : ''}`}
          onClick={() => handleModeChange('long_break')}
        >
          Long Break
        </button>
      </div>
      <div className="widget-pomodoro-time">{formatTime(timeLeft)}</div>
      <div className="widget-pomodoro-controls">
        <button 
          className="widget-pomodoro-btn primary-action"
          onClick={() => setIsRunning(!isRunning)}
        >
          {isRunning ? <Pause size={12} /> : <Play size={12} />}
          {isRunning ? 'Pause' : 'Start'}
        </button>
        <button 
          className="widget-pomodoro-btn"
          onClick={() => {
            setIsRunning(false);
            if (mode === 'focus') setTimeLeft(settings.workTime * 60);
            else if (mode === 'short_break') setTimeLeft(settings.breakTime * 60);
            else if (mode === 'long_break') setTimeLeft(15 * 60);
          }}
        >
          <RotateCcw size={12} /> Reset
        </button>
      </div>
    </div>
  );
}

function ProgressWidget({ block, themeClass, textColor, bgColor, engine }) {
  const settings = block.properties?.widgetSettings || {};
  const goals = settings.goals || [];
  const hasGoals = goals.length > 0;
  
  const current = hasGoals ? goals.filter(g => g.completed).length : (settings.current || 0);
  const target = hasGoals ? goals.length : (settings.target || 10);
  const unit = settings.unit || '';
  const step = settings.step || 1;
  const gradient = settings.gradient || 'lavender';
  const iconName = settings.icon || 'target';

  const [tempCurrent, setTempCurrent] = useState(null);
  const displayCurrent = tempCurrent !== null ? tempCurrent : current;
  const percentage = target > 0 ? Math.round((displayCurrent / target) * 100) : 0;
  const isCompleted = target > 0 && displayCurrent >= target;

  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleInput, setTitleInput] = useState(settings.title || 'Goal Progress');
  const [isEditingCurrent, setIsEditingCurrent] = useState(false);
  const [currentInput, setCurrentInput] = useState(current.toString());
  const [isEditingTarget, setIsEditingTarget] = useState(false);
  const [targetInput, setTargetInput] = useState(target.toString());

  const [newGoalText, setNewGoalText] = useState('');
  const [editingGoalId, setEditingGoalId] = useState(null);
  const [goalEditText, setGoalEditText] = useState('');

  const barRef = useRef(null);
  const [isDraggingProgress, setIsDraggingProgress] = useState(false);
  const canvasRef = useRef(null);
  const [showCanvas, setShowCanvas] = useState(false);
  const prevCurrentRef = useRef(current);

  useEffect(() => {
    setTitleInput(settings.title || 'Goal Progress');
  }, [settings.title]);

  useEffect(() => {
    setCurrentInput(current.toString());
  }, [current]);

  useEffect(() => {
    setTargetInput(target.toString());
  }, [target]);

  const confettiTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const confettiAnimRef = useRef<number | null>(null);
  const progressCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      if (confettiTimeoutRef.current) clearTimeout(confettiTimeoutRef.current);
      if (confettiAnimRef.current) cancelAnimationFrame(confettiAnimRef.current);
      progressCleanupRef.current?.();
    };
  }, []);

  useEffect(() => {
    if (current >= target && prevCurrentRef.current < target) {
      triggerConfetti();
    }
    prevCurrentRef.current = current;
  }, [current, target]);

  const triggerConfetti = () => {
    if (confettiTimeoutRef.current) clearTimeout(confettiTimeoutRef.current);
    if (confettiAnimRef.current) cancelAnimationFrame(confettiAnimRef.current);
    setShowCanvas(true);
    confettiTimeoutRef.current = setTimeout(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      canvas.width = canvas.parentElement?.offsetWidth || 400;
      canvas.height = canvas.parentElement?.offsetHeight || 140;

      const colors = ['#FFFFFF', '#E5E5E5', '#D4D4D4', '#A3A3A3', '#737373', '#525252'];
      const particles = [];
      for (let i = 0; i < 60; i++) {
        particles.push({
          x: canvas.width / 2 + (Math.random() - 0.5) * 40,
          y: canvas.height / 2 + (Math.random() - 0.5) * 20,
          vx: (Math.random() - 0.5) * 5,
          vy: -Math.random() * 4 - 3,
          color: colors[Math.floor(Math.random() * colors.length)],
          size: Math.random() * 5 + 3,
          rotation: Math.random() * 360,
          rotationSpeed: (Math.random() - 0.5) * 12,
          opacity: 1,
          decay: Math.random() * 0.018 + 0.012
        });
      }

      const render = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        let active = 0;
        particles.forEach(p => {
          if (p.opacity <= 0) return;
          active++;
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.14;
          p.vx *= 0.98;
          p.rotation += p.rotationSpeed;
          p.opacity -= p.decay;

          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation * Math.PI / 180);
          ctx.fillStyle = p.color;
          ctx.globalAlpha = p.opacity;
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
          ctx.restore();
        });

        if (active > 0) {
          confettiAnimRef.current = requestAnimationFrame(render);
        } else {
          confettiAnimRef.current = null;
          setShowCanvas(false);
        }
      };
      render();
    }, 50);
  };

  const handleIncrement = () => {
    if (hasGoals) return;
    const nextVal = Math.min(target, current + step);
    engine.updateBlock(block.id, {
      properties: {
        ...block.properties,
        widgetSettings: {
          ...settings,
          current: nextVal
        }
      }
    });
  };

  const handleDecrement = () => {
    if (hasGoals) return;
    const nextVal = Math.max(0, current - step);
    engine.updateBlock(block.id, {
      properties: {
        ...block.properties,
        widgetSettings: {
          ...settings,
          current: nextVal
        }
      }
    });
  };

  const handleSaveTitle = () => {
    const val = titleInput.trim();
    engine.updateBlock(block.id, {
      properties: {
        ...block.properties,
        widgetSettings: {
          ...settings,
          title: val || 'Goal Progress'
        }
      }
    });
    setIsEditingTitle(false);
  };

  const handleSaveCurrent = () => {
    if (hasGoals) return;
    const val = Math.max(0, parseInt(currentInput) || 0);
    engine.updateBlock(block.id, {
      properties: {
        ...block.properties,
        widgetSettings: {
          ...settings,
          current: val
        }
      }
    });
    setIsEditingCurrent(false);
  };

  const handleSaveTarget = () => {
    if (hasGoals) return;
    const val = Math.max(1, parseInt(targetInput) || 10);
    engine.updateBlock(block.id, {
      properties: {
        ...block.properties,
        widgetSettings: {
          ...settings,
          target: val
        }
      }
    });
    setIsEditingTarget(false);
  };

  const handleBarMouseDown = (e) => {
    if (hasGoals || isEditingCurrent || isEditingTarget) return;
    e.preventDefault();
    setIsDraggingProgress(true);

    const updateTempFromX = (clientX) => {
      if (!barRef.current) return;
      const rect = barRef.current.getBoundingClientRect();
      const width = rect.width;
      if (!width || width <= 0) return;
      const offsetX = Math.max(0, Math.min(clientX - rect.left, width));
      const pct = offsetX / width;
      const val = Math.round(pct * target);
      setTempCurrent(val);
      return val;
    };

    progressCleanupRef.current?.();
    let finalVal = updateTempFromX(e.clientX);

    const handleMouseMove = (moveEvent) => {
      finalVal = updateTempFromX(moveEvent.clientX);
    };

    const cleanup = () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      progressCleanupRef.current = null;
    };

    const handleMouseUp = () => {
      cleanup();
      setIsDraggingProgress(false);

      if (finalVal !== undefined) {
        engine.updateBlock(block.id, {
          properties: {
            ...block.properties,
            widgetSettings: {
              ...settings,
              current: finalVal
            }
          }
        });
      }
      setTempCurrent(null);
    };

    progressCleanupRef.current = cleanup;
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  const handleAddGoal = () => {
    if (!newGoalText.trim()) return;
    const newGoal = {
      id: Math.random().toString(36).substring(2, 9),
      text: newGoalText.trim(),
      completed: false
    };
    const updatedGoals = [...goals, newGoal];
    engine.updateBlock(block.id, {
      properties: {
        ...block.properties,
        widgetSettings: {
          ...settings,
          goals: updatedGoals,
          target: updatedGoals.length,
          current: updatedGoals.filter(g => g.completed).length
        }
      }
    });
    setNewGoalText('');
  };

  const handleToggleGoal = (id) => {
    const updatedGoals = goals.map(g => g.id === id ? { ...g, completed: !g.completed } : g);
    engine.updateBlock(block.id, {
      properties: {
        ...block.properties,
        widgetSettings: {
          ...settings,
          goals: updatedGoals,
          current: updatedGoals.filter(g => g.completed).length
        }
      }
    });
  };

  const handleStartEditGoal = (id, text) => {
    setEditingGoalId(id);
    setGoalEditText(text);
  };

  const handleSaveGoalText = (id) => {
    if (!goalEditText.trim()) return;
    const updatedGoals = goals.map(g => g.id === id ? { ...g, text: goalEditText.trim() } : g);
    engine.updateBlock(block.id, {
      properties: {
        ...block.properties,
        widgetSettings: {
          ...settings,
          goals: updatedGoals
        }
      }
    });
    setEditingGoalId(null);
  };

  const handleDeleteGoal = (id) => {
    const updatedGoals = goals.filter(g => g.id !== id);
    engine.updateBlock(block.id, {
      properties: {
        ...block.properties,
        widgetSettings: {
          ...settings,
          goals: updatedGoals,
          target: updatedGoals.length > 0 ? updatedGoals.length : (settings.target || 10),
          current: updatedGoals.filter(g => g.completed).length
        }
      }
    });
  };

  const IconComponent = (() => {
    const IconMap = {
      target: Target,
      trophy: Trophy,
      flame: Flame,
      star: Star,
      book: Book,
      coffee: Coffee,
      heart: Heart,
      smile: Smile,
      check: CheckCircle,
      none: HelpCircle
    };
    return IconMap[iconName] || Target;
  })();

  const gradientClass = `gradient-${gradient}`;

  return (
    <div 
      className={`widget-progress-container ${themeClass}`}
      style={{ backgroundColor: bgColor, color: textColor }}
    >
      {showCanvas && (
        <canvas ref={canvasRef} className="widget-progress-canvas" />
      )}

      <div className="widget-progress-header">
        <div className="widget-progress-title-wrapper">
          <div className={`widget-progress-icon ${isCompleted ? 'completed' : ''}`}>
            <IconComponent size={16} />
          </div>
          {isEditingTitle ? (
            <input
              autoFocus
              type="text"
              className="widget-progress-title-input"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              onBlur={handleSaveTitle}
              onKeyDown={(e) => e.key === 'Enter' && handleSaveTitle()}
            />
          ) : (
            <div 
              className="widget-progress-title" 
              onDoubleClick={() => setIsEditingTitle(true)}
              title="Double click to rename"
            >
              {settings.title || 'Goal Progress'}
            </div>
          )}
        </div>

        <div className={`widget-progress-stats ${isCompleted ? 'completed' : ''}`}>
          {isEditingCurrent ? (
            <input
              autoFocus
              disabled={hasGoals}
              type="number"
              className="widget-progress-stats-input"
              value={currentInput}
              onChange={(e) => setCurrentInput(e.target.value)}
              onBlur={handleSaveCurrent}
              onKeyDown={(e) => e.key === 'Enter' && handleSaveCurrent()}
            />
          ) : (
            <span 
              onClick={() => !hasGoals && setIsEditingCurrent(true)}
              title={hasGoals ? "Controlled by sub-goals list" : "Click to edit current progress"}
              style={{ cursor: hasGoals ? 'default' : 'pointer' }}
            >
              {displayCurrent}
            </span>
          )}
          <span>/</span>
          {isEditingTarget ? (
            <input
              autoFocus
              disabled={hasGoals}
              type="number"
              className="widget-progress-stats-input"
              value={targetInput}
              onChange={(e) => setTargetInput(e.target.value)}
              onBlur={handleSaveTarget}
              onKeyDown={(e) => e.key === 'Enter' && handleSaveTarget()}
            />
          ) : (
            <span 
              onClick={() => !hasGoals && setIsEditingTarget(true)}
              title={hasGoals ? "Controlled by sub-goals list" : "Click to edit target goal"}
              style={{ cursor: hasGoals ? 'default' : 'pointer' }}
            >
              {target}
            </span>
          )}
          {unit && <span style={{ fontSize: '11px', opacity: 0.7, marginLeft: '4px' }}>{unit}</span>}
          <span style={{ fontSize: '11px', opacity: 0.6, marginLeft: '6px' }}>({percentage}%)</span>
        </div>
      </div>

      <div 
        ref={barRef}
        className={`widget-progress-bar-bg ${isCompleted ? 'completed' : ''}`}
        onMouseDown={handleBarMouseDown}
        style={{ cursor: hasGoals ? 'default' : 'ew-resize' }}
        title={hasGoals ? "Progress controlled by sub-goals checklist below" : "Click and drag to scrub progress"}
      >
        <div 
          className={`widget-progress-bar-fill ${gradientClass} ${isCompleted ? 'completed' : ''}`} 
          style={{ width: `${Math.min(percentage, 100)}%` }} 
        />
      </div>

      <div className="widget-progress-goals-list" contentEditable={false}>
        {goals.map(goal => (
          <div key={goal.id} className="widget-progress-goal-item">
            <div 
              className={`widget-progress-goal-checkbox ${goal.completed ? 'checked' : ''}`}
              onClick={() => handleToggleGoal(goal.id)}
            >
              <Check size={10} strokeWidth={3} />
            </div>
            {editingGoalId === goal.id ? (
              <input
                autoFocus
                type="text"
                className="widget-progress-goal-input"
                value={goalEditText}
                onChange={(e) => setGoalEditText(e.target.value)}
                onBlur={() => handleSaveGoalText(goal.id)}
                onKeyDown={(e) => e.key === 'Enter' && handleSaveGoalText(goal.id)}
              />
            ) : (
              <div 
                className={`widget-progress-goal-label ${goal.completed ? 'completed' : ''}`}
                onDoubleClick={() => handleStartEditGoal(goal.id, goal.text)}
                title="Double click to edit text"
              >
                {goal.text}
              </div>
            )}
            <button 
              className="widget-progress-goal-delete" 
              onClick={() => handleDeleteGoal(goal.id)}
              title="Delete sub-goal"
            >
              <Trash2 size={12} />
            </button>
          </div>
        ))}
        
        <input
          type="text"
          className="widget-progress-add-goal-input"
          placeholder="+ Add a sub-goal goal..."
          value={newGoalText}
          onChange={(e) => setNewGoalText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleAddGoal()}
        />
      </div>

      <div className="widget-progress-actions">
        {hasGoals ? (
          <span className="widget-progress-step-label" style={{ marginRight: 'auto', opacity: 0.6 }}>Check off goals to progress</span>
        ) : (
          step > 1 && (
            <span className="widget-progress-step-label">Step: ±{step}</span>
          )
        )}
        <button 
          className="widget-progress-btn" 
          onClick={handleDecrement} 
          disabled={hasGoals || current <= 0}
          title={hasGoals ? "Manual counter disabled" : `Decrease by ${step}`}
        >
          <Minus size={12} />
        </button>
        <button 
          className="widget-progress-btn" 
          onClick={handleIncrement} 
          disabled={hasGoals || current >= target}
          title={hasGoals ? "Manual counter disabled" : `Increase by ${step}`}
        >
          <Plus size={12} />
        </button>
        {isCompleted && (
          <button 
            className="widget-progress-btn widget-progress-celebrate-btn" 
            onClick={triggerConfetti}
            title="Celebrate!"
          >
            🎉
          </button>
        )}
      </div>
    </div>
  );
}
