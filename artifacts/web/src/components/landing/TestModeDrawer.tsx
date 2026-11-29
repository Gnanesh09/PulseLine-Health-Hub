"use client";

import { useState } from "react";

export default function TestModeDrawer() {
  const [isOpen, setIsOpen] = useState(true);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 backdrop-blur-xs transition-opacity">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="test-mode-title"
        className="w-full max-w-2xl rounded-t-3xl bg-white border-t border-slate-200 px-6 pt-4 pb-8 sm:px-10 sm:pb-10 shadow-2xl animate-in slide-in-from-bottom duration-300"
      >
        {/* Top Drawer Handle */}
        <div className="mx-auto mb-6 h-1.5 w-12 rounded-full bg-slate-200" />

        <div className="flex items-center gap-2.5 mb-3">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-amber-700">
            <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
            Test Mode
          </span>
          <span className="text-xs font-medium text-slate-400">
            Restricted Preview
          </span>
        </div>

        <h2
          id="test-mode-title"
          className=" text-2xl sm:text-3xl font-medium text-slate-900 mb-3"
        >
          Admin permission is required to access this site
        </h2>

        <p className="text-sm sm:text-base text-slate-600 leading-relaxed mb-7">
          This platform is currently running in <strong>Test Mode</strong> for
          early clinical and partner evaluation. Public self-registration is
          paused — please submit an access request with your name and email so
          an administrator can verify and approve your account before you sign
          in.
        </p>

        <button
          type="button"
          onClick={() => setIsOpen(false)}
          className="font-righteous tracking-wide w-full sm:w-auto px-8 py-3.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-sm sm:text-base transition-colors cursor-pointer"
        >
          Okay, I understand
        </button>
      </div>
    </div>
  );
}
