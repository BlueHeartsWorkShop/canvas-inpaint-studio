import type { CanvasAgentEvent } from '@blueheartsworkshop/canvas-agent-kit';
import { useEffect, useRef } from 'react';
import type { useStudioEngine } from '../studio/useStudioEngine';

function describeEvent(event: CanvasAgentEvent): string {
  switch (event.type) {
    case 'plan':
      return event.steps.join(' → ');
    case 'tool-start':
      return event.tool;
    case 'tool-end':
      return `${event.tool} · ${Math.round(event.durationMs)} ms`;
    case 'retry':
      return `${event.attempt}/${event.maxRetries} · ${event.reason}`;
    case 'thought':
      return event.text;
    case 'done':
      return event.summary;
    case 'error':
      return event.message;
  }
}

export function AgentPanel({ engine }: { engine: ReturnType<typeof useStudioEngine> }) {
  const adapter = engine.agentRegistry.get(engine.activeAgentId);
  const settings = engine.agentSettingsMap[engine.activeAgentId] ?? {};
  const { busy, error, message } = engine.agentStatus;
  const timelineRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const timeline = timelineRef.current;
    if (timeline) timeline.scrollTop = timeline.scrollHeight;
  }, [engine.agentEvents]);

  return (
    <section className="panel-section agent-panel" role="tabpanel" id="ai-agent-panel" aria-labelledby="ai-agent-tab">
      <label className="field">
        <span>에이전트</span>
        <select value={engine.activeAgentId} disabled={busy} onChange={(e) => engine.selectAgent(e.target.value)}>
          {engine.agentRegistry.list().map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>

      {adapter?.fields.map((field) => (
        <label className="field" key={field.key}>
          <span>{field.label}</span>
          {field.type === 'select' ? (
            <select
              value={settings[field.key] ?? ''}
              disabled={busy}
              required={field.required}
              onChange={(e) => engine.updateAgentSettings(adapter.id, { [field.key]: e.target.value })}
            >
              <option value="" disabled={field.required}>선택</option>
              {field.options?.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
          ) : (
            <input
              type={field.type}
              value={settings[field.key] ?? ''}
              placeholder={field.placeholder}
              disabled={busy}
              required={field.required}
              autoComplete={field.type === 'password' ? 'off' : undefined}
              onChange={(e) => {
                const value = e.target.value;
                engine.updateAgentSettings(adapter.id, {
                  [field.key]: field.type === 'number' ? (value === '' ? undefined : e.target.valueAsNumber) : value,
                });
              }}
            />
          )}
        </label>
      ))}

      <label className="field">
        <span>편집 지시</span>
        <textarea
          rows={3}
          value={engine.agentInstruction}
          disabled={busy}
          onChange={(e) => engine.setAgentInstruction(e.target.value)}
        />
      </label>

      {busy ? (
        <button type="button" className="btn-danger full" onClick={engine.cancelAgent}>실행 취소</button>
      ) : (
        <button
          type="button"
          className="btn-primary full"
          disabled={engine.status.busy || !engine.agentInstruction.trim()}
          onClick={() => void engine.runAgent()}
        >
          에이전트 실행
        </button>
      )}
      <p className={`agent-status ${error ? 'status-error' : 'status-ok'}`} role="status">{error || message}</p>

      <div className="section-header">
        <h3 id="agent-timeline-heading">실행 기록</h3>
        <button type="button" className="btn-ghost-sm" disabled={!engine.agentEvents.length} onClick={engine.clearAgentEvents}>
          지우기
        </button>
      </div>
      <div role="log" aria-labelledby="agent-timeline-heading">
        <ol className="agent-timeline" ref={timelineRef}>
          {engine.agentEvents.map((event, index) => (
            <li key={index} className={`agent-event agent-event--${event.type}`}>
              <span className="agent-event-type">{event.type}</span>
              <span>{describeEvent(event)}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
