export interface Point {
  x: number;
  y: number;
}

export interface Wall {
  id: string;
  start: Point;
  end: Point;
  lengthMeters: number; // The user defined length
}

export enum ItemType {
  MACHINERY = 'MACHINERY',
  DOOR = 'DOOR',
  ROOM = 'ROOM'
}

export interface Item {
  id: string;
  type: ItemType;
  x: number;
  y: number;
  width: number; // meters
  depth: number; // meters
  height: number; // meters
  rotation: number; // degrees
  name: string;
  color: string;
}

export type ToolMode = 'SELECT' | 'DRAW_WALL' | 'ADD_MACHINE' | 'ADD_DOOR' | 'ROTATE';

export interface ViewMode {
  mode: '2D' | '3D';
}