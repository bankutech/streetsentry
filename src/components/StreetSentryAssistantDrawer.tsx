import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Globe, MessageSquare, Send, Trash2, X } from './icons';
import { useStreetSentry } from '../context/StreetSentryContext';

type Persona = 'analyst' | 'crew' | 'scientist';
type ModelMode = 'standard' | 'fast';

interface ChatCitation {
  title: string;
  uri: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  modelUsed?: string;
  citations?: ChatCitation[];
  searchQueries?: string[];
  timestamp: string;
}

const PERSONA_OPTIONS: Array<{ id: Persona; label: string; description: string }> = [
  {
    id: 'analyst',
    label: 'Infrastructure Analyst',
    description: 'Maintenance triage, priority index & municipal advisories',
  },
  {
    id: 'crew',
    label: 'Repair Crew Lead',
    description: 'Asphalt remediation specs, saw-cut patching & safety',
  },
  {
    id: 'scientist',
    label: 'RDD2022 Data Scientist',
    description: 'DBSCAN metric radius, NumPy/Pandas checks & model metrics',
  },
];

const STARTER_PROMPTS = [
  'Which corridor in our active queue needs repair first and why?',
  'Latest ASTM / IRC hot-mix vs cold-mix pothole repair guidance for wet weather',
  'Explain how metric-projected DBSCAN epsilon affects our current hotspot count',
];

