'use client';

import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Environment, Lightformer, MeshTransmissionMaterial, useGLTF } from '@react-three/drei';
import type { MotionValue } from 'motion/react';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';

// Built in Blender by apps/web/blender/build_models.py. Draco decoder is served locally.
const MODEL = '/models/spotr.glb';
const DRACO = '/draco/';
useGLTF.preload(MODEL, DRACO);

const LIME = new THREE.Color('#b4f22e');

const RIM_SHADER = {
  uniforms: {},
  vertexShader: /* glsl */ `
    varying vec3 vNormal;
    varying vec3 vView;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vNormal = normalize(normalMatrix * normal);
      vView = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }
  `,
  fragmentShader: /* glsl */ `
    varying vec3 vNormal;
    varying vec3 vView;
    void main() {
      float facing = clamp(dot(vNormal, vView), 0.0, 1.0);
      float rim = pow(1.0 - facing, 3.2);
      // Which side of the bubble this is, in view space.
      float lime = smoothstep(-0.1, 0.75, dot(vNormal, normalize(vec3(0.75, -0.65, 0.1))));
      float key = smoothstep(0.2, 0.9, dot(vNormal, normalize(vec3(-0.6, 0.75, 0.3))));
      vec3 white = vec3(1.0);
      vec3 green = vec3(0.71, 0.95, 0.18);
      vec3 col = mix(white * (0.35 + 0.9 * key), green * 1.6, lime);
      float a = rim * (0.55 + 0.9 * max(key, lime));
      gl_FragColor = vec4(col * a, a);
    }
  `,
};
/** Bubble width in model units (Blender cube size). */
const BUBBLE_UNITS = 2.5;

type SceneProps = {
  /** Lower-cost settings for phones and weak GPUs. */
  lite?: boolean;
  reducedMotion?: boolean;
  onReady?: () => void;
  /** Pauses rendering when the hero is off screen. */
  active?: boolean;
  /** DOM box the bubble sits in (the "o" of the wordmark). */
  anchor?: React.RefObject<HTMLElement | null>;
  /** 0..1 scroll progress through the hero: the bubble leaves its slot and grows. */
  progress?: MotionValue<number>;
  /** Element that receives pointer events, so the canvas can ignore them. */
  eventSource?: React.RefObject<HTMLElement | null>;
};

export default function GlassScene({ lite = false, reducedMotion = false, onReady, active = true, anchor, progress, eventSource }: SceneProps) {
  return (
    <Canvas
      camera={{ position: [0, 0, 7.4], fov: 30 }}
      dpr={lite ? [1, 1.5] : [1, 2]}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      frameloop={active ? 'always' : 'never'}
      eventSource={eventSource as React.RefObject<HTMLElement> | undefined}
      style={eventSource ? { pointerEvents: 'none' } : undefined}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
      }}
    >
      <ambientLight intensity={0.3} />
      <directionalLight position={[3, 5, 4]} intensity={2.4} />
      <directionalLight position={[-4, -2, 3]} intensity={0.6} />

      <Suspense fallback={null}>
        <Rig reducedMotion={reducedMotion} anchor={anchor} progress={progress}>
          <Backdrop />
          <Model lite={lite} reducedMotion={reducedMotion} onReady={onReady} />
        </Rig>
      </Suspense>

      {/* Studio light from lightformers: gives the glass its rim highlights without an HDR download. */}
      {/* Thin, bright strips read as crisp specular lines on the rim (like the logo);
          big panels read as dull grey bands. */}
      <Environment resolution={lite ? 512 : 1024} frames={1}>
        <Lightformer form="rect" intensity={9} position={[-1, 5, 3]} scale={[7, 0.22, 1]} rotation-x={Math.PI / 2} />
        <Lightformer form="rect" intensity={4} position={[-5, 1, 2]} scale={[0.22, 7, 1]} rotation-y={Math.PI / 2} />
        <Lightformer form="rect" intensity={2} position={[5, 0.5, 1]} scale={[0.2, 5, 1]} rotation-y={-Math.PI / 2} />
        <Lightformer form="rect" intensity={0.4} position={[0, 0, 8]} scale={[12, 12, 1]} />
        {/* Lime glow wrapping the bottom-right rim. */}
        <Lightformer form="circle" color="#b4f22e" intensity={9} position={[3.5, -3.5, 2.5]} scale={[3.5, 1.6, 1]} target={[0, 0, 0]} />
      </Environment>
    </Canvas>
  );
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * Places the bubble over its DOM anchor (the wordmark slot), follows the pointer, and on
 * scroll lifts it out of the slot toward the centre while it grows. Includes a liquid
 * drop-in on first load.
 */
