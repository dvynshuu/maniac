import React, { useRef, useEffect } from 'react';
import { SortableContext, horizontalListSortingStrategy } from '@dnd-kit/sortable';
import { useChildBlockIds } from '../../../hooks/useChildBlockIds';
import { useEditorEngine } from '../../../hooks/useEditorEngine';
import BlockRenderer from '../BlockRenderer';

export default function ColumnListBlock({ block }: { block: any }) {
  const childBlockIds = useChildBlockIds(block.id);
  const engine = useEditorEngine(block.pageId);
  const containerRef = useRef<HTMLDivElement>(null);
  const blockPropsRef = useRef(block.properties);
  blockPropsRef.current = block.properties;
  const resizeCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      resizeCleanupRef.current?.();
    };
  }, []);

  const count = childBlockIds.length;
  const ratios: number[] =
    block.properties?.columnRatios && block.properties.columnRatios.length === count
      ? block.properties.columnRatios
      : Array(count).fill(1 / (count || 1));

  const handleResizeStart = (colIndex: number, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    resizeCleanupRef.current?.();
    const container = containerRef.current;
    if (!container) return;

    const startX = e.clientX;
    const rect = container.getBoundingClientRect();
    const totalWidth = rect.width;
    if (!totalWidth || totalWidth <= 0) return;
    const initialRatios = [...ratios];
    let latestRatios = initialRatios;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = moveEvent.clientX - startX;
      const deltaRatio = deltaX / totalWidth;

      const newRatios = [...initialRatios];
      const minRatio = 0.15;
      const combined = initialRatios[colIndex] + initialRatios[colIndex + 1];

      const newLeft = Math.max(minRatio, Math.min(combined - minRatio, initialRatios[colIndex] + deltaRatio));
      const newRight = combined - newLeft;

      newRatios[colIndex] = Number(newLeft.toFixed(3));
      newRatios[colIndex + 1] = Number(newRight.toFixed(3));
      latestRatios = newRatios;

      // Update flex directly during drag to avoid 60fps CommandBus dispatches
      const leftEl = document.querySelector<HTMLElement>(`[data-block-id="${childBlockIds[colIndex]}"]`);
      const rightEl = document.querySelector<HTMLElement>(`[data-block-id="${childBlockIds[colIndex + 1]}"]`);
      if (leftEl) leftEl.style.flex = `${(newRatios[colIndex] * 100).toFixed(2)}% 1 0%`;
      if (rightEl) rightEl.style.flex = `${(newRatios[colIndex + 1] * 100).toFixed(2)}% 1 0%`;
    };

    const cleanup = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      resizeCleanupRef.current = null;
    };

    const onMouseUp = () => {
      cleanup();
      engine.updateBlock(block.id, {
        properties: { ...blockPropsRef.current, columnRatios: latestRatios },
      });
    };

    resizeCleanupRef.current = cleanup;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  return (
    <div className="block-column-list-wrapper" ref={containerRef}>
      <div className="block-column-list">
        <SortableContext items={childBlockIds.filter(Boolean)} strategy={horizontalListSortingStrategy}>
          {childBlockIds.filter(Boolean).map((childId, index) => (
            <React.Fragment key={childId}>
              <BlockRenderer blockId={childId} index={index} />
              {index < childBlockIds.length - 1 && (
                <div
                  className="column-resize-handle"
                  onMouseDown={(e) => handleResizeStart(index, e)}
                  contentEditable={false}
                  title="Drag to resize columns"
                >
                  <div className="column-resize-handle-bar" />
                </div>
              )}
            </React.Fragment>
          ))}
        </SortableContext>
      </div>
    </div>
  );
}
