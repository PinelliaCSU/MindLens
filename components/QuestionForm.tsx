"use client";

import { useRef } from "react";
import type { Analysis, Source } from "../lib/contracts";
import { Arrow, ModeBadge } from "./Elements";

export const suggestions = [
  {
    name: "学习方法",
    question: "初学编程，应该先系统学基础，还是直接做项目？",
  },
  { name: "生涯选择", question: "大学毕业后应该直接工作，还是继续读研？" },
];

type Props = {
  question: string;
  edit: (s: string) => void;
  submit: () => void;
  example: () => void;
  cases: Analysis[];
  openCase: (a: Analysis) => void;
  busy: boolean;
  cancel: () => void;
  stage: string;
  error: string;
  retrievedSources?: Source[];
  cancelled: boolean;
};

const retrievedTime = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function RetrievedMaterials({ sources }: { sources: Source[] }) {
  return (
    <details className="retrieved-materials">
      <summary>查看本次检索材料（{sources.length}）</summary>
      <ol>
        {sources.map((source) => {
          const time = Date.parse(source.retrievedAt);
          const url = URL.canParse(source.url) ? new URL(source.url) : null;
          const canOpen =
            url &&
            (url.protocol === "https:" || url.protocol === "http:") &&
            !url.username &&
            !url.password;
          return (
            <li key={source.id}>
              <h3>{source.title}</h3>
              <div className="retrieved-meta">
                <span>知乎检索摘要</span>
                {source.author && <span>作者 {source.author}</span>}
                {Number.isFinite(time) && (
                  <time dateTime={source.retrievedAt}>
                    获取于 {retrievedTime.format(time)} 北京时间
                  </time>
                )}
              </div>
              <p>{source.text}</p>
              {canOpen && (
                <a href={source.url} target="_blank" rel="noopener noreferrer">
                  打开原始来源 ↗
                </a>
              )}
            </li>
          );
        })}
      </ol>
    </details>
  );
}

export default function QuestionForm({
  question,
  edit,
  submit,
  example,
  cases,
  openCase,
  busy,
  cancel,
  stage,
  error,
  retrievedSources = [],
  cancelled,
}: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const materials = retrievedSources.filter(
    (s) => s.provider === "知乎搜索" && s.contentKind === "summary",
  );
  const hasText = question.trim().length >= 2;
  const featured = cases.find(
    (item) => item.conditionDefinitions[0]?.options.length >= 2,
  );
  const otherCases = cases.filter(item => item !== featured);
  return (
    <main className="shell home">
      <div className="intro">
        <p className="section-kicker">
          <span className="rule-icon" aria-hidden="true" />
          观点探索工作台
        </p>
        <h1>
          哪条建议，<em>适合现在的你？</em>
        </h1>
        <p className="intro-text">
          改一个自己的条件，再回到知乎答主的经验里核对。
        </p>
      </div>
      <div className={"home-grid" + (featured ? " featured-grid" : "")}>
        {featured && (
          <section className="sample-panel" aria-labelledby="sample-heading">
            <ModeBadge mode="replay" />
            <h2 id="sample-heading">{featured.scenarioTitle || featured.question}</h2>
            <p>用两位知乎答主的经验，看看下一步该问招聘方什么。</p>
            <button type="button" className="sample-action button primary" disabled={busy} onClick={() => openCase(featured)}>
              进入真实案例 <Arrow />
            </button>
          </section>
        )}
        <section
          className="question-panel panel"
          aria-labelledby="question-label"
        >
          <h2 id="question-label">
            <span className="square-icon search-icon" aria-hidden="true" />
            提出你自己的问题
          </h2>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (hasText && !busy) submit();
            }}
          >
            <div className="input-wrap">
              <textarea
                ref={ref}
                aria-labelledby="question-label"
                minLength={2}
                maxLength={200}
                disabled={busy}
                rows={4}
                placeholder="例如：每天通勤十公里，骑折叠车还是普通自行车？"
                value={question}
                onChange={(event) => edit(event.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    (e.ctrlKey || e.metaKey) &&
                    !e.nativeEvent.isComposing &&
                    hasText &&
                    !busy
                  ) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
              <span className="char-count">{question.length} / 200</span>
            </div>
            <div className="form-actions">
              <span className="form-hint">
                <i className="node-dot" />
                依据知乎检索摘要
              </span>
              {busy ? (
                <button
                  className="button outline"
                  type="button"
                  onClick={(event) => {
                    event.preventDefault();
                    cancel();
                  }}
                >
                  取消分析
                </button>
              ) : (
                <button
                  className="button primary"
                  type="submit"
                  disabled={!hasText}
                >
                  开始分析 <Arrow />
                </button>
              )}
            </div>
          </form>
          <div aria-live="polite" aria-atomic="true">
            {busy && (
              <p className="notice loading" role="status">
                <i className="spinner" />
                {stage}
              </p>
            )}
            {error && (
              <div className="notice error" role="alert">
                <strong>
                  {materials.length
                    ? "检索已完成，观点分析未完成"
                    : "本次分析未完成"}
                </strong>
                <p>{error}</p>
                <button
                  type="button"
                  onClick={submit}
                  className="text-action"
                  disabled={!hasText}
                >
                  重试本次提问 <Arrow />
                </button>
              </div>
            )}
            {cancelled && <p className="notice">已取消，问题已保留。</p>}
          </div>
          {error && !busy && materials.length > 0 && (
            <RetrievedMaterials sources={materials} />
          )}
        </section>
      </div>
      {otherCases.length > 0 && (
        <section className="cases-section">
          <h2 className="subhead">换一个真实案例</h2>
          <div className="suggestions">
            {otherCases.map(a => (
              <button type="button" key={a.sourceSetId} className="suggestion" disabled={busy} onClick={() => openCase(a)}>
                <span className="small-label">真实案例回放</span>
                <strong>{a.scenarioTitle || a.question}</strong><Arrow />
              </button>
            ))}
          </div>
        </section>
      )}
      {!featured && (
        <section className="suggest-section">
          <h2 className="subhead">试试这些问题</h2>
          <div className="suggestions">
            {suggestions.map(({ name, question: q }) => (
              <button
                type="button"
                className="suggestion"
                key={q}
                disabled={busy}
                onClick={() => {
                  edit(q);
                  ref.current?.focus();
                }}
              >
                <span className="small-label">{name}</span>
                <strong>{q}</strong>
                <span aria-hidden="true" className="suggest-arrow">
                  ↖
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
      <button
          type="button"
          className="text-action"
          disabled={busy}
          onClick={example}
        >
          打开模拟示例 <Arrow />
      </button>
    </main>
  );
}
