"use client";

import { useState } from "react";
import type {
  Analysis,
  Applicability,
  ConditionDefinition,
} from "../lib/contracts";
import { Arrow, Dialog, ModeBadge } from "./Elements";

const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
function localDate(s: string) {
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? dateFormat.format(ms) + " 北京时间" : "";
}
function safeLink(s: string) {
  try {
    const u = new URL(s);
    return /^(http|https):$/.test(u.protocol) && !u.username && !u.password
      ? s
      : null;
  } catch {
    return null;
  }
}
const types = {
  fact: "事实判断",
  value: "价值偏好",
  condition: "适用条件",
  uncertain: "分歧范围待定",
};
type Selected = { active: string; prior?: string };
type ComparedCondition = { label: string; judgment: Applicability["after"]; remaining: string[]; assumptions: string[] };
type Verification = {
  sourceId: string;
  evidenceId?: string;
  claimId?: string;
  condition?: ComparedCondition;
};

export default function Workbench({
  analysis: a,
  home,
  onRetry,
}: {
  analysis: Analysis;
  home: () => void;
  onRetry: () => void;
}) {
  const [view, setView] = useState<"cards" | "map">("cards");
  const [verification, setVerification] = useState<Verification | null>(null);
  const [choices, setChoices] = useState<Record<string, Selected>>(() => {
    const first = a.conditionDefinitions[0];
    return a.mode === "replay" && first?.options[0]
      ? { [first.id]: { active: first.options[0].id } }
      : {};
  });
  const [activeClaim, setActiveClaim] = useState<string | null>(null);
  const isExample = a.mode === "example";
  const hasClaims = a.claims.length > 0;
  const source = a.sources.find((s) => s.id === verification?.sourceId);
  const verifiedClaim = a.claims.find((c) => c.id === verification?.claimId);
  const fragment = a.evidence.find(
    (e) => e.id === verification?.evidenceId && e.sourceId === source?.id,
  );
  const paraphrase = (kind: string | undefined) => kind === "paraphrase";
  const sourceIndex = (id: string) =>
    a.sources.findIndex((s) => s.id === id) + 1;
  const claimIndex = (id: string) => a.claims.findIndex((c) => c.id === id) + 1;
  function evidenceChips(
    ids: string[],
    claimId: string,
    condition?: ComparedCondition,
  ) {
    return (
      <div className="evidence-links">
        {ids.map((id) => {
          const e = a.evidence.find((e) => e.id === id);
          if (!e || !sourceIndex(e.sourceId)) return null;
          const siblings = a.evidence.filter(
            (item) => item.sourceId === e.sourceId,
          );
          const suffix =
            siblings.length > 1
              ? "·" + (siblings.findIndex((item) => item.id === id) + 1)
              : "";
          return (
            <button
              className="evidence-chip"
              type="button"
              key={id}
              onClick={() =>
                setVerification({
                  sourceId: e.sourceId,
                  evidenceId: id,
                  claimId,
                  condition,
                })
              }
            >
              <span aria-hidden="true" className="link-glyph" />
              {condition ? "查看依据" : "依据"} {sourceIndex(e.sourceId)}
              {suffix}
              {condition && a.sources.find(s => s.id === e.sourceId)?.author && (
                <span> · {a.sources.find(s => s.id === e.sourceId)?.author}</span>
              )}
              <span aria-hidden="true">↗</span>
            </button>
          );
        })}
      </div>
    );
  }
  function select(def: ConditionDefinition, id: string) {
    setChoices((old) =>
      old[def.id]?.active === id
        ? old
        : { ...old, [def.id]: { active: id, prior: old[def.id]?.active } },
    );
  }
  function changeCard(
    out: Applicability,
    optionLabel: string,
    previous?: Applicability,
  ) {
    const claim = a.claims.find((c) => c.id === out.claimId);
    if (!claim) return null;
    const before = previous?.after || out.before;
    const unchanged = previous?.after === out.after;
    return (
      <article key={out.claimId} data-claim-id={out.claimId} className="change-card">
        <span className="small-label">系统判断 · 建议 {claimIndex(claim.id)}</span>
        <h4>{claim.statement}</h4>
        <div className="change-state">
          {!previous && a.mode === "replay" ? null : unchanged ? (
            <span>判断保持</span>
          ) : (
            <>
              <span>{before}</span>
              <span className="state-arrow" aria-label="切换后">
                →
              </span>
            </>
          )}
          <strong
            className={
              out.after === "更值得参考"
                ? "more"
                : out.after === "参考价值降低"
                  ? "less"
                  : ""
            }
          >
            {out.after}
          </strong>
        </div>
        <p>{out.reason}</p>

        {!!out.assumptions.length && (
          <p className="note">
            <b>系统假设</b>
            {out.assumptions.join("；")}
          </p>
        )}
        {!!out.remainingQuestions.length && (
          <p className="note">
            <b>仍需确认</b>
            {out.remainingQuestions.join("；")}
          </p>
        )}
        {evidenceChips(out.evidenceIds, out.claimId, {label: optionLabel, judgment: out.after, remaining: out.remainingQuestions, assumptions: out.assumptions})}
      </article>
    );
  }
  function jumpClaim(id: string) {
    setActiveClaim(id);
    setView("cards");
    requestAnimationFrame(() =>
      document.getElementById("claim-" + id)?.focus(),
    );
  }
  const link = source && !isExample ? safeLink(source.url) : null;
  return (
    <main className="shell result">
      <div className="result-bar">
        <button onClick={home} className="back-button">
          <Arrow back />
          重新提问
        </button>
        <ModeBadge mode={a.mode} />
      </div>
      <header className="result-head">
        <h1>{a.mode === "replay" && a.scenarioTitle || a.question}</h1>
        <div className="result-meta">
          <span>
            {a.sources.length}{" "}
            {isExample ? "份模拟材料" : hasClaims ? "份来源材料" : "条检索结果"}
          </span>
          <i /> <span>{a.claims.length} 个观点</span>
          {localDate(a.generatedAt) && (
            <>
              <i />
              <span>{localDate(a.generatedAt)}</span>
            </>
          )}
        </div>
      </header>
      {!hasClaims && (
        <section className="summary-panel insufficient-summary">
          <span className="small-label">材料不足</span>
          <p>
            {a.summary || (a.sources.length
              ? "检索到了条目，但摘要与本题的直接关联或支持力度有限，暂时无法提炼有依据的观点。"
              : "本次没有取得足以回答问题的材料。")}
          </p>
          <span className="scope">
            可以换一个更通用的名称，或补充具体用途后再提问。
          </span>
          <div className="empty-actions">
            <button type="button" onClick={home} className="button primary">
              修改问题 <Arrow />
            </button>
            {a.sources.length > 0 && (
              <a href="#sources">查看检索结果（{a.sources.length}）</a>
            )}
          </div>
        </section>
      )}
      {hasClaims && a.conditionDefinitions.length > 0 && (
        <section id="conditions" className="condition-panel comparison-panel" aria-label="比较两种处境">
          {a.conditionDefinitions.map(def => {
            const selected = choices[def.id];
            const curr = def.options.find(o => o.id === selected?.active);
            const prev = def.options.find(o => o.id === selected?.prior);
            const previousFor = (out: Applicability) =>
              prev?.outcomes.find(item => item.claimId === out.claimId);
            const changed = curr?.outcomes.filter(out => {
              const prior = previousFor(out);
              return prior && out.after !== prior.after;
            }) ?? [];
            const candidates = changed.length ? changed : curr?.outcomes ?? [];
            const lead = candidates.find(out => out.after === "更值得参考") ?? candidates[0];
            const others = curr?.outcomes.filter(out => out !== lead) ?? [];
            const renderOutcome = (out: Applicability) => changeCard(out, curr!.label, previousFor(out));
            return (
              <div className="condition-control" key={def.id}>
                <div className="choice-column">
                  <fieldset>
                    <legend>{def.label}</legend>
                    {def.options.map(o => (
                      <button type="button" key={o.id} aria-pressed={curr?.id === o.id} onClick={() => select(def, o.id)}>
                        <i className="radio" aria-hidden="true" />{o.label}
                      </button>
                    ))}
                  </fieldset>
                  <p className="condition-caption">
                    {a.mode === "replay" && curr && !prev
                      ? "当前显示案例的起始处境。选另一项，比较建议。"
                      : "选择你已确认的条件。两种处境共用同一组来源。"}
                  </p>
                </div>
                <div className="change-results" aria-live="polite" aria-atomic="true">
                  {curr && lead ? (
                    <>
                      <div className="selection-line">
                        {prev ? <><span><b>刚才</b> {prev.label}</span><span><b>现在</b> {curr.label}</span></>
                          : <><b>{a.mode === "replay" ? "案例起点" : "所选处境"}</b><span>{curr.label}</span></>}
                      </div>
                      {prev && !changed.length && <p className="comparison-summary">已有材料未显示可确认的判断变化。</p>}
                      {renderOutcome(lead)}
                      {others.length > 0 && <details key={curr.id} className="other-outcomes">
                        <summary>查看其余 {others.length} 条建议的判断</summary>
                        {others.map(renderOutcome)}
                      </details>}
                    </>
                  ) : <p className="condition-empty">{curr ? "这个处境缺少可核对的判断。" : "选择处境后，这里会显示受影响的建议和依据。"}</p>}
                </div>
              </div>
            );
          })}
        </section>
      )}
      {hasClaims && (
        <section className="summary-panel">
          <span className="small-label">
            系统归纳 ·{" "}
            {a.disagreements.length
              ? "主要分歧"
              : a.claims.length
                ? "观点与前提"
                : "材料范围"}
          </span>
          <p>{a.summary || "现有材料不足以归纳主要分歧。"}</p>
          {a.disagreements.length > 0 && (
            <details className="disagreement-details">
              <summary>
                查看具体分歧与相关观点（{a.disagreements.length}）
              </summary>
              {a.disagreements.map((d) => (
                <div key={d.id} className="disagreement">
                  <span className="small-label">{types[d.kind]}</span>
                  {d.explanation.trim() !== a.summary.trim() && (
                    <p>{d.explanation}</p>
                  )}
                  <div className="disagreement-links">
                    {d.claimIds.map((id) => (
                      <button
                        type="button"
                        key={id}
                        onClick={() => jumpClaim(id)}
                      >
                        查看观点 {claimIndex(id)}{" "}
                        <span aria-hidden="true">↓</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </details>
          )}
          {!a.conditionDefinitions.length && <p className="condition-caption">这次分析没有核对出可切换的条件。可以打开下面的依据，看看答主怎么说。</p>}
          <span className="scope">
            {a.mode === "replay" && a.scenarioTitle && <>原检索问题为「{a.question}」。</>}
            {isExample
              ? "两份模拟材料由项目编写，仅用于体验操作。"
              : a.sources.some((s) => paraphrase(s.contentKind))
                ? "依据知乎检索摘要分析；保存的材料为系统转述，已对照检索摘要。"
                : "依据知乎检索摘要分析。观点是对这些材料的归纳。"}
            {(a.mode === "cache" || a.mode === "replay") && (
              <button onClick={onRetry} className="inline-button">
                用此问题再分析 <Arrow />
              </button>
            )}
          </span>
        </section>
      )}
      {hasClaims && (
        <nav className="result-jumps" aria-label="跳转到分析部分">
          <a href="#claims-head">观点对照</a>
          {a.sources.length > 0 && <a href="#sources">来源目录</a>}
        </nav>
      )}
      <div
        className={
          "results-grid" +
          (hasClaims ? "" : " insufficient-result")
        }
      >
        <div className="left-column">
          {hasClaims && (
            <section className="claim-section" aria-labelledby="claims-head">
              <div className="section-head">
                <h2 id="claims-head">观点对照</h2>
                {a.claims.length > 0 && (
                  <div className="segmented" aria-label="观点显示方式">
                    <button
                      aria-pressed={view === "cards"}
                      onClick={() => setView("cards")}
                    >
                      卡片
                    </button>
                    <button
                      aria-pressed={view === "map"}
                      onClick={() => setView("map")}
                    >
                      地图
                    </button>
                  </div>
                )}
              </div>
              {a.claims.length > 0 && view === "map" && (
                <div className="map-panel">
                  <div className="map-root">{a.question}</div>
                  <ul className="map-list">
                    {a.claims.map((c, i) => (
                      <li key={c.id}>
                        <button onClick={() => jumpClaim(c.id)}>
                          <span className="small-label">观点 {i + 1}</span>
                          <strong>{c.statement}</strong>
                          {c.conditions[0] && (
                            <span>
                              {c.conditions[0].kind === "explicit"
                                ? "材料条件"
                                : "推断条件"}{" "}
                              · {c.conditions[0].text}
                            </span>
                          )}
                          <span className="map-details">
                            查看观点与依据 <Arrow />
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {view === "cards" && (
                <div className="claim-list">
                  {a.claims.map((c, i) => (
                    <article
                      key={c.id}
                      id={"claim-" + c.id}
                      tabIndex={-1}
                      className={
                        "claim-card" +
                        (c.id === activeClaim ? " selected-claim" : "")
                      }
                    >
                      <div className="claim-number">
                        <i className={"node-dot " + (i % 2 ? "mint" : "")} />
                        观点 {i + 1}
                      </div>
                      <h3>{c.statement}</h3>
                      <p className="claim-reason">{c.rationale}</p>
                      {c.conditions.length > 0 && (
                        <div className="claim-conditions">
                          {c.conditions.map((item, j) => (
                            <div key={j}>
                              <span>
                                {item.kind === "explicit"
                                  ? "材料所述条件"
                                  : "系统推断条件"}
                              </span>
                              <p>{item.text}</p>
                            </div>
                          ))}
                        </div>
                      )}
                      {c.limitations && (
                        <p className="note">
                          <b>局限</b>
                          {c.limitations}
                        </p>
                      )}
                      {evidenceChips(c.evidenceIds, c.id)}
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
          {!!a.coverageLimits.length && (
            <section className="coverage">
              <h2 className="subhead">这些材料的边界</h2>
              <ul>
                {a.coverageLimits.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <div className="right-column">
          {a.sources.length > 0 && (
            <section id="sources" className="source-list panel">
              <h2>
                {hasClaims ? "来源目录" : "本次检索结果"}{" "}
                <span>{a.sources.length}</span>
              </h2>
              {!hasClaims && (
                <p className="search-result-note">
                  这些条目仅供查看检索范围，尚未找到能支持本题结论的依据。
                </p>
              )}
              <ul>
                {a.sources.map((s, i) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => setVerification({ sourceId: s.id })}
                    >
                      <span className="source-num">{i + 1}</span>
                      <span>{s.title}</span>
                      <span aria-hidden="true">↗</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
      {source && (
        <Dialog
          title={hasClaims ? "来源核对" : "检索结果详情"}
          drawer
          close={() => setVerification(null)}
        >
          <ModeBadge mode={a.mode} />
          <h2>{source.title}</h2>
          {verifiedClaim && (
            <div className="source-context">
              <span className="small-label">
                {verification?.condition
                  ? "正在核对适用性判断"
                  : "正在核对观点"}{" "}
                · 观点 {claimIndex(verifiedClaim.id)}
              </span>
              <p>{verifiedClaim.statement}</p>
              {verification?.condition && (
                <dl className="context-judgment">
                  <div>
                    <dt>所选条件</dt>
                    <dd>{verification.condition.label}</dd>
                  </div>
                  <div>
                    <dt>系统判断</dt>
                    <dd>{verification.condition.judgment}</dd>
                  </div>
                </dl>
              )}
            </div>
          )}
          {fragment && (
            <div className="source-fragment">
              <span className="small-label">
                {isExample
                  ? "用于分析的模拟依据"
                  : paraphrase(fragment.kind)
                    ? "依据转述 · 已对照检索摘要"
                    : "用于分析的摘要依据"}
              </span>
              <p>{fragment.text}</p>
            </div>
          )}
          {verification?.condition && (verification.condition.remaining.length > 0 || verification.condition.assumptions.length > 0) && (
            <div className="source-gap">
              <h3>材料没有说明什么？</h3>
              {verification.condition.remaining.map(q => <p key={q}>{q}</p>)}
              {verification.condition.assumptions.map(note => <p key={note}>判断还假定：{note}</p>)}
            </div>
          )}
          <dl className="source-meta">
            <div>
              <dt>材料来源</dt>
              <dd>{source.provider}</dd>
            </div>
            <div>
              <dt>材料范围</dt>
              <dd>
                {isExample
                  ? "项目编写的模拟材料"
                  : paraphrase(source.contentKind)
                    ? "系统转述 · 已对照检索摘要"
                    : "知乎接口提供的检索摘要"}
              </dd>
            </div>
            {source.author && (
              <div>
                <dt>作者</dt>
                <dd>{source.author}</dd>
              </div>
            )}
            {localDate(source.retrievedAt) && (
              <div>
                <dt>获取时间</dt>
                <dd>{localDate(source.retrievedAt)}</dd>
              </div>
            )}
          </dl>
          {source.text !== fragment?.text && (
            <div className="source-text">
              <h3>
                {isExample
                  ? "模拟材料"
                  : paraphrase(source.contentKind)
                    ? "系统转述 · 已对照检索摘要"
                    : "来源摘要"}
              </h3>
              <p>{source.text}</p>
            </div>
          )}
          {link && (
            <>
              <a
                target="_blank"
                rel="noopener noreferrer"
                className="button primary"
                href={link}
              >
                打开原始来源 ↗
              </a>
              <p className="note">知乎原页可能限制匿名阅读。如遇访问限制，可返回这里核对材料。</p>
            </>
          )}
          {isExample && <p className="note">模拟材料没有外部原文链接。</p>}
        </Dialog>
      )}
    </main>
  );
}
