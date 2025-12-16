import React, { useState } from 'react';
import { ItemType } from '../types';

interface MachineModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAdd: (width: number, depth: number, height: number, name: string) => void;
  type: ItemType;
}

const MachineModal: React.FC<MachineModalProps> = ({ isOpen, onClose, onAdd, type }) => {
  const [width, setWidth] = useState('2');
  const [depth, setDepth] = useState('1');
  const [height, setHeight] = useState('2');
  const [name, setName] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onAdd(parseFloat(width), parseFloat(depth), parseFloat(height), name || type);
    setName('');
    // Reset defaults
    setWidth('2');
    setDepth('1');
    setHeight('2');
  };

  const title = type === ItemType.MACHINERY ? 'Add Machine' : type === ItemType.ROOM ? 'Add Room' : 'Add Door';

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 animate-fade-in-up">
        <h3 className="text-xl font-bold mb-4 text-brand-900">{title}</h3>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase mb-1">Name / Label</label>
            <input 
              type="text" 
              value={name} 
              onChange={e => setName(e.target.value)}
              placeholder={`e.g. ${type === ItemType.MACHINERY ? 'Lathe CNC' : 'Storage'}`}
              className="w-full border-b-2 border-slate-200 focus:border-brand-500 outline-none py-2 bg-transparent text-slate-900 transition-colors"
              autoFocus
            />
          </div>
          
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase mb-1">Width (m)</label>
              <input 
                type="number" step="0.1" 
                value={width} onChange={e => setWidth(e.target.value)}
                className="w-full border p-2 rounded-lg border-slate-300 focus:ring-2 focus:ring-brand-500 outline-none bg-white text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase mb-1">Depth (m)</label>
              <input 
                type="number" step="0.1" 
                value={depth} onChange={e => setDepth(e.target.value)}
                className="w-full border p-2 rounded-lg border-slate-300 focus:ring-2 focus:ring-brand-500 outline-none bg-white text-slate-900"
              />
            </div>
          </div>
          
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase mb-1">Height (m)</label>
            <input 
              type="number" step="0.1" 
              value={height} onChange={e => setHeight(e.target.value)}
              className="w-full border p-2 rounded-lg border-slate-300 focus:ring-2 focus:ring-brand-500 outline-none bg-white text-slate-900"
            />
          </div>

          <div className="flex gap-3 pt-4">
            <button type="button" onClick={onClose} className="flex-1 py-3 text-slate-600 font-medium active:bg-slate-100 rounded-xl">
              Cancel
            </button>
            <button type="submit" className="flex-1 py-3 bg-brand-600 text-white font-bold rounded-xl shadow-lg shadow-brand-500/30 active:scale-95 transition-transform">
              Add
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default MachineModal;