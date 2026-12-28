/* ============================================================================
   flow Home — 聚焦影视专业词库全量数据（570 条 · 10 维影视标签 × 严格单维基础/多维混合，按需动态懒加载）
   ============================================================================ */

import {
  AGENT_REF_GROUPS,
  CINEMA_DIMENSIONS,
  CINEMA_DIMENSION_MAP,
  STYLE_TIERS,
  STYLE_TIER_MAP,
  formatAgentRefSnippet,
  type AgentRefDemo,
  type AgentRefGroupKey,
  type AgentRefPreset,
  type CinemaDimensionKey,
  type HomeUserRef,
  type StyleTierKey,
} from './homeData'

export {
  AGENT_REF_GROUPS,
  CINEMA_DIMENSIONS,
  CINEMA_DIMENSION_MAP,
  STYLE_TIERS,
  STYLE_TIER_MAP,
  formatAgentRefSnippet,
  type AgentRefDemo,
  type AgentRefGroupKey,
  type AgentRefPreset,
  type CinemaDimensionKey,
  type HomeUserRef,
  type StyleTierKey,
}

export const AGENT_REF_PRESETS: AgentRefPreset[] = [
  {
    "id": "ec-aerial",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "机位",
    "label": "高空航拍 Aerial",
    "dimensions": [
      "angle",
      "movement",
      "shotSize"
    ],
    "tagline": "高空俯瞰大尺度地貌与空间格局，呈现宏阔航拍视野",
    "summary": "高空俯瞰大尺度地貌与空间格局，呈现宏阔航拍视野",
    "description": "高空俯瞰大尺度地貌与空间格局，呈现宏阔航拍视野",
    "promptText": "高空航拍 Aerial：高空俯瞰大尺度地貌与空间格局，呈现宏阔航拍视野",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/aerial/cover.mp4",
        "caption": "高空航拍 Aerial · 代表动态",
        "note": "Eyecannndy · 1000×563 · 34 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/aerial/card-1.mp4",
        "caption": "高空航拍 Aerial · 参考 1",
        "note": "Eyecannndy · 800×450 · 36 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/aerial/card-2.mp4",
        "caption": "高空航拍 Aerial · 参考 2",
        "note": "Eyecannndy · 800×400 · 39 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/aerial/card-3.mp4",
        "caption": "高空航拍 Aerial · 参考 3",
        "note": "Eyecannndy · 750×409 · 97 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/aerial/card-4.mp4",
        "caption": "高空航拍 Aerial · 参考 4",
        "note": "Eyecannndy · 700×394 · 75 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/aerial/card-5.mp4",
        "caption": "高空航拍 Aerial · 参考 5",
        "note": "Eyecannndy · 540×400 · 82 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/aerial/card-6.mp4",
        "caption": "高空航拍 Aerial · 参考 6",
        "note": "Eyecannndy · 600×338 · 68 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/aerial/card-7.mp4",
        "caption": "高空航拍 Aerial · 参考 7",
        "note": "Eyecannndy · 600×338 · 66 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/aerial/card-8.mp4",
        "caption": "高空航拍 Aerial · 参考 8",
        "note": "Eyecannndy · 600×338 · 73 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-arc-movement",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "弧线环绕 Arc Movement",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "摄影机以主体为圆心平稳弧线绕行，立体刻画空间与轮廓",
    "summary": "摄影机以主体为圆心平稳弧线绕行，立体刻画空间与轮廓",
    "description": "摄影机以主体为圆心平稳弧线绕行，立体刻画空间与轮廓",
    "promptText": "弧线环绕 Arc Movement：摄影机以主体为圆心平稳弧线绕行，立体刻画空间与轮廓",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/arc-movement/cover.mp4",
        "caption": "弧线环绕 Arc Movement · 代表动态",
        "note": "Eyecannndy · 800×450 · 297 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/arc-movement/card-1.mp4",
        "caption": "弧线环绕 Arc Movement · 参考 1",
        "note": "Eyecannndy · 1044×576 · 64 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/arc-movement/card-2.mp4",
        "caption": "弧线环绕 Arc Movement · 参考 2",
        "note": "Eyecannndy · 958×536 · 39 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/arc-movement/card-3.mp4",
        "caption": "弧线环绕 Arc Movement · 参考 3",
        "note": "Eyecannndy · 600×439 · 102 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/arc-movement/card-4.mp4",
        "caption": "弧线环绕 Arc Movement · 参考 4",
        "note": "Eyecannndy · 640×358 · 105 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/arc-movement/card-5.mp4",
        "caption": "弧线环绕 Arc Movement · 参考 5",
        "note": "Eyecannndy · 480×360 · 76 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/arc-movement/card-6.mp4",
        "caption": "弧线环绕 Arc Movement · 参考 6",
        "note": "Eyecannndy · 480×294 · 34 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/arc-movement/card-7.mp4",
        "caption": "弧线环绕 Arc Movement · 参考 7",
        "note": "Eyecannndy · 500×281 · 158 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/arc-movement/card-8.mp4",
        "caption": "弧线环绕 Arc Movement · 参考 8",
        "note": "Eyecannndy · 500×281 · 103 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-camera-roll",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "旋转滚镜 Camera Roll",
    "dimensions": [
      "movement",
      "angle"
    ],
    "tagline": "摄影机绕光轴旋转翻滚，制造失重、眩晕与先锋张力",
    "summary": "摄影机绕光轴旋转翻滚，制造失重、眩晕与先锋张力",
    "description": "摄影机绕光轴旋转翻滚，制造失重、眩晕与先锋张力",
    "promptText": "旋转滚镜 Camera Roll：摄影机绕光轴旋转翻滚，制造失重、眩晕与先锋张力",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/camera-roll/cover.mp4",
        "caption": "旋转滚镜 Camera Roll · 代表动态",
        "note": "Eyecannndy · 800×450 · 51 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/camera-roll/card-1.mp4",
        "caption": "旋转滚镜 Camera Roll · 参考 1",
        "note": "Eyecannndy · 1044×576 · 59 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/camera-roll/card-2.mp4",
        "caption": "旋转滚镜 Camera Roll · 参考 2",
        "note": "Eyecannndy · 800×450 · 61 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/camera-roll/card-3.mp4",
        "caption": "旋转滚镜 Camera Roll · 参考 3",
        "note": "Eyecannndy · 800×450 · 21 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/camera-roll/card-4.mp4",
        "caption": "旋转滚镜 Camera Roll · 参考 4",
        "note": "Eyecannndy · 800×450 · 44 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/camera-roll/card-5.mp4",
        "caption": "旋转滚镜 Camera Roll · 参考 5",
        "note": "Eyecannndy · 705×435 · 113 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/camera-roll/card-6.mp4",
        "caption": "旋转滚镜 Camera Roll · 参考 6",
        "note": "Eyecannndy · 700×394 · 106 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/camera-roll/card-7.mp4",
        "caption": "旋转滚镜 Camera Roll · 参考 7",
        "note": "Eyecannndy · 700×394 · 32 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/camera-roll/card-8.mp4",
        "caption": "旋转滚镜 Camera Roll · 参考 8",
        "note": "Eyecannndy · 540×432 · 33 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-dolly-shot",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "轨道推拉 Dolly Shot",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "摄影机沿轨道平稳前后移动，保持自然空间透视纵深",
    "summary": "摄影机沿轨道平稳前后移动，保持自然空间透视纵深",
    "description": "摄影机沿轨道平稳前后移动，保持自然空间透视纵深",
    "promptText": "轨道推拉 Dolly Shot：摄影机沿轨道平稳前后移动，保持自然空间透视纵深",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/dolly-shot/cover.mp4",
        "caption": "轨道推拉 Dolly Shot · 代表动态",
        "note": "Eyecannndy · 908×546 · 76 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/dolly-shot/card-1.mp4",
        "caption": "轨道推拉 Dolly Shot · 参考 1",
        "note": "Eyecannndy · 1056×770 · 42 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/dolly-shot/card-2.mp4",
        "caption": "轨道推拉 Dolly Shot · 参考 2",
        "note": "Eyecannndy · 800×550 · 85 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/dolly-shot/card-3.mp4",
        "caption": "轨道推拉 Dolly Shot · 参考 3",
        "note": "Eyecannndy · 700×512 · 114 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/dolly-shot/card-4.mp4",
        "caption": "轨道推拉 Dolly Shot · 参考 4",
        "note": "Eyecannndy · 705×435 · 100 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/dolly-shot/card-5.mp4",
        "caption": "轨道推拉 Dolly Shot · 参考 5",
        "note": "Eyecannndy · 640×466 · 79 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/dolly-shot/card-6.mp4",
        "caption": "轨道推拉 Dolly Shot · 参考 6",
        "note": "Eyecannndy · 600×423 · 96 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/dolly-shot/card-7.mp4",
        "caption": "轨道推拉 Dolly Shot · 参考 7",
        "note": "Eyecannndy · 640×338 · 110 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/dolly-shot/card-8.mp4",
        "caption": "轨道推拉 Dolly Shot · 参考 8",
        "note": "Eyecannndy · 550×383 · 100 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-dolly-zoom",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "希区柯克变焦 Dolly Zoom",
    "dimensions": [
      "movement",
      "lens",
      "composition"
    ],
    "tagline": "轨道推进同时反向变焦，主体恒定而背景剧烈拉伸扭曲",
    "summary": "轨道推进同时反向变焦，主体恒定而背景剧烈拉伸扭曲",
    "description": "轨道推进同时反向变焦，主体恒定而背景剧烈拉伸扭曲",
    "promptText": "希区柯克变焦 Dolly Zoom：轨道推进同时反向变焦，主体恒定而背景剧烈拉伸扭曲",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/dolly-zoom/cover.mp4",
        "caption": "希区柯克变焦 Dolly Zoom · 代表动态",
        "note": "Eyecannndy · 640×358 · 71 帧动态 WebP"
      },
      {
        "id": "vs-std",
        "url": "/vs-assets/camera-movement/dolly-zoom.mp4",
        "caption": "标准概念示意",
        "note": "干净单变量参考示例"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/dolly-zoom/card-1.mp4",
        "caption": "希区柯克变焦 Dolly Zoom · 参考 1",
        "note": "Eyecannndy · 954×530 · 28 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/dolly-zoom/card-2.mp4",
        "caption": "希区柯克变焦 Dolly Zoom · 参考 2",
        "note": "Eyecannndy · 800×604 · 67 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/dolly-zoom/card-3.mp4",
        "caption": "希区柯克变焦 Dolly Zoom · 参考 3",
        "note": "Eyecannndy · 600×338 · 29 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/dolly-zoom/card-4.mp4",
        "caption": "希区柯克变焦 Dolly Zoom · 参考 4",
        "note": "Eyecannndy · 563×317 · 39 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/dolly-zoom/card-5.mp4",
        "caption": "希区柯克变焦 Dolly Zoom · 参考 5",
        "note": "Eyecannndy · 640×264 · 123 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/dolly-zoom/card-6.mp4",
        "caption": "希区柯克变焦 Dolly Zoom · 参考 6",
        "note": "Eyecannndy · 600×252 · 244 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/dolly-zoom/card-7.mp4",
        "caption": "希区柯克变焦 Dolly Zoom · 参考 7",
        "note": "Eyecannndy · 480×270 · 119 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/dolly-zoom/card-8.mp4",
        "caption": "希区柯克变焦 Dolly Zoom · 参考 8",
        "note": "Eyecannndy · 402×301 · 36 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-double-dolly",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "双轨漂浮 Double Dolly",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "斯派克·李式主体与摄影机同轨同步移动，呈现超现实悬浮感",
    "summary": "斯派克·李式主体与摄影机同轨同步移动，呈现超现实悬浮感",
    "description": "斯派克·李式主体与摄影机同轨同步移动，呈现超现实悬浮感",
    "promptText": "双轨漂浮 Double Dolly：斯派克·李式主体与摄影机同轨同步移动，呈现超现实悬浮感",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/double-dolly/cover.mp4",
        "caption": "双轨漂浮 Double Dolly · 代表动态",
        "note": "Eyecannndy · 1300×731 · 32 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/double-dolly/card-1.mp4",
        "caption": "双轨漂浮 Double Dolly · 参考 1",
        "note": "Eyecannndy · 1036×574 · 17 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/double-dolly/card-2.mp4",
        "caption": "双轨漂浮 Double Dolly · 参考 2",
        "note": "Eyecannndy · 1036×574 · 20 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/double-dolly/card-3.mp4",
        "caption": "双轨漂浮 Double Dolly · 参考 3",
        "note": "Eyecannndy · 954×530 · 19 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/double-dolly/card-4.mp4",
        "caption": "双轨漂浮 Double Dolly · 参考 4",
        "note": "Eyecannndy · 800×557 · 37 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/double-dolly/card-5.mp4",
        "caption": "双轨漂浮 Double Dolly · 参考 5",
        "note": "Eyecannndy · 704×482 · 45 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/double-dolly/card-6.mp4",
        "caption": "双轨漂浮 Double Dolly · 参考 6",
        "note": "Eyecannndy · 540×400 · 83 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/double-dolly/card-7.mp4",
        "caption": "双轨漂浮 Double Dolly · 参考 7",
        "note": "Eyecannndy · 480×298 · 51 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/double-dolly/card-8.mp4",
        "caption": "双轨漂浮 Double Dolly · 参考 8",
        "note": "Eyecannndy · 500×281 · 126 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-first-person-pov",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "机位",
    "label": "第一人称主观视角 POV",
    "dimensions": [
      "angle",
      "movement"
    ],
    "tagline": "以角色双眼高度代入现场视角，增强沉浸参与与临场张力",
    "summary": "以角色双眼高度代入现场视角，增强沉浸参与与临场张力",
    "description": "以角色双眼高度代入现场视角，增强沉浸参与与临场张力",
    "promptText": "第一人称主观视角 POV：以角色双眼高度代入现场视角，增强沉浸参与与临场张力",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/first-person-pov/cover.mp4",
        "caption": "第一人称主观视角 POV · 代表动态",
        "note": "Eyecannndy · 800×450 · 38 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/first-person-pov/card-1.mp4",
        "caption": "第一人称主观视角 POV · 参考 1",
        "note": "Eyecannndy · 800×557 · 64 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/first-person-pov/card-2.mp4",
        "caption": "第一人称主观视角 POV · 参考 2",
        "note": "Eyecannndy · 800×450 · 44 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/first-person-pov/card-3.mp4",
        "caption": "第一人称主观视角 POV · 参考 3",
        "note": "Eyecannndy · 800×442 · 94 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/first-person-pov/card-4.mp4",
        "caption": "第一人称主观视角 POV · 参考 4",
        "note": "Eyecannndy · 700×394 · 70 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/first-person-pov/card-5.mp4",
        "caption": "第一人称主观视角 POV · 参考 5",
        "note": "Eyecannndy · 600×418 · 62 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/first-person-pov/card-6.mp4",
        "caption": "第一人称主观视角 POV · 参考 6",
        "note": "Eyecannndy · 540×420 · 60 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/first-person-pov/card-7.mp4",
        "caption": "第一人称主观视角 POV · 参考 7",
        "note": "Eyecannndy · 540×420 · 60 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/first-person-pov/card-8.mp4",
        "caption": "第一人称主观视角 POV · 参考 8",
        "note": "Eyecannndy · 700×294 · 84 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-fixed-camera",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "固定机位 Fixed Camera",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "摄影机完全锁定静止不动，依靠画内调度与时间流动叙事",
    "summary": "摄影机完全锁定静止不动，依靠画内调度与时间流动叙事",
    "description": "摄影机完全锁定静止不动，依靠画内调度与时间流动叙事",
    "promptText": "固定机位 Fixed Camera：摄影机完全锁定静止不动，依靠画内调度与时间流动叙事",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/fixed-camera/cover.mp4",
        "caption": "固定机位 Fixed Camera · 代表动态",
        "note": "Eyecannndy · 800×450 · 54 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/fixed-camera/card-1.mp4",
        "caption": "固定机位 Fixed Camera · 参考 1",
        "note": "Eyecannndy · 800×560 · 51 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/fixed-camera/card-2.mp4",
        "caption": "固定机位 Fixed Camera · 参考 2",
        "note": "Eyecannndy · 800×450 · 49 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/fixed-camera/card-3.mp4",
        "caption": "固定机位 Fixed Camera · 参考 3",
        "note": "Eyecannndy · 700×394 · 54 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/fixed-camera/card-4.mp4",
        "caption": "固定机位 Fixed Camera · 参考 4",
        "note": "Eyecannndy · 700×371 · 88 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/fixed-camera/card-5.mp4",
        "caption": "固定机位 Fixed Camera · 参考 5",
        "note": "Eyecannndy · 600×338 · 144 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/fixed-camera/card-6.mp4",
        "caption": "固定机位 Fixed Camera · 参考 6",
        "note": "Eyecannndy · 600×338 · 14 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/fixed-camera/card-7.mp4",
        "caption": "固定机位 Fixed Camera · 参考 7",
        "note": "Eyecannndy · 600×338 · 56 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/fixed-camera/card-8.mp4",
        "caption": "固定机位 Fixed Camera · 参考 8",
        "note": "Eyecannndy · 600×324 · 46 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-fpv-drone",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "FPV 穿梭机 FPV Drone",
    "dimensions": [
      "movement",
      "angle",
      "lens"
    ],
    "tagline": "第一人称高速穿越狭缝与起伏地形，带来极致失重速度感",
    "summary": "第一人称高速穿越狭缝与起伏地形，带来极致失重速度感",
    "description": "第一人称高速穿越狭缝与起伏地形，带来极致失重速度感",
    "promptText": "FPV 穿梭机 FPV Drone：第一人称高速穿越狭缝与起伏地形，带来极致失重速度感",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/fpv-drone/cover.mp4",
        "caption": "FPV 穿梭机 FPV Drone · 代表动态",
        "note": "Eyecannndy · 800×450 · 36 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/fpv-drone/card-1.mp4",
        "caption": "FPV 穿梭机 FPV Drone · 参考 1",
        "note": "Eyecannndy · 700×490 · 59 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/fpv-drone/card-2.mp4",
        "caption": "FPV 穿梭机 FPV Drone · 参考 2",
        "note": "Eyecannndy · 800×400 · 39 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/fpv-drone/card-3.mp4",
        "caption": "FPV 穿梭机 FPV Drone · 参考 3",
        "note": "Eyecannndy · 600×453 · 70 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/fpv-drone/card-4.mp4",
        "caption": "FPV 穿梭机 FPV Drone · 参考 4",
        "note": "Eyecannndy · 600×338 · 58 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/fpv-drone/card-5.mp4",
        "caption": "FPV 穿梭机 FPV Drone · 参考 5",
        "note": "Eyecannndy · 600×338 · 62 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/fpv-drone/card-6.mp4",
        "caption": "FPV 穿梭机 FPV Drone · 参考 6",
        "note": "Eyecannndy · 600×338 · 49 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/fpv-drone/card-7.mp4",
        "caption": "FPV 穿梭机 FPV Drone · 参考 7",
        "note": "Eyecannndy · 600×338 · 90 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/fpv-drone/card-8.mp4",
        "caption": "FPV 穿梭机 FPV Drone · 参考 8",
        "note": "Eyecannndy · 600×252 · 159 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-locked-on",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "主体锁定追踪 Locked-On",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "画面将运动主体死死锚定在中心，背景随动作剧烈晃动",
    "summary": "画面将运动主体死死锚定在中心，背景随动作剧烈晃动",
    "description": "画面将运动主体死死锚定在中心，背景随动作剧烈晃动",
    "promptText": "主体锁定追踪 Locked-On：画面将运动主体死死锚定在中心，背景随动作剧烈晃动",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/locked-on/cover.mp4",
        "caption": "主体锁定追踪 Locked-On · 代表动态",
        "note": "Eyecannndy · 800×450 · 38 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/locked-on/card-1.mp4",
        "caption": "主体锁定追踪 Locked-On · 参考 1",
        "note": "Eyecannndy · 800×557 · 27 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/locked-on/card-2.mp4",
        "caption": "主体锁定追踪 Locked-On · 参考 2",
        "note": "Eyecannndy · 800×450 · 39 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/locked-on/card-3.mp4",
        "caption": "主体锁定追踪 Locked-On · 参考 3",
        "note": "Eyecannndy · 700×487 · 59 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/locked-on/card-4.mp4",
        "caption": "主体锁定追踪 Locked-On · 参考 4",
        "note": "Eyecannndy · 700×487 · 71 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/locked-on/card-5.mp4",
        "caption": "主体锁定追踪 Locked-On · 参考 5",
        "note": "Eyecannndy · 700×394 · 42 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/locked-on/card-6.mp4",
        "caption": "主体锁定追踪 Locked-On · 参考 6",
        "note": "Eyecannndy · 600×338 · 54 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/locked-on/card-7.mp4",
        "caption": "主体锁定追踪 Locked-On · 参考 7",
        "note": "Eyecannndy · 600×338 · 147 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/locked-on/card-8.mp4",
        "caption": "主体锁定追踪 Locked-On · 参考 8",
        "note": "Eyecannndy · 600×338 · 158 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-pan",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "水平摇镜 Pan",
    "dimensions": [
      "movement"
    ],
    "tagline": "机位原地水平左右转动，平稳衔接空间线索与视线方向",
    "summary": "机位原地水平左右转动，平稳衔接空间线索与视线方向",
    "description": "机位原地水平左右转动，平稳衔接空间线索与视线方向",
    "promptText": "水平摇镜 Pan：机位原地水平左右转动，平稳衔接空间线索与视线方向",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/pan/cover.mp4",
        "caption": "水平摇镜 Pan · 代表动态",
        "note": "Eyecannndy · 800×463 · 58 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/pan/card-1.mp4",
        "caption": "水平摇镜 Pan · 参考 1",
        "note": "Eyecannndy · 800×560 · 37 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/pan/card-2.mp4",
        "caption": "水平摇镜 Pan · 参考 2",
        "note": "Eyecannndy · 840×444 · 28 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/pan/card-3.mp4",
        "caption": "水平摇镜 Pan · 参考 3",
        "note": "Eyecannndy · 800×450 · 83 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/pan/card-4.mp4",
        "caption": "水平摇镜 Pan · 参考 4",
        "note": "Eyecannndy · 700×394 · 41 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/pan/card-5.mp4",
        "caption": "水平摇镜 Pan · 参考 5",
        "note": "Eyecannndy · 600×450 · 124 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/pan/card-6.mp4",
        "caption": "水平摇镜 Pan · 参考 6",
        "note": "Eyecannndy · 700×294 · 165 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/pan/card-7.mp4",
        "caption": "水平摇镜 Pan · 参考 7",
        "note": "Eyecannndy · 700×294 · 259 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/pan/card-8.mp4",
        "caption": "水平摇镜 Pan · 参考 8",
        "note": "Eyecannndy · 600×338 · 96 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-pass-through",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "穿越转场 Pass-Through",
    "dimensions": [
      "movement",
      "editing"
    ],
    "tagline": "镜头穿过门窗、孔洞或前景遮挡物，丝滑进入全新空间",
    "summary": "镜头穿过门窗、孔洞或前景遮挡物，丝滑进入全新空间",
    "description": "镜头穿过门窗、孔洞或前景遮挡物，丝滑进入全新空间",
    "promptText": "穿越转场 Pass-Through：镜头穿过门窗、孔洞或前景遮挡物，丝滑进入全新空间",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/pass-through/cover.mp4",
        "caption": "穿越转场 Pass-Through · 代表动态",
        "note": "Eyecannndy · 800×450 · 41 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/pass-through/card-1.mp4",
        "caption": "穿越转场 Pass-Through · 参考 1",
        "note": "Eyecannndy · 700×487 · 115 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/pass-through/card-2.mp4",
        "caption": "穿越转场 Pass-Through · 参考 2",
        "note": "Eyecannndy · 700×467 · 83 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/pass-through/card-3.mp4",
        "caption": "穿越转场 Pass-Through · 参考 3",
        "note": "Eyecannndy · 700×420 · 106 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/pass-through/card-4.mp4",
        "caption": "穿越转场 Pass-Through · 参考 4",
        "note": "Eyecannndy · 700×420 · 119 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/pass-through/card-5.mp4",
        "caption": "穿越转场 Pass-Through · 参考 5",
        "note": "Eyecannndy · 700×394 · 74 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/pass-through/card-6.mp4",
        "caption": "穿越转场 Pass-Through · 参考 6",
        "note": "Eyecannndy · 700×394 · 70 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/pass-through/card-7.mp4",
        "caption": "穿越转场 Pass-Through · 参考 7",
        "note": "Eyecannndy · 800×336 · 99 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/pass-through/card-8.mp4",
        "caption": "穿越转场 Pass-Through · 参考 8",
        "note": "Eyecannndy · 700×349 · 256 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-pedestal",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "垂直升降 Pedestal",
    "dimensions": [
      "movement",
      "angle"
    ],
    "tagline": "摄影机机身垂直匀速上下升降，保持俯仰角不变揭示层次",
    "summary": "摄影机机身垂直匀速上下升降，保持俯仰角不变揭示层次",
    "description": "摄影机机身垂直匀速上下升降，保持俯仰角不变揭示层次",
    "promptText": "垂直升降 Pedestal：摄影机机身垂直匀速上下升降，保持俯仰角不变揭示层次",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/pedestal/cover.mp4",
        "caption": "垂直升降 Pedestal · 代表动态",
        "note": "Eyecannndy · 800×450 · 76 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/pedestal/card-1.mp4",
        "caption": "垂直升降 Pedestal · 参考 1",
        "note": "Eyecannndy · 840×444 · 57 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/pedestal/card-2.mp4",
        "caption": "垂直升降 Pedestal · 参考 2",
        "note": "Eyecannndy · 800×450 · 104 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/pedestal/card-3.mp4",
        "caption": "垂直升降 Pedestal · 参考 3",
        "note": "Eyecannndy · 800×434 · 35 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/pedestal/card-4.mp4",
        "caption": "垂直升降 Pedestal · 参考 4",
        "note": "Eyecannndy · 750×401 · 65 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/pedestal/card-5.mp4",
        "caption": "垂直升降 Pedestal · 参考 5",
        "note": "Eyecannndy · 700×394 · 99 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/pedestal/card-6.mp4",
        "caption": "垂直升降 Pedestal · 参考 6",
        "note": "Eyecannndy · 700×294 · 84 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/pedestal/card-7.mp4",
        "caption": "垂直升降 Pedestal · 参考 7",
        "note": "Eyecannndy · 600×338 · 83 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/pedestal/card-8.mp4",
        "caption": "垂直升降 Pedestal · 参考 8",
        "note": "Eyecannndy · 600×338 · 188 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-shaky-cam",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "剧烈手持 Shaky Cam",
    "dimensions": [
      "movement",
      "vfx"
    ],
    "tagline": "刻意保留大幅呼吸感与晃动抖动，渲染紧迫危机与纪实临场",
    "summary": "刻意保留大幅呼吸感与晃动抖动，渲染紧迫危机与纪实临场",
    "description": "刻意保留大幅呼吸感与晃动抖动，渲染紧迫危机与纪实临场",
    "promptText": "剧烈手持 Shaky Cam：刻意保留大幅呼吸感与晃动抖动，渲染紧迫危机与纪实临场",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/shaky-cam/cover.mp4",
        "caption": "剧烈手持 Shaky Cam · 代表动态",
        "note": "Eyecannndy · 800×450 · 61 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/shaky-cam/card-1.mp4",
        "caption": "剧烈手持 Shaky Cam · 参考 1",
        "note": "Eyecannndy · 800×600 · 65 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/shaky-cam/card-2.mp4",
        "caption": "剧烈手持 Shaky Cam · 参考 2",
        "note": "Eyecannndy · 800×560 · 60 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/shaky-cam/card-3.mp4",
        "caption": "剧烈手持 Shaky Cam · 参考 3",
        "note": "Eyecannndy · 800×450 · 43 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/shaky-cam/card-4.mp4",
        "caption": "剧烈手持 Shaky Cam · 参考 4",
        "note": "Eyecannndy · 700×394 · 78 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/shaky-cam/card-5.mp4",
        "caption": "剧烈手持 Shaky Cam · 参考 5",
        "note": "Eyecannndy · 600×450 · 61 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/shaky-cam/card-6.mp4",
        "caption": "剧烈手持 Shaky Cam · 参考 6",
        "note": "Eyecannndy · 600×445 · 91 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/shaky-cam/card-7.mp4",
        "caption": "剧烈手持 Shaky Cam · 参考 7",
        "note": "Eyecannndy · 600×445 · 56 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/shaky-cam/card-8.mp4",
        "caption": "剧烈手持 Shaky Cam · 参考 8",
        "note": "Eyecannndy · 540×450 · 36 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-snorricam",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "胸挂锁定 Snorricam",
    "dimensions": [
      "movement",
      "angle",
      "composition"
    ],
    "tagline": "机位固定在演员身上正对面部，主体静止而世界摇曳倾覆",
    "summary": "机位固定在演员身上正对面部，主体静止而世界摇曳倾覆",
    "description": "机位固定在演员身上正对面部，主体静止而世界摇曳倾覆",
    "promptText": "胸挂锁定 Snorricam：机位固定在演员身上正对面部，主体静止而世界摇曳倾覆",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/snorricam/cover.mp4",
        "caption": "胸挂锁定 Snorricam · 代表动态",
        "note": "Eyecannndy · 700×394 · 44 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/snorricam/card-1.mp4",
        "caption": "胸挂锁定 Snorricam · 参考 1",
        "note": "Eyecannndy · 800×533 · 86 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/snorricam/card-2.mp4",
        "caption": "胸挂锁定 Snorricam · 参考 2",
        "note": "Eyecannndy · 700×467 · 95 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/snorricam/card-3.mp4",
        "caption": "胸挂锁定 Snorricam · 参考 3",
        "note": "Eyecannndy · 600×441 · 92 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/snorricam/card-4.mp4",
        "caption": "胸挂锁定 Snorricam · 参考 4",
        "note": "Eyecannndy · 640×340 · 175 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/snorricam/card-5.mp4",
        "caption": "胸挂锁定 Snorricam · 参考 5",
        "note": "Eyecannndy · 640×340 · 107 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/snorricam/card-6.mp4",
        "caption": "胸挂锁定 Snorricam · 参考 6",
        "note": "Eyecannndy · 550×326 · 120 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/snorricam/card-7.mp4",
        "caption": "胸挂锁定 Snorricam · 参考 7",
        "note": "Eyecannndy · 640×272 · 111 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/snorricam/card-8.mp4",
        "caption": "胸挂锁定 Snorricam · 参考 8",
        "note": "Eyecannndy · 640×272 · 103 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-tilt",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "垂直俯仰 Tilt",
    "dimensions": [
      "movement",
      "angle"
    ],
    "tagline": "机位原地上下仰俯摇动，自下而上揭示高度或自上而下压迫",
    "summary": "机位原地上下仰俯摇动，自下而上揭示高度或自上而下压迫",
    "description": "机位原地上下仰俯摇动，自下而上揭示高度或自上而下压迫",
    "promptText": "垂直俯仰 Tilt：机位原地上下仰俯摇动，自下而上揭示高度或自上而下压迫",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/tilt/cover.mp4",
        "caption": "垂直俯仰 Tilt · 代表动态",
        "note": "Eyecannndy · 800×533 · 43 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/tilt/card-1.mp4",
        "caption": "垂直俯仰 Tilt · 参考 1",
        "note": "Eyecannndy · 1056×770 · 83 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/tilt/card-2.mp4",
        "caption": "垂直俯仰 Tilt · 参考 2",
        "note": "Eyecannndy · 700×532 · 67 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/tilt/card-3.mp4",
        "caption": "垂直俯仰 Tilt · 参考 3",
        "note": "Eyecannndy · 800×450 · 51 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/tilt/card-4.mp4",
        "caption": "垂直俯仰 Tilt · 参考 4",
        "note": "Eyecannndy · 800×400 · 68 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/tilt/card-5.mp4",
        "caption": "垂直俯仰 Tilt · 参考 5",
        "note": "Eyecannndy · 700×394 · 77 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/tilt/card-6.mp4",
        "caption": "垂直俯仰 Tilt · 参考 6",
        "note": "Eyecannndy · 600×400 · 58 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/tilt/card-7.mp4",
        "caption": "垂直俯仰 Tilt · 参考 7",
        "note": "Eyecannndy · 700×294 · 148 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/tilt/card-8.mp4",
        "caption": "垂直俯仰 Tilt · 参考 8",
        "note": "Eyecannndy · 600×338 · 82 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-tracking",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "连续跟拍 Tracking",
    "dimensions": [
      "movement"
    ],
    "tagline": "摄影机随移动主体同步位移跟进，保持节奏连贯与现场代入",
    "summary": "摄影机随移动主体同步位移跟进，保持节奏连贯与现场代入",
    "description": "摄影机随移动主体同步位移跟进，保持节奏连贯与现场代入",
    "promptText": "连续跟拍 Tracking：摄影机随移动主体同步位移跟进，保持节奏连贯与现场代入",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/tracking/cover.mp4",
        "caption": "连续跟拍 Tracking · 代表动态",
        "note": "Eyecannndy · 800×450 · 46 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/tracking/card-1.mp4",
        "caption": "连续跟拍 Tracking · 参考 1",
        "note": "Eyecannndy · 800×533 · 51 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/tracking/card-2.mp4",
        "caption": "连续跟拍 Tracking · 参考 2",
        "note": "Eyecannndy · 800×429 · 74 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/tracking/card-3.mp4",
        "caption": "连续跟拍 Tracking · 参考 3",
        "note": "Eyecannndy · 600×462 · 73 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/tracking/card-4.mp4",
        "caption": "连续跟拍 Tracking · 参考 4",
        "note": "Eyecannndy · 600×453 · 65 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/tracking/card-5.mp4",
        "caption": "连续跟拍 Tracking · 参考 5",
        "note": "Eyecannndy · 700×294 · 72 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/tracking/card-6.mp4",
        "caption": "连续跟拍 Tracking · 参考 6",
        "note": "Eyecannndy · 600×337 · 99 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/tracking/card-7.mp4",
        "caption": "连续跟拍 Tracking · 参考 7",
        "note": "Eyecannndy · 540×350 · 75 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/tracking/card-8.mp4",
        "caption": "连续跟拍 Tracking · 参考 8",
        "note": "Eyecannndy · 600×252 · 120 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-trucking",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "横向平行横移 Trucking",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "摄影机与主体平行横向移动，营造前景与背景多层流畅视差",
    "summary": "摄影机与主体平行横向移动，营造前景与背景多层流畅视差",
    "description": "摄影机与主体平行横向移动，营造前景与背景多层流畅视差",
    "promptText": "横向平行横移 Trucking：摄影机与主体平行横向移动，营造前景与背景多层流畅视差",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/trucking/cover.mp4",
        "caption": "横向平行横移 Trucking · 代表动态",
        "note": "Eyecannndy · 800×450 · 43 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/trucking/card-1.mp4",
        "caption": "横向平行横移 Trucking · 参考 1",
        "note": "Eyecannndy · 800×560 · 57 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/trucking/card-2.mp4",
        "caption": "横向平行横移 Trucking · 参考 2",
        "note": "Eyecannndy · 800×533 · 61 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/trucking/card-3.mp4",
        "caption": "横向平行横移 Trucking · 参考 3",
        "note": "Eyecannndy · 800×450 · 96 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/trucking/card-4.mp4",
        "caption": "横向平行横移 Trucking · 参考 4",
        "note": "Eyecannndy · 800×450 · 76 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/trucking/card-5.mp4",
        "caption": "横向平行横移 Trucking · 参考 5",
        "note": "Eyecannndy · 700×456 · 66 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/trucking/card-6.mp4",
        "caption": "横向平行横移 Trucking · 参考 6",
        "note": "Eyecannndy · 700×394 · 74 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/trucking/card-7.mp4",
        "caption": "横向平行横移 Trucking · 参考 7",
        "note": "Eyecannndy · 640×422 · 31 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/trucking/card-8.mp4",
        "caption": "横向平行横移 Trucking · 参考 8",
        "note": "Eyecannndy · 600×338 · 131 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-whip-pan",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "极速甩镜 Whip Pan",
    "dimensions": [
      "movement",
      "editing"
    ],
    "tagline": "极快横向甩动拉出强烈运动拖影，实现利落高能转场",
    "summary": "极快横向甩动拉出强烈运动拖影，实现利落高能转场",
    "description": "极快横向甩动拉出强烈运动拖影，实现利落高能转场",
    "promptText": "极速甩镜 Whip Pan：极快横向甩动拉出强烈运动拖影，实现利落高能转场",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/whip-pan/cover.mp4",
        "caption": "极速甩镜 Whip Pan · 代表动态",
        "note": "Eyecannndy · 800×450 · 64 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/whip-pan/card-1.mp4",
        "caption": "极速甩镜 Whip Pan · 参考 1",
        "note": "Eyecannndy · 800×522 · 55 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/whip-pan/card-2.mp4",
        "caption": "极速甩镜 Whip Pan · 参考 2",
        "note": "Eyecannndy · 700×487 · 51 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/whip-pan/card-3.mp4",
        "caption": "极速甩镜 Whip Pan · 参考 3",
        "note": "Eyecannndy · 772×430 · 144 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/whip-pan/card-4.mp4",
        "caption": "极速甩镜 Whip Pan · 参考 4",
        "note": "Eyecannndy · 705×435 · 100 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/whip-pan/card-5.mp4",
        "caption": "极速甩镜 Whip Pan · 参考 5",
        "note": "Eyecannndy · 700×350 · 106 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/whip-pan/card-6.mp4",
        "caption": "极速甩镜 Whip Pan · 参考 6",
        "note": "Eyecannndy · 750×312 · 79 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/whip-pan/card-7.mp4",
        "caption": "极速甩镜 Whip Pan · 参考 7",
        "note": "Eyecannndy · 640×360 · 40 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/whip-pan/card-8.mp4",
        "caption": "极速甩镜 Whip Pan · 参考 8",
        "note": "Eyecannndy · 634×356 · 57 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-zoom-in",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "变焦推近 Zoom In",
    "dimensions": [
      "lens",
      "movement"
    ],
    "tagline": "固定机位拉长焦距迅速聚焦主体，凝聚注意力与戏剧冲击",
    "summary": "固定机位拉长焦距迅速聚焦主体，凝聚注意力与戏剧冲击",
    "description": "固定机位拉长焦距迅速聚焦主体，凝聚注意力与戏剧冲击",
    "promptText": "变焦推近 Zoom In：固定机位拉长焦距迅速聚焦主体，凝聚注意力与戏剧冲击",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/zoom-in/cover.mp4",
        "caption": "变焦推近 Zoom In · 代表动态",
        "note": "Eyecannndy · 954×530 · 46 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/zoom-in/card-1.mp4",
        "caption": "变焦推近 Zoom In · 参考 1",
        "note": "Eyecannndy · 800×557 · 85 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/zoom-in/card-2.mp4",
        "caption": "变焦推近 Zoom In · 参考 2",
        "note": "Eyecannndy · 700×529 · 48 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/zoom-in/card-3.mp4",
        "caption": "变焦推近 Zoom In · 参考 3",
        "note": "Eyecannndy · 800×450 · 73 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/zoom-in/card-4.mp4",
        "caption": "变焦推近 Zoom In · 参考 4",
        "note": "Eyecannndy · 700×390 · 42 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/zoom-in/card-5.mp4",
        "caption": "变焦推近 Zoom In · 参考 5",
        "note": "Eyecannndy · 650×366 · 183 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/zoom-in/card-6.mp4",
        "caption": "变焦推近 Zoom In · 参考 6",
        "note": "Eyecannndy · 640×360 · 71 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/zoom-in/card-7.mp4",
        "caption": "变焦推近 Zoom In · 参考 7",
        "note": "Eyecannndy · 600×338 · 211 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/zoom-in/card-8.mp4",
        "caption": "变焦推近 Zoom In · 参考 8",
        "note": "Eyecannndy · 600×336 · 144 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-parallax",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "多层视差 Parallax",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "利用前中远景不同位移速率，显著强化平面画面的立体深度",
    "summary": "利用前中远景不同位移速率，显著强化平面画面的立体深度",
    "description": "利用前中远景不同位移速率，显著强化平面画面的立体深度",
    "promptText": "多层视差 Parallax：利用前中远景不同位移速率，显著强化平面画面的立体深度",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/parallax/cover.mp4",
        "caption": "多层视差 Parallax · 代表动态",
        "note": "Eyecannndy · 800×450 · 61 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/parallax/card-1.mp4",
        "caption": "多层视差 Parallax · 参考 1",
        "note": "Eyecannndy · 1036×576 · 159 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/parallax/card-2.mp4",
        "caption": "多层视差 Parallax · 参考 2",
        "note": "Eyecannndy · 750×562 · 44 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/parallax/card-3.mp4",
        "caption": "多层视差 Parallax · 参考 3",
        "note": "Eyecannndy · 800×450 · 76 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/parallax/card-4.mp4",
        "caption": "多层视差 Parallax · 参考 4",
        "note": "Eyecannndy · 800×450 · 143 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/parallax/card-5.mp4",
        "caption": "多层视差 Parallax · 参考 5",
        "note": "Eyecannndy · 750×403 · 40 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/parallax/card-6.mp4",
        "caption": "多层视差 Parallax · 参考 6",
        "note": "Eyecannndy · 750×402 · 81 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/parallax/card-7.mp4",
        "caption": "多层视差 Parallax · 参考 7",
        "note": "Eyecannndy · 700×394 · 155 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/parallax/card-8.mp4",
        "caption": "多层视差 Parallax · 参考 8",
        "note": "Eyecannndy · 600×338 · 34 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-floating",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "失重悬浮 Floating",
    "dimensions": [
      "movement",
      "angle"
    ],
    "tagline": "镜头轻盈飘浮游移于空中或水下，营造梦境般失重诗意",
    "summary": "镜头轻盈飘浮游移于空中或水下，营造梦境般失重诗意",
    "description": "镜头轻盈飘浮游移于空中或水下，营造梦境般失重诗意",
    "promptText": "失重悬浮 Floating：镜头轻盈飘浮游移于空中或水下，营造梦境般失重诗意",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/floating/cover.mp4",
        "caption": "失重悬浮 Floating · 代表动态",
        "note": "Eyecannndy · 750×500 · 62 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/floating/card-1.mp4",
        "caption": "失重悬浮 Floating · 参考 1",
        "note": "Eyecannndy · 800×606 · 33 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/floating/card-2.mp4",
        "caption": "失重悬浮 Floating · 参考 2",
        "note": "Eyecannndy · 700×467 · 81 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/floating/card-3.mp4",
        "caption": "失重悬浮 Floating · 参考 3",
        "note": "Eyecannndy · 720×405 · 31 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/floating/card-4.mp4",
        "caption": "失重悬浮 Floating · 参考 4",
        "note": "Eyecannndy · 640×422 · 65 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/floating/card-5.mp4",
        "caption": "失重悬浮 Floating · 参考 5",
        "note": "Eyecannndy · 600×450 · 108 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/floating/card-6.mp4",
        "caption": "失重悬浮 Floating · 参考 6",
        "note": "Eyecannndy · 600×400 · 75 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/floating/card-7.mp4",
        "caption": "失重悬浮 Floating · 参考 7",
        "note": "Eyecannndy · 624×336 · 194 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/floating/card-8.mp4",
        "caption": "失重悬浮 Floating · 参考 8",
        "note": "Eyecannndy · 600×338 · 117 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-wide-shot",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "景别",
    "label": "远景全景 Wide Shot",
    "dimensions": [
      "shotSize"
    ],
    "tagline": "辽阔画幅完整交代环境全貌与人物空间比例关系",
    "summary": "辽阔画幅完整交代环境全貌与人物空间比例关系",
    "description": "辽阔画幅完整交代环境全貌与人物空间比例关系",
    "promptText": "远景全景 Wide Shot：辽阔画幅完整交代环境全貌与人物空间比例关系",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/wide-shot/cover.mp4",
        "caption": "远景全景 Wide Shot · 代表动态",
        "note": "Eyecannndy · 800×557 · 68 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/wide-shot/card-1.mp4",
        "caption": "远景全景 Wide Shot · 参考 1",
        "note": "Eyecannndy · 800×600 · 23 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/wide-shot/card-2.mp4",
        "caption": "远景全景 Wide Shot · 参考 2",
        "note": "Eyecannndy · 700×532 · 59 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/wide-shot/card-3.mp4",
        "caption": "远景全景 Wide Shot · 参考 3",
        "note": "Eyecannndy · 700×529 · 37 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/wide-shot/card-4.mp4",
        "caption": "远景全景 Wide Shot · 参考 4",
        "note": "Eyecannndy · 750×396 · 52 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/wide-shot/card-5.mp4",
        "caption": "远景全景 Wide Shot · 参考 5",
        "note": "Eyecannndy · 540×480 · 50 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/wide-shot/card-6.mp4",
        "caption": "远景全景 Wide Shot · 参考 6",
        "note": "Eyecannndy · 540×410 · 61 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/wide-shot/card-7.mp4",
        "caption": "远景全景 Wide Shot · 参考 7",
        "note": "Eyecannndy · 540×400 · 80 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/wide-shot/card-8.mp4",
        "caption": "远景全景 Wide Shot · 参考 8",
        "note": "Eyecannndy · 600×338 · 85 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-close-up",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "景别",
    "label": "特写近景 Close-Up",
    "dimensions": [
      "shotSize"
    ],
    "tagline": "紧贴面部或关键细节放大微表情与情绪张力",
    "summary": "紧贴面部或关键细节放大微表情与情绪张力",
    "description": "紧贴面部或关键细节放大微表情与情绪张力",
    "promptText": "特写近景 Close-Up：紧贴面部或关键细节放大微表情与情绪张力",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/close-up/cover.mp4",
        "caption": "特写近景 Close-Up · 代表动态",
        "note": "Eyecannndy · 650×449 · 99 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/close-up/card-1.mp4",
        "caption": "特写近景 Close-Up · 参考 1",
        "note": "Eyecannndy · 750×522 · 42 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/close-up/card-2.mp4",
        "caption": "特写近景 Close-Up · 参考 2",
        "note": "Eyecannndy · 800×336 · 58 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/close-up/card-3.mp4",
        "caption": "特写近景 Close-Up · 参考 3",
        "note": "Eyecannndy · 600×441 · 79 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/close-up/card-4.mp4",
        "caption": "特写近景 Close-Up · 参考 4",
        "note": "Eyecannndy · 540×400 · 73 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/close-up/card-5.mp4",
        "caption": "特写近景 Close-Up · 参考 5",
        "note": "Eyecannndy · 600×338 · 41 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/close-up/card-6.mp4",
        "caption": "特写近景 Close-Up · 参考 6",
        "note": "Eyecannndy · 600×338 · 28 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/close-up/card-7.mp4",
        "caption": "特写近景 Close-Up · 参考 7",
        "note": "Eyecannndy · 540×360 · 70 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/close-up/card-8.mp4",
        "caption": "特写近景 Close-Up · 参考 8",
        "note": "Eyecannndy · 540×300 · 42 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-two-shot",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "景别",
    "label": "双人构图 Two-Shot",
    "dimensions": [
      "shotSize",
      "composition"
    ],
    "tagline": "同时将两位角色纳入同一画框，高效建立关系与对峙张力",
    "summary": "同时将两位角色纳入同一画框，高效建立关系与对峙张力",
    "description": "同时将两位角色纳入同一画框，高效建立关系与对峙张力",
    "promptText": "双人构图 Two-Shot：同时将两位角色纳入同一画框，高效建立关系与对峙张力",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/two-shot/cover.mp4",
        "caption": "双人构图 Two-Shot · 代表动态",
        "note": "Eyecannndy · 700×394 · 73 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/two-shot/card-1.mp4",
        "caption": "双人构图 Two-Shot · 参考 1",
        "note": "Eyecannndy · 800×450 · 94 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/two-shot/card-2.mp4",
        "caption": "双人构图 Two-Shot · 参考 2",
        "note": "Eyecannndy · 700×425 · 99 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/two-shot/card-3.mp4",
        "caption": "双人构图 Two-Shot · 参考 3",
        "note": "Eyecannndy · 800×340 · 34 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/two-shot/card-4.mp4",
        "caption": "双人构图 Two-Shot · 参考 4",
        "note": "Eyecannndy · 600×450 · 84 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/two-shot/card-5.mp4",
        "caption": "双人构图 Two-Shot · 参考 5",
        "note": "Eyecannndy · 800×336 · 87 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/two-shot/card-6.mp4",
        "caption": "双人构图 Two-Shot · 参考 6",
        "note": "Eyecannndy · 600×400 · 15 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/two-shot/card-7.mp4",
        "caption": "双人构图 Two-Shot · 参考 7",
        "note": "Eyecannndy · 540×367 · 75 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/two-shot/card-8.mp4",
        "caption": "双人构图 Two-Shot · 参考 8",
        "note": "Eyecannndy · 540×360 · 70 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-low-angle",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "机位",
    "label": "低机位仰拍 Low Angle",
    "dimensions": [
      "angle"
    ],
    "tagline": "从低于视平线向上仰拍，强化主体气场、权威或压迫感",
    "summary": "从低于视平线向上仰拍，强化主体气场、权威或压迫感",
    "description": "从低于视平线向上仰拍，强化主体气场、权威或压迫感",
    "promptText": "低机位仰拍 Low Angle：从低于视平线向上仰拍，强化主体气场、权威或压迫感",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/low-angle/cover.mp4",
        "caption": "低机位仰拍 Low Angle · 代表动态",
        "note": "Eyecannndy · 958×536 · 17 帧动态 WebP"
      },
      {
        "id": "vs-std",
        "url": "/vs-assets/camera-angles/low-angle.jpg",
        "caption": "标准概念示意",
        "note": "干净单变量参考示例"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/low-angle/card-1.mp4",
        "caption": "低机位仰拍 Low Angle · 参考 1",
        "note": "Eyecannndy · 800×605 · 66 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/low-angle/card-2.mp4",
        "caption": "低机位仰拍 Low Angle · 参考 2",
        "note": "Eyecannndy · 700×493 · 70 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/low-angle/card-3.mp4",
        "caption": "低机位仰拍 Low Angle · 参考 3",
        "note": "Eyecannndy · 700×490 · 80 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/low-angle/card-4.mp4",
        "caption": "低机位仰拍 Low Angle · 参考 4",
        "note": "Eyecannndy · 700×487 · 40 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/low-angle/card-5.mp4",
        "caption": "低机位仰拍 Low Angle · 参考 5",
        "note": "Eyecannndy · 800×336 · 94 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/low-angle/card-6.mp4",
        "caption": "低机位仰拍 Low Angle · 参考 6",
        "note": "Eyecannndy · 600×441 · 118 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/low-angle/card-7.mp4",
        "caption": "低机位仰拍 Low Angle · 参考 7",
        "note": "Eyecannndy · 540×425 · 65 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/low-angle/card-8.mp4",
        "caption": "低机位仰拍 Low Angle · 参考 8",
        "note": "Eyecannndy · 540×400 · 70 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-high-angle",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "机位",
    "label": "高机位俯拍 High Angle",
    "dimensions": [
      "angle"
    ],
    "tagline": "从高于主体向下俯视，突出人物渺小、脆弱与局势审视感",
    "summary": "从高于主体向下俯视，突出人物渺小、脆弱与局势审视感",
    "description": "从高于主体向下俯视，突出人物渺小、脆弱与局势审视感",
    "promptText": "高机位俯拍 High Angle：从高于主体向下俯视，突出人物渺小、脆弱与局势审视感",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/high-angle/cover.mp4",
        "caption": "高机位俯拍 High Angle · 代表动态",
        "note": "Eyecannndy · 800×450 · 115 帧动态 WebP"
      },
      {
        "id": "vs-std",
        "url": "/vs-assets/camera-angles/high-angle.jpg",
        "caption": "标准概念示意",
        "note": "干净单变量参考示例"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/high-angle/card-1.mp4",
        "caption": "高机位俯拍 High Angle · 参考 1",
        "note": "Eyecannndy · 800×450 · 47 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/high-angle/card-2.mp4",
        "caption": "高机位俯拍 High Angle · 参考 2",
        "note": "Eyecannndy · 800×450 · 53 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/high-angle/card-3.mp4",
        "caption": "高机位俯拍 High Angle · 参考 3",
        "note": "Eyecannndy · 700×493 · 49 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/high-angle/card-4.mp4",
        "caption": "高机位俯拍 High Angle · 参考 4",
        "note": "Eyecannndy · 650×491 · 71 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/high-angle/card-5.mp4",
        "caption": "高机位俯拍 High Angle · 参考 5",
        "note": "Eyecannndy · 750×420 · 35 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/high-angle/card-6.mp4",
        "caption": "高机位俯拍 High Angle · 参考 6",
        "note": "Eyecannndy · 750×420 · 18 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/high-angle/card-7.mp4",
        "caption": "高机位俯拍 High Angle · 参考 7",
        "note": "Eyecannndy · 700×325 · 90 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/high-angle/card-8.mp4",
        "caption": "高机位俯拍 High Angle · 参考 8",
        "note": "Eyecannndy · 540×400 · 66 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-overhead",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "机位",
    "label": "垂直顶拍 Overhead",
    "dimensions": [
      "angle"
    ],
    "tagline": "90° 绝对垂直向下俯瞰，将场景抽象重组为平面几何秩序",
    "summary": "90° 绝对垂直向下俯瞰，将场景抽象重组为平面几何秩序",
    "description": "90° 绝对垂直向下俯瞰，将场景抽象重组为平面几何秩序",
    "promptText": "垂直顶拍 Overhead：90° 绝对垂直向下俯瞰，将场景抽象重组为平面几何秩序",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/overhead/cover.mp4",
        "caption": "垂直顶拍 Overhead · 代表动态",
        "note": "Eyecannndy · 800×450 · 26 帧动态 WebP"
      },
      {
        "id": "vs-std",
        "url": "/vs-assets/camera-angles/overhead.jpg",
        "caption": "标准概念示意",
        "note": "干净单变量参考示例"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/overhead/card-1.mp4",
        "caption": "垂直顶拍 Overhead · 参考 1",
        "note": "Eyecannndy · 750×420 · 18 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/overhead/card-2.mp4",
        "caption": "垂直顶拍 Overhead · 参考 2",
        "note": "Eyecannndy · 640×480 · 156 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/overhead/card-3.mp4",
        "caption": "垂直顶拍 Overhead · 参考 3",
        "note": "Eyecannndy · 700×394 · 56 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/overhead/card-4.mp4",
        "caption": "垂直顶拍 Overhead · 参考 4",
        "note": "Eyecannndy · 722×378 · 128 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/overhead/card-5.mp4",
        "caption": "垂直顶拍 Overhead · 参考 5",
        "note": "Eyecannndy · 800×333 · 59 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/overhead/card-6.mp4",
        "caption": "垂直顶拍 Overhead · 参考 6",
        "note": "Eyecannndy · 640×348 · 238 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/overhead/card-7.mp4",
        "caption": "垂直顶拍 Overhead · 参考 7",
        "note": "Eyecannndy · 600×364 · 50 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/overhead/card-8.mp4",
        "caption": "垂直顶拍 Overhead · 参考 8",
        "note": "Eyecannndy · 600×364 · 52 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-ground-shot",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "机位",
    "label": "贴地机位 Ground Shot",
    "dimensions": [
      "angle"
    ],
    "tagline": "镜头几乎贴着地面架设，凸显脚步动势与强烈前景张力",
    "summary": "镜头几乎贴着地面架设，凸显脚步动势与强烈前景张力",
    "description": "镜头几乎贴着地面架设，凸显脚步动势与强烈前景张力",
    "promptText": "贴地机位 Ground Shot：镜头几乎贴着地面架设，凸显脚步动势与强烈前景张力",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/ground-shot/cover.mp4",
        "caption": "贴地机位 Ground Shot · 代表动态",
        "note": "Eyecannndy · 800×450 · 66 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/ground-shot/card-1.mp4",
        "caption": "贴地机位 Ground Shot · 参考 1",
        "note": "Eyecannndy · 800×450 · 32 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/ground-shot/card-2.mp4",
        "caption": "贴地机位 Ground Shot · 参考 2",
        "note": "Eyecannndy · 800×450 · 40 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/ground-shot/card-3.mp4",
        "caption": "贴地机位 Ground Shot · 参考 3",
        "note": "Eyecannndy · 800×450 · 33 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/ground-shot/card-4.mp4",
        "caption": "贴地机位 Ground Shot · 参考 4",
        "note": "Eyecannndy · 800×442 · 42 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/ground-shot/card-5.mp4",
        "caption": "贴地机位 Ground Shot · 参考 5",
        "note": "Eyecannndy · 600×462 · 73 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/ground-shot/card-6.mp4",
        "caption": "贴地机位 Ground Shot · 参考 6",
        "note": "Eyecannndy · 700×394 · 54 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/ground-shot/card-7.mp4",
        "caption": "贴地机位 Ground Shot · 参考 7",
        "note": "Eyecannndy · 600×338 · 49 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/ground-shot/card-8.mp4",
        "caption": "贴地机位 Ground Shot · 参考 8",
        "note": "Eyecannndy · 600×338 · 14 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-worms-eye",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "机位",
    "label": "虫眼极低仰拍 Worm's-Eye",
    "dimensions": [
      "angle"
    ],
    "tagline": "极端贴地垂直仰视穹顶与巨物，极致放大建筑与天空尺度",
    "summary": "极端贴地垂直仰视穹顶与巨物，极致放大建筑与天空尺度",
    "description": "极端贴地垂直仰视穹顶与巨物，极致放大建筑与天空尺度",
    "promptText": "虫眼极低仰拍 Worm's-Eye：极端贴地垂直仰视穹顶与巨物，极致放大建筑与天空尺度",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/worms-eye/cover.mp4",
        "caption": "虫眼极低仰拍 Worm's-Eye · 代表动态",
        "note": "Eyecannndy · 958×536 · 23 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/worms-eye/card-1.mp4",
        "caption": "虫眼极低仰拍 Worm's-Eye · 参考 1",
        "note": "Eyecannndy · 800×605 · 37 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/worms-eye/card-2.mp4",
        "caption": "虫眼极低仰拍 Worm's-Eye · 参考 2",
        "note": "Eyecannndy · 800×557 · 54 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/worms-eye/card-3.mp4",
        "caption": "虫眼极低仰拍 Worm's-Eye · 参考 3",
        "note": "Eyecannndy · 800×509 · 27 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/worms-eye/card-4.mp4",
        "caption": "虫眼极低仰拍 Worm's-Eye · 参考 4",
        "note": "Eyecannndy · 700×487 · 79 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/worms-eye/card-5.mp4",
        "caption": "虫眼极低仰拍 Worm's-Eye · 参考 5",
        "note": "Eyecannndy · 800×422 · 60 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/worms-eye/card-6.mp4",
        "caption": "虫眼极低仰拍 Worm's-Eye · 参考 6",
        "note": "Eyecannndy · 540×405 · 48 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/worms-eye/card-7.mp4",
        "caption": "虫眼极低仰拍 Worm's-Eye · 参考 7",
        "note": "Eyecannndy · 600×338 · 300 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/worms-eye/card-8.mp4",
        "caption": "虫眼极低仰拍 Worm's-Eye · 参考 8",
        "note": "Eyecannndy · 600×338 · 41 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-dutch-angle",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "机位",
    "label": "荷兰角倾斜 Dutch Angle",
    "dimensions": [
      "angle"
    ],
    "tagline": "刻意倾斜地平线与垂直线条，外化心理失衡与悬疑危机",
    "summary": "刻意倾斜地平线与垂直线条，外化心理失衡与悬疑危机",
    "description": "刻意倾斜地平线与垂直线条，外化心理失衡与悬疑危机",
    "promptText": "荷兰角倾斜 Dutch Angle：刻意倾斜地平线与垂直线条，外化心理失衡与悬疑危机",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/dutch-angle/cover.mp4",
        "caption": "荷兰角倾斜 Dutch Angle · 代表动态",
        "note": "Eyecannndy · 886×518 · 42 帧动态 WebP"
      },
      {
        "id": "vs-std",
        "url": "/vs-assets/camera-angles/dutch-angle.jpg",
        "caption": "标准概念示意",
        "note": "干净单变量参考示例"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/dutch-angle/card-1.mp4",
        "caption": "荷兰角倾斜 Dutch Angle · 参考 1",
        "note": "Eyecannndy · 540×470 · 50 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/dutch-angle/card-2.mp4",
        "caption": "荷兰角倾斜 Dutch Angle · 参考 2",
        "note": "Eyecannndy · 600×416 · 35 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/dutch-angle/card-3.mp4",
        "caption": "荷兰角倾斜 Dutch Angle · 参考 3",
        "note": "Eyecannndy · 640×318 · 86 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/dutch-angle/card-4.mp4",
        "caption": "荷兰角倾斜 Dutch Angle · 参考 4",
        "note": "Eyecannndy · 640×318 · 151 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/dutch-angle/card-5.mp4",
        "caption": "荷兰角倾斜 Dutch Angle · 参考 5",
        "note": "Eyecannndy · 640×260 · 145 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/dutch-angle/card-6.mp4",
        "caption": "荷兰角倾斜 Dutch Angle · 参考 6",
        "note": "Eyecannndy · 480×262 · 37 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/dutch-angle/card-7.mp4",
        "caption": "荷兰角倾斜 Dutch Angle · 参考 7",
        "note": "Eyecannndy · 480×262 · 32 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/dutch-angle/card-8.mp4",
        "caption": "荷兰角倾斜 Dutch Angle · 参考 8",
        "note": "Eyecannndy · 480×262 · 17 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-over-the-shoulder",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "机位",
    "label": "过肩镜头 Over-the-Shoulder",
    "dimensions": [
      "angle",
      "shotSize",
      "composition"
    ],
    "tagline": "越过前景虚化肩颈拍摄对手，沉浸衔接双人对话空间",
    "summary": "越过前景虚化肩颈拍摄对手，沉浸衔接双人对话空间",
    "description": "越过前景虚化肩颈拍摄对手，沉浸衔接双人对话空间",
    "promptText": "过肩镜头 Over-the-Shoulder：越过前景虚化肩颈拍摄对手，沉浸衔接双人对话空间",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/over-the-shoulder/cover.mp4",
        "caption": "过肩镜头 Over-the-Shoulder · 代表动态",
        "note": "Eyecannndy · 800×550 · 66 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/over-the-shoulder/card-1.mp4",
        "caption": "过肩镜头 Over-the-Shoulder · 参考 1",
        "note": "Eyecannndy · 800×550 · 59 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/over-the-shoulder/card-2.mp4",
        "caption": "过肩镜头 Over-the-Shoulder · 参考 2",
        "note": "Eyecannndy · 800×550 · 48 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/over-the-shoulder/card-3.mp4",
        "caption": "过肩镜头 Over-the-Shoulder · 参考 3",
        "note": "Eyecannndy · 800×399 · 77 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/over-the-shoulder/card-4.mp4",
        "caption": "过肩镜头 Over-the-Shoulder · 参考 4",
        "note": "Eyecannndy · 750×368 · 36 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/over-the-shoulder/card-5.mp4",
        "caption": "过肩镜头 Over-the-Shoulder · 参考 5",
        "note": "Eyecannndy · 800×336 · 78 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/over-the-shoulder/card-6.mp4",
        "caption": "过肩镜头 Over-the-Shoulder · 参考 6",
        "note": "Eyecannndy · 800×333 · 57 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/over-the-shoulder/card-7.mp4",
        "caption": "过肩镜头 Over-the-Shoulder · 参考 7",
        "note": "Eyecannndy · 540×430 · 77 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/over-the-shoulder/card-8.mp4",
        "caption": "过肩镜头 Over-the-Shoulder · 参考 8",
        "note": "Eyecannndy · 540×420 · 55 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-profile-shot",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "机位",
    "label": "纯侧面剪影 Profile Shot",
    "dimensions": [
      "angle",
      "composition"
    ],
    "tagline": "以正侧面角度刻画人物轮廓线，克制含蓄而具雕塑美感",
    "summary": "以正侧面角度刻画人物轮廓线，克制含蓄而具雕塑美感",
    "description": "以正侧面角度刻画人物轮廓线，克制含蓄而具雕塑美感",
    "promptText": "纯侧面剪影 Profile Shot：以正侧面角度刻画人物轮廓线，克制含蓄而具雕塑美感",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/profile-shot/cover.mp4",
        "caption": "纯侧面剪影 Profile Shot · 代表动态",
        "note": "Eyecannndy · 700×394 · 37 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/profile-shot/card-1.mp4",
        "caption": "纯侧面剪影 Profile Shot · 参考 1",
        "note": "Eyecannndy · 800×557 · 36 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/profile-shot/card-2.mp4",
        "caption": "纯侧面剪影 Profile Shot · 参考 2",
        "note": "Eyecannndy · 800×450 · 58 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/profile-shot/card-3.mp4",
        "caption": "纯侧面剪影 Profile Shot · 参考 3",
        "note": "Eyecannndy · 800×336 · 98 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/profile-shot/card-4.mp4",
        "caption": "纯侧面剪影 Profile Shot · 参考 4",
        "note": "Eyecannndy · 600×439 · 156 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/profile-shot/card-5.mp4",
        "caption": "纯侧面剪影 Profile Shot · 参考 5",
        "note": "Eyecannndy · 540×450 · 60 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/profile-shot/card-6.mp4",
        "caption": "纯侧面剪影 Profile Shot · 参考 6",
        "note": "Eyecannndy · 540×400 · 87 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/profile-shot/card-7.mp4",
        "caption": "纯侧面剪影 Profile Shot · 参考 7",
        "note": "Eyecannndy · 540×350 · 60 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/profile-shot/card-8.mp4",
        "caption": "纯侧面剪影 Profile Shot · 参考 8",
        "note": "Eyecannndy · 540×350 · 50 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-central-framing",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "居中对称构图 Central Framing",
    "dimensions": [
      "composition"
    ],
    "tagline": "主体严格锁定画框正中，呈现强迫症般的秩序感与仪式感",
    "summary": "主体严格锁定画框正中，呈现强迫症般的秩序感与仪式感",
    "description": "主体严格锁定画框正中，呈现强迫症般的秩序感与仪式感",
    "promptText": "居中对称构图 Central Framing：主体严格锁定画框正中，呈现强迫症般的秩序感与仪式感",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/central-framing/cover.mp4",
        "caption": "居中对称构图 Central Framing · 代表动态",
        "note": "Eyecannndy · 800×450 · 55 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/central-framing/card-1.mp4",
        "caption": "居中对称构图 Central Framing · 参考 1",
        "note": "Eyecannndy · 800×604 · 32 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/central-framing/card-2.mp4",
        "caption": "居中对称构图 Central Framing · 参考 2",
        "note": "Eyecannndy · 800×507 · 55 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/central-framing/card-3.mp4",
        "caption": "居中对称构图 Central Framing · 参考 3",
        "note": "Eyecannndy · 800×400 · 51 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/central-framing/card-4.mp4",
        "caption": "居中对称构图 Central Framing · 参考 4",
        "note": "Eyecannndy · 700×394 · 73 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/central-framing/card-5.mp4",
        "caption": "居中对称构图 Central Framing · 参考 5",
        "note": "Eyecannndy · 800×336 · 145 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/central-framing/card-6.mp4",
        "caption": "居中对称构图 Central Framing · 参考 6",
        "note": "Eyecannndy · 800×336 · 88 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/central-framing/card-7.mp4",
        "caption": "居中对称构图 Central Framing · 参考 7",
        "note": "Eyecannndy · 800×333 · 57 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/central-framing/card-8.mp4",
        "caption": "居中对称构图 Central Framing · 参考 8",
        "note": "Eyecannndy · 540×450 · 52 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-tableau-shots",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "构图",
    "label": "舞台画框构图 Tableau Shot",
    "dimensions": [
      "composition",
      "shotSize"
    ],
    "tagline": "如同油画或剧场舞台般静止工整的群像与空间调度构图",
    "summary": "如同油画或剧场舞台般静止工整的群像与空间调度构图",
    "description": "如同油画或剧场舞台般静止工整的群像与空间调度构图",
    "promptText": "舞台画框构图 Tableau Shot：如同油画或剧场舞台般静止工整的群像与空间调度构图",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/tableau-shots/cover.mp4",
        "caption": "舞台画框构图 Tableau Shot · 代表动态",
        "note": "Eyecannndy · 700×455 · 67 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/tableau-shots/card-1.mp4",
        "caption": "舞台画框构图 Tableau Shot · 参考 1",
        "note": "Eyecannndy · 912×662 · 36 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/tableau-shots/card-2.mp4",
        "caption": "舞台画框构图 Tableau Shot · 参考 2",
        "note": "Eyecannndy · 880×642 · 26 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/tableau-shots/card-3.mp4",
        "caption": "舞台画框构图 Tableau Shot · 参考 3",
        "note": "Eyecannndy · 700×455 · 41 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/tableau-shots/card-4.mp4",
        "caption": "舞台画框构图 Tableau Shot · 参考 4",
        "note": "Eyecannndy · 640×477 · 50 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/tableau-shots/card-5.mp4",
        "caption": "舞台画框构图 Tableau Shot · 参考 5",
        "note": "Eyecannndy · 750×312 · 79 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/tableau-shots/card-6.mp4",
        "caption": "舞台画框构图 Tableau Shot · 参考 6",
        "note": "Eyecannndy · 600×364 · 24 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/tableau-shots/card-7.mp4",
        "caption": "舞台画框构图 Tableau Shot · 参考 7",
        "note": "Eyecannndy · 540×400 · 80 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/tableau-shots/card-8.mp4",
        "caption": "舞台画框构图 Tableau Shot · 参考 8",
        "note": "Eyecannndy · 541×353 · 69 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-voyeur",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "构图",
    "label": "窥视遮挡构图 Voyeur",
    "dimensions": [
      "composition",
      "angle"
    ],
    "tagline": "透过门缝、窗框或前景暗影偷窥主体，制造秘密与悬疑距离",
    "summary": "透过门缝、窗框或前景暗影偷窥主体，制造秘密与悬疑距离",
    "description": "透过门缝、窗框或前景暗影偷窥主体，制造秘密与悬疑距离",
    "promptText": "窥视遮挡构图 Voyeur：透过门缝、窗框或前景暗影偷窥主体，制造秘密与悬疑距离",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/voyeur/cover.mp4",
        "caption": "窥视遮挡构图 Voyeur · 代表动态",
        "note": "Eyecannndy · 800×483 · 74 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/voyeur/card-1.mp4",
        "caption": "窥视遮挡构图 Voyeur · 参考 1",
        "note": "Eyecannndy · 700×490 · 49 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/voyeur/card-2.mp4",
        "caption": "窥视遮挡构图 Voyeur · 参考 2",
        "note": "Eyecannndy · 800×336 · 87 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/voyeur/card-3.mp4",
        "caption": "窥视遮挡构图 Voyeur · 参考 3",
        "note": "Eyecannndy · 600×364 · 163 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/voyeur/card-4.mp4",
        "caption": "窥视遮挡构图 Voyeur · 参考 4",
        "note": "Eyecannndy · 600×338 · 31 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/voyeur/card-5.mp4",
        "caption": "窥视遮挡构图 Voyeur · 参考 5",
        "note": "Eyecannndy · 540×350 · 46 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/voyeur/card-6.mp4",
        "caption": "窥视遮挡构图 Voyeur · 参考 6",
        "note": "Eyecannndy · 540×350 · 75 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/voyeur/card-7.mp4",
        "caption": "窥视遮挡构图 Voyeur · 参考 7",
        "note": "Eyecannndy · 540×332 · 79 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/voyeur/card-8.mp4",
        "caption": "窥视遮挡构图 Voyeur · 参考 8",
        "note": "Eyecannndy · 600×252 · 237 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-fourth-wall",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "机位",
    "label": "打破第四堵墙 Fourth Wall",
    "dimensions": [
      "angle",
      "shotSize"
    ],
    "tagline": "角色直视镜头与观众对话或凝视，瞬间击穿银幕间离感",
    "summary": "角色直视镜头与观众对话或凝视，瞬间击穿银幕间离感",
    "description": "角色直视镜头与观众对话或凝视，瞬间击穿银幕间离感",
    "promptText": "打破第四堵墙 Fourth Wall：角色直视镜头与观众对话或凝视，瞬间击穿银幕间离感",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/fourth-wall/cover.mp4",
        "caption": "打破第四堵墙 Fourth Wall · 代表动态",
        "note": "Eyecannndy · 600×339 · 162 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/fourth-wall/card-1.mp4",
        "caption": "打破第四堵墙 Fourth Wall · 参考 1",
        "note": "Eyecannndy · 750×489 · 42 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/fourth-wall/card-2.mp4",
        "caption": "打破第四堵墙 Fourth Wall · 参考 2",
        "note": "Eyecannndy · 600×400 · 91 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/fourth-wall/card-3.mp4",
        "caption": "打破第四堵墙 Fourth Wall · 参考 3",
        "note": "Eyecannndy · 600×338 · 86 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/fourth-wall/card-4.mp4",
        "caption": "打破第四堵墙 Fourth Wall · 参考 4",
        "note": "Eyecannndy · 600×338 · 56 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/fourth-wall/card-5.mp4",
        "caption": "打破第四堵墙 Fourth Wall · 参考 5",
        "note": "Eyecannndy · 600×338 · 72 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/fourth-wall/card-6.mp4",
        "caption": "打破第四堵墙 Fourth Wall · 参考 6",
        "note": "Eyecannndy · 500×377 · 89 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/fourth-wall/card-7.mp4",
        "caption": "打破第四堵墙 Fourth Wall · 参考 7",
        "note": "Eyecannndy · 500×366 · 92 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/fourth-wall/card-8.mp4",
        "caption": "打破第四堵墙 Fourth Wall · 参考 8",
        "note": "Eyecannndy · 468×360 · 32 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-split-screen",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "构图",
    "label": "分屏对照 Split Screen",
    "dimensions": [
      "composition",
      "editing"
    ],
    "tagline": "将同一画幅切分为多个并行视窗，同时叙事并形成强烈对比",
    "summary": "将同一画幅切分为多个并行视窗，同时叙事并形成强烈对比",
    "description": "将同一画幅切分为多个并行视窗，同时叙事并形成强烈对比",
    "promptText": "分屏对照 Split Screen：将同一画幅切分为多个并行视窗，同时叙事并形成强烈对比",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/split-screen/cover.mp4",
        "caption": "分屏对照 Split Screen · 代表动态",
        "note": "Eyecannndy · 800×450 · 27 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/split-screen/card-1.mp4",
        "caption": "分屏对照 Split Screen · 参考 1",
        "note": "Eyecannndy · 800×485 · 81 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/split-screen/card-2.mp4",
        "caption": "分屏对照 Split Screen · 参考 2",
        "note": "Eyecannndy · 800×450 · 86 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/split-screen/card-3.mp4",
        "caption": "分屏对照 Split Screen · 参考 3",
        "note": "Eyecannndy · 800×399 · 84 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/split-screen/card-4.mp4",
        "caption": "分屏对照 Split Screen · 参考 4",
        "note": "Eyecannndy · 700×394 · 76 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/split-screen/card-5.mp4",
        "caption": "分屏对照 Split Screen · 参考 5",
        "note": "Eyecannndy · 700×394 · 105 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/split-screen/card-6.mp4",
        "caption": "分屏对照 Split Screen · 参考 6",
        "note": "Eyecannndy · 700×394 · 27 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/split-screen/card-7.mp4",
        "caption": "分屏对照 Split Screen · 参考 7",
        "note": "Eyecannndy · 480×400 · 94 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/split-screen/card-8.mp4",
        "caption": "分屏对照 Split Screen · 参考 8",
        "note": "Eyecannndy · 540×240 · 65 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-ultra-wide-zero-d",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "零畸变超广角 Ultra-Wide Zero-D",
    "dimensions": [
      "lens"
    ],
    "tagline": "兼具极宽视野与笔直建筑线条，宏大开阔且克制严谨",
    "summary": "兼具极宽视野与笔直建筑线条，宏大开阔且克制严谨",
    "description": "兼具极宽视野与笔直建筑线条，宏大开阔且克制严谨",
    "promptText": "零畸变超广角 Ultra-Wide Zero-D：兼具极宽视野与笔直建筑线条，宏大开阔且克制严谨",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/ultra-wide-zero-d/cover.mp4",
        "caption": "零畸变超广角 Ultra-Wide Zero-D · 代表动态",
        "note": "Eyecannndy · 800×557 · 67 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/ultra-wide-zero-d/card-1.mp4",
        "caption": "零畸变超广角 Ultra-Wide Zero-D · 参考 1",
        "note": "Eyecannndy · 800×600 · 50 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/ultra-wide-zero-d/card-2.mp4",
        "caption": "零畸变超广角 Ultra-Wide Zero-D · 参考 2",
        "note": "Eyecannndy · 800×560 · 60 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/ultra-wide-zero-d/card-3.mp4",
        "caption": "零畸变超广角 Ultra-Wide Zero-D · 参考 3",
        "note": "Eyecannndy · 800×557 · 33 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/ultra-wide-zero-d/card-4.mp4",
        "caption": "零畸变超广角 Ultra-Wide Zero-D · 参考 4",
        "note": "Eyecannndy · 800×450 · 61 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/ultra-wide-zero-d/card-5.mp4",
        "caption": "零畸变超广角 Ultra-Wide Zero-D · 参考 5",
        "note": "Eyecannndy · 800×450 · 33 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/ultra-wide-zero-d/card-6.mp4",
        "caption": "零畸变超广角 Ultra-Wide Zero-D · 参考 6",
        "note": "Eyecannndy · 600×338 · 78 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/ultra-wide-zero-d/card-7.mp4",
        "caption": "零畸变超广角 Ultra-Wide Zero-D · 参考 7",
        "note": "Eyecannndy · 600×338 · 41 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/ultra-wide-zero-d/card-8.mp4",
        "caption": "零畸变超广角 Ultra-Wide Zero-D · 参考 8",
        "note": "Eyecannndy · 600×338 · 51 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-fisheye",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "鱼眼畸变 Fisheye",
    "dimensions": [
      "lens"
    ],
    "tagline": "接近 180° 球面弯曲视野，中心前凸极具街头先锋与迷幻感",
    "summary": "接近 180° 球面弯曲视野，中心前凸极具街头先锋与迷幻感",
    "description": "接近 180° 球面弯曲视野，中心前凸极具街头先锋与迷幻感",
    "promptText": "鱼眼畸变 Fisheye：接近 180° 球面弯曲视野，中心前凸极具街头先锋与迷幻感",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/fisheye/cover.mp4",
        "caption": "鱼眼畸变 Fisheye · 代表动态",
        "note": "Eyecannndy · 800×483 · 45 帧动态 WebP"
      },
      {
        "id": "vs-std",
        "url": "/vs-assets/lenses/fisheye.jpg",
        "caption": "标准概念示意",
        "note": "干净单变量参考示例"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/fisheye/card-1.mp4",
        "caption": "鱼眼畸变 Fisheye · 参考 1",
        "note": "Eyecannndy · 800×605 · 66 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/fisheye/card-2.mp4",
        "caption": "鱼眼畸变 Fisheye · 参考 2",
        "note": "Eyecannndy · 800×605 · 75 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/fisheye/card-3.mp4",
        "caption": "鱼眼畸变 Fisheye · 参考 3",
        "note": "Eyecannndy · 800×422 · 38 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/fisheye/card-4.mp4",
        "caption": "鱼眼畸变 Fisheye · 参考 4",
        "note": "Eyecannndy · 700×422 · 46 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/fisheye/card-5.mp4",
        "caption": "鱼眼畸变 Fisheye · 参考 5",
        "note": "Eyecannndy · 700×394 · 62 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/fisheye/card-6.mp4",
        "caption": "鱼眼畸变 Fisheye · 参考 6",
        "note": "Eyecannndy · 700×394 · 133 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/fisheye/card-7.mp4",
        "caption": "鱼眼畸变 Fisheye · 参考 7",
        "note": "Eyecannndy · 600×454 · 70 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/fisheye/card-8.mp4",
        "caption": "鱼眼畸变 Fisheye · 参考 8",
        "note": "Eyecannndy · 480×360 · 21 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-probe-lens",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "探针微距视角 Probe Lens",
    "dimensions": [
      "lens",
      "movement"
    ],
    "tagline": "深入微观缝隙贴近拍摄并保留广角大景深，呈现奇观尺度",
    "summary": "深入微观缝隙贴近拍摄并保留广角大景深，呈现奇观尺度",
    "description": "深入微观缝隙贴近拍摄并保留广角大景深，呈现奇观尺度",
    "promptText": "探针微距视角 Probe Lens：深入微观缝隙贴近拍摄并保留广角大景深，呈现奇观尺度",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/probe-lens/cover.mp4",
        "caption": "探针微距视角 Probe Lens · 代表动态",
        "note": "Eyecannndy · 680×383 · 103 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/probe-lens/card-1.mp4",
        "caption": "探针微距视角 Probe Lens · 参考 1",
        "note": "Eyecannndy · 704×482 · 46 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/probe-lens/card-2.mp4",
        "caption": "探针微距视角 Probe Lens · 参考 2",
        "note": "Eyecannndy · 700×394 · 69 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/probe-lens/card-3.mp4",
        "caption": "探针微距视角 Probe Lens · 参考 3",
        "note": "Eyecannndy · 640×360 · 60 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/probe-lens/card-4.mp4",
        "caption": "探针微距视角 Probe Lens · 参考 4",
        "note": "Eyecannndy · 600×338 · 65 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/probe-lens/card-5.mp4",
        "caption": "探针微距视角 Probe Lens · 参考 5",
        "note": "Eyecannndy · 600×338 · 72 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/probe-lens/card-6.mp4",
        "caption": "探针微距视角 Probe Lens · 参考 6",
        "note": "Eyecannndy · 600×338 · 30 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/probe-lens/card-7.mp4",
        "caption": "探针微距视角 Probe Lens · 参考 7",
        "note": "Eyecannndy · 600×338 · 33 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/probe-lens/card-8.mp4",
        "caption": "探针微距视角 Probe Lens · 参考 8",
        "note": "Eyecannndy · 600×338 · 98 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-tilt-shift",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "移轴微缩 Tilt-Shift",
    "dimensions": [
      "lens"
    ],
    "tagline": "极窄清晰焦平面搭配边缘剧烈虚化，真实世界化作微缩沙盘",
    "summary": "极窄清晰焦平面搭配边缘剧烈虚化，真实世界化作微缩沙盘",
    "description": "极窄清晰焦平面搭配边缘剧烈虚化，真实世界化作微缩沙盘",
    "promptText": "移轴微缩 Tilt-Shift：极窄清晰焦平面搭配边缘剧烈虚化，真实世界化作微缩沙盘",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/tilt-shift/cover.mp4",
        "caption": "移轴微缩 Tilt-Shift · 代表动态",
        "note": "Eyecannndy · 814×474 · 47 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/tilt-shift/card-1.mp4",
        "caption": "移轴微缩 Tilt-Shift · 参考 1",
        "note": "Eyecannndy · 814×474 · 47 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/tilt-shift/card-2.mp4",
        "caption": "移轴微缩 Tilt-Shift · 参考 2",
        "note": "Eyecannndy · 814×474 · 77 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/tilt-shift/card-3.mp4",
        "caption": "移轴微缩 Tilt-Shift · 参考 3",
        "note": "Eyecannndy · 800×450 · 69 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/tilt-shift/card-4.mp4",
        "caption": "移轴微缩 Tilt-Shift · 参考 4",
        "note": "Eyecannndy · 800×450 · 178 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/tilt-shift/card-5.mp4",
        "caption": "移轴微缩 Tilt-Shift · 参考 5",
        "note": "Eyecannndy · 700×394 · 105 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/tilt-shift/card-6.mp4",
        "caption": "移轴微缩 Tilt-Shift · 参考 6",
        "note": "Eyecannndy · 700×394 · 111 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/tilt-shift/card-7.mp4",
        "caption": "移轴微缩 Tilt-Shift · 参考 7",
        "note": "Eyecannndy · 700×394 · 71 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/tilt-shift/card-8.mp4",
        "caption": "移轴微缩 Tilt-Shift · 参考 8",
        "note": "Eyecannndy · 700×394 · 64 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-split-diopter",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "双焦分屏 Split Diopter",
    "dimensions": [
      "lens"
    ],
    "tagline": "近处前景与远处背景同时刀刻般清晰，双层心理悬念拉满",
    "summary": "近处前景与远处背景同时刀刻般清晰，双层心理悬念拉满",
    "description": "近处前景与远处背景同时刀刻般清晰，双层心理悬念拉满",
    "promptText": "双焦分屏 Split Diopter：近处前景与远处背景同时刀刻般清晰，双层心理悬念拉满",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/split-diopter/cover.mp4",
        "caption": "双焦分屏 Split Diopter · 代表动态",
        "note": "Eyecannndy · 800×450 · 52 帧动态 WebP"
      },
      {
        "id": "vs-std",
        "url": "/vs-assets/lenses/split-diopter.jpg",
        "caption": "标准概念示意",
        "note": "干净单变量参考示例"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/split-diopter/card-1.mp4",
        "caption": "双焦分屏 Split Diopter · 参考 1",
        "note": "Eyecannndy · 1003×426 · 48 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/split-diopter/card-2.mp4",
        "caption": "双焦分屏 Split Diopter · 参考 2",
        "note": "Eyecannndy · 540×400 · 98 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/split-diopter/card-3.mp4",
        "caption": "双焦分屏 Split Diopter · 参考 3",
        "note": "Eyecannndy · 540×300 · 62 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/split-diopter/card-4.mp4",
        "caption": "双焦分屏 Split Diopter · 参考 4",
        "note": "Eyecannndy · 540×300 · 63 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/split-diopter/card-5.mp4",
        "caption": "双焦分屏 Split Diopter · 参考 5",
        "note": "Eyecannndy · 540×300 · 57 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/split-diopter/card-6.mp4",
        "caption": "双焦分屏 Split Diopter · 参考 6",
        "note": "Eyecannndy · 540×300 · 49 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/split-diopter/card-7.mp4",
        "caption": "双焦分屏 Split Diopter · 参考 7",
        "note": "Eyecannndy · 540×300 · 60 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/split-diopter/card-8.mp4",
        "caption": "双焦分屏 Split Diopter · 参考 8",
        "note": "Eyecannndy · 540×270 · 23 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-focal-shift",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "焦点转移 Rack Focus",
    "dimensions": [
      "lens"
    ],
    "tagline": "同一镜头内平滑切换前后景清晰焦点，无声引导观众视线",
    "summary": "同一镜头内平滑切换前后景清晰焦点，无声引导观众视线",
    "description": "同一镜头内平滑切换前后景清晰焦点，无声引导观众视线",
    "promptText": "焦点转移 Rack Focus：同一镜头内平滑切换前后景清晰焦点，无声引导观众视线",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/focal-shift/cover.mp4",
        "caption": "焦点转移 Rack Focus · 代表动态",
        "note": "Eyecannndy · 800×560 · 75 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/focal-shift/card-1.mp4",
        "caption": "焦点转移 Rack Focus · 参考 1",
        "note": "Eyecannndy · 700×533 · 50 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/focal-shift/card-2.mp4",
        "caption": "焦点转移 Rack Focus · 参考 2",
        "note": "Eyecannndy · 700×525 · 89 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/focal-shift/card-3.mp4",
        "caption": "焦点转移 Rack Focus · 参考 3",
        "note": "Eyecannndy · 700×493 · 62 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/focal-shift/card-4.mp4",
        "caption": "焦点转移 Rack Focus · 参考 4",
        "note": "Eyecannndy · 700×493 · 78 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/focal-shift/card-5.mp4",
        "caption": "焦点转移 Rack Focus · 参考 5",
        "note": "Eyecannndy · 800×399 · 63 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/focal-shift/card-6.mp4",
        "caption": "焦点转移 Rack Focus · 参考 6",
        "note": "Eyecannndy · 700×349 · 124 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/focal-shift/card-7.mp4",
        "caption": "焦点转移 Rack Focus · 参考 7",
        "note": "Eyecannndy · 600×382 · 114 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/focal-shift/card-8.mp4",
        "caption": "焦点转移 Rack Focus · 参考 8",
        "note": "Eyecannndy · 600×325 · 110 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-focal-focus",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "局部实焦 Focal Focus",
    "dimensions": [
      "lens",
      "composition"
    ],
    "tagline": "极致剥离干扰并把锐利焦点牢牢钉在唯一核心元素之上",
    "summary": "极致剥离干扰并把锐利焦点牢牢钉在唯一核心元素之上",
    "description": "极致剥离干扰并把锐利焦点牢牢钉在唯一核心元素之上",
    "promptText": "局部实焦 Focal Focus：极致剥离干扰并把锐利焦点牢牢钉在唯一核心元素之上",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/focal-focus/cover.mp4",
        "caption": "局部实焦 Focal Focus · 代表动态",
        "note": "Eyecannndy · 800×557 · 40 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/focal-focus/card-1.mp4",
        "caption": "局部实焦 Focal Focus · 参考 1",
        "note": "Eyecannndy · 800×399 · 27 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/focal-focus/card-2.mp4",
        "caption": "局部实焦 Focal Focus · 参考 2",
        "note": "Eyecannndy · 800×333 · 57 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/focal-focus/card-3.mp4",
        "caption": "局部实焦 Focal Focus · 参考 3",
        "note": "Eyecannndy · 800×333 · 159 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/focal-focus/card-4.mp4",
        "caption": "局部实焦 Focal Focus · 参考 4",
        "note": "Eyecannndy · 540×450 · 48 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/focal-focus/card-5.mp4",
        "caption": "局部实焦 Focal Focus · 参考 5",
        "note": "Eyecannndy · 600×338 · 96 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/focal-focus/card-6.mp4",
        "caption": "局部实焦 Focal Focus · 参考 6",
        "note": "Eyecannndy · 568×320 · 45 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/focal-focus/card-7.mp4",
        "caption": "局部实焦 Focal Focus · 参考 7",
        "note": "Eyecannndy · 490×299 · 46 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/focal-focus/card-8.mp4",
        "caption": "局部实焦 Focal Focus · 参考 8",
        "note": "Eyecannndy · 500×276 · 14 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-magnification",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "倍率放大 Magnification",
    "dimensions": [
      "lens",
      "shotSize"
    ],
    "tagline": "夸张放大微观材质或局部细节，带来强烈的视觉探索感",
    "summary": "夸张放大微观材质或局部细节，带来强烈的视觉探索感",
    "description": "夸张放大微观材质或局部细节，带来强烈的视觉探索感",
    "promptText": "倍率放大 Magnification：夸张放大微观材质或局部细节，带来强烈的视觉探索感",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/magnification/cover.mp4",
        "caption": "倍率放大 Magnification · 代表动态",
        "note": "Eyecannndy · 800×550 · 74 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/magnification/card-1.mp4",
        "caption": "倍率放大 Magnification · 参考 1",
        "note": "Eyecannndy · 800×550 · 33 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/magnification/card-2.mp4",
        "caption": "倍率放大 Magnification · 参考 2",
        "note": "Eyecannndy · 800×336 · 94 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/magnification/card-3.mp4",
        "caption": "倍率放大 Magnification · 参考 3",
        "note": "Eyecannndy · 540×480 · 64 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/magnification/card-4.mp4",
        "caption": "倍率放大 Magnification · 参考 4",
        "note": "Eyecannndy · 540×440 · 51 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/magnification/card-5.mp4",
        "caption": "倍率放大 Magnification · 参考 5",
        "note": "Eyecannndy · 540×400 · 46 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/magnification/card-6.mp4",
        "caption": "倍率放大 Magnification · 参考 6",
        "note": "Eyecannndy · 600×338 · 114 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/magnification/card-7.mp4",
        "caption": "倍率放大 Magnification · 参考 7",
        "note": "Eyecannndy · 540×348 · 55 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-distortions",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "光学畸变 Distortions",
    "dimensions": [
      "lens",
      "vfx"
    ],
    "tagline": "通过棱镜、曲面玻璃或反射折射扭曲影像，营造迷幻错觉",
    "summary": "通过棱镜、曲面玻璃或反射折射扭曲影像，营造迷幻错觉",
    "description": "通过棱镜、曲面玻璃或反射折射扭曲影像，营造迷幻错觉",
    "promptText": "光学畸变 Distortions：通过棱镜、曲面玻璃或反射折射扭曲影像，营造迷幻错觉",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/distortions/cover.mp4",
        "caption": "光学畸变 Distortions · 代表动态",
        "note": "Eyecannndy · 800×600 · 50 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/distortions/card-1.mp4",
        "caption": "光学畸变 Distortions · 参考 1",
        "note": "Eyecannndy · 800×600 · 27 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/distortions/card-2.mp4",
        "caption": "光学畸变 Distortions · 参考 2",
        "note": "Eyecannndy · 800×600 · 55 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/distortions/card-3.mp4",
        "caption": "光学畸变 Distortions · 参考 3",
        "note": "Eyecannndy · 800×557 · 23 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/distortions/card-4.mp4",
        "caption": "光学畸变 Distortions · 参考 4",
        "note": "Eyecannndy · 800×553 · 76 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/distortions/card-5.mp4",
        "caption": "光学畸变 Distortions · 参考 5",
        "note": "Eyecannndy · 800×550 · 55 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/distortions/card-6.mp4",
        "caption": "光学畸变 Distortions · 参考 6",
        "note": "Eyecannndy · 800×533 · 65 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/distortions/card-7.mp4",
        "caption": "光学畸变 Distortions · 参考 7",
        "note": "Eyecannndy · 800×520 · 46 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/distortions/card-8.mp4",
        "caption": "光学畸变 Distortions · 参考 8",
        "note": "Eyecannndy · 800×450 · 33 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-reflections",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "构图",
    "label": "镜面反射 Reflections",
    "dimensions": [
      "composition",
      "lighting"
    ],
    "tagline": "借水洼、玻璃与镜面构建虚实双层世界，拓展画面叙事深度",
    "summary": "借水洼、玻璃与镜面构建虚实双层世界，拓展画面叙事深度",
    "description": "借水洼、玻璃与镜面构建虚实双层世界，拓展画面叙事深度",
    "promptText": "镜面反射 Reflections：借水洼、玻璃与镜面构建虚实双层世界，拓展画面叙事深度",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/reflections/cover.mp4",
        "caption": "镜面反射 Reflections · 代表动态",
        "note": "Eyecannndy · 700×394 · 110 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/reflections/card-1.mp4",
        "caption": "镜面反射 Reflections · 参考 1",
        "note": "Eyecannndy · 800×557 · 26 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/reflections/card-2.mp4",
        "caption": "镜面反射 Reflections · 参考 2",
        "note": "Eyecannndy · 800×509 · 73 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/reflections/card-3.mp4",
        "caption": "镜面反射 Reflections · 参考 3",
        "note": "Eyecannndy · 540×450 · 43 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/reflections/card-4.mp4",
        "caption": "镜面反射 Reflections · 参考 4",
        "note": "Eyecannndy · 600×364 · 94 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/reflections/card-5.mp4",
        "caption": "镜面反射 Reflections · 参考 5",
        "note": "Eyecannndy · 540×400 · 55 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/reflections/card-6.mp4",
        "caption": "镜面反射 Reflections · 参考 6",
        "note": "Eyecannndy · 600×338 · 40 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/reflections/card-7.mp4",
        "caption": "镜面反射 Reflections · 参考 7",
        "note": "Eyecannndy · 600×338 · 37 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/reflections/card-8.mp4",
        "caption": "镜面反射 Reflections · 参考 8",
        "note": "Eyecannndy · 540×308 · 25 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-hard-light",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "硬光强阴影 Hard Light",
    "dimensions": [
      "lighting",
      "color"
    ],
    "tagline": "未经柔化的直射光源切出锋利明暗边界，塑造硬朗雕塑张力",
    "summary": "未经柔化的直射光源切出锋利明暗边界，塑造硬朗雕塑张力",
    "description": "未经柔化的直射光源切出锋利明暗边界，塑造硬朗雕塑张力",
    "promptText": "硬光强阴影 Hard Light：未经柔化的直射光源切出锋利明暗边界，塑造硬朗雕塑张力",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/hard-light/cover.mp4",
        "caption": "硬光强阴影 Hard Light · 代表动态",
        "note": "Eyecannndy · 800×450 · 98 帧动态 WebP"
      },
      {
        "id": "vs-std",
        "url": "/vs-assets/lighting/hard-light.jpg",
        "caption": "标准概念示意",
        "note": "干净单变量参考示例"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/hard-light/card-1.mp4",
        "caption": "硬光强阴影 Hard Light · 参考 1",
        "note": "Eyecannndy · 800×534 · 268 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/hard-light/card-2.mp4",
        "caption": "硬光强阴影 Hard Light · 参考 2",
        "note": "Eyecannndy · 840×444 · 93 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/hard-light/card-3.mp4",
        "caption": "硬光强阴影 Hard Light · 参考 3",
        "note": "Eyecannndy · 800×450 · 103 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/hard-light/card-4.mp4",
        "caption": "硬光强阴影 Hard Light · 参考 4",
        "note": "Eyecannndy · 800×450 · 142 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/hard-light/card-5.mp4",
        "caption": "硬光强阴影 Hard Light · 参考 5",
        "note": "Eyecannndy · 800×336 · 33 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/hard-light/card-6.mp4",
        "caption": "硬光强阴影 Hard Light · 参考 6",
        "note": "Eyecannndy · 540×455 · 63 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/hard-light/card-7.mp4",
        "caption": "硬光强阴影 Hard Light · 参考 7",
        "note": "Eyecannndy · 540×455 · 73 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/hard-light/card-8.mp4",
        "caption": "硬光强阴影 Hard Light · 参考 8",
        "note": "Eyecannndy · 540×450 · 40 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-silhouette",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "高反差剪影 Silhouette",
    "dimensions": [
      "lighting",
      "composition"
    ],
    "tagline": "强烈背光将主体压成纯粹黑影轮廓，以简洁姿态直击情绪",
    "summary": "强烈背光将主体压成纯粹黑影轮廓，以简洁姿态直击情绪",
    "description": "强烈背光将主体压成纯粹黑影轮廓，以简洁姿态直击情绪",
    "promptText": "高反差剪影 Silhouette：强烈背光将主体压成纯粹黑影轮廓，以简洁姿态直击情绪",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/silhouette/cover.mp4",
        "caption": "高反差剪影 Silhouette · 代表动态",
        "note": "Eyecannndy · 800×557 · 40 帧动态 WebP"
      },
      {
        "id": "vs-std",
        "url": "/vs-assets/lighting/silhouette.jpg",
        "caption": "标准概念示意",
        "note": "干净单变量参考示例"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/silhouette/card-1.mp4",
        "caption": "高反差剪影 Silhouette · 参考 1",
        "note": "Eyecannndy · 800×606 · 85 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/silhouette/card-2.mp4",
        "caption": "高反差剪影 Silhouette · 参考 2",
        "note": "Eyecannndy · 800×600 · 6 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/silhouette/card-3.mp4",
        "caption": "高反差剪影 Silhouette · 参考 3",
        "note": "Eyecannndy · 800×520 · 46 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/silhouette/card-4.mp4",
        "caption": "高反差剪影 Silhouette · 参考 4",
        "note": "Eyecannndy · 700×532 · 57 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/silhouette/card-5.mp4",
        "caption": "高反差剪影 Silhouette · 参考 5",
        "note": "Eyecannndy · 700×532 · 59 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/silhouette/card-6.mp4",
        "caption": "高反差剪影 Silhouette · 参考 6",
        "note": "Eyecannndy · 800×450 · 59 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/silhouette/card-7.mp4",
        "caption": "高反差剪影 Silhouette · 参考 7",
        "note": "Eyecannndy · 800×450 · 48 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/silhouette/card-8.mp4",
        "caption": "高反差剪影 Silhouette · 参考 8",
        "note": "Eyecannndy · 800×450 · 58 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-spotlight",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "聚光灯束 Spotlight",
    "dimensions": [
      "lighting",
      "composition"
    ],
    "tagline": "黑暗空间中仅用单束窄光锁定主体，极度聚焦戏剧与舞台感",
    "summary": "黑暗空间中仅用单束窄光锁定主体，极度聚焦戏剧与舞台感",
    "description": "黑暗空间中仅用单束窄光锁定主体，极度聚焦戏剧与舞台感",
    "promptText": "聚光灯束 Spotlight：黑暗空间中仅用单束窄光锁定主体，极度聚焦戏剧与舞台感",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/spotlight/cover.mp4",
        "caption": "聚光灯束 Spotlight · 代表动态",
        "note": "Eyecannndy · 800×534 · 268 帧动态 WebP"
      },
      {
        "id": "vs-std",
        "url": "/vs-assets/lighting/spotlight.jpg",
        "caption": "标准概念示意",
        "note": "干净单变量参考示例"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/spotlight/card-1.mp4",
        "caption": "聚光灯束 Spotlight · 参考 1",
        "note": "Eyecannndy · 800×606 · 143 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/spotlight/card-2.mp4",
        "caption": "聚光灯束 Spotlight · 参考 2",
        "note": "Eyecannndy · 800×600 · 9 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/spotlight/card-3.mp4",
        "caption": "聚光灯束 Spotlight · 参考 3",
        "note": "Eyecannndy · 800×450 · 47 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/spotlight/card-4.mp4",
        "caption": "聚光灯束 Spotlight · 参考 4",
        "note": "Eyecannndy · 800×450 · 42 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/spotlight/card-5.mp4",
        "caption": "聚光灯束 Spotlight · 参考 5",
        "note": "Eyecannndy · 800×450 · 45 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/spotlight/card-6.mp4",
        "caption": "聚光灯束 Spotlight · 参考 6",
        "note": "Eyecannndy · 640×466 · 153 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/spotlight/card-7.mp4",
        "caption": "聚光灯束 Spotlight · 参考 7",
        "note": "Eyecannndy · 640×422 · 31 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/spotlight/card-8.mp4",
        "caption": "聚光灯束 Spotlight · 参考 8",
        "note": "Eyecannndy · 600×449 · 80 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-light-flash",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "强光爆闪 Light Flash",
    "dimensions": [
      "lighting",
      "vfx"
    ],
    "tagline": "瞬间高亮闪光或爆闪频闪切割暗场，制造强烈情绪震颤",
    "summary": "瞬间高亮闪光或爆闪频闪切割暗场，制造强烈情绪震颤",
    "description": "瞬间高亮闪光或爆闪频闪切割暗场，制造强烈情绪震颤",
    "promptText": "强光爆闪 Light Flash：瞬间高亮闪光或爆闪频闪切割暗场，制造强烈情绪震颤",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/light-flash/cover.mp4",
        "caption": "强光爆闪 Light Flash · 代表动态",
        "note": "Eyecannndy · 960×540 · 26 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/light-flash/card-1.mp4",
        "caption": "强光爆闪 Light Flash · 参考 1",
        "note": "Eyecannndy · 800×553 · 53 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/light-flash/card-2.mp4",
        "caption": "强光爆闪 Light Flash · 参考 2",
        "note": "Eyecannndy · 800×553 · 34 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/light-flash/card-3.mp4",
        "caption": "强光爆闪 Light Flash · 参考 3",
        "note": "Eyecannndy · 800×553 · 55 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/light-flash/card-4.mp4",
        "caption": "强光爆闪 Light Flash · 参考 4",
        "note": "Eyecannndy · 800×520 · 10 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/light-flash/card-5.mp4",
        "caption": "强光爆闪 Light Flash · 参考 5",
        "note": "Eyecannndy · 800×450 · 31 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/light-flash/card-6.mp4",
        "caption": "强光爆闪 Light Flash · 参考 6",
        "note": "Eyecannndy · 750×422 · 57 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/light-flash/card-7.mp4",
        "caption": "强光爆闪 Light Flash · 参考 7",
        "note": "Eyecannndy · 700×394 · 69 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/light-flash/card-8.mp4",
        "caption": "强光爆闪 Light Flash · 参考 8",
        "note": "Eyecannndy · 600×418 · 81 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-haze",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "薄雾空气感 Haze",
    "dimensions": [
      "lighting",
      "color"
    ],
    "tagline": "空气中弥漫轻薄烟雾散射光线，拉开清晰的前后景空间层次",
    "summary": "空气中弥漫轻薄烟雾散射光线，拉开清晰的前后景空间层次",
    "description": "空气中弥漫轻薄烟雾散射光线，拉开清晰的前后景空间层次",
    "promptText": "薄雾空气感 Haze：空气中弥漫轻薄烟雾散射光线，拉开清晰的前后景空间层次",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/haze/cover.mp4",
        "caption": "薄雾空气感 Haze · 代表动态",
        "note": "Eyecannndy · 800×450 · 41 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/haze/card-1.mp4",
        "caption": "薄雾空气感 Haze · 参考 1",
        "note": "Eyecannndy · 800×450 · 106 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/haze/card-2.mp4",
        "caption": "薄雾空气感 Haze · 参考 2",
        "note": "Eyecannndy · 800×450 · 63 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/haze/card-3.mp4",
        "caption": "薄雾空气感 Haze · 参考 3",
        "note": "Eyecannndy · 800×450 · 24 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/haze/card-4.mp4",
        "caption": "薄雾空气感 Haze · 参考 4",
        "note": "Eyecannndy · 800×450 · 33 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/haze/card-5.mp4",
        "caption": "薄雾空气感 Haze · 参考 5",
        "note": "Eyecannndy · 800×400 · 54 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/haze/card-6.mp4",
        "caption": "薄雾空气感 Haze · 参考 6",
        "note": "Eyecannndy · 800×400 · 65 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/haze/card-7.mp4",
        "caption": "薄雾空气感 Haze · 参考 7",
        "note": "Eyecannndy · 650×366 · 197 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/haze/card-8.mp4",
        "caption": "薄雾空气感 Haze · 参考 8",
        "note": "Eyecannndy · 600×338 · 122 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-halation",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "高光晕红光环 Halation",
    "dimensions": [
      "lighting",
      "color",
      "lens"
    ],
    "tagline": "胶片高光边缘泛起柔和绯红光晕，散发复古电影光学温度",
    "summary": "胶片高光边缘泛起柔和绯红光晕，散发复古电影光学温度",
    "description": "胶片高光边缘泛起柔和绯红光晕，散发复古电影光学温度",
    "promptText": "高光晕红光环 Halation：胶片高光边缘泛起柔和绯红光晕，散发复古电影光学温度",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/halation/cover.mp4",
        "caption": "高光晕红光环 Halation · 代表动态",
        "note": "Eyecannndy · 800×557 · 24 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/halation/card-1.mp4",
        "caption": "高光晕红光环 Halation · 参考 1",
        "note": "Eyecannndy · 800×588 · 97 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/halation/card-2.mp4",
        "caption": "高光晕红光环 Halation · 参考 2",
        "note": "Eyecannndy · 700×525 · 90 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/halation/card-3.mp4",
        "caption": "高光晕红光环 Halation · 参考 3",
        "note": "Eyecannndy · 600×450 · 83 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/halation/card-4.mp4",
        "caption": "高光晕红光环 Halation · 参考 4",
        "note": "Eyecannndy · 800×336 · 142 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/halation/card-5.mp4",
        "caption": "高光晕红光环 Halation · 参考 5",
        "note": "Eyecannndy · 800×333 · 82 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/halation/card-6.mp4",
        "caption": "高光晕红光环 Halation · 参考 6",
        "note": "Eyecannndy · 600×400 · 54 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/halation/card-7.mp4",
        "caption": "高光晕红光环 Halation · 参考 7",
        "note": "Eyecannndy · 600×400 · 52 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/halation/card-8.mp4",
        "caption": "高光晕红光环 Halation · 参考 8",
        "note": "Eyecannndy · 700×294 · 165 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-vignette",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "暗角压边 Vignette",
    "dimensions": [
      "lighting",
      "composition"
    ],
    "tagline": "自然收暗四角亮度，将视线柔和汇聚向画框中心叙事主体",
    "summary": "自然收暗四角亮度，将视线柔和汇聚向画框中心叙事主体",
    "description": "自然收暗四角亮度，将视线柔和汇聚向画框中心叙事主体",
    "promptText": "暗角压边 Vignette：自然收暗四角亮度，将视线柔和汇聚向画框中心叙事主体",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/vignette/cover.mp4",
        "caption": "暗角压边 Vignette · 代表动态",
        "note": "Eyecannndy · 800×483 · 83 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/vignette/card-1.mp4",
        "caption": "暗角压边 Vignette · 参考 1",
        "note": "Eyecannndy · 800×483 · 65 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/vignette/card-2.mp4",
        "caption": "暗角压边 Vignette · 参考 2",
        "note": "Eyecannndy · 800×483 · 84 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/vignette/card-3.mp4",
        "caption": "暗角压边 Vignette · 参考 3",
        "note": "Eyecannndy · 800×450 · 29 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/vignette/card-4.mp4",
        "caption": "暗角压边 Vignette · 参考 4",
        "note": "Eyecannndy · 800×450 · 109 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/vignette/card-5.mp4",
        "caption": "暗角压边 Vignette · 参考 5",
        "note": "Eyecannndy · 700×490 · 49 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/vignette/card-6.mp4",
        "caption": "暗角压边 Vignette · 参考 6",
        "note": "Eyecannndy · 700×422 · 104 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/vignette/card-7.mp4",
        "caption": "暗角压边 Vignette · 参考 7",
        "note": "Eyecannndy · 700×394 · 92 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/vignette/card-8.mp4",
        "caption": "暗角压边 Vignette · 参考 8",
        "note": "Eyecannndy · 600×338 · 118 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-night-vision",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "夜视仪绿光 Night Vision",
    "dimensions": [
      "color",
      "lighting",
      "vfx"
    ],
    "tagline": "低照度微光增强呈现出单色荧光绿颗粒与监控纪实悬疑",
    "summary": "低照度微光增强呈现出单色荧光绿颗粒与监控纪实悬疑",
    "description": "低照度微光增强呈现出单色荧光绿颗粒与监控纪实悬疑",
    "promptText": "夜视仪绿光 Night Vision：低照度微光增强呈现出单色荧光绿颗粒与监控纪实悬疑",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/night-vision/cover.mp4",
        "caption": "夜视仪绿光 Night Vision · 代表动态",
        "note": "Eyecannndy · 800×557 · 44 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/night-vision/card-1.mp4",
        "caption": "夜视仪绿光 Night Vision · 参考 1",
        "note": "Eyecannndy · 800×606 · 26 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/night-vision/card-2.mp4",
        "caption": "夜视仪绿光 Night Vision · 参考 2",
        "note": "Eyecannndy · 800×557 · 43 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/night-vision/card-3.mp4",
        "caption": "夜视仪绿光 Night Vision · 参考 3",
        "note": "Eyecannndy · 800×557 · 29 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/night-vision/card-4.mp4",
        "caption": "夜视仪绿光 Night Vision · 参考 4",
        "note": "Eyecannndy · 800×557 · 48 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/night-vision/card-5.mp4",
        "caption": "夜视仪绿光 Night Vision · 参考 5",
        "note": "Eyecannndy · 800×336 · 56 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/night-vision/card-6.mp4",
        "caption": "夜视仪绿光 Night Vision · 参考 6",
        "note": "Eyecannndy · 640×320 · 63 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/night-vision/card-7.mp4",
        "caption": "夜视仪绿光 Night Vision · 参考 7",
        "note": "Eyecannndy · 498×280 · 21 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-color-shift",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "色彩漂移突变 Color Shift",
    "dimensions": [
      "color",
      "lighting"
    ],
    "tagline": "画面整体色温与色相随情绪剧烈切换，外化心理转折节点",
    "summary": "画面整体色温与色相随情绪剧烈切换，外化心理转折节点",
    "description": "画面整体色温与色相随情绪剧烈切换，外化心理转折节点",
    "promptText": "色彩漂移突变 Color Shift：画面整体色温与色相随情绪剧烈切换，外化心理转折节点",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/color-shift/cover.mp4",
        "caption": "色彩漂移突变 Color Shift · 代表动态",
        "note": "Eyecannndy · 800×450 · 31 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/color-shift/card-1.mp4",
        "caption": "色彩漂移突变 Color Shift · 参考 1",
        "note": "Eyecannndy · 800×520 · 42 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/color-shift/card-2.mp4",
        "caption": "色彩漂移突变 Color Shift · 参考 2",
        "note": "Eyecannndy · 800×520 · 56 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/color-shift/card-3.mp4",
        "caption": "色彩漂移突变 Color Shift · 参考 3",
        "note": "Eyecannndy · 800×450 · 89 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/color-shift/card-4.mp4",
        "caption": "色彩漂移突变 Color Shift · 参考 4",
        "note": "Eyecannndy · 800×338 · 57 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/color-shift/card-5.mp4",
        "caption": "色彩漂移突变 Color Shift · 参考 5",
        "note": "Eyecannndy · 634×356 · 69 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/color-shift/card-6.mp4",
        "caption": "色彩漂移突变 Color Shift · 参考 6",
        "note": "Eyecannndy · 640×338 · 127 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/color-shift/card-7.mp4",
        "caption": "色彩漂移突变 Color Shift · 参考 7",
        "note": "Eyecannndy · 600×338 · 94 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/color-shift/card-8.mp4",
        "caption": "色彩漂移突变 Color Shift · 参考 8",
        "note": "Eyecannndy · 600×338 · 53 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-thermal",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "热成像影调 Thermal",
    "dimensions": [
      "color",
      "vfx"
    ],
    "tagline": "以红外热力谱系重绘冷暖色块，呈现科幻监测与超现实质感",
    "summary": "以红外热力谱系重绘冷暖色块，呈现科幻监测与超现实质感",
    "description": "以红外热力谱系重绘冷暖色块，呈现科幻监测与超现实质感",
    "promptText": "热成像影调 Thermal：以红外热力谱系重绘冷暖色块，呈现科幻监测与超现实质感",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/thermal/cover.mp4",
        "caption": "热成像影调 Thermal · 代表动态",
        "note": "Eyecannndy · 800×450 · 29 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/thermal/card-1.mp4",
        "caption": "热成像影调 Thermal · 参考 1",
        "note": "Eyecannndy · 800×450 · 29 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/thermal/card-2.mp4",
        "caption": "热成像影调 Thermal · 参考 2",
        "note": "Eyecannndy · 800×450 · 33 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/thermal/card-3.mp4",
        "caption": "热成像影调 Thermal · 参考 3",
        "note": "Eyecannndy · 800×450 · 73 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/thermal/card-4.mp4",
        "caption": "热成像影调 Thermal · 参考 4",
        "note": "Eyecannndy · 800×450 · 71 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/thermal/card-5.mp4",
        "caption": "热成像影调 Thermal · 参考 5",
        "note": "Eyecannndy · 800×450 · 54 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/thermal/card-6.mp4",
        "caption": "热成像影调 Thermal · 参考 6",
        "note": "Eyecannndy · 700×394 · 58 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/thermal/card-7.mp4",
        "caption": "热成像影调 Thermal · 参考 7",
        "note": "Eyecannndy · 700×394 · 37 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/thermal/card-8.mp4",
        "caption": "热成像影调 Thermal · 参考 8",
        "note": "Eyecannndy · 700×394 · 53 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-x-ray",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "X 光透视影调 X-Ray",
    "dimensions": [
      "color",
      "vfx",
      "lens"
    ],
    "tagline": "高反差半透明骨架透视视觉，充满冷冽医学与先锋实验感",
    "summary": "高反差半透明骨架透视视觉，充满冷冽医学与先锋实验感",
    "description": "高反差半透明骨架透视视觉，充满冷冽医学与先锋实验感",
    "promptText": "X 光透视影调 X-Ray：高反差半透明骨架透视视觉，充满冷冽医学与先锋实验感",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/x-ray/cover.mp4",
        "caption": "X 光透视影调 X-Ray · 代表动态",
        "note": "Eyecannndy · 800×643 · 48 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/x-ray/card-1.mp4",
        "caption": "X 光透视影调 X-Ray · 参考 1",
        "note": "Eyecannndy · 800×643 · 62 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/x-ray/card-2.mp4",
        "caption": "X 光透视影调 X-Ray · 参考 2",
        "note": "Eyecannndy · 800×643 · 47 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/x-ray/card-3.mp4",
        "caption": "X 光透视影调 X-Ray · 参考 3",
        "note": "Eyecannndy · 700×563 · 163 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/x-ray/card-4.mp4",
        "caption": "X 光透视影调 X-Ray · 参考 4",
        "note": "Eyecannndy · 700×563 · 121 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/x-ray/card-5.mp4",
        "caption": "X 光透视影调 X-Ray · 参考 5",
        "note": "Eyecannndy · 700×563 · 65 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/x-ray/card-6.mp4",
        "caption": "X 光透视影调 X-Ray · 参考 6",
        "note": "Eyecannndy · 700×563 · 94 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/x-ray/card-7.mp4",
        "caption": "X 光透视影调 X-Ray · 参考 7",
        "note": "Eyecannndy · 700×563 · 164 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/x-ray/card-8.mp4",
        "caption": "X 光透视影调 X-Ray · 参考 8",
        "note": "Eyecannndy · 700×563 · 57 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-dystopian",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "反乌托邦冷调 Dystopian",
    "dimensions": [
      "color",
      "lighting",
      "composition"
    ],
    "tagline": "灰冷压抑的巨构尺度与孤立暖光，营造沉重末日科幻世界观",
    "summary": "灰冷压抑的巨构尺度与孤立暖光，营造沉重末日科幻世界观",
    "description": "灰冷压抑的巨构尺度与孤立暖光，营造沉重末日科幻世界观",
    "promptText": "反乌托邦冷调 Dystopian：灰冷压抑的巨构尺度与孤立暖光，营造沉重末日科幻世界观",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/dystopian/cover.mp4",
        "caption": "反乌托邦冷调 Dystopian · 代表动态",
        "note": "Eyecannndy · 800×450 · 136 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/dystopian/card-1.mp4",
        "caption": "反乌托邦冷调 Dystopian · 参考 1",
        "note": "Eyecannndy · 800×450 · 69 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/dystopian/card-2.mp4",
        "caption": "反乌托邦冷调 Dystopian · 参考 2",
        "note": "Eyecannndy · 800×450 · 104 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/dystopian/card-3.mp4",
        "caption": "反乌托邦冷调 Dystopian · 参考 3",
        "note": "Eyecannndy · 800×450 · 124 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/dystopian/card-4.mp4",
        "caption": "反乌托邦冷调 Dystopian · 参考 4",
        "note": "Eyecannndy · 800×450 · 32 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/dystopian/card-5.mp4",
        "caption": "反乌托邦冷调 Dystopian · 参考 5",
        "note": "Eyecannndy · 800×450 · 45 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/dystopian/card-6.mp4",
        "caption": "反乌托邦冷调 Dystopian · 参考 6",
        "note": "Eyecannndy · 800×450 · 51 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/dystopian/card-7.mp4",
        "caption": "反乌托邦冷调 Dystopian · 参考 7",
        "note": "Eyecannndy · 800×450 · 45 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/dystopian/card-8.mp4",
        "caption": "反乌托邦冷调 Dystopian · 参考 8",
        "note": "Eyecannndy · 800×450 · 39 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-dreamcore",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "梦核朦胧美学 Dreamcore",
    "dimensions": [
      "color",
      "lighting",
      "artStyle"
    ],
    "tagline": "轻微过曝柔焦与熟悉又陌生的空间氛围，唤起超现实怀旧",
    "summary": "轻微过曝柔焦与熟悉又陌生的空间氛围，唤起超现实怀旧",
    "description": "轻微过曝柔焦与熟悉又陌生的空间氛围，唤起超现实怀旧",
    "promptText": "梦核朦胧美学 Dreamcore：轻微过曝柔焦与熟悉又陌生的空间氛围，唤起超现实怀旧",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/dreamcore/cover.mp4",
        "caption": "梦核朦胧美学 Dreamcore · 代表动态",
        "note": "Eyecannndy · 800×450 · 23 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/dreamcore/card-1.mp4",
        "caption": "梦核朦胧美学 Dreamcore · 参考 1",
        "note": "Eyecannndy · 700×525 · 71 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/dreamcore/card-2.mp4",
        "caption": "梦核朦胧美学 Dreamcore · 参考 2",
        "note": "Eyecannndy · 800×450 · 40 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/dreamcore/card-3.mp4",
        "caption": "梦核朦胧美学 Dreamcore · 参考 3",
        "note": "Eyecannndy · 800×450 · 74 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/dreamcore/card-4.mp4",
        "caption": "梦核朦胧美学 Dreamcore · 参考 4",
        "note": "Eyecannndy · 700×394 · 56 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/dreamcore/card-5.mp4",
        "caption": "梦核朦胧美学 Dreamcore · 参考 5",
        "note": "Eyecannndy · 700×394 · 92 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/dreamcore/card-6.webp",
        "caption": "梦核朦胧美学 Dreamcore · 参考 6",
        "note": "Eyecannndy · 1920×1080 · 1 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-surrealism",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "超现实主义 Surrealism",
    "dimensions": [
      "artStyle",
      "composition",
      "color"
    ],
    "tagline": "打破常规物理逻辑与空间尺度，构筑诗意荒诞的潜意识画面",
    "summary": "打破常规物理逻辑与空间尺度，构筑诗意荒诞的潜意识画面",
    "description": "打破常规物理逻辑与空间尺度，构筑诗意荒诞的潜意识画面",
    "promptText": "超现实主义 Surrealism：打破常规物理逻辑与空间尺度，构筑诗意荒诞的潜意识画面",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/surrealism/cover.mp4",
        "caption": "超现实主义 Surrealism · 代表动态",
        "note": "Eyecannndy · 800×450 · 96 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/surrealism/card-1.mp4",
        "caption": "超现实主义 Surrealism · 参考 1",
        "note": "Eyecannndy · 800×450 · 61 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/surrealism/card-2.mp4",
        "caption": "超现实主义 Surrealism · 参考 2",
        "note": "Eyecannndy · 800×450 · 91 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/surrealism/card-3.mp4",
        "caption": "超现实主义 Surrealism · 参考 3",
        "note": "Eyecannndy · 654×480 · 68 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/surrealism/card-4.mp4",
        "caption": "超现实主义 Surrealism · 参考 4",
        "note": "Eyecannndy · 700×394 · 73 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/surrealism/card-5.mp4",
        "caption": "超现实主义 Surrealism · 参考 5",
        "note": "Eyecannndy · 540×450 · 49 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/surrealism/card-6.mp4",
        "caption": "超现实主义 Surrealism · 参考 6",
        "note": "Eyecannndy · 650×355 · 103 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/surrealism/card-7.mp4",
        "caption": "超现实主义 Surrealism · 参考 7",
        "note": "Eyecannndy · 640×338 · 127 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/surrealism/card-8.mp4",
        "caption": "超现实主义 Surrealism · 参考 8",
        "note": "Eyecannndy · 600×338 · 147 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-maximalism",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "繁复极繁主义 Maximalism",
    "dimensions": [
      "artStyle",
      "composition",
      "color"
    ],
    "tagline": "高密度色彩、纹理与道具层层堆叠，爆发强烈视觉丰饶感",
    "summary": "高密度色彩、纹理与道具层层堆叠，爆发强烈视觉丰饶感",
    "description": "高密度色彩、纹理与道具层层堆叠，爆发强烈视觉丰饶感",
    "promptText": "繁复极繁主义 Maximalism：高密度色彩、纹理与道具层层堆叠，爆发强烈视觉丰饶感",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/maximalism/cover.mp4",
        "caption": "繁复极繁主义 Maximalism · 代表动态",
        "note": "Eyecannndy · 820×492 · 50 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/maximalism/card-1.mp4",
        "caption": "繁复极繁主义 Maximalism · 参考 1",
        "note": "Eyecannndy · 800×450 · 39 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/maximalism/card-2.mp4",
        "caption": "繁复极繁主义 Maximalism · 参考 2",
        "note": "Eyecannndy · 640×388 · 64 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/maximalism/card-3.mp4",
        "caption": "繁复极繁主义 Maximalism · 参考 3",
        "note": "Eyecannndy · 600×338 · 89 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/maximalism/card-4.mp4",
        "caption": "繁复极繁主义 Maximalism · 参考 4",
        "note": "Eyecannndy · 540×350 · 73 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/maximalism/card-5.mp4",
        "caption": "繁复极繁主义 Maximalism · 参考 5",
        "note": "Eyecannndy · 500×311 · 117 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/maximalism/card-6.mp4",
        "caption": "繁复极繁主义 Maximalism · 参考 6",
        "note": "Eyecannndy · 500×281 · 158 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/maximalism/card-7.mp4",
        "caption": "繁复极繁主义 Maximalism · 参考 7",
        "note": "Eyecannndy · 500×281 · 131 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-vhs",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "VHS 模拟录像带 VHS",
    "dimensions": [
      "color",
      "vfx",
      "artStyle"
    ],
    "tagline": "磁带扫描线、色度溢色与颗粒噪点，还原 90s 家用录像真实感",
    "summary": "磁带扫描线、色度溢色与颗粒噪点，还原 90s 家用录像真实感",
    "description": "磁带扫描线、色度溢色与颗粒噪点，还原 90s 家用录像真实感",
    "promptText": "VHS 模拟录像带 VHS：磁带扫描线、色度溢色与颗粒噪点，还原 90s 家用录像真实感",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/vhs/cover.mp4",
        "caption": "VHS 模拟录像带 VHS · 代表动态",
        "note": "Eyecannndy · 800×564 · 81 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/vhs/card-1.mp4",
        "caption": "VHS 模拟录像带 VHS · 参考 1",
        "note": "Eyecannndy · 800×564 · 107 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/vhs/card-2.mp4",
        "caption": "VHS 模拟录像带 VHS · 参考 2",
        "note": "Eyecannndy · 800×564 · 49 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/vhs/card-3.mp4",
        "caption": "VHS 模拟录像带 VHS · 参考 3",
        "note": "Eyecannndy · 700×530 · 136 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/vhs/card-4.mp4",
        "caption": "VHS 模拟录像带 VHS · 参考 4",
        "note": "Eyecannndy · 800×399 · 127 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/vhs/card-5.mp4",
        "caption": "VHS 模拟录像带 VHS · 参考 5",
        "note": "Eyecannndy · 640×472 · 103 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/vhs/card-6.mp4",
        "caption": "VHS 模拟录像带 VHS · 参考 6",
        "note": "Eyecannndy · 600×450 · 100 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/vhs/card-7.mp4",
        "caption": "VHS 模拟录像带 VHS · 参考 7",
        "note": "Eyecannndy · 640×352 · 65 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/vhs/card-8.mp4",
        "caption": "VHS 模拟录像带 VHS · 参考 8",
        "note": "Eyecannndy · 640×350 · 107 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-glitch",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "数字故障艺术 Glitch",
    "dimensions": [
      "vfx",
      "color"
    ],
    "tagline": "色道分离、像素撕裂与信号错位，传递数字失控与电子张力",
    "summary": "色道分离、像素撕裂与信号错位，传递数字失控与电子张力",
    "description": "色道分离、像素撕裂与信号错位，传递数字失控与电子张力",
    "promptText": "数字故障艺术 Glitch：色道分离、像素撕裂与信号错位，传递数字失控与电子张力",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/glitch/cover.mp4",
        "caption": "数字故障艺术 Glitch · 代表动态",
        "note": "Eyecannndy · 800×450 · 70 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/glitch/card-1.mp4",
        "caption": "数字故障艺术 Glitch · 参考 1",
        "note": "Eyecannndy · 800×485 · 66 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/glitch/card-2.mp4",
        "caption": "数字故障艺术 Glitch · 参考 2",
        "note": "Eyecannndy · 800×450 · 76 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/glitch/card-3.mp4",
        "caption": "数字故障艺术 Glitch · 参考 3",
        "note": "Eyecannndy · 800×450 · 70 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/glitch/card-4.mp4",
        "caption": "数字故障艺术 Glitch · 参考 4",
        "note": "Eyecannndy · 750×422 · 89 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/glitch/card-5.mp4",
        "caption": "数字故障艺术 Glitch · 参考 5",
        "note": "Eyecannndy · 700×425 · 71 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/glitch/card-6.mp4",
        "caption": "数字故障艺术 Glitch · 参考 6",
        "note": "Eyecannndy · 600×361 · 69 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/glitch/card-7.mp4",
        "caption": "数字故障艺术 Glitch · 参考 7",
        "note": "Eyecannndy · 600×361 · 77 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/glitch/card-8.mp4",
        "caption": "数字故障艺术 Glitch · 参考 8",
        "note": "Eyecannndy · 500×364 · 66 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-pixel-art",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "像素艺术美学 Pixel Art",
    "dimensions": [
      "artStyle",
      "color"
    ],
    "tagline": "低分辨率复古像素块面质感，洋溢经典电子游戏怀旧韵味",
    "summary": "低分辨率复古像素块面质感，洋溢经典电子游戏怀旧韵味",
    "description": "低分辨率复古像素块面质感，洋溢经典电子游戏怀旧韵味",
    "promptText": "像素艺术美学 Pixel Art：低分辨率复古像素块面质感，洋溢经典电子游戏怀旧韵味",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/pixel-art/cover.mp4",
        "caption": "像素艺术美学 Pixel Art · 代表动态",
        "note": "Eyecannndy · 600×338 · 44 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/pixel-art/card-1.mp4",
        "caption": "像素艺术美学 Pixel Art · 参考 1",
        "note": "Eyecannndy · 870×388 · 72 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/pixel-art/card-2.mp4",
        "caption": "像素艺术美学 Pixel Art · 参考 2",
        "note": "Eyecannndy · 634×356 · 40 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/pixel-art/card-3.mp4",
        "caption": "像素艺术美学 Pixel Art · 参考 3",
        "note": "Eyecannndy · 600×338 · 123 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/pixel-art/card-4.mp4",
        "caption": "像素艺术美学 Pixel Art · 参考 4",
        "note": "Eyecannndy · 600×338 · 59 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-double-exposure",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "双重曝光 Double Exposure",
    "dimensions": [
      "vfx",
      "composition"
    ],
    "tagline": "两层影像半透明叠印融合，诗意呈现记忆交织与内心投射",
    "summary": "两层影像半透明叠印融合，诗意呈现记忆交织与内心投射",
    "description": "两层影像半透明叠印融合，诗意呈现记忆交织与内心投射",
    "promptText": "双重曝光 Double Exposure：两层影像半透明叠印融合，诗意呈现记忆交织与内心投射",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/double-exposure/cover.mp4",
        "caption": "双重曝光 Double Exposure · 代表动态",
        "note": "Eyecannndy · 700×394 · 86 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/double-exposure/card-1.mp4",
        "caption": "双重曝光 Double Exposure · 参考 1",
        "note": "Eyecannndy · 800×450 · 136 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/double-exposure/card-2.mp4",
        "caption": "双重曝光 Double Exposure · 参考 2",
        "note": "Eyecannndy · 800×450 · 25 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/double-exposure/card-3.mp4",
        "caption": "双重曝光 Double Exposure · 参考 3",
        "note": "Eyecannndy · 700×394 · 83 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/double-exposure/card-4.mp4",
        "caption": "双重曝光 Double Exposure · 参考 4",
        "note": "Eyecannndy · 600×441 · 105 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/double-exposure/card-5.mp4",
        "caption": "双重曝光 Double Exposure · 参考 5",
        "note": "Eyecannndy · 540×450 · 50 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/double-exposure/card-6.mp4",
        "caption": "双重曝光 Double Exposure · 参考 6",
        "note": "Eyecannndy · 540×450 · 31 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/double-exposure/card-7.mp4",
        "caption": "双重曝光 Double Exposure · 参考 7",
        "note": "Eyecannndy · 640×360 · 57 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/double-exposure/card-8.mp4",
        "caption": "双重曝光 Double Exposure · 参考 8",
        "note": "Eyecannndy · 540×420 · 28 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-stop-motion",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "定格动画 Stop Motion",
    "dimensions": [
      "artStyle",
      "vfx"
    ],
    "tagline": "实体逐帧微调拍摄带来的微颤手作感，温暖奇趣且触觉鲜明",
    "summary": "实体逐帧微调拍摄带来的微颤手作感，温暖奇趣且触觉鲜明",
    "description": "实体逐帧微调拍摄带来的微颤手作感，温暖奇趣且触觉鲜明",
    "promptText": "定格动画 Stop Motion：实体逐帧微调拍摄带来的微颤手作感，温暖奇趣且触觉鲜明",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/stop-motion/cover.mp4",
        "caption": "定格动画 Stop Motion · 代表动态",
        "note": "Eyecannndy · 700×528 · 55 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/stop-motion/card-1.mp4",
        "caption": "定格动画 Stop Motion · 参考 1",
        "note": "Eyecannndy · 700×560 · 74 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/stop-motion/card-2.mp4",
        "caption": "定格动画 Stop Motion · 参考 2",
        "note": "Eyecannndy · 700×530 · 54 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/stop-motion/card-3.mp4",
        "caption": "定格动画 Stop Motion · 参考 3",
        "note": "Eyecannndy · 640×480 · 167 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/stop-motion/card-4.mp4",
        "caption": "定格动画 Stop Motion · 参考 4",
        "note": "Eyecannndy · 600×480 · 92 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/stop-motion/card-5.mp4",
        "caption": "定格动画 Stop Motion · 参考 5",
        "note": "Eyecannndy · 600×480 · 62 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/stop-motion/card-6.mp4",
        "caption": "定格动画 Stop Motion · 参考 6",
        "note": "Eyecannndy · 600×450 · 75 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/stop-motion/card-7.mp4",
        "caption": "定格动画 Stop Motion · 参考 7",
        "note": "Eyecannndy · 700×381 · 49 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/stop-motion/card-8.mp4",
        "caption": "定格动画 Stop Motion · 参考 8",
        "note": "Eyecannndy · 700×375 · 147 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-bullet-time",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "子弹时间 Bullet Time",
    "dimensions": [
      "vfx",
      "movement"
    ],
    "tagline": "时间近乎凝滞而机位自由环绕穿梭，呈现震撼物理奇观",
    "summary": "时间近乎凝滞而机位自由环绕穿梭，呈现震撼物理奇观",
    "description": "时间近乎凝滞而机位自由环绕穿梭，呈现震撼物理奇观",
    "promptText": "子弹时间 Bullet Time：时间近乎凝滞而机位自由环绕穿梭，呈现震撼物理奇观",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/bullet-time/cover.mp4",
        "caption": "子弹时间 Bullet Time · 代表动态",
        "note": "Eyecannndy · 1044×576 · 62 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/bullet-time/card-1.mp4",
        "caption": "子弹时间 Bullet Time · 参考 1",
        "note": "Eyecannndy · 1044×576 · 52 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/bullet-time/card-2.mp4",
        "caption": "子弹时间 Bullet Time · 参考 2",
        "note": "Eyecannndy · 890×662 · 33 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/bullet-time/card-3.mp4",
        "caption": "子弹时间 Bullet Time · 参考 3",
        "note": "Eyecannndy · 800×450 · 59 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/bullet-time/card-4.mp4",
        "caption": "子弹时间 Bullet Time · 参考 4",
        "note": "Eyecannndy · 640×346 · 101 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/bullet-time/card-5.mp4",
        "caption": "子弹时间 Bullet Time · 参考 5",
        "note": "Eyecannndy · 540×410 · 61 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/bullet-time/card-6.mp4",
        "caption": "子弹时间 Bullet Time · 参考 6",
        "note": "Eyecannndy · 600×338 · 130 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/bullet-time/card-7.mp4",
        "caption": "子弹时间 Bullet Time · 参考 7",
        "note": "Eyecannndy · 500×281 · 129 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/bullet-time/card-8.mp4",
        "caption": "子弹时间 Bullet Time · 参考 8",
        "note": "Eyecannndy · 500×281 · 215 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-slow-motion",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "升格慢动作 Slow Motion",
    "dimensions": [
      "vfx"
    ],
    "tagline": "高帧率放慢时间流速，放大发丝、水滴与微表情的诗意张力",
    "summary": "高帧率放慢时间流速，放大发丝、水滴与微表情的诗意张力",
    "description": "高帧率放慢时间流速，放大发丝、水滴与微表情的诗意张力",
    "promptText": "升格慢动作 Slow Motion：高帧率放慢时间流速，放大发丝、水滴与微表情的诗意张力",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/slow-motion/cover.mp4",
        "caption": "升格慢动作 Slow Motion · 代表动态",
        "note": "Eyecannndy · 800×450 · 48 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/slow-motion/card-1.mp4",
        "caption": "升格慢动作 Slow Motion · 参考 1",
        "note": "Eyecannndy · 700×563 · 94 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/slow-motion/card-2.mp4",
        "caption": "升格慢动作 Slow Motion · 参考 2",
        "note": "Eyecannndy · 700×529 · 66 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/slow-motion/card-3.mp4",
        "caption": "升格慢动作 Slow Motion · 参考 3",
        "note": "Eyecannndy · 800×450 · 76 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/slow-motion/card-4.mp4",
        "caption": "升格慢动作 Slow Motion · 参考 4",
        "note": "Eyecannndy · 800×450 · 79 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/slow-motion/card-5.mp4",
        "caption": "升格慢动作 Slow Motion · 参考 5",
        "note": "Eyecannndy · 700×467 · 108 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/slow-motion/card-6.mp4",
        "caption": "升格慢动作 Slow Motion · 参考 6",
        "note": "Eyecannndy · 700×394 · 56 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/slow-motion/card-7.mp4",
        "caption": "升格慢动作 Slow Motion · 参考 7",
        "note": "Eyecannndy · 700×394 · 53 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/slow-motion/card-8.mp4",
        "caption": "升格慢动作 Slow Motion · 参考 8",
        "note": "Eyecannndy · 600×441 · 85 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-step-printing",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "抽帧阶梯拖影 Step-Printing",
    "dimensions": [
      "vfx",
      "movement"
    ],
    "tagline": "低帧率慢门叠印制造断续跳跃残影，浓郁王家卫式复古浪漫",
    "summary": "低帧率慢门叠印制造断续跳跃残影，浓郁王家卫式复古浪漫",
    "description": "低帧率慢门叠印制造断续跳跃残影，浓郁王家卫式复古浪漫",
    "promptText": "抽帧阶梯拖影 Step-Printing：低帧率慢门叠印制造断续跳跃残影，浓郁王家卫式复古浪漫",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/step-printing/cover.mp4",
        "caption": "抽帧阶梯拖影 Step-Printing · 代表动态",
        "note": "Eyecannndy · 960×540 · 57 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/step-printing/card-1.mp4",
        "caption": "抽帧阶梯拖影 Step-Printing · 参考 1",
        "note": "Eyecannndy · 800×450 · 48 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/step-printing/card-2.mp4",
        "caption": "抽帧阶梯拖影 Step-Printing · 参考 2",
        "note": "Eyecannndy · 750×393 · 30 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/step-printing/card-3.mp4",
        "caption": "抽帧阶梯拖影 Step-Printing · 参考 3",
        "note": "Eyecannndy · 700×394 · 74 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/step-printing/card-4.mp4",
        "caption": "抽帧阶梯拖影 Step-Printing · 参考 4",
        "note": "Eyecannndy · 700×394 · 58 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/step-printing/card-5.mp4",
        "caption": "抽帧阶梯拖影 Step-Printing · 参考 5",
        "note": "Eyecannndy · 640×360 · 82 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/step-printing/card-6.mp4",
        "caption": "抽帧阶梯拖影 Step-Printing · 参考 6",
        "note": "Eyecannndy · 640×360 · 157 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/step-printing/card-7.mp4",
        "caption": "抽帧阶梯拖影 Step-Printing · 参考 7",
        "note": "Eyecannndy · 540×420 · 28 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/step-printing/card-8.mp4",
        "caption": "抽帧阶梯拖影 Step-Printing · 参考 8",
        "note": "Eyecannndy · 500×281 · 78 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-freeze-frame",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "定格静止帧 Freeze Frame",
    "dimensions": [
      "vfx"
    ],
    "tagline": "将动态叙事骤然凝固在单一决定性瞬间，强调冲击与余韵",
    "summary": "将动态叙事骤然凝固在单一决定性瞬间，强调冲击与余韵",
    "description": "将动态叙事骤然凝固在单一决定性瞬间，强调冲击与余韵",
    "promptText": "定格静止帧 Freeze Frame：将动态叙事骤然凝固在单一决定性瞬间，强调冲击与余韵",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/freeze-frame/cover.mp4",
        "caption": "定格静止帧 Freeze Frame · 代表动态",
        "note": "Eyecannndy · 960×540 · 15 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/freeze-frame/card-1.mp4",
        "caption": "定格静止帧 Freeze Frame · 参考 1",
        "note": "Eyecannndy · 960×540 · 55 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/freeze-frame/card-2.mp4",
        "caption": "定格静止帧 Freeze Frame · 参考 2",
        "note": "Eyecannndy · 800×600 · 29 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/freeze-frame/card-3.mp4",
        "caption": "定格静止帧 Freeze Frame · 参考 3",
        "note": "Eyecannndy · 800×450 · 89 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/freeze-frame/card-4.mp4",
        "caption": "定格静止帧 Freeze Frame · 参考 4",
        "note": "Eyecannndy · 800×450 · 51 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/freeze-frame/card-5.mp4",
        "caption": "定格静止帧 Freeze Frame · 参考 5",
        "note": "Eyecannndy · 800×400 · 65 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/freeze-frame/card-6.mp4",
        "caption": "定格静止帧 Freeze Frame · 参考 6",
        "note": "Eyecannndy · 800×400 · 54 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/freeze-frame/card-7.mp4",
        "caption": "定格静止帧 Freeze Frame · 参考 7",
        "note": "Eyecannndy · 700×420 · 16 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/freeze-frame/card-8.mp4",
        "caption": "定格静止帧 Freeze Frame · 参考 8",
        "note": "Eyecannndy · 600×339 · 84 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-motion-blur",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "慢门动态模糊 Motion Blur",
    "dimensions": [
      "vfx",
      "movement"
    ],
    "tagline": "拉长曝光保留大幅运动拖影，强化速度疾驰或恍惚迷离情绪",
    "summary": "拉长曝光保留大幅运动拖影，强化速度疾驰或恍惚迷离情绪",
    "description": "拉长曝光保留大幅运动拖影，强化速度疾驰或恍惚迷离情绪",
    "promptText": "慢门动态模糊 Motion Blur：拉长曝光保留大幅运动拖影，强化速度疾驰或恍惚迷离情绪",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/motion-blur/cover.mp4",
        "caption": "慢门动态模糊 Motion Blur · 代表动态",
        "note": "Eyecannndy · 800×533 · 44 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/motion-blur/card-1.mp4",
        "caption": "慢门动态模糊 Motion Blur · 参考 1",
        "note": "Eyecannndy · 800×604 · 29 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/motion-blur/card-2.mp4",
        "caption": "慢门动态模糊 Motion Blur · 参考 2",
        "note": "Eyecannndy · 800×553 · 37 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/motion-blur/card-3.mp4",
        "caption": "慢门动态模糊 Motion Blur · 参考 3",
        "note": "Eyecannndy · 800×527 · 8 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/motion-blur/card-4.mp4",
        "caption": "慢门动态模糊 Motion Blur · 参考 4",
        "note": "Eyecannndy · 700×533 · 74 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/motion-blur/card-5.mp4",
        "caption": "慢门动态模糊 Motion Blur · 参考 5",
        "note": "Eyecannndy · 800×450 · 66 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/motion-blur/card-6.mp4",
        "caption": "慢门动态模糊 Motion Blur · 参考 6",
        "note": "Eyecannndy · 800×450 · 42 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/motion-blur/card-7.mp4",
        "caption": "慢门动态模糊 Motion Blur · 参考 7",
        "note": "Eyecannndy · 700×493 · 13 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/motion-blur/card-8.mp4",
        "caption": "慢门动态模糊 Motion Blur · 参考 8",
        "note": "Eyecannndy · 700×394 · 27 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-speed-ramping",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "变速升降格 Speed Ramping",
    "dimensions": [
      "vfx",
      "movement"
    ],
    "tagline": "同一镜头内疾速快放与骤然慢动作平滑切换，节奏张力爆棚",
    "summary": "同一镜头内疾速快放与骤然慢动作平滑切换，节奏张力爆棚",
    "description": "同一镜头内疾速快放与骤然慢动作平滑切换，节奏张力爆棚",
    "promptText": "变速升降格 Speed Ramping：同一镜头内疾速快放与骤然慢动作平滑切换，节奏张力爆棚",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/speed-ramping/cover.mp4",
        "caption": "变速升降格 Speed Ramping · 代表动态",
        "note": "Eyecannndy · 800×450 · 76 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/speed-ramping/card-1.mp4",
        "caption": "变速升降格 Speed Ramping · 参考 1",
        "note": "Eyecannndy · 800×600 · 35 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/speed-ramping/card-2.mp4",
        "caption": "变速升降格 Speed Ramping · 参考 2",
        "note": "Eyecannndy · 700×525 · 87 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/speed-ramping/card-3.mp4",
        "caption": "变速升降格 Speed Ramping · 参考 3",
        "note": "Eyecannndy · 800×450 · 57 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/speed-ramping/card-4.mp4",
        "caption": "变速升降格 Speed Ramping · 参考 4",
        "note": "Eyecannndy · 800×450 · 142 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/speed-ramping/card-5.mp4",
        "caption": "变速升降格 Speed Ramping · 参考 5",
        "note": "Eyecannndy · 700×487 · 95 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/speed-ramping/card-6.mp4",
        "caption": "变速升降格 Speed Ramping · 参考 6",
        "note": "Eyecannndy · 700×394 · 98 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/speed-ramping/card-7.mp4",
        "caption": "变速升降格 Speed Ramping · 参考 7",
        "note": "Eyecannndy · 600×453 · 87 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/speed-ramping/card-8.mp4",
        "caption": "变速升降格 Speed Ramping · 参考 8",
        "note": "Eyecannndy · 700×294 · 127 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-undercranking",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "降格快动作 Undercranking",
    "dimensions": [
      "vfx"
    ],
    "tagline": "低于标准帧率拍摄加快运动节奏，营造亢奋、滑稽或躁动感",
    "summary": "低于标准帧率拍摄加快运动节奏，营造亢奋、滑稽或躁动感",
    "description": "低于标准帧率拍摄加快运动节奏，营造亢奋、滑稽或躁动感",
    "promptText": "降格快动作 Undercranking：低于标准帧率拍摄加快运动节奏，营造亢奋、滑稽或躁动感",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/undercranking/cover.mp4",
        "caption": "降格快动作 Undercranking · 代表动态",
        "note": "Eyecannndy · 800×450 · 67 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/undercranking/card-1.mp4",
        "caption": "降格快动作 Undercranking · 参考 1",
        "note": "Eyecannndy · 800×605 · 39 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/undercranking/card-2.mp4",
        "caption": "降格快动作 Undercranking · 参考 2",
        "note": "Eyecannndy · 800×553 · 37 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/undercranking/card-3.mp4",
        "caption": "降格快动作 Undercranking · 参考 3",
        "note": "Eyecannndy · 800×450 · 64 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/undercranking/card-4.mp4",
        "caption": "降格快动作 Undercranking · 参考 4",
        "note": "Eyecannndy · 700×493 · 52 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/undercranking/card-5.mp4",
        "caption": "降格快动作 Undercranking · 参考 5",
        "note": "Eyecannndy · 750×460 · 38 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/undercranking/card-6.mp4",
        "caption": "降格快动作 Undercranking · 参考 6",
        "note": "Eyecannndy · 700×394 · 96 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/undercranking/card-7.mp4",
        "caption": "降格快动作 Undercranking · 参考 7",
        "note": "Eyecannndy · 600×338 · 51 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/undercranking/card-8.mp4",
        "caption": "降格快动作 Undercranking · 参考 8",
        "note": "Eyecannndy · 600×338 · 58 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-echo-printing",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "多重残影 Echo Printing",
    "dimensions": [
      "vfx",
      "movement"
    ],
    "tagline": "连续动作帧叠加出半透明拖尾残影，呈现迷幻时间流动轨迹",
    "summary": "连续动作帧叠加出半透明拖尾残影，呈现迷幻时间流动轨迹",
    "description": "连续动作帧叠加出半透明拖尾残影，呈现迷幻时间流动轨迹",
    "promptText": "多重残影 Echo Printing：连续动作帧叠加出半透明拖尾残影，呈现迷幻时间流动轨迹",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/echo-printing/cover.mp4",
        "caption": "多重残影 Echo Printing · 代表动态",
        "note": "Eyecannndy · 800×553 · 37 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/echo-printing/card-1.mp4",
        "caption": "多重残影 Echo Printing · 参考 1",
        "note": "Eyecannndy · 800×604 · 48 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/echo-printing/card-2.mp4",
        "caption": "多重残影 Echo Printing · 参考 2",
        "note": "Eyecannndy · 800×604 · 29 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/echo-printing/card-3.mp4",
        "caption": "多重残影 Echo Printing · 参考 3",
        "note": "Eyecannndy · 800×533 · 51 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/echo-printing/card-4.mp4",
        "caption": "多重残影 Echo Printing · 参考 4",
        "note": "Eyecannndy · 800×450 · 66 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/echo-printing/card-5.mp4",
        "caption": "多重残影 Echo Printing · 参考 5",
        "note": "Eyecannndy · 800×450 · 42 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/echo-printing/card-6.mp4",
        "caption": "多重残影 Echo Printing · 参考 6",
        "note": "Eyecannndy · 800×450 · 54 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/echo-printing/card-7.mp4",
        "caption": "多重残影 Echo Printing · 参考 7",
        "note": "Eyecannndy · 700×325 · 64 帧动态 WebP"
      },
      {
        "id": "9",
        "url": "/eyecandy-assets/echo-printing/card-8.mp4",
        "caption": "多重残影 Echo Printing · 参考 8",
        "note": "Eyecannndy · 640×350 · 146 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-stutter",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "频闪抽帧跳顿 Stutter",
    "dimensions": [
      "vfx"
    ],
    "tagline": "刻意抽帧造成机械顿挫与闪烁节拍，极具先锋 MV 爆发力",
    "summary": "刻意抽帧造成机械顿挫与闪烁节拍，极具先锋 MV 爆发力",
    "description": "刻意抽帧造成机械顿挫与闪烁节拍，极具先锋 MV 爆发力",
    "promptText": "频闪抽帧跳顿 Stutter：刻意抽帧造成机械顿挫与闪烁节拍，极具先锋 MV 爆发力",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/stutter/cover.mp4",
        "caption": "频闪抽帧跳顿 Stutter · 代表动态",
        "note": "Eyecannndy · 500×344 · 57 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/stutter/card-1.mp4",
        "caption": "频闪抽帧跳顿 Stutter · 参考 1",
        "note": "Eyecannndy · 500×344 · 62 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/stutter/card-2.mp4",
        "caption": "频闪抽帧跳顿 Stutter · 参考 2",
        "note": "Eyecannndy · 500×344 · 100 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-slit-scan",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "狭缝扫描时间 Slit-Scan",
    "dimensions": [
      "vfx",
      "lens"
    ],
    "tagline": "逐行错位采集时间帧，将空间扭曲成流动的超现实光带切片",
    "summary": "逐行错位采集时间帧，将空间扭曲成流动的超现实光带切片",
    "description": "逐行错位采集时间帧，将空间扭曲成流动的超现实光带切片",
    "promptText": "狭缝扫描时间 Slit-Scan：逐行错位采集时间帧，将空间扭曲成流动的超现实光带切片",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/slit-scan/cover.mp4",
        "caption": "狭缝扫描时间 Slit-Scan · 代表动态",
        "note": "Eyecannndy · 726×521 · 112 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/slit-scan/card-1.mp4",
        "caption": "狭缝扫描时间 Slit-Scan · 参考 1",
        "note": "Eyecannndy · 800×340 · 175 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/slit-scan/card-2.mp4",
        "caption": "狭缝扫描时间 Slit-Scan · 参考 2",
        "note": "Eyecannndy · 600×449 · 49 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/slit-scan/card-3.mp4",
        "caption": "狭缝扫描时间 Slit-Scan · 参考 3",
        "note": "Eyecannndy · 600×449 · 56 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/slit-scan/card-4.mp4",
        "caption": "狭缝扫描时间 Slit-Scan · 参考 4",
        "note": "Eyecannndy · 600×449 · 51 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/slit-scan/card-5.mp4",
        "caption": "狭缝扫描时间 Slit-Scan · 参考 5",
        "note": "Eyecannndy · 600×449 · 47 帧动态 WebP"
      },
      {
        "id": "7",
        "url": "/eyecandy-assets/slit-scan/card-6.mp4",
        "caption": "狭缝扫描时间 Slit-Scan · 参考 6",
        "note": "Eyecannndy · 530×398 · 75 帧动态 WebP"
      },
      {
        "id": "8",
        "url": "/eyecandy-assets/slit-scan/card-7.mp4",
        "caption": "狭缝扫描时间 Slit-Scan · 参考 7",
        "note": "Eyecannndy · 500×281 · 47 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-boomerang",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "往复循环 Boomerang",
    "dimensions": [
      "vfx"
    ],
    "tagline": "正放与倒放无缝往复循环，制造轻松魔性的视觉节拍感",
    "summary": "正放与倒放无缝往复循环，制造轻松魔性的视觉节拍感",
    "description": "正放与倒放无缝往复循环，制造轻松魔性的视觉节拍感",
    "promptText": "往复循环 Boomerang：正放与倒放无缝往复循环，制造轻松魔性的视觉节拍感",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/boomerang/cover.mp4",
        "caption": "往复循环 Boomerang · 代表动态",
        "note": "Eyecannndy · 700×394 · 37 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/boomerang/card-1.mp4",
        "caption": "往复循环 Boomerang · 参考 1",
        "note": "Eyecannndy · 700×394 · 55 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/boomerang/card-2.mp4",
        "caption": "往复循环 Boomerang · 参考 2",
        "note": "Eyecannndy · 700×394 · 39 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/boomerang/card-3.mp4",
        "caption": "往复循环 Boomerang · 参考 3",
        "note": "Eyecannndy · 700×394 · 42 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/boomerang/card-4.mp4",
        "caption": "往复循环 Boomerang · 参考 4",
        "note": "Eyecannndy · 500×344 · 23 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/boomerang/card-5.mp4",
        "caption": "往复循环 Boomerang · 参考 5",
        "note": "Eyecannndy · 500×344 · 56 帧动态 WebP"
      }
    ]
  },
  {
    "id": "ec-wigglegram",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "摇晃立体照片 Wigglegram",
    "dimensions": [
      "vfx",
      "lens"
    ],
    "tagline": "多镜头微视差循环抖动，将静态瞬间激活成复古 3D 动感",
    "summary": "多镜头微视差循环抖动，将静态瞬间激活成复古 3D 动感",
    "description": "多镜头微视差循环抖动，将静态瞬间激活成复古 3D 动感",
    "promptText": "摇晃立体照片 Wigglegram：多镜头微视差循环抖动，将静态瞬间激活成复古 3D 动感",
    "demos": [
      {
        "id": "1",
        "url": "/eyecandy-assets/wigglegram/cover.mp4",
        "caption": "摇晃立体照片 Wigglegram · 代表动态",
        "note": "Eyecannndy · 720×406 · 143 帧动态 WebP"
      },
      {
        "id": "2",
        "url": "/eyecandy-assets/wigglegram/card-1.mp4",
        "caption": "摇晃立体照片 Wigglegram · 参考 1",
        "note": "Eyecannndy · 800×450 · 56 帧动态 WebP"
      },
      {
        "id": "3",
        "url": "/eyecandy-assets/wigglegram/card-2.mp4",
        "caption": "摇晃立体照片 Wigglegram · 参考 2",
        "note": "Eyecannndy · 800×450 · 26 帧动态 WebP"
      },
      {
        "id": "4",
        "url": "/eyecandy-assets/wigglegram/card-3.mp4",
        "caption": "摇晃立体照片 Wigglegram · 参考 3",
        "note": "Eyecannndy · 720×406 · 78 帧动态 WebP"
      },
      {
        "id": "5",
        "url": "/eyecandy-assets/wigglegram/card-4.mp4",
        "caption": "摇晃立体照片 Wigglegram · 参考 4",
        "note": "Eyecannndy · 600×458 · 59 帧动态 WebP"
      },
      {
        "id": "6",
        "url": "/eyecandy-assets/wigglegram/card-5.mp4",
        "caption": "摇晃立体照片 Wigglegram · 参考 5",
        "note": "Eyecannndy · 568×320 · 189 帧动态 WebP"
      }
    ]
  },
  {
    "id": "vs-extreme-long-shot",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "景别",
    "label": "大远景 Extreme Long Shot",
    "vsSubcat": "shot-types",
    "dimensions": [
      "shotSize"
    ],
    "tagline": "环境吞没人物，确立宏观尺度",
    "summary": "主体极小、环境占绝对主导。",
    "description": "大远景将人物缩小至环境中的微点，强调空间浩瀚、孤独感或故事发生的宏大地理背景。",
    "promptText": "extreme long shot, vast environment dominating frame, tiny distant subject, grand cinematic scale",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/extreme-long-shot.mp4",
        "caption": "大远景 Extreme Long Shot 标准示例",
        "note": "环境吞没人物，确立宏观尺度"
      }
    ]
  },
  {
    "id": "vs-long-shot",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "景别",
    "label": "远景 Long Shot",
    "vsSubcat": "shot-types",
    "dimensions": [
      "shotSize"
    ],
    "tagline": "完整全身与周围环境共存",
    "summary": "人物从头到脚完整入画并保留大片环境。",
    "description": "远景清晰交代人物姿态与所处空间的关系，是调度动作、交代站位与场景氛围的经典景别。",
    "promptText": "long shot, full figure seen from distance within surrounding environment, clear spatial context",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/long-shot.mp4",
        "caption": "远景 Long Shot 标准示例",
        "note": "完整全身与周围环境共存"
      }
    ]
  },
  {
    "id": "vs-full-body",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "景别",
    "label": "全身景 Full Body",
    "vsSubcat": "shot-types",
    "dimensions": [
      "shotSize"
    ],
    "tagline": "头顶至脚底紧凑留白",
    "summary": "人物全身完整呈现且占据画面主要高度。",
    "description": "全身景在保留少量上下留白的前提下完整展示服装造型、肢体语言与站姿气场，常用于时装与角色登场。",
    "promptText": "full body shot, head to toe framing, subject filling frame height, clean vertical margins",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/full-body.mp4",
        "caption": "全身景 Full Body 标准示例",
        "note": "头顶至脚底紧凑留白"
      }
    ]
  },
  {
    "id": "vs-cowboy-shot",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "景别",
    "label": "牛仔景 Cowboy Shot",
    "vsSubcat": "shot-types",
    "dimensions": [
      "shotSize"
    ],
    "tagline": "大腿中部至头顶的张力景别",
    "summary": "裁切在大腿中部，兼顾表情与手部动作。",
    "description": "源于西部片展示腰间配枪的需求，牛仔景在中景与全身之间取得平衡，适合表现角色蓄势待发的姿态。",
    "promptText": "cowboy shot, mid-thigh up framing, balanced posture and facial expression, poised stance",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/cowboy-shot.mp4",
        "caption": "牛仔景 Cowboy Shot 标准示例",
        "note": "大腿中部至头顶的张力景别"
      }
    ]
  },
  {
    "id": "vs-medium-shot",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "景别",
    "label": "中景 Medium Shot",
    "vsSubcat": "shot-types",
    "dimensions": [
      "shotSize"
    ],
    "tagline": "腰部以上，最自然的叙事距离",
    "summary": "呈现腰部以上动作与环境互动。",
    "description": "中景模拟社交对话时的舒适视距，兼顾面部情绪、手势交流与背景信息，是影视剪辑使用率最高的景别。",
    "promptText": "medium shot, waist-up framing, natural conversational distance, clear body language and face",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/medium-shot.mp4",
        "caption": "中景 Medium Shot 标准示例",
        "note": "腰部以上，最自然的叙事距离"
      }
    ]
  },
  {
    "id": "vs-medium-close-up",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "景别",
    "label": "中近景 Medium Close-Up",
    "vsSubcat": "shot-types",
    "dimensions": [
      "shotSize"
    ],
    "tagline": "胸部以上，聚焦神态与呼吸",
    "summary": "从胸口切至头顶，情绪表达更聚焦。",
    "description": "中近景剥离多余手部与环境干扰，将观众注意力集中于眼神、微表情与肩颈姿态，适合对白与情感递进。",
    "promptText": "medium close-up, chest-up framing, intimate facial expression, subtle background separation",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/medium-close-up.mp4",
        "caption": "中近景 Medium Close-Up 标准示例",
        "note": "胸部以上，聚焦神态与呼吸"
      }
    ]
  },
  {
    "id": "vs-choker",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "景别",
    "label": "紧凑特写 Choker",
    "vsSubcat": "shot-types",
    "dimensions": [
      "shotSize"
    ],
    "tagline": "眉毛至下巴的压迫式框取",
    "summary": "裁掉额头与下巴边缘，极致放大情绪。",
    "description": "紧凑特写比常规特写更进一步逼近五官核心，强烈放大紧张、怀疑或压迫情绪，常用于戏剧高潮。",
    "promptText": "choker shot, tight framing from brow to chin, intense emotional proximity, minimal headroom",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/choker.mp4",
        "caption": "紧凑特写 Choker 标准示例",
        "note": "眉毛至下巴的压迫式框取"
      }
    ]
  },
  {
    "id": "vs-extreme-close-up",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "景别",
    "label": "大特写 Extreme Close-Up",
    "vsSubcat": "shot-types",
    "dimensions": [
      "shotSize"
    ],
    "tagline": "微观细节充满整个银幕",
    "summary": "放大眼睛、指尖或器物局部纹理。",
    "description": "大特写把极小细节推至全画幅，营造强烈生理冲击力、悬疑线索感或极致材质表现。",
    "promptText": "extreme close-up, macro detail filling the entire frame, sharp micro texture, intense focus",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/extreme-close-up.mp4",
        "caption": "大特写 Extreme Close-Up 标准示例",
        "note": "微观细节充满整个银幕"
      }
    ]
  },
  {
    "id": "vs-establishing-shot",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "景别",
    "label": "建立镜头 Establishing Shot",
    "vsSubcat": "shot-types",
    "dimensions": [
      "shotSize",
      "composition"
    ],
    "tagline": "开场交代时间、地点与基调",
    "summary": "新场景首个交代宏观空间的镜头。",
    "description": "建立镜头通常置于场次开头，迅速告诉观众当前身处何处、昼夜天候与整体氛围。",
    "promptText": "establishing shot, opening wide view setting location time and mood, architectural context",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/establishing-shot.mp4",
        "caption": "建立镜头 Establishing Shot 标准示例",
        "note": "开场交代时间、地点与基调"
      }
    ]
  },
  {
    "id": "vs-master-shot",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "景别",
    "label": "主镜头 Master Shot",
    "vsSubcat": "shot-types",
    "dimensions": [
      "shotSize",
      "composition",
      "movement"
    ],
    "tagline": "完整覆盖整场戏的调度基准",
    "summary": "一次容纳主要角色与空间动线。",
    "description": "主镜头以较宽画幅连贯记录整场戏的走位与互动，为后续切入近景与反打提供空间锚点。",
    "promptText": "master shot, wide continuous framing capturing all key subjects and blocking in scene",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/master-shot.mp4",
        "caption": "主镜头 Master Shot 标准示例",
        "note": "完整覆盖整场戏的调度基准"
      }
    ]
  },
  {
    "id": "vs-group-shot",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "群像景别 Group Shot",
    "vsSubcat": "shot-types",
    "dimensions": [
      "composition"
    ],
    "tagline": "多人站位与层级秩序呈现",
    "summary": "将三位以上人物组织在同一画幅。",
    "description": "群像镜头利用前中后景高低错落与视线朝向，在一帧内交代团队关系与戏剧重心。",
    "promptText": "group shot, ensemble framing with layered depth, balanced multi-subject positioning",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/group-shot.mp4",
        "caption": "群像景别 Group Shot 标准示例",
        "note": "多人站位与层级秩序呈现"
      }
    ]
  },
  {
    "id": "vs-insert",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "景别",
    "label": "插入镜头 Insert",
    "vsSubcat": "shot-types",
    "dimensions": [
      "shotSize",
      "editing"
    ],
    "tagline": "关键道具与动作线索特写",
    "summary": "短促强调信件、按钮或表盘等细节。",
    "description": "插入镜头专门放大推进叙事的关键物体或手部动作，帮助观众在节奏中瞬间抓住信息点。",
    "promptText": "insert shot, tight detail framing of key prop or hand action, crisp narrative focus",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/insert.mp4",
        "caption": "插入镜头 Insert 标准示例",
        "note": "关键道具与动作线索特写"
      }
    ]
  },
  {
    "id": "vs-cutaway",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "景别",
    "label": "切离镜头 Cutaway",
    "vsSubcat": "shot-types",
    "dimensions": [
      "shotSize",
      "editing"
    ],
    "tagline": "主动作之外的环境与细节补充",
    "summary": "暂时离开主体切向旁观细节。",
    "description": "切离镜头用于展示主体视线之外的同步事件、环境氛围或反应线索，同时方便调节剪辑节奏。",
    "promptText": "cutaway shot, brief detail outside main action providing context and pacing relief",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/cutaway.mp4",
        "caption": "切离镜头 Cutaway 标准示例",
        "note": "主动作之外的环境与细节补充"
      }
    ]
  },
  {
    "id": "vs-reaction-shot",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "景别",
    "label": "反应镜头 Reaction Shot",
    "vsSubcat": "shot-types",
    "dimensions": [
      "shotSize",
      "editing"
    ],
    "tagline": "以倾听者表情放大戏剧张力",
    "summary": "捕捉角色对事件或台词的即时情绪。",
    "description": "反应镜头往往比说话者本人更有感染力，通过停顿、眼神变化与微动作传递未说出口的潜台词。",
    "promptText": "reaction shot, tight framing on subject emotional response, subtle facial micro-expression",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/reaction-shot.mp4",
        "caption": "反应镜头 Reaction Shot 标准示例",
        "note": "以倾听者表情放大戏剧张力"
      }
    ]
  },
  {
    "id": "vs-single",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "单人镜头 Single",
    "vsSubcat": "shot-types",
    "dimensions": [
      "composition"
    ],
    "tagline": "画幅内仅保留一位核心角色",
    "summary": "纯净聚焦单一人物的情绪与视线。",
    "description": "单人镜头将角色从对手戏中剥离出来，赋予观众更私密、专注的情感连接。",
    "promptText": "single shot, isolated framing on one character, clean uncluttered background",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/single.mp4",
        "caption": "单人镜头 Single 标准示例",
        "note": "画幅内仅保留一位核心角色"
      }
    ]
  },
  {
    "id": "vs-three-shot",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "三人构图 Three-Shot",
    "vsSubcat": "shot-types",
    "dimensions": [
      "composition"
    ],
    "tagline": "三角关系与视觉重心分配",
    "summary": "三位角色同框构成稳定或对抗张力。",
    "description": "三人镜头天然形成三角几何结构，常通过前景遮挡与中间位突出权力归属与情绪偏向。",
    "promptText": "three-shot, triangular ensemble framing of three subjects, clear visual hierarchy",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/three-shot.mp4",
        "caption": "三人构图 Three-Shot 标准示例",
        "note": "三角关系与视觉重心分配"
      }
    ]
  },
  {
    "id": "vs-eye-level",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "机位",
    "label": "平视机位 Eye-Level",
    "vsSubcat": "camera-angles",
    "dimensions": [
      "angle"
    ],
    "tagline": "客观中立的人眼视线高度",
    "summary": "镜头与人物眼睛齐平。",
    "description": "平视机位是最自然、无偏见的视角，不刻意夸大或矮化角色，适合写实叙事与平等对话。",
    "promptText": "eye-level shot, neutral camera height aligned with subject eyes, natural objective perspective",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-angles/eye-level.jpg",
        "caption": "平视机位 Eye-Level 标准示例",
        "note": "客观中立的人眼视线高度"
      }
    ]
  },
  {
    "id": "vs-shoulder-level",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "机位",
    "label": "肩平机位 Shoulder-Level",
    "vsSubcat": "camera-angles",
    "dimensions": [
      "angle"
    ],
    "tagline": "略低于平视的柔和权威感",
    "summary": "机位位于肩部高度轻微仰视。",
    "description": "肩平机位在看似自然的观感中悄然增强角色气场，同时比典型低机位更克制含蓄。",
    "promptText": "shoulder-level camera angle, subtle low vantage just below eye line, natural heroic poise",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-angles/shoulder-level.jpg",
        "caption": "肩平机位 Shoulder-Level 标准示例",
        "note": "略低于平视的柔和权威感"
      }
    ]
  },
  {
    "id": "vs-hip-level",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "机位",
    "label": "胯部机位 Hip-Level",
    "vsSubcat": "camera-angles",
    "dimensions": [
      "angle"
    ],
    "tagline": "腰胯高度强化动作与站姿",
    "summary": "机位位于腰胯高度平视或微仰。",
    "description": "胯部机位让腿部线条、腰间道具与环境纵深同时凸显，常见于对峙、行进与动作场面。",
    "promptText": "hip-level shot, low waist-high camera placement emphasizing posture and stride",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-angles/hip-level.jpg",
        "caption": "胯部机位 Hip-Level 标准示例",
        "note": "腰胯高度强化动作与站姿"
      }
    ]
  },
  {
    "id": "vs-birds-eye",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "机位",
    "label": "鸟瞰高空 Bird's-Eye",
    "vsSubcat": "camera-angles",
    "dimensions": [
      "angle"
    ],
    "tagline": "高空俯视的全局秩序感",
    "summary": "比高机位更高的俯瞰视角。",
    "description": "鸟瞰视角将道路、人群与建筑转化为几何图案，带来上帝视角般的抽离感与宿命氛围。",
    "promptText": "bird's-eye view, elevated high downward vantage, geometric spatial layout from above",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-angles/birds-eye.jpg",
        "caption": "鸟瞰高空 Bird's-Eye 标准示例",
        "note": "高空俯视的全局秩序感"
      }
    ]
  },
  {
    "id": "vs-three-quarter",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "机位",
    "label": "四分之三侧 Three-Quarter",
    "vsSubcat": "camera-angles",
    "dimensions": [
      "angle"
    ],
    "tagline": "最具立体层次的经典角度",
    "summary": "介于正脸与纯侧面之间。",
    "description": "四分之三侧角度同时展示面部轮廓与双眼情感，是最具雕塑感与电影感的人物机位。",
    "promptText": "three-quarter angle portrait, balanced front and profile perspective, sculpted facial depth",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-angles/three-quarter.jpg",
        "caption": "四分之三侧 Three-Quarter 标准示例",
        "note": "最具立体层次的经典角度"
      }
    ]
  },
  {
    "id": "vs-reverse-angle",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "机位",
    "label": "反打机位 Reverse Angle",
    "vsSubcat": "camera-angles",
    "dimensions": [
      "angle",
      "editing"
    ],
    "tagline": "对向切换构建对话空间",
    "summary": "与上一镜头方向相反的对应机位。",
    "description": "反打机位遵循轴线原则，在两个视角间交替切换，让观众沉浸于连贯的对话空间中。",
    "promptText": "reverse angle shot, opposite conversational axis perspective, matching eye-line continuity",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-angles/reverse-angle.jpg",
        "caption": "反打机位 Reverse Angle 标准示例",
        "note": "对向切换构建对话空间"
      }
    ]
  },
  {
    "id": "vs-trunk-shot",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "机位",
    "label": "后备箱仰拍 Trunk Shot",
    "vsSubcat": "camera-angles",
    "dimensions": [
      "angle",
      "composition"
    ],
    "tagline": "狭小暗框内的极低俯视反打",
    "summary": "模仿从后备箱向外仰拍角色。",
    "description": "由昆汀标志性运用而闻名，后备箱仰拍结合暗色前景框与强低角度，瞬间建立压迫感与黑色幽默。",
    "promptText": "trunk shot, ultra-low upward angle framed from dark interior enclosure, imposing silhouette",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-angles/trunk-shot.jpg",
        "caption": "后备箱仰拍 Trunk Shot 标准示例",
        "note": "狭小暗框内的极低俯视反打"
      }
    ]
  },
  {
    "id": "vs-rule-of-thirds",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "三分法构图 Rule of Thirds",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "黄金交叉点上的视觉平衡",
    "summary": "主体置于横竖三分线交点处。",
    "description": "三分法是最经典、稳妥的构图法则，通过留出视线与行进空间让画面兼具秩序与呼吸感。",
    "promptText": "rule of thirds composition, subject positioned on upper-left intersection, balanced negative space",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/rule-of-thirds.jpg",
        "caption": "三分法构图 Rule of Thirds 标准示例",
        "note": "黄金交叉点上的视觉平衡"
      }
    ]
  },
  {
    "id": "vs-golden-ratio",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "黄金比例 Golden Ratio",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "螺旋韵律引导自然视线",
    "summary": "按 1:1.618 比例分配视觉重心。",
    "description": "黄金比例较三分法更柔和流畅，让视觉焦点顺着螺旋轨迹自然收敛于核心主体。",
    "promptText": "golden ratio composition, organic spiral balance, harmonious visual flow toward focal point",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/golden-ratio.jpg",
        "caption": "黄金比例 Golden Ratio 标准示例",
        "note": "螺旋韵律引导自然视线"
      }
    ]
  },
  {
    "id": "vs-symmetry",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "镜像对称 Symmetry",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "严格轴对称的仪式与秩序",
    "summary": "左右元素镜像呼应。",
    "description": "对称构图传递极致的克制、庄严或偏执的掌控感，在建筑与风格化叙事中辨识度极高。",
    "promptText": "symmetrical composition, exact mirrored balance along center axis, architectural precision",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/symmetry.jpg",
        "caption": "镜像对称 Symmetry 标准示例",
        "note": "严格轴对称的仪式与秩序"
      }
    ]
  },
  {
    "id": "vs-asymmetry",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "非对称平衡 Asymmetry",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "大小虚实对冲的动态张力",
    "summary": "不等重元素借由空间与明暗取得平衡。",
    "description": "非对称构图避免呆板，通过视觉重量、色彩面积与明暗对比在失衡边缘建立生动张力。",
    "promptText": "asymmetrical composition, dynamic balance between weighted subject and open counter-space",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/asymmetry.jpg",
        "caption": "非对称平衡 Asymmetry 标准示例",
        "note": "大小虚实对冲的动态张力"
      }
    ]
  },
  {
    "id": "vs-leading-lines",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "引导线构图 Leading Lines",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "道路与线条将视线拉向深处",
    "summary": "利用建筑、铁轨或光影直线引导目光。",
    "description": "引导线在二维画幅中强力撬动三维纵深，把观众视线毫无阻碍地牵引至核心主体。",
    "promptText": "leading lines composition, converging architectural lines drawing eye straight to subject",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/leading-lines.jpg",
        "caption": "引导线构图 Leading Lines 标准示例",
        "note": "道路与线条将视线拉向深处"
      }
    ]
  },
  {
    "id": "vs-frame-in-frame",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "画中画框 Frame in Frame",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "门窗与拱洞的二次聚焦",
    "summary": "借前景开口框住核心主体。",
    "description": "画中画利用门框、窗格、枝叶等物理边界制造景深层次与窥视感，进一步锁死焦点。",
    "promptText": "frame within a frame composition, subject framed through doorway or window opening, layered depth",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/frame-in-frame.jpg",
        "caption": "画中画框 Frame in Frame 标准示例",
        "note": "门窗与拱洞的二次聚焦"
      }
    ]
  },
  {
    "id": "vs-negative-space",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "留白构图 Negative Space",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "大面积纯净空白强化孤寂与高级感",
    "summary": "主体占比极小，四周大面积留空。",
    "description": "留白构图剔除一切干扰，用克制的空白衬托情绪浓度，常用于极简海报与抒情镜头。",
    "promptText": "minimalist negative space composition, vast clean breathing room surrounding small subject",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/negative-space.jpg",
        "caption": "留白构图 Negative Space 标准示例",
        "note": "大面积纯净空白强化孤寂与高级感"
      }
    ]
  },
  {
    "id": "vs-one-point-perspective",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "单点透视 One-Point Perspective",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "所有纵深线汇聚中心一点",
    "summary": "走廊与街道直指画面正中央灭点。",
    "description": "单点透视结合居中机位产生极具催眠感的纵深吸入效应，令观众视线直坠画面核心。",
    "promptText": "one-point perspective, parallel lines converging sharply at central vanishing point",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/one-point-perspective.jpg",
        "caption": "单点透视 One-Point Perspective 标准示例",
        "note": "所有纵深线汇聚中心一点"
      }
    ]
  },
  {
    "id": "vs-vanishing-point",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "灭点纵深 Vanishing Point",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "空间在远方收束出无限距离",
    "summary": "强调平行线在远端交汇的透视关系。",
    "description": "灭点构图让狭窄或辽阔的空间都具备强烈延伸感，是营造未知感与推进动势的利器。",
    "promptText": "strong vanishing point perspective, dramatic depth convergence receding into distance",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/vanishing-point.jpg",
        "caption": "灭点纵深 Vanishing Point 标准示例",
        "note": "空间在远方收束出无限距离"
      }
    ]
  },
  {
    "id": "vs-diagonal-composition",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "对角线构图 Diagonal",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "倾斜轴线注入速度与不安",
    "summary": "主体沿画面对角线排布。",
    "description": "对角线打破横平竖直的稳定感，赋予静帧强烈的动势、倾斜感与视觉活力。",
    "promptText": "diagonal composition, dynamic slanted axis across frame creating energy and motion",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/diagonal-composition.jpg",
        "caption": "对角线构图 Diagonal 标准示例",
        "note": "倾斜轴线注入速度与不安"
      }
    ]
  },
  {
    "id": "vs-triangular-composition",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "三角形构图 Triangular",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "稳固金字塔式的视觉锚点",
    "summary": "人物或元素构成三角支撑结构。",
    "description": "三角形构图兼具稳重感与向上汇聚的张力，非常适合群像主次关系与雕塑感静物。",
    "promptText": "triangular composition, stable pyramid visual structure anchoring focal hierarchy",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/triangular-composition.jpg",
        "caption": "三角形构图 Triangular 标准示例",
        "note": "稳固金字塔式的视觉锚点"
      }
    ]
  },
  {
    "id": "vs-layered-depth",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "多层次景深 Layered Depth",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "前中后景叠加出立体空间",
    "summary": "刻意安排前景虚化、主体与远景。",
    "description": "多层次景深通过遮挡与空气透视拉开空间距离，让单帧画面拥有仿佛可步入的立体纵深。",
    "promptText": "layered depth composition, distinct foreground mid-ground and background separation",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/layered-depth.webp",
        "caption": "多层次景深 Layered Depth 标准示例",
        "note": "前中后景叠加出立体空间"
      }
    ]
  },
  {
    "id": "vs-foreground-interest",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "前景锚点 Foreground Interest",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "贴近镜头的元素拉满临场感",
    "summary": "前景保留虚化器物或环境边缘。",
    "description": "适当的前景元素既能交代场景材质，又能以强透视衬托后方主体的距离与立体感。",
    "promptText": "foreground interest framing, soft out-of-focus foreground element adding depth and immersion",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/foreground-interest.jpg",
        "caption": "前景锚点 Foreground Interest 标准示例",
        "note": "贴近镜头的元素拉满临场感"
      }
    ]
  },
  {
    "id": "vs-headroom",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "头顶留白 Headroom",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "人物头顶与画框上沿的精确间距",
    "summary": "控制头顶空间以表达舒适或压抑。",
    "description": "恰当的头顶留白维持自然观感，而刻意压缩或放大头顶留白则会立刻改变心理压迫度。",
    "promptText": "balanced headroom framing, deliberate upper margin controlling psychological comfort",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/headroom.jpg",
        "caption": "头顶留白 Headroom 标准示例",
        "note": "人物头顶与画框上沿的精确间距"
      }
    ]
  },
  {
    "id": "vs-lead-room",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "视线留白 Lead Room",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "朝向与行进方向的呼吸空间",
    "summary": "在人物面向一侧保留更多空间。",
    "description": "充足的视线留白让画面顺畅舒展，暗示角色前方未知的对话对象或行进目标。",
    "promptText": "lead room composition, generous open space ahead of subject gaze and movement direction",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/lead-room.jpg",
        "caption": "视线留白 Lead Room 标准示例",
        "note": "朝向与行进方向的呼吸空间"
      }
    ]
  },
  {
    "id": "vs-dirty-frame",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "脏框遮挡 Dirty Frame",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "前景虚化边缘营造纪实临场感",
    "summary": "刻意让门框、肩膀或杂物边缘入画。",
    "description": "脏框打破广告般的过度整洁，模拟偷窥或亲历现场的粗糙真实感，让空间更可信。",
    "promptText": "dirty frame composition, subtle out-of-focus edge obstruction evoking documentary realism",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/dirty-frame.jpg",
        "caption": "脏框遮挡 Dirty Frame 标准示例",
        "note": "前景虚化边缘营造纪实临场感"
      }
    ]
  },
  {
    "id": "vs-clean-frame",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "纯净无遮挡 Clean Frame",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "极致克制的极简干净构图",
    "summary": "剔除杂物与边缘干扰。",
    "description": "纯净构图让人物与背景轮廓锐利清晰，常用于高级商业大片与强调形式感的叙事。",
    "promptText": "clean uncluttered frame, crisp minimalist background, distraction-free subject isolation",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/clean-frame.jpg",
        "caption": "纯净无遮挡 Clean Frame 标准示例",
        "note": "极致克制的极简干净构图"
      }
    ]
  },
  {
    "id": "vs-short-siding",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "短边压迫 Short-Siding",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "人物面向紧贴画框短边",
    "summary": "故意去掉视线前方的留白。",
    "description": "短边构图违背常规视线留白法则，瞬间制造出窒息、疏离与人物被困住的心理暗示。",
    "promptText": "short-siding composition, subject facing tightly into near frame edge, claustrophobic tension",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/short-siding.jpg",
        "caption": "短边压迫 Short-Siding 标准示例",
        "note": "人物面向紧贴画框短边"
      }
    ]
  },
  {
    "id": "vs-ultra-wide-14mm",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "14mm 超广角",
    "vsSubcat": "lenses",
    "dimensions": [
      "lens"
    ],
    "tagline": "夸张空间张力与强烈近大远小",
    "summary": "极宽视角与强烈纵深透视。",
    "description": "14mm 超广角将狭小空间拉阔成宏大剧场，靠近主体时会产生极具冲击力的透视张力。",
    "promptText": "14mm ultra-wide angle lens, dramatic exaggerated perspective, expansive spatial field",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lenses/ultra-wide-14mm.jpg",
        "caption": "14mm 超广角 标准示例",
        "note": "夸张空间张力与强烈近大远小"
      }
    ]
  },
  {
    "id": "vs-24mm-wide",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "24mm 广角镜",
    "vsSubcat": "lenses",
    "dimensions": [
      "lens"
    ],
    "tagline": "环境叙事与轻微张力兼得",
    "summary": "经典电影环境广角焦段。",
    "description": "24mm 是电影人最爱的环境叙事焦段，既能容纳丰富场景，又比超广角更自然可控。",
    "promptText": "24mm wide-angle cinema lens, immersive environmental storytelling, natural edge geometry",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lenses/24mm-wide.jpg",
        "caption": "24mm 广角镜 标准示例",
        "note": "环境叙事与轻微张力兼得"
      }
    ]
  },
  {
    "id": "vs-35mm-moderate",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "35mm 人文标广",
    "vsSubcat": "lenses",
    "dimensions": [
      "lens"
    ],
    "tagline": "接近临场感的黄金叙事焦段",
    "summary": "兼顾环境与人物的经典视角。",
    "description": "35mm 仿佛观众就站在角色身旁，在纪实感、人物情感与环境细节之间达到完美平衡。",
    "promptText": "35mm cinema prime lens, authentic documentary-narrative balance, organic field of view",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lenses/35mm-moderate.jpg",
        "caption": "35mm 人文标广 标准示例",
        "note": "接近临场感的黄金叙事焦段"
      }
    ]
  },
  {
    "id": "vs-50mm-normal",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "50mm 标准镜",
    "vsSubcat": "lenses",
    "dimensions": [
      "lens"
    ],
    "tagline": "最贴近人眼习惯的自然透视",
    "summary": "无明显拉伸也无强烈压缩。",
    "description": "50mm 呈现最忠实的空间比例与透视关系，让画面回归克制、耐看的经典电影语言。",
    "promptText": "50mm normal prime lens, natural human eye perspective, faithful undistorted geometry",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lenses/50mm-normal.jpg",
        "caption": "50mm 标准镜 标准示例",
        "note": "最贴近人眼习惯的自然透视"
      }
    ]
  },
  {
    "id": "vs-85mm-portrait",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "85mm 人像中长焦",
    "vsSubcat": "lenses",
    "dimensions": [
      "lens"
    ],
    "tagline": "柔和背景压缩与精致面部轮廓",
    "summary": "适度虚化背景并修饰五官透视。",
    "description": "85mm 是肖像与情绪特写的黄金焦段，能够温柔剥离杂乱背景并赋予肌肤与眼神柔美立体感。",
    "promptText": "85mm portrait telephoto lens, flattering facial compression, creamy smooth background bokeh",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lenses/85mm-portrait.jpg",
        "caption": "85mm 人像中长焦 标准示例",
        "note": "柔和背景压缩与精致面部轮廓"
      }
    ]
  },
  {
    "id": "vs-135mm-telephoto",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "135mm 长焦压缩",
    "vsSubcat": "lenses",
    "dimensions": [
      "lens"
    ],
    "tagline": "显著拉近前后景距离",
    "summary": "窄视角与强空间压缩。",
    "description": "135mm 让远处的建筑、人群与光斑仿佛贴合在主体身后，带来极具雕塑感的视觉密度。",
    "promptText": "135mm telephoto lens, strong spatial compression, tightly stacked background layers",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lenses/135mm-telephoto.jpg",
        "caption": "135mm 长焦压缩 标准示例",
        "note": "显著拉近前后景距离"
      }
    ]
  },
  {
    "id": "vs-200mm-long",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "200mm 超长焦",
    "vsSubcat": "lenses",
    "dimensions": [
      "lens"
    ],
    "tagline": "极致抽离与扁平化空间压缩",
    "summary": "极浅景深与远距离偷窥质感。",
    "description": "200mm 超长焦将主体彻底从环境中孤立，常用于体育、远距离观察与戏剧性压迫画面。",
    "promptText": "200mm long telephoto lens, extreme background compression, distant voyeuristic isolation",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lenses/200mm-long.jpg",
        "caption": "200mm 超长焦 标准示例",
        "note": "极致抽离与扁平化空间压缩"
      }
    ]
  },
  {
    "id": "vs-anamorphic",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "变形宽银幕 Anamorphic",
    "vsSubcat": "lenses",
    "dimensions": [
      "lens"
    ],
    "tagline": "椭圆焦外与水平拉丝眩光",
    "summary": "电影宽银幕光学特征。",
    "description": "变形镜头将宽画幅压缩进传感器并展开，造就标志性的椭圆散景、水平蓝色光斑与复古边缘色散。",
    "promptText": "anamorphic cinema lens, horizontal streak flare, oval bokeh, widescreen theatrical character",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lenses/anamorphic.jpg",
        "caption": "变形宽银幕 Anamorphic 标准示例",
        "note": "椭圆焦外与水平拉丝眩光"
      }
    ]
  },
  {
    "id": "vs-spherical",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "球面镜头 Spherical",
    "vsSubcat": "lenses",
    "dimensions": [
      "lens"
    ],
    "tagline": "圆形焦外与锐利忠实成像",
    "summary": "最标准的电影与摄影光学结构。",
    "description": "球面镜头呈现规整圆形散景与均匀解析力，适合追求现代锐利感与准确透视的制作。",
    "promptText": "spherical prime lens, clean circular bokeh, uniform sharp optical rendering",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lenses/spherical.jpg",
        "caption": "球面镜头 Spherical 标准示例",
        "note": "圆形焦外与锐利忠实成像"
      }
    ]
  },
  {
    "id": "vs-macro",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "微距镜头 Macro",
    "vsSubcat": "lenses",
    "dimensions": [
      "lens"
    ],
    "tagline": "贴近物理极限的微观世界",
    "summary": "极近对焦距离与高倍率放大。",
    "description": "微距镜头揭示肉眼难以察觉的织物纹理、水珠折射与昆虫结构，赋予日常物体奇观感。",
    "promptText": "macro lens photography, ultra-close focusing distance, razor-sharp microscopic texture",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lenses/macro.jpg",
        "caption": "微距镜头 Macro 标准示例",
        "note": "贴近物理极限的微观世界"
      }
    ]
  },
  {
    "id": "vs-vintage-cine",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "复古电影头 Vintage Cine",
    "vsSubcat": "lenses",
    "dimensions": [
      "lens"
    ],
    "tagline": "柔和反差、柔光高光与年代性格",
    "summary": "低现代锐化、温和眩光与暖调镀膜。",
    "description": "复古镜头刻意保留轻微像差、边缘柔化与温润高光滚降，赋予画面难以复制的有机呼吸感。",
    "promptText": "vintage cinema lens, gentle contrast roll-off, soft organic glow, nostalgic optical character",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lenses/vintage-cine.jpg",
        "caption": "复古电影头 Vintage Cine 标准示例",
        "note": "柔和反差、柔光高光与年代性格"
      }
    ]
  },
  {
    "id": "vs-compression",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "长焦空间压缩 Compression",
    "vsSubcat": "lenses",
    "dimensions": [
      "lens"
    ],
    "tagline": "拉近远景与主体的心理距离",
    "summary": "不同焦段下的前后景比例变化。",
    "description": "利用长焦透视压缩使远山、月亮或人群显得紧迫而庞大，极大增强构图戏剧张力。",
    "promptText": "telephoto lens compression effect, distant background elements magnified directly behind subject",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lenses/compression.jpg",
        "caption": "长焦空间压缩 Compression 标准示例",
        "note": "拉近远景与主体的心理距离"
      }
    ]
  },
  {
    "id": "vs-key-light",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "主光 Key Light",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "决定明暗方向与基调的核心光源",
    "summary": "场景中最主要且最亮的光源。",
    "description": "主光建立画面的基础明暗结构、阴影走向与情绪性格，是所有布光设计的第一步。",
    "promptText": "dominant key light, clear directional illumination sculpting subject shadows and form",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/key-light.jpg",
        "caption": "主光 Key Light 标准示例",
        "note": "决定明暗方向与基调的核心光源"
      }
    ]
  },
  {
    "id": "vs-fill-light",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "辅光 Fill Light",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "柔化暗部、控制光比的平衡光",
    "summary": "位于主光对面补亮阴影细节。",
    "description": "辅光不制造新阴影，而是温和抬升暗部层次，决定画面是轻快通透还是深沉压抑。",
    "promptText": "subtle fill light lifting shadow detail, controlled balanced contrast ratio",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/fill-light.jpg",
        "caption": "辅光 Fill Light 标准示例",
        "note": "柔化暗部、控制光比的平衡光"
      }
    ]
  },
  {
    "id": "vs-backlight",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "逆光 Backlight",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "光源来自主体正后方勾勒光边",
    "summary": "将主体从深色背景中利落剥离。",
    "description": "逆光在发丝与肩部形成发光轮廓，营造戏剧性分离感、梦幻透光与强烈立体层次。",
    "promptText": "strong backlight behind subject, glowing luminous edge separating figure from background",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/backlight.jpg",
        "caption": "逆光 Backlight 标准示例",
        "note": "光源来自主体正后方勾勒光边"
      }
    ]
  },
  {
    "id": "vs-three-point-lighting",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "三点布光 Three-Point",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "主光 + 辅光 + 轮廓光的经典体系",
    "summary": "影视照明的黄金教科书组合。",
    "description": "三点布光通过精准控制三路光源的强弱与角度，轻松塑造干净、立体且电影感十足的人物形象。",
    "promptText": "classic three-point lighting setup with key, fill, and rim light sculpting dimensional portrait",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/three-point-lighting.jpg",
        "caption": "三点布光 Three-Point 标准示例",
        "note": "主光 + 辅光 + 轮廓光的经典体系"
      }
    ]
  },
  {
    "id": "vs-rim-light",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "轮廓光 Rim Light",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "细亮光边精准勾勒主体外形",
    "summary": "从侧后方切出明亮边缘线。",
    "description": "轮廓光就像暗场中的雕刻刀，哪怕主体身处阴影之中，也能瞬间立出清晰优雅的形体线条。",
    "promptText": "crisp rim light tracing edges of silhouette, dramatic dark-studio separation",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/rim-light.jpg",
        "caption": "轮廓光 Rim Light 标准示例",
        "note": "细亮光边精准勾勒主体外形"
      }
    ]
  },
  {
    "id": "vs-kicker",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "侧逆轮廓光 Kicker",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "贴近脸颊边缘的锐利高光带",
    "summary": "自后侧方擦亮下颌与颧骨。",
    "description": "Kicker 在人物背光一侧拉出一道精致的高光转折，为暗面增添层次与现代电影光泽。",
    "promptText": "focused kicker light grazing cheek and jawline on shadow side, refined cinematic edge",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/kicker.jpg",
        "caption": "侧逆轮廓光 Kicker 标准示例",
        "note": "贴近脸颊边缘的锐利高光带"
      }
    ]
  },
  {
    "id": "vs-hair-light",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "发丝光 Hair Light",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "自上方点亮发梢避免融入暗背",
    "summary": "从斜上方照亮头顶与发丝。",
    "description": "发丝光解决深色头发在暗背景中“糊成一片”的问题，为肖像注入轻盈呼吸与精致质感。",
    "promptText": "soft overhead hair light illuminating crown and strands, separating hair from dark backdrop",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/hair-light.jpg",
        "caption": "发丝光 Hair Light 标准示例",
        "note": "自上方点亮发梢避免融入暗背"
      }
    ]
  },
  {
    "id": "vs-eye-light",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "眼神光 Eye Light",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "在瞳孔中点亮生命感的微小反光",
    "summary": "柔和点状光直映双眼。",
    "description": "眼神光决定人物眼神是否生动有神，哪怕是极低照度暗场，一粒微光也能瞬间唤醒灵魂。",
    "promptText": "delicate eye light catchlight sparking inside subject pupils, vivid expressive gaze",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/eye-light.jpg",
        "caption": "眼神光 Eye Light 标准示例",
        "note": "在瞳孔中点亮生命感的微小反光"
      }
    ]
  },
  {
    "id": "vs-bounce-light",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "反射光 Bounce Light",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "借墙面与反光板漫射出极柔光线",
    "summary": "柔和包裹肌肤的二次反射光。",
    "description": "反射光消除了直射硬光的锐利阴影边缘，过渡温润自然，仿佛被真实环境温柔环抱。",
    "promptText": "soft bounced light diffused off nearby surface, gentle organic shadow wrap",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/bounce-light.jpg",
        "caption": "反射光 Bounce Light 标准示例",
        "note": "借墙面与反光板漫射出极柔光线"
      }
    ]
  },
  {
    "id": "vs-rembrandt",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "伦勃朗光 Rembrandt",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "暗面脸颊浮现经典倒三角高光",
    "summary": "45° 高侧光塑造油画级立体感。",
    "description": "以荷兰大师命名的经典肖像光位，在背光面脸颊保留一枚精巧亮三角，戏剧张力极强。",
    "promptText": "Rembrandt lighting, signature small triangular highlight on shadowed cheek, painterly drama",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/rembrandt.jpg",
        "caption": "伦勃朗光 Rembrandt 标准示例",
        "note": "暗面脸颊浮现经典倒三角高光"
      }
    ]
  },
  {
    "id": "vs-butterfly-lighting",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "蝴蝶光 Butterfly",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "鼻下蝶形阴影凸显精致骨相",
    "summary": "高正前方主光打造的经典美颜光。",
    "description": "源自好莱坞黄金时代女影星肖像，对称的鼻下小阴影突出颧骨与双眸，优雅且具高级时尚感。",
    "promptText": "butterfly lighting, high centered key light casting small symmetrical shadow beneath nose",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/butterfly-lighting.jpg",
        "caption": "蝴蝶光 Butterfly 标准示例",
        "note": "鼻下蝶形阴影凸显精致骨相"
      }
    ]
  },
  {
    "id": "vs-loop-lighting",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "环形光 Loop Lighting",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "鼻侧微斜柔影的百搭人像光",
    "summary": "略偏离正中的温和侧高光。",
    "description": "环形光比伦勃朗光更轻盈自然，在鼻翼旁形成柔和弧影，几乎适合所有脸型与商业人像。",
    "promptText": "loop lighting, flattering slight side-angle key casting soft curved shadow beside nose",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/loop-lighting.jpg",
        "caption": "环形光 Loop Lighting 标准示例",
        "note": "鼻侧微斜柔影的百搭人像光"
      }
    ]
  },
  {
    "id": "vs-split-lighting",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "阴阳脸分裂光 Split Lighting",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "精准劈开明暗两半的对立美学",
    "summary": "正侧面 90° 硬光将面部一分为二。",
    "description": "分裂光让人物一半沐浴光芒、一半沉入深渊，极具善恶拉扯、秘密感与心理悬疑张力。",
    "promptText": "split lighting, exact 90-degree side key dividing face cleanly into bright and dark halves",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/split-lighting.jpg",
        "caption": "阴阳脸分裂光 Split Lighting 标准示例",
        "note": "精准劈开明暗两半的对立美学"
      }
    ]
  },
  {
    "id": "vs-broad-lighting",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "宽面光 Broad Lighting",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "照亮朝向镜头更宽的脸颊侧",
    "summary": "让面向镜头的半边脸承接主光。",
    "description": "宽面光扩大明亮面积并呈现更开放饱满的观感，常用于轻松积极或强调气场的肖像。",
    "promptText": "broad lighting illuminating wider camera-facing side of face, open sculptural look",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/broad-lighting.jpg",
        "caption": "宽面光 Broad Lighting 标准示例",
        "note": "照亮朝向镜头更宽的脸颊侧"
      }
    ]
  },
  {
    "id": "vs-short-lighting",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "窄面光 Short Lighting",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "照亮远离镜头一侧制造修长立体感",
    "summary": "近镜头侧保持柔和阴影。",
    "description": "窄面光收紧面部视觉宽度并加深立体轮廓，是电影与高级肖像中最常使用的塑形光位。",
    "promptText": "short lighting illuminating far side of face, slimming shadow side toward camera",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/short-lighting.jpg",
        "caption": "窄面光 Short Lighting 标准示例",
        "note": "照亮远离镜头一侧制造修长立体感"
      }
    ]
  },
  {
    "id": "vs-cross-lighting",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "交叉布光 Cross Lighting",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "双侧对冲光制造强反差与质感",
    "summary": "两路光源从对角方向切入。",
    "description": "交叉光在空间中形成强烈方向对抗，极大凸显材质纹理、汗水光泽与激烈戏剧冲突。",
    "promptText": "cross lighting from opposing diagonal sides, rich texture contrast and sculptural tension",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/cross-lighting.jpg",
        "caption": "交叉布光 Cross Lighting 标准示例",
        "note": "双侧对冲光制造强反差与质感"
      }
    ]
  },
  {
    "id": "vs-side-lighting",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "侧光 Side Lighting",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "强方向性刻画轮廓与立体起伏",
    "summary": "光源从主体侧面水平打来。",
    "description": "侧光是展现粗糙墙面、肌肤纹路与立体轮廓的利器，在光影交界处产生极富层次的过渡。",
    "promptText": "directional side lighting carving dramatic depth and texture across subject surface",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/side-lighting.jpg",
        "caption": "侧光 Side Lighting 标准示例",
        "note": "强方向性刻画轮廓与立体起伏"
      }
    ]
  },
  {
    "id": "vs-top-light",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "顶光 Top Light",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "正上方垂落出深眼窝与压抑威严",
    "summary": "垂直向下照明。",
    "description": "顶光让眉骨投下深沉眼影，剥离温暖感，自带审讯室、教父式疏离与庄严神秘气质。",
    "promptText": "overhead top light casting deep eye sockets and dramatic downward shadows",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/top-light.jpg",
        "caption": "顶光 Top Light 标准示例",
        "note": "正上方垂落出深眼窝与压抑威严"
      }
    ]
  },
  {
    "id": "vs-under-light",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "底光 Under-Light",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "自下而上打破自然光影逻辑",
    "summary": "反向照亮下颌与眼睑底部。",
    "description": "人类习惯光从上方落下，底光瞬间颠覆安全感，常用于篝火氛围、恐怖悬疑与诡谲戏剧。",
    "promptText": "upward under-lighting reversing natural shadow logic, eerie dramatic glow from below",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/under-light.jpg",
        "caption": "底光 Under-Light 标准示例",
        "note": "自下而上打破自然光影逻辑"
      }
    ]
  },
  {
    "id": "vs-chiaroscuro",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "明暗对照 Chiaroscuro",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "极致高反差光比营造油画史诗感",
    "summary": "大面积深黑包裹局部耀眼光束。",
    "description": "继承自卡拉瓦乔与黑色电影的戏剧美学，用极端明暗对比压缩无关信息、直击灵魂。",
    "promptText": "chiaroscuro lighting, extreme high-contrast interplay of deep shadow and sculpted light",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/chiaroscuro.jpg",
        "caption": "明暗对照 Chiaroscuro 标准示例",
        "note": "极致高反差光比营造油画史诗感"
      }
    ]
  },
  {
    "id": "vs-high-key",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "高调布光 High-Key",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "通透明亮、极少阴影的轻盈影调",
    "summary": "整体高曝光低光比。",
    "description": "高调光以洁白明亮铺陈画面，传递乐观、洁净、梦幻或超现实的现代商业美学。",
    "promptText": "high-key lighting, bright airy illumination, minimal soft shadows, crisp optimistic tone",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/high-key.jpg",
        "caption": "高调布光 High-Key 标准示例",
        "note": "通透明亮、极少阴影的轻盈影调"
      }
    ]
  },
  {
    "id": "vs-low-key",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "低调布光 Low-Key",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "深沉暗部主导的神秘电影氛围",
    "summary": "高光比、大面积暗调留白。",
    "description": "低调光克制地只照亮必要细节，赋予惊悚、悬疑与深情叙事令人屏息的沉浸感。",
    "promptText": "low-key lighting, deep moody shadow dominance, selective pools of dramatic light",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/low-key.jpg",
        "caption": "低调布光 Low-Key 标准示例",
        "note": "深沉暗部主导的神秘电影氛围"
      }
    ]
  },
  {
    "id": "vs-soft-light",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "柔光 Soft Light",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "大面积发光体带来丝滑阴影过渡",
    "summary": "阴影边缘柔和无硬切。",
    "description": "柔光温柔修饰肌肤与材质反光，营造亲切、温暖、宛如阴天自然窗光的细腻质感。",
    "promptText": "diffused soft light, gentle feathered shadow transitions, flattering even illumination",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/soft-light.jpg",
        "caption": "柔光 Soft Light 标准示例",
        "note": "大面积发光体带来丝滑阴影过渡"
      }
    ]
  },
  {
    "id": "vs-practical-lighting",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "实景光源 Practical",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "画内台灯、烛火与招牌真实发光",
    "summary": "光源本身作为道具入画。",
    "description": "实景光源让照明拥有无懈可击的合理性，并自然在空间中洒下真实温暖的局部光晕。",
    "promptText": "practical lighting with visible in-frame lamps casting authentic warm pools of light",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/practical-lighting.jpg",
        "caption": "实景光源 Practical 标准示例",
        "note": "画内台灯、烛火与招牌真实发光"
      }
    ]
  },
  {
    "id": "vs-neon-practical",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "霓虹实景光 Neon Practical",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "高饱和赛博光色浸染夜色肌肤",
    "summary": "霓虹灯管作为画内彩色光源。",
    "description": "霓虹实景光以洋红、青蓝或暖橘染亮潮湿街头与玻璃反光，塑造极具辨识度的都市夜影。",
    "promptText": "neon practical lighting, saturated magenta and cyan glow illuminating wet nocturnal surfaces",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/neon-practical.jpg",
        "caption": "霓虹实景光 Neon Practical 标准示例",
        "note": "高饱和赛博光色浸染夜色肌肤"
      }
    ]
  },
  {
    "id": "vs-motivated-lighting",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "动机光 Motivated",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "看似来自画外窗月与车灯的自然逻辑",
    "summary": "布光紧扣场景合理来源。",
    "description": "动机光让人工灯具隐形于叙事之中，观众只感到真实的月光、街灯或日落洒入室内。",
    "promptText": "motivated natural lighting replicating logical window or streetlamp source",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/motivated-lighting.jpg",
        "caption": "动机光 Motivated 标准示例",
        "note": "看似来自画外窗月与车灯的自然逻辑"
      }
    ]
  },
  {
    "id": "vs-window-light",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "自然窗光 Window Light",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "单侧方框漫射的静谧电影质感",
    "summary": "柔和阳光透过窗格斜照室内。",
    "description": "窗光是写实主义电影的灵魂，天然具备方向性、温柔衰减与安静的时间流动感。",
    "promptText": "soft directional window light spilling across quiet interior, gentle natural falloff",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/window-light.jpg",
        "caption": "自然窗光 Window Light 标准示例",
        "note": "单侧方框漫射的静谧电影质感"
      }
    ]
  },
  {
    "id": "vs-golden-hour",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "黄金时刻 Golden Hour",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "日出日落前后的温暖低角度金光",
    "summary": "低斜暖阳拖长阴影。",
    "description": "黄金时刻赋予空气蜜糖般的暖色温与修长柔影，是影视外景最梦寐以求的天然神光。",
    "promptText": "golden hour sunlight, warm low-angle amber rays, long poetic shadows, luminous glow",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/golden-hour.jpg",
        "caption": "黄金时刻 Golden Hour 标准示例",
        "note": "日出日落前后的温暖低角度金光"
      }
    ]
  },
  {
    "id": "vs-blue-hour",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "蓝调时刻 Blue Hour",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "日落后的深邃钴蓝暮色与冷暖对冲",
    "summary": "天空呈宝石蓝，城市灯火渐亮。",
    "description": "蓝调时刻让冷峻天光与室内暖黄灯光天然形成电影级冷暖撞色，静谧而迷人。",
    "promptText": "blue hour twilight, deep cobalt ambient sky contrasting softly with warm practical glows",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/blue-hour.jpg",
        "caption": "蓝调时刻 Blue Hour 标准示例",
        "note": "日落后的深邃钴蓝暮色与冷暖对冲"
      }
    ]
  },
  {
    "id": "vs-candlelight",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "烛光照明 Candlelight",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "低色温摇曳暖光雕刻古典亲密感",
    "summary": "极近距离点状琥珀暖光。",
    "description": "烛光带来极高对比度的温暖暗调，柔化肌肤瑕疵并散发出油画般的古典私密气息。",
    "promptText": "intimate candlelight illumination, warm flickering amber glow, deep velvety shadows",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/candlelight.jpg",
        "caption": "烛光照明 Candlelight 标准示例",
        "note": "低色温摇曳暖光雕刻古典亲密感"
      }
    ]
  },
  {
    "id": "vs-dappled-light",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "斑驳树影 Dappled Light",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "穿过枝叶缝隙洒下的碎金光点",
    "summary": "有机不规则投影覆盖主体。",
    "description": "斑驳光影打破平滑光面，在人物与地面织出自然律动，瞬间唤起盛夏午后与回忆质感。",
    "promptText": "dappled sunlight filtering through foliage, organic lacy shadow patterns on subject",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/dappled-light.jpg",
        "caption": "斑驳树影 Dappled Light 标准示例",
        "note": "穿过枝叶缝隙洒下的碎金光点"
      }
    ]
  },
  {
    "id": "vs-gobo-lighting",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "光效投影 Gobo Lighting",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "百叶窗与几何光栅切割画面节奏",
    "summary": "借助遮片投射明确阴影图形。",
    "description": "Gobo 光效利用百叶窗条纹、铁艺花格或几何缝隙在墙面与脸颊雕刻出强烈黑色电影张力。",
    "promptText": "gobo projected light patterns, sharp venetian blind shadow stripes slicing across frame",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/gobo-lighting.jpg",
        "caption": "光效投影 Gobo Lighting 标准示例",
        "note": "百叶窗与几何光栅切割画面节奏"
      }
    ]
  },
  {
    "id": "vs-volumetric-light",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "丁达尔体积光 Volumetric",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "空气介质中被具象化的可见光柱",
    "summary": "光束穿透薄雾或尘埃。",
    "description": "体积光将看不见的光线转化为雕塑般的空间实体，带来神圣、宏大与令人震撼的临场深度。",
    "promptText": "volumetric god rays piercing dusty air, tangible dramatic shafts of light",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/volumetric-light.jpg",
        "caption": "丁达尔体积光 Volumetric 标准示例",
        "note": "空气介质中被具象化的可见光柱"
      }
    ]
  },
  {
    "id": "vs-available-light",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "自然环境光 Available",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "不额外架灯、拥抱真实光比",
    "summary": "完全依托现场原有照明。",
    "description": "环境光赋予作品不可替代的纪实呼吸感与偶然惊喜，是独立电影与街头摄影的标志美学。",
    "promptText": "authentic available light only, unforced natural shadows and organic ambient mood",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/available-light.jpg",
        "caption": "自然环境光 Available 标准示例",
        "note": "不额外架灯、拥抱真实光比"
      }
    ]
  },
  {
    "id": "vs-teal-orange",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "青橙影调 Teal & Orange",
    "vsSubcat": "colour-grading",
    "dimensions": [
      "color"
    ],
    "tagline": "经典好莱坞冷阴影暖肤色对冲",
    "summary": "暗部偏青蓝、高光与肤色偏暖橙。",
    "description": "青橙调色精准利用互补色对比，让人物肤色在深邃冷峻的背景中极具立体感地跳脱出来。",
    "promptText": "cinematic teal and orange color grade, cool cyan shadows contrasting warm amber skin tones",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/teal-orange.jpg",
        "caption": "青橙影调 Teal & Orange 标准示例",
        "note": "经典好莱坞冷阴影暖肤色对冲"
      }
    ]
  },
  {
    "id": "vs-warm-amber",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "琥珀暖调 Warm Amber",
    "vsSubcat": "colour-grading",
    "dimensions": [
      "color"
    ],
    "tagline": "包裹感极强的金色怀旧氛围",
    "summary": "整体向琥珀与蜂蜜色温偏移。",
    "description": "琥珀暖调传递温情、安全感与往昔记忆，令阳光、木质与肌肤散发醉人温度。",
    "promptText": "warm amber color grading, rich golden highlights, cozy nostalgic atmosphere",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/warm-amber.jpg",
        "caption": "琥珀暖调 Warm Amber 标准示例",
        "note": "包裹感极强的金色怀旧氛围"
      }
    ]
  },
  {
    "id": "vs-cool-blue",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "冷峻青蓝 Cool Blue",
    "vsSubcat": "colour-grading",
    "dimensions": [
      "color"
    ],
    "tagline": "克制理性与孤寂寒冷的心理基调",
    "summary": "整体色温偏向冷蓝青色。",
    "description": "冷蓝影调天然带有疏离、冷静与寒意，广泛应用于悬疑、科幻、医疗与冬日情绪。",
    "promptText": "cool blue color grading, crisp icy undertones, detached contemplative mood",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/cool-blue.jpg",
        "caption": "冷峻青蓝 Cool Blue 标准示例",
        "note": "克制理性与孤寂寒冷的心理基调"
      }
    ]
  },
  {
    "id": "vs-monochrome",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "黑白单色 Monochrome",
    "vsSubcat": "colour-grading",
    "dimensions": [
      "color"
    ],
    "tagline": "剥离色彩，纯粹以光影与纹理说话",
    "summary": "去除色相仅留明暗灰阶。",
    "description": "黑白影像将观众从繁杂色彩中解放出来，无限放大构图几何、材质颗粒与人物情绪重量。",
    "promptText": "rich monochrome black and white grade, deep blacks, crisp tonal hierarchy",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/monochrome.jpg",
        "caption": "黑白单色 Monochrome 标准示例",
        "note": "剥离色彩，纯粹以光影与纹理说话"
      }
    ]
  },
  {
    "id": "vs-sepia",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "复古褐调 Sepia",
    "vsSubcat": "colour-grading",
    "dimensions": [
      "color"
    ],
    "tagline": "泛黄旧相纸般的岁月沉淀感",
    "summary": "单色基础上浸润棕褐暖色。",
    "description": "褐色影调仿佛从尘封箱底翻出的百年老照片，带着温柔褪色与不可追回的历史叙事感。",
    "promptText": "vintage sepia tone grading, warm brownish archival patina, timeless nostalgic look",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/sepia.jpg",
        "caption": "复古褐调 Sepia 标准示例",
        "note": "泛黄旧相纸般的岁月沉淀感"
      }
    ]
  },
  {
    "id": "vs-desaturation",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "低饱和克制 Desaturation",
    "vsSubcat": "colour-grading",
    "dimensions": [
      "color"
    ],
    "tagline": "冷静沉郁的高级灰电影感",
    "summary": "整体大幅压低色彩饱和度。",
    "description": "低饱和去除廉价艳丽感，留出克制细腻的灰色过渡，令现实主义与史诗质感倍增。",
    "promptText": "muted desaturated color grade, restrained earthy tones, gritty realistic atmosphere",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/desaturation.jpg",
        "caption": "低饱和克制 Desaturation 标准示例",
        "note": "冷静沉郁的高级灰电影感"
      }
    ]
  },
  {
    "id": "vs-hyper-saturation",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "高饱和浓烈 Hyper-Saturation",
    "vsSubcat": "colour-grading",
    "dimensions": [
      "color"
    ],
    "tagline": "绚烂夸张、情绪爆裂的色彩冲击",
    "summary": "大胆拉高主色与对比纯度。",
    "description": "高饱和在波普、奇幻与青春狂想中释放极致生命力，让色彩本身成为叙事主角。",
    "promptText": "hyper-saturated vivid color grading, bold punchy chroma, stylized energetic palette",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/hyper-saturation.jpg",
        "caption": "高饱和浓烈 Hyper-Saturation 标准示例",
        "note": "绚烂夸张、情绪爆裂的色彩冲击"
      }
    ]
  },
  {
    "id": "vs-bleach-bypass",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "留银漂白 Bleach Bypass",
    "vsSubcat": "colour-grading",
    "dimensions": [
      "color"
    ],
    "tagline": "高反差低饱和的粗粝金属感",
    "summary": "保留银盐带来冷硬灰阶与锐利颗粒。",
    "description": "源自胶片冲洗工艺，留银漂白压暗阴影、剥离浮色并提升对比，极具战争与硬汉悬疑感。",
    "promptText": "bleach bypass color grade, harsh metallic contrast, gritty desaturated shadows",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/bleach-bypass.jpg",
        "caption": "留银漂白 Bleach Bypass 标准示例",
        "note": "高反差低饱和的粗粝金属感"
      }
    ]
  },
  {
    "id": "vs-cross-process",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "正负冲偏色 Cross Process",
    "vsSubcat": "colour-grading",
    "dimensions": [
      "color"
    ],
    "tagline": "戏剧化偏青偏黄的复古胶片意外感",
    "summary": "反常规化学冲洗带来的浓烈色偏。",
    "description": "正负冲打破精准白平衡，在高光与阴影注入鲜明的青绿或洋红偏移，洋溢独立MV美学。",
    "promptText": "cross-processed film look, vivid shifted highlights, retro unpredictable color cast",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/cross-process.jpg",
        "caption": "正负冲偏色 Cross Process 标准示例",
        "note": "戏剧化偏青偏黄的复古胶片意外感"
      }
    ]
  },
  {
    "id": "vs-day-for-night",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "日拍夜影调 Day for Night",
    "vsSubcat": "colour-grading",
    "dimensions": [
      "color"
    ],
    "tagline": "白天实拍压暗转冷模拟月夜质感",
    "summary": "压低曝光并注入月光蓝调。",
    "description": "经典的电影光学技巧，既保留清晰的远景轮廓细节，又营造出深邃凛冽的夜幕氛围。",
    "promptText": "day for night cinematic grade, deepened exposure with cool silvery-blue moonlight tint",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/day-for-night.jpg",
        "caption": "日拍夜影调 Day for Night 标准示例",
        "note": "白天实拍压暗转冷模拟月夜质感"
      }
    ]
  },
  {
    "id": "vs-filmic-faded",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "胶片褪色灰黑 Filmic Faded",
    "vsSubcat": "colour-grading",
    "dimensions": [
      "color"
    ],
    "tagline": "微抬黑电平的柔和复古呼吸感",
    "summary": "暗部轻抬成哑光柔灰。",
    "description": "微褪色的哑光黑位消除数码生硬感，使画面宛如陈年电影拷贝般温润耐看。",
    "promptText": "faded filmic color grade, gently lifted matte shadows, nostalgic soft roll-off",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/filmic-faded.jpg",
        "caption": "胶片褪色灰黑 Filmic Faded 标准示例",
        "note": "微抬黑电平的柔和复古呼吸感"
      }
    ]
  },
  {
    "id": "vs-split-tone",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "分离色调 Split Tone",
    "vsSubcat": "colour-grading",
    "dimensions": [
      "color"
    ],
    "tagline": "高光与阴影分别染上不同色相",
    "summary": "双色温独立塑造层次。",
    "description": "分离色调在无须改变主体本质色的前提下，精巧地为暗部与亮部注入对立又和谐的情绪色彩。",
    "promptText": "subtle split-tone grade, distinct complementary tinting in shadows and highlights",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/split-tone.jpg",
        "caption": "分离色调 Split Tone 标准示例",
        "note": "高光与阴影分别染上不同色相"
      }
    ]
  },
  {
    "id": "vs-tungsten-balance",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "钨丝灯冷平衡 Tungsten",
    "vsSubcat": "colour-grading",
    "dimensions": [
      "color"
    ],
    "tagline": "压蓝环境光突出室内暖黄灯火",
    "summary": "白平衡设定于低色温 3200K。",
    "description": "钨丝灯平衡使日光与天空呈现浓郁钴蓝，让画内的暖黄灯光愈发炽热迷人。",
    "promptText": "tungsten balanced film look, rich cool exterior blues with glowing warm interior lights",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/tungsten-balance.jpg",
        "caption": "钨丝灯冷平衡 Tungsten 标准示例",
        "note": "压蓝环境光突出室内暖黄灯火"
      }
    ]
  },
  {
    "id": "vs-moonlight-gel",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "月光冷青色片 Moonlight Gel",
    "vsSubcat": "colour-grading",
    "dimensions": [
      "color"
    ],
    "tagline": "清冷透亮的银青色夜景照明",
    "summary": "为暗夜注入柔和青蓝微光。",
    "description": "月光色片让漆黑夜晚具备通透层次与诗意浪漫，是夜间外景最具电影感的色彩语言。",
    "promptText": "silvery cyan moonlight gel grade, luminous cool nocturnal glow, poetic dark atmosphere",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/moonlight-gel.jpg",
        "caption": "月光冷青色片 Moonlight Gel 标准示例",
        "note": "清冷透亮的银青色夜景照明"
      }
    ]
  },
  {
    "id": "vs-overexposed",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "过曝高光美学 Overexposed",
    "vsSubcat": "colour-grading",
    "dimensions": [
      "color"
    ],
    "tagline": "耀眼溢出的阳光与失真梦境感",
    "summary": "刻意推高高光突破宽容度。",
    "description": "适度过曝让白色边缘融化在光晕里，传递盛夏眩晕、回忆消散与强烈的纯洁情绪。",
    "promptText": "intentionally overexposed airy grade, blooming luminous highlights, dreamy sunlit haze",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/overexposed.jpg",
        "caption": "过曝高光美学 Overexposed 标准示例",
        "note": "耀眼溢出的阳光与失真梦境感"
      }
    ]
  },
  {
    "id": "vs-natural-grade",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "自然还原影调 Natural Grade",
    "vsSubcat": "colour-grading",
    "dimensions": [
      "color"
    ],
    "tagline": "忠实克制、几乎无痕的电影校色",
    "summary": "保留真实肤色与环境色准。",
    "description": "最难得的高级往往是“看不出调色”，自然还原让观众彻底忘记摄影机存在、沉浸于故事。",
    "promptText": "clean natural film color grade, faithful skin tones, balanced realistic contrast",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/natural-grade.jpg",
        "caption": "自然还原影调 Natural Grade 标准示例",
        "note": "忠实克制、几乎无痕的电影校色"
      }
    ]
  },
  {
    "id": "vs-fog",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "浓雾 Fog",
    "vsSubcat": "atmosphere",
    "dimensions": [
      "lighting"
    ],
    "tagline": "厚重低能见度包裹出神秘压迫感",
    "summary": "大面积浓重乳白水雾。",
    "description": "浓雾吞没远处细节，将场景简化的只剩下近景轮廓与朦胧剪影，是悬疑与诗意氛围的放大器。",
    "promptText": "dense atmospheric fog enveloping scene, softened distant silhouettes, moody isolation",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/atmosphere/fog.jpg",
        "caption": "浓雾 Fog 标准示例",
        "note": "厚重低能见度包裹出神秘压迫感"
      }
    ]
  },
  {
    "id": "vs-mist",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "轻霭薄雾 Mist",
    "vsSubcat": "atmosphere",
    "dimensions": [
      "lighting"
    ],
    "tagline": "山水间流动的清透湿润空气感",
    "summary": "比浓雾更轻盈通透的层层水汽。",
    "description": "轻雾柔和拉开远近山影与建筑层次，为清晨与自然外景注入东方水墨般的悠远韵味。",
    "promptText": "delicate morning mist veiling distant layers, soft translucent atmospheric depth",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/atmosphere/mist.jpg",
        "caption": "轻霭薄雾 Mist 标准示例",
        "note": "山水间流动的清透湿润空气感"
      }
    ]
  },
  {
    "id": "vs-rain",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "雨幕氛围 Rain",
    "vsSubcat": "atmosphere",
    "dimensions": [
      "lighting"
    ],
    "tagline": "反光地面与拉丝雨线制造情绪浓度",
    "summary": "密织雨丝与湿润反光。",
    "description": "雨景在逆光下化作闪亮银丝，搭配湿漉街道倒影，天然倍增忧郁、浪漫与动作戏张力。",
    "promptText": "atmospheric falling rain illuminated by backlight, wet reflective surfaces, moody cinema",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/atmosphere/rain.jpg",
        "caption": "雨幕氛围 Rain 标准示例",
        "note": "反光地面与拉丝雨线制造情绪浓度"
      }
    ]
  },
  {
    "id": "vs-snow",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "漫天飞雪 Snow",
    "vsSubcat": "atmosphere",
    "dimensions": [
      "lighting"
    ],
    "tagline": "洁白颗粒静谧落下的纯净空间感",
    "summary": "飘雪柔化环境反差与声音感。",
    "description": "飞雪不仅提供强烈的季节与寒冷符号，更在深色背景与夜灯下化作梦幻飘动的光斑。",
    "promptText": "gentle falling snow drifting through dark air, quiet wintry isolation, poetic texture",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/atmosphere/snow.jpg",
        "caption": "漫天飞雪 Snow 标准示例",
        "note": "洁白颗粒静谧落下的纯净空间感"
      }
    ]
  },
  {
    "id": "vs-smoke",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "浓烟 Smoke",
    "vsSubcat": "atmosphere",
    "dimensions": [
      "lighting"
    ],
    "tagline": "厚重翻滚介质强化戏剧光束与危机",
    "summary": "有清晰形态与流动纹理的烟雾。",
    "description": "烟雾赋予光柱清晰轮廓，并在战场、废墟与舞台中瞬间拉升紧张感与史诗体量。",
    "promptText": "billowing textured smoke catching dramatic beams of light, intense moody atmosphere",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/atmosphere/smoke.jpg",
        "caption": "浓烟 Smoke 标准示例",
        "note": "厚重翻滚介质强化戏剧光束与危机"
      }
    ]
  },
  {
    "id": "vs-steam",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "蒸汽 Steam",
    "vsSubcat": "atmosphere",
    "dimensions": [
      "lighting"
    ],
    "tagline": "热气升腾的市井烟火与私密感",
    "summary": "温润向上扩散的半透明白汽。",
    "description": "厨房、澡堂与街头夜宵的蒸汽让画面瞬间拥有温度、嗅觉与令人安心的生活烟火气。",
    "promptText": "rising wisps of warm steam backlit against dark background, tactile inviting warmth",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/atmosphere/steam.jpg",
        "caption": "蒸汽 Steam 标准示例",
        "note": "热气升腾的市井烟火与私密感"
      }
    ]
  },
  {
    "id": "vs-dust-motes",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "浮尘光斑 Dust Motes",
    "vsSubcat": "atmosphere",
    "dimensions": [
      "lighting"
    ],
    "tagline": "逆光中缓缓漂浮的金色微粒",
    "summary": "静谧光束里的细微悬浮尘埃。",
    "description": "浮尘让静止的室内空间充满时间感与呼吸感，阳光斜照时宛如凝固的金色梦境。",
    "promptText": "tiny golden dust motes floating lazily inside warm shaft of indoor sunlight",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/atmosphere/dust-motes.jpg",
        "caption": "浮尘光斑 Dust Motes 标准示例",
        "note": "逆光中缓缓漂浮的金色微粒"
      }
    ]
  },
  {
    "id": "vs-sparks",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "飞溅火星 Sparks",
    "vsSubcat": "atmosphere",
    "dimensions": [
      "lighting"
    ],
    "tagline": "灼热耀眼的动态亮线点燃视觉高潮",
    "summary": "高速划过暗场的橙红光点。",
    "description": "火星在黑背景中划出高对比动感弧线，广泛应用于锻造、篝火、动作爆炸与情绪爆发场景。",
    "promptText": "bright glowing orange sparks arcing dramatically across dark atmospheric background",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/atmosphere/sparks.jpg",
        "caption": "飞溅火星 Sparks 标准示例",
        "note": "灼热耀眼的动态亮线点燃视觉高潮"
      }
    ]
  },
  {
    "id": "vs-wet-down",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "湿地面反光 Wet-Down",
    "vsSubcat": "atmosphere",
    "dimensions": [
      "lighting"
    ],
    "tagline": "刻意淋湿路面拉出电影级镜像光泽",
    "summary": "影视经典外景增效技法。",
    "description": "好莱坞夜戏的秘密武器：湿润柏油路面将霓虹与车灯化作流光溢彩的深邃倒影，告别干瘪灰暗。",
    "promptText": "wet-down asphalt street gleaming with vivid mirrored reflections of night lights",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/atmosphere/wet-down.jpg",
        "caption": "湿地面反光 Wet-Down 标准示例",
        "note": "刻意淋湿路面拉出电影级镜像光泽"
      }
    ]
  },
  {
    "id": "vs-steadicam",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "斯坦尼康 Steadicam",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "丝滑贴身跟拍如浮云穿行",
    "summary": "机械减震背心带来有机流动感。",
    "description": "斯坦尼康既保留手持摄影的呼吸与亲近，又抹平了颠簸，是长镜头穿梭空间的经典载体。",
    "promptText": "smooth Steadicam gliding movement following subject seamlessly through space",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/steadicam.mp4",
        "caption": "斯坦尼康 Steadicam 标准示例",
        "note": "丝滑贴身跟拍如浮云穿行"
      }
    ]
  },
  {
    "id": "vs-gimbal",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "稳定器 Gimbal",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "电子三轴极致平稳的现代运镜",
    "summary": "丝滑机械感水平与推进运动。",
    "description": "电子稳定器带来干净精准的现代商业运动曲线，在快节奏穿梭与低角度贴地中尤为利落。",
    "promptText": "precision motorized gimbal stabilization, silky fluid controlled camera glide",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/gimbal.mp4",
        "caption": "稳定器 Gimbal 标准示例",
        "note": "电子三轴极致平稳的现代运镜"
      }
    ]
  },
  {
    "id": "vs-jib",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "摇臂运动 Jib",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "流畅弧线大跨度升降俯仰",
    "summary": "从低处优雅抬升至宏观高度。",
    "description": "摇臂在几秒内优雅连接地面细节与全局环境，是最具史诗感与戏剧转折感的机械运动。",
    "promptText": "sweeping jib crane motion arcing smoothly between ground level and elevated view",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/jib.mp4",
        "caption": "摇臂运动 Jib 标准示例",
        "note": "流畅弧线大跨度升降俯仰"
      }
    ]
  },
  {
    "id": "vs-slider",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "滑轨微移 Slider",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "短距离极度克制的横向视差",
    "summary": "精准匀速的细微平行位移。",
    "description": "滑轨不张扬地轻轻平移几厘米，让前景与背景产生微妙视差，赋予静物与人物高级呼吸感。",
    "promptText": "subtle short horizontal slider move creating refined gentle foreground parallax",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/slider.mp4",
        "caption": "滑轨微移 Slider 标准示例",
        "note": "短距离极度克制的横向视差"
      }
    ]
  },
  {
    "id": "vs-crane-up",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "摇臂升起 Crane Up",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "垂直拉高揭示宏大世界与收尾留白",
    "summary": "持续向上攀升离开主体。",
    "description": "升镜头常用于电影高潮或片尾，让观众逐渐抽离角色、俯瞰更辽阔的命运与场景。",
    "promptText": "continuous rising crane up camera move pulling above subject to reveal vast world",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/crane-up.mp4",
        "caption": "摇臂升起 Crane Up 标准示例",
        "note": "垂直拉高揭示宏大世界与收尾留白"
      }
    ]
  },
  {
    "id": "vs-crane-down",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "摇臂下降 Crane Down",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "从高空徐徐落入故事核心",
    "summary": "持续下沉贴近地面与人物。",
    "description": "降镜头仿佛引领观众自云端潜入现场，由宏观环境自然过渡至具体人物的情感起点。",
    "promptText": "smooth descending crane down shot settling gracefully from wide view into subject",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/crane-down.mp4",
        "caption": "摇臂下降 Crane Down 标准示例",
        "note": "从高空徐徐落入故事核心"
      }
    ]
  },
  {
    "id": "vs-orbit-360",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "360° 环绕 Orbit",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "完整绕主体一周展现时空凝滞",
    "summary": "围绕核心人物旋转一圈。",
    "description": "360° 环绕以高速变化的背景衬托中心主体，常用来放大命运抉择、高光登场与情绪漩涡。",
    "promptText": "full 360-degree orbital camera circling smoothly around central anchored subject",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/orbit-360.mp4",
        "caption": "360° 环绕 Orbit 标准示例",
        "note": "完整绕主体一周展现时空凝滞"
      }
    ]
  },
  {
    "id": "vs-hyperlapse",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "移动延时 Hyperlapse",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "vfx"
    ],
    "tagline": "长距离位移与光阴飞驰叠加",
    "summary": "相机边大幅移动边延时拍摄。",
    "description": "移动延时将数小时的城市光影流转压缩进数秒的流畅推进中，极具现代史诗与时间压迫感。",
    "promptText": "smooth hyperlapse motion racing forward through time-compressed cityscape",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/hyperlapse.mp4",
        "caption": "移动延时 Hyperlapse 标准示例",
        "note": "长距离位移与光阴飞驰叠加"
      }
    ]
  },
  {
    "id": "vs-walk-and-talk",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "边走边聊 Walk and Talk",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "随行进同步推进的高密度对白",
    "summary": "持续倒退跟拍行进中的角色。",
    "description": "通过不间断的走廊穿梭与快节奏对话，赋予看似静态的台词以令人振奋的行进动力。",
    "promptText": "dynamic walk-and-talk tracking shot retreating smoothly ahead of striding characters",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/walk-and-talk.mp4",
        "caption": "边走边聊 Walk and Talk 标准示例",
        "note": "随行进同步推进的高密度对白"
      }
    ]
  },
  {
    "id": "vs-robo-arm",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "高速机械臂 Robo-Arm",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "超越人类极限的精准爆裂轨迹",
    "summary": "编程控制的超高速曲线运镜。",
    "description": "机械臂在商业产品与大片特效中实现毫米级可重复的急速甩镜与环绕，精准冷冽。",
    "promptText": "high-speed robotic motion-control camera arm swooping with razor precision",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/robo-arm.mp4",
        "caption": "高速机械臂 Robo-Arm 标准示例",
        "note": "超越人类极限的精准爆裂轨迹"
      }
    ]
  },
  {
    "id": "vs-deep-focus",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "深景深 Deep Focus",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "lens"
    ],
    "tagline": "前景人物与远景事件同时清晰",
    "summary": "全画幅保持极高清晰度。",
    "description": "深景深让观众自由选择观看焦点，在同一帧内同时交代多重线索与空间关系。",
    "promptText": "deep focus cinematography, crisp foreground mid-ground and distant background together",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/deep-focus.jpg",
        "caption": "深景深 Deep Focus 标准示例",
        "note": "前景人物与远景事件同时清晰"
      }
    ]
  },
  {
    "id": "vs-shallow-focus",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "浅景深 Shallow Focus",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "lens"
    ],
    "tagline": "柔化环境，把世界浓缩到一双眼里",
    "summary": "仅狭窄焦平面锐利清晰。",
    "description": "浅景深像一层温柔的视觉滤镜，果断剔除背景干扰，让情绪瞬间凝聚于焦点之上。",
    "promptText": "shallow focus framing, tight sharp plane isolating subject amid softly blurred world",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/shallow-focus.jpg",
        "caption": "浅景深 Shallow Focus 标准示例",
        "note": "柔化环境，把世界浓缩到一双眼里"
      }
    ]
  },
  {
    "id": "vs-bokeh",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "散景光斑 Bokeh",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "lens"
    ],
    "tagline": "失焦背景点光源融化为梦幻圆斑",
    "summary": "大光圈下的光学散景美学。",
    "description": "散景将夜街灯火与树缝阳光化作闪烁柔美的光晕泡泡，为静帧与视频注入极致浪漫气息。",
    "promptText": "lush out-of-focus background bokeh orbs glowing softly behind sharp foreground",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/bokeh.jpg",
        "caption": "散景光斑 Bokeh 标准示例",
        "note": "失焦背景点光源融化为梦幻圆斑"
      }
    ]
  },
  {
    "id": "vs-lens-flare",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "自然眩光 Lens Flare",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "lens"
    ],
    "tagline": "强光斜射镜片产生的通透光晕",
    "summary": "镜头内真实光学折射。",
    "description": "自然眩光带来炙热真实的阳光质感与临场呼吸，仿佛能感受到光源的热度直击双眼。",
    "promptText": "organic cinema lens flare washing softly across highlights from bright backlight",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/lens-flare.jpg",
        "caption": "自然眩光 Lens Flare 标准示例",
        "note": "强光斜射镜片产生的通透光晕"
      }
    ]
  },
  {
    "id": "vs-anamorphic-flare",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "拉丝水平眩光 Anamorphic Flare",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "lens"
    ],
    "tagline": "变形镜标志性的蓝色横向光带",
    "summary": "横贯画幅的科幻电影光丝。",
    "description": "拉丝眩光在车灯、霓虹与强光下横向蔓延，瞬间赋予画面大银幕科幻与高预算商业气质。",
    "promptText": "signature blue horizontal anamorphic streak flare slicing across dark cinematic frame",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/anamorphic-flare.jpg",
        "caption": "拉丝水平眩光 Anamorphic Flare 标准示例",
        "note": "变形镜标志性的蓝色横向光带"
      }
    ]
  },
  {
    "id": "vs-chromatic-aberration",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "色散紫边 Chromatic Aberration",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "lens"
    ],
    "tagline": "高反差边缘轻微红青错位",
    "summary": "模拟真实镜片色差特征。",
    "description": "克制的色散消除过度锐化的数码塑料感，赋予画面复古光学与迷幻情绪暗示。",
    "promptText": "subtle chromatic aberration color fringing along high-contrast edges, analog lens feel",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/chromatic-aberration.jpg",
        "caption": "色散紫边 Chromatic Aberration 标准示例",
        "note": "高反差边缘轻微红青错位"
      }
    ]
  },
  {
    "id": "vs-film-grain",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "胶片颗粒 Film Grain",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "color"
    ],
    "tagline": "均匀细密的有机银盐呼吸感",
    "summary": "微妙噪点质感覆盖全画幅。",
    "description": "细密颗粒将冷冰冰的数码像素转化为有温度的银盐画布，让暗部过渡更显丰富自然。",
    "promptText": "authentic fine organic film grain texture, tactile analog cinema surface",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/film-grain.jpg",
        "caption": "胶片颗粒 Film Grain 标准示例",
        "note": "均匀细密的有机银盐呼吸感"
      }
    ]
  },
  {
    "id": "vs-light-leak",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "漏光烧边 Light Leak",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "color"
    ],
    "tagline": "胶片边缘溢出的琥珀与洋红光晕",
    "summary": "意外曝光带来的温暖复古印记。",
    "description": "漏光打破严谨的画面边界，在转场与记忆片段中洒下温暖、怀旧而富有生命力的偶然光彩。",
    "promptText": "organic warm orange and magenta analog film light leak washing over frame edge",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/light-leak.jpg",
        "caption": "漏光烧边 Light Leak 标准示例",
        "note": "胶片边缘溢出的琥珀与洋红光晕"
      }
    ]
  },
  {
    "id": "vs-infrared",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "红外摄影 Infrared",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "color"
    ],
    "tagline": "绿叶变白雪、天空深黑的异星色彩",
    "summary": "记录不可见红外波段的奇异影调。",
    "description": "红外视觉将熟悉的日常自然转化为诡谲静谧的梦幻星球，极具超现实辨识度。",
    "promptText": "surreal infrared photography look, luminous white foliage against deep dark sky",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/infrared.jpg",
        "caption": "红外摄影 Infrared 标准示例",
        "note": "绿叶变白雪、天空深黑的异星色彩"
      }
    ]
  },
  {
    "id": "vs-forced-perspective",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "强迫透视 Forced Perspective",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "lens"
    ],
    "tagline": "利用距离错觉玩转荒诞尺寸对比",
    "summary": "近大远小的趣味空间错位。",
    "description": "无需任何后期特效，仅靠机位与焦段即可让微缩道具变得庞大或把巨人收入掌心。",
    "promptText": "clever forced perspective optical illusion exaggerating relative subject scale",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/forced-perspective.jpg",
        "caption": "强迫透视 Forced Perspective 标准示例",
        "note": "利用距离错觉玩转荒诞尺寸对比"
      }
    ]
  },
  {
    "id": "vs-ocean",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "海洋氛围 Ocean",
    "vsSubcat": "atmosphere",
    "dimensions": [
      "lighting"
    ],
    "tagline": "沉重水流填满银幕的压迫感",
    "summary": "海水占据画面并以其自身重量缓缓涌动。",
    "description": "不同于雾气或烟尘随风飘散，海水是少数真正带有物理质量的环境元素。它以沉重而缓慢的涌动填充空间，为画面赋予强烈的压迫感与流动张力。",
    "promptText": "Ocean, atmosphere technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/atmosphere/ocean.jpg",
        "caption": "海洋氛围 Ocean 标准示例",
        "note": "沉重水流填满银幕的压迫感"
      }
    ]
  },
  {
    "id": "vs-dust-storm",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "沙尘暴 Dust Storm",
    "vsSubcat": "atmosphere",
    "dimensions": [
      "lighting"
    ],
    "tagline": "沙尘吞没远景的单一色调空间",
    "summary": "狂风卷起漫天沙尘并彻底抹去远景层次。",
    "description": "沙尘暴先吞噬远景，再逐步逼近中景，把原本丰富的环境压缩成单一而浑浊的色调。创作者常借此制造孤立无援、荒凉失序的末日质感。",
    "promptText": "Dust Storm, atmosphere technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/atmosphere/dust-storm.jpg",
        "caption": "沙尘暴 Dust Storm 标准示例",
        "note": "沙尘吞没远景的单一色调空间"
      }
    ]
  },
  {
    "id": "vs-underwater",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "水下视效 Underwater",
    "vsSubcat": "atmosphere",
    "dimensions": [
      "lighting"
    ],
    "tagline": "水阻拉慢动作并折射出光柱",
    "summary": "镜头潜入水下，光线成束且肢体动作变缓。",
    "description": "水下的阻力会彻底改变肢体运动节奏，抬手或转身都显得绵长而费力。穿透水面的丁达尔光束与悬浮微粒，则能营造出抽离现实的静谧氛围。",
    "promptText": "Underwater, atmosphere technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/atmosphere/underwater.jpg",
        "caption": "水下视效 Underwater 标准示例",
        "note": "水阻拉慢动作并折射出光柱"
      }
    ]
  },
  {
    "id": "vs-3d-rotation",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "三维环绕旋转 3d Rotation",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "angle"
    ],
    "tagline": "景深轴线翻转带来的空间错位",
    "summary": "画面沿纵深方向旋转，近景与远景错速摆动。",
    "description": "不同于平面内的二维旋转，三维环绕让画面沿纵深轴翻转，前景与后景产生截然不同的角速度。这种强烈的空间透视变化极易制造眩晕与奇观感。",
    "promptText": "3d Rotation, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/3d-rotation.mp4",
        "caption": "三维环绕旋转 3d Rotation 标准示例",
        "note": "景深轴线翻转带来的空间错位"
      }
    ]
  },
  {
    "id": "vs-object-pov",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "机位",
    "label": "物体第一视角 Object Pov",
    "vsSubcat": "camera-angles",
    "dimensions": [
      "angle",
      "lens",
      "composition"
    ],
    "tagline": "以非人器物的角度冷峻看世界",
    "summary": "摄影机附着于某件物体上，呈现物的主观视线。",
    "description": "机位不再属于角色，而是绑定在引擎盖、吊扇叶片或洗衣机滚筒等器物之上。这种去人化的机械视角能打破常规叙事距离，赋予日常物体奇特的生命力。",
    "promptText": "Object Pov, camera angles technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-angles/object-pov.jpg",
        "caption": "物体第一视角 Object Pov 标准示例",
        "note": "以非人器物的角度冷峻看世界"
      }
    ]
  },
  {
    "id": "vs-aerial-pullback",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "航拍拉远 Aerial Pullback",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "angle",
      "shotSize"
    ],
    "tagline": "升空后撤让主体隐入宏大世界",
    "summary": "航拍机位边爬升边退远，主体逐渐融入周围环境。",
    "description": "摄影机从紧贴主体的位置不断拔高并后撤，周围的地形与城市随之铺陈开来。这种运镜常用于结尾收束，将个人情绪悄然融化在宏观世界之中。",
    "promptText": "Aerial Pullback, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/aerial-pullback.mp4",
        "caption": "航拍拉远 Aerial Pullback 标准示例",
        "note": "升空后撤让主体隐入宏大世界"
      }
    ]
  },
  {
    "id": "vs-incline",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "机位",
    "label": "斜坡机位 Incline",
    "vsSubcat": "camera-angles",
    "dimensions": [
      "angle"
    ],
    "tagline": "地平线斜切画面的失衡张力",
    "summary": "地面呈对角线斜穿画面，机位自身保持横平。",
    "description": "斜坡本身充当了天然的斜线构图引导，而水平校准的摄影机更凸显出地形的陡峭倾角。观者无需倾斜镜头，便能直观感受到失衡与行进阻力。",
    "promptText": "Incline, camera angles technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-angles/incline.jpg",
        "caption": "斜坡机位 Incline 标准示例",
        "note": "地平线斜切画面的失衡张力"
      }
    ]
  },
  {
    "id": "vs-arc-left",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "左向弧形环绕 Arc Left",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "逆时针弧线带出动态背景视差",
    "summary": "摄影机以主体为圆心向左弧形环绕移动。",
    "description": "机位向左划出圆弧时，背景会顺势向右快速流淌，形成饱满的前后景视差。这种圆润的环绕常用于强化对话转折或角色内心的暗流涌动。",
    "promptText": "Arc Left, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/arc-left.mp4",
        "caption": "左向弧形环绕 Arc Left 标准示例",
        "note": "逆时针弧线带出动态背景视差"
      }
    ]
  },
  {
    "id": "vs-aerial-push",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "航拍推进 Aerial Push",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "angle",
      "shotSize"
    ],
    "tagline": "俯冲锁定地面的宏大转微观",
    "summary": "航拍机位从高空俯冲下降，精准逼近地面目标。",
    "description": "摄影机自云端视角切入并持续下潜，将宏阔的地理风貌不断收束到单一主体之上。这种由大入小的空间锁定极富史诗感，适合作为开场建立镜头。",
    "promptText": "Aerial Push, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/aerial-push.mp4",
        "caption": "航拍推进 Aerial Push 标准示例",
        "note": "俯冲锁定地面的宏大转微观"
      }
    ]
  },
  {
    "id": "vs-buckle-up",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "系带随动 Buckle Up",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "angle"
    ],
    "tagline": "固定车内的贴身速度冲击感",
    "summary": "机位紧缚于载具内部，让窗外世界呼啸掠过。",
    "description": "摄影机如同系上安全带般与主体并排固定在座舱中，将所有颠簸与加速直接转化为物理冲击。观众不再旁观速度，而是被迫坐在副驾共同承受。",
    "promptText": "Buckle Up, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/buckle-up.mp4",
        "caption": "系带随动 Buckle Up 标准示例",
        "note": "固定车内的贴身速度冲击感"
      }
    ]
  },
  {
    "id": "vs-arc-right",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "右向弧形环绕 Arc Right",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "顺时针弧线扫过人物与环境",
    "summary": "摄影机以主体为圆心向右弧形环绕推进。",
    "description": "机位向右绕行时，后方空间向左平稳横移，让静止的人物在空间中获得流动的雕塑感。常用于英雄登场、情绪蓄力或强调环境的环伺。",
    "promptText": "Arc Right, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/arc-right.mp4",
        "caption": "右向弧形环绕 Arc Right 标准示例",
        "note": "顺时针弧线扫过人物与环境"
      }
    ]
  },
  {
    "id": "vs-car-grip",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "车载刚性机位 Car Grip",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "angle"
    ],
    "tagline": "车体绝对静止与世界高速流逝",
    "summary": "机位刚性锁死在车身上，凸显车身稳如磐石。",
    "description": "把摄影机死死卡在车身外侧后，车辆在画框中成了绝对静止的参照物，唯有路面与风景疯狂倒退。这种强对比最能放大机器的冷酷质感与速度威慑。",
    "promptText": "Car Grip, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/car-grip.mp4",
        "caption": "车载刚性机位 Car Grip 标准示例",
        "note": "车体绝对静止与世界高速流逝"
      }
    ]
  },
  {
    "id": "vs-bolt-cam",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "高速机械臂 Bolt Bolt Cam",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "超越人力极限的毫米级狂飙轨迹",
    "summary": "工业机械臂驱动摄影机走完高速精准轨迹。",
    "description": "工业级高速机械臂能在瞬息间完成人类摄影师无法企及的急停、甩镜与微距穿插，且每次重复分毫不差。它在广告与动作大片中造就了极具锋芒的精密动态。",
    "promptText": "Bolt Cam, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/bolt-cam.mp4",
        "caption": "高速机械臂 Bolt Bolt Cam 标准示例",
        "note": "超越人力极限的毫米级狂飙轨迹"
      }
    ]
  },
  {
    "id": "vs-car-chasing",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "追车跟拍 Car Chasing",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "angle"
    ],
    "tagline": "同速紧咬车尾的临场追逐张力",
    "summary": "摄影机紧跟前方高速行驶的车辆并保持锁定。",
    "description": "跟拍车与目标车辆保持几乎一致的时速紧咬不放，将观众直接拉进追逐战的核心。车身的微颤与路面扬尘共同营造出紧迫而粗粝的临场速度感。",
    "promptText": "Car Chasing, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/car-chasing.mp4",
        "caption": "追车跟拍 Car Chasing 标准示例",
        "note": "同速紧咬车尾的临场追逐张力"
      }
    ]
  },
  {
    "id": "vs-crane-over-the-head",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "越头升降 Crane Over The Head",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "angle"
    ],
    "tagline": "掠过头顶回望的视角切换术",
    "summary": "摇臂越过主体头顶升起，随即俯视回望人物。",
    "description": "摄影机紧贴人物身后缓缓爬升，越过头顶后再向下俯拍，让观众在几秒内完成从平视共情到上帝俯瞰的身份转换，常用于表达抽离或宿命感。",
    "promptText": "Crane Over The Head, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/crane-over-the-head.mp4",
        "caption": "越头升降 Crane Over The Head 标准示例",
        "note": "掠过头顶回望的视角切换术"
      }
    ]
  },
  {
    "id": "vs-choreo",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "编排调度运镜 Choreo",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "摄影机化身舞者共舞的韵律感",
    "summary": "摄影机踩着表演者的节拍同步穿行调度。",
    "description": "此时摄影机不再是场外的记录者，而是编舞体系中的一名隐形舞者。它按音乐或动作节拍进退周旋，让运动本身成为情绪表达与视觉韵律的核心。",
    "promptText": "Choreo, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/choreo.mp4",
        "caption": "编排调度运镜 Choreo 标准示例",
        "note": "摄影机化身舞者共舞的韵律感"
      }
    ]
  },
  {
    "id": "vs-crane-over",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "摇臂越顶 Crane Over",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "翻越遮挡揭示未知空间的惊喜",
    "summary": "摇臂抬升越过眼前障碍物，展露后方隐藏景象。",
    "description": "当高墙、人群或树篱阻断视线时，摇臂托起机位顺滑翻越障碍，原本被遮蔽的世界骤然摊开。这种经典的揭示调度能在不切镜的前提下制造强烈的戏剧反转。",
    "promptText": "Crane Over, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/crane-over.mp4",
        "caption": "摇臂越顶 Crane Over 标准示例",
        "note": "翻越遮挡揭示未知空间的惊喜"
      }
    ]
  },
  {
    "id": "vs-conveyor",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "传送带推移 Conveyor",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "匀速横移串联序列主体的韵律",
    "summary": "机位以恒定速率横向滑过一排主体或物件。",
    "description": "摄影机像架在工业流水线上般匀速平移，让排成队列的人或物依次经过画框中央。机械般毫不迟疑的节奏，极易传达秩序感、荒诞感或流水线般的冷峻。",
    "promptText": "Conveyor, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/conveyor.mp4",
        "caption": "传送带推移 Conveyor 标准示例",
        "note": "匀速横移串联序列主体的韵律"
      }
    ]
  },
  {
    "id": "vs-pov",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "机位",
    "label": "主观视角 Pov",
    "vsSubcat": "camera-angles",
    "dimensions": [
      "angle"
    ],
    "tagline": "借角色双眼直视现场的代入感",
    "summary": "摄影机取代角色的双眼，直接呈现其所见画面。",
    "description": "镜头退居角色目光所及的物理位置，观众在几秒内卸下旁观者身份，亲历角色的惊惧、窥探或眩晕。呼吸带来的微晃往往能进一步强化感官代入。",
    "promptText": "Pov, camera angles technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-angles/pov.jpg",
        "caption": "主观视角 Pov 标准示例",
        "note": "借角色双眼直视现场的代入感"
      }
    ]
  },
  {
    "id": "vs-dolly-out",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "轨道拉远 Dolly Out",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "平顺后撤让环境逐步包围人物",
    "summary": "轨道车匀速向后退远，周围环境随之铺开。",
    "description": "随着轨道平稳后退，原本紧绷的特写空间渐渐敞开，房间、人群或荒野一层层将人物包裹其中。这种克制的退离常带出孤立感、释然或事态全貌的揭示。",
    "promptText": "Dolly Out, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/dolly-out.mp4",
        "caption": "轨道拉远 Dolly Out 标准示例",
        "note": "平顺后撤让环境逐步包围人物"
      }
    ]
  },
  {
    "id": "vs-dolly-zoom-in",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "前推后拉变焦 Dolly Zoom In",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "lens"
    ],
    "tagline": "主体大小不变而背景骤然抽离",
    "summary": "机位前推同时镜头广角拉远，引发背景坍缩错觉。",
    "description": "摄影机靠近主体而焦段反向拉广，使人物在画框中维持原尺寸，后方景物却急速拉伸抽离。这种经典的希区柯克变焦能瞬间外化角色内心的惊骇或世界观崩塌。",
    "promptText": "Dolly Zoom In, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/dolly-zoom-in.mp4",
        "caption": "前推后拉变焦 Dolly Zoom In 标准示例",
        "note": "主体大小不变而背景骤然抽离"
      }
    ]
  },
  {
    "id": "vs-crash-zoom-out",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "急拉爆焦 Crash Zoom Out",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "瞬间炸开全局的喜剧与冲击感",
    "summary": "焦段在瞬间猛然拉广，让全貌猝不及防地砸向观众。",
    "description": "无需任何铺垫，变焦环猛地甩向广角端，把刚刚聚焦的细节瞬间丢进庞大的环境里。这种极具侵略性的急拉常见于黑色幽默、动作片与复古 B 级片转折。",
    "promptText": "Crash Zoom Out, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/crash-zoom-out.mp4",
        "caption": "急拉爆焦 Crash Zoom Out 标准示例",
        "note": "瞬间炸开全局的喜剧与冲击感"
      }
    ]
  },
  {
    "id": "vs-dolly-right",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "轨道右移 Dolly Right",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "横向平推带出前景遮挡与景深",
    "summary": "轨道车平稳向右移动，带动背景向左侧滑过。",
    "description": "机位向右平行滑行时，前景、中景与远景以不同速率向左侧错动，立体纵深感随之油然而生。这种平顺的横移常用于跟随侧行人物或巡视空间布局。",
    "promptText": "Dolly Right, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/dolly-right.mp4",
        "caption": "轨道右移 Dolly Right 标准示例",
        "note": "横向平推带出前景遮挡与景深"
      }
    ]
  },
  {
    "id": "vs-crash-zoom-in",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "急推爆焦 Crash Zoom In",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "机位不动而焦段骤缩的强突袭",
    "summary": "镜头在零点几秒内猛推至特写，形成视觉重锤。",
    "description": "机位纹丝不动，长焦瞬间咬住目标，将观众的注意力粗暴而精准地钉在微表情或关键道具上。它如同画面中的一声惊叹号，自带极强的戏剧冲击与复古锋芒。",
    "promptText": "Crash Zoom In, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/crash-zoom-in.mp4",
        "caption": "急推爆焦 Crash Zoom In 标准示例",
        "note": "机位不动而焦段骤缩的强突袭"
      }
    ]
  },
  {
    "id": "vs-dolly-left",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "轨道左移 Dolly Left",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "向左滑轨揭示空间的横向延伸",
    "summary": "轨道车平稳向左横移，场景随之向右展开。",
    "description": "摄影机沿轨道向左平滑推移，利用近大远小的视差变化把扁平场景拉开层次。平稳的横向运动既有观察者的冷静，又能不断引入画外的新信息。",
    "promptText": "Dolly Left, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/dolly-left.mp4",
        "caption": "轨道左移 Dolly Left 标准示例",
        "note": "向左滑轨揭示空间的横向延伸"
      }
    ]
  },
  {
    "id": "vs-dolly-in",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "轨道推近 Dolly In",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "沉稳逼近人物内心的透视聚拢",
    "summary": "轨道车向主体缓缓推近，画面重心不断收拢。",
    "description": "不同于光学变焦的平面放大，轨道推近伴随着真实的空间透视变化，仿佛观众亲自迈步走近角色。这种沉着而有力的逼近，最擅长凝聚情绪浓度与心理压迫。",
    "promptText": "Dolly In, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/dolly-in.mp4",
        "caption": "轨道推近 Dolly In 标准示例",
        "note": "沉稳逼近人物内心的透视聚拢"
      }
    ]
  },
  {
    "id": "vs-eating-zoom",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "进食推进特写 Eating Zoom",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "shotSize"
    ],
    "tagline": "咬下瞬间急推放大感官诱惑",
    "summary": "在食物送入口中的刹那快速推近锁定细节。",
    "description": "当食物触及唇齿的瞬间镜头猛然扑近，高速推镜把一次普通的咀嚼放大成极具仪式感的感官高潮。常用于美食广告或表现角色极度的贪婪与满足。",
    "promptText": "Eating Zoom, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/eating-zoom.mp4",
        "caption": "进食推进特写 Eating Zoom 标准示例",
        "note": "咬下瞬间急推放大感官诱惑"
      }
    ]
  },
  {
    "id": "vs-dutch-roll",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "荷兰角翻滚 Dutch Roll",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "angle"
    ],
    "tagline": "水平线持续倾斜的狂乱不安感",
    "summary": "镜头在拍摄过程中不断侧倾，地平线随之歪斜。",
    "description": "画面从端正起幅，在运镜途中悄然或剧烈地歪向一侧，令视觉重心彻底失控。动态的倾角变化比静态斜构图更具不安感，常用来表现眩晕、迷幻或危机逼近。",
    "promptText": "Dutch Roll, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/dutch-roll.mp4",
        "caption": "荷兰角翻滚 Dutch Roll 标准示例",
        "note": "水平线持续倾斜的狂乱不安感"
      }
    ]
  },
  {
    "id": "vs-dolly-zoom-out",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "后拉前推变焦 Dolly Zoom Out",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "lens"
    ],
    "tagline": "后方景物猛然压迫而来的窒息",
    "summary": "机位后退同时焦段推长，背景瞬间放大逼近主体。",
    "description": "摄影机向后撤退而镜头不断拉长，虽然主体占比不变，背景却被长焦极度压缩并猛扑过来。这种强烈的空间挤压感能瞬间制造被环境吞噬的紧迫与窒息。",
    "promptText": "Dolly Zoom Out, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/dolly-zoom-out.mp4",
        "caption": "后拉前推变焦 Dolly Zoom Out 标准示例",
        "note": "后方景物猛然压迫而来的窒息"
      }
    ]
  },
  {
    "id": "vs-eyes-in",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "瞳孔推进 Eyes In",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "shotSize"
    ],
    "tagline": "从全景一路收束进眼眸的灵魂直视",
    "summary": "镜头持续平稳推进，直至双眸彻底占满画框。",
    "description": "起始时的环境与肢体在推进中逐层剥离，最终整张银幕只留下一双眼睛。当一切杂音退场，眼神中的微光与动摇便成了唯一的叙事重心。",
    "promptText": "Eyes In, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/eyes-in.mp4",
        "caption": "瞳孔推进 Eyes In 标准示例",
        "note": "从全景一路收束进眼眸的灵魂直视"
      }
    ]
  },
  {
    "id": "vs-falling",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "坠落失重 Falling",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "angle"
    ],
    "tagline": "陪主体一同下坠的自由落体眩晕",
    "summary": "摄影机随主体一同下坠，地面向镜头迎面扑来。",
    "description": "机位与坠落者保持同步下落，周围景物和地面向画面上方高速呼啸。观众失去了立足点，被迫与角色共享重力失控的惊悸与纯粹的失重体验。",
    "promptText": "Falling, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/falling.mp4",
        "caption": "坠落失重 Falling 标准示例",
        "note": "陪主体一同下坠的自由落体眩晕"
      }
    ]
  },
  {
    "id": "vs-earth-zoom",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "地球缩放拉远 Earth Zoom",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "lens",
      "vfx"
    ],
    "tagline": "一镜贯穿宇宙与尘埃的极端尺度",
    "summary": "无剪辑的长距缩放连接地球轨道与地面微末细节。",
    "description": "从太空俯瞰蓝色星球的弧线起幅，一镜无缝俯冲穿过云层与城市，最终定格在地面某张面孔上（或反向拉出）。极致的尺度跨越能带来强烈的神性俯瞰或奇观震撼。",
    "promptText": "Earth Zoom, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/earth-zoom.mp4",
        "caption": "地球缩放拉远 Earth Zoom 标准示例",
        "note": "一镜贯穿宇宙与尘埃的极端尺度"
      }
    ]
  },
  {
    "id": "vs-follow",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "贴身跟随 Follow",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "恒定间距伴随行进的同行感",
    "summary": "摄影机位于主体身后不远处，以等距同步推进。",
    "description": "机位像影子般稳稳缀在角色背后，保持固定的步频与距离向前推进。既共享了角色的动向与压迫感，又保留了审视其背影与环境交锋的叙事余地。",
    "promptText": "Follow, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/follow.mp4",
        "caption": "贴身跟随 Follow 标准示例",
        "note": "恒定间距伴随行进的同行感"
      }
    ]
  },
  {
    "id": "vs-flying-cam-transition",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "穿梭飞镜转场 Flying Cam Transition",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "editing"
    ],
    "tagline": "一镜飞越时空边界的丝滑穿行",
    "summary": "飞行机位高速穿过障碍，把两个场景连成一体。",
    "description": "摄影机如飞鸟或穿越机般疾驰，掠过墙面、门缝或光影暗区直接飞入下一处时空。消除了硬切带来的时间割裂，让多空间转场像一次连续的呼吸。",
    "promptText": "Flying Cam Transition, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/flying-cam-transition.mp4",
        "caption": "穿梭飞镜转场 Flying Cam Transition 标准示例",
        "note": "一镜飞越时空边界的丝滑穿行"
      }
    ]
  },
  {
    "id": "vs-jib-down",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "摇臂下降 Jib Down",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "俯瞰视角沉入现场的落地感",
    "summary": "摇臂平稳降下机位，视角随之从高处落至平视。",
    "description": "机位从空中缓缓垂落，原本宏观俯瞰的格局逐步退化为贴近人物的平视视角。这种自上而下的落位非常适合开场定调，将宏大背景精准交给具体角色。",
    "promptText": "Jib Down, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/jib-down.mp4",
        "caption": "摇臂下降 Jib Down 标准示例",
        "note": "俯瞰视角沉入现场的落地感"
      }
    ]
  },
  {
    "id": "vs-head-tracking",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "头部锁定跟拍 Head Tracking",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "头颅钉死画心而世界天旋地转",
    "summary": "机位刚性锁死角色头部，令周围天地疯狂摆动。",
    "description": "借助支架或后期稳定将角色头颅牢牢钉在画框正中，无论奔跑、摔倒还是狂奔，头部纹丝不动而天地剧烈颠簸。这是一种将主观狂乱推向极致的表现主义手法。",
    "promptText": "Head Tracking, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/head-tracking.mp4",
        "caption": "头部锁定跟拍 Head Tracking 标准示例",
        "note": "头颅钉死画心而世界天旋地转"
      }
    ]
  },
  {
    "id": "vs-jib-up",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "摇臂抬升 Jib Up",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "机位拔高告别局部的宏阔收束",
    "summary": "摇臂托举机位迅速升空，俯瞰视野随之豁然开朗。",
    "description": "随着机械臂轻盈抬升，镜头快速脱离平视视线，居高临下地将整片场景收入囊中。它常带有抽离、升华或揭示更大版图的仪式感，也是经典片尾收束手法。",
    "promptText": "Jib Up, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/jib-up.mp4",
        "caption": "摇臂抬升 Jib Up 标准示例",
        "note": "机位拔高告别局部的宏阔收束"
      }
    ]
  },
  {
    "id": "vs-hero-cam",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "英雄仰角跟拍 Hero Cam",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "angle"
    ],
    "tagline": "低位仰拍叠加推近的崇高气场",
    "summary": "低角度机位向上仰起并逼近主体，放大其压迫感。",
    "description": "低机位仰拍本就能赋予人物纪念碑般的体量感，再叠加向前推进的动势，角色的威严与气场瞬间拉满。这正是商业大片塑造核心英雄登场的黄金语汇。",
    "promptText": "Hero Cam, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/hero-cam.mp4",
        "caption": "英雄仰角跟拍 Hero Cam 标准示例",
        "note": "低位仰拍叠加推近的崇高气场"
      }
    ]
  },
  {
    "id": "vs-lazy-susan",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "转盘旋转 Lazy Susan",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "静止镜头前被展演的立体全貌",
    "summary": "主体置身转盘匀速自转，机位则保持纹丝不动。",
    "description": "摄影机在原地静静守候，而底座上的物品或人物匀速旋转展示每一处侧面。干净利落的几何节奏常用于产品精拍、时尚变装或带有陈列感的荒诞调度。",
    "promptText": "Lazy Susan, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/lazy-susan.mp4",
        "caption": "转盘旋转 Lazy Susan 标准示例",
        "note": "静止镜头前被展演的立体全貌"
      }
    ]
  },
  {
    "id": "vs-pedestal-up",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "机位垂直升 Pedestal Up",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "不改俯仰角直上云霄的端庄视角",
    "summary": "机位沿垂直轴线笔直上升，镜头始终保持水平。",
    "description": "不同于俯仰摇镜，机位垂直升高时镜头毫不仰头，视线高度顺着建筑或人群平直爬升。这种克制而精准的机械升降极具建筑感，能保持画面的垂直线条笔直端正。",
    "promptText": "Pedestal Up, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/pedestal-up.mp4",
        "caption": "机位垂直升 Pedestal Up 标准示例",
        "note": "不改俯仰角直上云霄的端庄视角"
      }
    ]
  },
  {
    "id": "vs-pull-out",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "镜头拉出 Pull Out",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "退离局部让反转全貌层层显露",
    "summary": "镜头持续向后退远，原来看似完整的画面不断扩充。",
    "description": "机位不断后退，把观众刚刚笃信的“全部事实”重新放进更庞大的语境里。窗外的荒原、背后的围观者或片场灯架逐一现身，以空间扩展完成叙事反转。",
    "promptText": "Pull Out, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/pull-out.mp4",
        "caption": "镜头拉出 Pull Out 标准示例",
        "note": "退离局部让反转全貌层层显露"
      }
    ]
  },
  {
    "id": "vs-mouth-in",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "口部推进 Mouth In",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "shotSize"
    ],
    "tagline": "直闯张开唇齿潜入幽暗的阈值感",
    "summary": "摄影机直直推进张开的口腔，继而没入深邃黑暗。",
    "description": "镜头毫不避讳地越过唇齿这一生理边界，钻进彻底的黑暗之中，再顺势接向梦境、记忆或潜意识空间。极具视觉侵略性与超现实隐喻色彩。",
    "promptText": "Mouth In, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/mouth-in.mp4",
        "caption": "口部推进 Mouth In 标准示例",
        "note": "直闯张开唇齿潜入幽暗的阈值感"
      }
    ]
  },
  {
    "id": "vs-omnidirectional",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "全向漫游 Omnidirectional",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "angle"
    ],
    "tagline": "毫无画外死角的 360 度全景包围",
    "summary": "镜头同时捕捉四面八方，打破传统单向取景框。",
    "description": "全向采集消除了画框内外的界限，空间中发生的一切都被悉数收入。观众不再受限于导演规定的单一视点，可以自由在球形空间里寻找叙事线索。",
    "promptText": "Omnidirectional, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/omnidirectional.mp4",
        "caption": "全向漫游 Omnidirectional 标准示例",
        "note": "毫无画外死角的 360 度全景包围"
      }
    ]
  },
  {
    "id": "vs-pan-left",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "向左水平摇镜 Pan Left",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "固定机位左扫巡视空间的流动性",
    "summary": "机位原地向左水平转动，将左方新空间纳入视野。",
    "description": "云台带动镜头顺滑左摇，原本贴在左侧边缘的景物陆续穿过画框从右侧退场。这种符合人眼转头习惯的水平扫视，常用于追随横向运动或交代空间关系。",
    "promptText": "Pan Left, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/pan-left.mp4",
        "caption": "向左水平摇镜 Pan Left 标准示例",
        "note": "固定机位左扫巡视空间的流动性"
      }
    ]
  },
  {
    "id": "vs-pedestal-down",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "机位垂直降 Pedestal Down",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "保持水平视线向下沉降的稳重感",
    "summary": "机位沿垂直轴线笔直下降，镜头角度保持水平。",
    "description": "摄影机垂直滑落至较低的视线高度，同时始终避免低头俯拍，确保画面透视横平竖直。非常适合从站立高度平稳切入孩童、动物或桌面物品的平视世界。",
    "promptText": "Pedestal Down, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/pedestal-down.mp4",
        "caption": "机位垂直降 Pedestal Down 标准示例",
        "note": "保持水平视线向下沉降的稳重感"
      }
    ]
  },
  {
    "id": "vs-rapid-zoom-in",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "快速变焦推近 Rapid Zoom In",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "果断变焦捕捉念头闪现的瞬间",
    "summary": "焦段快速收紧锁定主体，但保留可辨识的推进过程。",
    "description": "速度虽快却不如爆焦那般失控，观众能清晰感知到焦段收紧的过程。它像是一个人在人群中突然定睛认出熟人的反应，既有决断力又不至于破坏写实感。",
    "promptText": "Rapid Zoom In, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/rapid-zoom-in.mp4",
        "caption": "快速变焦推近 Rapid Zoom In 标准示例",
        "note": "果断变焦捕捉念头闪现的瞬间"
      }
    ]
  },
  {
    "id": "vs-pan-right",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "向右水平摇镜 Pan Right",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "顺应阅读习惯向右展开未知景象",
    "summary": "机位原地向右水平转动，逐步揭开右侧新画面。",
    "description": "镜头由左向右平稳横摇，契合从左到右的视觉阅读直觉，最适合做空间巡礼或引入新登场的角色。克制的速率能保证观众看清沿途掠过的每一处细节。",
    "promptText": "Pan Right, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/pan-right.mp4",
        "caption": "向右水平摇镜 Pan Right 标准示例",
        "note": "顺应阅读习惯向右展开未知景象"
      }
    ]
  },
  {
    "id": "vs-push-in",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "镜头推进 Push In",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "摒除杂念向核心步步逼近的聚焦",
    "summary": "摄影机稳步前移，画面边界向主体不断收窄。",
    "description": "推进是最经典也最有效的强调手法：场景里无需发生任何剧变，仅仅是画框一点点收紧，就能把人物隐忍的微表情或某个关键物件推向戏剧高潮。",
    "promptText": "Push In, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/push-in.mp4",
        "caption": "镜头推进 Push In 标准示例",
        "note": "摒除杂念向核心步步逼近的聚焦"
      }
    ]
  },
  {
    "id": "vs-road-rush",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "贴地疾驰 Road Rush",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "angle"
    ],
    "tagline": "距地面数寸狂飙带来的原始压迫",
    "summary": "超低机位紧贴路面高速前冲，放大路面纹理流速。",
    "description": "把镜头压到离柏油路仅几厘米的高度，哪怕是寻常车速也会在视觉上化作惊心动魄的贴地飞行。沥青颗粒与标线在下方化作残影，瞬间点燃肾上腺素。",
    "promptText": "Road Rush, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/road-rush.mp4",
        "caption": "贴地疾驰 Road Rush 标准示例",
        "note": "距地面数寸狂飙带来的原始压迫"
      }
    ]
  },
  {
    "id": "vs-rapid-zoom-out",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "快速变焦拉远 Rapid Zoom Out",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "迅速撤离特写暴露处境的反差感",
    "summary": "焦段快速放宽，在短时间内抛给观众完整背景。",
    "description": "镜头迅疾拉开，让观众来不及预设情绪便一头撞进大环境里。常用于打破前几秒的紧张错觉，或者利落地交代角色身处的荒诞与窘迫境地。",
    "promptText": "Rapid Zoom Out, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/rapid-zoom-out.mp4",
        "caption": "快速变焦拉远 Rapid Zoom Out 标准示例",
        "note": "迅速撤离特写暴露处境的反差感"
      }
    ]
  },
  {
    "id": "vs-through-object-in",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "穿物进入 Through Object In",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "vfx"
    ],
    "tagline": "无视物理阻隔直穿障碍的魔幻运镜",
    "summary": "摄影机穿透墙壁、玻璃或钥匙孔进入封闭空间。",
    "description": "原本应当挡住视线的玻璃窗、墙体或锁孔被镜头毫无阻碍地一穿而过，仿佛摄影机失去了实体。这种突破物理法则的运镜能瞬间赋予影像超现实的窥视欲。",
    "promptText": "Through Object In, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/through-object-in.mp4",
        "caption": "穿物进入 Through Object In 标准示例",
        "note": "无视物理阻隔直穿障碍的魔幻运镜"
      }
    ]
  },
  {
    "id": "vs-tilt-down",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "向下俯仰摇镜 Tilt Down",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "视线低垂揭露弱势或隐藏细节",
    "summary": "机位原地向下俯摇，视线由高处扫向地面。",
    "description": "镜头顺着垂直方向低头俯视，常用来从宏阔的天际、人物面孔一路落到地上的脚印、凶器或蜷缩的身影，天生带有收敛、失落或审视的叙事意味。",
    "promptText": "Tilt Down, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/tilt-down.mp4",
        "caption": "向下俯仰摇镜 Tilt Down 标准示例",
        "note": "视线低垂揭露弱势或隐藏细节"
      }
    ]
  },
  {
    "id": "vs-through-object-out",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "穿物离开 Through Object Out",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "vfx"
    ],
    "tagline": "穿越实体退场把秘密封存其后",
    "summary": "摄影机向后穿透实体障碍离开，将原场景封在画后。",
    "description": "镜头穿透玻璃、门板或画框退至外部空间，刚刚发生过的一切被冰冷的物理屏障彻底关在里面。这种抽离既酷炫，又常带出“局外人”般的冷漠与宿命感。",
    "promptText": "Through Object Out, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/through-object-out.mp4",
        "caption": "穿物离开 Through Object Out 标准示例",
        "note": "穿越实体退场把秘密封存其后"
      }
    ]
  },
  {
    "id": "vs-wandering",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "漫游漂移 Wandering",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "无明确目的地的游移窥探视线",
    "summary": "摄影机在空间中漫无目的地轻缓漂移游走。",
    "description": "运镜不追随特定人物，也不急于锁定目标，就像一个心事重重的人在屋子里随意打量。这种略带迷惘和孤魂般的游离感，极其擅长烘托疏离或梦境氛围。",
    "promptText": "Wandering, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/wandering.mp4",
        "caption": "漫游漂移 Wandering 标准示例",
        "note": "无明确目的地的游移窥探视线"
      }
    ]
  },
  {
    "id": "vs-yoyo-zoom",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "往复推拉变焦 Yoyo Zoom",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "lens"
    ],
    "tagline": "反复推拉不休的焦躁狂乱节拍",
    "summary": "镜头焦段毫不歇息地反复推近拉远、来回拉扯。",
    "description": "画框在长焦与广角间永不落地地高频往复，观众的视线被死死攥住晃动。极度躁动与失衡的节奏，常用于表现精神崩溃、电音派对或亢奋的街头潮流风格。",
    "promptText": "Yoyo Zoom, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/yoyo-zoom.mp4",
        "caption": "往复推拉变焦 Yoyo Zoom 标准示例",
        "note": "反复推拉不休的焦躁狂乱节拍"
      }
    ]
  },
  {
    "id": "vs-super-dolly-out",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "超长轨道急拉 Super Dolly Out",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "长距极速后撤带来的尺度突变",
    "summary": "摄影机极速向后狂撤很长距离，瞬间改写画面尺度。",
    "description": "机位像被弹射般极速向后拉出数十米，几秒前还是紧贴面部的特写，转眼已缩小成整栋大楼或人群中的微尘。剧烈的比例反差自带强烈的史诗与戏剧张力。",
    "promptText": "Super Dolly Out, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/super-dolly-out.mp4",
        "caption": "超长轨道急拉 Super Dolly Out 标准示例",
        "note": "长距极速后撤带来的尺度突变"
      }
    ]
  },
  {
    "id": "vs-super-dolly-in",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "超长轨道急推 Super Dolly In",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "横跨空间直扑目标的强势宣言",
    "summary": "摄影机高速向前长距离狂飙推进，直刺画面核心。",
    "description": "远距离、高速度的直线前冲毫不掩饰摄影机的存在感，像一支离弦之箭穿越人群与走廊精准咬住目标。这种张扬的运动充满能量，常见于动作开场或高光聚焦。",
    "promptText": "Super Dolly In, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/super-dolly-in.mp4",
        "caption": "超长轨道急推 Super Dolly In 标准示例",
        "note": "横跨空间直扑目标的强势宣言"
      }
    ]
  },
  {
    "id": "vs-tilt-up",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "向上仰望摇镜 Tilt Up",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "视线逐级攀升塑造高耸与敬畏感",
    "summary": "机位原地向上仰摇，视线从地面一路攀升至高空。",
    "description": "镜头从脚下起步缓缓仰望，迫使观众的目光跟着逐寸抬高，最终仰视伫立在上方的主体或穹顶。这种自下而上的揭示天然带有崇敬、压迫或希望升腾的意味。",
    "promptText": "Tilt Up, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/tilt-up.mp4",
        "caption": "向上仰望摇镜 Tilt Up 标准示例",
        "note": "视线逐级攀升塑造高耸与敬畏感"
      }
    ]
  },
  {
    "id": "vs-slow-zoom-in",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "缓慢变焦推近 Slow Zoom In",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "润物无声却压迫感递增的慢推",
    "summary": "焦段以极慢速率悄悄收窄，在不知不觉中聚拢压力。",
    "description": "镜头收紧得极其克制，甚至在起初几秒难以察觉，但空气中的窒息感与聚焦度却在悄悄攀升。库布里克式慢变焦最擅长在波澜不惊的对峙中积蓄心理张力。",
    "promptText": "Slow Zoom In, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/slow-zoom-in.mp4",
        "caption": "缓慢变焦推近 Slow Zoom In 标准示例",
        "note": "润物无声却压迫感递增的慢推"
      }
    ]
  },
  {
    "id": "vs-whip-tilt",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "急甩俯仰 Whip Tilt",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement",
      "editing"
    ],
    "tagline": "垂直极速甩镜拉出动感模糊残影",
    "summary": "机位在垂直方向猛然甩动，将画面拉扯成纵向残影。",
    "description": "垂直方向的转动快到超越人眼分辨极限，世界瞬间化作上下糊开的动态条纹，紧接着猛然刹停在天台或地底。这是一种极具爆发力的时空连接或视角急转手法。",
    "promptText": "Whip Tilt, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/whip-tilt.mp4",
        "caption": "急甩俯仰 Whip Tilt 标准示例",
        "note": "垂直极速甩镜拉出动感模糊残影"
      }
    ]
  },
  {
    "id": "vs-slow-zoom-out",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "缓慢变焦拉远 Slow Zoom Out",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "静悄悄退让给孤独与宏大背景",
    "summary": "焦段极慢地悄悄放宽，让环境毫无声息地浮现。",
    "description": "画面边缘一点点安静退让，原本占据一切的细节逐渐被冷清的房间或广袤天地稀释。不张扬的抽离感自带某种苍凉、宿命或抽身旁观的冷静回味。",
    "promptText": "Slow Zoom Out, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/slow-zoom-out.mp4",
        "caption": "缓慢变焦拉远 Slow Zoom Out 标准示例",
        "note": "静悄悄退让给孤独与宏大背景"
      }
    ]
  },
  {
    "id": "vs-wiggle",
    "tier": "basic",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "轻微晃动 Wiggle",
    "vsSubcat": "camera-movement",
    "dimensions": [
      "movement"
    ],
    "tagline": "细碎无序微颤泄露紧张与焦躁",
    "summary": "画框以细小且不规则的幅度持续轻微抖动。",
    "description": "不同于手持奔跑的大幅颠簸，这种细碎、无规律的颤动像屏住呼吸时手指的微抖。它无法构成动作节奏，却能精准传递角色内心的不安、神经质或暗流涌动。",
    "promptText": "Wiggle, camera movement technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/wiggle.mp4",
        "caption": "轻微晃动 Wiggle 标准示例",
        "note": "细碎无序微颤泄露紧张与焦躁"
      }
    ]
  },
  {
    "id": "vs-palette",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "限定色板 Palette",
    "vsSubcat": "colour-grading",
    "dimensions": [
      "color"
    ],
    "tagline": "两三组主题色构建严密视觉秩序",
    "summary": "全片画面严格限制在少数几组重复出现的色彩内。",
    "description": "主动舍弃杂色，仅让两三种主导色彩反复呼应，色彩便超越装饰成了叙事符号。高度统一的色调不仅赋予影像辨识度，还能隐秘地统摄情感基调。",
    "promptText": "Palette, colour grading technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/palette.jpg",
        "caption": "限定色板 Palette 标准示例",
        "note": "两三组主题色构建严密视觉秩序"
      }
    ]
  },
  {
    "id": "vs-figure-ground",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "构图",
    "label": "图底分离 Figure Ground",
    "vsSubcat": "composition",
    "dimensions": [
      "composition",
      "lighting"
    ],
    "tagline": "靠光影明暗把主体从背景剥离",
    "summary": "主体与后方背景形成清晰区隔，一眼即可准确辨识。",
    "description": "如果主体与环境黏连在一起，视线便会迷失在杂乱中。利用明暗反差、色彩冷暖或浅景深虚化将“图”从“底”中干净剥离，是一切稳健构图的基石。",
    "promptText": "Figure Ground, composition technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/figure-ground.jpg",
        "caption": "图底分离 Figure Ground 标准示例",
        "note": "靠光影明暗把主体从背景剥离"
      }
    ]
  },
  {
    "id": "vs-vintage",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "复古怀旧调 Vintage",
    "vsSubcat": "colour-grading",
    "dimensions": [
      "color"
    ],
    "tagline": "模拟胶片染料老化的温润色偏",
    "summary": "色彩呈现出仿佛陈年胶片老化褪色后的独特影调。",
    "description": "老胶片上的化学染料会以不同速率衰退，因此泛旧影像绝非单纯降低饱和度，而是伴随暗部发青、高光泛暖与颗粒柔化。这种质感天生自带记忆滤镜与时间重量。",
    "promptText": "Vintage, colour grading technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/vintage.jpg",
        "caption": "复古怀旧调 Vintage 标准示例",
        "note": "模拟胶片染料老化的温润色偏"
      }
    ]
  },
  {
    "id": "vs-windows",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "窗格构图 Windows",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "借玻璃与框格区隔内外的窥视感",
    "summary": "利用窗户将主体框住，同时隔开室内与室外空间。",
    "description": "窗框不仅构成天然的画中画，玻璃本身的反光与隔断更将观众置于“窗外旁观者”的位置。这种物理区隔常带来孤寂、被困或悄然窥探的心理距离。",
    "promptText": "Windows, composition technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/windows.jpg",
        "caption": "窗格构图 Windows 标准示例",
        "note": "借玻璃与框格区隔内外的窥视感"
      }
    ]
  },
  {
    "id": "vs-void",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "虚空留白 Void",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "大面积暗部或留白承载无形压迫",
    "summary": "大片空无一物的暗区或留白占据画面并产生意义。",
    "description": "当漆黑的门洞、广袤的夜空或空荡墙面占据半数以上画框时，“空”本身就成了一个极具存在感的角色。它把想象力逼向暗处，赋予画面深沉的余韵或潜藏的威胁。",
    "promptText": "Void, composition technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/void.jpg",
        "caption": "虚空留白 Void 标准示例",
        "note": "大面积暗部或留白承载无形压迫"
      }
    ]
  },
  {
    "id": "vs-centered-composition",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "居中构图 Centered Composition",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "绝对中轴带来的庄重对称与凝视",
    "summary": "主体稳居画框正中，所有视觉元素围绕中轴排布。",
    "description": "正中是画框内最稳固、毫无偏斜的位置，一切失衡或逃逸感都被秩序感消解。韦斯·安德森与库布里克式居中构图能立刻建立仪式感、宿命感或直面镜头的对峙张力。",
    "promptText": "Centered Composition, composition technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/centered-composition.jpg",
        "caption": "居中构图 Centered Composition 标准示例",
        "note": "绝对中轴带来的庄重对称与凝视"
      }
    ]
  },
  {
    "id": "vs-screen-in-screen",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "构图",
    "label": "屏中屏 Screen In Screen",
    "vsSubcat": "composition",
    "dimensions": [
      "composition",
      "editing"
    ],
    "tagline": "画内屏幕叠加双重视角与时空",
    "summary": "实景画面内的显示器同时播放着另一重独立影像。",
    "description": "监视器、手机或电视屏幕在场景内嵌套出第二块画布，令单帧同时承载两处时空或正反两面信息。观众不得不在实景与屏幕影像间反复比对，极易制造监视感或讽刺反差。",
    "promptText": "Screen In Screen, composition technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/screen-in-screen.jpg",
        "caption": "屏中屏 Screen In Screen 标准示例",
        "note": "画内屏幕叠加双重视角与时空"
      }
    ]
  },
  {
    "id": "vs-contrast-composition",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "对比构图 Contrast Composition",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "对立元素同框碰撞出叙事火花",
    "summary": "两组截然对立的事物同处一帧，彼此互相定义反衬。",
    "description": "新与旧、巨硕与渺小、奢华与破败并置在同一画框之内，无需台词解说，冲突便在视觉比对中自行引爆。对立面越鲜明，双方各自的特征就越显锐利。",
    "promptText": "Contrast Composition, composition technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/contrast-composition.jpg",
        "caption": "对比构图 Contrast Composition 标准示例",
        "note": "对立元素同框碰撞出叙事火花"
      }
    ]
  },
  {
    "id": "vs-repetition-pattern",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "重复韵律图案 Repetition Pattern",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "单一元素阵列排布化形为节奏",
    "summary": "同一元素在画框内不断重复，直至构成主导结构。",
    "description": "当人影、立柱或窗格反复排列铺满视野，人眼便不再逐个清点，转而直接读取密集的几何节奏。一旦秩序在阵列某处被打破，那个异类瞬间便成了绝对焦点。",
    "promptText": "Repetition Pattern, composition technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/repetition-pattern.jpg",
        "caption": "重复韵律图案 Repetition Pattern 标准示例",
        "note": "单一元素阵列排布化形为节奏"
      }
    ]
  },
  {
    "id": "vs-look-space",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "视线空间 Look Space",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "顺着人物目光留白制造画外悬念",
    "summary": "在主体朝向或目光落点前方预留出充分画框空间。",
    "description": "人物望向画外时，视线前方留出的空隙会像无形射线般牵引观众的好奇心。留白充足则呼吸顺畅、充满期待；若故意剥夺视线空间，则会立刻制造逼仄与压抑。",
    "promptText": "Look Space, composition technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/look-space.jpg",
        "caption": "视线空间 Look Space 标准示例",
        "note": "顺着人物目光留白制造画外悬念"
      }
    ]
  },
  {
    "id": "vs-architexture",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "建筑肌理构图 Architexture",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "摒弃空间感将建筑拍成抽象几何",
    "summary": "逼近拍摄建筑立面，使其化作纯粹线条与纹理图案。",
    "description": "贴近并拉平拍摄混凝土立面、金属百叶或砖石网格后，建筑不再是一个可供栖居的“场所”，而沦为冷峻的几何肌理。这种抽象化构图擅长凸显现代都市的冷漠与秩序。",
    "promptText": "Architexture, composition technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/architexture.jpg",
        "caption": "建筑肌理构图 Architexture 标准示例",
        "note": "摒弃空间感将建筑拍成抽象几何"
      }
    ]
  },
  {
    "id": "vs-visual-weight",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "构图",
    "label": "视觉重心 Visual Weight",
    "vsSubcat": "composition",
    "dimensions": [
      "composition"
    ],
    "tagline": "光色体量强力牵引眼球的落点",
    "summary": "画面某一局部比其余部分更强力地吸住观众目光。",
    "description": "一抹高饱和亮色、一束强光或人脸都天然拥有更高的“视觉重量”。懂得调配画框内重心的平衡或刻意倾斜，就能不动声色地指挥观众先看哪里、再看哪里。",
    "promptText": "Visual Weight, composition technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/visual-weight.jpg",
        "caption": "视觉重心 Visual Weight 标准示例",
        "note": "光色体量强力牵引眼球的落点"
      }
    ]
  },
  {
    "id": "vs-axial-cut",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "轴线跳切 Axial Cut",
    "vsSubcat": "cuts-and-transitions",
    "dimensions": [
      "editing"
    ],
    "tagline": "沿光轴直进直出的阶梯式景别跳",
    "summary": "沿同一光轴方向直接切至更近或更远的同构图景别。",
    "description": "摄影机不改角度，只沿着视线轴线在远、中、近景间一步步阶梯跳跃。它既能瞬间拔高聚焦强度，又保留了一丝刻意机械的惊悚或荒诞节奏。",
    "promptText": "Axial Cut, cuts and transitions technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/axial-cut.mp4",
        "caption": "轴线跳切 Axial Cut 标准示例",
        "note": "沿光轴直进直出的阶梯式景别跳"
      }
    ]
  },
  {
    "id": "vs-crash-cut",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "冲撞硬切 Crash Cut",
    "vsSubcat": "cuts-and-transitions",
    "dimensions": [
      "editing"
    ],
    "tagline": "零缓冲瞬间撞入下一画面的锋利",
    "summary": "在毫无铺垫与余韵的情况下生硬切入下一镜头。",
    "description": "切点前后既不留停顿气口，也不做声画过渡，上一个动作尚未收尾，下一幕已迎面撞上。这种不留情面的剪辑节奏极富侵略性与现代感，能瞬间击碎观影惯性。",
    "promptText": "Crash Cut, cuts and transitions technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/crash-cut.mp4",
        "caption": "冲撞硬切 Crash Cut 标准示例",
        "note": "零缓冲瞬间撞入下一画面的锋利"
      }
    ]
  },
  {
    "id": "vs-fade",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "淡入淡出 Fade",
    "vsSubcat": "cuts-and-transitions",
    "dimensions": [
      "editing"
    ],
    "tagline": "纯色起落划出叙事章节的呼吸感",
    "summary": "画面从纯黑或纯白中缓缓浮现，或逐渐沉入纯色。",
    "description": "不同于叠化让两幅画面纠缠共存，淡入淡出要求上一幕彻底隐没于黑场，下一幕才从零开启。这种短暂的视觉空白宛如书页合拢又翻开，是确立大段落感的最庄重标点。",
    "promptText": "Fade, cuts and transitions technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/fade.mp4",
        "caption": "淡入淡出 Fade 标准示例",
        "note": "纯色起落划出叙事章节的呼吸感"
      }
    ]
  },
  {
    "id": "vs-invisible-cut",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "隐形无缝剪辑 Invisible Cut",
    "vsSubcat": "cuts-and-transitions",
    "dimensions": [
      "editing",
      "movement"
    ],
    "tagline": "借遮挡甩镜藏起剪辑点伪装一镜",
    "summary": "将剪辑点暗藏在遮挡物、甩镜或暗区中营造连续错觉。",
    "description": "当路人身影、门框或极速甩镜填满画框的零点几秒里，两段实拍素材悄然接轨。它骗过观众的眼睛，令复杂转场或补拍无缝融合进看似不间断的长镜头体验。",
    "promptText": "Invisible Cut, cuts and transitions technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/invisible-cut.mp4",
        "caption": "隐形无缝剪辑 Invisible Cut 标准示例",
        "note": "借遮挡甩镜藏起剪辑点伪装一镜"
      }
    ]
  },
  {
    "id": "vs-cross-cut",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "交叉剪辑 Cross Cut",
    "vsSubcat": "cuts-and-transitions",
    "dimensions": [
      "editing"
    ],
    "tagline": "双线交替紧逼推高最后营救张力",
    "summary": "在同时发生的两处空间之间来回切换推进叙事。",
    "description": "把同一时刻不同地点的行动交织剪进同一条时间线，随着危险逼近，切换频率往往越剪越快。观众在两头牵挂中被不断加速的剪辑推向肾上腺素飙升的顶点。",
    "promptText": "Cross Cut, cuts and transitions technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/cross-cut.mp4",
        "caption": "交叉剪辑 Cross Cut 标准示例",
        "note": "双线交替紧逼推高最后营救张力"
      }
    ]
  },
  {
    "id": "vs-fragments",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "碎片蒙太奇 Fragments",
    "vsSubcat": "cuts-and-transitions",
    "dimensions": [
      "editing"
    ],
    "tagline": "打乱时空拼凑意识流记忆质感",
    "summary": "将不完整的短碎片段打乱顺序高频拼贴呈现。",
    "description": "放弃完整交代前因后果，只抛出一闪而逝的眼神、手势或声响碎片。观众必须自己去拼凑潜藏的真相，非常适合表现创伤闪回、梦境呓语或躁动的感官记忆。",
    "promptText": "Fragments, cuts and transitions technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/fragments.mp4",
        "caption": "碎片蒙太奇 Fragments 标准示例",
        "note": "打乱时空拼凑意识流记忆质感"
      }
    ]
  },
  {
    "id": "vs-flash-cut",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "闪白快切 Flash Cut",
    "vsSubcat": "cuts-and-transitions",
    "dimensions": [
      "editing"
    ],
    "tagline": "仅存一两帧的潜意识闪念冲击",
    "summary": "极短的几帧异质画面一闪而过，几乎来不及看清。",
    "description": "仅持续一到三帧的画面在视网膜上瞬间炸亮又消失，理智尚未命名，潜意识已被刺痛。常用来外化一闪而过的噩梦、凶兆、灵光乍现或大脑受创的瞬间。",
    "promptText": "Flash Cut, cuts and transitions technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/flash-cut.mp4",
        "caption": "闪白快切 Flash Cut 标准示例",
        "note": "仅存一两帧的潜意识闪念冲击"
      }
    ]
  },
  {
    "id": "vs-jump-cut",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "跳切 Jump Cut",
    "vsSubcat": "cuts-and-transitions",
    "dimensions": [
      "editing"
    ],
    "tagline": "同机位抽帧跳跃带来的反叛节奏",
    "summary": "在同一镜头内抽掉中间时间段，留下明显的跳动接缝。",
    "description": "打破好莱坞追求“无缝隐形”的铁律，刻意把同角度镜头的中间段落剪去，让人物位置突兀跳跃。它既能极度压缩枯燥耗时，也自带新浪潮般的反叛锐气与焦灼感。",
    "promptText": "Jump Cut, cuts and transitions technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/jump-cut.mp4",
        "caption": "跳切 Jump Cut 标准示例",
        "note": "同机位抽帧跳跃带来的反叛节奏"
      }
    ]
  },
  {
    "id": "vs-dissolve",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "叠化转场 Dissolve",
    "vsSubcat": "cuts-and-transitions",
    "dimensions": [
      "editing"
    ],
    "tagline": "前后影像交融重叠出时间流逝感",
    "summary": "前一画面渐隐同时后一画面渐显，中途短暂停留重叠。",
    "description": "两段时空在半透明的过渡中短兵相接、彼此渗透，仿佛记忆还在原地徘徊而新事物已经生长。比硬切更显绵柔，是表达岁月流转、思绪游离或因果暗合的经典语法。",
    "promptText": "Dissolve, cuts and transitions technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/dissolve.mp4",
        "caption": "叠化转场 Dissolve 标准示例",
        "note": "前后影像交融重叠出时间流逝感"
      }
    ]
  },
  {
    "id": "vs-iris",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "圆光圈转场 Iris",
    "vsSubcat": "cuts-and-transitions",
    "dimensions": [
      "editing"
    ],
    "tagline": "复古光圈开合聚焦的默片童话感",
    "summary": "黑色圆形光圈向中心收缩聚焦，或从一点向外敞开画面。",
    "description": "圆圈缓缓收拢把其他事物全部吞入黑暗，最终仅留下一个人或一双眼睛；或者反之从黑暗中小孔开启新世界。极具默片时代与复古动画的戏谑感与童话仪式感。",
    "promptText": "Iris, cuts and transitions technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/iris.mp4",
        "caption": "圆光圈转场 Iris 标准示例",
        "note": "复古光圈开合聚焦的默片童话感"
      }
    ]
  },
  {
    "id": "vs-graphic-match",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "图形匹配转场 Graphic Match",
    "vsSubcat": "cuts-and-transitions",
    "dimensions": [
      "editing"
    ],
    "tagline": "跨时空借同一几何形状无缝衔接",
    "summary": "前后两镜头在同一位置拥有相似造型，实现顺滑转场。",
    "description": "旋转的咖啡漩涡切向星云，或是抛向空中的骨头化作宇宙飞船——相似的几何轮廓与构图锚点让跨越万年的剪辑显得天衣无缝，产生强烈的诗意隐喻。",
    "promptText": "Graphic Match, cuts and transitions technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/graphic-match.mp4",
        "caption": "图形匹配转场 Graphic Match 标准示例",
        "note": "跨时空借同一几何形状无缝衔接"
      }
    ]
  },
  {
    "id": "vs-l-cut-visual",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "视觉 L 切 L Cut Visual",
    "vsSubcat": "cuts-and-transitions",
    "dimensions": [
      "editing"
    ],
    "tagline": "声画错位交叠出绵长叙事流动性",
    "summary": "画面与声音不在同一瞬间切换，令声轨跨越切点延续。",
    "description": "当画面已切到下一个场景，上一场的人物对话或环境声仍在耳畔延续（或声音提前闯入下一帧）。声画错位柔化了剪辑的机械边界，让对话和转场像流水般自然交融。",
    "promptText": "L Cut Visual, cuts and transitions technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/l-cut-visual.mp4",
        "caption": "视觉 L 切 L Cut Visual 标准示例",
        "note": "声画错位交叠出绵长叙事流动性"
      }
    ]
  },
  {
    "id": "vs-match-action",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "动作匹配剪辑 Match Action",
    "vsSubcat": "cuts-and-transitions",
    "dimensions": [
      "editing"
    ],
    "tagline": "用连贯动作势能掩盖机位大幅跳变",
    "summary": "一个动作在前一镜头发起并在下一镜头顺畅接续完成。",
    "description": "推门、转身或挥拳的动作在切点处精确咬合，观众全部注意力都被动势顺畅带过，几乎察觉不到景别与角度的切换。它是现代影视叙事隐形剪辑的第一法则。",
    "promptText": "Match Action, cuts and transitions technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/match-action.mp4",
        "caption": "动作匹配剪辑 Match Action 标准示例",
        "note": "用连贯动作势能掩盖机位大幅跳变"
      }
    ]
  },
  {
    "id": "vs-match-cut",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "匹配剪辑 Match Cut",
    "vsSubcat": "cuts-and-transitions",
    "dimensions": [
      "editing"
    ],
    "tagline": "跨场靠视听共性打通诗意联想",
    "summary": "凭借构图、动作或意象相似性将两段不同镜头直接相连。",
    "description": "两段毫不相干的时空因某种形状、色彩或动作轨迹的高度契合而被硬生生钉在一起。这种剪辑不只是为了丝滑衔接，更是用视觉修辞在观众脑中点亮隐喻。",
    "promptText": "Match Cut, cuts and transitions technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/match-cut.mp4",
        "caption": "匹配剪辑 Match Cut 标准示例",
        "note": "跨场靠视听共性打通诗意联想"
      }
    ]
  },
  {
    "id": "vs-match-motion",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "动势匹配 Match Motion",
    "vsSubcat": "cuts-and-transitions",
    "dimensions": [
      "editing"
    ],
    "tagline": "同向同速运动实现不同物体的交棒",
    "summary": "前一镜头的运动轨迹无缝交接给下一镜头的不同运动。",
    "description": "向右疾驰的列车切为向右划过的纸飞机，只要方向与速度矢量完全契合，动势就会像接力棒一样平稳交接。极富动感且毫无生硬感，常见于高燃混剪与品牌大片。",
    "promptText": "Match Motion, cuts and transitions technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/match-motion.mp4",
        "caption": "动势匹配 Match Motion 标准示例",
        "note": "同向同速运动实现不同物体的交棒"
      }
    ]
  },
  {
    "id": "vs-match-split",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "匹配分屏 Match Split",
    "vsSubcat": "cuts-and-transitions",
    "dimensions": [
      "editing",
      "composition"
    ],
    "tagline": "左右拼合异景却严丝合缝成一图",
    "summary": "源自不同镜头的两半画面在中缝处严密拼接成完整构图。",
    "description": "左半边是清晨的厨房，右半边是深夜的办公室，但两者的桌沿或人物侧影在中线上精准对齐。这种拼贴魔术一眼就能讲清跨时空对照、平行生活或分裂心境。",
    "promptText": "Match Split, cuts and transitions technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/match-split.mp4",
        "caption": "匹配分屏 Match Split 标准示例",
        "note": "左右拼合异景却严丝合缝成一图"
      }
    ]
  },
  {
    "id": "vs-set-transition",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "实景转场 Set Transition",
    "vsSubcat": "cuts-and-transitions",
    "dimensions": [
      "editing",
      "movement",
      "vfx"
    ],
    "tagline": "机位不停而置景在镜头前实时蜕变",
    "summary": "摄影机持续运动，周围布景在无需剪辑的情况下变换。",
    "description": "摄影机一路走过，墙体滑开、灯光骤变、道具暗度陈仓，房间在毫无剪辑的前提下悄然变成另一处场景。实拍机关与精确调度造就的剧场魔术感极度迷人。",
    "promptText": "Set Transition, cuts and transitions technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/set-transition.mp4",
        "caption": "实景转场 Set Transition 标准示例",
        "note": "机位不停而置景在镜头前实时蜕变"
      }
    ]
  },
  {
    "id": "vs-quick-cuts",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "高速快剪 Quick Cuts",
    "vsSubcat": "cuts-and-transitions",
    "dimensions": [
      "editing"
    ],
    "tagline": "超越眼脑反应速度的密集轰炸感",
    "summary": "短促镜头接连密集袭来，丝毫不给观众喘息与沉淀余地。",
    "description": "每个镜头短到人眼刚来得及抓到轮廓便已切换，一连串密集轰炸不断推高感官过载与紧迫感。常用于动作高潮、药物幻觉、备战集结或节奏紧凑的现代宣传片。",
    "promptText": "Quick Cuts, cuts and transitions technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/quick-cuts.mp4",
        "caption": "高速快剪 Quick Cuts 标准示例",
        "note": "超越眼脑反应速度的密集轰炸感"
      }
    ]
  },
  {
    "id": "vs-transitions",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "创意转场 Transitions",
    "vsSubcat": "cuts-and-transitions",
    "dimensions": [
      "editing"
    ],
    "tagline": "赋予切点形状与态度的转场总称",
    "summary": "以有形运动或视觉技巧将两段镜头有机过渡衔接。",
    "description": "转场不是简单的画面拼接，而是有意识地设计上一幕如何离场、下一幕如何登场。无论是叠化、划像还是物理遮挡，优秀的转场都在悄悄定调叙事的节奏与气质。",
    "promptText": "Transitions, cuts and transitions technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/transitions.mp4",
        "caption": "创意转场 Transitions 标准示例",
        "note": "赋予切点形状与态度的转场总称"
      }
    ]
  },
  {
    "id": "vs-wipe",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "划像转场 Wipe",
    "vsSubcat": "cuts-and-transitions",
    "dimensions": [
      "editing"
    ],
    "tagline": "硬边横扫抹去旧景推入新篇章",
    "summary": "一条清晰的边界横扫过画框，将旧画面推出并带入新图。",
    "description": "一条几何硬边如雨刷般掠过银幕，直接把旧场景推走。它不掩饰人工雕琢的痕迹，反而带着几分连环画、星战式史诗或复古电视的明快利落与趣味。",
    "promptText": "Wipe, cuts and transitions technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/wipe.mp4",
        "caption": "划像转场 Wipe 标准示例",
        "note": "硬边横扫抹去旧景推入新篇章"
      }
    ]
  },
  {
    "id": "vs-smash-cut",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "强反差硬切 Smash Cut",
    "vsSubcat": "cuts-and-transitions",
    "dimensions": [
      "editing"
    ],
    "tagline": "声画极端反差撞出的戏剧冷幽默",
    "summary": "在氛围或声量极端对立的两组镜头间猛然硬切衔接。",
    "description": "前脚还是静谧无声的睡颜或“绝不会发生”，下一帧直接砸进震耳欲聋的爆炸或狼狈现场。极致反差造成的心理落差是制造惊吓或冷面喜剧最犀利的手术刀。",
    "promptText": "Smash Cut, cuts and transitions technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/smash-cut.mp4",
        "caption": "强反差硬切 Smash Cut 标准示例",
        "note": "声画极端反差撞出的戏剧冷幽默"
      }
    ]
  },
  {
    "id": "vs-montage",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "蒙太奇 Montage",
    "vsSubcat": "cuts-and-transitions",
    "dimensions": [
      "editing"
    ],
    "tagline": "短镜压缩数月光阴的节奏交响",
    "summary": "一连串短镜头高密度拼组，将漫长过程浓缩进数秒。",
    "description": "特训、成长、造物或感情升温被拆解成若干标志性瞬间，伴随音乐节拍接连闪回。蒙太奇把原本冗长的线性时间折叠提纯，让变化在短时间内爆发巨大感染力。",
    "promptText": "Montage, cuts and transitions technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/montage.mp4",
        "caption": "蒙太奇 Montage 标准示例",
        "note": "短镜压缩数月光阴的节奏交响"
      }
    ]
  },
  {
    "id": "vs-blockbuster-gloss",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "好莱坞商业光泽 Blockbuster Gloss",
    "vsSubcat": "genre-looks",
    "dimensions": [
      "lighting",
      "color"
    ],
    "tagline": "高预算工业精修的无瑕商业大片感",
    "summary": "全片用光考究、调色饱和精致，每寸材质皆具大片光泽。",
    "description": "从皮肤高光到背景烟雾都经过精密的影视工业打磨，对比饱满、青橙分离或通透锐利，几乎抹去了现实中的粗粝与混乱。它传递出扑面而来的高制作规格与商业统治力。",
    "promptText": "Blockbuster Gloss, genre looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/blockbuster-gloss.jpg",
        "caption": "好莱坞商业光泽 Blockbuster Gloss 标准示例",
        "note": "高预算工业精修的无瑕商业大片感"
      }
    ]
  },
  {
    "id": "vs-animation",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "动画质感 Animation",
    "vsSubcat": "genre-looks",
    "dimensions": [
      "artStyle",
      "color"
    ],
    "tagline": "摆脱物理摄影束缚的纯手绘造梦",
    "summary": "画面完全由绘制或动画生成，而非实景摄影机拍摄。",
    "description": "既然不依赖真实光学镜头，重力、材质与透视法则便可被随意重写。线条与色块保有一致的艺术风格，能在天马行空的想象力里构筑现实无法拍出的奇幻世界。",
    "promptText": "Animation, genre looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/animation.jpg",
        "caption": "动画质感 Animation 标准示例",
        "note": "摆脱物理摄影束缚的纯手绘造梦"
      }
    ]
  },
  {
    "id": "vs-arthouse",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "构图",
    "label": "艺术院线影调 Arthouse",
    "vsSubcat": "genre-looks",
    "dimensions": [
      "composition",
      "color",
      "lighting"
    ],
    "tagline": "超长留白与克制色彩下的深邃余韵",
    "summary": "镜头凝视时间极长，色彩克制，留给观众自行咀嚼留白。",
    "description": "拒绝商业快节奏投喂，当普通剪辑早已切走时，艺术片机位依然静静凝视人物与风吹窗帘。克制的色调与充裕的停顿把解读权交还观众，逼出生活底层的微妙诗意。",
    "promptText": "Arthouse, genre looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/arthouse.jpg",
        "caption": "艺术院线影调 Arthouse 标准示例",
        "note": "超长留白与克制色彩下的深邃余韵"
      }
    ]
  },
  {
    "id": "vs-french-new-wave",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "法国新浪潮 French New Wave",
    "vsSubcat": "genre-looks",
    "dimensions": [
      "movement",
      "editing",
      "color"
    ],
    "tagline": "打破第四面墙的街头自由与锋芒",
    "summary": "采用自然光街头抓拍、不避讳跳切与直视镜头的随意笔法。",
    "description": "把笨重摄影机扛上巴黎街头，任由跳切露出接缝、角色突然看向镜头微笑，坦然承认“这就是一部电影”。这种不守规矩的灵动与青春叛逆至今仍充满生机。",
    "promptText": "French New Wave, genre looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/french-new-wave.jpg",
        "caption": "法国新浪潮 French New Wave 标准示例",
        "note": "打破第四面墙的街头自由与锋芒"
      }
    ]
  },
  {
    "id": "vs-cinema-verite",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "真实电影 Cinema Verite",
    "vsSubcat": "genre-looks",
    "dimensions": [
      "movement",
      "lighting"
    ],
    "tagline": "不布光不干预的纯粹贴身观察",
    "summary": "摄影机如隐形旁观者般冷静记录，绝不摆拍或干预现场。",
    "description": "不架灯、不走位排练、不要求重来一遍，摄影机只是带着敬意跟在真实生活后面捕捉突发一切。略显粗糙的构图与自然光线反倒铸就了无可替代的真实重量。",
    "promptText": "Cinema Verite, genre looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/cinema-verite.jpg",
        "caption": "真实电影 Cinema Verite 标准示例",
        "note": "不布光不干预的纯粹贴身观察"
      }
    ]
  },
  {
    "id": "vs-bts",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "幕后花絮 Bts",
    "vsSubcat": "genre-looks",
    "dimensions": [
      "movement",
      "angle"
    ],
    "tagline": "主动揭开灯架与场记板的片场原貌",
    "summary": "故意将原本该藏在画外的灯光、收音杆与剧组人员入画。",
    "description": "灯架、麦克风毛衣、轨道车与导演口令统统露在镜内，解构了大银幕的造梦幻觉。这种“制造过程本身成为作品”的元视角，常能带来亲切真实的记录质感。",
    "promptText": "Bts, genre looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/bts.jpg",
        "caption": "幕后花絮 Bts 标准示例",
        "note": "主动揭开灯架与场记板的片场原貌"
      }
    ]
  },
  {
    "id": "vs-documentary-look",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "纪实纪录片感 Documentary Look",
    "vsSubcat": "genre-looks",
    "dimensions": [
      "movement",
      "lighting",
      "color"
    ],
    "tagline": "如同恰好在场的现场直击质感",
    "summary": "依托环境自然光与真实空间，呈现出未经摆拍的记录感。",
    "description": "构图似乎不是预先精密摆好，而是摄影师恰好赶到现场后迅速架机跟上。偶尔的呼吸微晃、现场混杂光与粗颗粒质感，极大增强了故事的可信度与历史在场感。",
    "promptText": "Documentary Look, genre looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/documentary-look.jpg",
        "caption": "纪实纪录片感 Documentary Look 标准示例",
        "note": "如同恰好在场的现场直击质感"
      }
    ]
  },
  {
    "id": "vs-cosmic-horror-look",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "克苏鲁宇宙恐怖 Cosmic Horror Look",
    "vsSubcat": "genre-looks",
    "dimensions": [
      "lighting",
      "color",
      "vfx"
    ],
    "tagline": "巨物暗影与不可名状的未知颤栗",
    "summary": "借庞大尺度对比与深邃暗影暗示无法看清全貌的未知存在。",
    "description": "恐怖从不在于把怪物拍得多清楚，而在于雾气深处一闪而逝的庞大轮廓与令人窒息的比例悬殊。画框之外似乎潜藏着人类理智无法理解的巨物，压迫感渗入骨髓。",
    "promptText": "Cosmic Horror Look, genre looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/cosmic-horror-look.jpg",
        "caption": "克苏鲁宇宙恐怖 Cosmic Horror Look 标准示例",
        "note": "巨物暗影与不可名状的未知颤栗"
      }
    ]
  },
  {
    "id": "vs-found-footage-look",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "伪纪录片手持 Found Footage Look",
    "vsSubcat": "genre-looks",
    "dimensions": [
      "movement",
      "vfx",
      "angle"
    ],
    "tagline": "拾获录像带般令人战栗的当事感",
    "summary": "画面仿若遗落现场被找回的录像，全程由剧中人亲自手持。",
    "description": "一旦摄影机归属于故事里的某个角色，镜头的每次剧烈晃动、失焦、喘息甚至倒地，都成了生死攸关的生理反应。时间码与低画质瑕疵更把真实恐怖感推至顶峰。",
    "promptText": "Found Footage Look, genre looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/found-footage-look.jpg",
        "caption": "伪纪录片手持 Found Footage Look 标准示例",
        "note": "拾获录像带般令人战栗的当事感"
      }
    ]
  },
  {
    "id": "vs-film-noir",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "黑色电影 Film Noir",
    "vsSubcat": "genre-looks",
    "dimensions": [
      "lighting",
      "color"
    ],
    "tagline": "硬调阴影与百叶窗条纹交织的罪恶夜色",
    "summary": "以极高反差的硬光、百叶窗斜影与雨夜构成经典的暗黑视觉。",
    "description": "黑色电影吝啬地只照亮半张脸，让大半个画框沉入伸手不见五指的黑夜。湿漉漉的柏油路、烟雾与利刃般的百叶窗阴影，共同勾勒出宿命、背叛与道德灰区。",
    "promptText": "Film Noir, genre looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/film-noir.jpg",
        "caption": "黑色电影 Film Noir 标准示例",
        "note": "硬调阴影与百叶窗条纹交织的罪恶夜色"
      }
    ]
  },
  {
    "id": "vs-magical-realism",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "魔幻现实主义 Magical Realism",
    "vsSubcat": "genre-looks",
    "dimensions": [
      "lighting",
      "color",
      "vfx"
    ],
    "tagline": "超自然奇迹安然栖身于柴米油盐",
    "summary": "将一件违背常理的奇观放进平凡日常，且无人对此大惊小怪。",
    "description": "屋顶下起金雨、鱼在客厅游弋，但所有角色仍平静地喝茶看报，毫不用特效大片的方式惊呼。正是这种把神迹写进白描日常的从容，散发着最迷人的诗意荒诞。",
    "promptText": "Magical Realism, genre looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/magical-realism.jpg",
        "caption": "魔幻现实主义 Magical Realism 标准示例",
        "note": "超自然奇迹安然栖身于柴米油盐"
      }
    ]
  },
  {
    "id": "vs-giallo-look",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "铅黄电影影调 Giallo Look",
    "vsSubcat": "genre-looks",
    "dimensions": [
      "color",
      "lighting",
      "angle"
    ],
    "tagline": "高饱和毒艳原色与华丽血腥的舞台感",
    "summary": "以浓烈失真的红蓝绿原色照明，搭配极具风格化的危机隐喻。",
    "description": "七十年代意大利铅黄电影用毫无现实逻辑的血红、宝蓝、毒绿霓虹泼洒整间屋子，把凶案变成色彩艳丽而妖异的巴洛克舞台。黑皮手套与阴影里的凶光撩拨着纯粹的感官悸动。",
    "promptText": "Giallo Look, genre looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/giallo-look.jpg",
        "caption": "铅黄电影影调 Giallo Look 标准示例",
        "note": "高饱和毒艳原色与华丽血腥的舞台感"
      }
    ]
  },
  {
    "id": "vs-neo-noir",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "新黑色电影 Neo Noir",
    "vsSubcat": "genre-looks",
    "dimensions": [
      "lighting",
      "color"
    ],
    "tagline": "霓虹色温重构经典黑白罪案光影",
    "summary": "沿袭黑色电影的重阴影结构，用冷艳霓虹替代昔日黑白硬光。",
    "description": "新黑色电影保留了高反差硬调阴影与宿命孤独感，但将黑白胶片升级为品红、青蓝或钠灯黄的都市霓虹。湿街倒影里的高饱和色块，令现代罪恶显得既摩登又腐朽。",
    "promptText": "Neo Noir, genre looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/neo-noir.jpg",
        "caption": "新黑色电影 Neo Noir 标准示例",
        "note": "霓虹色温重构经典黑白罪案光影"
      }
    ]
  },
  {
    "id": "vs-photography",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "构图",
    "label": "静态摄影感 Photography",
    "vsSubcat": "genre-looks",
    "dimensions": [
      "composition",
      "lens",
      "color"
    ],
    "tagline": "如同一幅凝冻时光的静态艺术照",
    "summary": "画面如静物摄影般严谨构图后长时间静止凝视。",
    "description": "画面严丝合缝地按静照美学完成布局后彻底凝固，唯有微风吹动衣角证明时间仍在流淌。剥离剧烈运动后，观众得以如逛美术馆般细细端详光影、肌理与构图秩序。",
    "promptText": "Photography, genre looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/photography.jpg",
        "caption": "静态摄影感 Photography 标准示例",
        "note": "如同一幅凝冻时光的静态艺术照"
      }
    ]
  },
  {
    "id": "vs-german-expressionism",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "德国表现主义 German Expressionism",
    "vsSubcat": "genre-looks",
    "dimensions": [
      "lighting",
      "angle",
      "composition"
    ],
    "tagline": "扭曲建筑与畸形长影外化狂乱心魔",
    "summary": "故意以违背透视的倾斜布景与夸张黑影映射扭曲心理。",
    "description": "歪斜的门框、尖锐的屋顶、涂抹在墙上的锯齿长影——物理空间不再追求写实，而是彻底扭曲成角色癫狂内心的外化雕塑。极致的舞台化造型至今仍是惊悚美学鼻祖。",
    "promptText": "German Expressionism, genre looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/german-expressionism.jpg",
        "caption": "德国表现主义 German Expressionism 标准示例",
        "note": "扭曲建筑与畸形长影外化狂乱心魔"
      }
    ]
  },
  {
    "id": "vs-weirdcore",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "怪核美学 Weirdcore",
    "vsSubcat": "genre-looks",
    "dimensions": [
      "artStyle",
      "color",
      "vfx"
    ],
    "tagline": "低清日常场景散发出的无名诡异感",
    "summary": "将平平无奇的日常空间拍得低画质且略带违和，却不解释缘由。",
    "description": "模糊的数码噪点、空旷发黄的走廊、违和的文本提示或莫名漂浮的眼睛，构成了似曾相识却令人脊背发凉的梦核/怪核错觉。没有明确怪物，违和感本身就是全部恐惧。",
    "promptText": "Weirdcore, genre looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/weirdcore.jpg",
        "caption": "怪核美学 Weirdcore 标准示例",
        "note": "低清日常场景散发出的无名诡异感"
      }
    ]
  },
  {
    "id": "vs-spaghetti-western",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "景别",
    "label": "意式西部片 Spaghetti Western",
    "vsSubcat": "genre-looks",
    "dimensions": [
      "shotSize",
      "composition",
      "color"
    ],
    "tagline": "极致大远景与汗渍眼部大特写对撞",
    "summary": "在广袤暴晒的荒原远景与极度紧逼的面部特写间反复切换。",
    "description": "莱昂内式的美学秘诀在于极端景别的剧烈反差：上一秒人影小如黄沙里的黑点，下一秒污浊汗湿的眼眸与枪柄已填满整个银幕。刺眼的酷日下，宿命对决一触即发。",
    "promptText": "Spaghetti Western, genre looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/spaghetti-western.jpg",
        "caption": "意式西部片 Spaghetti Western 标准示例",
        "note": "极致大远景与汗渍眼部大特写对撞"
      }
    ]
  },
  {
    "id": "vs-stylistic-suck",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "刻意粗糙美学 Stylistic Suck",
    "vsSubcat": "genre-looks",
    "dimensions": [
      "artStyle",
      "vfx",
      "color"
    ],
    "tagline": "故意拍出拙劣廉价感反讽主流审美",
    "summary": "刻意追求粗制滥造、穿帮与失真画质，并将其当作核心风格。",
    "description": "歪斜过曝、廉价五毛特效、塑料道具与生硬剪辑并非失误，而是精心设计的反叛姿态。这种“烂到极致即是态度”的恶趣味审美，常能精准戳中反讽喜剧或复古亚文化痛点。",
    "promptText": "Stylistic Suck, genre looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/stylistic-suck.jpg",
        "caption": "刻意粗糙美学 Stylistic Suck 标准示例",
        "note": "故意拍出拙劣廉价感反讽主流审美"
      }
    ]
  },
  {
    "id": "vs-video-game",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "电子游戏渲染 Video Game",
    "vsSubcat": "genre-looks",
    "dimensions": [
      "artStyle",
      "angle",
      "vfx"
    ],
    "tagline": "实时引擎光影与交互式机位质感",
    "summary": "画面呈现出实时游戏引擎渲染的质感而非实拍光学影像。",
    "description": "机械般顺滑的第三人称越肩跟拍、略显工整的材质反射与实时全局光照，让观者一眼读出“虚拟交互空间”的基因。这种数字原生质感正成为 Z 世代叙事的新语言。",
    "promptText": "Video Game, genre looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/video-game.jpg",
        "caption": "电子游戏渲染 Video Game 标准示例",
        "note": "实时引擎光影与交互式机位质感"
      }
    ]
  },
  {
    "id": "vs-southern-gothic",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "南方哥特 Southern Gothic",
    "vsSubcat": "genre-looks",
    "dimensions": [
      "lighting",
      "color",
      "composition"
    ],
    "tagline": "湿热黏腻空气里发酵的陈年秘辛",
    "summary": "以潮湿闷热、破败庄园与黏稠汗意营造腐朽阴郁的乡土氛围。",
    "description": "还未看清剧情，滚烫潮湿的空气仿佛已透过银幕扑面而来。汗湿的衣领、垂吊的西班牙苔藓、迟缓的动作与发黄闷热的阳光，共同腌渍出充满家族诅咒与幽闭感的南方往事。",
    "promptText": "Southern Gothic, genre looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/southern-gothic.jpg",
        "caption": "南方哥特 Southern Gothic 标准示例",
        "note": "湿热黏腻空气里发酵的陈年秘辛"
      }
    ]
  },
  {
    "id": "vs-tech-noir",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "科技黑色 Tech Noir",
    "vsSubcat": "genre-looks",
    "dimensions": [
      "lighting",
      "color",
      "vfx"
    ],
    "tagline": "冷冽屏幕微光取代路灯的近未来黑夜",
    "summary": "将黑色电影的硬调阴影移入满是机器与屏幕微光的近未来。",
    "description": "老式侦探办公室换成了潮湿拥挤的赛博贫民窟，硬光源变成了显示器、全息投影与警灯的冷幽微光。高科技的冰冷精密与人性的腐败堕落在深沉暗影中激烈厮杀。",
    "promptText": "Tech Noir, genre looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/tech-noir.jpg",
        "caption": "科技黑色 Tech Noir 标准示例",
        "note": "冷冽屏幕微光取代路灯的近未来黑夜"
      }
    ]
  },
  {
    "id": "vs-vaporwave-look",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "蒸汽波美学 Vaporwave Look",
    "vsSubcat": "genre-looks",
    "dimensions": [
      "color",
      "artStyle",
      "vfx"
    ],
    "tagline": "八九十年代粉青霓虹拼贴出的迷幻怀旧",
    "summary": "以粉紫青绿霓虹调重构八十年代消费符号，营造复古幻梦。",
    "description": "罗马石膏像、老式 CRT 显示器、棕榈树与日文片假名浸泡在粉红和青蓝渐变光里，混杂 VHS 扫描线与电子夕阳。它以戏谑而迷离的姿态，怀念着一个从未真正存在过的旧未来。",
    "promptText": "Vaporwave Look, genre looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/vaporwave-look.jpg",
        "caption": "蒸汽波美学 Vaporwave Look 标准示例",
        "note": "八九十年代粉青霓虹拼贴出的迷幻怀旧"
      }
    ]
  },
  {
    "id": "vs-bubbles",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "浮光气泡 Bubbles",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "轻盈肥皂泡飘过镜头折射出梦幻虹彩",
    "summary": "晶莹的气泡在画框中悠然飘浮并折射出迷离光斑。",
    "description": "半透明的肥皂泡随气流缓缓游走，在逆光下化作一颗颗会呼吸的小型球面透镜，将周遭光线弯折出绚丽虹彩。无论是用于儿童梦境还是迷幻 MV，都能瞬间柔化画面的现实棱角。",
    "promptText": "Bubbles, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/bubbles.jpg",
        "caption": "浮光气泡 Bubbles 标准示例",
        "note": "轻盈肥皂泡飘过镜头折射出梦幻虹彩"
      }
    ]
  },
  {
    "id": "vs-anthropo",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "静物拟人 Anthropo",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "无生命器物显露出诡谲的自主意志",
    "summary": "寻常无生命物体表现出仿佛拥有意识与欲望的反常举动。",
    "description": "塑料袋逆风起舞、椅子悄悄转过身面向门口，或台灯低头打量桌角。不用画上眼睛嘴巴，仅仅通过违背物理惯性的微动作，便能赋予日常静物令人毛骨悚然或幽默的生命感。",
    "promptText": "Anthropo, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/anthropo.jpg",
        "caption": "静物拟人 Anthropo 标准示例",
        "note": "无生命器物显露出诡谲的自主意志"
      }
    ]
  },
  {
    "id": "vs-argus",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "百眼凝视 Argus",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "密布全画面的眼球制造全向被窥压迫",
    "summary": "大小不一、朝向各异的无数眼睛覆满主体或周遭空间。",
    "description": "取自希腊百眼巨人典故，数十双尺寸角度各异的眼球爬满衣袍、墙面或天空，全神贯注地紧盯同一个焦点。这种密恐级的“无处躲藏感”极具超现实心理压迫。",
    "promptText": "Argus, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/argus.jpg",
        "caption": "百眼凝视 Argus 标准示例",
        "note": "密布全画面的眼球制造全向被窥压迫"
      }
    ]
  },
  {
    "id": "vs-altered-state",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "迷幻异变视角 Altered State",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx",
      "color",
      "lens"
    ],
    "tagline": "感官松动后边缘呼吸与色彩游离",
    "summary": "影像发生变形、色散或呼吸般蠕动，外化失控的感知状态。",
    "description": "画框仿佛不再忠诚地记录客观世界，而是随角色精神失控一同松动：物体轮廓如呼吸般起伏，红绿通道微微错位游离。观者能直接用眼睛“体会”药物、高烧或崩溃下的感官异变。",
    "promptText": "Altered State, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/altered-state.jpg",
        "caption": "迷幻异变视角 Altered State 标准示例",
        "note": "感官松动后边缘呼吸与色彩游离"
      }
    ]
  },
  {
    "id": "vs-wuxia-look",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "东方武侠影调 Wuxia Look",
    "vsSubcat": "genre-looks",
    "dimensions": [
      "movement",
      "lighting",
      "color"
    ],
    "tagline": "竹海云烟间轻灵写意的东方侠气",
    "summary": "于水墨般壮阔山水间呈现无视地心引力的飘逸武打姿态。",
    "description": "侠客仿佛挣脱了肉体重量，踏竹梢、飞檐走壁皆轻若无物，衣袂翻飞间自带凌厉风声。大景别写意山水、薄雾竹林与极速威亚动作融为一体，构筑出独属于东方的浪漫武学奇观。",
    "promptText": "Wuxia Look, genre looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/wuxia-look.jpg",
        "caption": "东方武侠影调 Wuxia Look 标准示例",
        "note": "竹海云烟间轻灵写意的东方侠气"
      }
    ]
  },
  {
    "id": "vs-echo-print",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "回声叠影 Echo Print",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "运动轨迹拖出层层渐淡的残影余韵",
    "summary": "移动中的主体在身后拖出连续且逐渐淡去的多个自身叠影。",
    "description": "奔跑或起舞的人影不再干净利落，而是像一串时间回声般在空间里留下半透明残影。这种视觉化“残响”极擅表现高速神速、灵魂出窍或音乐节拍带来的迷醉重影。",
    "promptText": "Echo Print, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/echo-print.jpg",
        "caption": "回声叠影 Echo Print 标准示例",
        "note": "运动轨迹拖出层层渐淡的残影余韵"
      }
    ]
  },
  {
    "id": "vs-duplication",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "多重分身 Duplication",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "同人同框对峙分裂出的荒诞与自省",
    "summary": "同一人在单个画面内同时出现两个或更多个独立分身。",
    "description": "借助分屏抠像或动作控制，同一个面孔同时出现在餐桌两侧，甚至彼此交谈争执。一帧之内的“自我复制”能极为直观地视觉化人格分裂、平行时间线或超现实荒诞感。",
    "promptText": "Duplication, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/duplication.jpg",
        "caption": "多重分身 Duplication 标准示例",
        "note": "同人同框对峙分裂出的荒诞与自省"
      }
    ]
  },
  {
    "id": "vs-cinemagraph",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "局部动态静照 Cinemagraph",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "凝固时空里唯一还在呼吸的微动细节",
    "summary": "画面其余部分完全静止如照片，唯有一处元素持续微动。",
    "description": "喧嚣的咖啡馆里所有人定格成雕塑，唯有杯口热气仍在袅袅升腾，或女子裙摆随微风轻颤。动与静的极致反差制造出催眠般的凝视魔力，特别适合高级时尚大片与视觉海报。",
    "promptText": "Cinemagraph, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/cinemagraph.jpg",
        "caption": "局部动态静照 Cinemagraph 标准示例",
        "note": "凝固时空里唯一还在呼吸的微动细节"
      }
    ]
  },
  {
    "id": "vs-cyclope",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "独眼巨瞳 Cyclope",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "巨型单眼横亘银幕映出瞳中之境",
    "summary": "一只占据画面的硕大独眼成为核心，虹膜内倒映着另一番天地。",
    "description": "一颗超现实的巨型眼睛铺满银幕，瞳孔和虹膜不仅成了吞噬视线的黑洞，其反光中更藏着整座城市或一场大火。它既是全知视角的隐喻，也是最震撼的超现实主义视觉图腾。",
    "promptText": "Cyclope, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/cyclope.jpg",
        "caption": "独眼巨瞳 Cyclope 标准示例",
        "note": "巨型单眼横亘银幕映出瞳中之境"
      }
    ]
  },
  {
    "id": "vs-diorama",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "微缩模型感 Diorama",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "lens",
      "artStyle"
    ],
    "tagline": "手工质感与浅景深造就的袖珍世界",
    "summary": "通过移轴虚化或实景模型营造出仿佛手工微缩玩具般的观感。",
    "description": "极浅的景深与略带手工痕迹的材质边缘，让繁华都市或战场瞬间缩水成桌面上可把玩的精致沙盘模型。观众居高临下俯瞰这些“小人国”，既感新奇有趣，又带有一丝上帝视角的疏离。",
    "promptText": "Diorama, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/diorama.jpg",
        "caption": "微缩模型感 Diorama 标准示例",
        "note": "手工质感与浅景深造就的袖珍世界"
      }
    ]
  },
  {
    "id": "vs-datamosh",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "数据失真 Datamosh",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "编码崩溃后像素流淌融化的故障艺术",
    "summary": "人为破坏视频压缩帧结构，令前后画面的像素相互涂抹粘连。",
    "description": "删除关键帧后，上一镜头的人物纹理被强行“刷”到下一镜头的运动轨迹上，画面仿佛电子液化般流淌坍缩。这种数字故障美学极具冲击力，常用于赛博失控、意识入侵或先锋 MV。",
    "promptText": "Datamosh, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/datamosh.jpg",
        "caption": "数据失真 Datamosh 标准示例",
        "note": "编码崩溃后像素流淌融化的故障艺术"
      }
    ]
  },
  {
    "id": "vs-feedback",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "无限画中画反馈 Feedback",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "屏幕套屏幕无限向深处坍缩的递归",
    "summary": "画面中的屏幕实时显示当前场景本身，形成层层套嵌的无限回环。",
    "description": "将摄影机对准正在直播其自身画面的显示器，客厅套着客厅、人影套着人影，一路向虚空深处无限递归缩进。这种德罗斯特效应天生带着无限循环的哲学眩晕感。",
    "promptText": "Feedback, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/feedback.jpg",
        "caption": "无限画中画反馈 Feedback 标准示例",
        "note": "屏幕套屏幕无限向深处坍缩的递归"
      }
    ]
  },
  {
    "id": "vs-collage",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "拼贴艺术 Collage",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "artStyle",
      "vfx"
    ],
    "tagline": "剪纸碎影层叠出的手工异质节奏",
    "summary": "把剪纸、旧照碎片与手绘元素直接拼贴叠加在实拍影像之上。",
    "description": "打破实拍画面的统一空间感，粗粝的纸张毛边、杂志剪报与涂鸦肆意盖在人物四周。浓厚的手工质感与跳跃节奏令画面变成一本会动的艺术剪贴簿，极富青年亚文化活力。",
    "promptText": "Collage, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/collage.jpg",
        "caption": "拼贴艺术 Collage 标准示例",
        "note": "剪纸碎影层叠出的手工异质节奏"
      }
    ]
  },
  {
    "id": "vs-floating-ui",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "悬浮界面 Floating Ui",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "脱离物理屏幕悬于虚空的信息流",
    "summary": "全息面板与数据浮窗毫无依托地悬停在角色周遭空气中。",
    "description": "信息终于挣脱了手机和显示器的玻璃囚笼，化作半透明的图谱、文字与进度条环绕在角色身侧。既能一目了然地交代科幻设定或内心数据，又让单调的文戏充满未来感。",
    "promptText": "Floating Ui, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/floating-ui.jpg",
        "caption": "悬浮界面 Floating Ui 标准示例",
        "note": "脱离物理屏幕悬于虚空的信息流"
      }
    ]
  },
  {
    "id": "vs-floating-fall",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "失重浮坠 Floating Fall",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "失去上下参照的虚空缓慢翻滚",
    "summary": "人物在毫无天地与地平线参照的深邃暗处缓缓翻腾漂浮。",
    "description": "既没有地板也没有天花板，甚至连重力方向都被彻底抽空，躯体在纯黑或深水中无休止地缓慢自转。没有了“上方”，也就没有了救赎方向，极度适合隐喻意识沉沦或太空孤绝。",
    "promptText": "Floating Fall, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/floating-fall.jpg",
        "caption": "失重浮坠 Floating Fall 标准示例",
        "note": "失去上下参照的虚空缓慢翻滚"
      }
    ]
  },
  {
    "id": "vs-generative",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "粒子生成 Generative",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "微粒与代码算法汇聚成形的幻化感",
    "summary": "主体仿佛由游离粒子或程序结构在观众眼前实时聚散成形。",
    "description": "面孔或建筑并非实体雕琢，而是成千上万颗发光微尘、网格点云受算法牵引逐渐汇聚或风化消散。兼具高科技的冰冷精密与万物归尘的哲学诗意。",
    "promptText": "Generative, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/generative.jpg",
        "caption": "粒子生成 Generative 标准示例",
        "note": "微粒与代码算法汇聚成形的幻化感"
      }
    ]
  },
  {
    "id": "vs-focus-change",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "焦点切换 Focus Change",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "lens"
    ],
    "tagline": "机位不动仅靠焦点游移重排主次",
    "summary": "同一机位下通过焦点转移，将观众注意力引导至新目标。",
    "description": "不切镜、不移机位，仅仅转动对焦环，让原本模糊的前景瞬间变得锋利清晰，后景退入温柔光斑。这种不着痕迹的视线指挥，能让隐秘的危机或暗藏的细节悄然浮出水面。",
    "promptText": "Focus Change, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/focus-change.jpg",
        "caption": "焦点切换 Focus Change 标准示例",
        "note": "机位不动仅靠焦点游移重排主次"
      }
    ]
  },
  {
    "id": "vs-masking",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "遮罩合成 Masking",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "借局部镂空营造窥视与空间切割",
    "summary": "用特定形状的黑边或遮罩挡住大部画框，仅留一处可视开口。",
    "description": "无论是借锁孔、望远镜还是几何黑框，遮罩强行缩窄了视野，迫使观众从狭小的缝隙里窥视全局。视觉信息大幅剥离后，保留在开口里的画面立刻获得千钧之力。",
    "promptText": "Masking, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/masking.jpg",
        "caption": "遮罩合成 Masking 标准示例",
        "note": "借局部镂空营造窥视与空间切割"
      }
    ]
  },
  {
    "id": "vs-particles",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "漂浮粒子 Particles",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "空气中浮尘光点赋予空间呼吸质感",
    "summary": "细碎发光的微粒或尘埃随气流在主体周围缓缓漂浮游弋。",
    "description": "一旦微尘、火星或莹光孢子在逆光中显现，原本透明无形的空气便立刻有了厚度与温度。这些细微漂浮物不仅丰富了景深层次，更为静谧画面注入了宛如魔法般的灵动氛围。",
    "promptText": "Particles, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/particles.jpg",
        "caption": "漂浮粒子 Particles 标准示例",
        "note": "空气中浮尘光点赋予空间呼吸质感"
      }
    ]
  },
  {
    "id": "vs-morphing",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "无缝变形 Morphing",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "零切点实现万物跨形态的奇幻流变",
    "summary": "一种物体或轮廓毫无接缝地流动演变为截然不同的另一种形态。",
    "description": "无需任何剪辑掩饰，野狼的毛发化作舞女的裙摆，轿车流畅融解成一双跑鞋。九十年代风靡一时的平滑变形魔术至今依然充满噩梦或梦境般的奇异美感。",
    "promptText": "Morphing, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/morphing.jpg",
        "caption": "无缝变形 Morphing 标准示例",
        "note": "零切点实现万物跨形态的奇幻流变"
      }
    ]
  },
  {
    "id": "vs-match-morph",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "匹配变形转场 Match Morph",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "editing",
      "vfx"
    ],
    "tagline": "锚定五官或轮廓完成跨人跨时蜕变",
    "summary": "构图保持纹丝不动，面孔或形态直接原地蜕变成另一个主体。",
    "description": "双眼始终锁死在画框同一坐标，少年苍老的面庞在连续流变中直接长成青年、老人或陌生面孔。以不变的几何锚点承载剧烈的时间跨度，极具宿命轮回的震撼力量。",
    "promptText": "Match Morph, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/match-morph.jpg",
        "caption": "匹配变形转场 Match Morph 标准示例",
        "note": "锚定五官或轮廓完成跨人跨时蜕变"
      }
    ]
  },
  {
    "id": "vs-levitation",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "悬浮魔术 Levitation",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "仅一人挣脱地心引力的超自然神迹",
    "summary": "画面中唯独主体毫无支撑地悬空漂浮，周遭一切如常。",
    "description": "重力的铁律仅仅在某一个人身上失效，他静静浮在房间半空，衣角下垂而神色平静。身边越是摆满寻常的家具与路人，这种违背常理的轻盈感就越显得神圣或诡异。",
    "promptText": "Levitation, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/levitation.jpg",
        "caption": "悬浮魔术 Levitation 标准示例",
        "note": "仅一人挣脱地心引力的超自然神迹"
      }
    ]
  },
  {
    "id": "vs-kaleidoscope",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "万花筒镜像 Kaleidoscope",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "多维对称反射拆解现实为几何图腾",
    "summary": "画面围绕中心多轴镜像复制，化作繁复绚丽的对称几何图纹。",
    "description": "现实中的人影与舞姿被棱镜折射成放射状的无尽对称图腾，人物主体渐渐隐去，取而代之的是纯然的节奏与色块狂欢。常见于迷幻梦境、催眠转场与高能视觉秀。",
    "promptText": "Kaleidoscope, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/kaleidoscope.jpg",
        "caption": "万花筒镜像 Kaleidoscope 标准示例",
        "note": "多维对称反射拆解现实为几何图腾"
      }
    ]
  },
  {
    "id": "vs-mixed-media",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "混合媒介 Mixed Media",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "artStyle",
      "vfx"
    ],
    "tagline": "实拍与手绘黏土跨次元拼合碰撞",
    "summary": "写实摄影素材与手绘插画、印刷品或定格材质同框混搭。",
    "description": "在冷峻的实拍街头里突然窜出手绘涂鸦小人，或是角色头发变成跳帧的黏土。不同创作媒介在同一时空里产生粗糙而迷人的摩擦，释放出突破常规的旺盛创造力。",
    "promptText": "Mixed Media, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/mixed-media.jpg",
        "caption": "混合媒介 Mixed Media 标准示例",
        "note": "实拍与手绘黏土跨次元拼合碰撞"
      }
    ]
  },
  {
    "id": "vs-object-portal",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "物体传送门 Object Portal",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "editing",
      "vfx"
    ],
    "tagline": "日常物件内部暗藏通往异界的窗口",
    "summary": "镜面、咖啡杯或箱子等普通日常器物内部嵌着另一个时空景象。",
    "description": "拉开冰箱门看见暴风雪原野，或者俯视茶杯倒影却望见深海星辰。把通往异次元的传送门藏在最不起眼的日用品里，是超现实主义影像最精巧的奇观魔法。",
    "promptText": "Object Portal, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/object-portal.jpg",
        "caption": "物体传送门 Object Portal 标准示例",
        "note": "日常物件内部暗藏通往异界的窗口"
      }
    ]
  },
  {
    "id": "vs-projection-mapping",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "光影投影映射 Projection Mapping",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "数字光影贴合实体凹凸轮廓流动",
    "summary": "投影画面精准投射在立体物体或人脸表面，随其起伏弯折。",
    "description": "流动的影像不再老实待在平直银幕上，而是像第二层皮肤般包裹住人脸、雕塑或建筑立面。光影的动态纹路与实体的凹凸起伏相互咬合，赋予静物活起来的幻觉。",
    "promptText": "Projection Mapping, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/projection-mapping.jpg",
        "caption": "光影投影映射 Projection Mapping 标准示例",
        "note": "数字光影贴合实体凹凸轮廓流动"
      }
    ]
  },
  {
    "id": "vs-rack-focus",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "移焦转换 Rack Focus",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "lens"
    ],
    "tagline": "干脆利落的景深切换改写戏剧重心",
    "summary": "焦点在前、后景两个明确主体之间迅速而果断地拉移切换。",
    "description": "画面仿佛在一秒内“改变了主意”：原本清晰的主角骤然虚化，他身后原本模糊的阴影里突然有刀锋寒光锐利毕现。这种一气呵成的焦点拉移极富戏剧反差与叙事效率。",
    "promptText": "Rack Focus, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/rack-focus.jpg",
        "caption": "移焦转换 Rack Focus 标准示例",
        "note": "干脆利落的景深切换改写戏剧重心"
      }
    ]
  },
  {
    "id": "vs-photogrammetry",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "摄影测量 Photogrammetry",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "三维扫描重建残缺空洞的记忆废墟",
    "summary": "场景呈现出三维点云扫描重建的质感，边缘常伴随数据破洞。",
    "description": "场景不像被拍下，倒像是被激光雷达“测绘”过一遍：材质带着几分数字拼接的硬朗，扫描死角处还留有撕裂的空洞。这种数字考古美学极具破碎的记忆怀旧感与赛博废墟味。",
    "promptText": "Photogrammetry, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/photogrammetry.jpg",
        "caption": "摄影测量 Photogrammetry 标准示例",
        "note": "三维扫描重建残缺空洞的记忆废墟"
      }
    ]
  },
  {
    "id": "vs-ratio-switch",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "画幅切换 Ratio Switch",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "editing"
    ],
    "tagline": "黑边开合直观外化心境与时代变迁",
    "summary": "影片播放途中画面宽高比直接展开或收窄，改变视野边界。",
    "description": "原本局促的 4:3 窄框在角色推开大门时悄然向两侧敞开成宽银幕，或者在回忆杀时缓缓收紧成方框。画幅本身的呼吸扩张是最直接、也最不动声色的心理边界语言。",
    "promptText": "Ratio Switch, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/ratio-switch.jpg",
        "caption": "画幅切换 Ratio Switch 标准示例",
        "note": "黑边开合直观外化心境与时代变迁"
      }
    ]
  },
  {
    "id": "vs-typography",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "动态字体 Typography",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "文字直接走进实景空间参与光影互动",
    "summary": "文字符号不再是平面字幕，而是作为立体物体实实在在置身场景中。",
    "description": "字母伫立在马路上承接车灯照明，甚至被走过的角色挡住，或随墙面透视消失在远处。当字体获得了物理体积与光影阴影，文本说明便直接融合进了电影的视觉肌理。",
    "promptText": "Typography, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/typography.jpg",
        "caption": "动态字体 Typography 标准示例",
        "note": "文字直接走进实景空间参与光影互动"
      }
    ]
  },
  {
    "id": "vs-selfie-twin",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "镜像自拍分身 Selfie Twin",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "屏幕内外同一面孔演出叛逆对照",
    "summary": "主体手持手机自拍，但取景框内的自己正做着截然不同的举动。",
    "description": "现实中的人面无表情，举着的手机屏幕里那个“自己”却在诡笑或悄然转头。利用日常自拍这一熟悉动作制造屏幕内外的自我分裂，极具现代数字惊悚与反讽趣味。",
    "promptText": "Selfie Twin, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/selfie-twin.jpg",
        "caption": "镜像自拍分身 Selfie Twin 标准示例",
        "note": "屏幕内外同一面孔演出叛逆对照"
      }
    ]
  },
  {
    "id": "vs-shadow-box",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "暗影盒层次 Shadow Box",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "lighting",
      "composition"
    ],
    "tagline": "深邃暗框内唯有主受光区宛如神龛",
    "summary": "主体被置入四周漆黑的受光框口之中，形成盒子般的深邃纵深。",
    "description": "主体站在黑暗包裹的方寸光亮里，四周一切细节尽数隐入墨色阴影。画框仿佛变成了一个立体的舞台暗箱，既赋予人物戏剧独白般的孤绝地位，又极度提纯了构图纯粹度。",
    "promptText": "Shadow Box, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/shadow-box.jpg",
        "caption": "暗影盒层次 Shadow Box 标准示例",
        "note": "深邃暗框内唯有主受光区宛如神龛"
      }
    ]
  },
  {
    "id": "vs-sticker-peel",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "撕贴揭幕转场 Sticker Peel",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "editing",
      "vfx"
    ],
    "tagline": "掀开画面一角如揭贴纸般好玩轻巧",
    "summary": "整幅画面像贴纸般从一角卷起掀开，显露出藏在底下的新场景。",
    "description": "一帧画面仿佛真有纸张厚度，边角微微翘起并伴随卷曲阴影被整张揭下，露出身后潜藏的另一重影像。这种俏皮轻巧的平面触感转场，在潮流短视频与动画里格外讨喜。",
    "promptText": "Sticker Peel, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/sticker-peel.jpg",
        "caption": "撕贴揭幕转场 Sticker Peel 标准示例",
        "note": "掀开画面一角如揭贴纸般好玩轻巧"
      }
    ]
  },
  {
    "id": "vs-zoetrope",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "西洋镜频闪 Zoetrope",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "定格残影沿圆环串联成魔幻连环动",
    "summary": "将同一主体的连续分解动作排成序列，随运动或频闪连成动画。",
    "description": "借鉴十九世纪光学玩具原理，把奔跑或挥舞的十几个瞬间定格雕像排满场景或圆盘，在镜头高速掠过或频闪光下瞬间“活”起来连成一体。充满机械浪漫与迷幻雕塑质感。",
    "promptText": "Zoetrope, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/zoetrope.jpg",
        "caption": "西洋镜频闪 Zoetrope 标准示例",
        "note": "定格残影沿圆环串联成魔幻连环动"
      }
    ]
  },
  {
    "id": "vs-smash-and-grab",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "突袭破窗闯入 Smash And Grab",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx",
      "movement",
      "editing"
    ],
    "tagline": "宁静一秒粉碎的暴力突入震慑感",
    "summary": "原本平稳祥和的画面突然被毫无预警的暴力破坏瞬间撕碎。",
    "description": "静止的咖啡厅玻璃窗猛然爆裂，或平静的特写突然被一只伸入画框的巨手打破。正因前面铺垫得越安宁、节奏越舒缓，这毫无预兆的暴力闯入才越令人心脏骤停。",
    "promptText": "Smash And Grab, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/smash-and-grab.jpg",
        "caption": "突袭破窗闯入 Smash And Grab 标准示例",
        "note": "宁静一秒粉碎的暴力突入震慑感"
      }
    ]
  },
  {
    "id": "vs-transformation",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "视觉蜕变 Transformation",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "血肉材质瞬间异化跨越物理质感",
    "summary": "主体的物理材质、形态或存在状态直接在画面中发生彻底转化。",
    "description": "皮肤缓缓凝结成冰冷金属，整间卧室化作飘散的干沙，或是躯体长出繁花藤蔓。物质属性的彻底改写把隐喻直接烧录在视觉表面，往往是奇幻或科幻高潮的灵魂所在。",
    "promptText": "Transformation, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/transformation.jpg",
        "caption": "视觉蜕变 Transformation 标准示例",
        "note": "血肉材质瞬间异化跨越物理质感"
      }
    ]
  },
  {
    "id": "vs-scale-shift",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "尺度突变 Scale Shift",
    "vsSubcat": "in-camera-effects",
    "dimensions": [
      "vfx"
    ],
    "tagline": "巨化顶破屋顶或缩微沦为尘埃的奇观",
    "summary": "主体相对于所处空间的比例尺寸在镜头中发生剧烈放大或缩小。",
    "description": "角色在客厅里不断膨胀直至头颅顶到天花板，或骤然萎缩成地毯绒毛间的微粒。打破恒定的尺寸参照系，能以最直观的爱丽丝梦游式逻辑外化自大、卑微或压迫感。",
    "promptText": "Scale Shift, in camera effects technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/scale-shift.jpg",
        "caption": "尺度突变 Scale Shift 标准示例",
        "note": "巨化顶破屋顶或缩微沦为尘埃的奇观"
      }
    ]
  },
  {
    "id": "vs-cameo-lighting",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "浮雕光 Cameo Lighting",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "墨黑虚空前唯一受光雕刻出的质感",
    "summary": "仅精准打亮主体本身，背景彻底落入毫无细节的纯黑之中。",
    "description": "聚光灯只眷顾这一位人物，周遭背景吃不到丝毫杂光，彻底沦为纯粹的墨黑幕布。类似古典浮雕的极简光影剥除了环境干扰，把所有视觉焦点逼入人物轮廓与神态里。",
    "promptText": "Cameo Lighting, lighting technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/cameo-lighting.jpg",
        "caption": "浮雕光 Cameo Lighting 标准示例",
        "note": "墨黑虚空前唯一受光雕刻出的质感"
      }
    ]
  },
  {
    "id": "vs-glam",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "摩登柔光 Glam",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "无瑕正面柔光镀出杂志级奢华肤质",
    "summary": "大面积柔和的正面平光均匀铺洒，抹平面部阴影与粗糙肌理。",
    "description": "柔光箱正面轻抚面颊，把毛孔、细纹与锐利投影统统化解，令肌肤呈现陶瓷或丝绸般的无瑕质感。经典好莱坞魅力灯光法宝，至今仍是美妆广告与巨星特写的定海神针。",
    "promptText": "Glam, lighting technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/glam.jpg",
        "caption": "摩登柔光 Glam 标准示例",
        "note": "无瑕正面柔光镀出杂志级奢华肤质"
      }
    ]
  },
  {
    "id": "vs-epiphany",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "顿悟光效 Epiphany",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "恰逢其时点亮双眸的戏剧化圣光",
    "summary": "在角色豁然开朗的瞬间，一束光恰好落到其面庞之上。",
    "description": "伴随云开雾散、拉窗帘或转身迎光，原本沉在阴影里的脸庞刚好被一抹亮光点亮。看似自然的光线变化其实在替内心戏做注脚，让观众一眼“看见”灵感或觉醒的发生。",
    "promptText": "Epiphany, lighting technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/epiphany.jpg",
        "caption": "顿悟光效 Epiphany 标准示例",
        "note": "恰逢其时点亮双眸的戏剧化圣光"
      }
    ]
  },
  {
    "id": "vs-naturalistic-ambient",
    "tier": "basic",
    "group": "light",
    "groupLabel": "布光",
    "label": "自然环境散射光 Naturalistic Ambient",
    "vsSubcat": "lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "毫无布光痕迹的柔和日常空气感",
    "summary": "柔和均匀的自然散射光充盈空间，看不出任何人工布灯痕迹。",
    "description": "光线仿佛只是窗外阴天漫射或墙壁自然反射的结果，没有戏剧性的硬阴影，也找不到人工主灯的方向。这种如空气般低调透明的照明，最能成就真实质朴的生活流影像。",
    "promptText": "Naturalistic Ambient, lighting technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/naturalistic-ambient.jpg",
        "caption": "自然环境散射光 Naturalistic Ambient 标准示例",
        "note": "毫无布光痕迹的柔和日常空气感"
      }
    ]
  },
  {
    "id": "vs-fast-motion",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "快动作升速 Fast Motion",
    "vsSubcat": "time-and-motion",
    "dimensions": [
      "vfx"
    ],
    "tagline": "保持连贯却加倍疯跑的滑稽或忙乱",
    "summary": "保持动作连续性的同时显著加快播放速度，令过程骤然提速。",
    "description": "不同于狂野跳跃的延时摄影，快动作仍保持着行动的物理连贯，却把原本耗时的劳作、赶路变成加了发条般的疯狂奔忙。既常用于喜剧滑稽段落，也能精准外化都市生活的焦虑失控。",
    "promptText": "Fast Motion, time and motion technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/time-and-motion/fast-motion.mp4",
        "caption": "快动作升速 Fast Motion 标准示例",
        "note": "保持连贯却加倍疯跑的滑稽或忙乱"
      }
    ]
  },
  {
    "id": "vs-product",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "景别",
    "label": "产品景别 Product",
    "vsSubcat": "shot-types",
    "dimensions": [
      "shotSize",
      "lighting",
      "composition"
    ],
    "tagline": "极尽打磨只为静物加冕的商业凝视",
    "summary": "以绝对主角姿态框定并精雕细琢地打亮一件器物本身。",
    "description": "画面里没有任何多余事物敢与这件物品争抢视线，每一条金属倒角、玻璃折射与液体飞沫都被打光和微距镜头捧上神坛。这就是把工业商品拍出欲望与神性的商业摄影语法。",
    "promptText": "Product, shot types technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/product.mp4",
        "caption": "产品景别 Product 标准示例",
        "note": "极尽打磨只为静物加冕的商业凝视"
      }
    ]
  },
  {
    "id": "vs-cut-ins",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "景别",
    "label": "切入特写 Cut Ins",
    "vsSubcat": "shot-types",
    "dimensions": [
      "shotSize",
      "editing"
    ],
    "tagline": "陡然放大动作局部的致命关键细节",
    "summary": "骤然切入全景动作中早已存在但未曾看清的局部大特写。",
    "description": "把刚才全景里一晃而过的那只手、扣动扳机的指节或悄然落进酒杯的药丸猛然拉满银幕。切入特写既能精准控制信息释放节奏，也能像放大镜般瞬间拧紧悬疑发条。",
    "promptText": "Cut Ins, shot types technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/cut-ins.mp4",
        "caption": "切入特写 Cut Ins 标准示例",
        "note": "陡然放大动作局部的致命关键细节"
      }
    ]
  },
  {
    "id": "vs-boomerang",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "往复回旋 Boomerang",
    "vsSubcat": "time-and-motion",
    "dimensions": [
      "vfx"
    ],
    "tagline": "正放倒放循环抖出魔性动感节拍",
    "summary": "一小段动作先正放再倒放并无限循环，构成无始无终的魔性节拍。",
    "description": "眨眼、甩头或酒花溅起的刹那被反复正放与回倒，时间不再向前流动，而是像弹簧般在半秒间不停抖动。这种毫无负担的魔性循环极具社交媒体传播基因与俏皮律动。",
    "promptText": "Boomerang, time and motion technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/time-and-motion/boomerang.mp4",
        "caption": "往复回旋 Boomerang 标准示例",
        "note": "正放倒放循环抖出魔性动感节拍"
      }
    ]
  },
  {
    "id": "vs-video-portraits",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "景别",
    "label": "动态肖像 Video Portraits",
    "vsSubcat": "shot-types",
    "dimensions": [
      "shotSize",
      "composition",
      "vfx"
    ],
    "tagline": "活体画框里克制呼吸直面镜头凝视",
    "summary": "肖像构图下主体几乎纹丝不动，仅以微小动作直视镜头。",
    "description": "如同会呼吸的油画，人物端坐或伫立于静态构图之中，不说话也不表演动作，仅剩睫毛微颤与迎风拂动的发丝。剥离情节外壳后，目光与镜头直面对峙出震撼灵魂的脆弱与尊严。",
    "promptText": "Video Portraits, shot types technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/video-portraits.mp4",
        "caption": "动态肖像 Video Portraits 标准示例",
        "note": "活体画框里克制呼吸直面镜头凝视"
      }
    ]
  },
  {
    "id": "vs-interview",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "构图",
    "label": "访谈构图 Interview",
    "vsSubcat": "shot-types",
    "dimensions": [
      "composition",
      "angle"
    ],
    "tagline": "偏离光轴倾吐心声的经典纪实机位",
    "summary": "被访者端坐画框一侧，视线微偏出镜头看向画外提问者。",
    "description": "受访者并不直视镜头，而是望向摄影机侧旁那个看不见的发问者，眼神的微微偏移在观众与讲述者之间留出了一层安全缓冲。这种既亲密又克制的机位，是纪录片建立信任感的标准语言。",
    "promptText": "Interview, shot types technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/interview.mp4",
        "caption": "访谈构图 Interview 标准示例",
        "note": "偏离光轴倾吐心声的经典纪实机位"
      }
    ]
  },
  {
    "id": "vs-gesture",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "景别",
    "label": "手势特写 Gesture",
    "vsSubcat": "shot-types",
    "dimensions": [
      "shotSize"
    ],
    "tagline": "借指尖微颤代替面庞泄露出卖情绪",
    "summary": "镜头舍弃人脸，专注追踪一双手或肢体微动作的细微表情。",
    "description": "面孔可能会撒谎镇定，但紧攥衣角的手指、拆信时犹豫的指节或轻踩油门的脚尖却从不掩饰真实心迹。用局部肢体动作代替面部表演，往往能以无声胜有声的克制力直击人心。",
    "promptText": "Gesture, shot types technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/gesture.mp4",
        "caption": "手势特写 Gesture 标准示例",
        "note": "借指尖微颤代替面庞泄露出卖情绪"
      }
    ]
  },
  {
    "id": "vs-frozen-in-motion",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "动态凝固 Frozen In Motion",
    "vsSubcat": "time-and-motion",
    "dimensions": [
      "vfx"
    ],
    "tagline": "时间冻住万物唯有一人独行其间",
    "summary": "全场景在剧烈动作瞬间定格凝固，唯独一处仍在继续活动。",
    "description": "飞溅的酒水凝成半空水晶，喧嚣的人群定格在挥手瞬间，唯独主角独自穿行其间或缓缓眨眼。仿佛时间被按下局部暂停键，把“众醉独醒”的孤独或神力奇观化到了极致。",
    "promptText": "Frozen In Motion, time and motion technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/time-and-motion/frozen-in-motion.mp4",
        "caption": "动态凝固 Frozen In Motion 标准示例",
        "note": "时间冻住万物唯有一人独行其间"
      }
    ]
  },
  {
    "id": "vs-long-take",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "长镜头凝视 Long Take",
    "vsSubcat": "time-and-motion",
    "dimensions": [
      "editing",
      "movement"
    ],
    "tagline": "拒绝剪辑让时间物理重量实打实压来",
    "summary": "单个镜头持续时长远超常规节奏，全程不切一刀。",
    "description": "当全片都在高速剪辑时，一个迟迟不肯切走的长镜头会逼迫观众开始切身感受“时间流逝的厚度”。人物的窘迫、耐力极限与真实环境的连续性，在无处遁形的凝视中被无限放大。",
    "promptText": "Long Take, time and motion technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/time-and-motion/long-take.mp4",
        "caption": "长镜头凝视 Long Take 标准示例",
        "note": "拒绝剪辑让时间物理重量实打实压来"
      }
    ]
  },
  {
    "id": "vs-low-shutter",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "低速快门拖影 Low Shutter",
    "vsSubcat": "time-and-motion",
    "dimensions": [
      "vfx"
    ],
    "tagline": "慢门拖出灵魂出窍般的迷离光轨",
    "summary": "以极低快门速度延长单帧曝光，将运动物体拖曳成残影轨迹。",
    "description": "慢速快门令每一帧都在底片上多敞开一倍时间，飞奔的身影、摇晃的霓虹纷纷化作流淌的丝绸光带。王家卫式的迷离拖影让世界呈现出宿醉、躁动或时间失序的浪漫梦幻感。",
    "promptText": "Low Shutter, time and motion technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/time-and-motion/low-shutter.mp4",
        "caption": "低速快门拖影 Low Shutter 标准示例",
        "note": "慢门拖出灵魂出窍般的迷离光轨"
      }
    ]
  },
  {
    "id": "vs-infinite-loop",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "无缝无限循环 Infinite Loop",
    "vsSubcat": "time-and-motion",
    "dimensions": [
      "vfx"
    ],
    "tagline": "首尾完美咬合构建永无尽头的时空",
    "summary": "镜头尾帧与首帧严丝合缝重合，实现毫无接缝的永恒循环。",
    "description": "最后一帧的光影、人物姿态乃至尘埃轨迹都精确回到起始瞬间，令观众永远找不到循环的接缝。既像一件精巧的莫比乌斯视觉工艺品，也常被用来隐喻无法逃脱的宿命闭环。",
    "promptText": "Infinite Loop, time and motion technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/time-and-motion/infinite-loop.mp4",
        "caption": "无缝无限循环 Infinite Loop 标准示例",
        "note": "首尾完美咬合构建永无尽头的时空"
      }
    ]
  },
  {
    "id": "vs-moonwalk",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "逆向滑步 Moonwalk",
    "vsSubcat": "time-and-motion",
    "dimensions": [
      "vfx"
    ],
    "tagline": "步态与位移反拧的违和漂浮魔术",
    "summary": "双腿呈现向前迈步的姿态，整个躯体却反常地向后滑行移动。",
    "description": "迈步的机械方向与身体真实位移完全相悖，瞬间欺骗大脑对摩擦力和重力的直觉。这种违背物理常理的滑步不仅带着流行文化经典印记，也能轻松营造梦游或时空错乱的超现实趣味。",
    "promptText": "Moonwalk, time and motion technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/time-and-motion/moonwalk.mp4",
        "caption": "逆向滑步 Moonwalk 标准示例",
        "note": "步态与位移反拧的违和漂浮魔术"
      }
    ]
  },
  {
    "id": "vs-one-er",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "一镜到底 One Er",
    "vsSubcat": "time-and-motion",
    "dimensions": [
      "movement",
      "editing"
    ],
    "tagline": "零剪辑实打实拼出精密编排狂想曲",
    "summary": "整场复杂调度由一个绝不间断的单镜头从头至尾完整拍完。",
    "description": "一镜到底强行保留了真实事件的物理时长与空间连续性，机位、灯光、群演乃至爆破必须像瑞士钟表般零失误咬合。观众在屏息凝神中体验到绝对无作弊的临场震撼与调度权威。",
    "promptText": "One Er, time and motion technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/time-and-motion/one-er.mp4",
        "caption": "一镜到底 One Er 标准示例",
        "note": "零剪辑实打实拼出精密编排狂想曲"
      }
    ]
  },
  {
    "id": "vs-stutter",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "跳帧顿挫 Stutter",
    "vsSubcat": "time-and-motion",
    "dimensions": [
      "vfx"
    ],
    "tagline": "抽掉丝滑感强行把运动切成脉冲节拍",
    "summary": "通过重复特定画帧令流畅动作变成一顿一顿的卡顿行进。",
    "description": "抽去运动的顺滑连贯，强行令每个动作踩着粗粝的节拍一格格顿挫前进。像老式卡带的电流脉冲，在 MV 舞步、机械故障或紧张压抑的心跳瞬间能释放出极强的律动感。",
    "promptText": "Stutter, time and motion technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/time-and-motion/stutter.mp4",
        "caption": "跳帧顿挫 Stutter 标准示例",
        "note": "抽掉丝滑感强行把运动切成脉冲节拍"
      }
    ]
  },
  {
    "id": "vs-timelapse-glam",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "静中动延时人像 Timelapse Glam",
    "vsSubcat": "time-and-motion",
    "dimensions": [
      "vfx",
      "composition"
    ],
    "tagline": "乱世飞逝人潮中独自笃定静止的主角",
    "summary": "主体保持锐利静止，身后川流的人群或云光则呈延时狂飙。",
    "description": "主角在十字路口纹丝不动（或极慢动作表演），而身边白昼转入黑夜、人群化作残影洪流。高反差的时间流速对比瞬间将主角托举成世界风暴眼中唯一清醒、孤独或掌控时间的存在。",
    "promptText": "Timelapse Glam, time and motion technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/time-and-motion/timelapse-glam.mp4",
        "caption": "静中动延时人像 Timelapse Glam 标准示例",
        "note": "乱世飞逝人潮中独自笃定静止的主角"
      }
    ]
  },
  {
    "id": "vs-step-printing",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "抽帧拖影 Step Printing",
    "vsSubcat": "time-and-motion",
    "dimensions": [
      "vfx",
      "movement"
    ],
    "tagline": "跳帧与慢门拖尾交织的香港文艺魂",
    "summary": "融合抽帧重复与慢快门曝光，令动作既顿挫又拖拽长长残影。",
    "description": "通过低帧率拍摄再逐格复制补帧，动作既带着卡顿破碎的跃动感，又拖曳出如梦似幻的拖尾残影。这种标志性的胶片暗房绝活能在一秒内唤醒浓郁的都市忧郁与怀旧情绪。",
    "promptText": "Step Printing, time and motion technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/time-and-motion/step-printing.mp4",
        "caption": "抽帧拖影 Step Printing 标准示例",
        "note": "跳帧与慢门拖尾交织的香港文艺魂"
      }
    ]
  },
  {
    "id": "vs-time-lapse",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "延时摄影 Time Lapse",
    "vsSubcat": "time-and-motion",
    "dimensions": [
      "vfx"
    ],
    "tagline": "折叠数小时时光让万物疯长演进",
    "summary": "以固定间隔长时采样压缩，将肉眼难察的缓慢变化化作飞奔动态。",
    "description": "几小时的云卷云舒、花蕾绽放或工地拔地而起被压缩进短短十秒。延时摄影赋予人类超越生物时间尺度的双眼，让我们得以亲眼目睹日夜交替、城市呼吸的宏伟律动。",
    "promptText": "Time Lapse, time and motion technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/time-and-motion/time-lapse.mp4",
        "caption": "延时摄影 Time Lapse 标准示例",
        "note": "折叠数小时时光让万物疯长演进"
      }
    ]
  },
  {
    "id": "vs-stop-motion",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "定格动画 Stop Motion",
    "vsSubcat": "time-and-motion",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "逐格摆拍赋予想象中触手可及的材质魂",
    "summary": "逐帧微调实体模型摆拍并串联成片，动作自带手工跳跃感。",
    "description": "每一秒都是摄影师在案头挪动廿四次的汗水结晶，黏土上的指纹、织物绒毛与微小卡顿感毫无掩饰地保留在银幕上。那种“摸得着温度”的笨拙手工魅力，是纯 CG 永远无法替代的浪漫。",
    "promptText": "Stop Motion, time and motion technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/time-and-motion/stop-motion.mp4",
        "caption": "定格动画 Stop Motion 标准示例",
        "note": "逐格摆拍赋予想象中触手可及的材质魂"
      }
    ]
  },
  {
    "id": "vs-timelapse-human",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "人群流光延时 Timelapse Human",
    "vsSubcat": "time-and-motion",
    "dimensions": [
      "vfx",
      "composition"
    ],
    "tagline": "个体消融为城市血管里流动的虚影",
    "summary": "人类活动在长曝光延时中化作飘忽流光，而坚固建筑稳如泰山。",
    "description": "街道上的具体面孔彻底抹去，化成一束束奔涌的色带穿过稳固静止的钢筋水泥。这既直观展现了现代都市的脉搏与规模，又带着一丝“个人在宏大时空里微不足道”的冷峻感伤。",
    "promptText": "Timelapse Human, time and motion technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/time-and-motion/timelapse-human.mp4",
        "caption": "人群流光延时 Timelapse Human 标准示例",
        "note": "个体消融为城市血管里流动的虚影"
      }
    ]
  },
  {
    "id": "vs-timelapse-landscape",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "风光流云延时 Timelapse Landscape",
    "vsSubcat": "time-and-motion",
    "dimensions": [
      "vfx",
      "composition"
    ],
    "tagline": "苍穹狂飙与大地永恒不动的史诗对话",
    "summary": "天幕云海与光影以极高速度飞驰掠过纹丝不动的辽阔山河。",
    "description": "云瀑倾泻过山脊，星河横跨戈壁，阳光在谷底急速迁移，唯有巍峨山峦恒久屹立。动态天象与静态地貌之间的极端对比，无需任何台词便能奏响大自然磅礴的时空史诗。",
    "promptText": "Timelapse Landscape, time and motion technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/time-and-motion/timelapse-landscape.mp4",
        "caption": "风光流云延时 Timelapse Landscape 标准示例",
        "note": "苍穹狂飙与大地永恒不动的史诗对话"
      }
    ]
  },
  {
    "id": "vs-reverse-motion",
    "tier": "basic",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "倒放运动 Reverse Motion",
    "vsSubcat": "time-and-motion",
    "dimensions": [
      "vfx"
    ],
    "tagline": "违背因果律让碎片重归完整的魔幻时间",
    "summary": "全片时间逆向倒流，令结果先于原因出现并还原物理破损。",
    "description": "泼出的水倒飞回玻璃杯，碎裂的瓷器自行拼合，浓烟乖乖退回火苗。粗暴逆转不可逆的热力学时间箭头，不仅充满如梦似幻的魔术感，也常用于隐喻悔恨、回溯或宿命重启。",
    "promptText": "Reverse Motion, time and motion technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/time-and-motion/reverse-motion.mp4",
        "caption": "倒放运动 Reverse Motion 标准示例",
        "note": "违背因果律让碎片重归完整的魔幻时间"
      }
    ]
  },
  {
    "id": "vs-2000s-paparazzi",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "千禧狗仔闪光灯 2000s Paparazzi",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "lighting",
      "color",
      "lens"
    ],
    "tagline": "硬调直闪揭开名流夜生活粗粝真相",
    "summary": "在暗夜中使用机顶硬闪光灯直打，抓拍出毫无准备的仓促质感。",
    "description": "强硬的机顶直闪将前景人脸拍得惨白泛油、背后夜色瞬间压死，再配上一丝红眼与狼狈躲闪的微表情。这种毫不讲究美化的突袭抓拍感，精准复刻了千禧年初小报娱乐的野生狂野。",
    "promptText": "2000s Paparazzi, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/2000s-paparazzi.jpg",
        "caption": "千禧狗仔闪光灯 2000s Paparazzi 标准示例",
        "note": "硬调直闪揭开名流夜生活粗粝真相"
      }
    ]
  },
  {
    "id": "vs-acid",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "迷幻酸蚀色散 Acid",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "color",
      "vfx"
    ],
    "tagline": "霓虹虹边沿轮廓疯狂游走的高能失控",
    "summary": "饱和度爆表的彩虹色边沿着主体轮廓剧烈分离并蠕动。",
    "description": "光学色散被推向狂野极端，画面本身似乎还待在原地，红绿蓝光谱却挣脱边界在物体边缘躁动游走。高对比荧光色泽与迷幻电音气质高度契合，带来扑面而来的感官刺激。",
    "promptText": "Acid, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/acid.jpg",
        "caption": "迷幻酸蚀色散 Acid 标准示例",
        "note": "霓虹虹边沿轮廓疯狂游走的高能失控"
      }
    ]
  },
  {
    "id": "vs-3d-render",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "三维 CG 渲染 3d Render",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "artStyle",
      "lighting"
    ],
    "tagline": "过分洁净的完美材质彰显数字原生感",
    "summary": "画面主动流露出计算机三维渲染的洁净反光，而非实拍光学感。",
    "description": "表面干净得一尘不染，材质倒角过于规整，折射与全局光计算得丝滑完美，毫无真实片场的灰尘与妥协。这种毫不掩饰“由电脑算出来”的数字美学，反倒自成一套酷炫的赛博风格。",
    "promptText": "3d Render, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/3d-render.jpg",
        "caption": "三维 CG 渲染 3d Render 标准示例",
        "note": "过分洁净的完美材质彰显数字原生感"
      }
    ]
  },
  {
    "id": "vs-blue-depth",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "深海幽蓝水下 Blue Depth",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "color",
      "lighting"
    ],
    "tagline": "孤身沉入深蓝水域仰望透光海面的窒息美",
    "summary": "人物置身深邃幽蓝水下，头顶远处水面透出微弱亮光。",
    "description": "漫无边际的深蓝海水包裹四肢，唯有头顶波光粼粼的水面标示着遥远的呼吸方向。色彩极度提纯为单一钴蓝，在宁静优雅之余散发出浓烈的孤绝、压抑或洗礼重生意味。",
    "promptText": "Blue Depth, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/blue-depth.jpg",
        "caption": "深海幽蓝水下 Blue Depth 标准示例",
        "note": "孤身沉入深蓝水域仰望透光海面的窒息美"
      }
    ]
  },
  {
    "id": "vs-broken-mirror",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "构图",
    "label": "碎镜裂像 Broken Mirror",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "composition",
      "vfx"
    ],
    "tagline": "错位镜片折射出多面撕裂的人格真相",
    "summary": "破碎镜面把同一个主体切割、折射成多张错位的局部映像。",
    "description": "一整块镜面炸裂成数十道锋利尖角，同一张脸在每块碎镜里朝着不同方向扭曲凝视。无需多余台词，这种物理上的碎裂同框便足以直接宣告内心崩塌、欺骗或身份多重分裂。",
    "promptText": "Broken Mirror, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/broken-mirror.jpg",
        "caption": "碎镜裂像 Broken Mirror 标准示例",
        "note": "错位镜片折射出多面撕裂的人格真相"
      }
    ]
  },
  {
    "id": "vs-comic",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "美式漫画分格 Comic",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "artStyle",
      "composition"
    ],
    "tagline": "重墨勾边与网点分镜框住纸上张力",
    "summary": "画面转化为带有粗黑边框、墨线勾勒与网点阴影的漫画页面。",
    "description": "整块银幕不再是单一窗口，而是被黑边分镜格切割重组，硬朗的墨线勾勒出块状阴影与印刷网点。动感瞬间被浓缩进纸媒语法里，将戏剧冲突推向极致的二次元酷爽张力。",
    "promptText": "Comic, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/comic.jpg",
        "caption": "美式漫画分格 Comic 标准示例",
        "note": "重墨勾边与网点分镜框住纸上张力"
      }
    ]
  },
  {
    "id": "vs-agamemnon",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "暖调写实油画 Agamemnon",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "artStyle",
      "color",
      "lighting"
    ],
    "tagline": "古典油画笔触为日常居室镀上史诗光泽",
    "summary": "以深沉温暖的古典写实油画笔触描绘寻常普通的室内空间。",
    "description": "把本该属于英雄加冕或圣经神话的厚重暖光、油画笔触与明暗雕塑感，倾注在平平无奇的卧室或餐桌一角。日常器物在历史画般的庄重凝视下，悄然生出一种沉静而伟大的生活史诗感。",
    "promptText": "Agamemnon, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/agamemnon.jpg",
        "caption": "暖调写实油画 Agamemnon 标准示例",
        "note": "古典油画笔触为日常居室镀上史诗光泽"
      }
    ]
  },
  {
    "id": "vs-akrill",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "高饱和厚涂丙烯 Akrill",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "artStyle",
      "color"
    ],
    "tagline": "浓烈笔触隆起质感撑起鲜活情绪张力",
    "summary": "以粗犷奔放、高饱和度的厚涂丙烯笔触重塑整个画面空间。",
    "description": "颜料不再是轻薄的着色，而是化作一道道有厚度、带肌理的实体笔触堆砌在视野里。狂放的高纯度色彩冲撞在一起，赋予每一寸空气滚烫炙热、近乎呐喊的生命情绪。",
    "promptText": "Akrill, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/akrill.jpg",
        "caption": "高饱和厚涂丙烯 Akrill 标准示例",
        "note": "浓烈笔触隆起质感撑起鲜活情绪张力"
      }
    ]
  },
  {
    "id": "vs-cold-vision",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "冰封冷暖对冲 Cold Vision",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "color",
      "lighting"
    ],
    "tagline": "极致冰雪蓝灰里唯一炙热跳动的人脸",
    "summary": "一抹暖色人物面孔在极度冰冷褪色的世界里灼灼燃烧。",
    "description": "周围的天地被抽干成近乎死寂的冰蓝灰白，唯有面庞保留着鲜活滚烫的暖调血色。极端的冷暖色温撕裂包办了全部叙事张力——在这冰封世界里，她是唯一活着的余温。",
    "promptText": "Cold Vision, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/cold-vision.jpg",
        "caption": "冰封冷暖对冲 Cold Vision 标准示例",
        "note": "极致冰雪蓝灰里唯一炙热跳动的人脸"
      }
    ]
  },
  {
    "id": "vs-canvas",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "画布油画肌理 Canvas",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "artStyle",
      "color"
    ],
    "tagline": "清晰可见的亚麻布纹与堆叠油彩触感",
    "summary": "整幅影像呈现出亚麻画布编织纹理与真实颜料涂抹质感。",
    "description": "画面彻底摆脱摄影的平滑冰冷，化作一件挂在墙上的实体美术品：亚麻布的经纬纹理、画刀刮痕与干涸油彩清晰可辨。它赋予瞬间流动的光影以跨越世纪的典藏厚重感。",
    "promptText": "Canvas, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/canvas.jpg",
        "caption": "画布油画肌理 Canvas 标准示例",
        "note": "清晰可见的亚麻布纹与堆叠油彩触感"
      }
    ]
  },
  {
    "id": "vs-flash-comic",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "闪光灯漫画混剪 Flash Comic",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "artStyle",
      "lighting",
      "editing"
    ],
    "tagline": "狂轰滥炸的聚光闪耀撞碎静态漫画框",
    "summary": "硬朗美漫墨线分镜与高频爆闪的镁光灯动态激烈对撞。",
    "description": "人物在粗黑轮廓与色块漫画风的描绘下，迎着一排新闻摄影机的疯狂频闪亮起刺眼白光。静态纸面印刷感被爆闪撕得粉碎，呈现出既二次元又充满巨星风暴的狂躁潮流张力。",
    "promptText": "Flash Comic, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/flash-comic.jpg",
        "caption": "闪光灯漫画混剪 Flash Comic 标准示例",
        "note": "狂轰滥炸的聚光闪耀撞碎静态漫画框"
      }
    ]
  },
  {
    "id": "vs-fairytale-castle",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "雪夜童话城堡 Fairytale Castle",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "lighting",
      "color",
      "artStyle"
    ],
    "tagline": "尖塔覆雪暖窗微亮的绘本式幻想奇境",
    "summary": "宛如绘本插画般落满白雪的童话古堡城镇，散发柔和梦幻光影。",
    "description": "尖顶高耸入云超出真实建筑常理，厚实白雪覆盖着高低错落的陡峭屋檐，格窗内透出橘黄温暖炉火。浓厚的插画童话滤镜瞬间消解现实重力，把观者拉进远离尘嚣的冬夜传说。",
    "promptText": "Fairytale Castle, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/fairytale-castle.jpg",
        "caption": "雪夜童话城堡 Fairytale Castle 标准示例",
        "note": "尖塔覆雪暖窗微亮的绘本式幻想奇境"
      }
    ]
  },
  {
    "id": "vs-hand-paint",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "手绘笔触覆写 Hand Paint",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "artStyle",
      "vfx"
    ],
    "tagline": "画笔在眼前实时涂抹改写实拍影像",
    "summary": "一只画笔在观众注视下实时涂刷实拍画面，留下浓重彩绘笔触。",
    "description": "观众不只是看到成品，而是亲眼目睹现实照片在面前被画笔“覆盖重造”。每一道扫过的湿润颜料都在拆解实拍物理规律，将作品的创作过程本身变成最动人的视觉魔术。",
    "promptText": "Hand Paint, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/hand-paint.jpg",
        "caption": "手绘笔触覆写 Hand Paint 标准示例",
        "note": "画笔在眼前实时涂抹改写实拍影像"
      }
    ]
  },
  {
    "id": "vs-marble",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "白大理石雕塑 Marble",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "artStyle",
      "lighting"
    ],
    "tagline": "血肉定格为温润冷峻的卡拉拉白石",
    "summary": "人物姿态彻底凝固并转化为带有细腻纹理的洁白大理石雕塑。",
    "description": "呼吸停止、布料褶皱化作冰冷石刻，原本温热的血肉瞬间具备了历经千年的重量与冷峻光洁的表面。把瞬息即逝的人物动态升格为古典博物馆藏品，兼具神性与死寂之美。",
    "promptText": "Marble, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/marble.jpg",
        "caption": "白大理石雕塑 Marble 标准示例",
        "note": "血肉定格为温润冷峻的卡拉拉白石"
      }
    ]
  },
  {
    "id": "vs-magazine",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "时尚杂志大片 Magazine",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "lighting",
      "composition",
      "color"
    ],
    "tagline": "精密造型的封面级光影与高冷态度",
    "summary": "精雕细琢的高级布光、饱和色调与笃定造型带来浓烈时尚画报感。",
    "description": "每一根发丝的走势、衣料垂坠角度与高光落点都显得“一切尽在掌控”。这种毫不掩饰人工雕琢的精致排场，自带顶级时尚大刊封面的高傲气息与强势视觉说服力。",
    "promptText": "Magazine, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/magazine.jpg",
        "caption": "时尚杂志大片 Magazine 标准示例",
        "note": "精密造型的封面级光影与高冷态度"
      }
    ]
  },
  {
    "id": "vs-lava",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "熔岩裂壳发光体 Lava",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "vfx",
      "lighting",
      "color"
    ],
    "tagline": "焦黑石壳裂隙中奔涌炽白岩浆的毁灭力",
    "summary": "主体身披龟裂的黑曜石外壳，裂缝深处渗出滚烫炽烈的熔岩火光。",
    "description": "主体仿佛一座即将喷发的活火山，冷却的暗黑硬壳下翻涌着刺眼橙红流火。强烈的明暗内部自发光反差在画面里炸裂开来，散发着既原始野蛮又充满毁灭能量的视觉震慑。",
    "promptText": "Lava, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/lava.jpg",
        "caption": "熔岩裂壳发光体 Lava 标准示例",
        "note": "焦黑石壳裂隙中奔涌炽白岩浆的毁灭力"
      }
    ]
  },
  {
    "id": "vs-ink-riot",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "狂草水墨爆裂 Ink Riot",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "artStyle",
      "vfx"
    ],
    "tagline": "泼墨飞白与浓烟炸开东方狂放杀气",
    "summary": "浓黑泼墨笔触与彩烟如狂风暴雨般从主体四周爆裂扩散。",
    "description": "疾风骤雨般的枯笔飞白、四溅的墨滴与缭绕彩烟伴随动作猛然炸裂，将肉眼看不见的内力、怒火或杀意具象为铺天盖地的视觉轨迹。极具新派国风与潮流动作片爆发力。",
    "promptText": "Ink Riot, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/ink-riot.jpg",
        "caption": "狂草水墨爆裂 Ink Riot 标准示例",
        "note": "泼墨飞白与浓烟炸开东方狂放杀气"
      }
    ]
  },
  {
    "id": "vs-lsd",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "迷幻致幻扭曲 Lsd",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "color",
      "vfx",
      "lens"
    ],
    "tagline": "墙体融化色块拖尾的感官全面解体",
    "summary": "整个空间开始剧烈蠕动扭曲，色彩拖出长尾，秩序全面瓦解。",
    "description": "坚固的房间不再守规矩：墙面如同液态水银般呼吸变形，移动手臂身后拖拽出万花筒般的彩虹残影，边缘拉扯得支离破碎。它是电影语言模拟意识迷失、狂欢或精神崩塌的极端手段。",
    "promptText": "Lsd, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/lsd.jpg",
        "caption": "迷幻致幻扭曲 Lsd 标准示例",
        "note": "墙体融化色块拖尾的感官全面解体"
      }
    ]
  },
  {
    "id": "vs-knights-diary",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "中世纪手抄本画框 Knights Diary",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "artStyle",
      "composition"
    ],
    "tagline": "泛黄羊皮纸卷轴镶嵌着古朴手绘边饰",
    "summary": "画面被镶嵌在带有精美花纹边框的泛黄古旧手抄本页面之内。",
    "description": "影像主动退缩为画面中央的一方矩形图画，周围环绕着褪色的羊皮纸肌理、金箔卷草纹饰与哥特字体手记。极具历史厚重感与民间传说氛围，仿佛在亲手翻阅尘封百年的骑士日志。",
    "promptText": "Knights Diary, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/knights-diary.jpg",
        "caption": "中世纪手抄本画框 Knights Diary 标准示例",
        "note": "泛黄羊皮纸卷轴镶嵌着古朴手绘边饰"
      }
    ]
  },
  {
    "id": "vs-modern",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "构图",
    "label": "现代极简豪宅感 Modern",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "composition",
      "lighting",
      "color"
    ],
    "tagline": "大面积留白玻璃采光里透出的克制奢华",
    "summary": "以极简当代室内陈设、大片光洁表面与克制用色凸显高级感。",
    "description": "空旷得近乎冷酷的房间却一眼透着“昂贵”：巨幅落地玻璃引入自然天光，石材与原木表面不染纤尘，仅有一抹核心点缀色压阵。少即是多，极简构图本身就是权力与品味的无声炫耀。",
    "promptText": "Modern, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/modern.jpg",
        "caption": "现代极简豪宅感 Modern 标准示例",
        "note": "大面积留白玻璃采光里透出的克制奢华"
      }
    ]
  },
  {
    "id": "vs-multiverse",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "多重宇宙无限镜像 Multiverse",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "vfx",
      "composition"
    ],
    "tagline": "层层退远复制的自我打破单一现实",
    "summary": "同一空间与人物向远方无限复制延伸，形成层叠无尽的宇宙副本。",
    "description": "同一个动作、同一间屋子像镜厅般排山倒海向远处层层延伸，似乎存在着无数个微弱差异的平行自己。极具科幻哲学思辨美感，一眼便击碎了“唯一现实”的安全假象。",
    "promptText": "Multiverse, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/multiverse.jpg",
        "caption": "多重宇宙无限镜像 Multiverse 标准示例",
        "note": "层层退远复制的自我打破单一现实"
      }
    ]
  },
  {
    "id": "vs-noir",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "经典黑白黑色电影 Noir",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "lighting",
      "color"
    ],
    "tagline": "极致黑白比配给下的冷酷光影救赎",
    "summary": "纯黑白高反差影调、硬调侧光、湿漉路面与百叶窗条纹交织。",
    "description": "光在黑色世界里成了极其稀缺的配给品：面孔仅获一道冷酷硬光勾勒，其余大半空间沉入深渊黑洞。湿街的霓虹反光与切割人影的栅栏投影，将人性阴暗面衬托得格外锋利绝望。",
    "promptText": "Noir, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/noir.jpg",
        "caption": "经典黑白黑色电影 Noir 标准示例",
        "note": "极致黑白比配给下的冷酷光影救赎"
      }
    ]
  },
  {
    "id": "vs-monet-muse",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "莫奈印象派碎光 Monet Muse",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "artStyle",
      "lighting",
      "color"
    ],
    "tagline": "光影拆解成跳跃色点的柔和诗意",
    "summary": "以印象派细碎轻盈的色块笔触取代硬朗轮廓，专注捕捉光色流转。",
    "description": "画笔不再执着于勾勒具体物体的坚硬边缘，而是将阳光、水面与微风拆解成无数相互呼应的小块粉紫青绿彩点。画面如同在视网膜上轻轻震颤，流动着浪漫慵懒的午后光晕。",
    "promptText": "Monet Muse, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/monet-muse.jpg",
        "caption": "莫奈印象派碎光 Monet Muse 标准示例",
        "note": "光影拆解成跳跃色点的柔和诗意"
      }
    ]
  },
  {
    "id": "vs-orbital-presence",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "近地轨道失重漫步 Orbital Presence",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "movement",
      "lighting",
      "vfx"
    ],
    "tagline": "弧形蔚蓝行星脚下静静流转的宇宙孤寂",
    "summary": "孤身漂浮在深邃漆黑的太空之中，脚下是弧度清晰的庞大行星。",
    "description": "深黑真空里没有任何杂音，唯独身下那道蔚蓝的星球弧线在缓缓转动。正是这抹宏伟的大气层微光，把人类宇航员的渺小脆弱与无边宇宙的壮丽敬畏同时钉在了观众心上。",
    "promptText": "Orbital Presence, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/orbital-presence.jpg",
        "caption": "近地轨道失重漫步 Orbital Presence 标准示例",
        "note": "弧形蔚蓝行星脚下静静流转的宇宙孤寂"
      }
    ]
  },
  {
    "id": "vs-paper",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "撕纸叠层遮罩 Paper",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "artStyle",
      "editing"
    ],
    "tagline": "毛糙纸缘切割出手工拼贴立体层次",
    "summary": "层层粗犷的撕裂纸张横亘于前景，透过破洞与裂隙窥见影像。",
    "description": "数层边缘毛糙泛白的撕裂卡纸挡在镜头与画面之间，像粗暴撕开的信封或日记内页，迫使观众从狭窄破口里窥视内部场景。浓郁的手作质感为影像注入锋利的反叛与碎裂记忆感。",
    "promptText": "Paper, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/paper.jpg",
        "caption": "撕纸叠层遮罩 Paper 标准示例",
        "note": "毛糙纸缘切割出手工拼贴立体层次"
      }
    ]
  },
  {
    "id": "vs-random-glow",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "散落暖光焦外圆斑 Random Glow",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "lens",
      "lighting"
    ],
    "tagline": "高低远近浮动的暖色光晕包裹梦境",
    "summary": "无数散落的暖色灯珠遍布远近空间，在浅景深下化作迷离光斑。",
    "description": "大大小小的暖黄光源错落悬挂在从镜头前几厘米到远景的各个纵深层，在浅景深下溶成柔和摇曳的圆形焦外光斑。它像一层金色的温暖迷雾包裹住主体，自带节日狂欢或温柔记忆滤镜。",
    "promptText": "Random Glow, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/random-glow.jpg",
        "caption": "散落暖光焦外圆斑 Random Glow 标准示例",
        "note": "高低远近浮动的暖色光晕包裹梦境"
      }
    ]
  },
  {
    "id": "vs-race-track",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "机位",
    "label": "赛道俯瞰动静对比 Race Track",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "angle",
      "movement",
      "vfx"
    ],
    "tagline": "静止人物居高俯视下方飙车流速反差",
    "summary": "人物稳立高处俯视下方环形赛道，静止主角与飞驰赛车形成对照。",
    "description": "高处的身影纹丝不动，而身下远处的弯道上赛车正化作道道残影呼啸过弯。极度冷静的静态凝视与底下狂飙的机械速度在同框内彼此映衬，轻易勾勒出掌控全局或抽离世俗的孤独气场。",
    "promptText": "Race Track, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/race-track.jpg",
        "caption": "赛道俯瞰动静对比 Race Track 标准示例",
        "note": "静止人物居高俯视下方飙车流速反差"
      }
    ]
  },
  {
    "id": "vs-pearl-earring",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "古典窗光肖像 Pearl Earring",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "lighting",
      "composition",
      "color"
    ],
    "tagline": "黑底单侧柔和窗光凝注出的油画神韵",
    "summary": "深沉暗底衬托下，一束侧方柔光如古典窗光般精准照亮人物面庞。",
    "description": "如维米尔名画般将背景沉入纯粹深暗，唯有一侧窗光温柔滑过鼻梁与眼眸，在耳畔或眼角留下一枚晶莹高光点。摒除一切现代噪点后，极度纯净的光影将瞬间神态定格为永恒古典美。",
    "promptText": "Pearl Earring, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/pearl-earring.jpg",
        "caption": "古典窗光肖像 Pearl Earring 标准示例",
        "note": "黑底单侧柔和窗光凝注出的油画神韵"
      }
    ]
  },
  {
    "id": "vs-origami",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "折纸立体世界 Origami",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "artStyle",
      "lighting"
    ],
    "tagline": "清晰折痕与硬朗平面拼叠出的脆弱天地",
    "summary": "世间万物皆由带着清晰折痕与锐利棱角的折叠纸片构筑而成。",
    "description": "山川、飞鸟乃至角色本身不再拥有圆滑曲面，而是由一块块平直几何纸面折叠咬合，连光线都在尖锐棱角上分明切开。充满东方手工匠气与轻盈脆弱的童话诗意。",
    "promptText": "Origami, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/origami.jpg",
        "caption": "折纸立体世界 Origami 标准示例",
        "note": "清晰折痕与硬朗平面拼叠出的脆弱天地"
      }
    ]
  },
  {
    "id": "vs-superstar",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "巨星闪光灯矩阵 Superstar",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "lighting",
      "vfx"
    ],
    "tagline": "万众瞩目下镁光灯齐闪的荣耀窒息感",
    "summary": "成排记者闪光灯齐齐对着镇定自若的主角爆裂闪烁，构筑强压气场。",
    "description": "密密麻麻的冷白爆闪灯墙本身就替观众说尽了一切：此刻全世界都在死死盯着你。刺目的白光不断冲击主角从容（或脆弱）的面孔，极具名利场红毯巅峰与现代名望异化的双面戏剧性。",
    "promptText": "Superstar, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/superstar.jpg",
        "caption": "巨星闪光灯矩阵 Superstar 标准示例",
        "note": "万众瞩目下镁光灯齐闪的荣耀窒息感"
      }
    ]
  },
  {
    "id": "vs-sketch",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "铅笔素描叠加 Sketch",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "artStyle",
      "vfx"
    ],
    "tagline": "未完成的铅笔草图与辅助线透出构思感",
    "summary": "实拍画面之上叠覆着半成品般的铅笔素描线条、排线与草稿痕迹。",
    "description": "影像大方袒露出创作“草稿阶段”的痕迹：结构辅助线、反复修改的炭笔排线以及尚未填色的空白处直接留在实景上。这种“正在被构思出来”的未完成感极富文艺气息与青春灵动。",
    "promptText": "Sketch, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/sketch.jpg",
        "caption": "铅笔素描叠加 Sketch 标准示例",
        "note": "未完成的铅笔草图与辅助线透出构思感"
      }
    ]
  },
  {
    "id": "vs-toxic",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "毒雾幽绿笼罩 Toxic",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "color",
      "lighting",
      "vfx"
    ],
    "tagline": "病态荧光绿雾吞噬身形仅留危险剪影",
    "summary": "浓稠诡异的荧光绿毒雾漫卷而来，吞没主体躯干仅剩模糊暗影。",
    "description": "带有强烈化学辐射警示感的病态荧光绿雾气弥漫全屏，主体虽然就在其中却大部隐于浓雾，只余一道威胁感十足的剪影。半遮半掩的可见度与刺目毒色瞬间点燃惊悚悬疑与末世危险气场。",
    "promptText": "Toxic, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/toxic.jpg",
        "caption": "毒雾幽绿笼罩 Toxic 标准示例",
        "note": "病态荧光绿雾吞噬身形仅留危险剪影"
      }
    ]
  },
  {
    "id": "vs-two-color",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "双色极简剥离 Two Color",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "color",
      "composition"
    ],
    "tagline": "全盘抽色仅留双色对撞成绝对宣言",
    "summary": "极度克制地将全画幅色彩削减至仅剩两种高反差纯色主导。",
    "description": "抽掉其余一切真实色彩，只留下黑与红、蓝与黄等两组极端对立色块主导视觉，画面便立刻脱离写实沦为高度抽象的观念表态。哪里有色、哪里是黑，每一寸用色都成了不容置疑的戏剧重锤。",
    "promptText": "Two Color, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/two-color.jpg",
        "caption": "双色极简剥离 Two Color 标准示例",
        "note": "全盘抽色仅留双色对撞成绝对宣言"
      }
    ]
  },
  {
    "id": "vs-ultraviolet",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "紫外荧光暗黑 Ultraviolet",
    "vsSubcat": "viral-looks",
    "dimensions": [
      "color",
      "lighting"
    ],
    "tagline": "纯黑暗夜里幽紫激发出耀眼荧光异色",
    "summary": "紫外暗光照明下，深黑底色中的白色衣物与荧光颜料耀眼绽放。",
    "description": "在近乎全黑的环境中唯有紫光暗涌，令普通色彩悉数隐形，只允许纯白织物、牙齿与特定荧光涂鸦幽幽发亮。这种极具迷幻电音派对与夜店异域感的视觉筛选，自带超脱常规的狂热魔力。",
    "promptText": "Ultraviolet, viral looks technique",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/ultraviolet.jpg",
        "caption": "紫外荧光暗黑 Ultraviolet 标准示例",
        "note": "纯黑暗夜里幽紫激发出耀眼荧光异色"
      }
    ]
  },
  {
    "id": "vs-colour-achromatic",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "无彩色系 Achromatic",
    "vsSubcat": "colour/harmony",
    "dimensions": [
      "color"
    ],
    "tagline": "零色相的纯粹黑白灰调",
    "summary": "剥离一切色相，仅凭黑、白与中性灰阶构建画面层次。",
    "description": "抽离色相干扰后，形态、明度反差与构图便成为视觉的绝对主宰。极简且耐看，常用于纪实摄影、建筑空间与极简主义海报设计。",
    "promptText": "Achromatic, harmony colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/harmony/achromatic.jpg",
        "caption": "无彩色系 Achromatic 标准示例",
        "note": "零色相的纯粹黑白灰调"
      }
    ]
  },
  {
    "id": "vs-colour-analogous",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "邻近色配色 Analogous",
    "vsSubcat": "colour/harmony",
    "dimensions": [
      "color"
    ],
    "tagline": "色相环上相邻色系的温柔共鸣",
    "summary": "选取色相环上相邻的三到四种颜色，营造天然和谐的视觉过渡。",
    "description": "相邻色系因共享底层色调而互不冲突，画面柔和流畅且富有秩序感。适合自然风光、品牌柔和视觉与需要舒缓情绪的界面设计。",
    "promptText": "Analogous, harmony colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/harmony/analogous.jpg",
        "caption": "邻近色配色 Analogous 标准示例",
        "note": "色相环上相邻色系的温柔共鸣"
      }
    ]
  },
  {
    "id": "vs-colour-complementary",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "互补色配色 Complementary",
    "vsSubcat": "colour/harmony",
    "dimensions": [
      "color"
    ],
    "tagline": "色环两端的极限张力对撞",
    "summary": "由色相环正对面的两组色彩构成，产生最强烈直接的视觉冲突。",
    "description": "对立色相相互推挤、彼此提纯，能瞬间拉满画面饱和度与戏剧张力。多用于主视觉海报、动作片海报或需要强焦点引导的商业广告。",
    "promptText": "Complementary, harmony colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/harmony/complementary.jpg",
        "caption": "互补色配色 Complementary 标准示例",
        "note": "色环两端的极限张力对撞"
      }
    ]
  },
  {
    "id": "vs-colour-limited-palette",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "限色色板 Limited Palette",
    "vsSubcat": "colour/harmony",
    "dimensions": [
      "color"
    ],
    "tagline": "克制选色带来的平面秩序美感",
    "summary": "严格限定少数几种固定色彩，通过极度克制的用色强化整体统一感。",
    "description": "源自早期套色印刷工艺的用色智慧，在有限色数中逼出结构与图形张力。常用于丝网版画、独立插画及强调识别度的品牌视觉。",
    "promptText": "Limited Palette, harmony colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/harmony/limited-palette.jpg",
        "caption": "限色色板 Limited Palette 标准示例",
        "note": "克制选色带来的平面秩序美感"
      }
    ]
  },
  {
    "id": "vs-colour-monochromatic",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "单色阶配色 Monochromatic",
    "vsSubcat": "colour/harmony",
    "dimensions": [
      "color"
    ],
    "tagline": "单一色相下的五阶明暗变奏",
    "summary": "围绕同一色相展开不同明度变化，完全依靠光影深浅区分画面层次。",
    "description": "取消色相对比后，光影、质感与构图节奏的作用被无限放大。整体高级统一、情绪纯粹，常见于极简时尚大片与高端产品视觉。",
    "promptText": "Monochromatic, harmony colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/harmony/monochromatic.jpg",
        "caption": "单色阶配色 Monochromatic 标准示例",
        "note": "单一色相下的五阶明暗变奏"
      }
    ]
  },
  {
    "id": "vs-colour-neutral-and-accent",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "中性底配点缀色 Neutral and Accent",
    "vsSubcat": "colour/harmony",
    "dimensions": [
      "color"
    ],
    "tagline": "沉稳底色中精准锁眼的一抹亮色",
    "summary": "以大面积中性灰调打底，仅在关键处点缀一抹高饱和焦点色彩。",
    "description": "这是视觉导流最直接的控制手法，消隐背景噪声以凸显唯一主角。广泛运用于电商主图、UI 核心按钮及电影局部留色调色。",
    "promptText": "Neutral And Accent, harmony colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/harmony/neutral-and-accent.jpg",
        "caption": "中性底配点缀色 Neutral and Accent 标准示例",
        "note": "沉稳底色中精准锁眼的一抹亮色"
      }
    ]
  },
  {
    "id": "vs-colour-split-complementary",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "分裂互补色 Split Complementary",
    "vsSubcat": "colour/harmony",
    "dimensions": [
      "color"
    ],
    "tagline": "保留对撞张力又避开刺眼冲突",
    "summary": "以一种主色搭配其互补色两侧的邻近色，兼具锐利对比与调和余地。",
    "description": "既承接了互补配色的戏剧张力，又有效化解了正面对撞的生硬与刺眼。层次比双色更灵动，常用于插画场景、包装设计与时尚排版。",
    "promptText": "Split Complementary, harmony colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/harmony/split-complementary.jpg",
        "caption": "分裂互补色 Split Complementary 标准示例",
        "note": "保留对撞张力又避开刺眼冲突"
      }
    ]
  },
  {
    "id": "vs-colour-tetradic",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "四色矩形配色 Tetradic",
    "vsSubcat": "colour/harmony",
    "dimensions": [
      "color"
    ],
    "tagline": "两组互补色交织的繁复交响",
    "summary": "同时引入两组互补色系，呈现信息量最饱满也最考验驾驭力的配色方案。",
    "description": "四组对比色能赋予画面极高的色彩丰度与活力，但极易失控显杂乱。通常需确定一主三辅的占比关系，多见于群像插画与节日视觉。",
    "promptText": "Tetradic, harmony colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/harmony/tetradic.jpg",
        "caption": "四色矩形配色 Tetradic 标准示例",
        "note": "两组互补色交织的繁复交响"
      }
    ]
  },
  {
    "id": "vs-colour-triadic",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "三等分色 Triadic",
    "vsSubcat": "colour/harmony",
    "dimensions": [
      "color"
    ],
    "tagline": "色相环三足鼎立的明快平衡",
    "summary": "在色相环上等距取三种色彩，兼顾高活力对比与几何般的均衡感。",
    "description": "三组均匀分布的色相天然覆盖全色域，使画面呈现出饱满且外放的节奏。非常适合儿童绘本、波普风格插画以及活力型潮流品牌设计。",
    "promptText": "Triadic, harmony colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/harmony/triadic.jpg",
        "caption": "三等分色 Triadic 标准示例",
        "note": "色相环三足鼎立的明快平衡"
      }
    ]
  },
  {
    "id": "vs-colour-warm-cool-split",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "冷暖分色 Warm Cool Split",
    "vsSubcat": "colour/harmony",
    "dimensions": [
      "color"
    ],
    "tagline": "暖光与冷影交织的物理空间感",
    "summary": "不依色相而按色温切分画面，遵循暖高光搭配冷阴影的真实光影法则。",
    "description": "模拟日光暖照与天光冷影的自然物理规律，不用刻意配色就能自带立体纵深。是影视调色、写实插画与棚拍人像最核心的布光基调。",
    "promptText": "Warm Cool Split, harmony colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/harmony/warm-cool-split.jpg",
        "caption": "冷暖分色 Warm Cool Split 标准示例",
        "note": "暖光与冷影交织的物理空间感"
      }
    ]
  },
  {
    "id": "vs-colour-alpine-snow",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "高山雪原 Alpine Snow",
    "vsSubcat": "colour/nature",
    "dimensions": [
      "color"
    ],
    "tagline": "高明度冷蓝灰构筑的凛冽雪光",
    "summary": "从纯白向冷板岩灰五级过渡，整体明度重心压在极浅的高光一端。",
    "description": "雪地并非死白，而是折射着天光的千百种冷蓝与浅灰。画面通透清冽、空气感十足，常用于户外冰雪广告、极简摄影与冬日主题视觉。",
    "promptText": "Alpine Snow, nature colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/nature/alpine-snow.jpg",
        "caption": "高山雪原 Alpine Snow 标准示例",
        "note": "高明度冷蓝灰构筑的凛冽雪光"
      }
    ]
  },
  {
    "id": "vs-colour-autumn-woodland",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "秋日林地 Autumn Woodland",
    "vsSubcat": "colour/nature",
    "dimensions": [
      "color"
    ],
    "tagline": "深棕树皮衬托下的琥珀金秋色",
    "summary": "以深褐为底承托红棕、琥珀与金黄，并留有一抹盛夏遗落的橄榄绿。",
    "description": "整组色彩落在色环同侧暖域，天然融洽且散发着温厚干燥的自然气息。非常适合户外生活品牌、咖啡烘焙包装及复古暖调秋景调色。",
    "promptText": "Autumn Woodland, nature colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/nature/autumn-woodland.jpg",
        "caption": "秋日林地 Autumn Woodland 标准示例",
        "note": "深棕树皮衬托下的琥珀金秋色"
      }
    ]
  },
  {
    "id": "vs-colour-brass-and-walnut",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "黄铜与胡桃木 Brass and Walnut",
    "vsSubcat": "colour/nature",
    "dimensions": [
      "color"
    ],
    "tagline": "随时间同步包浆的温润质感",
    "summary": "深沉木色攀升至暖调金属光泽，并以一抹米白提亮整个画面的呼吸感。",
    "description": "胡桃木与黄铜随岁月同步氧化沉淀，拼配在一起自带浑然天成的年代感与匠心格调。常见于高奢家居、复古器物摄影与男性精品视觉。",
    "promptText": "Brass And Walnut, nature colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/nature/brass-and-walnut.jpg",
        "caption": "黄铜与胡桃木 Brass and Walnut 标准示例",
        "note": "随时间同步包浆的温润质感"
      }
    ]
  },
  {
    "id": "vs-colour-concrete-and-moss",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "混凝土与苔藓 Concrete and Moss",
    "vsSubcat": "colour/nature",
    "dimensions": [
      "color"
    ],
    "tagline": "粗粝工业灰里生长出的湿润绿意",
    "summary": "四阶暖调水泥灰搭配两抹从潮湿缝隙中蔓生出的自然苔藓绿。",
    "description": "真实的混凝土从不单一，它带着水渍、斑驳与时间的痕迹。冷硬工业材质与柔软植被形成微妙对话，极契合当代建筑空间与侘寂美学。",
    "promptText": "Concrete And Moss, nature colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/nature/concrete-and-moss.jpg",
        "caption": "混凝土与苔藓 Concrete and Moss 标准示例",
        "note": "粗粝工业灰里生长出的湿润绿意"
      }
    ]
  },
  {
    "id": "vs-colour-deep-ocean",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "深海潜流 Deep Ocean",
    "vsSubcat": "colour/nature",
    "dimensions": [
      "color"
    ],
    "tagline": "从幽暗墨黑攀升至青蓝浪沫",
    "summary": "由近乎纯黑的深渊一路过渡至蓝绿色调，顶端仅点缀一丝苍白浪花。",
    "description": "海水越深越先吸收暖色光谱，只留下幽邃冷寂的蓝绿层次。色调沉静、神秘且极具纵深压力感，常用于海洋纪录片、潜行题材与科技暗黑风。",
    "promptText": "Deep Ocean, nature colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/nature/deep-ocean.jpg",
        "caption": "深海潜流 Deep Ocean 标准示例",
        "note": "从幽暗墨黑攀升至青蓝浪沫"
      }
    ]
  },
  {
    "id": "vs-colour-desert-sand",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "荒漠流沙 Desert Sand",
    "vsSubcat": "colour/nature",
    "dimensions": [
      "color"
    ],
    "tagline": "干燥日光晒白后的赭石与沙丘",
    "summary": "浅沙色与暖陶土为主体，由灰绿灌木与晒得发白的天空压住画面边界。",
    "description": "空气毫无水汽时，烈日会将万物的鲜艳抽干成干爽低饱和的大地色调。自带苍茫粗粝的公路片质感，适用于极简户外服饰与荒野影视调色。",
    "promptText": "Desert Sand, nature colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/nature/desert-sand.jpg",
        "caption": "荒漠流沙 Desert Sand 标准示例",
        "note": "干燥日光晒白后的赭石与沙丘"
      }
    ]
  },
  {
    "id": "vs-colour-raw-linen",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "本色亚麻 Raw Linen",
    "vsSubcat": "colour/nature",
    "dimensions": [
      "color"
    ],
    "tagline": "未染织物的纯粹自然纤维灰阶",
    "summary": "六阶未经漂染的天然纤维色调，从浅亚麻白延伸至深沉的原棕褐。",
    "description": "极窄的色域与微弱的色相倾向，让整组色板透出安静、朴素且可触碰的手作呼吸感。常见于可持续环保品牌、有机护肤包装与日系极简排版。",
    "promptText": "Raw Linen, nature colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/nature/raw-linen.jpg",
        "caption": "本色亚麻 Raw Linen 标准示例",
        "note": "未染织物的纯粹自然纤维灰阶"
      }
    ]
  },
  {
    "id": "vs-colour-sea-glass",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "海玻璃 Sea Glass",
    "vsSubcat": "colour/nature",
    "dimensions": [
      "color"
    ],
    "tagline": "海浪磨砂后的柔雾绿与浅天蓝",
    "summary": "以磨砂粉绿和柔蓝为基调，揉入一抹琥珀棕与微带粉感的灰白。",
    "description": "玻璃经海水长年冲刷褪去锐利通透，仅剩被盐雾浸润的柔和半透明色泽。清雅治愈又带点怀旧温度，多用于文创包装、轻食品牌与清新插画。",
    "promptText": "Sea Glass, nature colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/nature/sea-glass.jpg",
        "caption": "海玻璃 Sea Glass 标准示例",
        "note": "海浪磨砂后的柔雾绿与浅天蓝"
      }
    ]
  },
  {
    "id": "vs-colour-spring-meadow",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "春日草甸 Spring Meadow",
    "vsSubcat": "colour/nature",
    "dimensions": [
      "color"
    ],
    "tagline": "嫩芽黄绿与花朵粉撞出的生机",
    "summary": "四层由浅入深的草绿铺陈底色，间杂毛茛黄与三叶草粉的鲜活跳色。",
    "description": "初生新叶天然比老叶更偏黄绿，这种微小的色相偏移瞬间就能唤起春意。明亮轻盈、充满呼吸感，适合田园主题插画、母婴视觉与季节限定设计。",
    "promptText": "Spring Meadow, nature colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/nature/spring-meadow.jpg",
        "caption": "春日草甸 Spring Meadow 标准示例",
        "note": "嫩芽黄绿与花朵粉撞出的生机"
      }
    ]
  },
  {
    "id": "vs-colour-terracotta",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "红陶土 Terracotta",
    "vsSubcat": "colour/nature",
    "dimensions": [
      "color"
    ],
    "tagline": "自带泥土触感的六阶赤陶深浅",
    "summary": "围绕单一黏土色展开六阶明暗，从湿润泥浆过渡到烧结后的深褐棕。",
    "description": "红陶是少数既是色彩又是材质的表达，观者看到颜色便能感知粗陶的温热颗粒。质感醇厚质朴，常用于地中海风视觉、手工艺品牌与餐饮空间。",
    "promptText": "Terracotta, nature colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/nature/terracotta.jpg",
        "caption": "红陶土 Terracotta 标准示例",
        "note": "自带泥土触感的六阶赤陶深浅"
      }
    ]
  },
  {
    "id": "vs-colour-verdigris",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "铜绿锈迹 Verdigris",
    "vsSubcat": "colour/nature",
    "dimensions": [
      "color"
    ],
    "tagline": "时间在青铜表面留下的氧化色层",
    "summary": "四层斑驳的铜绿铜青色，覆盖在原本裸露的青铜与黄铜金属基底之上。",
    "description": "这是自然色彩中独特的化学反应产物，记录着空气与湿气雕刻金属的过程。古典、冷峻且饱含岁月分量，适用于博物馆视觉、奇幻概念与复古包装。",
    "promptText": "Verdigris, nature colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/nature/verdigris.jpg",
        "caption": "铜绿锈迹 Verdigris 标准示例",
        "note": "时间在青铜表面留下的氧化色层"
      }
    ]
  },
  {
    "id": "vs-colour-volcanic-basalt",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "火山玄武岩 Volcanic Basalt",
    "vsSubcat": "colour/nature",
    "dimensions": [
      "color"
    ],
    "tagline": "焦黑岩灰深处迸发的余烬微光",
    "summary": "四阶墨黑岩石与火山灰作底，被一抹余烬红与硫磺金瞬间点亮。",
    "description": "在极低明度的中性黑灰中嵌入高饱和炙热色点，造就极其险峻而灼热的对比。常用于硬核科幻概念、运动机能风视觉及强冲击力舞台舞美。",
    "promptText": "Volcanic Basalt, nature colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/nature/volcanic-basalt.jpg",
        "caption": "火山玄武岩 Volcanic Basalt 标准示例",
        "note": "焦黑岩灰深处迸发的余烬微光"
      }
    ]
  },
  {
    "id": "vs-colour-art-deco-gold-and-black",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "装饰艺术黑金 Art Deco Gold and Black",
    "vsSubcat": "colour/period",
    "dimensions": [
      "color"
    ],
    "tagline": "奢华几何线条下的鎏金与宝石光",
    "summary": "以沉稳纯黑和抛光金为主调，搭配象牙白与一抹宝石色避免流于俗套。",
    "description": "黑与金是表达奢华最凝练的语言，而宝石点缀色则赋予画面百年前大都会的摩登优雅。广泛用于高端酒水包装、酒店导视及复古华丽主视觉。",
    "promptText": "Art Deco Gold And Black, period colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/art-deco-gold-and-black.jpg",
        "caption": "装饰艺术黑金 Art Deco Gold and Black 标准示例",
        "note": "奢华几何线条下的鎏金与宝石光"
      }
    ]
  },
  {
    "id": "vs-colour-art-nouveau-sage",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "新艺术鼠尾草绿 Art Nouveau Sage",
    "vsSubcat": "colour/period",
    "dimensions": [
      "color"
    ],
    "tagline": "植物藤蔓间的灰调莫兰迪浪漫",
    "summary": "鼠尾草绿、柔紫红与古铜金全部降灰处理，安稳落于象牙白底色之上。",
    "description": "源自世纪末对手工艺术的回归，用温润低饱和的植物色调对抗工业冰冷感。典雅阴柔且富装饰性，常用于香氛礼盒、花艺品牌与复古插画。",
    "promptText": "Art Nouveau Sage, period colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/art-nouveau-sage.jpg",
        "caption": "新艺术鼠尾草绿 Art Nouveau Sage 标准示例",
        "note": "植物藤蔓间的灰调莫兰迪浪漫"
      }
    ]
  },
  {
    "id": "vs-colour-bauhaus-primaries",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "包豪斯三原色 Bauhaus Primaries",
    "vsSubcat": "colour/period",
    "dimensions": [
      "color"
    ],
    "tagline": "红黄蓝黑白构筑的现代功能秩序",
    "summary": "仅使用纯度饱满的红、黄、蓝三原色配以纯黑纯白，绝不掺杂多余色调。",
    "description": "包豪斯学派奉行基本几何与原色即一切视觉基石，摒弃一切装饰性矫饰。理性、明快且极具构成感，常见于设计展海报、文具产品与导视系统。",
    "promptText": "Bauhaus Primaries, period colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/bauhaus-primaries.jpg",
        "caption": "包豪斯三原色 Bauhaus Primaries 标准示例",
        "note": "红黄蓝黑白构筑的现代功能秩序"
      }
    ]
  },
  {
    "id": "vs-colour-constructivist-red",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "构成主义红黑 Constructivist Red",
    "vsSubcat": "colour/period",
    "dimensions": [
      "color"
    ],
    "tagline": "双色套印时代极具煽动性的呐喊",
    "summary": "廉价纸张上仅允许出现一抹正红与纯黑，拒绝任何第三种颜色介入。",
    "description": "最初源于双色滚筒印刷的成本妥协，却意外淬炼出极具力量感与政治张力的视觉语言。锐利果断、冲击力极强，适合先锋海报、摇滚唱片及实验排版。",
    "promptText": "Constructivist Red, period colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/constructivist-red.jpg",
        "caption": "构成主义红黑 Constructivist Red 标准示例",
        "note": "双色套印时代极具煽动性的呐喊"
      }
    ]
  },
  {
    "id": "vs-colour-eighties-neon",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "八零年代霓虹 Eighties Neon",
    "vsSubcat": "colour/period",
    "dimensions": [
      "color"
    ],
    "tagline": "黑夜荧幕里自行发光的品红与青",
    "summary": "高饱和品红与青色在纯黑底上刺眼发光，中间以紫罗兰过渡且无中性灰。",
    "description": "模拟霓虹灯管与显像管的主动发光质感，而非物体表面的漫反射光影。迷幻、复古未来且电子感爆棚，是蒸汽波、夜店视觉及合成器浪潮的标配。",
    "promptText": "Eighties Neon, period colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/eighties-neon.jpg",
        "caption": "八零年代霓虹 Eighties Neon 标准示例",
        "note": "黑夜荧幕里自行发光的品红与青"
      }
    ]
  },
  {
    "id": "vs-colour-fifties-atomic",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "五零年代原子风 Fifties Atomic",
    "vsSubcat": "colour/period",
    "dimensions": [
      "color"
    ],
    "tagline": "战后新材料催生的明快复古跳色",
    "summary": "绿松石蓝与珊瑚红铺在炭灰和奶油白之上，再以芥末黄承担视觉高音。",
    "description": "塑料、人造革与珐琅等战后新材料解放了日常色彩，带来了前所未有的轻快乐观。充满美式复古餐厅气息，多用于复古家电、咖啡馆及怀旧插画。",
    "promptText": "Fifties Atomic, period colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/fifties-atomic.jpg",
        "caption": "五零年代原子风 Fifties Atomic 标准示例",
        "note": "战后新材料催生的明快复古跳色"
      }
    ]
  },
  {
    "id": "vs-colour-medieval-manuscript",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "中世纪手抄本 Medieval Manuscript",
    "vsSubcat": "colour/period",
    "dimensions": [
      "color"
    ],
    "tagline": "羊皮纸上珍稀矿石碾磨的平涂华彩",
    "summary": "在未染色的羊皮纸底上，平涂群青蓝、朱砂红与闪烁的纯金箔片。",
    "description": "古时颜料极其稀缺珍贵，每一笔群青与朱砂都意味着不计成本的庄重与神圣。无透视的平涂结构透出浓厚仪式感，常见于古典纹样与幻想题材设定。",
    "promptText": "Medieval Manuscript, period colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/medieval-manuscript.jpg",
        "caption": "中世纪手抄本 Medieval Manuscript 标准示例",
        "note": "羊皮纸上珍稀矿石碾磨的平涂华彩"
      }
    ]
  },
  {
    "id": "vs-colour-memphis-clash",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "孟菲斯撞色 Memphis Clash",
    "vsSubcat": "colour/period",
    "dimensions": [
      "color"
    ],
    "tagline": "刻意违背好品味的叛逆波普狂欢",
    "summary": "刻意挑选互不搭调的四组亮色铺在白底上，由利落的黑色线条负责勾勒。",
    "description": "孟菲斯学派为反抗冷峻现代主义而生，用刺眼冲突与几何碎片制造戏谑活力。张扬、反叛且充满娱乐精神，适合潮玩包装、潮流快闪与年轻向平面。",
    "promptText": "Memphis Clash, period colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/memphis-clash.jpg",
        "caption": "孟菲斯撞色 Memphis Clash 标准示例",
        "note": "刻意违背好品味的叛逆波普狂欢"
      }
    ]
  },
  {
    "id": "vs-colour-nineties-cmyk",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "九零年代四色印刷 Nineties CMYK",
    "vsSubcat": "colour/period",
    "dimensions": [
      "color"
    ],
    "tagline": "桌面排版初兴时的原始叠印质感",
    "summary": "未经校色的青、品红、黄、黑四色油墨直接叠印，保留生猛原始网点。",
    "description": "桌面排版软件普及让非专业人士首次掌管印刷机，生硬的套印与溢色反倒成了九十年代地下杂志的独特签名。常用于复古街头服饰、独立刊物与亚文化海报。",
    "promptText": "Nineties Cmyk, period colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/nineties-cmyk.jpg",
        "caption": "九零年代四色印刷 Nineties CMYK 标准示例",
        "note": "桌面排版初兴时的原始叠印质感"
      }
    ]
  },
  {
    "id": "vs-colour-rococo-pastel",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "洛可可粉彩 Rococo Pastel",
    "vsSubcat": "colour/period",
    "dimensions": [
      "color"
    ],
    "tagline": "高明度低饱和的宫廷轻盈糖霜",
    "summary": "浅粉蓝、玫瑰粉与开心果绿全部减半调淡，借奶油白与烫金串联优雅。",
    "description": "洛可可配色几乎放弃了深暗部，所有色阶都轻飘飘地浮在明度最顶端。甜美、精致且毫无重量感，广泛应用于法式甜品包装、婚庆设计及古典优雅剧照。",
    "promptText": "Rococo Pastel, period colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/rococo-pastel.jpg",
        "caption": "洛可可粉彩 Rococo Pastel 标准示例",
        "note": "高明度低饱和的宫廷轻盈糖霜"
      }
    ]
  },
  {
    "id": "vs-colour-seventies-earth",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "七零年代大地色 Seventies Earth",
    "vsSubcat": "colour/period",
    "dimensions": [
      "color"
    ],
    "tagline": "褪去工业荧光后的温暖泥土怀旧",
    "summary": "牛油果绿、麦穗黄与焦橙压在深棕之上，所有色相都被拉向温暖的泥土调。",
    "description": "七十年代厌倦了前十年的刺眼塑料感，转向自然质朴且略显陈旧的暖黄偏色。极具胶片怀旧氛围与生活烟火气，是复古穿搭摄影与怀旧剧集的经典滤镜。",
    "promptText": "Seventies Earth, period colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/seventies-earth.jpg",
        "caption": "七零年代大地色 Seventies Earth 标准示例",
        "note": "褪去工业荧光后的温暖泥土怀旧"
      }
    ]
  },
  {
    "id": "vs-colour-sixties-pop",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "六零年代波普 Sixties Pop",
    "vsSubcat": "colour/period",
    "dimensions": [
      "color"
    ],
    "tagline": "荧光丝印技术引爆的平涂狂欢",
    "summary": "荧光粉、亮橙与青柠绿全饱和平涂，毫无中和色予以缓冲降温。",
    "description": "丝网印刷普及与荧光油墨诞生，让大众文化第一次拥有了近乎喧嚣的廉价鲜艳感。画面极度扁平且具有视觉侵略性，多见于波普海报、潮牌印花与潮流插画。",
    "promptText": "Sixties Pop, period colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/sixties-pop.jpg",
        "caption": "六零年代波普 Sixties Pop 标准示例",
        "note": "荧光丝印技术引爆的平涂狂欢"
      }
    ]
  },
  {
    "id": "vs-colour-ukiyo-e-indigo",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "浮世绘蓝版画 Ukiyo-e Indigo",
    "vsSubcat": "colour/period",
    "dimensions": [
      "color"
    ],
    "tagline": "江户木刻版画的靛蓝套印美学",
    "summary": "由深浅两组靛蓝撑起画面主调，仅用一抹土红与暗芥末黄作为点睛。",
    "description": "木版套印讲究一版一色，克制的色板清单却靠普鲁士蓝的冷峻层次撑起了壮阔意境。古朴典雅又利落分明，常用于东方美学插画、茶酒包装及新中式视觉。",
    "promptText": "Ukiyo E Indigo, period colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/ukiyo-e-indigo.jpg",
        "caption": "浮世绘蓝版画 Ukiyo-e Indigo 标准示例",
        "note": "江户木刻版画的靛蓝套印美学"
      }
    ]
  },
  {
    "id": "vs-colour-victorian-parlour",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "维多利亚客厅 Victorian Parlour",
    "vsSubcat": "colour/period",
    "dimensions": [
      "color",
      "lighting"
    ],
    "tagline": "煤气灯昏暗摇曳下的厚重天鹅绒",
    "summary": "酒红、墨绿与胡桃木深沉压暗，仅靠陈旧暗金充当微弱的亮度点缀。",
    "description": "煤气灯与蜡烛微弱的照明决定了维多利亚时代的幽暗基调，色彩沉郁浓稠、富含私密感。非常适合哥特风影视、古典侦探剧、精酿酒标与暗黑奢华风。",
    "promptText": "Victorian Parlour, period colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/victorian-parlour.jpg",
        "caption": "维多利亚客厅 Victorian Parlour 标准示例",
        "note": "煤气灯昏暗摇曳下的厚重天鹅绒"
      }
    ]
  },
  {
    "id": "vs-colour-y2k-chrome-and-ice",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "千禧铬银冰蓝 Y2K Chrome and Ice",
    "vsSubcat": "colour/period",
    "dimensions": [
      "color",
      "artStyle"
    ],
    "tagline": "千禧之交关于洁净未来的金属幻想",
    "summary": "拉丝银灰与冰晶蓝叠入淡淡丁香紫，呈现全方向漫反射的无影高光感。",
    "description": "千禧年流行将未来想象为无缝、无尘且闪耀的液态金属空间，冷冽却带着天真的乐观。广泛运用于当代潮流视觉、电子音乐封面与千禧复古风格网页。",
    "promptText": "Y2k Chrome And Ice, period colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/y2k-chrome-and-ice.jpg",
        "caption": "千禧铬银冰蓝 Y2K Chrome and Ice 标准示例",
        "note": "千禧之交关于洁净未来的金属幻想"
      }
    ]
  },
  {
    "id": "vs-colour-amber-and-cyan",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "琥珀橙与青蓝 Amber and Cyan",
    "vsSubcat": "colour/screen",
    "dimensions": [
      "color",
      "lighting"
    ],
    "tagline": "湿漉夜景中钠灯与霓虹的冷暖撕裂",
    "summary": "温暖的琥珀色光源切开冷冽青蓝夜雾，稳稳落在漆黑反光的潮湿地面上。",
    "description": "源自真实都市夜景中高压钠灯与冷光灯牌的物理色差，因此极具现实说服力。对比强烈又不失电影氛围，是赛博朋克与现代都市悬疑片最常用的银幕调色。",
    "promptText": "Amber And Cyan, screen colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/screen/amber-and-cyan.jpg",
        "caption": "琥珀橙与青蓝 Amber and Cyan 标准示例",
        "note": "湿漉夜景中钠灯与霓虹的冷暖撕裂"
      }
    ]
  },
  {
    "id": "vs-colour-anime-sky",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "动画苍穹 Anime Sky",
    "vsSubcat": "colour/screen",
    "dimensions": [
      "color"
    ],
    "tagline": "高饱和蔚蓝与洁白云朵的透明晴空",
    "summary": "深邃天青蓝高悬于手绘青草绿之上，留出大片纯洁无瑕的亮白积雨云。",
    "description": "动画里的天空往往比实拍照片更深邃通透，高反差纯白云团瞬间将盛夏的清爽感拉满。充满青春怀旧与理想化滤镜，常用于日系动漫场景与夏日饮品广告。",
    "promptText": "Anime Sky, screen colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/screen/anime-sky.jpg",
        "caption": "动画苍穹 Anime Sky 标准示例",
        "note": "高饱和蔚蓝与洁白云朵的透明晴空"
      }
    ]
  },
  {
    "id": "vs-colour-bubblegum-pop",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "泡泡糖波普 Bubblegum Pop",
    "vsSubcat": "colour/screen",
    "dimensions": [
      "color"
    ],
    "tagline": "舍弃重暗部的糖果粉蓝轻甜世界",
    "summary": "芭比粉领衔、天空蓝辅助，整个色板绝不允许出现低于中间调的深色。",
    "description": "刻意抽掉暗部意味着抹去沉重与现实引力，营造出漂浮、甜腻且毫无防备的梦幻氛围。常见于少女系美妆、流行 MV 美术及高甜度娱乐综艺视觉。",
    "promptText": "Bubblegum Pop, screen colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/screen/bubblegum-pop.jpg",
        "caption": "泡泡糖波普 Bubblegum Pop 标准示例",
        "note": "舍弃重暗部的糖果粉蓝轻甜世界"
      }
    ]
  },
  {
    "id": "vs-colour-digital-green",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "数字终端绿 Digital Green",
    "vsSubcat": "colour/screen",
    "dimensions": [
      "color"
    ],
    "tagline": "早期单色显像管投射的机械凝视",
    "summary": "纯黑背景上仅由单一绿色调铺展明暗，仿佛整幅画面全靠荧幕自发光。",
    "description": "全绿单色画面天然带有非人化的机器视角，令人联想到黑客终端、夜视仪与数据矩阵。冷酷、异化且充满科技惊悚感，是科幻片与赛博题材的标志性视觉。",
    "promptText": "Digital Green, screen colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/screen/digital-green.jpg",
        "caption": "数字终端绿 Digital Green 标准示例",
        "note": "早期单色显像管投射的机械凝视"
      }
    ]
  },
  {
    "id": "vs-colour-night-blue-magenta",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "夜蓝撞品红 Night Blue Magenta",
    "vsSubcat": "colour/screen",
    "dimensions": [
      "color"
    ],
    "tagline": "午夜靛蓝中被艳丽品红划破的暗夜",
    "summary": "深沉的靛蓝夜色作底，一束高饱和品红灯光斜斜切过并主宰视觉焦点。",
    "description": "靛蓝与品红在色环上既彼此亲近又能拉开清晰层次，造就出暧昧、迷幻且极具时尚感的都市夜色。常见于夜间人像棚拍、霓虹街拍调色与电子音乐视觉。",
    "promptText": "Night Blue Magenta, screen colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/screen/night-blue-magenta.jpg",
        "caption": "夜蓝撞品红 Night Blue Magenta 标准示例",
        "note": "午夜靛蓝中被艳丽品红划破的暗夜"
      }
    ]
  },
  {
    "id": "vs-colour-pastel-symmetry",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "粉彩对称 Pastel Symmetry",
    "vsSubcat": "colour/screen",
    "dimensions": [
      "color",
      "composition",
      "lighting"
    ],
    "tagline": "平光下宛如微缩模型的粉蜡童话",
    "summary": "柔粉蜡笔色在均匀平光下铺开，仅靠一抹克制的深暗色锚定画面重心。",
    "description": "粉彩色系极低的明度反差消解了空间冲突，让构图中的几何对称与微缩质感格外凸显。带有精致古怪的荒诞童话感，常见于高定审美喜剧片与艺术化广告。",
    "promptText": "Pastel Symmetry, screen colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/screen/pastel-symmetry.jpg",
        "caption": "粉彩对称 Pastel Symmetry 标准示例",
        "note": "平光下宛如微缩模型的粉蜡童话"
      }
    ]
  },
  {
    "id": "vs-colour-primary-gel-wash",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "三原色片光洗礼 Primary Gel Wash",
    "vsSubcat": "colour/screen",
    "dimensions": [
      "color",
      "lighting"
    ],
    "tagline": "暗室中用纯色灯光硬切出的立体空间",
    "summary": "在漆黑空间内打入高饱和纯色色片光，让每面墙体各自承接独立色相。",
    "description": "不依赖繁复布景，仅靠红绿蓝等高纯度彩色光束便能强行切割出强烈的纵深与情绪对立。极具先锋舞台感与张力，广泛用于现代舞美、MV 拍摄及潮流大片。",
    "promptText": "Primary Gel Wash, screen colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/screen/primary-gel-wash.jpg",
        "caption": "三原色片光洗礼 Primary Gel Wash 标准示例",
        "note": "暗室中用纯色灯光硬切出的立体空间"
      }
    ]
  },
  {
    "id": "vs-colour-red-and-green-glow",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "暖调红绿光影 Red and Green Glow",
    "vsSubcat": "colour/screen",
    "dimensions": [
      "color",
      "lighting"
    ],
    "tagline": "金黄滤镜调和出的复古浪漫红绿配",
    "summary": "暖红与墨绿在金黄微光的粘合下共处一室，所有高光与表面均维持暖调。",
    "description": "红绿本是刺眼的死对头，但当两者同时染上暖黄底色后，尖锐冲突便化作了浓郁沉醉的怀旧浪漫。常见于港风或法式复古文艺片、节日温情短片与胶片调色。",
    "promptText": "Red And Green Glow, screen colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/screen/red-and-green-glow.jpg",
        "caption": "暖调红绿光影 Red and Green Glow 标准示例",
        "note": "金黄滤镜调和出的复古浪漫红绿配"
      }
    ]
  },
  {
    "id": "vs-colour-sitcom-brights",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "情景剧明快色调 Sitcom Brights",
    "vsSubcat": "colour/screen",
    "dimensions": [
      "color",
      "lighting"
    ],
    "tagline": "无影棚拍下温暖鲜亮的日常客厅",
    "summary": "暖调原色铺在原木与奶油墙面上，均匀漫射布光确保画面毫无死角阴影。",
    "description": "为适应多机位连拍，棚拍喜剧摒弃了戏剧性暗角，用通透明亮且略带饱和的居家配色传递亲切松弛感。适合生活化商业广告、温馨家庭剧与轻松向内容封面。",
    "promptText": "Sitcom Brights, screen colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/screen/sitcom-brights.jpg",
        "caption": "情景剧明快色调 Sitcom Brights 标准示例",
        "note": "无影棚拍下温暖鲜亮的日常客厅"
      }
    ]
  },
  {
    "id": "vs-colour-steel-blue-grey",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "冷钢蓝灰 Steel Blue Grey",
    "vsSubcat": "colour/screen",
    "dimensions": [
      "color"
    ],
    "tagline": "抽干最后一丝暖意的冷峻工业荒原",
    "summary": "冰冷的蓝灰色系搭配一丝暗淡橄榄绿，整幅画面彻底剔除任何暖色温度。",
    "description": "不靠浓烈暗部，仅凭抽干暖色就能剥夺画面的所有舒适与亲近感，只余下疏离与压抑。常用于现代悬疑犯罪剧、冷峻职场题材与极地求生电影调色。",
    "promptText": "Steel Blue Grey, screen colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/screen/steel-blue-grey.jpg",
        "caption": "冷钢蓝灰 Steel Blue Grey 标准示例",
        "note": "抽干最后一丝暖意的冷峻工业荒原"
      }
    ]
  },
  {
    "id": "vs-colour-technicolor-three-strip",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "特艺彩色三色带 Technicolor Three-Strip",
    "vsSubcat": "colour/screen",
    "dimensions": [
      "color"
    ],
    "tagline": "染料转印留下的高纯度古典银幕华彩",
    "summary": "宝石红、祖母绿与宝蓝在亮白底上全开绽放，重现早期胶片印染的浓艳。",
    "description": "三条独立感光胶片经染料直接转印，赋予了黄金好莱坞银幕近乎油画般的醇厚饱和与清亮质感。鲜活、华丽且极具古典梦幻气息，多用于致敬经典电影的视觉调色。",
    "promptText": "Technicolor Three Strip, screen colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/screen/technicolor-three-strip.jpg",
        "caption": "特艺彩色三色带 Technicolor Three-Strip 标准示例",
        "note": "染料转印留下的高纯度古典银幕华彩"
      }
    ]
  },
  {
    "id": "vs-colour-warning-red",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "警示红 Warning Red",
    "vsSubcat": "colour/screen",
    "dimensions": [
      "color"
    ],
    "tagline": "铁灰世界里不容忽视的唯一危险信号",
    "summary": "冷硬的钢铁灰统治全局，仅留一抹刺目正红作为功能信号而非装饰。",
    "description": "灰底配红是人类工业与安全标识中最古老的视觉本能，视线无需引导便会瞬间锁定。紧张、肃杀且富有隐喻张力，常用于惊悚悬疑海报、战争纪实及工业 UI 告警。",
    "promptText": "Warning Red, screen colour style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/screen/warning-red.jpg",
        "caption": "警示红 Warning Red 标准示例",
        "note": "铁灰世界里不容忽视的唯一危险信号"
      }
    ]
  },
  {
    "id": "vs-photography-acros-100",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "富士 Acros 100",
    "vsSubcat": "photography/black-and-white-film",
    "dimensions": [
      "color"
    ],
    "tagline": "极细颗粒与平缓反差的夜拍利器",
    "summary": "颗粒极其细腻、反差平缓且长曝光几乎无倒易律失效的黑白胶片。",
    "description": "富士 Acros 100 是常见黑白卷中影调最平顺、颗粒最细腻的一款。凭借出色的暗部记录与近乎免疫倒易律失效的特性，它在长时间曝光下依然能稳住层次与锐度。",
    "promptText": "Acros 100, black and white film photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/black-and-white-film/acros-100.jpg",
        "caption": "富士 Acros 100 标准示例",
        "note": "极细颗粒与平缓反差的夜拍利器"
      }
    ]
  },
  {
    "id": "vs-photography-delta-3200",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "伊尔福 Delta 3200",
    "vsSubcat": "photography/black-and-white-film",
    "dimensions": [
      "color"
    ],
    "tagline": "粗犷团簇颗粒与暗光迫冲美学",
    "summary": "专为弱光迫冲设计的超高感光黑白胶片，呈粗粝团簇颗粒与柔和反差。",
    "description": "伊尔福 Delta 3200 以极具辨识度的大颗粒质感著称，反差偏低、暗部氛围浓郁。在极端弱光下迫冲使用，能赋予画面强烈的纪实粗粝感与夜间电影张力。",
    "promptText": "Delta 3200, black and white film photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/black-and-white-film/delta-3200.jpg",
        "caption": "伊尔福 Delta 3200 标准示例",
        "note": "粗犷团簇颗粒与暗光迫冲美学"
      }
    ]
  },
  {
    "id": "vs-photography-double-x-5222",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "柯达 Double-X 5222",
    "vsSubcat": "photography/black-and-white-film",
    "dimensions": [
      "color"
    ],
    "tagline": "经典银幕黑白电影的深邃胶片质感",
    "summary": "ISO 250 电影黑白负片，颗粒扎实明显且黑位深沉有力。",
    "description": "柯达 Double-X 5222 曾铸就无数经典黑白电影的银幕视觉。它拥有中等感光度、富有质感的可见颗粒与深邃浓郁的暗部黑位，灰阶过渡自带浓厚的戏剧银幕气息。",
    "promptText": "Double X 5222, black and white film photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/black-and-white-film/double-x-5222.jpg",
        "caption": "柯达 Double-X 5222 标准示例",
        "note": "经典银幕黑白电影的深邃胶片质感"
      }
    ]
  },
  {
    "id": "vs-photography-fp4-plus",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "伊尔福 FP4 Plus",
    "vsSubcat": "photography/black-and-white-film",
    "dimensions": [
      "color"
    ],
    "tagline": "均衡细腻的日光万能传统黑白卷",
    "summary": "ISO 125 传统颗粒黑白负片，颗粒细腻均匀、反差适中耐看。",
    "description": "作为伊尔福的中坚日光卷，FP4 Plus 在细腻颗粒、中等反差与丰富宽容度之间取得了经典平衡。它不事张扬却极度可靠，是风光、人像与日常纪实的通用基准之选。",
    "promptText": "Fp4 Plus, black and white film photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/black-and-white-film/fp4-plus.jpg",
        "caption": "伊尔福 FP4 Plus 标准示例",
        "note": "均衡细腻的日光万能传统黑白卷"
      }
    ]
  },
  {
    "id": "vs-photography-hp5-plus",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "伊尔福 HP5 Plus",
    "vsSubcat": "photography/black-and-white-film",
    "dimensions": [
      "color"
    ],
    "tagline": "宽容度极高的经典全能400度黑白",
    "summary": "影调柔和、暗部细节丰富且极为耐迫冲的 400 度万能黑白胶片。",
    "description": "相比 Tri-X 的硬朗，HP5 Plus 的反差更显平缓，颗粒圆润自然且暗部层次保留极佳。极长的影调曲线让它拥有惊人的宽容度，无论常规拍摄还是高感迫冲都游刃有余。",
    "promptText": "Hp5 Plus, black and white film photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/black-and-white-film/hp5-plus.jpg",
        "caption": "伊尔福 HP5 Plus 标准示例",
        "note": "宽容度极高的经典全能400度黑白"
      }
    ]
  },
  {
    "id": "vs-photography-pan-f-plus-50",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "伊尔福 Pan F Plus 50",
    "vsSubcat": "photography/black-and-white-film",
    "dimensions": [
      "color"
    ],
    "tagline": "近乎无颗粒的高反差极致细腻卷",
    "summary": "50 度超低感黑白负片，颗粒近乎不可见且反差凌厉、宽容度较窄。",
    "description": "Pan F Plus 50 是伊尔福传统乳剂工艺中颗粒最细腻的一款。在极低感光度下，它能呈现出丝滑通透的质感与强烈明暗反差，适合光线可控的棚拍与精细静物。",
    "promptText": "Pan F Plus 50, black and white film photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/black-and-white-film/pan-f-plus-50.jpg",
        "caption": "伊尔福 Pan F Plus 50 标准示例",
        "note": "近乎无颗粒的高反差极致细腻卷"
      }
    ]
  },
  {
    "id": "vs-photography-tmax-100",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "柯达 T-Max 100",
    "vsSubcat": "photography/black-and-white-film",
    "dimensions": [
      "color"
    ],
    "tagline": "扁平颗粒造就的极致锐利与纯净",
    "summary": "扁平颗粒 100 度黑白胶片，解析力极高且影调平直纯净。",
    "description": "T-Max 100 凭借 T 颗粒技术大幅压缩了颗粒感，带来极高的线条锐度与干净透亮的画面。其长而平直的灰阶曲线能够精准还原建筑纹理与微距细节，呈现现代干净的黑白美学。",
    "promptText": "Tmax 100, black and white film photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/black-and-white-film/tmax-100.jpg",
        "caption": "柯达 T-Max 100 标准示例",
        "note": "扁平颗粒造就的极致锐利与纯净"
      }
    ]
  },
  {
    "id": "vs-photography-tri-x-400",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "柯达 Tri-X 400",
    "vsSubcat": "photography/black-and-white-film",
    "dimensions": [
      "color"
    ],
    "tagline": "新闻纪实的硬朗反差与凌厉颗粒",
    "summary": "颗粒粗犷锐利、反差硬朗，可迫冲至 1600 的经典黑白卷。",
    "description": "Tri-X 400 定义了街头与新闻摄影的黄金时代。它拥有扎实锐利的传统颗粒、紧实饱满的明暗反差与强大的迫冲潜力，能为人文和街头影像注入鲜活的力量感与时代肌理。",
    "promptText": "Tri X 400, black and white film photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/black-and-white-film/tri-x-400.jpg",
        "caption": "柯达 Tri-X 400 标准示例",
        "note": "新闻纪实的硬朗反差与凌厉颗粒"
      }
    ]
  },
  {
    "id": "vs-photography-35mm-format",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "135 全画幅胶片 35mm Format",
    "vsSubcat": "photography/camera-and-format",
    "dimensions": [
      "lens"
    ],
    "tagline": "定义摄影默认视觉的经典 3:2 画幅",
    "summary": "36×24mm 经典矩形画幅，任何放大尺寸都能看见银盐颗粒。",
    "description": "135 画幅（35mm）是人们脑海中最典型的“照片质感”基准。适中的画幅面积既保留了轻便抓拍的机动性，又让银盐颗粒成为画面结构中不可忽视的呼吸感。",
    "promptText": "35mm Format, camera and format photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/camera-and-format/35mm-format.jpg",
        "caption": "135 全画幅胶片 35mm Format 标准示例",
        "note": "定义摄影默认视觉的经典 3:2 画幅"
      }
    ]
  },
  {
    "id": "vs-photography-disposable-camera",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "一次性胶片相机 Disposable Camera",
    "vsSubcat": "photography/camera-and-format",
    "dimensions": [
      "lens",
      "color",
      "lighting"
    ],
    "tagline": "塑料定焦与直闪带来的随性快照",
    "summary": "内置高感彩负的密封塑料定焦机，搭配几乎常亮的机顶直闪。",
    "description": "结构极简的一次性相机靠塑料单镜片、固定焦距和硬朗机顶闪光灯完成成像。边缘略微松散、暗部带着粗糙颗粒与直白闪光阴影，天然透出鲜活随性的派对抓拍气息。",
    "promptText": "Disposable Camera, camera and format photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/camera-and-format/disposable-camera.jpg",
        "caption": "一次性胶片相机 Disposable Camera 标准示例",
        "note": "塑料定焦与直闪带来的随性快照"
      }
    ]
  },
  {
    "id": "vs-photography-half-frame",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "半格相机 Half Frame",
    "vsSubcat": "photography/camera-and-format",
    "dimensions": [
      "lens"
    ],
    "tagline": "一卷拍双倍的双倍颗粒竖幅视觉",
    "summary": "将 135 底片一分为二的竖构图，一卷拍 72 张且颗粒加倍。",
    "description": "半格相机把单张 35mm 画幅纵切为两半，默认竖构图不仅让成像颗粒放大一倍，也常以双联并置的叙事方式呈现日常片段，自带复古紧凑的日记感。",
    "promptText": "Half Frame, camera and format photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/camera-and-format/half-frame.jpg",
        "caption": "半格相机 Half Frame 标准示例",
        "note": "一卷拍双倍的双倍颗粒竖幅视觉"
      }
    ]
  },
  {
    "id": "vs-photography-holga",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "霍尔加塑料相机 Holga",
    "vsSubcat": "photography/camera-and-format",
    "dimensions": [
      "lens",
      "color",
      "lighting"
    ],
    "tagline": "暗角漏光与随缘曝光的玩具中画幅",
    "summary": "塑料镜片 120 相机，兼具暗角、中心微锐、漏光与随缘曝光。",
    "description": "Holga 用廉价塑料机身承载 120 中画幅胶卷，仅中心略具清晰度，四周则向暗角、柔焦与随机漏光坍缩。这种反工业标准的偶发性，恰好成就了梦幻迷离的 Lomo 诗意。",
    "promptText": "Holga, camera and format photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/camera-and-format/holga.jpg",
        "caption": "霍尔加塑料相机 Holga 标准示例",
        "note": "暗角漏光与随缘曝光的玩具中画幅"
      }
    ]
  },
  {
    "id": "vs-photography-large-format-4x5",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "4×5 大画幅 Large Format 4x5",
    "vsSubcat": "photography/camera-and-format",
    "dimensions": [
      "lens"
    ],
    "tagline": "毫无颗粒的巨幅解析与移轴透视",
    "summary": "4×5 英寸页片，面积达 135 十五倍，无颗粒且可移轴。",
    "description": "4×5 大画幅以单张页片成像，拥有极为庞大的物理信息量与顺滑到看不见颗粒的细腻过渡。皮腔移轴带来的焦平面倾斜与透视校正，赋予静物和建筑难以逾越的庄重与纵深。",
    "promptText": "Large Format 4x5, camera and format photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/camera-and-format/large-format-4x5.jpg",
        "caption": "4×5 大画幅 Large Format 4x5 标准示例",
        "note": "毫无颗粒的巨幅解析与移轴透视"
      }
    ]
  },
  {
    "id": "vs-photography-medium-format-6x6",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "6×6 中画幅 Medium Format 6x6",
    "vsSubcat": "photography/camera-and-format",
    "dimensions": [
      "lens"
    ],
    "tagline": "均衡沉静的 120 正方形经典画幅",
    "summary": "120 正方形画幅，面积达 135 六倍且构图均衡无长短边。",
    "description": "6×6 画幅去掉了横竖构图的方向倾向，以四平八稳的正方形框出沉静凝视的视觉秩序。庞大的底片面积带来如奶油般顺滑的浅景深过渡与极其克制的细腻颗粒。",
    "promptText": "Medium Format 6x6, camera and format photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/camera-and-format/medium-format-6x6.jpg",
        "caption": "6×6 中画幅 Medium Format 6x6 标准示例",
        "note": "均衡沉静的 120 正方形经典画幅"
      }
    ]
  },
  {
    "id": "vs-photography-phone-photo",
    "tier": "basic",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "手机摄影 Phone Photo",
    "vsSubcat": "photography/camera-and-format",
    "dimensions": [
      "lens"
    ],
    "tagline": "微小底片与算法接管的随手记录",
    "summary": "广角小镜头搭配微型传感器，由计算摄影算法决定最终成片观感。",
    "description": "手机受限于毫米级微型传感器与大景深广角镜头，其影像质感高度依赖多帧合成、锐化与 HDR 色调映射等算法介入，呈现明快清晰、即时直出的现代数字日常感。",
    "promptText": "Phone Photo, camera and format photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/camera-and-format/phone-photo.jpg",
        "caption": "手机摄影 Phone Photo 标准示例",
        "note": "微小底片与算法接管的随手记录"
      }
    ]
  },
  {
    "id": "vs-photography-pinhole",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "针孔摄影 Pinhole",
    "vsSubcat": "photography/camera-and-format",
    "dimensions": [
      "lens",
      "color"
    ],
    "tagline": "无镜头全柔焦的漫长时光显影",
    "summary": "摒弃光学镜片仅靠小孔成像，画面全景深柔焦且曝光动辄数分钟。",
    "description": "针孔相机没有玻璃镜片，光线穿过微孔直接投影到底片上。全画幅呈现均等的柔雾锐度与无限景深，动辄数分钟的长曝光将流动的人群化为虚影，留下时间沉淀的静谧。",
    "promptText": "Pinhole, camera and format photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/camera-and-format/pinhole.jpg",
        "caption": "针孔摄影 Pinhole 标准示例",
        "note": "无镜头全柔焦的漫长时光显影"
      }
    ]
  },
  {
    "id": "vs-photography-cinestill-50d",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "CineStill 50D",
    "vsSubcat": "photography/colour-film",
    "dimensions": [
      "color"
    ],
    "tagline": "干净细腻且极少光晕的日光电影卷",
    "summary": "50 度日光平衡电影彩负，颗粒极细、色彩洁净且几乎没有红色光晕。",
    "description": "作为 CineStill 家族中沉稳克制的一员，50D 依托低感光度展现出极其细腻的颗粒与准确通透的色彩还原。即使去掉了防光晕碳层，日光下依然干净利落，极少溢散红晕。",
    "promptText": "Cinestill 50d, colour film photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/colour-film/cinestill-50d.jpg",
        "caption": "CineStill 50D 标准示例",
        "note": "干净细腻且极少光晕的日光电影卷"
      }
    ]
  },
  {
    "id": "vs-photography-cinestill-800t",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "CineStill 800T",
    "vsSubcat": "photography/colour-film",
    "dimensions": [
      "color"
    ],
    "tagline": "霓虹高光晕染红光晕的夜色标志",
    "summary": "800 度灯光平衡电影彩负，每个强光点周围都会泛起标志性红晕。",
    "description": "近十余年最具辨识度的彩负之一。去除了电影碳层防光晕结构后，800T 在暗夜霓虹与路灯边缘激发出如梦似幻的炽红光晕，冷调基色搭配红晕成就了经典的赛博夜色。",
    "promptText": "Cinestill 800t, colour film photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/colour-film/cinestill-800t.jpg",
        "caption": "CineStill 800T 标准示例",
        "note": "霓虹高光晕染红光晕的夜色标志"
      }
    ]
  },
  {
    "id": "vs-photography-ektar-100",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "柯达 Ektar 100",
    "vsSubcat": "photography/colour-film",
    "dimensions": [
      "color"
    ],
    "tagline": "比肩反转片的极致细腻与浓烈色彩",
    "summary": "柯达饱和度最高、颗粒最细的彩负，色彩浓艳明快但不适合拍人像。",
    "description": "Ektar 100 是柯达用负片工艺回应反转片画质的王牌。它拥有近乎隐形的超微颗粒与极高饱和度，红色与蓝色尤为饱满锐利，适合风光与建筑，但用在肤色上易偏红偏硬。",
    "promptText": "Ektar 100, colour film photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/colour-film/ektar-100.jpg",
        "caption": "柯达 Ektar 100 标准示例",
        "note": "比肩反转片的极致细腻与浓烈色彩"
      }
    ]
  },
  {
    "id": "vs-photography-gold-200",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "柯达 Gold 200",
    "vsSubcat": "photography/colour-film",
    "dimensions": [
      "color"
    ],
    "tagline": "金黄温暖满载记忆的家庭快照色",
    "summary": "平价、暖调偏黄且颗粒感明显的消费级彩负，极具家庭旧照亲切感。",
    "description": "柯达金 200 是大众最熟悉的胶片记忆。它带着标志性的金黄暖调、舒适柔和的明暗过渡与恰到好处的可见颗粒，无需刻意修饰就能唤起阳光午后与旧时家庭相册的温情。",
    "promptText": "Gold 200, colour film photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/colour-film/gold-200.jpg",
        "caption": "柯达 Gold 200 标准示例",
        "note": "金黄温暖满载记忆的家庭快照色"
      }
    ]
  },
  {
    "id": "vs-photography-harman-phoenix",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "哈曼凤凰 Harman Phoenix",
    "vsSubcat": "photography/colour-film",
    "dimensions": [
      "color"
    ],
    "tagline": "高反差强红偏与实验性粗颗粒彩负",
    "summary": "高反差、粗颗粒、强烈偏红且带有光晕，宽容度极窄的实验性彩负。",
    "description": "Harman Phoenix 是柯达与富士之外罕见的全新配方彩负。它摒弃了传统彩负的均衡顺滑，以高反差、粗粝颗粒、浓郁红棕偏色和高光溢散展现出强烈的个性与实验魅力。",
    "promptText": "Harman Phoenix, colour film photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/colour-film/harman-phoenix.jpg",
        "caption": "哈曼凤凰 Harman Phoenix 标准示例",
        "note": "高反差强红偏与实验性粗颗粒彩负"
      }
    ]
  },
  {
    "id": "vs-photography-lomochrome-purple",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "LomoChrome Purple 紫调魔幻",
    "vsSubcat": "photography/colour-film",
    "dimensions": [
      "color"
    ],
    "tagline": "将绿色植被一键转译为迷幻紫红",
    "summary": "特殊转色彩负，能将绿叶重绘成洋红与紫色而保留其他色彩。",
    "description": "LomoChrome Purple 精准改写了特定波段的色彩映射，让自然界中的绿植呈现迷幻紫罗兰与洋红色，同时肤色与蓝天仍保留基本秩序，营造超现实的异星幻境。",
    "promptText": "Lomochrome Purple, colour film photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/colour-film/lomochrome-purple.jpg",
        "caption": "LomoChrome Purple 紫调魔幻 标准示例",
        "note": "将绿色植被一键转译为迷幻紫红"
      }
    ]
  },
  {
    "id": "vs-photography-portra-400",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "柯达 Portra 400",
    "vsSubcat": "photography/colour-film",
    "dimensions": [
      "color"
    ],
    "tagline": "柔润肤色与无惧过曝的人像标杆",
    "summary": "暖调低饱和且颗粒细腻的人像彩负，大过曝下依然肤色自然。",
    "description": "Portra 400 是人像摄影师的首选标准。它以柔和的饱和度、奶油般温润细腻的肤色还原以及惊人的高光宽容度闻名，即使大幅过曝也能保持通透雅致的日光空气感。",
    "promptText": "Portra 400, colour film photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/colour-film/portra-400.jpg",
        "caption": "柯达 Portra 400 标准示例",
        "note": "柔润肤色与无惧过曝的人像标杆"
      }
    ]
  },
  {
    "id": "vs-photography-portra-800",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "柯达 Portra 800",
    "vsSubcat": "photography/colour-film",
    "dimensions": [
      "color"
    ],
    "tagline": "弱光环境里依然温润鲜活的高感彩负",
    "summary": "高一档感光的 Portra 彩负，保留暖调肤色并带明快反差。",
    "description": "专为无法布光的室内与黄昏而生，Portra 800 在延续家族柔和暖调与自然肤色的同时，提供了更高的暗光可用度、更立体的色彩微反差以及富有生命力的清晰颗粒。",
    "promptText": "Portra 800, colour film photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/colour-film/portra-800.jpg",
        "caption": "柯达 Portra 800 标准示例",
        "note": "弱光环境里依然温润鲜活的高感彩负"
      }
    ]
  },
  {
    "id": "vs-photography-pro-400h",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "富士 Pro 400H",
    "vsSubcat": "photography/colour-film",
    "dimensions": [
      "color"
    ],
    "tagline": "过曝两档即显的薄荷青空气感",
    "summary": "色调清冷、暗部泛绿且高光呈淡薄荷白的彩负，常刻意过曝两档拍摄。",
    "description": "富士 Pro 400H 曾定义了二十一世纪一零年代的清新婚礼摄影审美。刻意过曝一至两档后，画面褪去厚重感，呈现出清透冷冽的青绿暗部与柔美淡薄荷白高光。",
    "promptText": "Pro 400h, colour film photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/colour-film/pro-400h.jpg",
        "caption": "富士 Pro 400H 标准示例",
        "note": "过曝两档即显的薄荷青空气感"
      }
    ]
  },
  {
    "id": "vs-photography-superia-400",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "富士 Superia 400",
    "vsSubcat": "photography/colour-film",
    "dimensions": [
      "color"
    ],
    "tagline": "绿影青空的日系街头日常消费卷",
    "summary": "暗部泛绿、天空偏青的经典富士色彩倾向，兼顾高感与街头日常抓拍。",
    "description": "Superia 400 鲜明地体现了富士与柯达截然相反的色彩哲学。它自带第四感色层带来的独特绿调暗部与青蓝天空，反差适中且颗粒灵动，散发浓浓的日系街头日常气。",
    "promptText": "Superia 400, colour film photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/colour-film/superia-400.jpg",
        "caption": "富士 Superia 400 标准示例",
        "note": "绿影青空的日系街头日常消费卷"
      }
    ]
  },
  {
    "id": "vs-photography-ultramax-400",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "柯达 UltraMax 400",
    "vsSubcat": "photography/colour-film",
    "dimensions": [
      "color"
    ],
    "tagline": "浓郁暖黄与硬朗颗粒的街头活力",
    "summary": "比 Gold 200 快一档，色彩更暖浓、颗粒更粗且反差更鲜明。",
    "description": "UltraMax 400 像是把金 200 的阳光感放大后带入傍晚。它保留了直白明快的暖黄基调，同时以更鲜明的对比度、更鲜艳的蓝红撞色与爽朗颗粒，赋予日常街拍饱满张力。",
    "promptText": "Ultramax 400, colour film photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/colour-film/ultramax-400.jpg",
        "caption": "柯达 UltraMax 400 标准示例",
        "note": "浓郁暖黄与硬朗颗粒的街头活力"
      }
    ]
  },
  {
    "id": "vs-photography-vision3-500t",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "柯达 Vision3 500T",
    "vsSubcat": "photography/colour-film",
    "dimensions": [
      "color"
    ],
    "tagline": "纯正现代电影底片的宽广动态",
    "summary": "正统钨丝灯电影彩负，拥有极宽容度与细腻影调，且无额外光晕。",
    "description": "保留完整防光晕碳层的 Vision3 500T 展现了现代电影胶片的真正面貌。它没有夸张红晕，而是以极宽广的动态范围、稳健的中性冷调与极其顺滑的暗部层次容纳复杂光比。",
    "promptText": "Vision3 500t, colour film photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/colour-film/vision3-500t.jpg",
        "caption": "柯达 Vision3 500T 标准示例",
        "note": "纯正现代电影底片的宽广动态"
      }
    ]
  },
  {
    "id": "vs-photography-expired-film",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "过期胶卷 Expired Film",
    "vsSubcat": "photography/darkroom-and-process",
    "dimensions": [
      "color"
    ],
    "tagline": "时光氧化留下的偏色迷雾与斑驳",
    "summary": "超出保质期的胶片感光下降、底灰增厚并偏色，常现不可预测的斑痕。",
    "description": "胶片乳剂会随时间与环境辐射缓缓衰减。过期底片通常需要降感曝光，成片往往伴随着高光浑浊、青紫或品红偏色以及随机斑驳，带有强烈的怀旧偶发美感。",
    "promptText": "Expired Film, darkroom and process photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/darkroom-and-process/expired-film.jpg",
        "caption": "过期胶卷 Expired Film 标准示例",
        "note": "时光氧化留下的偏色迷雾与斑驳"
      }
    ]
  },
  {
    "id": "vs-photography-film-soup",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "泡卷工艺 Film Soup",
    "vsSubcat": "photography/darkroom-and-process",
    "dimensions": [
      "color"
    ],
    "tagline": "酸碱溶液侵蚀乳剂的狂野肌理",
    "summary": "拍前或拍后将胶片浸泡于特定液体，催生条纹、气泡与融化般的偏色。",
    "description": "泡卷是对感光乳剂施加的刻意化学攻击。肥皂水、柠檬汁或酒液渗入片基，在冲洗后留下一片色彩崩解、结晶边缘与迷幻流淌纹理，每一格都是无法复制的破坏艺术。",
    "promptText": "Film Soup, darkroom and process photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/darkroom-and-process/film-soup.jpg",
        "caption": "泡卷工艺 Film Soup 标准示例",
        "note": "酸碱溶液侵蚀乳剂的狂野肌理"
      }
    ]
  },
  {
    "id": "vs-photography-pull-processing",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "减感冲洗 Pull Processing",
    "vsSubcat": "photography/darkroom-and-process",
    "dimensions": [
      "color"
    ],
    "tagline": "降感显影换取柔和反差与高光细节",
    "summary": "按低于标定感光度曝光并缩短显影，得到低反差、细颗粒与通透暗部。",
    "description": "面对强光硬反差场景时，减感冲洗通过足量曝光与缩短显影时间，主动压缩画面明暗落差。最终成片颗粒更细、反差柔和，高光得以保全而暗部细节充分舒展。",
    "promptText": "Pull Processing, darkroom and process photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/darkroom-and-process/pull-processing.jpg",
        "caption": "减感冲洗 Pull Processing 标准示例",
        "note": "降感显影换取柔和反差与高光细节"
      }
    ]
  },
  {
    "id": "vs-photography-push-processing",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "迫冲增感 Push Processing",
    "vsSubcat": "photography/darkroom-and-process",
    "dimensions": [
      "color"
    ],
    "tagline": "暗光极限下逼出的硬朗对比与粗颗粒",
    "summary": "按高于标定感光度曝光并延长显影，换取高反差、粗颗粒与深沉暗部。",
    "description": "迫冲让摄影师得以在微弱光线下继续手持抓拍。延长显影时间提亮了主体曝光，但也同步放大了银盐颗粒、拉高了反差并压死暗部，造就极具冲击力的粗粝视觉。",
    "promptText": "Push Processing, darkroom and process photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/darkroom-and-process/push-processing.jpg",
        "caption": "迫冲增感 Push Processing 标准示例",
        "note": "暗光极限下逼出的硬朗对比与粗颗粒"
      }
    ]
  },
  {
    "id": "vs-photography-redscale",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "红鳞胶片 Redscale",
    "vsSubcat": "photography/darkroom-and-process",
    "dimensions": [
      "color"
    ],
    "tagline": "反装底片滤出的炽烈红橙末日色调",
    "summary": "将彩负反面装入相机，光线穿透橙色片基后让全片染上浓烈红橙色。",
    "description": "利用彩负片基自带的橙色色罩，反装后的光线先被片基过滤才抵达感色层。蓝色光谱被大量拦截，成片呈现出如火星地表或末日余晖般炽热浓郁的红、橙与琥珀影调。",
    "promptText": "Redscale, darkroom and process photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/darkroom-and-process/redscale.jpg",
        "caption": "红鳞胶片 Redscale 标准示例",
        "note": "反装底片滤出的炽烈红橙末日色调"
      }
    ]
  },
  {
    "id": "vs-photography-solarisation",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "中途曝光法 Solarisation",
    "vsSubcat": "photography/darkroom-and-process",
    "dimensions": [
      "color"
    ],
    "tagline": "暗房二次闪光勾勒的半反转银边",
    "summary": "显影途中短暂二次曝光使部分影调反转，并在物体边缘描出亮细线。",
    "description": "又称萨巴蒂尔效应，在底片或相纸显影半途给予短暂白光，令高密度区域发生局部正负反转。交界处形成的独特“麦基线”细亮边，为影像镀上超现实的金属版画质感。",
    "promptText": "Solarisation, darkroom and process photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/darkroom-and-process/solarisation.jpg",
        "caption": "中途曝光法 Solarisation 标准示例",
        "note": "暗房二次闪光勾勒的半反转银边"
      }
    ]
  },
  {
    "id": "vs-photography-astia-100f",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "富士 Astia 100F",
    "vsSubcat": "photography/slide-and-instant",
    "dimensions": [
      "color"
    ],
    "tagline": "所有反转片中最温柔的肤色与低反差",
    "summary": "温和低饱和、反差柔和的经典反转片，拥有反转片中最细腻自然的肤色。",
    "description": "Astia 100F 是富士当年专为时装与人像打造的柔性反转片。它抛弃了传统正片的高反差侵略性，以低饱和度、清澈丝滑的中灰过渡与柔美肤色展现温婉雅致的胶片肖像。",
    "promptText": "Astia 100f, slide and instant photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/slide-and-instant/astia-100f.jpg",
        "caption": "富士 Astia 100F 标准示例",
        "note": "所有反转片中最温柔的肤色与低反差"
      }
    ]
  },
  {
    "id": "vs-photography-ektachrome-e100",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "柯达 Ektachrome E100",
    "vsSubcat": "photography/slide-and-instant",
    "dimensions": [
      "color"
    ],
    "tagline": "微冷洁净且颗粒极细的现代正片",
    "summary": "色彩洁净微冷、饱和适中且颗粒极细的现代主流彩色反转片。",
    "description": "柯达复产的 Ektachrome E100 呈现精确且略带清冷现代感的正片视觉。颗粒几乎不可见，高光洁净亮白，适中的饱和度使其兼具风光与人像表现力。",
    "promptText": "Ektachrome E100, slide and instant photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/slide-and-instant/ektachrome-e100.jpg",
        "caption": "柯达 Ektachrome E100 标准示例",
        "note": "微冷洁净且颗粒极细的现代正片"
      }
    ]
  },
  {
    "id": "vs-photography-instax-mini",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "富士 Instax Mini 拍立得",
    "vsSubcat": "photography/slide-and-instant",
    "dimensions": [
      "color",
      "lighting",
      "lens"
    ],
    "tagline": "信用卡尺寸下的明快色调与直闪白框",
    "summary": "窄白边名片尺寸一次成像相纸，色彩干净明快且常伴随机内硬闪光。",
    "description": "富士自 1998 年推出的 Instax Mini 是极普及的实体即时影像。小巧白框里装满明快鲜艳的日常色彩，配合近距硬闪洋溢着直率的聚会胶片感。",
    "promptText": "Instax Mini, slide and instant photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/slide-and-instant/instax-mini.jpg",
        "caption": "富士 Instax Mini 拍立得 标准示例",
        "note": "信用卡尺寸下的明快色调与直闪白框"
      }
    ]
  },
  {
    "id": "vs-photography-kodachrome-64",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "柯达 Kodachrome 64",
    "vsSubcat": "photography/slide-and-instant",
    "dimensions": [
      "color"
    ],
    "tagline": "厚重红调与深黑暗部的传奇往日正片",
    "summary": "中灰温润厚实、红色深沉、蓝色克制且暗部迅速落入纯黑的传奇反转片。",
    "description": "Kodachrome 64 是人们脑海中最经典的二十世纪纪实彩色记忆。K-14 工艺赋予它深沉浓郁的红调、克制的蓝调与扎实纯黑暗部，质感如油画般厚重隽永。",
    "promptText": "Kodachrome 64, slide and instant photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/slide-and-instant/kodachrome-64.jpg",
        "caption": "柯达 Kodachrome 64 标准示例",
        "note": "厚重红调与深黑暗部的传奇往日正片"
      }
    ]
  },
  {
    "id": "vs-photography-polaroid-600",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "宝丽来 Polaroid 600",
    "vsSubcat": "photography/slide-and-instant",
    "dimensions": [
      "color",
      "lighting",
      "lens"
    ],
    "tagline": "硬朗闪光切开暗背景的八十年代即时感",
    "summary": "配机顶闪光的高感一次成像相纸，色调偏冷、反差较硬且暗背景深邃。",
    "description": "1981 年问世的 Polaroid 600 将感光度提升至适合室内直闪的水准。相比柔和的 SX-70，600 影调更偏冷冽、反差更硬朗，强闪下主体明亮而背景沉入深暗。",
    "promptText": "Polaroid 600, slide and instant photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/slide-and-instant/polaroid-600.jpg",
        "caption": "宝丽来 Polaroid 600 标准示例",
        "note": "硬朗闪光切开暗背景的八十年代即时感"
      }
    ]
  },
  {
    "id": "vs-photography-polaroid-sx-70",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "宝丽来 Polaroid SX-70",
    "vsSubcat": "photography/slide-and-instant",
    "dimensions": [
      "color",
      "lighting",
      "lens"
    ],
    "tagline": "柔和暖调与低反差的方形怀旧白框",
    "summary": "方形白框低感即时相纸，呈柔美暖调、低反差且高光过渡极其温和。",
    "description": "1972 年随折叠旗舰相机同步问世的 SX-70 相纸，是即时成像中最富诗意的一支。极低感光度带来了如褪色油画般温润偏黄的柔和色调与温和不过曝的高光，复古文艺感十足。",
    "promptText": "Polaroid Sx 70, slide and instant photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/slide-and-instant/polaroid-sx-70.jpg",
        "caption": "宝丽来 Polaroid SX-70 标准示例",
        "note": "柔和暖调与低反差的方形怀旧白框"
      }
    ]
  },
  {
    "id": "vs-photography-provia-100f",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "富士 Provia 100F",
    "vsSubcat": "photography/slide-and-instant",
    "dimensions": [
      "color"
    ],
    "tagline": "忠实还原肉眼所见的精准中性正片",
    "summary": "色彩精准中性、反差适中且颗粒极微的反转片，忠实复刻现场本来面貌。",
    "description": "Provia 100F 是追求所见即所得的摄影师标准正片。它不像 Velvia 那样夸张增艳，而是以细腻无比的颗粒、均衡的明暗反差和高度忠实的白平衡，严谨还原自然光色。",
    "promptText": "Provia 100f, slide and instant photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/slide-and-instant/provia-100f.jpg",
        "caption": "富士 Provia 100F 标准示例",
        "note": "忠实还原肉眼所见的精准中性正片"
      }
    ]
  },
  {
    "id": "vs-photography-velvia-50",
    "tier": "basic",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "富士 Velvia 50",
    "vsSubcat": "photography/slide-and-instant",
    "dimensions": [
      "color"
    ],
    "tagline": "浓墨重彩的风光摄影饱和度神话",
    "summary": "饱和度极致的低感反转片，绿调浓烈、红棕厚重、暗部微冷且反差强。",
    "description": "1990 年诞生的 Velvia 50 曾统治整整一代风光摄影。它以极低的宽容度换取了令人屏息的极端艳丽色彩——深邃冷峻的蓝、厚重爆发的红与饱满翡翠绿，看一眼便难以忘怀。",
    "promptText": "Velvia 50, slide and instant photography style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/slide-and-instant/velvia-50.jpg",
        "caption": "富士 Velvia 50 标准示例",
        "note": "浓墨重彩的风光摄影饱和度神话"
      }
    ]
  },
  {
    "id": "vs-styles-anime-cel",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "日漫赛璐璐 Anime Cel",
    "vsSubcat": "styles/anime-and-manga",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "均匀细线配合硬边平涂赛璐璐风",
    "summary": "以均匀细线勾勒轮廓，用纯色平涂与硬边暗部塑造典型日漫质感。",
    "description": "色块扁平干净，阴影切分为利落的硬边几何块面，不作复杂过渡。这种源自手绘赛璐璐片的高效上色法，非常适合快节奏番剧分镜、角色立绘与二次元商业插画。",
    "promptText": "Anime Cel, anime and manga styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/anime-and-manga/anime-cel.jpg",
        "caption": "日漫赛璐璐 Anime Cel 标准示例",
        "note": "均匀细线配合硬边平涂赛璐璐风"
      }
    ]
  },
  {
    "id": "vs-styles-chibi",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "Q版二头身 Chibi",
    "vsSubcat": "styles/anime-and-manga",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "大头短身的萌系Q版比例画风",
    "summary": "将角色重塑为二头身幼态比例，放大头部并极简压缩四肢躯干。",
    "description": "把视觉重心全部集中到夸张的头部与神态上，躯干与手脚大幅缩水并保留圆润稚拙感。极高辨识度与亲和力使其非常适合表情包、盲盒周边、游戏Q版头像及轻喜剧插图。",
    "promptText": "Chibi, anime and manga styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/anime-and-manga/chibi.jpg",
        "caption": "Q版二头身 Chibi 标准示例",
        "note": "大头短身的萌系Q版比例画风"
      }
    ]
  },
  {
    "id": "vs-styles-impact-frame",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "黑白冲击帧 Impact Frame",
    "vsSubcat": "styles/anime-and-manga",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "爆发瞬间的极简黑白高反差帧",
    "summary": "抽离中间调与色彩，仅用极致黑白对比定格打击或爆发的瞬间。",
    "description": "在重击或能量炸裂的一刹那舍弃常规灰度，以凌厉的纯黑、纯白与放射状线条制造视觉冲击。常见于动作番剧高潮作画、格斗游戏特效及需要强烈张力的概念分镜。",
    "promptText": "Impact Frame, anime and manga styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/anime-and-manga/impact-frame.jpg",
        "caption": "黑白冲击帧 Impact Frame 标准示例",
        "note": "爆发瞬间的极简黑白高反差帧"
      }
    ]
  },
  {
    "id": "vs-styles-mecha-line",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "机甲刻线 Mecha Line",
    "vsSubcat": "styles/anime-and-manga",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "精密分件与装甲缝线的硬核线稿",
    "summary": "将硬质表面拆分为装甲面板，用精细线稿刻画接缝、倒角与散热口。",
    "description": "通过细密的面板分割线、铆钉、散热格栅与结构转折，赋予机械造物真实可信的工业装配感。非常适合高达系机甲设定、科幻载具概念图、武器拆分设计及硬表面三视图。",
    "promptText": "Mecha Line, anime and manga styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/anime-and-manga/mecha-line.jpg",
        "caption": "机甲刻线 Mecha Line 标准示例",
        "note": "精密分件与装甲缝线的硬核线稿"
      }
    ]
  },
  {
    "id": "vs-styles-screentone",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "漫画网点 Screentone",
    "vsSubcat": "styles/anime-and-manga",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "印刷网点与排线构筑的黑白灰度",
    "summary": "不用水墨涂抹，而是以规则排列的网点或斜线在黑白页面模拟灰调。",
    "description": "还原传统黑白漫画贴网点纸的印刷工艺，用疏密不同的圆点与线条营造层次、阴影和材质纹理。适合日系连载漫画、复古独立出版物、同人志及强调平面印刷感的插画。",
    "promptText": "Screentone, anime and manga styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/anime-and-manga/screentone.jpg",
        "caption": "漫画网点 Screentone 标准示例",
        "note": "印刷网点与排线构筑的黑白灰度"
      }
    ]
  },
  {
    "id": "vs-styles-shojo-ink",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "少女漫线稿 Shojo Ink",
    "vsSubcat": "styles/anime-and-manga",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "纤细线条与花瓣星芒的浪漫情绪",
    "summary": "用纤细匀称的线条刻画璀璨大眼，并以繁花与光斑替代写实背景。",
    "description": "重情绪轻空间，以繁复细腻的发丝、闪烁的高光瞳孔以及飘散的花瓣、网点光晕烘托悸动氛围。非常适合浪漫爱情漫画、女性向角色立绘、轻小说封面及唯美情绪插画。",
    "promptText": "Shojo Ink, anime and manga styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/anime-and-manga/shojo-ink.jpg",
        "caption": "少女漫线稿 Shojo Ink 标准示例",
        "note": "纤细线条与花瓣星芒的浪漫情绪"
      }
    ]
  },
  {
    "id": "vs-styles-shonen-ink",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "少年漫笔触 Shonen Ink",
    "vsSubcat": "styles/anime-and-manga",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "粗细顿挫且充满动态张力的墨线",
    "summary": "以浓重黑块、顿挫有力的毛笔线条和极限拉伸的躯干表现爆发感。",
    "description": "线条随发力方向急速由粗变细，配合夸张透视与浓墨重影，让静态画面自带速度与肌肉力量感。非常适合热血格斗漫画、动作分镜、武侠题材插画及高动态角色海报。",
    "promptText": "Shonen Ink, anime and manga styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/anime-and-manga/shonen-ink.jpg",
        "caption": "少年漫笔触 Shonen Ink 标准示例",
        "note": "粗细顿挫且充满动态张力的墨线"
      }
    ]
  },
  {
    "id": "vs-styles-speed-lines",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "速度线表现 Speed Lines",
    "vsSubcat": "styles/anime-and-manga",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "高密度放射或平行速度线造动感",
    "summary": "在清晰主体背后铺设密集直线或放射线，替代动态模糊来表现高速。",
    "description": "保持角色轮廓锐利不变，利用向心聚合或水平飞掠的线条引导视线、压缩空间并放大冲刺感。广泛用于漫画追逐打斗、情绪震惊特写、体育题材分镜及视觉焦点强化。",
    "promptText": "Speed Lines, anime and manga styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/anime-and-manga/speed-lines.jpg",
        "caption": "速度线表现 Speed Lines 标准示例",
        "note": "高密度放射或平行速度线造动感"
      }
    ]
  },
  {
    "id": "vs-styles-cartoon-modern",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "中世纪现代卡通 Cartoon Modern",
    "vsSubcat": "styles/drawn-traditions",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "肌理纸面上的锐角几何与错位填色",
    "summary": "在纹理纸面上以尖锐扁平的几何块面作画，刻意让线稿与色块微微错位。",
    "description": "反叛传统圆润写实动画，源自1950年代UPA审美，强调极简平面构成、干练斜角与套印偏移的复古手工艺感。非常适合怀旧绘本、爵士唱片封面、精品品牌动画及艺术短片。",
    "promptText": "Cartoon Modern, drawn traditions styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/drawn-traditions/cartoon-modern.jpg",
        "caption": "中世纪现代卡通 Cartoon Modern 标准示例",
        "note": "肌理纸面上的锐角几何与错位填色"
      }
    ]
  },
  {
    "id": "vs-styles-cel-animation",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "赛璐璐手绘动画 Cel Animation",
    "vsSubcat": "styles/drawn-traditions",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "硬边赛璐璐角色配水粉手绘背景",
    "summary": "将勾线平涂的角色置于另一套技法绘制的质感背景上，形成经典分层。",
    "description": "前景人物边缘锐利干净便于逐帧运动，背景则用丰富笔触营造空气感与景深，二者材质的反差正是黄金年代手绘动画独有的银幕魅力。适合怀旧动画短片、剧照风插画与MV制作。",
    "promptText": "Cel Animation, drawn traditions styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/drawn-traditions/cel-animation.jpg",
        "caption": "赛璐璐手绘动画 Cel Animation 标准示例",
        "note": "硬边赛璐璐角色配水粉手绘背景"
      }
    ]
  },
  {
    "id": "vs-styles-concept-painting",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "概念氛围气氛图 Concept Painting",
    "vsSubcat": "styles/drawn-traditions",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "用奔放笔触定调作品情绪与光影",
    "summary": "在项目早期快速绘制的完整色彩气氛稿，旨在锁定整体光影与情感基调。",
    "description": "不纠结微小细节，集中精力把控构图纵深、色彩温度与戏剧性光源，为后续三维或实拍团队树立直观的审美标杆。常见于影视前期美术、3A游戏世界观开发及场景概念设计。",
    "promptText": "Concept Painting, drawn traditions styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/drawn-traditions/concept-painting.jpg",
        "caption": "概念氛围气氛图 Concept Painting 标准示例",
        "note": "用奔放笔触定调作品情绪与光影"
      }
    ]
  },
  {
    "id": "vs-styles-ligne-claire",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "法式清线 Ligne Claire",
    "vsSubcat": "styles/drawn-traditions",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "等宽流畅黑线配通透明快平涂色块",
    "summary": "源自《丁丁历险记》的比法漫画技法，全图采用等宽细线与无阴影平涂。",
    "description": "无论近景人物还是远方建筑都保持同样清晰克制的线条，摒弃杂乱排线与浓重投影，画面如建筑图纸般明净通透。非常适合欧陆冒险漫画、城市建筑插画、绘本及叙事海报。",
    "promptText": "Ligne Claire, drawn traditions styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/drawn-traditions/ligne-claire.jpg",
        "caption": "法式清线 Ligne Claire 标准示例",
        "note": "等宽流畅黑线配通透明快平涂色块"
      }
    ]
  },
  {
    "id": "vs-styles-model-sheet",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "角色三视图设定 Model Sheet",
    "vsSubcat": "styles/drawn-traditions",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "同页多角度规范角色比例与神态",
    "summary": "在同一张画布上并列绘制角色的多角度造型，确保多人协作时画风统一。",
    "description": "涵盖正侧背全身比例线、头部旋转基准及代表性微表情，用精确辅助线锁定五官间距与服装结构。是动画剧组、游戏角色外包与商业IP标准化生产中不可或缺的核心参考表。",
    "promptText": "Model Sheet, drawn traditions styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/drawn-traditions/model-sheet.jpg",
        "caption": "角色三视图设定 Model Sheet 标准示例",
        "note": "同页多角度规范角色比例与神态"
      }
    ]
  },
  {
    "id": "vs-styles-rotoscope",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "实拍转描动画 Rotoscope",
    "vsSubcat": "styles/drawn-traditions",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "逐帧临摹真人影像的真实律动线稿",
    "summary": "在实拍影像上逐帧描摹轮廓，让手绘线条继承真人的真实重心与律动。",
    "description": "完整捕捉真实人体略带迟疑的惯性、衣料自然褶皱与非戏剧化的日常姿态，在真实感与绘画感之间营造出微妙的抽离诗意。适合写实文艺动画短片、纪录片插画及音乐实验映像。",
    "promptText": "Rotoscope, drawn traditions styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/drawn-traditions/rotoscope.jpg",
        "caption": "实拍转描动画 Rotoscope 标准示例",
        "note": "逐帧临摹真人影像的真实律动线稿"
      }
    ]
  },
  {
    "id": "vs-styles-rubber-hose",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "橡皮管卡通 Rubber Hose",
    "vsSubcat": "styles/drawn-traditions",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "无关节软管四肢与复古黑白圆体造型",
    "summary": "以圆形搭建躯干，将四肢画成完全没有肘膝关节、可任意弯折的软管。",
    "description": "脱胎于1930年代早期有声动画，角色配以大号白手套、饼状瞳孔与弹性十足的摇摆步态，充满欢快荒诞的爵士年代气息。非常适合复古游戏、怀旧徽章与MV视觉。",
    "promptText": "Rubber Hose, drawn traditions styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/drawn-traditions/rubber-hose.jpg",
        "caption": "橡皮管卡通 Rubber Hose 标准示例",
        "note": "无关节软管四肢与复古黑白圆体造型"
      }
    ]
  },
  {
    "id": "vs-styles-storyboard-frame",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "手绘分镜稿 Storyboard Frame",
    "vsSubcat": "styles/drawn-traditions",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "快速试拍机位的粗犷动态草图",
    "summary": "为推演镜头语言而快速勾勒的草稿，画面上保留着运动箭头与景别标注。",
    "description": "抛弃精细完稿负担，用概括块面、粗重透视线与红蓝指示箭头快速验证构图、视线引导和剪辑节奏。是电影导演阐述分镜、动画动态脚本与广告提案阶段最高效的沟通画面。",
    "promptText": "Storyboard Frame, drawn traditions styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/drawn-traditions/storyboard-frame.jpg",
        "caption": "手绘分镜稿 Storyboard Frame 标准示例",
        "note": "快速试拍机位的粗犷动态草图"
      }
    ]
  },
  {
    "id": "vs-styles-xerographic-line",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "静电复印线稿 Xerographic Line",
    "vsSubcat": "styles/drawn-traditions",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "直印铅笔原始笔触的粗糙颗粒感",
    "summary": "将铅笔原稿直接复印到赛璐璐片，完整保留粗粝排线与碳粉噪点。",
    "description": "跳过了传统光滑墨线描边环节，把铅笔的飞白、重复修正线与复印炭粉颗粒一并印入成片，赋予画面鲜活的生命张力。典型代表如老式迪士尼动物动画，适合粗粝手绘风插画。",
    "promptText": "Xerographic Line, drawn traditions styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/drawn-traditions/xerographic-line.jpg",
        "caption": "静电复印线稿 Xerographic Line 标准示例",
        "note": "直印铅笔原始笔触的粗糙颗粒感"
      }
    ]
  },
  {
    "id": "vs-styles-brick-built",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "塑料积木拼搭 Brick Built",
    "vsSubcat": "styles/made-by-hand",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "颗粒凸点咬合而成的方块积木世界",
    "summary": "完全由标准化塑料积木颗粒拼搭成型，表面带着标志性的凸点与接缝。",
    "description": "受限于固定规格的积木零件，任何曲线与曲面都被拆解为精巧的阶梯状咬合，同时反射出塑料特有的微亮光泽。适合乐高风动画短片、潮玩建筑模型、趣味广告及游戏场景概念。",
    "promptText": "Brick Built, made by hand styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/made-by-hand/brick-built.jpg",
        "caption": "塑料积木拼搭 Brick Built 标准示例",
        "note": "颗粒凸点咬合而成的方块积木世界"
      }
    ]
  },
  {
    "id": "vs-styles-claymation",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "黏土定格动画 Claymation",
    "vsSubcat": "styles/made-by-hand",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "指印清晰可见的手捏黏土定格风",
    "summary": "用软陶泥手工捏塑并逐帧拍摄，表面保留着真实的手指按压肌理。",
    "description": "每一帧细微形变都在材质上留下手工温度，哑光泥土微粒、边缘微凹与不完美对称感极具治愈魅力。非常适合儿童定格短片、独立趣味广告、食品包装创意以及温暖叙事插画。",
    "promptText": "Claymation, made by hand styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/made-by-hand/claymation.jpg",
        "caption": "黏土定格动画 Claymation 标准示例",
        "note": "指印清晰可见的手捏黏土定格风"
      }
    ]
  },
  {
    "id": "vs-styles-cut-out-animation",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "剪纸关节动画 Cut-Out Animation",
    "vsSubcat": "styles/made-by-hand",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "台面上分段拼合移动的平面纸片偶",
    "summary": "把剪裁好的平面纸片在关节处固定，于透光玻璃台面上逐帧摆拍移动。",
    "description": "角色各部位相互独立叠加，纸张毛边、微弱投影与前后景层深清晰可辨，运动带有干净爽脆的机械拼贴节奏。非常适合民俗童话短片、科普动画、手账风MV及实验艺术影片。",
    "promptText": "Cut Out Animation, made by hand styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/made-by-hand/cut-out-animation.jpg",
        "caption": "剪纸关节动画 Cut-Out Animation 标准示例",
        "note": "台面上分段拼合移动的平面纸片偶"
      }
    ]
  },
  {
    "id": "vs-styles-needle-felt",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "羊毛毡戳绣 Needle Felt",
    "vsSubcat": "styles/made-by-hand",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "蓬松绒毛包裹的软糯吸光手工体",
    "summary": "用戳针将散乱羊毛反复戳刺塑形，形成蓬松柔软且自带毛躁边缘的表面。",
    "description": "纤维会充分吸收光线而不产生锐利高光，整件作品散发出温暖松软的织物触感与笨拙可爱的手工呼吸感。极适用于治愈系定格动画、冬日主题海报、童书插图与萌宠IP形象。",
    "promptText": "Needle Felt, made by hand styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/made-by-hand/needle-felt.jpg",
        "caption": "羊毛毡戳绣 Needle Felt 标准示例",
        "note": "蓬松绒毛包裹的软糯吸光手工体"
      }
    ]
  },
  {
    "id": "vs-styles-paint-on-glass",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "玻璃油彩动画 Paint On Glass",
    "vsSubcat": "styles/made-by-hand",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "湿画涂抹间逐帧流变的油画光影",
    "summary": "在透光玻璃上涂抹缓干油画颜料逐帧修改，上一帧在擦抹中融入下一帧。",
    "description": "无法保留中间原稿的创作方式让笔触自带流动与蜕变的宿命感，透光玻璃赋予暗部深邃油润的胶质感与迷人光晕。常用于诗意艺术动画电影、意识流MV及高情感浓度视觉短片。",
    "promptText": "Paint On Glass, made by hand styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/made-by-hand/paint-on-glass.jpg",
        "caption": "玻璃油彩动画 Paint On Glass 标准示例",
        "note": "湿画涂抹间逐帧流变的油画光影"
      }
    ]
  },
  {
    "id": "vs-styles-paper-craft",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "立体纸艺折叠 Paper Craft",
    "vsSubcat": "styles/made-by-hand",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "多面折痕构筑的立体卡纸雕塑风",
    "summary": "用平整卡纸切割、折弯并粘合成三维造型，以无数平面切面逼近曲面。",
    "description": "纸张物理特性决定了每处弧度都化作锐利的折痕与棱角，配合纸纤维颗粒与清晰的边缘投影，显得精巧立体又富有建筑美感。适合橱窗展示设计、立体书概念、品牌节日视觉。",
    "promptText": "Paper Craft, made by hand styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/made-by-hand/paper-craft.jpg",
        "caption": "立体纸艺折叠 Paper Craft 标准示例",
        "note": "多面折痕构筑的立体卡纸雕塑风"
      }
    ]
  },
  {
    "id": "vs-styles-puppet-animation",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "实拍偶动画 Puppet Animation",
    "vsSubcat": "styles/made-by-hand",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "金属骨架穿真布料的手工微型人偶",
    "summary": "为金属可动骨架覆上皮肉并穿上真织物，在微缩实景棚中逐帧拍摄。",
    "description": "真实的布料褶皱、手工雕刻微表情与实拍微距景深交织出难以替代的实体幽微感与戏剧张力。非常适合暗黑童话电影、哥特奇幻短片、博物馆微缩展陈及精品定格动画创作。",
    "promptText": "Puppet Animation, made by hand styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/made-by-hand/puppet-animation.jpg",
        "caption": "实拍偶动画 Puppet Animation 标准示例",
        "note": "金属骨架穿真布料的手工微型人偶"
      }
    ]
  },
  {
    "id": "vs-styles-sand-on-glass",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "玻璃沙画 Sand On Glass",
    "vsSubcat": "styles/made-by-hand",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "背光玻璃上流沙聚散的颗粒剪影",
    "summary": "在背光透亮的玻璃板上拨弄细沙成像，画面完全由沙粒聚散与光隙组成。",
    "description": "松散沙粒无法凝固出死板硬边，所有形态都在扫、撒、推、抹间柔和过渡，自带漫散光晕与时间流逝的沧桑韵律。非常适合历史题材短片、沙画演出现场视觉及极简主义叙事MV。",
    "promptText": "Sand On Glass, made by hand styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/made-by-hand/sand-on-glass.jpg",
        "caption": "玻璃沙画 Sand On Glass 标准示例",
        "note": "背光玻璃上流沙聚散的颗粒剪影"
      }
    ]
  },
  {
    "id": "vs-styles-shadow-silhouette",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "皮影剪影动画 Shadow Silhouette",
    "vsSubcat": "styles/made-by-hand",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "背光透射下仅凭轮廓叙事的剪影戏",
    "summary": "用带关节的黑纸片在幕布后背光表演，画面完全靠外轮廓剪影传递一切。",
    "description": "舍弃内部五官与色彩细节后，所有肢体语言、道具轮廓与层叠镂空雕花都变得无比凝练而富于象征性。极适用于民间神话传说、悬疑氛围片头、诗意绘本及舞台艺术视觉。",
    "promptText": "Shadow Silhouette, made by hand styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/made-by-hand/shadow-silhouette.jpg",
        "caption": "皮影剪影动画 Shadow Silhouette 标准示例",
        "note": "背光透射下仅凭轮廓叙事的剪影戏"
      }
    ]
  },
  {
    "id": "vs-styles-wire-armature",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "金属丝骨架 Wire Armature",
    "vsSubcat": "styles/made-by-hand",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "不加修饰的裸露铝线动态人形架",
    "summary": "直接展示弯折铝线与球形关节的裸露骨架，不附着任何外层泥土或皮肉。",
    "description": "如同一幅在三维空间中立起来的金属线条素描，纯靠几道拧绞金属丝和重心支架就精确锁定动态张力与体态韵律。常用于雕塑基础演示、定格动画前期测试与极简工业美学装置。",
    "promptText": "Wire Armature, made by hand styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/made-by-hand/wire-armature.jpg",
        "caption": "金属丝骨架 Wire Armature 标准示例",
        "note": "不加修饰的裸露铝线动态人形架"
      }
    ]
  },
  {
    "id": "vs-styles-gouache-flat",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "水粉不透明平涂 Gouache Flat",
    "vsSubcat": "styles/painted",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "哑光浓彩层层覆盖的质朴绘本感",
    "summary": "使用不透明水粉颜料大面积平铺色块，且允许用浅色直接覆盖深色底。",
    "description": "既有饱满厚实的哑光粉质感，又比油画更清爽干练，笔触边缘柔和而微带干湿边界变化。非常适合儿童绘本插画、复古旅行招贴海报、风景写生速涂以及温暖柔和的生活向商业图。",
    "promptText": "Gouache Flat, painted styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/painted/gouache-flat.jpg",
        "caption": "水粉不透明平涂 Gouache Flat 标准示例",
        "note": "哑光浓彩层层覆盖的质朴绘本感"
      }
    ]
  },
  {
    "id": "vs-styles-ink-wash",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "水墨晕染 Ink Wash",
    "vsSubcat": "styles/painted",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "焦浓重淡清墨阶构筑的留白意境",
    "summary": "仅靠单一墨色稀释出浓淡干湿层次，完全以黑白灰明度关系撑起整幅画。",
    "description": "剥离色彩干扰后，水与墨在宣纸或水彩纸上的自然渗透、飞白枯笔及大面积留白成为全部视觉语言。非常适合东方意境插画、武侠江湖概念、禅意包装视觉及抒情水墨动画。",
    "promptText": "Ink Wash, painted styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/painted/ink-wash.jpg",
        "caption": "水墨晕染 Ink Wash 标准示例",
        "note": "焦浓重淡清墨阶构筑的留白意境"
      }
    ]
  },
  {
    "id": "vs-styles-limited-palette-dry-brush",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "限色干笔飞白 Limited Palette Dry Brush",
    "vsSubcat": "styles/painted",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "三四色配枯笔擦扫出的沧桑肌理",
    "summary": "将色彩严格限制在三四种以内，并用蘸墨极少的干笔扫出破碎飞白边缘。",
    "description": "极简色调迫使画面高度统一且充满情绪张力，干涩笔毛摩擦纸纹留下的破碎肌理则为画面注入风霜感与笔力速度。非常适合西部荒野插画、悬疑小说封面与粗犷表现主义速写。",
    "promptText": "Limited Palette Dry Brush, painted styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/painted/limited-palette-dry-brush.jpg",
        "caption": "限色干笔飞白 Limited Palette Dry Brush 标准示例",
        "note": "三四色配枯笔擦扫出的沧桑肌理"
      }
    ]
  },
  {
    "id": "vs-styles-oil-impasto",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "油画厚涂肌理 Oil Impasto",
    "vsSubcat": "styles/painted",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "堆叠出真实凸起阴影的刀笔油彩",
    "summary": "浓稠油画颜料厚重堆砌在画布上，立体笔触在光下会投出真实阴影。",
    "description": "颜料堆叠出的物理起伏不仅直接记录了作画时的力道、节奏与方向，也让色彩呈现出强烈的雕塑触感与浓郁油润光泽。非常适合表现主义肖像、经典油画风概念图与艺术感海报。",
    "promptText": "Oil Impasto, painted styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/painted/oil-impasto.jpg",
        "caption": "油画厚涂肌理 Oil Impasto 标准示例",
        "note": "堆叠出真实凸起阴影的刀笔油彩"
      }
    ]
  },
  {
    "id": "vs-styles-scratchboard",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "刮画版画风 Scratchboard",
    "vsSubcat": "styles/painted",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "黑底上刮刻白线的反向雕刻质感",
    "summary": "从全黑涂层的画板表面用刻刀刮出细密白线，以减法方式塑造光影造型。",
    "description": "颠覆常规白纸画黑线的习惯，画面犹如深邃夜幕中逐渐浮现出银白色光芒，密排刻线极具传统木刻版画的锐利与庄重感。适合神秘学书籍插图、复古精酿酒标与暗黑寓言故事画。",
    "promptText": "Scratchboard, painted styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/painted/scratchboard.jpg",
        "caption": "刮画版画风 Scratchboard 标准示例",
        "note": "黑底上刮刻白线的反向雕刻质感"
      }
    ]
  },
  {
    "id": "vs-styles-soft-pastel",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "干粉彩绘 Soft Pastel",
    "vsSubcat": "styles/painted",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "粉质颜料轻扫纸纹的柔雾触感",
    "summary": "用干性粉彩棒在粗纹纸上轻擦，粉粒留于纸齿间，形成柔雾般质感。",
    "description": "干燥粉尘浮于粗糙纸面，轻轻揉擦就能做出如空气般轻盈柔滑的过渡，暗部透出底纸肌理而不死黑。非常适合人物肖像写生、温柔梦幻风景、艺术画册以及轻盈治愈的绘本插图。",
    "promptText": "Soft Pastel, painted styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/painted/soft-pastel.jpg",
        "caption": "干粉彩绘 Soft Pastel 标准示例",
        "note": "粉质颜料轻扫纸纹的柔雾触感"
      }
    ]
  },
  {
    "id": "vs-styles-watercolour-bleed",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "水彩湿画晕染 Watercolour Bleed",
    "vsSubcat": "styles/painted",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "水色在湿纸上自由渗流留白高光",
    "summary": "将透明水彩滴入湿润纸面任其晕开渗色，仅靠留出画纸本白来表现高光。",
    "description": "水与颜料在纸纤维间自行交汇出难以复制的水渍水痕与通透边缘，层层叠染而不失清亮透明感。非常适合自然植物图鉴、城市水彩速写、治愈系诗意绘本以及文艺品牌包装设计。",
    "promptText": "Watercolour Bleed, painted styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/painted/watercolour-bleed.jpg",
        "caption": "水彩湿画晕染 Watercolour Bleed 标准示例",
        "note": "水色在湿纸上自由渗流留白高光"
      }
    ]
  },
  {
    "id": "vs-styles-clay-render",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "三维白模渲染 Clay Render",
    "vsSubcat": "styles/rendered-in-3d",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "剥离贴图只留素白形体与光影",
    "summary": "为全部模型赋予素白哑光材质，剔除色彩纹理以纯粹审视结构受光。",
    "description": "干净温和的漫反射石膏质感让每一处曲面起伏、倒角精度、缝隙闭塞阴影与体块穿插都无所遁形。是3D建模师作品集展示、雕塑造型推敲以及极简高端产品预览的标准视觉语言。",
    "promptText": "Clay Render, rendered in 3d styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/rendered-in-3d/clay-render.jpg",
        "caption": "三维白模渲染 Clay Render 标准示例",
        "note": "剥离贴图只留素白形体与光影"
      }
    ]
  },
  {
    "id": "vs-styles-diorama-render",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "微缩景观渲染 Diorama Render",
    "vsSubcat": "styles/rendered-in-3d",
    "dimensions": [
      "artStyle",
      "lens"
    ],
    "tagline": "移轴浅景深框住的掌心微缩世界",
    "summary": "将完整小场景浓缩在方寸底座上，并用移轴微距虚化营造桌面模型感。",
    "description": "极浅的景深与高角度俯拍视角强迫大脑将其识别为微型手工模型，四周整齐切断的剖面底座更添几分精致玩具的趣味。常用于游戏箱庭关卡展示、城市规划视觉与可爱主题KV。",
    "promptText": "Diorama Render, rendered in 3d styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/rendered-in-3d/diorama-render.jpg",
        "caption": "微缩景观渲染 Diorama Render 标准示例",
        "note": "移轴浅景深框住的掌心微缩世界"
      }
    ]
  },
  {
    "id": "vs-styles-felt-and-fabric",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "毛毡布艺渲染 Felt And Fabric",
    "vsSubcat": "styles/rendered-in-3d",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "绒毛与经纬织纹覆盖的暖意三维",
    "summary": "在三维角色表面铺满毛毡与织物，边缘自带细绒毛吸光柔化。",
    "description": "精细的布料经纬纹理加上表面细密逆光绒毛，彻底消除电脑CG常见的冰冷塑料感，让冰冷多边形显得软绵可亲。非常适合亲子动画宣传片、节日温情短片与家居品牌3D插画。",
    "promptText": "Felt And Fabric, rendered in 3d styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/rendered-in-3d/felt-and-fabric.jpg",
        "caption": "毛毡布艺渲染 Felt And Fabric 标准示例",
        "note": "绒毛与经纬织纹覆盖的暖意三维"
      }
    ]
  },
  {
    "id": "vs-styles-hand-painted-texture",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "三维手绘贴图 Hand Painted Texture",
    "vsSubcat": "styles/rendered-in-3d",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "光影笔触直接绘入贴图的风格化CG",
    "summary": "把笔触与光影直接画进模型贴图，无需复杂打光即可呈现手绘感。",
    "description": "由画师用笔刷决定每一处色温冷暖与边缘磨损，既拥有三维模型的自由旋转视角，又保留浓郁的手绘插画笔意与浪漫氛围。经典代表如《英雄联盟》风与独立风格化RPG游戏美术。",
    "promptText": "Hand Painted Texture, rendered in 3d styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/rendered-in-3d/hand-painted-texture.jpg",
        "caption": "三维手绘贴图 Hand Painted Texture 标准示例",
        "note": "光影笔触直接绘入贴图的风格化CG"
      }
    ]
  },
  {
    "id": "vs-styles-papercraft-render",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "三维折纸渲染 Papercraft Render",
    "vsSubcat": "styles/rendered-in-3d",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "硬朗纸面折痕构建的低模折纸质感",
    "summary": "用三维软件模拟平直卡纸拼折造型，在每个转角保留清晰纸折痕。",
    "description": "兼具低多边形的几何干练感与真实纸张的细微纤维厚度和切边高光，既轻盈灵动又不像纯抽象几何那样冰冷。适合儿童益智App、环保公益广告片以及精致贺卡风动态图形。",
    "promptText": "Papercraft Render, rendered in 3d styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/rendered-in-3d/papercraft-render.jpg",
        "caption": "三维折纸渲染 Papercraft Render 标准示例",
        "note": "硬朗纸面折痕构建的低模折纸质感"
      }
    ]
  },
  {
    "id": "vs-styles-plastic-toy",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "注塑玩具质感 Plastic Toy",
    "vsSubcat": "styles/rendered-in-3d",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "带合模线与水口痕迹的硬质塑胶",
    "summary": "把角色渲染成注塑塑料玩具，精准还原合模线、水口印与塑料反光。",
    "description": "真实的聚碳酸酯高光反射、微小的模具接缝线及可动卡扣结构，营造出仿佛刚从拼装板件剪下的工业玩具质感。非常适合潮流玩具概念预览、怀旧兵人视觉与趣味产品动画。",
    "promptText": "Plastic Toy, rendered in 3d styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/rendered-in-3d/plastic-toy.jpg",
        "caption": "注塑玩具质感 Plastic Toy 标准示例",
        "note": "带合模线与水口痕迹的硬质塑胶"
      }
    ]
  },
  {
    "id": "vs-styles-stylised-pbr",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "风格化 PBR 渲染 Stylised PBR",
    "vsSubcat": "styles/rendered-in-3d",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "真实物理光影加持下的夸张卡通造型",
    "summary": "在夸张卡通的几何造型上套用物理材质，呈现现代院线动画质感。",
    "description": "金属的粗糙度、布料的细织纹与皮肤次表面散射完全遵循物理光学规律，却包裹着充满想象力的卡通大眼与圆润体块，实现“荒诞造型配真实触感”的顶级商业院线动画水准。",
    "promptText": "Stylised Pbr, rendered in 3d styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/rendered-in-3d/stylised-pbr.jpg",
        "caption": "风格化 PBR 渲染 Stylised PBR 标准示例",
        "note": "真实物理光影加持下的夸张卡通造型"
      }
    ]
  },
  {
    "id": "vs-styles-subsurface-character",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "透光次表面质感 Subsurface Character",
    "vsSubcat": "styles/rendered-in-3d",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "光线穿透边缘泛出温润内发光",
    "summary": "模拟光线射入半透明物体并在内部散射，让角色受光边缘泛出温润柔光。",
    "description": "如玉石、蜡雕、果肉或真人耳廓般，薄弱处与背光边缘会流露出温暖的半透明色散光晕，瞬间赋予虚拟角色鲜活的生命温度。常用于写实CG皮肤、奇幻精灵、软糖潮玩及珠宝视觉。",
    "promptText": "Subsurface Character, rendered in 3d styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/rendered-in-3d/subsurface-character.jpg",
        "caption": "透光次表面质感 Subsurface Character 标准示例",
        "note": "光线穿透边缘泛出温润内发光"
      }
    ]
  },
  {
    "id": "vs-styles-toon-shaded",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "三渲二卡通渲染 Toon Shaded",
    "vsSubcat": "styles/rendered-in-3d",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "三维模型量化为扁平色带的动画感",
    "summary": "将三维光照切分为两三层锐利平涂色块，模拟二维手绘动画感。",
    "description": "结合三维运镜的绝对空间自由度与二维赛璐璐的清爽平面感，常辅以自适应屏幕粗细的轮廓描边。广泛用于现代日式二次元游戏、剧场版动画及动态广告。",
    "promptText": "Toon Shaded, rendered in 3d styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/rendered-in-3d/toon-shaded.jpg",
        "caption": "三渲二卡通渲染 Toon Shaded 标准示例",
        "note": "三维模型量化为扁平色带的动画感"
      }
    ]
  },
  {
    "id": "vs-styles-vinyl-designer-toy",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "搪胶潮玩质感 Vinyl Designer Toy",
    "vsSubcat": "styles/rendered-in-3d",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "一体成型哑光微柔的收藏级潮玩",
    "summary": "呈现收藏级搪胶潮玩特征：无关节一体成型，表面呈半哑光质感。",
    "description": "没有廉价塑料的刺眼高光，也无多余可动接缝，依靠极简饱满的几何块面、精准的漆面喷涂过渡与温润的软胶反光立足。是潮玩盲盒概念设计、艺术摆件提案的首选渲染风。",
    "promptText": "Vinyl Designer Toy, rendered in 3d styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/rendered-in-3d/vinyl-designer-toy.jpg",
        "caption": "搪胶潮玩质感 Vinyl Designer Toy 标准示例",
        "note": "一体成型哑光微柔的收藏级潮玩"
      }
    ]
  },
  {
    "id": "vs-styles-voxel",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "三维体素方块 Voxel",
    "vsSubcat": "styles/rendered-in-3d",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "规整等大立方体堆砌的立体像素风",
    "summary": "用等大立方体在三维网格堆砌万物，将平滑曲面转为立体像素。",
    "description": "既是二维像素画在三维空间的自然延伸，又具备真实的光线追踪阴影与环境光遮蔽，在极简积木秩序感中焕发出迷人的童趣。常用于沙盒游戏美术、建筑小品展示及科技潮流海报。",
    "promptText": "Voxel, rendered in 3d styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/rendered-in-3d/voxel.jpg",
        "caption": "三维体素方块 Voxel 标准示例",
        "note": "规整等大立方体堆砌的立体像素风"
      }
    ]
  },
  {
    "id": "vs-styles-anime-feature-film",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "剧场版动画电影 Anime Feature Film",
    "vsSubcat": "styles/studio-looks",
    "dimensions": [
      "artStyle",
      "lighting",
      "color"
    ],
    "tagline": "赛璐璐角色融入摄影级光晕实景",
    "summary": "将二维赛璐璐角色置入摄影级打光世界，叠满镜头炫光与空气景深。",
    "description": "将丁达尔光束、光学散景、暗角虚化与极度细腻写实的繁华街景，与清爽利落的动漫人物融为一体，缔造超越真实摄影的浪漫感官体验（如新海诚、京阿尼剧场版风格）。",
    "promptText": "Anime Feature Film, studio looks styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/studio-looks/anime-feature-film.jpg",
        "caption": "剧场版动画电影 Anime Feature Film 标准示例",
        "note": "赛璐璐角色融入摄影级光晕实景"
      }
    ]
  },
  {
    "id": "vs-styles-broadcast-flat-cartoon",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "电视扁平卡通 Broadcast Flat Cartoon",
    "vsSubcat": "styles/studio-looks",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "粗均匀描边配高饱和平涂的快节奏风",
    "summary": "粗实均匀的描边配高饱和纯粹平涂，专为电视卡通高效批量制作而生。",
    "description": "一切复杂光影和繁琐质感都被大幅精简，几何化造型在屏幕上极度清晰夺目，节奏明快活泼。是经典欧美电视动画片（如飞天小女警、探险活宝类）及轻快商业动画的标准范式。",
    "promptText": "Broadcast Flat Cartoon, studio looks styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/studio-looks/broadcast-flat-cartoon.jpg",
        "caption": "电视扁平卡通 Broadcast Flat Cartoon 标准示例",
        "note": "粗均匀描边配高饱和平涂的快节奏风"
      }
    ]
  },
  {
    "id": "vs-styles-cutout-web-cartoon",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "网页剪纸组件动画 Cutout Web Cartoon",
    "vsSubcat": "styles/studio-looks",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "硬投影纸片组件拼装驱动的轻动画",
    "summary": "将扁平剪纸风图形拆分组件，加硬边投影后直接位移旋转而非逐帧重绘。",
    "description": "各零件可无限复用并带有一层利落投影，如同在桌面上快速拨动硬卡纸一般幽默而干脆（如南方公园类质感）。非常适合趣味科普短视频、独立恶搞短片与高性价比商业动画。",
    "promptText": "Cutout Web Cartoon, studio looks styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/studio-looks/cutout-web-cartoon.jpg",
        "caption": "网页剪纸组件动画 Cutout Web Cartoon 标准示例",
        "note": "硬投影纸片组件拼装驱动的轻动画"
      }
    ]
  },
  {
    "id": "vs-styles-hyperreal-cg-creature",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "超写实 CG 生物 Hyperreal CG Creature",
    "vsSubcat": "styles/studio-looks",
    "dimensions": [
      "artStyle",
      "vfx",
      "lighting"
    ],
    "tagline": "遵循严苛摄影物理的幻想怪兽实拍",
    "summary": "为幻想生物赋予毛孔级皮毛与真实物理光照，营造毫末毕现的实拍奇观。",
    "description": "肌肉随奔跑产生真实皮下滑动，湿润眼角膜反射出片场环境光，即便对象是巨龙或异形也令人深信其活生生存在于镜头前。属于好莱坞顶级视效大片及写实怪兽概念设计的天花板水准。",
    "promptText": "Hyperreal Cg Creature, studio looks styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/studio-looks/hyperreal-cg-creature.jpg",
        "caption": "超写实 CG 生物 Hyperreal CG Creature 标准示例",
        "note": "遵循严苛摄影物理的幻想怪兽实拍"
      }
    ]
  },
  {
    "id": "vs-styles-painted-gouache-background",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "水粉实景配扁平角色 Painted Gouache Background",
    "vsSubcat": "styles/studio-looks",
    "dimensions": [
      "artStyle",
      "composition"
    ],
    "tagline": "灵动扁平角色穿梭于手绘水粉美术背景",
    "summary": "让线条利落的扁平角色置于水粉手绘背景中，形成动静材质对比。",
    "description": "背景用厚实水粉或水彩铺陈出细腻光影与呼吸感，前景角色则保持高度概括的平面色块以凸显表演焦点，这种黄金年代美术片式的反差极其优雅耐看。适合绘本风长片与高格调商业短片。",
    "promptText": "Painted Gouache Background, studio looks styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/studio-looks/painted-gouache-background.jpg",
        "caption": "水粉实景配扁平角色 Painted Gouache Background 标准示例",
        "note": "灵动扁平角色穿梭于手绘水粉美术背景"
      }
    ]
  },
  {
    "id": "vs-styles-replacement-face-puppet",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "换脸定格偶动画 Replacement Face Puppet",
    "vsSubcat": "styles/studio-looks",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "逐帧替换立体面具的微妙接缝美学",
    "summary": "逐帧为人偶更换预制打印面具以演绎丰富表情，同时刻意保留细微接缝。",
    "description": "借助现代3D打印替换件，定格偶获得了媲美二维手绘的丰富口型与夸张情绪，而鼻梁或发际线旁隐约可见的分模缝线恰好成为其手工艺真实性的迷人印记（如莱卡工作室电影风）。",
    "promptText": "Replacement Face Puppet, studio looks styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/studio-looks/replacement-face-puppet.jpg",
        "caption": "换脸定格偶动画 Replacement Face Puppet 标准示例",
        "note": "逐帧替换立体面具的微妙接缝美学"
      }
    ]
  },
  {
    "id": "vs-styles-soft-3d-character",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "柔光 3D 卡通角色 Soft 3D Character",
    "vsSubcat": "styles/studio-looks",
    "dimensions": [
      "artStyle",
      "lighting",
      "lens"
    ],
    "tagline": "长焦暖光下的圆润夸张三维拟真感",
    "summary": "在暖调长焦镜头下呈现夸张卡通比例，皮肤肌理与毛孔质感却极度逼真。",
    "description": "“离谱比例配严谨材质”形成反差萌，浅景深与柔美边缘轮廓光把人物烘托得温暖亲切，毫无塑料硬邦邦的数码感。是主流3D动画电影角色海报与高端品牌虚拟代言人的热门风格。",
    "promptText": "Soft 3d Character, studio looks styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/studio-looks/soft-3d-character.jpg",
        "caption": "柔光 3D 卡通角色 Soft 3D Character 标准示例",
        "note": "长焦暖光下的圆润夸张三维拟真感"
      }
    ]
  },
  {
    "id": "vs-styles-sprayed-halftone-comic",
    "tier": "basic",
    "group": "medium",
    "groupLabel": "画风",
    "label": "喷印网点潮漫风 Sprayed Halftone Comic",
    "vsSubcat": "styles/studio-looks",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "错版网点与墨线加持的立体美漫质感",
    "summary": "为三维渲染画面叠加上粗颗粒半调网点、印刷套色错位与手绘漫画墨线。",
    "description": "以复古印刷瑕疵打破三维CG的精密无菌感，色彩在暗部化作大颗CMYK网点并在边缘微微错版（类似《蜘蛛侠：平行宇宙》美学）。非常适合潮流街舞动画、电竞主视觉与潮酷美漫。",
    "promptText": "Sprayed Halftone Comic, studio looks styles style",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/studio-looks/sprayed-halftone-comic.jpg",
        "caption": "喷印网点潮漫风 Sprayed Halftone Comic 标准示例",
        "note": "错版网点与墨线加持的立体美漫质感"
      }
    ]
  }
]

export const LEGACY_AGENT_REF_ALIASES: Record<string, string> = {
  "cam-dolly-back": "ec-dolly-shot",
  "cam-dolly-zoom": "ec-dolly-zoom",
  "cam-drone-fpv": "ec-fpv-drone",
  "cam-handheld": "ec-shaky-cam",
  "cam-low-track": "ec-low-angle",
  "cam-onetake": "ec-tracking",
  "cam-orbit": "ec-arc-movement",
  "cam-slow-push": "ec-zoom-in",
  "cam-snorricam": "ec-snorricam",
  "cam-static": "ec-fixed-camera",
  "cam-top-down-god": "ec-overhead",
  "cam-whip-pan": "ec-whip-pan",
  "lens-14-ultra": "ec-ultra-wide-zero-d",
  "lens-24": "ec-wide-shot",
  "lens-35": "ec-dolly-shot",
  "lens-50": "ec-two-shot",
  "lens-85": "ec-focal-focus",
  "lens-anamorphic": "ec-wide-shot",
  "lens-extreme-cu": "ec-close-up",
  "lens-fisheye": "ec-fisheye",
  "lens-high-topdown": "ec-overhead",
  "lens-macro": "ec-magnification",
  "lens-split-diopter": "ec-split-diopter",
  "lens-tilt-shift": "ec-tilt-shift",
  "light-biolum": "ec-night-vision",
  "light-blue-hour": "ec-haze",
  "light-butterfly": "ec-spotlight",
  "light-candle-fire": "ec-halation",
  "light-chiaroscuro": "ec-hard-light",
  "light-godray": "ec-haze",
  "light-golden-hour": "ec-halation",
  "light-hard-55": "ec-hard-light",
  "light-high-key": "ec-spotlight",
  "light-low-key": "ec-vignette",
  "light-rain-neon": "ec-reflections",
  "light-rim-edge": "ec-silhouette",
  "light-seaside": "ec-wide-shot",
  "light-silhouette": "ec-silhouette",
  "light-tungsten": "ec-halation",
  "light-window-soft": "ec-haze",
  "medium-16mm": "ec-halation",
  "medium-35mm-jp": "ec-dreamcore",
  "medium-cel90": "ec-stop-motion",
  "medium-ink-wash": "ec-silhouette",
  "medium-kodak5219": "ec-halation",
  "medium-stained-glass": "ec-reflections",
  "shutter-bullet-time": "ec-bullet-time",
  "shutter-fast-freeze": "ec-freeze-frame",
  "shutter-slow-blur": "ec-motion-blur",
  "shutter-step-print": "ec-step-printing",
  "tone-autumn-rust": "ec-color-shift",
  "tone-crimson-mint": "ec-central-framing",
  "tone-desert-ochre": "ec-dystopian",
  "tone-duotone-split": "ec-color-shift",
  "tone-morandi-muted": "ec-dreamcore",
  "tone-nordic-cold": "ec-dystopian",
  "tone-pastel": "ec-dreamcore",
  "tone-silver-bw": "ec-hard-light",
  "tone-summer-blue": "ec-floating",
  "tone-sunset-synth": "ec-color-shift",
  "tone-teal-amber": "ec-color-shift",
  "tone-wongkarwai": "ec-step-printing"
}

const _baseAgentRefMap = new Map(AGENT_REF_PRESETS.map((item) => [item.id, item]))

export const AGENT_REF_MAP = new Map<string, AgentRefPreset>([
  ..._baseAgentRefMap.entries(),
  ...Object.entries(LEGACY_AGENT_REF_ALIASES)
    .map(([oldId, newId]) => {
      const target = _baseAgentRefMap.get(newId)
      return target ? ([oldId, target] as const) : null
    })
    .filter((pair): pair is readonly [string, AgentRefPreset] => Boolean(pair)),
])
