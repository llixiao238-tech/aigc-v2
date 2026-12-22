import { useCallback, useEffect, useRef, useState } from 'react';

export interface SpatialNodeItem {
  id: string;
  title: string;
  subtitle?: string;
  accent?: string;
  x: number;
  y: number;
  width?: number;
  content?: React.ReactNode;
}

export interface SpatialEdgeItem {
  from: string;
  to: string;
  color?: string;
}

export interface SpatialNodeCanvasProps {
  initialNodes: SpatialNodeItem[];
  edges: SpatialEdgeItem[];
  height?: number;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * 可拖拽空间无限画布 + 60fps 动态三次贝塞尔流光连线工作台组件
 */
export function SpatialNodeCanvas({
  initialNodes,
  edges,
  height = 420,
  className,
  style
}: SpatialNodeCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [nodes, setNodes] = useState<SpatialNodeItem[]>(initialNodes);
  const [dragId, setDragId] = useState<string | null>(null);

  const fitNodesToWidth = useCallback(
    (rawNodes: SpatialNodeItem[], containerWidth: number): SpatialNodeItem[] => {
      if (containerWidth <= 0) return rawNodes;
      const rightEdge = rawNodes.reduce((max, n) => Math.max(max, n.x + (n.width || 210)), 0);
      const pad = 16;
      const avail = Math.max(240, containerWidth - pad);
      if (rightEdge <= avail) return rawNodes;
      const scaleX = avail / rightEdge;
      return rawNodes.map((n) => ({
        ...n,
        x: Math.max(12, Math.min(Math.max(12, containerWidth - (n.width || 210) - 12), Math.round(n.x * scaleX)))
      }));
    },
    []
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const applyFit = () => {
      const cw = host.clientWidth;
      if (cw <= 0) return;
      setNodes((prev) => {
        const rightEdge = prev.reduce((max, n) => Math.max(max, n.x + (n.width || 210)), 0);
        if (rightEdge <= cw - 12) return prev;
        return fitNodesToWidth(initialNodes, cw);
      });
    };
    applyFit();
    const ro = new ResizeObserver(applyFit);
    ro.observe(host);
    return () => ro.disconnect();
  }, [fitNodesToWidth, initialNodes]);

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  const onNodePointerDown = (e: React.PointerEvent<HTMLDivElement>, node: SpatialNodeItem) => {
    if ((e.target as HTMLElement).closest('button, input')) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    setDragId(node.id);
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = node.x;
    const origY = node.y;

    const onMove = (ev: PointerEvent) => {
      const rr = hostRef.current?.getBoundingClientRect();
      const maxW = (rr?.width || 800) - (node.width || 210) - 12;
      const maxH = height - 108;
      const nx = Math.max(12, Math.min(maxW, origX + (ev.clientX - startX)));
      const ny = Math.max(42, Math.min(maxH, origY + (ev.clientY - startY)));
      setNodes((prev) => prev.map((n) => (n.id === node.id ? { ...n, x: nx, y: ny } : n)));
    };

    const onUp = () => {
      setDragId(null);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
  };

  return (
    <div
      ref={hostRef}
      className={className}
      style={{
        position: 'relative',
        height,
        borderRadius: 14,
        overflow: 'hidden',
        backgroundColor: 'var(--craft-bg-0)',
        backgroundImage: 'radial-gradient(rgba(239, 242, 247, 0.14) 1px, transparent 1px)',
        backgroundSize: '20px 20px',
        border: '1px solid var(--craft-border-2)',
        ...style
      }}
    >
      <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
        {edges.map((edge, i) => {
          const a = nodeMap.get(edge.from);
          const b = nodeMap.get(edge.to);
          if (!a || !b) return null;
          const x1 = a.x + (a.width || 210);
          const y1 = a.y + 46;
          const x2 = b.x;
          const y2 = b.y + 46;
          const dx = Math.max(46, Math.abs(x2 - x1) * 0.55);
          const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
          return (
            <g key={`${edge.from}-${edge.to}-${i}`}>
              <path d={d} fill="none" stroke="rgba(239,242,247,0.18)" strokeWidth={2} />
              <path d={d} fill="none" stroke={edge.color || '#38BDF8'} strokeWidth={2} className="craft-edge-pulse" />
            </g>
          );
        })}
      </svg>

      {nodes.map((node) => {
        const isDragging = dragId === node.id;
        return (
          <div
            key={node.id}
            onPointerDown={(e) => onNodePointerDown(e, node)}
            style={{
              position: 'absolute',
              left: node.x,
              top: node.y,
              width: node.width || 210,
              padding: '12px 14px',
              borderRadius: 11,
              background: 'var(--craft-bg-1)',
              border: isDragging ? '1px solid var(--craft-accent)' : '1px solid var(--craft-border-2)',
              boxShadow: '0 12px 28px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.08)',
              cursor: isDragging ? 'grabbing' : 'grab',
              userSelect: 'none',
              touchAction: 'none',
              zIndex: isDragging ? 6 : 2
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontFamily: 'var(--craft-font-mono)', fontSize: 10.5, color: 'var(--craft-text-2)' }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: node.accent || '#38BDF8' }} />
              <span>{node.title}</span>
            </div>
            {node.subtitle && (
              <div style={{ marginTop: 6, fontSize: 12.5, color: 'var(--craft-text-1)', lineHeight: 1.45 }}>
                {node.subtitle}
              </div>
            )}
            {node.content}
          </div>
        );
      })}

      <div
        style={{
          position: 'absolute',
          bottom: 14,
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          padding: '5px 10px',
          borderRadius: 10,
          background: 'rgba(17, 19, 24, 0.9)',
          border: '1px solid var(--craft-border-2)',
          backdropFilter: 'blur(12px)',
          zIndex: 8
        }}
      >
        <button
          type="button"
          onClick={() => {
            const cw = hostRef.current?.clientWidth || 0;
            setNodes(cw > 0 ? fitNodesToWidth(initialNodes, cw) : initialNodes);
          }}
          style={{
            border: 0,
            background: 'var(--craft-bg-2)',
            color: 'var(--craft-text-1)',
            fontSize: 11.5,
            padding: '4px 10px',
            borderRadius: 6,
            cursor: 'pointer'
          }}
        >
          对齐复位
        </button>
        <span style={{ fontFamily: 'var(--craft-font-mono)', fontSize: 11, color: 'var(--craft-text-3)' }}>
          DRAG ANY NODE · 60FPS SVG
        </span>
      </div>
    </div>
  );
}
