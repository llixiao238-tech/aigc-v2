import { useEffect, useState } from 'react';
import {
  SilkShaderCanvas,
  MagneticField,
  SpecularCard3D,
  HardwareKnob,
  WaveDock,
  ThrowableDeck,
  SpatialNodeCanvas,
  KineticText,
  LiquidIsland,
  XRaySpotlightCard,
  playHardwareTick,
  type SilkPalette
} from '../../components/craft';
import './craft-showcase.css';

const PIPELINE_NODES = [
  {
    id: 'prompt',
    title: '01 · ART DIRECTION SEED',
    subtitle: '暗黑黑曜石金属丝绸 + 85/15 标志性记忆点法则',
    accent: '#38BDF8',
    x: 16,
    y: 56,
    width: 188
  },
  {
    id: 'shader',
    title: '02 · OGL DOMAIN WARP',
    subtitle: '真 WebGL2 GLSL 实时流场 · 3.5% 胶片微粒防色带',
    accent: '#FB923C',
    x: 212,
    y: 224,
    width: 194
  },
  {
    id: 'gate',
    title: '03 · AUDIT & RENDER',
    subtitle: 'Anti-Slop 100/100 门禁通过 · 60fps 离屏休眠',
    accent: '#34D399',
    x: 412,
    y: 74,
    width: 188
  }
];

const PIPELINE_EDGES = [
  { from: 'prompt', to: 'shader', color: '#38BDF8' },
  { from: 'shader', to: 'gate', color: '#FB923C' }
];

const DECK_CARDS = [
  {
    id: 'c1',
    tag: '01 · ART DIRECTION',
    title: '60% 高级感来自真实美术资产',
    description: '将定制光学玻璃、暗黑液态金属丝绸与安藤和纸摄影材质融入代码骨架，彻底跨越“程序员素页面”天花板。',
    accent: '#FB923C'
  },
  {
    id: 'c2',
    tag: '02 · BEYOND LLM',
    title: '把高难物理/WebGL 沉淀为成品组件',
    description: '不再靠文字让大模型每次临场盲写 Shader 和弹簧方程，直接 import 经过编译验证的 Craft Kit 组件。',
    accent: '#38BDF8'
  },
  {
    id: 'c3',
    tag: '03 · VISUAL LOOP',
    title: '像艺术总监一样多轮截图挑刺',
    description: 'Chrome CDP 实测样式 DNA + Anti-Slop 静态审计 + 浏览器真机视觉闭环，确保交付零妥协。',
    accent: '#34D399'
  }
];

