// Film real browser actions. A render-only run reuses the captured frames and makes no requests.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  writeFile,
} from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { chromium } from "playwright";

const output = path.resolve(process.env.DEMO_OUTPUT_DIR || "submission");
const archive = path.resolve(".local/film-captures");
await mkdir(archive, { recursive: true });
const renderArg = process.argv.indexOf("--render");
const caseOnly = process.argv.includes("--rehearse-case");
const repeatQuestion = !process.argv.includes("--single-query");
const temp =
  renderArg < 0
    ? await mkdtemp(path.join(archive, "take-"))
    : path.resolve(process.argv[renderArg + 1]);
assert.equal(path.dirname(temp), archive, "录制帧只从项目内的本地录制目录读取");
const question =
  process.env.CHECK_QUESTION ||
  "上班带饭，办公室有微波炉和没有微波炉时，保温饭盒和普通玻璃饭盒怎么选？";
const entry = new URL(process.env.CHECK_URL || "http://127.0.0.1:3000");
assert.ok(
  ["https:", "http:"].includes(entry.protocol) &&
    !entry.username &&
    !entry.password,
);
const channel = process.env.CHECK_BROWSER || "chrome";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const seconds = (n) => Number(n.toFixed(2));
const bjt = () =>
  new Date().toLocaleString("sv-SE", { timeZone: "Asia/Shanghai" });
const json = (name, value) =>
  writeFile(path.join(temp, name), JSON.stringify(value, null, 2) + "\n");
function exec(file, args) {
  const r = spawnSync(file, args, {
    cwd: temp,
    windowsHide: true,
    encoding: "utf8",
  });
  if (r.error || r.status !== 0)
    throw Error(
      file + " failed. " + (r.error?.message || r.stderr?.slice(-1400)),
    );
  return r.stdout;
}
const duration = (file) =>
  Number(
    exec("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "csv=p=0",
      file,
    ]).trim(),
  );
const stamp = (t) =>
  new Date(Math.round(t * 1000)).toISOString().slice(11, 23).replace(".", ",");
function captionLines(text) {
  const chars = Array.from(text);
  if (chars.length <= 38) return text;
  const mid = chars.length / 2;
  const candidates = chars
    .map((c, i) => ("。，？、".includes(c) ? i + 1 : -1))
    .filter((i) => i >= mid - 10 && i <= mid + 10);
  const split =
    candidates.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0] ??
    Math.ceil(mid);
  return chars.slice(0, split).join("") + "\n" + chars.slice(split).join("");
}
async function center(locator, top = 65) {
  await locator.evaluate((el, offset) => {
    window.scrollTo({
      top: window.scrollY + el.getBoundingClientRect().top - offset,
      behavior: "smooth",
    });
  }, top);
  await wait(560);
}
async function act(button) {
  await button.hover();
  await wait(280);
  await button.click();
}
function cursorOverlay() {
  // The marker tracks real pointer actions only and is excluded from hit testing.
  let marker;
  document.addEventListener(
    "pointermove",
    (event) => {
      if (!marker) {
        marker = document.createElement("span");
        Object.assign(marker.style, {
          position: "fixed",
          pointerEvents: "none",
          zIndex: "2147483647",
          width: "13px",
          height: "13px",
          border: "2px solid #ffffff",
          borderRadius: "50%",
          background: "#125be2",
          boxShadow: "0 0 0 2px #125be2aa",
          transition: "scale 130ms",
        });
        document.documentElement.append(marker);
      }
      marker.style.left = event.clientX - 7 + "px";
      marker.style.top = event.clientY - 7 + "px";
    },
    { passive: true, capture: true },
  );
  document.addEventListener(
    "pointerdown",
    () => {
      if (marker) marker.style.scale = "1.7";
    },
    { capture: true },
  );
  document.addEventListener(
    "pointerup",
    () => {
      if (marker) setTimeout(() => (marker.style.scale = "1"), 150);
    },
    { capture: true },
  );
}
let book = {
  recordedAtBeijing: bjt(),
  publicEntry: entry.href,
  browser: channel,
  modes: [],
  checkpoints: [],
  timingNote:
    "录制采用开发者操作，分镜留有阅读停顿。页面就绪等待单列；镜头时间不能作为用户研究数据。",
};
let browserPage, screenClip;
let scenes = [],
  allFrames = [],
  sceneTime = 0,
  currentScene;
