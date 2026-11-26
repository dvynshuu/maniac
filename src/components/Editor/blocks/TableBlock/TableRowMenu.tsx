import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { 
  ArrowLeft as BackIcon, Table, Columns, Calculator, 
  Palette, ArrowUp, ArrowDown, Copy, XCircle, Trash2, 
  ChevronRight, Download 
} from 'lucide-react';
import { NOTION_COLORS } from './tableConstants';

interface TableRowMenuProps {
  rowMenu: { index: number; y: number; left: number; isTableMenu?: boolean };
  onClose: () => void;
  hasHeader: boolean;
  setHasHeader: (val: boolean) => void;
  hasHeaderCol: boolean;
  setHasHeaderCol: (val: boolean) => void;
  hasSummaryRow: boolean;
  setHasSummaryRow: (val: boolean) => void;
  isFitToPage: boolean;
  setIsFitToPage: (val: boolean) => void;
  save: (...args: any[]) => void;
  cells: string[][];
  columnWidths: number[];
  rowHeights: number[];
  rowColors: Record<number, string>;
  colColors: Record<number, string>;
  colTypes: Record<number, string>;
  colConfigs: Record<number, any>;
  summaryRowConfigs: Record<number, any>;
  applyColor: (type: 'row', index: number, colorName: string) => void;
  insertRow: (index: number, side: 'above' | 'below') => void;
  duplicateRow: (index: number) => void;
  convertToDatabase: () => void;
  exportToCSV: () => void;
  clearRow: (index: number) => void;
  deleteRow: (index: number) => void;
  formatUpdatedAt: () => string;
}

export default function TableRowMenu({
  rowMenu,
  onClose,
  hasHeader,
  setHasHeader,
  hasHeaderCol,
  setHasHeaderCol,
  hasSummaryRow,
  setHasSummaryRow,
  isFitToPage,
  setIsFitToPage,
  save,
  cells,
  columnWidths,
  rowHeights,
  rowColors,
  colColors,
  colTypes,
  colConfigs,
  summaryRowConfigs,
  applyColor,
  insertRow,
  duplicateRow,
  convertToDatabase,
  exportToCSV,
  clearRow,
  deleteRow,
  formatUpdatedAt
}: TableRowMenuProps) {
  const [colorMenu, setColorMenu] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const getFilteredActions = (actions: any[]) => {
    if (!searchQuery) return actions;
    return actions.filter(a => a.label.toLowerCase().includes(searchQuery.toLowerCase()));
  };

  return createPortal(
    <div 
      className="table-handle-menu"
      style={{
        position: 'absolute',
        top: rowMenu.y,
        left: rowMenu.left,
        zIndex: 9999
      }}
    >
      {colorMenu ? (
        <div className="color-menu-panel">
          <div className="color-menu-header" onClick={() => setColorMenu(false)}>
            <BackIcon size={14} style={{ marginRight: '6px' }} />
            <span>Color</span>
          </div>
          <div className="color-menu-list">
            {NOTION_COLORS.map(color => (
              <div 
                key={color.name} 
                className="color-menu-item" 
                onClick={() => {
                  applyColor('row', rowMenu.index, color.name);
                  setColorMenu(false);
                  onClose();
                }}
              >
                <div className="color-preview-circle" style={{ background: color.preview }} />
                <span>{color.label}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="menu-search-wrapper">
            <input 
              type="text" 
              className="menu-search-input" 
              placeholder="Search actions..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus
            />
          </div>

          <div className="menu-options-list">
            {getFilteredActions([
              { id: 'header_row', label: 'Header row', icon: Table, type: 'toggle', active: hasHeader, action: () => {
                const next = !hasHeader;
                setHasHeader(next);
                save(cells, next, hasHeaderCol, columnWidths, rowHeights, rowColors, colColors, colTypes, colConfigs, hasSummaryRow);
              }},
              { id: 'header_col', label: 'Header column', icon: Columns, type: 'toggle', active: hasHeaderCol, action: () => {
                const next = !hasHeaderCol;
                setHasHeaderCol(next);
                save(cells, hasHeader, next, columnWidths, rowHeights, rowColors, colColors, colTypes, colConfigs, hasSummaryRow);
              }},
              { id: 'summary_row', label: 'Summary row', icon: Calculator, type: 'toggle', active: hasSummaryRow, action: () => {
                const next = !hasSummaryRow;
                setHasSummaryRow(next);
                save(cells, hasHeader, hasHeaderCol, columnWidths, rowHeights, rowColors, colColors, colTypes, colConfigs, next);
              }},
              { id: 'fit_to_page', label: 'Fit to page width', icon: Columns, type: 'toggle', active: isFitToPage, action: () => {
                const next = !isFitToPage;
                setIsFitToPage(next);
                save(cells, hasHeader, hasHeaderCol, columnWidths, rowHeights, rowColors, colColors, colTypes, colConfigs, hasSummaryRow, summaryRowConfigs, next);
              }},
              ...(!rowMenu.isTableMenu ? [
                { id: 'color', label: 'Color', icon: Palette, type: 'submenu', action: () => setColorMenu(true) },
                { id: 'insert_above', label: 'Insert above', icon: ArrowUp, action: () => { insertRow(rowMenu.index, 'above'); onClose(); } },
                { id: 'insert_below', label: 'Insert below', icon: ArrowDown, action: () => { insertRow(rowMenu.index, 'below'); onClose(); } },
                { id: 'duplicate', label: 'Duplicate', icon: Copy, shortcut: 'Ctrl+D', action: () => { duplicateRow(rowMenu.index); onClose(); } },
              ] : []),
              { id: 'convert_database', label: 'Turn into database', icon: Table, action: () => { convertToDatabase(); } },
              { id: 'export_csv', label: 'Export as CSV', icon: Download, action: () => { exportToCSV(); } },
              ...(!rowMenu.isTableMenu ? [
                { id: 'clear', label: 'Clear contents', icon: XCircle, action: () => { clearRow(rowMenu.index); onClose(); } },
                { id: 'delete', label: 'Delete', icon: Trash2, danger: true, action: () => { deleteRow(rowMenu.index); onClose(); } }
              ] : [])
            ]).map(opt => {
              const Icon = opt.icon;
              return (
                <div 
                  key={opt.id} 
                  className={`table-menu-item ${opt.danger ? 'danger' : ''}`} 
                  onClick={opt.action}
                >
                  <Icon size={14} style={{ marginRight: '8px', flexShrink: 0 }} />
                  <span style={{ flexGrow: 1 }}>{opt.label}</span>
                  {opt.type === 'toggle' && (
                    <div className={`table-menu-toggle-switch ${opt.active ? 'is-active' : ''}`}>
                      <div className="switch-knob" />
                    </div>
                  )}
                  {opt.type === 'submenu' && <ChevronRight size={12} style={{ opacity: 0.5 }} />}
                  {opt.shortcut && <span className="menu-item-shortcut">{opt.shortcut}</span>}
                </div>
              );
            })}
          </div>

          <div className="table-menu-footer">
            <div style={{ marginTop: '2px', opacity: 0.5 }}>{formatUpdatedAt()}</div>
          </div>
        </>
      )}
    </div>,
    document.body
  );
}
