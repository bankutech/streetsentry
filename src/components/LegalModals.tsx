import React, { useEffect } from 'react';
import { ShieldCheck, FileText, X } from './icons';

interface LegalModalProps {
  isOpen: boolean;
  onClose: () => void;
  type: 'tos' | 'privacy';
}

export const LegalModal: React.FC<LegalModalProps> = ({ isOpen, onClose, type }) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/70"
    >
      <div className="w-full max-w-2xl bg-[#fcfbf8] border border-stone-400 p-6 sm:p-8 space-y-6 max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-stone-300 pb-4">
          <div className="flex items-center gap-2">
            {type === 'tos' ? (
              <FileText className="w-5 h-5 text-stone-800" />
            ) : (
              <ShieldCheck className="w-5 h-5 text-stone-800" />
            )}
            <h2 className="font-editorial text-xl sm:text-2xl font-bold text-stone-900">
              {type === 'tos'
                ? 'Municipal Infrastructure Terms of Service'
                : 'Citizen Data & Public Works Privacy Policy'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 border border-stone-300 hover:bg-stone-200 text-stone-700 transition-colors"
            aria-label="Close legal modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {type === 'tos' ? (
          <div className="space-y-4 text-xs sm:text-sm text-stone-700 font-sans leading-relaxed">
            <div className="p-3 bg-stone-100 border border-stone-300 font-mono text-xs text-stone-800">
              STREETSENTRY CIVIC PUBLIC PLATFORM · TERMS OF SERVICE (v2026.1)
              <div className="text-[10px] text-stone-500 mt-0.5">Effective Date: November 2026 · Indian Roads Congress Standards Compatible</div>
            </div>

            <section className="space-y-1.5">
              <h3 className="font-bold text-stone-900 text-sm">1. Purpose and Civic Scope</h3>
              <p>
                StreetSentry operates as an open-access municipal infrastructure intelligence and road maintenance triage platform.
                It integrates citizen distress reports, Road Damage Dataset (RDD2022) computer vision benchmarks, and density-based
                spatial clustering (DBSCAN) to assist public works engineers in prioritizing repair operations.
              </p>
            </section>

            <section className="space-y-1.5">
              <h3 className="font-bold text-stone-900 text-sm">2. Citizen Submissions and Image Licensing</h3>
              <p>
                By submitting photographs, distress classifications, and geographic coordinates through the Citizen Field Survey Desk,
                you grant the municipal department and research team an irrevocable, royalty-free, perpetual license to process,
                analyze, cluster, and publish these observations for public infrastructure maintenance and non-commercial academic research.
              </p>
            </section>

            <section className="space-y-1.5">
              <h3 className="font-bold text-stone-900 text-sm">3. Emergency Situations and Hazard Disclaimer</h3>
              <p>
                StreetSentry is an asynchronous triage tool. It is <strong>not</strong> an emergency response service. Immediate life-threatening
                structural collapses or severe accidents must be reported directly to municipal emergency dispatch hotlines.
              </p>
            </section>

            <section className="space-y-1.5">
              <h3 className="font-bold text-stone-900 text-sm">4. Priority Scores and Decision Transparency</h3>
              <p>
                All maintenance priority indices ($P \in [0, 100]$) are computed deterministically using documented multi-factor weights
                (severity grade, road arterial classification, citizen recurrence density, and weather risk multipliers). Scores are advisory
                and subject to verified engineering review.
              </p>
            </section>
          </div>
        ) : (
          <div className="space-y-4 text-xs sm:text-sm text-stone-700 font-sans leading-relaxed">
            <div className="p-3 bg-stone-100 border border-stone-300 font-mono text-xs text-stone-800">
              STREETSENTRY PRIVACY POLICY & GEOSPATIAL DATA GOVERNANCE (v2026.1)
              <div className="text-[10px] text-stone-500 mt-0.5">Data Controller: Municipal Road Maintenance Intelligence Division</div>
            </div>

            <section className="space-y-1.5">
              <h3 className="font-bold text-stone-900 text-sm">1. Citizen Anonymity by Design</h3>
              <p>
                StreetSentry does not require mandatory citizen account creation for road damage reporting. When you submit a defect observation,
                your report is filed with an anonymous public docket ID (e.g., <code>BBMP-2024-W103-019</code>).
              </p>
            </section>

            <section className="space-y-1.5">
              <h3 className="font-bold text-stone-900 text-sm">2. EXIF Scrubbing and Image Privacy</h3>
              <p>
                All road distress images uploaded to StreetSentry undergo client-side sanitization. Sensitive embedded EXIF tags (such as camera
                serial numbers, personal device metadata, and unneeded sensor telemetry) are stripped prior to storage. Faces and vehicle registration
                plates captured incidentally are flagged for blurring.
              </p>
            </section>

            <section className="space-y-1.5">
              <h3 className="font-bold text-stone-900 text-sm">3. GPS Coordinate Processing</h3>
              <p>
                Geographic coordinates are processed strictly for local tangent-plane meter projections ($\Delta x, \Delta y$) and DBSCAN density
                clustering. StreetSentry does not track real-time citizen device movement.
              </p>
            </section>

            <section className="space-y-1.5">
              <h3 className="font-bold text-stone-900 text-sm">4. Zero Commercial Monetization</h3>
              <p>
                StreetSentry does not serve advertisements, use tracking pixels, or sell public roadway infrastructure telemetry to commercial
                data brokers. All datasets are preserved for public safety and academic civil engineering research.
              </p>
            </section>
          </div>
        )}

        <div className="border-t border-stone-300 pt-4 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-xs font-mono font-bold bg-stone-900 text-stone-50 hover:bg-stone-800 transition-colors"
          >
            ACKNOWLEDGE &amp; CLOSE
          </button>
        </div>
      </div>
    </div>
  );
};