export const StreetSentryAssistantDrawer: React.FC<{
  hideLauncher?: boolean;
}> = ({ hideLauncher = false }) => {
  const { incidents, dbscanResult, priorityConfig } = useStreetSentry();

  const [open, setOpen] = useState(false);
  const [persona, setPersona] = useState<Persona>('analyst');
  const [modelMode, setModelMode] = useState<ModelMode>('standard');
  const [enableSearchGrounding, setEnableSearchGrounding] = useState<boolean>(true);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quotaFallbackPrompt, setQuotaFallbackPrompt] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      text: 'Hello. I am the StreetSentry Engineering Assistant. Ask about active road damage priorities, DBSCAN hotspot clusters, RDD2022 remediation procedures, or live municipal road repair standards.',
      timestamp: new Date().toISOString(),
    },
  ]);

  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open, sending]);

  const telemetryContext = useMemo(() => {
    const verifiedCount = incidents.filter((i) => i.verificationStatus === 'verified').length;
    const meanPriority =
      incidents.length > 0
        ? Number((incidents.reduce((s, i) => s + i.priorityScore, 0) / incidents.length).toFixed(1))
        : 0;
    const topRoads = [...incidents]
      .sort((a, b) => b.priorityScore - a.priorityScore)
      .slice(0, 5)
      .map((i) => ({
        roadName: i.roadName,
        ward: i.ward,
        damageClass: i.damageClass,
        severity: i.severity,
        priorityScore: Number(i.priorityScore.toFixed(1)),
      }));

    return {
      totalIncidents: incidents.length,
      verifiedCount,
      clusterCount: dbscanResult.clusterCount,
      epsMeters: priorityConfig.dbscanEpsMeters,
      meanPriority,
      topRoads,
    };
  }, [incidents, dbscanResult.clusterCount, priorityConfig.dbscanEpsMeters]);

  const sendMessage = async (textOverride?: string, forceSearch?: boolean) => {
    const text = (textOverride ?? input).trim();
    if (!text || sending) return;

    const effectiveSearch = forceSearch ?? enableSearchGrounding;
    setError(null);
    setQuotaFallbackPrompt(null);

    const lastMsg = messages[messages.length - 1];
    const shouldAppendUser = !(textOverride && lastMsg?.role === 'user' && lastMsg.text === text);
    const nextMessages = shouldAppendUser
      ? [
          ...messages,
          {
            id: `u_${Date.now()}`,
            role: 'user' as const,
            text,
            timestamp: new Date().toISOString(),
          },
        ]
      : messages;

    if (shouldAppendUser) {
      setMessages(nextMessages);
    }
    if (!textOverride) setInput('');
    setSending(true);

    try {
      const apiMessages = nextMessages
        .filter((m) => m.id !== 'welcome')
        .map((m) => ({ role: m.role, text: m.text }));

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: apiMessages,
          persona,
          modelMode,
          enableSearchGrounding: effectiveSearch,
          telemetryContext,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 429 && effectiveSearch) {
          setQuotaFallbackPrompt(text);
        }
        throw new Error(data.error || 'Unable to get assistant reply.');
      }

      const modelMsg: ChatMessage = {
        id: `m_${Date.now()}`,
        role: 'model',
        text: data.reply,
        modelUsed: data.modelUsed,
        citations: Array.isArray(data.citations) ? data.citations : [],
        searchQueries: Array.isArray(data.searchQueries) ? data.searchQueries : [],
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, modelMsg]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Assistant request failed.');
    } finally {
      setSending(false);
    }
  };

  const resetThread = () => {
    setError(null);
    setMessages([
      {
        id: 'welcome',
        role: 'model',
        text: 'Conversation cleared. Ready for your next question on road damage prioritization, DBSCAN clustering, or live repair standards.',
        timestamp: new Date().toISOString(),
      },
    ]);
  };

  return (
    <>
      {!open && !hideLauncher && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2.5 px-4 py-2.5 text-xs font-semibold bg-[#1e293b] text-white whitespace-nowrap rounded-sm border border-[#0f172a] hover:bg-[#0f172a] transition-colors"
          aria-label="Open StreetSentry Engineering Chatbot"
        >
          <span className="w-2 h-2 bg-emerald-400" />
          <MessageSquare className="w-4 h-4 text-emerald-300" />
          <span className="font-editorial italic tracking-wide text-stone-100 text-[13px]">
            Civic Decision Assistant
          </span>
        </button>
      )}

      {open && (
        <aside
          className="fixed bottom-4 right-4 z-50 w-[min(440px,calc(100vw-2rem))] h-[min(640px,calc(100vh-2rem))] bg-[#fcfbf8] border border-stone-400 rounded-sm flex flex-col overflow-hidden"
          role="dialog"
          aria-label="StreetSentry Engineering Chatbot"
        >
          {/* Header */}
          <div className="px-4 py-3 bg-[#f7f3ea] border-b border-[#e5dec0] flex items-center justify-between gap-3">
            <div>
              <div className="canva-stamp border-stone-400 text-stone-700 bg-white text-[9px] py-0 px-1 mb-0.5">
                Civic Decision Support
              </div>
              <h2 className="font-editorial text-base font-medium text-stone-900">
                StreetSentry Engineering Assistant
              </h2>
              <p className="text-[11px] text-stone-500 font-sans">
                Multi-turn Gemini intelligence · {telemetryContext.totalIncidents} live ward records
              </p>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={resetThread}
                title="Clear conversation"
                className="p-1.5 text-stone-500 hover:text-stone-900 rounded hover:bg-stone-200/60"
                aria-label="Clear conversation"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Close assistant"
                className="p-1.5 text-stone-500 hover:text-stone-900 rounded hover:bg-stone-200/60"
                aria-label="Close assistant"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* System Role, Model & Google Search Grounding Controls */}
          <div className="px-4 py-2.5 bg-white border-b border-stone-200 space-y-2 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="chat-persona" className="block text-[11px] text-stone-500 mb-0.5">
                  System Persona
                </label>
                <select
                  id="chat-persona"
                  value={persona}
                  onChange={(e) => setPersona(e.target.value as Persona)}
                  className="w-full px-2 py-1 text-xs studio-input"
                >
                  {PERSONA_OPTIONS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="chat-model-mode" className="block text-[11px] text-stone-500 mb-0.5">
                  Model Speed
                </label>
                <select
                  id="chat-model-mode"
                  value={enableSearchGrounding ? 'standard' : modelMode}
                  disabled={enableSearchGrounding}
                  onChange={(e) => setModelMode(e.target.value as ModelMode)}
                  className="w-full px-2 py-1 text-xs studio-input disabled:opacity-70"
                >
                  <option value="standard">gemini-4-hydrogen</option>
                  <option value="fast">gemini-3.1-flash-lite (Fast)</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <label className="inline-flex items-center gap-2 text-[11px] text-stone-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableSearchGrounding}
                  onChange={(e) => setEnableSearchGrounding(e.target.checked)}
                  className="accent-blue-700 rounded"
                />
                <Globe className="w-3.5 h-3.5 text-blue-700" />
                <span>Google Search Grounding (live web standards)</span>
              </label>
            </div>
          </div>

          {/* Scrollable Message Thread */}
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 text-xs">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[90%] rounded-none px-3.5 py-2.5 leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-stone-900 text-white'
                      : 'bg-white border border-stone-200 text-stone-800'
                  }`}
                >
                  {msg.text}

                  {msg.citations && msg.citations.length > 0 && (
                    <div className="mt-2.5 pt-2 border-t border-stone-200 space-y-1">
                      <div className="text-[10px] font-semibold text-stone-500 uppercase tracking-wider">
                        Google Search Sources
                      </div>
                      <ul className="space-y-1">
                        {msg.citations.slice(0, 5).map((c) => (
                          <li key={c.uri}>
                            <a
                              href={c.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-blue-700 hover:underline break-all"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" />
                              <span>{c.title}</span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
                {msg.modelUsed && (
                  <span className="text-[10px] font-mono text-stone-400 mt-1">
                    {msg.modelUsed}
                  </span>
                )}
              </div>
            ))}

            {sending && (
              <div className="flex items-start">
                <div className="bg-white border border-stone-200 rounded-none px-3.5 py-2 text-stone-500">
                  Synthesizing response{enableSearchGrounding ? ' with Google Search grounding' : ''}...
                </div>
              </div>
            )}

            {error && (
              <div className="p-2.5 rounded-none bg-rose-50 border border-rose-200 text-rose-800 text-xs space-y-2">
                <div>{error}</div>
                {quotaFallbackPrompt && (
                  <button
                    type="button"
                    onClick={() => {
                      setEnableSearchGrounding(false);
                      void sendMessage(quotaFallbackPrompt, false);
                    }}
                    className="px-2.5 py-1 bg-white border border-rose-300 text-rose-900 font-medium rounded hover:bg-rose-100/70 transition-colors"
                  >
                    Ask with Standard Gemini Chat (without Search)
                  </button>
                )}
              </div>
            )}

            {messages.length <= 1 && (
              <div className="pt-2 space-y-1.5">
                <div className="text-[11px] font-medium text-stone-500">Suggested questions</div>
                {STARTER_PROMPTS.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => void sendMessage(sp)}
                    className="w-full text-left px-3 py-2 rounded-none border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 transition-colors"
                  >
                    {sp}
                  </button>
                ))}
              </div>
            )}

            <div ref={threadEndRef} />
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="p-3 bg-[#f6f5f0] border-t border-stone-200 flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about road repairs, DBSCAN, or web standards..."
              disabled={sending}
              className="flex-1 px-3 py-2 text-xs studio-input"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="px-3.5 py-2 text-xs studio-btn-accent inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              Send
            </button>
          </form>
        </aside>
      )}
    </>
  );
};
