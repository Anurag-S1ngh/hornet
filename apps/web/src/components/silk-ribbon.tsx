"use client";

import { cn } from "@hornet/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

/**
 * A wide band of flowing silk (orange → coral → pink → violet → pale blue) drawn by a single
 * fragment shader. It animates slowly, renders one still frame for reduced motion, pauses when
 * off-screen or in a background tab, and falls back to a CSS gradient when WebGL is unavailable.
 * Purely decorative: hidden from assistive tech and never intercepts pointer events.
 */

const VERTEX = `
attribute vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
`;

const FRAGMENT = `
precision highp float;
uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_anchor;   // where the band enters, in [0..1] canvas space (y up)
uniform vec2 u_dir;      // direction the band travels
uniform float u_width;   // half-width of the band relative to canvas height

const vec3 C_ORANGE = vec3(0.992, 0.592, 0.086);
const vec3 C_CORAL  = vec3(0.992, 0.443, 0.278);
const vec3 C_PINK   = vec3(0.996, 0.529, 0.906);
const vec3 C_VIOLET = vec3(0.506, 0.388, 1.000);
const vec3 C_BLUE   = vec3(0.690, 0.835, 1.000);

vec3 palette(float x) {
  x = clamp(x, 0.0, 1.0);
  vec3 c = mix(C_ORANGE, C_CORAL, smoothstep(0.00, 0.26, x));
  c = mix(c, C_PINK,   smoothstep(0.22, 0.50, x));
  c = mix(c, C_VIOLET, smoothstep(0.48, 0.76, x));
  c = mix(c, C_BLUE,   smoothstep(0.74, 1.00, x));
  return c;
}

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

// One sheet of silk. Returns premultiplied colour + alpha.
vec4 sheet(vec2 p, float t, float shift, float widthScale, float phase, float bright) {
  vec2 d = normalize(u_dir);
  vec2 n = vec2(-d.y, d.x);
  vec2 q = p - u_anchor * vec2(u_res.x / u_res.y, 1.0);
  float along = dot(q, d);
  float across = dot(q, n);

  // The band's shape is mostly fixed (a gentle S-curve) and only breathes slightly over time;
  // the motion lives in the folds below, so the band never drifts across the hero text.
  float off = shift
    + 0.070 * sin(along * 2.1 + phase)
    + 0.022 * sin(along * 2.1 - t * 0.9 + phase)
    + 0.012 * sin(along * 4.3 + t * 0.7 + phase * 1.7);
  float w = u_width * widthScale
    * (1.0 + 0.14 * sin(along * 1.6 + phase) + 0.05 * sin(along * 1.6 + t * 0.6));
  float v = (across - off) / w;              // -1..1 across the band

  // Silk has a clean edge: keep the falloff narrow (just enough to anti-alias).
  float aa = 2.5 / (u_res.y * w);
  float edge = 1.0 - smoothstep(1.0 - aa * 2.0, 1.0, abs(v));
  if (edge <= 0.0) return vec4(0.0);

  // Folds: a twisting phase that varies along and across the sheet.
  float fold = v * 3.4
    + 1.9 * sin(along * 2.6 - t * 1.3 + v * 1.3 + phase)
    + 0.7 * sin(along * 5.5 + t * 0.9 + v * 0.6);
  float shade = 0.5 + 0.5 * cos(fold);
  float broad = pow(0.5 + 0.5 * sin(fold + 0.9), 4.0);
  float sharp = pow(0.5 + 0.5 * sin(fold + 1.05), 42.0);

  float hue = 0.5 + 0.5 * v * 0.92 + 0.10 * sin(along * 1.2 - t * 0.5 + phase);
  vec3 base = palette(hue);
  // Shadowed folds lean toward violet rather than grey/brown, which keeps the colour clean.
  vec3 deep = mix(base, vec3(0.42, 0.26, 0.86), 0.22) * 0.9;
  vec3 col = mix(deep, base, 0.25 + 0.75 * shade);
  col += (broad * 0.16 + sharp * 0.5) * bright;
  // Edges curl away from the light, which gives the sheet its volume.
  col *= mix(0.78, 1.0, smoothstep(1.0, 0.7, abs(v)));
  // A fine bright rim just inside the edge facing the light.
  col += 0.22 * bright * smoothstep(0.86, 0.96, v) * (1.0 - smoothstep(0.96, 1.0, v));

  // Fade the leading edge out so the band dissolves rather than ending.
  float reach = length(vec2(u_res.x / u_res.y, 1.0));
  float tail = smoothstep(reach * 0.95, reach * 0.55, along);
  float a = edge * tail;
  return vec4(col * a, a);
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  vec2 p = gl_FragCoord.xy / u_res.y;
  float t = u_time;

  // Back to front. Each front sheet casts a soft shadow onto what lies behind it.
  vec4 s1 = sheet(p, t * 0.85, 0.24, 0.50, 2.1, 0.6);
  vec4 s2 = sheet(p, t, 0.00, 1.00, 0.0, 1.0);
  vec4 s3 = sheet(p, t * 1.1, -0.19, 0.40, 4.2, 0.9);
  vec4 acc = s1;
  acc.rgb *= 1.0 - 0.18 * s2.a;
  acc = s2 + acc * (1.0 - s2.a);
  acc.rgb *= 1.0 - 0.14 * s3.a;
  acc = s3 * 0.9 + acc * (1.0 - s3.a * 0.9);

  // Soft fade at the bottom of the canvas.
  acc *= smoothstep(0.0, 0.28, uv.y);
  // Dither to avoid banding in the gradients.
  acc.rgb += (hash(gl_FragCoord.xy + fract(t)) - 0.5) / 255.0;
  gl_FragColor = acc;
}
`;

