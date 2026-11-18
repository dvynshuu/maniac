import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { 
  ArrowLeft as BackIcon, Calculator, ChevronRight, Table, Columns, 
  Palette, ArrowLeft, ArrowRight, Copy, XCircle, Trash2, Tag, 
  Calendar, CheckSquare, Link, CircleDot, FileText, Download 
} from 'lucide-react';
import { NOTION_COLORS, isNumericValue } from './tableConstants';
import TableFormulaHelper from './TableFormulaHelper';
import { getPlainText } from '../../../../utils/helpers';

interface TableColumnMenuProps {
  colMenu: { index: number; y: number; left: number };
  onClose: () => void;
  cells: string[][];
  setCells: React.Dispatch<React.SetStateAction<string[][]>>;
  columnWidths: number[];
  rowHeights: number[];
  rowColors: Record<number, string>;
  colColors: Record<number, string>;
  colTypes: Record<number, string>;
  colConfigs: Record<number, any>;
  setColConfigs: React.Dispatch<React.SetStateAction<Record<number, any>>>;
  hasHeader: boolean;
  setHasHeader: (val: boolean) => void;
  hasHeaderCol: boolean;
  setHasHeaderCol: (val: boolean) => void;
  hasSummaryRow: boolean;
  setHasSummaryRow: (val: boolean) => void;
  summaryRowConfigs: Record<number, any>;
  save: (...args: any[]) => void;
  getColumnLetter: (index: number) => string;
  isColNumeric: (index: number) => boolean;
  formatNumberValue: (val: number, format: string, decimals?: number) => string;
  formatWholeColumn: (colIdx: number, format: string) => void;
  setColumnType: (colIdx: number, type: string) => void;
  applyColor: (type: 'col', index: number, colorName: string) => void;
  insertColumn: (index: number, side: 'left' | 'right') => void;
  duplicateColumn: (index: number) => void;
  clearColumn: (index: number) => void;
  deleteColumn: (index: number) => void;
}

