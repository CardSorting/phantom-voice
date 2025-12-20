
import React, { useState, useEffect, useRef } from 'react';
import { Radio, Sparkles, AlertCircle, StopCircle, ArrowRight, ArrowLeft, RefreshCw, Play, Loader2, Mic2, Users, X, Trash2 } from 'lucide-react';
import ScriptEditor from './components/ScriptEditor';
import DuoScriptEditor from './components/DuoScriptEditor';
import VoiceSelector from './components/VoiceSelector';
import AudioPlayer from './components/AudioPlayer';
import SegmentList from './components/SegmentList';
import WizardStepper from './components/WizardStepper';
import { VoiceName, PodcastState, PodcastSegment, PodcastMode, DialogueTurn } from './types';
import { geminiService } from './services/geminiService';
import { decodeAudioData, audioBufferToWav, mergeBuffers, createBufferFromFloat32 } from './utils/audioUtils';
import { chunkText } from './utils/textUtils';
import * as storageUtils from './utils/storageUtils';

export default function App() {
  const [step, setStep] = useState(1);
  const [selectedVoice, setSelectedVoice] = useState<VoiceName>(VoiceName.Charon);
  const [isRestoring, setIsRestoring] = useState(true);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  
  const [appState, setAppState] = useState<PodcastState>({
    mode: 'solo',
    script: '',
    duoScript: [],
    voiceAssignments: {
      speakerA: VoiceName.Puck, // Default Host
      speakerB: VoiceName.Kore, // Default Guest
    },
    isGenerating: false,
    segments: [],
    combinedAudioUrl: null,
    combinedAudioBlob: null,
    error: null,
  });

  const processingRef = useRef<boolean>(false);
  const topRef = useRef<HTMLDivElement>(null);
  const saveTimeoutRef = useRef<any>(null);

  // Persistence for audio processing
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioChunksRef = useRef<AudioBuffer[]>([]);

  const getAudioContext = () => {
    if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    return audioContextRef.current;
  };

  const scrollToTop = () => {
    // With new layout, we might just need to scroll the active container, 
    // but topRef logic is safe to keep as a fallback or for specific focuses.
    topRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  // 1. Load persisted state on mount
  useEffect(() => {
    const initAndLoad = async () => {
      try {
        const meta = await storageUtils.loadProjectMeta();
        if (meta) {
          setAppState(prev => ({ 
            ...prev, 
            mode: meta.mode || 'solo',
            script: meta.script || '', 
            duoScript: meta.duoScript || [],
            voiceAssignments: meta.voiceAssignments || prev.voiceAssignments,
            segments: meta.segments,
            isGenerating: meta.segments.some(s => s.status === 'pending' || s.status === 'generating')
          }));
          
          if (meta.voice) setSelectedVoice(meta.voice);
          if (meta.step) setStep(meta.step);

          // Restore audio chunks
          if (meta.segments.length > 0) {
             const ctx = getAudioContext();
             const chunks: AudioBuffer[] = [];
             const sortedSegments = [...meta.segments].sort((a,b) => a.id - b.id);
             let allAudioFound = true;

             for (const seg of sortedSegments) {
               if (seg.status === 'completed') {
                 const pcmData = await storageUtils.loadAudioChunk(seg.id);
                 if (pcmData) {
                   const buffer = createBufferFromFloat32(pcmData, ctx);
                   chunks.push(buffer);
                 } else {
                   allAudioFound = false;
                 }
               } else {
                   allAudioFound = false;
               }
             }
             
             audioChunksRef.current = chunks;

             if (allAudioFound && meta.segments.every(s => s.status === 'completed')) {
                 setTimeout(() => finalizeAudio(), 100);
             }
          }
        }
      } catch (err) {
        console.error("Error loading project", err);
      } finally {
        setIsRestoring(false);
      }
    };

    initAndLoad();

    return () => {
      audioContextRef.current?.close();
    };
  }, []);

  // 2. Auto-save meta
  useEffect(() => {
    if (isRestoring) return;

    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);

    saveTimeoutRef.current = setTimeout(() => {
        storageUtils.saveProjectMeta({
            mode: appState.mode,
            script: appState.script,
            duoScript: appState.duoScript,
            voice: selectedVoice,
            voiceAssignments: appState.voiceAssignments,
            step: step,
            segments: appState.segments
        });
    }, 1000);

  }, [appState, selectedVoice, step, isRestoring]);


  // Effect to process the segment queue
  useEffect(() => {
    const processQueue = async () => {
      if (processingRef.current || !appState.isGenerating) return;

      const nextSegmentIndex = appState.segments.findIndex(s => s.status === 'pending');
      
      // All done? Finalize
      if (nextSegmentIndex === -1) {
        // Attempt to finalize if we have ANY completed segments, even if some failed.
        if (appState.segments.some(s => s.status === 'completed')) {
             await finalizeAudio();
        }
        setAppState(prev => ({ ...prev, isGenerating: false }));
        return;
      }

      processingRef.current = true;
      const segment = appState.segments[nextSegmentIndex];

      setAppState(prev => ({
        ...prev,
        segments: prev.segments.map((s, idx) => idx === nextSegmentIndex ? { ...s, status: 'generating' } : s)
      }));

      try {
        // Rate Limiting: Add a SIGNIFICANT delay between requests to avoid 429 errors.
        // The API (Gemini Flash 2.5 TTS) has a strict rate limit of 10 requests per minute (1 every 6 seconds).
        // We set the delay to 10 seconds to be extremely safe and allow for retry buffers.
        if (nextSegmentIndex > 0) {
            await new Promise(resolve => setTimeout(resolve, 10000));
        }

        // Determine voice: Use segment-specific voiceId (Duo) or global selectedVoice (Solo)
        const targetVoice = segment.voiceId || selectedVoice;

        const base64Audio = await geminiService.generateSpeech(segment.text, targetVoice);
        
        const ctx = getAudioContext();
        const newSegmentBuffer = await decodeAudioData(base64Audio, ctx);
        
        audioChunksRef.current.push(newSegmentBuffer);
        
        await storageUtils.saveAudioChunk(segment.id, newSegmentBuffer.getChannelData(0));

        setAppState(prev => ({
          ...prev,
          segments: prev.segments.map((s, idx) => idx === nextSegmentIndex ? { ...s, status: 'completed' } : s)
        }));

      } catch (err: any) {
        console.error(`Error processing segment ${segment.id}:`, err);
        setAppState(prev => ({
          ...prev,
          segments: prev.segments.map((s, idx) => idx === nextSegmentIndex ? { ...s, status: 'error' } : s),
          error: `Part ${segment.id} failed: ${err.message}. Continuing queue...`
        }));
        // We continue generation by NOT setting isGenerating to false here.
        // The effect will run again, find the next 'pending' segment, and proceed.
      } finally {
        processingRef.current = false;
      }
    };

    if (appState.isGenerating && !isRestoring) {
      processQueue();
    }
  }, [appState.segments, appState.isGenerating, selectedVoice, isRestoring]);


  const finalizeAudio = async () => {
    try {
        const ctx = getAudioContext();
        // audioChunksRef contains chunks in the order they were processed (which is sequential).
        // However, if segments failed, their chunks are missing. 
        // This effectively skips the failed parts in the final audio.
        if (audioChunksRef.current.length > 0) {
            const masterBuffer = mergeBuffers(audioChunksRef.current, ctx);
            
            if (masterBuffer) {
                const wavBlob = audioBufferToWav(masterBuffer);
                const url = URL.createObjectURL(wavBlob);
                
                setAppState(prev => ({
                    ...prev,
                    combinedAudioUrl: url,
                    combinedAudioBlob: wavBlob
                }));
            }
        }
    } catch (e) {
        console.error("Error assembling audio", e);
        setAppState(prev => ({ ...prev, error: "Failed to assemble final audio." }));
    }
  };


  const handleStartGeneration = () => {
    const isSolo = appState.mode === 'solo';
    const hasContent = isSolo ? appState.script.trim() : appState.duoScript.length > 0;

    if (!hasContent) {
      setAppState(prev => ({ ...prev, error: "Please write a script first." }));
      return;
    }

    // Clear old audio
    audioChunksRef.current = [];
    if (appState.combinedAudioUrl) {
      URL.revokeObjectURL(appState.combinedAudioUrl);
    }

    let newSegments: PodcastSegment[] = [];

    if (isSolo) {
        // Chunk the text for Solo mode
        const textChunks = chunkText(appState.script);
        newSegments = textChunks.map((text, index) => ({
            id: index + 1,
            text,
            status: 'pending',
            voiceId: selectedVoice // Explicitly set it, though optional for solo
        }));
    } else {
        // Create segments for Duo mode
        // Note: We are doing 1:1 Turn to Segment mapping here. 
        // If a turn is HUGE, it might need splitting, but for simplicity/dialogue flow, we keep 1:1 for now.
        newSegments = appState.duoScript.map((turn, index) => ({
            id: index + 1,
            text: turn.text,
            status: 'pending',
            voiceId: turn.speaker === 'A' ? appState.voiceAssignments.speakerA : appState.voiceAssignments.speakerB
        })).filter(s => s.text.trim().length > 0);
    }

    setAppState(prev => ({
      ...prev,
      isGenerating: true,
      error: null,
      combinedAudioUrl: null,
      combinedAudioBlob: null,
      segments: newSegments
    }));
    
    setStep(3);
    scrollToTop();
  };

  const handleStop = () => {
    setAppState(prev => ({ ...prev, isGenerating: false }));
    processingRef.current = false;
  };

  const handleReset = async () => {
      audioChunksRef.current = [];
      if (appState.combinedAudioUrl) {
        URL.revokeObjectURL(appState.combinedAudioUrl);
      }
      
      await storageUtils.clearProject();

      setAppState(prev => ({
          ...prev, 
          script: '',
          duoScript: [],
          combinedAudioUrl: null, 
          combinedAudioBlob: null,
          segments: [],
          error: null
        }));
      setStep(1);
      scrollToTop();
  };

  const handleClearScript = () => {
    setShowClearConfirm(true);
  };

  const confirmClearScript = () => {
    if (appState.mode === 'solo') {
        setAppState(prev => ({ ...prev, script: '' }));
    } else {
        setAppState(prev => ({ ...prev, duoScript: [] }));
    }
    setShowClearConfirm(false);
  };
  
  const nextStep = () => {
      if (appState.mode === 'solo' && !appState.script.trim()) return;
      if (appState.mode === 'duo' && appState.duoScript.length === 0) return;
      
      setStep(s => s + 1);
      scrollToTop();
  };

  const prevStep = () => {
      setStep(s => s - 1);
      scrollToTop();
  };

  if (isRestoring) {
      return (
          <div className="min-h-screen bg-slate-900 flex items-center justify-center">
              <div className="text-center">
                  <Loader2 className="w-10 h-10 text-indigo-500 animate-spin mx-auto mb-4" />
                  <p className="text-slate-400">Restoring your session...</p>
              </div>
          </div>
      )
  }

  const canProceedFromStep1 = appState.mode === 'solo' ? !!appState.script.trim() : appState.duoScript.length > 0;

  return (
    <div className="h-screen supports-[height:100dvh]:h-[100dvh] bg-slate-900 text-slate-100 flex flex-col font-sans selection:bg-indigo-500/30 overflow-hidden relative">
      <div ref={topRef} />
      
      {/* Confirmation Modal */}
      {showClearConfirm && (
        <div className="absolute inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
            <div className="bg-slate-800 rounded-2xl border border-slate-700 shadow-2xl max-w-sm w-full p-6 animate-in zoom-in-95 duration-200 scale-100">
                <div className="flex items-center space-x-3 mb-4 text-red-400">
                    <div className="p-2 bg-red-500/10 rounded-lg">
                        <Trash2 className="w-6 h-6" />
                    </div>
                    <h3 className="text-lg font-bold text-slate-100">Clear Script?</h3>
                </div>
                <p className="text-slate-400 mb-6 text-sm leading-relaxed">
                    Are you sure you want to delete your entire script? This action cannot be undone.
                </p>
                <div className="flex space-x-3">
                    <button 
                        onClick={() => setShowClearConfirm(false)}
                        className="flex-1 py-2.5 rounded-lg border border-slate-600 text-slate-300 font-medium hover:bg-slate-700 transition-colors"
                    >
                        Cancel
                    </button>
                    <button 
                        onClick={confirmClearScript}
                        className="flex-1 py-2.5 rounded-lg bg-red-600 text-white font-bold hover:bg-red-500 transition-colors shadow-lg shadow-red-900/20"
                    >
                        Yes, Clear It
                    </button>
                </div>
            </div>
        </div>
      )}

      {/* Header */}
      <header className="flex-none border-b border-slate-800 bg-slate-900/80 backdrop-blur-md z-50">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3 cursor-pointer" onClick={() => {if(!appState.isGenerating) setStep(1)}}>
            <div className="w-8 h-8 sm:w-10 sm:h-10 bg-indigo-600 rounded-lg flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <Radio className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-white to-slate-400">
                GeminiCast
              </h1>
            </div>
          </div>
          <div className="flex items-center space-x-4">
             {appState.isGenerating && (
                <div className="px-3 py-1 bg-indigo-500/10 rounded-full border border-indigo-500/20 flex items-center space-x-2 animate-pulse">
                     <div className="w-1.5 h-1.5 rounded-full bg-indigo-500"></div>
                     <span className="text-xs font-medium text-indigo-300">On Air</span>
                </div>
             )}
          </div>
        </div>
      </header>

      {/* Main Content Area - Flexible & Scrollable based on Step */}
      <main className={`flex-1 flex flex-col min-h-0 w-full mx-auto p-4 sm:p-6 ${step === 1 ? 'max-w-5xl' : 'max-w-3xl'}`}>
        
        {/* Wizard Stepper - Always Fixed Height */}
        <div className="flex-none mt-2 mb-6">
            <WizardStepper currentStep={step} steps={['Script', 'Cast', 'Produce']} />
        </div>

        {/* Step 1: Script - Fixed Layout (Internal Scroll) */}
        {step === 1 && (
            <div className="flex-1 flex flex-col min-h-0 animate-in fade-in slide-in-from-bottom-4 duration-500 gap-4">
                {/* Mode Toggles */}
                <div className="flex-none flex rounded-xl bg-slate-800 p-1 border border-slate-700 w-full sm:w-fit mx-auto sm:mx-0">
                    <button
                        onClick={() => setAppState(prev => ({ ...prev, mode: 'solo' }))}
                        className={`flex items-center justify-center flex-1 sm:flex-initial px-6 py-2.5 rounded-lg text-sm font-semibold transition-all ${appState.mode === 'solo' ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/20' : 'text-slate-400 hover:text-white hover:bg-slate-700/50'}`}
                    >
                        <Mic2 className="w-4 h-4 mr-2" />
                        Single Narrator
                    </button>
                    <button
                        onClick={() => setAppState(prev => ({ ...prev, mode: 'duo' }))}
                        className={`flex items-center justify-center flex-1 sm:flex-initial px-6 py-2.5 rounded-lg text-sm font-semibold transition-all ${appState.mode === 'duo' ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/20' : 'text-slate-400 hover:text-white hover:bg-slate-700/50'}`}
                    >
                        <Users className="w-4 h-4 mr-2" />
                        Character Duo
                    </button>
                </div>

                <div className="flex-1 min-h-[300px] flex flex-col">
                  {appState.mode === 'solo' ? (
                        <ScriptEditor
                            value={appState.script}
                            onChange={(text) => setAppState(prev => ({ ...prev, script: text }))}
                            onClear={handleClearScript}
                            disabled={appState.isGenerating}
                        />
                  ) : (
                      <DuoScriptEditor
                          turns={appState.duoScript}
                          onChange={(turns) => setAppState(prev => ({ ...prev, duoScript: turns }))}
                          onClear={handleClearScript}
                          disabled={appState.isGenerating}
                      />
                  )}
                </div>
            </div>
        )}

        {/* Step 2: Voice Selector - Scrollable Page */}
        {step === 2 && (
            <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 pb-4">
              <VoiceSelector
                  mode={appState.mode}
                  selectedVoice={selectedVoice}
                  voiceAssignments={appState.voiceAssignments}
                  onSelectVoice={setSelectedVoice}
                  onAssignVoice={(speaker, voice) => 
                      setAppState(prev => ({
                          ...prev, 
                          voiceAssignments: { ...prev.voiceAssignments, [speaker === 'A' ? 'speakerA' : 'speakerB']: voice }
                      }))
                  }
                  disabled={appState.isGenerating}
              />
            </div>
        )}

        {/* Step 3: Production - Scrollable Page */}
        {step === 3 && (
            <div className="flex-1 animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-6 overflow-y-auto custom-scrollbar pr-2 pb-4">
                
                {/* Result Player */}
                {appState.combinedAudioUrl && (
                    <div className="bg-slate-800/80 backdrop-blur rounded-2xl border border-indigo-500/30 p-1 shadow-2xl">
                         <div className="bg-slate-900/50 rounded-xl p-6">
                            <div className="flex items-center justify-center mb-6">
                                <div className="w-16 h-16 rounded-full bg-indigo-500/20 flex items-center justify-center animate-pulse">
                                    <Sparkles className="w-8 h-8 text-indigo-400" />
                                </div>
                            </div>
                            <h2 className="text-center text-xl font-bold text-white mb-2">Episode Ready{appState.error ? ' (Partial)' : '!'}</h2>
                            <p className="text-center text-slate-400 text-sm mb-6">Your podcast has been mastered and is ready for playback.</p>
                            <AudioPlayer audioUrl={appState.combinedAudioUrl} onReset={() => {}} />
                         </div>
                    </div>
                )}

                {/* Status & Error */}
                {appState.error && (
                    <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-4 flex items-start space-x-3">
                        <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                        <div>
                            <h3 className="text-sm font-semibold text-red-200">Production Alert</h3>
                            <p className="text-sm text-red-300/80 mt-1">{appState.error}</p>
                        </div>
                    </div>
                )}

                {/* Production Queue */}
                <SegmentList segments={appState.segments} />

                {/* Reset Button (Only when done) */}
                {!appState.isGenerating && (
                    <button 
                        onClick={handleReset}
                        className="w-full py-3 rounded-xl border border-slate-700 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors flex items-center justify-center space-x-2"
                    >
                        <RefreshCw className="w-4 h-4" />
                        <span>Start New Episode</span>
                    </button>
                )}
            </div>
        )}

      </main>

      {/* Footer Navigation - Fixed to bottom of Flex Container (Visually Fixed) */}
      <div className="flex-none bg-slate-900 border-t border-slate-800 p-4 z-40">
        <div className={`mx-auto flex items-center justify-between ${step === 1 ? 'max-w-5xl' : 'max-w-3xl'}`}>
            {step > 1 && !appState.isGenerating ? (
                <button 
                    onClick={prevStep}
                    className="flex items-center px-4 py-2 text-slate-400 hover:text-white transition-colors"
                >
                    <ArrowLeft className="w-4 h-4 mr-2" />
                    Back
                </button>
            ) : (
                <div></div> // Spacer
            )}

            {step === 1 && (
                <button
                    onClick={nextStep}
                    disabled={!canProceedFromStep1}
                    className={`
                        flex items-center px-6 py-3 rounded-full font-semibold transition-all
                        ${!canProceedFromStep1
                            ? 'bg-slate-800 text-slate-600 cursor-not-allowed' 
                            : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-500/25'}
                    `}
                >
                    {appState.mode === 'solo' ? 'Select Narrator' : 'Cast Voices'}
                    <ArrowRight className="w-4 h-4 ml-2" />
                </button>
            )}

            {step === 2 && (
                <button
                    onClick={handleStartGeneration}
                    className="flex items-center px-8 py-3 rounded-full font-bold bg-white text-indigo-900 hover:bg-indigo-50 transition-all shadow-[0_0_20px_rgba(255,255,255,0.3)] hover:scale-105 active:scale-95"
                >
                    <Play className="w-4 h-4 mr-2 fill-current" />
                    Generate Episode
                </button>
            )}

            {step === 3 && appState.isGenerating && (
                <button
                    onClick={handleStop}
                    className="flex items-center px-6 py-3 rounded-full font-semibold bg-red-500/10 text-red-400 border border-red-500/50 hover:bg-red-500/20 transition-all"
                >
                    <StopCircle className="w-4 h-4 mr-2" />
                    Stop Production
                </button>
            )}
        </div>
      </div>
      
      {/* Global Styles for Scrollbar */}
      <style>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 6px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: rgba(30, 41, 59, 0.5);
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(71, 85, 105, 0.8);
          border-radius: 3px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
            background: rgba(100, 116, 139, 0.9);
        }
      `}</style>
    </div>
  );
}
