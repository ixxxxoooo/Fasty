// @author ixxxxoooo
/**
 * Mermaid 内置图表模板
 * 覆盖主流图类型，便于一键插入后实时预览
 */

export interface MermaidTemplate {
  /** 模板 ID */
  id: string
  /** i18n 键后缀（mermaidEditor.templates.xxx） */
  labelKey: string
  /** Mermaid 源码 */
  code: string
}

/** 全部内置模板 */
export const MERMAID_TEMPLATES: MermaidTemplate[] = [
  {
    id: 'flowchart',
    labelKey: 'flowchart',
    code: `flowchart TD
  A[开始] --> B{是否通过?}
  B -->|是| C[部署上线]
  B -->|否| D[修复问题]
  D --> B
  C --> E[结束]`,
  },
  {
    id: 'sequence',
    labelKey: 'sequence',
    code: `sequenceDiagram
  participant U as 用户
  participant F as Fasty
  participant S as 服务
  U->>F: 打开插件
  F->>S: 请求数据
  S-->>F: 返回结果
  F-->>U: 渲染预览`,
  },
  {
    id: 'class',
    labelKey: 'class',
    code: `classDiagram
  class Animal {
    +String name
    +eat()
  }
  class Dog {
    +bark()
  }
  class Cat {
    +meow()
  }
  Animal <|-- Dog
  Animal <|-- Cat`,
  },
  {
    id: 'state',
    labelKey: 'state',
    code: `stateDiagram-v2
  [*] --> Idle
  Idle --> Editing: 开始编辑
  Editing --> Previewing: 渲染
  Previewing --> Editing: 修改
  Previewing --> Exported: 导出
  Exported --> [*]`,
  },
  {
    id: 'er',
    labelKey: 'er',
    code: `erDiagram
  USER ||--o{ ORDER : places
  ORDER ||--|{ LINE-ITEM : contains
  PRODUCT ||--o{ LINE-ITEM : "ordered in"
  USER {
    string id
    string name
  }
  ORDER {
    string id
    date created
  }`,
  },
  {
    id: 'journey',
    labelKey: 'journey',
    code: `journey
  title 用户使用 Mermaid 编辑器
  section 发现
    搜索插件: 5: 用户
    打开编辑器: 5: 用户
  section 创作
    选择模板: 4: 用户
    AI 生成: 5: 用户, AI
  section 导出
    导出 SVG: 5: 用户`,
  },
  {
    id: 'gantt',
    labelKey: 'gantt',
    code: `gantt
  title 项目排期
  dateFormat YYYY-MM-DD
  section 设计
    需求分析: a1, 2026-09-01, 5d
    UI 设计: a2, after a1, 4d
  section 开发
    编辑器: b1, after a2, 7d
    预览与导出: b2, after b1, 5d`,
  },
  {
    id: 'pie',
    labelKey: 'pie',
    code: `pie showData
  title 时间分配
  "编辑" : 40
  "预览" : 25
  "AI 辅助" : 20
  "导出" : 15`,
  },
  {
    id: 'quadrant',
    labelKey: 'quadrant',
    code: `quadrantChart
  title 功能优先级
  x-axis 低工作量 --> 高工作量
  y-axis 低收益 --> 高收益
  quadrant-1 快速赢得
  quadrant-2 大项目
  quadrant-3 可延后
  quadrant-4 填补空缺
  实时预览: [0.3, 0.8]
  AI 纠错: [0.55, 0.75]
  悬浮窗: [0.4, 0.55]
  雷达图: [0.7, 0.4]`,
  },
  {
    id: 'requirement',
    labelKey: 'requirement',
    code: `requirementDiagram
  requirement mermaid_edit {
    id: 1
    text: 支持实时编辑与预览
    risk: low
    verifymethod: test
  }
  element editor {
    type: simulation
  }
  editor - satisfies -> mermaid_edit`,
  },
  {
    id: 'git',
    labelKey: 'git',
    code: `gitGraph
  commit id: "init"
  branch feature
  checkout feature
  commit id: "add-editor"
  commit id: "add-preview"
  checkout main
  merge feature
  commit id: "release"`,
  },
  {
    id: 'c4',
    labelKey: 'c4',
    code: `C4Context
  title 系统上下文
  Person(user, "用户", "使用 Fasty 插件")
  System(fasty, "Fasty", "桌面启动器")
  System_Ext(ai, "AI 服务", "生成 Mermaid")
  Rel(user, fasty, "编辑图表")
  Rel(fasty, ai, "调用")`,
  },
  {
    id: 'mindmap',
    labelKey: 'mindmap',
    code: `mindmap
  root((Mermaid 编辑器))
    编辑
      代码高亮
      模板
    预览
      实时渲染
      悬浮窗
    AI
      生成
      纠错
    导出
      PNG
      SVG`,
  },
  {
    id: 'timeline',
    labelKey: 'timeline',
    code: `timeline
  title Mermaid 能力演进
  2022 : 流程图与序列图普及
  2023 : 思维导图 / 时间线
  2024 : 块图 / 桑基图
  2025 : 雷达图与更多布局
  2026 : Fasty 内置编辑器`,
  },
  {
    id: 'sankey',
    labelKey: 'sankey',
    code: `sankey-beta
  编辑,预览,40
  编辑,AI,20
  预览,导出,25
  AI,导出,15
  导出,PNG,20
  导出,SVG,20`,
  },
  {
    id: 'block',
    labelKey: 'block',
    code: `block-beta
  columns 3
  A["编辑区"]:2
  B["预览区"]
  C["模板"]
  D["AI"]
  E["导出"]:2
  A --> B
  C --> A
  D --> A
  B --> E`,
  },
  {
    id: 'radar',
    labelKey: 'radar',
    code: `radar-beta
  title 能力雷达
  axis 编辑, 预览, AI, 模板, 导出
  curve 当前 "当前" [0.9, 0.85, 0.8, 0.9, 0.85]`,
  },
];

/**
 * 根据模板 ID 查找模板
 * @param id 模板 ID
 */
export function findTemplate(id: string): MermaidTemplate | undefined {
  return MERMAID_TEMPLATES.find(t => t.id === id);
}