function Rig({
  children,
  reducedMotion,
  anchor,
  progress,
}: {
  children: React.ReactNode;
  reducedMotion: boolean;
  anchor?: React.RefObject<HTMLElement | null>;
  progress?: MotionValue<number>;
}) {
  const ref = useRef<THREE.Group>(null);
  const born = useRef<number | null>(null);
  const { size, viewport, gl } = useThree();

  // The slot's offset from the canvas centre, in CSS px. Both live in the sticky hero stage,
  // so it only changes on resize: measure then, not every frame (layout reads per frame are
  // costly, Safari especially).
  const slotBox = useRef<{ dx: number; dy: number; w: number } | null>(null);
  useEffect(() => {
    const el = anchor?.current;
    if (!el) return;
    const measure = () => {
      const cr = gl.domElement.getBoundingClientRect();
      const ar = el.getBoundingClientRect();
      slotBox.current = {
        dx: ar.left + ar.width / 2 - (cr.left + cr.width / 2),
        dy: ar.top + ar.height / 2 - (cr.top + cr.height / 2),
        w: ar.width,
      };
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    ro.observe(gl.domElement);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [anchor, gl]);

  useFrame((state, delta) => {
    const g = ref.current;
    if (!g) return;
    const t = state.clock.elapsedTime;
    if (born.current === null) born.current = t;
    const age = t - born.current;
    const p = progress ? progress.get() : Math.min(window.scrollY / window.innerHeight, 1);
    const k = smooth(Math.min(1, Math.max(0, p / 0.75)));

    // Where the slot is, in scene units at z = 0.
    let ax = 0;
    let ay = 0;
    let s0 = 1;
    const box = slotBox.current;
    if (box) {
      const upp = viewport.width / size.width;
      ax = box.dx * upp;
      ay = -box.dy * upp;
      s0 = (box.w * upp * 0.94) / BUBBLE_UNITS;
    }
    const sEnd = Math.min(s0 * 3.2, (viewport.height * 0.62) / BUBBLE_UNITS, (viewport.width * 0.7) / BUBBLE_UNITS);

    const px = reducedMotion ? 0 : state.pointer.x;
    const py = reducedMotion ? 0 : state.pointer.y;
    // Gentle, weighty tilt toward the cursor: small angles and slow easing, so the
    // bubble leans like a physical object instead of swinging and showing its sides.
    const idle = reducedMotion ? 0 : Math.sin(t * 0.45) * 0.04;
    // Scroll turns it about 30°, never far enough to show the back of the earbud.
    g.rotation.y = THREE.MathUtils.damp(g.rotation.y, px * 0.2 + idle + k * 0.5, 2.2, delta);
    g.rotation.x = THREE.MathUtils.damp(g.rotation.x, -py * 0.12 + k * 0.25, 2.2, delta);

    const bob = reducedMotion ? 0 : Math.sin(t * 0.8) * 0.04 * s0;
    g.position.x = THREE.MathUtils.lerp(ax, 0, k);
    g.position.y = THREE.MathUtils.lerp(ay, viewport.height * 0.06, k) + bob;

    // Entrance: under-damped spring on scale, like a drop of liquid settling.
    const entrance = reducedMotion ? 1 : 1 - Math.exp(-age * 4.5) * Math.cos(age * 11);
    const s = entrance * THREE.MathUtils.lerp(s0, sEnd, k);
    g.scale.set(s * (1 + (1 - entrance) * 0.15), s * (1 - (1 - entrance) * 0.15), s);
  });
  return (
    <group ref={ref} scale={0}>
      {children}
    </group>
  );
}

type GLTFNodes = Record<string, THREE.Mesh>;

function Model({ lite, reducedMotion, onReady }: { lite: boolean; reducedMotion: boolean; onReady?: () => void }) {
  const { nodes } = useGLTF(MODEL, DRACO) as unknown as { nodes: GLTFNodes };
  const shell = useRef<THREE.Mesh>(null);
  const inner = useRef<THREE.Group>(null);
  const dumbbell = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);
  const squish = useRef(0);
  const spin = useRef(0);
  const readyFired = useRef(false);

  const white = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#f6f6f3',
        roughness: 0.24,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
        sheen: 0.25,
      }),
    [],
  );
  const grille = useMemo(() => new THREE.MeshStandardMaterial({ color: '#0b0b0b', roughness: 0.55 }), []);
  const lime = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: LIME,
        emissive: LIME,
        emissiveIntensity: 0.45,
        roughness: 0.22,
        clearcoat: 0.8,
      }),
    [],
  );

  const earbud = nodes.Earbud;
  const earbudGrille = nodes.EarbudGrille;
  const db = nodes.Dumbbell;
  const dbBase = useMemo(() => db.rotation.clone(), [db]);

  useFrame((state, delta) => {
    if (!readyFired.current) {
      readyFired.current = true;
      onReady?.();
    }
    const t = state.clock.elapsedTime;
    squish.current = THREE.MathUtils.damp(squish.current, 0, 5, delta);
    const sq = Math.sin(squish.current * Math.PI) * 0.1;
    const hover = hovered ? 1.03 : 1;
    shell.current?.scale.set(hover * (1 + sq), hover * (1 - sq), hover * (1 + sq));
    if (inner.current && !reducedMotion) {
      inner.current.rotation.z = Math.sin(t * 0.7) * 0.04;
      inner.current.position.y = Math.sin(t * 1.2) * 0.035;
    }
    if (dumbbell.current) {
      spin.current = THREE.MathUtils.damp(spin.current, 0, 2.4, delta);
      // One full turn on click, settling back to the modelled pose (2π ≡ 0).
      dumbbell.current.rotation.set(dbBase.x + spin.current * Math.PI * 2, dbBase.y, dbBase.z);
    }
  });

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    squish.current = 1;
    spin.current = 1;
  };

  return (
    <group rotation={[0.06, -0.22, 0]}>
      <mesh
        ref={shell}
        geometry={nodes.Bubble.geometry}
        onClick={onClick}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          setHovered(false);
          document.body.style.cursor = '';
        }}
      >
        {/* Thin-walled shell: low thickness/IOR keeps the objects inside readable. */}
        {/* No fixed resolution: the transmission buffer matches the canvas, so the
            earbud and dumbbell seen through the glass stay sharp at any size. */}
        <MeshTransmissionMaterial
          samples={lite ? 6 : 10}
          transmission={1}
          thickness={0.22}
          roughness={0}
          ior={1.12}
          chromaticAberration={0.04}
          anisotropicBlur={0.02}
          distortion={0.04}
          distortionScale={0.3}
          temporalDistortion={reducedMotion ? 0 : 0.04}
          clearcoat={1}
          clearcoatRoughness={0}
          envMapIntensity={1.25}
          color="#ffffff"
        />
        {/* Glowing rim on top of the glass: bright where the surface turns away from
            the camera, white toward the top-left and lime toward the bottom-right. */}
        <mesh geometry={nodes.Bubble.geometry} scale={1.004} renderOrder={2}>
          <shaderMaterial args={[RIM_SHADER]} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
        </mesh>
      </mesh>

      <group ref={inner}>
        <mesh geometry={earbud.geometry} material={white} position={earbud.position} rotation={earbud.rotation} scale={earbud.scale}>
          <mesh geometry={earbudGrille.geometry} material={grille} position={earbudGrille.position} rotation={earbudGrille.rotation} scale={earbudGrille.scale} />
        </mesh>
        <mesh ref={dumbbell} geometry={db.geometry} material={lime} position={db.position} rotation={db.rotation} scale={db.scale} />
      </group>
    </group>
  );
}

/**
 * Soft lime light behind the bubble. Transmission glass only refracts what is in the
 * 3D scene, so without this the bubble reads as a flat black box.
 */
function Backdrop() {
  const texture = useMemo(() => {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(size * 0.6, size * 0.64, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(214,255,122,0.75)');
    g.addColorStop(0.2, 'rgba(180,242,46,0.35)');
    g.addColorStop(0.45, 'rgba(80,130,15,0.06)');
    g.addColorStop(0.7, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  return (
    <mesh position={[0.35, -0.4, -1.5]} scale={4}>
      <planeGeometry />
      {/* Additive: it can only add light, so it never greys out the letters around it. */}
      <meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false} blending={THREE.AdditiveBlending} />
    </mesh>
  );
}