function mark(action, detail) {
  const real = (performance.now() - currentScene.start) / 1000;
  currentScene.marks.push({ real, action, detail });
}
async function scene(page, target, narration, action) {
  const start = performance.now(),
    marks = [],
    captured = [];
  let active = true,
    captureError;
  currentScene = { start, marks };
  const capture = (async () => {
    let prev;
    do {
      const t = (performance.now() - start) / 1000;
      const bytes = await browserPage.screenshot({
        clip: screenClip,
        type: "jpeg",
        quality: 93,
        caret: "initial",
      });
      if (!prev?.equals(bytes)) {
        const name =
          "frame-" +
          String(allFrames.length + captured.length).padStart(6, "0") +
          ".jpg";
        await writeFile(path.join(temp, name), bytes);
        captured.push({ name, t });
        prev = bytes;
      }
      if (active) await wait(95);
    } while (active);
  })().catch((e) => {
    captureError = e;
  });
  try {
    await wait(150);
    if (action) await action();
    await wait(390);
  } finally {
    active = false;
    await capture;
  }
  if (captureError) throw captureError;
  assert.ok(captured.length > 0);
  const actual = (performance.now() - start) / 1000;
  // Only a long external wait shortens. Preserve the first/last two seconds and disclose the edit.
  const cut = Math.max(0, actual - target);
  function mapTime(t) {
    if (!cut || t < 2) return t;
    if (t > actual - 2) return t - cut;
    return 2 + ((t - 2) * (target - 4)) / (actual - 4);
  }
  const text = typeof narration === "function" ? narration() : narration;
  scenes.push({
    start: sceneTime,
    end: sceneTime + target,
    text: text + (cut > 1 ? " 等待画面已节选。" : ""),
  });
  allFrames.push(
    ...captured.map((f, i) => ({
      name: f.name,
      t: sceneTime + (i ? mapTime(f.t) : 0),
    })),
  );
  book.checkpoints.push(
    ...marks.map((m) => ({
      seconds: seconds(sceneTime + mapTime(m.real)),
      action: m.action,
      detail: m.detail,
    })),
  );
  sceneTime += target;
  await json("progress.json", { book, scenes, allFrames, sceneTime });
}
function getAssessedSource(analysis, sourceId, evidenceId) {
  const evidence = analysis.evidence.find((e) => e.id === evidenceId);
  const source = analysis.sources.find(
    (s) => s.id === (sourceId || evidence?.sourceId),
  );
  assert.ok(source && (!evidenceId || evidence));
  return { source, evidence };
}
async function checkDrawer(dialog, source, evidence) {
  await dialog.waitFor();
  assert.equal(await dialog.locator("h2").innerText(), source.title);
  assert.equal(
    await dialog
      .getByRole("link", { name: /打开原始来源/ })
      .getAttribute("href"),
    source.url,
  );
  if (evidence)
    assert.equal(
      await dialog.locator(".source-fragment p").innerText(),
      evidence.text,
    );
}
async function sendQuestion(page) {
  const begin = performance.now();
  const endpoint = new URL("/api/analyze", page.url()).href;
  const answer = browserPage.waitForResponse(
    (r) => r.url() === endpoint && r.request().method() === "POST",
    { timeout: 150000 },
  );
  await act(page.getByRole("button", { name: /开始分析/ }));
  const response = await answer;
  const lines = (await response.text())
    .trim()
    .split(/\r?\n/)
    .map((s) => JSON.parse(s));
  const result = lines.find((e) => e.type === "result")?.analysis;
  const error = lines.find((e) => e.type === "error");
  if (!result) {
    await json("request-failure.json", {
      atBeijing: bjt(),
      question,
      http: response.status(),
      code: error?.code ?? "NO_RESULT",
      sources: error?.retrieval?.sources?.length ?? 0,
      seconds: seconds((performance.now() - begin) / 1000),
    });
    throw Error("非预置请求没有完成。已保存脱敏故障记录：" + temp);
  }
  assert.equal(result.question, question);
  assert.ok(["live", "cache"].includes(result.mode));
  await page.locator(".result-bar .mode-" + result.mode).waitFor();
  const secondsToResult = seconds((performance.now() - begin) / 1000);
  const stages = lines.filter((e) => e.type === "stage").map((e) => e.stage);
  for (const c of result.claims)
    for (const id of c.evidenceIds) {
      const { source, evidence } = getAssessedSource(result, undefined, id);
      assert.ok(source.text.includes(evidence.text), "对应摘要无法核对片段");
    }
  const detail = {
    question,
    mode: result.mode,
    stages,
    secondsToResult,
    sourceSetId: result.sourceSetId,
    sources: result.sources.length,
    claims: result.claims.length,
    conditions: result.conditionDefinitions.length,
  };
  if (result.mode === "live")
    assert.deepEqual(stages, ["search", "analyze", "verify"]);
  book.modes.push(result.mode);
  mark("非预置问题返回", detail);
  await json("request-" + result.mode + ".json", detail);
  console.log(JSON.stringify(detail));
  return { result, detail };
}
async function captureFilm() {
  const browser = await chromium.launch({
    channel,
    args: ["--no-proxy-server"],
  });
  try {
    const official = ["modelscope.cn", "www.modelscope.cn"].includes(
      entry.hostname,
    );
    const ctx = await browser.newContext({
      locale: "zh-CN",
      timezoneId: "Asia/Shanghai",
      viewport: official
        ? { width: 1280, height: 723 }
        : { width: 1276, height: 635 },
      deviceScaleFactor: 1.25,
    });
    assert.equal((await ctx.cookies()).length, 0);
    await ctx.addInitScript(cursorOverlay);
    browserPage = await ctx.newPage();
    browserPage.setDefaultTimeout(9500);
    const nav = performance.now();
    const casesResponse = browserPage.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/cases",
      { timeout: 150000 },
    );
    await browserPage.goto(entry.href, {
      waitUntil: "domcontentloaded",
      timeout: 150000,
    });
    let page = browserPage.mainFrame();
    if (official) {
      const container = browserPage.locator('iframe[src*=".ms.show"]').first();
      const handle = await container.elementHandle({ timeout: 120000 });
      const frame = await handle?.contentFrame();
      assert.ok(frame, "未找到作品页中的公开应用");
      page = frame;
      await page.locator("textarea").waitFor({ timeout: 120000 });
      const embedded = new URL(page.url());
      assert.ok(
        embedded.protocol === "https:" &&
          embedded.hostname.endsWith(".ms.show"),
      );
      screenClip = await container.boundingBox();
      assert.ok(
        screenClip && screenClip.width > 1200 && screenClip.height > 580,
      );
    }
    const response = await casesResponse;
    assert.equal(new URL(response.url()).origin, new URL(page.url()).origin);
    const { cases } = await response.json();
    await page.locator("textarea").waitFor();
    await page.evaluate(() => document.fonts.ready);
    book.applicationOrigin = new URL(page.url()).origin;
    book.captureSurface = official ? "魔搭作品页内的实际应用窗口" : "应用网页";
    book.pageReadySeconds = seconds((performance.now() - nav) / 1000);
    const a = cases.find(
      (row) =>
        row.mode === "replay" &&
        row.sources.some((s) => s.author === "不严肃的导员"),
    );
    assert.ok(
      a &&
        a.sources.length === 2 &&
        a.sources.every((s) => s.contentKind === "paraphrase"),
    );
    const def = a.conditionDefinitions[0],
      [first, second] = def.options;
    const outcome = second.outcomes.find((o) => o.claimId === "c2");
    const prior = first.outcomes.find((o) => o.claimId === outcome.claimId);
    const claim = a.claims.find((c) => c.id === outcome.claimId);
    const { evidence, source } = getAssessedSource(
      a,
      undefined,
      outcome.evidenceIds[0],
    );
    assert.equal(prior.after, "暂不能判断");
    assert.equal(outcome.after, "更值得参考");
    assert.ok(
      claim.statement.includes("核") && outcome.remainingQuestions.length,
    );
    assert.ok(!cases.some((c) => c.question === question), "录制要求独立提问");
    const feature = page.locator(".sample-panel button").last();
    const panel = page.locator("#conditions");
    const changed = page
      .locator(".change-card")
      .filter({
        has: page.getByRole("heading", { name: claim.statement, exact: true }),
      })
      .first();
    const drawer = page.getByRole("dialog");
    await feature.waitFor();
    await scene(
      page,
      5,
      "我拿到了第一份工作。现在入职，还是再花几年读研？",
      async () => {
        await page.locator(".sample-panel").scrollIntoViewIfNeeded();
        mark("首页的真实毕业案例", { question: a.question });
      },
    );
    await scene(
      page,
      7,
      "打开真实案例。先看一种情况。我想去的岗位，招聘时明确要求硕士。",
      async () => {
        await act(feature);
        await page.locator(".result-bar .mode-replay").waitFor();
        book.modes.push("replay");
        const initial = panel.getByRole("button", {
          name: first.label,
          exact: true,
        });
        assert.equal(await initial.getAttribute("aria-pressed"), "true");
        await center(panel, 48);
        mark("进入真实回放，读取起始处境", {
          mode: a.mode,
          sourceSetId: a.sourceSetId,
          choice: first.label,
          sourceCount: a.sources.length,
        });
      },
    );
    await scene(
      page,
      9,
      "换个条件。我只知道目标岗位看重项目经验。现在，值得核实手里这份工作能给我什么经验。",
      async () => {
        await act(
          panel.getByRole("button", { name: second.label, exact: true }),
        );
        await changed.waitFor();
        const text = await changed.innerText();
        assert.ok(
          text.includes(outcome.after) && text.includes(outcome.reason),
        );
        await center(changed, 125);
        mark("同一组来源上的第一次判断变化", {
          beforeChoice: first.label,
          afterChoice: second.label,
          claim: claim.statement,
          before: prior.after,
          after: outcome.after,
          reason: outcome.reason,
          sourceSetId: a.sourceSetId,
        });
      },
    );
    await scene(
      page,
      9,
      "点开这条建议的依据。页面保留了刚才选的处境，也标出了系统作出的判断。",
      async () => {
        await act(changed.locator(".evidence-chip").first());
        await checkDrawer(drawer, source, evidence);
        const text = await drawer.innerText();
        assert.ok(text.includes(second.label) && text.includes(outcome.after));
        mark("从变化打开对应知乎依据", {
          sourceId: source.id,
          evidenceId: evidence.id,
          author: source.author,
          title: source.title,
          scope: source.contentKind,
        });
      },
    );
    await scene(
      page,
      10,
      "答主把两件事放在一起看。岗位看重经验，而且手里的机会能让经验积累。",
      async () => {
        await drawer.locator(".source-fragment").scrollIntoViewIfNeeded();
        mark("读取团队对知乎摘要的转述", {
          sourceId: source.id,
          fragmentKind: evidence.kind,
        });
      },
    );
    await scene(
      page,
      10,
      "我只确认了第一件事。接不接受这份工作，还得问清会做哪个项目、跟目标岗位有什么关系。",
      async () => {
        const text = await drawer.innerText();
        assert.ok(outcome.remainingQuestions.some((q) => text.includes(q)));
        const fact = drawer
          .getByText(outcome.remainingQuestions[0], { exact: false })
          .last();
        await fact.scrollIntoViewIfNeeded();
        mark("核对剩余事实", {
          remainingQuestions: outcome.remainingQuestions,
        });
      },
    );
    await scene(
      page,
      8,
      "我可以向用人团队问清项目职责，再决定这段经历值不值得投入。原始回答也可以从这里打开。",
      async () => {
        const link = drawer.getByRole("link", { name: /打开原始来源/ });
        await link.scrollIntoViewIfNeeded();
        await link.hover();
        assert.equal(await link.getAttribute("href"), source.url);
        mark("保留知乎原始链接", {
          host: new URL(source.url).hostname,
          attributionPreserved: true,
        });
      },
    );
    if (caseOnly) {
      await json("case-rehearsal.json", { book, scenes, allFrames, sceneTime });
      return;
    }
    let firstRun, again;
    await scene(
      page,
      8,
      question.includes("微波炉")
        ? "再来问一个没写进案例库的问题。办公室有没有微波炉，带饭时用的饭盒该怎么选？"
        : "回到提问框，输入自己的问题。看看这次检索能找到哪些相关经验。",
      async () => {
        await browserPage.keyboard.press("Escape");
        await act(page.getByRole("button", { name: /重新提问/ }));
        const field = page.getByRole("textbox");
        await center(field, 95);
        await field.fill("");
        await field.pressSequentially(question, { delay: 36 });
        assert.equal(await field.inputValue(), question);
        mark("输入自己的非预置问题", { question });
      },
    );
    await scene(
      page,
      13,
      () =>
        firstRun.result.mode === "live"
          ? "提交问题。这次真的发起了知乎检索、观点整理和证据复核。"
          : "提交问题。页面标着缓存分析，本次使用已有的同题真实结果。",
      async () => {
        firstRun = await sendQuestion(page);
      },
    );
    const live = firstRun.result;
    await scene(
      page,
      9,
      () =>
        live.claims.length
          ? live.conditionDefinitions.length
            ? "打开一条建议，看它来自哪份知乎摘要，以及摘要里究竟写了什么。"
            : "这次系统保留了有出处的建议，没有整理出可切换的条件。点开第一条，看看答主究竟谈了什么。"
          : "当前材料不足，页面保留了实际检索条目。点击可核对检索到了什么。",
      async () => {
        if (live.claims.length) {
          const c = live.claims[0],
            ev = c.evidenceIds[0],
            { source, evidence } = getAssessedSource(live, undefined, ev);
          await act(
            page
              .locator(".claim-card")
              .first()
              .locator(".evidence-chip")
              .first(),
          );
          await checkDrawer(drawer, source, evidence);
          mark("非预置问题核对依据", {
            claim: c.statement,
            evidenceId: ev,
            sourceId: source.id,
            title: source.title,
            kind: evidence.kind,
          });
        } else {
          assert.equal(live.conditionDefinitions.length, 0);
          await act(page.locator("#sources li button").first());
          await checkDrawer(drawer, live.sources[0]);
          mark("非预置问题核对检索范围", {
            sourceId: live.sources[0].id,
            kind: live.sources[0].contentKind,
          });
        }
      },
    );
    if (repeatQuestion) {
      await scene(
        page,
        8,
        "同一个问题，再从首页提交一次。返回后，先看页面上的状态标记。",
        async () => {
          await browserPage.keyboard.press("Escape");
          await act(page.getByRole("button", { name: /重新提问/ }));
          const field = page.getByRole("textbox");
          await field.fill(question);
          again = await sendQuestion(page);
        },
      );
      await scene(
        page,
        8,
        () =>
          again.result.mode === "cache"
            ? "这次显示缓存分析。刚读过的同题结果可以继续核对，首页保存的历史案例另有回放标记。"
            : "这次页面显示实时分析。近期结果复用时会标明缓存，首页保存的历史案例另有回放标记。",
        async () => {
          assert.equal(again.result.question, live.question);
          if (again.result.mode === "cache")
            assert.equal(again.result.sourceSetId, live.sourceSetId);
          await center(page.locator(".result-head"), 115);
          mark("确认重复提交使用的模式", {
            mode: again.result.mode,
            sourceSetId: again.result.sourceSetId,
          });
        },
      );
    }
    const endingStill = allFrames.filter((frame) => frame.t <= 45).at(-1);
    assert.ok(endingStill);
    allFrames.push({ name: endingStill.name, t: sceneTime });
    scenes.push({
      start: sceneTime,
      end: sceneTime + 8,
      text: "回到手里的工作。下一次跟招聘方谈，我想先问一句，入职后我会具体负责哪个项目？",
    });
    book.checkpoints.push({
      seconds: sceneTime,
      action: "结尾回看本片已核实的项目职责问题",
      detail: {
        editorialReprise: true,
        remainingQuestions: outcome.remainingQuestions,
      },
    });
    sceneTime += 8;
    assert.ok(
      book.checkpoints.find((c) => c.action.includes("第一次判断变化"))
        .seconds < 20,
    );
    await json("capture.json", { book, scenes, allFrames, sceneTime });
  } finally {
    await browser.close();
  }
}
if (renderArg < 0) await captureFilm();
else
  ({ book, scenes, allFrames, sceneTime } = JSON.parse(
    await readFile(path.join(temp, "capture.json"), "utf8"),
  ));
