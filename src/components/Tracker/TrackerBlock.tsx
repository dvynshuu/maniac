import { useState, useEffect } from 'react';
import { useTrackerStore, decryptEntryFromDB } from '../../stores/trackerStore';
import { useEditorEngine } from '../../hooks/useEditorEngine';
import { Database, LayoutGrid, List, Plus, Settings, Calendar } from 'lucide-react';
import TrackerTable from './TrackerTable';
import TrackerCards from './TrackerCards';
import TrackerHeatmap from './TrackerHeatmap';
import TrackerEntryModal from './TrackerEntryModal';
import TrackerFieldEditor from './TrackerFieldEditor';
import '../../styles/trackerBlock.css';

export default function TrackerBlock({ block }) {
    const trackers = useTrackerStore(s => s.trackers);
    const storeEntries = useTrackerStore(s => s.entries);
    const addTracker = useTrackerStore(s => s.addTracker);
    const updateTracker = useTrackerStore(s => s.updateTracker);
    
    const engine = useEditorEngine(block.pageId);
    
    const trackerId = block.properties?.trackerId;
    const tracker = trackers.find(t => t.id === trackerId);

    const [viewType, setViewType] = useState('table');
    const [isEditingFields, setIsEditingFields] = useState(false);
    const [entryModalOpen, setEntryModalOpen] = useState(false);
    const [editingEntry, setEditingEntry] = useState(null);
    const [entryModalDate, setEntryModalDate] = useState(null);

    const [localEntries, setLocalEntries] = useState([]);
    
    useEffect(() => {
        if (!trackerId) return;
        let active = true;
        import('../../db/database').then(async ({ db }) => {
            const raw = await db.tracker_entries.where('trackerId').equals(trackerId).reverse().sortBy('createdAt');
            const decrypted = await Promise.all(raw.map(decryptEntryFromDB));
            if (active) setLocalEntries(decrypted);
        });
        return () => { active = false; };
    }, [trackerId, entryModalOpen, storeEntries]);

    if (!trackerId || !tracker) {
        return (
            <div className="tracker-container" contentEditable={false}>
                <div style={{ padding: '24px', textAlign: 'center' }}>
                    <Database size={32} className="text-tertiary" style={{ margin: '0 auto 12px' }} />
                    <h3 style={{ fontSize: '14px', marginBottom: '16px' }}>Empty Tracker</h3>
                    <button 
                        className="btn btn-primary btn-sm"
                        onClick={async () => {
                            const t = await addTracker();
                            engine.updateBlock(block.id, {
                                properties: { ...block.properties, trackerId: t.id }
                            });
                        }}
                    >
                        Initialize Database
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="tracker-container" contentEditable={false}>
            <div className="tracker-header">
                <div className="tracker-title">
                    <span>{tracker.icon}</span>
                    <input 
                        value={tracker.name} 
                        onChange={e => updateTracker(trackerId, { name: e.target.value })}
                        style={{ background: 'none', border: 'none', color: 'inherit', fontWeight: 'inherit', fontSize: 'inherit', outline: 'none' }}
                        placeholder="Untitled Database"
                    />
                </div>
                <div className="tracker-actions">
                    <div className="tracker-view-toggle">
                        <button 
                            className={`tracker-view-btn ${viewType === 'table' ? 'active' : ''}`}
                            onClick={() => setViewType('table')}
                            title="Table View"
                        ><List size={14}/></button>
                        <button 
                            className={`tracker-view-btn ${viewType === 'card' ? 'active' : ''}`}
                            onClick={() => setViewType('card')}
                            title="Card View"
                        ><LayoutGrid size={14}/></button>
                        <button 
                            className={`tracker-view-btn ${viewType === 'heatmap' ? 'active' : ''}`}
                            onClick={() => setViewType('heatmap')}
                            title="Heatmap View"
                        ><Calendar size={14}/></button>
                    </div>
                    <button className="btn btn-icon" onClick={() => setIsEditingFields(true)}>
                        <Settings size={14} />
                    </button>
                    <button 
                        className="btn btn-primary btn-sm" 
                        onClick={() => { setEditingEntry(null); setEntryModalDate(null); setEntryModalOpen(true); }}
                    >
                        <Plus size={12} /> New
                    </button>
                </div>
            </div>

            {viewType === 'table' ? (
                <TrackerTable 
                    tracker={tracker} 
                    entries={localEntries}
                    onRowClick={(entry) => { setEditingEntry(entry); setEntryModalDate(null); setEntryModalOpen(true); }}
                />
            ) : viewType === 'card' ? (
                <TrackerCards 
                    tracker={tracker} 
                    entries={localEntries}
                    onCardClick={(entry) => { setEditingEntry(entry); setEntryModalDate(null); setEntryModalOpen(true); }} 
                />
            ) : (
                <TrackerHeatmap
                    tracker={tracker}
                    entries={localEntries}
                    onRowClick={(entry) => { setEditingEntry(entry); setEntryModalDate(null); setEntryModalOpen(true); }}
                    onAddEntryForDate={(date) => { setEditingEntry(null); setEntryModalDate(date); setEntryModalOpen(true); }}
                />
            )}

            {isEditingFields && (
                <TrackerFieldEditor 
                    tracker={tracker} 
                    onClose={() => setIsEditingFields(false)} 
                />
            )}

            {entryModalOpen && (
                <TrackerEntryModal 
                    tracker={tracker} 
                    entry={editingEntry}
                    initialDate={entryModalDate}
                    onClose={() => setEntryModalOpen(false)}
                />
            )}
        </div>
    );
}
