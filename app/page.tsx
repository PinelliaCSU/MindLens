"use client";

import { useEffect, useRef, useState } from "react";
import { analysisEventSchema, analysisSchema, type Analysis, type Source } from "../lib/contracts";
import { Brand, Guide } from "../components/Elements";
import QuestionForm from "../components/QuestionForm";
import Workbench from "../components/Workbench";
import { example } from "../components/example";

const stageText = {
  search: "正在检索知乎内容…",
  analyze: "正在整理观点与适用条件…",
  verify: "正在检查证据与来源…",
};
const retryableCodes: Record<string, string> = {
  NO_RESULTS: "没有检索到可用材料。可以补充具体场景或换一个问法。",
  CONFIG: "实时服务暂未配置完成。",
  TIMEOUT: "服务响应超时，请稍后再试。",
  QUOTA: "服务额度或请求频率受限，请稍后再试。",
  INVALID_MODEL: "输出未通过证据或结构检查，无法展示这次分析。",
  RATE_LIMIT: "请求较为频繁，请稍后再试。",
};
function apiError(e: { code?: string; message?: string }) {
  return (
    e.message?.slice(0, 250) ||
    retryableCodes[e.code || ""] ||
    "分析服务暂时不可用，请稍后重试。"
  );
}

export default function Page() {
  const [guide, setGuide] = useState(false);
  const [question, setQuestion] = useState("");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [cases, setCases] = useState<Analysis[]>([]);
  const [retrievedSources, setRetrievedSources] = useState<Source[]>([]);
  const [busy, setBusy] = useState(false),
    [stage, setStage] = useState(""),
    [error, setError] = useState(""),
    [cancelled, setCancelled] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const retryFresh = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/cases", { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) return;
        const data = await r.json();
        if (Array.isArray(data?.cases) && !controller.signal.aborted) {
          setCases(data.cases.flatMap((value: unknown) => {
            const parsed = analysisSchema.safeParse(value);
            return parsed.success && parsed.data.mode === "replay" ? [parsed.data] : [];
          }));
        }
      })
      .catch(() => {});
    return () => {
      controller.abort();
      pending.current?.abort();
    };
  }, []);
  function stopRequest() {
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
  }
  function home() {
    stopRequest();
    setRetrievedSources([]);
    retryFresh.current = false;
    setAnalysis(null);
    setError("");
    setCancelled(false);
    window.scrollTo(0, 0);
  }
  function open(a: Analysis) {
    stopRequest();
    setRetrievedSources([]);
    setCancelled(false);
    setError("");
    setAnalysis(a);
    window.scrollTo(0, 0);
  }
  async function run(q: string, fresh = false) {
    const text = q.trim().replace(/\s+/g, " ");
    if (text.length < 2 || text.length > 200 || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    retryFresh.current = fresh;
    const current = () =>
      pending.current === controller && !controller.signal.aborted;
    setQuestion(text);
    setRetrievedSources([]);
    setAnalysis(null);
    setBusy(true);
    setCancelled(false);
    setError("");
    setStage("正在连接分析服务…");
    window.scrollTo(0, 0);
    let completed = false;
    // Allow the server's 135 s deadline to arrive, even if the gateway stalls.
    const timer = window.setTimeout(() => {
      if (current()) {
        stopRequest();
        setError("等待分析服务超时，问题已保留，可以重试。");
      }
    }, 145_000);
    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: text, fresh }),
        signal: controller.signal,
        cache: "no-store",
      });
      if (!response.ok) {
        let message = "服务暂时无法处理本次请求，请稍后再试。";
        try {
          message = apiError(await response.json());
        } catch {}
        throw new Error(message);
      }
      if (!response.body) throw new Error("分析服务未返回内容，请重试。");
      const reader = response.body.getReader(),
        decoder = new TextDecoder();
      let buffer = "";
      const accept = (line: string) => {
        if (!line.trim() || completed || !current()) return;
        let value: unknown;
        try {
          value = JSON.parse(line);
        } catch {
          throw new Error("返回的数据未能读取，请重试。");
        }
        const parsed = analysisEventSchema.safeParse(value);
        if (!parsed.success) throw new Error("分析内容不完整，请重试。");
        const event = parsed.data;
        if (event.type === "stage") {
          setStage(stageText[event.stage]);
          return;
        }
        if (event.type === "error") {
          completed = true;
          if (event.retrieval?.question === text) setRetrievedSources(event.retrieval.sources);
          throw new Error(apiError(event));
        }
        if (event.type === "result") {
          const result = event.analysis;
          if (result.question !== text || !(result.mode === "live" || (result.mode === "cache" && !fresh)))
            throw new Error("返回的结果与本次提问不符，请重试。");
          completed = true;
          setAnalysis(event.analysis);
          window.scrollTo(0, 0);
        }
      };
      while (current() && !completed) {
        const chunk = await reader.read();
        if (!current()) break;
        buffer += decoder.decode(chunk.value, { stream: !chunk.done });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) accept(line);
        if (chunk.done) {
          accept(buffer);
          break;
        }
      }
      if (!completed && current())
        throw new Error("响应提前结束，请重新分析。");
    } catch (e) {
      if (current())
        setError(
          e instanceof TypeError
            ? "网络连接中断，请检查网络后重试。"
            : e instanceof Error
              ? e.message
              : "暂时无法完成分析，请重试。",
        );
    } finally {
      window.clearTimeout(timer);
      if (!completed) controller.abort();
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }
  return (
    <div className="app-frame">
      <a className="skip-link" href="#workspace">
        跳到工作台
      </a>
      <header className="topbar">
        <div className="topbar-inner">
          <Brand home={home} />
          <nav aria-label="主导航">
            <button className="nav-tab" onClick={home}>
              探索工作台
            </button>
            <button className="guide-link" onClick={() => setGuide(true)}>
              <span aria-hidden="true">?</span>使用说明
            </button>
          </nav>
        </div>
      </header>
      <div id="workspace">
        {analysis ? (
          <Workbench
            key={analysis.mode + analysis.sourceSetId + analysis.generatedAt}
            analysis={analysis}
            home={home}
            onRetry={() => run(analysis.question, true)}
          />
        ) : (
          <QuestionForm
            question={question}
            edit={(s) => {
              retryFresh.current = false;
              setRetrievedSources([]);
              setQuestion(s);
              setError("");
              setCancelled(false);
            }}
            submit={() => run(question, retryFresh.current)}
            cases={cases}
            openCase={open}
            example={() => open(example)}
            busy={busy}
            cancel={() => {
              stopRequest();
              setCancelled(true);
            }}
            stage={stage}
            error={error}
            retrievedSources={retrievedSources}
            cancelled={cancelled}
          />
        )}
      </div>
      <footer className="footer">
        <div className="shell">
          <span>
            见异 <b>MindLens</b>
          </span>
          <span>知乎黑客松 S3 · AI × 知识与探索</span>
        </div>
      </footer>
      {guide && <Guide close={() => setGuide(false)} />}
    </div>
  );
}
