import React from 'react';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  snapEnabled: boolean;
  setSnapEnabled: (v: boolean) => void;
  wallHeight: number;
  setWallHeight: (v: number) => void;
}

const SettingsModal: React.FC<SettingsModalProps> = ({ 
  isOpen, 
  onClose, 
  snapEnabled, 
  setSnapEnabled, 
  wallHeight, 
  setWallHeight 
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 animate-fade-in-up">
        <h3 className="text-xl font-bold mb-4 text-brand-900">Settings</h3>
        
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <label className="block text-sm font-semibold text-slate-700">Snap to Grid</label>
              <p className="text-xs text-slate-500">Align objects and walls automatically</p>
            </div>
            <button 
              onClick={() => setSnapEnabled(!snapEnabled)}
              className={`w-12 h-6 rounded-full p-1 transition-colors duration-200 ease-in-out ${snapEnabled ? 'bg-brand-500' : 'bg-slate-300'}`}
            >
              <div className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform duration-200 ${snapEnabled ? 'translate-x-6' : 'translate-x-0'}`} />
            </button>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-2">Default Wall Height (m)</label>
            <input 
              type="number" 
              step="0.1" 
              value={wallHeight} 
              onChange={(e) => setWallHeight(parseFloat(e.target.value))}
              className="w-full border p-2 rounded-lg border-slate-300 focus:ring-2 focus:ring-brand-500 outline-none bg-white text-slate-900"
            />
            <p className="text-xs text-slate-500 mt-1">Applied to 3D rendering</p>
          </div>
        </div>

        <div className="mt-8">
          <button 
            onClick={onClose} 
            className="w-full py-3 bg-brand-600 text-white font-bold rounded-xl shadow-lg active:scale-95 transition-transform"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

export default SettingsModal;