type Variant = "hero" | "panel";
type Preset = { anchor: [number, number]; dir: [number, number]; width: number };

const PRESETS: Record<Variant | "band", Preset> = {
  // Enters at the top-right corner and sweeps down-left behind the right of the hero.
  hero: { anchor: [1.1, 1.08], dir: [-0.6, -1.0], width: 0.3 },
  // Tall side panels: enters along the top and curls out through the right edge, leaving the
  // lower part of the panel calm for text.
  panel: { anchor: [0.55, 1.12], dir: [0.5, -1.0], width: 0.22 },
  // Short, wide canvases (the hero on phones and tablets): a shallower sweep from the
  // top-right so the band crosses most of the width instead of clipping the corner.
  band: { anchor: [1.06, 1.3], dir: [-1.5, -1.0], width: 0.3 },
};

/** Canvases shorter than this (CSS px) are treated as a top band. */
const BAND_MAX_HEIGHT = 480;

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function SilkRibbon({
  className,
  variant = "hero",
}: {
  className?: string;
  variant?: Variant;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      powerPreference: "low-power",
    });
    if (!gl) {
      setFallback(true);
      return;
    }

    const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl.createProgram();
    if (!vs || !fs || !program) {
      setFallback(true);
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      setFallback(true);
      return;
    }
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(program, "a_pos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(program, "u_res");
    const uTime = gl.getUniformLocation(program, "u_time");
    const uAnchor = gl.getUniformLocation(program, "u_anchor");
    const uDir = gl.getUniformLocation(program, "u_dir");
    const uWidth = gl.getUniformLocation(program, "u_width");
    function applyPreset(cssHeight: number) {
      if (!gl) return;
      const preset =
        variant === "hero" && cssHeight < BAND_MAX_HEIGHT ? PRESETS.band : PRESETS[variant];
      gl.uniform2f(uAnchor, ...preset.anchor);
      gl.uniform2f(uDir, ...preset.dir);
      gl.uniform1f(uWidth, preset.width);
    }

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    // The ribbon is soft; rendering below device resolution keeps it cheap without visible loss.
    const scale = Math.min(window.devicePixelRatio || 1, 2) * 0.75;

    let width = 0;
    let height = 0;
    function resize() {
      if (!canvas || !gl) return;
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width * scale));
      height = Math.max(1, Math.round(rect.height * scale));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.uniform2f(uRes, width, height);
      applyPreset(rect.height);
    }

    // A pleasant fixed moment, used for the still frame.
    const STILL_TIME = 7.3;
    let elapsed = STILL_TIME;
    let last = 0;
    let frame = 0;
    let onScreen = true;

    function draw() {
      if (!gl) return;
      gl.uniform1f(uTime, elapsed);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function tick(now: number) {
      frame = 0;
      if (last) elapsed += Math.min((now - last) / 1000, 0.05) * 0.9;
      last = now;
      draw();
      schedule();
    }

    function schedule() {
      if (frame || reduceMotion.matches || !onScreen || document.hidden) return;
      frame = requestAnimationFrame(tick);
    }

    function stop() {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
    }

    function refresh() {
      stop();
      if (reduceMotion.matches) {
        elapsed = STILL_TIME;
        draw();
      } else {
        schedule();
      }
    }

    resize();
    draw();
    schedule();

    const resizeObserver = new ResizeObserver(() => {
      resize();
      draw();
    });
    resizeObserver.observe(canvas);

    const visibility = new IntersectionObserver(([entry]) => {
      onScreen = entry?.isIntersecting ?? true;
      refresh();
    });
    visibility.observe(canvas);

    document.addEventListener("visibilitychange", refresh);
    reduceMotion.addEventListener("change", refresh);

    const onLost = (event: Event) => {
      event.preventDefault();
      stop();
      setFallback(true);
    };
    canvas.addEventListener("webglcontextlost", onLost);

    return () => {
      stop();
      resizeObserver.disconnect();
      visibility.disconnect();
      document.removeEventListener("visibilitychange", refresh);
      reduceMotion.removeEventListener("change", refresh);
      canvas.removeEventListener("webglcontextlost", onLost);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [variant]);

  return (
    <div aria-hidden="true" className={cn("pointer-events-none", className)}>
      {fallback ? (
        <div
          className={cn("silk-fallback size-full", variant === "panel" && "silk-fallback-panel")}
        />
      ) : (
        <canvas ref={canvasRef} className="block size-full" />
      )}
    </div>
  );
}