if (caseOnly) {
  console.log(
    JSON.stringify({ rehearsal: temp, checkpoints: book.checkpoints }, null, 2),
  );
  process.exit(0);
}
// This editorial insert documents a manually reviewed production source set.
// A later search or a different model result must be reviewed separately.
const publicMeal = book.checkpoints.find(
  (item) =>
    item.detail?.mode === "live" &&
    item.detail?.sourceSetId === "set-0fba50709bdccd60ff",
);
if (
  publicMeal &&
  publicMeal.detail.conditions === 0 &&
  publicMeal.detail.claims === 2
) {
  const source = {
    title: "打工人每天都带什么饭上班? - 知乎",
    author: "雨过天晴",
    id: "s-826502ebdca65f5de1",
    url: "https://www.zhihu.com/question/2110373874152101495/answer/2111093463366353803?utm_medium=openapi_platform&utm_source=b38f6831b176",
  };
  const browser = await chromium.launch({
    channel,
    args: ["--no-proxy-server"],
  });
  try {
    const slide = await browser.newPage({
      viewport: { width: 1276, height: 635 },
      deviceScaleFactor: 1.25,
      locale: "zh-CN",
    });
    await slide.setContent(`
      <html lang="zh-CN"><meta charset="utf-8"><style>
      *{box-sizing:border-box}body{margin:0;background:#f5f7f3;color:#152a32;font-family:"Microsoft YaHei",sans-serif}
      main{padding:49px 76px}.top{font-size:18px;font-weight:700;color:#315695}
      h1{font-size:45px;line-height:1.3;margin:20px 0 13px;letter-spacing:-1px}.meta{font-size:20px;color:#52636c;line-height:1.6}
      .compare{display:flex;gap:16px;margin:32px 0 24px}.case{background:white;border:1px solid #d3dcd9;border-radius:14px;padding:25px 30px;flex:1;min-height:151px}
      .case span{font-size:19px;color:#405860}.case strong{display:block;font-weight:700;font-size:31px;line-height:1.45;margin-top:10px}
      .result{font-size:22px;line-height:1.7;margin-top:23px}.result strong{color:#2154ac}
      </style><main><div class="top">开发者复核 · 同一批知乎材料</div>
      <h1>这次漏掉了一个有依据的条件</h1>
      <div class="meta">雨过天晴 · 《打工人每天都带什么饭上班？》<br>根据知乎检索摘要转述</div>
      <div class="compare"><div class="case"><span>单位有微波炉</span><strong>选择适合微波加热的饭盒</strong></div>
      <div class="case"><span>单位没有微波炉</span><strong>可以考虑保温饭盒</strong></div></div>
      <p class="result">这组材料已经区分两种处境。<br>实际页面保留了两条观点，<strong>没有提取出可以切换的条件。</strong></p></main></html>`);
    await slide.evaluate(() => document.fonts.ready);
    await slide.screenshot({
      type: "jpeg",
      quality: 95,
      path: path.join(temp, "review-source.jpg"),
    });
  } finally {
    await browser.close();
  }
  const proof = scenes.find((item) => item.start === 79);
  assert.ok(proof);
  proof.end = 86;
  proof.text = "这位答主说，单位有微波炉时，自己优先选耐高温的玻璃饭盒。";
  for (const item of scenes.filter((s) => s.start >= 88)) {
    item.start += 6;
    item.end += 6;
  }
  scenes.push({
    start: 86,
    end: 94,
    text: "同批另一位答主也讲了没有微波炉的情况。这次分析漏掉了一个有依据的条件。",
  });
  scenes.sort((a, b) => a.start - b.start);
  allFrames = allFrames.filter((f) => f.t < 86 || f.t >= 88);
  for (const image of allFrames.filter((f) => f.t >= 88)) image.t += 6;
  allFrames.push({ name: "review-source.jpg", t: 86 });
  allFrames.sort((a, b) => a.t - b.t);
  for (const point of book.checkpoints.filter((p) => p.seconds >= 88))
    point.seconds += 6;
  book.checkpoints.push({
    seconds: 86,
    action: "开发者复核同批材料中漏掉的条件",
    detail: {
      sourceSetId: publicMeal.detail.sourceSetId,
      sourceId: source.id,
      title: source.title,
      author: source.author,
      url: source.url,
      kind: "编辑插页 · 摘要转述",
    },
  });
  book.checkpoints.sort((a, b) => a.seconds - b.seconds);
  sceneTime += 6;
}

