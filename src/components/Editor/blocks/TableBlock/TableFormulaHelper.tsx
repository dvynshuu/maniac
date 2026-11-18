import React, { useState } from 'react';
import { getPlainText } from '../../../../utils/helpers';

interface TableFormulaHelperProps {
  colIndex: number;
  columnWidths: number[];
  cells: string[][];
  hasHeader: boolean;
  colConfigs: Record<number, any>;
  getColumnLetter: (index: number) => string;
  onInsertFormula: (nextFormula: string) => void;
}

const FORMULA_FUNCTIONS = [
  { label: 'prop()', code: 'prop("Column")', desc: 'Value of another column' },
  { label: 'sum()', code: 'sum(A:B)', desc: 'Sum of cells in range' },
  { label: 'avg()', code: 'avg(A:B)', desc: 'Average of cells' },
  { label: 'count()', code: 'count(A:B)', desc: 'Count non-empty cells' },
  { label: 'max()', code: 'max(A:B)', desc: 'Find maximum cell' },
  { label: 'min()', code: 'min(A:B)', desc: 'Find minimum cell' },
  { label: 'if()', code: 'if(cond, t, f)', desc: 'If statement' },
  { label: 'and()', code: 'and(a, b)', desc: 'Logical AND' },
  { label: 'or()', code: 'or(a, b)', desc: 'Logical OR' },
  { label: 'not()', code: 'not(a)', desc: 'Logical NOT' },
  { label: 'concat()', code: 'concat(a, b)', desc: 'Concatenate strings' },
  { label: 'lower()', code: 'lower(text)', desc: 'Lowercase text' },
  { label: 'upper()', code: 'upper(text)', desc: 'Uppercase text' },
  { label: 'length()', code: 'length(text)', desc: 'Length of string' },
  { label: 'contains()', code: 'contains(t, sub)', desc: 'Check if contains' },
  { label: 'add()', code: 'add(a, b)', desc: 'Adds two numbers' },
  { label: 'subtract()', code: 'subtract(a, b)', desc: 'Subtracts numbers' },
  { label: 'multiply()', code: 'multiply(a, b)', desc: 'Multiplies numbers' },
  { label: 'divide()', code: 'divide(a, b)', desc: 'Divides numbers' },
  { label: 'dateAdd()', code: 'dateAdd(d, 5, "days")', desc: 'Add duration to date' }
];

export default function TableFormulaHelper({
  colIndex,
  columnWidths,
  cells,
  hasHeader,
  colConfigs,
  getColumnLetter,
  onInsertFormula
}: TableFormulaHelperProps) {
  const [formulaHelperTab, setFormulaHelperTab] = useState<'functions' | 'properties'>('functions');
  const [formulaSearch, setFormulaSearch] = useState('');

  const insertSnippet = (insertStr: string) => {
    const txtArea = document.getElementById('formula-textarea') as HTMLTextAreaElement | null;
    if (txtArea) {
      const val = colConfigs[colIndex]?.formula || '';
      const start = txtArea.selectionStart;
      const end = txtArea.selectionEnd;
      const nextFormula = val.substring(0, start) + insertStr + val.substring(end);
      onInsertFormula(nextFormula);
      setTimeout(() => {
        txtArea.focus();
        txtArea.selectionStart = txtArea.selectionEnd = start + insertStr.length;
      }, 50);
    }
  };

  return (
    <div style={{ borderTop: '1px dashed var(--border-subtle)', paddingTop: '8px', marginTop: '6px' }}>
      <div className="formula-search-container">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '10px', color: 'var(--text-tertiary)', fontWeight: 'bold' }}>
            Formula Autocomplete Helper
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              onClick={() => setFormulaHelperTab('functions')}
              style={{
                background: 'none',
                border: 'none',
                outline: 'none',
                fontSize: '10px',
                cursor: 'pointer',
                fontWeight: formulaHelperTab === 'functions' ? 'bold' : 'normal',
                color: formulaHelperTab === 'functions' ? 'var(--color-fg)' : 'var(--text-tertiary)'
              }}
            >
              Functions
            </button>
            <button
              type="button"
              onClick={() => setFormulaHelperTab('properties')}
              style={{
                background: 'none',
                border: 'none',
                outline: 'none',
                fontSize: '10px',
                cursor: 'pointer',
                fontWeight: formulaHelperTab === 'properties' ? 'bold' : 'normal',
                color: formulaHelperTab === 'properties' ? 'var(--color-fg)' : 'var(--text-tertiary)'
              }}
            >
              Columns
            </button>
          </div>
        </div>

        <input
          type="text"
          className="formula-search-input"
          placeholder={`Search ${formulaHelperTab}...`}
          value={formulaSearch}
          onChange={(e) => setFormulaSearch(e.target.value)}
        />

        <div className="formula-helper-list">
          {formulaHelperTab === 'properties' ? (
            columnWidths.map((_, c) => {
              if (c === colIndex) return null;
              const letter = getColumnLetter(c);
              const headerText = (hasHeader && cells[0]?.[c]) ? getPlainText(cells[0][c]).trim() : '';
              const insertName = headerText || letter;

              if (formulaSearch && !insertName.toLowerCase().includes(formulaSearch.toLowerCase())) {
                return null;
              }

              return (
                <div
                  key={c}
                  className="formula-helper-item"
                  onClick={() => insertSnippet(`prop("${insertName}")`)}
                >
                  <span className="formula-helper-name">{insertName}</span>
                  <span className="formula-helper-desc">prop("{insertName}")</span>
                </div>
              );
            })
          ) : (
            FORMULA_FUNCTIONS
              .filter(fn => 
                fn.label.toLowerCase().includes(formulaSearch.toLowerCase()) || 
                fn.desc.toLowerCase().includes(formulaSearch.toLowerCase())
              )
              .map(fn => (
                <div
                  key={fn.label}
                  className="formula-helper-item"
                  onClick={() => insertSnippet(fn.code)}
                >
                  <span className="formula-helper-name">{fn.label}</span>
                  <span className="formula-helper-desc">{fn.desc}</span>
                </div>
              ))
          )}
        </div>
      </div>
    </div>
  );
}
