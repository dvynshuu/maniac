import { useState } from 'react';
import { Plus, ChevronRight, Image as ImageIcon } from 'lucide-react';
import { sanitizeUrl } from '../../../utils/sanitizer';
import { PROPERTY_TYPES } from '../../../utils/constants';
import { resolvePropertyValue } from '../../../core/queryEngine';
import { DEFAULT_STATUS_OPTIONS } from '../StatusDropdown';

export default function GalleryView({ 
  schema, 
  rows, 
  blockId, 
  onUpdateCell, 
  onUpdateCellImmediate, 
  onAddRow, 
  onOpenRow 
}) {
  const [cardSize, setCardSize] = useState('medium'); // 'small' | 'medium' | 'large'
  const titleProp = schema[0] || { id: 'title', name: 'Name' };
  const visibleProps = schema.filter(p => p.id !== titleProp.id).slice(0, 4);

  return (
    <div className="gallery-view-container">
      {/* Gallery Subtoolbar */}
      <div className="gallery-subtoolbar">
        <div className="gallery-card-size-group">
          <span className="gallery-size-label">Card size:</span>
          {(['small', 'medium', 'large']).map(size => (
            <button
              key={size}
              onClick={() => setCardSize(size)}
              className={`gallery-size-pill ${cardSize === size ? 'active' : ''}`}
            >
              {size}
            </button>
          ))}
        </div>
      </div>

      {/* Gallery Card Grid */}
      <div className={`gallery-grid size-${cardSize}`}>
        {rows.map(row => {
          const title = row.values[titleProp.id] || 'Untitled';
          const rawCoverImage = row.values.coverImage || null;
          const sanitizedCover = rawCoverImage ? sanitizeUrl(String(rawCoverImage)) : '#';
          const coverImage = sanitizedCover !== '#' ? sanitizedCover : '';

          return (
            <div
              key={row.id}
              onClick={() => onOpenRow(row)}
              className="gallery-card"
            >
              {/* Cover Preview Header */}
              <div
                className="gallery-card-cover"
                style={{
                  backgroundImage: coverImage ? `url("${encodeURI(coverImage).replace(/"/g, '%22')}")` : undefined,
                  background: !coverImage ? 'var(--bg-tertiary)' : undefined,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }}
              >
                {!coverImage && (
                  <ImageIcon size={22} className="gallery-cover-placeholder-icon" />
                )}
              </div>

              {/* Card Body */}
              <div className="gallery-card-body">
                <div className="gallery-card-title-row">
                  <span className="gallery-card-title">
                    {title}
                  </span>
                  <ChevronRight size={13} className="gallery-card-arrow" />
                </div>

                {/* Visible Property Badges */}
                {visibleProps.length > 0 && (
                  <div className="gallery-card-props">
                    {visibleProps.map(p => {
                      const rawVal = (p.type === PROPERTY_TYPES.FORMULA || p.type === PROPERTY_TYPES.ROLLUP)
                        ? resolvePropertyValue(row, p, schema)
                        : row.values[p.id];
                      if (rawVal === undefined || rawVal === null || rawVal === '' || (Array.isArray(rawVal) && rawVal.length === 0)) return null;

                      let displayVal = '';
                      if (p.type === PROPERTY_TYPES.SELECT || p.type === PROPERTY_TYPES.MULTI_SELECT || p.type === PROPERTY_TYPES.STATUS) {
                        const opts = p.config?.options?.length > 0 ? p.config.options : (p.type === PROPERTY_TYPES.STATUS ? DEFAULT_STATUS_OPTIONS : []);
                        const resolveOpt = (v: any) => {
                          const m = opts.find((o: any) => String(o.id) === String(v) || String(o.value) === String(v) || String(o.name) === String(v));
                          return m ? (m.label || m.name || m.value || m.id) : String(v);
                        };
                        displayVal = Array.isArray(rawVal) ? rawVal.map(resolveOpt).join(', ') : resolveOpt(rawVal);
                      } else if (typeof rawVal === 'object' && !Array.isArray(rawVal) && (rawVal as any).start) {
                        displayVal = (rawVal as any).end ? `${(rawVal as any).start} -> ${(rawVal as any).end}` : String((rawVal as any).start);
                      } else {
                        displayVal = String(rawVal);
                      }

                      return (
                        <div key={p.id} className="gallery-card-chip">
                          <span className="gallery-chip-name">{p.name}:</span>
                          <span className="gallery-chip-val">{displayVal}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {/* Quick Add Card */}
        <div
          onClick={() => onAddRow()}
          className="gallery-card-add"
        >
          <Plus size={18} />
          <span>Add Card</span>
        </div>
      </div>
    </div>
  );
}