const cues = scenes;
const list = ["ffconcat version 1.0"];
for (const [i, frame] of allFrames.entries()) {
  assert.match(frame.name, /^(frame-\d{6}|review-source)\.jpg$/);
  const end = allFrames[i + 1]?.t ?? sceneTime;
  list.push(
    "file " + frame.name,
    "duration " + Math.max(0.001, end - frame.t).toFixed(4),
  );
}
list.push("file " + allFrames.at(-1).name);
await writeFile(path.join(temp, "capture.ffconcat"), list.join("\n") + "\n");
const srt = cues
  .map(
    (c, i) =>
      i +
      1 +
      "\n" +
      stamp(c.start) +
      " --> " +
      stamp(c.end) +
      "\n" +
      captionLines(c.text) +
      "\n",
  )
  .join("\n");
await writeFile(path.join(temp, "demo.srt"), srt, "utf8");
await json("narration.json", cues);
assert.equal(process.platform, "win32", "配音使用Windows中文语音。");
const voiceScript = `
  $ErrorActionPreference='Stop'
  Add-Type -AssemblyName System.Speech
  $speech=New-Object System.Speech.Synthesis.SpeechSynthesizer
  $voice=$speech.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -eq 'zh-CN' } | Select-Object -First 1
  if (-not $voice) { throw 'No installed zh-CN system voice' }
  $speech.SelectVoice($voice.VoiceInfo.Name)
  $speech.Rate=1
  $rows=Get-Content -Raw -Encoding UTF8 -LiteralPath narration.json | ConvertFrom-Json
  for($i=0;$i -lt $rows.Length;$i++){
    $speech.SetOutputToWaveFile((Join-Path (Get-Location) ('speech'+$i+'.wav')))
    $speech.Speak([string]$rows[$i].text)
    $speech.SetOutputToNull()
  }
  $speech.Dispose()
`;
exec("powershell.exe", [
  "-NoProfile",
  "-EncodedCommand",
  Buffer.from(voiceScript, "utf16le").toString("base64"),
]);
const voiceArgs = [],
  filters = [];
