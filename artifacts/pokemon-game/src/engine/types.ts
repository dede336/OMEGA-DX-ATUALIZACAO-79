export type SceneType =
  | "overworld"
  | "menu"
  | "editor";

export type Direction = "up" | "down" | "left" | "right";

export interface PlayerState {
  name: string;
  gender: "male" | "female";
  x: number;
  y: number;
  mapId: string;
  direction: Direction;
  bag: BagItem[];
  money: number;
  badges: number;
  steps: number;
}

export interface BagItem {
  id: string;
  name: string;
  quantity: number;
  category: "keyitem" | "other";
  effect?: string;
}

export interface NPC {
  id: string;
  x: number;
  y: number;
  sprite: string;
  direction: Direction;
  dialog: string[];
  movement?: "stand" | "wander";
  script?: string;
}

export interface WarpEvent {
  x: number;
  y: number;
  destMap: string;
  destX: number;
  destY: number;
}

export interface MapCell {
  m: number;
  c: number;
  b: number;
  enc: number;
  o?: number;
}

export interface MapData {
  id: string;
  name: string;
  width: number;
  height: number;
  cells: MapCell[];
  layout_id: string;
  primary_tileset: string;
  secondary_tileset: string;
}

export interface PropObject {
  id: string;
  src: string;
  x: number;
  y: number;
  w: number;
  h: number;
  impassable: boolean;
}

export interface GameMap {
  id: string;
  name: string;
  displayName: string;
  width: number;
  height: number;
  cells: MapCell[];
  npcs: NPC[];
  warps: WarpEvent[];
  connections: MapConnection[];
  encounterMap: string;
  music?: string;
  secondary_tileset?: string;
  propObjects?: PropObject[];
}

export interface MapConnection {
  direction: "up" | "down" | "left" | "right";
  map: string;
  offset: number;
}
