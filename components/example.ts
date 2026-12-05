import type { Analysis, Applicability } from "../lib/contracts";

const sequence = "先读完整章，再整理脉络";
const index = "阅读时给关键段落做定位标记";
const result = (
  claimId: string,
  after: Applicability["after"],
  reason: string,
  evidenceId: string,
  missing: string,
): Applicability => ({
  claimId,
  before: "尚未选择条件",
  after,
  reason,
  evidenceIds: [evidenceId],
  assumptions: [],
  remainingQuestions: [missing],
});

// Fictional material written for the interaction tutorial. Never attach an external URL.
export const example: Analysis = {
  question: "读书做笔记，应该边读边记，还是读完再写？",
  sourceSetId: "example-reading-v1",
  mode: "example",
  generatedAt: "",
  sources: [
    {
      id: "sample-a",
      provider: "交互示例",
      title: "示例材料 A · 给章节画脉络",
      url: "",
      retrievedAt: "",
      contentKind: "summary",
      text: "这次阅读的任务是理清故事的发展顺序。读到一半就停下来写段落总结，容易忘记刚才的情节。先完整读一章，再合上书写出主要转折，更符合这一任务。",
    },
    {
      id: "sample-b",
      provider: "交互示例",
      title: "示例材料 B · 为写作留下线索",
      url: "",
      retrievedAt: "",
      contentKind: "summary",
      text: "阅读目的是为一篇文章查找材料。看到可用的段落时，立即标下页码和关键词，动笔时可以回到原处核对。如果整本读完才找出处，往往需要重新翻阅。",
    },
  ],
  evidence: [
    {
      id: "e-a",
      sourceId: "sample-a",
      kind: "summary",
      text: "先完整读一章，再合上书写出主要转折，更符合这一任务。",
    },
    {
      id: "e-b",
      sourceId: "sample-b",
      kind: "summary",
      text: "看到可用的段落时，立即标下页码和关键词，动笔时可以回到原处核对。",
    },
  ],
  claims: [
    {
      id: "c-a",
      statement: sequence,
      rationale: "保持阅读的连续性，有助于把一章里的转折串起来。",
      conditions: [
        { text: "阅读任务是理清故事的发展顺序。", kind: "explicit" },
      ],
      limitations: "材料只讨论叙事性章节，未涉及查找出处。",
      evidenceIds: ["e-a"],
    },
    {
      id: "c-b",
      statement: index,
      rationale: "页码和关键词能帮助写作时回到材料原处。",
      conditions: [{ text: "阅读是为了给后续文章找材料。", kind: "explicit" }],
      limitations: "材料没有比较标记对长时间阅读的影响。",
      evidenceIds: ["e-b"],
    },
  ],
  summary:
    "两种做法服务于不同的阅读任务。一种看重连续理解，另一种看重随后能否准确找到材料。",
  disagreements: [
    {
      id: "d1",
      claimIds: ["c-a", "c-b"],
      kind: "condition",
      explanation:
        "两份材料关注的环节不同。要梳理情节时，记笔记的时机很重要；要核对出处时，记录位置更重要。",
    },
  ],
  conditionDefinitions: [
    {
      id: "purpose",
      label: "这次阅读主要为了什么？",
      options: [
        {
          id: "understand",
          label: "理解章节脉络",
          outcomes: [
            result(
              "c-a",
              "更值得参考",
              "你选的任务与材料 A 的情境一致。整章读完再梳理转折，直接回应了连续理解的需要。",
              "e-a",
              "这本书是否以情节或连续论证为主？",
            ),
            result(
              "c-b",
              "暂不能判断",
              "材料 B 只说明了标记如何帮助定位出处，没有说明它能否帮助掌握章节脉络。",
              "e-b",
              "标记是否会打断你的阅读节奏？",
            ),
          ],
        },
        {
          id: "write",
          label: "写作时核对出处",
          outcomes: [
            result(
              "c-a",
              "暂不能判断",
              "材料 A 讨论的是理解顺序，缺少仅靠章末整理也能找回出处的证据。",
              "e-a",
              "章末笔记里是否保留页码？",
            ),
            result(
              "c-b",
              "更值得参考",
              "你需要在写作时回到原处。随手记下页码和关键词，和材料 B 描述的查证任务一致。",
              "e-b",
              "你需要定位整段论证，还是单个引文？",
            ),
          ],
        },
      ],
    },
  ],
  coverageLimits: [
    "两份材料由项目编写，仅用来说明操作。它们不能代表真实读者经验。",
  ],
};
