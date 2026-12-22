import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { resolveMediaUrl } from '../lib/mediaUrl'

export interface ProgressiveImageProps {
  src: string
  alt: string
  className?: string
  lqip?: string
  priority?: boolean
  draggable?: boolean
  style?: CSSProperties
}

/**
 * 零加载感渐进式图像组件：
 * - 0ms 呈现 24px WebP LQIP 模糊底图（无黑屏/白闪）
 * - 命中浏览器缓存时立即清晰显示（不重复播淡入动画）
 * - 首次加载完成先调用 img.decode() 避免大图拉窗帘解码闪烁，再平滑淡入
 */
export default function ProgressiveImage({
  src,
  alt,
  className = '',
  lqip,
  priority = false,
  draggable = false,
  style,
}: ProgressiveImageProps) {
  const resolvedSrc = resolveMediaUrl(src)
  const imgRef = useRef<HTMLImageElement>(null)
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null)
  const loaded = loadedSrc === resolvedSrc

  useLayoutEffect(() => {
    const el = imgRef.current
    if (el && el.complete && el.naturalWidth > 0) {
      setLoadedSrc(resolvedSrc)
    }
  }, [resolvedSrc])

  const handleLoad = useCallback(() => {
    const el = imgRef.current
    const finish = () => setLoadedSrc(resolvedSrc)
    if (el && typeof el.decode === 'function') {
      el.decode().then(finish, finish)
    } else {
      finish()
    }
  }, [resolvedSrc])

  const imgExtraProps = priority ? { fetchPriority: 'high' as const } : {}

  return (
    <span className={`pimg-shell ${className}`} style={style}>
      {lqip && (
        <span
          className={`pimg-lqip ${loaded ? 'is-hidden' : ''}`}
          style={{ backgroundImage: `url("${lqip}")` }}
          aria-hidden="true"
        />
      )}
      <img
        ref={imgRef}
        className={`pimg-img ${loaded ? 'is-loaded' : ''}`}
        src={resolvedSrc}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        draggable={draggable}
        onLoad={handleLoad}
        onError={() => setLoadedSrc(resolvedSrc)}
        {...imgExtraProps}
      />
    </span>
  )
}
