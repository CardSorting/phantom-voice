
import React from 'react';
import { PodcastSegment } from '../types';
import { CheckCircle, Clock, Loader2, AlertCircle, Layers } from 'lucide-react';

interface SegmentListProps {
  segments: PodcastSegment[];
}

const SegmentList: React.FC<SegmentListProps> = ({ segments }) => {
  if (segments.length === 0) return null;

  const renderSegmentText = (text: string) => {
      try {
          // If it's a JSON string (batched dialogue), parse it
          const parsed = JSON.parse(text);
          if (Array.isArray(parsed)) {
              return `Dialogue Batch (${parsed.length} turns)`;
          }
          return text;
      } catch (e) {
          return text;
      }
  };

  return (
    <div className="bg-slate-800 rounded-xl border border-slate-700 shadow-lg overflow-hidden flex flex-col max-h-[400px]">
      <div className="p-4 border-b border-slate-700 bg-slate-900/50 flex items-center justify-between sticky top-0 z-10">
        <div className="flex items-center space-x-2">
          <Layers className="w-5 h-5 text-indigo-400" />
          <h3 className="text-sm font-semibold text-slate-200 uppercase tracking-wide">Production Pipeline</h3>
        </div>
        <span className="text-xs bg-slate-700 text-slate-300 px-2 py-1 rounded-full font-mono">
          {segments.filter(s => s.status === 'completed').length} / {segments.length} Batches
        </span>
      </div>
      
      <div className="overflow-y-auto p-4 space-y-3 custom-scrollbar">
        {segments.map((segment) => (
          <div 
            key={segment.id}
            className={`
              relative p-4 rounded-lg border transition-all duration-300
              ${segment.status === 'generating' ? 'bg-indigo-900/20 border-indigo-500/50 shadow-md ring-1 ring-indigo-500/20' : 
                segment.status === 'completed' ? 'bg-slate-700/30 border-green-900/30' : 
                segment.status === 'error' ? 'bg-red-900/10 border-red-900/30' :
                'bg-slate-800 border-slate-700'}
            `}
          >
            <div className="flex items-start justify-between mb-2">
              <span className={`text-xs font-bold uppercase tracking-wider ${
                segment.status === 'generating' ? 'text-indigo-400' :
                segment.status === 'completed' ? 'text-green-400' :
                'text-slate-500'
              }`}>
                Batch {segment.id}
              </span>
              
              <div className="flex items-center">
                {segment.status === 'pending' && <Clock className="w-4 h-4 text-slate-600" />}
                {segment.status === 'generating' && <Loader2 className="w-4 h-4 text-indigo-400 animate-spin" />}
                {segment.status === 'completed' && <CheckCircle className="w-4 h-4 text-green-500" />}
                {segment.status === 'error' && <AlertCircle className="w-4 h-4 text-red-500" />}
              </div>
            </div>
            
            <p className="text-sm text-slate-300 line-clamp-1 leading-relaxed opacity-90 font-medium italic">
              {renderSegmentText(segment.text)}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};

export default SegmentList;
