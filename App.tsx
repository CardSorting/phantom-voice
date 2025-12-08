import React, { useState, useEffect, useRef } from 'react';
import { Radio, Sparkles, AlertCircle, StopCircle, ArrowRight, ArrowLeft, RefreshCw, Play, Loader2 } from 'lucide-react';
import ScriptEditor from './components/ScriptEditor';
import VoiceSelector from './components/VoiceSelector';
import AudioPlayer from './components/AudioPlayer';
import SegmentList from './components/SegmentList';
import WizardStepper from './components/WizardStepper';
import { VoiceName, PodcastState, PodcastSegment } from './types';
import { geminiService } from './services/geminiService';
import { decodeAudioData, audioBufferToWav, mergeBuffers, createBufferFromFloat32 } from './utils/audioUtils';
import { chunkText } from './utils/textUtils';
import * as storageUtils from './utils/storageUtils';

export default function App() {
  const [step, setStep] = useState(1);
  const [selectedVoice, setSelectedVoice] = useState<VoiceName>(VoiceName.Charon);
  const [isRestoring, setIsRestoring] = useState(true);
  const [appState, setAppState] = useState<PodcastState>({
    script: '',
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
  // Store chunks in a list instead of a single growing buffer to avoid O(N^2) memory copying
  const audioChunksRef = useRef<AudioBuffer[]>([]);

  const getAudioContext = () => {
    if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    return audioContextRef.current;
  };

  const scrollToTop = () => {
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
            script: meta.script, 
            segments: meta.segments,
            isGenerating: meta.segments.some(s => s.status === 'pending' || s.status === 'generating')
          }));
          setSelectedVoice(meta.voice);
          setStep(meta.step);

          // If there are segments, try to restore their audio chunks
          if (meta.segments.length > 0) {
             const ctx = getAudioContext();
             // We need to rebuild audioChunksRef in the correct order based on segment ID
             const chunks: AudioBuffer[] = [];
             
             // Sort to ensure order (though array should be ordered)
             const sortedSegments = [...meta.segments].sort((a,b) => a.id - b.id);
             let allAudioFound = true;

             for (const seg of sortedSegments) {
               if (seg.status === 'completed') {
                 const pcmData = await storageUtils.loadAudioChunk(seg.id);
                 if (pcmData) {
                   const buffer = createBufferFromFloat32(pcmData, ctx);
                   chunks.push(buffer);
                 } else {
                   // Missing audio data for a completed segment?
                   // This shouldn't happen, but if it does, we can't easily recover without regenerating.
                   // For now, we just skip it or mark it error?
                   // Let's assume best effort.
                   allAudioFound = false;
                 }
               } else {
                   allAudioFound = false;
               }
             }
             
             // Populate ref
             audioChunksRef.current = chunks;

             // If everything was completed, re-finalize to show the player
             if (allAudioFound && meta.segments.every(s => s.status === 'completed')) {
                 // Trigger finalize logic, but we need to do it after state is set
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

  // 2. Auto-save meta when key state changes (debounced for script)
  useEffect(() => {
    if (isRestoring) return;

    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);

    saveTimeoutRef.current = setTimeout(() => {
        storageUtils.saveProjectMeta({
            script: appState.script,
            voice: selectedVoice,
            step: step,
            segments: appState.segments
        });
    }, 1000);

  }, [appState.script, appState.segments, selectedVoice, step, isRestoring]);


  // Effect to process the segment queue
  useEffect(() => {
    const processQueue = async () => {
      if (processingRef.current || !appState.isGenerating) return;

      const nextSegmentIndex = appState.segments.findIndex(s => s.status === 'pending');
      
      // All done? Finalize
      if (nextSegmentIndex === -1) {
        if (appState.segments.length > 0 && appState.segments.every(s => s.status === 'completed')) {
             await finalizeAudio();
        }
        setAppState(prev => ({ ...prev, isGenerating: false }));
        return;
      }

      processingRef.current = true;
      const segment = appState.segments[nextSegmentIndex];

      // Mark as generating
      setAppState(prev => ({
        ...prev,
        segments: prev.segments.map((s, idx) => idx === nextSegmentIndex ? { ...s, status: 'generating' } : s)
      }));

      try {
        // 1. Generate audio with selected voice
        const base64Audio = await geminiService.generateSpeech(segment.text, selectedVoice);
        
        // 2. Decode to AudioBuffer using shared Context
        const ctx = getAudioContext();
        const newSegmentBuffer = await decodeAudioData(base64Audio, ctx);
        
        // 3. Store in chunks list (O(1) operation, very cheap)
        audioChunksRef.current.push(newSegmentBuffer);
        
        // 4. Save to IndexedDB immediately
        await storageUtils.saveAudioChunk(segment.id, newSegmentBuffer.getChannelData(0));

        // 5. Mark as completed
        setAppState(prev => ({
          ...prev,
          segments: prev.segments.map((s, idx) => idx === nextSegmentIndex ? { ...s, status: 'completed' } : s)
        }));

      } catch (err: any) {
        console.error(`Error processing segment ${segment.id}:`, err);
        setAppState(prev => ({
          ...prev,
          segments: prev.segments.map((s, idx) => idx === nextSegmentIndex ? { ...s, status: 'error' } : s),
          error: `Failed to generate Part ${segment.id}. Stopping.`
        }));
        // Stop processing on error
        setAppState(prev => ({ ...prev, isGenerating: false }));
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
        // Merge all chunks at once (O(N) operation)
        const ctx = getAudioContext();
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
    if (!appState.script.trim()) {
      setAppState(prev => ({ ...prev, error: "Please write a script first." }));
      return;
    }

    // Only start if we don't have existing generated segments (unless resetting)
    // If user is coming back to step 2 after generating, we might want to warn or reset.
    // For now, assume if segments exist and are completed, we are just re-viewing.
    // If they click generate again, we reset segments.
    
    // Clear old audio
    audioChunksRef.current = [];
    if (appState.combinedAudioUrl) {
      URL.revokeObjectURL(appState.combinedAudioUrl);
    }

    // Chunk the text
    const textChunks = chunkText(appState.script);
    
    const newSegments: PodcastSegment[] = textChunks.map((text, index) => ({
      id: index + 1,
      text,
      status: 'pending'
    }));

    setAppState(prev => ({
      ...prev,
      isGenerating: true,
      error: null,
      combinedAudioUrl: null,
      combinedAudioBlob: null,
      segments: newSegments
    }));
    
    // Move to next step
    setStep(3);
    scrollToTop();
  };

  const handleStop = () => {
    setAppState(prev => ({ ...prev, isGenerating: false }));
    processingRef.current = false;
  };

  const handleReset = async () => {
      // Clean up audio
      audioChunksRef.current = [];
      if (appState.combinedAudioUrl) {
        URL.revokeObjectURL(appState.combinedAudioUrl);
      }
      
      await storageUtils.clearProject();

      setAppState(prev => ({
          ...prev, 
          script: '',
          combinedAudioUrl: null, 
          combinedAudioBlob: null,
          segments: [],
          error: null
        }));
      setStep(1);
      scrollToTop();
  };
  
  const nextStep = () => {
      if (step === 1 && !appState.script.trim()) return;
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

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col font-sans selection:bg-indigo-500/30">
      <div ref={topRef} />
      
      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur-md sticky top-0 z-50">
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

      {/* Main Content */}
      <main className="flex-1 max-w-3xl mx-auto w-full p-4 sm:p-6 pb-24">
        
        {/* Wizard Stepper */}
        <div className="mt-4 mb-8">
            <WizardStepper currentStep={step} steps={['Script', 'Voice', 'Produce']} />
        </div>

        {/* Step 1: Script Editor */}
        {step === 1 && (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 flex flex-col h-[60vh] sm:h-[500px]">
                <ScriptEditor
                    value={appState.script}
                    onChange={(text) => setAppState(prev => ({ ...prev, script: text }))}
                    disabled={appState.isGenerating}
                />
            </div>
        )}

        {/* Step 2: Voice Selector */}
        {step === 2 && (
            <VoiceSelector
                selectedVoice={selectedVoice}
                onSelectVoice={setSelectedVoice}
                disabled={appState.isGenerating}
            />
        )}

        {/* Step 3: Production */}
        {step === 3 && (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-6">
                
                {/* Result Player */}
                {appState.combinedAudioUrl && (
                    <div className="bg-slate-800/80 backdrop-blur rounded-2xl border border-indigo-500/30 p-1 shadow-2xl">
                         <div className="bg-slate-900/50 rounded-xl p-6">
                            <div className="flex items-center justify-center mb-6">
                                <div className="w-16 h-16 rounded-full bg-indigo-500/20 flex items-center justify-center animate-pulse">
                                    <Sparkles className="w-8 h-8 text-indigo-400" />
                                </div>
                            </div>
                            <h2 className="text-center text-xl font-bold text-white mb-2">Episode Ready!</h2>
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
                            <h3 className="text-sm font-semibold text-red-200">Production Error</h3>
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

      {/* Bottom Navigation Bar */}
      <div className="fixed bottom-0 left-0 right-0 bg-slate-900 border-t border-slate-800 p-4 z-40">
        <div className="max-w-3xl mx-auto flex items-center justify-between">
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
                    disabled={!appState.script.trim()}
                    className={`
                        flex items-center px-6 py-3 rounded-full font-semibold transition-all
                        ${!appState.script.trim() 
                            ? 'bg-slate-800 text-slate-600 cursor-not-allowed' 
                            : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-500/25'}
                    `}
                >
                    Select Voice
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
    </div>
  );
}