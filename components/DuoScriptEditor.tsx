
import React, { useRef, useEffect, useState } from 'react';
import { Trash2, Plus, MessageSquare, User, UserCheck, ClipboardPaste, X, AlertCircle, Copy, Check, FileJson } from 'lucide-react';
import { DialogueTurn } from '../types';

interface DuoScriptEditorProps {
  turns: DialogueTurn[];
  onChange: (turns: DialogueTurn[]) => void;
  onClear?: () => void;
  disabled?: boolean;
}

const DuoScriptEditor: React.FC<DuoScriptEditorProps> = ({ turns, onChange, onClear, disabled }) => {
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRefs = useRef<{ [key: string]: HTMLTextAreaElement | null }>({});
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [isTemplateCopied, setIsTemplateCopied] = useState(false);
  
  // Manual Paste Modal State
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [manualJson, setManualJson] = useState('');

  // Auto-resize textareas
  useEffect(() => {
    turns.forEach(turn => {
      const el = textareaRefs.current[turn.id];
      if (el) {
        el.style.height = 'auto';
        el.style.height = el.scrollHeight + 'px';
      }
    });
  }, [turns]);

  // Focus new turn if needed
  useEffect(() => {
    if (focusedId && textareaRefs.current[focusedId]) {
      textareaRefs.current[focusedId]?.focus();
      setFocusedId(null);
    }
  }, [focusedId]);

  const addTurn = (speaker: 'A' | 'B', index?: number) => {
    const newTurn: DialogueTurn = {
      id: crypto.randomUUID(),
      speaker,
      text: ''
    };
    
    if (index !== undefined) {
      const newTurns = [...turns];
      newTurns.splice(index, 0, newTurn);
      onChange(newTurns);
    } else {
      onChange([...turns, newTurn]);
      // Scroll to bottom only if adding to end
      setTimeout(() => {
          bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    }
    setFocusedId(newTurn.id);
  };

  const removeTurn = (id: string) => {
    onChange(turns.filter(t => t.id !== id));
  };

  const updateTurnText = (id: string, text: string) => {
    onChange(turns.map(t => t.id === id ? { ...t, text } : t));
  };

  const validateAndImport = (text: string) => {
      if (!text.trim()) throw new Error("Content is empty.");
      
      let json;
      try {
        json = JSON.parse(text);
      } catch (e: any) {
        throw new Error("Invalid JSON syntax.");
      }

      if (!Array.isArray(json)) {
        throw new Error("Format Error: Root must be an array `[...]`.");
      }

      const validTurns: DialogueTurn[] = [];
      const validationErrors: string[] = [];

      json.forEach((item, index) => {
         const lineRef = `Item ${index + 1}`;
         if (typeof item !== 'object' || item === null) {
             validationErrors.push(`${lineRef} is not an object.`);
             return;
         }
         
         if (!('speaker' in item)) {
             validationErrors.push(`${lineRef} missing 'speaker'.`);
         } else if (item.speaker !== 'A' && item.speaker !== 'B') {
             validationErrors.push(`${lineRef} 'speaker' must be "A" or "B".`);
         }

         if (!('text' in item)) {
             validationErrors.push(`${lineRef} missing 'text'.`);
         } else if (typeof item.text !== 'string') {
             validationErrors.push(`${lineRef} 'text' must be a string.`);
         }

         validTurns.push({
             id: crypto.randomUUID(),
             speaker: item.speaker,
             text: item.text
         });
      });

      if (validationErrors.length > 0) {
          const msg = validationErrors.slice(0, 2).join("; ");
          const more = validationErrors.length - 2;
          throw new Error(`Validation Failed: ${msg}${more > 0 ? ` (+${more} more)` : ''}`);
      }
      
      if (validTurns.length === 0) throw new Error("JSON contained no data.");

      onChange(validTurns);
  };

  const handleClipboardImport = async () => {
    setImportError(null);
    try {
      const text = await navigator.clipboard.readText();
      validateAndImport(text);
    } catch (err: any) {
      console.warn("Clipboard read failed, opening manual input:", err);
      // If validation failed specifically, show error. 
      // If it was a read error (permissions), show modal.
      if (err.message && err.message.startsWith('Validation Failed')) {
           setImportError(err.message);
           setTimeout(() => setImportError(null), 8000);
      } else if (err.message && (err.message.includes('JSON') || err.message.includes('Format'))) {
           setImportError(err.message);
           setTimeout(() => setImportError(null), 8000);
      } else {
           // Likely permission error
           setShowPasteModal(true);
      }
    }
  };

  const handleManualImportSubmit = () => {
      setImportError(null);
      try {
          validateAndImport(manualJson);
          setShowPasteModal(false);
          setManualJson('');
      } catch (err: any) {
          // Show error inside modal or global? 
          // Let's use global importError but ensure modal stays open
          setImportError(err.message);
      }
  };

  const copyTemplate = async () => {
    const template = [
      { speaker: "A", text: "Welcome to today's deep dive into artificial intelligence." },
      { speaker: "B", text: "Thanks! I'm excited to discuss how generative models are changing the game." },
      { speaker: "A", text: "It really is a fascinating field. Where do you want to start?" }
    ];
    try {
        await navigator.clipboard.writeText(JSON.stringify(template, null, 2));
        setIsTemplateCopied(true);
        setTimeout(() => setIsTemplateCopied(false), 2000);
    } catch (err) {
        console.error("Failed to copy template", err);
    }
  };

  return (
    <div className="flex flex-col h-full bg-slate-900 rounded-xl border border-slate-700 shadow-xl overflow-hidden relative">
      
      {/* Modal for Manual Paste */}
      {showPasteModal && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-200">
              <div className="bg-slate-800 rounded-xl border border-slate-600 shadow-2xl w-full max-w-lg flex flex-col max-h-[90%] animate-in zoom-in-95 duration-200">
                  <div className="p-4 border-b border-slate-700 flex items-center justify-between bg-slate-800 rounded-t-xl">
                      <div className="flex items-center space-x-2 text-slate-100 font-semibold">
                          <FileJson className="w-5 h-5 text-indigo-400" />
                          <span>Paste JSON Script</span>
                      </div>
                      <button 
                        onClick={() => { setShowPasteModal(false); setManualJson(''); setImportError(null); }}
                        className="text-slate-400 hover:text-white transition-colors"
                      >
                          <X className="w-5 h-5" />
                      </button>
                  </div>
                  <div className="p-4 flex-1 flex flex-col min-h-0">
                      <p className="text-xs text-slate-400 mb-2">
                        Your browser blocked automatic clipboard access. Please paste your JSON script manually below.
                      </p>
                      <textarea
                        value={manualJson}
                        onChange={(e) => setManualJson(e.target.value)}
                        className="flex-1 w-full bg-slate-900 border border-slate-700 rounded-lg p-3 text-slate-300 font-mono text-xs focus:outline-none focus:border-indigo-500 resize-none"
                        placeholder='[{"speaker": "A", "text": "..."}, ...]'
                      />
                      {importError && (
                          <div className="mt-2 text-red-400 text-xs flex items-center bg-red-900/10 p-2 rounded border border-red-500/20">
                              <AlertCircle className="w-3 h-3 mr-1.5 shrink-0" />
                              {importError}
                          </div>
                      )}
                  </div>
                  <div className="p-4 border-t border-slate-700 bg-slate-800 rounded-b-xl flex justify-end space-x-3">
                      <button 
                          onClick={() => { setShowPasteModal(false); setManualJson(''); setImportError(null); }}
                          className="px-4 py-2 text-sm text-slate-300 hover:text-white"
                      >
                          Cancel
                      </button>
                      <button 
                          onClick={handleManualImportSubmit}
                          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold rounded-lg shadow-lg shadow-indigo-500/20"
                      >
                          Import Script
                      </button>
                  </div>
              </div>
          </div>
      )}

      {/* Header */}
      <div className="bg-slate-900 px-6 py-4 border-b border-slate-800 flex items-center justify-between z-20 flex-none relative">
        <div className="flex items-center space-x-3">
            <div className="p-2 bg-indigo-500/10 rounded-lg">
                <MessageSquare className="w-5 h-5 text-indigo-400" />
            </div>
            <div>
                <h2 className="text-sm font-bold text-slate-100 tracking-wide">Script Dialogue</h2>
                <p className="text-xs text-slate-500">Write or paste a conversation.</p>
            </div>
        </div>
        <div className="flex items-center space-x-2 sm:space-x-3">
            {importError && !showPasteModal && (
              <div className="hidden md:flex items-center text-red-400 text-[10px] animate-pulse bg-red-950/30 px-2 py-1 rounded border border-red-500/20 max-w-[200px] truncate" title={importError}>
                <AlertCircle className="w-3 h-3 mr-1 shrink-0" />
                {importError}
              </div>
            )}
            <button
                onClick={copyTemplate}
                className="flex items-center px-3 py-1.5 rounded-lg bg-slate-800 text-slate-400 border border-slate-700 hover:bg-slate-700 hover:text-white transition-all text-xs font-semibold w-24 justify-center"
                title="Copy JSON Template"
            >
                {isTemplateCopied ? (
                    <>
                        <Check className="w-3.5 h-3.5 mr-1.5 text-green-400" />
                        <span className="text-green-400">Copied</span>
                    </>
                ) : (
                    <>
                        <Copy className="w-3.5 h-3.5 mr-1.5" />
                        Template
                    </>
                )}
            </button>
            <button
                onClick={handleClipboardImport}
                disabled={disabled}
                className="flex items-center px-3 py-1.5 rounded-lg bg-indigo-600/10 text-indigo-400 border border-indigo-500/30 hover:bg-indigo-600/20 hover:text-indigo-300 transition-all text-xs font-semibold"
                title="Paste JSON from Clipboard"
            >
                <ClipboardPaste className="w-3.5 h-3.5 mr-1.5" />
                Paste JSON
            </button>
            <div className="text-xs font-mono px-3 py-1.5 rounded-lg bg-slate-800 text-slate-400 border border-slate-700 hidden sm:block">
            {turns.length} turns
            </div>
            {onClear && turns.length > 0 && !disabled && (
                <button 
                    onClick={onClear}
                    className="text-slate-500 hover:text-red-400 transition-colors p-1.5 rounded-lg hover:bg-slate-800"
                    title="Clear Dialogue"
                >
                    <Trash2 className="w-4 h-4" />
                </button>
            )}
        </div>
      </div>

      {/* Turns List */}
      <div className="flex-1 overflow-y-auto p-4 space-y-2 bg-slate-950/50 scroll-smooth pb-8">
        {importError && !showPasteModal && (
          <div className="md:hidden mb-4 p-2 bg-red-500/10 border border-red-500/20 rounded-lg flex items-start text-red-400 text-[10px]">
            <AlertCircle className="w-3 h-3 mr-2 shrink-0 mt-0.5" />
            <span className="leading-tight">{importError}</span>
          </div>
        )}

        {turns.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-slate-500 space-y-6">
            <div className="w-16 h-16 rounded-full bg-slate-800 flex items-center justify-center mb-2">
                <MessageSquare className="w-8 h-8 text-slate-600" />
            </div>
            <div className="text-center max-w-xs">
                <p className="text-sm">Start the conversation by adding a line or pasting a JSON script.</p>
                <p className="text-[10px] text-slate-600 mt-2 font-mono">Format: [&#123;"speaker": "A", "text": "..."&#125;, ...]</p>
            </div>
            <div className="flex flex-wrap justify-center gap-4">
                <button onClick={() => addTurn('A')} className="flex items-center px-6 py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-full transition-all shadow-lg shadow-indigo-500/20 font-medium">
                    <User className="w-4 h-4 mr-2" />
                    Host Starts
                </button>
                <button onClick={() => addTurn('B')} className="flex items-center px-6 py-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-full transition-all shadow-lg shadow-emerald-500/20 font-medium">
                    <UserCheck className="w-4 h-4 mr-2" />
                    Guest Starts
                </button>
            </div>
          </div>
        )}

        {turns.map((turn, index) => (
          <React.Fragment key={turn.id}>
             {/* Insert Button (Top of item, for inserting in middle) */}
             {index > 0 && (
                 <div className="h-4 w-full group relative flex items-center justify-center opacity-0 hover:opacity-100 transition-all duration-200 z-10 -my-2">
                     <div className="absolute inset-0 flex items-center justify-center space-x-2 transform scale-90 group-hover:scale-100 transition-transform">
                         <div className="bg-slate-800 rounded-full shadow-lg border border-slate-600 flex overflow-hidden">
                             <button onClick={() => addTurn('A', index)} className="px-3 py-1 hover:bg-indigo-500/20 text-indigo-400 text-xs font-medium border-r border-slate-700 flex items-center">
                                + Host
                             </button>
                             <button onClick={() => addTurn('B', index)} className="px-3 py-1 hover:bg-emerald-500/20 text-emerald-400 text-xs font-medium flex items-center">
                                + Guest
                             </button>
                         </div>
                     </div>
                     <div className="h-px bg-indigo-500/30 w-full absolute top-1/2 left-0 -z-10 group-hover:block hidden"></div>
                 </div>
             )}

            <div className={`flex ${turn.speaker === 'A' ? 'justify-start' : 'justify-end'} group/turn py-1`}>
              <div className={`
                max-w-[85%] w-full sm:w-[500px] relative transition-all
                ${turn.speaker === 'A' ? 'pl-0' : 'pr-0'}
              `}>
                
                <div className={`
                    relative rounded-2xl p-4 border shadow-sm transition-all
                    ${turn.speaker === 'A' 
                        ? 'bg-slate-800/80 border-slate-700 rounded-tl-sm hover:border-indigo-500/30' 
                        : 'bg-indigo-950/30 border-indigo-500/20 rounded-tr-sm hover:border-emerald-500/30'}
                `}>
                    {/* Speaker Label */}
                    <div className={`absolute -top-3 ${turn.speaker === 'A' ? '-left-2' : '-right-2'} flex`}>
                         <div className={`
                            flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider shadow-sm border
                            ${turn.speaker === 'A' 
                                ? 'bg-indigo-600 text-white border-indigo-500' 
                                : 'bg-emerald-600 text-white border-emerald-500 flex-row-reverse space-x-reverse'}
                        `}>
                            <span className="w-3 h-3 rounded-full bg-white/20 flex items-center justify-center">
                                {turn.speaker === 'A' ? <User className="w-2 h-2" /> : <UserCheck className="w-2 h-2" />}
                            </span>
                            <span>{turn.speaker === 'A' ? 'Host' : 'Guest'}</span>
                        </div>
                    </div>

                    <textarea
                        ref={el => { textareaRefs.current[turn.id] = el }}
                        className="w-full bg-transparent text-slate-200 placeholder-slate-500 focus:outline-none resize-none overflow-hidden min-h-[24px] leading-relaxed"
                        placeholder={turn.speaker === 'A' ? "What does the host say?" : "What does the guest reply?"}
                        value={turn.text}
                        onChange={(e) => updateTurnText(turn.id, e.target.value)}
                        disabled={disabled}
                        rows={1}
                        style={{ height: 'auto' }}
                    />
                    
                    {!disabled && (
                        <div className="absolute top-2 right-2 opacity-0 group-hover/turn:opacity-100 transition-opacity">
                             <button
                                onClick={() => removeTurn(turn.id)}
                                className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    )}
                </div>
              </div>
            </div>
          </React.Fragment>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Footer Controls */}
      <div className="p-4 bg-slate-900 border-t border-slate-800 flex space-x-3 shadow-[0_-10px_40px_rgba(0,0,0,0.2)] flex-none z-20 relative">
        <button
          onClick={() => addTurn('A')}
          disabled={disabled}
          className="flex-1 py-3 rounded-xl border border-slate-700 bg-slate-800/50 text-indigo-400 hover:bg-indigo-500/10 hover:border-indigo-500/50 hover:text-indigo-300 transition-all flex items-center justify-center space-x-2 group"
        >
          <div className="w-6 h-6 rounded-full bg-indigo-500/20 flex items-center justify-center group-hover:scale-110 transition-transform">
             <Plus className="w-3.5 h-3.5" />
          </div>
          <span className="font-medium">Add Host Line</span>
        </button>
        <button
          onClick={() => addTurn('B')}
          disabled={disabled}
          className="flex-1 py-3 rounded-xl border border-slate-700 bg-slate-800/50 text-emerald-400 hover:bg-emerald-500/10 hover:border-emerald-500/50 hover:text-emerald-300 transition-all flex items-center justify-center space-x-2 group"
        >
           <div className="w-6 h-6 rounded-full bg-emerald-500/20 flex items-center justify-center group-hover:scale-110 transition-transform">
             <Plus className="w-3.5 h-3.5" />
          </div>
           <span className="font-medium">Add Guest Line</span>
        </button>
      </div>
    </div>
  );
};

export default DuoScriptEditor;