for (const [i, c] of cues.entries()) {
  const file = "speech" + i + ".wav";
  const span = c.end - c.start;
  const speed = Math.max(1, duration(file) / (span - 0.45));
  assert.ok(speed < 1.7, "单句配音需过度加速，请缩短字幕");
  voiceArgs.push("-i", file);
  filters.push(
    "[" +
      i +
      ":a]atempo=" +
      speed.toFixed(4) +
      ",adelay=" +
      Math.round(c.start * 1000 + 140) +
      ":all=1[v" +
      i +
      "]",
  );
}
filters.push(
  cues.map((_, i) => "[v" + i + "]").join("") +
    "amix=inputs=" +
    cues.length +
    ":normalize=0,apad,atrim=duration=" +
    sceneTime +
    "[n]",
);
exec("ffmpeg", [
  "-v",
  "error",
  "-y",
  ...voiceArgs,
  "-filter_complex",
  filters.join(";"),
  "-map",
  "[n]",
  "-ar",
  "48000",
  "narration.wav",
]);
// Use a dedicated caption band so subtitles never cover evidence or controls.
const vf = [
  "fps=25",
  // A close-up of the actual evidence drawer, followed by its missing premise.
  "zoompan=z='if(between(it,30,40),1.32,if(between(it,40,50),1.52,1))':x='iw-iw/zoom':y='(ih-ih/zoom)*0.93':d=1:fps=25:s=1596x794",
  "pad=1600:900:2:0:color=0x172632",
  "subtitles=demo.srt:charenc=UTF-8:original_size=1600x900:force_style='FontName=Microsoft YaHei,FontSize=11,PrimaryColour=&H00FFFFFF,Outline=0,Shadow=0,Alignment=2,MarginV=5'",
].join(",");
exec("ffmpeg", [
  "-v",
  "error",
  "-y",
  "-f",
  "concat",
  "-i",
  "capture.ffconcat",
  "-i",
  "narration.wav",
  "-vf",
  vf,
  "-c:v",
  "libx264",
  "-crf",
  "20",
  "-preset",
  "fast",
  "-pix_fmt",
  "yuv420p",
  "-c:a",
  "aac",
  "-b:a",
  "128k",
  "-t",
  String(sceneTime),
  "-movflags",
  "+faststart",
  "demo.mp4",
]);
const outDuration = duration("demo.mp4");
assert.ok(
  outDuration >= 90 &&
    outDuration <= 120 &&
    Math.abs(outDuration - sceneTime) < 0.3,
);

await mkdir(output, { recursive: true });
await copyFile(path.join(temp, "demo.mp4"), path.join(output, "demo.mp4"));
await copyFile(path.join(temp, "demo.srt"), path.join(output, "demo.srt"));
const streams = JSON.parse(
  exec("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "stream=codec_name,width,height,duration,avg_frame_rate",
    "-of",
    "json",
    "demo.mp4",
  ]),
).streams;
const movie = await readFile(path.join(temp, "demo.mp4"));
const report = {
  ...book,
  durationSeconds: outDuration,
  resolution: [streams[0].width, streams[0].height],
  streams,
  videoSha256: createHash("sha256").update(movie).digest("hex"),
  captions: cues.length,
};
await writeFile(
  path.join(output, "demo-rehearsal.json"),
  JSON.stringify(report, null, 2) + "\n",
  "utf8",
);
console.log(
  JSON.stringify(
    {
      duration: outDuration,
      capture: temp,
      report: path.join(output, "demo-rehearsal.json"),
      modes: book.modes,
    },
    null,
    2,
  ),
);