export default function CraftShowcasePage() {
  const [mode, setMode] = useState<'workbench' | 'personal'>('workbench');
  const [wbTab, setWbTab] = useState<'shader' | 'nodes'>('shader');
  const [palette, setPalette] = useState<SilkPalette>('ember');
  const [speed, setSpeed] = useState<number>(100);
  const [grain, setGrain] = useState<number>(38);
  const [blendOpacity, setBlendOpacity] = useState<number>(48);
  const [haptic, setHaptic] = useState<boolean>(true);
  const [copiedMsg, setCopiedMsg] = useState<string>('');
  const [showDock, setShowDock] = useState<boolean>(false);

  useEffect(() => {
    if (mode !== 'personal') {
      setShowDock(false);
      return;
    }
    const onScroll = () => setShowDock(window.scrollY > 140);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [mode]);

  const flashMsg = (msg: string) => {
    setCopiedMsg(msg);
    setTimeout(() => setCopiedMsg(''), 2200);
  };

  const handleCopyEmail = async () => {
    const email = 'hello@craftatelier.dev';
    const fallbackCopy = () => {
      try {
        const ta = document.createElement('textarea');
        ta.value = email;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        ta.style.top = '0';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, 9999);
        document.execCommand('copy');
        ta.remove();
      } catch {
        // ignore
      }
    };
    if (window.isSecureContext && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(email);
      } catch {
        fallbackCopy();
      }
    } else {
      fallbackCopy();
    }
    if (haptic) playHardwareTick(1280);
    flashMsg(`已复制 ${email}`);
  };

  return (
    <div className="cs-root">
      {/* 顶部双标杆切换微栏 */}
      <header className="cs-switcher-bar">
        <div className="cs-sw-brand">
          <span className="cs-sw-dot" />
          <span>UI Design Studio · 真实生产级双标杆实战</span>
        </div>

        <div className="cs-sw-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'workbench'}
            className={`cs-sw-btn ${mode === 'workbench' ? 'is-active' : ''}`}
            onClick={() => setMode('workbench')}
          >
            标杆 01 · AIGC 导演级空间工作台
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'personal'}
            className={`cs-sw-btn ${mode === 'personal' ? 'is-active' : ''}`}
            onClick={() => setMode('personal')}
          >
            标杆 02 · 先锋设计工程师个人站
          </button>
        </div>

        <div className="cs-sw-right cs-mono">
          {copiedMsg ? <span style={{ color: '#34D399' }}>✓ {copiedMsg}</span> : <span>REACT 18 · OGL · MOTION 12</span>}
          <a className="cs-pill-link" href="/workshop">
            返回主应用 ↗
          </a>
        </div>
      </header>

      {/* ==================== 标杆 1：AIGC 导演级多维空间工作台 ==================== */}
      {mode === 'workbench' && (
        <div className="cs-wb-shell">
          <aside className="cs-wb-nav">
            <div className="cs-nav-sec cs-mono">DIRECTOR PIPELINE</div>
            <div className="cs-nav-list">
              <button
                type="button"
                className={`cs-nav-btn ${wbTab === 'shader' ? 'is-active' : ''}`}
                onClick={() => setWbTab('shader')}
              >
                <span>◈ 实时 OGL 材质渲染台</span>
                <span className="cs-mono" style={{ fontSize: 10, color: '#FB923C' }}>LIVE</span>
              </button>
              <button
                type="button"
                className={`cs-nav-btn ${wbTab === 'nodes' ? 'is-active' : ''}`}
                onClick={() => setWbTab('nodes')}
              >
                <span>◎ 空间节点编排画布</span>
                <span className="cs-mono" style={{ fontSize: 10 }}>3</span>
              </button>
            </div>

            <div className="cs-nav-sec cs-mono">REAL DNA ANCHORS</div>
            <div className="cs-nav-list">
              <div className="cs-nav-btn" style={{ cursor: 'default' }}>
                <span>Linear Dark · #08090A</span>
                <span className="cs-mono" style={{ fontSize: 10 }}>CDP</span>
              </div>
              <div className="cs-nav-btn" style={{ cursor: 'default' }}>
                <span>Teenage Eng · #FF4F00</span>
                <span className="cs-mono" style={{ fontSize: 10 }}>HW</span>
              </div>
              <div className="cs-nav-btn" style={{ cursor: 'default' }}>
                <span>Raycast · 1px Hairline</span>
                <span className="cs-mono" style={{ fontSize: 10 }}>CDP</span>
              </div>
            </div>

            <div className="cs-nav-card">
              <div className="cs-nav-art" />
              <div className="cs-nav-card-body">
                <strong>Obsidian Metallic Silk</strong>
                已载入高定暗黑金属丝绸主视觉资产，并与 OGL 着色器光学叠加。
              </div>
            </div>
          </aside>

          <main className="cs-wb-stage">
            <div className="cs-stage-top">
              <div>
                <div className="cs-mono" style={{ fontSize: 11, color: '#8A93A4', whiteSpace: 'nowrap' }}>
                  ATELIER // V3
                </div>
              </div>
              <div className="cs-island-anchor">
                <LiquidIsland
                  statusText={`OGL · ${palette.toUpperCase()} · ${(speed / 100).toFixed(2)}x`}
                  dotColor="#34D399"
                  expandedContent={
                    <div className="cs-mono" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 12px', fontSize: 11, whiteSpace: 'nowrap' }}>
                      <span>GPU WEBGL2</span>
                      <span style={{ color: '#34D399', textAlign: 'right' }}>60 FPS</span>
                      <span>GRAIN {(grain / 10).toFixed(1)}%</span>
                      <span style={{ textAlign: 'right' }}>ART {blendOpacity}%</span>
                    </div>
                  }
                />
              </div>
              <div className="cs-sw-tabs">
                <button
                  type="button"
                  className={`cs-sw-btn ${wbTab === 'shader' ? 'is-active' : ''}`}
                  onClick={() => setWbTab('shader')}
                >
                  WebGL 渲染舞台
                </button>
                <button
                  type="button"
                  className={`cs-sw-btn ${wbTab === 'nodes' ? 'is-active' : ''}`}
                  onClick={() => setWbTab('nodes')}
                >
                  空间节点画布
                </button>
              </div>
            </div>

            {wbTab === 'shader' ? (
              <div className="cs-stage-canvas" data-palette={palette}>
                <SilkShaderCanvas palette={palette} speed={speed / 100} grain={grain / 1000} />
                <div className="cs-art-blend" style={{ opacity: blendOpacity / 100 }} />
                <div className="cs-shader-overlay">
                  <div>
                    <div className="cs-mono" style={{ fontSize: 11, color: '#FB923C', letterSpacing: '0.08em' }}>
                      SIGNATURE WORKBENCH · 85% ORDER + 15% REAL WEBGL &amp; HARDWARE CRAFT
                    </div>
                    <h1 className="cs-stage-h">
                      Directing <em>living</em> optical interfaces.
                    </h1>
                    <p className="cs-stage-sub">
                      移动指针扰动底层真实 OGL GLSL 流体着色器，并在右侧拧动冷铝物理旋钮实时调节流速、胶片微粒与高定金属丝绸叠层融合度。
                    </p>
                  </div>

                  <div className="cs-stage-kpis">
                    <div className="cs-kpi-cell">
                      <span className="cs-mono">FLOW VELOCITY</span>
                      <strong className="cs-mono">{(speed / 100).toFixed(2)}x</strong>
                    </div>
                    <div className="cs-kpi-cell">
                      <span className="cs-mono">FILM GRAIN</span>
                      <strong className="cs-mono">{(grain / 10).toFixed(1)}%</strong>
                    </div>
                    <div className="cs-kpi-cell">
                      <span className="cs-mono">ART MIXTURE</span>
                      <strong className="cs-mono">{blendOpacity}%</strong>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <SpatialNodeCanvas initialNodes={PIPELINE_NODES} edges={PIPELINE_EDGES} height={520} />
            )}
          </main>

          <aside className="cs-wb-inspector">
            <div className="cs-hw-module">
              <div className="cs-hw-top cs-mono">
                <span>OP-DIAL // LIVE SHADER CTRL</span>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                  <input type="checkbox" checked={haptic} onChange={(e) => setHaptic(e.target.checked)} />
                  <span>CLICK</span>
                </label>
              </div>
              <div className="cs-hw-knobs">
                <HardwareKnob
                  label="SPEED"
                  value={speed}
                  min={15}
                  max={240}
                  step={5}
                  hapticSound={haptic}
                  formatValue={(v) => `${(v / 100).toFixed(2)}x`}
                  onChange={setSpeed}
                />
                <HardwareKnob
                  label="GRAIN"
                  value={grain}
                  min={0}
                  max={90}
                  step={2}
                  accent
                  hapticSound={haptic}
                  formatValue={(v) => `${(v / 10).toFixed(1)}%`}
                  onChange={setGrain}
                />
                <HardwareKnob
                  label="ART MIX"
                  value={blendOpacity}
                  min={0}
                  max={95}
                  step={5}
                  hapticSound={haptic}
                  formatValue={(v) => `${v}%`}
                  onChange={setBlendOpacity}
                />
              </div>
              <div className="cs-hw-keys">
                {(['ember', 'obsidian', 'emerald', 'wabi'] as SilkPalette[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`cs-hw-key ${palette === p ? (p === 'ember' ? 'is-orange' : 'is-active') : ''}`}
                    onClick={() => {
                      if (haptic) playHardwareTick(1120);
                      setPalette(p);
                    }}
                  >
                    {p.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <XRaySpotlightCard
              style={{ padding: 16 }}
              underlay={
                <div className="cs-mono" style={{ padding: 16, fontSize: 11, color: '#FDBA74', lineHeight: 1.8 }}>
                  <div>RENDERER: OGL WEBGL2</div>
                  <div>SHADER: 2ND-ORDER FBM WARP</div>
                  <div>AUDIO: 12MS TRIANGLE OSCILLATOR</div>
                  <div>ANTI-SLOP AUDIT: 100 / 100</div>
                </div>
              }
            >
              <div className="cs-mono" style={{ fontSize: 10, color: '#FB923C' }}>X-RAY ARCHITECTURE LENS</div>
              <div style={{ fontSize: 14, fontWeight: 600, margin: '6px 0 4px' }}>划过查看底层管线参数</div>
              <p style={{ margin: 0, fontSize: 12, color: '#949CAB' }}>
                全部交互均由安装在本项目的 <code>components/craft</code> 成品组件直接驱动。
              </p>
            </XRaySpotlightCard>
          </aside>
        </div>
      )}

      {/* ==================== 标杆 2：先锋设计工程师个人站 ==================== */}
      {mode === 'personal' && (
        <div className="cs-ps-wrap">
          {/* 首屏：高定黑曜石液态金属丝绸 + 高斯引力排版波纹 + 磁吸 CTA */}
          <section className="cs-ps-hero craft-film-grain">
            <div className="cs-ps-hero-art" />
            <div className="cs-ps-inner">
              <div className="cs-ps-ruler cs-mono">
                <span className="cs-now-pill">
                  <span className="cs-now-dot" />
                  <span>NOW BUILDING AIGC ATELIER · SHANGHAI</span>
                </span>
                <KineticText text="CRAFT_ENGINEER // 2026" mode="cipher" />
              </div>

              <div className="cs-ps-hero-main">
                <div>
                  <div className="cs-ps-eyebrow cs-mono">DESIGN ENGINEER · CREATIVE TECHNOLOGIST</div>
                  <h1 className="cs-ps-h1">
                    <KineticText text="BEYOND AVERAGE." mode="proximity" accentColor="#FB923C" />
                  </h1>
                  <div className="cs-ps-serif-sub">
                    Sculpting tactile tools, optical surfaces &amp; quiet software.
                  </div>
                  <p className="cs-ps-bio">
                    拒绝大模型平均审美。用 85% 精密克制的工程骨架，托举 15% 真实物理、WebGL 光场与高定视觉美术资产，打造让人忍不住停留把玩的数字软件。
                  </p>
                </div>

                <MagneticField as="button" className="cs-mag-cta" onClick={handleCopyEmail}>
                  <span>COPY<br />EMAIL ↗</span>
                </MagneticField>
              </div>
            </div>
          </section>

          {/* 第二屏：3D 镜面全息展卡 + 真物理抛甩卡堆 */}
          <section className="cs-ps-section">
            <div className="cs-sec-head">
              <div>
                <div className="cs-mono" style={{ fontSize: 11, color: '#FB923C' }}>01 / SELECTED ARTIFACTS</div>
                <h2>精选作品与可把玩工艺实验</h2>
              </div>
              <span className="cs-mono" style={{ fontSize: 11.5, color: '#8A93A4' }}>
                HOVER 3D CARDS · DRAG &amp; THROW DECK
              </span>
            </div>

            <div className="cs-work-grid">
              <SpecularCard3D className="cs-spec-card cs-spec-card-dark" maxTilt={10}>
                <span className="cs-mono cs-card-eyebrow-pill">01 · AIGC WORKBENCH</span>
                <div style={{ transform: 'translateZ(24px)' }}>
                  <strong style={{ fontSize: 20, display: 'block', marginBottom: 6 }}>Atelier Director Studio</strong>
                  <p style={{ margin: 0, fontSize: 12.5, color: 'rgba(239,242,247,0.78)' }}>
                    融合 OGL 实时流场、可拖拽空间节点画布与 Teenage Engineering 硬件触感旋钮的新一代 AI 导演台。
                  </p>
                </div>
              </SpecularCard3D>

              <SpecularCard3D className="cs-spec-card cs-spec-card-wabi" maxTilt={10}>
                <span className="cs-mono cs-card-eyebrow-pill">02 · EDITORIAL CRAFT</span>
                <div style={{ transform: 'translateZ(24px)' }}>
                  <strong style={{ fontSize: 20, display: 'block', marginBottom: 6 }}>Kanso Architectural System</strong>
                  <p style={{ margin: 0, fontSize: 12.5, color: 'rgba(239,242,247,0.82)' }}>
                    从安藤忠雄光影与日式和纸提炼的零噪点建筑排版体系，让长时思考与创作重获宁静。
                  </p>
                </div>
              </SpecularCard3D>

              <div className="cs-deck-panel">
                <div className="cs-mono" style={{ fontSize: 10.5, color: '#949CAB', alignSelf: 'flex-start' }}>
                  DESIGN NOTES · THROWABLE DECK
                </div>
                <ThrowableDeck cards={DECK_CARDS} width={300} height={192} />
                <div className="cs-mono" style={{ fontSize: 10.5, color: '#5E6676' }}>
                  TRUE POINTER VELOCITY SPRING
                </div>
              </div>
            </div>
          </section>

          {/* 第三屏：安藤和纸建筑主视觉 + 动力学翻滚字轮写作列表 */}
          <section className="cs-wabi-band">
            <div className="cs-wabi-inner">
              <div>
                <div className="cs-mono" style={{ fontSize: 11, color: '#C43B27', letterSpacing: '0.08em' }}>
                  02 / MONOGRAPH &amp; WRITING
                </div>
                <h2 className="cs-wabi-title">光影、克制与不可替代的手感。</h2>

                <div>
                  {[
                    ['Why 60% of UI Luxury Is Art Direction, Not CSS', '2026'],
                    ['Building Velocity-Preserving Springs in React 18', '2026'],
                    ['Domain-Warped OGL Shaders Without Bloat', '2025'],
                    ['Tactile 12ms Web Audio for Hardware-Inspired Tools', '2025']
                  ].map(([title, yr]) => (
                    <div key={title} className="cs-essay-row">
                      <KineticText text={title} mode="slot" accentColor="#C43B27" />
                      <span className="cs-mono" style={{ fontSize: 12, color: '#6E685E' }}>{yr}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="cs-wabi-aside cs-mono">
                <span>KANSO PLATE // 02</span>
                <span>TRAVERTINE &amp; VERMILION STUDY</span>
              </div>
            </div>
          </section>

          {/* 底部真余弦波浪放大 Dock（首屏自动隐匿避免遮挡第二屏，向下滚动后渐入） */}
          <div className={`cs-dock-float ${showDock ? 'is-visible' : ''}`}>
            <WaveDock
              items={[
                { id: 'top', label: '回到顶部', icon: '▲', onClick: () => window.scrollTo({ top: 0, behavior: 'smooth' }) },
                { id: 'wb', label: '切换至导演工作台标杆', icon: '◈', onClick: () => setMode('workbench') },
                { id: 'mail', label: '一键复制邮箱', icon: '✉', active: true, onClick: handleCopyEmail },
                { id: 'app', label: '进入主工作区', icon: '↗', onClick: () => { window.location.href = '/workshop'; } }
              ]}
            />
          </div>
        </div>
      )}
    </div>
  );
}
