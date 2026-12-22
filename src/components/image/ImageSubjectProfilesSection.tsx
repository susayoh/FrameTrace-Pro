import React from 'react';
import { Award, ChevronDown, Sparkles, UserCheck } from 'lucide-react';
import type { SubjectVisualAestheticProfile } from '../ReverseImageSearchPanel';

export interface ImageSubjectProfilesSectionProps {
  profiles: SubjectVisualAestheticProfile[];
  roomAndBackgroundDetails?: string;
  isExpanded: boolean;
  onToggleExpanded: () => void;
}

export const ImageSubjectProfilesSection: React.FC<ImageSubjectProfilesSectionProps> = ({
  profiles,
  roomAndBackgroundDetails,
  isExpanded,
  onToggleExpanded,
}) => {
  if (!Array.isArray(profiles) || profiles.length === 0) return null;

  return (
    <div
      data-testid="subject-visual-aesthetic-profile-section"
      className="p-3.5 sm:p-5 bg-[#171614] space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-[#E5A93C]" />
          <h4 className="text-xs sm:text-sm font-mono font-semibold text-[#ECEAE4] uppercase tracking-wider">
            Subject Visual &amp; Aesthetic Profile ({profiles.length})
          </h4>
        </div>
        <button
          type="button"
          data-testid="toggle-subject-profile-btn"
          aria-expanded={isExpanded}
          onClick={onToggleExpanded}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#141311] hover:bg-[#2C2A26] border border-[#312F2B] text-[11px] font-mono text-[#ECEAE4] cursor-pointer transition-colors"
        >
          <span>{isExpanded ? 'Hide Profile' : 'Show Profile'}</span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-[#E5A93C] transition-transform ${
              isExpanded ? 'rotate-180' : ''
            }`}
          />
        </button>
      </div>

      {isExpanded && (
        <div className={`grid grid-cols-1 ${profiles.length > 1 ? 'xl:grid-cols-2' : ''} gap-3.5`}>
          {profiles.map((subj, sIdx) => {
            const overallNum = Number(subj.aestheticScore || 8.6);
            const formattedScore = overallNum.toFixed(1);
            const stylingNum = Number(subj.stylingScore || overallNum);
            const lightingNum = Number(
              subj.lightingAndCompositionScore || Math.max(7.5, overallNum - 0.1)
            );
            const clarityNum = Number(
              subj.imageClarityScore || Math.max(7.2, overallNum - 0.2)
            );
            const genderAndArchetype = subj.aestheticArchetype
              ? `${subj.genderPresentation} · ${subj.aestheticArchetype}`
              : subj.genderPresentation;
            const attireDetail = subj.attireAndAccessories || subj.attireAndCosplayIdentity;
            const envDetail = subj.environmentAndProps || roomAndBackgroundDetails;

            const subScores = [
              { key: 'styling', label: 'Styling & Outfit Cohesion', score: stylingNum },
              { key: 'lighting', label: 'Lighting & Composition', score: lightingNum },
              { key: 'clarity', label: 'Image Clarity & Optics', score: clarityNum },
            ];

            return (
              <div
                key={`${subj.subjectLabel}_${sIdx}`}
                data-testid={`subject-profile-card-${sIdx}`}
                className="rounded-lg bg-[#141311] border border-[#383530] overflow-hidden shadow-lg"
              >
                <div className="px-4 py-2.5 bg-[#1D1C19] border-b border-[#312F2B] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 rounded-full bg-[#D97757]/15 border border-[#D97757]/40 flex items-center justify-center text-[11px] font-mono font-bold text-[#D97757] shrink-0">
                      #{sIdx + 1}
                    </span>
                    <div className="min-w-0">
                      <h5 className="text-sm font-serif-editorial font-semibold text-[#ECEAE4] truncate">
                        {subj.subjectLabel}
                      </h5>
                      {subj.aestheticArchetype && (
                        <p className="text-[11px] font-mono text-[#E5A93C] truncate">
                          {subj.aestheticArchetype}
                        </p>
                      )}
                    </div>
                  </div>

                  <div
                    data-testid={`subject-aesthetic-score-badge-${sIdx}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-gradient-to-r from-[#E5A93C]/20 via-[#D4A853]/25 to-[#E5A93C]/15 border border-[#E5A93C]/60 text-[#F4D078] text-xs font-mono font-semibold"
                  >
                    <Award className="w-3.5 h-3.5 text-[#E5A93C] shrink-0" />
                    <span>Aesthetic Rating: {formattedScore} / 10</span>
                  </div>
                </div>

                <div
                  data-testid={`subject-subscores-bar-${sIdx}`}
                  className="px-4 py-2.5 bg-[#181715] border-b border-[#2C2A26] grid grid-cols-1 sm:grid-cols-3 gap-2.5"
                >
                  {subScores.map((sub) => {
                    const pct = Math.max(10, Math.min(100, Math.round(sub.score * 10)));
                    return (
                      <div key={sub.key} className="space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-mono">
                          <span className="text-[#A6A29A] uppercase tracking-wider">
                            {sub.label}
                          </span>
                          <span className="text-[#F4D078] font-semibold">
                            {sub.score.toFixed(1)} / 10
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[#262421] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#D97757] to-[#E5A93C]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  <div className="p-2.5 rounded bg-[#1A1917] border border-[#2C2A26] space-y-1">
                    <span className="block text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]">
                      Estimated Age Range
                    </span>
                    <p className="text-xs font-semibold text-[#ECEAE4]">
                      {subj.estimatedAgeRange}
                    </p>
                  </div>

                  <div className="p-2.5 rounded bg-[#1A1917] border border-[#2C2A26] space-y-1">
                    <span className="block text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]">
                      Gender &amp; Aesthetic Archetype
                    </span>
                    <p className="text-xs font-semibold text-[#ECEAE4]">
                      {genderAndArchetype}
                    </p>
                  </div>

                  <div className="p-2.5 rounded bg-[#1A1917] border border-[#2C2A26] space-y-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="block text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]">
                        Height Estimate (ft/in &amp; cm)
                      </span>
                      {/partial[\s-]*frame|crop/i.test(subj.estimatedHeightAndBuild) && (
                        <span className="px-1.5 py-0.5 rounded bg-[#262421] border border-[#3A3731] text-[9px] font-mono text-[#E5A93C]">
                          Partial-Frame Crop
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-medium text-[#ECEAE4]">
                      {subj.estimatedHeightAndBuild}
                    </p>
                  </div>

                  <div className="p-2.5 rounded bg-[#1A1917] border border-[#2C2A26] space-y-1">
                    <span className="block text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]">
                      Weight &amp; Frame
                    </span>
                    <p className="text-xs font-medium text-[#ECEAE4]">
                      {subj.estimatedWeightAndFrame ||
                        'Approx. 115–130 lbs / 52–59 kg · Slender / Proportional Frame'}
                    </p>
                  </div>

                  <div className="p-2.5 rounded bg-[#1A1917] border border-[#2C2A26] space-y-1">
                    <span className="block text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]">
                      Complexion &amp; Heritage Traits
                    </span>
                    <p className="text-xs text-[#ECEAE4]/95 leading-relaxed">
                      {subj.complexionAndHeritageTraits}
                    </p>
                  </div>

                  <div className="p-2.5 rounded bg-[#1A1917] border border-[#2C2A26] space-y-1">
                    <span className="block text-[10px] font-mono uppercase tracking-wider text-[#D97757]">
                      Eye Color &amp; Shape
                    </span>
                    <p className="text-xs text-[#ECEAE4]/95 leading-relaxed">
                      {subj.eyeColorAndShape ||
                        'Almond / Proportional eye geometry · Natural iris tone'}
                    </p>
                  </div>

                  <div className="p-2.5 rounded bg-[#1A1917] border border-[#2C2A26] space-y-1 sm:col-span-2">
                    <span className="block text-[10px] font-mono uppercase tracking-wider text-[#D97757]">
                      Hair, Makeup, Piercings &amp; Facial Features
                    </span>
                    <p className="text-xs text-[#ECEAE4]/95 leading-relaxed">
                      {subj.hairAndFacialFeatures}
                    </p>
                  </div>

                  {subj.figureAndSilhouette && (
                    <div className="p-2.5 rounded bg-[#1A1917] border border-[#D97757]/35 space-y-1 sm:col-span-2 lg:col-span-1">
                      <span className="block text-[10px] font-mono uppercase tracking-wider text-[#F4D078]">
                        Figure &amp; Silhouette
                      </span>
                      <p className="text-xs text-[#ECEAE4]/95 leading-relaxed">
                        {subj.figureAndSilhouette}
                      </p>
                    </div>
                  )}

                  <div className="p-2.5 rounded bg-[#1A1917] border border-[#2C2A26] space-y-1 sm:col-span-2">
                    <span className="block text-[10px] font-mono uppercase tracking-wider text-[#E5A93C]">
                      Attire, Accessories, Footwear &amp; Phone / Case Breakdown
                    </span>
                    <p className="text-xs text-[#ECEAE4]/95 leading-relaxed">{attireDetail}</p>
                  </div>

                  {envDetail && (
                    <div className="p-2.5 rounded bg-[#1A1917] border border-[#2C2A26] space-y-1 sm:col-span-2 lg:col-span-1">
                      <span className="block text-[10px] font-mono uppercase tracking-wider text-[#A6A29A]">
                        Environment, Lighting &amp; Props
                      </span>
                      <p className="text-xs text-[#C7C4BC] leading-relaxed">{envDetail}</p>
                    </div>
                  )}
                </div>

                {subj.aestheticBreakdown && (
                  <div className="px-4 py-2.5 bg-[#191816] border-t border-[#2C2A26] flex items-start gap-2.5 text-xs text-[#ECEAE4]/90 leading-relaxed">
                    <Sparkles className="w-4 h-4 text-[#E5A93C] shrink-0 mt-0.5" />
                    <div>
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[#E5A93C] block mb-0.5">
                        Forensic &amp; Aesthetic Analysis
                      </span>
                      <p className="text-xs text-[#C7C4BC] leading-relaxed">
                        {subj.aestheticBreakdown}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
