import React, { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import { useEditorEngine } from '../../../hooks/useEditorEngine';
import { sanitize, sanitizeUrl } from '../../../utils/sanitizer';
import { Plus, Check, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Copy, Trash2, XCircle, Palette, Table, Columns, ChevronRight, ArrowLeft as BackIcon, Calculator, Download, Calendar, CheckSquare, Tag, CircleDot, Link, ExternalLink, Maximize2, MoreHorizontal } from 'lucide-react';
import { evaluateFormula } from '../../../core/formulaEngine';
import { getPlainText, createId } from '../../../utils/helpers';
import TableCell from './TableBlock/TableCell';
import SummaryCellSelector from './TableBlock/SummaryCellSelector';
import { NOTION_COLORS, SELECT_TAG_COLORS, isNumericValue } from './TableBlock/tableConstants';
import '../../../styles/tableBlock.css';

const TableColumnMenu = lazy(() => import('./TableBlock/TableColumnMenu'));
const TableRowMenu = lazy(() => import('./TableBlock/TableRowMenu'));


export default function TableBlock({ block }) {
  const props = block?.properties || {};
  // True if block uses the new schema (no legacy `columns` field)
  const isMigrated = !props.columns;

  // Guard: only initialize from props on first mount so we never overwrite
  // live local state with a stale/partial block update from the store.
  const hasInitialized = useRef(false);

  // Ref to suppress the incoming-props sync effect while we are in the middle
  // of a debounced save (avoids a round-trip overwrite of local state).
  const isPendingSave = useRef(false);

  const [cells, setCells] = useState(() => {
    if (isMigrated && Array.isArray(props.cells) && props.cells.length > 0) {
      return props.cells;
    }
    return [['', ''], ['', '']];
  });
  const [hasHeader, setHasHeader] = useState(
    isMigrated ? (props.hasHeader || false) : false
  );
  const [hasHeaderCol, setHasHeaderCol] = useState(props.hasHeaderCol || false);
  const [columnWidths, setColumnWidths] = useState(() => {
    if (isMigrated && Array.isArray(props.columnWidths) && props.columnWidths.length > 0) {
      return props.columnWidths;
    }
    return [200, 200];
  });
  const [rowHeights, setRowHeights] = useState(() => {
    if (isMigrated && Array.isArray(props.rowHeights) && props.rowHeights.length > 0) {
      return props.rowHeights;
    }
    return [32, 32];
  });
  const [rowColors, setRowColors] = useState(props.rowColors || {});
  const [colColors, setColColors] = useState(props.colColors || {});
  const [colTypes, setColTypes] = useState(props.colTypes || {});
  const [colConfigs, setColConfigs] = useState(props.colConfigs || {});
  const [typeMenuOpen, setTypeMenuOpen] = useState(false);
  const [hasSummaryRow, setHasSummaryRow] = useState(props.hasSummaryRow || false);
  const [summaryRowConfigs, setSummaryRowConfigs] = useState(props.summaryRowConfigs || {});
  const [isFitToPage, setIsFitToPage] = useState(props.isFitToPage !== undefined ? props.isFitToPage : true);
  
  const [selectMenuCell, setSelectMenuCell] = useState(null); // { row, col, x, y, width }
  const [selectSearchQuery, setSelectSearchQuery] = useState('');
  const [editingDateCell, setEditingDateCell] = useState(null); // { row, col }
  const [editingUrlCell, setEditingUrlCell] = useState(null); // { row, col }
  
  // Drag and Drop reordering states
  const [draggedItem, setDraggedItem] = useState(null); // { type: 'row' | 'col', index: number }
  const [dragOverIndex, setDragOverIndex] = useState(null); // number
  const [dragOverSide, setDragOverSide] = useState(null); // 'left' | 'right' | 'top' | 'bottom'
  
  // Keyboard navigation smart focus
  const [pendingFocus, setPendingFocus] = useState(null); // { row: number, col: number }

  // Range selection states
  const [selectionStart, setSelectionStart] = useState(null); // { row: number, col: number }
  const [selectionEnd, setSelectionEnd] = useState(null); // { row: number, col: number }
  const [isSelectingRange, setIsSelectingRange] = useState(false);

  // Formula autocomplete states
  const [formulaSearch, setFormulaSearch] = useState('');
  const [formulaHelperTab, setFormulaHelperTab] = useState('functions'); // 'functions' | 'properties'
  
  
  const [resizingCol, setResizingCol] = useState(null);
  const [resizingRow, setResizingRow] = useState(null);
  const resizerRef = useRef<{ startX?: number; startY?: number; startSize: number }>({ startX: 0, startY: 0, startSize: 0 });

  // Handle menus & selections
  const [colMenu, setColMenu] = useState(null); // { index, y, left }
  const [rowMenu, setRowMenu] = useState(null); // { index, y, left }
  const [selectedRowIndex, setSelectedRowIndex] = useState(null);
  const [selectedColIndex, setSelectedColIndex] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [colorMenu, setColorMenu] = useState(null); // 'row' | 'col'
  const [hoveredRowIndex, setHoveredRowIndex] = useState(null);
  const [hoveredColIndex, setHoveredColIndex] = useState(null);

  const tableContainerRef = useRef<HTMLDivElement | null>(null);
  const engine = useEditorEngine(block.pageId);
  
  // One-time schema migration / initialization:
  // Only runs if this is a brand-new block (never initialized) that either
  // uses the old `columns` schema OR has no cell data at all yet.
  // We NEVER reset an already-initialized block to avoid data loss.
  useEffect(() => {
    if (block._isDecrypting) return;
    if (hasInitialized.current) return;
    hasInitialized.current = true;

    const p = block?.properties || {};
    const needsMigration = !isMigrated; // old `columns`-based schema
    const needsInit = isMigrated && (
      !p.cells ||
      !Array.isArray(p.cells) ||
      p.cells.length === 0
    );

    if (needsMigration || needsInit) {
      let migratedCells: string[][] | null = null;
      let migratedHasHeader = p.hasHeader || false;
      let migratedWidths: number[] | null = null;

      if (needsMigration && Array.isArray(p.columns) && p.columns.length > 0) {
        // Safely convert legacy `columns` + optional `rows` schema into `cells` without wiping user data
        const cols = p.columns;
        const headerRow = cols.map((c: any) => (typeof c === 'string' ? c : (c?.name ?? c?.title ?? '')));
        const bodyRows: string[][] = Array.isArray(p.rows)
          ? p.rows.map((r: any) =>
              Array.isArray(r)
                ? cols.map((_: any, i: number) => (r[i] !== undefined && r[i] !== null ? String(r[i]) : ''))
                : cols.map((c: any, i: number) => {
                    const key = (c && typeof c === 'object') ? (c.id ?? c.name ?? String(i)) : String(i);
                    const val = r?.values?.[key] ?? r?.[key];
                    return val !== undefined && val !== null ? String(val) : '';
                  })
            )
          : [];
        migratedCells = [headerRow, ...(bodyRows.length > 0 ? bodyRows : [cols.map(() => '')])];
        migratedHasHeader = true;
        migratedWidths = cols.map((c: any) => (c && typeof c === 'object' && typeof c.width === 'number' ? c.width : 200));
      } else if (needsMigration && (!Array.isArray(p.cells) || p.cells.length === 0)) {
        // Legacy shape cannot be parsed safely — abort migration instead of overwriting with blank cells
        console.warn('[TableBlock] Skipping legacy migration to avoid data loss on block:', block.id);
        return;
      }

      const safeCells = migratedCells
        ? migratedCells
        : (Array.isArray(p.cells) && p.cells.length > 0 ? p.cells : [['', ''], ['', '']]);
      const safeWidths = migratedWidths
        ? migratedWidths
        : (Array.isArray(p.columnWidths) && p.columnWidths.length > 0 ? p.columnWidths : safeCells[0].map(() => 200));
      const safeHeights = (Array.isArray(p.rowHeights) && p.rowHeights.length > 0 && p.rowHeights.length === safeCells.length)
        ? p.rowHeights
        : safeCells.map(() => 32);

      engine.updateBlock(block.id, {
        properties: {
          cells: safeCells,
          hasHeader: migratedHasHeader,
          hasHeaderCol: p.hasHeaderCol || false,
          columnWidths: safeWidths,
          rowHeights: safeHeights,
          rowColors: p.rowColors || {},
          colColors: p.colColors || {},
          colTypes: p.colTypes || {},
          colConfigs: p.colConfigs || {},
          isFitToPage: p.isFitToPage !== undefined ? p.isFitToPage : true,
        }
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [block._isDecrypting]); // Run when decryption state changes

const isCellsEqual = (arr1, arr2) => {
  if (!arr1 || !arr2) return false;
  if (arr1.length !== arr2.length) return false;
  for (let i = 0; i < arr1.length; i++) {
    if (arr1[i].length !== arr2[i].length) return false;
    for (let j = 0; j < arr1[i].length; j++) {
      if (arr1[i][j] !== arr2[i][j]) return false;
    }
  }
  return true;
};

const isArraysEqual = (arr1, arr2) => {
  if (!arr1 || !arr2) return false;
  if (arr1.length !== arr2.length) return false;
  for (let i = 0; i < arr1.length; i++) {
    if (arr1[i] !== arr2[i]) return false;
  }
  return true;
};

  // Sync incoming block prop changes to local state.
  // Skip sync while we have a pending save to avoid a round-trip overwrite
  // where our own save comes back as a store update and fights local state.
  useEffect(() => {
    if (block._isDecrypting) return;
    // If there is a pending debounced save, do not sync — our local state
    // is already ahead of what the store will reflect after the save.
    if (isPendingSave.current) return;

    const p = block?.properties || {};
    if (Array.isArray(p.cells) && p.cells.length > 0) {
      setCells(prev => isCellsEqual(prev, p.cells) ? prev : p.cells);
    }
    if (Array.isArray(p.columnWidths) && p.columnWidths.length > 0) {
      setColumnWidths(prev => isArraysEqual(prev, p.columnWidths) ? prev : p.columnWidths);
    }
    if (Array.isArray(p.rowHeights) && p.rowHeights.length > 0) {
      setRowHeights(prev => isArraysEqual(prev, p.rowHeights) ? prev : p.rowHeights);
    }
    if (p.hasHeader !== undefined) setHasHeader(p.hasHeader);
    if (p.hasHeaderCol !== undefined) setHasHeaderCol(p.hasHeaderCol);
    if (p.rowColors) setRowColors(p.rowColors);
    if (p.colColors) setColColors(p.colColors);
    if (p.colTypes) setColTypes(p.colTypes);
    if (p.colConfigs) setColConfigs(p.colConfigs);
    if (p.hasSummaryRow !== undefined) setHasSummaryRow(p.hasSummaryRow);
    if (p.summaryRowConfigs) setSummaryRowConfigs(p.summaryRowConfigs);
    if (p.isFitToPage !== undefined) setIsFitToPage(p.isFitToPage);
  }, [block._isDecrypting, block.properties]);

  // Handle pending focus on cell updates
  useEffect(() => {
    if (block._isDecrypting) return;
    if (pendingFocus) {
      const { row, col } = pendingFocus;
      const timer = setTimeout(() => {
        const focused = focusCell(row, col);
        if (focused) {
          setPendingFocus(null);
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [cells, pendingFocus, block._isDecrypting]);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingUnlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSaveArgsRef = useRef<any[] | null>(null);

  const cancelDebouncedSave = () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (pendingUnlockTimerRef.current) {
      clearTimeout(pendingUnlockTimerRef.current);
      pendingUnlockTimerRef.current = null;
    }
    pendingSaveArgsRef.current = null;
    isPendingSave.current = false;
  };

  const debouncedSave = (newCells, newHeader = hasHeader, newHeaderCol = hasHeaderCol, newWidths = columnWidths, newHeights = rowHeights, newRowColors = rowColors, newColColors = colColors, newColTypes = colTypes, newColConfigs = colConfigs, newHasSummary = hasSummaryRow, newSummaryConfigs = summaryRowConfigs, newFitToPage = isFitToPage) => {
    cancelDebouncedSave();
    isPendingSave.current = true;
    const args = [newCells, newHeader, newHeaderCol, newWidths, newHeights, newRowColors, newColColors, newColTypes, newColConfigs, newHasSummary, newSummaryConfigs, newFitToPage];
    pendingSaveArgsRef.current = args;
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      pendingSaveArgsRef.current = null;
      const sanitizedCells = newCells.map(row => row.map(cell => sanitize(cell)));
      save(sanitizedCells, newHeader, newHeaderCol, newWidths, newHeights, newRowColors, newColColors, newColTypes, newColConfigs, newHasSummary, newSummaryConfigs, newFitToPage);
      // Release the pending-save lock after a short delay to let the store
      // update settle, so the sync effect can resume for external changes.
      pendingUnlockTimerRef.current = setTimeout(() => {
        pendingUnlockTimerRef.current = null;
        isPendingSave.current = false;
      }, 300);
    }, 500);
  };

  const saveRef = useRef<any>(null);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current && pendingSaveArgsRef.current && saveRef.current) {
        const [c, ...rest] = pendingSaveArgsRef.current;
        const sanitizedCells = c.map(row => row.map(cell => sanitize(cell)));
        saveRef.current(sanitizedCells, ...rest);
      }
      cancelDebouncedSave();
    };
  }, []);

  // Create refs for the latest state to avoid stale closures in save()
  const latestPropsRef = useRef({
    cells, hasHeader, hasHeaderCol, columnWidths, rowHeights, rowColors, colColors, colTypes, colConfigs, hasSummaryRow, summaryRowConfigs, isFitToPage
  });

  useEffect(() => {
    latestPropsRef.current = {
      cells, hasHeader, hasHeaderCol, columnWidths, rowHeights, rowColors, colColors, colTypes, colConfigs, hasSummaryRow, summaryRowConfigs, isFitToPage
    };
  });

  const save = (newCells, newHeader = hasHeader, newHeaderCol = hasHeaderCol, newWidths = columnWidths, newHeights = rowHeights, newRowColors = rowColors, newColColors = colColors, newColTypes = colTypes, newColConfigs = colConfigs, newHasSummary = hasSummaryRow, newSummaryConfigs = summaryRowConfigs, newFitToPage = isFitToPage) => {
    cancelDebouncedSave();
    
    // Use provided arguments if they differ from the default (stale) closure,
    // otherwise fall back to the absolute latest state from the ref.
    const latest = latestPropsRef.current;
    
    engine.updateBlock(block.id, { 
      properties: { 
        cells: newCells !== cells ? newCells : latest.cells,
        hasHeader: newHeader !== hasHeader ? newHeader : latest.hasHeader,
        hasHeaderCol: newHeaderCol !== hasHeaderCol ? newHeaderCol : latest.hasHeaderCol,
        columnWidths: newWidths !== columnWidths ? newWidths : latest.columnWidths,
        rowHeights: newHeights !== rowHeights ? newHeights : latest.rowHeights,
        rowColors: newRowColors !== rowColors ? newRowColors : latest.rowColors,
        colColors: newColColors !== colColors ? newColColors : latest.colColors,
        colTypes: newColTypes !== colTypes ? newColTypes : latest.colTypes,
        colConfigs: newColConfigs !== colConfigs ? newColConfigs : latest.colConfigs,
        hasSummaryRow: newHasSummary !== hasSummaryRow ? newHasSummary : latest.hasSummaryRow,
        summaryRowConfigs: newSummaryConfigs !== summaryRowConfigs ? newSummaryConfigs : latest.summaryRowConfigs,
        isFitToPage: newFitToPage !== isFitToPage ? newFitToPage : latest.isFitToPage
      } 
    });
  };

  saveRef.current = save;

  const closeMenu = () => {
    setColMenu(null);
    setRowMenu(null);
    setSelectedRowIndex(null);
    setSelectedColIndex(null);
    setSearchQuery('');
    setColorMenu(null);
    setTypeMenuOpen(false);
  };

  const handleCellInput = (rowIndex, colIndex, html) => {
    const newCells = [...cells];
    newCells[rowIndex] = [...newCells[rowIndex]];
    newCells[rowIndex][colIndex] = html;
    setCells(newCells);
    debouncedSave(newCells);
  };

  const handleCellBlur = (rowIndex, colIndex, html) => {
    cancelDebouncedSave();
    const sanitized = sanitize(html);
    const newCells = [...cells];
    newCells[rowIndex] = [...newCells[rowIndex]];
    
    // Auto-format cell value if numberFormat is configured for this column
    let val = sanitized;
    const config = colConfigs[colIndex] || {};
    if (config.numberFormat) {
      const text = getPlainText(sanitized).trim();
      if (isNumericValue(text)) {
        const num = parseFloat(text.replace(/[$,€£%]/g, '').replace(/,/g, ''));
        val = formatNumberValue(num, config.numberFormat, config.decimalPlaces !== undefined ? config.decimalPlaces : 0);
      }
    }
    
    newCells[rowIndex][colIndex] = val;
    setCells(newCells);
    save(newCells);
  };

  const addRow = (index = cells.length) => {
    const newCells = [...cells];
    newCells.splice(index, 0, new Array(cells[0].length).fill(''));
    const newHeights = [...rowHeights];
    newHeights.splice(index, 0, 32);
    setCells(newCells);
    setRowHeights(newHeights);
    save(newCells, hasHeader, hasHeaderCol, columnWidths, newHeights);
  };

  const addColumn = () => {
    const newCells = cells.map(row => [...row, '']);
    const newWidths = [...columnWidths, 200];
    setCells(newCells);
    setColumnWidths(newWidths);
    save(newCells, hasHeader, hasHeaderCol, newWidths);
  };

  const insertColumn = (index, side) => {
    const targetIdx = side === 'left' ? index : index + 1;
    const newCells = cells.map(row => {
      const nextRow = [...row];
      nextRow.splice(targetIdx, 0, '');
      return nextRow;
    });
    const newWidths = [...columnWidths];
    newWidths.splice(targetIdx, 0, 200);

    const newColColors = {};
    Object.entries(colColors).forEach(([key, color]) => {
      const k = parseInt(key, 10);
      if (k >= targetIdx) {
        newColColors[k + 1] = color;
      } else {
        newColColors[k] = color;
      }
    });

    const newColTypes = {};
    Object.entries(colTypes).forEach(([key, val]) => {
      const k = parseInt(key, 10);
      if (k >= targetIdx) {
        newColTypes[k + 1] = val;
      } else {
        newColTypes[k] = val;
      }
    });

    const newColConfigs = {};
    Object.entries(colConfigs).forEach(([key, val]) => {
      const k = parseInt(key, 10);
      if (k >= targetIdx) {
        newColConfigs[k + 1] = val;
      } else {
        newColConfigs[k] = val;
      }
    });

    setCells(newCells);
    setColumnWidths(newWidths);
    setColColors(newColColors);
    setColTypes(newColTypes);
    setColConfigs(newColConfigs);
    save(newCells, hasHeader, hasHeaderCol, newWidths, rowHeights, rowColors, newColColors, newColTypes, newColConfigs);
  };

  const clearColumn = (index) => {
    const newCells = cells.map(row => {
      const nextRow = [...row];
      nextRow[index] = '';
      return nextRow;
    });
    setCells(newCells);
    save(newCells);
  };

  const deleteColumn = (index) => {
    if (columnWidths.length <= 1) return;
    const newCells = cells.map(row => row.filter((_, i) => i !== index));
    const newWidths = columnWidths.filter((_, i) => i !== index);

    const newColColors = {};
    Object.entries(colColors).forEach(([key, color]) => {
      const k = parseInt(key, 10);
      if (k > index) {
        newColColors[k - 1] = color;
      } else if (k < index) {
        newColColors[k] = color;
      }
    });

    const newColTypes = {};
    Object.entries(colTypes).forEach(([key, val]) => {
      const k = parseInt(key, 10);
      if (k > index) {
        newColTypes[k - 1] = val;
      } else if (k < index) {
        newColTypes[k] = val;
      }
    });

    const newColConfigs = {};
    Object.entries(colConfigs).forEach(([key, val]) => {
      const k = parseInt(key, 10);
      if (k > index) {
        newColConfigs[k - 1] = val;
      } else if (k < index) {
        newColConfigs[k] = val;
      }
    });

    setCells(newCells);
    setColumnWidths(newWidths);
    setColColors(newColColors);
    setColTypes(newColTypes);
    setColConfigs(newColConfigs);
    save(newCells, hasHeader, hasHeaderCol, newWidths, rowHeights, rowColors, newColColors, newColTypes, newColConfigs);
  };

  const insertRow = (index, position) => {
    const targetIdx = position === 'above' ? index : index + 1;
    const newCells = [...cells];
    newCells.splice(targetIdx, 0, new Array(cells[0].length).fill(''));
    const newHeights = [...rowHeights];
    newHeights.splice(targetIdx, 0, 32);

    const newRowColors = {};
    Object.entries(rowColors).forEach(([key, color]) => {
      const k = parseInt(key, 10);
      if (k >= targetIdx) {
        newRowColors[k + 1] = color;
      } else {
        newRowColors[k] = color;
      }
    });

    setCells(newCells);
    setRowHeights(newHeights);
    setRowColors(newRowColors);
    save(newCells, hasHeader, hasHeaderCol, columnWidths, newHeights, newRowColors, colColors);
  };

  const clearRow = (index) => {
    const newCells = [...cells];
    newCells[index] = new Array(cells[0].length).fill('');
    setCells(newCells);
    save(newCells);
  };

  const deleteRow = (index) => {
    if (cells.length <= 1) return;
    const newCells = cells.filter((_, i) => i !== index);
    const newHeights = rowHeights.filter((_, i) => i !== index);

    const newRowColors = {};
    Object.entries(rowColors).forEach(([key, color]) => {
      const k = parseInt(key, 10);
      if (k > index) {
        newRowColors[k - 1] = color;
      } else if (k < index) {
        newRowColors[k] = color;
      }
    });

    setCells(newCells);
    setRowHeights(newHeights);
    setRowColors(newRowColors);
    save(newCells, hasHeader, hasHeaderCol, columnWidths, newHeights, newRowColors, colColors);
  };

  const duplicateRow = (index) => {
    const newCells = [...cells];
    const copiedRow = [...cells[index]];
    newCells.splice(index + 1, 0, copiedRow);

    const newHeights = [...rowHeights];
    const copiedHeight = rowHeights[index] || 32;
    newHeights.splice(index + 1, 0, copiedHeight);

    const newRowColors = {};
    Object.entries(rowColors).forEach(([key, color]) => {
      const k = parseInt(key, 10);
      if (k > index) {
        newRowColors[k + 1] = color;
      } else {
        newRowColors[k] = color;
      }
    });
    if (rowColors[index]) {
      newRowColors[index + 1] = rowColors[index];
    }

    setCells(newCells);
    setRowHeights(newHeights);
    setRowColors(newRowColors);
    save(newCells, hasHeader, hasHeaderCol, columnWidths, newHeights, newRowColors, colColors);
  };

  const duplicateColumn = (index) => {
    const newCells = cells.map(row => {
      const nextRow = [...row];
      nextRow.splice(index + 1, 0, row[index]);
      return nextRow;
    });

    const newWidths = [...columnWidths];
    const copiedWidth = columnWidths[index] || 200;
    newWidths.splice(index + 1, 0, copiedWidth);

    const newColColors = {};
    Object.entries(colColors).forEach(([key, color]) => {
      const k = parseInt(key, 10);
      if (k > index) {
        newColColors[k + 1] = color;
      } else {
        newColColors[k] = color;
      }
    });
    if (colColors[index]) {
      newColColors[index + 1] = colColors[index];
    }

    const newColTypes = {};
    Object.entries(colTypes).forEach(([key, val]) => {
      const k = parseInt(key, 10);
      if (k > index) {
        newColTypes[k + 1] = val;
      } else {
        newColTypes[k] = val;
      }
    });
    if (colTypes[index]) {
      newColTypes[index + 1] = colTypes[index];
    }

    const newColConfigs = {};
    Object.entries(colConfigs).forEach(([key, val]) => {
      const k = parseInt(key, 10);
      if (k > index) {
        newColConfigs[k + 1] = val;
      } else {
        newColConfigs[k] = val;
      }
    });
    if (colConfigs[index]) {
      newColConfigs[index + 1] = JSON.parse(JSON.stringify(colConfigs[index]));
    }

    setCells(newCells);
    setColumnWidths(newWidths);
    setColColors(newColColors);
    setColTypes(newColTypes);
    setColConfigs(newColConfigs);
    save(newCells, hasHeader, hasHeaderCol, newWidths, rowHeights, rowColors, newColColors, newColTypes, newColConfigs);
  };

  const applyColor = (type, index, colorName) => {
    if (type === 'row') {
      const newRowColors = { ...rowColors, [index]: colorName };
      setRowColors(newRowColors);
      save(cells, hasHeader, hasHeaderCol, columnWidths, rowHeights, newRowColors, colColors);
    } else {
      const newColColors = { ...colColors, [index]: colorName };
      setColColors(newColColors);
      save(cells, hasHeader, hasHeaderCol, columnWidths, rowHeights, rowColors, newColColors);
    }
    closeMenu();
  };

  // --- Advanced Range Selection & Copy-Paste ---

  const handleCellMouseDown = (e, r, c) => {
    if (e.button !== 0) return;
    
    const isEditMode = document.activeElement && document.activeElement.getAttribute('contenteditable') === 'true';
    const clickedActive = document.activeElement === e.target;
    
    if (isEditMode && clickedActive) {
      return;
    }
    
    closeMenu();
    
    setSelectionStart({ row: r, col: c });
    setSelectionEnd({ row: r, col: c });
    setIsSelectingRange(true);
  };

  const handleCellMouseEnterRange = (e, r, c) => {
    if (!isSelectingRange || !selectionStart) return;
    setSelectionEnd({ row: r, col: c });
  };

  const handleGlobalMouseUp = useCallback(() => {
    setIsSelectingRange(false);
  }, []);

  useEffect(() => {
    window.addEventListener('mouseup', handleGlobalMouseUp);
    return () => {
      window.removeEventListener('mouseup', handleGlobalMouseUp);
    };
  }, [handleGlobalMouseUp]);

  const clearSelection = useCallback(() => {
    setSelectionStart(null);
    setSelectionEnd(null);
  }, []);

  const isCellInRange = (r, c) => {
    if (!selectionStart || !selectionEnd) return false;
    const minR = Math.min(selectionStart.row, selectionEnd.row);
    const maxR = Math.max(selectionStart.row, selectionEnd.row);
    const minC = Math.min(selectionStart.col, selectionEnd.col);
    const maxC = Math.max(selectionStart.col, selectionEnd.col);
    return r >= minR && r <= maxR && c >= minC && c <= maxC;
  };

  const getRangeBorderClass = (r, c) => {
    if (!selectionStart || !selectionEnd) return '';
    const minR = Math.min(selectionStart.row, selectionEnd.row);
    const maxR = Math.max(selectionStart.row, selectionEnd.row);
    const minC = Math.min(selectionStart.col, selectionEnd.col);
    const maxC = Math.max(selectionStart.col, selectionEnd.col);

    if (r < minR || r > maxR || c < minC || c > maxC) return '';

    const classes = [];
    if (r === minR) classes.push('range-selected-top');
    if (r === maxR) classes.push('range-selected-bottom');
    if (c === minC) classes.push('range-selected-left');
    if (c === maxC) classes.push('range-selected-right');
    return classes.join(' ');
  };

  const handleTableKeyDown = useCallback((e) => {
    if (!selectionStart || !selectionEnd) return;
    
    const active = document.activeElement;
    if (!active || !tableContainerRef.current || !tableContainerRef.current.contains(active)) {
      return;
    }
    const isEditing = active && (
      active.getAttribute('contenteditable') === 'true' ||
      active.tagName === 'INPUT' ||
      active.tagName === 'TEXTAREA'
    );
    if (isEditing) return;

    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      
      const minR = Math.min(selectionStart.row, selectionEnd.row);
      const maxR = Math.max(selectionStart.row, selectionEnd.row);
      const minC = Math.min(selectionStart.col, selectionEnd.col);
      const maxC = Math.max(selectionStart.col, selectionEnd.col);

      const newCells = cells.map((row, r) => {
        if (r >= minR && r <= maxR) {
          return row.map((cell, c) => {
            if (c >= minC && c <= maxC) {
              return '';
            }
            return cell;
          });
        }
        return row;
      });
      setCells(newCells);
      save(newCells);
    } else if (e.key === 'Escape') {
      clearSelection();
    }
  }, [selectionStart, selectionEnd, cells]);

  useEffect(() => {
    window.addEventListener('keydown', handleTableKeyDown);
    return () => {
      window.removeEventListener('keydown', handleTableKeyDown);
    };
  }, [handleTableKeyDown]);

  const handleRangeCopy = useCallback((e) => {
    if (!selectionStart || !selectionEnd) return;
    const active = document.activeElement;
    if (!active || !tableContainerRef.current || !tableContainerRef.current.contains(active)) {
      return;
    }
    const isEditing = active && (
      active.getAttribute('contenteditable') === 'true' ||
      active.tagName === 'INPUT' ||
      active.tagName === 'TEXTAREA'
    );
    if (isEditing) return;

    e.preventDefault();

    const minR = Math.min(selectionStart.row, selectionEnd.row);
    const maxR = Math.max(selectionStart.row, selectionEnd.row);
    const minC = Math.min(selectionStart.col, selectionEnd.col);
    const maxC = Math.max(selectionStart.col, selectionEnd.col);

    const rowsText = [];
    for (let r = minR; r <= maxR; r++) {
      const colText = [];
      for (let c = minC; c <= maxC; c++) {
        colText.push(getPlainText(cells[r]?.[c] || ''));
      }
      rowsText.push(colText.join('\t'));
    }
    const clipboardText = rowsText.join('\n');
    e.clipboardData.setData('text/plain', clipboardText);
  }, [selectionStart, selectionEnd, cells]);

  useEffect(() => {
    const handleCopy = (e) => handleRangeCopy(e);
    window.addEventListener('copy', handleCopy);
    return () => {
      window.removeEventListener('copy', handleCopy);
    };
  }, [handleRangeCopy]);

  const parseClipboardTable = (text) => {
    const lines = text.split(/\r?\n/);
    if (lines.length === 0 || (lines.length === 1 && lines[0].trim() === '')) {
      return null;
    }

    const isMarkdown = lines.some(line => line.includes('|')) && 
                       lines.some(line => /^[|:\s-]+$/.test(line.replace(/[^|:\s-]/g, '')) && line.includes('-'));

    if (isMarkdown) {
      const parsedRows = [];
      lines.forEach(line => {
        const trimmed = line.trim();
        if (trimmed === '') return;
        if (/^[|:\s-]+$/.test(trimmed.replace(/[^|:\s-]/g, '')) && trimmed.includes('-')) {
          return;
        }
        let cellsInRow = trimmed.split('|').map(c => c.trim());
        if (trimmed.startsWith('|')) {
          cellsInRow.shift();
        }
        if (trimmed.endsWith('|')) {
          cellsInRow.pop();
        }
        parsedRows.push(cellsInRow);
      });
      return parsedRows;
    }

    const isTSV = lines.some(line => line.includes('\t'));
    if (isTSV) {
      return lines.map(line => line.split('\t'));
    }

    // Only parse CSV when pasting multiple lines with consistent comma columns
    // (avoid splitting plain single-line prose like "Hello, world" across two cells)
    if (lines.length > 1) {
      const nonEmpty = lines.filter(l => l.trim().length > 0);
      const commaCounts = nonEmpty.map(l => (l.match(/,/g) || []).length);
      if (nonEmpty.length > 1 && commaCounts[0] > 0 && commaCounts.every(c => c === commaCounts[0])) {
        return nonEmpty.map(line => line.split(','));
      }
    }

    return null;
  };

  const handleCellPaste = (e, rowIndex, colIndex) => {
    const text = e.clipboardData.getData('text/plain');
    if (!text) return;

    const parsedGrid = parseClipboardTable(text);
    if (!parsedGrid || parsedGrid.length === 0) return;

    const isMultiCellPaste = parsedGrid.length > 1 || parsedGrid[0].length > 1;
    if (isMultiCellPaste) {
      e.preventDefault();
      
      const parsedRows = parsedGrid.length;
      const parsedCols = Math.max(...parsedGrid.map(r => r.length));

      let newCells = cells.map(row => [...row]);
      let newWidths = [...columnWidths];
      let newHeights = [...rowHeights];

      const targetRowCount = rowIndex + parsedRows;
      const targetColCount = colIndex + parsedCols;

      if (targetRowCount > newCells.length) {
        const rowsToAdd = targetRowCount - newCells.length;
        for (let i = 0; i < rowsToAdd; i++) {
          newCells.push(new Array(newCells[0].length).fill(''));
           newHeights.push(32);
        }
      }

      if (targetColCount > newCells[0].length) {
        const colsToAdd = targetColCount - newCells[0].length;
        newCells = newCells.map(row => [...row, ...new Array(colsToAdd).fill('')]);
        for (let i = 0; i < colsToAdd; i++) {
          newWidths.push(200);
        }
      }

      for (let r = 0; r < parsedRows; r++) {
        for (let c = 0; c < parsedGrid[r].length; c++) {
          newCells[rowIndex + r][colIndex + c] = sanitize(parsedGrid[r][c]);
        }
      }

      setCells(newCells);
      setColumnWidths(newWidths);
      setRowHeights(newHeights);
      save(newCells, hasHeader, hasHeaderCol, newWidths, newHeights);
    }
  };

  const exportToCSV = () => {
    const csvContent = [];
    cells.forEach(row => {
      const rowCleaned = row.map(cell => {
        const plainText = getPlainText(cell).replace(/"/g, '""');
        return `"${plainText}"`;
      });
      csvContent.push(rowCleaned.join(','));
    });
    
    const blob = new Blob([csvContent.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `table_${block.id}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    closeMenu();
  };

  const convertToDatabase = async () => {
    const colCount = cells[0]?.length || 0;
    const schema = columnWidths.map((width, colIdx) => {
      let headerText = '';
      if (hasHeader && cells[0]?.[colIdx]) {
        headerText = getPlainText(cells[0][colIdx]).trim();
      }
      const propId = `prop_${colIdx}_${createId()}`;
      return {
        id: propId,
        name: headerText || `Column ${colIdx + 1}`,
        type: colTypes[colIdx] || 'text',
        width: width || 200,
        config: colConfigs[colIdx] || {}
      };
    });

    const startIdx = hasHeader ? 1 : 0;
    const rows = [];
    const cellsToInsert = [];
    const blockId = block.id;

    for (let rIdx = startIdx; rIdx < cells.length; rIdx++) {
      const rowId = `row_${rIdx}_${createId()}`;
      const values = {};

      schema.forEach((prop, colIdx) => {
        const cellVal = cells[rIdx][colIdx] || '';
        values[prop.id] = cellVal;

        cellsToInsert.push({
          id: `${rowId}_${prop.id}`,
          rowId,
          blockId,
          propertyId: prop.id,
          value: cellVal,
          createdAt: Date.now(),
          updatedAt: Date.now()
        });
      });

      rows.push({
        id: rowId,
        blockId,
        values,
        createdAt: Date.now(),
        updatedAt: Date.now()
      });
    }

    const { db } = await import('../../../db/database');
    const { useSecurityStore } = await import('../../../stores/securityStore');
    const { SecurityService } = await import('../../../utils/securityService');

    const key = useSecurityStore.getState().derivedKey;
    const encryptedCells = await Promise.all(
      cellsToInsert.map(async (cellObj) => {
        const dbCell = { ...cellObj };
        if (key && dbCell.value !== undefined) {
          dbCell.value = await SecurityService.encrypt(JSON.stringify(dbCell.value), key);
          dbCell._isEncrypted = true;
        }
        return dbCell;
      })
    );

    const rowsForDexie = rows.map(r => {
      const rowCopy = { ...r };
      delete rowCopy.values;
      return rowCopy;
    });

    await db.transaction('rw', [db.database_rows, db.database_cells], async () => {
      await db.database_rows.bulkPut(rowsForDexie);
      await db.database_cells.bulkPut(encryptedCells);
    });

    engine.updateBlock(block.id, {
      type: 'database',
      properties: {
        schema,
        rows
      }
    });

    closeMenu();
  };

  // --- Reordering, Keyboard Navigation & Drag-and-Drop ---

  const reorderArray = (arr, fromIndex, toIndex) => {
    const nextArr = [...arr];
    const [moved] = nextArr.splice(fromIndex, 1);
    nextArr.splice(toIndex, 0, moved);
    return nextArr;
  };

  const reorderObjectKeys = (obj, fromIndex, toIndex, totalCount) => {
    const nextObj = {};
    const indexMap = [];
    for (let i = 0; i < totalCount; i++) {
      indexMap.push(i);
    }
    const reorderedMap = reorderArray(indexMap, fromIndex, toIndex);
    reorderedMap.forEach((oldIndex, newIndex) => {
      if (obj[oldIndex] !== undefined) {
        nextObj[newIndex] = obj[oldIndex];
      }
    });
    return nextObj;
  };

  const reorderColumns = (fromIdx, toIdx) => {
    if (fromIdx === toIdx) return;
    const colCount = columnWidths.length;
    if (fromIdx < 0 || fromIdx >= colCount || toIdx < 0 || toIdx >= colCount) return;

    const newCells = cells.map(row => reorderArray(row, fromIdx, toIdx));
    const newWidths = reorderArray(columnWidths, fromIdx, toIdx);
    const newColColors = reorderObjectKeys(colColors, fromIdx, toIdx, colCount);
    const newColTypes = reorderObjectKeys(colTypes, fromIdx, toIdx, colCount);
    const newColConfigs = reorderObjectKeys(colConfigs, fromIdx, toIdx, colCount);
    const newSummaryRowConfigs = reorderObjectKeys(summaryRowConfigs, fromIdx, toIdx, colCount);

    setCells(newCells);
    setColumnWidths(newWidths);
    setColColors(newColColors);
    setColTypes(newColTypes);
    setColConfigs(newColConfigs);
    setSummaryRowConfigs(newSummaryRowConfigs);

    save(newCells, hasHeader, hasHeaderCol, newWidths, rowHeights, rowColors, newColColors, newColTypes, newColConfigs, hasSummaryRow, newSummaryRowConfigs);
  };

  const reorderRows = (fromIdx, toIdx) => {
    if (fromIdx === toIdx) return;
    const rowCount = cells.length;
    if (fromIdx < 0 || fromIdx >= rowCount || toIdx < 0 || toIdx >= rowCount) return;

    const newCells = reorderArray(cells, fromIdx, toIdx);
    const newHeights = reorderArray(rowHeights, fromIdx, toIdx);
    const newRowColors = reorderObjectKeys(rowColors, fromIdx, toIdx, rowCount);

    setCells(newCells);
    setRowHeights(newHeights);
    setRowColors(newRowColors);

    save(newCells, hasHeader, hasHeaderCol, columnWidths, newHeights, newRowColors, colColors, colTypes, colConfigs, hasSummaryRow, summaryRowConfigs);
  };

  const placeCaretAtEnd = (el) => {
    el.focus();
    if (typeof window.getSelection !== "undefined" && typeof document.createRange !== "undefined") {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
  };

  const focusCell = (r, c) => {
    const colCount = cells[0].length;
    const rowCount = cells.length;
    if (r >= 0 && r < rowCount && c >= 0 && c < colCount) {
      if (colTypes[c] === 'formula') return false;
      const root = tableContainerRef.current || document;
      const el = root.querySelector(`.table-cell-editable[data-row="${r}"][data-col="${c}"]`);
      if (el) {
        placeCaretAtEnd(el);
        return true;
      }
    }
    return false;
  };

  const focusNextCell = (startRow, startCol, direction = 'forward') => {
    const colCount = cells[0].length;
    const rowCount = cells.length;
    const root = tableContainerRef.current || document;
    
    let currRow = startRow;
    let currCol = startCol;
    
    while (currRow >= 0 && currRow < rowCount) {
      if (direction === 'forward') {
        if (colTypes[currCol] !== 'formula' || (currRow === 0 && hasHeader)) {
          const el = root.querySelector(`.table-cell-editable[data-row="${currRow}"][data-col="${currCol}"]`);
          if (el) {
            placeCaretAtEnd(el);
            return true;
          }
        }
        currCol++;
        if (currCol >= colCount) {
          currCol = 0;
          currRow++;
        }
      } else {
        if (colTypes[currCol] !== 'formula' || (currRow === 0 && hasHeader)) {
          const el = root.querySelector(`.table-cell-editable[data-row="${currRow}"][data-col="${currCol}"]`);
          if (el) {
            placeCaretAtEnd(el);
            return true;
          }
        }
        currCol--;
        if (currCol < 0) {
          currCol = colCount - 1;
          currRow--;
        }
      }
    }
    
    if (direction === 'forward' && currRow >= rowCount) {
      setPendingFocus({ row: rowCount, col: 0 });
      addRow(rowCount);
      return true;
    }
    
    return false;
  };

  const handleCellKeyDown = (e, rowIndex, colIndex) => {
    const colCount = cells[0].length;
    const rowCount = cells.length;

    if (e.key === 'Tab') {
      e.preventDefault();
      const isShift = e.shiftKey;
      
      let nextCol = colIndex;
      let nextRow = rowIndex;
      
      if (isShift) {
        nextCol--;
        if (nextCol < 0) {
          nextCol = colCount - 1;
          nextRow--;
        }
        focusNextCell(nextRow, nextCol, 'backward');
      } else {
        nextCol++;
        if (nextCol >= colCount) {
          nextCol = 0;
          nextRow++;
        }
        focusNextCell(nextRow, nextCol, 'forward');
      }
    } else if (e.key === 'ArrowDown') {
      if (rowIndex < rowCount - 1) {
        e.preventDefault();
        focusNextCell(rowIndex + 1, colIndex, 'forward');
      }
    } else if (e.key === 'ArrowUp') {
      if (rowIndex > 0) {
        e.preventDefault();
        focusNextCell(rowIndex - 1, colIndex, 'backward');
      }
    }
  };

  // Drag-and-drop column/row reordering handlers
  const handleDragStartCol = (e, index) => {
    setDraggedItem({ type: 'col', index });
    e.dataTransfer.setData('text/plain', `col:${index}`);
    e.dataTransfer.effectAllowed = 'move';
    
    const img = new Image();
    img.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    e.dataTransfer.setDragImage(img, 0, 0);
  };

  const handleDragStartRow = (e, index) => {
    setDraggedItem({ type: 'row', index });
    e.dataTransfer.setData('text/plain', `row:${index}`);
    e.dataTransfer.effectAllowed = 'move';
    
    const img = new Image();
    img.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    e.dataTransfer.setDragImage(img, 0, 0);
  };

  const handleDragOverCell = (e, rowIndex, colIndex) => {
    if (!draggedItem) return;
    e.preventDefault();

    const rect = e.currentTarget.getBoundingClientRect();
    if (draggedItem.type === 'col') {
      const mouseX = e.clientX - rect.left;
      const side = mouseX < rect.width / 2 ? 'left' : 'right';
      setDragOverIndex(colIndex);
      setDragOverSide(side);
    } else if (draggedItem.type === 'row') {
      const mouseY = e.clientY - rect.top;
      const side = mouseY < rect.height / 2 ? 'top' : 'bottom';
      setDragOverIndex(rowIndex);
      setDragOverSide(side);
    }
  };

  const handleDragLeaveCell = () => {
    setDragOverIndex(null);
    setDragOverSide(null);
  };

  const handleDropCell = (e, rowIndex, colIndex) => {
    if (!draggedItem) return;
    e.preventDefault();

    const fromIdx = draggedItem.index;
    if (draggedItem.type === 'col') {
      let toIdx = colIndex;
      if (dragOverSide === 'right' && fromIdx > toIdx) {
        toIdx += 1;
      } else if (dragOverSide === 'left' && fromIdx < toIdx) {
        toIdx -= 1;
      }
      reorderColumns(fromIdx, toIdx);
    } else if (draggedItem.type === 'row') {
      let toIdx = rowIndex;
      if (dragOverSide === 'bottom' && fromIdx > toIdx) {
        toIdx += 1;
      } else if (dragOverSide === 'top' && fromIdx < toIdx) {
        toIdx -= 1;
      }
      reorderRows(fromIdx, toIdx);
    }

    handleDragEnd();
  };

  const handleDragEnd = () => {
    setDraggedItem(null);
    setDragOverIndex(null);
    setDragOverSide(null);
  };


  const setColumnType = (colIndex, newType) => {
    const nextColTypes = { ...colTypes, [colIndex]: newType };
    let nextColConfigs = { ...colConfigs };
    let nextCells = [...cells];

    if (newType === 'formula') {
      nextColConfigs[colIndex] = {
        formula: '',
        numberFormat: 'number',
        decimalPlaces: 0,
        showAs: 'number',
        progressColor: 'blue'
      };
    } else if (newType === 'select' || newType === 'multi-select' || newType === 'status') {
      nextColConfigs[colIndex] = {
        options: colConfigs[colIndex]?.options || []
      };
    } else if (newType === 'checkbox') {
      nextColConfigs[colIndex] = {};
      nextCells = cells.map((row, rIdx) => {
        if (hasHeader && rIdx === 0) return row;
        const newRow = [...row];
        const val = getPlainText(newRow[colIndex]).trim().toLowerCase();
        if (val === 'true' || val === 'checked' || val === 'yes' || val === '1') {
          newRow[colIndex] = 'true';
        } else {
          newRow[colIndex] = 'false';
        }
        return newRow;
      });
      setCells(nextCells);
    } else if (newType === 'date' || newType === 'url') {
      nextColConfigs[colIndex] = {};
    } else {
      delete nextColConfigs[colIndex];
    }
    setColTypes(nextColTypes);
    setColConfigs(nextColConfigs);
    save(nextCells, hasHeader, hasHeaderCol, columnWidths, rowHeights, rowColors, colColors, nextColTypes, nextColConfigs);
    setTypeMenuOpen(false);
  };

  const getColumnLetter = (index) => {
    let letter = '';
    let temp = index;
    while (temp >= 0) {
      letter = String.fromCharCode((temp % 26) + 65) + letter;
      temp = Math.floor(temp / 26) - 1;
    }
    return letter;
  };

  const isNumericValue = (str) => {
    if (str === undefined || str === null) return false;
    const clean = getPlainText(str).trim();
    if (clean === '') return false;
    const numericClean = clean.replace(/[$,€£%]/g, '').replace(/,/g, '').trim();
    return !isNaN(parseFloat(numericClean)) && isFinite(Number(numericClean));
  };

  const isColNumeric = (colIndex) => {
    if (colTypes[colIndex] === 'formula') return true;
    const startIndex = hasHeader ? 1 : 0;
    let numericCount = 0;
    let totalCount = 0;
    for (let r = startIndex; r < cells.length; r++) {
      const cellVal = cells[r]?.[colIndex];
      if (cellVal !== undefined && cellVal !== null) {
        const text = getPlainText(cellVal).trim();
        if (text !== '') {
          totalCount++;
          if (isNumericValue(text)) {
            numericCount++;
          }
        }
      }
    }
    return totalCount > 0 && (numericCount / totalCount) >= 0.5;
  };

  const formatNumberValue = (val, format, decimalPlaces = 2) => {
    const num = parseFloat(String(val).replace(/[$,€£%]/g, '').replace(/,/g, ''));
    if (isNaN(num)) return val;
    const fixed = num.toFixed(decimalPlaces);
    switch (format) {
      case 'percent':
        return `${fixed}%`;
      case 'usd':
        return `$${fixed.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
      case 'eur':
        return `€${fixed.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
      case 'gbp':
        return `£${fixed.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
      case 'number':
      default:
        return fixed.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    }
  };

  const formatWholeColumn = (colIndex, format) => {
    const decimals = colConfigs[colIndex]?.decimalPlaces !== undefined ? colConfigs[colIndex].decimalPlaces : 0;
    const nextCells = cells.map((row, r) => {
      if (hasHeader && r === 0) return row;
      const newRow = [...row];
      const text = getPlainText(newRow[colIndex]).trim();
      if (isNumericValue(text)) {
        const num = parseFloat(text.replace(/[$,€£%]/g, '').replace(/,/g, ''));
        newRow[colIndex] = formatNumberValue(num, format, decimals);
      }
      return newRow;
    });
    const nextConfigs = {
      ...colConfigs,
      [colIndex]: {
        ...colConfigs[colIndex],
        numberFormat: format
      }
    };
    setCells(nextCells);
    setColConfigs(nextConfigs);
    save(nextCells, hasHeader, hasHeaderCol, columnWidths, rowHeights, rowColors, colColors, colTypes, nextConfigs);
  };

  const calculateSummaryValue = (colIndex, config) => {
    if (config === 'none') return '';
    const startIndex = hasHeader ? 1 : 0;
    const values = [];
    for (let r = startIndex; r < cells.length; r++) {
      let val = '';
      if (colTypes[colIndex] === 'formula') {
        const rowObj = {
          id: String(r),
          values: {},
          cells,
          colTypes,
          colConfigs,
          hasHeader
        };
        cells[r].forEach((v, c) => {
          rowObj.values[String(c)] = v;
        });

        const mockSchema = [];
        columnWidths.forEach((_, c) => {
          const letter = getColumnLetter(c);
          const headerText = (hasHeader && cells[0]?.[c]) ? getPlainText(cells[0][c]).trim() : '';
          const colType = colTypes[c] || 'text';
          const colConfig = colConfigs[c] || {};
          
          mockSchema.push({
            id: String(c),
            name: headerText || letter,
            type: colType,
            config: colConfig
          });

          if (headerText && headerText.toLowerCase() !== letter.toLowerCase()) {
            mockSchema.push({
              id: String(c),
              name: letter,
              type: colType,
              config: colConfig
            });
          }
        });

        const currentProperty = mockSchema.find(p => p.id === String(colIndex));
        val = resolveTableValue(rowObj, currentProperty, mockSchema);
      } else {
        val = getPlainText(cells[r]?.[colIndex] || '').trim();
      }
      values.push(val);
    }
    
    if (config === 'count') {
      const nonEmpty = values.filter(v => v !== undefined && v !== null && String(v).trim() !== '');
      return nonEmpty.length;
    }
    
    const numbers = values
      .map(v => {
        if (v === undefined || v === null || String(v).trim() === '') return NaN;
        const clean = String(v).replace(/[$,€£%]/g, '').replace(/,/g, '').trim();
        return parseFloat(clean);
      })
      .filter(n => !isNaN(n));
      
    if (numbers.length === 0) {
      if (config === 'sum' || config === 'avg') return 0;
      return '-';
    }
    
    let result = 0;
    switch (config) {
      case 'sum':
        result = numbers.reduce((a, b) => a + b, 0);
        break;
      case 'avg':
        result = numbers.reduce((a, b) => a + b, 0) / numbers.length;
        break;
      case 'max':
        result = Math.max(...numbers);
        break;
      case 'min':
        result = Math.min(...numbers);
        break;
      default:
        return '';
    }
    
    const format = colConfigs[colIndex]?.numberFormat || 'number';
    const decimals = colConfigs[colIndex]?.decimalPlaces !== undefined ? colConfigs[colIndex].decimalPlaces : 0;
    return formatNumberValue(result, format, decimals);
  };

  const resolveTableValue = (rowObj, prop, currentSchema, visited = new Set()) => {
    const cIndex = parseInt(prop.id, 10);
    const colType = colTypes[cIndex] || 'text';
    if (colType === 'formula') {
      const formulaStr = colConfigs[cIndex]?.formula;
      if (!formulaStr) return '';
      if (visited.has(prop.id)) {
        return '#CYCLE!';
      }
      visited.add(prop.id);
      const result = evaluateFormula(
        formulaStr,
        rowObj,
        currentSchema,
        rowObj.values,
        resolveTableValue,
        visited
      );
      visited.delete(prop.id);
      return result;
    }
    const cellHtml = rowObj.values[prop.id] || '';
    return getPlainText(cellHtml).trim();
  };

  const renderFormulaValue = (rawValue, colIndex) => {
    const config = colConfigs[colIndex] || {};
    const numberFormat = config.numberFormat || 'number';
    const decimalPlaces = config.decimalPlaces !== undefined ? config.decimalPlaces : 0;
    const showAs = config.showAs || 'number';
    const progressColor = config.progressColor || 'blue';
    const showNumber = config.showNumber !== false;

    const num = parseFloat(rawValue);
    if (isNaN(num)) {
      if (rawValue === '#CYCLE!') {
        return <span className="font-mono text-xs" style={{ color: 'var(--text-error)' }}>{rawValue}</span>;
      }
      if (typeof rawValue === 'string' && rawValue.startsWith('#ERROR:')) {
        return <span className="font-mono text-xs" style={{ color: 'var(--text-error)' }} title={rawValue}>#ERROR!</span>;
      }
      return (
        <div className="table-cell-formula text-xs font-mono italic" style={{ color: 'var(--text-secondary)' }}>
          {rawValue !== undefined && rawValue !== null && rawValue !== '' ? String(rawValue) : 'Empty'}
        </div>
      );
    }

    const maxValue = config.maxValue !== undefined 
      ? parseFloat(config.maxValue) 
      : (numberFormat === 'percent' ? 1 : 100);

    let percentage = 0;
    if (maxValue > 0) {
      percentage = Math.min(100, Math.max(0, (num / maxValue) * 100));
    }

    let displayValue = num;
    let prefix = '';
    let suffix = '';

    if (numberFormat === 'percent') {
      displayValue = maxValue === 1 ? num * 100 : num;
      suffix = '%';
    } else if (numberFormat === 'usd') {
      prefix = '$';
    } else if (numberFormat === 'eur') {
      prefix = '€';
    } else if (numberFormat === 'gbp') {
      prefix = '£';
    }

    const formattedNum = displayValue.toFixed(decimalPlaces);
    const label = `${prefix}${formattedNum}${suffix}`;

    const colorsMap = {
      blue: 'var(--color-primary-bg)',
      green: 'var(--color-fg)',
      purple: 'var(--color-fg-secondary)',
      orange: 'var(--color-fg-tertiary)',
      red: 'var(--color-fg-muted)'
    };
    const color = colorsMap[progressColor] || 'var(--color-primary-bg)';

    if (showAs === 'bar') {
      return (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%', minWidth: '85px', padding: '2px 0' }}>
          <div 
            style={{ 
              height: '6px', 
              background: 'var(--color-surface-3)', 
              borderRadius: '3px', 
              flex: 1, 
              overflow: 'hidden',
              display: 'flex'
            }}
          >
            <div 
              style={{ 
                height: '100%', 
                background: color, 
                width: `${percentage}%`,
                transition: 'width 0.3s ease',
                borderRadius: '3px'
              }}
            />
          </div>
          {showNumber && (
            <span style={{ fontSize: '11px', fontWeight: '500', color: 'var(--text-primary)', whiteSpace: 'nowrap', fontFamily: 'monospace' }}>
              {label}
            </span>
          )}
        </div>
      );
    }

    if (showAs === 'ring') {
      const radius = 6;
      const strokeWidth = 2.0;
      const circumference = 2 * Math.PI * radius;
      const strokeDashoffset = circumference - (percentage / 100) * circumference;

      return (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: '60px', padding: '2px 0' }}>
          <svg width="16" height="16" viewBox="0 0 16 16" style={{ transform: 'rotate(-90deg)', overflow: 'visible', flexShrink: 0 }}>
            <circle
              cx="8"
              cy="8"
              r={radius}
              fill="transparent"
              stroke="rgba(255, 255, 255, 0.08)"
              strokeWidth={strokeWidth}
            />
            <circle
              cx="8"
              cy="8"
              r={radius}
              fill="transparent"
              stroke={color}
              strokeWidth={strokeWidth}
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              style={{ transition: 'stroke-dashoffset 0.3s ease' }}
            />
          </svg>
          {showNumber && (
            <span style={{ fontSize: '11px', fontWeight: '500', color: 'var(--text-primary)', whiteSpace: 'nowrap', fontFamily: 'monospace' }}>
              {label}
            </span>
          )}
        </div>
      );
    }

    return (
      <div style={{ fontFamily: 'monospace', color: 'var(--text-primary)', width: '100%', fontSize: '12px', textAlign: 'right' }}>
        {label}
      </div>
    );
  };

  // Resizing Handlers
  const onMouseDownCol = (e, index) => {
    e.preventDefault();
    setResizingCol(index);
    resizerRef.current = {
      startX: e.clientX,
      startSize: columnWidths[index] || 200
    };
  };

  const onMouseDownRow = (e, index) => {
    e.preventDefault();
    setResizingRow(index);
    resizerRef.current = {
      startY: e.clientY,
      startSize: rowHeights[index] || 32
    };
  };

  useEffect(() => {
    if (resizingCol === null && resizingRow === null) return;

    const onMouseMove = (e) => {
      if (resizingCol !== null) {
        const delta = e.clientX - (resizerRef.current.startX || 0);
        const nextWidth = Math.max(50, resizerRef.current.startSize + delta);
        setColumnWidths(prev => {
          const newWidths = [...prev];
          newWidths[resizingCol] = nextWidth;
          return newWidths;
        });
      } else if (resizingRow !== null) {
        const delta = e.clientY - (resizerRef.current.startY || 0);
        const nextHeight = Math.max(30, resizerRef.current.startSize + delta);
        setRowHeights(prev => {
          const newHeights = [...prev];
          newHeights[resizingRow] = nextHeight;
          return newHeights;
        });
      }
    };

    const onMouseUp = () => {
      const latest = latestPropsRef.current;
      save(latest.cells, latest.hasHeader, latest.hasHeaderCol, latest.columnWidths, latest.rowHeights);
      setResizingCol(null);
      setResizingRow(null);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [resizingCol, resizingRow]);

  // Format updated date
  const formatUpdatedAt = () => {
    const date = new Date(block.updatedAt || Date.now());
    const hours = date.getHours();
    const minutes = date.getMinutes();
    const ampm = hours >= 12 ? 'PM' : 'AM';
    const formattedHours = hours % 12 || 12;
    const formattedMinutes = minutes < 10 ? '0' + minutes : minutes;
    return `Today at ${formattedHours}:${formattedMinutes} ${ampm}`;
  };

  // Build filtered menu actions
  const getFilteredActions = (actions) => {
    return actions.filter(item => 
      item.label.toLowerCase().includes(searchQuery.toLowerCase())
    );
  };

  const totalWidth = columnWidths.reduce((a, b) => a + b, 0);

  if (block._isDecrypting) {
    return (
      <div className="table-block-loading" style={{
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '12px',
        color: 'var(--text-secondary)',
        fontSize: '14px',
        background: 'var(--bg-secondary)',
        borderRadius: '8px',
        border: '1px dashed var(--border-subtle)',
        margin: '8px 0'
      }}>
        <div className="spinner-small" />
        <span>Decrypting table...</span>
      </div>
    );
  }

  return (
    <div className="notion-table-container" ref={tableContainerRef} tabIndex={-1}>
      {/* Backdrop overlay to close context menus and selection */}
      {(colMenu || rowMenu) && (
        <div className="table-menu-backdrop" onClick={closeMenu} />
      )}

      <div className="notion-simple-table-wrapper">
        {/* Top-right floating table action bar */}
        <div className="table-top-actions-bar">
          <button 
            className={`table-top-action-btn ${isFitToPage ? 'active' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              const next = !isFitToPage;
              setIsFitToPage(next);
              save(cells, hasHeader, hasHeaderCol, columnWidths, rowHeights, rowColors, colColors, colTypes, colConfigs, hasSummaryRow, summaryRowConfigs, next);
            }}
            title={isFitToPage ? 'Fit to page width is ON (Click to switch to fixed column widths)' : 'Fit table to page width'}
          >
            <Maximize2 size={12} />
            <span>{isFitToPage ? 'Full width' : 'Fit page'}</span>
          </button>
          <button 
            className="table-top-action-btn"
            onClick={(e) => {
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              const menuWidth = 240;
              const targetLeft = rect.left + window.scrollX - 180;
              const safeLeft = Math.max(window.scrollX + 10, Math.min(window.scrollX + window.innerWidth - menuWidth - 10, targetLeft));
              setRowMenu({ index: 0, isTableMenu: true, y: rect.bottom + window.scrollY + 6, left: safeLeft });
            }}
            title="Table options"
          >
            <MoreHorizontal size={13} />
          </button>
        </div>

        <div className="notion-table-scroll">
          <div style={{ display: 'flex', position: 'relative' }}>
            
            {/* Table layout */}
            <table className="notion-table" style={{ width: isFitToPage ? '100%' : (totalWidth || '100%') }}>
              <colgroup>
                {columnWidths.map((width, i) => (
                  <col key={i} style={{ width: isFitToPage ? `${(width / (totalWidth || 1)) * 100}%` : width }} />
                ))}
              </colgroup>
              <tbody>
                {cells.map((row, rowIndex) => (
                  <tr key={rowIndex} className="notion-tr" style={{ height: rowHeights[rowIndex] || 'auto' }}>
                    {row.map((cell, colIndex) => {
                      const isHeaderRow = hasHeader && rowIndex === 0;
                      const isHeaderColumn = hasHeaderCol && colIndex === 0;
                      
                      const Tag = isHeaderRow ? 'th' : 'td';
                      
                      // Background color class resolving
                      const rColor = rowColors[rowIndex] || 'default';
                      const cColor = colColors[colIndex] || 'default';
                      const activeColor = cColor !== 'default' ? cColor : (rColor !== 'default' ? rColor : 'default');

                      // Selection border outline classes
                      const isRowSelected = selectedRowIndex === rowIndex;
                      const isColSelected = selectedColIndex === colIndex;

                      const isRowDragOver = draggedItem?.type === 'row' && dragOverIndex === rowIndex;
                      const isColDragOver = draggedItem?.type === 'col' && dragOverIndex === colIndex;

                      const inRange = isCellInRange(rowIndex, colIndex);
                      const borderRangeClass = getRangeBorderClass(rowIndex, colIndex);

                      const cellClasses = [
                        'notion-td',
                        `cell-bg-${activeColor}`,
                        isHeaderRow ? 'is-header-row-cell' : '',
                        isHeaderColumn ? 'is-header-col-cell' : '',
                        isRowSelected ? 'is-row-selected' : '',
                        isColSelected ? 'is-col-selected' : '',
                        // Custom border mapping for contiguous selected box outline
                        isRowSelected && colIndex === 0 ? 'selected-left-edge' : '',
                        isRowSelected && colIndex === row.length - 1 ? 'selected-right-edge' : '',
                        isColSelected && rowIndex === 0 ? 'selected-top-edge' : '',
                        isColSelected && rowIndex === cells.length - 1 ? 'selected-bottom-edge' : '',
                        // Drag indicators
                        isRowDragOver && dragOverSide === 'top' ? 'drag-over-top' : '',
                        isRowDragOver && dragOverSide === 'bottom' ? 'drag-over-bottom' : '',
                        isColDragOver && dragOverSide === 'left' ? 'drag-over-left' : '',
                        isColDragOver && dragOverSide === 'right' ? 'drag-over-right' : '',
                        // Range selection highlighting & borders
                        inRange ? 'is-in-range-selected' : '',
                        borderRangeClass,
                      ].filter(Boolean).join(' ');

                      const showColPill = hoveredColIndex === colIndex || isColSelected;
                      const showRowPill = hoveredRowIndex === rowIndex || isRowSelected;

                      return (
                        <Tag 
                          key={colIndex} 
                          className={cellClasses}
                          style={{
                            textAlign: isColNumeric(colIndex) ? 'right' : 'left'
                          }}
                          onMouseEnter={(e) => {
                            setHoveredRowIndex(rowIndex);
                            setHoveredColIndex(colIndex);
                            handleCellMouseEnterRange(e, rowIndex, colIndex);
                          }}
                          onMouseLeave={() => {
                            setHoveredRowIndex(null);
                            setHoveredColIndex(null);
                          }}
                          onMouseDown={(e) => handleCellMouseDown(e, rowIndex, colIndex)}
                          onDragOver={(e) => handleDragOverCell(e, rowIndex, colIndex)}
                          onDragLeave={handleDragLeaveCell}
                          onDrop={(e) => handleDropCell(e, rowIndex, colIndex)}
                        >
                          
                          {/* Column Selector Handle Pill (appears at the top of first cell in each col) */}
                          {rowIndex === 0 && (
                            <div className="col-handle-wrapper">
                              <div 
                                className={`col-handle-pill ${isColSelected ? 'is-selected' : ''} ${showColPill ? 'is-visible' : ''}`}
                                draggable
                                onDragStart={(e) => handleDragStartCol(e, colIndex)}
                                onDragEnd={handleDragEnd}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedColIndex(colIndex);
                                  setSelectedRowIndex(null);
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  const menuWidth = 240;
                                  const targetLeft = rect.left + window.scrollX - 110;
                                  const safeLeft = Math.max(window.scrollX + 10, Math.min(window.scrollX + window.innerWidth - menuWidth - 10, targetLeft));
                                  setColMenu({ index: colIndex, y: rect.bottom + window.scrollY + 6, left: safeLeft });
                                }}
                              >
                                <svg width="8" height="12" viewBox="0 0 8 12" className="grip-icon">
                                  <circle cx="2" cy="2" r="1" fill="currentColor" />
                                  <circle cx="2" cy="6" r="1" fill="currentColor" />
                                  <circle cx="2" cy="10" r="1" fill="currentColor" />
                                  <circle cx="6" cy="2" r="1" fill="currentColor" />
                                  <circle cx="6" cy="6" r="1" fill="currentColor" />
                                  <circle cx="6" cy="10" r="1" fill="currentColor" />
                                </svg>
                              </div>
                            </div>
                          )}

                          {/* Row Selector Handle Pill (appears at the left of first cell in each row) */}
                          {colIndex === 0 && (
                            <div className="row-handle-wrapper">
                              <div 
                                className={`row-handle-pill ${isRowSelected ? 'is-selected' : ''} ${showRowPill ? 'is-visible' : ''}`}
                                draggable
                                onDragStart={(e) => handleDragStartRow(e, rowIndex)}
                                onDragEnd={handleDragEnd}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedRowIndex(rowIndex);
                                  setSelectedColIndex(null);
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  const menuWidth = 240;
                                  const targetLeft = rect.left + window.scrollX - 250;
                                  const safeLeft = Math.max(window.scrollX + 10, Math.min(window.scrollX + window.innerWidth - menuWidth - 10, targetLeft));
                                  setRowMenu({ index: rowIndex, y: rect.top + window.scrollY + 10, left: safeLeft });
                                }}
                              >
                                <svg width="8" height="12" viewBox="0 0 8 12" className="grip-icon">
                                  <circle cx="2" cy="2" r="1" fill="currentColor" />
                                  <circle cx="2" cy="6" r="1" fill="currentColor" />
                                  <circle cx="2" cy="10" r="1" fill="currentColor" />
                                  <circle cx="6" cy="2" r="1" fill="currentColor" />
                                  <circle cx="6" cy="6" r="1" fill="currentColor" />
                                  <circle cx="6" cy="10" r="1" fill="currentColor" />
                                </svg>
                              </div>
                            </div>
                          )}

                          {colTypes[colIndex] === 'formula' && !isHeaderRow ? (
                            <div className="table-cell-readonly font-mono" style={{ padding: '5px 8px', minHeight: '26px', display: 'flex', alignItems: 'center', width: '100%', justifyContent: isColNumeric(colIndex) ? 'flex-end' : 'flex-start', fontSize: '13px' }}>
                              {(() => {
                                const rowObj = {
                                  id: String(rowIndex),
                                  values: {},
                                  cells: cells,
                                  colTypes: colTypes,
                                  colConfigs: colConfigs,
                                  hasHeader: hasHeader
                                };
                                row.forEach((val, c) => {
                                  rowObj.values[String(c)] = val;
                                });

                                const mockSchema = [];
                                columnWidths.forEach((_, c) => {
                                  const letter = getColumnLetter(c);
                                  const headerText = (hasHeader && cells[0]?.[c]) ? getPlainText(cells[0][c]).trim() : '';
                                  const colType = colTypes[c] || 'text';
                                  const colConfig = colConfigs[c] || {};
                                  
                                  mockSchema.push({
                                    id: String(c),
                                    name: headerText || letter,
                                    type: colType,
                                    config: colConfig
                                  });

                                  if (headerText && headerText.toLowerCase() !== letter.toLowerCase()) {
                                    mockSchema.push({
                                      id: String(c),
                                      name: letter,
                                      type: colType,
                                      config: colConfig
                                    });
                                  }
                                });

                                const currentProperty = mockSchema.find(p => p.id === String(colIndex));
                                const val = resolveTableValue(rowObj, currentProperty, mockSchema);
                                return renderFormulaValue(val, colIndex);
                              })()}
                            </div>
                          ) : colTypes[colIndex] === 'checkbox' && !isHeaderRow ? (
                            <div 
                              style={{
                                display: 'flex',
                                justifyContent: 'center',
                                alignItems: 'center',
                                width: '100%',
                                height: '100%',
                                minHeight: '26px',
                                cursor: 'pointer'
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                const isChecked = cell === 'true';
                                const nextVal = isChecked ? 'false' : 'true';
                                handleCellInput(rowIndex, colIndex, nextVal);
                              }}
                            >
                              <div 
                                style={{
                                  width: '16px',
                                  height: '16px',
                                  border: cell === 'true' ? '1px solid var(--accent-primary)' : '1.5px solid var(--text-tertiary)',
                                  borderRadius: '3px',
                                  background: cell === 'true' ? 'var(--accent-primary)' : 'transparent',
                                  display: 'flex',
                                  justifyContent: 'center',
                                  alignItems: 'center',
                                  transition: 'all 0.15s ease',
                                }}
                              >
                                {cell === 'true' && (
                                  <svg width="10" height="8" viewBox="0 0 10 8" fill="none" xmlns="http://www.w3.org/2000/svg">
                                    <path d="M1 4L3.5 6.5L9 1" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                                  </svg>
                                )}
                              </div>
                            </div>
                          ) : (colTypes[colIndex] === 'select' || colTypes[colIndex] === 'multi-select' || colTypes[colIndex] === 'status') && !isHeaderRow ? (
                            (() => {
                              const optVal = getPlainText(cell).trim();
                              const isMultiSelect = colTypes[colIndex] === 'multi-select';
                              const colConfig = colConfigs[colIndex] || {};
                              const options = colConfig.options || [];
                              const selectedTags = isMultiSelect
                                ? optVal.split(',').map(s => s.trim()).filter(Boolean)
                                : (optVal ? [optVal] : []);

                              return (
                                <div 
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    const menuWidth = Math.max(rect.width, 180);
                                    const targetLeft = rect.left + window.scrollX;
                                    const safeLeft = Math.max(window.scrollX + 10, Math.min(window.scrollX + window.innerWidth - menuWidth - 10, targetLeft));
                                    setSelectMenuCell({
                                      row: rowIndex,
                                      col: colIndex,
                                      x: safeLeft,
                                      y: rect.bottom + window.scrollY + 4,
                                      width: menuWidth
                                    });
                                  }}
                                  style={{
                                    padding: '5px 8px',
                                    minHeight: '26px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    flexWrap: 'wrap',
                                    gap: '4px',
                                    width: '100%',
                                    cursor: 'pointer'
                                  }}
                                >
                                  {selectedTags.length > 0 ? (
                                    selectedTags.map((tagVal, idx) => {
                                      const matchedOption = options.find(o => o.value === tagVal);
                                      const tagStyle = matchedOption ? {
                                        background: matchedOption.bg || 'var(--bg-secondary)',
                                        color: matchedOption.color || 'var(--text-primary)',
                                        padding: '1px 6px',
                                        borderRadius: '12px',
                                        fontSize: '11.5px',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        fontWeight: '500'
                                      } : {
                                        color: 'var(--text-tertiary)',
                                        fontSize: '11.5px'
                                      };
                                      return <span key={`${tagVal}-${idx}`} style={tagStyle}>{tagVal}</span>;
                                    })
                                  ) : (
                                    <span style={{ color: 'var(--text-tertiary)', fontSize: '12px' }}>Empty select</span>
                                  )}
                                </div>
                              );
                            })()
                          ) : colTypes[colIndex] === 'date' && !isHeaderRow ? (
                            (() => {
                              const dateVal = getPlainText(cell).trim();
                              let formattedDate = '';
                              if (dateVal) {
                                const m = dateVal.match(/^(\d{4})-(\d{2})-(\d{2})$/);
                                const parsedDate = m
                                  ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
                                  : new Date(dateVal);
                                formattedDate = !isNaN(parsedDate.getTime())
                                  ? parsedDate.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
                                  : dateVal;
                              }
                              const isEditing = editingDateCell?.row === rowIndex && editingDateCell?.col === colIndex;

                              if (isEditing) {
                                return (
                                  <input 
                                    type="date"
                                    value={dateVal}
                                    autoFocus
                                    onBlur={() => setEditingDateCell(null)}
                                    onChange={(e) => {
                                      handleCellInput(rowIndex, colIndex, e.target.value);
                                    }}
                                    style={{
                                      width: '100%',
                                      height: '100%',
                                      padding: '4px 6px',
                                      background: 'transparent',
                                      border: 'none',
                                      outline: 'none',
                                      color: 'var(--text-primary)',
                                      fontSize: '13px',
                                      fontFamily: 'inherit'
                                    }}
                                  />
                                );
                              }

                              return (
                                <div 
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setEditingDateCell({ row: rowIndex, col: colIndex });
                                  }}
                                  style={{
                                    padding: '5px 8px',
                                    minHeight: '26px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    width: '100%',
                                    cursor: 'pointer',
                                    color: dateVal ? 'var(--text-primary)' : 'var(--text-tertiary)',
                                    fontSize: '13px'
                                  }}
                                >
                                  <Calendar size={14} style={{ marginRight: '6px', flexShrink: 0, opacity: 0.6 }} />
                                  <span>{formattedDate || 'Empty date'}</span>
                                </div>
                              );
                            })()
                          ) : colTypes[colIndex] === 'url' && !isHeaderRow ? (
                            (() => {
                              const urlVal = getPlainText(cell).trim();
                              const isEditing = editingUrlCell?.row === rowIndex && editingUrlCell?.col === colIndex;

                              if (isEditing) {
                                return (
                                  <input 
                                    type="text"
                                    value={urlVal}
                                    placeholder="https://..."
                                    autoFocus
                                    onBlur={() => setEditingUrlCell(null)}
                                    onChange={(e) => {
                                      handleCellInput(rowIndex, colIndex, e.target.value);
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        setEditingUrlCell(null);
                                      }
                                    }}
                                    style={{
                                      width: '100%',
                                      height: '100%',
                                      padding: '4px 6px',
                                      background: 'transparent',
                                      border: 'none',
                                      outline: 'none',
                                      color: 'var(--text-primary)',
                                      fontSize: '13px',
                                      fontFamily: 'inherit'
                                    }}
                                  />
                                );
                              }

                              return (
                                <div 
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setEditingUrlCell({ row: rowIndex, col: colIndex });
                                  }}
                                  style={{
                                    padding: '5px 8px',
                                    minHeight: '26px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    width: '100%',
                                    cursor: 'pointer',
                                    fontSize: '13px',
                                    overflow: 'hidden'
                                  }}
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', gap: '6px' }}>
                                    <Link size={14} style={{ flexShrink: 0, opacity: 0.6, color: 'var(--text-tertiary)' }} />
                                    <span style={{ 
                                      color: urlVal ? 'var(--accent-primary)' : 'var(--text-tertiary)',
                                      textDecoration: urlVal ? 'underline' : 'none',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      whiteSpace: 'nowrap'
                                    }}>
                                      {urlVal || 'Empty URL'}
                                    </span>
                                  </div>
                                  {(() => {
                                    if (!urlVal) return null;
                                    const candidate = /^https?:\/\//i.test(urlVal) ? urlVal : `https://${urlVal}`;
                                    const safeHref = sanitizeUrl(candidate);
                                    if (safeHref === '#') return null;
                                    return (
                                      <a 
                                        href={safeHref} 
                                        target="_blank" 
                                        rel="noopener noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                        className="db-cell-link-icon"
                                        style={{ flexShrink: 0, marginLeft: '6px' }}
                                      >
                                        <ExternalLink size={12} />
                                      </a>
                                    );
                                  })()}
                                </div>
                              );
                            })()
                          ) : (
                            <TableCell
                              key={`cell-${rowIndex}-${colIndex}`}
                              className="table-cell-editable"
                              data-row={rowIndex}
                              data-col={colIndex}
                              value={cell}
                              style={{ textAlign: isColNumeric(colIndex) ? 'right' : 'left' }}
                              onInput={(html) => handleCellInput(rowIndex, colIndex, html)}
                              onBlur={(html) => handleCellBlur(rowIndex, colIndex, html)}
                              onKeyDown={(e) => handleCellKeyDown(e, rowIndex, colIndex)}
                              onPaste={(e) => handleCellPaste(e, rowIndex, colIndex)}
                            />
                          )}

                          {/* Resizers */}
                          <div 
                            className={`col-resizer ${resizingCol === colIndex ? 'is-resizing' : ''}`}
                            onMouseDown={(e) => onMouseDownCol(e, colIndex)}
                          />
                          {colIndex === 0 && (
                            <div 
                              className={`row-resizer ${resizingRow === rowIndex ? 'is-resizing' : ''}`}
                              onMouseDown={(e) => onMouseDownRow(e, rowIndex)}
                            />
                          )}
                        </Tag>
                      );
                    })}
                  </tr>
                ))}
                {hasSummaryRow && (
                  <tr className="notion-tr is-summary-row" style={{ height: '36px', borderTop: '2px double rgb(60, 60, 60)', background: 'var(--bg-secondary)' }}>
                    {columnWidths.map((width, colIndex) => {
                      const Tag = 'td';
                      const activeColor = colColors[colIndex] || 'default';
                      
                      const cellClasses = [
                        'notion-td',
                        'is-summary-cell',
                        `cell-bg-${activeColor}`,
                        hasHeaderCol && colIndex === 0 ? 'is-header-col-cell' : '',
                      ].filter(Boolean).join(' ');

                      const summaryConfig = summaryRowConfigs[colIndex] || 'none';
                      const summaryValue = calculateSummaryValue(colIndex, summaryConfig);

                      return (
                        <Tag 
                          key={`summary-${colIndex}`} 
                          className={cellClasses}
                          style={{
                            padding: '0',
                            fontSize: '13px',
                            fontWeight: '500',
                            textAlign: isColNumeric(colIndex) ? 'right' : 'left',
                            verticalAlign: 'middle',
                            position: 'relative'
                          }}
                        >
                          <SummaryCellSelector 
                            colIndex={colIndex}
                            config={summaryConfig}
                            value={summaryValue}
                            onChange={(nextConfig) => {
                              const nextConfigs = {
                                ...summaryRowConfigs,
                                [colIndex]: nextConfig
                              };
                              setSummaryRowConfigs(nextConfigs);
                              save(cells, hasHeader, hasHeaderCol, columnWidths, rowHeights, rowColors, colColors, colTypes, colConfigs, hasSummaryRow, nextConfigs);
                            }}
                          />
                        </Tag>
                      );
                    })}
                  </tr>
                )}
              </tbody>
            </table>

            {/* Right hover-add bar */}
            <div 
              className="notion-table-right-bar" 
              onClick={addColumn}
              style={{ height: rowHeights.reduce((a, b) => a + b, 0) || 'auto' }}
            >
              <Plus size={14} />
              <div className="table-tooltip right-bar-tooltip">
                <div><strong>Click to add a new column</strong></div>
                <div style={{ opacity: 0.6, fontSize: '10px', marginTop: '2px' }}>Drag to add or remove columns</div>
              </div>
            </div>

          </div>

          {/* Bottom hover-add bar */}
          <div 
            className="notion-table-bottom-bar" 
            onClick={() => addRow(cells.length)}
            style={{ width: isFitToPage ? '100%' : (totalWidth || '100%') }}
          >
            <Plus size={14} />
            <div className="table-tooltip bottom-bar-tooltip">
              <div><strong>Click to add a new row</strong></div>
              <div style={{ opacity: 0.6, fontSize: '10px', marginTop: '2px' }}>Drag to add or remove rows</div>
            </div>
          </div>

        </div>
      </div>

      {/* Render Column Options Dropdown Menu (Lazy Sub-Chunk) */}
      {colMenu && (
        <Suspense fallback={null}>
          <TableColumnMenu
            colMenu={colMenu}
            onClose={closeMenu}
            cells={cells}
            setCells={setCells}
            columnWidths={columnWidths}
            rowHeights={rowHeights}
            rowColors={rowColors}
            colColors={colColors}
            colTypes={colTypes}
            colConfigs={colConfigs}
            setColConfigs={setColConfigs}
            hasHeader={hasHeader}
            setHasHeader={setHasHeader}
            hasHeaderCol={hasHeaderCol}
            setHasHeaderCol={setHasHeaderCol}
            hasSummaryRow={hasSummaryRow}
            setHasSummaryRow={setHasSummaryRow}
            summaryRowConfigs={summaryRowConfigs}
            save={save}
            getColumnLetter={getColumnLetter}
            isColNumeric={isColNumeric}
            formatNumberValue={formatNumberValue}
            formatWholeColumn={formatWholeColumn}
            setColumnType={setColumnType}
            applyColor={applyColor}
            insertColumn={insertColumn}
            duplicateColumn={duplicateColumn}
            clearColumn={clearColumn}
            deleteColumn={deleteColumn}
          />
        </Suspense>
      )}

      {/* Render Row Options Dropdown Menu (Lazy Sub-Chunk) */}
      {rowMenu && (
        <Suspense fallback={null}>
          <TableRowMenu
            rowMenu={rowMenu}
            onClose={closeMenu}
            hasHeader={hasHeader}
            setHasHeader={setHasHeader}
            hasHeaderCol={hasHeaderCol}
            setHasHeaderCol={setHasHeaderCol}
            hasSummaryRow={hasSummaryRow}
            setHasSummaryRow={setHasSummaryRow}
            isFitToPage={isFitToPage}
            setIsFitToPage={setIsFitToPage}
            save={save}
            cells={cells}
            columnWidths={columnWidths}
            rowHeights={rowHeights}
            rowColors={rowColors}
            colColors={colColors}
            colTypes={colTypes}
            colConfigs={colConfigs}
            summaryRowConfigs={summaryRowConfigs}
            applyColor={applyColor}
            insertRow={insertRow}
            duplicateRow={duplicateRow}
            convertToDatabase={convertToDatabase}
            exportToCSV={exportToCSV}
            clearRow={clearRow}
            deleteRow={deleteRow}
            formatUpdatedAt={formatUpdatedAt}
          />
        </Suspense>
      )}

      {/* Select Tags Portal Options Popover */}
      {selectMenuCell && createPortal(
        <>
          <div 
            className="table-menu-backdrop" 
            onClick={() => {
              setSelectMenuCell(null);
              setSelectSearchQuery('');
            }} 
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              zIndex: 9998,
              background: 'transparent'
            }}
          />
          <div 
            className="table-handle-menu"
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'absolute',
              top: selectMenuCell.y,
              left: selectMenuCell.x,
              width: selectMenuCell.width,
              zIndex: 9999,
              padding: '8px',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-default)',
              borderRadius: '6px',
              boxShadow: 'var(--shadow-md)'
            }}
          >
            {/* Search/Create Input */}
            <input 
              type="text" 
              className="menu-search-input" 
              placeholder="Search or create option..." 
              autoFocus
              onChange={(e) => setSelectSearchQuery(e.target.value)}
              value={selectSearchQuery}
              style={{
                width: '100%',
                padding: '6px 8px',
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
                color: 'var(--text-primary)',
                fontSize: '12px',
                outline: 'none'
              }}
            />

            {/* Options List */}
            <div style={{ maxHeight: '150px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '2px' }}>
              {/* Clear Option */}
              <div
                onClick={() => {
                  handleCellInput(selectMenuCell.row, selectMenuCell.col, '');
                  setSelectMenuCell(null);
                  setSelectSearchQuery('');
                }}
                style={{
                  padding: '6px 8px',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontSize: '12px',
                  color: 'var(--text-tertiary)'
                }}
                onMouseEnter={e => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.05)'}
                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
              >
                Clear selection
              </div>

              {/* Existing Options */}
              {(() => {
                const isMultiSelect = colTypes[selectMenuCell.col] === 'multi-select';
                const currentRaw = getPlainText(cells[selectMenuCell.row]?.[selectMenuCell.col] || '').trim();
                const currentSelected = isMultiSelect
                  ? currentRaw.split(',').map(s => s.trim()).filter(Boolean)
                  : (currentRaw ? [currentRaw] : []);
                const selectColConfig = colConfigs[selectMenuCell.col] || {};
                const options = selectColConfig.options || [];
                const filtered = options.filter(o => 
                  o.value.toLowerCase().includes(selectSearchQuery.toLowerCase())
                );

                return (
                  <>
                    {filtered.map(opt => {
                      const isChecked = currentSelected.includes(opt.value);
                      return (
                        <div
                          key={opt.value}
                          onClick={() => {
                            if (isMultiSelect) {
                              const nextTags = isChecked
                                ? currentSelected.filter(v => v !== opt.value)
                                : [...currentSelected, opt.value];
                              handleCellInput(selectMenuCell.row, selectMenuCell.col, nextTags.join(', '));
                            } else {
                              handleCellInput(selectMenuCell.row, selectMenuCell.col, opt.value);
                              setSelectMenuCell(null);
                              setSelectSearchQuery('');
                            }
                          }}
                          style={{
                            padding: '6px 8px',
                            borderRadius: '4px',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            background: isChecked ? 'rgba(255, 255, 255, 0.06)' : 'transparent',
                          }}
                          onMouseEnter={e => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.05)'}
                          onMouseLeave={e => e.currentTarget.style.background = isChecked ? 'rgba(255, 255, 255, 0.06)' : 'transparent'}
                        >
                          <span style={{
                            background: opt.bg,
                            color: opt.color,
                            padding: '2px 8px',
                            borderRadius: '12px',
                            fontSize: '12px',
                            fontWeight: '500'
                          }}>{opt.value}</span>
                          {isMultiSelect && isChecked && <Check size={12} style={{ opacity: 0.8 }} />}
                        </div>
                      );
                    })}

                    {/* Create New Option */}
                    {selectSearchQuery.trim() && !options.some(o => o.value.toLowerCase() === selectSearchQuery.trim().toLowerCase()) && (
                      <div
                        onClick={() => {
                          const newVal = selectSearchQuery.trim();
                          const randomColor = SELECT_TAG_COLORS[Math.floor(Math.random() * SELECT_TAG_COLORS.length)];
                          const newOpt = {
                            value: newVal,
                            bg: randomColor.bg,
                            color: randomColor.text
                          };
                          const updatedOptions = [...options, newOpt];
                          const nextConfigs = {
                            ...colConfigs,
                            [selectMenuCell.col]: {
                              ...colConfigs[selectMenuCell.col],
                              options: updatedOptions
                            }
                          };
                          const nextCellValue = isMultiSelect
                            ? [...currentSelected, newVal].join(', ')
                            : newVal;
                          const nextCells = [...cells];
                          nextCells[selectMenuCell.row] = [...nextCells[selectMenuCell.row]];
                          nextCells[selectMenuCell.row][selectMenuCell.col] = nextCellValue;
                          setCells(nextCells);
                          setColConfigs(nextConfigs);
                          save(nextCells, hasHeader, hasHeaderCol, columnWidths, rowHeights, rowColors, colColors, colTypes, nextConfigs);
                          setSelectSearchQuery('');
                          if (!isMultiSelect) {
                            setSelectMenuCell(null);
                          }
                        }}
                        style={{
                          padding: '6px 8px',
                          borderRadius: '4px',
                          cursor: 'pointer',
                          fontSize: '12px',
                          color: 'var(--accent-primary)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                          marginTop: '4px',
                          borderTop: '1px solid var(--border-subtle)'
                        }}
                        onMouseEnter={e => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.05)'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                      >
                        <span>Create option</span>
                        <strong style={{
                          background: 'var(--accent-subtle)',
                          padding: '2px 6px',
                          borderRadius: '4px',
                          fontSize: '11px'
                        }}>{selectSearchQuery.trim()}</strong>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        </>
      , document.body)}

    </div>
  );
}
