import { useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { Mesh } from 'three';

// ---------------------------------------------------------------------------
// RotatingCube — a simple box mesh that spins on every animation frame
// ---------------------------------------------------------------------------
function RotatingCube() {
  const meshRef = useRef<Mesh>(null!);

  useFrame((_state, delta) => {
    meshRef.current.rotation.x += delta * 0.4;
    meshRef.current.rotation.y += delta * 0.6;
  });

  return (
    <mesh ref={meshRef}>
      <boxGeometry args={[1.8, 1.8, 1.8]} />
      <meshStandardMaterial
        color="#4f8ef7"
        roughness={0.3}
        metalness={0.25}
      />
    </mesh>
  );
}

// ---------------------------------------------------------------------------
// App — full-viewport Canvas with lighting, cube, and orbit controls
// ---------------------------------------------------------------------------
export default function App() {
  return (
    <Canvas
      camera={{ position: [0, 0, 5], fov: 50 }}
      style={{ width: '100%', height: '100%' }}
    >
      {/* Scene background colour */}
      <color attach="background" args={['#0f0f13']} />

      {/* Lighting */}
      <ambientLight intensity={0.4} />
      <directionalLight position={[5, 5, 5]} intensity={1.2} castShadow />

      {/* The rotating cube */}
      <RotatingCube />

      {/* Orbit controls — drag to rotate, scroll to zoom, right-drag to pan */}
      <OrbitControls
        enableDamping
        dampingFactor={0.08}
        minDistance={2}
        maxDistance={12}
      />
    </Canvas>
  );
}
