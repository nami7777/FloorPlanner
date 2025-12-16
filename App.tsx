import React, { useState, useRef, useEffect, useCallback } from 'react';
import { v4 as uuidv4 } from 'uuid';
import html2canvas from 'html2canvas';

import { Wall, Point, Item, ItemType, ToolMode } from './types';
import { PIXELS_PER_METER, SNAP_THRESHOLD, COLORS, DEFAULT_WALL_HEIGHT } from './constants';
import MachineModal from './components/MachineModal';
import SettingsModal from './components/SettingsModal';
import Viewer3D from './components/Viewer3D';
import { generateFloorPlanVideo, initializeAiClient, resetAiClient } from './services/geminiService';

// Helper to get distance
const getDistance = (p1: Point, p2: Point) => Math.sqrt(Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2));

// Distance from point to line segment
const distanceToSegment = (p: Point, v: Point, w: Point) => {
  const l2 = Math.pow(w.x - v.x, 2) + Math.pow(w.y - v.y, 2);
  if (l2 === 0) return getDistance(p, v);
  let t = ((p.x - v.x) * (w.x - v.x) + (p.y - v.y) * (w.y - v.y)) / l2;
  t = Math.max(0, Math.min(1, t));
  const projection = { x: v.x + t * (w.x - v.x), y: v.y + t * (w.y - v.y) };
  return getDistance(p, projection);
};

// Helper for dimension text position
const getDimensionLabelPosition = (start: Point, end: Point) => {
    const midX = (start.x + end.x) / 2;
    const midY = (start.y + end.y) / 2;
    
    // Vector
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    
    if (len === 0) return { x: midX, y: midY, angle: 0 };

    // Perpendicular vector (-dy, dx)
    let nx = -dy / len;
    let ny = dx / len;

    // Ensure text is always "above" or consistent relative to screen to avoid jumping
    // If the normal points "down" (positive Y), flip it to point "up"
    if (ny > 0) {
        nx = -nx;
        ny = -ny;
    }

    const offset = 20; // Distance from center of wall
    return {
        x: midX + nx * offset,
        y: midY + ny * offset,
        // Optional: calculate angle if we want rotated text, but horizontal is usually more readable on mobile
        angle: 0 
    };
};

