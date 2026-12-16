import { Check, Cpu, Send, Sparkles, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { AssistantAction, ChatMessage } from '../../shared/index.ts';
import type { HealthStatus } from '../services/api.ts';

interface AiAssistantSectionProps {
  messages: ChatMessage[];
  aiStatus: HealthStatus['ai'] | null;
  isSending: boolean;
  onSendMessage: (message: string) => Promise<void>;
  onExecuteAction: (action: AssistantAction) => void;
  onClearChat: () => void;
}

const STARTER_PROMPTS = [
  'I am organizing a birthday party for 10 people. I want pizza, chips, soda and a cake. My budget is $2,000 MXN.',
  'What if I invite five more people?',
  'Am I buying too much pizza?',
  'Can I reduce the budget to $1,500?',
  'Would buying two larger bags of chips be cheaper?',
  'What can I replace to save money?',
];

/**
 * Lightweight, safe markdown renderer for assistant messages
 * (headings, bold, italics, bullet lists, blockquotes).
 */
function MarkdownMessage({ content }: { content: string }) {
  const lines = content.split('\n');
  const elements: React.ReactNode[] = [];
  let listItems: string[] = [];

  function renderInline(text: string): React.ReactNode[] {
    const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
    return tokens.map((tok, idx) => {
      if (tok.startsWith('**') && tok.endsWith('**')) {
        return <strong key={idx}>{tok.slice(2, -2)}</strong>;
      }
      if (tok.startsWith('*') && tok.endsWith('*')) {
        return <em key={idx}>{tok.slice(1, -1)}</em>;
      }
      return <span key={idx}>{tok}</span>;
    });
  }

  function flushList(keyPrefix: number) {
    if (listItems.length === 0) return;
    elements.push(
      <ul key={`ul-${keyPrefix}`}>
        {listItems.map((item, idx) => (
          <li key={idx}>{renderInline(item)}</li>
        ))}
      </ul>,
    );
    listItems = [];
  }

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) {
      flushList(idx);
      return;
    }
    if (trimmed.startsWith('### ')) {
      flushList(idx);
      elements.push(<h3 key={`h3-${idx}`}>{renderInline(trimmed.slice(4))}</h3>);
      return;
    }
    if (trimmed.startsWith('> ')) {
      flushList(idx);
      elements.push(
        <blockquote key={`bq-${idx}`}>{renderInline(trimmed.slice(2))}</blockquote>,
      );
      return;
    }
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      listItems.push(trimmed.slice(2));
      return;
    }
    if (trimmed === '---') {
      flushList(idx);
      elements.push(<div className="divider" key={`hr-${idx}`} />);
      return;
    }
    flushList(idx);
    elements.push(<p key={`p-${idx}`}>{renderInline(trimmed)}</p>);
  });

  flushList(lines.length);
  return <div className="md-body">{elements}</div>;
}

export function AiAssistantSection({
  messages,
  aiStatus,
  isSending,
  onSendMessage,
  onExecuteAction,
  onClearChat,
}: AiAssistantSectionProps) {
  const [draft, setDraft] = useState('');
  const [appliedActions, setAppliedActions] = useState<Record<string, boolean>>({});

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || isSending) return;
    setDraft('');
    await onSendMessage(text);
  }

  function handleActionClick(key: string, action: AssistantAction) {
    onExecuteAction(action);
    setAppliedActions((prev) => ({ ...prev, [key]: true }));
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1>AI Party Shopping Assistant</h1>
          <p className="page-subtitle">
            Ask in plain language to plan quantities, run what-if guest
            simulations, check for over-buying, or optimize your budget.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span
            className={`badge ${aiStatus?.configured ? 'badge-ok' : 'badge-info'}`}
          >
            {aiStatus?.configured ? (
              <>
                <Sparkles size={12} />
                Live LLM: {aiStatus.provider} ({aiStatus.model})
              </>
            ) : (
              <>
                <Cpu size={12} />
                Local Calculation Engine (No API key needed)
              </>
            )}
          </span>
          {messages.length > 0 && (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={onClearChat}
            >
              <Trash2 size={14} /> Clear Chat
            </button>
          )}
        </div>
      </div>

      <div className="card chat-layout">
        {/* Quick Prompt Chips */}
        <div>
          <div
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--ink-muted)',
              marginBottom: 7,
            }}
          >
            Try asking:
          </div>
          <div className="chip-group">
            {STARTER_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="chip"
                disabled={isSending}
                onClick={() => onSendMessage(prompt)}
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>

        {/* Messages Area */}
        <div className="chat-messages" aria-live="polite">
          {messages.length === 0 ? (
            <div className="empty-state" style={{ margin: 'auto' }}>
              <Sparkles size={26} color="var(--accent-primary)" />
              <h3>Tell me about your gathering</h3>
              <p style={{ maxWidth: 480, fontSize: 13.5 }}>
                I use your party&apos;s real product data and the exact
                calculation engine — I will never fabricate store prices or
                override your totals. Try clicking one of the example questions
                above!
              </p>
            </div>
          ) : (
            messages.map((msg) => (
              <div key={msg.id} className={`chat-bubble ${msg.role}`}>
                <div className="chat-meta">
                  <span>{msg.role === 'user' ? 'You' : msg.provider || 'Assistant'}</span>
                  <span>·</span>
                  <span>
                    {new Date(msg.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                {msg.role === 'assistant' ? (
                  <MarkdownMessage content={msg.content} />
                ) : (
                  <p>{msg.content}</p>
                )}

                {msg.actions && msg.actions.length > 0 && (
                  <div className="chat-actions">
                    {msg.actions.map((action, idx) => {
                      const actionKey = `${msg.id}:${idx}`;
                      const isDone = Boolean(appliedActions[actionKey]);
                      return (
                        <button
                          key={actionKey}
                          type="button"
                          className={`btn btn-sm ${
                            isDone ? 'btn-secondary' : 'btn-primary'
                          }`}
                          disabled={isDone}
                          onClick={() => handleActionClick(actionKey, action)}
                          title={action.description}
                        >
                          {isDone ? <Check size={13} /> : <Sparkles size={13} />}
                          {isDone ? `Applied: ${action.label}` : action.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ))
          )}
          {isSending && (
            <div className="chat-bubble assistant">
              <div className="chat-meta">Party Assistant</div>
              <p style={{ color: 'var(--ink-muted)' }}>
                Calculating recommendations and analyzing your party plan...
              </p>
            </div>
          )}
        </div>

        {/* Input Form */}
        <form className="chat-input-bar" onSubmit={handleSubmit}>
          <textarea
            id="ai-chat-input"
            className="textarea"
            rows={2}
            placeholder="Ask about quantities, +5 guests, cutting budget, or planning a party from scratch..."
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit(e);
              }
            }}
          />
          <button
            id="ai-chat-send-btn"
            type="submit"
            className="btn btn-primary"
            style={{ height: 46 }}
            disabled={isSending || !draft.trim()}
          >
            <Send size={15} />
            Send
          </button>
        </form>
      </div>
    </>
  );
}
