
import React from 'react';
import { FileText, Trash2 } from 'lucide-react';

interface ScriptEditorProps {
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
  disabled?: boolean;
}

const ScriptEditor: React.FC<ScriptEditorProps> = ({ value, onChange, onClear, disabled }) => {
  return (
    <div className="flex flex-col h-full bg-slate-800 rounded-xl border border-slate-700 shadow-xl overflow-hidden">
      <div className="bg-slate-900 px-6 py-4 border-b border-slate-700 flex items-center justify-between flex-none">
        <div className="flex items-center space-x-2">
            <FileText className="w-5 h-5 text-indigo-400" />
            <h2 className="text-sm font-semibold text-slate-200 tracking-wide uppercase">Podcast Script</h2>
        </div>
        <div className="flex items-center space-x-4">
            <div className="text-xs text-slate-500 font-mono">
                {value.length} chars
            </div>
            {onClear && value.length > 0 && !disabled && (
                <button 
                    onClick={onClear}
                    className="text-slate-500 hover:text-red-400 transition-colors p-1 rounded hover:bg-slate-800"
                    title="Clear Script"
                >
                    <Trash2 className="w-4 h-4" />
                </button>
            )}
        </div>
      </div>
      <div className="flex-1 relative group">
        <textarea
          className="w-full h-full p-6 bg-slate-800 text-slate-100 placeholder-slate-500 resize-none focus:outline-none focus:ring-0 transition-all font-sans text-lg leading-relaxed"
          placeholder="Enter your podcast script here... (e.g., 'Welcome back to the Daily Tech Round-up. Today we are discussing...')"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          spellCheck={false}
          autoFocus
        />
      </div>
    </div>
  );
};

export default ScriptEditor;
