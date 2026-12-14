"use client";

import { Suspense, useEffect, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

import vertexShader from "./vertex.glsl";
import submission from "../../labs/black-hole/fragment.glsl";

// The assignment frames the disk relative to image height. On narrow screens
// extend the visible sky above and below the original view. Only translate
// screen coordinates, leaving the submitted ray and photon calculations alone.
const frameHeight = (width: number, height: number) => Math.min(height, width / 1.48);
const fragmentShader = "uniform float frameOffset;\n" +
  submission.replaceAll("gl_FragCoord.xy", "(gl_FragCoord.xy - vec2(0., frameOffset))");

type Controls = {
  playing: boolean;
  onPlay: () => void;
  onReady: () => void;
  onError: () => void;
};

const HW0 = ({ playing, onPlay, onReady, onError }: Controls) => {
  const { viewport, gl } = useThree();
  const origin = useRef(new THREE.Vector2()).current;

  const uniforms = useRef({
    iTime: { value: 0 },
    iResolution: { value: new THREE.Vector2(0, 0) },
    frameOffset: { value: 0 },
    iShot: { value: new THREE.Vector3(0, 0, -1) },
  }).current;
  // Pass the uniforms to Three's constructor. Fiber copies individual uniform
  // props, which would leave the GPU reading the initial scalar time forever.
  const material = useRef({ fragmentShader, vertexShader, uniforms }).current;

  useFrame((_, delta) => {
    if (playing) uniforms.iTime.value += delta;
    const { width, height } = gl.domElement;
    const scale = frameHeight(width, height);
    uniforms.iResolution.value.set(width, scale);
    uniforms.frameOffset.value = (height - scale) / 2;
    // Reproject the same launch point if the device rotates mid-flight.
    const shot = uniforms.iShot.value;
    if (shot.z >= 0) shot.set(origin.x * scale / width + 0.5, origin.y + 0.5, shot.z);
  });

  useEffect(() => {
    const canvas = gl.domElement;
    const shoot = (x: number, y: number) => {
      origin.set(x, y);
      uniforms.iShot.value.z = uniforms.iTime.value;
      onPlay();
    };
    const launch = (event: PointerEvent) => {
      if (!event.isPrimary || (event.button !== 0 && event.button !== 2)) return;
      const rect = canvas.getBoundingClientRect();
      const scale = frameHeight(rect.width, rect.height);
      shoot((event.clientX - rect.left - rect.width / 2) / scale,
            (rect.top + rect.height / 2 - event.clientY) / scale);
    };
    const handleContextMenu = (event: MouseEvent) => {
      event.preventDefault();
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        if (!event.repeat) shoot(-0.64, 0.255);
      }
    };
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "button");
    canvas.setAttribute("aria-label", "Launch a photon from the left");
    canvas.addEventListener("pointerdown", launch);
    canvas.addEventListener("contextmenu", handleContextMenu);
    canvas.addEventListener("keydown", handleKey);
    canvas.addEventListener("webglcontextlost", onError);
    return () => {
      canvas.removeEventListener("pointerdown", launch);
      canvas.removeEventListener("contextmenu", handleContextMenu);
      canvas.removeEventListener("keydown", handleKey);
      canvas.removeEventListener("webglcontextlost", onError);
    };
  }, [gl, uniforms, origin, onPlay, onError]);

  return (
    <mesh scale={[viewport.width, viewport.height, 1]} onAfterRender={onReady}>
      <planeGeometry args={[1, 1]} />
      <shaderMaterial args={[material]} />
    </mesh>
  );
};

export default function TestPage(controls: Controls) {
  return (
    <Canvas
      orthographic
      dpr={1}
      resize={{ scroll: false, debounce: 0 }}
      camera={{ position: [0, 0, 6] }}
      frameloop={controls.playing ? "always" : "demand"}
      onCreated={({ gl }) => { gl.debug.onShaderError = controls.onError; }}
    >
      <Suspense fallback={null}>
        <HW0 {...controls} />
      </Suspense>
    </Canvas>
  );
}
