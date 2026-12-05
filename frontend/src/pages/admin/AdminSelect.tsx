import { AppleSelect } from '../../components/ui/apple-ui'

/**
 * 管理后台下拉选择器：直接复用 AppleSelect，
 * 保证触发器、浮层、选中态与全站下拉栏完全一致。
 * 传入 height ≤ 34 时自动切换为紧凑尺寸。
 */
export function AdminSelect<T extends string>({
  options, value, onChange, placeholder, style, width,
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
  placeholder?: string
  style?: React.CSSProperties
  width?: number | string
}) {
  const { height, ...rest } = style || {}
  const compact = typeof height === 'number' && height <= 34

  return (
    <AppleSelect
      options={options}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      size={compact ? 'sm' : 'md'}
      portal
      style={{ width, ...rest }}
    />
  )
}
