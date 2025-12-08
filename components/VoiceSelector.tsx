import React from 'react';
import { Mic2, User } from 'lucide-react';
import { VoiceName, VOICE_OPTIONS, VoiceOption } from '../types';

interface VoiceSelectorProps {
  selectedVoice: VoiceName;
  onSelectVoice: (voice: VoiceName) => void;
  disabled?: boolean;
}

const VoiceSelector: React.FC<VoiceSelectorProps> = ({ 
  selectedVoice, 
  onSelectVoice, 
  disabled 
}) => {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      
      {/* Voice Selection */}
      <div className="bg-slate-800 rounded-xl border border-slate-700 shadow-lg p-6">
        <div className="flex items-center space-x-3 mb-6">
          <div className="w-8 h-8 rounded-full bg-indigo-500/20 flex items-center justify-center">
              <Mic2 className="w-4 h-4 text-indigo-400" />
          </div>
          <div>
              <h2 className="text-lg font-semibold text-slate-200">Select Narrator</h2>
              <p className="text-xs text-slate-400">Choose the voice tone that best fits your content.</p>
          </div>
        </div>
        
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {VOICE_OPTIONS.map((voice: VoiceOption) => (
            <button
              key={voice.id}
              onClick={() => onSelectVoice(voice.id)}
              disabled={disabled}
              className={`
                relative flex flex-col items-start p-4 rounded-xl border text-left transition-all duration-200
                ${selectedVoice === voice.id 
                  ? 'bg-indigo-600/20 border-indigo-500 ring-1 ring-indigo-500 shadow-lg shadow-indigo-500/10' 
                  : 'bg-slate-700/30 border-slate-700 hover:bg-slate-700 hover:border-slate-600'}
                ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:-translate-y-1'}
              `}
            >
              <div className="flex w-full items-start justify-between mb-3">
                  <div className={`
                  w-10 h-10 rounded-full flex items-center justify-center shrink-0 text-sm font-bold
                  ${selectedVoice === voice.id ? 'bg-indigo-500 text-white' : 'bg-slate-600 text-slate-300'}
                  `}>
                  <User className="w-5 h-5" />
                  </div>
                  {selectedVoice === voice.id && (
                      <span className="flex h-3 w-3 relative">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-3 w-3 bg-indigo-500"></span>
                      </span>
                  )}
              </div>
              
              <div className="w-full">
                <div className={`font-bold text-base ${selectedVoice === voice.id ? 'text-white' : 'text-slate-200'}`}>
                  {voice.name}
                </div>
                <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wider mb-1">
                  {voice.gender}
                </div>
                <p className="text-xs text-slate-400 leading-snug">
                  {voice.description}
                </p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default VoiceSelector;