export default function TableColumnMenu({
  colMenu,
  onClose,
  cells,
  setCells,
  columnWidths,
  rowHeights,
  rowColors,
  colColors,
  colTypes,
  colConfigs,
  setColConfigs,
  hasHeader,
  setHasHeader,
  hasHeaderCol,
  setHasHeaderCol,
  hasSummaryRow,
  setHasSummaryRow,
  summaryRowConfigs,
  save,
  getColumnLetter,
  isColNumeric,
  formatNumberValue,
  formatWholeColumn,
  setColumnType,
  applyColor,
  insertColumn,
  duplicateColumn,
  clearColumn,
  deleteColumn
}: TableColumnMenuProps) {
  const [colorMenu, setColorMenu] = useState(false);
  const [typeMenuOpen, setTypeMenuOpen] = useState(false);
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
        top: colMenu.y,
        left: colMenu.left,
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
                  applyColor('col', colMenu.index, color.name);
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
      ) : typeMenuOpen ? (
        <div className="color-menu-panel">
          <div className="color-menu-header" onClick={() => setTypeMenuOpen(false)}>
            <BackIcon size={14} style={{ marginRight: '6px' }} />
            <span>Type</span>
          </div>
          <div className="color-menu-list">
            {[
              { type: 'text', label: 'Text', icon: FileText },
              { type: 'number', label: 'Number', icon: Calculator },
              { type: 'select', label: 'Select', icon: CircleDot },
              { type: 'multi-select', label: 'Multi-select', icon: Tag },
              { type: 'date', label: 'Date', icon: Calendar },
              { type: 'checkbox', label: 'Checkbox', icon: CheckSquare },
              { type: 'url', label: 'URL', icon: Link },
              { type: 'formula', label: 'Formula', icon: Calculator }
            ].map(item => {
              const Icon = item.icon;
              return (
                <div 
                  key={item.type}
                  className="color-menu-item" 
                  onClick={() => {
                    setColumnType(colMenu.index, item.type);
                    setTypeMenuOpen(false);
                    onClose();
                  }}
                  style={{ display: 'flex', alignItems: 'center', padding: '6px 8px', cursor: 'pointer', borderRadius: '4px' }}
                >
                  <Icon size={14} style={{ marginRight: '8px', opacity: 0.7 }} />
                  <span>{item.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="table-menu-panel" style={{ width: '220px' }}>
          <div className="table-menu-search">
            <input 
              type="text" 
              placeholder="Search actions..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus
            />
          </div>

          <div className="table-menu-divider" />

          {/* Quick Format Header Bar for numeric/text */}
          {colTypes[colMenu.index] === 'number' && (
            <div style={{ padding: '6px 8px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <div style={{ fontSize: '10px', color: 'var(--text-tertiary)', fontWeight: 600 }}>Quick Format</div>
              <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                <button 
                  onClick={() => {
                    formatWholeColumn(colMenu.index, 'number');
                    onClose();
                  }}
                  style={{
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                    color: 'var(--text-primary)',
                    fontSize: '10px',
                    padding: '2px 6px',
                    cursor: 'pointer'
                  }}
                >
                  Number
                </button>
                <button 
                  onClick={() => {
                    formatWholeColumn(colMenu.index, 'usd');
                    onClose();
                  }}
                  style={{
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                    color: 'var(--text-primary)',
                    fontSize: '10px',
                    padding: '2px 6px',
                    cursor: 'pointer'
                  }}
                >
                  USD ($)
                </button>
                <button 
                  onClick={() => {
                    formatWholeColumn(colMenu.index, 'percent');
                    onClose();
                  }}
                  style={{
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                    color: 'var(--text-primary)',
                    fontSize: '10px',
                    padding: '2px 6px',
                    cursor: 'pointer'
                  }}
                >
                  Percent (%)
                </button>
              </div>
            </div>
          )}

          {/* Type Switch Button */}
          <button 
            className="table-menu-item" 
            onClick={() => setTypeMenuOpen(true)}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              background: 'none',
              border: 'none',
              outline: 'none',
              color: 'inherit',
              padding: '6px 8px',
              cursor: 'pointer',
              textAlign: 'left',
              borderRadius: '4px'
            }}
          >
            <Calculator size={14} style={{ marginRight: '8px' }} />
            <span style={{ flexGrow: 1, fontSize: '13px' }}>Type</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', opacity: 0.6 }}>
              <span style={{ fontSize: '11px', textTransform: 'capitalize' }}>{colTypes[colMenu.index] || 'text'}</span>
              <ChevronRight size={14} />
            </div>
          </button>

          <div className="table-menu-divider" style={{ borderTop: '1px solid var(--border-subtle)', margin: '4px 0' }} />

          {/* Format & Visuals rendering inside menu if formula or numeric */}
          {(colTypes[colMenu.index] === 'formula' || isColNumeric(colMenu.index) || colConfigs[colMenu.index]?.numberFormat) && (
            <>
              <div style={{ padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ fontSize: '10px', fontWeight: 'bold', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Format & Visuals</div>
                
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Number format</span>
                  <select
                    value={colConfigs[colMenu.index]?.numberFormat || 'number'}
                    onChange={(e) => {
                      const fmt = e.target.value;
                      formatWholeColumn(colMenu.index, fmt);
                    }}
                    style={{
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 'var(--radius-sm)',
                      color: 'var(--text-primary)',
                      fontSize: '11px',
                      padding: '2px 4px',
                      outline: 'none',
                      cursor: 'pointer'
                    }}
                  >
                    <option value="number">Number</option>
                    <option value="percent">Percent</option>
                    <option value="usd">US Dollar ($)</option>
                    <option value="eur">Euro (€)</option>
                    <option value="gbp">Pound (£)</option>
                  </select>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Decimal places</span>
                  <select
                    value={colConfigs[colMenu.index]?.decimalPlaces !== undefined ? colConfigs[colMenu.index].decimalPlaces : 0}
                    onChange={(e) => {
                      const dp = Number(e.target.value);
                      const nextConfigs = {
                        ...colConfigs,
                        [colMenu.index]: {
                          ...colConfigs[colMenu.index],
                          decimalPlaces: dp
                        }
                      };
                      setColConfigs(nextConfigs);
                      const nextCells = cells.map((row, r) => {
                        if (hasHeader && r === 0) return row;
                        const newRow = [...row];
                        const text = getPlainText(newRow[colMenu.index]).trim();
                        if (isNumericValue(text)) {
                          const num = parseFloat(text.replace(/[$,€£%]/g, '').replace(/,/g, ''));
                          newRow[colMenu.index] = formatNumberValue(num, colConfigs[colMenu.index]?.numberFormat || 'number', dp);
                        }
                        return newRow;
                      });
                      setCells(nextCells);
                      save(nextCells, hasHeader, hasHeaderCol, columnWidths, rowHeights, rowColors, colColors, colTypes, nextConfigs);
                    }}
                    style={{
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 'var(--radius-sm)',
                      color: 'var(--text-primary)',
                      fontSize: '11px',
                      padding: '2px 4px',
                      outline: 'none',
                      cursor: 'pointer'
                    }}
                  >
                    {[0, 1, 2, 3, 4].map(d => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Formula Bar & Autocomplete inside menu */}
              {colTypes[colMenu.index] === 'formula' && (
                <div style={{ padding: '4px 12px 10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ fontSize: '10px', fontWeight: 'bold', color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>Formula Editor</div>
                  <textarea
                    id="formula-textarea"
                    placeholder="e.g. prop(&quot;Price&quot;) * 1.2 or sum(A:B)"
                    value={colConfigs[colMenu.index]?.formula || ''}
                    onChange={(e) => {
                      const nextConfigs = {
                        ...colConfigs,
                        [colMenu.index]: {
                          ...colConfigs[colMenu.index],
                          formula: e.target.value
                        }
                      };
                      setColConfigs(nextConfigs);
                      save(cells, hasHeader, hasHeaderCol, columnWidths, rowHeights, rowColors, colColors, colTypes, nextConfigs);
                    }}
                    style={{
                      width: '100%',
                      height: '60px',
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 'var(--radius-sm)',
                      color: 'var(--text-primary)',
                      fontFamily: 'var(--font-mono)',
                      fontSize: '11px',
                      padding: '6px',
                      resize: 'none',
                      outline: 'none'
                    }}
                  />
                  <TableFormulaHelper 
                    colIndex={colMenu.index}
                    columnWidths={columnWidths}
                    cells={cells}
                    hasHeader={hasHeader}
                    colConfigs={colConfigs}
                    getColumnLetter={getColumnLetter}
                    onInsertFormula={(nextFormula) => {
                      const nextConfigs = {
                        ...colConfigs,
                        [colMenu.index]: {
                          ...colConfigs[colMenu.index],
                          formula: nextFormula
                        }
                      };
                      setColConfigs(nextConfigs);
                      save(cells, hasHeader, hasHeaderCol, columnWidths, rowHeights, rowColors, colColors, colTypes, nextConfigs);
                    }}
                  />
                </div>
              )}

              <div className="table-menu-divider" style={{ borderTop: '1px solid var(--border-subtle)', margin: '4px 0' }} />
            </>
          )}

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
              { id: 'color', label: 'Color', icon: Palette, type: 'submenu', action: () => setColorMenu(true) },
              { id: 'insert_left', label: 'Insert left', icon: ArrowLeft, action: () => { insertColumn(colMenu.index, 'left'); onClose(); } },
              { id: 'insert_right', label: 'Insert right', icon: ArrowRight, action: () => { insertColumn(colMenu.index, 'right'); onClose(); } },
              { id: 'duplicate', label: 'Duplicate', icon: Copy, shortcut: 'Ctrl+D', action: () => { duplicateColumn(colMenu.index); onClose(); } },
              { id: 'clear', label: 'Clear contents', icon: XCircle, action: () => { clearColumn(colMenu.index); onClose(); } },
              { id: 'delete', label: 'Delete', icon: Trash2, danger: true, action: () => { deleteColumn(colMenu.index); onClose(); } }
            ]).map(opt => {
              const Icon = opt.icon;
              return (
                <div 
                  key={opt.id}
                  className={`table-menu-item ${opt.danger ? 'danger' : ''}`}
                  onClick={opt.action}
                >
                  <Icon size={14} style={{ marginRight: '8px' }} />
                  <span style={{ flexGrow: 1 }}>{opt.label}</span>
                  {opt.type === 'toggle' && (
                    <div className={`table-toggle-switch ${opt.active ? 'active' : ''}`} />
                  )}
                  {opt.type === 'submenu' && (
                    <ChevronRight size={14} style={{ opacity: 0.5 }} />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
