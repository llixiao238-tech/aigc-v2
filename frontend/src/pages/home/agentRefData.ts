/* ============================================================================
   导演空间 (Director's Space) v1.4 — 5+1 正交原子影视词库
   - 5 大纯原子维度（构图 / 色彩 / 光影 / 运镜 / 画风）+ 1 混合风格独立分区
   - 03 光影内置连续式 3D 打光台锚点坐标；02 色彩保留 4×4 调控色带
   ============================================================================ */

import {
  AGENT_REF_GROUPS,
  CINEMA_DIMENSIONS,
  CINEMA_DIMENSION_MAP,
  DIRECTOR_DIMENSIONS,
  DIRECTOR_DIMENSION_MAP,
  MIXED_CATEGORIES,
  MIXED_CATEGORY_MAP,
  STYLE_TIERS,
  STYLE_TIER_MAP,
  formatAgentRefSnippet,
  type AgentRefDemo,
  type AgentRefGroupKey,
  type AgentRefPreset,
  type CinemaDimensionKey,
  type ColorFilterTags,
  type CustomLightingPrompt,
  type DirectorDimensionKey,
  type HomeUserRef,
  type LightingAnchorSpec,
  type LightingParams,
  type MixedCategoryKey,
  type StyleTierKey,
  type ViewfinderOverlayType,
} from './homeData'

export {
  AGENT_REF_GROUPS,
  CINEMA_DIMENSIONS,
  CINEMA_DIMENSION_MAP,
  DIRECTOR_DIMENSIONS,
  DIRECTOR_DIMENSION_MAP,
  MIXED_CATEGORIES,
  MIXED_CATEGORY_MAP,
  STYLE_TIERS,
  STYLE_TIER_MAP,
  formatAgentRefSnippet,
  type AgentRefDemo,
  type AgentRefGroupKey,
  type AgentRefPreset,
  type CinemaDimensionKey,
  type ColorFilterTags,
  type CustomLightingPrompt,
  type DirectorDimensionKey,
  type HomeUserRef,
  type LightingAnchorSpec,
  type LightingParams,
  type MixedCategoryKey,
  type StyleTierKey,
  type ViewfinderOverlayType,
}

export const AGENT_REF_PRESETS: AgentRefPreset[] = [
  {
    "id": "vs-extreme-long-shot",
    "group": "lens",
    "groupLabel": "构图 · 景别",
    "label": "大远景 EWS",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_shot_size",
    "subcatLabel": "景别 Shot Size",
    "mutexGroup": "mutex-shot-size",
    "tagline": "环境吞没人物，确立宏观尺度",
    "summary": "主体极小、环境占绝对主导。",
    "description": "大远景将人物缩小至环境中的微点，强调空间浩瀚、孤独感或故事发生的宏大地理背景。",
    "promptText": "大远景 Extreme Long Shot：大远景将人物缩小至环境中的微点，强调空间浩瀚、孤独感或故事发生的宏大地理背景。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/extreme-long-shot.mp4",
        "caption": "大远景 Extreme Long Shot 标准示例",
        "note": "环境吞没人物，确立宏观尺度"
      }
    ],
    "overlayType": "shot-scale-guide"
  },
  {
    "id": "ec-wide-shot",
    "group": "lens",
    "groupLabel": "构图 · 景别",
    "label": "远景 WS",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_shot_size",
    "subcatLabel": "景别 Shot Size",
    "mutexGroup": "mutex-shot-size",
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
      },
      {
        "id": "merged-vs-long-shot",
        "url": "/vs-assets/shot-types/long-shot.mp4",
        "caption": "远景 Long Shot · 合并参考",
        "note": "完整全身与周围环境共存"
      }
    ],
    "overlayType": "shot-scale-guide"
  },
  {
    "id": "vs-full-body",
    "group": "lens",
    "groupLabel": "构图 · 景别",
    "label": "全景 FS",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_shot_size",
    "subcatLabel": "景别 Shot Size",
    "mutexGroup": "mutex-shot-size",
    "tagline": "头顶至脚底紧凑留白",
    "summary": "人物全身完整呈现且占据画面主要高度。",
    "description": "全身景在保留少量上下留白的前提下完整展示服装造型、肢体语言与站姿气场，常用于时装与角色登场。",
    "promptText": "全景 Full Shot：全身景在保留少量上下留白的前提下完整展示服装造型、肢体语言与站姿气场，常用于时装与角色登场。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/full-body.mp4",
        "caption": "全身景 Full Body 标准示例",
        "note": "头顶至脚底紧凑留白"
      }
    ],
    "overlayType": "shot-scale-guide"
  },
  {
    "id": "vs-medium-wide-shot",
    "group": "lens",
    "groupLabel": "构图 · 景别",
    "label": "中远景 MWS",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_shot_size",
    "subcatLabel": "景别 Shot Size",
    "mutexGroup": "mutex-shot-size",
    "tagline": "膝盖以上与环境并重",
    "summary": "人物取景自小腿或膝部以上，兼顾肢体动作与周边环境空间关系",
    "description": "Medium wide shot (MWS) framing the subject from below the knees while preserving ample surrounding architectural and environmental context, classic narrative balance between action and space",
    "promptText": "Medium wide shot (MWS) framing the subject from below the knees while preserving ample surrounding architectural and environmental context, classic narrative balance between action and space",
    "needsAsset": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/cowboy-shot.mp4",
        "caption": "中远景 MWS",
        "note": "待补真实影视参考图集（≥6张）"
      }
    ],
    "overlayType": "shot-scale-guide"
  },
  {
    "id": "vs-cowboy-shot",
    "group": "lens",
    "groupLabel": "构图 · 景别",
    "label": "牛仔景 Cowboy",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_shot_size",
    "subcatLabel": "景别 Shot Size",
    "mutexGroup": "mutex-shot-size",
    "tagline": "大腿中部至头顶的张力景别",
    "summary": "裁切在大腿中部，兼顾表情与手部动作。",
    "description": "源于西部片展示腰间配枪的需求，牛仔景在中景与全身之间取得平衡，适合表现角色蓄势待发的姿态。",
    "promptText": "中全景 Medium Wide Shot：源于西部片展示腰间配枪的需求，牛仔景在中景与全身之间取得平衡，适合表现角色蓄势待发的姿态。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/cowboy-shot.mp4",
        "caption": "牛仔景 Cowboy Shot 标准示例",
        "note": "大腿中部至头顶的张力景别"
      }
    ],
    "overlayType": "shot-scale-guide"
  },
  {
    "id": "vs-medium-shot",
    "group": "lens",
    "groupLabel": "构图 · 景别",
    "label": "中景 MS",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_shot_size",
    "subcatLabel": "景别 Shot Size",
    "mutexGroup": "mutex-shot-size",
    "tagline": "腰部以上，最自然的叙事距离",
    "summary": "呈现腰部以上动作与环境互动。",
    "description": "中景模拟社交对话时的舒适视距，兼顾面部情绪、手势交流与背景信息，是影视剪辑使用率最高的景别。",
    "promptText": "中景 Medium Shot：中景模拟社交对话时的舒适视距，兼顾面部情绪、手势交流与背景信息，是影视剪辑使用率最高的景别。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/medium-shot.mp4",
        "caption": "中景 Medium Shot 标准示例",
        "note": "腰部以上，最自然的叙事距离"
      }
    ],
    "overlayType": "shot-scale-guide"
  },
  {
    "id": "vs-medium-close-up",
    "group": "lens",
    "groupLabel": "构图 · 景别",
    "label": "中近景 MCU",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_shot_size",
    "subcatLabel": "景别 Shot Size",
    "mutexGroup": "mutex-shot-size",
    "tagline": "胸部以上，聚焦神态与呼吸",
    "summary": "从胸口切至头顶，情绪表达更聚焦。",
    "description": "中近景剥离多余手部与环境干扰，将观众注意力集中于眼神、微表情与肩颈姿态，适合对白与情感递进。",
    "promptText": "中近景 Medium Close-Up：中近景剥离多余手部与环境干扰，将观众注意力集中于眼神、微表情与肩颈姿态，适合对白与情感递进。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/medium-close-up.mp4",
        "caption": "中近景 Medium Close-Up 标准示例",
        "note": "胸部以上，聚焦神态与呼吸"
      }
    ],
    "overlayType": "shot-scale-guide"
  },
  {
    "id": "ec-close-up",
    "group": "lens",
    "groupLabel": "构图 · 景别",
    "label": "特写 CU",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_shot_size",
    "subcatLabel": "景别 Shot Size",
    "mutexGroup": "mutex-shot-size",
    "tagline": "紧贴面部或关键细节放大微表情与情绪张力",
    "summary": "紧贴面部或关键细节放大微表情与情绪张力",
    "description": "紧贴面部或关键细节放大微表情与情绪张力",
    "promptText": "特写 Close-Up：紧贴面部或关键细节放大微表情与情绪张力",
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
    ],
    "overlayType": "shot-scale-guide"
  },
  {
    "id": "vs-extreme-close-up",
    "group": "lens",
    "groupLabel": "构图 · 景别",
    "label": "大特写 ECU",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_shot_size",
    "subcatLabel": "景别 Shot Size",
    "mutexGroup": "mutex-shot-size",
    "tagline": "微观细节充满整个银幕",
    "summary": "放大眼睛、指尖或器物局部纹理。",
    "description": "大特写把极小细节推至全画幅，营造强烈生理冲击力、悬疑线索感或极致材质表现。",
    "promptText": "大特写 Extreme Close-Up：大特写把极小细节推至全画幅，营造强烈生理冲击力、悬疑线索感或极致材质表现。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/extreme-close-up.mp4",
        "caption": "大特写 Extreme Close-Up 标准示例",
        "note": "微观细节充满整个银幕"
      }
    ],
    "overlayType": "shot-scale-guide"
  },
  {
    "id": "vs-eye-level",
    "group": "camera",
    "groupLabel": "构图 · 机位",
    "label": "平视 Eye-Level",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_angle",
    "subcatLabel": "机位 Camera Angles",
    "mutexGroup": "mutex-angle",
    "tagline": "客观中立的人眼视线高度",
    "summary": "镜头与人物眼睛齐平。",
    "description": "平视机位是最自然、无偏见的视角，不刻意夸大或矮化角色，适合写实叙事与平等对话。",
    "promptText": "平视机位 Eye-Level：平视机位是最自然、无偏见的视角，不刻意夸大或矮化角色，适合写实叙事与平等对话。",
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
    "group": "camera",
    "groupLabel": "构图 · 机位",
    "label": "肩平 Shoulder-Level",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_angle",
    "subcatLabel": "机位 Camera Angles",
    "mutexGroup": "mutex-angle",
    "tagline": "略低于平视的柔和权威感",
    "summary": "机位位于肩部高度轻微仰视。",
    "description": "肩平机位在看似自然的观感中悄然增强角色气场，同时比典型低机位更克制含蓄。",
    "promptText": "肩平机位 Shoulder-Level：肩平机位在看似自然的观感中悄然增强角色气场，同时比典型低机位更克制含蓄。",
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
    "id": "vs-knee-level",
    "group": "camera",
    "groupLabel": "构图 · 机位",
    "label": "膝平 Knee-Level",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_angle",
    "subcatLabel": "机位 Camera Angles",
    "mutexGroup": "mutex-angle",
    "tagline": "贴近膝盖高度的动势观察",
    "summary": "机位降至人物膝盖高度水平拍摄，放大步伐节奏与人物挺拔体态",
    "description": "Knee-level camera height positioned near the subject knees looking slightly forward, emphasizing stride, tailored silhouette, and subtle heroic stature without steep upward distortion",
    "promptText": "Knee-level camera height positioned near the subject knees looking slightly forward, emphasizing stride, tailored silhouette, and subtle heroic stature without steep upward distortion",
    "needsAsset": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-angles/hip-level.jpg",
        "caption": "膝平 Knee-Level",
        "note": "待补真实影视参考图集（≥6张）"
      }
    ]
  },
  {
    "id": "vs-ground-level-flush",
    "group": "camera",
    "groupLabel": "构图 · 机位",
    "label": "贴地 Ground-Level",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_angle",
    "subcatLabel": "机位 Camera Angles",
    "mutexGroup": "mutex-angle",
    "tagline": "机位",
    "summary": "水平贴地机位",
    "description": "Ground-level flush camera resting directly on the floor surface looking horizontally across the ground plane, foreground asphalt or floor texture stretching into the distance with footsteps and wheels looming close",
    "promptText": "Ground-level flush camera resting directly on the floor surface looking horizontally across the ground plane, foreground asphalt or floor texture stretching into the distance with footsteps and wheels looming close",
    "needsAsset": true,
    "demos": [
      {
        "url": "/eyecandy-assets/low-angle/cover.mp4",
        "caption": "水平贴地机位（待补专用素材）",
        "id": "vs-ground-level-flush-d1",
        "note": "水平贴地机位（待补专用素材）"
      }
    ]
  },
  {
    "id": "ec-low-angle",
    "group": "camera",
    "groupLabel": "构图 · 机位",
    "label": "仰拍 Low Angle",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_angle",
    "subcatLabel": "机位 Camera Angles",
    "mutexGroup": "mutex-angle",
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
    "id": "vs-straight-up-angle",
    "group": "camera",
    "groupLabel": "构图 · 机位",
    "label": "90° 垂直仰拍 Looking Straight Up",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_angle",
    "subcatLabel": "机位 Camera Angles",
    "mutexGroup": "mutex-angle",
    "tagline": "机位",
    "summary": "90°垂直朝天仰拍",
    "description": "90-degree nadir camera angle pointing straight up toward the sky or ceiling, towering vertical lines converging overhead, dizzying monumental scale",
    "promptText": "90-degree nadir camera angle pointing straight up toward the sky or ceiling, towering vertical lines converging overhead, dizzying monumental scale",
    "needsAsset": true,
    "demos": [
      {
        "url": "/eyecandy-assets/worms-eye/cover.mp4",
        "caption": "90°垂直朝天仰拍（待补专用素材）",
        "id": "vs-straight-up-angle-d1",
        "note": "90°垂直朝天仰拍（待补专用素材）"
      }
    ]
  },
  {
    "id": "ec-high-angle",
    "group": "camera",
    "groupLabel": "构图 · 机位",
    "label": "俯拍 High Angle",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_angle",
    "subcatLabel": "机位 Camera Angles",
    "mutexGroup": "mutex-angle",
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
    "group": "camera",
    "groupLabel": "构图 · 机位",
    "label": "90° 顶拍 Overhead / Bird's Eye",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_angle",
    "subcatLabel": "机位 Camera Angles",
    "mutexGroup": "mutex-angle",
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
    "id": "ec-dutch-angle",
    "group": "camera",
    "groupLabel": "构图 · 机位",
    "label": "荷兰斜角 Dutch Angle",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_angle",
    "subcatLabel": "机位 Camera Angles",
    "mutexGroup": "mutex-angle",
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
    "id": "vs-rule-of-thirds",
    "group": "lens",
    "groupLabel": "构图 · 框景",
    "label": "三分法 Rule of Thirds",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_a",
    "subGroupLabel": "A. 落点与几何平衡",
    "mutexGroup": "mutex-framing",
    "tagline": "黄金交叉点上的视觉平衡",
    "summary": "主体置于横竖三分线交点处。",
    "description": "三分法是最经典、稳妥的构图法则，通过留出视线与行进空间让画面兼具秩序与呼吸感。",
    "promptText": "三分法构图 Rule of Thirds：三分法是最经典、稳妥的构图法则，通过留出视线与行进空间让画面兼具秩序与呼吸感。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/rule-of-thirds.jpg",
        "caption": "三分法构图 Rule of Thirds 标准示例",
        "note": "黄金交叉点上的视觉平衡"
      }
    ],
    "overlayType": "thirds"
  },
  {
    "id": "ec-central-framing",
    "group": "lens",
    "groupLabel": "构图 · 框景",
    "label": "中心构图 Center",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_a",
    "subGroupLabel": "A. 落点与几何平衡",
    "mutexGroup": "mutex-framing",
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
      },
      {
        "id": "merged-vs-centered-composition",
        "url": "/vs-assets/composition/centered-composition.jpg",
        "caption": "居中构图 Centered Composition · 合并参考",
        "note": "绝对中轴带来的庄重对称与凝视"
      }
    ],
    "overlayType": "center-cross"
  },
  {
    "id": "vs-symmetry",
    "group": "lens",
    "groupLabel": "构图 · 框景",
    "label": "镜像对称 Symmetry",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_a",
    "subGroupLabel": "A. 落点与几何平衡",
    "mutexGroup": "mutex-framing",
    "tagline": "严格轴对称的仪式与秩序",
    "summary": "左右或上下呈严密几何镜像呼应，强化庄重仪式感与控制秩序",
    "description": "Strict symmetrical mirror composition aligned precisely along the central vertical axis, balanced architectural geometry on both halves creating formal stillness and ritual authority",
    "promptText": "Strict symmetrical mirror composition aligned precisely along the central vertical axis, balanced architectural geometry on both halves creating formal stillness and ritual authority",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/symmetry.jpg",
        "caption": "镜像对称 Symmetry 标准示例",
        "note": "严格轴对称的仪式与秩序"
      }
    ],
    "overlayType": "symmetry-axis"
  },
  {
    "id": "vs-asymmetry",
    "group": "lens",
    "groupLabel": "构图 · 框景",
    "label": "非对称平衡 Asymmetrical Balance",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_a",
    "subGroupLabel": "A. 落点与几何平衡",
    "mutexGroup": "mutex-framing",
    "tagline": "大小虚实对冲的动态张力",
    "summary": "利用视觉重量、明暗或色彩面积在不对称布局中达成精妙平衡",
    "description": "Asymmetrical visual balance composition, a strong foreground subject on one side counterweighted by smaller distant accents, light pools, or negative space on the opposite side for organic cinema tension",
    "promptText": "Asymmetrical visual balance composition, a strong foreground subject on one side counterweighted by smaller distant accents, light pools, or negative space on the opposite side for organic cinema tension",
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
    "id": "vs-triangular-composition",
    "group": "lens",
    "groupLabel": "构图 · 框景",
    "label": "三角构图 Triangle",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_a",
    "subGroupLabel": "A. 落点与几何平衡",
    "mutexGroup": "mutex-framing",
    "tagline": "稳固金字塔式的视觉锚点",
    "summary": "人物或元素构成三角支撑结构。",
    "description": "三角形构图兼具稳重感与向上汇聚的张力，非常适合群像主次关系与雕塑感静物。",
    "promptText": "三角形构图 Triangular：三角形构图兼具稳重感与向上汇聚的张力，非常适合群像主次关系与雕塑感静物。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/triangular-composition.jpg",
        "caption": "三角形构图 Triangular 标准示例",
        "note": "稳固金字塔式的视觉锚点"
      }
    ],
    "overlayType": "triangle"
  },
  {
    "id": "vs-diagonal-composition",
    "group": "lens",
    "groupLabel": "构图 · 框景",
    "label": "对角线 Diagonal",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_a",
    "subGroupLabel": "A. 落点与几何平衡",
    "mutexGroup": "mutex-framing",
    "tagline": "倾斜轴线注入速度与不安",
    "summary": "主体沿画面对角线排布。",
    "description": "对角线打破横平竖直的稳定感，赋予静帧强烈的动势、倾斜感与视觉活力。",
    "promptText": "对角线构图 Diagonal：对角线打破横平竖直的稳定感，赋予静帧强烈的动势、倾斜感与视觉活力。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/diagonal-composition.jpg",
        "caption": "对角线构图 Diagonal 标准示例",
        "note": "倾斜轴线注入速度与不安"
      },
      {
        "id": "merged-vs-incline",
        "url": "/vs-assets/camera-angles/incline.jpg",
        "caption": "斜坡机位 Incline · 合并参考",
        "note": "地平线斜切画面的失衡张力"
      }
    ],
    "overlayType": "diagonal"
  },
  {
    "id": "vs-short-siding",
    "group": "lens",
    "groupLabel": "构图 · 框景",
    "label": "短边压迫 Short-Siding",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_a",
    "subGroupLabel": "A. 落点与几何平衡",
    "mutexGroup": "mutex-framing",
    "tagline": "人物面向紧贴画框短边",
    "summary": "故意去掉视线前方的留白。",
    "description": "短边构图违背常规视线留白法则，瞬间制造出窒息、疏离与人物被困住的心理暗示。",
    "promptText": "短边反常压迫构图（Short-Siding）：人物偏置于画框最边缘一侧且面朝紧贴的近侧画框死角，视线前方零呼吸留白，身后另一侧留出大片空旷压抑的背景负空间",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/short-siding.jpg",
        "caption": "短边压迫 Short-Siding 标准示例",
        "note": "人物面向紧贴画框短边"
      }
    ],
    "overlayType": "short-side"
  },
  {
    "id": "vs-golden-ratio",
    "group": "lens",
    "groupLabel": "构图 · 框景",
    "label": "黄金螺旋 Golden Spiral",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_a",
    "subGroupLabel": "A. 落点与几何平衡",
    "mutexGroup": "mutex-framing",
    "tagline": "斐波那契螺旋自然引力",
    "summary": "画面元素沿黄金螺旋曲线层层卷收至焦点，呈现古典优雅的视觉流动性",
    "description": "Golden ratio Fibonacci spiral composition guiding the viewer eye naturally through sweeping architectural curves and layered elements directly into the focal subject",
    "promptText": "Golden ratio Fibonacci spiral composition guiding the viewer eye naturally through sweeping architectural curves and layered elements directly into the focal subject",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/golden-ratio.jpg",
        "caption": "黄金螺旋 Golden Spiral 标准示例",
        "note": "螺旋韵律引导自然视线"
      }
    ],
    "overlayType": "golden-spiral"
  },
  {
    "id": "vs-negative-space",
    "group": "lens",
    "groupLabel": "构图 · 框景",
    "label": "极简留白 Negative Space",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_a",
    "subGroupLabel": "A. 落点与几何平衡",
    "mutexGroup": "mutex-framing",
    "tagline": "大面积纯净空白强化孤寂与高级感",
    "summary": "主体占比极小，四周大面积留空。",
    "description": "留白构图剔除一切干扰，用克制的空白衬托情绪浓度，常用于极简海报与抒情镜头。",
    "promptText": "留白构图 Negative Space：留白构图剔除一切干扰，用克制的空白衬托情绪浓度，常用于极简海报与抒情镜头。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/negative-space.jpg",
        "caption": "留白构图 Negative Space 标准示例",
        "note": "大面积纯净空白强化孤寂与高级感"
      },
      {
        "id": "merged-vs-void",
        "url": "/vs-assets/composition/void.jpg",
        "caption": "虚空留白 Void · 合并参考",
        "note": "大面积暗部或留白承载无形压迫"
      }
    ],
    "overlayType": "thirds"
  },
  {
    "id": "vs-one-point-perspective",
    "group": "lens",
    "groupLabel": "构图 · 框景",
    "label": "单点透视 One-Point Perspective",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_b",
    "subGroupLabel": "B. 空间结构与画框",
    "mutexGroup": "mutex-framing",
    "tagline": "所有纵深线汇聚中心一点",
    "summary": "走廊与街道直指画面正中央灭点。",
    "description": "单点透视结合居中机位产生极具催眠感的纵深吸入效应，令观众视线直坠画面核心。",
    "promptText": "单点透视 One-Point Perspective：单点透视结合居中机位产生极具催眠感的纵深吸入效应，令观众视线直坠画面核心。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/one-point-perspective.jpg",
        "caption": "单点透视 One-Point Perspective 标准示例",
        "note": "所有纵深线汇聚中心一点"
      }
    ],
    "overlayType": "one-point"
  },
  {
    "id": "vs-leading-lines",
    "group": "lens",
    "groupLabel": "构图 · 框景",
    "label": "直线引导线 Leading Lines",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_b",
    "subGroupLabel": "B. 空间结构与画框",
    "mutexGroup": "mutex-framing",
    "tagline": "道路与线条将视线拉向深处",
    "summary": "利用建筑、铁轨或光影直线引导目光。",
    "description": "引导线在二维画幅中强力撬动三维纵深，把观众视线毫无阻碍地牵引至核心主体。",
    "promptText": "引导线构图 Leading Lines：引导线在二维画幅中强力撬动三维纵深，把观众视线毫无阻碍地牵引至核心主体。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/leading-lines.jpg",
        "caption": "引导线构图 Leading Lines 标准示例",
        "note": "道路与线条将视线拉向深处"
      }
    ],
    "overlayType": "two-point"
  },
  {
    "id": "vs-s-curve",
    "group": "lens",
    "groupLabel": "构图 · 框景",
    "label": "S 型曲线 S-Curve",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_b",
    "subGroupLabel": "B. 空间结构与画框",
    "mutexGroup": "mutex-framing",
    "tagline": "蜿蜒柔美的 S 形视觉走廊牵引目光游向深处",
    "summary": "借河流、公路或光影曲线构成优雅的 S 形视觉路径，延展纵深与诗意韵律",
    "description": "利用自然蜿蜒的道路、河流、栏杆或人物队列在画框内形成柔和的 S 型视觉引导线，让观众视线从前景缓步游移至远景主体，赋予画面舒展流畅的纵深张力。",
    "promptText": "S 型曲线引导 S-Curve：画面中由前景蜿蜒延伸至远景主体的柔和 S 形路径（道路、河流或建筑曲线），自然牵引视线层层深入，兼顾流畅韵律与空间纵深",
    "needsAsset": true,
    "demos": [
      {
        "id": "placeholder",
        "url": "/vs-assets/composition/leading-lines.jpg",
        "caption": "S 型曲线引导 S-Curve · 待替换占位素材",
        "note": "新增词条临时占位，请在 /style-audit 中替换专属素材"
      }
    ],
    "overlayType": "golden-spiral"
  },
  {
    "id": "vs-radial-framing",
    "group": "lens",
    "groupLabel": "构图 · 框景",
    "label": "圆形向心 Circular / Radial",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_b",
    "subGroupLabel": "B. 空间结构与画框",
    "mutexGroup": "mutex-framing",
    "tagline": "空间与层次",
    "summary": "圆形/向心包围构图",
    "description": "Radial concentric composition, surrounding crowds, architectural rings, or spiral geometry converging inward around a single focal subject at the center, magnetic centripetal pull",
    "promptText": "Radial concentric composition, surrounding crowds, architectural rings, or spiral geometry converging inward around a single focal subject at the center, magnetic centripetal pull",
    "needsAsset": true,
    "demos": [
      {
        "url": "/vs-assets/composition/frame-in-frame.jpg",
        "caption": "圆形/向心包围构图（待补专用素材）",
        "id": "vs-radial-framing-d1",
        "note": "圆形/向心包围构图（待补专用素材）"
      }
    ]
  },
  {
    "id": "vs-frame-in-frame",
    "group": "lens",
    "groupLabel": "构图 · 框景",
    "label": "框中框 Frame within a Frame",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_b",
    "subGroupLabel": "B. 空间结构与画框",
    "mutexGroup": "mutex-framing",
    "tagline": "门窗与拱洞的二次聚焦",
    "summary": "借前景开口框住核心主体。",
    "description": "画中画利用门框、窗格、枝叶等物理边界制造景深层次与窥视感，进一步锁死焦点。",
    "promptText": "框式构图 Frame within a Frame：画中画利用门框、窗格、枝叶等物理边界制造景深层次与窥视感，进一步锁死焦点。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/frame-in-frame.jpg",
        "caption": "画中画框 Frame in Frame 标准示例",
        "note": "门窗与拱洞的二次聚焦"
      },
      {
        "id": "merged-vs-windows",
        "url": "/vs-assets/composition/windows.jpg",
        "caption": "窗格构图 Windows · 合并参考",
        "note": "借玻璃与框格区隔内外的窥视感"
      }
    ],
    "overlayType": "frame-in-frame"
  },
  {
    "id": "vs-dirty-frame",
    "group": "lens",
    "groupLabel": "构图 · 框景",
    "label": "前景遮挡 Dirty Frame",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_b",
    "subGroupLabel": "B. 空间结构与画框",
    "mutexGroup": "mutex-framing",
    "tagline": "前景虚化边缘营造纪实临场感",
    "summary": "刻意让门框、肩膀或杂物边缘入画。",
    "description": "脏框打破广告般的过度整洁，模拟偷窥或亲历现场的粗糙真实感，让空间更可信。",
    "promptText": "脏框遮挡 Dirty Frame：脏框打破广告般的过度整洁，模拟偷窥或亲历现场的粗糙真实感，让空间更可信。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/dirty-frame.jpg",
        "caption": "脏框遮挡 Dirty Frame 标准示例",
        "note": "前景虚化边缘营造纪实临场感"
      },
      {
        "id": "merged-vs-foreground-interest",
        "url": "/vs-assets/composition/foreground-interest.jpg",
        "caption": "前景锚点 Foreground Interest · 合并参考",
        "note": "贴近镜头的元素拉满临场感"
      }
    ],
    "overlayType": "frame-in-frame"
  },
  {
    "id": "vs-planimetric",
    "group": "lens",
    "groupLabel": "构图 · 框景",
    "label": "平面正交 Planimetric",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_b",
    "subGroupLabel": "B. 空间结构与画框",
    "mutexGroup": "mutex-framing",
    "tagline": "平行墙面的舞台式二维构图",
    "summary": "机位与背景墙面严格垂直平行，消除斜向透视，营造韦斯·安德森式舞台平面感",
    "description": "Planimetric flat-space composition with camera sensor strictly perpendicular to a flat parallel background wall, crisp horizontal and vertical architectural planes eliminating diagonal perspective",
    "promptText": "Planimetric flat-space composition with camera sensor strictly perpendicular to a flat parallel background wall, crisp horizontal and vertical architectural planes eliminating diagonal perspective",
    "needsAsset": true,
    "demos": [
      {
        "id": "cover",
        "url": "/eyecandy-assets/central-framing/cover.mp4",
        "caption": "平面正交 Planimetric",
        "note": "待补真实影视参考图集（≥6张）"
      }
    ],
    "overlayType": "symmetry-axis"
  },
  {
    "id": "vs-low-horizon",
    "group": "lens",
    "groupLabel": "构图 · 框景",
    "label": "低地平线 Low Horizon",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_b",
    "subGroupLabel": "B. 空间结构与画框",
    "mutexGroup": "mutex-framing",
    "tagline": "压低地平线释放苍穹浩瀚",
    "summary": "将地平线压至画面下三分之一处，留出大片天空云层以突出辽阔、孤寂或宏大氛围",
    "description": "Low horizon composition placing the ground line along the bottom fifth of the frame, opening an expansive towering sky above the small subject for vast monumental scale and solitude",
    "promptText": "Low horizon composition placing the ground line along the bottom fifth of the frame, opening an expansive towering sky above the small subject for vast monumental scale and solitude",
    "needsAsset": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/negative-space.jpg",
        "caption": "低地平线 Low Horizon",
        "note": "待补真实影视参考图集（≥6张）"
      }
    ]
  },
  {
    "id": "vs-high-horizon",
    "group": "lens",
    "groupLabel": "构图 · 框景",
    "label": "高地平线 High Horizon",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_b",
    "subGroupLabel": "B. 空间结构与画框",
    "mutexGroup": "mutex-framing",
    "tagline": "抬高地平线强调大地纵深",
    "summary": "将地平线抬升至画面上边缘，铺展大面积地面、道路或人群纹理，强化压迫与纵深感",
    "description": "High horizon composition elevating the horizon near the top edge of the frame, filling the frame with expansive textured ground, winding road, or dense terrain stretching into depth",
    "promptText": "High horizon composition elevating the horizon near the top edge of the frame, filling the frame with expansive textured ground, winding road, or dense terrain stretching into depth",
    "needsAsset": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/leading-lines.jpg",
        "caption": "高地平线 High Horizon",
        "note": "待补真实影视参考图集（≥6张）"
      }
    ]
  },
  {
    "id": "vs-single",
    "group": "lens",
    "groupLabel": "构图 · 人物视角",
    "label": "单人 Single",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_c",
    "subGroupLabel": "C. 人物关系与视角",
    "mutexGroup": "mutex-staging",
    "tagline": "画幅内仅保留一位核心角色",
    "summary": "纯净聚焦单一人物的情绪与视线。",
    "description": "单人镜头将角色从对手戏中剥离出来，赋予观众更私密、专注的情感连接。",
    "promptText": "单人镜头 Single：单人镜头将角色从对手戏中剥离出来，赋予观众更私密、专注的情感连接。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/single.mp4",
        "caption": "单人镜头 Single 标准示例",
        "note": "画幅内仅保留一位核心角色"
      }
    ],
    "overlayType": "center-cross"
  },
  {
    "id": "ec-two-shot",
    "group": "lens",
    "groupLabel": "构图 · 人物视角",
    "label": "双人并肩 Two-Shot",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_c",
    "subGroupLabel": "C. 人物关系与视角",
    "mutexGroup": "mutex-staging",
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
    ],
    "overlayType": "thirds"
  },
  {
    "id": "vs-two-shot-confrontation",
    "group": "lens",
    "groupLabel": "构图 · 人物视角",
    "label": "双人对峙 Confrontation",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_c",
    "subGroupLabel": "C. 人物关系与视角",
    "mutexGroup": "mutex-staging",
    "tagline": "人物关系",
    "summary": "左右对峙分列",
    "description": "Confrontational split two-shot composition, two subjects positioned at opposite left and right edges facing each other across tense empty space in the center, dramatic standoff framing",
    "promptText": "Confrontational split two-shot composition, two subjects positioned at opposite left and right edges facing each other across tense empty space in the center, dramatic standoff framing",
    "needsAsset": true,
    "demos": [
      {
        "url": "/eyecandy-assets/two-shot/cover.mp4",
        "caption": "左右对峙分列（待补专用素材）",
        "id": "vs-two-shot-confrontation-d1",
        "note": "左右对峙分列（待补专用素材）"
      }
    ]
  },
  {
    "id": "vs-three-shot",
    "group": "lens",
    "groupLabel": "构图 · 人物视角",
    "label": "三人三角 Three-Shot",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_c",
    "subGroupLabel": "C. 人物关系与视角",
    "mutexGroup": "mutex-staging",
    "tagline": "三角关系与视觉重心分配",
    "summary": "三位角色同框构成稳定或对抗张力。",
    "description": "三人镜头天然形成三角几何结构，常通过前景遮挡与中间位突出权力归属与情绪偏向。",
    "promptText": "三人构图 Three-Shot：三人镜头天然形成三角几何结构，常通过前景遮挡与中间位突出权力归属与情绪偏向。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/three-shot.mp4",
        "caption": "三人构图 Three-Shot 标准示例",
        "note": "三角关系与视觉重心分配"
      }
    ],
    "overlayType": "triangle"
  },
  {
    "id": "vs-group-shot",
    "group": "lens",
    "groupLabel": "构图 · 人物视角",
    "label": "群像 Group Shot",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_c",
    "subGroupLabel": "C. 人物关系与视角",
    "mutexGroup": "mutex-staging",
    "tagline": "多人站位与层级秩序呈现",
    "summary": "将三位以上人物组织在同一画幅。",
    "description": "群像镜头利用前中后景高低错落与视线朝向，在一帧内交代团队关系与戏剧重心。",
    "promptText": "群像层次构图 Group Shot：群像镜头利用前中后景高低错落与视线朝向，在一帧内交代团队关系与戏剧重心。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/group-shot.mp4",
        "caption": "群像景别 Group Shot 标准示例",
        "note": "多人站位与层级秩序呈现"
      }
    ],
    "overlayType": "thirds"
  },
  {
    "id": "vs-deep-staging",
    "group": "lens",
    "groupLabel": "构图 · 人物视角",
    "label": "纵深前后 Deep Staging",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_c",
    "subGroupLabel": "C. 人物关系与视角",
    "mutexGroup": "mutex-staging",
    "tagline": "前近后远两处人物同框纵深调度，一镜演完双线张力",
    "summary": "不靠正反打切镜，将两位角色一近一远布置在纵深轴线上同时展开戏剧对抗",
    "description": "利用深景深与空间纵深，把一名角色置于前景近处、另一名角色置于中远景深处，两人形成强烈的大小反差与前后心理博弈。",
    "promptText": "纵深双焦对峙 Deep Staging：一名人物位于画面前景近处偏侧、另一人物位于深远背景中轴另一侧，利用强烈前后景纵深距离与深景深同时清晰呈现双人戏剧张力",
    "needsAsset": true,
    "demos": [
      {
        "id": "placeholder",
        "url": "/vs-assets/composition/layered-depth.webp",
        "caption": "纵深双焦对峙 Deep Staging · 待替换占位素材",
        "note": "新增词条临时占位，请在 /style-audit 中替换专属素材"
      }
    ],
    "overlayType": "one-point"
  },
  {
    "id": "ec-over-the-shoulder",
    "group": "lens",
    "groupLabel": "构图 · 人物视角",
    "label": "过肩 OTS",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_c",
    "subGroupLabel": "C. 人物关系与视角",
    "mutexGroup": "mutex-staging",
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
    "id": "ec-first-person-pov",
    "group": "lens",
    "groupLabel": "构图 · 人物视角",
    "label": "第一人称 POV",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_framing",
    "subcatLabel": "构图与框景 Framing & Composition",
    "subGroup": "comp_framing_c",
    "subGroupLabel": "C. 人物关系与视角",
    "mutexGroup": "mutex-staging",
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
      },
      {
        "id": "merged-vs-pov",
        "url": "/vs-assets/camera-angles/pov.jpg",
        "caption": "主观视角 Pov · 合并参考",
        "note": "借角色双眼直视现场的代入感"
      }
    ]
  },
  {
    "id": "ec-fisheye",
    "group": "lens",
    "groupLabel": "构图 · 焦段",
    "label": "鱼眼镜头 Fisheye (8mm)",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_lens",
    "subcatLabel": "焦段与景深 Lens & Focus",
    "subGroup": "comp_lens_focal",
    "subGroupLabel": "焦段 Focal Length",
    "mutexGroup": "mutex-focal",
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
    "id": "vs-ultra-wide-14mm",
    "group": "lens",
    "groupLabel": "构图 · 焦段",
    "label": "14mm 超广",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_lens",
    "subcatLabel": "焦段与景深 Lens & Focus",
    "subGroup": "comp_lens_focal",
    "subGroupLabel": "焦段 Focal Length",
    "mutexGroup": "mutex-focal",
    "tagline": "夸张空间张力与强烈近大远小",
    "summary": "极宽视角与强烈纵深透视。",
    "description": "14mm 超广角将狭小空间拉阔成宏大剧场，靠近主体时会产生极具冲击力的透视张力。",
    "promptText": "14mm 超广角：14mm 超广角将狭小空间拉阔成宏大剧场，靠近主体时会产生极具冲击力的透视张力。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lenses/ultra-wide-14mm.jpg",
        "caption": "14mm 超广角 标准示例",
        "note": "夸张空间张力与强烈近大远小"
      },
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
    "id": "vs-24mm-wide",
    "group": "lens",
    "groupLabel": "构图 · 焦段",
    "label": "24mm 广角",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_lens",
    "subcatLabel": "焦段与景深 Lens & Focus",
    "subGroup": "comp_lens_focal",
    "subGroupLabel": "焦段 Focal Length",
    "mutexGroup": "mutex-focal",
    "tagline": "环境叙事与轻微张力兼得",
    "summary": "经典电影环境广角焦段。",
    "description": "24mm 是电影人最爱的环境叙事焦段，既能容纳丰富场景，又比超广角更自然可控。",
    "promptText": "24mm 广角镜：24mm 是电影人最爱的环境叙事焦段，既能容纳丰富场景，又比超广角更自然可控。",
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
    "group": "lens",
    "groupLabel": "构图 · 焦段",
    "label": "35mm 人文",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_lens",
    "subcatLabel": "焦段与景深 Lens & Focus",
    "subGroup": "comp_lens_focal",
    "subGroupLabel": "焦段 Focal Length",
    "mutexGroup": "mutex-focal",
    "tagline": "接近临场感的黄金叙事焦段",
    "summary": "兼顾环境与人物的经典视角。",
    "description": "35mm 仿佛观众就站在角色身旁，在纪实感、人物情感与环境细节之间达到完美平衡。",
    "promptText": "35mm 人文标广：35mm 仿佛观众就站在角色身旁，在纪实感、人物情感与环境细节之间达到完美平衡。",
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
    "group": "lens",
    "groupLabel": "构图 · 焦段",
    "label": "50mm 标准",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_lens",
    "subcatLabel": "焦段与景深 Lens & Focus",
    "subGroup": "comp_lens_focal",
    "subGroupLabel": "焦段 Focal Length",
    "mutexGroup": "mutex-focal",
    "tagline": "最贴近人眼习惯的自然透视",
    "summary": "无明显拉伸也无强烈压缩。",
    "description": "50mm 呈现最忠实的空间比例与透视关系，让画面回归克制、耐看的经典电影语言。",
    "promptText": "50mm 标准镜：50mm 呈现最忠实的空间比例与透视关系，让画面回归克制、耐看的经典电影语言。",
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
    "group": "lens",
    "groupLabel": "构图 · 焦段",
    "label": "85mm 人像",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_lens",
    "subcatLabel": "焦段与景深 Lens & Focus",
    "subGroup": "comp_lens_focal",
    "subGroupLabel": "焦段 Focal Length",
    "mutexGroup": "mutex-focal",
    "tagline": "柔和背景压缩与精致面部轮廓",
    "summary": "适度虚化背景并修饰五官透视。",
    "description": "85mm 是肖像与情绪特写的黄金焦段，能够温柔剥离杂乱背景并赋予肌肤与眼神柔美立体感。",
    "promptText": "85mm 人像中长焦：85mm 是肖像与情绪特写的黄金焦段，能够温柔剥离杂乱背景并赋予肌肤与眼神柔美立体感。",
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
    "group": "lens",
    "groupLabel": "构图 · 焦段",
    "label": "135/200mm 长焦",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_lens",
    "subcatLabel": "焦段与景深 Lens & Focus",
    "subGroup": "comp_lens_focal",
    "subGroupLabel": "焦段 Focal Length",
    "mutexGroup": "mutex-focal",
    "tagline": "显著拉近前后景距离",
    "summary": "窄视角与强空间压缩。",
    "description": "135mm 让远处的建筑、人群与光斑仿佛贴合在主体身后，带来极具雕塑感的视觉密度。",
    "promptText": "135mm 长焦压缩：135mm 让远处的建筑、人群与光斑仿佛贴合在主体身后，带来极具雕塑感的视觉密度。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lenses/135mm-telephoto.jpg",
        "caption": "135mm 长焦压缩 标准示例",
        "note": "显著拉近前后景距离"
      },
      {
        "id": "merged-vs-200mm-long",
        "url": "/vs-assets/lenses/200mm-long.jpg",
        "caption": "200mm 超长焦 · 合并参考",
        "note": "极致抽离与扁平化空间压缩"
      },
      {
        "id": "merged-vs-compression",
        "url": "/vs-assets/lenses/compression.jpg",
        "caption": "长焦空间压缩 Compression · 合并参考",
        "note": "拉近远景与主体的心理距离"
      }
    ]
  },
  {
    "id": "vs-super-telephoto-200mm",
    "group": "lens",
    "groupLabel": "构图 · 焦段",
    "label": "超长焦极限压缩 Super Telephoto (400mm+)",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_lens",
    "subcatLabel": "焦段与景深 Lens & Focus",
    "subGroup": "comp_lens_focal",
    "subGroupLabel": "焦段 Focal Length",
    "mutexGroup": "mutex-focal",
    "tagline": "空间宽窄与畸变",
    "summary": "200mm+超长焦压缩",
    "description": "Shot on a 200mm+ super-telephoto cinema lens, extreme spatial compression stacking distant mountains, traffic, or city skylines right behind the subject like a flat tapestry, paper-thin depth of field",
    "promptText": "Shot on a 200mm+ super-telephoto cinema lens, extreme spatial compression stacking distant mountains, traffic, or city skylines right behind the subject like a flat tapestry, paper-thin depth of field",
    "needsAsset": true,
    "demos": [
      {
        "url": "/vs-assets/lenses/135mm-telephoto.jpg",
        "caption": "200mm+超长焦压缩（待补专用素材）",
        "id": "vs-super-telephoto-200mm-d1",
        "note": "200mm+超长焦压缩（待补专用素材）"
      }
    ]
  },
  {
    "id": "vs-macro",
    "group": "lens",
    "groupLabel": "构图 · 焦段",
    "label": "微距 Macro",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_lens",
    "subcatLabel": "焦段与景深 Lens & Focus",
    "subGroup": "comp_lens_focal",
    "subGroupLabel": "焦段 Focal Length",
    "mutexGroup": "mutex-focal",
    "tagline": "贴近物理极限的微观世界",
    "summary": "极近对焦距离与高倍率放大。",
    "description": "微距镜头揭示肉眼难以察觉的织物纹理、水珠折射与昆虫结构，赋予日常物体奇观感。",
    "promptText": "微距镜头 Macro：微距镜头揭示肉眼难以察觉的织物纹理、水珠折射与昆虫结构，赋予日常物体奇观感。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lenses/macro.jpg",
        "caption": "微距镜头 Macro 标准示例",
        "note": "贴近物理极限的微观世界"
      },
      {
        "id": "merged-ec-magnification",
        "url": "/eyecandy-assets/magnification/cover.mp4",
        "caption": "倍率放大 Magnification · 合并参考",
        "note": "Eyecannndy · 800×550 · 74 帧动态 WebP"
      }
    ]
  },
  {
    "id": "vs-shallow-focus",
    "group": "lens",
    "groupLabel": "构图 · 景深",
    "label": "浅景深 Shallow DoF",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_lens",
    "subcatLabel": "焦段与景深 Lens & Focus",
    "subGroup": "comp_lens_dof",
    "subGroupLabel": "景深与焦点 Depth & Focus",
    "mutexGroup": "mutex-dof",
    "tagline": "柔化环境，把世界浓缩到一双眼里",
    "summary": "仅狭窄焦平面锐利清晰。",
    "description": "浅景深像一层温柔的视觉滤镜，果断剔除背景干扰，让情绪瞬间凝聚于焦点之上。",
    "promptText": "浅景深 Shallow Focus：浅景深像一层温柔的视觉滤镜，果断剔除背景干扰，让情绪瞬间凝聚于焦点之上。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/shallow-focus.jpg",
        "caption": "浅景深 Shallow Focus 标准示例",
        "note": "柔化环境，把世界浓缩到一双眼里"
      },
      {
        "id": "merged-ec-focal-focus",
        "url": "/eyecandy-assets/focal-focus/cover.mp4",
        "caption": "局部实焦 Focal Focus · 合并参考",
        "note": "Eyecannndy · 800×557 · 40 帧动态 WebP"
      }
    ]
  },
  {
    "id": "vs-deep-focus",
    "group": "lens",
    "groupLabel": "构图 · 景深",
    "label": "深焦 Deep Focus",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_lens",
    "subcatLabel": "焦段与景深 Lens & Focus",
    "subGroup": "comp_lens_dof",
    "subGroupLabel": "景深与焦点 Depth & Focus",
    "mutexGroup": "mutex-dof",
    "tagline": "前景人物与远景事件同时清晰",
    "summary": "全画幅保持极高清晰度。",
    "description": "深景深让观众自由选择观看焦点，在同一帧内同时交代多重线索与空间关系。",
    "promptText": "深景深 Deep Focus：深景深让观众自由选择观看焦点，在同一帧内同时交代多重线索与空间关系。",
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
    "id": "ec-focal-shift",
    "group": "lens",
    "groupLabel": "构图 · 景深",
    "label": "移焦 Rack Focus",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_lens",
    "subcatLabel": "焦段与景深 Lens & Focus",
    "subGroup": "comp_lens_dof",
    "subGroupLabel": "景深与焦点 Depth & Focus",
    "mutexGroup": "mutex-dof",
    "tagline": "同一镜头内平滑切换前后景清晰焦点，无声引导观众视线",
    "summary": "同一镜头内平滑切换前后景清晰焦点，无声引导观众视线",
    "description": "同一镜头内平滑切换前后景清晰焦点，无声引导观众视线",
    "promptText": "焦点转移 Rack Focus：同一镜头内平滑切换前后景清晰焦点，无声引导观众视线",
    "motionOnly": true,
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
      },
      {
        "id": "merged-vs-rack-focus",
        "url": "/vs-assets/in-camera-effects/rack-focus.jpg",
        "caption": "移焦转换 Rack Focus · 合并参考",
        "note": "干脆利落的景深切换改写戏剧重心"
      },
      {
        "id": "merged-vs-focus-change",
        "url": "/vs-assets/in-camera-effects/focus-change.jpg",
        "caption": "焦点切换 Focus Change · 合并参考",
        "note": "机位不动仅靠焦点游移重排主次"
      }
    ]
  },
  {
    "id": "ec-tilt-shift",
    "group": "lens",
    "groupLabel": "构图 · 景深",
    "label": "移轴 Tilt-Shift",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_lens",
    "subcatLabel": "焦段与景深 Lens & Focus",
    "subGroup": "comp_lens_dof",
    "subGroupLabel": "景深与焦点 Depth & Focus",
    "mutexGroup": "mutex-dof",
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
      },
      {
        "id": "merged-vs-diorama",
        "url": "/vs-assets/in-camera-effects/diorama.jpg",
        "caption": "微缩模型感 Diorama · 合并参考",
        "note": "手工质感与浅景深造就的袖珍世界"
      }
    ]
  },
  {
    "id": "ec-split-diopter",
    "group": "lens",
    "groupLabel": "构图 · 景深",
    "label": "双焦分屏 Split Diopter",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_lens",
    "subcatLabel": "焦段与景深 Lens & Focus",
    "subGroup": "comp_lens_dof",
    "subGroupLabel": "景深与焦点 Depth & Focus",
    "mutexGroup": "mutex-dof",
    "tagline": "近处前景与远处背景同时刀刻般清晰，双层心理悬念拉满",
    "summary": "近处前景与远处背景同时刀刻般清晰，双层心理悬念拉满",
    "description": "近处前景与远处背景同时刀刻般清晰，双层心理悬念拉满",
    "promptText": "双焦分屏光学镜头（Split Diopter）：极近处一侧前景细节与极远处另一侧背景人物同时保持 100% 刀刻般锐利合焦，中间过渡带呈柔和垂直虚化分界，拒绝常规单焦浅景深虚化",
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
    "id": "vs-soft-out-of-focus",
    "group": "lens",
    "groupLabel": "构图 · 景深",
    "label": "柔焦 Soft Focus",
    "tier": "basic",
    "dimensions": [
      "composition"
    ],
    "vsSubcat": "comp_lens",
    "subcatLabel": "焦段与景深 Lens & Focus",
    "subGroup": "comp_lens_dof",
    "subGroupLabel": "景深与焦点 Depth & Focus",
    "mutexGroup": "mutex-dof",
    "tagline": "虚实与焦点",
    "summary": "迷离全脱焦",
    "description": "Deliberately soft full out-of-focus cinematography, entire frame dissolved into dreamy painterly color washes and glowing blurred silhouettes, hazy memory or vertigo atmosphere",
    "promptText": "Deliberately soft full out-of-focus cinematography, entire frame dissolved into dreamy painterly color washes and glowing blurred silhouettes, hazy memory or vertigo atmosphere",
    "needsAsset": true,
    "demos": [
      {
        "url": "/vs-assets/in-camera-effects/shallow-focus.jpg",
        "caption": "迷离全脱焦（待补专用素材）",
        "id": "vs-soft-out-of-focus-d1",
        "note": "迷离全脱焦（待补专用素材）"
      }
    ]
  },
  {
    "id": "vs-teal-orange",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "青橙影调 Teal & Orange",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "经典好莱坞冷阴影暖肤色对冲",
    "summary": "暗部偏青蓝、高光与肤色偏暖橙。",
    "description": "青橙调色精准利用互补色对比，让人物肤色在深邃冷峻的背景中极具立体感地跳脱出来。",
    "promptText": "青橙影调 Teal & Orange：青橙调色精准利用互补色对比，让人物肤色在深邃冷峻的背景中极具立体感地跳脱出来。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/teal-orange.jpg",
        "caption": "青橙影调 Teal & Orange 标准示例",
        "note": "经典好莱坞冷阴影暖肤色对冲"
      },
      {
        "id": "merged-vs-tungsten-balance",
        "url": "/vs-assets/colour-grading/tungsten-balance.jpg",
        "caption": "钨丝灯冷平衡 Tungsten · 合并参考",
        "note": "压蓝环境光突出室内暖黄灯火"
      }
    ],
    "swatch": [
      "#1C6E7D",
      "#D97B34",
      "#2A4D59",
      "#0B1A20",
      "#F4B06A"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 3,
      "chroma": 3,
      "stylization": 1
    }
  },
  {
    "id": "vs-warm-amber",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "琥珀暖调 Warm Amber",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "包裹感极强的金色怀旧氛围",
    "summary": "整体向琥珀与蜂蜜色温偏移。",
    "description": "琥珀暖调传递温情、安全感与往昔记忆，令阳光、木质与肌肤散发醉人温度。",
    "promptText": "琥珀暖调 Warm Amber：琥珀暖调传递温情、安全感与往昔记忆，令阳光、木质与肌肤散发醉人温度。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/warm-amber.jpg",
        "caption": "琥珀暖调 Warm Amber 标准示例",
        "note": "包裹感极强的金色怀旧氛围"
      },
      {
        "id": "merged-vs-sepia",
        "url": "/vs-assets/colour-grading/sepia.jpg",
        "caption": "复古褐调 Sepia · 合并参考",
        "note": "泛黄旧相纸般的岁月沉淀感"
      },
      {
        "id": "merged-vs-vintage",
        "url": "/vs-assets/colour-grading/vintage.jpg",
        "caption": "复古怀旧调 Vintage · 合并参考",
        "note": "模拟胶片染料老化的温润色偏"
      }
    ],
    "swatch": [
      "#C97D2E",
      "#E8B268",
      "#8A4E1E",
      "#26140A",
      "#F7D79E"
    ],
    "colorProfile": {
      "temp": 4,
      "contrast": 3,
      "chroma": 3,
      "stylization": 2
    }
  },
  {
    "id": "vs-cool-blue",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "冷峻青蓝 Cool Blue",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "克制理性与孤寂寒冷的心理基调",
    "summary": "整体色温偏向冷蓝青色。",
    "description": "冷蓝影调天然带有疏离、冷静与寒意，广泛应用于悬疑、科幻、医疗与冬日情绪。",
    "promptText": "冷峻青蓝 Cool Blue：冷蓝影调天然带有疏离、冷静与寒意，广泛应用于悬疑、科幻、医疗与冬日情绪。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/cool-blue.jpg",
        "caption": "冷峻青蓝 Cool Blue 标准示例",
        "note": "克制理性与孤寂寒冷的心理基调"
      },
      {
        "id": "merged-vs-colour-steel-blue-grey",
        "url": "/vs-assets/colour/screen/steel-blue-grey.jpg",
        "caption": "冷钢蓝灰 Steel Blue Grey · 合并参考",
        "note": "抽干最后一丝暖意的冷峻工业荒原"
      },
      {
        "id": "merged-vs-moonlight-gel",
        "url": "/vs-assets/colour-grading/moonlight-gel.jpg",
        "caption": "月光冷青色片 Moonlight Gel · 合并参考",
        "note": "清冷透亮的银青色夜景照明"
      },
      {
        "id": "merged-vs-day-for-night",
        "url": "/vs-assets/colour-grading/day-for-night.jpg",
        "caption": "日拍夜影调 Day for Night · 合并参考",
        "note": "白天实拍压暗转冷模拟月夜质感"
      }
    ],
    "swatch": [
      "#24496B",
      "#587FA1",
      "#1A2D42",
      "#0A131C",
      "#A6C7E0"
    ],
    "colorProfile": {
      "temp": 1,
      "contrast": 3,
      "chroma": 2,
      "stylization": 1
    }
  },
  {
    "id": "vs-monochrome",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "黑白单色 Monochrome",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "剥离色彩，纯粹以光影与纹理说话",
    "summary": "去除色相仅留明暗灰阶。",
    "description": "黑白影像将观众从繁杂色彩中解放出来，无限放大构图几何、材质颗粒与人物情绪重量。",
    "promptText": "黑白单色 Monochrome：黑白影像将观众从繁杂色彩中解放出来，无限放大构图几何、材质颗粒与人物情绪重量。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/monochrome.jpg",
        "caption": "黑白单色 Monochrome 标准示例",
        "note": "剥离色彩，纯粹以光影与纹理说话"
      },
      {
        "id": "merged-vs-colour-achromatic",
        "url": "/vs-assets/colour/harmony/achromatic.jpg",
        "caption": "无彩色系 Achromatic · 合并参考",
        "note": "零色相的纯粹黑白灰调"
      }
    ],
    "swatch": [
      "#1F1F22",
      "#7A7A80",
      "#C4C4C8",
      "#08080A",
      "#F5F5F7"
    ],
    "colorProfile": {
      "temp": 2,
      "contrast": 4,
      "chroma": 1,
      "stylization": 2
    }
  },
  {
    "id": "vs-desaturation",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "低饱和克制 Desaturation",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "冷静沉郁的高级灰电影感",
    "summary": "整体大幅压低色彩饱和度。",
    "description": "低饱和去除廉价艳丽感，留出克制细腻的灰色过渡，令现实主义与史诗质感倍增。",
    "promptText": "低饱和克制 Desaturation：低饱和去除廉价艳丽感，留出克制细腻的灰色过渡，令现实主义与史诗质感倍增。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/desaturation.jpg",
        "caption": "低饱和克制 Desaturation 标准示例",
        "note": "冷静沉郁的高级灰电影感"
      }
    ],
    "swatch": [
      "#6E7275",
      "#9BA0A3",
      "#4E5255",
      "#1C1E20",
      "#C9C4B8"
    ],
    "colorProfile": {
      "temp": 2,
      "contrast": 2,
      "chroma": 2,
      "stylization": 1
    }
  },
  {
    "id": "vs-bleach-bypass",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "留银漂白 Bleach Bypass",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "高反差低饱和的粗粝金属感",
    "summary": "保留银盐带来冷硬灰阶与锐利颗粒。",
    "description": "源自胶片冲洗工艺，留银漂白压暗阴影、剥离浮色并提升对比，极具战争与硬汉悬疑感。",
    "promptText": "留银漂白 Bleach Bypass：源自胶片冲洗工艺，留银漂白压暗阴影、剥离浮色并提升对比，极具战争与硬汉悬疑感。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/bleach-bypass.jpg",
        "caption": "留银漂白 Bleach Bypass 标准示例",
        "note": "高反差低饱和的粗粝金属感"
      }
    ],
    "swatch": [
      "#3D4547",
      "#848C8A",
      "#5E584F",
      "#0C0F10",
      "#D4CEBE"
    ],
    "colorProfile": {
      "temp": 2,
      "contrast": 4,
      "chroma": 2,
      "stylization": 2
    }
  },
  {
    "id": "vs-cross-process",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "正负冲偏色 Cross Process",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "戏剧化偏青偏黄的复古胶片意外感",
    "summary": "反常规化学冲洗带来的浓烈色偏。",
    "description": "正负冲打破精准白平衡，在高光与阴影注入鲜明的青绿或洋红偏移，洋溢独立MV美学。",
    "promptText": "正负冲偏色 Cross Process：正负冲打破精准白平衡，在高光与阴影注入鲜明的青绿或洋红偏移，洋溢独立MV美学。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/cross-process.jpg",
        "caption": "正负冲偏色 Cross Process 标准示例",
        "note": "戏剧化偏青偏黄的复古胶片意外感"
      }
    ],
    "swatch": [
      "#2E8B78",
      "#D9B836",
      "#3A4E8C",
      "#141A24",
      "#E85C70"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 3,
      "chroma": 3,
      "stylization": 4
    }
  },
  {
    "id": "vs-filmic-faded",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "胶片褪色灰黑 Filmic Faded",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "微抬黑电平的柔和复古呼吸感",
    "summary": "暗部轻抬成哑光柔灰。",
    "description": "微褪色的哑光黑位消除数码生硬感，使画面宛如陈年电影拷贝般温润耐看。",
    "promptText": "胶片褪色灰黑 Filmic Faded：微褪色的哑光黑位消除数码生硬感，使画面宛如陈年电影拷贝般温润耐看。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/filmic-faded.jpg",
        "caption": "胶片褪色灰黑 Filmic Faded 标准示例",
        "note": "微抬黑电平的柔和复古呼吸感"
      }
    ],
    "swatch": [
      "#475254",
      "#A69888",
      "#6B7270",
      "#23282A",
      "#D9CFC1"
    ],
    "colorProfile": {
      "temp": 2,
      "contrast": 2,
      "chroma": 2,
      "stylization": 2
    }
  },
  {
    "id": "vs-split-tone",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "分离色调 Split Tone",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "高光与阴影分别染上不同色相",
    "summary": "双色温独立塑造层次。",
    "description": "分离色调在无须改变主体本质色的前提下，精巧地为暗部与亮部注入对立又和谐的情绪色彩。",
    "promptText": "分离色调 Split Tone：分离色调在无须改变主体本质色的前提下，精巧地为暗部与亮部注入对立又和谐的情绪色彩。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/split-tone.jpg",
        "caption": "分离色调 Split Tone 标准示例",
        "note": "高光与阴影分别染上不同色相"
      }
    ],
    "swatch": [
      "#264C63",
      "#D49A6A",
      "#4A6E7A",
      "#12212E",
      "#F0C79C"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 3,
      "chroma": 3,
      "stylization": 2
    }
  },
  {
    "id": "vs-overexposed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "过曝高光美学 Overexposed",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "耀眼溢出的阳光与失真梦境感",
    "summary": "刻意推高高光突破宽容度。",
    "description": "适度过曝让白色边缘融化在光晕里，传递盛夏眩晕、回忆消散与强烈的纯洁情绪。",
    "promptText": "过曝高光美学 Overexposed：适度过曝让白色边缘融化在光晕里，传递盛夏眩晕、回忆消散与强烈的纯洁情绪。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/overexposed.jpg",
        "caption": "过曝高光美学 Overexposed 标准示例",
        "note": "耀眼溢出的阳光与失真梦境感"
      }
    ],
    "swatch": [
      "#EAE8E1",
      "#F7F5EE",
      "#CFCBC0",
      "#8C887E",
      "#FFFFFF"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 1,
      "chroma": 2,
      "stylization": 2
    }
  },
  {
    "id": "vs-natural-grade",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "自然还原影调 Natural Grade",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "忠实克制、几乎无痕的电影校色",
    "summary": "保留真实肤色与环境色准。",
    "description": "最难得的高级往往是“看不出调色”，自然还原让观众彻底忘记摄影机存在、沉浸于故事。",
    "promptText": "自然还原影调 Natural Grade：最难得的高级往往是“看不出调色”，自然还原让观众彻底忘记摄影机存在、沉浸于故事。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/natural-grade.jpg",
        "caption": "自然还原影调 Natural Grade 标准示例",
        "note": "忠实克制、几乎无痕的电影校色"
      }
    ],
    "swatch": [
      "#5B7A8C",
      "#C7A98B",
      "#6E8068",
      "#1F2426",
      "#E8DFD1"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 3,
      "chroma": 2,
      "stylization": 1
    }
  },
  {
    "id": "vs-colour-wong-kar-wai",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "王家卫浓郁港风夜色 Wong Kar-wai",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "湿润墨绿荧光灯、浓烈绯红旗袍与琥珀暗夜的胶片迷离",
    "summary": "以深邃翡翠绿暗部对撞浓郁暗红与暖金高光，复刻 90 年代香港午夜胶片的潮湿浪漫",
    "description": "灵感源自杜可风与王家卫的经典港片色彩科学：暗部沉入浓郁湿润的翡翠墨绿与青黑，中间调与高光则溢出炙热的酒红、琥珀黄与钠灯暖金，潮湿、暧昧且极具呼吸张力。",
    "promptText": "王家卫浓郁港风夜色 Wong Kar-wai：暗部沉浸在湿润深邃的翡翠墨绿与青黑基调中，高光与局部视觉重心以浓郁酒红、琥珀金与暖黄霓虹强烈对撞，保留 35mm 胶片细腻颗粒与潮湿暧昧氛围",
    "needsAsset": true,
    "demos": [
      {
        "id": "placeholder",
        "url": "/vs-assets/colour/screen/red-and-green-glow.jpg",
        "caption": "王家卫浓郁港风夜色 Wong Kar-wai · 待替换占位素材",
        "note": "新增词条临时占位，请在 /style-audit 中替换专属素材"
      }
    ],
    "swatch": [
      "#0D2B24",
      "#8C1D24",
      "#D99B26",
      "#071214",
      "#38A37F"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 4,
      "chroma": 3,
      "stylization": 2
    }
  },
  {
    "id": "vs-colour-jp-airy",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "日系清新空气青蓝 Japanese Airy",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "高明清透的浅天青、柔白高光与微暖肤色的夏日呼吸感",
    "summary": "轻微过曝的高明度淡青蓝基调配合低反差柔白高光，营造岩井俊二式的治愈透明感",
    "description": "拉高整体明度并柔化暗部黑位，以清透的空气浅蓝、薄荷青与奶油白占据画幅，人物肤色保持通透自然微暖，仿佛夏日午后微风穿过白色纱帘。",
    "promptText": "日系清新空气青蓝 Japanese Airy：高明度通透浅青蓝与柔白晴空铺陈整体基调，暗部柔和抬升绝不死黑，肤色保持洁净微暖，剔除厚重浓艳杂色，呈现轻盈治愈的胶片空气感",
    "needsAsset": true,
    "demos": [
      {
        "id": "placeholder",
        "url": "/vs-assets/colour/screen/anime-sky.jpg",
        "caption": "日系清新空气青蓝 Japanese Airy · 待替换占位素材",
        "note": "新增词条临时占位，请在 /style-audit 中替换专属素材"
      }
    ],
    "swatch": [
      "#BCE0E8",
      "#E9F4F2",
      "#7FB5C2",
      "#3B5C66",
      "#F4C98E"
    ],
    "colorProfile": {
      "temp": 2,
      "contrast": 1,
      "chroma": 2,
      "stylization": 2
    }
  },
  {
    "id": "vs-colour-a24-moody",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "A24 现代独立冷郁色 A24 Moody",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "克制低饱和的灰绿板岩、哑光暗部与一抹旧金孤寂",
    "summary": "去甜腻的哑光灰青与大地泥褐基调，呈现出当代独立院线片的克制、疏离与心理深度",
    "description": "摒弃高饱和商业糖水色，以低饱和冷灰绿、板岩灰与陈旧暖褐构筑极其克制的哑光胶片影调，高光温润不刺眼，暗部带微妙灰蓝层次，冷静而富有质感。",
    "promptText": "A24 现代独立冷郁色 A24 Moody：以低饱和冷灰绿、板岩青灰与陈旧大地褐为主调，哑光胶片质感与柔和过渡反差，点缀克制旧金色高光，严禁廉价高饱和霓虹与甜腻暖滤镜",
    "needsAsset": true,
    "demos": [
      {
        "id": "placeholder",
        "url": "/vs-assets/colour-grading/filmic-faded.jpg",
        "caption": "A24 现代独立冷郁色 A24 Moody · 待替换占位素材",
        "note": "新增词条临时占位，请在 /style-audit 中替换专属素材"
      }
    ],
    "swatch": [
      "#2B3A36",
      "#4A5859",
      "#8A7968",
      "#111618",
      "#C29B61"
    ],
    "colorProfile": {
      "temp": 2,
      "contrast": 2,
      "chroma": 2,
      "stylization": 2
    }
  },
  {
    "id": "vs-colour-song-celadon",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "东方青绿与宋式雅灰 Song Celadon",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "天青釉色、宣纸素灰与朱砂印泥点睛的宋代极简美学",
    "summary": "源自宋代汝窑青瓷与山水设色，以温润青灰与留白为主，仅以极少量朱砂点睛",
    "description": "取法宋代美学与东方水墨设色：大面积低饱和天青灰、石青与素宣米白构筑清雅克制的空间气韵，深墨绿压住暗部重心，仅在关键细节处以一抹古典朱砂红破局。",
    "promptText": "东方青绿与宋式雅灰 Song Celadon：以温润天青釉色、素雅宣纸浅灰与沉稳石青为主体大面积铺陈，暗部落于深墨灰绿，局部以极克制古典朱砂红点睛，严禁浮夸高饱和现代荧光色",
    "needsAsset": true,
    "demos": [
      {
        "id": "placeholder",
        "url": "/vs-assets/colour-grading/desaturation.jpg",
        "caption": "东方青绿与宋式雅灰 Song Celadon · 待替换占位素材",
        "note": "新增词条临时占位，请在 /style-audit 中替换专属素材"
      }
    ],
    "swatch": [
      "#8BA89E",
      "#D8DDD8",
      "#4A5D58",
      "#1A1E1D",
      "#B83B2A"
    ],
    "colorProfile": {
      "temp": 2,
      "contrast": 2,
      "chroma": 2,
      "stylization": 3
    }
  },
  {
    "id": "vs-colour-alpine-snow",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "高山雪原 Alpine Snow",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "高明度冷蓝灰构筑的凛冽雪光",
    "summary": "从纯白向冷板岩灰五级过渡，整体明度重心压在极浅的高光一端。",
    "description": "雪地并非死白，而是折射着天光的千百种冷蓝与浅灰。画面通透清冽、空气感十足，常用于户外冰雪广告、极简摄影与冬日主题视觉。",
    "promptText": "高山凛冽雪原色板：以折射冷天光的亮白、冰晶蓝与浅板岩灰铺满高明度层次，暗部克制停留在冷青中灰，全画面彻底剔除任何暖黄与高饱和杂色",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/nature/alpine-snow.jpg",
        "caption": "高山雪原 Alpine Snow 标准示例",
        "note": "高明度冷蓝灰构筑的凛冽雪光"
      }
    ],
    "swatch": [
      "#DCE8F2",
      "#F5F9FC",
      "#8FA9BF",
      "#334659",
      "#B8D4EA"
    ],
    "colorProfile": {
      "temp": 1,
      "contrast": 1,
      "chroma": 1,
      "stylization": 1
    }
  },
  {
    "id": "vs-colour-desert-sand",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "荒漠流沙 Desert Sand",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "干燥日光晒白后的赭石与沙丘",
    "summary": "浅沙色与暖陶土为主体，由灰绿灌木与晒得发白的天空压住画面边界。",
    "description": "空气毫无水汽时，烈日会将万物的鲜艳抽干成干爽低饱和的大地色调。自带苍茫粗粝的公路片质感，适用于极简户外服饰与荒野影视调色。",
    "promptText": "荒漠流沙 Desert Sand：空气毫无水汽时，烈日会将万物的鲜艳抽干成干爽低饱和的大地色调。自带苍茫粗粝的公路片质感，适用于极简户外服饰与荒野影视调色。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/nature/desert-sand.jpg",
        "caption": "荒漠流沙 Desert Sand 标准示例",
        "note": "干燥日光晒白后的赭石与沙丘"
      },
      {
        "id": "merged-vs-colour-autumn-woodland",
        "url": "/vs-assets/colour/nature/autumn-woodland.jpg",
        "caption": "秋日林地 Autumn Woodland · 合并参考",
        "note": "深棕树皮衬托下的琥珀金秋色"
      }
    ],
    "swatch": [
      "#C98E52",
      "#E5BC86",
      "#94572C",
      "#331E10",
      "#5C8296"
    ],
    "colorProfile": {
      "temp": 4,
      "contrast": 3,
      "chroma": 3,
      "stylization": 1
    }
  },
  {
    "id": "vs-colour-brass-and-walnut",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "黄铜与胡桃木 Brass and Walnut",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "随时间同步包浆的温润质感",
    "summary": "深沉木色攀升至暖调金属光泽，并以一抹米白提亮整个画面的呼吸感。",
    "description": "胡桃木与黄铜随岁月同步氧化沉淀，拼配在一起自带浑然天成的年代感与匠心格调。常见于高奢家居、复古器物摄影与男性精品视觉。",
    "promptText": "黄铜与胡桃木 Brass and Walnut：胡桃木与黄铜随岁月同步氧化沉淀，拼配在一起自带浑然天成的年代感与匠心格调。常见于高奢家居、复古器物摄影与男性精品视觉。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/nature/brass-and-walnut.jpg",
        "caption": "黄铜与胡桃木 Brass and Walnut 标准示例",
        "note": "随时间同步包浆的温润质感"
      },
      {
        "id": "merged-vs-colour-terracotta",
        "url": "/vs-assets/colour/nature/terracotta.jpg",
        "caption": "红陶土 Terracotta · 合并参考",
        "note": "自带泥土触感的六阶赤陶深浅"
      },
      {
        "id": "merged-vs-colour-raw-linen",
        "url": "/vs-assets/colour/nature/raw-linen.jpg",
        "caption": "本色亚麻 Raw Linen · 合并参考",
        "note": "未染织物的纯粹自然纤维灰阶"
      }
    ],
    "swatch": [
      "#6E4427",
      "#C49A52",
      "#422817",
      "#1C110A",
      "#E6C98A"
    ],
    "colorProfile": {
      "temp": 4,
      "contrast": 3,
      "chroma": 2,
      "stylization": 3
    }
  },
  {
    "id": "vs-colour-deep-ocean",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "深海潜流 Deep Ocean",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "从幽暗墨黑攀升至青蓝浪沫",
    "summary": "由近乎纯黑的深渊一路过渡至蓝绿色调，顶端仅点缀一丝苍白浪花。",
    "description": "海水越深越先吸收暖色光谱，只留下幽邃冷寂的蓝绿层次。色调沉静、神秘且极具纵深压力感，常用于海洋纪录片、潜行题材与科技暗黑风。",
    "promptText": "深海潜流 Deep Ocean：海水越深越先吸收暖色光谱，只留下幽邃冷寂的蓝绿层次。色调沉静、神秘且极具纵深压力感，常用于海洋纪录片、潜行题材与科技暗黑风。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/nature/deep-ocean.jpg",
        "caption": "深海潜流 Deep Ocean 标准示例",
        "note": "从幽暗墨黑攀升至青蓝浪沫"
      },
      {
        "id": "merged-vs-blue-depth",
        "url": "/vs-assets/viral-looks/blue-depth.jpg",
        "caption": "深海幽蓝水下 Blue Depth · 合并参考",
        "note": "孤身沉入深蓝水域仰望透光海面的窒息美"
      },
      {
        "id": "merged-vs-colour-concrete-and-moss",
        "url": "/vs-assets/colour/nature/concrete-and-moss.jpg",
        "caption": "混凝土与苔藓 Concrete and Moss · 合并参考",
        "note": "粗粝工业灰里生长出的湿润绿意"
      },
      {
        "id": "merged-vs-colour-verdigris",
        "url": "/vs-assets/colour/nature/verdigris.jpg",
        "caption": "铜绿锈迹 Verdigris · 合并参考",
        "note": "时间在青铜表面留下的氧化色层"
      }
    ],
    "swatch": [
      "#0D3B4C",
      "#1D6B7D",
      "#092433",
      "#041017",
      "#66C2D4"
    ],
    "colorProfile": {
      "temp": 1,
      "contrast": 4,
      "chroma": 3,
      "stylization": 1
    }
  },
  {
    "id": "vs-colour-sea-glass",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "海玻璃 Sea Glass",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "海浪磨砂后的柔雾绿与浅天蓝",
    "summary": "以磨砂粉绿和柔蓝为基调，揉入一抹琥珀棕与微带粉感的灰白。",
    "description": "玻璃经海水长年冲刷褪去锐利通透，仅剩被盐雾浸润的柔和半透明色泽。清雅治愈又带点怀旧温度，多用于文创包装、轻食品牌与清新插画。",
    "promptText": "海玻璃 Sea Glass：玻璃经海水长年冲刷褪去锐利通透，仅剩被盐雾浸润的柔和半透明色泽。清雅治愈又带点怀旧温度，多用于文创包装、轻食品牌与清新插画。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/nature/sea-glass.jpg",
        "caption": "海玻璃 Sea Glass 标准示例",
        "note": "海浪磨砂后的柔雾绿与浅天蓝"
      },
      {
        "id": "merged-vs-colour-spring-meadow",
        "url": "/vs-assets/colour/nature/spring-meadow.jpg",
        "caption": "春日草甸 Spring Meadow · 合并参考",
        "note": "嫩芽黄绿与花朵粉撞出的生机"
      }
    ],
    "swatch": [
      "#82B3A8",
      "#C2DBD3",
      "#527D74",
      "#223834",
      "#E6DFCE"
    ],
    "colorProfile": {
      "temp": 2,
      "contrast": 2,
      "chroma": 2,
      "stylization": 1
    }
  },
  {
    "id": "vs-colour-seventies-earth",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "七零年代大地色 Seventies Earth",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "褪去工业荧光后的温暖泥土怀旧",
    "summary": "牛油果绿、麦穗黄与焦橙压在深棕之上，所有色相都被拉向温暖的泥土调。",
    "description": "七十年代厌倦了前十年的刺眼塑料感，转向自然质朴且略显陈旧的暖黄偏色。极具胶片怀旧氛围与生活烟火气，是复古穿搭摄影与怀旧剧集的经典滤镜。",
    "promptText": "七零年代大地色 Seventies Earth：七十年代厌倦了前十年的刺眼塑料感，转向自然质朴且略显陈旧的暖黄偏色。极具胶片怀旧氛围与生活烟火气，是复古穿搭摄影与怀旧剧集的经典滤镜。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/seventies-earth.jpg",
        "caption": "七零年代大地色 Seventies Earth 标准示例",
        "note": "褪去工业荧光后的温暖泥土怀旧"
      },
      {
        "id": "merged-vs-colour-fifties-atomic",
        "url": "/vs-assets/colour/period/fifties-atomic.jpg",
        "caption": "五零年代原子风 Fifties Atomic · 合并参考",
        "note": "战后新材料催生的明快复古跳色"
      }
    ],
    "swatch": [
      "#B56535",
      "#D6A44A",
      "#6B5C3E",
      "#291D14",
      "#4A6E6B"
    ],
    "colorProfile": {
      "temp": 4,
      "contrast": 2,
      "chroma": 3,
      "stylization": 3
    }
  },
  {
    "id": "vs-colour-art-deco-gold-and-black",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "装饰艺术黑金 Art Deco Gold and Black",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "奢华几何线条下的鎏金与宝石光",
    "summary": "以沉稳纯黑和抛光金为主调，搭配象牙白与一抹宝石色避免流于俗套。",
    "description": "黑与金是表达奢华最凝练的语言，而宝石点缀色则赋予画面百年前大都会的摩登优雅。广泛用于高端酒水包装、酒店导视及复古华丽主视觉。",
    "promptText": "装饰艺术黑金 Art Deco Gold and Black：黑与金是表达奢华最凝练的语言，而宝石点缀色则赋予画面百年前大都会的摩登优雅。广泛用于高端酒水包装、酒店导视及复古华丽主视觉。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/art-deco-gold-and-black.jpg",
        "caption": "装饰艺术黑金 Art Deco Gold and Black 标准示例",
        "note": "奢华几何线条下的鎏金与宝石光"
      }
    ],
    "swatch": [
      "#141417",
      "#C9A24B",
      "#2C2A2E",
      "#08080A",
      "#F2D68A"
    ],
    "colorProfile": {
      "temp": 4,
      "contrast": 4,
      "chroma": 2,
      "stylization": 3
    }
  },
  {
    "id": "vs-colour-bauhaus-primaries",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "包豪斯三原色 Bauhaus Primaries",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "红黄蓝黑白构筑的现代功能秩序",
    "summary": "仅使用纯度饱满的红、黄、蓝三原色配以纯黑纯白，绝不掺杂多余色调。",
    "description": "包豪斯学派奉行基本几何与原色即一切视觉基石，摒弃一切装饰性矫饰。理性、明快且极具构成感，常见于设计展海报、文具产品与导视系统。",
    "promptText": "包豪斯三原色 Bauhaus Primaries：包豪斯学派奉行基本几何与原色即一切视觉基石，摒弃一切装饰性矫饰。理性、明快且极具构成感，常见于设计展海报、文具产品与导视系统。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/bauhaus-primaries.jpg",
        "caption": "包豪斯三原色 Bauhaus Primaries 标准示例",
        "note": "红黄蓝黑白构筑的现代功能秩序"
      }
    ],
    "swatch": [
      "#C93228",
      "#1F4E8C",
      "#E6B82E",
      "#18181A",
      "#EDEAE0"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 4,
      "chroma": 4,
      "stylization": 3
    }
  },
  {
    "id": "vs-colour-constructivist-red",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "构成主义红黑 Constructivist Red",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "双色套印时代极具煽动性的呐喊",
    "summary": "廉价纸张上仅允许出现一抹正红与纯黑，拒绝任何第三种颜色介入。",
    "description": "最初源于双色滚筒印刷的成本妥协，却意外淬炼出极具力量感与政治张力的视觉语言。锐利果断、冲击力极强，适合先锋海报、摇滚唱片及实验排版。",
    "promptText": "构成主义红黑 Constructivist Red：最初源于双色滚筒印刷的成本妥协，却意外淬炼出极具力量感与政治张力的视觉语言。锐利果断、冲击力极强，适合先锋海报、摇滚唱片及实验排版。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/constructivist-red.jpg",
        "caption": "构成主义红黑 Constructivist Red 标准示例",
        "note": "双色套印时代极具煽动性的呐喊"
      }
    ],
    "swatch": [
      "#B82520",
      "#1A1A1C",
      "#D9CFC1",
      "#0B0B0D",
      "#E04338"
    ],
    "colorProfile": {
      "temp": 4,
      "contrast": 4,
      "chroma": 3,
      "stylization": 3
    }
  },
  {
    "id": "vs-colour-rococo-pastel",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "洛可可粉彩 Rococo Pastel",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "高明度低饱和的宫廷轻盈糖霜",
    "summary": "浅粉蓝、玫瑰粉与开心果绿全部减半调淡，借奶油白与烫金串联优雅。",
    "description": "洛可可配色几乎放弃了深暗部，所有色阶都轻飘飘地浮在明度最顶端。甜美、精致且毫无重量感，广泛应用于法式甜品包装、婚庆设计及古典优雅剧照。",
    "promptText": "洛可可粉彩 Rococo Pastel：洛可可配色几乎放弃了深暗部，所有色阶都轻飘飘地浮在明度最顶端。甜美、精致且毫无重量感，广泛应用于法式甜品包装、婚庆设计及古典优雅剧照。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/rococo-pastel.jpg",
        "caption": "洛可可粉彩 Rococo Pastel 标准示例",
        "note": "高明度低饱和的宫廷轻盈糖霜"
      },
      {
        "id": "merged-vs-colour-bubblegum-pop",
        "url": "/vs-assets/colour/screen/bubblegum-pop.jpg",
        "caption": "泡泡糖波普 Bubblegum Pop · 合并参考",
        "note": "舍弃重暗部的糖果粉蓝轻甜世界"
      },
      {
        "id": "merged-vs-colour-art-nouveau-sage",
        "url": "/vs-assets/colour/period/art-nouveau-sage.jpg",
        "caption": "新艺术鼠尾草绿 Art Nouveau Sage · 合并参考",
        "note": "植物藤蔓间的灰调莫兰迪浪漫"
      }
    ],
    "swatch": [
      "#E8C5CC",
      "#C5DCE3",
      "#F2E4CC",
      "#6E5E62",
      "#D9A7B3"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 1,
      "chroma": 2,
      "stylization": 3
    }
  },
  {
    "id": "vs-colour-memphis-clash",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "孟菲斯撞色 Memphis Clash",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "刻意违背好品味的叛逆波普狂欢",
    "summary": "刻意挑选互不搭调的四组亮色铺在白底上，由利落的黑色线条负责勾勒。",
    "description": "孟菲斯学派为反抗冷峻现代主义而生，用刺眼冲突与几何碎片制造戏谑活力。张扬、反叛且充满娱乐精神，适合潮玩包装、潮流快闪与年轻向平面。",
    "promptText": "孟菲斯撞色 Memphis Clash：孟菲斯学派为反抗冷峻现代主义而生，用刺眼冲突与几何碎片制造戏谑活力。张扬、反叛且充满娱乐精神，适合潮玩包装、潮流快闪与年轻向平面。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/memphis-clash.jpg",
        "caption": "孟菲斯撞色 Memphis Clash 标准示例",
        "note": "刻意违背好品味的叛逆波普狂欢"
      },
      {
        "id": "merged-vs-colour-sixties-pop",
        "url": "/vs-assets/colour/period/sixties-pop.jpg",
        "caption": "六零年代波普 Sixties Pop · 合并参考",
        "note": "荧光丝印技术引爆的平涂狂欢"
      },
      {
        "id": "merged-vs-colour-eighties-neon",
        "url": "/vs-assets/colour/period/eighties-neon.jpg",
        "caption": "八零年代霓虹 Eighties Neon · 合并参考",
        "note": "黑夜荧幕里自行发光的品红与青"
      },
      {
        "id": "merged-vs-colour-nineties-cmyk",
        "url": "/vs-assets/colour/period/nineties-cmyk.jpg",
        "caption": "九零年代四色印刷 Nineties CMYK · 合并参考",
        "note": "桌面排版初兴时的原始叠印质感"
      },
      {
        "id": "merged-vs-hyper-saturation",
        "url": "/vs-assets/colour-grading/hyper-saturation.jpg",
        "caption": "高饱和浓烈 Hyper-Saturation · 合并参考",
        "note": "绚烂夸张、情绪爆裂的色彩冲击"
      }
    ],
    "swatch": [
      "#E83F7A",
      "#24C2B8",
      "#F5D033",
      "#1E1A33",
      "#6E4CE6"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 3,
      "chroma": 4,
      "stylization": 4
    }
  },
  {
    "id": "vs-colour-ukiyo-e-indigo",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "浮世绘蓝版画 Ukiyo-e Indigo",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "江户木刻版画的靛蓝套印美学",
    "summary": "由深浅两组靛蓝撑起画面主调，仅用一抹土红与暗芥末黄作为点睛。",
    "description": "木版套印讲究一版一色，克制的色板清单却靠普鲁士蓝的冷峻层次撑起了壮阔意境。古朴典雅又利落分明，常用于东方美学插画、茶酒包装及新中式视觉。",
    "promptText": "浮世绘蓝版画 Ukiyo-e Indigo：木版套印讲究一版一色，克制的色板清单却靠普鲁士蓝的冷峻层次撑起了壮阔意境。古朴典雅又利落分明，常用于东方美学插画、茶酒包装及新中式视觉。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/ukiyo-e-indigo.jpg",
        "caption": "浮世绘蓝版画 Ukiyo-e Indigo 标准示例",
        "note": "江户木刻版画的靛蓝套印美学"
      }
    ],
    "swatch": [
      "#1D3E63",
      "#D9CEB8",
      "#4A7399",
      "#0E1F33",
      "#C44B3B"
    ],
    "colorProfile": {
      "temp": 2,
      "contrast": 3,
      "chroma": 2,
      "stylization": 3
    }
  },
  {
    "id": "vs-colour-neutral-and-accent",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "中性底配点缀色 Neutral and Accent",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "沉稳底色中精准锁眼的一抹亮色",
    "summary": "以大面积中性灰调打底，仅在关键处点缀一抹高饱和焦点色彩。",
    "description": "这是视觉导流最直接的控制手法，消隐背景噪声以凸显唯一主角。广泛运用于电商主图、UI 核心按钮及电影局部留色调色。",
    "promptText": "中性底配点缀色 Neutral and Accent：这是视觉导流最直接的控制手法，消隐背景噪声以凸显唯一主角。广泛运用于电商主图、UI 核心按钮及电影局部留色调色。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/harmony/neutral-and-accent.jpg",
        "caption": "中性底配点缀色 Neutral and Accent 标准示例",
        "note": "沉稳底色中精准锁眼的一抹亮色"
      },
      {
        "id": "merged-vs-colour-warning-red",
        "url": "/vs-assets/colour/screen/warning-red.jpg",
        "caption": "警示红 Warning Red · 合并参考",
        "note": "铁灰世界里不容忽视的唯一危险信号"
      }
    ],
    "swatch": [
      "#404447",
      "#8C9196",
      "#C9CDD1",
      "#141618",
      "#D92B2B"
    ],
    "colorProfile": {
      "temp": 2,
      "contrast": 4,
      "chroma": 2,
      "stylization": 4
    }
  },
  {
    "id": "vs-colour-technicolor-three-strip",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "特艺彩色三色带 Technicolor Three-Strip",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "染料转印留下的高纯度古典银幕华彩",
    "summary": "宝石红、祖母绿与宝蓝在亮白底上全开绽放，重现早期胶片印染的浓艳。",
    "description": "三条独立感光胶片经染料直接转印，赋予了黄金好莱坞银幕近乎油画般的醇厚饱和与清亮质感。鲜活、华丽且极具古典梦幻气息，多用于致敬经典电影的视觉调色。",
    "promptText": "特艺彩色三色带 Technicolor Three-Strip：三条独立感光胶片经染料直接转印，赋予了黄金好莱坞银幕近乎油画般的醇厚饱和与清亮质感。鲜活、华丽且极具古典梦幻气息，多用于致敬经典电影的视觉调色。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/screen/technicolor-three-strip.jpg",
        "caption": "特艺彩色三色带 Technicolor Three-Strip 标准示例",
        "note": "染料转印留下的高纯度古典银幕华彩"
      }
    ],
    "swatch": [
      "#C92A2A",
      "#1F6B66",
      "#E6B83A",
      "#1B161A",
      "#2B78B8"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 3,
      "chroma": 4,
      "stylization": 3
    }
  },
  {
    "id": "vs-colour-anime-sky",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "动画苍穹 Anime Sky",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "高饱和蔚蓝与洁白云朵的透明晴空",
    "summary": "深邃天青蓝高悬于手绘青草绿之上，留出大片纯洁无瑕的亮白积雨云。",
    "description": "动画里的天空往往比实拍照片更深邃通透，高反差纯白云团瞬间将盛夏的清爽感拉满。充满青春怀旧与理想化滤镜，常用于日系动漫场景与夏日饮品广告。",
    "promptText": "动画苍穹 Anime Sky：动画里的天空往往比实拍照片更深邃通透，高反差纯白云团瞬间将盛夏的清爽感拉满。充满青春怀旧与理想化滤镜，常用于日系动漫场景与夏日饮品广告。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/screen/anime-sky.jpg",
        "caption": "动画苍穹 Anime Sky 标准示例",
        "note": "高饱和蔚蓝与洁白云朵的透明晴空"
      }
    ],
    "swatch": [
      "#358CE6",
      "#8FC9FA",
      "#F2F7FC",
      "#1B4985",
      "#F7B588"
    ],
    "colorProfile": {
      "temp": 2,
      "contrast": 1,
      "chroma": 4,
      "stylization": 4
    }
  },
  {
    "id": "vs-colour-medieval-manuscript",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "中世纪手抄本 Medieval Manuscript",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "羊皮纸上珍稀矿石碾磨的平涂华彩",
    "summary": "在未染色的羊皮纸底上，平涂群青蓝、朱砂红与闪烁的纯金箔片。",
    "description": "古时颜料极其稀缺珍贵，每一笔群青与朱砂都意味着不计成本的庄重与神圣。无透视的平涂结构透出浓厚仪式感，常见于古典纹样与幻想题材设定。",
    "promptText": "中世纪手抄本 Medieval Manuscript：古时颜料极其稀缺珍贵，每一笔群青与朱砂都意味着不计成本的庄重与神圣。无透视的平涂结构透出浓厚仪式感，常见于古典纹样与幻想题材设定。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/medieval-manuscript.jpg",
        "caption": "中世纪手抄本 Medieval Manuscript 标准示例",
        "note": "羊皮纸上珍稀矿石碾磨的平涂华彩"
      }
    ],
    "swatch": [
      "#243E73",
      "#B83228",
      "#D4A843",
      "#2E2218",
      "#E8D8B8"
    ],
    "colorProfile": {
      "temp": 4,
      "contrast": 3,
      "chroma": 3,
      "stylization": 3
    }
  },
  {
    "id": "vs-colour-night-blue-magenta",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "夜蓝撞品红 Night Blue Magenta",
    "tier": "basic",
    "dimensions": [
      "color"
    ],
    "vsSubcat": "color-grade",
    "subcatLabel": "影视色板",
    "mutexGroup": "mutex-color",
    "tagline": "午夜靛蓝中被艳丽品红划破的暗夜",
    "summary": "深沉的靛蓝夜色作底，一束高饱和品红灯光斜斜切过并主宰视觉焦点。",
    "description": "靛蓝与品红在色环上既彼此亲近又能拉开清晰层次，造就出暧昧、迷幻且极具时尚感的都市夜色。常见于夜间人像棚拍、霓虹街拍调色与电子音乐视觉。",
    "promptText": "夜蓝撞品红 Night Blue Magenta：靛蓝与品红在色环上既彼此亲近又能拉开清晰层次，造就出暧昧、迷幻且极具时尚感的都市夜色。常见于夜间人像棚拍、霓虹街拍调色与电子音乐视觉。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/screen/night-blue-magenta.jpg",
        "caption": "夜蓝撞品红 Night Blue Magenta 标准示例",
        "note": "午夜靛蓝中被艳丽品红划破的暗夜"
      }
    ],
    "swatch": [
      "#151E4A",
      "#D9268C",
      "#2E3B82",
      "#070A1C",
      "#38D4E6"
    ],
    "colorProfile": {
      "temp": 1,
      "contrast": 4,
      "chroma": 4,
      "stylization": 4
    }
  },
  {
    "id": "vs-butterfly-lighting",
    "group": "light",
    "groupLabel": "光影 · 方向塑形",
    "label": "蝴蝶光 Butterfly",
    "tier": "basic",
    "dimensions": [
      "lighting"
    ],
    "vsSubcat": "light_dir",
    "subcatLabel": "A. 光照方向与塑形",
    "mutexGroup": "mutex-light-dir",
    "tagline": "鼻下蝶形阴影凸显精致骨相",
    "summary": "高正前方主光打造的经典美颜光。",
    "description": "源自好莱坞黄金时代女影星肖像，对称的鼻下小阴影突出颧骨与双眸，优雅且具高级时尚感。",
    "promptText": "蝴蝶光 Butterfly：源自好莱坞黄金时代女影星肖像，对称的鼻下小阴影突出颧骨与双眸，优雅且具高级时尚感。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/butterfly-lighting.jpg",
        "caption": "蝴蝶光 Butterfly 标准示例",
        "note": "鼻下蝶形阴影凸显精致骨相"
      }
    ],
    "lightingAnchor": {
      "azimuth": 0,
      "elevation": 35,
      "hardness": 50,
      "contrast": 45,
      "anchorMode": "direction"
    }
  },
  {
    "id": "vs-loop-lighting",
    "group": "light",
    "groupLabel": "光影 · 方向塑形",
    "label": "环形光 Loop",
    "tier": "basic",
    "dimensions": [
      "lighting"
    ],
    "vsSubcat": "light_dir",
    "subcatLabel": "A. 光照方向与塑形",
    "mutexGroup": "mutex-light-dir",
    "tagline": "鼻侧微斜柔影的百搭人像光",
    "summary": "略偏离正中的温和侧高光。",
    "description": "环形光比伦勃朗光更轻盈自然，在鼻翼旁形成柔和弧影，几乎适合所有脸型与商业人像。",
    "promptText": "环形光 Loop Lighting：环形光比伦勃朗光更轻盈自然，在鼻翼旁形成柔和弧影，几乎适合所有脸型与商业人像。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/loop-lighting.jpg",
        "caption": "环形光 Loop Lighting 标准示例",
        "note": "鼻侧微斜柔影的百搭人像光"
      }
    ],
    "lightingAnchor": {
      "azimuth": 30,
      "elevation": 30,
      "hardness": 50,
      "contrast": 50,
      "anchorMode": "direction"
    }
  },
  {
    "id": "vs-rembrandt",
    "group": "light",
    "groupLabel": "光影 · 方向塑形",
    "label": "伦勃朗光 Rembrandt",
    "tier": "basic",
    "dimensions": [
      "lighting"
    ],
    "vsSubcat": "light_dir",
    "subcatLabel": "A. 光照方向与塑形",
    "mutexGroup": "mutex-light-dir",
    "tagline": "暗面脸颊浮现经典倒三角高光",
    "summary": "45° 高侧光塑造油画级立体感。",
    "description": "以荷兰大师命名的经典肖像光位，在背光面脸颊保留一枚精巧亮三角，戏剧张力极强。",
    "promptText": "伦勃朗光 Rembrandt：以荷兰大师命名的经典肖像光位，在背光面脸颊保留一枚精巧亮三角，戏剧张力极强。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/rembrandt.jpg",
        "caption": "伦勃朗光 Rembrandt 标准示例",
        "note": "暗面脸颊浮现经典倒三角高光"
      }
    ],
    "lightingAnchor": {
      "azimuth": 45,
      "elevation": 40,
      "hardness": 70,
      "contrast": 75,
      "anchorMode": "direction"
    }
  },
  {
    "id": "vs-split-lighting",
    "group": "light",
    "groupLabel": "光影 · 方向塑形",
    "label": "阴阳分割光 Split",
    "tier": "basic",
    "dimensions": [
      "lighting"
    ],
    "vsSubcat": "light_dir",
    "subcatLabel": "A. 光照方向与塑形",
    "mutexGroup": "mutex-light-dir",
    "tagline": "精准劈开明暗两半的对立美学",
    "summary": "正侧面 90° 硬光将面部一分为二。",
    "description": "分裂光让人物一半沐浴光芒、一半沉入深渊，极具善恶拉扯、秘密感与心理悬疑张力。",
    "promptText": "阴阳脸分裂光 Split Lighting：分裂光让人物一半沐浴光芒、一半沉入深渊，极具善恶拉扯、秘密感与心理悬疑张力。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/split-lighting.jpg",
        "caption": "阴阳脸分裂光 Split Lighting 标准示例",
        "note": "精准劈开明暗两半的对立美学"
      }
    ],
    "lightingAnchor": {
      "azimuth": 90,
      "elevation": 0,
      "hardness": 85,
      "contrast": 85,
      "anchorMode": "direction"
    }
  },
  {
    "id": "vs-rim-light",
    "group": "light",
    "groupLabel": "光影 · 方向塑形",
    "label": "侧逆轮廓光 Rim",
    "tier": "basic",
    "dimensions": [
      "lighting"
    ],
    "vsSubcat": "light_dir",
    "subcatLabel": "A. 光照方向与塑形",
    "mutexGroup": "mutex-light-dir",
    "tagline": "细亮光边精准勾勒主体外形",
    "summary": "从侧后方切出明亮边缘线。",
    "description": "轮廓光就像暗场中的雕刻刀，哪怕主体身处阴影之中，也能瞬间立出清晰优雅的形体线条。",
    "promptText": "轮廓光 Rim Light：轮廓光就像暗场中的雕刻刀，哪怕主体身处阴影之中，也能瞬间立出清晰优雅的形体线条。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/rim-light.jpg",
        "caption": "轮廓光 Rim Light 标准示例",
        "note": "细亮光边精准勾勒主体外形"
      },
      {
        "id": "merged-vs-kicker",
        "url": "/vs-assets/lighting/kicker.jpg",
        "caption": "侧逆轮廓光 Kicker · 合并参考",
        "note": "贴近脸颊边缘的锐利高光带"
      }
    ],
    "lightingAnchor": {
      "azimuth": 135,
      "elevation": 20,
      "hardness": 80,
      "contrast": 80,
      "anchorMode": "direction"
    }
  },
  {
    "id": "vs-backlight",
    "group": "light",
    "groupLabel": "光影 · 方向塑形",
    "label": "正逆光 Backlight",
    "tier": "basic",
    "dimensions": [
      "lighting"
    ],
    "vsSubcat": "light_dir",
    "subcatLabel": "A. 光照方向与塑形",
    "mutexGroup": "mutex-light-dir",
    "tagline": "光源来自主体正后方勾勒光边",
    "summary": "将主体从深色背景中利落剥离。",
    "description": "逆光在发丝与肩部形成发光轮廓，营造戏剧性分离感、梦幻透光与强烈立体层次。",
    "promptText": "逆光 Backlight：逆光在发丝与肩部形成发光轮廓，营造戏剧性分离感、梦幻透光与强烈立体层次。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/backlight.jpg",
        "caption": "逆光 Backlight 标准示例",
        "note": "光源来自主体正后方勾勒光边"
      }
    ],
    "lightingAnchor": {
      "azimuth": 180,
      "elevation": 15,
      "hardness": 50,
      "contrast": 25,
      "anchorMode": "direction"
    }
  },
  {
    "id": "ec-silhouette",
    "group": "light",
    "groupLabel": "光影 · 方向塑形",
    "label": "高反差剪影 Silhouette",
    "tier": "basic",
    "dimensions": [
      "lighting"
    ],
    "vsSubcat": "light_dir",
    "subcatLabel": "A. 光照方向与塑形",
    "mutexGroup": "mutex-light-dir",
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
    ],
    "lightingAnchor": {
      "azimuth": 180,
      "elevation": 0,
      "hardness": 90,
      "contrast": 95,
      "anchorMode": "direction"
    }
  },
  {
    "id": "vs-top-light",
    "group": "light",
    "groupLabel": "光影 · 方向塑形",
    "label": "正顶压光 Top Light",
    "tier": "basic",
    "dimensions": [
      "lighting"
    ],
    "vsSubcat": "light_dir",
    "subcatLabel": "A. 光照方向与塑形",
    "mutexGroup": "mutex-light-dir",
    "tagline": "正上方垂落出深眼窝与压抑威严",
    "summary": "垂直向下照明。",
    "description": "顶光让眉骨投下深沉眼影，剥离温暖感，自带审讯室、教父式疏离与庄严神秘气质。",
    "promptText": "顶光 Top Light：顶光让眉骨投下深沉眼影，剥离温暖感，自带审讯室、教父式疏离与庄严神秘气质。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/top-light.jpg",
        "caption": "顶光 Top Light 标准示例",
        "note": "正上方垂落出深眼窝与压抑威严"
      }
    ],
    "lightingAnchor": {
      "azimuth": 0,
      "elevation": 85,
      "hardness": 75,
      "contrast": 80,
      "anchorMode": "direction"
    }
  },
  {
    "id": "vs-under-light",
    "group": "light",
    "groupLabel": "光影 · 方向塑形",
    "label": "底光 Under-Light",
    "tier": "basic",
    "dimensions": [
      "lighting"
    ],
    "vsSubcat": "light_dir",
    "subcatLabel": "A. 光照方向与塑形",
    "mutexGroup": "mutex-light-dir",
    "tagline": "自下而上打破自然光影逻辑",
    "summary": "反向照亮下颌与眼睑底部。",
    "description": "人类习惯光从上方落下，底光瞬间颠覆安全感，常用于篝火氛围、恐怖悬疑与诡谲戏剧。",
    "promptText": "底光 Under-Light：人类习惯光从上方落下，底光瞬间颠覆安全感，常用于篝火氛围、恐怖悬疑与诡谲戏剧。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/under-light.jpg",
        "caption": "底光 Under-Light 标准示例",
        "note": "自下而上打破自然光影逻辑"
      }
    ],
    "lightingAnchor": {
      "azimuth": 0,
      "elevation": -50,
      "hardness": 80,
      "contrast": 85,
      "anchorMode": "direction"
    }
  },
  {
    "id": "vs-soft-light",
    "group": "light",
    "groupLabel": "光影 · 光质硬度",
    "label": "柔光漫射 Soft",
    "tier": "basic",
    "dimensions": [
      "lighting"
    ],
    "vsSubcat": "light_hardness",
    "subcatLabel": "B. 光质硬度",
    "mutexGroup": "mutex-light-hard",
    "tagline": "大面积发光体带来丝滑阴影过渡",
    "summary": "阴影边缘柔和无硬切。",
    "description": "柔光温柔修饰肌肤与材质反光，营造亲切、温暖、宛如阴天自然窗光的细腻质感。",
    "promptText": "柔光 Soft Light：柔光温柔修饰肌肤与材质反光，营造亲切、温暖、宛如阴天自然窗光的细腻质感。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/soft-light.jpg",
        "caption": "柔光 Soft Light 标准示例",
        "note": "大面积发光体带来丝滑阴影过渡"
      }
    ],
    "lightingAnchor": {
      "azimuth": 30,
      "elevation": 25,
      "hardness": 0,
      "contrast": 35,
      "anchorMode": "hardness"
    }
  },
  {
    "id": "vs-semi-soft-light",
    "group": "light",
    "groupLabel": "光影 · 光质硬度",
    "label": "中性自然光 Semi-Soft",
    "tier": "basic",
    "dimensions": [
      "lighting"
    ],
    "vsSubcat": "light_hardness",
    "subcatLabel": "B. 光质硬度",
    "mutexGroup": "mutex-light-hard",
    "tagline": "柔中带骨的自然塑形光质",
    "summary": "介于柔光箱与硬聚光之间的自然光质，阴影过渡柔和同时保留清晰立体骨相",
    "description": "Semi-soft natural directional lighting with balanced mid-hardness shadow transitions, gently sculpting facial planes and fabric folds without harsh razor edges or flat washout",
    "promptText": "Semi-soft natural directional lighting with balanced mid-hardness shadow transitions, gently sculpting facial planes and fabric folds without harsh razor edges or flat washout",
    "needsAsset": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/available-light.jpg",
        "caption": "中性自然光 Semi-Soft",
        "note": "待补真实影视参考图集（≥6张）"
      }
    ],
    "lightingAnchor": {
      "azimuth": 35,
      "elevation": 30,
      "hardness": 50,
      "contrast": 50,
      "anchorMode": "hardness"
    }
  },
  {
    "id": "ec-hard-light",
    "group": "light",
    "groupLabel": "光影 · 光质硬度",
    "label": "硬光锐影 Hard",
    "tier": "basic",
    "dimensions": [
      "lighting"
    ],
    "vsSubcat": "light_hardness",
    "subcatLabel": "B. 光质硬度",
    "mutexGroup": "mutex-light-hard",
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
    ],
    "lightingAnchor": {
      "azimuth": 55,
      "elevation": 35,
      "hardness": 100,
      "contrast": 78,
      "anchorMode": "hardness"
    }
  },
  {
    "id": "vs-high-key",
    "group": "light",
    "groupLabel": "光影 · 影调曝光",
    "label": "高调明亮 High-Key",
    "tier": "basic",
    "dimensions": [
      "lighting"
    ],
    "vsSubcat": "light_key",
    "subcatLabel": "C. 影调与曝光",
    "mutexGroup": "mutex-light-key",
    "tagline": "通透明亮、极少阴影的轻盈影调",
    "summary": "整体高曝光低光比。",
    "description": "高调光以洁白明亮铺陈画面，传递乐观、洁净、梦幻或超现实的现代商业美学。",
    "promptText": "高调布光 High-Key：高调光以洁白明亮铺陈画面，传递乐观、洁净、梦幻或超现实的现代商业美学。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/high-key.jpg",
        "caption": "高调布光 High-Key 标准示例",
        "note": "通透明亮、极少阴影的轻盈影调"
      }
    ],
    "lightingAnchor": {
      "azimuth": 15,
      "elevation": 20,
      "hardness": 15,
      "contrast": 15,
      "anchorMode": "contrast"
    }
  },
  {
    "id": "vs-low-key",
    "group": "light",
    "groupLabel": "光影 · 影调曝光",
    "label": "低调暗沉 Low-Key",
    "tier": "basic",
    "dimensions": [
      "lighting"
    ],
    "vsSubcat": "light_key",
    "subcatLabel": "C. 影调与曝光",
    "mutexGroup": "mutex-light-key",
    "tagline": "深沉暗部主导的神秘电影氛围",
    "summary": "高光比、大面积暗调留白。",
    "description": "低调光克制地只照亮必要细节，赋予惊悚、悬疑与深情叙事令人屏息的沉浸感。",
    "promptText": "低调布光 Low-Key：低调光克制地只照亮必要细节，赋予惊悚、悬疑与深情叙事令人屏息的沉浸感。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/low-key.jpg",
        "caption": "低调布光 Low-Key 标准示例",
        "note": "深沉暗部主导的神秘电影氛围"
      }
    ],
    "lightingAnchor": {
      "azimuth": 60,
      "elevation": 30,
      "hardness": 75,
      "contrast": 80,
      "anchorMode": "contrast"
    }
  },
  {
    "id": "vs-chiaroscuro",
    "group": "light",
    "groupLabel": "光影 · 影调曝光",
    "label": "明暗强对照 Chiaroscuro",
    "tier": "basic",
    "dimensions": [
      "lighting"
    ],
    "vsSubcat": "light_key",
    "subcatLabel": "C. 影调与曝光",
    "mutexGroup": "mutex-light-key",
    "tagline": "极致高反差光比营造油画史诗感",
    "summary": "大面积深黑包裹局部耀眼光束。",
    "description": "继承自卡拉瓦乔与黑色电影的戏剧美学，用极端明暗对比压缩无关信息、直击灵魂。",
    "promptText": "明暗对照 Chiaroscuro：继承自卡拉瓦乔与黑色电影的戏剧美学，用极端明暗对比压缩无关信息、直击灵魂。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/chiaroscuro.jpg",
        "caption": "明暗对照 Chiaroscuro 标准示例",
        "note": "极致高反差光比营造油画史诗感"
      }
    ],
    "lightingAnchor": {
      "azimuth": 75,
      "elevation": 35,
      "hardness": 90,
      "contrast": 95,
      "anchorMode": "contrast"
    }
  },
  {
    "id": "ec-fixed-camera",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "固定机位 Static",
    "tier": "basic",
    "dimensions": [
      "movement"
    ],
    "vsSubcat": "move_rot",
    "subcatLabel": "A. 定点与旋转",
    "mutexGroup": "mutex-move",
    "tagline": "摄影机完全锁定静止不动，依靠画内调度与时间流动叙事",
    "summary": "摄影机完全锁定静止不动，依靠画内调度与时间流动叙事",
    "description": "摄影机完全锁定静止不动，依靠画内调度与时间流动叙事",
    "promptText": "固定机位 Fixed Camera：摄影机完全锁定静止不动，依靠画内调度与时间流动叙事",
    "motionOnly": true,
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
    "id": "ec-pan",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "水平摇镜 Pan",
    "tier": "basic",
    "dimensions": [
      "movement"
    ],
    "vsSubcat": "move_rot",
    "subcatLabel": "A. 定点与旋转",
    "mutexGroup": "mutex-move",
    "tagline": "机位原地水平左右转动，平稳衔接空间线索与视线方向",
    "summary": "机位原地水平左右转动，平稳衔接空间线索与视线方向",
    "description": "机位原地水平左右转动，平稳衔接空间线索与视线方向",
    "promptText": "水平摇镜 Pan：机位原地水平左右转动，平稳衔接空间线索与视线方向",
    "motionOnly": true,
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
      },
      {
        "id": "merged-vs-pan-left",
        "url": "/vs-assets/camera-movement/pan-left.mp4",
        "caption": "向左水平摇镜 Pan Left · 合并参考",
        "note": "固定机位左扫巡视空间的流动性"
      },
      {
        "id": "merged-vs-pan-right",
        "url": "/vs-assets/camera-movement/pan-right.mp4",
        "caption": "向右水平摇镜 Pan Right · 合并参考",
        "note": "顺应阅读习惯向右展开未知景象"
      }
    ]
  },
  {
    "id": "ec-tilt",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "垂直俯仰 Tilt",
    "tier": "basic",
    "dimensions": [
      "movement"
    ],
    "vsSubcat": "move_rot",
    "subcatLabel": "A. 定点与旋转",
    "mutexGroup": "mutex-move",
    "tagline": "机位原地上下仰俯摇动，自下而上揭示高度或自上而下压迫",
    "summary": "机位原地上下仰俯摇动，自下而上揭示高度或自上而下压迫",
    "description": "机位原地上下仰俯摇动，自下而上揭示高度或自上而下压迫",
    "promptText": "垂直俯仰 Tilt：机位原地上下仰俯摇动，自下而上揭示高度或自上而下压迫",
    "motionOnly": true,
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
      },
      {
        "id": "merged-vs-tilt-up",
        "url": "/vs-assets/camera-movement/tilt-up.mp4",
        "caption": "向上仰望摇镜 Tilt Up · 合并参考",
        "note": "视线逐级攀升塑造高耸与敬畏感"
      },
      {
        "id": "merged-vs-tilt-down",
        "url": "/vs-assets/camera-movement/tilt-down.mp4",
        "caption": "向下俯仰摇镜 Tilt Down · 合并参考",
        "note": "视线低垂揭露弱势或隐藏细节"
      }
    ]
  },
  {
    "id": "ec-whip-pan",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "极速甩镜 Whip Pan",
    "tier": "basic",
    "dimensions": [
      "movement"
    ],
    "vsSubcat": "move_rot",
    "subcatLabel": "A. 定点与旋转",
    "mutexGroup": "mutex-move",
    "tagline": "极快横向甩动拉出强烈运动拖影，实现利落高能转场",
    "summary": "极快横向甩动拉出强烈运动拖影，实现利落高能转场",
    "description": "极快横向甩动拉出强烈运动拖影，实现利落高能转场",
    "promptText": "极速甩镜 Whip Pan：极快横向甩动拉出强烈运动拖影，实现利落高能转场",
    "motionOnly": true,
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
      },
      {
        "id": "merged-vs-whip-tilt",
        "url": "/vs-assets/camera-movement/whip-tilt.mp4",
        "caption": "急甩俯仰 Whip Tilt · 合并参考",
        "note": "垂直极速甩镜拉出动感模糊残影"
      }
    ]
  },
  {
    "id": "ec-camera-roll",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "轴向滚转 Roll",
    "tier": "basic",
    "dimensions": [
      "movement"
    ],
    "vsSubcat": "move_rot",
    "subcatLabel": "A. 定点与旋转",
    "mutexGroup": "mutex-move",
    "tagline": "摄影机绕光轴旋转翻滚，制造失重、眩晕与先锋张力",
    "summary": "摄影机绕光轴旋转翻滚，制造失重、眩晕与先锋张力",
    "description": "摄影机绕光轴旋转翻滚，制造失重、眩晕与先锋张力",
    "promptText": "旋转滚镜 Camera Roll：摄影机绕光轴旋转翻滚，制造失重、眩晕与先锋张力",
    "motionOnly": true,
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
      },
      {
        "id": "merged-vs-dutch-roll",
        "url": "/vs-assets/camera-movement/dutch-roll.mp4",
        "caption": "荷兰角翻滚 Dutch Roll · 合并参考",
        "note": "水平线持续倾斜的狂乱不安感"
      }
    ]
  },
  {
    "id": "ec-dolly-shot",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "轨道推进 Dolly In",
    "tier": "basic",
    "dimensions": [
      "movement"
    ],
    "vsSubcat": "move_trans",
    "subcatLabel": "B. 直线与空间位移",
    "mutexGroup": "mutex-move",
    "tagline": "摄影机沿轨道平稳前后移动，保持自然空间透视纵深",
    "summary": "摄影机沿轨道平稳前后移动，保持自然空间透视纵深",
    "description": "摄影机沿轨道平稳前后移动，保持自然空间透视纵深",
    "promptText": "轨道推拉 Dolly Shot：摄影机沿轨道平稳前后移动，保持自然空间透视纵深",
    "motionOnly": true,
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
      },
      {
        "id": "merged-vs-dolly-in",
        "url": "/vs-assets/camera-movement/dolly-in.mp4",
        "caption": "轨道推近 Dolly In · 合并参考",
        "note": "沉稳逼近人物内心的透视聚拢"
      },
      {
        "id": "merged-vs-push-in",
        "url": "/vs-assets/camera-movement/push-in.mp4",
        "caption": "镜头推进 Push In · 合并参考",
        "note": "摒除杂念向核心步步逼近的聚焦"
      }
    ]
  },
  {
    "id": "vs-dolly-out",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "轨道拉远 Dolly Out",
    "tier": "basic",
    "dimensions": [
      "movement"
    ],
    "vsSubcat": "move_trans",
    "subcatLabel": "B. 直线与空间位移",
    "mutexGroup": "mutex-move",
    "tagline": "平顺后撤让环境逐步包围人物",
    "summary": "轨道车匀速向后退远，周围环境随之铺开。",
    "description": "随着轨道平稳后退，原本紧绷的特写空间渐渐敞开，房间、人群或荒野一层层将人物包裹其中。这种克制的退离常带出孤立感、释然或事态全貌的揭示。",
    "promptText": "轨道拉远 Dolly Out：随着轨道平稳后退，原本紧绷的特写空间渐渐敞开，房间、人群或荒野一层层将人物包裹其中。这种克制的退离常带出孤立感、释然或事态全貌的揭示。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/dolly-out.mp4",
        "caption": "轨道拉远 Dolly Out 标准示例",
        "note": "平顺后撤让环境逐步包围人物"
      },
      {
        "id": "merged-vs-pull-out",
        "url": "/vs-assets/camera-movement/pull-out.mp4",
        "caption": "镜头拉出 Pull Out · 合并参考",
        "note": "退离局部让反转全貌层层显露"
      }
    ]
  },
  {
    "id": "ec-trucking",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "平行横移 Truck / Tracking",
    "tier": "basic",
    "dimensions": [
      "movement"
    ],
    "vsSubcat": "move_trans",
    "subcatLabel": "B. 直线与空间位移",
    "mutexGroup": "mutex-move",
    "tagline": "摄影机与主体平行横向移动，营造前景与背景多层流畅视差",
    "summary": "摄影机与主体平行横向移动，营造前景与背景多层流畅视差",
    "description": "摄影机与主体平行横向移动，营造前景与背景多层流畅视差",
    "promptText": "横向平行横移 Trucking：摄影机与主体平行横向移动，营造前景与背景多层流畅视差",
    "motionOnly": true,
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
      },
      {
        "id": "merged-vs-dolly-left",
        "url": "/vs-assets/camera-movement/dolly-left.mp4",
        "caption": "轨道左移 Dolly Left · 合并参考",
        "note": "向左滑轨揭示空间的横向延伸"
      },
      {
        "id": "merged-vs-dolly-right",
        "url": "/vs-assets/camera-movement/dolly-right.mp4",
        "caption": "轨道右移 Dolly Right · 合并参考",
        "note": "横向平推带出前景遮挡与景深"
      }
    ]
  },
  {
    "id": "ec-pedestal",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "垂直升降 Pedestal",
    "tier": "basic",
    "dimensions": [
      "movement"
    ],
    "vsSubcat": "move_trans",
    "subcatLabel": "B. 直线与空间位移",
    "mutexGroup": "mutex-move",
    "tagline": "摄影机机身垂直匀速上下升降，保持俯仰角不变揭示层次",
    "summary": "摄影机机身垂直匀速上下升降，保持俯仰角不变揭示层次",
    "description": "摄影机机身垂直匀速上下升降，保持俯仰角不变揭示层次",
    "promptText": "垂直升降 Pedestal：摄影机机身垂直匀速上下升降，保持俯仰角不变揭示层次",
    "motionOnly": true,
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
      },
      {
        "id": "merged-vs-pedestal-up",
        "url": "/vs-assets/camera-movement/pedestal-up.mp4",
        "caption": "机位垂直升 Pedestal Up · 合并参考",
        "note": "不改俯仰角直上云霄的端庄视角"
      },
      {
        "id": "merged-vs-pedestal-down",
        "url": "/vs-assets/camera-movement/pedestal-down.mp4",
        "caption": "机位垂直降 Pedestal Down · 合并参考",
        "note": "保持水平视线向下沉降的稳重感"
      }
    ]
  },
  {
    "id": "vs-jib",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "摇臂俯仰升降 Crane / Jib",
    "tier": "basic",
    "dimensions": [
      "movement"
    ],
    "vsSubcat": "move_trans",
    "subcatLabel": "B. 直线与空间位移",
    "mutexGroup": "mutex-move",
    "tagline": "流畅弧线大跨度升降俯仰",
    "summary": "从低处优雅抬升至宏观高度。",
    "description": "摇臂在几秒内优雅连接地面细节与全局环境，是最具史诗感与戏剧转折感的机械运动。",
    "promptText": "大摇臂升降俯仰 Crane / Jib：摇臂在几秒内优雅连接地面细节与全局环境，是最具史诗感与戏剧转折感的机械运动。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/jib.mp4",
        "caption": "摇臂运动 Jib 标准示例",
        "note": "流畅弧线大跨度升降俯仰"
      },
      {
        "id": "merged-vs-jib-up",
        "url": "/vs-assets/camera-movement/jib-up.mp4",
        "caption": "摇臂抬升 Jib Up · 合并参考",
        "note": "机位拔高告别局部的宏阔收束"
      },
      {
        "id": "merged-vs-jib-down",
        "url": "/vs-assets/camera-movement/jib-down.mp4",
        "caption": "摇臂下降 Jib Down · 合并参考",
        "note": "俯瞰视角沉入现场的落地感"
      },
      {
        "id": "merged-vs-crane-up",
        "url": "/vs-assets/camera-movement/crane-up.mp4",
        "caption": "摇臂升起 Crane Up · 合并参考",
        "note": "垂直拉高揭示宏大世界与收尾留白"
      },
      {
        "id": "merged-vs-crane-down",
        "url": "/vs-assets/camera-movement/crane-down.mp4",
        "caption": "摇臂下降 Crane Down · 合并参考",
        "note": "从高空徐徐落入故事核心"
      },
      {
        "id": "merged-vs-crane-over",
        "url": "/vs-assets/camera-movement/crane-over.mp4",
        "caption": "摇臂越顶 Crane Over · 合并参考",
        "note": "翻越遮挡揭示未知空间的惊喜"
      }
    ]
  },
  {
    "id": "ec-arc-movement",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "弧线环绕 Arc",
    "tier": "basic",
    "dimensions": [
      "movement"
    ],
    "vsSubcat": "move_orbit",
    "subcatLabel": "C. 环绕与跟拍",
    "mutexGroup": "mutex-move",
    "tagline": "摄影机以主体为圆心平稳弧线绕行，立体刻画空间与轮廓",
    "summary": "摄影机以主体为圆心平稳弧线绕行，立体刻画空间与轮廓",
    "description": "摄影机以主体为圆心平稳弧线绕行，立体刻画空间与轮廓",
    "promptText": "弧线环绕 Arc Movement：摄影机以主体为圆心平稳弧线绕行，立体刻画空间与轮廓",
    "motionOnly": true,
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
      },
      {
        "id": "merged-vs-arc-left",
        "url": "/vs-assets/camera-movement/arc-left.mp4",
        "caption": "左向弧形环绕 Arc Left · 合并参考",
        "note": "逆时针弧线带出动态背景视差"
      },
      {
        "id": "merged-vs-arc-right",
        "url": "/vs-assets/camera-movement/arc-right.mp4",
        "caption": "右向弧形环绕 Arc Right · 合并参考",
        "note": "顺时针弧线扫过人物与环境"
      }
    ]
  },
  {
    "id": "vs-orbit-360",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "360° 环绕 Orbit",
    "tier": "basic",
    "dimensions": [
      "movement"
    ],
    "vsSubcat": "move_orbit",
    "subcatLabel": "C. 环绕与跟拍",
    "mutexGroup": "mutex-move",
    "tagline": "完整绕主体一周展现时空凝滞",
    "summary": "围绕核心人物旋转一圈。",
    "description": "360° 环绕以高速变化的背景衬托中心主体，常用来放大命运抉择、高光登场与情绪漩涡。",
    "promptText": "360° 环绕 Orbit：360° 环绕以高速变化的背景衬托中心主体，常用来放大命运抉择、高光登场与情绪漩涡。",
    "motionOnly": true,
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
    "id": "ec-locked-on",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "主体跟拍 Follow / Locked-On",
    "tier": "basic",
    "dimensions": [
      "movement"
    ],
    "vsSubcat": "move_orbit",
    "subcatLabel": "C. 环绕与跟拍",
    "mutexGroup": "mutex-move",
    "tagline": "画面将运动主体死死锚定在中心，背景随动作剧烈晃动",
    "summary": "画面将运动主体死死锚定在中心，背景随动作剧烈晃动",
    "description": "画面将运动主体死死锚定在中心，背景随动作剧烈晃动",
    "promptText": "主体锁定追踪 Locked-On：画面将运动主体死死锚定在中心，背景随动作剧烈晃动",
    "motionOnly": true,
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
      },
      {
        "id": "merged-vs-head-tracking",
        "url": "/vs-assets/camera-movement/head-tracking.mp4",
        "caption": "头部锁定跟拍 Head Tracking · 合并参考",
        "note": "头颅钉死画心而世界天旋地转"
      }
    ]
  },
  {
    "id": "ec-zoom-in",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "光学变焦 Zoom",
    "tier": "basic",
    "dimensions": [
      "movement"
    ],
    "vsSubcat": "move_zoom",
    "subcatLabel": "D. 光学变焦与体感",
    "mutexGroup": "mutex-move",
    "tagline": "固定机位拉长焦距迅速聚焦主体，凝聚注意力与戏剧冲击",
    "summary": "固定机位拉长焦距迅速聚焦主体，凝聚注意力与戏剧冲击",
    "description": "固定机位拉长焦距迅速聚焦主体，凝聚注意力与戏剧冲击",
    "promptText": "变焦推近 Zoom In：固定机位拉长焦距迅速聚焦主体，凝聚注意力与戏剧冲击",
    "motionOnly": true,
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
      },
      {
        "id": "merged-vs-rapid-zoom-in",
        "url": "/vs-assets/camera-movement/rapid-zoom-in.mp4",
        "caption": "快速变焦推近 Rapid Zoom In · 合并参考",
        "note": "果断变焦捕捉念头闪现的瞬间"
      },
      {
        "id": "merged-vs-rapid-zoom-out",
        "url": "/vs-assets/camera-movement/rapid-zoom-out.mp4",
        "caption": "快速变焦拉远 Rapid Zoom Out · 合并参考",
        "note": "迅速撤离特写暴露处境的反差感"
      }
    ]
  },
  {
    "id": "vs-crash-zoom-in",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "急推爆焦 Crash Zoom",
    "tier": "basic",
    "dimensions": [
      "movement"
    ],
    "vsSubcat": "move_zoom",
    "subcatLabel": "D. 光学变焦与体感",
    "mutexGroup": "mutex-move",
    "tagline": "机位不动而焦段骤缩的强突袭",
    "summary": "镜头在零点几秒内猛推至特写，形成视觉重锤。",
    "description": "机位纹丝不动，长焦瞬间咬住目标，将观众的注意力粗暴而精准地钉在微表情或关键道具上。它如同画面中的一声惊叹号，自带极强的戏剧冲击与复古锋芒。",
    "promptText": "急推急拉爆焦 Crash Zoom：机位纹丝不动，长焦瞬间咬住目标，将观众的注意力粗暴而精准地钉在微表情或关键道具上。它如同画面中的一声惊叹号，自带极强的戏剧冲击与复古锋芒。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/crash-zoom-in.mp4",
        "caption": "急推爆焦 Crash Zoom In 标准示例",
        "note": "机位不动而焦段骤缩的强突袭"
      },
      {
        "id": "merged-vs-crash-zoom-out",
        "url": "/vs-assets/camera-movement/crash-zoom-out.mp4",
        "caption": "急拉爆焦 Crash Zoom Out · 合并参考",
        "note": "瞬间炸开全局的喜剧与冲击感"
      }
    ]
  },
  {
    "id": "ec-dolly-zoom",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "希区柯克变焦 Dolly Zoom",
    "tier": "basic",
    "dimensions": [
      "movement"
    ],
    "vsSubcat": "move_zoom",
    "subcatLabel": "D. 光学变焦与体感",
    "mutexGroup": "mutex-move",
    "tagline": "轨道推进同时反向变焦，主体恒定而背景剧烈拉伸扭曲",
    "summary": "轨道推进同时反向变焦，主体恒定而背景剧烈拉伸扭曲",
    "description": "轨道推进同时反向变焦，主体恒定而背景剧烈拉伸扭曲",
    "promptText": "希区柯克变焦 Dolly Zoom：轨道推进同时反向变焦，主体恒定而背景剧烈拉伸扭曲",
    "motionOnly": true,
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
      },
      {
        "id": "merged-vs-dolly-zoom-in",
        "url": "/vs-assets/camera-movement/dolly-zoom-in.mp4",
        "caption": "前推后拉变焦 Dolly Zoom In · 合并参考",
        "note": "主体大小不变而背景骤然抽离"
      },
      {
        "id": "merged-vs-dolly-zoom-out",
        "url": "/vs-assets/camera-movement/dolly-zoom-out.mp4",
        "caption": "后拉前推变焦 Dolly Zoom Out · 合并参考",
        "note": "后方景物猛然压迫而来的窒息"
      }
    ]
  },
  {
    "id": "ec-shaky-cam",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "手持晃动 Handheld",
    "tier": "basic",
    "dimensions": [
      "movement"
    ],
    "vsSubcat": "move_zoom",
    "subcatLabel": "D. 光学变焦与体感",
    "mutexGroup": "mutex-move",
    "tagline": "刻意保留大幅呼吸感与晃动抖动，渲染紧迫危机与纪实临场",
    "summary": "刻意保留大幅呼吸感与晃动抖动，渲染紧迫危机与纪实临场",
    "description": "刻意保留大幅呼吸感与晃动抖动，渲染紧迫危机与纪实临场",
    "promptText": "剧烈手持 Shaky Cam：刻意保留大幅呼吸感与晃动抖动，渲染紧迫危机与纪实临场",
    "motionOnly": true,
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
    "id": "vs-style-live-action",
    "group": "medium",
    "groupLabel": "画风",
    "label": "电影实拍 Live-Action",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_live",
    "subcatLabel": "A. 实拍与胶片",
    "mutexGroup": "mutex-art-style",
    "tagline": "纯正实拍电影摄影质感",
    "summary": "真实物理光影、自然皮肤肌理与院线级数字摄影机成像，无插画或 CG 风格化痕迹",
    "description": "Authentic live-action cinema photography shot on ARRI Alexa 35, natural lifelike skin and fabric texture, organic lens micro-contrast, real-world physical lighting with zero illustration or CGI stylization",
    "promptText": "Authentic live-action cinema photography shot on ARRI Alexa 35, natural lifelike skin and fabric texture, organic lens micro-contrast, real-world physical lighting with zero illustration or CGI stylization",
    "needsAsset": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour-grading/natural-grade.jpg",
        "caption": "电影实拍 Live-Action",
        "note": "待补真实影视参考图集（≥6张）"
      }
    ]
  },
  {
    "id": "vs-style-film-grain",
    "group": "medium",
    "groupLabel": "画风",
    "label": "胶片质感 Film Grain",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_live",
    "subcatLabel": "A. 实拍与胶片",
    "mutexGroup": "mutex-art-style",
    "tagline": "35mm 银盐颗粒与柔润高光滚降",
    "summary": "细腻有机的 35mm 电影胶片颗粒、温润的暗部承托与模拟胶片高光过渡",
    "description": "Authentic 35mm celluloid motion picture film aesthetic, fine organic silver-halide film grain, smooth highlight roll-off, rich tactile analog cinema texture",
    "promptText": "Authentic 35mm celluloid motion picture film aesthetic, fine organic silver-halide film grain, smooth highlight roll-off, rich tactile analog cinema texture",
    "needsAsset": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/colour-film/vision3-500t.jpg",
        "caption": "胶片质感 Film Grain",
        "note": "待补真实影视参考图集（≥6张）"
      }
    ]
  },
  {
    "id": "vs-style-documentary",
    "group": "medium",
    "groupLabel": "画风",
    "label": "纪实摄影 Documentary",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_live",
    "subcatLabel": "A. 实拍与胶片",
    "mutexGroup": "mutex-art-style",
    "tagline": "克制真实的临场目击感",
    "summary": "不事雕琢的现场自然光与抓拍质感，保留环境原始粗粝度与纪实摄影真实力量",
    "description": "Unstaged observational documentary cinematography, candid real-world available light, raw authentic environment textures, honest photojournalistic presence",
    "promptText": "Unstaged observational documentary cinematography, candid real-world available light, raw authentic environment textures, honest photojournalistic presence",
    "needsAsset": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/available-light.jpg",
        "caption": "纪实摄影 Documentary",
        "note": "待补真实影视参考图集（≥6张）"
      }
    ]
  },
  {
    "id": "vs-styles-anime-cel",
    "group": "medium",
    "groupLabel": "画风",
    "label": "日漫赛璐璐 Anime Cel",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_anime",
    "subcatLabel": "B. 动漫与插画",
    "mutexGroup": "mutex-art-style",
    "tagline": "均匀细线配合硬边平涂赛璐璐风",
    "summary": "以均匀细线勾勒轮廓，用纯色平涂与硬边暗部塑造典型日漫质感。",
    "description": "色块扁平干净，阴影切分为利落的硬边几何块面，不作复杂过渡。这种源自手绘赛璐璐片的高效上色法，非常适合快节奏番剧分镜、角色立绘与二次元商业插画。",
    "promptText": "日漫赛璐璐 Anime Cel：色块扁平干净，阴影切分为利落的硬边几何块面，不作复杂过渡。这种源自手绘赛璐璐片的高效上色法，非常适合快节奏番剧分镜、角色立绘与二次元商业插画。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/anime-and-manga/anime-cel.jpg",
        "caption": "日漫赛璐璐 Anime Cel 标准示例",
        "note": "均匀细线配合硬边平涂赛璐璐风"
      },
      {
        "id": "merged-vs-styles-cel-animation",
        "url": "/vs-assets/styles/drawn-traditions/cel-animation.jpg",
        "caption": "赛璐璐手绘动画 Cel Animation · 合并参考",
        "note": "硬边赛璐璐角色配水粉手绘背景"
      }
    ]
  },
  {
    "id": "vs-styles-webtoon",
    "group": "medium",
    "groupLabel": "画风",
    "label": "韩漫厚涂 Webtoon",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_anime",
    "subcatLabel": "B. 动漫与插画",
    "mutexGroup": "mutex-art-style",
    "tagline": "精致柔和彩线、通透光晕厚涂与唯美俊逸人物比例",
    "summary": "融合现代韩国条漫的细腻彩线、轻厚涂皮肤光泽与华丽氛围粒子，极适言情与奇幻漫剧",
    "description": "区别于传统硬边日漫赛璐璐，韩漫条漫采用更柔和的彩色线稿、细腻半厚涂肤色过渡、发丝高光丝带以及精致华丽的服饰光影渲染。",
    "promptText": "韩漫唯美条漫厚涂画风（Webtoon / Manhwa）：精致细腻的彩色线稿，通透柔和的半厚涂肤质与发丝高光过渡，修长唯美人物比例，轻盈梦幻的空气光晕与华丽服饰细节",
    "needsAsset": true,
    "demos": [
      {
        "id": "placeholder",
        "url": "/vs-assets/styles/anime-and-manga/shojo-ink.jpg",
        "caption": "韩漫唯美条漫厚涂 Webtoon / Manhwa · 待替换占位素材",
        "note": "新增词条临时占位，请在 /style-audit 中替换专属素材"
      }
    ]
  },
  {
    "id": "vs-styles-screentone",
    "group": "medium",
    "groupLabel": "画风",
    "label": "黑白漫画网点 Manga Screentone",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_anime",
    "subcatLabel": "B. 动漫与插画",
    "mutexGroup": "mutex-art-style",
    "tagline": "印刷网点与排线构筑的黑白灰度",
    "summary": "不用水墨涂抹，而是以规则排列的网点或斜线在黑白页面模拟灰调。",
    "description": "还原传统黑白漫画贴网点纸的印刷工艺，用疏密不同的圆点与线条营造层次、阴影和材质纹理。适合日系连载漫画、复古独立出版物、同人志及强调平面印刷感的插画。",
    "promptText": "漫画网点 Screentone：还原传统黑白漫画贴网点纸的印刷工艺，用疏密不同的圆点与线条营造层次、阴影和材质纹理。适合日系连载漫画、复古独立出版物、同人志及强调平面印刷感的插画。",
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
    "id": "vs-styles-ligne-claire",
    "group": "medium",
    "groupLabel": "画风",
    "label": "法式清线 Ligne Claire",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_anime",
    "subcatLabel": "B. 动漫与插画",
    "mutexGroup": "mutex-art-style",
    "tagline": "等宽流畅黑线配通透明快平涂色块",
    "summary": "源自《丁丁历险记》的比法漫画技法，全图采用等宽细线与无阴影平涂。",
    "description": "无论近景人物还是远方建筑都保持同样清晰克制的线条，摒弃杂乱排线与浓重投影，画面如建筑图纸般明净通透。非常适合欧陆冒险漫画、城市建筑插画、绘本及叙事海报。",
    "promptText": "法式清线 Ligne Claire：无论近景人物还是远方建筑都保持同样清晰克制的线条，摒弃杂乱排线与浓重投影，画面如建筑图纸般明净通透。非常适合欧陆冒险漫画、城市建筑插画、绘本及叙事海报。",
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
    "id": "vs-styles-broadcast-flat-cartoon",
    "group": "medium",
    "groupLabel": "画风",
    "label": "扁平卡通 Flat Cartoon",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_anime",
    "subcatLabel": "B. 动漫与插画",
    "mutexGroup": "mutex-art-style",
    "tagline": "粗均匀描边配高饱和平涂的快节奏风",
    "summary": "粗实均匀的描边配高饱和纯粹平涂，专为电视卡通高效批量制作而生。",
    "description": "一切复杂光影和繁琐质感都被大幅精简，几何化造型在屏幕上极度清晰夺目，节奏明快活泼。是经典欧美电视动画片（如飞天小女警、探险活宝类）及轻快商业动画的标准范式。",
    "promptText": "电视扁平卡通 Broadcast Flat Cartoon：一切复杂光影和繁琐质感都被大幅精简，几何化造型在屏幕上极度清晰夺目，节奏明快活泼。是经典欧美电视动画片（如飞天小女警、探险活宝类）及轻快商业动画的标准范式。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/studio-looks/broadcast-flat-cartoon.jpg",
        "caption": "电视扁平卡通 Broadcast Flat Cartoon 标准示例",
        "note": "粗均匀描边配高饱和平涂的快节奏风"
      },
      {
        "id": "merged-vs-styles-cartoon-modern",
        "url": "/vs-assets/styles/drawn-traditions/cartoon-modern.jpg",
        "caption": "中世纪现代卡通 Cartoon Modern · 合并参考",
        "note": "肌理纸面上的锐角几何与错位填色"
      }
    ]
  },
  {
    "id": "vs-styles-rubber-hose",
    "group": "medium",
    "groupLabel": "画风",
    "label": "复古橡皮管 Rubber Hose",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_anime",
    "subcatLabel": "B. 动漫与插画",
    "mutexGroup": "mutex-art-style",
    "tagline": "无关节软管四肢与复古黑白圆体造型",
    "summary": "以圆形搭建躯干，将四肢画成完全没有肘膝关节、可任意弯折的软管。",
    "description": "脱胎于1930年代早期有声动画，角色配以大号白手套、饼状瞳孔与弹性十足的摇摆步态，充满欢快荒诞的爵士年代气息。非常适合复古游戏、怀旧徽章与MV视觉。",
    "promptText": "橡皮管卡通 Rubber Hose：脱胎于1930年代早期有声动画，角色配以大号白手套、饼状瞳孔与弹性十足的摇摆步态，充满欢快荒诞的爵士年代气息。非常适合复古游戏、怀旧徽章与MV视觉。",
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
    "id": "vs-styles-rotoscope",
    "group": "medium",
    "groupLabel": "画风",
    "label": "实拍转描 Rotoscope",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_anime",
    "subcatLabel": "B. 动漫与插画",
    "mutexGroup": "mutex-art-style",
    "tagline": "逐帧临摹真人影像的真实律动线稿",
    "summary": "在实拍影像上逐帧描摹轮廓，让手绘线条继承真人的真实重心与律动。",
    "description": "完整捕捉真实人体略带迟疑的惯性、衣料自然褶皱与非戏剧化的日常姿态，在真实感与绘画感之间营造出微妙的抽离诗意。适合写实文艺动画短片、纪录片插画及音乐实验映像。",
    "promptText": "实拍转描动画 Rotoscope：完整捕捉真实人体略带迟疑的惯性、衣料自然褶皱与非戏剧化的日常姿态，在真实感与绘画感之间营造出微妙的抽离诗意。适合写实文艺动画短片、纪录片插画及音乐实验映像。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/drawn-traditions/rotoscope.jpg",
        "caption": "实拍转描动画 Rotoscope 标准示例",
        "note": "逐帧临摹真人影像的真实律动线稿"
      },
      {
        "id": "merged-vs-styles-xerographic-line",
        "url": "/vs-assets/styles/drawn-traditions/xerographic-line.jpg",
        "caption": "静电复印线稿 Xerographic Line · 合并参考",
        "note": "直印铅笔原始笔触的粗糙颗粒感"
      }
    ]
  },
  {
    "id": "vs-styles-ink-wash",
    "group": "medium",
    "groupLabel": "画风",
    "label": "水墨晕染 Ink Wash",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_trad",
    "subcatLabel": "C. 传统绘画与笔墨",
    "mutexGroup": "mutex-art-style",
    "tagline": "焦浓重淡清墨阶构筑的留白意境",
    "summary": "仅靠单一墨色稀释出浓淡干湿层次，完全以黑白灰明度关系撑起整幅画。",
    "description": "剥离色彩干扰后，水与墨在宣纸或水彩纸上的自然渗透、飞白枯笔及大面积留白成为全部视觉语言。非常适合东方意境插画、武侠江湖概念、禅意包装视觉及抒情水墨动画。",
    "promptText": "水墨晕染 Ink Wash：剥离色彩干扰后，水与墨在宣纸或水彩纸上的自然渗透、飞白枯笔及大面积留白成为全部视觉语言。非常适合东方意境插画、武侠江湖概念、禅意包装视觉及抒情水墨动画。",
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
    "id": "vs-styles-gongbi-mineral",
    "group": "medium",
    "groupLabel": "画风",
    "label": "工笔重彩 Gongbi",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_trad",
    "subcatLabel": "C. 传统绘画与笔墨",
    "mutexGroup": "mutex-art-style",
    "tagline": "铁线描游丝勾勒、石青石绿朱砂矿彩与金箔肌理",
    "summary": "以传统中式工笔精细白描配厚重天然矿物岩彩与绢本肌理，呈现恢弘典雅的东方壁画质感",
    "description": "承袭唐宋工笔重彩与敦煌壁画岩彩体系：流畅挺拔的墨线精准勾勒衣袂器物，层层罩染石青、石绿、赭石、朱砂等矿物颜料，并保留天然绢帛与微闪金箔颗粒质感。",
    "promptText": "中式工笔重彩与敦煌岩彩画风（Gongbi & Mineral）：精细挺拔的传统墨线勾勒轮廓，层层罩染厚重天然矿物颜料（石青、石绿、朱砂、赭石）与细腻金箔肌理，保留复古绢本与壁画砂岩质感",
    "needsAsset": true,
    "demos": [
      {
        "id": "placeholder",
        "url": "/vs-assets/styles/painted/ink-wash.jpg",
        "caption": "中式工笔重彩与敦煌岩彩 Gongbi & Mineral · 待替换占位素材",
        "note": "新增词条临时占位，请在 /style-audit 中替换专属素材"
      }
    ]
  },
  {
    "id": "vs-styles-watercolour-bleed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "水彩晕染 Watercolor",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_trad",
    "subcatLabel": "C. 传统绘画与笔墨",
    "mutexGroup": "mutex-art-style",
    "tagline": "水色在湿纸上自由渗流留白高光",
    "summary": "将透明水彩滴入湿润纸面任其晕开渗色，仅靠留出画纸本白来表现高光。",
    "description": "水与颜料在纸纤维间自行交汇出难以复制的水渍水痕与通透边缘，层层叠染而不失清亮透明感。非常适合自然植物图鉴、城市水彩速写、治愈系诗意绘本以及文艺品牌包装设计。",
    "promptText": "水彩湿画晕染 Watercolour Bleed：水与颜料在纸纤维间自行交汇出难以复制的水渍水痕与通透边缘，层层叠染而不失清亮透明感。非常适合自然植物图鉴、城市水彩速写、治愈系诗意绘本以及文艺品牌包装设计。",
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
    "id": "vs-styles-gouache-flat",
    "group": "medium",
    "groupLabel": "画风",
    "label": "不透明水粉 Gouache",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_trad",
    "subcatLabel": "C. 传统绘画与笔墨",
    "mutexGroup": "mutex-art-style",
    "tagline": "哑光浓彩层层覆盖的质朴绘本感",
    "summary": "使用不透明水粉颜料大面积平铺色块，且允许用浅色直接覆盖深色底。",
    "description": "既有饱满厚实的哑光粉质感，又比油画更清爽干练，笔触边缘柔和而微带干湿边界变化。非常适合儿童绘本插画、复古旅行招贴海报、风景写生速涂以及温暖柔和的生活向商业图。",
    "promptText": "水粉不透明平涂 Gouache Flat：既有饱满厚实的哑光粉质感，又比油画更清爽干练，笔触边缘柔和而微带干湿边界变化。非常适合儿童绘本插画、复古旅行招贴海报、风景写生速涂以及温暖柔和的生活向商业图。",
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
    "id": "vs-styles-oil-impasto",
    "group": "medium",
    "groupLabel": "画风",
    "label": "油画厚涂 Oil Impasto",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_trad",
    "subcatLabel": "C. 传统绘画与笔墨",
    "mutexGroup": "mutex-art-style",
    "tagline": "堆叠出真实凸起阴影的刀笔油彩",
    "summary": "浓稠油画颜料厚重堆砌在画布上，立体笔触在光下会投出真实阴影。",
    "description": "颜料堆叠出的物理起伏不仅直接记录了作画时的力道、节奏与方向，也让色彩呈现出强烈的雕塑触感与浓郁油润光泽。非常适合表现主义肖像、经典油画风概念图与艺术感海报。",
    "promptText": "油画厚涂肌理 Oil Impasto：颜料堆叠出的物理起伏不仅直接记录了作画时的力道、节奏与方向，也让色彩呈现出强烈的雕塑触感与浓郁油润光泽。非常适合表现主义肖像、经典油画风概念图与艺术感海报。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/painted/oil-impasto.jpg",
        "caption": "油画厚涂肌理 Oil Impasto 标准示例",
        "note": "堆叠出真实凸起阴影的刀笔油彩"
      },
      {
        "id": "merged-vs-akrill",
        "url": "/vs-assets/viral-looks/akrill.jpg",
        "caption": "高饱和厚涂丙烯 Akrill · 合并参考",
        "note": "浓烈笔触隆起质感撑起鲜活情绪张力"
      },
      {
        "id": "merged-vs-canvas",
        "url": "/vs-assets/viral-looks/canvas.jpg",
        "caption": "画布油画肌理 Canvas · 合并参考",
        "note": "清晰可见的亚麻布纹与堆叠油彩触感"
      },
      {
        "id": "merged-vs-agamemnon",
        "url": "/vs-assets/viral-looks/agamemnon.jpg",
        "caption": "暖调写实油画 Agamemnon · 合并参考",
        "note": "古典油画笔触为日常居室镀上史诗光泽"
      }
    ]
  },
  {
    "id": "vs-styles-soft-pastel",
    "group": "medium",
    "groupLabel": "画风",
    "label": "粉彩 / 彩铅 Soft Pastel",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_trad",
    "subcatLabel": "C. 传统绘画与笔墨",
    "mutexGroup": "mutex-art-style",
    "tagline": "粉质颜料轻扫纸纹的柔雾触感",
    "summary": "用干性粉彩棒在粗纹纸上轻擦，粉粒留于纸齿间，形成柔雾般质感。",
    "description": "干燥粉尘浮于粗糙纸面，轻轻揉擦就能做出如空气般轻盈柔滑的过渡，暗部透出底纸肌理而不死黑。非常适合人物肖像写生、温柔梦幻风景、艺术画册以及轻盈治愈的绘本插图。",
    "promptText": "干粉彩绘 Soft Pastel：干燥粉尘浮于粗糙纸面，轻轻揉擦就能做出如空气般轻盈柔滑的过渡，暗部透出底纸肌理而不死黑。非常适合人物肖像写生、温柔梦幻风景、艺术画册以及轻盈治愈的绘本插图。",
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
    "id": "vs-styles-scratchboard",
    "group": "medium",
    "groupLabel": "画风",
    "label": "版画 / 刮画 Printmaking",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_trad",
    "subcatLabel": "C. 传统绘画与笔墨",
    "mutexGroup": "mutex-art-style",
    "tagline": "黑底上刮刻白线的反向雕刻质感",
    "summary": "从全黑涂层的画板表面用刻刀刮出细密白线，以减法方式塑造光影造型。",
    "description": "颠覆常规白纸画黑线的习惯，画面犹如深邃夜幕中逐渐浮现出银白色光芒，密排刻线极具传统木刻版画的锐利与庄重感。适合神秘学书籍插图、复古精酿酒标与暗黑寓言故事画。",
    "promptText": "刮画版画风 Scratchboard：颠覆常规白纸画黑线的习惯，画面犹如深邃夜幕中逐渐浮现出银白色光芒，密排刻线极具传统木刻版画的锐利与庄重感。适合神秘学书籍插图、复古精酿酒标与暗黑寓言故事画。",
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
    "id": "ec-stop-motion",
    "group": "medium",
    "groupLabel": "画风",
    "label": "黏土定格 Claymation",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_craft",
    "subcatLabel": "D. 定格与手作工艺",
    "mutexGroup": "mutex-art-style",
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
      },
      {
        "id": "merged-vs-stop-motion",
        "url": "/vs-assets/time-and-motion/stop-motion.mp4",
        "caption": "定格动画 Stop Motion · 合并参考",
        "note": "逐格摆拍赋予想象中触手可及的材质魂"
      },
      {
        "id": "merged-vs-styles-claymation",
        "url": "/vs-assets/styles/made-by-hand/claymation.jpg",
        "caption": "黏土定格动画 Claymation · 合并参考",
        "note": "指印清晰可见的手捏黏土定格风"
      }
    ]
  },
  {
    "id": "vs-styles-needle-felt",
    "group": "medium",
    "groupLabel": "画风",
    "label": "羊毛毡 Needle Felt",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_craft",
    "subcatLabel": "D. 定格与手作工艺",
    "mutexGroup": "mutex-art-style",
    "tagline": "蓬松绒毛包裹的软糯吸光手工体",
    "summary": "用戳针将散乱羊毛反复戳刺塑形，形成蓬松柔软且自带毛躁边缘的表面。",
    "description": "纤维会充分吸收光线而不产生锐利高光，整件作品散发出温暖松软的织物触感与笨拙可爱的手工呼吸感。极适用于治愈系定格动画、冬日主题海报、童书插图与萌宠IP形象。",
    "promptText": "羊毛毡戳绣 Needle Felt：纤维会充分吸收光线而不产生锐利高光，整件作品散发出温暖松软的织物触感与笨拙可爱的手工呼吸感。极适用于治愈系定格动画、冬日主题海报、童书插图与萌宠IP形象。",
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
    "id": "vs-styles-paper-craft",
    "group": "medium",
    "groupLabel": "画风",
    "label": "立体纸艺 / 剪纸 Paper Craft",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_craft",
    "subcatLabel": "D. 定格与手作工艺",
    "mutexGroup": "mutex-art-style",
    "tagline": "多面折痕构筑的立体卡纸雕塑风",
    "summary": "用平整卡纸切割、折弯并粘合成三维造型，以无数平面切面逼近曲面。",
    "description": "纸张物理特性决定了每处弧度都化作锐利的折痕与棱角，配合纸纤维颗粒与清晰的边缘投影，显得精巧立体又富有建筑美感。适合橱窗展示设计、立体书概念、品牌节日视觉。",
    "promptText": "立体纸艺折叠 Paper Craft：纸张物理特性决定了每处弧度都化作锐利的折痕与棱角，配合纸纤维颗粒与清晰的边缘投影，显得精巧立体又富有建筑美感。适合橱窗展示设计、立体书概念、品牌节日视觉。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/made-by-hand/paper-craft.jpg",
        "caption": "立体纸艺折叠 Paper Craft 标准示例",
        "note": "多面折痕构筑的立体卡纸雕塑风"
      },
      {
        "id": "merged-vs-origami",
        "url": "/vs-assets/viral-looks/origami.jpg",
        "caption": "折纸立体世界 Origami · 合并参考",
        "note": "清晰折痕与硬朗平面拼叠出的脆弱天地"
      },
      {
        "id": "merged-vs-styles-papercraft-render",
        "url": "/vs-assets/styles/rendered-in-3d/papercraft-render.jpg",
        "caption": "三维折纸渲染 Papercraft Render · 合并参考",
        "note": "硬朗纸面折痕构建的低模折纸质感"
      }
    ]
  },
  {
    "id": "vs-styles-shadow-silhouette",
    "group": "medium",
    "groupLabel": "画风",
    "label": "皮影剪影 Shadow Puppet",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_craft",
    "subcatLabel": "D. 定格与手作工艺",
    "mutexGroup": "mutex-art-style",
    "tagline": "背光透射下仅凭轮廓叙事的剪影戏",
    "summary": "用带关节的黑纸片在幕布后背光表演，画面完全靠外轮廓剪影传递一切。",
    "description": "舍弃内部五官与色彩细节后，所有肢体语言、道具轮廓与层叠镂空雕花都变得无比凝练而富于象征性。极适用于民间神话传说、悬疑氛围片头、诗意绘本及舞台艺术视觉。",
    "promptText": "皮影剪影动画 Shadow Silhouette：舍弃内部五官与色彩细节后，所有肢体语言、道具轮廓与层叠镂空雕花都变得无比凝练而富于象征性。极适用于民间神话传说、悬疑氛围片头、诗意绘本及舞台艺术视觉。",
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
    "id": "vs-styles-brick-built",
    "group": "medium",
    "groupLabel": "画风",
    "label": "积木拼搭 Brick Built",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_craft",
    "subcatLabel": "D. 定格与手作工艺",
    "mutexGroup": "mutex-art-style",
    "tagline": "颗粒凸点咬合而成的方块积木世界",
    "summary": "完全由标准化塑料积木颗粒拼搭成型，表面带着标志性的凸点与接缝。",
    "description": "受限于固定规格的积木零件，任何曲线与曲面都被拆解为精巧的阶梯状咬合，同时反射出塑料特有的微亮光泽。适合乐高风动画短片、潮玩建筑模型、趣味广告及游戏场景概念。",
    "promptText": "塑料积木拼搭 Brick Built：受限于固定规格的积木零件，任何曲线与曲面都被拆解为精巧的阶梯状咬合，同时反射出塑料特有的微亮光泽。适合乐高风动画短片、潮玩建筑模型、趣味广告及游戏场景概念。",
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
    "id": "vs-video-game",
    "group": "medium",
    "groupLabel": "画风",
    "label": "次世代写实 3D (UE5)",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_3d",
    "subcatLabel": "E. 三维与数字视觉",
    "mutexGroup": "mutex-art-style",
    "tagline": "实时引擎光影与交互式机位质感",
    "summary": "画面呈现出实时游戏引擎渲染的质感而非实拍光学影像。",
    "description": "机械般顺滑的第三人称越肩跟拍、略显工整的材质反射与实时全局光照，让观者一眼读出“虚拟交互空间”的基因。这种数字原生质感正成为 Z 世代叙事的新语言。",
    "promptText": "次世代引擎渲染 UE5 / Game Engine：机械般顺滑的第三人称越肩跟拍、略显工整的材质反射与实时全局光照，让观者一眼读出“虚拟交互空间”的基因。这种数字原生质感正成为 Z 世代叙事的新语言。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/video-game.jpg",
        "caption": "电子游戏渲染 Video Game 标准示例",
        "note": "实时引擎光影与交互式机位质感"
      },
      {
        "id": "merged-vs-3d-render",
        "url": "/vs-assets/viral-looks/3d-render.jpg",
        "caption": "三维 CG 渲染 3d Render · 合并参考",
        "note": "过分洁净的完美材质彰显数字原生感"
      }
    ]
  },
  {
    "id": "vs-styles-stylised-pbr",
    "group": "medium",
    "groupLabel": "画风",
    "label": "风格化 PBR (Pixar)",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_3d",
    "subcatLabel": "E. 三维与数字视觉",
    "mutexGroup": "mutex-art-style",
    "tagline": "真实物理光影加持下的夸张卡通造型",
    "summary": "在夸张卡通的几何造型上套用物理材质，呈现现代院线动画质感。",
    "description": "金属的粗糙度、布料的细织纹与皮肤次表面散射完全遵循物理光学规律，却包裹着充满想象力的卡通大眼与圆润体块，实现“荒诞造型配真实触感”的顶级商业院线动画水准。",
    "promptText": "风格化 PBR 渲染 Stylised PBR：金属的粗糙度、布料的细织纹与皮肤次表面散射完全遵循物理光学规律，却包裹着充满想象力的卡通大眼与圆润体块，实现“荒诞造型配真实触感”的顶级商业院线动画水准。",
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
    "id": "vs-styles-toon-shaded",
    "group": "medium",
    "groupLabel": "画风",
    "label": "三渲二卡通 Toon 3D",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_3d",
    "subcatLabel": "E. 三维与数字视觉",
    "mutexGroup": "mutex-art-style",
    "tagline": "三维模型量化为扁平色带的动画感",
    "summary": "将三维光照切分为两三层锐利平涂色块，模拟二维手绘动画感。",
    "description": "结合三维运镜的绝对空间自由度与二维赛璐璐的清爽平面感，常辅以自适应屏幕粗细的轮廓描边。广泛用于现代日式二次元游戏、剧场版动画及动态广告。",
    "promptText": "三渲二卡通渲染 Toon Shaded：结合三维运镜的绝对空间自由度与二维赛璐璐的清爽平面感，常辅以自适应屏幕粗细的轮廓描边。广泛用于现代日式二次元游戏、剧场版动画及动态广告。",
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
    "id": "vs-styles-clay-render",
    "group": "medium",
    "groupLabel": "画风",
    "label": "三维白模 Clay Render",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_3d",
    "subcatLabel": "E. 三维与数字视觉",
    "mutexGroup": "mutex-art-style",
    "tagline": "剥离贴图只留素白形体与光影",
    "summary": "为全部模型赋予素白哑光材质，剔除色彩纹理以纯粹审视结构受光。",
    "description": "干净温和的漫反射石膏质感让每一处曲面起伏、倒角精度、缝隙闭塞阴影与体块穿插都无所遁形。是3D建模师作品集展示、雕塑造型推敲以及极简高端产品预览的标准视觉语言。",
    "promptText": "三维白模渲染 Clay Render：干净温和的漫反射石膏质感让每一处曲面起伏、倒角精度、缝隙闭塞阴影与体块穿插都无所遁形。是3D建模师作品集展示、雕塑造型推敲以及极简高端产品预览的标准视觉语言。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/rendered-in-3d/clay-render.jpg",
        "caption": "三维白模渲染 Clay Render 标准示例",
        "note": "剥离贴图只留素白形体与光影"
      },
      {
        "id": "merged-vs-marble",
        "url": "/vs-assets/viral-looks/marble.jpg",
        "caption": "白大理石雕塑 Marble · 合并参考",
        "note": "血肉定格为温润冷峻的卡拉拉白石"
      }
    ]
  },
  {
    "id": "ec-pixel-art",
    "group": "medium",
    "groupLabel": "画风",
    "label": "像素艺术 Pixel Art",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_3d",
    "subcatLabel": "E. 三维与数字视觉",
    "mutexGroup": "mutex-art-style",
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
    "id": "vs-styles-voxel",
    "group": "medium",
    "groupLabel": "画风",
    "label": "三维体素 Voxel",
    "tier": "basic",
    "dimensions": [
      "artStyle"
    ],
    "vsSubcat": "style_3d",
    "subcatLabel": "E. 三维与数字视觉",
    "mutexGroup": "mutex-art-style",
    "tagline": "规整等大立方体堆砌的立体像素风",
    "summary": "用等大立方体在三维网格堆砌万物，将平滑曲面转为立体像素。",
    "description": "既是二维像素画在三维空间的自然延伸，又具备真实的光线追踪阴影与环境光遮蔽，在极简积木秩序感中焕发出迷人的童趣。常用于沙盒游戏美术、建筑小品展示及科技潮流海报。",
    "promptText": "三维体素方块 Voxel：既是二维像素画在三维空间的自然延伸，又具备真实的光线追踪阴影与环境光遮蔽，在极简积木秩序感中焕发出迷人的童趣。常用于沙盒游戏美术、建筑小品展示及科技潮流海报。",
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
    "id": "ec-slow-motion",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "升格慢动作 Slow Motion",
    "dimensions": [
      "lighting"
    ],
    "tagline": "高帧率放慢时间流速，放大发丝、水滴与微表情的诗意张力",
    "summary": "高帧率放慢时间流速，放大发丝、水滴与微表情的诗意张力",
    "description": "高帧率放慢时间流速，放大发丝、水滴与微表情的诗意张力",
    "promptText": "升格慢动作 Slow Motion：高帧率放慢时间流速，放大发丝、水滴与微表情的诗意张力",
    "motionOnly": true,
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
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "ec-undercranking",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "降格快动作 Undercranking",
    "dimensions": [
      "lighting"
    ],
    "tagline": "低于标准帧率拍摄加快运动节奏，营造亢奋、滑稽或躁动感",
    "summary": "低于标准帧率拍摄加快运动节奏，营造亢奋、滑稽或躁动感",
    "description": "低于标准帧率拍摄加快运动节奏，营造亢奋、滑稽或躁动感",
    "promptText": "降格快动作 Undercranking：低于标准帧率拍摄加快运动节奏，营造亢奋、滑稽或躁动感",
    "motionOnly": true,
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
      },
      {
        "id": "merged-vs-fast-motion",
        "url": "/vs-assets/time-and-motion/fast-motion.mp4",
        "caption": "快动作升速 Fast Motion · 合并参考",
        "note": "保持连贯却加倍疯跑的滑稽或忙乱"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "ec-speed-ramping",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "变速升降格 Speed Ramping",
    "dimensions": [
      "lighting"
    ],
    "tagline": "同一镜头内疾速快放与骤然慢动作平滑切换，节奏张力爆棚",
    "summary": "同一镜头内疾速快放与骤然慢动作平滑切换，节奏张力爆棚",
    "description": "同一镜头内疾速快放与骤然慢动作平滑切换，节奏张力爆棚",
    "promptText": "变速升降格 Speed Ramping：同一镜头内疾速快放与骤然慢动作平滑切换，节奏张力爆棚",
    "motionOnly": true,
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
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "ec-motion-blur",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "慢门动态模糊 Motion Blur",
    "dimensions": [
      "lighting"
    ],
    "tagline": "拉长曝光保留大幅运动拖影，强化速度疾驰或恍惚迷离情绪",
    "summary": "拉长曝光保留大幅运动拖影，强化速度疾驰或恍惚迷离情绪",
    "description": "拉长曝光保留大幅运动拖影，强化速度疾驰或恍惚迷离情绪",
    "promptText": "慢门动态模糊 Motion Blur：拉长曝光保留大幅运动拖影，强化速度疾驰或恍惚迷离情绪",
    "motionOnly": true,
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
      },
      {
        "id": "merged-vs-low-shutter",
        "url": "/vs-assets/time-and-motion/low-shutter.mp4",
        "caption": "低速快门拖影 Low Shutter · 合并参考",
        "note": "慢门拖出灵魂出窍般的迷离光轨"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "ec-step-printing",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "抽帧阶梯拖影 Step-Printing",
    "dimensions": [
      "lighting"
    ],
    "tagline": "低帧率慢门叠印制造断续跳跃残影，浓郁王家卫式复古浪漫",
    "summary": "低帧率慢门叠印制造断续跳跃残影，浓郁王家卫式复古浪漫",
    "description": "低帧率慢门叠印制造断续跳跃残影，浓郁王家卫式复古浪漫",
    "promptText": "抽帧阶梯拖影 Step-Printing：低帧率慢门叠印制造断续跳跃残影，浓郁王家卫式复古浪漫",
    "motionOnly": true,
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
      },
      {
        "id": "merged-vs-step-printing",
        "url": "/vs-assets/time-and-motion/step-printing.mp4",
        "caption": "抽帧拖影 Step Printing · 合并参考",
        "note": "跳帧与慢门拖尾交织的香港文艺魂"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "ec-stutter",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "频闪抽帧跳顿 Stutter",
    "dimensions": [
      "lighting"
    ],
    "tagline": "刻意抽帧造成机械顿挫与闪烁节拍，极具先锋 MV 爆发力",
    "summary": "刻意抽帧造成机械顿挫与闪烁节拍，极具先锋 MV 爆发力",
    "description": "刻意抽帧造成机械顿挫与闪烁节拍，极具先锋 MV 爆发力",
    "promptText": "频闪抽帧跳顿 Stutter：刻意抽帧造成机械顿挫与闪烁节拍，极具先锋 MV 爆发力",
    "motionOnly": true,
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
      },
      {
        "id": "merged-vs-stutter",
        "url": "/vs-assets/time-and-motion/stutter.mp4",
        "caption": "跳帧顿挫 Stutter · 合并参考",
        "note": "抽掉丝滑感强行把运动切成脉冲节拍"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "ec-freeze-frame",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "定格静止帧 Freeze Frame",
    "dimensions": [
      "lighting"
    ],
    "tagline": "将动态叙事骤然凝固在单一决定性瞬间，强调冲击与余韵",
    "summary": "将动态叙事骤然凝固在单一决定性瞬间，强调冲击与余韵",
    "description": "将动态叙事骤然凝固在单一决定性瞬间，强调冲击与余韵",
    "promptText": "定格静止帧 Freeze Frame：将动态叙事骤然凝固在单一决定性瞬间，强调冲击与余韵",
    "motionOnly": true,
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
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-cinemagraph",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "局部动态静照 Cinemagraph",
    "dimensions": [
      "lighting"
    ],
    "tagline": "凝固时空里唯一还在呼吸的微动细节",
    "summary": "画面其余部分完全静止如照片，唯有一处元素持续微动。",
    "description": "喧嚣的咖啡馆里所有人定格成雕塑，唯有杯口热气仍在袅袅升腾，或女子裙摆随微风轻颤。动与静的极致反差制造出催眠般的凝视魔力，特别适合高级时尚大片与视觉海报。",
    "promptText": "局部动态静照 Cinemagraph：喧嚣的咖啡馆里所有人定格成雕塑，唯有杯口热气仍在袅袅升腾，或女子裙摆随微风轻颤。动与静的极致反差制造出催眠般的凝视魔力，特别适合高级时尚大片与视觉海报。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/cinemagraph.jpg",
        "caption": "局部动态静照 Cinemagraph 标准示例",
        "note": "凝固时空里唯一还在呼吸的微动细节"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-frozen-in-motion",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "动态凝固 Frozen In Motion",
    "dimensions": [
      "lighting"
    ],
    "tagline": "时间冻住万物唯有一人独行其间",
    "summary": "全场景在剧烈动作瞬间定格凝固，唯独一处仍在继续活动。",
    "description": "飞溅的酒水凝成半空水晶，喧嚣的人群定格在挥手瞬间，唯独主角独自穿行其间或缓缓眨眼。仿佛时间被按下局部暂停键，把“众醉独醒”的孤独或神力奇观化到了极致。",
    "promptText": "动态凝固 Frozen In Motion：飞溅的酒水凝成半空水晶，喧嚣的人群定格在挥手瞬间，唯独主角独自穿行其间或缓缓眨眼。仿佛时间被按下局部暂停键，把“众醉独醒”的孤独或神力奇观化到了极致。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/time-and-motion/frozen-in-motion.mp4",
        "caption": "动态凝固 Frozen In Motion 标准示例",
        "note": "时间冻住万物唯有一人独行其间"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-time-lapse",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "延时摄影 Time Lapse",
    "dimensions": [
      "lighting"
    ],
    "tagline": "折叠数小时时光让万物疯长演进",
    "summary": "以固定间隔长时采样压缩，将肉眼难察的缓慢变化化作飞奔动态。",
    "description": "几小时的云卷云舒、花蕾绽放或工地拔地而起被压缩进短短十秒。延时摄影赋予人类超越生物时间尺度的双眼，让我们得以亲眼目睹日夜交替、城市呼吸的宏伟律动。",
    "promptText": "延时摄影 Time Lapse：几小时的云卷云舒、花蕾绽放或工地拔地而起被压缩进短短十秒。延时摄影赋予人类超越生物时间尺度的双眼，让我们得以亲眼目睹日夜交替、城市呼吸的宏伟律动。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/time-and-motion/time-lapse.mp4",
        "caption": "延时摄影 Time Lapse 标准示例",
        "note": "折叠数小时时光让万物疯长演进"
      },
      {
        "id": "merged-vs-timelapse-human",
        "url": "/vs-assets/time-and-motion/timelapse-human.mp4",
        "caption": "人群流光延时 Timelapse Human · 合并参考",
        "note": "个体消融为城市血管里流动的虚影"
      },
      {
        "id": "merged-vs-timelapse-landscape",
        "url": "/vs-assets/time-and-motion/timelapse-landscape.mp4",
        "caption": "风光流云延时 Timelapse Landscape · 合并参考",
        "note": "苍穹狂飙与大地永恒不动的史诗对话"
      },
      {
        "id": "merged-vs-timelapse-glam",
        "url": "/vs-assets/time-and-motion/timelapse-glam.mp4",
        "caption": "静中动延时人像 Timelapse Glam · 合并参考",
        "note": "乱世飞逝人潮中独自笃定静止的主角"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-reverse-motion",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "倒放运动 Reverse Motion",
    "dimensions": [
      "lighting"
    ],
    "tagline": "违背因果律让碎片重归完整的魔幻时间",
    "summary": "全片时间逆向倒流，令结果先于原因出现并还原物理破损。",
    "description": "泼出的水倒飞回玻璃杯，碎裂的瓷器自行拼合，浓烟乖乖退回火苗。粗暴逆转不可逆的热力学时间箭头，不仅充满如梦似幻的魔术感，也常用于隐喻悔恨、回溯或宿命重启。",
    "promptText": "倒放运动 Reverse Motion：泼出的水倒飞回玻璃杯，碎裂的瓷器自行拼合，浓烟乖乖退回火苗。粗暴逆转不可逆的热力学时间箭头，不仅充满如梦似幻的魔术感，也常用于隐喻悔恨、回溯或宿命重启。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/time-and-motion/reverse-motion.mp4",
        "caption": "倒放运动 Reverse Motion 标准示例",
        "note": "违背因果律让碎片重归完整的魔幻时间"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "ec-boomerang",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "往复循环 Boomerang",
    "dimensions": [
      "lighting"
    ],
    "tagline": "正放与倒放无缝往复循环，制造轻松魔性的视觉节拍感",
    "summary": "正放与倒放无缝往复循环，制造轻松魔性的视觉节拍感",
    "description": "正放与倒放无缝往复循环，制造轻松魔性的视觉节拍感",
    "promptText": "往复循环 Boomerang：正放与倒放无缝往复循环，制造轻松魔性的视觉节拍感",
    "motionOnly": true,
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
      },
      {
        "id": "merged-vs-boomerang",
        "url": "/vs-assets/time-and-motion/boomerang.mp4",
        "caption": "往复回旋 Boomerang · 合并参考",
        "note": "正放倒放循环抖出魔性动感节拍"
      },
      {
        "id": "merged-vs-infinite-loop",
        "url": "/vs-assets/time-and-motion/infinite-loop.mp4",
        "caption": "无缝无限循环 Infinite Loop · 合并参考",
        "note": "首尾完美咬合构建永无尽头的时空"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-rain",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "雨幕氛围 Rain",
    "dimensions": [
      "lighting"
    ],
    "tagline": "反光地面与拉丝雨线制造情绪浓度",
    "summary": "密织雨丝与湿润反光。",
    "description": "雨景在逆光下化作闪亮银丝，搭配湿漉街道倒影，天然倍增忧郁、浪漫与动作戏张力。",
    "promptText": "雨幕氛围 Rain：雨景在逆光下化作闪亮银丝，搭配湿漉街道倒影，天然倍增忧郁、浪漫与动作戏张力。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/atmosphere/rain.jpg",
        "caption": "雨幕氛围 Rain 标准示例",
        "note": "反光地面与拉丝雨线制造情绪浓度"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-snow",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "漫天飞雪 Snow",
    "dimensions": [
      "lighting"
    ],
    "tagline": "洁白颗粒静谧落下的纯净空间感",
    "summary": "飘雪柔化环境反差与声音感。",
    "description": "飞雪不仅提供强烈的季节与寒冷符号，更在深色背景与夜灯下化作梦幻飘动的光斑。",
    "promptText": "漫天飞雪 Snow：飞雪不仅提供强烈的季节与寒冷符号，更在深色背景与夜灯下化作梦幻飘动的光斑。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/atmosphere/snow.jpg",
        "caption": "漫天飞雪 Snow 标准示例",
        "note": "洁白颗粒静谧落下的纯净空间感"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-smoke",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "浓烟 Smoke",
    "dimensions": [
      "lighting"
    ],
    "tagline": "厚重翻滚介质强化戏剧光束与危机",
    "summary": "有清晰形态与流动纹理的烟雾。",
    "description": "烟雾赋予光柱清晰轮廓，并在战场、废墟与舞台中瞬间拉升紧张感与史诗体量。",
    "promptText": "浓烟 Smoke：烟雾赋予光柱清晰轮廓，并在战场、废墟与舞台中瞬间拉升紧张感与史诗体量。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/atmosphere/smoke.jpg",
        "caption": "浓烟 Smoke 标准示例",
        "note": "厚重翻滚介质强化戏剧光束与危机"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-steam",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "蒸汽 Steam",
    "dimensions": [
      "lighting"
    ],
    "tagline": "热气升腾的市井烟火与私密感",
    "summary": "温润向上扩散的半透明白汽。",
    "description": "厨房、澡堂与街头夜宵的蒸汽让画面瞬间拥有温度、嗅觉与令人安心的生活烟火气。",
    "promptText": "蒸汽 Steam：厨房、澡堂与街头夜宵的蒸汽让画面瞬间拥有温度、嗅觉与令人安心的生活烟火气。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/atmosphere/steam.jpg",
        "caption": "蒸汽 Steam 标准示例",
        "note": "热气升腾的市井烟火与私密感"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-sparks",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "飞溅火星 Sparks",
    "dimensions": [
      "lighting"
    ],
    "tagline": "灼热耀眼的动态亮线点燃视觉高潮",
    "summary": "高速划过暗场的橙红光点。",
    "description": "火星在黑背景中划出高对比动感弧线，广泛应用于锻造、篝火、动作爆炸与情绪爆发场景。",
    "promptText": "飞溅火星 Sparks：火星在黑背景中划出高对比动感弧线，广泛应用于锻造、篝火、动作爆炸与情绪爆发场景。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/atmosphere/sparks.jpg",
        "caption": "飞溅火星 Sparks 标准示例",
        "note": "灼热耀眼的动态亮线点燃视觉高潮"
      },
      {
        "id": "merged-vs-particles",
        "url": "/vs-assets/in-camera-effects/particles.jpg",
        "caption": "漂浮粒子 Particles · 合并参考",
        "note": "空气中浮尘光点赋予空间呼吸质感"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-dust-storm",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "沙尘暴 Dust Storm",
    "dimensions": [
      "lighting"
    ],
    "tagline": "沙尘吞没远景的单一色调空间",
    "summary": "狂风卷起漫天沙尘并彻底抹去远景层次。",
    "description": "沙尘暴先吞噬远景，再逐步逼近中景，把原本丰富的环境压缩成单一而浑浊的色调。创作者常借此制造孤立无援、荒凉失序的末日质感。",
    "promptText": "沙尘暴 Dust Storm：沙尘暴先吞噬远景，再逐步逼近中景，把原本丰富的环境压缩成单一而浑浊的色调。创作者常借此制造孤立无援、荒凉失序的末日质感。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/atmosphere/dust-storm.jpg",
        "caption": "沙尘暴 Dust Storm 标准示例",
        "note": "沙尘吞没远景的单一色调空间"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-underwater",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "水下视效 Underwater",
    "dimensions": [
      "lighting"
    ],
    "tagline": "水阻拉慢动作并折射出光柱",
    "summary": "镜头潜入水下，光线成束且肢体动作变缓。",
    "description": "水下的阻力会彻底改变肢体运动节奏，抬手或转身都显得绵长而费力。穿透水面的丁达尔光束与悬浮微粒，则能营造出抽离现实的静谧氛围。",
    "promptText": "水下视效 Underwater：水下的阻力会彻底改变肢体运动节奏，抬手或转身都显得绵长而费力。穿透水面的丁达尔光束与悬浮微粒，则能营造出抽离现实的静谧氛围。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/atmosphere/underwater.jpg",
        "caption": "水下视效 Underwater 标准示例",
        "note": "水阻拉慢动作并折射出光柱"
      },
      {
        "id": "merged-vs-ocean",
        "url": "/vs-assets/atmosphere/ocean.jpg",
        "caption": "海洋氛围 Ocean · 合并参考",
        "note": "沉重水流填满银幕的压迫感"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-bubbles",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "浮光气泡 Bubbles",
    "dimensions": [
      "lighting"
    ],
    "tagline": "轻盈肥皂泡飘过镜头折射出梦幻虹彩",
    "summary": "晶莹的气泡在画框中悠然飘浮并折射出迷离光斑。",
    "description": "半透明的肥皂泡随气流缓缓游走，在逆光下化作一颗颗会呼吸的小型球面透镜，将周遭光线弯折出绚丽虹彩。无论是用于儿童梦境还是迷幻 MV，都能瞬间柔化画面的现实棱角。",
    "promptText": "浮光气泡 Bubbles：半透明的肥皂泡随气流缓缓游走，在逆光下化作一颗颗会呼吸的小型球面透镜，将周遭光线弯折出绚丽虹彩。无论是用于儿童梦境还是迷幻 MV，都能瞬间柔化画面的现实棱角。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/bubbles.jpg",
        "caption": "浮光气泡 Bubbles 标准示例",
        "note": "轻盈肥皂泡飘过镜头折射出梦幻虹彩"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "ec-echo-printing",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "多重残影 Echo Printing",
    "dimensions": [
      "lighting"
    ],
    "tagline": "连续动作帧叠加出半透明拖尾残影，呈现迷幻时间流动轨迹",
    "summary": "连续动作帧叠加出半透明拖尾残影，呈现迷幻时间流动轨迹",
    "description": "连续动作帧叠加出半透明拖尾残影，呈现迷幻时间流动轨迹",
    "promptText": "多重残影 Echo Printing：连续动作帧叠加出半透明拖尾残影，呈现迷幻时间流动轨迹",
    "motionOnly": true,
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
      },
      {
        "id": "merged-vs-echo-print",
        "url": "/vs-assets/in-camera-effects/echo-print.jpg",
        "caption": "回声叠影 Echo Print · 合并参考",
        "note": "运动轨迹拖出层层渐淡的残影余韵"
      },
      {
        "id": "merged-vs-zoetrope",
        "url": "/vs-assets/in-camera-effects/zoetrope.jpg",
        "caption": "西洋镜频闪 Zoetrope · 合并参考",
        "note": "定格残影沿圆环串联成魔幻连环动"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "ec-slit-scan",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "狭缝扫描时间 Slit-Scan",
    "dimensions": [
      "lighting"
    ],
    "tagline": "逐行错位采集时间帧，将空间扭曲成流动的超现实光带切片",
    "summary": "逐行错位采集时间帧，将空间扭曲成流动的超现实光带切片",
    "description": "逐行错位采集时间帧，将空间扭曲成流动的超现实光带切片",
    "promptText": "狭缝扫描时间 Slit-Scan：逐行错位采集时间帧，将空间扭曲成流动的超现实光带切片",
    "motionOnly": true,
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
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-kaleidoscope",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "万花筒镜像 Kaleidoscope",
    "dimensions": [
      "lighting"
    ],
    "tagline": "多维对称反射拆解现实为几何图腾",
    "summary": "画面围绕中心多轴镜像复制，化作繁复绚丽的对称几何图纹。",
    "description": "现实中的人影与舞姿被棱镜折射成放射状的无尽对称图腾，人物主体渐渐隐去，取而代之的是纯然的节奏与色块狂欢。常见于迷幻梦境、催眠转场与高能视觉秀。",
    "promptText": "万花筒镜像 Kaleidoscope：现实中的人影与舞姿被棱镜折射成放射状的无尽对称图腾，人物主体渐渐隐去，取而代之的是纯然的节奏与色块狂欢。常见于迷幻梦境、催眠转场与高能视觉秀。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/kaleidoscope.jpg",
        "caption": "万花筒镜像 Kaleidoscope 标准示例",
        "note": "多维对称反射拆解现实为几何图腾"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-feedback",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "无限画中画反馈 Feedback",
    "dimensions": [
      "lighting"
    ],
    "tagline": "屏幕套屏幕无限向深处坍缩的递归",
    "summary": "画面中的屏幕实时显示当前场景本身，形成层层套嵌的无限回环。",
    "description": "将摄影机对准正在直播其自身画面的显示器，客厅套着客厅、人影套着人影，一路向虚空深处无限递归缩进。这种德罗斯特效应天生带着无限循环的哲学眩晕感。",
    "promptText": "无限画中画反馈 Feedback：将摄影机对准正在直播其自身画面的显示器，客厅套着客厅、人影套着人影，一路向虚空深处无限递归缩进。这种德罗斯特效应天生带着无限循环的哲学眩晕感。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/feedback.jpg",
        "caption": "无限画中画反馈 Feedback 标准示例",
        "note": "屏幕套屏幕无限向深处坍缩的递归"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-datamosh",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "数据失真 Datamosh",
    "dimensions": [
      "lighting"
    ],
    "tagline": "编码崩溃后像素流淌融化的故障艺术",
    "summary": "人为破坏视频压缩帧结构，令前后画面的像素相互涂抹粘连。",
    "description": "删除关键帧后，上一镜头的人物纹理被强行“刷”到下一镜头的运动轨迹上，画面仿佛电子液化般流淌坍缩。这种数字故障美学极具冲击力，常用于赛博失控、意识入侵或先锋 MV。",
    "promptText": "数据失真 Datamosh：删除关键帧后，上一镜头的人物纹理被强行“刷”到下一镜头的运动轨迹上，画面仿佛电子液化般流淌坍缩。这种数字故障美学极具冲击力，常用于赛博失控、意识入侵或先锋 MV。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/datamosh.jpg",
        "caption": "数据失真 Datamosh 标准示例",
        "note": "编码崩溃后像素流淌融化的故障艺术"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-floating-ui",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "悬浮界面 Floating UI",
    "dimensions": [
      "lighting"
    ],
    "tagline": "脱离物理屏幕悬于虚空的信息流",
    "summary": "全息面板与数据浮窗毫无依托地悬停在角色周遭空气中。",
    "description": "信息终于挣脱了手机和显示器的玻璃囚笼，化作半透明的图谱、文字与进度条环绕在角色身侧。既能一目了然地交代科幻设定或内心数据，又让单调的文戏充满未来感。",
    "promptText": "悬浮界面 Floating UI：信息终于挣脱了手机和显示器的玻璃囚笼，化作半透明的图谱、文字与进度条环绕在角色身侧。既能一目了然地交代科幻设定或内心数据，又让单调的文戏充满未来感。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/floating-ui.jpg",
        "caption": "悬浮界面 Floating Ui 标准示例",
        "note": "脱离物理屏幕悬于虚空的信息流"
      },
      {
        "id": "merged-vs-typography",
        "url": "/vs-assets/in-camera-effects/typography.jpg",
        "caption": "动态字体 Typography · 合并参考",
        "note": "文字直接走进实景空间参与光影互动"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-infrared",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "红外摄影 Infrared",
    "dimensions": [
      "color",
      "lighting"
    ],
    "tagline": "绿叶变白雪、天空深黑的异星色彩",
    "summary": "记录不可见红外波段的奇异影调。",
    "description": "红外视觉将熟悉的日常自然转化为诡谲静谧的梦幻星球，极具超现实辨识度。",
    "promptText": "红外摄影 Infrared：红外视觉将熟悉的日常自然转化为诡谲静谧的梦幻星球，极具超现实辨识度。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/infrared.jpg",
        "caption": "红外摄影 Infrared 标准示例",
        "note": "绿叶变白雪、天空深黑的异星色彩"
      },
      {
        "id": "merged-vs-photography-lomochrome-purple",
        "url": "/vs-assets/photography/colour-film/lomochrome-purple.jpg",
        "caption": "LomoChrome Purple 紫调魔幻 · 合并参考",
        "note": "将绿色植被一键转译为迷幻紫红"
      }
    ],
    "swatch": [
      "#D94B78",
      "#F2B8C9",
      "#243054",
      "#140E21",
      "#FFFFFF"
    ],
    "colorProfile": {
      "temp": 1,
      "contrast": 4,
      "chroma": 4,
      "stylization": 4
    },
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "ec-night-vision",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "夜视仪绿光 Night Vision",
    "dimensions": [
      "color",
      "lighting"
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
      },
      {
        "id": "merged-vs-colour-digital-green",
        "url": "/vs-assets/colour/screen/digital-green.jpg",
        "caption": "数字终端绿 Digital Green · 合并参考",
        "note": "早期单色显像管投射的机械凝视"
      }
    ],
    "swatch": [
      "#22B84A",
      "#6EF28A",
      "#125926",
      "#041709",
      "#B8FFC7"
    ],
    "colorProfile": {
      "temp": 1,
      "contrast": 4,
      "chroma": 4,
      "stylization": 4
    },
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "ec-thermal",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "热成像影调 Thermal",
    "dimensions": [
      "color",
      "lighting"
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
    ],
    "swatch": [
      "#1B1464",
      "#D92659",
      "#F5B824",
      "#0A0626",
      "#FFFFFF"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 4,
      "chroma": 4,
      "stylization": 4
    },
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "ec-x-ray",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "X 光透视影调 X-Ray",
    "dimensions": [
      "lighting",
      "color"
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
    ],
    "swatch": [
      "#1A3B5C",
      "#5CA8E6",
      "#0D1E33",
      "#03080F",
      "#D4F0FF"
    ],
    "colorProfile": {
      "temp": 1,
      "contrast": 4,
      "chroma": 2,
      "stylization": 4
    },
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "ec-vhs",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "VHS 模拟录像带 VHS",
    "dimensions": [
      "color",
      "lighting",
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
    ],
    "swatch": [
      "#384D7A",
      "#C94B63",
      "#528A8C",
      "#141221",
      "#E8D48A"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 2,
      "chroma": 3,
      "stylization": 3
    },
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "ec-glitch",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "数字故障艺术 Glitch",
    "dimensions": [
      "lighting",
      "color"
    ],
    "tagline": "色道分离、像素撕裂与信号错位，传递数字失控与电子张力",
    "summary": "色道分离、像素撕裂与信号错位，传递数字失控与电子张力",
    "description": "色道分离、像素撕裂与信号错位，传递数字失控与电子张力",
    "promptText": "数字故障艺术 Glitch：色道分离、像素撕裂与信号错位，传递数字失控与电子张力",
    "motionOnly": true,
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
    ],
    "swatch": [
      "#00D4E6",
      "#E6246B",
      "#2B1F4A",
      "#080612",
      "#F2F5F7"
    ],
    "colorProfile": {
      "temp": 1,
      "contrast": 4,
      "chroma": 4,
      "stylization": 4
    },
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-acid",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "迷幻酸蚀色散 Acid",
    "dimensions": [
      "color",
      "lighting"
    ],
    "tagline": "霓虹虹边沿轮廓疯狂游走的高能失控",
    "summary": "饱和度爆表的彩虹色边沿着主体轮廓剧烈分离并蠕动。",
    "description": "光学色散被推向狂野极端，画面本身似乎还待在原地，红绿蓝光谱却挣脱边界在物体边缘躁动游走。高对比荧光色泽与迷幻电音气质高度契合，带来扑面而来的感官刺激。",
    "promptText": "迷幻酸蚀色散 Acid：光学色散被推向狂野极端，画面本身似乎还待在原地，红绿蓝光谱却挣脱边界在物体边缘躁动游走。高对比荧光色泽与迷幻电音气质高度契合，带来扑面而来的感官刺激。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/acid.jpg",
        "caption": "迷幻酸蚀色散 Acid 标准示例",
        "note": "霓虹虹边沿轮廓疯狂游走的高能失控"
      }
    ],
    "swatch": [
      "#9EF224",
      "#D926B8",
      "#24D9E6",
      "#140A24",
      "#F5E624"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 4,
      "chroma": 4,
      "stylization": 4
    },
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-altered-state",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "迷幻异变视角 Altered State",
    "dimensions": [
      "lighting",
      "color"
    ],
    "tagline": "感官松动后边缘呼吸与色彩游离",
    "summary": "影像发生变形、色散或呼吸般蠕动，外化失控的感知状态。",
    "description": "画框仿佛不再忠诚地记录客观世界，而是随角色精神失控一同松动：物体轮廓如呼吸般起伏，红绿通道微微错位游离。观者能直接用眼睛“体会”药物、高烧或崩溃下的感官异变。",
    "promptText": "迷幻异变视角 Altered State：画框仿佛不再忠诚地记录客观世界，而是随角色精神失控一同松动：物体轮廓如呼吸般起伏，红绿通道微微错位游离。观者能直接用眼睛“体会”药物、高烧或崩溃下的感官异变。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/altered-state.jpg",
        "caption": "迷幻异变视角 Altered State 标准示例",
        "note": "感官松动后边缘呼吸与色彩游离"
      },
      {
        "id": "merged-vs-lsd",
        "url": "/vs-assets/viral-looks/lsd.jpg",
        "caption": "迷幻致幻扭曲 Lsd · 合并参考",
        "note": "墙体融化色块拖尾的感官全面解体"
      }
    ],
    "swatch": [
      "#8C26D9",
      "#24C9B8",
      "#E65278",
      "#120A24",
      "#F5D042"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 3,
      "chroma": 4,
      "stylization": 4
    },
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-broken-mirror",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "构图",
    "label": "碎镜裂像 Broken Mirror",
    "dimensions": [
      "composition",
      "lighting"
    ],
    "tagline": "错位镜片折射出多面撕裂的人格真相",
    "summary": "破碎镜面把同一个主体切割、折射成多张错位的局部映像。",
    "description": "一整块镜面炸裂成数十道锋利尖角，同一张脸在每块碎镜里朝着不同方向扭曲凝视。无需多余台词，这种物理上的碎裂同框便足以直接宣告内心崩塌、欺骗或身份多重分裂。",
    "promptText": "碎镜裂像 Broken Mirror：一整块镜面炸裂成数十道锋利尖角，同一张脸在每块碎镜里朝着不同方向扭曲凝视。无需多余台词，这种物理上的碎裂同框便足以直接宣告内心崩塌、欺骗或身份多重分裂。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/broken-mirror.jpg",
        "caption": "碎镜裂像 Broken Mirror 标准示例",
        "note": "错位镜片折射出多面撕裂的人格真相"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-video-portraits",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "景别",
    "label": "动态肖像 Video Portraits",
    "dimensions": [
      "composition",
      "lighting"
    ],
    "tagline": "活体画框里克制呼吸直面镜头凝视",
    "summary": "肖像构图下主体几乎纹丝不动，仅以微小动作直视镜头。",
    "description": "如同会呼吸的油画，人物端坐或伫立于静态构图之中，不说话也不表演动作，仅剩睫毛微颤与迎风拂动的发丝。剥离情节外壳后，目光与镜头直面对峙出震撼灵魂的脆弱与尊严。",
    "promptText": "动态肖像 Video Portraits：如同会呼吸的油画，人物端坐或伫立于静态构图之中，不说话也不表演动作，仅剩睫毛微颤与迎风拂动的发丝。剥离情节外壳后，目光与镜头直面对峙出震撼灵魂的脆弱与尊严。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/video-portraits.mp4",
        "caption": "动态肖像 Video Portraits 标准示例",
        "note": "活体画框里克制呼吸直面镜头凝视"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "ec-wigglegram",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "摇晃立体照片 Wigglegram",
    "dimensions": [
      "lighting",
      "composition"
    ],
    "tagline": "多镜头微视差循环抖动，将静态瞬间激活成复古 3D 动感",
    "summary": "多镜头微视差循环抖动，将静态瞬间激活成复古 3D 动感",
    "description": "多镜头微视差循环抖动，将静态瞬间激活成复古 3D 动感",
    "promptText": "摇晃立体照片 Wigglegram：多镜头微视差循环抖动，将静态瞬间激活成复古 3D 动感",
    "motionOnly": true,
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
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "ec-bullet-time",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "子弹时间 Bullet Time",
    "dimensions": [
      "lighting",
      "movement"
    ],
    "tagline": "时间近乎凝滞而机位自由环绕穿梭，呈现震撼物理奇观",
    "summary": "时间近乎凝滞而机位自由环绕穿梭，呈现震撼物理奇观",
    "description": "时间近乎凝滞而机位自由环绕穿梭，呈现震撼物理奇观",
    "promptText": "子弹时间 Bullet Time：时间近乎凝滞而机位自由环绕穿梭，呈现震撼物理奇观",
    "motionOnly": true,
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
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "ec-double-exposure",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "双重曝光 Double Exposure",
    "dimensions": [
      "lighting",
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
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-smash-and-grab",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "突袭破窗闯入 Smash And Grab",
    "dimensions": [
      "lighting",
      "movement"
    ],
    "tagline": "宁静一秒粉碎的暴力突入震慑感",
    "summary": "原本平稳祥和的画面突然被毫无预警的暴力破坏瞬间撕碎。",
    "description": "静止的咖啡厅玻璃窗猛然爆裂，或平静的特写突然被一只伸入画框的巨手打破。正因前面铺垫得越安宁、节奏越舒缓，这毫无预兆的暴力闯入才越令人心脏骤停。",
    "promptText": "突袭破窗闯入 Smash And Grab：静止的咖啡厅玻璃窗猛然爆裂，或平静的特写突然被一只伸入画框的巨手打破。正因前面铺垫得越安宁、节奏越舒缓，这毫无预兆的暴力闯入才越令人心脏骤停。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/smash-and-grab.jpg",
        "caption": "突袭破窗闯入 Smash And Grab 标准示例",
        "note": "宁静一秒粉碎的暴力突入震慑感"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-lava",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "特效",
    "label": "熔岩裂壳发光体 Lava",
    "dimensions": [
      "lighting"
    ],
    "tagline": "焦黑石壳裂隙中奔涌炽白岩浆的毁灭力",
    "summary": "主体身披龟裂的黑曜石外壳，裂缝深处渗出滚烫炽烈的熔岩火光。",
    "description": "主体仿佛一座即将喷发的活火山，冷却的暗黑硬壳下翻涌着刺眼橙红流火。强烈的明暗内部自发光反差在画面里炸裂开来，散发着既原始野蛮又充满毁灭能量的视觉震慑。",
    "promptText": "熔岩裂壳发光体 Lava：主体仿佛一座即将喷发的活火山，冷却的暗黑硬壳下翻涌着刺眼橙红流火。强烈的明暗内部自发光反差在画面里炸裂开来，散发着既原始野蛮又充满毁灭能量的视觉震慑。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/lava.jpg",
        "caption": "熔岩裂壳发光体 Lava 标准示例",
        "note": "焦黑石壳裂隙中奔涌炽白岩浆的毁灭力"
      }
    ],
    "mixedCategory": "vfx_shutter"
  },
  {
    "id": "vs-match-action",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "动作匹配剪辑 Match Action",
    "dimensions": [
      "movement"
    ],
    "tagline": "用连贯动作势能掩盖机位大幅跳变",
    "summary": "一个动作在前一镜头发起并在下一镜头顺畅接续完成。",
    "description": "推门、转身或挥拳的动作在切点处精确咬合，观众全部注意力都被动势顺畅带过，几乎察觉不到景别与角度的切换。它是现代影视叙事隐形剪辑的第一法则。",
    "promptText": "动作匹配剪辑 Match Action：推门、转身或挥拳的动作在切点处精确咬合，观众全部注意力都被动势顺畅带过，几乎察觉不到景别与角度的切换。它是现代影视叙事隐形剪辑的第一法则。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/match-action.mp4",
        "caption": "动作匹配剪辑 Match Action 标准示例",
        "note": "用连贯动作势能掩盖机位大幅跳变"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-graphic-match",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "图形匹配转场 Graphic Match",
    "dimensions": [
      "movement"
    ],
    "tagline": "跨时空借同一几何形状无缝衔接",
    "summary": "前后两镜头在同一位置拥有相似造型，实现顺滑转场。",
    "description": "旋转的咖啡漩涡切向星云，或是抛向空中的骨头化作宇宙飞船——相似的几何轮廓与构图锚点让跨越万年的剪辑显得天衣无缝，产生强烈的诗意隐喻。",
    "promptText": "图形匹配转场 Graphic Match：旋转的咖啡漩涡切向星云，或是抛向空中的骨头化作宇宙飞船——相似的几何轮廓与构图锚点让跨越万年的剪辑显得天衣无缝，产生强烈的诗意隐喻。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/graphic-match.mp4",
        "caption": "图形匹配转场 Graphic Match 标准示例",
        "note": "跨时空借同一几何形状无缝衔接"
      },
      {
        "id": "merged-vs-match-cut",
        "url": "/vs-assets/cuts-and-transitions/match-cut.mp4",
        "caption": "匹配剪辑 Match Cut · 合并参考",
        "note": "跨场靠视听共性打通诗意联想"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-match-motion",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "动势匹配 Match Motion",
    "dimensions": [
      "movement"
    ],
    "tagline": "同向同速运动实现不同物体的交棒",
    "summary": "前一镜头的运动轨迹无缝交接给下一镜头的不同运动。",
    "description": "向右疾驰的列车切为向右划过的纸飞机，只要方向与速度矢量完全契合，动势就会像接力棒一样平稳交接。极富动感且毫无生硬感，常见于高燃混剪与品牌大片。",
    "promptText": "动势匹配 Match Motion：向右疾驰的列车切为向右划过的纸飞机，只要方向与速度矢量完全契合，动势就会像接力棒一样平稳交接。极富动感且毫无生硬感，常见于高燃混剪与品牌大片。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/match-motion.mp4",
        "caption": "动势匹配 Match Motion 标准示例",
        "note": "同向同速运动实现不同物体的交棒"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-jump-cut",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "跳切 Jump Cut",
    "dimensions": [
      "movement"
    ],
    "tagline": "同机位抽帧跳跃带来的反叛节奏",
    "summary": "在同一镜头内抽掉中间时间段，留下明显的跳动接缝。",
    "description": "打破好莱坞追求“无缝隐形”的铁律，刻意把同角度镜头的中间段落剪去，让人物位置突兀跳跃。它既能极度压缩枯燥耗时，也自带新浪潮般的反叛锐气与焦灼感。",
    "promptText": "跳切 Jump Cut：打破好莱坞追求“无缝隐形”的铁律，刻意把同角度镜头的中间段落剪去，让人物位置突兀跳跃。它既能极度压缩枯燥耗时，也自带新浪潮般的反叛锐气与焦灼感。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/jump-cut.mp4",
        "caption": "跳切 Jump Cut 标准示例",
        "note": "同机位抽帧跳跃带来的反叛节奏"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-axial-cut",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "轴线跳切 Axial Cut",
    "dimensions": [
      "movement"
    ],
    "tagline": "沿光轴直进直出的阶梯式景别跳",
    "summary": "沿同一光轴方向直接切至更近或更远的同构图景别。",
    "description": "摄影机不改角度，只沿着视线轴线在远、中、近景间一步步阶梯跳跃。它既能瞬间拔高聚焦强度，又保留了一丝刻意机械的惊悚或荒诞节奏。",
    "promptText": "轴线跳切 Axial Cut：摄影机不改角度，只沿着视线轴线在远、中、近景间一步步阶梯跳跃。它既能瞬间拔高聚焦强度，又保留了一丝刻意机械的惊悚或荒诞节奏。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/axial-cut.mp4",
        "caption": "轴线跳切 Axial Cut 标准示例",
        "note": "沿光轴直进直出的阶梯式景别跳"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-smash-cut",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "强反差冲撞硬切 Smash / Crash Cut",
    "dimensions": [
      "movement"
    ],
    "tagline": "声画极端反差撞出的戏剧冷幽默",
    "summary": "在氛围或声量极端对立的两组镜头间猛然硬切衔接。",
    "description": "前脚还是静谧无声的睡颜或“绝不会发生”，下一帧直接砸进震耳欲聋的爆炸或狼狈现场。极致反差造成的心理落差是制造惊吓或冷面喜剧最犀利的手术刀。",
    "promptText": "强反差冲撞硬切 Smash / Crash Cut：前脚还是静谧无声的睡颜或“绝不会发生”，下一帧直接砸进震耳欲聋的爆炸或狼狈现场。极致反差造成的心理落差是制造惊吓或冷面喜剧最犀利的手术刀。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/smash-cut.mp4",
        "caption": "强反差硬切 Smash Cut 标准示例",
        "note": "声画极端反差撞出的戏剧冷幽默"
      },
      {
        "id": "merged-vs-crash-cut",
        "url": "/vs-assets/cuts-and-transitions/crash-cut.mp4",
        "caption": "冲撞硬切 Crash Cut · 合并参考",
        "note": "零缓冲瞬间撞入下一画面的锋利"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-l-cut-visual",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "声画错位衔接 J-Cut & L-Cut",
    "dimensions": [
      "movement"
    ],
    "tagline": "声画错位交叠出绵长叙事流动性",
    "summary": "画面与声音不在同一瞬间切换，令声轨跨越切点延续。",
    "description": "当画面已切到下一个场景，上一场的人物对话或环境声仍在耳畔延续（或声音提前闯入下一帧）。声画错位柔化了剪辑的机械边界，让对话和转场像流水般自然交融。",
    "promptText": "声画错位衔接 J-Cut & L-Cut：当画面已切到下一个场景，上一场的人物对话或环境声仍在耳畔延续（或声音提前闯入下一帧）。声画错位柔化了剪辑的机械边界，让对话和转场像流水般自然交融。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/l-cut-visual.mp4",
        "caption": "视觉 L 切 L Cut Visual 标准示例",
        "note": "声画错位交叠出绵长叙事流动性"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-insert",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "关键线索插入镜 Insert Shot",
    "dimensions": [
      "movement"
    ],
    "tagline": "关键道具与动作线索特写",
    "summary": "短促强调信件、按钮或表盘等细节。",
    "description": "插入镜头专门放大推进叙事的关键物体或手部动作，帮助观众在节奏中瞬间抓住信息点。",
    "promptText": "关键线索插入镜 Insert Shot：插入镜头专门放大推进叙事的关键物体或手部动作，帮助观众在节奏中瞬间抓住信息点。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/insert.mp4",
        "caption": "插入镜头 Insert 标准示例",
        "note": "关键道具与动作线索特写"
      },
      {
        "id": "merged-vs-cut-ins",
        "url": "/vs-assets/shot-types/cut-ins.mp4",
        "caption": "切入特写 Cut Ins · 合并参考",
        "note": "陡然放大动作局部的致命关键细节"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-cutaway",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "环境旁观切离镜 Cutaway",
    "dimensions": [
      "movement"
    ],
    "tagline": "主动作之外的环境与细节补充",
    "summary": "暂时离开主体切向旁观细节。",
    "description": "切离镜头用于展示主体视线之外的同步事件、环境氛围或反应线索，同时方便调节剪辑节奏。",
    "promptText": "环境旁观切离镜 Cutaway：切离镜头用于展示主体视线之外的同步事件、环境氛围或反应线索，同时方便调节剪辑节奏。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/cutaway.mp4",
        "caption": "切离镜头 Cutaway 标准示例",
        "note": "主动作之外的环境与细节补充"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-reaction-shot",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "倾听反应镜头 Reaction Shot",
    "dimensions": [
      "movement"
    ],
    "tagline": "以倾听者表情放大戏剧张力",
    "summary": "捕捉角色对事件或台词的即时情绪。",
    "description": "反应镜头往往比说话者本人更有感染力，通过停顿、眼神变化与微动作传递未说出口的潜台词。",
    "promptText": "倾听反应镜头 Reaction Shot：反应镜头往往比说话者本人更有感染力，通过停顿、眼神变化与微动作传递未说出口的潜台词。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/reaction-shot.mp4",
        "caption": "反应镜头 Reaction Shot 标准示例",
        "note": "以倾听者表情放大戏剧张力"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-cross-cut",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "交叉剪辑 Cross Cut",
    "dimensions": [
      "movement"
    ],
    "tagline": "双线交替紧逼推高最后营救张力",
    "summary": "在同时发生的两处空间之间来回切换推进叙事。",
    "description": "把同一时刻不同地点的行动交织剪进同一条时间线，随着危险逼近，切换频率往往越剪越快。观众在两头牵挂中被不断加速的剪辑推向肾上腺素飙升的顶点。",
    "promptText": "交叉剪辑 Cross Cut：把同一时刻不同地点的行动交织剪进同一条时间线，随着危险逼近，切换频率往往越剪越快。观众在两头牵挂中被不断加速的剪辑推向肾上腺素飙升的顶点。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/cross-cut.mp4",
        "caption": "交叉剪辑 Cross Cut 标准示例",
        "note": "双线交替紧逼推高最后营救张力"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-montage",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "蒙太奇 Montage",
    "dimensions": [
      "movement"
    ],
    "tagline": "短镜压缩数月光阴的节奏交响",
    "summary": "一连串短镜头高密度拼组，将漫长过程浓缩进数秒。",
    "description": "特训、成长、造物或感情升温被拆解成若干标志性瞬间，伴随音乐节拍接连闪回。蒙太奇把原本冗长的线性时间折叠提纯，让变化在短时间内爆发巨大感染力。",
    "promptText": "蒙太奇 Montage：特训、成长、造物或感情升温被拆解成若干标志性瞬间，伴随音乐节拍接连闪回。蒙太奇把原本冗长的线性时间折叠提纯，让变化在短时间内爆发巨大感染力。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/montage.mp4",
        "caption": "蒙太奇 Montage 标准示例",
        "note": "短镜压缩数月光阴的节奏交响"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-fragments",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "碎片蒙太奇 Fragments",
    "dimensions": [
      "movement"
    ],
    "tagline": "打乱时空拼凑意识流记忆质感",
    "summary": "将不完整的短碎片段打乱顺序高频拼贴呈现。",
    "description": "放弃完整交代前因后果，只抛出一闪而逝的眼神、手势或声响碎片。观众必须自己去拼凑潜藏的真相，非常适合表现创伤闪回、梦境呓语或躁动的感官记忆。",
    "promptText": "碎片蒙太奇 Fragments：放弃完整交代前因后果，只抛出一闪而逝的眼神、手势或声响碎片。观众必须自己去拼凑潜藏的真相，非常适合表现创伤闪回、梦境呓语或躁动的感官记忆。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/fragments.mp4",
        "caption": "碎片蒙太奇 Fragments 标准示例",
        "note": "打乱时空拼凑意识流记忆质感"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-quick-cuts",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "鼓点卡点快剪 Beat-Sync Quick Cuts",
    "dimensions": [
      "movement"
    ],
    "tagline": "超越眼脑反应速度的密集轰炸感",
    "summary": "短促镜头接连密集袭来，丝毫不给观众喘息与沉淀余地。",
    "description": "每个镜头短到人眼刚来得及抓到轮廓便已切换，一连串密集轰炸不断推高感官过载与紧迫感。常用于动作高潮、药物幻觉、备战集结或节奏紧凑的现代宣传片。",
    "promptText": "鼓点卡点快剪 Beat-Sync Quick Cuts：每个镜头短到人眼刚来得及抓到轮廓便已切换，一连串密集轰炸不断推高感官过载与紧迫感。常用于动作高潮、药物幻觉、备战集结或节奏紧凑的现代宣传片。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/quick-cuts.mp4",
        "caption": "高速快剪 Quick Cuts 标准示例",
        "note": "超越眼脑反应速度的密集轰炸感"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-fade",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "淡入淡出 Fade",
    "dimensions": [
      "movement"
    ],
    "tagline": "纯色起落划出叙事章节的呼吸感",
    "summary": "画面从纯黑或纯白中缓缓浮现，或逐渐沉入纯色。",
    "description": "不同于叠化让两幅画面纠缠共存，淡入淡出要求上一幕彻底隐没于黑场，下一幕才从零开启。这种短暂的视觉空白宛如书页合拢又翻开，是确立大段落感的最庄重标点。",
    "promptText": "淡入淡出 Fade：不同于叠化让两幅画面纠缠共存，淡入淡出要求上一幕彻底隐没于黑场，下一幕才从零开启。这种短暂的视觉空白宛如书页合拢又翻开，是确立大段落感的最庄重标点。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/fade.mp4",
        "caption": "淡入淡出 Fade 标准示例",
        "note": "纯色起落划出叙事章节的呼吸感"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-dissolve",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "叠化转场 Dissolve",
    "dimensions": [
      "movement"
    ],
    "tagline": "前后影像交融重叠出时间流逝感",
    "summary": "前一画面渐隐同时后一画面渐显，中途短暂停留重叠。",
    "description": "两段时空在半透明的过渡中短兵相接、彼此渗透，仿佛记忆还在原地徘徊而新事物已经生长。比硬切更显绵柔，是表达岁月流转、思绪游离或因果暗合的经典语法。",
    "promptText": "叠化转场 Dissolve：两段时空在半透明的过渡中短兵相接、彼此渗透，仿佛记忆还在原地徘徊而新事物已经生长。比硬切更显绵柔，是表达岁月流转、思绪游离或因果暗合的经典语法。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/dissolve.mp4",
        "caption": "叠化转场 Dissolve 标准示例",
        "note": "前后影像交融重叠出时间流逝感"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-wipe",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "划像转场 Wipe",
    "dimensions": [
      "movement"
    ],
    "tagline": "硬边横扫抹去旧景推入新篇章",
    "summary": "一条清晰的边界横扫过画框，将旧画面推出并带入新图。",
    "description": "一条几何硬边如雨刷般掠过银幕，直接把旧场景推走。它不掩饰人工雕琢的痕迹，反而带着几分连环画、星战式史诗或复古电视的明快利落与趣味。",
    "promptText": "划像转场 Wipe：一条几何硬边如雨刷般掠过银幕，直接把旧场景推走。它不掩饰人工雕琢的痕迹，反而带着几分连环画、星战式史诗或复古电视的明快利落与趣味。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/wipe.mp4",
        "caption": "划像转场 Wipe 标准示例",
        "note": "硬边横扫抹去旧景推入新篇章"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-iris",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "圆光圈转场 Iris",
    "dimensions": [
      "movement"
    ],
    "tagline": "复古光圈开合聚焦的默片童话感",
    "summary": "黑色圆形光圈向中心收缩聚焦，或从一点向外敞开画面。",
    "description": "圆圈缓缓收拢把其他事物全部吞入黑暗，最终仅留下一个人或一双眼睛；或者反之从黑暗中小孔开启新世界。极具默片时代与复古动画的戏谑感与童话仪式感。",
    "promptText": "圆光圈转场 Iris：圆圈缓缓收拢把其他事物全部吞入黑暗，最终仅留下一个人或一双眼睛；或者反之从黑暗中小孔开启新世界。极具默片时代与复古动画的戏谑感与童话仪式感。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/iris.mp4",
        "caption": "圆光圈转场 Iris 标准示例",
        "note": "复古光圈开合聚焦的默片童话感"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-flash-cut",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "闪白快切 Flash Cut",
    "dimensions": [
      "movement"
    ],
    "tagline": "仅存一两帧的潜意识闪念冲击",
    "summary": "极短的几帧异质画面一闪而过，几乎来不及看清。",
    "description": "仅持续一到三帧的画面在视网膜上瞬间炸亮又消失，理智尚未命名，潜意识已被刺痛。常用来外化一闪而过的噩梦、凶兆、灵光乍现或大脑受创的瞬间。",
    "promptText": "闪白快切 Flash Cut：仅持续一到三帧的画面在视网膜上瞬间炸亮又消失，理智尚未命名，潜意识已被刺痛。常用来外化一闪而过的噩梦、凶兆、灵光乍现或大脑受创的瞬间。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/flash-cut.mp4",
        "caption": "闪白快切 Flash Cut 标准示例",
        "note": "仅存一两帧的潜意识闪念冲击"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "ec-split-screen",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "构图",
    "label": "分屏对照 Split Screen",
    "dimensions": [
      "composition",
      "movement"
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
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-screen-in-screen",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "构图",
    "label": "屏中屏 Screen In Screen",
    "dimensions": [
      "composition",
      "movement"
    ],
    "tagline": "画内屏幕叠加双重视角与时空",
    "summary": "实景画面内的显示器同时播放着另一重独立影像。",
    "description": "监视器、手机或电视屏幕在场景内嵌套出第二块画布，令单帧同时承载两处时空或正反两面信息。观众不得不在实景与屏幕影像间反复比对，极易制造监视感或讽刺反差。",
    "promptText": "屏中屏 Screen In Screen：监视器、手机或电视屏幕在场景内嵌套出第二块画布，令单帧同时承载两处时空或正反两面信息。观众不得不在实景与屏幕影像间反复比对，极易制造监视感或讽刺反差。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/screen-in-screen.jpg",
        "caption": "屏中屏 Screen In Screen 标准示例",
        "note": "画内屏幕叠加双重视角与时空"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-ratio-switch",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "构图",
    "label": "画幅切换 Ratio Switch",
    "dimensions": [
      "composition",
      "movement"
    ],
    "tagline": "黑边开合直观外化心境与时代变迁",
    "summary": "影片播放途中画面宽高比直接展开或收窄，改变视野边界。",
    "description": "原本局促的 4:3 窄框在角色推开大门时悄然向两侧敞开成宽银幕，或者在回忆杀时缓缓收紧成方框。画幅本身的呼吸扩张是最直接、也最不动声色的心理边界语言。",
    "promptText": "画幅切换 Ratio Switch：原本局促的 4:3 窄框在角色推开大门时悄然向两侧敞开成宽银幕，或者在回忆杀时缓缓收紧成方框。画幅本身的呼吸扩张是最直接、也最不动声色的心理边界语言。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/ratio-switch.jpg",
        "caption": "画幅切换 Ratio Switch 标准示例",
        "note": "黑边开合直观外化心境与时代变迁"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-match-split",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "匹配分屏 Match Split",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "左右拼合异景却严丝合缝成一图",
    "summary": "源自不同镜头的两半画面在中缝处严密拼接成完整构图。",
    "description": "左半边是清晨的厨房，右半边是深夜的办公室，但两者的桌沿或人物侧影在中线上精准对齐。这种拼贴魔术一眼就能讲清跨时空对照、平行生活或分裂心境。",
    "promptText": "匹配分屏 Match Split：左半边是清晨的厨房，右半边是深夜的办公室，但两者的桌沿或人物侧影在中线上精准对齐。这种拼贴魔术一眼就能讲清跨时空对照、平行生活或分裂心境。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/match-split.mp4",
        "caption": "匹配分屏 Match Split 标准示例",
        "note": "左右拼合异景却严丝合缝成一图"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-gesture",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "景别",
    "label": "手势特写 Gesture",
    "dimensions": [
      "composition",
      "movement"
    ],
    "tagline": "借指尖微颤代替面庞泄露出卖情绪",
    "summary": "镜头舍弃人脸，专注追踪一双手或肢体微动作的细微表情。",
    "description": "面孔可能会撒谎镇定，但紧攥衣角的手指、拆信时犹豫的指节或轻踩油门的脚尖却从不掩饰真实心迹。用局部肢体动作代替面部表演，往往能以无声胜有声的克制力直击人心。",
    "promptText": "手势特写 Gesture：面孔可能会撒谎镇定，但紧攥衣角的手指、拆信时犹豫的指节或轻踩油门的脚尖却从不掩饰真实心迹。用局部肢体动作代替面部表演，往往能以无声胜有声的克制力直击人心。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/gesture.mp4",
        "caption": "手势特写 Gesture 标准示例",
        "note": "借指尖微颤代替面庞泄露出卖情绪"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-spaghetti-western",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "景别",
    "label": "意式西部片 Spaghetti Western",
    "dimensions": [
      "composition",
      "movement"
    ],
    "tagline": "极致大远景与汗渍眼部大特写对撞",
    "summary": "在广袤暴晒的荒原远景与极度紧逼的面部特写间反复切换。",
    "description": "莱昂内式的美学秘诀在于极端景别的剧烈反差：上一秒人影小如黄沙里的黑点，下一秒污浊汗湿的眼眸与枪柄已填满整个银幕。刺眼的酷日下，宿命对决一触即发。",
    "promptText": "意式西部片 Spaghetti Western：莱昂内式的美学秘诀在于极端景别的剧烈反差：上一秒人影小如黄沙里的黑点，下一秒污浊汗湿的眼眸与枪柄已填满整个银幕。刺眼的酷日下，宿命对决一触即发。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/spaghetti-western.jpg",
        "caption": "意式西部片 Spaghetti Western 标准示例",
        "note": "极致大远景与汗渍眼部大特写对撞"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "ec-fourth-wall",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "机位",
    "label": "打破第四堵墙 Fourth Wall",
    "dimensions": [
      "composition",
      "movement"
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
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-reverse-angle",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "机位",
    "label": "反打机位 Reverse Angle",
    "dimensions": [
      "composition",
      "movement"
    ],
    "tagline": "对向切换构建对话空间",
    "summary": "与上一镜头方向相反的对应机位。",
    "description": "反打机位遵循轴线原则，在两个视角间交替切换，让观众沉浸于连贯的对话空间中。",
    "promptText": "反打机位 Reverse Angle：反打机位遵循轴线原则，在两个视角间交替切换，让观众沉浸于连贯的对话空间中。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-angles/reverse-angle.jpg",
        "caption": "反打机位 Reverse Angle 标准示例",
        "note": "对向切换构建对话空间"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-one-er",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "一镜到底长镜头 Oner / Long Take",
    "dimensions": [
      "movement"
    ],
    "tagline": "零剪辑实打实拼出精密编排狂想曲",
    "summary": "整场复杂调度由一个绝不间断的单镜头从头至尾完整拍完。",
    "description": "一镜到底强行保留了真实事件的物理时长与空间连续性，机位、灯光、群演乃至爆破必须像瑞士钟表般零失误咬合。观众在屏息凝神中体验到绝对无作弊的临场震撼与调度权威。",
    "promptText": "一镜到底长镜头 Oner / Long Take：一镜到底强行保留了真实事件的物理时长与空间连续性，机位、灯光、群演乃至爆破必须像瑞士钟表般零失误咬合。观众在屏息凝神中体验到绝对无作弊的临场震撼与调度权威。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/time-and-motion/one-er.mp4",
        "caption": "一镜到底 One Er 标准示例",
        "note": "零剪辑实打实拼出精密编排狂想曲"
      },
      {
        "id": "merged-vs-long-take",
        "url": "/vs-assets/time-and-motion/long-take.mp4",
        "caption": "长镜头凝视 Long Take · 合并参考",
        "note": "拒绝剪辑让时间物理重量实打实压来"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-invisible-cut",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "隐形无缝剪辑 Invisible Cut",
    "dimensions": [
      "movement"
    ],
    "tagline": "借遮挡甩镜藏起剪辑点伪装一镜",
    "summary": "将剪辑点暗藏在遮挡物、甩镜或暗区中营造连续错觉。",
    "description": "当路人身影、门框或极速甩镜填满画框的零点几秒里，两段实拍素材悄然接轨。它骗过观众的眼睛，令复杂转场或补拍无缝融合进看似不间断的长镜头体验。",
    "promptText": "隐形无缝剪辑 Invisible Cut：当路人身影、门框或极速甩镜填满画框的零点几秒里，两段实拍素材悄然接轨。它骗过观众的眼睛，令复杂转场或补拍无缝融合进看似不间断的长镜头体验。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/invisible-cut.mp4",
        "caption": "隐形无缝剪辑 Invisible Cut 标准示例",
        "note": "借遮挡甩镜藏起剪辑点伪装一镜"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "ec-pass-through",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "穿越转场 Pass-Through",
    "dimensions": [
      "movement"
    ],
    "tagline": "镜头穿过门窗、孔洞或前景遮挡物，丝滑进入全新空间",
    "summary": "镜头穿过门窗、孔洞或前景遮挡物，丝滑进入全新空间",
    "description": "镜头穿过门窗、孔洞或前景遮挡物，丝滑进入全新空间",
    "promptText": "穿越转场 Pass-Through：镜头穿过门窗、孔洞或前景遮挡物，丝滑进入全新空间",
    "motionOnly": true,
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
      },
      {
        "id": "merged-vs-through-object-in",
        "url": "/vs-assets/camera-movement/through-object-in.mp4",
        "caption": "穿物进入 Through Object In · 合并参考",
        "note": "无视物理阻隔直穿障碍的魔幻运镜"
      },
      {
        "id": "merged-vs-through-object-out",
        "url": "/vs-assets/camera-movement/through-object-out.mp4",
        "caption": "穿物离开 Through Object Out · 合并参考",
        "note": "穿越实体退场把秘密封存其后"
      },
      {
        "id": "merged-vs-flying-cam-transition",
        "url": "/vs-assets/camera-movement/flying-cam-transition.mp4",
        "caption": "穿梭飞镜转场 Flying Cam Transition · 合并参考",
        "note": "一镜飞越时空边界的丝滑穿行"
      },
      {
        "id": "merged-vs-mouth-in",
        "url": "/vs-assets/camera-movement/mouth-in.mp4",
        "caption": "口部推进 Mouth In · 合并参考",
        "note": "直闯张开唇齿潜入幽暗的阈值感"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-wipe-by",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "前景遮挡擦镜转场 Wipe-By",
    "dimensions": [
      "movement"
    ],
    "tagline": "借近景柱体、行人或门框横扫遮满镜头完成丝滑隐形切换",
    "summary": "运镜横移经过前景遮挡物占满画面的瞬间无缝衔接下一时空场景",
    "description": "经典无痕电影转场技法：摄影机横向移动扫过紧贴镜头的墙壁、立柱、车影或行人背影，在画面被暗色前景瞬间遮蔽的刹那自然切入新场景。",
    "promptText": "前景遮挡擦镜转场（Wipe-By Transition）：摄影机流畅横移，紧贴镜头的前景柱体或行人暗影快速横扫遮满整个画框，遮挡移开瞬间已无缝切换至下一空间或时间点",
    "motionOnly": true,
    "needsAsset": true,
    "demos": [
      {
        "id": "placeholder",
        "url": "/vs-assets/cuts-and-transitions/invisible-cut.mp4",
        "caption": "前景遮挡擦镜转场 Wipe-By · 待替换占位素材",
        "note": "新增词条临时占位，请在 /style-audit 中替换专属素材"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-set-transition",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "实景转场 Set Transition",
    "dimensions": [
      "movement"
    ],
    "tagline": "机位不停而置景在镜头前实时蜕变",
    "summary": "摄影机持续运动，周围布景在无需剪辑的情况下变换。",
    "description": "摄影机一路走过，墙体滑开、灯光骤变、道具暗度陈仓，房间在毫无剪辑的前提下悄然变成另一处场景。实拍机关与精确调度造就的剧场魔术感极度迷人。",
    "promptText": "实景转场 Set Transition：摄影机一路走过，墙体滑开、灯光骤变、道具暗度陈仓，房间在毫无剪辑的前提下悄然变成另一处场景。实拍机关与精确调度造就的剧场魔术感极度迷人。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/cuts-and-transitions/set-transition.mp4",
        "caption": "实景转场 Set Transition 标准示例",
        "note": "机位不停而置景在镜头前实时蜕变"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-choreo",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "编排调度运镜 Choreo",
    "dimensions": [
      "movement"
    ],
    "tagline": "摄影机化身舞者共舞的韵律感",
    "summary": "摄影机踩着表演者的节拍同步穿行调度。",
    "description": "此时摄影机不再是场外的记录者，而是编舞体系中的一名隐形舞者。它按音乐或动作节拍进退周旋，让运动本身成为情绪表达与视觉韵律的核心。",
    "promptText": "编排调度运镜 Choreo：此时摄影机不再是场外的记录者，而是编舞体系中的一名隐形舞者。它按音乐或动作节拍进退周旋，让运动本身成为情绪表达与视觉韵律的核心。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/choreo.mp4",
        "caption": "编排调度运镜 Choreo 标准示例",
        "note": "摄影机化身舞者共舞的韵律感"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-match-morph",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "匹配变形转场 Match Morph",
    "dimensions": [
      "movement",
      "lighting"
    ],
    "tagline": "锚定五官或轮廓完成跨人跨时蜕变",
    "summary": "构图保持纹丝不动，面孔或形态直接原地蜕变成另一个主体。",
    "description": "双眼始终锁死在画框同一坐标，少年苍老的面庞在连续流变中直接长成青年、老人或陌生面孔。以不变的几何锚点承载剧烈的时间跨度，极具宿命轮回的震撼力量。",
    "promptText": "匹配变形转场 Match Morph：双眼始终锁死在画框同一坐标，少年苍老的面庞在连续流变中直接长成青年、老人或陌生面孔。以不变的几何锚点承载剧烈的时间跨度，极具宿命轮回的震撼力量。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/match-morph.jpg",
        "caption": "匹配变形转场 Match Morph 标准示例",
        "note": "锚定五官或轮廓完成跨人跨时蜕变"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-object-portal",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "物体传送门 Object Portal",
    "dimensions": [
      "movement",
      "lighting"
    ],
    "tagline": "日常物件内部暗藏通往异界的窗口",
    "summary": "镜面、咖啡杯或箱子等普通日常器物内部嵌着另一个时空景象。",
    "description": "拉开冰箱门看见暴风雪原野，或者俯视茶杯倒影却望见深海星辰。把通往异次元的传送门藏在最不起眼的日用品里，是超现实主义影像最精巧的奇观魔法。",
    "promptText": "物体传送门 Object Portal：拉开冰箱门看见暴风雪原野，或者俯视茶杯倒影却望见深海星辰。把通往异次元的传送门藏在最不起眼的日用品里，是超现实主义影像最精巧的奇观魔法。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/object-portal.jpg",
        "caption": "物体传送门 Object Portal 标准示例",
        "note": "日常物件内部暗藏通往异界的窗口"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-sticker-peel",
    "tier": "mixed",
    "group": "shutter",
    "groupLabel": "剪辑",
    "label": "撕贴揭幕转场 Sticker Peel",
    "dimensions": [
      "movement",
      "lighting"
    ],
    "tagline": "掀开画面一角如揭贴纸般好玩轻巧",
    "summary": "整幅画面像贴纸般从一角卷起掀开，显露出藏在底下的新场景。",
    "description": "一帧画面仿佛真有纸张厚度，边角微微翘起并伴随卷曲阴影被整张揭下，露出身后潜藏的另一重影像。这种俏皮轻巧的平面触感转场，在潮流短视频与动画里格外讨喜。",
    "promptText": "撕贴揭幕转场 Sticker Peel：一帧画面仿佛真有纸张厚度，边角微微翘起并伴随卷曲阴影被整张揭下，露出身后潜藏的另一重影像。这种俏皮轻巧的平面触感转场，在潮流短视频与动画里格外讨喜。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/sticker-peel.jpg",
        "caption": "撕贴揭幕转场 Sticker Peel 标准示例",
        "note": "掀开画面一角如揭贴纸般好玩轻巧"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-flash-comic",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "闪光灯漫画混剪 Flash Comic",
    "dimensions": [
      "artStyle",
      "lighting",
      "movement"
    ],
    "tagline": "狂轰滥炸的聚光闪耀撞碎静态漫画框",
    "summary": "硬朗美漫墨线分镜与高频爆闪的镁光灯动态激烈对撞。",
    "description": "人物在粗黑轮廓与色块漫画风的描绘下，迎着一排新闻摄影机的疯狂频闪亮起刺眼白光。静态纸面印刷感被爆闪撕得粉碎，呈现出既二次元又充满巨星风暴的狂躁潮流张力。",
    "promptText": "闪光灯漫画混剪 Flash Comic：人物在粗黑轮廓与色块漫画风的描绘下，迎着一排新闻摄影机的疯狂频闪亮起刺眼白光。静态纸面印刷感被爆闪撕得粉碎，呈现出既二次元又充满巨星风暴的狂躁潮流张力。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/flash-comic.jpg",
        "caption": "闪光灯漫画混剪 Flash Comic 标准示例",
        "note": "狂轰滥炸的聚光闪耀撞碎静态漫画框"
      }
    ],
    "mixedCategory": "editing_trans"
  },
  {
    "id": "vs-anamorphic",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "变形宽银幕 Anamorphic",
    "dimensions": [
      "composition"
    ],
    "tagline": "椭圆焦外与水平拉丝眩光",
    "summary": "电影宽银幕光学特征。",
    "description": "变形镜头将宽画幅压缩进传感器并展开，造就标志性的椭圆散景、水平蓝色光斑与复古边缘色散。",
    "promptText": "变形宽银幕 Anamorphic：变形镜头将宽画幅压缩进传感器并展开，造就标志性的椭圆散景、水平蓝色光斑与复古边缘色散。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lenses/anamorphic.jpg",
        "caption": "变形宽银幕 Anamorphic 标准示例",
        "note": "椭圆焦外与水平拉丝眩光"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-bokeh",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "散景光斑 Bokeh",
    "dimensions": [
      "composition"
    ],
    "tagline": "失焦背景点光源融化为梦幻圆斑",
    "summary": "大光圈下的光学散景美学。",
    "description": "散景将夜街灯火与树缝阳光化作闪烁柔美的光晕泡泡，为静帧与视频注入极致浪漫气息。",
    "promptText": "散景光斑 Bokeh：散景将夜街灯火与树缝阳光化作闪烁柔美的光晕泡泡，为静帧与视频注入极致浪漫气息。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/bokeh.jpg",
        "caption": "散景光斑 Bokeh 标准示例",
        "note": "失焦背景点光源融化为梦幻圆斑"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-swirly-bokeh",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "旋焦散景老镜 Swirly Bokeh",
    "dimensions": [
      "composition"
    ],
    "tagline": "中心锐利合焦、边缘焦外呈漩涡旋转的古典光学魔力",
    "summary": "模拟八羽怪等古典定焦老镜头的漩涡状焦外散景，将视觉瞬间吸向画面中心主角",
    "description": "源于经典 Petzval 与 Helios 复古光学结构，画面中心主体保持清晰锐利，而四周背景光斑沿圆弧剧烈旋转拉扯，营造梦幻、迷离或复古肖像张力。",
    "promptText": "旋焦散景老镜 Swirly Bokeh：画面中心主体清晰合焦，周围失焦背景与点状光斑呈现明显的圆弧漩涡状旋转拉丝（Petzval/Helios 光学特质），强烈聚拢视觉中心",
    "needsAsset": true,
    "demos": [
      {
        "id": "placeholder",
        "url": "/vs-assets/in-camera-effects/bokeh.jpg",
        "caption": "旋焦散景老镜 Swirly Bokeh · 待替换占位素材",
        "note": "新增词条临时占位，请在 /style-audit 中替换专属素材"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-lens-flare",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "自然眩光 Lens Flare",
    "dimensions": [
      "composition"
    ],
    "tagline": "强光斜射镜片产生的通透光晕",
    "summary": "镜头内真实光学折射。",
    "description": "自然眩光带来炙热真实的阳光质感与临场呼吸，仿佛能感受到光源的热度直击双眼。",
    "promptText": "自然眩光 Lens Flare：自然眩光带来炙热真实的阳光质感与临场呼吸，仿佛能感受到光源的热度直击双眼。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/lens-flare.jpg",
        "caption": "自然眩光 Lens Flare 标准示例",
        "note": "强光斜射镜片产生的通透光晕"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-anamorphic-flare",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "拉丝水平眩光 Anamorphic Flare",
    "dimensions": [
      "composition"
    ],
    "tagline": "变形镜标志性的蓝色横向光带",
    "summary": "横贯画幅的科幻电影光丝。",
    "description": "拉丝眩光在车灯、霓虹与强光下横向蔓延，瞬间赋予画面大银幕科幻与高预算商业气质。",
    "promptText": "拉丝水平眩光 Anamorphic Flare：拉丝眩光在车灯、霓虹与强光下横向蔓延，瞬间赋予画面大银幕科幻与高预算商业气质。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/anamorphic-flare.jpg",
        "caption": "拉丝水平眩光 Anamorphic Flare 标准示例",
        "note": "变形镜标志性的蓝色横向光带"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-black-pro-mist",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "黑柔氛围滤镜 Black Pro-Mist",
    "dimensions": [
      "composition"
    ],
    "tagline": "高光温润漫散如丝雾，暗部依然沉稳不发灰",
    "summary": "在镜头前加装黑柔滤镜，柔化数码锐度与皮肤纹理，让霓虹、路灯与高光绽出电影柔晕",
    "description": "现代电影摄影最常用的机前光学滤镜之一，它能在保留主体清晰度与暗部黑位的前提下，让强高光与点光源边缘泛起细腻丝滑的柔光光晕，彻底褪去廉价数码锐利感。",
    "promptText": "黑柔光学滤镜（Black Pro-Mist 1/4）：高光与点光源边缘绽开细腻温润的电影级柔光漫散光晕，柔化肤质与数码过锐边缘，同时保持暗部黑位深邃通透不发灰",
    "needsAsset": true,
    "demos": [
      {
        "id": "placeholder",
        "url": "/vs-assets/in-camera-effects/lens-flare.jpg",
        "caption": "黑柔氛围滤镜 Black Pro-Mist · 待替换占位素材",
        "note": "新增词条临时占位，请在 /style-audit 中替换专属素材"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-vintage-cine",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "复古电影头 Vintage Cine",
    "dimensions": [
      "composition"
    ],
    "tagline": "柔和反差、柔光高光与年代性格",
    "summary": "低现代锐化、温和眩光与暖调镀膜。",
    "description": "复古镜头刻意保留轻微像差、边缘柔化与温润高光滚降，赋予画面难以复制的有机呼吸感。",
    "promptText": "复古电影头 Vintage Cine：复古镜头刻意保留轻微像差、边缘柔化与温润高光滚降，赋予画面难以复制的有机呼吸感。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lenses/vintage-cine.jpg",
        "caption": "复古电影头 Vintage Cine 标准示例",
        "note": "柔和反差、柔光高光与年代性格"
      },
      {
        "id": "merged-vs-chromatic-aberration",
        "url": "/vs-assets/in-camera-effects/chromatic-aberration.jpg",
        "caption": "色散紫边 Chromatic Aberration · 合并参考",
        "note": "高反差边缘轻微红青错位"
      },
      {
        "id": "merged-ec-vignette",
        "url": "/eyecandy-assets/vignette/cover.mp4",
        "caption": "暗角压边 Vignette · 合并参考",
        "note": "Eyecannndy · 800×483 · 83 帧动态 WebP"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-starburst-filter",
    "label": "星芒滤镜 Starburst Filter",
    "group": "lens",
    "tier": "mixed",
    "dimensions": [
      "composition"
    ],
    "needsAsset": true,
    "promptText": "Cross-screen starburst optical filter mounted on the lens, transforming bright streetlights, jewelry glints, and specular highlights into crisp 4-point or 6-point sparkling light stars, glamorous nocturnal shimmer",
    "demos": [
      {
        "url": "/vs-assets/in-camera-effects/lens-flare.jpg",
        "caption": "星芒滤镜（待补专用素材）",
        "id": "vs-starburst-filter-d1",
        "note": "星芒滤镜（待补专用素材）"
      }
    ],
    "groupLabel": "镜头",
    "tagline": "光学氛围与光斑",
    "summary": "星芒滤镜",
    "description": "Cross-screen starburst optical filter mounted on the lens, transforming bright streetlights, jewelry glints, and specular highlights into crisp 4-point or 6-point sparkling light stars, glamorous nocturnal shimmer",
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-prism-refraction",
    "label": "机前棱镜折射 Prism Refraction",
    "group": "lens",
    "tier": "mixed",
    "dimensions": [
      "composition"
    ],
    "needsAsset": true,
    "promptText": "In-camera handheld glass prism held against the edge of the lens, creating organic fractured reflections, ghostly double edges, and subtle spectral rainbow light leaks across the frame",
    "demos": [
      {
        "url": "/vs-assets/in-camera-effects/lens-flare.jpg",
        "caption": "机前棱镜折射（待补专用素材）",
        "id": "vs-prism-refraction-d1",
        "note": "机前棱镜折射（待补专用素材）"
      }
    ],
    "groupLabel": "镜头",
    "tagline": "光学氛围与光斑",
    "summary": "机前棱镜折射",
    "description": "In-camera handheld glass prism held against the edge of the lens, creating organic fractured reflections, ghostly double edges, and subtle spectral rainbow light leaks across the frame",
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-photography-large-format-4x5",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "4×5 大画幅 Large Format 4x5",
    "dimensions": [
      "color",
      "composition"
    ],
    "tagline": "毫无颗粒的巨幅解析与移轴透视",
    "summary": "4×5 英寸页片，面积达 135 十五倍，无颗粒且可移轴。",
    "description": "4×5 大画幅以单张页片成像，拥有极为庞大的物理信息量与顺滑到看不见颗粒的细腻过渡。皮腔移轴带来的焦平面倾斜与透视校正，赋予静物和建筑难以逾越的庄重与纵深。",
    "promptText": "4×5 大画幅 Large Format 4x5：4×5 大画幅以单张页片成像，拥有极为庞大的物理信息量与顺滑到看不见颗粒的细腻过渡。皮腔移轴带来的焦平面倾斜与透视校正，赋予静物和建筑难以逾越的庄重与纵深。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/camera-and-format/large-format-4x5.jpg",
        "caption": "4×5 大画幅 Large Format 4x5 标准示例",
        "note": "毫无颗粒的巨幅解析与移轴透视"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-photography-medium-format-6x6",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "6×6 中画幅 Medium Format 6x6",
    "dimensions": [
      "color",
      "composition"
    ],
    "tagline": "均衡沉静的 120 正方形经典画幅",
    "summary": "120 正方形画幅，面积达 135 六倍且构图均衡无长短边。",
    "description": "6×6 画幅去掉了横竖构图的方向倾向，以四平八稳的正方形框出沉静凝视的视觉秩序。庞大的底片面积带来如奶油般顺滑的浅景深过渡与极其克制的细腻颗粒。",
    "promptText": "6×6 中画幅 Medium Format 6x6：6×6 画幅去掉了横竖构图的方向倾向，以四平八稳的正方形框出沉静凝视的视觉秩序。庞大的底片面积带来如奶油般顺滑的浅景深过渡与极其克制的细腻颗粒。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/camera-and-format/medium-format-6x6.jpg",
        "caption": "6×6 中画幅 Medium Format 6x6 标准示例",
        "note": "均衡沉静的 120 正方形经典画幅"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-photography-35mm-format",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "135 全画幅胶片 35mm Format",
    "dimensions": [
      "color",
      "composition"
    ],
    "tagline": "定义摄影默认视觉的经典 3:2 画幅",
    "summary": "36×24mm 经典矩形画幅，任何放大尺寸都能看见银盐颗粒。",
    "description": "135 画幅（35mm）是人们脑海中最典型的“照片质感”基准。适中的画幅面积既保留了轻便抓拍的机动性，又让银盐颗粒成为画面结构中不可忽视的呼吸感。",
    "promptText": "135 全画幅胶片 35mm Format：135 画幅（35mm）是人们脑海中最典型的“照片质感”基准。适中的画幅面积既保留了轻便抓拍的机动性，又让银盐颗粒成为画面结构中不可忽视的呼吸感。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/camera-and-format/35mm-format.jpg",
        "caption": "135 全画幅胶片 35mm Format 标准示例",
        "note": "定义摄影默认视觉的经典 3:2 画幅"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-photography-half-frame",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "半格相机 Half Frame",
    "dimensions": [
      "color",
      "composition"
    ],
    "tagline": "一卷拍双倍的双倍颗粒竖幅视觉",
    "summary": "将 135 底片一分为二的竖构图，一卷拍 72 张且颗粒加倍。",
    "description": "半格相机把单张 35mm 画幅纵切为两半，默认竖构图不仅让成像颗粒放大一倍，也常以双联并置的叙事方式呈现日常片段，自带复古紧凑的日记感。",
    "promptText": "半格相机 Half Frame：半格相机把单张 35mm 画幅纵切为两半，默认竖构图不仅让成像颗粒放大一倍，也常以双联并置的叙事方式呈现日常片段，自带复古紧凑的日记感。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/camera-and-format/half-frame.jpg",
        "caption": "半格相机 Half Frame 标准示例",
        "note": "一卷拍双倍的双倍颗粒竖幅视觉"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-photography-phone-photo",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "手机摄影 Phone Photo",
    "dimensions": [
      "color",
      "composition"
    ],
    "tagline": "微小底片与算法接管的随手记录",
    "summary": "广角小镜头搭配微型传感器，由计算摄影算法决定最终成片观感。",
    "description": "手机受限于毫米级微型传感器与大景深广角镜头，其影像质感高度依赖多帧合成、锐化与 HDR 色调映射等算法介入，呈现明快清晰、即时直出的现代数字日常感。",
    "promptText": "手机摄影 Phone Photo：手机受限于毫米级微型传感器与大景深广角镜头，其影像质感高度依赖多帧合成、锐化与 HDR 色调映射等算法介入，呈现明快清晰、即时直出的现代数字日常感。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/camera-and-format/phone-photo.jpg",
        "caption": "手机摄影 Phone Photo 标准示例",
        "note": "微小底片与算法接管的随手记录"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "ec-spotlight",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "聚光灯束 Spotlight",
    "dimensions": [
      "lighting"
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
      },
      {
        "id": "merged-vs-cameo-lighting",
        "url": "/vs-assets/lighting/cameo-lighting.jpg",
        "caption": "浮雕光 Cameo Lighting · 合并参考",
        "note": "墨黑虚空前唯一受光雕刻出的质感"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-golden-hour",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "黄金时刻 Golden Hour",
    "dimensions": [
      "lighting"
    ],
    "tagline": "日出日落前后的温暖低角度金光",
    "summary": "低斜暖阳拖长阴影。",
    "description": "黄金时刻赋予空气蜜糖般的暖色温与修长柔影，是影视外景最梦寐以求的天然神光。",
    "promptText": "黄金时刻 Golden Hour：黄金时刻赋予空气蜜糖般的暖色温与修长柔影，是影视外景最梦寐以求的天然神光。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/golden-hour.jpg",
        "caption": "黄金时刻 Golden Hour 标准示例",
        "note": "日出日落前后的温暖低角度金光"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-blue-hour",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "蓝调时刻 Blue Hour",
    "dimensions": [
      "lighting"
    ],
    "tagline": "日落后的深邃钴蓝暮色与冷暖对冲",
    "summary": "天空呈宝石蓝，城市灯火渐亮。",
    "description": "蓝调时刻让冷峻天光与室内暖黄灯光天然形成电影级冷暖撞色，静谧而迷人。",
    "promptText": "蓝调时刻 Blue Hour：蓝调时刻让冷峻天光与室内暖黄灯光天然形成电影级冷暖撞色，静谧而迷人。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/blue-hour.jpg",
        "caption": "蓝调时刻 Blue Hour 标准示例",
        "note": "日落后的深邃钴蓝暮色与冷暖对冲"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-window-light",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "自然窗光 Window Light",
    "dimensions": [
      "lighting"
    ],
    "tagline": "单侧方框漫射的静谧电影质感",
    "summary": "柔和阳光透过窗格斜照室内。",
    "description": "窗光是写实主义电影的灵魂，天然具备方向性、温柔衰减与安静的时间流动感。",
    "promptText": "自然窗光 Window Light：窗光是写实主义电影的灵魂，天然具备方向性、温柔衰减与安静的时间流动感。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/window-light.jpg",
        "caption": "自然窗光 Window Light 标准示例",
        "note": "单侧方框漫射的静谧电影质感"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-motivated-lighting",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "动机光 Motivated",
    "dimensions": [
      "lighting"
    ],
    "tagline": "看似来自画外窗月与车灯的自然逻辑",
    "summary": "布光紧扣场景合理来源。",
    "description": "动机光让人工灯具隐形于叙事之中，观众只感到真实的月光、街灯或日落洒入室内。",
    "promptText": "动机光 Motivated：动机光让人工灯具隐形于叙事之中，观众只感到真实的月光、街灯或日落洒入室内。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/motivated-lighting.jpg",
        "caption": "动机光 Motivated 标准示例",
        "note": "看似来自画外窗月与车灯的自然逻辑"
      },
      {
        "id": "merged-vs-epiphany",
        "url": "/vs-assets/lighting/epiphany.jpg",
        "caption": "顿悟光效 Epiphany · 合并参考",
        "note": "恰逢其时点亮双眸的戏剧化圣光"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-practical-lighting",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "实景光源 Practical",
    "dimensions": [
      "lighting"
    ],
    "tagline": "画内台灯、烛火与招牌真实发光",
    "summary": "光源本身作为道具入画。",
    "description": "实景光源让照明拥有无懈可击的合理性，并自然在空间中洒下真实温暖的局部光晕。",
    "promptText": "实景光源 Practical：实景光源让照明拥有无懈可击的合理性，并自然在空间中洒下真实温暖的局部光晕。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/practical-lighting.jpg",
        "caption": "实景光源 Practical 标准示例",
        "note": "画内台灯、烛火与招牌真实发光"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-neon-practical",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "霓虹实景光 Neon Practical",
    "dimensions": [
      "lighting"
    ],
    "tagline": "高饱和赛博光色浸染夜色肌肤",
    "summary": "霓虹灯管作为画内彩色光源。",
    "description": "霓虹实景光以洋红、青蓝或暖橘染亮潮湿街头与玻璃反光，塑造极具辨识度的都市夜影。",
    "promptText": "霓虹实景光 Neon Practical：霓虹实景光以洋红、青蓝或暖橘染亮潮湿街头与玻璃反光，塑造极具辨识度的都市夜影。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/neon-practical.jpg",
        "caption": "霓虹实景光 Neon Practical 标准示例",
        "note": "高饱和赛博光色浸染夜色肌肤"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-candlelight",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "烛光照明 Candlelight",
    "dimensions": [
      "lighting"
    ],
    "tagline": "低色温摇曳暖光雕刻古典亲密感",
    "summary": "极近距离点状琥珀暖光。",
    "description": "烛光带来极高对比度的温暖暗调，柔化肌肤瑕疵并散发出油画般的古典私密气息。",
    "promptText": "烛光照明 Candlelight：烛光带来极高对比度的温暖暗调，柔化肌肤瑕疵并散发出油画般的古典私密气息。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/candlelight.jpg",
        "caption": "烛光照明 Candlelight 标准示例",
        "note": "低色温摇曳暖光雕刻古典亲密感"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-screen-glow",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "屏幕冷幽微光 Screen Glow",
    "dimensions": [
      "lighting"
    ],
    "tagline": "漆黑空间里由手机、电脑或电视屏幕映亮面庞的孤独微光",
    "summary": "以电子屏幕作为唯一近距主光，勾勒人物面部幽蓝或微冷的当代夜间孤独氛围",
    "description": "当代都市题材高频实景布光：室内其余光源熄灭，仅靠手机或显示器发出的柔和冷蓝/青白微光从下前方照亮角色面庞与瞳孔反光，凸显深夜专注、秘密或疏离感。",
    "promptText": "屏幕冷幽微光 Screen Glow：暗室环境中其余光源熄灭，仅以手机、显示器或电视屏幕发出的柔和冷青白微光从正面低处照亮人物面部轮廓与眼神反光，四周沉入深邃暗部",
    "needsAsset": true,
    "demos": [
      {
        "id": "placeholder",
        "url": "/vs-assets/lighting/practical-lighting.jpg",
        "caption": "屏幕冷幽微光 Screen Glow · 待替换占位素材",
        "note": "新增词条临时占位，请在 /style-audit 中替换专属素材"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-bicolor-light",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "冷暖双色撞光 Bicolor Lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "一侧暖橙主光与另一侧冷青辅光在面部交锋的高级张力",
    "summary": "在主体左右两侧分别打入色温对立的暖光与冷光，瞬间拉满现代电影的立体戏剧感",
    "description": "通过两侧色温强烈对立的光源（如暖琥珀钨丝灯配冷青蓝月光/霓虹）分别雕塑人物亮面与暗面轮廓，无需后期硬调即拥有极具戏剧冲突的电影光影层次。",
    "promptText": "冷暖双色撞光 Bicolor Lighting：主体一侧受温暖琥珀/橙黄主光照射，另一侧轮廓由冷峻青蓝/品红辅光勾勒，双色光线在面部与衣料褶皱处自然交汇形成强烈立体戏剧张力",
    "needsAsset": true,
    "demos": [
      {
        "id": "placeholder",
        "url": "/vs-assets/lighting/cross-lighting.jpg",
        "caption": "冷暖双色撞光 Bicolor Lighting · 待替换占位素材",
        "note": "新增词条临时占位，请在 /style-audit 中替换专属素材"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-gobo-lighting",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "光效投影 Gobo Lighting",
    "dimensions": [
      "lighting"
    ],
    "tagline": "百叶窗与几何光栅切割画面节奏",
    "summary": "借助遮片投射明确阴影图形。",
    "description": "Gobo 光效利用百叶窗条纹、铁艺花格或几何缝隙在墙面与脸颊雕刻出强烈黑色电影张力。",
    "promptText": "光效投影 Gobo Lighting：Gobo 光效利用百叶窗条纹、铁艺花格或几何缝隙在墙面与脸颊雕刻出强烈黑色电影张力。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/gobo-lighting.jpg",
        "caption": "光效投影 Gobo Lighting 标准示例",
        "note": "百叶窗与几何光栅切割画面节奏"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-dappled-light",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "斑驳树影与水波焦散 Dappled & Caustics",
    "dimensions": [
      "lighting"
    ],
    "tagline": "穿过枝叶缝隙洒下的碎金光点",
    "summary": "有机不规则投影覆盖主体。",
    "description": "斑驳光影打破平滑光面，在人物与地面织出自然律动，瞬间唤起盛夏午后与回忆质感。",
    "promptText": "斑驳树影与水波焦散 Dappled & Caustics：斑驳光影打破平滑光面，在人物与地面织出自然律动，瞬间唤起盛夏午后与回忆质感。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/dappled-light.jpg",
        "caption": "斑驳树影 Dappled Light 标准示例",
        "note": "穿过枝叶缝隙洒下的碎金光点"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-volumetric-light",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "丁达尔体积光 Volumetric",
    "dimensions": [
      "lighting"
    ],
    "tagline": "空气介质中被具象化的可见光柱",
    "summary": "光束穿透薄雾或尘埃。",
    "description": "体积光将看不见的光线转化为雕塑般的空间实体，带来神圣、宏大与令人震撼的临场深度。",
    "promptText": "丁达尔体积光 Volumetric：体积光将看不见的光线转化为雕塑般的空间实体，带来神圣、宏大与令人震撼的临场深度。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/lighting/volumetric-light.jpg",
        "caption": "丁达尔体积光 Volumetric 标准示例",
        "note": "空气介质中被具象化的可见光柱"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "ec-haze",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "薄雾空气感 Haze",
    "dimensions": [
      "lighting"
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
      },
      {
        "id": "merged-vs-mist",
        "url": "/vs-assets/atmosphere/mist.jpg",
        "caption": "轻霭薄雾 Mist · 合并参考",
        "note": "山水间流动的清透湿润空气感"
      },
      {
        "id": "merged-vs-fog",
        "url": "/vs-assets/atmosphere/fog.jpg",
        "caption": "浓雾 Fog · 合并参考",
        "note": "厚重低能见度包裹出神秘压迫感"
      },
      {
        "id": "merged-vs-dust-motes",
        "url": "/vs-assets/atmosphere/dust-motes.jpg",
        "caption": "浮尘光斑 Dust Motes · 合并参考",
        "note": "逆光中缓缓漂浮的金色微粒"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-photography-portra-400",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "柯达 Portra 400",
    "dimensions": [
      "color",
      "composition"
    ],
    "tagline": "柔润肤色与无惧过曝的人像标杆",
    "summary": "暖调低饱和且颗粒细腻的人像彩负，大过曝下依然肤色自然。",
    "description": "Portra 400 是人像摄影师的首选标准。它以柔和的饱和度、奶油般温润细腻的肤色还原以及惊人的高光宽容度闻名，即使大幅过曝也能保持通透雅致的日光空气感。",
    "promptText": "柯达 Portra 400：Portra 400 是人像摄影师的首选标准。它以柔和的饱和度、奶油般温润细腻的肤色还原以及惊人的高光宽容度闻名，即使大幅过曝也能保持通透雅致的日光空气感。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/colour-film/portra-400.jpg",
        "caption": "柯达 Portra 400 标准示例",
        "note": "柔润肤色与无惧过曝的人像标杆"
      },
      {
        "id": "merged-vs-photography-portra-800",
        "url": "/vs-assets/photography/colour-film/portra-800.jpg",
        "caption": "柯达 Portra 800 · 合并参考",
        "note": "弱光环境里依然温润鲜活的高感彩负"
      }
    ],
    "swatch": [
      "#D9B89C",
      "#E8D7C5",
      "#8DA399",
      "#38302A",
      "#C97B59"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 2,
      "chroma": 2,
      "stylization": 2
    },
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-photography-gold-200",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "柯达 Gold 200",
    "dimensions": [
      "color",
      "composition"
    ],
    "tagline": "金黄温暖满载记忆的家庭快照色",
    "summary": "平价、暖调偏黄且颗粒感明显的消费级彩负，极具家庭旧照亲切感。",
    "description": "柯达金 200 是大众最熟悉的胶片记忆。它带着标志性的金黄暖调、舒适柔和的明暗过渡与恰到好处的可见颗粒，无需刻意修饰就能唤起阳光午后与旧时家庭相册的温情。",
    "promptText": "柯达 Gold 200：柯达金 200 是大众最熟悉的胶片记忆。它带着标志性的金黄暖调、舒适柔和的明暗过渡与恰到好处的可见颗粒，无需刻意修饰就能唤起阳光午后与旧时家庭相册的温情。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/colour-film/gold-200.jpg",
        "caption": "柯达 Gold 200 标准示例",
        "note": "金黄温暖满载记忆的家庭快照色"
      },
      {
        "id": "merged-vs-photography-ultramax-400",
        "url": "/vs-assets/photography/colour-film/ultramax-400.jpg",
        "caption": "柯达 UltraMax 400 · 合并参考",
        "note": "浓郁暖黄与硬朗颗粒的街头活力"
      },
      {
        "id": "merged-vs-photography-ektar-100",
        "url": "/vs-assets/photography/colour-film/ektar-100.jpg",
        "caption": "柯达 Ektar 100 · 合并参考",
        "note": "比肩反转片的极致细腻与浓烈色彩"
      }
    ],
    "swatch": [
      "#D9A44A",
      "#E8C988",
      "#6B8596",
      "#2B2014",
      "#C45B3B"
    ],
    "colorProfile": {
      "temp": 4,
      "contrast": 3,
      "chroma": 3,
      "stylization": 2
    },
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-photography-pro-400h",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "富士 Pro 400H",
    "dimensions": [
      "color",
      "composition"
    ],
    "tagline": "过曝两档即显的薄荷青空气感",
    "summary": "色调清冷、暗部泛绿且高光呈淡薄荷白的彩负，常刻意过曝两档拍摄。",
    "description": "富士 Pro 400H 曾定义了二十一世纪一零年代的清新婚礼摄影审美。刻意过曝一至两档后，画面褪去厚重感，呈现出清透冷冽的青绿暗部与柔美淡薄荷白高光。",
    "promptText": "富士 Pro 400H：富士 Pro 400H 曾定义了二十一世纪一零年代的清新婚礼摄影审美。刻意过曝一至两档后，画面褪去厚重感，呈现出清透冷冽的青绿暗部与柔美淡薄荷白高光。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/colour-film/pro-400h.jpg",
        "caption": "富士 Pro 400H 标准示例",
        "note": "过曝两档即显的薄荷青空气感"
      },
      {
        "id": "merged-vs-photography-superia-400",
        "url": "/vs-assets/photography/colour-film/superia-400.jpg",
        "caption": "富士 Superia 400 · 合并参考",
        "note": "绿影青空的日系街头日常消费卷"
      }
    ],
    "swatch": [
      "#A3CFC6",
      "#DCEAE6",
      "#D9C8B8",
      "#334542",
      "#F2EFE9"
    ],
    "colorProfile": {
      "temp": 2,
      "contrast": 1,
      "chroma": 2,
      "stylization": 2
    },
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "ec-halation",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "CineStill 800T 霓虹红晕夜片",
    "dimensions": [
      "color",
      "composition"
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
      },
      {
        "id": "merged-vs-photography-cinestill-800t",
        "url": "/vs-assets/photography/colour-film/cinestill-800t.jpg",
        "caption": "CineStill 800T · 合并参考",
        "note": "霓虹高光晕染红光晕的夜色标志"
      }
    ],
    "swatch": [
      "#153B4A",
      "#E64538",
      "#296E78",
      "#08131A",
      "#F5A642"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 4,
      "chroma": 3,
      "stylization": 2
    },
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-photography-vision3-500t",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "柯达 Vision3 500T",
    "dimensions": [
      "color",
      "composition"
    ],
    "tagline": "纯正现代电影底片的宽广动态",
    "summary": "正统钨丝灯电影彩负，拥有极宽容度与细腻影调，且无额外光晕。",
    "description": "保留完整防光晕碳层的 Vision3 500T 展现了现代电影胶片的真正面貌。它没有夸张红晕，而是以极宽广的动态范围、稳健的中性冷调与极其顺滑的暗部层次容纳复杂光比。",
    "promptText": "柯达 Vision3 500T：保留完整防光晕碳层的 Vision3 500T 展现了现代电影胶片的真正面貌。它没有夸张红晕，而是以极宽广的动态范围、稳健的中性冷调与极其顺滑的暗部层次容纳复杂光比。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/colour-film/vision3-500t.jpg",
        "caption": "柯达 Vision3 500T 标准示例",
        "note": "纯正现代电影底片的宽广动态"
      },
      {
        "id": "merged-vs-photography-cinestill-50d",
        "url": "/vs-assets/photography/colour-film/cinestill-50d.jpg",
        "caption": "CineStill 50D · 合并参考",
        "note": "干净细腻且极少光晕的日光电影卷"
      }
    ],
    "swatch": [
      "#264252",
      "#C98A54",
      "#4B636E",
      "#0E171D",
      "#E8C496"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 3,
      "chroma": 3,
      "stylization": 2
    },
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-photography-kodachrome-64",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "柯达 Kodachrome 64",
    "dimensions": [
      "color",
      "composition"
    ],
    "tagline": "厚重红调与深黑暗部的传奇往日正片",
    "summary": "中灰温润厚实、红色深沉、蓝色克制且暗部迅速落入纯黑的传奇反转片。",
    "description": "Kodachrome 64 是人们脑海中最经典的二十世纪纪实彩色记忆。K-14 工艺赋予它深沉浓郁的红调、克制的蓝调与扎实纯黑暗部，质感如油画般厚重隽永。",
    "promptText": "柯达 Kodachrome 64：Kodachrome 64 是人们脑海中最经典的二十世纪纪实彩色记忆。K-14 工艺赋予它深沉浓郁的红调、克制的蓝调与扎实纯黑暗部，质感如油画般厚重隽永。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/slide-and-instant/kodachrome-64.jpg",
        "caption": "柯达 Kodachrome 64 标准示例",
        "note": "厚重红调与深黑暗部的传奇往日正片"
      },
      {
        "id": "merged-vs-photography-astia-100f",
        "url": "/vs-assets/photography/slide-and-instant/astia-100f.jpg",
        "caption": "富士 Astia 100F · 合并参考",
        "note": "所有反转片中最温柔的肤色与低反差"
      },
      {
        "id": "merged-vs-photography-provia-100f",
        "url": "/vs-assets/photography/slide-and-instant/provia-100f.jpg",
        "caption": "富士 Provia 100F · 合并参考",
        "note": "忠实还原肉眼所见的精准中性正片"
      },
      {
        "id": "merged-vs-photography-ektachrome-e100",
        "url": "/vs-assets/photography/slide-and-instant/ektachrome-e100.jpg",
        "caption": "柯达 Ektachrome E100 · 合并参考",
        "note": "微冷洁净且颗粒极细的现代正片"
      }
    ],
    "swatch": [
      "#B8352A",
      "#D9A752",
      "#2E5470",
      "#1C1412",
      "#E8D6B8"
    ],
    "colorProfile": {
      "temp": 4,
      "contrast": 4,
      "chroma": 3,
      "stylization": 3
    },
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-photography-velvia-50",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "富士 Velvia 50",
    "dimensions": [
      "color",
      "composition"
    ],
    "tagline": "浓墨重彩的风光摄影饱和度神话",
    "summary": "饱和度极致的低感反转片，绿调浓烈、红棕厚重、暗部微冷且反差强。",
    "description": "1990 年诞生的 Velvia 50 曾统治整整一代风光摄影。它以极低的宽容度换取了令人屏息的极端艳丽色彩——深邃冷峻的蓝、厚重爆发的红与饱满翡翠绿，看一眼便难以忘怀。",
    "promptText": "富士 Velvia 50：1990 年诞生的 Velvia 50 曾统治整整一代风光摄影。它以极低的宽容度换取了令人屏息的极端艳丽色彩——深邃冷峻的蓝、厚重爆发的红与饱满翡翠绿，看一眼便难以忘怀。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/slide-and-instant/velvia-50.jpg",
        "caption": "富士 Velvia 50 标准示例",
        "note": "浓墨重彩的风光摄影饱和度神话"
      }
    ],
    "swatch": [
      "#1F7A4C",
      "#2466A6",
      "#D94338",
      "#0D1E1C",
      "#F2B830"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 4,
      "chroma": 4,
      "stylization": 2
    },
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-photography-tri-x-400",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "银盐黑白胶片颗粒 Tri-X 400",
    "dimensions": [
      "color",
      "composition"
    ],
    "tagline": "新闻纪实的硬朗反差与凌厉颗粒",
    "summary": "颗粒粗犷锐利、反差硬朗，可迫冲至 1600 的经典黑白卷。",
    "description": "Tri-X 400 定义了街头与新闻摄影的黄金时代。它拥有扎实锐利的传统颗粒、紧实饱满的明暗反差与强大的迫冲潜力，能为人文和街头影像注入鲜活的力量感与时代肌理。",
    "promptText": "银盐黑白胶片颗粒 Tri-X 400：Tri-X 400 定义了街头与新闻摄影的黄金时代。它拥有扎实锐利的传统颗粒、紧实饱满的明暗反差与强大的迫冲潜力，能为人文和街头影像注入鲜活的力量感与时代肌理。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/black-and-white-film/tri-x-400.jpg",
        "caption": "柯达 Tri-X 400 标准示例",
        "note": "新闻纪实的硬朗反差与凌厉颗粒"
      },
      {
        "id": "merged-vs-photography-acros-100",
        "url": "/vs-assets/photography/black-and-white-film/acros-100.jpg",
        "caption": "富士 Acros 100 · 合并参考",
        "note": "极细颗粒与平缓反差的夜拍利器"
      },
      {
        "id": "merged-vs-photography-delta-3200",
        "url": "/vs-assets/photography/black-and-white-film/delta-3200.jpg",
        "caption": "伊尔福 Delta 3200 · 合并参考",
        "note": "粗犷团簇颗粒与暗光迫冲美学"
      },
      {
        "id": "merged-vs-photography-double-x-5222",
        "url": "/vs-assets/photography/black-and-white-film/double-x-5222.jpg",
        "caption": "柯达 Double-X 5222 · 合并参考",
        "note": "经典银幕黑白电影的深邃胶片质感"
      },
      {
        "id": "merged-vs-photography-fp4-plus",
        "url": "/vs-assets/photography/black-and-white-film/fp4-plus.jpg",
        "caption": "伊尔福 FP4 Plus · 合并参考",
        "note": "均衡细腻的日光万能传统黑白卷"
      },
      {
        "id": "merged-vs-photography-hp5-plus",
        "url": "/vs-assets/photography/black-and-white-film/hp5-plus.jpg",
        "caption": "伊尔福 HP5 Plus · 合并参考",
        "note": "宽容度极高的经典全能400度黑白"
      },
      {
        "id": "merged-vs-photography-pan-f-plus-50",
        "url": "/vs-assets/photography/black-and-white-film/pan-f-plus-50.jpg",
        "caption": "伊尔福 Pan F Plus 50 · 合并参考",
        "note": "近乎无颗粒的高反差极致细腻卷"
      },
      {
        "id": "merged-vs-photography-tmax-100",
        "url": "/vs-assets/photography/black-and-white-film/tmax-100.jpg",
        "caption": "柯达 T-Max 100 · 合并参考",
        "note": "扁平颗粒造就的极致锐利与纯净"
      },
      {
        "id": "merged-vs-film-grain",
        "url": "/vs-assets/in-camera-effects/film-grain.jpg",
        "caption": "胶片颗粒 Film Grain · 合并参考",
        "note": "均匀细密的有机银盐呼吸感"
      },
      {
        "id": "merged-vs-photography-pull-processing",
        "url": "/vs-assets/photography/darkroom-and-process/pull-processing.jpg",
        "caption": "减感冲洗 Pull Processing · 合并参考",
        "note": "降感显影换取柔和反差与高光细节"
      },
      {
        "id": "merged-vs-photography-push-processing",
        "url": "/vs-assets/photography/darkroom-and-process/push-processing.jpg",
        "caption": "迫冲增感 Push Processing · 合并参考",
        "note": "暗光极限下逼出的硬朗对比与粗颗粒"
      }
    ],
    "swatch": [
      "#242426",
      "#707075",
      "#B8B8BD",
      "#0A0A0C",
      "#EDEDEF"
    ],
    "colorProfile": {
      "temp": 2,
      "contrast": 4,
      "chroma": 1,
      "stylization": 2
    },
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-light-leak",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "过期漏光与实验暗房烧边 Light Leak",
    "dimensions": [
      "color",
      "composition"
    ],
    "tagline": "胶片边缘溢出的琥珀与洋红光晕",
    "summary": "意外曝光带来的温暖复古印记。",
    "description": "漏光打破严谨的画面边界，在转场与记忆片段中洒下温暖、怀旧而富有生命力的偶然光彩。",
    "promptText": "过期漏光与实验暗房烧边 Light Leak：漏光打破严谨的画面边界，在转场与记忆片段中洒下温暖、怀旧而富有生命力的偶然光彩。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/light-leak.jpg",
        "caption": "漏光烧边 Light Leak 标准示例",
        "note": "胶片边缘溢出的琥珀与洋红光晕"
      },
      {
        "id": "merged-vs-photography-expired-film",
        "url": "/vs-assets/photography/darkroom-and-process/expired-film.jpg",
        "caption": "过期胶卷 Expired Film · 合并参考",
        "note": "时光氧化留下的偏色迷雾与斑驳"
      },
      {
        "id": "merged-vs-photography-film-soup",
        "url": "/vs-assets/photography/darkroom-and-process/film-soup.jpg",
        "caption": "泡卷工艺 Film Soup · 合并参考",
        "note": "酸碱溶液侵蚀乳剂的狂野肌理"
      },
      {
        "id": "merged-vs-photography-solarisation",
        "url": "/vs-assets/photography/darkroom-and-process/solarisation.jpg",
        "caption": "中途曝光法 Solarisation · 合并参考",
        "note": "暗房二次闪光勾勒的半反转银边"
      },
      {
        "id": "merged-vs-photography-harman-phoenix",
        "url": "/vs-assets/photography/colour-film/harman-phoenix.jpg",
        "caption": "哈曼凤凰 Harman Phoenix · 合并参考",
        "note": "高反差强红偏与实验性粗颗粒彩负"
      }
    ],
    "swatch": [
      "#E65524",
      "#F5A638",
      "#6B2B38",
      "#1C1114",
      "#FFE08A"
    ],
    "colorProfile": {
      "temp": 4,
      "contrast": 3,
      "chroma": 4,
      "stylization": 4
    },
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-photography-polaroid-sx-70",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "宝丽来与拍立得白框直闪 Polaroid",
    "dimensions": [
      "color",
      "lighting"
    ],
    "tagline": "柔和暖调与低反差的方形怀旧白框",
    "summary": "方形白框低感即时相纸，呈柔美暖调、低反差且高光过渡极其温和。",
    "description": "1972 年随折叠旗舰相机同步问世的 SX-70 相纸，是即时成像中最富诗意的一支。极低感光度带来了如褪色油画般温润偏黄的柔和色调与温和不过曝的高光，复古文艺感十足。",
    "promptText": "宝丽来与拍立得白框直闪 Polaroid：1972 年随折叠旗舰相机同步问世的 SX-70 相纸，是即时成像中最富诗意的一支。极低感光度带来了如褪色油画般温润偏黄的柔和色调与温和不过曝的高光，复古文艺感十足。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/slide-and-instant/polaroid-sx-70.jpg",
        "caption": "宝丽来 Polaroid SX-70 标准示例",
        "note": "柔和暖调与低反差的方形怀旧白框"
      },
      {
        "id": "merged-vs-photography-polaroid-600",
        "url": "/vs-assets/photography/slide-and-instant/polaroid-600.jpg",
        "caption": "宝丽来 Polaroid 600 · 合并参考",
        "note": "硬朗闪光切开暗背景的八十年代即时感"
      },
      {
        "id": "merged-vs-photography-instax-mini",
        "url": "/vs-assets/photography/slide-and-instant/instax-mini.jpg",
        "caption": "富士 Instax Mini 拍立得 · 合并参考",
        "note": "信用卡尺寸下的明快色调与直闪白框"
      },
      {
        "id": "merged-vs-photography-disposable-camera",
        "url": "/vs-assets/photography/camera-and-format/disposable-camera.jpg",
        "caption": "一次性胶片相机 Disposable Camera · 合并参考",
        "note": "塑料定焦与直闪带来的随性快照"
      }
    ],
    "swatch": [
      "#C9B8A3",
      "#8CA39E",
      "#E8E1D5",
      "#3B342E",
      "#D98666"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 2,
      "chroma": 2,
      "stylization": 3
    },
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-photography-redscale",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "红鳞胶片 Redscale",
    "dimensions": [
      "color",
      "composition"
    ],
    "tagline": "反装底片滤出的炽烈红橙末日色调",
    "summary": "将彩负反面装入相机，光线穿透橙色片基后让全片染上浓烈红橙色。",
    "description": "利用彩负片基自带的橙色色罩，反装后的光线先被片基过滤才抵达感色层。蓝色光谱被大量拦截，成片呈现出如火星地表或末日余晖般炽热浓郁的红、橙与琥珀影调。",
    "promptText": "红鳞胶片 Redscale：利用彩负片基自带的橙色色罩，反装后的光线先被片基过滤才抵达感色层。蓝色光谱被大量拦截，成片呈现出如火星地表或末日余晖般炽热浓郁的红、橙与琥珀影调。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/darkroom-and-process/redscale.jpg",
        "caption": "红鳞胶片 Redscale 标准示例",
        "note": "反装底片滤出的炽烈红橙末日色调"
      }
    ],
    "swatch": [
      "#B83214",
      "#E87A24",
      "#6E1A0B",
      "#210804",
      "#F7C959"
    ],
    "colorProfile": {
      "temp": 4,
      "contrast": 4,
      "chroma": 4,
      "stylization": 4
    },
    "mixedCategory": "optics_atmo"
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
    "motionOnly": true,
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
    ],
    "swatch": [
      "#2452B8",
      "#D92B6B",
      "#1FA89A",
      "#0D0E24",
      "#F2C94C"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 3,
      "chroma": 4,
      "stylization": 4
    },
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-colour-primary-gel-wash",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "三原色片光洗礼 Primary Gel Wash",
    "dimensions": [
      "color",
      "lighting"
    ],
    "tagline": "暗室中用纯色灯光硬切出的立体空间",
    "summary": "在漆黑空间内打入高饱和纯色色片光，让每面墙体各自承接独立色相。",
    "description": "不依赖繁复布景，仅靠红绿蓝等高纯度彩色光束便能强行切割出强烈的纵深与情绪对立。极具先锋舞台感与张力，广泛用于现代舞美、MV 拍摄及潮流大片。",
    "promptText": "三原色片光洗礼 Primary Gel Wash：不依赖繁复布景，仅靠红绿蓝等高纯度彩色光束便能强行切割出强烈的纵深与情绪对立。极具先锋舞台感与张力，广泛用于现代舞美、MV 拍摄及潮流大片。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/screen/primary-gel-wash.jpg",
        "caption": "三原色片光洗礼 Primary Gel Wash 标准示例",
        "note": "暗室中用纯色灯光硬切出的立体空间"
      }
    ],
    "swatch": [
      "#D92638",
      "#1F52D9",
      "#24B86B",
      "#0B0A14",
      "#F2D438"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 4,
      "chroma": 4,
      "stylization": 4
    },
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-film-noir",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "黑色电影 Film Noir",
    "dimensions": [
      "lighting",
      "color"
    ],
    "tagline": "硬调阴影与百叶窗条纹交织的罪恶夜色",
    "summary": "以极高反差的硬光、百叶窗斜影与雨夜构成经典的暗黑视觉。",
    "description": "黑色电影吝啬地只照亮半张脸，让大半个画框沉入伸手不见五指的黑夜。湿漉漉的柏油路、烟雾与利刃般的百叶窗阴影，共同勾勒出宿命、背叛与道德灰区。",
    "promptText": "黑色电影 Film Noir：黑色电影吝啬地只照亮半张脸，让大半个画框沉入伸手不见五指的黑夜。湿漉漉的柏油路、烟雾与利刃般的百叶窗阴影，共同勾勒出宿命、背叛与道德灰区。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/film-noir.jpg",
        "caption": "黑色电影 Film Noir 标准示例",
        "note": "硬调阴影与百叶窗条纹交织的罪恶夜色"
      },
      {
        "id": "merged-vs-noir",
        "url": "/vs-assets/viral-looks/noir.jpg",
        "caption": "经典黑白黑色电影 Noir · 合并参考",
        "note": "极致黑白比配给下的冷酷光影救赎"
      }
    ],
    "swatch": [
      "#1A1A1D",
      "#525259",
      "#A3A3AD",
      "#050507",
      "#F2F2F5"
    ],
    "colorProfile": {
      "temp": 1,
      "contrast": 4,
      "chroma": 1,
      "stylization": 2
    },
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-neo-noir",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "新黑色电影 Neo Noir",
    "dimensions": [
      "lighting",
      "color"
    ],
    "tagline": "霓虹色温重构经典黑白罪案光影",
    "summary": "沿袭黑色电影的重阴影结构，用冷艳霓虹替代昔日黑白硬光。",
    "description": "新黑色电影保留了高反差硬调阴影与宿命孤独感，但将黑白胶片升级为品红、青蓝或钠灯黄的都市霓虹。湿街倒影里的高饱和色块，令现代罪恶显得既摩登又腐朽。",
    "promptText": "新黑色电影 Neo Noir：新黑色电影保留了高反差硬调阴影与宿命孤独感，但将黑白胶片升级为品红、青蓝或钠灯黄的都市霓虹。湿街倒影里的高饱和色块，令现代罪恶显得既摩登又腐朽。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/neo-noir.jpg",
        "caption": "新黑色电影 Neo Noir 标准示例",
        "note": "霓虹色温重构经典黑白罪案光影"
      }
    ],
    "swatch": [
      "#142847",
      "#C92A54",
      "#214A5E",
      "#060A14",
      "#F2A649"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 4,
      "chroma": 3,
      "stylization": 2
    },
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-tech-noir",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "科技黑色 Tech Noir",
    "dimensions": [
      "lighting",
      "color"
    ],
    "tagline": "冷冽屏幕微光取代路灯的近未来黑夜",
    "summary": "将黑色电影的硬调阴影移入满是机器与屏幕微光的近未来。",
    "description": "老式侦探办公室换成了潮湿拥挤的赛博贫民窟，硬光源变成了显示器、全息投影与警灯的冷幽微光。高科技的冰冷精密与人性的腐败堕落在深沉暗影中激烈厮杀。",
    "promptText": "科技黑色 Tech Noir：老式侦探办公室换成了潮湿拥挤的赛博贫民窟，硬光源变成了显示器、全息投影与警灯的冷幽微光。高科技的冰冷精密与人性的腐败堕落在深沉暗影中激烈厮杀。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/tech-noir.jpg",
        "caption": "科技黑色 Tech Noir 标准示例",
        "note": "冷冽屏幕微光取代路灯的近未来黑夜"
      }
    ],
    "swatch": [
      "#0D2638",
      "#24A6B8",
      "#B82E6B",
      "#050C14",
      "#8CEAF2"
    ],
    "colorProfile": {
      "temp": 1,
      "contrast": 4,
      "chroma": 3,
      "stylization": 4
    },
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-blockbuster-gloss",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "好莱坞商业光泽 Blockbuster Gloss",
    "dimensions": [
      "lighting",
      "color"
    ],
    "tagline": "高预算工业精修的无瑕商业大片感",
    "summary": "全片用光考究、调色饱和精致，每寸材质皆具大片光泽。",
    "description": "从皮肤高光到背景烟雾都经过精密的影视工业打磨，对比饱满、青橙分离或通透锐利，几乎抹去了现实中的粗粝与混乱。它传递出扑面而来的高制作规格与商业统治力。",
    "promptText": "好莱坞商业光泽 Blockbuster Gloss：从皮肤高光到背景烟雾都经过精密的影视工业打磨，对比饱满、青橙分离或通透锐利，几乎抹去了现实中的粗粝与混乱。它传递出扑面而来的高制作规格与商业统治力。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/blockbuster-gloss.jpg",
        "caption": "好莱坞商业光泽 Blockbuster Gloss 标准示例",
        "note": "高预算工业精修的无瑕商业大片感"
      },
      {
        "id": "merged-vs-magazine",
        "url": "/vs-assets/viral-looks/magazine.jpg",
        "caption": "时尚杂志大片 Magazine · 合并参考",
        "note": "精密造型的封面级光影与高冷态度"
      }
    ],
    "swatch": [
      "#1B4B66",
      "#D9863B",
      "#3B667A",
      "#0A1621",
      "#F5C484"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 3,
      "chroma": 3,
      "stylization": 1
    },
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-ultraviolet",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "紫外荧光暗黑 Ultraviolet",
    "dimensions": [
      "color",
      "lighting"
    ],
    "tagline": "纯黑暗夜里幽紫激发出耀眼荧光异色",
    "summary": "紫外暗光照明下，深黑底色中的白色衣物与荧光颜料耀眼绽放。",
    "description": "在近乎全黑的环境中唯有紫光暗涌，令普通色彩悉数隐形，只允许纯白织物、牙齿与特定荧光涂鸦幽幽发亮。这种极具迷幻电音派对与夜店异域感的视觉筛选，自带超脱常规的狂热魔力。",
    "promptText": "紫外荧光暗黑 Ultraviolet：在近乎全黑的环境中唯有紫光暗涌，令普通色彩悉数隐形，只允许纯白织物、牙齿与特定荧光涂鸦幽幽发亮。这种极具迷幻电音派对与夜店异域感的视觉筛选，自带超脱常规的狂热魔力。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/ultraviolet.jpg",
        "caption": "紫外荧光暗黑 Ultraviolet 标准示例",
        "note": "纯黑暗夜里幽紫激发出耀眼荧光异色"
      }
    ],
    "swatch": [
      "#4A1FA8",
      "#B826E6",
      "#241459",
      "#09041A",
      "#5CE6FF"
    ],
    "colorProfile": {
      "temp": 1,
      "contrast": 4,
      "chroma": 4,
      "stylization": 4
    },
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-2000s-paparazzi",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "千禧狗仔闪光灯 2000s Paparazzi",
    "dimensions": [
      "lighting",
      "color",
      "composition"
    ],
    "tagline": "硬调直闪揭开名流夜生活粗粝真相",
    "summary": "在暗夜中使用机顶硬闪光灯直打，抓拍出毫无准备的仓促质感。",
    "description": "强硬的机顶直闪将前景人脸拍得惨白泛油、背后夜色瞬间压死，再配上一丝红眼与狼狈躲闪的微表情。这种毫不讲究美化的突袭抓拍感，精准复刻了千禧年初小报娱乐的野生狂野。",
    "promptText": "千禧狗仔闪光灯 2000s Paparazzi：强硬的机顶直闪将前景人脸拍得惨白泛油、背后夜色瞬间压死，再配上一丝红眼与狼狈躲闪的微表情。这种毫不讲究美化的突袭抓拍感，精准复刻了千禧年初小报娱乐的野生狂野。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/2000s-paparazzi.jpg",
        "caption": "千禧狗仔闪光灯 2000s Paparazzi 标准示例",
        "note": "硬调直闪揭开名流夜生活粗粝真相"
      }
    ],
    "swatch": [
      "#C9C4B8",
      "#2B2B30",
      "#8C7A6B",
      "#0A0A0D",
      "#FFFFFF"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 4,
      "chroma": 2,
      "stylization": 2
    },
    "mixedCategory": "optics_atmo"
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
      },
      {
        "id": "merged-vs-wet-down",
        "url": "/vs-assets/atmosphere/wet-down.jpg",
        "caption": "湿地面反光 Wet-Down · 合并参考",
        "note": "刻意淋湿路面拉出电影级镜像光泽"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-figure-ground",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "构图",
    "label": "图底分离 Figure Ground",
    "dimensions": [
      "composition",
      "lighting"
    ],
    "tagline": "靠光影明暗把主体从背景剥离",
    "summary": "主体与后方背景形成清晰区隔，一眼即可准确辨识。",
    "description": "如果主体与环境黏连在一起，视线便会迷失在杂乱中。利用明暗反差、色彩冷暖或浅景深虚化将“图”从“底”中干净剥离，是一切稳健构图的基石。",
    "promptText": "图底分离 Figure Ground：如果主体与环境黏连在一起，视线便会迷失在杂乱中。利用明暗反差、色彩冷暖或浅景深虚化将“图”从“底”中干净剥离，是一切稳健构图的基石。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/composition/figure-ground.jpg",
        "caption": "图底分离 Figure Ground 标准示例",
        "note": "靠光影明暗把主体从背景剥离"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-shadow-box",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "暗影盒层次 Shadow Box",
    "dimensions": [
      "lighting",
      "composition"
    ],
    "tagline": "深邃暗框内唯有主受光区宛如神龛",
    "summary": "主体被置入四周漆黑的受光框口之中，形成盒子般的深邃纵深。",
    "description": "主体站在黑暗包裹的方寸光亮里，四周一切细节尽数隐入墨色阴影。画框仿佛变成了一个立体的舞台暗箱，既赋予人物戏剧独白般的孤绝地位，又极度提纯了构图纯粹度。",
    "promptText": "暗影盒层次 Shadow Box：主体站在黑暗包裹的方寸光亮里，四周一切细节尽数隐入墨色阴影。画框仿佛变成了一个立体的舞台暗箱，既赋予人物戏剧独白般的孤绝地位，又极度提纯了构图纯粹度。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/shadow-box.jpg",
        "caption": "暗影盒层次 Shadow Box 标准示例",
        "note": "深邃暗框内唯有主受光区宛如神龛"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-product",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "景别",
    "label": "产品景别 Product",
    "dimensions": [
      "composition",
      "lighting"
    ],
    "tagline": "极尽打磨只为静物加冕的商业凝视",
    "summary": "以绝对主角姿态框定并精雕细琢地打亮一件器物本身。",
    "description": "画面里没有任何多余事物敢与这件物品争抢视线，每一条金属倒角、玻璃折射与液体飞沫都被打光和微距镜头捧上神坛。这就是把工业商品拍出欲望与神性的商业摄影语法。",
    "promptText": "产品景别 Product：画面里没有任何多余事物敢与这件物品争抢视线，每一条金属倒角、玻璃折射与液体飞沫都被打光和微距镜头捧上神坛。这就是把工业商品拍出欲望与神性的商业摄影语法。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/product.mp4",
        "caption": "产品景别 Product 标准示例",
        "note": "极尽打磨只为静物加冕的商业凝视"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "ec-distortions",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "光学畸变 Distortions",
    "dimensions": [
      "composition",
      "lighting"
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
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-photography-pinhole",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "针孔摄影 Pinhole",
    "dimensions": [
      "composition",
      "lighting"
    ],
    "tagline": "无镜头全柔焦的漫长时光显影",
    "summary": "摒弃光学镜片仅靠小孔成像，画面全景深柔焦且曝光动辄数分钟。",
    "description": "针孔相机没有玻璃镜片，光线穿过微孔直接投影到底片上。全画幅呈现均等的柔雾锐度与无限景深，动辄数分钟的长曝光将流动的人群化为虚影，留下时间沉淀的静谧。",
    "promptText": "针孔摄影 Pinhole：针孔相机没有玻璃镜片，光线穿过微孔直接投影到底片上。全画幅呈现均等的柔雾锐度与无限景深，动辄数分钟的长曝光将流动的人群化为虚影，留下时间沉淀的静谧。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/camera-and-format/pinhole.jpg",
        "caption": "针孔摄影 Pinhole 标准示例",
        "note": "无镜头全柔焦的漫长时光显影"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-photography-holga",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "霍尔加塑料相机 Holga",
    "dimensions": [
      "composition",
      "color"
    ],
    "tagline": "暗角漏光与随缘曝光的玩具中画幅",
    "summary": "塑料镜片 120 相机，兼具暗角、中心微锐、漏光与随缘曝光。",
    "description": "Holga 用廉价塑料机身承载 120 中画幅胶卷，仅中心略具清晰度，四周则向暗角、柔焦与随机漏光坍缩。这种反工业标准的偶发性，恰好成就了梦幻迷离的 Lomo 诗意。",
    "promptText": "霍尔加塑料相机 Holga：Holga 用廉价塑料机身承载 120 中画幅胶卷，仅中心略具清晰度，四周则向暗角、柔焦与随机漏光坍缩。这种反工业标准的偶发性，恰好成就了梦幻迷离的 Lomo 诗意。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/photography/camera-and-format/holga.jpg",
        "caption": "霍尔加塑料相机 Holga 标准示例",
        "note": "暗角漏光与随缘曝光的玩具中画幅"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "ec-light-flash",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "强光爆闪 Light Flash",
    "dimensions": [
      "lighting"
    ],
    "tagline": "瞬间高亮闪光或爆闪频闪切割暗场，制造强烈情绪震颤",
    "summary": "瞬间高亮闪光或爆闪频闪切割暗场，制造强烈情绪震颤",
    "description": "瞬间高亮闪光或爆闪频闪切割暗场，制造强烈情绪震颤",
    "promptText": "强光爆闪 Light Flash：瞬间高亮闪光或爆闪频闪切割暗场，制造强烈情绪震颤",
    "motionOnly": true,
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
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-superstar",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "巨星闪光灯矩阵 Superstar",
    "dimensions": [
      "lighting"
    ],
    "tagline": "万众瞩目下镁光灯齐闪的荣耀窒息感",
    "summary": "成排记者闪光灯齐齐对着镇定自若的主角爆裂闪烁，构筑强压气场。",
    "description": "密密麻麻的冷白爆闪灯墙本身就替观众说尽了一切：此刻全世界都在死死盯着你。刺目的白光不断冲击主角从容（或脆弱）的面孔，极具名利场红毯巅峰与现代名望异化的双面戏剧性。",
    "promptText": "巨星闪光灯矩阵 Superstar：密密麻麻的冷白爆闪灯墙本身就替观众说尽了一切：此刻全世界都在死死盯着你。刺目的白光不断冲击主角从容（或脆弱）的面孔，极具名利场红毯巅峰与现代名望异化的双面戏剧性。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/superstar.jpg",
        "caption": "巨星闪光灯矩阵 Superstar 标准示例",
        "note": "万众瞩目下镁光灯齐闪的荣耀窒息感"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-random-glow",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "散落暖光焦外圆斑 Random Glow",
    "dimensions": [
      "composition",
      "lighting"
    ],
    "tagline": "高低远近浮动的暖色光晕包裹梦境",
    "summary": "无数散落的暖色灯珠遍布远近空间，在浅景深下化作迷离光斑。",
    "description": "大大小小的暖黄光源错落悬挂在从镜头前几厘米到远景的各个纵深层，在浅景深下溶成柔和摇曳的圆形焦外光斑。它像一层金色的温暖迷雾包裹住主体，自带节日狂欢或温柔记忆滤镜。",
    "promptText": "散落暖光焦外圆斑 Random Glow：大大小小的暖黄光源错落悬挂在从镜头前几厘米到远景的各个纵深层，在浅景深下溶成柔和摇曳的圆形焦外光斑。它像一层金色的温暖迷雾包裹住主体，自带节日狂欢或温柔记忆滤镜。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/random-glow.jpg",
        "caption": "散落暖光焦外圆斑 Random Glow 标准示例",
        "note": "高低远近浮动的暖色光晕包裹梦境"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-pearl-earring",
    "tier": "mixed",
    "group": "light",
    "groupLabel": "布光",
    "label": "古典窗光肖像 Pearl Earring",
    "dimensions": [
      "lighting",
      "artStyle"
    ],
    "tagline": "黑底单侧柔和窗光凝注出的油画神韵",
    "summary": "深沉暗底衬托下，一束侧方柔光如古典窗光般精准照亮人物面庞。",
    "description": "如维米尔名画般将背景沉入纯粹深暗，唯有一侧窗光温柔滑过鼻梁与眼眸，在耳畔或眼角留下一枚晶莹高光点。摒除一切现代噪点后，极度纯净的光影将瞬间神态定格为永恒古典美。",
    "promptText": "古典窗光肖像 Pearl Earring：如维米尔名画般将背景沉入纯粹深暗，唯有一侧窗光温柔滑过鼻梁与眼眸，在耳畔或眼角留下一枚晶莹高光点。摒除一切现代噪点后，极度纯净的光影将瞬间神态定格为永恒古典美。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/pearl-earring.jpg",
        "caption": "古典窗光肖像 Pearl Earring 标准示例",
        "note": "黑底单侧柔和窗光凝注出的油画神韵"
      }
    ],
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-mirror-reflection-angle",
    "label": "镜中反射机位 Mirror Reflection",
    "group": "lens",
    "tier": "mixed",
    "dimensions": [
      "composition",
      "lighting"
    ],
    "needsAsset": true,
    "promptText": "Mirror reflection camera angle capturing the subject indirectly through a bathroom mirror, rear-view mirror, or glass reflection, layered duality and introspective psychological framing",
    "demos": [
      {
        "url": "/vs-assets/composition/frame-in-frame.jpg",
        "caption": "镜中反射机位（待补专用素材）",
        "id": "vs-mirror-reflection-angle-d1",
        "note": "镜中反射机位（待补专用素材）"
      }
    ],
    "groupLabel": "机位",
    "tagline": "机位",
    "summary": "镜中反射机位",
    "description": "Mirror reflection camera angle capturing the subject indirectly through a bathroom mirror, rear-view mirror, or glass reflection, layered duality and introspective psychological framing",
    "mixedCategory": "optics_atmo"
  },
  {
    "id": "vs-cctv-angle",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "机位",
    "label": "监控高角视点 CCTV Angle",
    "dimensions": [
      "composition"
    ],
    "tagline": "墙角高悬广角俯视的冷漠机械凝视",
    "summary": "模拟天花板墙角固定安防摄像头的高位斜俯广角，注入窥视、冷峻与临场悬疑感",
    "description": "机位固定于室内或巷道高处墙角，以略带广角畸变的冷峻斜俯视角锁定下方空间，天然带有第三者监控记录的冰冷客观与悬疑氛围。",
    "promptText": "监控高角视点 CCTV Angle：摄影机高悬于墙角或天花板边缘，以固定广角斜向俯拍下方人物与空间，呈现出冰冷客观的安防监控凝视感",
    "needsAsset": true,
    "demos": [
      {
        "id": "placeholder",
        "url": "/eyecandy-assets/high-angle/cover.mp4",
        "caption": "监控高角视点 CCTV Angle · 待替换占位素材",
        "note": "新增词条临时占位，请在 /style-audit 中替换专属素材"
      }
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-probe-macro",
    "label": "探针微距穿梭 Probe Macro",
    "group": "lens",
    "tier": "mixed",
    "dimensions": [
      "composition"
    ],
    "needsAsset": true,
    "promptText": "Laowa-style wide-angle probe macro lens gliding inches from tiny textures and miniature crevices while preserving wide environmental context in the background, hyper-tactile commercial micro-world perspective",
    "demos": [
      {
        "url": "/vs-assets/lenses/macro.jpg",
        "caption": "探针微距穿梭（待补专用素材）",
        "id": "vs-probe-macro-d1",
        "note": "探针微距穿梭（待补专用素材）"
      }
    ],
    "groupLabel": "镜头",
    "tagline": "空间宽窄与畸变",
    "summary": "探针微距穿梭",
    "description": "Laowa-style wide-angle probe macro lens gliding inches from tiny textures and miniature crevices while preserving wide environmental context in the background, hyper-tactile commercial micro-world perspective",
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-walk-and-talk",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "边走边聊 Walk and Talk",
    "dimensions": [
      "movement"
    ],
    "tagline": "随行进同步推进的高密度对白",
    "summary": "持续倒退跟拍行进中的角色。",
    "description": "通过不间断的走廊穿梭与快节奏对话，赋予看似静态的台词以令人振奋的行进动力。",
    "promptText": "边走边聊 Walk and Talk：通过不间断的走廊穿梭与快节奏对话，赋予看似静态的台词以令人振奋的行进动力。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/walk-and-talk.mp4",
        "caption": "边走边聊 Walk and Talk 标准示例",
        "note": "随行进同步推进的高密度对白"
      }
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "ec-double-dolly",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "双轨漂浮 Double Dolly",
    "dimensions": [
      "movement"
    ],
    "tagline": "斯派克·李式主体与摄影机同轨同步移动，呈现超现实悬浮感",
    "summary": "斯派克·李式主体与摄影机同轨同步移动，呈现超现实悬浮感",
    "description": "斯派克·李式主体与摄影机同轨同步移动，呈现超现实悬浮感",
    "promptText": "双轨漂浮 Double Dolly：斯派克·李式主体与摄影机同轨同步移动，呈现超现实悬浮感",
    "motionOnly": true,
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
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "ec-floating",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "失重悬浮 Floating",
    "dimensions": [
      "movement"
    ],
    "tagline": "镜头轻盈飘浮游移于空中或水下，营造梦境般失重诗意",
    "summary": "镜头轻盈飘浮游移于空中或水下，营造梦境般失重诗意",
    "description": "镜头轻盈飘浮游移于空中或水下，营造梦境般失重诗意",
    "promptText": "失重悬浮 Floating：镜头轻盈飘浮游移于空中或水下，营造梦境般失重诗意",
    "motionOnly": true,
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
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-robo-arm",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "高速工业机械臂 Bolt Robo-Arm",
    "dimensions": [
      "movement"
    ],
    "tagline": "超越人类极限的精准爆裂轨迹",
    "summary": "编程控制的超高速曲线运镜。",
    "description": "机械臂在商业产品与大片特效中实现毫米级可重复的急速甩镜与环绕，精准冷冽。",
    "promptText": "高速工业机械臂 Bolt Robo-Arm：机械臂在商业产品与大片特效中实现毫米级可重复的急速甩镜与环绕，精准冷冽。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/robo-arm.mp4",
        "caption": "高速机械臂 Robo-Arm 标准示例",
        "note": "超越人类极限的精准爆裂轨迹"
      },
      {
        "id": "merged-vs-bolt-cam",
        "url": "/vs-assets/camera-movement/bolt-cam.mp4",
        "caption": "高速机械臂 Bolt Bolt Cam · 合并参考",
        "note": "超越人力极限的毫米级狂飙轨迹"
      }
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "ec-voyeur",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "构图",
    "label": "窥视遮挡构图 Voyeur",
    "dimensions": [
      "composition"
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
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-trunk-shot",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "机位",
    "label": "后备箱仰拍 Trunk Shot",
    "dimensions": [
      "composition"
    ],
    "tagline": "狭小暗框内的极低俯视反打",
    "summary": "模仿从后备箱向外仰拍角色。",
    "description": "由昆汀标志性运用而闻名，后备箱仰拍结合暗色前景框与强低角度，瞬间建立压迫感与黑色幽默。",
    "promptText": "后备箱仰拍 Trunk Shot：由昆汀标志性运用而闻名，后备箱仰拍结合暗色前景框与强低角度，瞬间建立压迫感与黑色幽默。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-angles/trunk-shot.jpg",
        "caption": "后备箱仰拍 Trunk Shot 标准示例",
        "note": "狭小暗框内的极低俯视反打"
      }
    ],
    "mixedCategory": "rig_motion"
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
    "motionOnly": true,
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
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-establishing-shot",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "景别",
    "label": "建立镜头 Establishing Shot",
    "dimensions": [
      "composition"
    ],
    "tagline": "开场交代时间、地点与基调",
    "summary": "新场景首个交代宏观空间的镜头。",
    "description": "建立镜头通常置于场次开头，迅速告诉观众当前身处何处、昼夜天候与整体氛围。",
    "promptText": "建立镜头 Establishing Shot：建立镜头通常置于场次开头，迅速告诉观众当前身处何处、昼夜天候与整体氛围。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/establishing-shot.mp4",
        "caption": "建立镜头 Establishing Shot 标准示例",
        "note": "开场交代时间、地点与基调"
      }
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-master-shot",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "景别",
    "label": "主镜头 Master Shot",
    "dimensions": [
      "composition",
      "movement"
    ],
    "tagline": "完整覆盖整场戏的调度基准",
    "summary": "一次容纳主要角色与空间动线。",
    "description": "主镜头以较宽画幅连贯记录整场戏的走位与互动，为后续切入近景与反打提供空间锚点。",
    "promptText": "主镜头 Master Shot：主镜头以较宽画幅连贯记录整场戏的走位与互动，为后续切入近景与反打提供空间锚点。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/master-shot.mp4",
        "caption": "主镜头 Master Shot 标准示例",
        "note": "完整覆盖整场戏的调度基准"
      }
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "ec-aerial",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "机位",
    "label": "高空航拍 Aerial",
    "dimensions": [
      "composition",
      "movement"
    ],
    "tagline": "高空俯瞰大尺度地貌与空间格局，呈现宏阔航拍视野",
    "summary": "高空俯瞰大尺度地貌与空间格局，呈现宏阔航拍视野",
    "description": "高空俯瞰大尺度地貌与空间格局，呈现宏阔航拍视野",
    "promptText": "高空航拍 Aerial：高空俯瞰大尺度地貌与空间格局，呈现宏阔航拍视野",
    "motionOnly": true,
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
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "ec-fpv-drone",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "FPV 穿梭机 FPV Drone",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "第一人称高速穿越狭缝与起伏地形，带来极致失重速度感",
    "summary": "第一人称高速穿越狭缝与起伏地形，带来极致失重速度感",
    "description": "第一人称高速穿越狭缝与起伏地形，带来极致失重速度感",
    "promptText": "FPV 穿梭机 FPV Drone：第一人称高速穿越狭缝与起伏地形，带来极致失重速度感",
    "motionOnly": true,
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
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "ec-snorricam",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "胸挂锁定 Snorricam",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "机位固定在演员身上正对面部，主体静止而世界摇曳倾覆",
    "summary": "机位固定在演员身上正对面部，主体静止而世界摇曳倾覆",
    "description": "机位固定在演员身上正对面部，主体静止而世界摇曳倾覆",
    "promptText": "胸挂锁定 Snorricam：机位固定在演员身上正对面部，主体静止而世界摇曳倾覆",
    "motionOnly": true,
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
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-object-pov",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "机位",
    "label": "物体第一视角 Object POV",
    "dimensions": [
      "composition"
    ],
    "tagline": "以非人器物的角度冷峻看世界",
    "summary": "摄影机附着于某件物体上，呈现物的主观视线。",
    "description": "机位不再属于角色，而是绑定在引擎盖、吊扇叶片或洗衣机滚筒等器物之上。这种去人化的机械视角能打破常规叙事距离，赋予日常物体奇特的生命力。",
    "promptText": "物体第一视角 Object POV：机位不再属于角色，而是绑定在引擎盖、吊扇叶片或洗衣机滚筒等器物之上。这种去人化的机械视角能打破常规叙事距离，赋予日常物体奇特的生命力。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-angles/object-pov.jpg",
        "caption": "物体第一视角 Object Pov 标准示例",
        "note": "以非人器物的角度冷峻看世界"
      }
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-hero-cam",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "英雄仰角跟拍 Hero Cam",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "低位仰拍叠加推近的崇高气场",
    "summary": "低角度机位向上仰起并逼近主体，放大其压迫感。",
    "description": "低机位仰拍本就能赋予人物纪念碑般的体量感，再叠加向前推进的动势，角色的威严与气场瞬间拉满。这正是商业大片塑造核心英雄登场的黄金语汇。",
    "promptText": "英雄仰角跟拍 Hero Cam：低机位仰拍本就能赋予人物纪念碑般的体量感，再叠加向前推进的动势，角色的威严与气场瞬间拉满。这正是商业大片塑造核心英雄登场的黄金语汇。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/hero-cam.mp4",
        "caption": "英雄仰角跟拍 Hero Cam 标准示例",
        "note": "低位仰拍叠加推近的崇高气场"
      }
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-road-rush",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "贴地疾驰 Road Rush",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "距地面数寸狂飙带来的原始压迫",
    "summary": "超低机位紧贴路面高速前冲，放大路面纹理流速。",
    "description": "把镜头压到离柏油路仅几厘米的高度，哪怕是寻常车速也会在视觉上化作惊心动魄的贴地飞行。沥青颗粒与标线在下方化作残影，瞬间点燃肾上腺素。",
    "promptText": "贴地疾驰 Road Rush：把镜头压到离柏油路仅几厘米的高度，哪怕是寻常车速也会在视觉上化作惊心动魄的贴地飞行。沥青颗粒与标线在下方化作残影，瞬间点燃肾上腺素。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/road-rush.mp4",
        "caption": "贴地疾驰 Road Rush 标准示例",
        "note": "距地面数寸狂飙带来的原始压迫"
      }
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-aerial-pullback",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "航拍拉远 Aerial Pullback",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "升空后撤让主体隐入宏大世界",
    "summary": "航拍机位边爬升边退远，主体逐渐融入周围环境。",
    "description": "摄影机从紧贴主体的位置不断拔高并后撤，周围的地形与城市随之铺陈开来。这种运镜常用于结尾收束，将个人情绪悄然融化在宏观世界之中。",
    "promptText": "航拍拉远 Aerial Pullback：摄影机从紧贴主体的位置不断拔高并后撤，周围的地形与城市随之铺陈开来。这种运镜常用于结尾收束，将个人情绪悄然融化在宏观世界之中。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/aerial-pullback.mp4",
        "caption": "航拍拉远 Aerial Pullback 标准示例",
        "note": "升空后撤让主体隐入宏大世界"
      }
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-aerial-push",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "航拍推进 Aerial Push",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "俯冲锁定地面的宏大转微观",
    "summary": "航拍机位从高空俯冲下降，精准逼近地面目标。",
    "description": "摄影机自云端视角切入并持续下潜，将宏阔的地理风貌不断收束到单一主体之上。这种由大入小的空间锁定极富史诗感，适合作为开场建立镜头。",
    "promptText": "航拍推进 Aerial Push：摄影机自云端视角切入并持续下潜，将宏阔的地理风貌不断收束到单一主体之上。这种由大入小的空间锁定极富史诗感，适合作为开场建立镜头。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/aerial-push.mp4",
        "caption": "航拍推进 Aerial Push 标准示例",
        "note": "俯冲锁定地面的宏大转微观"
      }
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-crane-over-the-head",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "越头升降 Crane Over The Head",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "掠过头顶回望的视角切换术",
    "summary": "摇臂越过主体头顶升起，随即俯视回望人物。",
    "description": "摄影机紧贴人物身后缓缓爬升，越过头顶后再向下俯拍，让观众在几秒内完成从平视共情到上帝俯瞰的身份转换，常用于表达抽离或宿命感。",
    "promptText": "越头升降 Crane Over The Head：摄影机紧贴人物身后缓缓爬升，越过头顶后再向下俯拍，让观众在几秒内完成从平视共情到上帝俯瞰的身份转换，常用于表达抽离或宿命感。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/crane-over-the-head.mp4",
        "caption": "越头升降 Crane Over The Head 标准示例",
        "note": "掠过头顶回望的视角切换术"
      }
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-car-grip",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "车载刚性机位 Car Grip",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "车体绝对静止与世界高速流逝",
    "summary": "机位刚性锁死在车身上，凸显车身稳如磐石。",
    "description": "把摄影机死死卡在车身外侧后，车辆在画框中成了绝对静止的参照物，唯有路面与风景疯狂倒退。这种强对比最能放大机器的冷酷质感与速度威慑。",
    "promptText": "车载刚性机位 Car Grip：把摄影机死死卡在车身外侧后，车辆在画框中成了绝对静止的参照物，唯有路面与风景疯狂倒退。这种强对比最能放大机器的冷酷质感与速度威慑。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/car-grip.mp4",
        "caption": "车载刚性机位 Car Grip 标准示例",
        "note": "车体绝对静止与世界高速流逝"
      },
      {
        "id": "merged-vs-buckle-up",
        "url": "/vs-assets/camera-movement/buckle-up.mp4",
        "caption": "系带随动 Buckle Up · 合并参考",
        "note": "固定车内的贴身速度冲击感"
      }
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-car-chasing",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "追车跟拍 Car Chasing",
    "dimensions": [
      "movement",
      "lighting"
    ],
    "tagline": "同速紧咬车尾的临场追逐张力",
    "summary": "摄影机紧跟前方高速行驶的车辆并保持锁定。",
    "description": "跟拍车与目标车辆保持几乎一致的时速紧咬不放，将观众直接拉进追逐战的核心。车身的微颤与路面扬尘共同营造出紧迫而粗粝的临场速度感。",
    "promptText": "追车跟拍 Car Chasing：跟拍车与目标车辆保持几乎一致的时速紧咬不放，将观众直接拉进追逐战的核心。车身的微颤与路面扬尘共同营造出紧迫而粗粝的临场速度感。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/car-chasing.mp4",
        "caption": "追车跟拍 Car Chasing 标准示例",
        "note": "同速紧咬车尾的临场追逐张力"
      }
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-falling",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "坠落失重 Falling",
    "dimensions": [
      "movement",
      "lighting"
    ],
    "tagline": "陪主体一同下坠的自由落体眩晕",
    "summary": "摄影机随主体一同下坠，地面向镜头迎面扑来。",
    "description": "机位与坠落者保持同步下落，周围景物和地面向画面上方高速呼啸。观众失去了立足点，被迫与角色共享重力失控的惊悸与纯粹的失重体验。",
    "promptText": "坠落失重 Falling：机位与坠落者保持同步下落，周围景物和地面向画面上方高速呼啸。观众失去了立足点，被迫与角色共享重力失控的惊悸与纯粹的失重体验。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/falling.mp4",
        "caption": "坠落失重 Falling 标准示例",
        "note": "陪主体一同下坠的自由落体眩晕"
      }
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-3d-rotation",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "三维环绕旋转 3D Rotation",
    "dimensions": [
      "movement",
      "lighting"
    ],
    "tagline": "景深轴线翻转带来的空间错位",
    "summary": "画面沿纵深方向旋转，近景与远景错速摆动。",
    "description": "不同于平面内的二维旋转，三维环绕让画面沿纵深轴翻转，前景与后景产生截然不同的角速度。这种强烈的空间透视变化极易制造眩晕与奇观感。",
    "promptText": "三维环绕旋转 3D Rotation：不同于平面内的二维旋转，三维环绕让画面沿纵深轴翻转，前景与后景产生截然不同的角速度。这种强烈的空间透视变化极易制造眩晕与奇观感。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/3d-rotation.mp4",
        "caption": "三维环绕旋转 3d Rotation 标准示例",
        "note": "景深轴线翻转带来的空间错位"
      }
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "ec-probe-lens",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "镜头",
    "label": "探针微距视角 Probe Lens",
    "dimensions": [
      "composition",
      "movement"
    ],
    "tagline": "深入微观缝隙贴近拍摄并保留广角大景深，呈现奇观尺度",
    "summary": "深入微观缝隙贴近拍摄并保留广角大景深，呈现奇观尺度",
    "description": "深入微观缝隙贴近拍摄并保留广角大景深，呈现奇观尺度",
    "promptText": "探针微距视角 Probe Lens：深入微观缝隙贴近拍摄并保留广角大景深，呈现奇观尺度",
    "motionOnly": true,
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
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-earth-zoom",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "地球缩放拉远 Earth Zoom",
    "dimensions": [
      "movement",
      "composition",
      "lighting"
    ],
    "tagline": "一镜贯穿宇宙与尘埃的极端尺度",
    "summary": "无剪辑的长距缩放连接地球轨道与地面微末细节。",
    "description": "从太空俯瞰蓝色星球的弧线起幅，一镜无缝俯冲穿过云层与城市，最终定格在地面某张面孔上（或反向拉出）。极致的尺度跨越能带来强烈的神性俯瞰或奇观震撼。",
    "promptText": "地球缩放拉远 Earth Zoom：从太空俯瞰蓝色星球的弧线起幅，一镜无缝俯冲穿过云层与城市，最终定格在地面某张面孔上（或反向拉出）。极致的尺度跨越能带来强烈的神性俯瞰或奇观震撼。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/earth-zoom.mp4",
        "caption": "地球缩放拉远 Earth Zoom 标准示例",
        "note": "一镜贯穿宇宙与尘埃的极端尺度"
      }
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-yoyo-zoom",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "往复推拉变焦 Yoyo Zoom",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "反复推拉不休的焦躁狂乱节拍",
    "summary": "镜头焦段毫不歇息地反复推近拉远、来回拉扯。",
    "description": "画框在长焦与广角间永不落地地高频往复，观众的视线被死死攥住晃动。极度躁动与失衡的节奏，常用于表现精神崩溃、电音派对或亢奋的街头潮流风格。",
    "promptText": "往复推拉变焦 Yoyo Zoom：画框在长焦与广角间永不落地地高频往复，观众的视线被死死攥住晃动。极度躁动与失衡的节奏，常用于表现精神崩溃、电音派对或亢奋的街头潮流风格。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/yoyo-zoom.mp4",
        "caption": "往复推拉变焦 Yoyo Zoom 标准示例",
        "note": "反复推拉不休的焦躁狂乱节拍"
      }
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-eating-zoom",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "进食推进特写 Eating Zoom",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "咬下瞬间急推放大感官诱惑",
    "summary": "在食物送入口中的刹那快速推近锁定细节。",
    "description": "当食物触及唇齿的瞬间镜头猛然扑近，高速推镜把一次普通的咀嚼放大成极具仪式感的感官高潮。常用于美食广告或表现角色极度的贪婪与满足。",
    "promptText": "进食推进特写 Eating Zoom：当食物触及唇齿的瞬间镜头猛然扑近，高速推镜把一次普通的咀嚼放大成极具仪式感的感官高潮。常用于美食广告或表现角色极度的贪婪与满足。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/eating-zoom.mp4",
        "caption": "进食推进特写 Eating Zoom 标准示例",
        "note": "咬下瞬间急推放大感官诱惑"
      }
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-eyes-in",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "瞳孔推进 Eyes In",
    "dimensions": [
      "movement",
      "composition"
    ],
    "tagline": "从全景一路收束进眼眸的灵魂直视",
    "summary": "镜头持续平稳推进，直至双眸彻底占满画框。",
    "description": "起始时的环境与肢体在推进中逐层剥离，最终整张银幕只留下一双眼睛。当一切杂音退场，眼神中的微光与动摇便成了唯一的叙事重心。",
    "promptText": "瞳孔推进 Eyes In：起始时的环境与肢体在推进中逐层剥离，最终整张银幕只留下一双眼睛。当一切杂音退场，眼神中的微光与动摇便成了唯一的叙事重心。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/eyes-in.mp4",
        "caption": "瞳孔推进 Eyes In 标准示例",
        "note": "从全景一路收束进眼眸的灵魂直视"
      }
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-hyperlapse",
    "tier": "mixed",
    "group": "camera",
    "groupLabel": "运镜",
    "label": "移动延时 Hyperlapse",
    "dimensions": [
      "movement",
      "lighting"
    ],
    "tagline": "长距离位移与光阴飞驰叠加",
    "summary": "相机边大幅移动边延时拍摄。",
    "description": "移动延时将数小时的城市光影流转压缩进数秒的流畅推进中，极具现代史诗与时间压迫感。",
    "promptText": "移动延时 Hyperlapse：移动延时将数小时的城市光影流转压缩进数秒的流畅推进中，极具现代史诗与时间压迫感。",
    "motionOnly": true,
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/camera-movement/hyperlapse.mp4",
        "caption": "移动延时 Hyperlapse 标准示例",
        "note": "长距离位移与光阴飞驰叠加"
      }
    ],
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-car-hood-mount",
    "label": "车内仪表台 / 机盖反拍 Car Hood Mount",
    "group": "lens",
    "tier": "mixed",
    "dimensions": [
      "composition"
    ],
    "needsAsset": true,
    "promptText": "Car hood-mount camera looking back through the windshield at the driver and passenger inside the cabin, reflections gliding across the glass with moving road scenery behind",
    "demos": [
      {
        "url": "/vs-assets/camera-angles/eye-level.jpg",
        "caption": "车内仪表台/机盖反拍（待补专用素材）",
        "id": "vs-car-hood-mount-d1",
        "note": "车内仪表台/机盖反拍（待补专用素材）"
      }
    ],
    "groupLabel": "机位",
    "tagline": "机位",
    "summary": "车内仪表台/机盖反拍",
    "description": "Car hood-mount camera looking back through the windshield at the driver and passenger inside the cabin, reflections gliding across the glass with moving road scenery behind",
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-peeking-gap-angle",
    "label": "门缝 / 墙角偷窥机位 Peeking Gap",
    "group": "lens",
    "tier": "mixed",
    "dimensions": [
      "composition"
    ],
    "needsAsset": true,
    "promptText": "Voyeuristic peeking camera hidden behind a half-open door crack or wall corner, heavy dark foreground obstructions narrowing the view onto an unsuspecting subject, suspenseful eavesdropping tension",
    "demos": [
      {
        "url": "/vs-assets/composition/dirty-frame.jpg",
        "caption": "门缝/墙角偷窥机位（待补专用素材）",
        "id": "vs-peeking-gap-angle-d1",
        "note": "门缝/墙角偷窥机位（待补专用素材）"
      }
    ],
    "groupLabel": "机位",
    "tagline": "机位",
    "summary": "门缝/墙角偷窥机位",
    "description": "Voyeuristic peeking camera hidden behind a half-open door crack or wall corner, heavy dark foreground obstructions narrowing the view onto an unsuspecting subject, suspenseful eavesdropping tension",
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-inside-object-angle",
    "label": "器物内部往外拍 Inside-Object POV",
    "group": "lens",
    "tier": "mixed",
    "dimensions": [
      "composition"
    ],
    "needsAsset": true,
    "promptText": "Inside-object camera angle placed inside a car trunk, refrigerator, drawer, or suitcase looking outward as the lid opens onto the characters peering in, signature playful Tarantino-style framing",
    "demos": [
      {
        "url": "/eyecandy-assets/low-angle/cover.mp4",
        "caption": "器物内部往外拍（待补专用素材）",
        "id": "vs-inside-object-angle-d1",
        "note": "器物内部往外拍（待补专用素材）"
      }
    ],
    "groupLabel": "机位",
    "tagline": "机位",
    "summary": "器物内部往外拍",
    "description": "Inside-object camera angle placed inside a car trunk, refrigerator, drawer, or suitcase looking outward as the lid opens onto the characters peering in, signature playful Tarantino-style framing",
    "mixedCategory": "rig_motion"
  },
  {
    "id": "vs-monet-muse",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "莫奈印象派碎光 Monet Muse",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "光影拆解成跳跃色点的柔和诗意",
    "summary": "以印象派细碎轻盈的色块笔触取代硬朗轮廓，专注捕捉光色流转。",
    "description": "画笔不再执着于勾勒具体物体的坚硬边缘，而是将阳光、水面与微风拆解成无数相互呼应的小块粉紫青绿彩点。画面如同在视网膜上轻轻震颤，流动着浪漫慵懒的午后光晕。",
    "promptText": "莫奈印象派碎光 Monet Muse：画笔不再执着于勾勒具体物体的坚硬边缘，而是将阳光、水面与微风拆解成无数相互呼应的小块粉紫青绿彩点。画面如同在视网膜上轻轻震颤，流动着浪漫慵懒的午后光晕。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/monet-muse.jpg",
        "caption": "莫奈印象派碎光 Monet Muse 标准示例",
        "note": "光影拆解成跳跃色点的柔和诗意"
      }
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-styles-limited-palette-dry-brush",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "限色干笔飞白 Limited Palette Dry Brush",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "三四色配枯笔擦扫出的沧桑肌理",
    "summary": "将色彩严格限制在三四种以内，并用蘸墨极少的干笔扫出破碎飞白边缘。",
    "description": "极简色调迫使画面高度统一且充满情绪张力，干涩笔毛摩擦纸纹留下的破碎肌理则为画面注入风霜感与笔力速度。非常适合西部荒野插画、悬疑小说封面与粗犷表现主义速写。",
    "promptText": "限色干笔飞白 Limited Palette Dry Brush：极简色调迫使画面高度统一且充满情绪张力，干涩笔毛摩擦纸纹留下的破碎肌理则为画面注入风霜感与笔力速度。非常适合西部荒野插画、悬疑小说封面与粗犷表现主义速写。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/painted/limited-palette-dry-brush.jpg",
        "caption": "限色干笔飞白 Limited Palette Dry Brush 标准示例",
        "note": "三四色配枯笔擦扫出的沧桑肌理"
      }
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-styles-concept-painting",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "概念氛围气氛图 Concept Painting",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "用奔放笔触定调作品情绪与光影",
    "summary": "在项目早期快速绘制的完整色彩气氛稿，旨在锁定整体光影与情感基调。",
    "description": "不纠结微小细节，集中精力把控构图纵深、色彩温度与戏剧性光源，为后续三维或实拍团队树立直观的审美标杆。常见于影视前期美术、3A游戏世界观开发及场景概念设计。",
    "promptText": "概念氛围气氛图 Concept Painting：不纠结微小细节，集中精力把控构图纵深、色彩温度与戏剧性光源，为后续三维或实拍团队树立直观的审美标杆。常见于影视前期美术、3A游戏世界观开发及场景概念设计。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/drawn-traditions/concept-painting.jpg",
        "caption": "概念氛围气氛图 Concept Painting 标准示例",
        "note": "用奔放笔触定调作品情绪与光影"
      }
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-styles-paint-on-glass",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "玻璃油彩动画 Paint On Glass",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "湿画涂抹间逐帧流变的油画光影",
    "summary": "在透光玻璃上涂抹缓干油画颜料逐帧修改，上一帧在擦抹中融入下一帧。",
    "description": "无法保留中间原稿的创作方式让笔触自带流动与蜕变的宿命感，透光玻璃赋予暗部深邃油润的胶质感与迷人光晕。常用于诗意艺术动画电影、意识流MV及高情感浓度视觉短片。",
    "promptText": "玻璃油彩动画 Paint On Glass：无法保留中间原稿的创作方式让笔触自带流动与蜕变的宿命感，透光玻璃赋予暗部深邃油润的胶质感与迷人光晕。常用于诗意艺术动画电影、意识流MV及高情感浓度视觉短片。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/made-by-hand/paint-on-glass.jpg",
        "caption": "玻璃油彩动画 Paint On Glass 标准示例",
        "note": "湿画涂抹间逐帧流变的油画光影"
      }
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-styles-sand-on-glass",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "玻璃沙画 Sand On Glass",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "背光玻璃上流沙聚散的颗粒剪影",
    "summary": "在背光透亮的玻璃板上拨弄细沙成像，画面完全由沙粒聚散与光隙组成。",
    "description": "松散沙粒无法凝固出死板硬边，所有形态都在扫、撒、推、抹间柔和过渡，自带漫散光晕与时间流逝的沧桑韵律。非常适合历史题材短片、沙画演出现场视觉及极简主义叙事MV。",
    "promptText": "玻璃沙画 Sand On Glass：松散沙粒无法凝固出死板硬边，所有形态都在扫、撒、推、抹间柔和过渡，自带漫散光晕与时间流逝的沧桑韵律。非常适合历史题材短片、沙画演出现场视觉及极简主义叙事MV。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/made-by-hand/sand-on-glass.jpg",
        "caption": "玻璃沙画 Sand On Glass 标准示例",
        "note": "背光玻璃上流沙聚散的颗粒剪影"
      }
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-styles-eastern-3d",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "国风写意三维动画 Eastern Stylized 3D",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "电影级次表面三维建模融入水墨云烟与丝绸飘逸气韵",
    "summary": "融合现代高端国漫三维动画的精致东方骨相、飘逸织物物理与写意山水光影氛围",
    "description": "如顶级院线国风 3D 动画电影质感：细腻温润的东方美学人物建模与丝绸衣袂物理动态，叠加写意云雾、水墨粒子与宏阔仙侠/志怪电影级光影渲染。",
    "promptText": "国风写意三维动画画风（Eastern Stylized 3D）：院线级东方美学三维角色与场景建模，温润次表面肤质与飘逸真丝布料动态，融入写意云烟、水墨笔触粒子与电影级体积光影",
    "needsAsset": true,
    "demos": [
      {
        "id": "placeholder",
        "url": "/vs-assets/styles/rendered-in-3d/stylised-pbr.jpg",
        "caption": "国风写意三维动画 Eastern Stylized 3D · 待替换占位素材",
        "note": "新增词条临时占位，请在 /style-audit 中替换专属素材"
      }
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-styles-hand-painted-texture",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "三维手绘贴图 Hand Painted Texture",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "光影笔触直接绘入贴图的风格化CG",
    "summary": "把笔触与光影直接画进模型贴图，无需复杂打光即可呈现手绘感。",
    "description": "由画师用笔刷决定每一处色温冷暖与边缘磨损，既拥有三维模型的自由旋转视角，又保留浓郁的手绘插画笔意与浪漫氛围。经典代表如《英雄联盟》风与独立风格化RPG游戏美术。",
    "promptText": "三维手绘贴图 Hand Painted Texture：由画师用笔刷决定每一处色温冷暖与边缘磨损，既拥有三维模型的自由旋转视角，又保留浓郁的手绘插画笔意与浪漫氛围。经典代表如《英雄联盟》风与独立风格化RPG游戏美术。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/rendered-in-3d/hand-painted-texture.jpg",
        "caption": "三维手绘贴图 Hand Painted Texture 标准示例",
        "note": "光影笔触直接绘入贴图的风格化CG"
      }
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-styles-vinyl-designer-toy",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "搪胶潮玩质感 Vinyl Designer Toy",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "一体成型哑光微柔的收藏级潮玩",
    "summary": "呈现收藏级搪胶潮玩特征：无关节一体成型，表面呈半哑光质感。",
    "description": "没有廉价塑料的刺眼高光，也无多余可动接缝，依靠极简饱满的几何块面、精准的漆面喷涂过渡与温润的软胶反光立足。是潮玩盲盒概念设计、艺术摆件提案的首选渲染风。",
    "promptText": "搪胶潮玩质感 Vinyl Designer Toy：没有廉价塑料的刺眼高光，也无多余可动接缝，依靠极简饱满的几何块面、精准的漆面喷涂过渡与温润的软胶反光立足。是潮玩盲盒概念设计、艺术摆件提案的首选渲染风。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/rendered-in-3d/vinyl-designer-toy.jpg",
        "caption": "搪胶潮玩质感 Vinyl Designer Toy 标准示例",
        "note": "一体成型哑光微柔的收藏级潮玩"
      }
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-styles-plastic-toy",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "注塑玩具质感 Plastic Toy",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "带合模线与水口痕迹的硬质塑胶",
    "summary": "把角色渲染成注塑塑料玩具，精准还原合模线、水口印与塑料反光。",
    "description": "真实的聚碳酸酯高光反射、微小的模具接缝线及可动卡扣结构，营造出仿佛刚从拼装板件剪下的工业玩具质感。非常适合潮流玩具概念预览、怀旧兵人视觉与趣味产品动画。",
    "promptText": "注塑玩具质感 Plastic Toy：真实的聚碳酸酯高光反射、微小的模具接缝线及可动卡扣结构，营造出仿佛刚从拼装板件剪下的工业玩具质感。非常适合潮流玩具概念预览、怀旧兵人视觉与趣味产品动画。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/rendered-in-3d/plastic-toy.jpg",
        "caption": "注塑玩具质感 Plastic Toy 标准示例",
        "note": "带合模线与水口痕迹的硬质塑胶"
      }
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-styles-subsurface-character",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "透光次表面质感 Subsurface Character",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "光线穿透边缘泛出温润内发光",
    "summary": "模拟光线射入半透明物体并在内部散射，让角色受光边缘泛出温润柔光。",
    "description": "如玉石、蜡雕、果肉或真人耳廓般，薄弱处与背光边缘会流露出温暖的半透明色散光晕，瞬间赋予虚拟角色鲜活的生命温度。常用于写实CG皮肤、奇幻精灵、软糖潮玩及珠宝视觉。",
    "promptText": "透光次表面质感 Subsurface Character：如玉石、蜡雕、果肉或真人耳廓般，薄弱处与背光边缘会流露出温暖的半透明色散光晕，瞬间赋予虚拟角色鲜活的生命温度。常用于写实CG皮肤、奇幻精灵、软糖潮玩及珠宝视觉。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/rendered-in-3d/subsurface-character.jpg",
        "caption": "透光次表面质感 Subsurface Character 标准示例",
        "note": "光线穿透边缘泛出温润内发光"
      }
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-styles-felt-and-fabric",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "毛毡布艺渲染 Felt And Fabric",
    "dimensions": [
      "artStyle"
    ],
    "tagline": "绒毛与经纬织纹覆盖的暖意三维",
    "summary": "在三维角色表面铺满毛毡与织物，边缘自带细绒毛吸光柔化。",
    "description": "精细的布料经纬纹理加上表面细密逆光绒毛，彻底消除电脑CG常见的冰冷塑料感，让冰冷多边形显得软绵可亲。非常适合亲子动画宣传片、节日温情短片与家居品牌3D插画。",
    "promptText": "毛毡布艺渲染 Felt And Fabric：精细的布料经纬纹理加上表面细密逆光绒毛，彻底消除电脑CG常见的冰冷塑料感，让冰冷多边形显得软绵可亲。非常适合亲子动画宣传片、节日温情短片与家居品牌3D插画。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/rendered-in-3d/felt-and-fabric.jpg",
        "caption": "毛毡布艺渲染 Felt And Fabric 标准示例",
        "note": "绒毛与经纬织纹覆盖的暖意三维"
      }
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "ec-dystopian",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "反乌托邦冷调 Dystopian",
    "dimensions": [
      "color",
      "lighting"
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
    ],
    "swatch": [
      "#2B3B3D",
      "#5E6E6B",
      "#8C7D65",
      "#0D1414",
      "#C98A42"
    ],
    "colorProfile": {
      "temp": 1,
      "contrast": 3,
      "chroma": 2,
      "stylization": 2
    },
    "mixedCategory": "auteur_style"
  },
  {
    "id": "ec-dreamcore",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "梦核朦胧美学 Dreamcore",
    "dimensions": [
      "color",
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
      },
      {
        "id": "merged-vs-weirdcore",
        "url": "/vs-assets/genre-looks/weirdcore.jpg",
        "caption": "怪核美学 Weirdcore · 合并参考",
        "note": "低清日常场景散发出的无名诡异感"
      }
    ],
    "swatch": [
      "#A3B8D9",
      "#E6C5D4",
      "#C9D9C5",
      "#3B4254",
      "#F7EFE6"
    ],
    "colorProfile": {
      "temp": 2,
      "contrast": 1,
      "chroma": 2,
      "stylization": 4
    },
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-vaporwave-look",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "蒸汽波美学 Vaporwave Look",
    "dimensions": [
      "color",
      "artStyle"
    ],
    "tagline": "八九十年代粉青霓虹拼贴出的迷幻怀旧",
    "summary": "以粉紫青绿霓虹调重构八十年代消费符号，营造复古幻梦。",
    "description": "罗马石膏像、老式 CRT 显示器、棕榈树与日文片假名浸泡在粉红和青蓝渐变光里，混杂 VHS 扫描线与电子夕阳。它以戏谑而迷离的姿态，怀念着一个从未真正存在过的旧未来。",
    "promptText": "蒸汽波美学 Vaporwave Look：罗马石膏像、老式 CRT 显示器、棕榈树与日文片假名浸泡在粉红和青蓝渐变光里，混杂 VHS 扫描线与电子夕阳。它以戏谑而迷离的姿态，怀念着一个从未真正存在过的旧未来。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/vaporwave-look.jpg",
        "caption": "蒸汽波美学 Vaporwave Look 标准示例",
        "note": "八九十年代粉青霓虹拼贴出的迷幻怀旧"
      }
    ],
    "swatch": [
      "#E652B8",
      "#42D4E6",
      "#6E42C9",
      "#1A0F33",
      "#F5B8D9"
    ],
    "colorProfile": {
      "temp": 1,
      "contrast": 2,
      "chroma": 4,
      "stylization": 4
    },
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-colour-y2k-chrome-and-ice",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "千禧铬银冰蓝 Y2K Chrome and Ice",
    "dimensions": [
      "color",
      "artStyle"
    ],
    "tagline": "千禧之交关于洁净未来的金属幻想",
    "summary": "拉丝银灰与冰晶蓝叠入淡淡丁香紫，呈现全方向漫反射的无影高光感。",
    "description": "千禧年流行将未来想象为无缝、无尘且闪耀的液态金属空间，冷冽却带着天真的乐观。广泛运用于当代潮流视觉、电子音乐封面与千禧复古风格网页。",
    "promptText": "千禧铬银冰蓝 Y2K Chrome and Ice：千禧年流行将未来想象为无缝、无尘且闪耀的液态金属空间，冷冽却带着天真的乐观。广泛运用于当代潮流视觉、电子音乐封面与千禧复古风格网页。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/y2k-chrome-and-ice.jpg",
        "caption": "千禧铬银冰蓝 Y2K Chrome and Ice 标准示例",
        "note": "千禧之交关于洁净未来的金属幻想"
      }
    ],
    "swatch": [
      "#A8C2D9",
      "#E3EDF5",
      "#5E7A96",
      "#1F2C3B",
      "#FFFFFF"
    ],
    "colorProfile": {
      "temp": 1,
      "contrast": 2,
      "chroma": 2,
      "stylization": 4
    },
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-colour-amber-and-cyan",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "琥珀橙与青蓝 Amber and Cyan",
    "dimensions": [
      "color",
      "lighting"
    ],
    "tagline": "湿漉夜景中钠灯与霓虹的冷暖撕裂",
    "summary": "温暖的琥珀色光源切开冷冽青蓝夜雾，稳稳落在漆黑反光的潮湿地面上。",
    "description": "源自真实都市夜景中高压钠灯与冷光灯牌的物理色差，因此极具现实说服力。对比强烈又不失电影氛围，是赛博朋克与现代都市悬疑片最常用的银幕调色。",
    "promptText": "琥珀橙与青蓝 Amber and Cyan：源自真实都市夜景中高压钠灯与冷光灯牌的物理色差，因此极具现实说服力。对比强烈又不失电影氛围，是赛博朋克与现代都市悬疑片最常用的银幕调色。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/screen/amber-and-cyan.jpg",
        "caption": "琥珀橙与青蓝 Amber and Cyan 标准示例",
        "note": "湿漉夜景中钠灯与霓虹的冷暖撕裂"
      }
    ],
    "swatch": [
      "#0F4C5C",
      "#E38A2B",
      "#1C2E40",
      "#07121A",
      "#F7C97E"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 4,
      "chroma": 3,
      "stylization": 2
    },
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-colour-pastel-symmetry",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "粉彩对称 Pastel Symmetry",
    "dimensions": [
      "color",
      "composition",
      "lighting"
    ],
    "tagline": "平光下宛如微缩模型的粉蜡童话",
    "summary": "柔粉蜡笔色在均匀平光下铺开，仅靠一抹克制的深暗色锚定画面重心。",
    "description": "粉彩色系极低的明度反差消解了空间冲突，让构图中的几何对称与微缩质感格外凸显。带有精致古怪的荒诞童话感，常见于高定审美喜剧片与艺术化广告。",
    "promptText": "粉彩对称 Pastel Symmetry：粉彩色系极低的明度反差消解了空间冲突，让构图中的几何对称与微缩质感格外凸显。带有精致古怪的荒诞童话感，常见于高定审美喜剧片与艺术化广告。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/screen/pastel-symmetry.jpg",
        "caption": "粉彩对称 Pastel Symmetry 标准示例",
        "note": "平光下宛如微缩模型的粉蜡童话"
      }
    ],
    "swatch": [
      "#E8B8C4",
      "#A8D4C9",
      "#F2DC9B",
      "#54464C",
      "#D96B52"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 1,
      "chroma": 3,
      "stylization": 3
    },
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-colour-sitcom-brights",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "情景剧明快色调 Sitcom Brights",
    "dimensions": [
      "color",
      "lighting"
    ],
    "tagline": "无影棚拍下温暖鲜亮的日常客厅",
    "summary": "暖调原色铺在原木与奶油墙面上，均匀漫射布光确保画面毫无死角阴影。",
    "description": "为适应多机位连拍，棚拍喜剧摒弃了戏剧性暗角，用通透明亮且略带饱和的居家配色传递亲切松弛感。适合生活化商业广告、温馨家庭剧与轻松向内容封面。",
    "promptText": "情景剧明快色调 Sitcom Brights：为适应多机位连拍，棚拍喜剧摒弃了戏剧性暗角，用通透明亮且略带饱和的居家配色传递亲切松弛感。适合生活化商业广告、温馨家庭剧与轻松向内容封面。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/screen/sitcom-brights.jpg",
        "caption": "情景剧明快色调 Sitcom Brights 标准示例",
        "note": "无影棚拍下温暖鲜亮的日常客厅"
      }
    ],
    "swatch": [
      "#E8B86B",
      "#7AB8D4",
      "#D97B66",
      "#4A3B32",
      "#F5EFE6"
    ],
    "colorProfile": {
      "temp": 4,
      "contrast": 1,
      "chroma": 3,
      "stylization": 1
    },
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-colour-victorian-parlour",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "维多利亚客厅 Victorian Parlour",
    "dimensions": [
      "color",
      "lighting"
    ],
    "tagline": "煤气灯昏暗摇曳下的厚重天鹅绒",
    "summary": "酒红、墨绿与胡桃木深沉压暗，仅靠陈旧暗金充当微弱的亮度点缀。",
    "description": "煤气灯与蜡烛微弱的照明决定了维多利亚时代的幽暗基调，色彩沉郁浓稠、富含私密感。非常适合哥特风影视、古典侦探剧、精酿酒标与暗黑奢华风。",
    "promptText": "维多利亚客厅 Victorian Parlour：煤气灯与蜡烛微弱的照明决定了维多利亚时代的幽暗基调，色彩沉郁浓稠、富含私密感。非常适合哥特风影视、古典侦探剧、精酿酒标与暗黑奢华风。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/colour/period/victorian-parlour.jpg",
        "caption": "维多利亚客厅 Victorian Parlour 标准示例",
        "note": "煤气灯昏暗摇曳下的厚重天鹅绒"
      }
    ],
    "swatch": [
      "#4A1F24",
      "#8C6E3B",
      "#24332C",
      "#120A0C",
      "#D4A862"
    ],
    "colorProfile": {
      "temp": 4,
      "contrast": 4,
      "chroma": 2,
      "stylization": 3
    },
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-giallo-look",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "铅黄电影影调 Giallo Look",
    "dimensions": [
      "color",
      "lighting"
    ],
    "tagline": "高饱和毒艳原色与华丽血腥的舞台感",
    "summary": "以浓烈失真的红蓝绿原色照明，搭配极具风格化的危机隐喻。",
    "description": "七十年代意大利铅黄电影用毫无现实逻辑的血红、宝蓝、毒绿霓虹泼洒整间屋子，把凶案变成色彩艳丽而妖异的巴洛克舞台。黑皮手套与阴影里的凶光撩拨着纯粹的感官悸动。",
    "promptText": "铅黄电影影调 Giallo Look：七十年代意大利铅黄电影用毫无现实逻辑的血红、宝蓝、毒绿霓虹泼洒整间屋子，把凶案变成色彩艳丽而妖异的巴洛克舞台。黑皮手套与阴影里的凶光撩拨着纯粹的感官悸动。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/giallo-look.jpg",
        "caption": "铅黄电影影调 Giallo Look 标准示例",
        "note": "高饱和毒艳原色与华丽血腥的舞台感"
      }
    ],
    "swatch": [
      "#B81428",
      "#1C3B8C",
      "#D9A824",
      "#0D060A",
      "#E8384F"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 4,
      "chroma": 4,
      "stylization": 3
    },
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-cold-vision",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "冰封冷暖对冲 Cold Vision",
    "dimensions": [
      "color",
      "lighting"
    ],
    "tagline": "极致冰雪蓝灰里唯一炙热跳动的人脸",
    "summary": "一抹暖色人物面孔在极度冰冷褪色的世界里灼灼燃烧。",
    "description": "周围的天地被抽干成近乎死寂的冰蓝灰白，唯有面庞保留着鲜活滚烫的暖调血色。极端的冷暖色温撕裂包办了全部叙事张力——在这冰封世界里，她是唯一活着的余温。",
    "promptText": "冰封冷暖对冲 Cold Vision：周围的天地被抽干成近乎死寂的冰蓝灰白，唯有面庞保留着鲜活滚烫的暖调血色。极端的冷暖色温撕裂包办了全部叙事张力——在这冰封世界里，她是唯一活着的余温。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/cold-vision.jpg",
        "caption": "冰封冷暖对冲 Cold Vision 标准示例",
        "note": "极致冰雪蓝灰里唯一炙热跳动的人脸"
      }
    ],
    "swatch": [
      "#245E8C",
      "#D96B2B",
      "#6BA3C9",
      "#0B1A29",
      "#F5B87A"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 4,
      "chroma": 3,
      "stylization": 2
    },
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-two-color",
    "tier": "mixed",
    "group": "tone",
    "groupLabel": "色彩",
    "label": "双色极简剥离 Two Color",
    "dimensions": [
      "color",
      "composition"
    ],
    "tagline": "全盘抽色仅留双色对撞成绝对宣言",
    "summary": "极度克制地将全画幅色彩削减至仅剩两种高反差纯色主导。",
    "description": "抽掉其余一切真实色彩，只留下黑与红、蓝与黄等两组极端对立色块主导视觉，画面便立刻脱离写实沦为高度抽象的观念表态。哪里有色、哪里是黑，每一寸用色都成了不容置疑的戏剧重锤。",
    "promptText": "双色极简剥离 Two Color：抽掉其余一切真实色彩，只留下黑与红、蓝与黄等两组极端对立色块主导视觉，画面便立刻脱离写实沦为高度抽象的观念表态。哪里有色、哪里是黑，每一寸用色都成了不容置疑的戏剧重锤。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/two-color.jpg",
        "caption": "双色极简剥离 Two Color 标准示例",
        "note": "全盘抽色仅留双色对撞成绝对宣言"
      }
    ],
    "swatch": [
      "#D9382E",
      "#1C5E6B",
      "#8C2420",
      "#0C171A",
      "#F2EBE0"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 4,
      "chroma": 3,
      "stylization": 4
    },
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-styles-sprayed-halftone-comic",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "喷印网点潮漫风 Sprayed Halftone Comic",
    "dimensions": [
      "artStyle",
      "color"
    ],
    "tagline": "错版网点与墨线加持的立体美漫质感",
    "summary": "为三维渲染画面叠加上粗颗粒半调网点、印刷套色错位与手绘漫画墨线。",
    "description": "以复古印刷瑕疵打破三维CG的精密无菌感，色彩在暗部化作大颗CMYK网点并在边缘微微错版（类似《蜘蛛侠：平行宇宙》美学）。非常适合潮流街舞动画、电竞主视觉与潮酷美漫。",
    "promptText": "喷印网点潮漫风 Sprayed Halftone Comic：以复古印刷瑕疵打破三维CG的精密无菌感，色彩在暗部化作大颗CMYK网点并在边缘微微错版（类似《蜘蛛侠：平行宇宙》美学）。非常适合潮流街舞动画、电竞主视觉与潮酷美漫。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/studio-looks/sprayed-halftone-comic.jpg",
        "caption": "喷印网点潮漫风 Sprayed Halftone Comic 标准示例",
        "note": "错版网点与墨线加持的立体美漫质感"
      }
    ],
    "swatch": [
      "#E63946",
      "#1D3557",
      "#F4D35E",
      "#14141A",
      "#45B8AC"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 4,
      "chroma": 4,
      "stylization": 4
    },
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-styles-anime-feature-film",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "剧场版动画电影 Anime Feature Film",
    "dimensions": [
      "artStyle",
      "lighting",
      "color"
    ],
    "tagline": "赛璐璐角色融入摄影级光晕实景",
    "summary": "将二维赛璐璐角色置入摄影级打光世界，叠满镜头炫光与空气景深。",
    "description": "将丁达尔光束、光学散景、暗角虚化与极度细腻写实的繁华街景，与清爽利落的动漫人物融为一体，缔造超越真实摄影的浪漫感官体验（如新海诚、京阿尼剧场版风格）。",
    "promptText": "剧场版动画电影 Anime Feature Film：将丁达尔光束、光学散景、暗角虚化与极度细腻写实的繁华街景，与清爽利落的动漫人物融为一体，缔造超越真实摄影的浪漫感官体验（如新海诚、京阿尼剧场版风格）。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/studio-looks/anime-feature-film.jpg",
        "caption": "剧场版动画电影 Anime Feature Film 标准示例",
        "note": "赛璐璐角色融入摄影级光晕实景"
      }
    ],
    "swatch": [
      "#3578C9",
      "#E68A5C",
      "#8AB8E6",
      "#1A2442",
      "#FFE0A3"
    ],
    "colorProfile": {
      "temp": 3,
      "contrast": 2,
      "chroma": 3,
      "stylization": 4
    },
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-comic",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "美式漫画分格 Comic",
    "dimensions": [
      "artStyle",
      "composition"
    ],
    "tagline": "重墨勾边与网点分镜框住纸上张力",
    "summary": "画面转化为带有粗黑边框、墨线勾勒与网点阴影的漫画页面。",
    "description": "整块银幕不再是单一窗口，而是被黑边分镜格切割重组，硬朗的墨线勾勒出块状阴影与印刷网点。动感瞬间被浓缩进纸媒语法里，将戏剧冲突推向极致的二次元酷爽张力。",
    "promptText": "美式漫画分格 Comic：整块银幕不再是单一窗口，而是被黑边分镜格切割重组，硬朗的墨线勾勒出块状阴影与印刷网点。动感瞬间被浓缩进纸媒语法里，将戏剧冲突推向极致的二次元酷爽张力。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/comic.jpg",
        "caption": "美式漫画分格 Comic 标准示例",
        "note": "重墨勾边与网点分镜框住纸上张力"
      }
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "ec-tableau-shots",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "构图",
    "label": "舞台画框构图 Tableau Shot",
    "dimensions": [
      "composition"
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
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-interview",
    "tier": "mixed",
    "group": "lens",
    "groupLabel": "构图",
    "label": "访谈构图 Interview",
    "dimensions": [
      "composition"
    ],
    "tagline": "偏离光轴倾吐心声的经典纪实机位",
    "summary": "被访者端坐画框一侧，视线微偏出镜头看向画外提问者。",
    "description": "受访者并不直视镜头，而是望向摄影机侧旁那个看不见的发问者，眼神的微微偏移在观众与讲述者之间留出了一层安全缓冲。这种既亲密又克制的机位，是纪录片建立信任感的标准语言。",
    "promptText": "访谈构图 Interview：受访者并不直视镜头，而是望向摄影机侧旁那个看不见的发问者，眼神的微微偏移在观众与讲述者之间留出了一层安全缓冲。这种既亲密又克制的机位，是纪录片建立信任感的标准语言。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/shot-types/interview.mp4",
        "caption": "访谈构图 Interview 标准示例",
        "note": "偏离光轴倾吐心声的经典纪实机位"
      }
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-mixed-media",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "混合媒介 Mixed Media",
    "dimensions": [
      "artStyle",
      "lighting"
    ],
    "tagline": "实拍与手绘黏土跨次元拼合碰撞",
    "summary": "写实摄影素材与手绘插画、印刷品或定格材质同框混搭。",
    "description": "在冷峻的实拍街头里突然窜出手绘涂鸦小人，或是角色头发变成跳帧的黏土。不同创作媒介在同一时空里产生粗糙而迷人的摩擦，释放出突破常规的旺盛创造力。",
    "promptText": "混合媒介 Mixed Media：在冷峻的实拍街头里突然窜出手绘涂鸦小人，或是角色头发变成跳帧的黏土。不同创作媒介在同一时空里产生粗糙而迷人的摩擦，释放出突破常规的旺盛创造力。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/in-camera-effects/mixed-media.jpg",
        "caption": "混合媒介 Mixed Media 标准示例",
        "note": "实拍与手绘黏土跨次元拼合碰撞"
      },
      {
        "id": "merged-vs-collage",
        "url": "/vs-assets/in-camera-effects/collage.jpg",
        "caption": "拼贴艺术 Collage · 合并参考",
        "note": "剪纸碎影层叠出的手工异质节奏"
      },
      {
        "id": "merged-vs-paper",
        "url": "/vs-assets/viral-looks/paper.jpg",
        "caption": "撕纸叠层遮罩 Paper · 合并参考",
        "note": "毛糙纸缘切割出手工拼贴立体层次"
      }
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-hand-paint",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "手绘笔触覆写 Hand Paint",
    "dimensions": [
      "artStyle",
      "lighting"
    ],
    "tagline": "画笔在眼前实时涂抹改写实拍影像",
    "summary": "一只画笔在观众注视下实时涂刷实拍画面，留下浓重彩绘笔触。",
    "description": "观众不只是看到成品，而是亲眼目睹现实照片在面前被画笔“覆盖重造”。每一道扫过的湿润颜料都在拆解实拍物理规律，将作品的创作过程本身变成最动人的视觉魔术。",
    "promptText": "手绘笔触覆写 Hand Paint：观众不只是看到成品，而是亲眼目睹现实照片在面前被画笔“覆盖重造”。每一道扫过的湿润颜料都在拆解实拍物理规律，将作品的创作过程本身变成最动人的视觉魔术。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/hand-paint.jpg",
        "caption": "手绘笔触覆写 Hand Paint 标准示例",
        "note": "画笔在眼前实时涂抹改写实拍影像"
      }
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-sketch",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "铅笔素描叠加 Sketch",
    "dimensions": [
      "artStyle",
      "lighting"
    ],
    "tagline": "未完成的铅笔草图与辅助线透出构思感",
    "summary": "实拍画面之上叠覆着半成品般的铅笔素描线条、排线与草稿痕迹。",
    "description": "影像大方袒露出创作“草稿阶段”的痕迹：结构辅助线、反复修改的炭笔排线以及尚未填色的空白处直接留在实景上。这种“正在被构思出来”的未完成感极富文艺气息与青春灵动。",
    "promptText": "铅笔素描叠加 Sketch：影像大方袒露出创作“草稿阶段”的痕迹：结构辅助线、反复修改的炭笔排线以及尚未填色的空白处直接留在实景上。这种“正在被构思出来”的未完成感极富文艺气息与青春灵动。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/sketch.jpg",
        "caption": "铅笔素描叠加 Sketch 标准示例",
        "note": "未完成的铅笔草图与辅助线透出构思感"
      }
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-ink-riot",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "狂草水墨爆裂 Ink Riot",
    "dimensions": [
      "artStyle",
      "lighting"
    ],
    "tagline": "泼墨飞白与浓烟炸开东方狂放杀气",
    "summary": "浓黑泼墨笔触与彩烟如狂风暴雨般从主体四周爆裂扩散。",
    "description": "疾风骤雨般的枯笔飞白、四溅的墨滴与缭绕彩烟伴随动作猛然炸裂，将肉眼看不见的内力、怒火或杀意具象为铺天盖地的视觉轨迹。极具新派国风与潮流动作片爆发力。",
    "promptText": "狂草水墨爆裂 Ink Riot：疾风骤雨般的枯笔飞白、四溅的墨滴与缭绕彩烟伴随动作猛然炸裂，将肉眼看不见的内力、怒火或杀意具象为铺天盖地的视觉轨迹。极具新派国风与潮流动作片爆发力。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/ink-riot.jpg",
        "caption": "狂草水墨爆裂 Ink Riot 标准示例",
        "note": "泼墨飞白与浓烟炸开东方狂放杀气"
      }
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-styles-impact-frame",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "黑白冲击帧 Impact Frame",
    "dimensions": [
      "artStyle",
      "lighting"
    ],
    "tagline": "爆发瞬间的极简黑白高反差帧",
    "summary": "抽离中间调与色彩，仅用极致黑白对比定格打击或爆发的瞬间。",
    "description": "在重击或能量炸裂的一刹那舍弃常规灰度，以凌厉的纯黑、纯白与放射状线条制造视觉冲击。常见于动作番剧高潮作画、格斗游戏特效及需要强烈张力的概念分镜。",
    "promptText": "黑白冲击帧 Impact Frame：在重击或能量炸裂的一刹那舍弃常规灰度，以凌厉的纯黑、纯白与放射状线条制造视觉冲击。常见于动作番剧高潮作画、格斗游戏特效及需要强烈张力的概念分镜。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/anime-and-manga/impact-frame.jpg",
        "caption": "黑白冲击帧 Impact Frame 标准示例",
        "note": "爆发瞬间的极简黑白高反差帧"
      },
      {
        "id": "merged-vs-styles-speed-lines",
        "url": "/vs-assets/styles/anime-and-manga/speed-lines.jpg",
        "caption": "速度线表现 Speed Lines · 合并参考",
        "note": "高密度放射或平行速度线造动感"
      }
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-styles-painted-gouache-background",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "水粉实景配扁平角色 Painted Gouache Background",
    "dimensions": [
      "artStyle",
      "composition"
    ],
    "tagline": "灵动扁平角色穿梭于手绘水粉美术背景",
    "summary": "让线条利落的扁平角色置于水粉手绘背景中，形成动静材质对比。",
    "description": "背景用厚实水粉或水彩铺陈出细腻光影与呼吸感，前景角色则保持高度概括的平面色块以凸显表演焦点，这种黄金年代美术片式的反差极其优雅耐看。适合绘本风长片与高格调商业短片。",
    "promptText": "水粉实景配扁平角色 Painted Gouache Background：背景用厚实水粉或水彩铺陈出细腻光影与呼吸感，前景角色则保持高度概括的平面色块以凸显表演焦点，这种黄金年代美术片式的反差极其优雅耐看。适合绘本风长片与高格调商业短片。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/studio-looks/painted-gouache-background.jpg",
        "caption": "水粉实景配扁平角色 Painted Gouache Background 标准示例",
        "note": "灵动扁平角色穿梭于手绘水粉美术背景"
      }
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-knights-diary",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "中世纪手抄本画框 Knights Diary",
    "dimensions": [
      "artStyle",
      "composition"
    ],
    "tagline": "泛黄羊皮纸卷轴镶嵌着古朴手绘边饰",
    "summary": "画面被镶嵌在带有精美花纹边框的泛黄古旧手抄本页面之内。",
    "description": "影像主动退缩为画面中央的一方矩形图画，周围环绕着褪色的羊皮纸肌理、金箔卷草纹饰与哥特字体手记。极具历史厚重感与民间传说氛围，仿佛在亲手翻阅尘封百年的骑士日志。",
    "promptText": "中世纪手抄本画框 Knights Diary：影像主动退缩为画面中央的一方矩形图画，周围环绕着褪色的羊皮纸肌理、金箔卷草纹饰与哥特字体手记。极具历史厚重感与民间传说氛围，仿佛在亲手翻阅尘封百年的骑士日志。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/viral-looks/knights-diary.jpg",
        "caption": "中世纪手抄本画框 Knights Diary 标准示例",
        "note": "泛黄羊皮纸卷轴镶嵌着古朴手绘边饰"
      }
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-styles-hyperreal-cg-creature",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "超写实 CG 生物 Hyperreal CG Creature",
    "dimensions": [
      "artStyle",
      "lighting"
    ],
    "tagline": "遵循严苛摄影物理的幻想怪兽实拍",
    "summary": "为幻想生物赋予毛孔级皮毛与真实物理光照，营造毫末毕现的实拍奇观。",
    "description": "肌肉随奔跑产生真实皮下滑动，湿润眼角膜反射出片场环境光，即便对象是巨龙或异形也令人深信其活生生存在于镜头前。属于好莱坞顶级视效大片及写实怪兽概念设计的天花板水准。",
    "promptText": "超写实 CG 生物 Hyperreal CG Creature：肌肉随奔跑产生真实皮下滑动，湿润眼角膜反射出片场环境光，即便对象是巨龙或异形也令人深信其活生生存在于镜头前。属于好莱坞顶级视效大片及写实怪兽概念设计的天花板水准。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/studio-looks/hyperreal-cg-creature.jpg",
        "caption": "超写实 CG 生物 Hyperreal CG Creature 标准示例",
        "note": "遵循严苛摄影物理的幻想怪兽实拍"
      }
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-styles-soft-3d-character",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "柔光 3D 卡通角色 Soft 3D Character",
    "dimensions": [
      "artStyle",
      "lighting"
    ],
    "tagline": "长焦暖光下的圆润夸张三维拟真感",
    "summary": "在暖调长焦镜头下呈现夸张卡通比例，皮肤肌理与毛孔质感却极度逼真。",
    "description": "“离谱比例配严谨材质”形成反差萌，浅景深与柔美边缘轮廓光把人物烘托得温暖亲切，毫无塑料硬邦邦的数码感。是主流3D动画电影角色海报与高端品牌虚拟代言人的热门风格。",
    "promptText": "柔光 3D 卡通角色 Soft 3D Character：“离谱比例配严谨材质”形成反差萌，浅景深与柔美边缘轮廓光把人物烘托得温暖亲切，毫无塑料硬邦邦的数码感。是主流3D动画电影角色海报与高端品牌虚拟代言人的热门风格。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/studio-looks/soft-3d-character.jpg",
        "caption": "柔光 3D 卡通角色 Soft 3D Character 标准示例",
        "note": "长焦暖光下的圆润夸张三维拟真感"
      }
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-styles-diorama-render",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "微缩景观渲染 Diorama Render",
    "dimensions": [
      "artStyle",
      "composition"
    ],
    "tagline": "移轴浅景深框住的掌心微缩世界",
    "summary": "将完整小场景浓缩在方寸底座上，并用移轴微距虚化营造桌面模型感。",
    "description": "极浅的景深与高角度俯拍视角强迫大脑将其识别为微型手工模型，四周整齐切断的剖面底座更添几分精致玩具的趣味。常用于游戏箱庭关卡展示、城市规划视觉与可爱主题KV。",
    "promptText": "微缩景观渲染 Diorama Render：极浅的景深与高角度俯拍视角强迫大脑将其识别为微型手工模型，四周整齐切断的剖面底座更添几分精致玩具的趣味。常用于游戏箱庭关卡展示、城市规划视觉与可爱主题KV。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/styles/rendered-in-3d/diorama-render.jpg",
        "caption": "微缩景观渲染 Diorama Render 标准示例",
        "note": "移轴浅景深框住的掌心微缩世界"
      }
    ],
    "mixedCategory": "auteur_style"
  },
  {
    "id": "vs-stylistic-suck",
    "tier": "mixed",
    "group": "medium",
    "groupLabel": "画风",
    "label": "刻意粗糙美学 Stylistic Suck",
    "dimensions": [
      "artStyle",
      "lighting"
    ],
    "tagline": "故意拍出拙劣廉价感反讽主流审美",
    "summary": "刻意追求粗制滥造、穿帮与失真画质，并将其当作核心风格。",
    "description": "歪斜过曝、廉价五毛特效、塑料道具与生硬剪辑并非失误，而是精心设计的反叛姿态。这种“烂到极致即是态度”的恶趣味审美，常能精准戳中反讽喜剧或复古亚文化痛点。",
    "promptText": "刻意粗糙美学 Stylistic Suck：歪斜过曝、廉价五毛特效、塑料道具与生硬剪辑并非失误，而是精心设计的反叛姿态。这种“烂到极致即是态度”的恶趣味审美，常能精准戳中反讽喜剧或复古亚文化痛点。",
    "demos": [
      {
        "id": "cover",
        "url": "/vs-assets/genre-looks/stylistic-suck.jpg",
        "caption": "刻意粗糙美学 Stylistic Suck 标准示例",
        "note": "故意拍出拙劣廉价感反讽主流审美"
      }
    ],
    "mixedCategory": "auteur_style"
  }
]

export const LEGACY_AGENT_REF_ALIASES: Record<string, string> = {
  "cam-dolly-back": "vs-dolly-out",
  "cam-dolly-zoom": "ec-dolly-zoom",
  "cam-drone-fpv": "ec-fpv-drone",
  "cam-handheld": "ec-shaky-cam",
  "cam-low-track": "vs-hero-cam",
  "cam-onetake": "vs-one-er",
  "cam-orbit": "ec-arc-movement",
  "cam-slow-push": "ec-dolly-shot",
  "cam-snorricam": "ec-snorricam",
  "cam-static": "ec-fixed-camera",
  "cam-top-down-god": "ec-overhead",
  "cam-whip-pan": "ec-whip-pan",
  "lens-14-ultra": "vs-ultra-wide-14mm",
  "lens-24": "vs-24mm-wide",
  "lens-35": "vs-35mm-moderate",
  "lens-50": "vs-50mm-normal",
  "lens-85": "vs-85mm-portrait",
  "lens-anamorphic": "vs-anamorphic",
  "lens-extreme-cu": "vs-extreme-close-up",
  "lens-fisheye": "ec-fisheye",
  "lens-high-topdown": "ec-overhead",
  "lens-macro": "vs-macro",
  "lens-split-diopter": "ec-split-diopter",
  "lens-tilt-shift": "ec-tilt-shift",
  "light-biolum": "vs-ultraviolet",
  "light-blue-hour": "vs-blue-hour",
  "light-butterfly": "vs-butterfly-lighting",
  "light-candle-fire": "vs-candlelight",
  "light-chiaroscuro": "vs-chiaroscuro",
  "light-godray": "vs-volumetric-light",
  "light-golden-hour": "vs-golden-hour",
  "light-hard-55": "ec-hard-light",
  "light-high-key": "vs-high-key",
  "light-low-key": "vs-low-key",
  "light-rain-neon": "vs-neon-practical",
  "light-rim-edge": "vs-rim-light",
  "light-seaside": "vs-semi-soft-light",
  "light-silhouette": "ec-silhouette",
  "light-tungsten": "vs-teal-orange",
  "light-window-soft": "vs-window-light",
  "medium-16mm": "vs-photography-tri-x-400",
  "medium-35mm-jp": "vs-photography-pro-400h",
  "medium-cel90": "vs-styles-anime-cel",
  "medium-ink-wash": "vs-styles-ink-wash",
  "medium-kodak5219": "vs-photography-vision3-500t",
  "medium-stained-glass": "ec-reflections",
  "shutter-bullet-time": "ec-bullet-time",
  "shutter-fast-freeze": "ec-freeze-frame",
  "shutter-slow-blur": "ec-motion-blur",
  "shutter-step-print": "ec-step-printing",
  "tone-autumn-rust": "vs-colour-desert-sand",
  "tone-crimson-mint": "vs-colour-bauhaus-primaries",
  "tone-desert-ochre": "vs-colour-desert-sand",
  "tone-duotone-split": "vs-split-tone",
  "tone-morandi-muted": "vs-colour-song-celadon",
  "tone-nordic-cold": "vs-cool-blue",
  "tone-pastel": "vs-colour-rococo-pastel",
  "tone-silver-bw": "vs-monochrome",
  "tone-summer-blue": "vs-colour-jp-airy",
  "tone-sunset-synth": "vs-colour-amber-and-cyan",
  "tone-teal-amber": "vs-teal-orange",
  "tone-wongkarwai": "vs-colour-wong-kar-wai",
  "vs-centered-composition": "ec-central-framing",
  "vs-void": "vs-negative-space",
  "vs-incline": "vs-diagonal-composition",
  "vs-windows": "vs-frame-in-frame",
  "vs-foreground-interest": "vs-dirty-frame",
  "vs-look-space": "vs-rule-of-thirds",
  "vs-forced-perspective": "vs-negative-space",
  "vs-long-shot": "ec-wide-shot",
  "ec-ground-shot": "vs-ground-level-flush",
  "vs-pov": "ec-first-person-pov",
  "vs-dutch-roll": "ec-camera-roll",
  "vs-200mm-long": "vs-135mm-telephoto",
  "vs-compression": "vs-135mm-telephoto",
  "ec-focal-focus": "vs-shallow-focus",
  "vs-rack-focus": "ec-focal-shift",
  "vs-focus-change": "ec-focal-shift",
  "vs-diorama": "ec-tilt-shift",
  "ec-magnification": "vs-macro",
  "vs-chromatic-aberration": "vs-vintage-cine",
  "ec-vignette": "vs-vintage-cine",
  "vs-pan-left": "ec-pan",
  "vs-pan-right": "ec-pan",
  "vs-tilt-up": "ec-tilt",
  "vs-tilt-down": "ec-tilt",
  "vs-whip-tilt": "ec-whip-pan",
  "vs-slow-zoom-out": "ec-zoom-in",
  "vs-rapid-zoom-in": "ec-zoom-in",
  "vs-rapid-zoom-out": "ec-zoom-in",
  "vs-crash-zoom-out": "vs-crash-zoom-in",
  "vs-dolly-in": "ec-dolly-shot",
  "vs-push-in": "ec-dolly-shot",
  "vs-pull-out": "vs-dolly-out",
  "vs-super-dolly-out": "ec-dolly-shot",
  "vs-dolly-left": "ec-trucking",
  "vs-dolly-right": "ec-trucking",
  "vs-pedestal-up": "ec-pedestal",
  "vs-pedestal-down": "ec-pedestal",
  "vs-jib-up": "vs-jib",
  "vs-jib-down": "vs-jib",
  "vs-crane-up": "vs-jib",
  "vs-crane-down": "vs-jib",
  "vs-crane-over": "vs-jib",
  "vs-arc-left": "ec-arc-movement",
  "vs-arc-right": "ec-arc-movement",
  "vs-follow": "ec-locked-on",
  "vs-head-tracking": "ec-locked-on",
  "vs-wandering": "ec-locked-on",
  "vs-bolt-cam": "vs-robo-arm",
  "vs-dolly-zoom-in": "ec-dolly-zoom",
  "vs-dolly-zoom-out": "ec-dolly-zoom",
  "vs-through-object-in": "ec-pass-through",
  "vs-through-object-out": "ec-pass-through",
  "vs-flying-cam-transition": "ec-pass-through",
  "vs-mouth-in": "ec-pass-through",
  "vs-buckle-up": "vs-car-grip",
  "vs-kicker": "vs-rim-light",
  "vs-cameo-lighting": "ec-spotlight",
  "vs-naturalistic-ambient": "vs-semi-soft-light",
  "vs-epiphany": "vs-motivated-lighting",
  "vs-mist": "ec-haze",
  "vs-fog": "ec-haze",
  "vs-dust-motes": "ec-haze",
  "vs-noir": "vs-film-noir",
  "vs-magazine": "vs-blockbuster-gloss",
  "vs-wet-down": "ec-reflections",
  "vs-photography-portra-800": "vs-photography-portra-400",
  "vs-photography-ultramax-400": "vs-photography-gold-200",
  "vs-photography-ektar-100": "vs-photography-gold-200",
  "vs-photography-superia-400": "vs-photography-pro-400h",
  "vs-photography-cinestill-800t": "ec-halation",
  "vs-photography-cinestill-50d": "vs-photography-vision3-500t",
  "vs-photography-astia-100f": "vs-photography-kodachrome-64",
  "vs-photography-provia-100f": "vs-photography-kodachrome-64",
  "vs-photography-ektachrome-e100": "vs-photography-kodachrome-64",
  "vs-photography-acros-100": "vs-photography-tri-x-400",
  "vs-photography-delta-3200": "vs-photography-tri-x-400",
  "vs-photography-double-x-5222": "vs-photography-tri-x-400",
  "vs-photography-fp4-plus": "vs-photography-tri-x-400",
  "vs-photography-hp5-plus": "vs-photography-tri-x-400",
  "vs-photography-pan-f-plus-50": "vs-photography-tri-x-400",
  "vs-photography-tmax-100": "vs-photography-tri-x-400",
  "vs-film-grain": "vs-photography-tri-x-400",
  "vs-photography-pull-processing": "vs-photography-tri-x-400",
  "vs-photography-push-processing": "vs-photography-tri-x-400",
  "vs-photography-expired-film": "vs-light-leak",
  "vs-photography-film-soup": "vs-light-leak",
  "vs-photography-solarisation": "vs-light-leak",
  "vs-photography-harman-phoenix": "vs-light-leak",
  "vs-photography-polaroid-600": "vs-photography-polaroid-sx-70",
  "vs-photography-instax-mini": "vs-photography-polaroid-sx-70",
  "vs-photography-disposable-camera": "vs-photography-polaroid-sx-70",
  "vs-sepia": "vs-warm-amber",
  "vs-vintage": "vs-warm-amber",
  "vs-colour-autumn-woodland": "vs-colour-desert-sand",
  "vs-colour-terracotta": "vs-colour-brass-and-walnut",
  "vs-colour-raw-linen": "vs-colour-brass-and-walnut",
  "vs-colour-fifties-atomic": "vs-colour-seventies-earth",
  "vs-colour-steel-blue-grey": "vs-cool-blue",
  "vs-moonlight-gel": "vs-cool-blue",
  "vs-day-for-night": "vs-cool-blue",
  "vs-blue-depth": "vs-colour-deep-ocean",
  "vs-colour-concrete-and-moss": "vs-colour-deep-ocean",
  "vs-colour-verdigris": "vs-colour-deep-ocean",
  "vs-colour-spring-meadow": "vs-colour-sea-glass",
  "vs-tungsten-balance": "vs-teal-orange",
  "vs-colour-achromatic": "vs-monochrome",
  "vs-colour-warning-red": "vs-colour-neutral-and-accent",
  "vs-colour-bubblegum-pop": "vs-colour-rococo-pastel",
  "vs-colour-art-nouveau-sage": "vs-colour-rococo-pastel",
  "vs-colour-sixties-pop": "vs-colour-memphis-clash",
  "vs-colour-eighties-neon": "vs-colour-memphis-clash",
  "vs-colour-nineties-cmyk": "vs-colour-memphis-clash",
  "vs-hyper-saturation": "vs-colour-memphis-clash",
  "vs-colour-digital-green": "ec-night-vision",
  "vs-photography-lomochrome-purple": "vs-infrared",
  "vs-colour-red-and-green-glow": "vs-colour-wong-kar-wai",
  "vs-fast-motion": "ec-undercranking",
  "vs-low-shutter": "ec-motion-blur",
  "vs-step-printing": "ec-step-printing",
  "vs-stutter": "ec-stutter",
  "vs-timelapse-human": "vs-time-lapse",
  "vs-timelapse-landscape": "vs-time-lapse",
  "vs-timelapse-glam": "vs-time-lapse",
  "vs-boomerang": "ec-boomerang",
  "vs-infinite-loop": "ec-boomerang",
  "vs-particles": "vs-sparks",
  "vs-ocean": "vs-underwater",
  "vs-echo-print": "ec-echo-printing",
  "vs-zoetrope": "ec-echo-printing",
  "vs-typography": "vs-floating-ui",
  "vs-lsd": "vs-altered-state",
  "vs-styles-cel-animation": "vs-styles-anime-cel",
  "vs-styles-cartoon-modern": "vs-styles-broadcast-flat-cartoon",
  "vs-styles-xerographic-line": "vs-styles-rotoscope",
  "vs-akrill": "vs-styles-oil-impasto",
  "vs-canvas": "vs-styles-oil-impasto",
  "vs-agamemnon": "vs-styles-oil-impasto",
  "vs-stop-motion": "ec-stop-motion",
  "vs-styles-claymation": "ec-stop-motion",
  "vs-styles-replacement-face-puppet": "ec-stop-motion",
  "vs-origami": "vs-styles-paper-craft",
  "vs-styles-papercraft-render": "vs-styles-paper-craft",
  "vs-styles-cutout-web-cartoon": "vs-styles-paper-craft",
  "vs-3d-render": "vs-video-game",
  "vs-marble": "vs-styles-clay-render",
  "vs-collage": "vs-mixed-media",
  "vs-paper": "vs-mixed-media",
  "vs-styles-speed-lines": "vs-styles-impact-frame",
  "vs-weirdcore": "ec-dreamcore",
  "vs-match-cut": "vs-graphic-match",
  "vs-crash-cut": "vs-smash-cut",
  "vs-cut-ins": "vs-insert",
  "vs-long-take": "vs-one-er",
  "vs-clean-frame": "vs-negative-space",
  "vs-headroom": "vs-rule-of-thirds",
  "vs-lead-room": "vs-rule-of-thirds",
  "vs-architexture": "vs-one-point-perspective",
  "vs-spherical": "vs-50mm-normal",
  "ec-ultra-wide-zero-d": "vs-ultra-wide-14mm",
  "vs-choker": "ec-close-up",
  "vs-l-shape-composition": "vs-short-siding",
  "vs-visual-weight": "vs-asymmetry",
  "vs-vanishing-point": "vs-leading-lines",
  "vs-repetition-pattern": "vs-one-point-perspective",
  "vs-layered-depth": "vs-deep-staging",
  "vs-contrast-composition": "vs-negative-space",
  "vs-crushed-headroom": "vs-short-siding",
  "vs-open-frame": "vs-short-siding",
  "vs-corner-isolation": "vs-negative-space",
  "vs-vertical-stacking": "vs-deep-staging",
  "vs-back-to-back": "vs-two-shot-confrontation",
  "vs-power-height-contrast": "vs-two-shot-confrontation",
  "vs-birds-eye": "ec-overhead",
  "vs-hip-level": "vs-knee-level",
  "ec-worms-eye": "vs-ground-level-flush",
  "vs-three-quarter": "vs-eye-level",
  "ec-profile-shot": "vs-eye-level",
  "vs-back-shot": "vs-eye-level",
  "vs-frontal-dead-on": "vs-eye-level",
  "vs-three-quarter-rear": "vs-eye-level",
  "vs-childs-eye-level": "vs-knee-level",
  "vs-upside-down-angle": "ec-dutch-angle",
  "vs-balcony-overlook": "ec-high-angle",
  "vs-over-the-shoulder": "ec-over-the-shoulder",
  "vs-key-light": "vs-rembrandt",
  "vs-fill-light": "vs-soft-light",
  "vs-three-point-lighting": "vs-loop-lighting",
  "vs-hair-light": "vs-rim-light",
  "vs-eye-light": "vs-butterfly-lighting",
  "vs-side-lighting": "vs-split-lighting",
  "vs-cross-lighting": "vs-split-lighting",
  "vs-bounce-light": "vs-soft-light",
  "vs-broad-lighting": "vs-loop-lighting",
  "vs-short-lighting": "vs-rembrandt",
  "vs-glam": "vs-butterfly-lighting",
  "vs-available-light": "vs-semi-soft-light",
  "vs-slow-zoom-in": "ec-zoom-in",
  "vs-super-dolly-in": "ec-dolly-shot",
  "vs-slider": "ec-trucking",
  "vs-conveyor": "ec-trucking",
  "ec-tracking": "ec-locked-on",
  "vs-handheld-subtle": "ec-shaky-cam",
  "vs-wiggle": "ec-shaky-cam",
  "vs-steadicam": "ec-locked-on",
  "vs-gimbal": "ec-locked-on",
  "vs-styles-chibi": "vs-styles-anime-cel",
  "vs-styles-mecha-line": "vs-styles-anime-cel",
  "vs-styles-shojo-ink": "vs-styles-screentone",
  "vs-styles-shonen-ink": "vs-styles-screentone",
  "vs-styles-puppet-animation": "ec-stop-motion",
  "vs-styles-cut-out-animation": "vs-styles-paper-craft"
}

const _baseAgentRefMap = new Map(AGENT_REF_PRESETS.map((p) => [p.id, p]))

export const AGENT_REF_MAP = new Map<string, AgentRefPreset>([
  ..._baseAgentRefMap.entries(),
  ...Object.entries(LEGACY_AGENT_REF_ALIASES)
    .map(([oldId, newId]) => {
      const target = _baseAgentRefMap.get(newId)
      return target ? ([oldId, target] as const) : null
    })
    .filter((pair): pair is readonly [string, AgentRefPreset] => Boolean(pair)),
])
