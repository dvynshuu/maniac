import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { PROPERTY_TYPE_META } from '../../utils/constants';
import { resolveDynamicIcon } from '../Common/IconResolver';
import { ChevronDown, Type } from 'lucide-react';
import ColumnMenu from './ColumnMenu';

export default function ColumnHeader({ 
  property, 
  blockId,
  isLast,
  className,
  onResizeStart 
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0 });

  const meta = PROPERTY_TYPE_META[property.type];
  const Icon = resolveDynamicIcon(meta?.icon, Type);

  const handleOpenMenu = (e) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 260;
    const targetLeft = rect.left;
    const safeLeft = Math.max(10, Math.min(window.innerWidth - menuWidth - 10, targetLeft));
    setMenuPos({
      top: rect.bottom + 4,
      left: safeLeft
    });
    setMenuOpen(true);
  };

  return (
    <th 
      className={`db-th ${className || ''}`} 
      style={{ width: property.width || 200 }}
    >
      <div className="db-th-content">
        <Icon size={14} className="flex-shrink-0" />
        <span className="db-th-name" onClick={handleOpenMenu}>{property.name}</span>
        <ChevronDown size={14} className="db-th-chevron" onClick={handleOpenMenu} />

        {/* Resize Handle */}
        <div 
          className="db-col-resizer" 
          onMouseDown={(e) => onResizeStart(e, property.id)}
        />
      </div>

      {menuOpen && createPortal(
        <ColumnMenu
          property={property}
          blockId={blockId}
          position={menuPos}
          onClose={() => setMenuOpen(false)}
        />,
        document.body
      )}
    </th>
  );
}
