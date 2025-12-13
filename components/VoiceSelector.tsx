
import React from 'react';
import { Mic2, User, Users } from 'lucide-react';
import { VoiceName, VOICE_OPTIONS, VoiceOption, PodcastMode } from '../types';

interface VoiceSelectorProps {
  mode: PodcastMode;
  selectedVoice: VoiceName;
  voiceAssignments: { speakerA: VoiceName, speakerB: VoiceName };
  onSelectVoice: (voice: VoiceName) => void;
  onAssignVoice: (speaker: 'A' | 'B', voice: VoiceName) => void;
  disabled?: boolean;
}

interface VoiceCardProps { 
  voice: VoiceOption; 
  isSelected: boolean; 
  onClick: () => void; 
  disabled?: boolean;
  label?: string;
  theme?: 'indigo' | 'emerald';
}

const VoiceCard: React.FC<VoiceCardProps> = ({ 
  voice, 
  isSelected, 
  onClick, 
  disabled,
  label,
  theme = 'indigo'
}) => {
    const activeColor = theme === 'indigo' ? 'border-indigo-500 ring-indigo-500 bg-indigo-600/20 shadow-indigo-500/10' : 'border-emerald-500 ring-emerald-500 bg-emerald-600/20 shadow-emerald-500/10';
    const activeIconBg = theme === 'indigo' ? 'bg-indigo-500' : 'bg-emerald-500';
    const activePing = theme === 'indigo' ? 'bg-indigo-400' : 'bg-emerald-400';
    const labelColor = theme === 'indigo' ? 'text-indigo-400' : 'text-emerald-400';

    return (
      <button
        onClick={onClick}
        disabled={disabled}
        className={`
          relative flex flex-col items-start p-3 sm:p-4 rounded-xl border text-left transition-all duration-200 w-full h-full
          ${isSelected 
            ? `${activeColor} ring-1 shadow-lg` 
            : 'bg-slate-800/50 border-slate-700 hover:bg-slate-700/50 hover:border-slate-600'}
          ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:-translate-y-1'}
        `}
      >
        <div className="flex w-full items-start justify-between mb-3">
            <div className={`
            w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-sm font-bold
            ${isSelected ? `${activeIconBg} text-white` : 'bg-slate-700 text-slate-300'}
            `}>
                <User className="w-4 h-4" />
            </div>
            {isSelected && (
                <span className="flex h-2.5 w-2.5 relative">
                    <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${activePing}`}></span>
                    <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${activeIconBg}`}></span>
                </span>
            )}
        </div>
        
        <div className="w-full">
          {label && <div className={`text-[10px] font-bold uppercase tracking-widest mb-1 ${labelColor}`}>{label}</div>}
          <div className={`font-bold text-base ${isSelected ? 'text-white' : 'text-slate-200'}`}>
            {voice.name}
          </div>
          <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wider mb-1">
            {voice.gender}
          </div>
          <p className="text-xs text-slate-400 leading-snug line-clamp-2">
            {voice.description}
          </p>
        </div>
      </button>
    );
};

const VoiceSelector: React.FC<VoiceSelectorProps> = ({ 
  mode,
  selectedVoice, 
  voiceAssignments,
  onSelectVoice, 
  onAssignVoice,
  disabled 
}) => {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      
      {/* Header Card */}
      <div className="bg-gradient-to-br from-slate-800 to-slate-900 rounded-xl border border-slate-700 p-6 shadow-xl">
        <div className="flex items-center space-x-4">
          <div className="w-12 h-12 rounded-xl bg-indigo-500/20 flex items-center justify-center border border-indigo-500/30">
             {mode === 'solo' ? <Mic2 className="w-6 h-6 text-indigo-400" /> : <Users className="w-6 h-6 text-indigo-400" />}
          </div>
          <div>
              <h2 className="text-xl font-bold text-white">
                {mode === 'solo' ? 'Select Narrator' : 'Cast Your Characters'}
              </h2>
              <p className="text-sm text-slate-400 mt-1">
                {mode === 'solo' 
                    ? 'Choose the voice tone that best fits your content.' 
                    : 'Select distinct voices for the Host and Guest roles to create an engaging dialogue.'}
              </p>
          </div>
        </div>
      </div>
      
      {mode === 'solo' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {VOICE_OPTIONS.map((voice) => (
            <VoiceCard 
              key={voice.id}
              voice={voice}
              isSelected={selectedVoice === voice.id}
              onClick={() => onSelectVoice(voice.id)}
              disabled={disabled}
            />
          ))}
        </div>
      ) : (
        <div className="flex flex-col lg:flex-row gap-6">
            {/* Speaker A Column */}
            <div className="flex-1 bg-slate-800/30 rounded-2xl border border-slate-700/50 p-4 sm:p-6">
                <div className="flex items-center space-x-3 mb-4 pb-4 border-b border-slate-700/50">
                    <div className="w-8 h-8 rounded-full bg-indigo-500/20 flex items-center justify-center text-indigo-400 font-bold">A</div>
                    <h3 className="text-sm font-bold text-indigo-200 uppercase tracking-wider">Host Voice</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {VOICE_OPTIONS.map((voice) => (
                    <VoiceCard 
                        key={`A-${voice.id}`}
                        voice={voice}
                        isSelected={voiceAssignments.speakerA === voice.id}
                        onClick={() => onAssignVoice('A', voice.id)}
                        disabled={disabled}
                        label={voiceAssignments.speakerA === voice.id ? "Selected" : undefined}
                        theme="indigo"
                    />
                    ))}
                </div>
            </div>

            {/* Divider for Mobile */}
            <div className="lg:hidden h-px bg-slate-700 w-full" />

            {/* Speaker B Column */}
            <div className="flex-1 bg-slate-800/30 rounded-2xl border border-slate-700/50 p-4 sm:p-6">
                 <div className="flex items-center space-x-3 mb-4 pb-4 border-b border-slate-700/50">
                    <div className="w-8 h-8 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-400 font-bold">B</div>
                    <h3 className="text-sm font-bold text-emerald-200 uppercase tracking-wider">Guest Voice</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {VOICE_OPTIONS.map((voice) => (
                    <VoiceCard 
                        key={`B-${voice.id}`}
                        voice={voice}
                        isSelected={voiceAssignments.speakerB === voice.id}
                        onClick={() => onAssignVoice('B', voice.id)}
                        disabled={disabled}
                        label={voiceAssignments.speakerB === voice.id ? "Selected" : undefined}
                        theme="emerald"
                    />
                    ))}
                </div>
            </div>
        </div>
      )}
    </div>
  );
};

export default VoiceSelector;
