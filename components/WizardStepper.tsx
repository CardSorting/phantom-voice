import React from 'react';
import { FileText, Mic2, Radio, Check } from 'lucide-react';

interface WizardStepperProps {
  currentStep: number;
  steps: string[];
}

const WizardStepper: React.FC<WizardStepperProps> = ({ currentStep, steps }) => {
  const icons = [FileText, Mic2, Radio];

  return (
    <div className="w-full max-w-3xl mx-auto px-4 mb-8">
      <div className="relative flex items-center justify-between">
        {/* Connecting Lines */}
        <div className="absolute top-1/2 left-0 w-full h-0.5 bg-slate-800 -z-10 transform -translate-y-1/2 rounded"></div>
        <div 
            className="absolute top-1/2 left-0 h-0.5 bg-indigo-600 -z-10 transform -translate-y-1/2 rounded transition-all duration-500 ease-in-out"
            style={{ width: `${((currentStep - 1) / (steps.length - 1)) * 100}%` }}
        ></div>

        {/* Steps */}
        {steps.map((step, index) => {
          const stepNum = index + 1;
          const isActive = stepNum === currentStep;
          const isCompleted = stepNum < currentStep;
          const Icon = icons[index] || FileText;

          return (
            <div key={index} className="flex flex-col items-center group">
              <div 
                className={`
                  w-10 h-10 rounded-full flex items-center justify-center border-2 transition-all duration-300
                  ${isActive 
                    ? 'bg-indigo-600 border-indigo-600 text-white scale-110 shadow-[0_0_15px_rgba(99,102,241,0.5)]' 
                    : isCompleted 
                      ? 'bg-slate-900 border-indigo-600 text-indigo-500' 
                      : 'bg-slate-900 border-slate-700 text-slate-500'}
                `}
              >
                {isCompleted ? <Check className="w-5 h-5" /> : <Icon className="w-5 h-5" />}
              </div>
              <span 
                className={`
                  absolute -bottom-8 text-xs font-medium tracking-wide uppercase transition-colors duration-300
                  ${isActive ? 'text-indigo-400' : isCompleted ? 'text-slate-400' : 'text-slate-600'}
                `}
              >
                {step}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default WizardStepper;