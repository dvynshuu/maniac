import { TRACKER_FIELD_TYPES } from '../../utils/constants';

export default function FieldRenderer({ field, value, onChange, readonly }: { field: any; value: any; onChange?: (val: any) => void; readonly?: boolean }) {
    
    // Fallback display if readonly
    if (readonly) {
        if (value === undefined || value === null || value === '') return <span className="text-tertiary">-</span>;
        
        switch (field.type) {
            case TRACKER_FIELD_TYPES.BOOLEAN:
                return value ? 'Yes' : 'No';
            case TRACKER_FIELD_TYPES.SELECT:
                return <span className="tag" style={{ background: 'var(--bg-active)' }}>{value}</span>;
            case TRACKER_FIELD_TYPES.DATE: {
                const str = String(value).trim();
                const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
                const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(value);
                return isNaN(d.getTime()) ? String(value) : d.toLocaleDateString();
            }
            default:
                return <span>{value}</span>;
        }
    }

    // Editable form controls
    switch (field.type) {
        case TRACKER_FIELD_TYPES.TEXT:
            return (
                <input 
                    type="text" 
                    className="input" 
                    value={value || ''} 
                    onChange={e => onChange?.(e.target.value)} 
                    placeholder="Enter text..."
                />
            );
            
        case TRACKER_FIELD_TYPES.NUMBER:
            return (
                <input 
                    type="number" 
                    className="input" 
                    value={value ?? ''} 
                    onChange={e => onChange?.(e.target.value)} 
                    placeholder="Enter number..."
                />
            );
            
        case TRACKER_FIELD_TYPES.BOOLEAN:
            return (
                <button 
                    className={`toggle-switch ${value ? 'active' : ''}`}
                    onClick={() => onChange?.(!value)}
                />
            );
            
        case TRACKER_FIELD_TYPES.SELECT:
            return (
                <input 
                    type="text" 
                    className="input" 
                    value={value || ''} 
                    onChange={e => onChange?.(e.target.value)} 
                    placeholder="Enter tag..."
                />
            );
            
        case TRACKER_FIELD_TYPES.DATE:
            return (
                <input 
                    type="date" 
                    className="input" 
                    value={value || ''} 
                    onChange={e => onChange?.(e.target.value)} 
                />
            );
            
        default:
            return <span className="text-tertiary">Unsupported field type</span>;
    }
}
