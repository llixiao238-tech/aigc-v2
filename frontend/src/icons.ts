/**
 * Icon mapping layer - Lucide names -> Phosphor Icons
 * All consumers import from here so the underlying library can be swapped in one place.
 */
import type { Icon } from '@phosphor-icons/react'

// Phosphor exports each icon as a React component (FC<IconProps>)
// We re-export under Lucide-compatible names so call-sites don't need to change.
export {
  Copy,
  DotsThreeVertical as MoreVertical,
  UploadSimple as Upload,
  Image as ImageIcon,
  VideoCamera as Video,
  Sparkle as Sparkles,
  MagicWand as Wand2,
  X,
  Check,
  Plus,
  CaretUp as ChevronUp,
  CaretDown as ChevronDown,
  CaretLeft as ChevronLeft,
  CaretRight as ChevronRight,
  WarningCircle as AlertCircle,
  Download,
  Trash as Trash2,
  BookmarkSimple as Bookmark,
  Play,
  ArrowsOutSimple as Maximize2,
  FilmSlate as Clapperboard,
  Pause,
  SkipBack,
  SkipForward,
  CheckSquare,
  ChatTeardropText as MessageSquare,
  SlidersHorizontal,
  ArrowLeft,
  Cube as Box,
  CircleNotch as Loader2,
  PencilSimple as PencilLine,
  Minus,
  Info,
  ListBullets as List,
  SquaresFour as LayoutGrid,
  PaperPlaneRight as Send,
  Lightning as Zap,
  Crosshair,
  Coins,
} from '@phosphor-icons/react'

// Re-export the Icon type for downstream use
export type { Icon, IconProps } from '@phosphor-icons/react'
