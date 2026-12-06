import { useEffect, useRef } from 'react';
import { Renderer, Program, Mesh, Triangle } from 'ogl';

export type SilkPalette = 'ember' | 'obsidian' | 'emerald' | 'wabi';

export interface SilkShaderCanvasProps {
  palette?: SilkPalette;
  speed?: number;
  grain?: number;
  className?: string;
  style?: React.CSSProperties;
}

const PALETTES: Record<SilkPalette, { bg: [number, number, number]; mid: [number, number, number]; rim: [number, number, number] }> = {
  ember: {
    bg: [0.031, 0.035, 0.051],
    mid: [0.22, 0.11, 0.06],
    rim: [0.96, 0.56, 0.24]
  },
  obsidian: {
    bg: [0.027, 0.035, 0.055],
    mid: [0.11, 0.16, 0.25],
    rim: [0.76, 0.85, 0.96]
  },
  emerald: {
    bg: [0.024, 0.047, 0.043],
    mid: [0.06, 0.24, 0.21],
    rim: [0.32, 0.88, 0.72]
  },
  wabi: {
    bg: [0.949, 0.937, 0.914],
    mid: [0.87, 0.84, 0.78],
    rim: [0.769, 0.231, 0.153]
  }
};

const VERTEX = /* glsl */ `
  attribute vec2 uv;
  attribute vec2 position;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position, 0.0, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform vec2 uResolution;
  uniform vec2 uMouse;
  uniform vec3 uColorBg;
  uniform vec3 uColorMid;
  uniform vec3 uColorRim;
  uniform float uGrain;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 2.02;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 st = vUv;
    // 顶部左对齐稳定像素密度坐标系：容器展开/收起或拖拽宽高时既有区域纹理纹丝不动，平滑揭露下方纹理
    vec2 px = vec2(st.x * uResolution.x, (1.0 - st.y) * uResolution.y);
    vec2 p = px / 260.0;

    // 指针柔顺流体波纹扰动
    vec2 m = vec2(uMouse.x * uResolution.x, (1.0 - uMouse.y) * uResolution.y) / 260.0;
    float md = length(p - m);
    vec2 ripple = normalize(p - m + 0.0001) * exp(-md * 2.6) * 0.24;

    float t = uTime * 0.16;
    vec2 q = vec2(
      fbm(p + vec2(0.0, 0.0) + t),
      fbm(p + vec2(5.2, 1.3) - t * 0.8)
    );
    vec2 r = vec2(
      fbm(p + 2.8 * q + vec2(1.7, 9.2) + t * 0.6 + ripple),
      fbm(p + 2.8 * q + vec2(8.3, 2.8) - t * 0.5)
    );
    float f = fbm(p + 2.2 * r);

    // 三阶大师克制丝绸映射 + 锐利微折边高光
    vec3 col = mix(uColorBg, uColorMid, smoothstep(0.18, 0.68, f));
    float ridge = smoothstep(0.58, 0.92, f) * smoothstep(0.25, 0.85, length(r));
    col = mix(col, uColorRim, ridge * 0.62);

    // 胶片微颗粒消除 8-bit 色带
    float g = (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) * uGrain;
    col += g;

    gl_FragColor = vec4(col, 1.0);
  }
`;

/**
 * 真 WebGL (OGL) 实时域扭曲丝绸流体着色器画布
 * 内置 IntersectionObserver 离屏暂停与 prefers-reduced-motion 自动静态降级
 */
export function SilkShaderCanvas({
  palette = 'ember',
  speed = 1,
  grain = 0.038,
  className,
  style
}: SilkShaderCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const palRef = useRef(palette);
  palRef.current = palette;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: Renderer | null = null;
    try {
      renderer = new Renderer({ dpr: Math.min(window.devicePixelRatio || 1, 1.75), alpha: false, antialias: false });
    } catch {
      return;
    }

    const gl = renderer.gl;
    gl.canvas.style.width = '100%';
    gl.canvas.style.height = '100%';
    gl.canvas.style.display = 'block';
    host.appendChild(gl.canvas);

    const p0 = PALETTES[palRef.current] || PALETTES.ember;
    const mouse = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };

    const program = new Program(gl, {
      vertex: VERTEX,
      fragment: FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uResolution: { value: [host.clientWidth || 1, host.clientHeight || 1] },
        uMouse: { value: [0.5, 0.5] },
        uColorBg: { value: [...p0.bg] },
        uColorMid: { value: [...p0.mid] },
        uColorRim: { value: [...p0.rim] },
        uGrain: { value: grain }
      }
    });

    const mesh = new Mesh(gl, { geometry: new Triangle(gl), program });

    let lastW = 0;
    let lastH = 0;
    const resize = () => {
      if (!renderer || !host) return;
      const w = Math.max(host.clientWidth, 1);
      const h = Math.max(host.clientHeight, 1);
      if (w === lastW && h === lastH) return;
      lastW = w;
      lastH = h;
      renderer.setSize(w, h);
      program.uniforms.uResolution.value = [w, h];
      // WebGL 改变 canvas 宽高会立即清空绘制缓冲，必须同步补绘一帧以彻底消除拖拽缩放时的变暗闪烁
      renderer.render({ scene: mesh });
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    const onPointerMove = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      if (!r.width || !r.height) return;
      mouse.tx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      mouse.ty = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height));
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    let visible = true;
    const io = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.01 }
    );
    io.observe(host);

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let last = performance.now();

    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;

      if (visible && !document.hidden) {
        const target = PALETTES[palRef.current] || PALETTES.ember;
        // 丝滑色盘插值过渡
        for (let i = 0; i < 3; i++) {
          program.uniforms.uColorBg.value[i] += (target.bg[i] - program.uniforms.uColorBg.value[i]) * 0.06;
          program.uniforms.uColorMid.value[i] += (target.mid[i] - program.uniforms.uColorMid.value[i]) * 0.06;
          program.uniforms.uColorRim.value[i] += (target.rim[i] - program.uniforms.uColorRim.value[i]) * 0.06;
        }
        mouse.x += (mouse.tx - mouse.x) * 0.07;
        mouse.y += (mouse.ty - mouse.y) * 0.07;
        program.uniforms.uMouse.value = [mouse.x, mouse.y];
        program.uniforms.uTime.value += dt * speed;
        renderer?.render({ scene: mesh });
      }
      if (!reduced) rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      gl.canvas.remove();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, [speed, grain]);

  return (
    <div
      ref={hostRef}
      className={className}
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', ...style }}
      aria-hidden="true"
    />
  );
}
