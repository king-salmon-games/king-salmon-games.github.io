"use client";

import { Suspense, useEffect, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

import vertexShader from "./vertex.glsl";
import fragmentShader from "../../labs/black-hole/fragment.glsl";

type Controls = {
  playing: boolean;
  onPlay: () => void;
  onReady: () => void;
  onError: () => void;
};

const HW0 = ({ playing, onPlay, onReady, onError }: Controls) => {
  const { viewport, gl } = useThree();

  const uniforms = useRef({
    iTime: { value: 0 },
    iResolution: { value: new THREE.Vector2(0, 0) },
    iShot: { value: new THREE.Vector3(0, 0, -1) },
  }).current;
  // Pass the uniforms to Three's constructor. Fiber copies individual uniform
  // props, which would leave the GPU reading the initial scalar time forever.
  const material = useRef({ fragmentShader, vertexShader, uniforms }).current;

  useFrame((_, delta) => {
    if (playing) uniforms.iTime.value += delta;
    uniforms.iResolution.value.set(gl.domElement.width, gl.domElement.height);
  });

  useEffect(() => {
    const canvas = gl.domElement;
    const shoot = (x: number, y: number) => {
      uniforms.iShot.value.set(x, y, uniforms.iTime.value);
      onPlay();
    };
    const handleMouseDown = (event: MouseEvent) => {
      if (event.button !== 0 && event.button !== 2) return;
      const rect = canvas.getBoundingClientRect();
      const mouseX = event.clientX - rect.left;
      const mouseY = event.clientY - rect.top;
      const normalizedX = mouseX / rect.width;
      const normalizedY = 1.0 - mouseY / rect.height;
      shoot(normalizedX, normalizedY);
    };
    const handleContextMenu = (event: MouseEvent) => {
      event.preventDefault();
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        if (!event.repeat) shoot(0.12, 0.76);
      }
    };
    // Taps synthesize a primary mousedown on release, while a scroll does not.
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "button");
    canvas.setAttribute("aria-label", "Launch a photon from the left");
    canvas.addEventListener("mousedown", handleMouseDown);
    canvas.addEventListener("contextmenu", handleContextMenu);
    canvas.addEventListener("keydown", handleKey);
    canvas.addEventListener("webglcontextlost", onError);
    return () => {
      canvas.removeEventListener("mousedown", handleMouseDown);
      canvas.removeEventListener("contextmenu", handleContextMenu);
      canvas.removeEventListener("keydown", handleKey);
      canvas.removeEventListener("webglcontextlost", onError);
    };
  }, [gl, uniforms, onPlay, onError]);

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
