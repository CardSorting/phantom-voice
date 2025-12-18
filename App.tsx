
import React, { useState, useEffect, useRef } from 'react';
import { Radio, Sparkles, AlertCircle, StopCircle, ArrowRight, ArrowLeft, RefreshCw, Play, Loader2, Mic2, Users, Trash2, Clock } from 'lucide-react';
import ScriptEditor from './components/ScriptEditor';
import DuoScriptEditor from './components/DuoScriptEditor';
import VoiceSelector from './components/VoiceSelector';
import AudioPlayer from './components/AudioPlayer';
import SegmentList from './components/SegmentList';
import WizardStepper from './components/WizardStepper';
import { VoiceName, PodcastState, PodcastSegment, DialogueTurn } from './types';
import { geminiService } from './services/geminiService';
import { decodeAudioData, audioBufferToWav, mergeBuffers, createBufferFromFloat32 } from './utils/audioUtils';
import { chunkText, batchDialogue } from './utils/textUtils';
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
      speakerA: VoiceName.Puck,
      speakerB: VoiceName.Kore,
    },
    isGenerating: false,
    segments: [],
    combinedAudioUrl: null,
    combinedAudioBlob: null,
    error: null,
  });

  const topRef = useRef<HTMLDivElement>(null);
  const saveTimeoutRef = useRef<any>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  
  // Use a fixed-size array to store buffers to guarantee order even if they finish out of sequence
  const audioChunksRef = useRef<(AudioBuffer | null)[]>([]);
  const lastStartTimeRef = useRef<number>(0);
  const queueActiveRef = useRef<boolean>(false);

  // Refs for synchronous state access in the worker loop
  const segmentsRef = useRef<PodcastSegment[]>([]);
  const isGeneratingRef = useRef<boolean>(false);

  // Sync refs with state
  useEffect(() => {
    segmentsRef.current = appState.segments;
    isGeneratingRef.current = appState.isGenerating;
  }, [appState.segments, appState.isGenerating]);

  const getAudioContext = () => {
    if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    return audioContextRef.current;
  };

  const scrollToTop = () => {
    topRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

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

          if (meta.segments.length > 0) {
             const ctx = getAudioContext();
             const chunks: (AudioBuffer | null)[] = new Array(meta.segments.length).fill(null);
             let allAudioFound = true;

             for (let i = 0; i < meta.segments.length; i++) {
               const seg = meta.segments[i];
               if (seg.status === 'completed') {
                 const pcmData = await storageUtils.loadAudioChunk(seg.id);
                 if (pcmData) {
                   chunks[i] = createBufferFromFloat32(pcmData, ctx);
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
    return () => { audioContextRef.current?.close(); };
  }, []);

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

  /**
   * Parallel Pipelined Worker
   * Respects 10 RPM (6.3s spacing) but starts next request before current one finishes.
   */
  useEffect(() => {
    // Only start if not already active and we should be generating
    if (!appState.isGenerating || isRestoring || queueActiveRef.current) return;

    const runQueue = async () => {
        queueActiveRef.current = true;
        
        while (isGeneratingRef.current) {
            // Read directly from Ref to get the absolute latest state
            const currentSegments = segmentsRef.current;
            const targetIndex = currentSegments.findIndex(s => s.status === 'pending');

            if (targetIndex === -1) {
                // Check if any are still generating
                const generatingCount = currentSegments.filter(s => s.status === 'generating').length;

                if (generatingCount === 0) {
                    // Double check completion
                    const allDone = currentSegments.every(s => s.status === 'completed');
                    if (allDone) {
                         // Ensure we have audio for all
                         const hasAudio = audioChunksRef.current.every((c, i) => c !== null || currentSegments[i].status !== 'completed');
                         if (hasAudio) await finalizeAudio();
                    }
                    
                    setAppState(prev => ({ ...prev, isGenerating: false }));
                    break;
                }
                
                // Wait a bit and check again for finished tasks
                await new Promise(r => setTimeout(r, 1000));
                continue;
            }

            // Rate limit check: Space out STARTS of requests
            const now = Date.now();
            const timeSinceLastStart = now - lastStartTimeRef.current;
            const minGap = 6300; 
            if (timeSinceLastStart < minGap) {
                await new Promise(r => setTimeout(r, minGap - timeSinceLastStart));
            }

            // Re-check state after wait in case user stopped
            if (!isGeneratingRef.current) break;

            lastStartTimeRef.current = Date.now();
            const segmentIndex = targetIndex;
            
            // Fire and forget the worker for THIS specific segment
            processSegment(segmentIndex);
        }
        
        queueActiveRef.current = false;
    };

    const processSegment = async (index: number) => {
        // Grab data from ref to ensure we have the right segment
        // (Though index should be stable)
        const segment = segmentsRef.current[index];
        if (!segment) return;

        const segmentId = segment.id;
        const segmentText = segment.text;
        
        // Optimistically update status to prevent double-processing
        setAppState(prev => ({
            ...prev,
            segments: prev.segments.map((s, i) => i === index ? { ...s, status: 'generating' } : s)
        }));

        try {
            let base64Audio: string;
            if (appState.mode === 'solo') {
                base64Audio = await geminiService.generateSpeech(segmentText, selectedVoice);
            } else {
                const turns: DialogueTurn[] = JSON.parse(segmentText);
                base64Audio = await geminiService.generateMultiSpeakerSpeech(
                    turns, 
                    appState.voiceAssignments.speakerA, 
                    appState.voiceAssignments.speakerB
                );
            }

            const ctx = getAudioContext();
            const buffer = await decodeAudioData(base64Audio, ctx);
            
            // Store at correct index to maintain order
            audioChunksRef.current[index] = buffer;
            await storageUtils.saveAudioChunk(segmentId, buffer.getChannelData(0));

            setAppState(prev => ({
                ...prev,
                segments: prev.segments.map((s, i) => i === index ? { ...s, status: 'completed' } : s)
            }));

        } catch (err: any) {
            console.error(`Segment ${segmentId} failed:`, err);
            setAppState(prev => ({
                ...prev,
                segments: prev.segments.map((s, i) => i === index ? { ...s, status: 'error' } : s),
                error: `Production error at Batch ${segmentId}. ${err.message || 'Check connection.'}`,
                isGenerating: false
            }));
        }
    };

    runQueue();
  }, [appState.isGenerating]);

  const finalizeAudio = async () => {
    try {
        const ctx = getAudioContext();
        // Filter out any potential nulls (shouldn't be any if all segments completed)
        const validBuffers = audioChunksRef.current.filter((b): b is AudioBuffer => b !== null);
        
        if (validBuffers.length > 0) {
            const masterBuffer = mergeBuffers(validBuffers, ctx);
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
        console.error("Assembly error:", e);
        setAppState(prev => ({ ...prev, error: "Assembly failed. Reload and try again." }));
    }
  };

  const handleStartGeneration = () => {
    const isSolo = appState.mode === 'solo';
    const hasContent = isSolo ? appState.script.trim() : appState.duoScript.length > 0;

    if (!hasContent) {
      setAppState(prev => ({ ...prev, error: "Please write a script first." }));
      return;
    }

    lastStartTimeRef.current = 0;
    if (appState.combinedAudioUrl) URL.revokeObjectURL(appState.combinedAudioUrl);

    let newSegments: PodcastSegment[] = [];

    if (isSolo) {
        const textChunks = chunkText(appState.script, 30000);
        newSegments = textChunks.map((text, index) => ({
            id: index + 1,
            text,
            status: 'pending'
        }));
    } else {
        const batches = batchDialogue(appState.duoScript, 60, 30000);
        newSegments = batches.map((batch, index) => ({
            id: index + 1,
            text: JSON.stringify(batch),
            status: 'pending'
        }));
    }

    audioChunksRef.current = new Array(newSegments.length).fill(null);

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
    queueActiveRef.current = false;
  };

  const handleReset = async () => {
      audioChunksRef.current = [];
      if (appState.combinedAudioUrl) URL.revokeObjectURL(appState.combinedAudioUrl);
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

  const handleClearScript = () => setShowClearConfirm(true);
  const confirmClearScript = () => {
    if (appState.mode === 'solo') setAppState(prev => ({ ...prev, script: '' }));
    else setAppState(prev => ({ ...prev, duoScript: [] }));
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
                  <p className="text-slate-400 font-medium">Restoring Session...</p>
              </div>
          </div>
      )
  }

  const canProceedFromStep1 = appState.mode === 'solo' ? !!appState.script.trim() : appState.duoScript.length > 0;
  const totalCompleted = appState.segments.filter(s => s.status === 'completed').length;
  const totalBatches = appState.segments.length;
  // Calculate remaining based on batches left * 6.3s, minus elapsed time since last start? 
  // Simplified estimate is fine.
  const estRemainingSeconds = appState.isGenerating ? (totalBatches - totalCompleted) * 6.3 : 0;

  return (
    <div className="h-screen supports-[height:100dvh]:h-[100dvh] bg-slate-900 text-slate-100 flex flex-col font-sans selection:bg-indigo-500/30 overflow-hidden relative">
      <div ref={topRef} />
      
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
                    <button onClick={() => setShowClearConfirm(false)} className="flex-1 py-2.5 rounded-lg border border-slate-600 text-slate-300 font-medium hover:bg-slate-700 transition-colors">Cancel</button>
                    <button onClick={confirmClearScript} className="flex-1 py-2.5 rounded-lg bg-red-600 text-white font-bold hover:bg-red-500 transition-colors shadow-lg shadow-red-900/20">Yes, Clear</button>
                </div>
            </div>
        </div>
      )}

      <header className="flex-none border-b border-slate-800 bg-slate-900/80 backdrop-blur-md z-50">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3 cursor-pointer" onClick={() => {if(!appState.isGenerating) setStep(1)}}>
            <div className="w-8 h-8 sm:w-10 sm:h-10 bg-indigo-600 rounded-lg flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <Radio className="w-5 h-5 sm:w-6 h-6 text-white" />
            </div>
            <div><h1 className="text-lg sm:text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-white to-slate-400">GeminiCast</h1></div>
          </div>
          <div className="flex items-center space-x-4">
             {appState.isGenerating && (
                <div className="px-3 py-1 bg-indigo-500/10 rounded-full border border-indigo-500/20 flex items-center space-x-2 animate-pulse">
                     <div className="w-1.5 h-1.5 rounded-full bg-indigo-500"></div>
                     <span className="text-xs font-medium text-indigo-300 uppercase tracking-widest">Live Production</span>
                </div>
             )}
          </div>
        </div>
      </header>

      <main className={`flex-1 flex flex-col min-h-0 w-full mx-auto p-4 sm:p-6 ${step === 1 ? 'max-w-5xl' : 'max-w-3xl'}`}>
        <div className="flex-none mt-2 mb-6">
            <WizardStepper currentStep={step} steps={['Script', 'Cast', 'Produce']} />
        </div>

        {step === 1 && (
            <div className="flex-1 flex flex-col min-h-0 animate-in fade-in slide-in-from-bottom-4 duration-500 gap-4">
                <div className="flex-none flex rounded-xl bg-slate-800 p-1 border border-slate-700 w-full sm:w-fit mx-auto sm:mx-0">
                    <button onClick={() => setAppState(prev => ({ ...prev, mode: 'solo' }))} className={`flex items-center justify-center flex-1 sm:flex-initial px-6 py-2.5 rounded-lg text-sm font-semibold transition-all ${appState.mode === 'solo' ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/20' : 'text-slate-400 hover:text-white hover:bg-slate-700/50'}`}>
                        <Mic2 className="w-4 h-4 mr-2" /> Single Narrator
                    </button>
                    <button onClick={() => setAppState(prev => ({ ...prev, mode: 'duo' }))} className={`flex items-center justify-center flex-1 sm:flex-initial px-6 py-2.5 rounded-lg text-sm font-semibold transition-all ${appState.mode === 'duo' ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/20' : 'text-slate-400 hover:text-white hover:bg-slate-700/50'}`}>
                        <Users className="w-4 h-4 mr-2" /> Character Duo
                    </button>
                </div>

                <div className="flex-1 min-h-[300px] flex flex-col">
                  {appState.mode === 'solo' ? (
                        <ScriptEditor value={appState.script} onChange={(text) => setAppState(prev => ({ ...prev, script: text }))} onClear={handleClearScript} disabled={appState.isGenerating} />
                  ) : (
                      <DuoScriptEditor turns={appState.duoScript} onChange={(turns) => setAppState(prev => ({ ...prev, duoScript: turns }))} onClear={handleClearScript} disabled={appState.isGenerating} />
                  )}
                </div>
            </div>
        )}

        {step === 2 && (
            <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 pb-4">
              <VoiceSelector mode={appState.mode} selectedVoice={selectedVoice} voiceAssignments={appState.voiceAssignments} onSelectVoice={setSelectedVoice} onAssignVoice={(speaker, voice) => 
                      setAppState(prev => ({ ...prev, voiceAssignments: { ...prev.voiceAssignments, [speaker === 'A' ? 'speakerA' : 'speakerB']: voice } }))
                  } disabled={appState.isGenerating} />
            </div>
        )}

        {step === 3 && (
            <div className="flex-1 animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-6 overflow-y-auto custom-scrollbar pr-2 pb-4">
                {appState.isGenerating && (
                    <div className="bg-slate-800/50 border border-indigo-500/20 rounded-xl p-4 flex items-center justify-between">
                         <div className="flex items-center space-x-3">
                            <div className="w-10 h-10 rounded-full bg-indigo-500/10 flex items-center justify-center">
                                <Clock className="w-5 h-5 text-indigo-400 animate-pulse" />
                            </div>
                            <div>
                                <p className="text-xs text-slate-400 font-medium">Estimated Completion</p>
                                <p className="text-sm font-bold text-white">~{Math.ceil(estRemainingSeconds)}s remaining</p>
                            </div>
                         </div>
                         <div className="text-right">
                             <p className="text-[10px] text-indigo-400 font-bold uppercase tracking-widest">Pipelined throughput</p>
                             <p className="text-xs text-slate-500">10 Requests / Minute</p>
                         </div>
                    </div>
                )}

                {appState.combinedAudioUrl && (
                    <div className="bg-slate-800/80 backdrop-blur rounded-2xl border border-indigo-500/30 p-1 shadow-2xl">
                         <div className="bg-slate-900/50 rounded-xl p-6">
                            <div className="flex items-center justify-center mb-6">
                                <div className="w-16 h-16 rounded-full bg-indigo-500/20 flex items-center justify-center animate-bounce">
                                    <Sparkles className="w-8 h-8 text-indigo-400" />
                                </div>
                            </div>
                            <h2 className="text-center text-xl font-bold text-white mb-2">Podcast Finalized</h2>
                            <p className="text-center text-slate-400 text-sm mb-6">Ultra-fast high-density production complete.</p>
                            <AudioPlayer audioUrl={appState.combinedAudioUrl} onReset={() => {}} />
                         </div>
                    </div>
                )}
                
                {appState.error && (
                    <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-4 flex items-start space-x-3">
                        <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                        <div><h3 className="text-sm font-semibold text-red-200">Production Error</h3><p className="text-sm text-red-300/80 mt-1">{appState.error}</p></div>
                    </div>
                )}
                
                <SegmentList segments={appState.segments} />
                
                {!appState.isGenerating && (
                    <button onClick={handleReset} className="w-full py-3 rounded-xl border border-slate-700 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors flex items-center justify-center space-x-2">
                        <RefreshCw className="w-4 h-4" /><span>Start New Episode</span>
                    </button>
                )}
            </div>
        )}
      </main>

      <div className="flex-none bg-slate-900 border-t border-slate-800 p-4 z-40">
        <div className={`mx-auto flex items-center justify-between ${step === 1 ? 'max-w-5xl' : 'max-w-3xl'}`}>
            {step > 1 && !appState.isGenerating ? (<button onClick={prevStep} className="flex items-center px-4 py-2 text-slate-400 hover:text-white transition-colors"><ArrowLeft className="w-4 h-4 mr-2" />Back</button>) : (<div></div>)}
            {step === 1 && (<button onClick={nextStep} disabled={!canProceedFromStep1} className={`flex items-center px-6 py-3 rounded-full font-semibold transition-all ${!canProceedFromStep1 ? 'bg-slate-800 text-slate-600 cursor-not-allowed' : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-500/25'}`}>Select Narrator <ArrowRight className="w-4 h-4 ml-2" /></button>)}
            {step === 2 && (<button onClick={handleStartGeneration} className="flex items-center px-8 py-3 rounded-full font-bold bg-white text-indigo-900 hover:bg-indigo-50 transition-all shadow-[0_0_20px_rgba(255,255,255,0.3)] hover:scale-105 active:scale-95"><Play className="w-4 h-4 mr-2 fill-current" />Generate Episode</button>)}
            {step === 3 && appState.isGenerating && (<button onClick={handleStop} className="flex items-center px-6 py-3 rounded-full font-semibold bg-red-500/10 text-red-400 border border-red-500/50 hover:bg-red-500/20 transition-all"><StopCircle className="w-4 h-4 mr-2" />Stop Production</button>)}
        </div>
      </div>
      
      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 6px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: rgba(30, 41, 59, 0.5); }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(71, 85, 105, 0.8); border-radius: 3px; }
      `}</style>
    </div>
  );
}
