"use client";

import { Component } from "react";
import { Canvas } from "@react-three/fiber";
import { RabbitModel } from "../tour/RabbitController.jsx";

const fallback = <span aria-hidden="true">🐇</span>;

class PortraitBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? fallback : this.props.children; }
}

export default function RabbitPortrait() {
  return <PortraitBoundary>
    <Canvas fallback={fallback} frameloop="demand" dpr={[1, 1.5]}
      camera={{ position: [0, 0.2, 7], fov: 34 }} gl={{ antialias: true, alpha: true }}>
      <ambientLight intensity={1.5} />
      <directionalLight position={[3, 4, 5]} intensity={2.2} />
      <group position={[0, -1.3, 0]} rotation={[0, -0.17, 0]}>
        <RabbitModel reducedMotion />
      </group>
    </Canvas>
  </PortraitBoundary>;
}
