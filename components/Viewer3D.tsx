import React from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Grid, Environment } from '@react-three/drei';
import { Wall, Item, ItemType } from '../types';
import { PIXELS_PER_METER, COLORS } from '../constants';
import * as THREE from 'three';

// Add type definitions for R3F elements to fix TypeScript errors in this environment
// Extending both global JSX and React.JSX to ensure compatibility
declare global {
  namespace JSX {
    interface IntrinsicElements {
      mesh: any;
      group: any;
      boxGeometry: any;
      meshStandardMaterial: any;
      ambientLight: any;
      directionalLight: any;
      planeGeometry: any;
    }
  }
}

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      mesh: any;
      group: any;
      boxGeometry: any;
      meshStandardMaterial: any;
      ambientLight: any;
      directionalLight: any;
      planeGeometry: any;
    }
  }
}

interface Viewer3DProps {
  walls: Wall[];
  items: Item[];
  wallHeight: number;
}

const WallMesh: React.FC<{ wall: Wall; height: number }> = ({ wall, height }) => {
  // Convert pixels to meters for 3D world (1 unit = 1 meter)
  const startX = wall.start.x / PIXELS_PER_METER;
  const startY = wall.start.y / PIXELS_PER_METER; // In 2D Y is down, in 3D we map to Z
  const endX = wall.end.x / PIXELS_PER_METER;
  const endY = wall.end.y / PIXELS_PER_METER;

  const length = Math.sqrt(Math.pow(endX - startX, 2) + Math.pow(endY - startY, 2));
  const angle = Math.atan2(endY - startY, endX - startX);
  const midX = (startX + endX) / 2;
  const midZ = (startY + endY) / 2; // Map 2D Y to 3D Z

  return (
    <mesh 
      position={[midX, height / 2, midZ]} 
      rotation={[0, -angle, 0]}
    >
      <boxGeometry args={[length, height, 0.2]} />
      <meshStandardMaterial color={COLORS.WALL} />
    </mesh>
  );
};

const ItemMesh: React.FC<{ item: Item }> = ({ item }) => {
  const x = item.x / PIXELS_PER_METER;
  const z = item.y / PIXELS_PER_METER;

  let color = COLORS.MACHINERY;
  if(item.type === ItemType.DOOR) color = COLORS.DOOR;
  if(item.type === ItemType.ROOM) color = COLORS.ROOM;

  return (
    <group position={[x, 0, z]}>
        <mesh position={[0, item.height / 2, 0]}>
        <boxGeometry args={[item.width, item.height, item.depth]} />
        <meshStandardMaterial color={color} />
        </mesh>
    </group>
  );
};

const Viewer3D: React.FC<Viewer3DProps> = ({ walls, items, wallHeight }) => {
  return (
    <div className="w-full h-full bg-slate-900">
      <Canvas camera={{ position: [10, 10, 10], fov: 50 }} shadows>
        <ambientLight intensity={0.5} />
        <directionalLight position={[10, 20, 10]} intensity={1} castShadow />
        <Environment preset="city" />
        
        <group>
            {walls.map(wall => <WallMesh key={wall.id} wall={wall} height={wallHeight} />)}
            {items.map(item => <ItemMesh key={item.id} item={item} />)}
            
            {/* Floor */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[10, -0.01, 10]}>
                <planeGeometry args={[100, 100]} />
                <meshStandardMaterial color="#f1f5f9" />
            </mesh>
            <Grid infiniteGrid fadeDistance={50} sectionColor="#cbd5e1" cellColor="#e2e8f0"/>
        </group>

        <OrbitControls makeDefault />
      </Canvas>
    </div>
  );
};

export default Viewer3D;