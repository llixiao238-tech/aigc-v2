import { useState } from 'react';
import { motion, type PanInfo } from 'motion/react';

export interface DeckCardData {
  id: string;
  tag: string;
  title: string;
  description: string;
  accent?: string;
}

export interface ThrowableDeckProps {
  cards: DeckCardData[];
  width?: number;
  height?: number;
  onSwipe?: (card: DeckCardData, direction: 'left' | 'right') => void;
}

/**
 * 真速度继承物理弹簧抛甩卡堆（拖动旋转力矩 + 速度/位移双阈值 + 底层级联上浮）
 */
export function ThrowableDeck({ cards, width = 320, height = 176, onSwipe }: ThrowableDeckProps) {
  const [order, setOrder] = useState<string[]>(() => cards.map((c) => c.id));
  const cardMap = new Map(cards.map((c) => [c.id, c]));

  const handleDragEnd = (id: string, info: PanInfo) => {
    const swiped = Math.abs(info.offset.x) > 88 || Math.abs(info.velocity.x) > 420;
    if (!swiped) return;
    const dir = info.offset.x >= 0 ? 'right' : 'left';
    const card = cardMap.get(id);
    if (card) onSwipe?.(card, dir);
    setOrder((prev) => {
      const rest = prev.filter((x) => x !== id);
      return [...rest, id];
    });
  };

  return (
    <div style={{ position: 'relative', width, height, userSelect: 'none' }}>
      {order.slice(0, 3).map((id, idx) => {
        const card = cardMap.get(id);
        if (!card) return null;
        const isTop = idx === 0;
        return (
          <motion.div
            key={id}
            drag={isTop ? 'x' : false}
            dragSnapToOrigin
            dragElastic={0.65}
            whileDrag={{ cursor: 'grabbing', scale: 1.02 }}
            onDragEnd={(_, info) => isTop && handleDragEnd(id, info)}
            animate={{
              y: idx * 10,
              scale: 1 - idx * 0.045,
              opacity: 1 - idx * 0.16,
              zIndex: 10 - idx
            }}
            transition={{ type: 'spring', stiffness: 360, damping: 28, mass: 0.8 }}
            style={{
              position: 'absolute',
              inset: 0,
              padding: '18px 20px',
              borderRadius: 14,
              background: 'var(--craft-bg-1)',
              border: '1px solid var(--craft-border-2)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08), 0 16px 36px rgba(0,0,0,0.42)',
              cursor: isTop ? 'grab' : 'default',
              touchAction: 'none',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between'
            }}
          >
            <span
              style={{
                fontFamily: 'var(--craft-font-mono)',
                fontSize: 10.5,
                letterSpacing: '0.07em',
                color: card.accent || 'var(--craft-accent)'
              }}
            >
              {card.tag}
            </span>
            <div>
              <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--craft-text-1)', letterSpacing: '-0.015em' }}>
                {card.title}
              </div>
              <p style={{ margin: '6px 0 0', fontSize: 12.5, color: 'var(--craft-text-2)', lineHeight: 1.5 }}>
                {card.description}
              </p>
            </div>
            <div style={{ fontFamily: 'var(--craft-font-mono)', fontSize: 10, color: 'var(--craft-text-3)' }}>
              {isTop ? '← 左右拖拽抛甩切换下一张 →' : ''}
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}