export default function App() {
  // State
  const [walls, setWalls] = useState<Wall[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [mode, setMode] = useState<ToolMode>('SELECT');
  const [activeItemType, setActiveItemType] = useState<ItemType>(ItemType.MACHINERY);
  
  // Settings
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [wallHeight, setWallHeight] = useState(DEFAULT_WALL_HEIGHT);
  
  // History
  const [history, setHistory] = useState<Array<{walls: Wall[], items: Item[]}>>([]);
  
  // Interaction State
  const [drawingStart, setDrawingStart] = useState<Point | null>(null);
  const [currentMousePos, setCurrentMousePos] = useState<Point | null>(null);
  
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [selectedWallId, setSelectedWallId] = useState<string | null>(null);
  const [draggingWallHandle, setDraggingWallHandle] = useState<'start' | 'end' | null>(null);
  
  // Rotation State
  const [rotationStartAngle, setRotationStartAngle] = useState<number | null>(null);
  const [itemStartRotation, setItemStartRotation] = useState<number | null>(null);

  const [view3D, setView3D] = useState(false);
  
  // Modals & UI
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [generatedVideoUrl, setGeneratedVideoUrl] = useState<string | null>(null);
  
  // Wall Edit UI
  const [wallLengthInput, setWallLengthInput] = useState<string>('');
  
  const canvasRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Save state to history before modification
  const pushHistory = () => {
    setHistory(prev => [...prev.slice(-10), { walls: [...walls], items: [...items] }]); // Keep last 10
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const previous = history[history.length - 1];
    setWalls(previous.walls);
    setItems(previous.items);
    setHistory(prev => prev.slice(0, -1));
    setSelectedItemId(null);
    setSelectedWallId(null);
  };

  // --- Drawing Logic ---

  const getCanvasPoint = (e: React.MouseEvent | React.TouchEvent, forceSnap = false): Point => {
    if (!canvasRef.current) return { x: 0, y: 0 };
    const rect = canvasRef.current.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : (e as React.MouseEvent).clientY;
    
    let x = clientX - rect.left;
    let y = clientY - rect.top;
    
    if (snapEnabled || forceSnap) {
        x = Math.round(x / 10) * 10;
        y = Math.round(y / 10) * 10;
    }

    return { x, y };
  };

  const handleStart = (e: React.MouseEvent | React.TouchEvent) => {
    if (view3D) return;
    // Don't snap immediately on start for rotation/selection precision
    const p = getCanvasPoint(e, false); 

    if (mode === 'DRAW_WALL') {
      pushHistory();
      const snappedP = getCanvasPoint(e, true); // Snap for wall start
      setDrawingStart(snappedP);
      setCurrentMousePos(snappedP);
      setSelectedItemId(null);
      setSelectedWallId(null);

    } else if (mode === 'ROTATE') {
        // Find item to rotate
        const clickedItem = items.find(item => 
            p.x >= item.x - item.width*PIXELS_PER_METER/2 && 
            p.x <= item.x + item.width*PIXELS_PER_METER/2 &&
            p.y >= item.y - item.depth*PIXELS_PER_METER/2 && 
            p.y <= item.y + item.depth*PIXELS_PER_METER/2
        );

        if (clickedItem) {
            pushHistory();
            setSelectedItemId(clickedItem.id);
            setSelectedWallId(null);
            
            // Calculate initial angle relative to item center
            const angle = Math.atan2(p.y - clickedItem.y, p.x - clickedItem.x) * (180 / Math.PI);
            setRotationStartAngle(angle);
            setItemStartRotation(clickedItem.rotation);
        } else {
            setSelectedItemId(null);
        }

    } else if (mode === 'SELECT') {
      // 1. Check Dragging Wall Handles (if a wall is selected)
      if (selectedWallId) {
        const wall = walls.find(w => w.id === selectedWallId);
        if (wall) {
            const distStart = getDistance(p, wall.start);
            const distEnd = getDistance(p, wall.end);
            const HIT_RADIUS = 20;

            if (distStart < HIT_RADIUS) {
                pushHistory();
                setDraggingWallHandle('start');
                setDrawingStart(p); 
                return;
            } else if (distEnd < HIT_RADIUS) {
                pushHistory();
                setDraggingWallHandle('end');
                setDrawingStart(p);
                return;
            }
        }
      }

      // 2. Check Item Click
      const clickedItem = items.find(item => 
        p.x >= item.x - item.width*PIXELS_PER_METER/2 && 
        p.x <= item.x + item.width*PIXELS_PER_METER/2 &&
        p.y >= item.y - item.depth*PIXELS_PER_METER/2 && 
        p.y <= item.y + item.depth*PIXELS_PER_METER/2
      );

      if (clickedItem) {
        pushHistory();
        setSelectedItemId(clickedItem.id);
        setSelectedWallId(null);
        setDrawingStart(p); 
      } else {
        // 3. Check Wall Click (Body)
        const clickedWall = walls.find(wall => distanceToSegment(p, wall.start, wall.end) < 10);
        if (clickedWall) {
            setSelectedWallId(clickedWall.id);
            setWallLengthInput(clickedWall.lengthMeters.toString());
            setSelectedItemId(null);
        } else {
            setSelectedItemId(null);
            setSelectedWallId(null);
        }
      }
    }
  };

  const handleMove = (e: React.MouseEvent | React.TouchEvent) => {
    if (view3D) return;
    const p = getCanvasPoint(e, mode !== 'ROTATE' && mode !== 'SELECT'); // Apply global snap setting inside getCanvasPoint, but Select/Rotate handle precision differently
    setCurrentMousePos(p);

    if (mode === 'ROTATE' && selectedItemId && rotationStartAngle !== null && itemStartRotation !== null) {
        const item = items.find(i => i.id === selectedItemId);
        if (item) {
            // Calculate current angle
            const currentAngle = Math.atan2(p.y - item.y, p.x - item.x) * (180 / Math.PI);
            const delta = currentAngle - rotationStartAngle;
            let newRotation = itemStartRotation + delta;

            // Snap logic (if snap enabled)
            if (snapEnabled) {
                const normalized = (newRotation % 360 + 360) % 360; // 0-360
                const SNAP_ANGLE = 10; // degrees
                
                // Find closest 90 degree increment
                const distTo0 = Math.min(normalized, 360 - normalized);
                const distTo90 = Math.abs(normalized - 90);
                const distTo180 = Math.abs(normalized - 180);
                const distTo270 = Math.abs(normalized - 270);

                if (distTo0 < SNAP_ANGLE) newRotation = Math.round(newRotation / 360) * 360;
                else if (distTo90 < SNAP_ANGLE) newRotation = Math.floor(newRotation / 360) * 360 + 90;
                else if (distTo180 < SNAP_ANGLE) newRotation = Math.floor(newRotation / 360) * 360 + 180;
                else if (distTo270 < SNAP_ANGLE) newRotation = Math.floor(newRotation / 360) * 360 + 270;
            }

            setItems(prev => prev.map(i => i.id === selectedItemId ? { ...i, rotation: newRotation } : i));
        }
    } else if (mode === 'SELECT') {
        const pSnap = getCanvasPoint(e, snapEnabled); // Use snapped points for moving items/walls
        if (draggingWallHandle && selectedWallId) {
            // Dragging Wall Handle
            setWalls(prev => prev.map(w => {
                if (w.id === selectedWallId) {
                    const newStart = draggingWallHandle === 'start' ? pSnap : w.start;
                    const newEnd = draggingWallHandle === 'end' ? pSnap : w.end;
                    const len = getDistance(newStart, newEnd) / PIXELS_PER_METER;
                    return { ...w, start: newStart, end: newEnd, lengthMeters: parseFloat(len.toFixed(2)) };
                }
                return w;
            }));
            const updatedWall = walls.find(w => w.id === selectedWallId);
            if(updatedWall) setWallLengthInput(updatedWall.lengthMeters.toString());

        } else if (selectedItemId && drawingStart) {
            // Dragging Item
            setItems(prev => prev.map(item => {
                if (item.id === selectedItemId) {
                    return { ...item, x: pSnap.x, y: pSnap.y };
                }
                return item;
            }));
        }
    }
  };

  const handleEnd = () => {
    if (view3D) return;
    
    if (mode === 'DRAW_WALL' && drawingStart && currentMousePos) {
      const dist = getDistance(drawingStart, currentMousePos);
      if (dist > 10) {
        const lengthMeters = parseFloat((dist / PIXELS_PER_METER).toFixed(2));
        const newWall: Wall = {
          id: uuidv4(),
          start: drawingStart,
          end: currentMousePos,
          lengthMeters
        };
        setWalls(prev => [...prev, newWall]);
        // Select the newly created wall to allow immediate editing
        setSelectedWallId(newWall.id);
        setWallLengthInput(lengthMeters.toString());
        setMode('SELECT'); // Switch to select mode to edit immediately
      }
    }
    
    setDrawingStart(null);
    setCurrentMousePos(null);
    setDraggingWallHandle(null);
    setRotationStartAngle(null);
    setItemStartRotation(null);
  };

  // --- Tool Actions ---

  const handleAddItemClick = (type: ItemType) => {
    setActiveItemType(type);
    setIsModalOpen(true);
  };

  const handleModalAdd = (w: number, d: number, h: number, name: string) => {
    pushHistory();
    setIsModalOpen(false);
    const newItem: Item = {
      id: uuidv4(),
      type: activeItemType,
      x: 200, 
      y: 300,
      width: w,
      depth: d,
      height: h,
      rotation: 0,
      name: name,
      color: activeItemType === ItemType.MACHINERY ? COLORS.MACHINERY : COLORS.DOOR
    };
    setItems(prev => [...prev, newItem]);
    setMode('SELECT');
    setSelectedItemId(newItem.id);
  };

  const updateWallLength = () => {
      const newLen = parseFloat(wallLengthInput);
      if (isNaN(newLen) || newLen <= 0 || !selectedWallId) return;

      pushHistory();
      setWalls(prev => prev.map(w => {
          if (w.id === selectedWallId) {
              const currentLenPx = getDistance(w.start, w.end);
              if (currentLenPx === 0) return w;
              
              const newLenPx = newLen * PIXELS_PER_METER;
              const ratio = newLenPx / currentLenPx;
              
              // Extend from start point
              const dx = w.end.x - w.start.x;
              const dy = w.end.y - w.start.y;
              
              return {
                  ...w,
                  end: {
                      x: w.start.x + dx * ratio,
                      y: w.start.y + dy * ratio
                  },
                  lengthMeters: newLen
              };
          }
          return w;
      }));
  };

  // --- Export Logic ---

  const handleExport2D = async () => {
    if (!canvasRef.current) return;
    // Temporarily deselect everything for clean screenshot
    const prevWall = selectedWallId;
    const prevItem = selectedItemId;
    setSelectedWallId(null);
    setSelectedItemId(null);

    // Wait for render
    setTimeout(async () => {
        const canvas = await html2canvas(canvasRef.current!, { backgroundColor: '#ffffff' });
        const link = document.createElement('a');
        link.download = 'floorplan.png';
        link.href = canvas.toDataURL();
        link.click();
        // Restore selection
        setSelectedWallId(prevWall);
        setSelectedItemId(prevItem);
    }, 100);
  };

  const handleExport3DVideo = async () => {
    if (!canvasRef.current) return;
    
    try {
      const hasKey = await (window as any).aistudio.hasSelectedApiKey();
      if (!hasKey) {
        await (window as any).aistudio.openSelectKey();
        const key = process.env.API_KEY || '';
        initializeAiClient(key);
      } else {
        const key = process.env.API_KEY || '';
        initializeAiClient(key);
      }
    } catch (e) {
      console.error("API Key selection failed", e);
      alert("API Key is required for video generation.");
      return;
    }

    setIsProcessing(true);
    setGeneratedVideoUrl(null);
    setSelectedWallId(null);
    setSelectedItemId(null);

    try {
        // Short delay to clear selection UI
        await new Promise(r => setTimeout(r, 100));
        
        const canvas = await html2canvas(canvasRef.current, { backgroundColor: '#ffffff' });
        const imageBase64 = canvas.toDataURL('image/png');
        const machineryNames = items.map(i => i.name).join(', ');
        const promptInfo = `A floor plan with ${walls.length} walls (height ${wallHeight}m) and machinery including: ${machineryNames}.`;
        const videoUrl = await generateFloorPlanVideo(imageBase64, promptInfo);
        setGeneratedVideoUrl(videoUrl);

    } catch (error: any) {
      console.error(error);
      if (error.message === "API_KEY_INVALID") {
         resetAiClient();
         alert("The API key seems invalid or expired. Please select a key again.");
         try { await (window as any).aistudio.openSelectKey(); } catch(e) {}
      } else {
        alert("Video generation failed. Please try again.");
      }
    } finally {
      setIsProcessing(false);
    }
  };

  // --- Rendering ---

  return (
    <div className="flex flex-col h-full bg-slate-50 font-sans">
      
      {/* Header */}
      <header className="bg-white shadow-sm px-4 py-3 flex justify-between items-center z-10">
        <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold bg-gradient-to-r from-brand-600 to-brand-400 bg-clip-text text-transparent hidden sm:block">
            FloorPlan AI
            </h1>
            <div className="flex gap-1">
                 <button 
                    onClick={() => setIsSettingsOpen(true)}
                    className="w-8 h-8 flex items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
                >
                    <i className="fa-solid fa-cog"></i>
                </button>
                <button 
                    onClick={handleUndo}
                    disabled={history.length === 0}
                    className={`w-8 h-8 flex items-center justify-center rounded-full ${history.length === 0 ? 'bg-slate-50 text-slate-300' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                >
                    <i className="fa-solid fa-undo"></i>
                </button>
            </div>
        </div>

        <div className="flex gap-2">
          {!view3D && (
             <button 
             onClick={handleExport2D}
             className="text-xs bg-slate-100 text-slate-600 px-3 py-2 rounded-lg font-semibold hover:bg-slate-200"
           >
             <i className="fa-solid fa-image mr-1"></i> PNG
           </button>
          )}
          <button 
             onClick={() => setView3D(!view3D)}
             className="text-xs bg-brand-50 text-brand-600 px-3 py-2 rounded-lg font-semibold border border-brand-200"
           >
             {view3D ? <><i className="fa-solid fa-pen-ruler mr-1"></i> Edit 2D</> : <><i className="fa-solid fa-cube mr-1"></i> View 3D</>}
           </button>
           <button 
             onClick={handleExport3DVideo}
             className="text-xs bg-gradient-to-r from-purple-600 to-pink-600 text-white px-3 py-2 rounded-lg font-bold shadow-md shadow-purple-200 active:scale-95 transition-all"
           >
             <i className="fa-solid fa-film mr-1"></i> AI Render
           </button>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 relative overflow-hidden touch-none" ref={containerRef}>
        
        {view3D ? (
            <Viewer3D walls={walls} items={items} wallHeight={wallHeight} />
        ) : (
            <div 
                ref={canvasRef}
                className={`absolute inset-0 ${mode === 'DRAW_WALL' ? 'cursor-crosshair' : mode === 'ROTATE' ? 'cursor-move' : 'cursor-default'} bg-[url('https://www.transparenttextures.com/patterns/graphy.png')]`}
                onMouseDown={handleStart}
                onMouseMove={handleMove}
                onMouseUp={handleEnd}
                onTouchStart={handleStart}
                onTouchMove={handleMove}
                onTouchEnd={handleEnd}
            >
                {/* SVG Render Layer */}
                <svg className="w-full h-full pointer-events-none">
                    <defs>
                        <marker id="arrow" markerWidth="10" markerHeight="10" refX="0" refY="3" orient="auto" markerUnits="strokeWidth">
                          <path d="M0,0 L0,6 L9,3 z" fill="#94a3b8" />
                        </marker>
                    </defs>

                    {/* Walls */}
                    {walls.map(wall => {
                        const isSelected = selectedWallId === wall.id;
                        const labelPos = getDimensionLabelPosition(wall.start, wall.end);
                        
                        return (
                        <g key={wall.id} opacity={isSelected ? 1 : 0.9}>
                            {/* Hit area (thicker transparent line) */}
                            <line 
                                x1={wall.start.x} y1={wall.start.y} 
                                x2={wall.end.x} y2={wall.end.y} 
                                stroke="transparent" 
                                strokeWidth="20" 
                            />
                            {/* Visible Wall */}
                            <line 
                                x1={wall.start.x} y1={wall.start.y} 
                                x2={wall.end.x} y2={wall.end.y} 
                                stroke={isSelected ? COLORS.ACTIVE : COLORS.WALL} 
                                strokeWidth={isSelected ? "8" : "6"} 
                                strokeLinecap="round"
                            />
                            
                            {/* Handles (only if selected) */}
                            {isSelected && (
                                <>
                                    <circle cx={wall.start.x} cy={wall.start.y} r="6" fill="white" stroke={COLORS.ACTIVE} strokeWidth="2" />
                                    <circle cx={wall.end.x} cy={wall.end.y} r="6" fill="white" stroke={COLORS.ACTIVE} strokeWidth="2" />
                                </>
                            )}

                            {/* Dimension Label */}
                            {/* Draw a pill background for visibility */}
                            <rect 
                                x={labelPos.x - 20}
                                y={labelPos.y - 10}
                                width="40"
                                height="20"
                                rx="10"
                                fill="white"
                                stroke={isSelected ? COLORS.ACTIVE : "#e2e8f0"}
                                strokeWidth="1"
                                className="shadow-sm"
                            />
                            <text 
                                x={labelPos.x} 
                                y={labelPos.y + 4}
                                textAnchor="middle"
                                fill={isSelected ? COLORS.ACTIVE : "#64748b"}
                                fontSize="11"
                                fontWeight="bold"
                            >
                                {wall.lengthMeters}m
                            </text>
                        </g>
                    )})}

                    {/* Active Drawing Line */}
                    {drawingStart && currentMousePos && mode === 'DRAW_WALL' && (
                        <line 
                            x1={drawingStart.x} y1={drawingStart.y} 
                            x2={currentMousePos.x} y2={currentMousePos.y} 
                            stroke={COLORS.ACTIVE} 
                            strokeWidth="4" 
                            strokeDasharray="5,5"
                        />
                    )}
                </svg>

                {/* Items */}
                {items.map(item => (
                    <div
                        key={item.id}
                        className={`absolute flex items-center justify-center text-xs font-bold text-white shadow-md transition-shadow
                            ${selectedItemId === item.id ? 'ring-2 ring-brand-500 shadow-xl' : ''}`}
                        style={{
                            left: item.x,
                            top: item.y,
                            width: item.width * PIXELS_PER_METER,
                            height: item.depth * PIXELS_PER_METER,
                            backgroundColor: item.color,
                            transform: `translate(-50%, -50%) rotate(${item.rotation}deg)`,
                            borderRadius: item.type === ItemType.MACHINERY ? '4px' : '0px',
                            cursor: mode === 'ROTATE' ? 'move' : 'default'
                        }}
                    >
                        {item.name}
                        {mode === 'ROTATE' && selectedItemId === item.id && (
                            <div className="absolute -top-10 bg-black/80 text-white rounded px-2 py-1 text-[10px] pointer-events-none">
                                {Math.round(item.rotation)}°
                            </div>
                        )}
                        <div className="absolute -bottom-5 text-slate-500 whitespace-nowrap text-[10px] bg-white/80 px-1 rounded">
                            {item.width}m x {item.depth}m
                        </div>
                    </div>
                ))}
            </div>
        )}

        {/* Wall Edit Overlay */}
        {selectedWallId && !view3D && mode !== 'ROTATE' && (
            <div className="absolute top-16 left-1/2 -translate-x-1/2 bg-white shadow-lg rounded-xl p-2 flex items-center gap-2 border border-slate-200 animate-fade-in-up">
                 <span className="text-xs font-bold text-slate-500 uppercase ml-1">Length:</span>
                 <input 
                    type="number" 
                    step="0.1" 
                    value={wallLengthInput}
                    onChange={(e) => setWallLengthInput(e.target.value)}
                    className="w-16 border rounded p-1 text-sm font-semibold text-center bg-white text-slate-900"
                 />
                 <span className="text-sm text-slate-600">m</span>
                 <button 
                    onClick={updateWallLength} 
                    className="bg-brand-50 text-brand-600 p-1 rounded hover:bg-brand-100"
                 >
                     <i className="fa-solid fa-check"></i>
                 </button>
                  <div className="w-px h-6 bg-slate-200 mx-1"></div>
                  <button 
                    onClick={() => {
                        pushHistory();
                        setWalls(walls.filter(w => w.id !== selectedWallId));
                        setSelectedWallId(null);
                    }} 
                    className="text-red-500 hover:bg-red-50 p-1 rounded px-2"
                 >
                     <i className="fa-solid fa-trash"></i>
                 </button>
            </div>
        )}

        {/* Item Edit Overlay (Deletion) */}
        {selectedItemId && !view3D && mode !== 'ROTATE' && (
            <div className="absolute top-16 left-1/2 -translate-x-1/2 bg-white shadow-lg rounded-xl p-2 flex items-center gap-3 border border-slate-200 animate-fade-in-up">
                {items.find(i => i.id === selectedItemId) && (
                    <>
                        <span className="text-sm font-bold text-slate-700 pl-2">
                             {items.find(i => i.id === selectedItemId)?.name}
                        </span>
                        <div className="w-px h-6 bg-slate-200"></div>
                        <button 
                            onClick={() => {
                                pushHistory();
                                setItems(items.filter(i => i.id !== selectedItemId));
                                setSelectedItemId(null);
                            }} 
                            className="text-red-500 hover:bg-red-50 p-1 rounded px-2 flex items-center gap-1 font-semibold text-sm"
                        >
                            <i className="fa-solid fa-trash"></i> Remove
                        </button>
                    </>
                )}
            </div>
        )}

        {/* Floating ToolTip for measurements during draw */}
        {mode === 'DRAW_WALL' && drawingStart && currentMousePos && (
             <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-black/80 text-white px-3 py-1 rounded-full text-sm font-mono pointer-events-none">
                {((getDistance(drawingStart, currentMousePos)) / PIXELS_PER_METER).toFixed(2)} m
             </div>
        )}

        {/* Controls Overlay */}
        {isProcessing && (
          <div className="absolute inset-0 bg-white/90 z-50 flex flex-col items-center justify-center p-8 text-center">
             <div className="w-16 h-16 border-4 border-brand-200 border-t-brand-600 rounded-full animate-spin mb-4"></div>
             <h3 className="text-xl font-bold text-brand-900">Generating AI Render</h3>
             <p className="text-slate-500 mt-2 text-sm">Gemini Veo is visualizing your floor plan in 3D...<br/>This may take a minute.</p>
          </div>
        )}

        {generatedVideoUrl && (
            <div className="absolute inset-0 bg-black/95 z-50 flex flex-col items-center justify-center p-4">
                <div className="w-full max-w-lg bg-slate-900 rounded-2xl overflow-hidden shadow-2xl">
                    <div className="flex justify-between items-center p-4 border-b border-slate-700">
                        <h3 className="text-white font-bold">AI Render Result</h3>
                        <button onClick={() => setGeneratedVideoUrl(null)} className="text-slate-400 hover:text-white">
                            <i className="fa-solid fa-times"></i>
                        </button>
                    </div>
                    <video src={generatedVideoUrl} controls autoPlay loop className="w-full aspect-[9/16] bg-black"></video>
                    <div className="p-4 flex gap-2">
                        <a href={generatedVideoUrl} download="render.mp4" className="flex-1 bg-brand-600 text-white py-3 rounded-xl text-center font-bold">
                            Save MP4
                        </a>
                    </div>
                </div>
            </div>
        )}

      </main>

      {/* Bottom Toolbar */}
      {!view3D && (
      <footer className="bg-white border-t border-slate-100 p-2 pb-6 safe-area-pb">
        <div className="flex justify-around items-center max-w-lg mx-auto bg-slate-50 p-1 rounded-2xl border border-slate-200 overflow-x-auto">
            
            <button 
                onClick={() => { setMode('SELECT'); setSelectedWallId(null); setSelectedItemId(null); }}
                className={`flex flex-col items-center justify-center min-w-[3.5rem] h-14 rounded-xl transition-all ${mode === 'SELECT' ? 'bg-white shadow-sm text-brand-600 ring-1 ring-slate-200' : 'text-slate-400'}`}
            >
                <i className="fa-solid fa-arrow-pointer text-lg mb-1"></i>
                <span className="text-[10px] font-medium">Select</span>
            </button>

            <button 
                onClick={() => setMode('DRAW_WALL')}
                className={`flex flex-col items-center justify-center min-w-[3.5rem] h-14 rounded-xl transition-all ${mode === 'DRAW_WALL' ? 'bg-white shadow-sm text-brand-600 ring-1 ring-slate-200' : 'text-slate-400'}`}
            >
                <i className="fa-solid fa-pen-nib text-lg mb-1"></i>
                <span className="text-[10px] font-medium">Wall</span>
            </button>

            <button 
                onClick={() => handleAddItemClick(ItemType.MACHINERY)}
                className={`flex flex-col items-center justify-center min-w-[3.5rem] h-14 rounded-xl transition-all ${mode === 'ADD_MACHINE' ? 'bg-white shadow-sm text-brand-600 ring-1 ring-slate-200' : 'text-slate-400'}`}
            >
                <i className="fa-solid fa-gears text-lg mb-1"></i>
                <span className="text-[10px] font-medium">Machine</span>
            </button>

            <button 
                onClick={() => handleAddItemClick(ItemType.DOOR)}
                className={`flex flex-col items-center justify-center min-w-[3.5rem] h-14 rounded-xl transition-all ${mode === 'ADD_DOOR' ? 'bg-white shadow-sm text-brand-600 ring-1 ring-slate-200' : 'text-slate-400'}`}
            >
                <i className="fa-solid fa-door-open text-lg mb-1"></i>
                <span className="text-[10px] font-medium">Door</span>
            </button>

            <button 
                onClick={() => { setMode('ROTATE'); setSelectedWallId(null); setSelectedItemId(null); }}
                className={`flex flex-col items-center justify-center min-w-[3.5rem] h-14 rounded-xl transition-all ${mode === 'ROTATE' ? 'bg-white shadow-sm text-brand-600 ring-1 ring-slate-200' : 'text-slate-400'}`}
            >
                <i className="fa-solid fa-rotate text-lg mb-1"></i>
                <span className="text-[10px] font-medium">Rotate</span>
            </button>

             <button 
                onClick={() => { pushHistory(); setWalls([]); setItems([]); }}
                className={`flex flex-col items-center justify-center min-w-[3.5rem] h-14 rounded-xl text-red-400 hover:bg-red-50`}
            >
                <i className="fa-solid fa-trash text-lg mb-1"></i>
                <span className="text-[10px] font-medium">Clear</span>
            </button>

        </div>
      </footer>
      )}

      <MachineModal 
        isOpen={isModalOpen} 
        onClose={() => setIsModalOpen(false)} 
        onAdd={handleModalAdd}
        type={activeItemType}
      />
      
      <SettingsModal 
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        snapEnabled={snapEnabled}
        setSnapEnabled={setSnapEnabled}
        wallHeight={wallHeight}
        setWallHeight={setWallHeight}
      />

    </div>
  );
}