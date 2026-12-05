"use client";

import { useEffect, useRef, type ReactNode } from "react";

export function LensMark() {
  return (
    <span aria-hidden="true" className="lens-mark">
      <i />
      <i />
    </span>
  );
}

export function Arrow({ back = false }: { back?: boolean }) {
  return (
    <span className={back ? "arrow arrow-back" : "arrow"} aria-hidden="true" />
  );
}

export function Brand({ home }: { home: () => void }) {
  return (
    <button
      type="button"
      onClick={home}
      className="brand"
      aria-label="见异 MindLens，返回提问工作台"
    >
      <LensMark />
      <strong>见异</strong>
      <span className="brand-en">MindLens</span>
    </button>
  );
}

export function Dialog({
  title,
  children,
  close,
  drawer = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  drawer?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const prior =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const overflow = document.body.style.overflow;
    el.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      el.close();
      document.body.style.overflow = overflow;
      prior?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={drawer ? "dialog drawer" : "dialog"}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === ref.current) {
          const r = ref.current.getBoundingClientRect();
          if (
            event.clientX < r.left ||
            event.clientX > r.right ||
            event.clientY < r.top ||
            event.clientY > r.bottom
          )
            close();
        }
      }}
    >
      <div className="dialog-top">
        <span className="small-label">{title}</span>
        <button
          type="button"
          onClick={close}
          className="close-icon"
          aria-label="关闭"
        >
          ×
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function Guide({ close }: { close: () => void }) {
  return (
    <Dialog title="使用说明" close={close}>
      <h2>怎样读一份观点分析</h2>
      <ol className="guide-list">
        <li>
          <strong>输入一个有取舍的问题</strong>
          <p>
            系统检索相关知乎材料，提取能找到依据的主张。材料不足时会说明缺口。
          </p>
        </li>
        <li>
          <strong>比较观点，再调整条件</strong>
          <p>
            切换与你处境相符的条件，查看哪些观点更值得参考。来源和原始观点始终保持一致。
          </p>
        </li>
        <li>
          <strong>沿着证据回到来源</strong>
          <p>
            点击证据按钮可以查看材料范围和原始链接。系统归纳与适用性推断分别标明。
          </p>
        </li>
      </ol>
      <p className="muted guide-note">
        实时分析使用本次请求取得的材料。已保存案例标明取得时间。交互示例仅用于体验操作。
      </p>
    </Dialog>
  );
}

export function ModeBadge({
  mode,
}: {
  mode: "live" | "replay" | "example" | "cache";
}) {
  const label = {
    live: "实时分析",
    replay: "真实案例回放",
    example: "模拟示例",
    cache: "缓存分析",
  }[mode];
  return (
    <span className={"mode-badge mode-" + mode}>
      <i aria-hidden="true" />
      {label}
    </span>
  );
}
